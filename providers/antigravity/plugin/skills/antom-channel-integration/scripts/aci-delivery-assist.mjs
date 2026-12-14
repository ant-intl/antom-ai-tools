#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SKILL_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PROJECT_ID = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/;
const CLASS_NAME = /^[\p{ID_Start}_$][\p{ID_Continue}$]*(?:\.[\p{ID_Start}_$][\p{ID_Continue}$]*)*$/u;
const MAX_JAR_BYTES = 40 * 1024 * 1024;

/** Restrict assistance to the explicit flow in the developer's local workbench. */
export function deliveryTarget(value) {
  const url = new URL(value);
  if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
    || url.username || url.password || !PROJECT_ID.test(url.searchParams.get('project') || '')) {
    throw new Error('Use the localhost workbench URL with its project query parameter.');
  }
  const projectId = url.searchParams.get('project');
  return { origin: url.origin, projectId, prefix: `/api/projects/${projectId}/delivery` };
}

async function jsonRequest(target, suffix, body) {
  const response = await fetch(target.origin + target.prefix + suffix, {
    method: body === undefined ? 'GET' : 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
    headers: body === undefined ? {} : { Origin: target.origin, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error([result.error, ...(result.details || [])].filter(Boolean).join('\n'));
  return result;
}

async function artifactBytes(target, artifact, expectedSha256) {
  const url = new URL(artifact?.url, target.origin);
  if (url.origin !== target.origin || !url.pathname.startsWith(`/api/projects/${target.projectId}/files/`)) {
    throw new Error('The artifact must belong to this local flow.');
  }
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error('The selected artifact is no longer available. Inspect the current flow again.');
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > MAX_JAR_BYTES) throw new Error('The artifact exceeds the local JAR limit.');
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  if (createHash('sha256').update(bytes).digest('hex') !== expectedSha256) {
    throw new Error('The artifact changed. Inspect the current flow again.');
  }
  return bytes;
}

function inspectedClasses(analysis) {
  const implementationClasses = [...new Set((analysis.interfaces || []).flatMap(item =>
    [item.implementationClass, item.declaringClass].flatMap(name => String(name || '').split(/[\s,]+/)))
    .filter(name => CLASS_NAME.test(name)))];
  const packageName = analysis.information?.implementationPackage || '';
  const selected = new Set(implementationClasses);
  for (const name of analysis.classNames || []) {
    if (!CLASS_NAME.test(name)) continue;
    if (implementationClasses.some(implementation => name.startsWith(implementation + '$'))
      || packageName && name.startsWith(packageName + '.')) selected.add(name);
  }
  if (selected.size > 200) throw new Error('The implementation includes more than 200 classes. Inspect a narrower adapter package.');
  return [...selected];
}

/** Save static disassembly as local evidence. Never load classes from the adapter. */
function bytecodeEvidence(jar, classes) {
  if (!classes.length) return { status: 'no-implementations', text: '' };
  const blocks = [];
  for (let offset = 0; offset < classes.length; offset += 20) {
    const result = spawnSync('javap', ['-c', '-p', '-classpath', jar, ...classes.slice(offset, offset + 20)], {
      encoding: 'utf8', timeout: 15000, maxBuffer: 2 * 1024 * 1024, windowsHide: true,
    });
    if (result.error?.code === 'ENOENT') return { status: 'javap-unavailable', text: '' };
    if (result.error || result.status !== 0) return { status: 'javap-failed', text: blocks.join('\n') };
    blocks.push(result.stdout);
    if (blocks.reduce((size, block) => size + Buffer.byteLength(block), 0) > 4 * 1024 * 1024) {
      return { status: 'output-limit', text: '' };
    }
  }
  return { status: 'ready', text: blocks.join('\n') };
}

export async function inspectDelivery({ url, outputDirectory = process.cwd() }) {
  const target = deliveryTarget(url);
  const analysis = await jsonRequest(target, '/analysis');
  if (analysis.projectId !== target.projectId || !/^[a-f\d]{64}$/.test(analysis.artifactSha256 || '')
    || !/^[a-f\d]{64}$/.test(analysis.deliveryFingerprint || '')) {
    throw new Error('Select and scan the completed Adapter JAR in the workbench first.');
  }
  const root = path.resolve(outputDirectory);
  if (root === SKILL_ROOT || root.startsWith(SKILL_ROOT + path.sep)) {
    throw new Error('Run assistance from the developer workspace, outside the Skill installation.');
  }
  const bytes = await artifactBytes(target, analysis.artifact, analysis.artifactSha256);
  await mkdir(root, { recursive: true });
  const directory = await mkdtemp(path.join(root, '.aci-delivery-analysis-'));
  const jar = path.join(directory, 'adapter.jar');
  await writeFile(jar, bytes, { flag: 'wx', mode: 0o600 });
  const classes = inspectedClasses(analysis);
  const disassembly = bytecodeEvidence(jar, classes);
  const bytecodePath = path.join(directory, 'implementation.javap.txt');
  if (disassembly.text) await writeFile(bytecodePath, disassembly.text, { flag: 'wx', mode: 0o600 });
  const evidence = { ...analysis, workflowUrl: url, inspectedClasses: classes, bytecodeStatus: disassembly.status };
  const analysisPath = path.join(directory, 'analysis.json');
  await writeFile(analysisPath, JSON.stringify(evidence, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  return {
    projectId: target.projectId, artifactSha256: analysis.artifactSha256, scopeRevision: analysis.scopeRevision,
    deliveryFingerprint: analysis.deliveryFingerprint,
    analysisPath, artifactPath: jar, bytecodeStatus: disassembly.status, ...(disassembly.text ? { bytecodePath } : {}),
  };
}

export async function applyDelivery({ url, input }) {
  const target = deliveryTarget(url);
  const proposal = JSON.parse(await readFile(input, 'utf8'));
  if (proposal.projectId !== target.projectId || !/^[a-f\d]{64}$/.test(proposal.artifactSha256 || '') || !Number.isInteger(proposal.scopeRevision)
    || !/^[a-f\d]{64}$/.test(proposal.deliveryFingerprint || '')) {
    throw new Error('The proposal must match this projectId and include artifactSha256, scopeRevision and deliveryFingerprint from inspect.');
  }
  const saved = await jsonRequest(target, '/assist', proposal);
  return { projectId: target.projectId, saved: true, deliveryStatus: saved.project?.delivery?.status || 'draft' };
}

async function main(argv) {
  if (argv.includes('--help') || !argv.length) {
    console.log('Usage: node aci-delivery-assist.mjs inspect --url <local-flow-url> [--output-directory <directory>]\n       node aci-delivery-assist.mjs apply --url <local-flow-url> --input <proposal.json>');
    return;
  }
  const options = {};
  for (let index = 1; index < argv.length; index++) {
    const flag = argv[index];
    if (!['--url', '--input', '--output-directory'].includes(flag) || !argv[index + 1]) throw new Error('Unknown or incomplete option: ' + flag);
    options[{ '--url': 'url', '--input': 'input', '--output-directory': 'outputDirectory' }[flag]] = argv[++index];
  }
  if (!options.url) throw new Error('Provide --url for the local channel flow.');
  const command = argv[0];
  if (!['inspect', 'apply'].includes(command) || command === 'apply' && !options.input) throw new Error('Choose inspect or apply, and provide --input for apply.');
  const result = await (command === 'inspect' ? inspectDelivery(options) : applyDelivery(options));
  console.log(JSON.stringify(result, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1; });
}
