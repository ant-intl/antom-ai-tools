import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { applyDelivery, deliveryTarget, inspectDelivery } from './aci-delivery-assist.mjs';
import { createZip } from './workbench-archive.mjs';
import { createClassFile, createSpiClassFixture } from './workbench-jar-fixtures.mjs';

const projectId = 'b7f48903-5a52-4331-9988-b99714b78ca3';
const artifactId = '7a797a20-1411-4f55-9ad4-c8f358afdc70';
const bytes = Buffer.from('Synthetic inspection fixture; never executed.');
const sha256 = createHash('sha256').update(bytes).digest('hex');
const prefix = `/api/projects/${projectId}`;

async function fixture(run) {
  const root = path.resolve('artifacts');
  await mkdir(root, { recursive: true });
  const directory = await mkdtemp(path.join(root, 'aci-delivery-assist-test-'));
  const state = { bytes, expectedSha256: sha256, artifactUrl: `${prefix}/files/${artifactId}`, interfaces: [], classNames: [], proposals: [] };
  const server = http.createServer(async (request, response) => {
    const send = (value, status = 200) => { response.writeHead(status, { 'Content-Type': 'application/json' }); response.end(JSON.stringify(value)); };
    if (request.url === `${prefix}/delivery/analysis`) {
      send({ projectId, artifactSha256: state.expectedSha256, scopeRevision: 2,
        deliveryFingerprint: 'd'.repeat(64),
        artifact: { name: 'synthetic.jar', url: state.artifactUrl }, interfaces: state.interfaces, dependencies: [], classNames: state.classNames, information: {} });
    } else if (request.url === `${prefix}/files/${artifactId}`) {
      response.writeHead(200, { 'Content-Type': 'application/octet-stream' }); response.end(state.bytes);
    } else if (request.url === `${prefix}/delivery/assist` && request.method === 'POST') {
      assert.equal(request.headers.origin, `http://127.0.0.1:${server.address().port}`);
      let body = '';
      for await (const part of request) body += part;
      const proposal = JSON.parse(body);
      if (proposal.artifactSha256 !== sha256 || proposal.scopeRevision !== 2) {
        send({ error: 'Stale artifact.', details: ['Inspect again.'] }, 409);
      } else {
        state.proposals.push(proposal);
        send({ project: { id: projectId, delivery: { status: 'draft' } } });
      }
    } else send({ error: 'Not found.' }, 404);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}/?project=${projectId}#delivery`;
  try { await run({ directory, state, url }); }
  finally {
    await new Promise(resolve => server.close(resolve));
    await rm(directory, { recursive: true, force: true });
  }
}

test('assistance accepts only an explicit localhost flow URL', () => {
  assert.equal(deliveryTarget(`http://localhost:4178/?project=${projectId}`).projectId, projectId);
  for (const value of [`https://127.0.0.1/?project=${projectId}`, `http://example.invalid/?project=${projectId}`,
    `http://user:password@localhost/?project=${projectId}`, 'http://localhost:4178/']) {
    assert.throws(() => deliveryTarget(value), /localhost workbench/);
  }
});

test('inspection verifies the local artifact digest and saves bounded flow evidence', async () => {
  await fixture(async ({ directory, state, url }) => {
    const inspected = await inspectDelivery({ url, outputDirectory: directory });
    assert.equal(inspected.artifactSha256, sha256);
    assert.equal(inspected.bytecodeStatus, 'no-implementations');
    const analysis = JSON.parse(await readFile(inspected.analysisPath, 'utf8'));
    assert.equal(analysis.projectId, projectId);
    assert.equal(analysis.scopeRevision, 2);
    assert.deepEqual(await readFile(path.join(path.dirname(inspected.analysisPath), 'adapter.jar')), bytes);
    state.expectedSha256 = 'b'.repeat(64);
    await assert.rejects(inspectDelivery({ url, outputDirectory: directory }), /artifact changed/);
    state.expectedSha256 = sha256;
    state.artifactUrl = `http://example.invalid/files/${artifactId}`;
    await assert.rejects(inspectDelivery({ url, outputDirectory: directory }), /belong to this local flow/);
  });
});

test('apply forwards a proposal to the chosen flow and reports stale artifact rejection', async () => {
  await fixture(async ({ directory, state, url }) => {
    const input = path.join(directory, 'proposal.json');
    const proposal = { projectId, artifactSha256: sha256, scopeRevision: 2, deliveryFingerprint: 'd'.repeat(64), information: { mapping: [] } };
    await writeFile(input, JSON.stringify(proposal));
    assert.deepEqual(await applyDelivery({ url, input }), { projectId, saved: true, deliveryStatus: 'draft' });
    assert.deepEqual(state.proposals, [proposal]);
    await writeFile(input, JSON.stringify({ ...proposal, artifactSha256: 'c'.repeat(64) }));
    await assert.rejects(applyDelivery({ url, input }), /Stale artifact/);
    assert.equal(state.proposals.length, 1);
  });
});

test('inspection retains Unicode default-package implementations and the inherited method body owner', async () => {
  await fixture(async ({ directory, state, url }) => {
    const implementationName = String.fromCodePoint(0x652f, 0x4ed8) + 'Adapter';
    state.bytes = createZip([
      { name: 'com/example/BaseAdapter.class', data: createSpiClassFixture(['pay'], { className: 'com.example.BaseAdapter', access: 0x421 }) },
      { name: `${implementationName}.class`, data: createClassFile({ name: implementationName, superName: 'com.example.BaseAdapter' }) },
    ]);
    state.expectedSha256 = createHash('sha256').update(state.bytes).digest('hex');
    state.interfaces = [{ method: 'pay', implementationClass: implementationName, declaringClass: 'com.example.BaseAdapter' }];
    state.classNames = [implementationName, 'com.example.BaseAdapter'];
    const inspected = await inspectDelivery({ url, outputDirectory: directory });
    const analysis = JSON.parse(await readFile(inspected.analysisPath, 'utf8'));
    assert.deepEqual(new Set(analysis.inspectedClasses), new Set(state.classNames));
    if (inspected.bytecodeStatus === 'ready') assert.match(await readFile(inspected.bytecodePath, 'utf8'), /BaseAdapter[\s\S]*pay\(/);
  });
});
