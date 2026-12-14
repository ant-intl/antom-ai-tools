#!/usr/bin/env node
import http from 'node:http';
import { outdatedBindingScope, scopeImpact } from '../assets/workbench/scope-options.mjs';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { constants, existsSync } from 'node:fs';
import { mkdir, open, readFile, readdir, rename, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { SDK_VERSION, SDK_SHA256 } from './workbench-sdk.mjs';
import {
  DomainError, createProject, validateScope, createCases, readiness, generatedForScope, updateVerificationScope, uatMethods, notificationTasks,
  migrateProject, submitDelivery, applyUatReadiness, recordReview, reviewContext, assertSafeContent, currentNotificationTasks, recordNotificationEvidence,
  resetUatEnvironment, verificationScopeFingerprint, uatEvidenceFingerprint, updateCaseRequest,
  prepareCaseExecution, recordCaseExecution, buildUatChains, previewCaseChain, checkoutApiFor,
  createScenarioRun, getScenarioRun, summarizeScenarioRun, scenarioRunActive, touchScenarioRun, formalUatCases,
  latestUatExecutions, preserveUatExecutions, hasUatResponse, currentUatCases, deliveryArtifact,
} from './workbench-model.mjs';
import { createZip, replaceZipFiles } from './workbench-archive.mjs';
import { checkoutRequestId } from '../assets/workbench/checkout-templates.mjs';
import { readJarMetadata, readJarImplementation } from './workbench-jar.mjs';
import { seedDeliveryDesign, createDeliveryInformation, planDeliverySupplement } from '../assets/workbench/delivery.mjs';
import { normalizeDeliveryInformation, synchronizeDeliveryInformation, deliveryCsv, scannedSdkVersions } from './workbench-delivery.mjs';
import { loadContracts } from './workbench-contracts.mjs';
import { normalizeInterfaceMapping, rebaseInterfaceMapping } from './workbench-interface-mapping.mjs';
import { implementationDirectory, implementationPrompt, readImplementationPrompt, availableImplementationTools, supportsImplementationDesktop, launchImplementationDesktop } from './workbench-implementation.mjs';
import { MappingImportError, parseMappingImport } from './workbench-mapping-import.mjs';
import { executeUatRequest, normalizeSandboxSignature, UatHttpError } from './workbench-uat-http.mjs';

const SKILL_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STATIC_ROOT = path.join(SKILL_ROOT, 'assets/workbench');
const CLI_ROOT = path.join(SKILL_ROOT, 'scripts/aci-cli');
const CLI_JAR = path.join(CLI_ROOT, 'aci-cli.jar');
const javaCommand = process.env.JAVA_HOME ? path.join(process.env.JAVA_HOME, 'bin/java') : 'java';
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json; charset=utf-8' };
async function publicAssets() {
  const files = new Set(['index.html', 'billing-format.json']);
  for (const [dir, extensions] of [['', ['.css', '.mjs']], ['fonts', ['.woff2']], ['brand', ['.svg']]]) {
    const entries = await readdir(path.join(STATIC_ROOT, dir), {withFileTypes:true});
    for (const entry of entries) {
      if (entry.isFile() && !entry.name.startsWith('.') && extensions.includes(path.extname(entry.name))) {
        files.add(path.posix.join(dir, entry.name));
      }
    }
  }
  return files;
}
const FILE_KINDS = new Set(['adapter', 'mapping', 'security', 'resultCodes', 'endpoints', 'tests', 'dependencies', 'protocol', 'uatEvidence']);
const FILE_EXTENSIONS = new Set(['.jar', '.md', '.txt', '.json', '.csv', '.xlsx', '.pdf', '.zip', '.xml', '.html', '.png', '.jpg', '.jpeg']);
const LIMIT = 40 * 1024 * 1024;
const digest = data => createHash('sha256').update(data).digest('hex');
const json = value => JSON.stringify(value, null, 2) + '\n';
const PROJECT_ID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

function caseCoverage({ id, title, capability, checkoutApi, scenario, runId, execution }) {
  return { id, title, capability, checkoutApi, scenario, runId, executionId: execution?.id, httpStatus: execution?.statusCode };
}

function exportedExecutions(executions) {
  return executions.map(({ item, run }) => ({
    id: item.id, title: item.title, capability: item.capability, checkoutApi: item.checkoutApi, scenario: item.scenario,
    traceId: item.execution.traceId ?? item.traceId ?? '', runId: run?.id, execution: item.execution,
  }));
}

function exportedUatEvidence(files) {
  return files.map(({ id, caseId, runId, name, sha256, size, executionId }) => ({
    id, caseId, runId, executionId, name, sha256, size, path: `materials/uatEvidence/${id}-${name}`,
  }));
}

function validateRequest(request, port) {
  const hosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
  if (!hosts.has(request.headers.host)) throw new DomainError('访问地址无效。', 403);
  const origin = request.headers.origin;
  const entryNavigation = request.method === 'GET' && request.headers['sec-fetch-mode'] === 'navigate'
    && request.headers['sec-fetch-dest'] === 'document' && ['/', '/index.html'].includes(new URL(request.url, 'http://localhost').pathname);
  if ((origin && ![...hosts].some(host => origin === 'http://' + host))
    || (request.headers['sec-fetch-site'] === 'cross-site' && !entryNavigation)) {
    throw new DomainError('仅接受本地工作台请求。', 403);
  }
  if (request.method !== 'GET' && !origin) throw new DomainError('请从工作台页面提交。', 403);
}

function errorResponse(response, error) {
  const expected = error instanceof DomainError;
  response.writeHead(expected ? error.status || 422 : 500, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(json({ error: expected ? error.message : '操作未完成，请检查本地工作目录或稍后重试。', details: expected ? error.details || [] : [] }));
}

function safeMessage(value) {
  return String(value).replace(/([?&](?:token|access_token|password|secret)=)[^&\s]+/gi, '$1[REDACTED]')
    .replace(/((?:authorization|password|authToken|privateKey)\s*[=:]\s*)[^\s,]+/gi, '$1[REDACTED]').slice(0, 1000);
}

function commandAvailable(command, args) {
  try { return spawnSync(command, args, { stdio: 'ignore', timeout: 5000 }).status === 0; }
  catch { return false; }
}

function run(command, args, cwd, timeout = 180000, signal) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, shell: false, stdio: ['ignore', 'pipe', 'pipe'], signal });
    let stdout = '', stderr = '', settled = false;
    const timer = setTimeout(() => { child.kill('SIGTERM'); finish(new Error('The build timed out.')); }, timeout);
    const finish = (error, result) => {
      if (settled) return;
      settled = true; clearTimeout(timer);
      error ? reject(error) : resolve(result);
    };
    child.stdout.on('data', chunk => { stdout = (stdout + chunk).slice(-512000); });
    child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-128000); });
    child.on('error', error => finish(error));
    child.on('exit', code => {
      if (code === 0) finish(null, { stdout, stderr });
      else {
        const lines = (stdout + '\n' + stderr).split('\n').filter(line => /ERROR|Exception|Error:|not found|failed/i.test(line));
        finish(new Error(safeMessage(lines.slice(0, 5).join('\n') || `Command exited with status ${code}.`)));
      }
    });
  });
}

async function directoryEntries(root, prefix = '') {
  const result = [];
  for (const entry of await readdir(path.join(root, prefix), { withFileTypes: true })) {
    if (['target', '.git', '.idea', '.DS_Store'].includes(entry.name) || entry.isSymbolicLink()) continue;
    const relative = path.posix.join(prefix, entry.name);
    if (entry.isDirectory()) result.push(...await directoryEntries(root, relative));
    else if (entry.isFile()) result.push({ name: relative, data: await readFile(path.join(root, relative)) });
  }
  return result;
}

async function body(request, limit = 256 * 1024) {
  const chunks = []; let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > limit) throw new DomainError('文件或表单超过大小限制。', 413);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function input(request, limit) {
  if (!String(request.headers['content-type'] || '').startsWith('application/json')) throw new DomainError('请使用 JSON 表单。', 415);
  try {
    const value = JSON.parse((await body(request, limit)).toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new DomainError('表单需要有效的 JSON 对象。');
    return value;
  }
  catch (error) { if (error instanceof DomainError) throw error; throw new DomainError('表单格式无效。', 400); }
}

function download(response, bytes, name, contentType = 'application/octet-stream') {
  response.writeHead(200, {
    'Content-Type': contentType, 'Content-Length': bytes.length,
    'Content-Disposition': `attachment; filename="${name.replace(/[^a-zA-Z0-9_.-]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name)}`,
    'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
  });
  response.end(bytes);
}

/** An isolated flow owns its queue, build children, materials and internal readiness. */
async function createProjectEngine({ workspace, runtime: runtimeOverride, resolvePort, executeRequest, listDesktopTools, launchDesktop, initialProjectId, namespaced = false }) {
  workspace = path.resolve(workspace);
  if (workspace === SKILL_ROOT || workspace.startsWith(SKILL_ROOT + path.sep)) {
    throw new Error('Choose a workspace outside the Skill installation directory.');
  }
  await mkdir(workspace, { recursive: true });
  await mkdir(path.join(workspace, 'uploads'), { recursive: true });
  const stateFile = path.join(workspace, 'project.json');
  let project;
  try { project = migrateProject(JSON.parse(await readFile(stateFile, 'utf8'))); }
  catch (error) {
    if (error.code !== 'ENOENT') throw new Error('Cannot read the saved workspace. Choose a different workspace or restore its project.json.');
    project = createProject();
    if (initialProjectId) project.id = initialProjectId;
  }
  if (initialProjectId && project.id !== initialProjectId) throw new Error('The flow directory does not match its saved project ID.');
  if (!PROJECT_ID.test(project.id)) throw new Error('Invalid saved project ID.');
  project.createdAt ||= new Date().toISOString();
  project.updatedAt ||= project.createdAt;
  const apiPrefix = namespaced ? `/api/projects/${project.id}` : '';
  const lockFile = path.join(workspace, 'workbench.lock');
  const lease = json({ pid: process.pid, token: randomUUID() });
  for (let attempt = 0; ; attempt++) {
    try {
      const handle = await open(lockFile, 'wx', 0o600);
      await handle.writeFile(lease); await handle.close(); break;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      let owner;
      try { owner = JSON.parse(await readFile(lockFile, 'utf8')); } catch { /* stale/incomplete lock */ }
      let alive = false;
      if (Number.isInteger(owner?.pid) && owner.pid > 0) {
        try { process.kill(owner.pid, 0); alive = true; } catch (probe) { alive = probe.code !== 'ESRCH'; }
      }
      if (alive || attempt > 0) throw new Error('This workspace is already in use by a running workbench. Open its existing Chrome window.');
      await unlink(lockFile).catch(error => { if (error.code !== 'ENOENT') throw error; });
    }
  }
  const releaseLock = async () => {
    try { if (await readFile(lockFile, 'utf8') === lease) await unlink(lockFile); } catch { /* already released */ }
  };
  if (project.generation.status === 'running') {
    project.generation.status = 'failed';
    project.generation.message = '上次生成已中断，请重新生成。';
  }
  const runtime = { ...(runtimeOverride || {
    cliReady: existsSync(CLI_JAR),
    javaReady: commandAvailable(javaCommand, ['-version']),
  }), workspace, sdkVersion: SDK_VERSION, cliLauncher: path.join(CLI_ROOT, 'bin/aci') };
  const lifecycle = new AbortController();
  const runningCases = new Set();
  const runningChainRequests = new Set();
  let closing = false;
  let queue = Promise.resolve();
  const persist = async () => {
    const temporary = stateFile + '.tmp';
    await writeFile(temporary, json(project), { mode: 0o600 }); await rename(temporary, stateFile);
  };
  const transaction = action => {
    const pending = queue.then(async () => {
      if (closing) throw new DomainError('工作台正在关闭。', 503);
      const before = structuredClone(project);
      let undoFiles;
      try {
        const result = await action(undo => { undoFiles = undo; });
        if (json(before) !== json(project)) {
          project.updatedAt = new Date().toISOString();
          await persist();
        }
        return result;
      }
      catch (error) {
        project = before;
        if (undoFiles) await undoFiles();
        throw error;
      }
    });
    queue = pending.catch(() => {}); return pending;
  };
  const publicFile = ({ storagePath, ...file }) => ({ ...file,
    ...(apiPrefix && file.url?.startsWith('/api/') ? { url: apiPrefix + file.url.slice(4) } : {}),
  });
  const publicState = () => {
    const { runs = [], retiredCases, archivedExecutions, notificationEvidence, currencyTasks, ...uat } = project.uat;
    const snapshot = structuredClone({ ...project, uat });
    if (currencyTasks) snapshot.uat.currencyTasks = currencyTasks.map(({execution, ...task}) => ({...task}));
    const retiredIds = new Set((retiredCases || []).map(item => item.id));
    snapshot.delivery.files = snapshot.delivery.files.filter(file => !file.runId && !retiredIds.has(file.caseId)).map(publicFile);
    snapshot.generation.files = snapshot.generation.files.map(publicFile);
    snapshot.readiness = readiness(project);
    if (!snapshot.readiness.generation) for (const file of snapshot.generation.files) delete file.url;
    for (const entry of snapshot.sdkHistory || []) {
      for (const file of entry.generation?.files || []) delete file.url;
    }
    const ready = snapshot.readiness.uatReady;
    snapshot.uatEnvironment = { status: ready ? 'ready' : 'waiting', readyAt: ready ? project.uatEnvironment.readyAt : null,
      revision: ready ? project.uatEnvironment.fingerprint : '' };
    // Internal configuration is not an external developer workflow step.
    snapshot.history = snapshot.history.filter(item => !/部署/.test(item.message)).map(item => ({ ...item, message: String(item.message || '').replaceAll('iPay', 'Antom') }));
    delete snapshot.deployment;
    snapshot.reviewContext = reviewContext(project);
    snapshot.readiness.uatEvidenceRevision = snapshot.readiness.uatRecordable ? uatEvidenceFingerprint(project) : '';
    snapshot.uat.checkoutApi = checkoutApiFor(snapshot.scope);
    snapshot.uat.notifications = currentNotificationTasks(project);
    snapshot.uat.scenarios = buildUatChains(snapshot.uat.cases);
    snapshot.uat.runs = runs.map(run => summarizeScenarioRun(project, run));
    // Keep the editable single-interface draft independent from the latest scenario exchange.
    const uatScenarioExecutions = Object.fromEntries((runs.length ? currentUatCases(project) : [])
      .filter(item => item.runId && item.execution)
      .map(item => [item.id, item.execution]));
    return { project: snapshot, runtime, uatScenarioExecutions, deliveryFingerprint: deliveryFingerprint() };
  };
  const runFiles = run => project.delivery.files.filter(file => file.kind === 'uatEvidence' && file.runId === run.id);
  const publicRun = run => ({ ...structuredClone(run), ...summarizeScenarioRun(project, run),
    scenario: structuredClone(run.scenario), files: runFiles(run).map(publicFile),
  });
  const event = message => {
    project.history.unshift({ id: randomUUID(), time: new Date().toISOString(), message });
    project.history = project.history.slice(0, 100);
  };
  const invalidateHandoff = () => {
    project.delivery.status = 'draft'; project.delivery.submittedAt = null;
    resetUatEnvironment(project);
  };
  const clearUatEnvironment = () => {
    if (project.uatEnvironment.status !== 'ready') return;
    resetUatEnvironment(project);
    event('UAT 环境准备中。');
  };
  const currentScannedArtifact = () => {
    const artifact = project.delivery.files.findLast(file => file.kind === 'adapter');
    if (!artifact || !Array.isArray(artifact.metadata?.interfaces) || artifact.sha256 !== deliveryArtifact(project)?.sha256) {
      throw new DomainError('请先选择并扫描交付 JAR。', 409);
    }
    return artifact;
  };
  const deliveryFingerprint = () => digest(json({ information: project.delivery.information
    ? normalizeDeliveryInformation(project.delivery.information) : null,
    merchantMapping: project.delivery.merchantMapping || '', notes: project.delivery.notes || '', keyReferences: project.delivery.keyReferences || [] }));
  const checkDeliveryVersion = request => {
    const expected = request.headers['if-match'];
    if (expected !== undefined && expected !== `"${deliveryFingerprint()}"`) {
      throw new DomainError('交付信息已更新。请载入最新交付信息后继续。', 412);
    }
  };
  const deliveryContext = artifact => ({
    projectId: project.id, artifactSha256: artifact.sha256, scopeRevision: project.revision,
    deliveryFingerprint: deliveryFingerprint(), information: project.delivery.information,
  });
  const normalizedScan = (information, metadata) => {
    try { return synchronizeDeliveryInformation(information, metadata); }
    catch (error) { throw new DomainError(error.message); }
  };
  const scanDeliveryDraft = (input, metadata) => {
    const information = normalizedScan(input, metadata);
    project.delivery.designSeed = seedDeliveryDesign(information, project.interfaceMapping, project.delivery.designSeed);
    return information;
  };
  // Only a workspace-local internal integration writes this manifest. There is
  // deliberately no browser API for marking a deployment or environment ready.
  const syncInternalReadiness = async () => {
    const filename = path.join(workspace, 'internal', 'uat-readiness.json');
    try {
      const info = await stat(filename);
      if (!info.isFile() || info.size > 2 * 1024 * 1024) { clearUatEnvironment(); return; }
      // A manifest from an earlier handoff cannot unlock a resubmission of the
      // same JAR with changed mappings, reports or key-handoff references.
      if (!project.delivery.submittedAt || info.mtimeMs < Date.parse(project.delivery.submittedAt)) { clearUatEnvironment(); return; }
      const record = JSON.parse(await readFile(filename, 'utf8'));
      const candidate = structuredClone(project);
      applyUatReadiness(candidate, record);
      const changed = project.uatEnvironment.fingerprint !== candidate.uatEnvironment.fingerprint;
      project = candidate;
      if (changed) event('UAT 环境已就绪。');
    } catch (error) {
      if (!(error instanceof DomainError) && !(error instanceof SyntaxError) && error.code !== 'ENOENT') throw error;
      clearUatEnvironment();
    }
  };
  try { await persist(); } catch (error) { await releaseLock(); throw error; }

  function handoffDocuments() {
    return new Map([
      ['integration-scope.json', Buffer.from(json(project.scope))],
      ['IMPLEMENTATION.md', Buffer.from(implementationPrompt(project.scope, project.spec.spi))],
    ]);
  }

  async function replaceFile(filename, data) {
    const temporary = filename + '.' + randomUUID() + '.tmp';
    await writeFile(temporary, data, { flag: 'wx', mode: 0o600 });
    try { await rename(temporary, filename); }
    catch (error) { await unlink(temporary).catch(() => {}); throw error; }
  }

  // Keep the generated code snapshot distinct from the directory the developer edits.
  async function refreshHandoff(onRollback) {
    if (!generatedForScope(project)) return;
    const file = project.generation.files.find(item => item.kind === 'source');
    if (!file) return;
    const output = await implementationDirectory(workspace, project);
    const artifact = project.spec.artifactId;
    const build = path.join(workspace, 'generated', project.generation.generationId);
    const original = path.join(build, artifact + '-source.zip');
    const alternate = path.join(build, artifact + '-references.zip');
    if (![original, alternate].includes(file.storagePath)) throw new DomainError('源码归档位置已变更，请重新生成。', 409);
    const snapshot = await open(path.join(path.dirname(output), path.basename(file.storagePath)), constants.O_RDONLY | constants.O_NOFOLLOW);
    let archive;
    try { archive = await snapshot.readFile(); } finally { await snapshot.close(); }
    if (digest(archive) !== file.sha256) throw new DomainError('源码归档已变更，请重新生成。', 409);
    const name = 'integration-scope.json';
    const data = Buffer.from(json(project.scope));
    const entryName = artifact + '/' + name;
    const {bytes, previous} = replaceZipFiles(archive, new Map([[entryName, data]]));
    const old = previous.get(entryName);
    if (!old) return;
    const destination = file.storagePath === original ? alternate : original;
    await replaceFile(destination, bytes);
    Object.assign(file, { storagePath: destination, size: bytes.length, sha256: digest(bytes) });

    // Update the unpacked copy only while it still matches the workbench's snapshot.
    const filename = path.join(output, name);
    const handle = await open(filename, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK).catch(error => {
      if (error.code !== 'ENOENT' && error.code !== 'ELOOP') throw error;
    });
    if (!handle) return;
    try {
      const info = await handle.stat();
      if (!info.isFile() || info.size !== old.length || !(await handle.readFile()).equals(old)) return;
    } finally { await handle.close(); }
    await replaceFile(filename, data);
    onRollback(() => replaceFile(filename, old));
  }

  async function generate({ spec, revision, requestId }) {
    const generationId = randomUUID();
    const directory = path.join(workspace, 'generated', generationId);
    try {
      await mkdir(directory, { recursive: true });
      const config = path.join(directory, 'intake-spec.json');
      const output = path.join(directory, spec.artifactId);
      await writeFile(config, json(spec));
      const args = ['-jar', CLI_JAR, 'init', '--spi-only', '--config', config, '--output', output, '--json'];
      const plan = JSON.parse((await run(javaCommand, [...args, '--dry-run'], workspace, 180000, lifecycle.signal)).stdout);
      if (plan.status !== 'planned') throw new Error('The CLI did not return a valid generation plan.');
      const generated = JSON.parse((await run(javaCommand, args, workspace, 180000, lifecycle.signal)).stdout);
      if (generated.status !== 'generated') throw new Error('The CLI did not confirm generation.');
      if (generated.sdkVersion !== SDK_VERSION || generated.sdkSha256 !== SDK_SHA256) {
        throw new Error(`生成工程的 SDK 与工作台的 AIS SDK ${SDK_VERSION} 不一致，请重新安装完整 Skill。`);
      }
      const sourceEntries = await directoryEntries(output);
      const normalizedSpec = path.join(output, 'adapter-spec.json');
      const specBytes = await readFile(normalizedSpec);
      await transaction(async () => {
        if (project.revision !== revision || project.generation.requestId !== requestId) return;
        for (const [name, data] of handoffDocuments()) {
          await replaceFile(path.join(output, name), data);
          sourceEntries.push({name, data});
        }
        const source = createZip(sourceEntries.map(entry => ({ ...entry, name: `${spec.artifactId}/${entry.name}` })));
        const sourcePath = path.join(directory, `${spec.artifactId}-source.zip`);
        await writeFile(sourcePath, source);
        const files = [
          { name: `${spec.artifactId}-source.zip`, kind: 'source', size: source.length, sha256: digest(source), url: '/api/download/source', storagePath: sourcePath },
          { name: 'adapter-spec.json', kind: 'spec', size: specBytes.length, url: '/api/download/spec', storagePath: normalizedSpec },
        ];
        project.generation = { status: 'ready', message: '源码工程已生成。', files, requestId, generationId, createdAt: new Date().toISOString(),
          implementationFile: sourceEntries.find(entry => entry.name.includes('/spi/') && entry.name.endsWith('.java'))?.name,
          methods: generated.methods, templateVersion: generated.templateVersion,
          sdkVersion: generated.sdkVersion, sdkSha256: generated.sdkSha256, verification: 'not-run' };
        event('已生成开发脚手架，正式交付须完成本地开发与验收。');
      });
    } catch (error) {
      if (closing) return;
      await transaction(() => {
        if (project.revision !== revision || project.generation.requestId !== requestId) return;
        project.generation.status = 'failed'; project.generation.message = safeMessage(error.message); event('脚手架生成未完成。');
      });
    }
  }

  const handle = async (request, response, routedPrefix = apiPrefix) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('Cache-Control', 'no-store');
    try {
      validateRequest(request, resolvePort());
      const url = new URL(request.url, `http://${request.headers.host}`);
      const route = routedPrefix ? '/api' + url.pathname.slice(routedPrefix.length) : url.pathname;
      const send = (status = 200, value = publicState()) => {
        response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }); response.end(json(value));
      };
      if (request.method === 'GET' && route === '/api/state') { await transaction(syncInternalReadiness); send(); return; }
      if (request.method === 'GET' && route === '/api/health') {
        response.writeHead(200, { 'Content-Type': 'application/json' }); response.end(json({ status: 'ok', ...runtime })); return;
      }
      if (request.method === 'GET' && route === '/api/implementation-handoff') {
        await queue;
        if (!generatedForScope(project)) throw new DomainError('请先按所选渠道能力生成 SPI 工程。', 409);
        const directory = await implementationDirectory(workspace, project);
        send(200, {directory, prompt: await readImplementationPrompt(directory),
          requestId: project.generation.requestId, launchMode: 'desktop', tools: await listDesktopTools()});
        return;
      }
      if (request.method === 'POST' && route === '/api/implementation-desktop') {
        await queue;
        const data = await input(request);
        if (!generatedForScope(project) || data.requestId !== project.generation.requestId) {
          throw new DomainError('工程已变更，请刷新后打开桌面应用。', 409);
        }
        if (!supportsImplementationDesktop(data.tool)) throw new DomainError('请选择支持的桌面应用。');
        const directory = await implementationDirectory(workspace, project);
        const {mode} = await launchDesktop(data.tool, directory);
        send(200, {launched:true, mode});
        return;
      }
      if (request.method === 'GET' && route.startsWith('/api/download/')) {
        await queue;
        const file = project.generation.files.find(item => item.kind === route.slice('/api/download/'.length));
        if (!file) throw new DomainError('文件尚未生成。', 404);
        if (!generatedForScope(project)) throw new DomainError(`请按当前接入范围和 AIS SDK ${SDK_VERSION} 重新生成开发包。`, 409);
        download(response, await readFile(file.storagePath), file.name, file.kind === 'source' ? 'application/zip' : 'application/octet-stream'); return;
      }
      if (request.method === 'GET' && route.startsWith('/api/files/')) {
        const file = project.delivery.files.find(item => item.id === route.slice('/api/files/'.length));
        if (!file) throw new DomainError('附件不存在。', 404);
        download(response, await readFile(file.storagePath), file.name); return;
      }
      if (request.method === 'POST' && route === '/api/uat/notification-evidence') {
        const evidence = await input(request);
        await transaction(async () => {
          await syncInternalReadiness();
          const record = recordNotificationEvidence(project, evidence);
          if (record.id !== evidence.expectedEvidenceId) event('已登记通知验证凭据。');
        });
        send(); return;
      }
      if (request.method === 'POST' && route === '/api/uat/runs') {
        const { scenarioId } = await input(request);
        const runId = await transaction(async () => {
          await syncInternalReadiness();
          return createScenarioRun(project, scenarioId).id;
        });
        send(201, { ...publicState(), runId }); return;
      }
      const runRoute = route.match(/^\/api\/uat\/runs\/([^/]+)(\/export)?$/);
      if (request.method === 'GET' && runRoute) {
        const runId = decodeURIComponent(runRoute[1]);
        if (!runRoute[2]) {
          const run = await transaction(async () => {
            await syncInternalReadiness();
            return publicRun(getScenarioRun(project, runId));
          });
          send(200, { run }); return;
        }
        const exported = await transaction(async () => {
          await syncInternalReadiness();
          const run = getScenarioRun(project, runId);
          const summary = summarizeScenarioRun(project, run);
          if (!summary.canExport) throw new DomainError('当前运行尚无执行记录。', 409);
          const executions = exportedExecutions(latestUatExecutions(project, run));
          const executionIds = new Set(executions.map(item => item.execution.id));
          const attachments = runFiles(run).filter(file => executionIds.has(file.executionId));
          const evidencePath = file => `materials/uatEvidence/${file.id}-${file.name}`;
          const entries = [
            { name: 'README.txt', data: 'This ZIP contains one local UAT scenario run. Share it with the Antom team through your offline handoff process.\n' },
            { name: 'uat/summary.json', data: json({ ...summary, flowId: project.id, exportedAt: new Date().toISOString(),
              executionCount: executions.length, executionPolicy: run.scope?.paymentType === 'mixed' ? 'latest-per-interface-and-payment-family' : 'latest-per-interface' }) },
            { name: 'uat/scenario.json', data: json(run.scenario) },
            { name: 'uat/cases.json', data: json(executions) },
            { name: 'uat/coverage.json', data: json(run.cases.map(caseCoverage)) },
            { name: 'uat/scope.json', data: json(run.scope) },
            { name: 'uat/environment.json', data: json({ ...run.environment, artifactSha256: run.artifactSha256,
              scopeFingerprint: run.scopeFingerprint, evidenceRevision: run.uatEvidenceRevision }) },
            { name: 'uat/evidence.json', data: json(exportedUatEvidence(attachments)) },
          ];
          for (const file of attachments) entries.push({ name: evidencePath(file), data: await readFile(file.storagePath) });
          return { archive: createZip(entries), name: `aci-${run.scope.institutionCode || 'project'}-uat-${run.id}.zip` };
        });
        download(response, exported.archive, exported.name, 'application/zip'); return;
      }
      if (request.method === 'GET' && route === '/api/export') {
        const type = url.searchParams.get('type');
        if (!['project', 'delivery', 'delivery-bundle', 'uat', 'uat-run'].includes(type)) throw new DomainError('请选择导出材料类型。');
        if (type === 'delivery' || type === 'delivery-bundle') {
          const exported = await transaction(async () => {
            checkDeliveryVersion(request);
            const artifact = project.delivery.files.findLast(file => file.kind === 'adapter');
            const missing = [...readiness(project).deliveryMissing];
            if (!Array.isArray(artifact?.metadata?.interfaces) || !artifact.metadata.interfaces.length) missing.push('请先扫描交付 JAR');
            if (missing.length) throw new DomainError('请补全交付信息后再打包。', 422, [...new Set(missing)]);
            const fileStem = `${project.scope.institutionCode || 'project'}-delivery`;
            if (type === 'delivery') {
              submitDelivery(project);
              return { bytes:Buffer.from(deliveryCsv(project),'utf8'), name:fileStem+'.csv', mime:'text/csv; charset=utf-8' };
            }
            const current = currentScannedArtifact();
            const stored = path.join(workspace, 'uploads', current.id+'.jar');
            if (!PROJECT_ID.test(current.id)) throw new DomainError('交付 JAR 记录无效，请重新选择制品。',409);
            let jar;
            try {
              const handle = await open(stored, constants.O_RDONLY | constants.O_NOFOLLOW);
              try {
                const file = await handle.stat();
                if (!file.isFile() || file.size !== current.size || file.size > LIMIT) throw new Error('Unexpected artifact');
                jar = await handle.readFile();
              } finally { await handle.close(); }
            } catch { throw new DomainError('交付 JAR 缺失或已变更，请重新选择制品。',409); }
            if (digest(jar) !== current.sha256) throw new DomainError('交付 JAR 校验值已变化，请重新选择制品。',409);
            submitDelivery(project);
            const csv = Buffer.from(deliveryCsv({...project, delivery:{...project.delivery,files:[current]}}),'utf8');
            const manifest = {
              schemaVersion:1, flowId:project.id, institutionCode:project.scope.institutionCode,
              engineeringRevision:project.revision, submittedAt:project.delivery.submittedAt,
              scopeFingerprint:verificationScopeFingerprint(project), checkoutMethods:uatMethods(project.scope),
              notificationEvents:notificationTasks(project.scope).map(task=>task.id),
              artifactVersion:project.delivery.information.adapter.version, sdkVersion:project.delivery.information.sdkVersion,
              sdkVersionSource:scannedSdkVersions(current.metadata).length ? 'jar' : 'developer',
              files:[{name:current.name,sha256:current.sha256,size:jar.length},{name:'delivery.csv',sha256:digest(csv),size:csv.length}],
            };
            return {name:fileStem+'.zip',mime:'application/zip',bytes:createZip([
              {name:current.name,data:jar},{name:'delivery.csv',data:csv},{name:'manifest.json',data:json(manifest)},
            ])};
          });
          download(response, exported.bytes, exported.name, exported.mime);
          return;
        }
        const uatExport = type === 'uat' || type === 'uat-run';
        const exported = await transaction(async () => {
          if (type === 'project') checkDeliveryVersion(request);
          await syncInternalReadiness();
          const state = readiness(project);
          if (type === 'uat' && !state.uat) throw new DomainError('请先在已就绪环境中补齐本次接口的验证证据。', 409);
          if (type === 'uat-run' && !state.uatRunExportable) throw new DomainError('当前流程尚无执行记录。', 409);
          const name = `aci-${project.scope.institutionCode || 'project'}-${type}.zip`;
          const formalArchive = path.join(workspace,'uat-review.zip');
          if (type === 'uat') {
            if (project.uat.exportSha256) {
              let existing;
              try { existing = await readFile(formalArchive); } catch (error) { if (error.code !== 'ENOENT') throw error; }
              if (existing && digest(existing) === project.uat.exportSha256) return {archive:existing,name};
              project.review = createProject().review;
            }
            project.uat.exportedAt = new Date().toISOString(); delete project.uat.exportSha256;
          }
          const snapshot = publicState().project;
          const entries = [{ name: 'README.txt', data: uatExport
            ? 'ACI local UAT records. Share this ZIP with the Antom team through your offline handoff process. Test results require Antom confirmation.\n'
            : 'ACI local collaboration record. UAT evidence and review records require Antom confirmation. No private or symmetric key values belong in this archive.\n' }];
          const visibleFiles = new Set(snapshot.delivery.files.map(file => file.id));
          let attachments = project.delivery.files.filter(file => visibleFiles.has(file.id));
          if (type === 'project') {
            entries.push({ name: 'delivery.csv', data: deliveryCsv(project) });
            snapshot.uat.runs = structuredClone(project.uat.runs || []);
            if (project.uat.retiredCases?.length) snapshot.uat.retiredCases = structuredClone(project.uat.retiredCases);
            if (project.uat.archivedExecutions?.length) snapshot.uat.archivedExecutions = structuredClone(project.uat.archivedExecutions);
            if (project.uat.currencyTasks?.length) snapshot.uat.currencyTasks = project.uat.currencyTasks;
            if (project.uat.notificationEvidence?.length) snapshot.uat.notificationEvidence = structuredClone(project.uat.notificationEvidence);
            attachments = project.delivery.files;
            snapshot.delivery.files = attachments.map(publicFile);
          }
          if (uatExport) {
            const coverage = type === 'uat' ? formalUatCases(project) : currentUatCases(project);
            const notifications = currentNotificationTasks(project);
            const executions = type === 'uat' || notifications.length
              ? exportedExecutions(coverage.filter(item => item.execution).map(item => ({item, run:item.runId ? {id:item.runId} : undefined})))
              : exportedExecutions(latestUatExecutions(project));
            const records = notifications.map(task => task.evidence).filter(Boolean);
            const executionIds = new Set(executions.map(item => item.execution.id));
            for (const task of project.uat.currencyTasks || []) if (task.execution) executionIds.add(task.execution.id);
            const executedCases = coverage.filter(item => item.execution).length;
            const responseCases = coverage.filter(hasUatResponse).length;
            const environment = project.uatEnvironment;
            const artifact = deliveryArtifact(project);
            const evidenceRevision = uatEvidenceFingerprint(project);
            attachments = project.delivery.files.filter(file => file.kind === 'uatEvidence' && executionIds.has(file.executionId));
            const coverageRecords = [...coverage.map(caseCoverage), ...notifications.map(({id,title,method,event,evidence}) =>
              ({ id, title, capability:method, event, source:evidence?.source, evidenceId:evidence?.id }))];
            if (notifications.length) entries.push({name:'uat/notification-evidence.json', data:json(records)});
            if (type === 'uat') {
              snapshot.uat.cases = coverageRecords;
              delete snapshot.uat.runs;
              snapshot.delivery.files = [...snapshot.delivery.files.filter(file => file.kind !== 'uatEvidence'), ...attachments.map(publicFile)];
            }
            entries.push(
              { name: 'uat/summary.json', data: json({ flowId: project.id, institutionCode: project.scope.institutionCode,
                exportedAt: new Date().toISOString(), exportType: type, executedCases, responseCases,
                totalCases: coverageRecords.length, ...(notifications.length ? {notificationEvidenceCount:records.length} : {}), confirmedEnvironment: state.uatReady,
                executionCount: executions.length, executionPolicy: project.scope.paymentType === 'mixed' ? 'latest-per-interface-and-payment-family' : 'latest-per-interface' }) },
              { name: 'uat/cases.json', data: json(executions) },
              { name: 'uat/coverage.json', data: json(coverageRecords) },
              ...(project.uat.currencyTasks?.length?[{name:'uat/currency-coverage.json',data:json(project.uat.currencyTasks)}]:[]),
              { name: 'uat/scope.json', data: json(snapshot.scope) },
              { name: 'uat/environment.json', data: json({ ...snapshot.uatEnvironment,
                artifactSha256: artifact?.sha256, scopeFingerprint: verificationScopeFingerprint(project),
                fingerprint: environment.fingerprint, evidenceRevision }) },
              { name: 'uat/evidence.json', data: json(exportedUatEvidence(attachments)) },
            );
          }
          if (type !== 'uat-run') entries.unshift({ name: 'project.json', data: json(snapshot) });
          for (const file of attachments) {
            entries.push({ name: `materials/${file.kind}/${file.id}-${file.name}`, data: await readFile(file.storagePath) });
          }
          const archive = createZip(entries);
          if (type === 'uat') {
            await writeFile(formalArchive+'.tmp',archive,{mode:0o600});
            await rename(formalArchive+'.tmp',formalArchive);
            project.uat.exportSha256 = digest(archive);
            event('已导出 UAT 验证包，等待 Antom 二次复核。');
          }
          return { archive, name };
        });
        download(response, exported.archive, exported.name, 'application/zip'); return;
      }
      if (request.method === 'POST' && route === '/api/scope') {
        const data = await input(request);
        const { scope, spec } = validateScope(data.scope);
        await transaction(async onRollback => {
          if (JSON.stringify(scope) !== JSON.stringify(project.scope)) {
            const previousVersion = project.scopeVersion ?? project.revision;
            if (data.expectedRevision !== undefined && data.expectedRevision !== previousVersion) {
              throw new DomainError('接入配置已在其他窗口更新，请重新载入后再修改。', 409);
            }
            const impact = project.spec ? scopeImpact(project.scope,scope) : 'engineering';
            if (impact === 'engineering' && project.generation.status === 'running') throw new DomainError('正在生成，请稍后修改工程范围。', 409);
            const scopeVersion=previousVersion+1;
            if (impact !== 'engineering') {
              const notesChanged = json(project.scope.unifiedEventRules ?? {}) !== json(scope.unifiedEventRules ?? {});
              project.verificationName ??= project.scope.displayName;
              project.verificationEventRules ??= project.scope.unifiedEventRules;
              if (impact==='uat') updateVerificationScope(project,scope);
              else project.scope=scope;
              project.scopeVersion=scopeVersion;
              if (notesChanged) await refreshHandoff(onRollback);
              const messages = { uat:'已更新 UAT 验证范围。', display:'已更新渠道名称。', reference:'已更新通知识别参考说明。' };
              event(messages[impact]);
              return;
            }
            const { history, id, createdAt, sdkHistory, contractSdkVersion, contractSdkSha256, interfaceMapping } = project;
            const revision = project.revision + 1;
            const retained = interfaceMapping && project.spec && scope.institutionCode === project.scope.institutionCode
              ? rebaseInterfaceMapping(interfaceMapping, project.spec.spi, spec.spi, project.scope, scope) : null;
            const migratedMaterials = (sdkHistory?.length || outdatedBindingScope(project.scope)) && scope.institutionCode === project.scope.institutionCode
              ? { generation: project.generation, delivery: project.delivery } : null;
            const { runs = [], retiredCases = [], notificationEvidence = [] } = project.uat;
            const archivedExecutions = preserveUatExecutions(project);
            const executionIds = new Set(archivedExecutions.map(item => item.execution.id));
            const retiredIds = new Set(retiredCases.map(item => item.id));
            const evidence = project.delivery.files.filter(file => file.runId || retiredIds.has(file.caseId) || executionIds.has(file.executionId));
            project = { ...createProject(), id, revision, scopeVersion, scope, spec, history, createdAt };
            if (retained) project.interfaceMapping = {...retained, revision:(interfaceMapping.revision ?? 0)+1};
            if (sdkHistory) project.sdkHistory = sdkHistory;
            if (contractSdkVersion) project.contractSdkVersion = contractSdkVersion;
            if (contractSdkSha256) project.contractSdkSha256 = contractSdkSha256;
            project.uat.runs = runs;
            if (notificationEvidence.length) project.uat.notificationEvidence=notificationEvidence;
            if (retiredCases.length) project.uat.retiredCases = retiredCases;
            if (archivedExecutions.length) project.uat.archivedExecutions = archivedExecutions;
            project.delivery.files = evidence;
            if (migratedMaterials) {
              project.generation = { ...migratedMaterials.generation, status: 'idle' };
              project.delivery = { ...migratedMaterials.delivery, status: 'draft', submittedAt: null };
            }
            project.uat.cases = createCases(scope); event('已保存接入场景，后续材料按此版本维护。');
          }
        }); send(); return;
      }
      if (request.method === 'POST' && route === '/api/interface-mapping') {
        const data = await input(request, 2 * 1024 * 1024);
        assertSafeContent(data);
        const catalog = await loadContracts();
        await transaction(() => {
          const previous = project.interfaceMapping;
          const mappingRevision = previous?.revision ?? 0;
          if (data.expectedRevision !== project.revision || data.expectedMappingRevision !== mappingRevision) {
            throw new DomainError('接入场景或接口映射已更新，请刷新后重试。', 409);
          }
          const { spec } = validateScope(project.scope);
          if (previous?.schemaVersion === 2 && data.schemaVersion !== 2) {
            throw new DomainError('请刷新工作台后按报文方向保存映射。', 409);
          }
          const mapping = normalizeInterfaceMapping(data, spec.spi, catalog, previous);
          if (mapping.schemaVersion === previous?.schemaVersion && mapping.status === previous?.status && JSON.stringify(mapping.interfaces) === JSON.stringify(previous.interfaces)) return;
          // Older clients may still save their notes. These have their own revision.
          project.interfaceMapping = { ...mapping, revision: mappingRevision + 1 };
        }); send(); return;
      }
      if (request.method === 'POST' && route === '/api/interface-mapping/preview') {
        // The JSON envelope can escape each source byte into up to six characters.
        const { method, direction, format = 'auto', content, operation } = await input(request, 800 * 1024);
        if (!project.spec?.spi.includes(method) || !['request', 'response'].includes(direction)) {
          throw new DomainError('请选择当前接入范围内的 SPI 和报文类型。');
        }
        if (typeof content !== 'string' || !content.trim()) throw new DomainError('请粘贴示例或选择接口文档。');
        if (Buffer.byteLength(content, 'utf8') > 128 * 1024) throw new DomainError('导入内容不能超过 128 KB。', 413);
        if (!['auto', 'example', 'schema', 'markdown'].includes(format)
          || (operation !== undefined && (typeof operation !== 'string' || operation.length > 300))) {
          throw new DomainError('请选择正确的导入格式或接口。');
        }
        // A notification flows into the adapter as the institution API request, with its ACK as the response.
        let documentDirection = direction;
        if (method.startsWith('notify')) documentDirection = direction === 'response' ? 'request' : 'response';
        try {
          send(200, parseMappingImport({ source: content, format, direction: documentDirection, operation }));
        } catch (error) {
          if (error instanceof MappingImportError) throw new DomainError(error.message);
          throw error;
        }
        return;
      }
      if (request.method === 'POST' && route === '/api/generate') {
        const noBody = !request.headers['transfer-encoding'] && !Number(request.headers['content-length']);
        const data = noBody ? {} : await input(request);
        if (data.mode !== undefined && !['base','mapped'].includes(data.mode)) throw new DomainError('请选择有效的骨架生成模式。');
        if (data.requestId !== undefined && (typeof data.requestId !== 'string' || !PROJECT_ID.test(data.requestId))) {
          throw new DomainError('生成请求标识无效。');
        }
        const snapshot = await transaction(() => {
          const { scope, spec } = validateScope(project.scope);
          if (data.expectedRevision !== undefined && data.expectedRevision !== project.revision) {
            throw new DomainError('接入范围已更新，请刷新后生成。', 409);
          }
          if (data.requestId && data.requestId === project.generation.requestId && ['running','ready'].includes(project.generation.status)) return null;
          if (project.generation.status === 'running') throw new DomainError('脚手架正在生成。', 409);
          if (!runtime.cliReady) throw new DomainError('安装包缺少 ACI CLI，请重新安装渠道集成 Skill。', 409);
          if (!runtime.javaReady) throw new DomainError('请安装 Java 或设置 JAVA_HOME 后重新打开工作台。', 409);
          if (scope.unifiedNotifications?.length) spec.unifiedNotifications = scope.unifiedNotifications;
          const requestId = data.requestId || randomUUID();
          project.generation = { status: 'running', message: '正在校验场景并生成源码…', files: [], createdAt: null, requestId };
          return { spec, revision: project.revision, requestId };
        });
        send(project.generation.status === 'ready' ? 200 : 202);
        if (snapshot) void generate(snapshot);
        return;
      }
      if (request.method === 'POST' && route === '/api/delivery') {
        const data = await input(request, 4 * 1024 * 1024); assertSafeContent(data);
        if (!Array.isArray(data.keyReferences) || data.keyReferences.length > 30
          || data.keyReferences.some(item => !item || typeof item !== 'object' || Array.isArray(item))) throw new DomainError('密钥交付清单格式无效。');
        const normalized = {
          keyReferences: data.keyReferences.map(item => Object.fromEntries(['id', 'purpose', 'environment', 'format', 'handoffReference', 'status'].map(key => [key, String(item[key] || '').trim().slice(0, 2000)]))),
          merchantMapping: String(data.merchantMapping || '').trim().slice(0, 8000), notes: String(data.notes || '').trim().slice(0, 8000),
        };
        if (Object.hasOwn(data, 'information')) {
          try { normalized.information = normalizeDeliveryInformation(data.information); }
          catch (error) { throw new DomainError(error.message); }
        }
        await transaction(() => {
          checkDeliveryVersion(request);
          const artifact = project.delivery.files.findLast(file => file.kind === 'adapter' && file.metadata);
          if (artifact && normalized.information
            && (normalized.information.adapter.name !== artifact.name || normalized.information.adapter.sha256 !== artifact.sha256)) {
            throw new DomainError('制品信息与已上传的 JAR 不一致，请重新选择 JAR。');
          }
          if (artifact?.metadata?.interfaces && normalized.information) {
            normalized.information = normalizedScan(normalized.information, artifact.metadata);
          } else if (normalized.information) {
            normalized.information.dependencies = project.delivery.information?.dependencies || [];
          }
          const previous = json({ ...project.delivery, files: undefined });
          project.delivery = { ...project.delivery, ...normalized };
          if (previous !== json({ ...project.delivery, files: undefined })) { invalidateHandoff(); event('已更新交付信息，请重新提交交付材料。'); }
        }); send(); return;
      }
      if (request.method === 'GET' && route === '/api/delivery/analysis') {
        await queue;
        const artifact = currentScannedArtifact();
        send(200, { ...deliveryContext(artifact), artifact: { name: artifact.name, url: publicFile(artifact).url },
          interfaces: structuredClone(artifact.metadata.interfaces),
          dependencies: structuredClone(artifact.metadata.dependencies || []), classNames: [...(artifact.metadata.classNames || [])],
          merchantMapping: project.delivery.merchantMapping,
          notes: project.delivery.notes });
        return;
      }
      if (request.method === 'POST' && ['/api/delivery/scan', '/api/delivery/rescan'].includes(route)) {
        await input(request);
        await transaction(async () => {
          checkDeliveryVersion(request);
          const artifact = project.delivery.files.findLast(file => file.kind === 'adapter');
          if (!artifact) throw new DomainError('请先选择交付 JAR。', 409);
          const data = await readFile(artifact.storagePath);
          if (digest(data) !== artifact.sha256) throw new DomainError('本地 JAR 已变更，请重新选择。', 409);
          let metadata;
          try { metadata = { ...readJarMetadata(data), ...readJarImplementation(data) }; }
          catch { throw new DomainError('JAR 文件无法读取，请确认文件完整且为普通 JAR。'); }
          const previous = json(project.delivery.information);
          const information = project.delivery.information ? structuredClone(project.delivery.information) : createDeliveryInformation();
          information.adapter = { ...information.adapter, name: artifact.name, sha256: artifact.sha256,
            version: metadata.version || information.adapter.version, handoffReference: information.adapter.handoffReference || artifact.name };
          information.sdkVersion = metadata.sdkVersion || information.sdkVersion;
          information.implementationPackage = metadata.implementationPackage || information.implementationPackage;
          project.delivery.information = scanDeliveryDraft(information, metadata);
          assertSafeContent(project.delivery.information);
          artifact.metadata = metadata;
          if (previous !== json(project.delivery.information)) { invalidateHandoff(); event('已扫描交付 JAR 的接口与依赖。'); }
        });
        send(); return;
      }
      if (request.method === 'POST' && route === '/api/delivery/supplement') {
        const data = await input(request);
        assertSafeContent(data);
        await transaction(() => {
          const artifact = currentScannedArtifact();
          const context = deliveryContext(artifact);
          if (data.projectId !== context.projectId || data.scopeRevision !== context.scopeRevision
            || data.artifactSha256 !== context.artifactSha256 || data.deliveryFingerprint !== context.deliveryFingerprint) {
            throw new DomainError('流程、JAR 或草稿已变更。请重新复制 Prompt。', 409);
          }
          let plan;
          try { plan = planDeliverySupplement(data, context); }
          catch (error) { throw new DomainError(error.message); }
          if (plan.changes.length) {
            project.delivery.information = normalizedScan(plan.information, artifact.metadata);
            invalidateHandoff(); event('已导入接口交付信息。');
          }
        });
        send(); return;
      }
      if (request.method === 'POST' && route === '/api/delivery/assist') {
        const data = await input(request); assertSafeContent(data);
        const allowed = ['projectId', 'artifactSha256', 'scopeRevision', 'deliveryFingerprint', 'information', 'merchantMapping', 'notes'];
        if (!data || typeof data !== 'object' || Array.isArray(data) || Object.keys(data).some(key => !allowed.includes(key))) throw new DomainError('辅助填写内容格式无效。');
        const patch = data.information || {};
        if (!patch || typeof patch !== 'object' || Array.isArray(patch)
          || Object.keys(patch).some(key => !['interfaces', 'mapping', 'resultCodes', 'security'].includes(key))) throw new DomainError('仅支持补充接口、字段映射、结果码与安全规则。');
        await transaction(() => {
          const artifact = currentScannedArtifact();
          if (data.projectId !== project.id || data.artifactSha256 !== artifact.sha256 || data.scopeRevision !== project.revision || data.deliveryFingerprint !== deliveryFingerprint()) {
            throw new DomainError('交付内容或 JAR 已更新，请重新扫描后补充。', 409);
          }
          const information = normalizeDeliveryInformation(project.delivery.information);
          const methods = new Set(information.interfaces.map(row => row.method));
          for (const [key, rows] of Object.entries(patch)) {
            if (!Array.isArray(rows) || rows.length > 1000 || rows.some(row => !row || typeof row !== 'object' || Array.isArray(row))) throw new DomainError('辅助填写记录格式无效。');
            if (key === 'interfaces') {
              const seen = new Set();
              for (const row of rows) {
                if (!methods.has(row.method) || seen.has(row.method) || Object.keys(row).some(name => !['method', 'institutionApi', 'notes'].includes(name))) throw new DomainError('接口扫描信息不可修改。');
                seen.add(row.method);
                const target = information.interfaces.find(item => item.method === row.method);
                for (const field of ['institutionApi', 'notes']) if (Object.hasOwn(row, field)) {
                  if (typeof row[field] !== 'string' || row[field].length > 8000) throw new DomainError('接口补充内容格式无效。');
                  target[field] = row[field];
                }
              }
            } else if (key === 'security') {
              if (rows.some(row => !Array.isArray(row.methods) || !row.methods.length || row.methods.some(method => !methods.has(method)))) throw new DomainError('请选择已扫描的安全处理接口。');
              const replaced = new Set(rows.flatMap(row => row.methods));
              information.security = [...information.security.map(row => ({ ...row, methods: row.methods.filter(method => !replaced.has(method)) }))
                .filter(row => row.methods.length), ...rows];
            } else {
              if (rows.some(row => !methods.has(row.method))) throw new DomainError('请选择已扫描的接口。');
              const replaced = new Set(rows.map(row => row.method));
              information[key] = [...information[key].filter(row => !replaced.has(row.method)), ...rows];
            }
          }
          const previous = json({ information: project.delivery.information, merchantMapping: project.delivery.merchantMapping, notes: project.delivery.notes });
          project.delivery.information = normalizedScan(information, artifact.metadata);
          for (const field of ['merchantMapping', 'notes']) if (Object.hasOwn(data, field)) {
            if (typeof data[field] !== 'string' || data[field].length > 8000) throw new DomainError('交付说明格式无效。');
            project.delivery[field] = data[field].trim();
          }
          if (previous !== json({ information: project.delivery.information, merchantMapping: project.delivery.merchantMapping, notes: project.delivery.notes })) {
            invalidateHandoff(); event('已通过 Skill 补充交付信息。');
          }
        }); send(); return;
      }
      if (request.method === 'POST' && route === '/api/delivery/submit') {
        await input(request);
        await transaction(() => {
          const alreadySubmitted = project.delivery.status === 'submitted';
          submitDelivery(project);
          if (!alreadySubmitted) event('已提交开发交付，UAT 环境准备中。');
        }); send(); return;
      }
      if (request.method === 'POST' && route === '/api/files') {
        const kind = url.searchParams.get('kind');
        if (!FILE_KINDS.has(kind)) throw new DomainError('附件类型无效。');
        let name;
        try { name = decodeURIComponent(String(request.headers['x-file-name'] || '')); } catch { throw new DomainError('文件名无效。'); }
        name = path.basename(name.replaceAll('\\', '/')).replace(/[\r\n\u0000]/g, '').trim();
        const extension = path.extname(name).toLowerCase();
        if (!name || Buffer.byteLength(name) > 200 || !FILE_EXTENSIONS.has(extension) || (kind === 'adapter' && extension !== '.jar')) throw new DomainError('请上传受支持的材料文件；Adapter 需要 .jar 文件。');
        const data = await body(request, LIMIT);
        if (!data.length) throw new DomainError('不能上传空文件。');
        if (/-----BEGIN (?:RSA |EC |ENCRYPTED |OPENSSH )?PRIVATE KEY-----/.test(data.toString('latin1'))) throw new DomainError('请通过指定安全通道交付私钥；这里只登记交付引用。');
        if (['.json', '.md', '.txt', '.csv', '.xml', '.html'].includes(extension)) assertSafeContent(data.toString('utf8'));
        if (extension === '.jar' && (data.length < 4 || data.readUInt32LE(0) !== 0x04034b50)) throw new DomainError('JAR 文件格式无效。');
        const identifyArtifact = kind === 'adapter' && url.searchParams.get('metadata') === '1';
        let metadata;
        if (identifyArtifact) {
          try { metadata = { ...readJarMetadata(data), ...readJarImplementation(data) }; }
          catch { throw new DomainError('JAR 文件无法读取，请确认文件完整且为普通 JAR。'); }
        }
        const caseId = url.searchParams.get('caseId') || '';
        const runId = url.searchParams.get('runId') || '';
        if (runId && kind !== 'uatEvidence') throw new DomainError('运行只能关联 UAT 验证证据。');
        await transaction(async () => {
          if (kind === 'adapter') checkDeliveryVersion(request);
          let uatEvidence;
          let run;
          if (kind === 'uatEvidence') {
            await syncInternalReadiness();
            run = runId ? getScenarioRun(project, runId) : undefined;
            if (run ? !scenarioRunActive(project, run) : !readiness(project).uatRecordable) {
              throw new DomainError(run ? '该运行已归档，无法添加验证证据。' : '请先在本地完成开发交付记录。', 409);
            }
            const item = (run?.cases || project.uat.cases).find(item => item.id === caseId);
            if (!item) throw new DomainError('请选择证据对应的 UAT 用例。');
            if (run && !item.execution) throw new DomainError('请先执行该步骤，再添加验证证据。', 409);
            const expected = url.searchParams.get('expectedRequestRevision');
            if (expected !== null && expected !== (item.requestRevision || '')) {
              throw new DomainError('该用例的请求已更新，请刷新后添加验证证据。', 409);
            }
            const fingerprint = run?.uatEvidenceRevision || uatEvidenceFingerprint(project);
            const expectedEvidence = url.searchParams.get('expectedUatEvidenceRevision');
            if (expectedEvidence !== null && expectedEvidence !== fingerprint) {
              throw new DomainError('当前 UAT 环境或交付版本已更新，请刷新后添加验证证据。', 409);
            }
            const expectedExecution = url.searchParams.get('expectedExecutionId');
            if (expectedExecution !== null && expectedExecution !== (item.execution?.id || '')) {
              throw new DomainError('该用例已有新的执行记录，请刷新后添加验证证据。', 409);
            }
            uatEvidence = { uatFingerprint: fingerprint, requestRevision: item.requestRevision, executionId: item.execution?.id,
              ...(run ? { runId: run.id } : {}) };
          }
          if (kind === 'adapter' && project.generation.files.some(file => file.kind === 'development-jar' && file.sha256 === digest(data))) {
            throw new DomainError('这是本次生成的开发脚手架 JAR，请上传开发完成并验证后的交付 JAR。');
          }
          const sha256 = digest(data);
          const previousArtifact = project.delivery.files.findLast(file => file.kind === 'adapter');
          if (identifyArtifact && previousArtifact?.name === name && previousArtifact.sha256 === sha256 && Array.isArray(previousArtifact.metadata?.interfaces)
            && project.delivery.information?.adapter?.name === name && project.delivery.information.adapter.sha256 === sha256
            && json(scannedSdkVersions(previousArtifact.metadata)) === json(scannedSdkVersions(metadata))) return;
          let information;
          if (kind === 'adapter' && (identifyArtifact || project.delivery.information)) {
            information = project.delivery.information ? structuredClone(project.delivery.information) : createDeliveryInformation();
            const previousName = information.adapter.name;
            const handoffReference = information.adapter.handoffReference;
            information.adapter = { name, sha256, version: metadata?.version || '',
              handoffReference: !handoffReference || handoffReference === previousName ? name : handoffReference };
            information.sdkVersion = metadata?.sdkVersion || '';
            information.implementationPackage = metadata?.implementationPackage || '';
            try { information = metadata?.interfaces ? scanDeliveryDraft(information, metadata) : normalizeDeliveryInformation(information); }
            catch (error) { throw new DomainError(error.message); }
            assertSafeContent(information);
          }
          const retainedFiles = project.delivery.files.filter(file => kind === 'uatEvidence' || file.kind !== kind);
          if (retainedFiles.length >= 100) throw new DomainError('附件数量已达上限，请使用新的工作目录。', 409);
          if (retainedFiles.reduce((sum, file) => sum + file.size, 0) + data.length > 160 * 1024 * 1024) throw new DomainError('工作目录的附件总大小已达上限。', 413);
          const id = randomUUID(), storagePath = path.join(workspace, 'uploads', id + extension);
          await writeFile(storagePath, data, { mode: 0o600 });
          project.delivery.files = retainedFiles;
          project.delivery.files.push({ id, name, kind, caseId, revision: project.revision, size: data.length, sha256, url: '/api/files/' + id, storagePath, uploadedAt: new Date().toISOString(),
            ...(metadata ? { metadata } : {}), ...uatEvidence });
          if (information) project.delivery.information = information;
          if (kind === 'uatEvidence') {
            if (run) touchScenarioRun(run);
            project.uat.exportedAt = null; delete project.uat.exportSha256; project.review = createProject().review;
          } else invalidateHandoff();
          event((identifyArtifact ? '已读取 JAR 制品信息：' : '已保存附件：') + name);
        }); send(); return;
      }
      const caseRequest = route.match(/^\/api\/cases\/([^/]+)\/request$/);
      if (request.method === 'PUT' && caseRequest) {
        const data = await input(request);
        const id = decodeURIComponent(caseRequest[1]);
        await transaction(async () => {
          await syncInternalReadiness();
          updateCaseRequest(project, id, data);
        }); send(); return;
      }
      const chainPreview = route.match(/^\/api\/cases\/([^/]+)\/chain-preview$/);
      if (request.method === 'POST' && chainPreview) {
        const data = await input(request);
        const id = decodeURIComponent(chainPreview[1]);
        if (typeof data.chain?.runId !== 'string' || !data.chain.runId) throw new DomainError('请选择串联运行。');
        const preview = await transaction(async () => {
          await syncInternalReadiness();
          return previewCaseChain(project, id, data);
        });
        send(200, preview); return;
      }
      const caseExecution = route.match(/^\/api\/cases\/([^/]+)\/execute$/);
      if (request.method === 'POST' && caseExecution) {
        const data = await input(request);
        if (Object.hasOwn(data, 'transientHeaders')) throw new DomainError('请求头由工作台管理，请填写 Client-Id 和 Signature。');
        const id = decodeURIComponent(caseExecution[1]);
        const runId = data.chain?.runId;
        if (data.chain !== undefined && (typeof runId !== 'string' || !runId)) throw new DomainError('请选择串联运行。');
        const key = JSON.stringify([runId || '', id]);
        if (runningCases.has(key)) throw new DomainError('该 UAT 用例正在执行，请等待本次请求完成。', 409);
        runningCases.add(key);
        let chainRequestKey;
        try {
          const snapshot = await transaction(async () => {
            await syncInternalReadiness();
            return prepareCaseExecution(project, id, data);
          });
          const signature = normalizeSandboxSignature(data.signature);
          const chainRequestId = snapshot.chain && checkoutRequestId(snapshot.case.capability, snapshot.request.body);
          if (typeof chainRequestId === 'string' && chainRequestId) {
            const candidate = JSON.stringify([snapshot.request.url, chainRequestId]);
            if (runningChainRequests.has(candidate)) throw new DomainError('该请求号正在另一串联运行中执行。', 409);
            runningChainRequests.add(candidate);
            chainRequestKey = candidate;
          }
          // A slow test endpoint must not block this flow's workspace queue.
          let result;
          try {
            result = await executeRequest(snapshot.request, {
              signal: lifecycle.signal, workbenchPort: resolvePort(), transientHeaders: { Signature: signature }, transientBody: data.transientBody,
            });
          } catch (error) {
            if (!(error instanceof UatHttpError) || !error.requestSent) throw error;
            result = { statusCode: null, durationMs: error.durationMs, errorMessage: error.message, traceId: '',
              body: '', contentType: '', redacted: false, truncated: false, executedAt: new Date().toISOString() };
          }
          const recording = await transaction(async () => {
            await syncInternalReadiness();
            const outcome = recordCaseExecution(project, id, snapshot, result);
            event(outcome.attached ? '已记录 UAT 执行：' + id : '已保留变更前发出的 UAT 请求记录：' + id);
            return outcome;
          });
          if (!recording.attached) throw new DomainError(recording.reason, 409);
        } catch (error) {
          if (error instanceof UatHttpError) throw new DomainError(error.message, error.status);
          throw error;
        } finally {
          runningCases.delete(key);
          if (chainRequestKey) runningChainRequests.delete(chainRequestKey);
        }
        send(); return;
      }
      if (request.method === 'POST' && /^\/api\/cases\/[^/]+$/.test(route)) {
        throw new DomainError('UAT 验证结论由 Antom 复核确认。', 409);
      }
      if (request.method === 'POST' && route === '/api/review') {
        const data = await input(request); assertSafeContent(data);
        await transaction(async () => { await syncInternalReadiness(); recordReview(project, data); event(project.review.status === 'approved' ? '已登记 Antom 复核通过凭据。' : '已登记 Antom 复核修改意见。'); }); send(); return;
      }
      throw new DomainError('未找到请求的页面或操作。', 404);
    } catch (error) {
      errorResponse(response, error);
    }
  };
  return {
    id: project.id, workspace, runtime,
    handle,
    summary: async () => {
      await transaction(syncInternalReadiness);
      const r = readiness(project);
      return { id: project.id, institutionCode: project.scope.institutionCode, displayName: project.scope.displayName,
        revision: project.revision, scopeReady: r.scope, generationStatus: project.generation.status, deliveryStatus: project.delivery.status,
        uatReady: r.uatReady, uatRecordable: r.uatRecordable, totalCases: r.totalCases, executedCases: r.executedCases,
        responseCases: r.responseCases, reviewStatus: project.review.status === 'approved' && !r.review ? 'pending' : project.review.status,
        createdAt: project.createdAt, updatedAt: project.updatedAt };
    },
    stop: () => { closing = true; lifecycle.abort(); },
    close: async () => { closing = true; lifecycle.abort(); await queue; await releaseLock(); },
  };
}

/** Local-only multi-flow workspace. Uploaded JARs and documents are never executed. */
export async function createWorkbenchServer({ workspace = path.resolve('.aci-workbench'), runtime, executeRequest = executeUatRequest,
  listDesktopTools = availableImplementationTools, launchDesktop = launchImplementationDesktop } = {}) {
  workspace = path.resolve(workspace);
  const engines = new Map();
  let server, closing = false, creationQueue = Promise.resolve();
  const resolvePort = () => server.address().port;
  const addEngine = async (directory, id, namespaced) => {
    const engine = await createProjectEngine({ workspace: directory, runtime, resolvePort, executeRequest, listDesktopTools, launchDesktop, initialProjectId: id, namespaced });
    if (engines.has(engine.id)) { await engine.close(); throw new Error('Duplicate saved flow ID.'); }
    engines.set(engine.id, engine); return engine;
  };
  const assets = await publicAssets();
  let defaultEngine;
  try {
    defaultEngine = await addEngine(workspace, undefined, true);
    const directory = path.join(workspace, 'projects');
    await mkdir(directory, { recursive: true });
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (entry.isDirectory() && PROJECT_ID.test(entry.name) && existsSync(path.join(directory, entry.name, 'project.json'))) {
        await addEngine(path.join(directory, entry.name), entry.name, true);
      }
    }
  } catch (error) { await Promise.all([...engines.values()].map(engine => engine.close())); throw error; }
  const list = async () => ({ defaultProjectId: defaultEngine.id,
    projects: (await Promise.all([...engines.values()].map(engine => engine.summary())))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)) });
  server = http.createServer(async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer'); response.setHeader('Cache-Control', 'no-store');
    try {
      validateRequest(request, resolvePort());
      const route = new URL(request.url, `http://${request.headers.host}`).pathname;
      const send = (value, status = 200) => { response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }); response.end(json(value)); };
      if (closing) throw new DomainError('工作台正在关闭。', 503);
      if (request.method === 'GET' && (route === '/' || assets.has(route.slice(1)))) {
        const file = route === '/' ? 'index.html' : route.slice(1);
        const bytes = await readFile(path.join(STATIC_ROOT, file));
        response.writeHead(200, { 'Content-Type': MIME[path.extname(file)], 'Content-Length': bytes.length,
          'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'" });
        response.end(bytes); return;
      }
      if (route === '/api/projects' && request.method === 'GET') { await creationQueue; send(await list()); return; }
      if (route === '/api/projects' && request.method === 'POST') {
        await input(request);
        const pending = creationQueue.then(async () => {
          if (closing) throw new DomainError('工作台正在关闭。', 503);
          const id = randomUUID();
          await addEngine(path.join(workspace, 'projects', id), id, true);
          return { ...await list(), projectId: id };
        });
        creationQueue = pending.catch(() => {});
        send(await pending, 201); return;
      }
      if (route === '/api/contracts' && request.method === 'GET') { send(await loadContracts()); return; }
      if (route === '/api/health' && request.method === 'GET') { send({ status: 'ok', ...defaultEngine.runtime, workspace }); return; }
      if (route.startsWith('/api/projects/')) {
        const id = route.split('/')[3];
        if (!PROJECT_ID.test(id) || !engines.has(id)) throw new DomainError('渠道集成流程不存在。', 404);
        await engines.get(id).handle(request, response, `/api/projects/${id}`); return;
      }
      // Compatibility routes always address the original flow, never a shared
      // mutable active selection. Browser tabs choose explicit project URLs.
      await defaultEngine.handle(request, response, '');
    } catch (error) { errorResponse(response, error); }
  });
  const close = server.close.bind(server);
  server.close = callback => {
    closing = true;
    for (const engine of engines.values()) engine.stop();
    // Drain HTTP requests before releasing workspace leases. A slow upload may
    // still be reading its body when shutdown begins.
    close(error => {
      creationQueue.then(() => Promise.all([...engines.values()].map(engine => engine.close())))
        .then(() => callback?.(error), failure => callback?.(failure));
    });
    return server;
  };
  server.once('error', () => { if (!server.listening) void Promise.all([...engines.values()].map(engine => engine.close())); });
  return server;
}

function argumentsFor(argv) {
  const options = { port: 4178, workspace: path.resolve('.aci-workbench'), open: true };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--workspace' && argv[i + 1]) options.workspace = path.resolve(argv[++i]);
    else if (argv[i] === '--port' && argv[i + 1]) options.port = Number(argv[++i]);
    else if (argv[i] === '--no-open') options.open = false;
    else if (argv[i] === '--help') return null;
    else throw new Error('Unknown option: ' + argv[i]);
  }
  if (!Number.isInteger(options.port) || options.port < 0 || options.port > 65535) throw new Error('Invalid local port');
  return options;
}

function openChrome(url) {
    const command = process.platform === 'darwin' ? ['open', ['-a', 'Google Chrome', url]]
      : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', 'chrome', url]] : ['google-chrome', [url]];
    const child = spawn(command[0], command[1], { stdio: 'ignore', shell: false });
    child.on('error', () => console.error(`Google Chrome is unavailable. Open this URL in Chrome: ${url}`));
    child.on('exit', code => { if (code) console.error(`Could not open Google Chrome. Open this URL in Chrome: ${url}`); });
}

async function main() {
  const options = argumentsFor(process.argv.slice(2));
  if (!options) { console.log('Usage: node aci-workbench.mjs [--workspace <directory>] [--port <port>] [--no-open]'); return; }
  if (options.port) {
    let existing;
    try { existing = await (await fetch(`http://127.0.0.1:${options.port}/api/health`, { signal: AbortSignal.timeout(1500) })).json(); } catch { /* no workbench at that port */ }
    if (existing?.status === 'ok' && existing.workspace === options.workspace) {
      const url = `http://127.0.0.1:${options.port}`;
      console.log(`ACI workbench is already running: ${url}`);
      if (options.open) openChrome(url);
      return;
    }
    if (existing?.status === 'ok') throw new Error('That port belongs to a different workbench. Use --port 0 or select another port.');
  }
  const server = await createWorkbenchServer(options);
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(options.port, '127.0.0.1', resolve); });
  const url = `http://127.0.0.1:${server.address().port}`;
  console.log(`ACI workbench: ${url}\nWorkspace: ${options.workspace}\nPress Ctrl+C to stop.`);
  if (options.open) openChrome(url);
  const stop = () => { server.close(() => process.exit(0)); };
  process.once('SIGINT', stop); process.once('SIGTERM', stop);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(error => { console.error(safeMessage(error.message)); process.exitCode = 1; });
}
