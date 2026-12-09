#!/usr/bin/env node
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { applyUatReadiness, createCases, deliveryArtifact, migrateProject, verificationScopeFingerprint, notificationTasks, uatMethods } from './workbench-model.mjs';

/** Internal integration seam only. This helper never deploys or invokes a platform API. */
export async function internalReadiness({ workspace, command, config }) {
  const project = migrateProject(JSON.parse(await readFile(path.join(workspace, 'project.json'), 'utf8')));
  if (command === 'status') {
    return {
      deliveryStatus: project.delivery.status,
      artifactSha256: deliveryArtifact(project)?.sha256 || '',
      scopeFingerprint: verificationScopeFingerprint(project), methods: uatMethods(project.scope),
      notificationTasks: notificationTasks(project.scope),
      pendingContracts: createCases(project.scope, project.uatEnvironment, project.uat.cases).filter(item => item.contractStatus === 'pending')
        .map(item => ({ id: item.id, scenario: item.scenario, requirements: item.contractRequirements })),
    };
  }
  let record;
  if (command === 'uat-ready') {
    if (!config) throw new Error('Provide --config with the confirmed UAT readiness manifest.');
    const info = await stat(config);
    if (!info.isFile() || info.size > 2 * 1024 * 1024) throw new Error('The manifest must be a JSON file smaller than 2 MiB.');
    record = JSON.parse(await readFile(config, 'utf8'));
    applyUatReadiness(project, record);
  } else if (command === 'uat-wait') record = { schemaVersion: 1, status: 'waiting' };
  else throw new Error('Choose status, uat-ready or uat-wait.');
  const directory = path.join(workspace, 'internal');
  await mkdir(directory, { recursive: true });
  const destination = path.join(directory, 'uat-readiness.json');
  const temporary = path.join(directory, `.uat-readiness-${randomUUID()}.tmp`);
  await writeFile(temporary, JSON.stringify(record, null, 2) + '\n', { mode: 0o600 });
  await rename(temporary, destination);
  return { status: record.status, message: 'Internal readiness saved. The workbench will reconcile it on the next state refresh.' };
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv.includes('--help')) {
    console.log('Internal integration only. No deployment is performed.\nUsage: node aci-workbench-internal.mjs <status|uat-ready|uat-wait> --workspace <directory> [--config <confirmed-manifest.json>]');
    return;
  }
  const options = { command: argv[0] };
  for (let index = 1; index < argv.length; index++) {
    if (argv[index] === '--workspace' && argv[index + 1]) options.workspace = path.resolve(argv[++index]);
    else if (argv[index] === '--config' && argv[index + 1]) options.config = path.resolve(argv[++index]);
    else throw new Error('Unknown or incomplete option: ' + argv[index]);
  }
  if (!options.workspace) throw new Error('Provide --workspace.');
  console.log(JSON.stringify(await internalReadiness(options), null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
