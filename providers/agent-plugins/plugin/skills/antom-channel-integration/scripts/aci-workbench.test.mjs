import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createHash, generateKeyPairSync, sign, verify } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';
import { createWorkbenchServer } from './aci-workbench.mjs';
import { SDK_SHA256, SDK_VERSION } from './workbench-sdk.mjs';
import { createProject, createCases, scopeFingerprint, uatMethods, validateScope } from './workbench-model.mjs';
import { internalReadiness } from './aci-workbench-internal.mjs';
import { applyCardAuthentication, applyCardPaymentMode, applyCardStorage, checkoutSandboxUrl,
  checkoutSigningContent, splitCheckoutTestData } from '../assets/workbench/checkout-templates.mjs';
import { executeUatRequest } from './workbench-uat-http.mjs';
import { createDeliveryInformation } from '../assets/workbench/delivery.mjs';
import { createZip } from './workbench-archive.mjs';
import { createSpiClassFixture } from './workbench-jar-fixtures.mjs';
import { createMappingDesign, mappingPayload } from '../assets/workbench/mapping-design.mjs';
import { toCliFieldMappings } from './workbench-interface-mapping.mjs';
import { normalizeDeliveryInformation } from './workbench-delivery.mjs';

const REPOSITORY = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const ARTIFACTS = path.join(REPOSITORY, 'artifacts');
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const testClientId = 'SANDBOX_WORKBENCH_FIXTURE';
const testSignature = Buffer.from('synthetic workbench signature').toString('base64');
const signingFields = () => ({ clientId: testClientId, requestTime: String(Date.now()), signature: testSignature });
const fixtureGateway = async request => ({
  statusCode: 422, durationMs: 8, contentType: 'application/json', responseHeaders: { 'content-type': 'application/json' },
  body: JSON.stringify({ result: 'SYNTHETIC_RESPONSE', fixtureId: request.body.fixtureId }),
  traceId: request.body.fixtureId, redacted: false, truncated: false,
});
const recordFixture = async (post, item, fixtureId = item.id) =>
  jsonResponse(await post(`/api/cases/${item.id}/execute`, { request: { body: { fixtureId } } }));
const scope = () => ({
  institutionCode: 'Http_Test', displayName: 'Synthetic HTTP integration test', paymentType: 'card',
  authenticationModes: ['2d', '3d'], threeDS: 'two',
  capabilities: ['pay', 'authenticateAuthorize', 'inquiryPayment', 'refund', 'inquiryRefund'], notifications: ['notifyPayment'],
  securityFeatures: { signature: true, encryption: false },
  cardBrands: ['VISA'], currencies: ['USD'], transactionModes: ['sales'],
  installments: { supported: false, terms: [] }, captureTypes: [], refundTypes: ['full', 'partial'], cancelTypes: [], disputeNotifications: [],
});

async function readyUat({ request, post, workspace }, environmentRevision = 'synthetic-1') {
  const submitted = await jsonResponse(await post('/api/delivery/submit', {}));
  assert.equal(submitted.project.readiness.delivery, true);
  const status = await internalReadiness({ workspace, command: 'status' });
  assert.equal(status.scopeFingerprint, scopeFingerprint(submitted.project.scope));
  const record = {
    schemaVersion: 1, status: 'ready', artifactSha256: status.artifactSha256,
    scopeFingerprint: status.scopeFingerprint, environmentRevision,
    endpoints: Object.fromEntries(uatMethods(submitted.project.scope).map(method => [method, checkoutSandboxUrl(method)])),
    caseFixtures: Object.fromEntries(createCases(submitted.project.scope).filter(item => item.contractStatus === 'pending')
      .map(item => [item.id, { body: { syntheticFixture: true, caseId: item.id } }])),
  };
  const config = path.join(workspace, 'synthetic-readiness.json');
  await writeFile(config, JSON.stringify(record));
  await internalReadiness({ workspace, command: 'uat-ready', config });
  return jsonResponse(await request('/api/state'));
}

async function withServer(run, { generated = false, generationFiles = [], testScope = scope(), seedProject,
  executeRequest = async () => assert.fail('A UAT transport fixture is required for execution tests') } = {}) {
  await mkdir(ARTIFACTS, { recursive: true });
  const workspace = await mkdtemp(path.join(ARTIFACTS, 'aci-workbench-test-'));
  let server;
  try {
    if (generated) {
      // This fixture represents an already generated source project. No CLI,
      // build, external UAT, deployment or platform approval is executed here.
      const seed = createProject();
      const validated = validateScope(testScope);
      seed.scope = validated.scope; seed.spec = validated.spec;
      seed.uat.cases = createCases(seed.scope);
      seed.generation.status = 'ready';
      seed.generation.sdkVersion = validated.spec.sdkVersion;
      seed.generation.sdkSha256 = SDK_SHA256;
      seed.generation.methods = validated.spec.spi;
      seed.generation.message = 'Synthetic test fixture: source generation previously recorded.';
      seed.generation.files = structuredClone(generationFiles);
      await writeFile(path.join(workspace, 'project.json'), JSON.stringify(seed));
    }
    if (seedProject) await writeFile(path.join(workspace, 'project.json'), JSON.stringify(seedProject));
    let origin;
    const start = async () => {
      server = await createWorkbenchServer({ workspace, executeRequest, runtime: { cliReady: false, javaReady: false, mavenReady: false, workspace } });
      await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
      origin = `http://127.0.0.1:${server.address().port}`;
    };
    await start();
    const request = (route, options = {}) => fetch(origin + route, {
      ...options, headers: { ...(options.method && options.method !== 'GET' ? { Origin: origin } : {}), ...options.headers },
    });
    const post = (route, data, headers = {}) => request(route, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(route.endsWith('/execute') ? { ...signingFields(), ...data } : data) });
    const upload = (kind, name, bytes, caseId = '') => request(`/api/files?kind=${encodeURIComponent(kind)}${caseId ? '&caseId=' + encodeURIComponent(caseId) : ''}`, {
      method: 'POST', headers: { 'X-File-Name': encodeURIComponent(name) }, body: bytes,
    });
    const restart = async () => {
      await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
      await start();
    };
    await run({ request, post, upload, origin, workspace, restart });
  } finally {
    if (server?.listening) await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    assert.ok(workspace.startsWith(path.join(ARTIFACTS, 'aci-workbench-test-')));
    await rm(workspace, { recursive: true, force: true });
  }
}

async function withUatEndpoint(handle, run) {
  const endpoint = http.createServer(handle);
  await new Promise((resolve, reject) => {
    endpoint.once('error', reject);
    endpoint.listen(0, '127.0.0.1', resolve);
  });
  const origin = `http://127.0.0.1:${endpoint.address().port}`;
  try {
    await run((request, options) => {
      const path = new URL(request.url).pathname;
      const operation = path.split('/').at(-1);
      assert.equal(request.url, checkoutSandboxUrl(operation));
      assert.equal(request.method, 'POST');
      return executeUatRequest({ ...request, url: origin + path }, options);
    });
  }
  finally { await new Promise(resolve => endpoint.close(resolve)); }
}

async function submitLocalDelivery({ post, upload }) {
  const jar = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('synthetic offline adapter')]);
  for (const kind of ['adapter', 'security', 'resultCodes', 'endpoints', 'tests', 'dependencies']) {
    await jsonResponse(await upload(kind, kind === 'adapter' ? 'adapter.jar' : `${kind}.md`, kind === 'adapter' ? jar : Buffer.from(`Synthetic ${kind} fixture.`)));
  }
  await jsonResponse(await post('/api/delivery', { merchantMapping: 'Synthetic mapping', notes: '',
    keyReferences: [{ id: 'KEY-001', purpose: 'SIGN', environment: 'UAT', format: 'managed', handoffReference: 'TEST-HANDOFF', status: 'completed' }],
  }));
  return jsonResponse(await post('/api/delivery/submit', {}));
}

function formDelivery(methods) {
  const information = createDeliveryInformation(SDK_VERSION);
  Object.assign(information.adapter, {
    name: 'synthetic-adapter.jar', version: '1.0.0', sha256: 'c'.repeat(64), handoffReference: 'OFFLINE-DELIVERY-001',
  });
  information.implementationPackage = 'com.example.synthetic.adapter';
  information.interfaces = methods.map(method => ({
    method, implementationClass: 'com.example.synthetic.adapter.ChannelAdapter', institutionApi: 'Synthetic ' + method,
    routeKey: method, notes: '',
  }));
  information.mapping = methods.flatMap(method => (method.startsWith('notify') ? ['notification', 'response'] : ['request', 'response']).map(direction => ({ method, direction, sourceField: 'requestId', targetField: 'reference', conversion: 'Copy the synthetic reference.', missingBehavior: 'Reject missing references.' })));
  information.resultCodes = methods.map(method => ({ method, institutionCode: 'SYNTHETIC_OK', standardCode: 'SUCCESS', status: 'S', notes: '' }));
  information.endpoints = [{ method: '*', environment: 'UAT', url: 'https://institution.example.invalid/api', httpMethod: 'POST', notificationAck: '' }];
  information.tests = [{ method: '*', name: 'Synthetic mapping', expected: 'Mapped reference', actual: 'Mapped reference', status: 'passed', reference: 'LOCAL-TEST-001' }];
  information.dependencies = [{ coordinates: 'com.example:synthetic-dependency', version: '1.0.0', scope: 'provided', purpose: 'Synthetic compile dependency' }];
  information.security = [{ methods, direction: 'request', mode: 'signature', algorithm: 'HmacSHA256', keyId: 'KEY-001',
    rule: 'Sign the synthetic request bytes.', placement: 'X-Synthetic-Signature', failurePolicy: 'Stop before sending.' }];
  return { information: normalizeDeliveryInformation(information), merchantMapping: 'Synthetic merchant identity mapping.', notes: 'Synthetic CSV delivery.', keyReferences: [
    { id: 'KEY-001', purpose: 'SIGN', environment: 'UAT', format: 'managed', handoffReference: 'OFFLINE-KEY-001', status: 'completed' },
  ] };
}

function syntheticJar(methods, version = '1.0.0', sdk = SDK_VERSION, dependencies = []) {
  return createZip([
    { name: 'META-INF/MANIFEST.MF', data: `Manifest-Version: 1.0\nImplementation-Title: synthetic-adapter\nImplementation-Version: ${version}\n${sdk ? 'IAIS-SDK-Version: '+sdk+'\n' : ''}\n` },
    ...(dependencies.length ? [{name:'META-INF/maven/com.example/synthetic-adapter/pom.xml',
      data:`<project><groupId>com.example</groupId><artifactId>synthetic-adapter</artifactId><version>${version}</version>
        <properties><sdk.version>${SDK_VERSION}</sdk.version></properties><dependencies>${dependencies.map(([groupId,dependencyVersion])=>
          `<dependency><groupId>${groupId}</groupId><artifactId>common-sdk</artifactId><version>${dependencyVersion}</version><scope>provided</scope></dependency>`).join('')}</dependencies></project>`}] : []),
    { name: 'com/example/synthetic/adapter/ChannelAdapter.class', data: createSpiClassFixture(methods, { className: 'com.example.synthetic.adapter.ChannelAdapter' }) },
    { name: 'META-INF/spring/adapter.xml', data: '<beans xmlns:context="http://www.springframework.org/schema/context"><context:component-scan base-package="com.example.synthetic.adapter"/></beans>' },
  ]);
}
async function importFormArtifact(context) {
  const initial = await jsonResponse(await context.request('/api/state'));
  const jar = syntheticJar(initial.project.spec.spi);
  return jsonResponse(await context.request('/api/files?kind=adapter&metadata=1', { method: 'POST', headers: { 'X-File-Name': 'synthetic-adapter.jar' }, body: jar }));
}
async function jsonResponse(response, expected = 200) {
  const data = await response.json();
  assert.equal(response.status, expected, data.error || 'Unexpected HTTP status');
  return data;
}

/** Read standard ZIP local entries independently of the archive writer. */
function readZip(buffer) {
  assert.equal(buffer.readUInt32LE(0), 0x04034b50);
  assert.equal(buffer.readUInt32LE(buffer.length - 22), 0x06054b50);
  const entries = new Map();
  let offset = 0;
  while (buffer.readUInt32LE(offset) === 0x04034b50) {
    const method = buffer.readUInt16LE(offset + 8);
    const compressedSize = buffer.readUInt32LE(offset + 18);
    const size = buffer.readUInt32LE(offset + 22);
    const nameLength = buffer.readUInt16LE(offset + 26);
    const extraLength = buffer.readUInt16LE(offset + 28);
    const name = buffer.subarray(offset + 30, offset + 30 + nameLength).toString('utf8');
    const start = offset + 30 + nameLength + extraLength;
    const compressed = buffer.subarray(start, start + compressedSize);
    const payload = method === 8 ? inflateRawSync(compressed) : compressed;
    assert.ok(method === 0 || method === 8);
    assert.equal(payload.length, size);
    assert.equal(entries.has(name), false);
    entries.set(name, payload);
    offset = start + compressedSize;
  }
  assert.equal(buffer.readUInt32LE(offset), 0x02014b50);
  assert.equal(entries.size, buffer.readUInt16LE(buffer.length - 12));
  return entries;
}

test('HTTP intake validates actual choices and persists only the supported CLI spec', async () => {
  await withServer(async ({ request, post, workspace }) => {
    const initial = await jsonResponse(await request('/api/state'));
    assert.equal(initial.project.scope.institutionCode, '');
    assert.equal(initial.project.readiness.scope, false);
    assert.equal(initial.runtime.cliReady, false);
    await jsonResponse(await post('/api/scope', { scope: { ...scope(), institutionCode: '' } }), 422);
    await jsonResponse(await post('/api/scope', { scope: { ...scope(), capabilities: ['inquiryRefund'] } }), 422);
    const saved = await jsonResponse(await post('/api/scope', { scope: scope() }));
    assert.equal(saved.project.revision, 1);
    assert.equal(saved.project.scope.institutionCode, 'Http_Test');
    assert.equal(saved.project.spec.artifactId, 'channel-http-test-adapter');
    assert.equal(saved.project.spec.spi.includes('authenticateAuthorize'), true);
    assert.equal('institutionCode' in saved.project.spec, false);
    assert.equal('authenticationModes' in saved.project.spec, false);
    assert.ok(saved.project.uat.cases.every(item => item.status === 'not_run' && item.request.url === checkoutSandboxUrl(item.capability)));
    await jsonResponse(await post('/api/generate', {}), 409);
    const stored = JSON.parse(await readFile(path.join(workspace, 'project.json'), 'utf8'));
    assert.deepEqual(stored.scope, saved.project.scope);
    assert.deepEqual(stored.spec, saved.project.spec);
    assert.equal(stored.generation.status, 'idle');
  });
});

test('the public workbench serves its installed module tree and excludes non-UI files', async () => {
  await withServer(async ({request}) => {
    const pending = ['/app.mjs'];
    const visited = new Set();
    while (pending.length) {
      const file = pending.pop();
      if (visited.has(file)) continue;
      visited.add(file);
      const response = await request(file);
      assert.equal(response.status,200,file);
      assert.match(response.headers.get('Content-Type'),/javascript/);
      for (const [,module] of (await response.text()).matchAll(/from ['"]\.\/([\w-]+\.mjs)['"]/g)) pending.push('/'+module);
    }
    assert.ok(visited.has('/scope-options.mjs'));
    for (const path of ['/fonts/NOTICE.md','/workbench-model.mjs','/.env']) assert.equal((await request(path)).status,404);
  });
});

test('polling leaves unchanged state on disk and stale scope edits preserve the newer flow', async () => {
  await withServer(async ({ request, post, workspace }) => {
    const first = (await jsonResponse(await post('/api/scope', {scope:scope(),expectedRevision:0}))).project;
    const statePath = path.join(workspace, 'project.json');
    const before = await stat(statePath, {bigint:true});
    const list = await jsonResponse(await request('/api/projects'));
    assert.equal(list.projects[0].scopeReady,true);
    await jsonResponse(await request('/api/state'));
    assert.equal((await stat(statePath,{bigint:true})).ino,before.ino);
    const updated = {...scope(),displayName:'Current name'};
    const saved = (await jsonResponse(await post('/api/scope',{scope:updated,expectedRevision:first.revision}))).project;
    await jsonResponse(await post('/api/scope',{scope:{...scope(),displayName:'Stale name'},expectedRevision:first.revision}),409);
    const replay = (await jsonResponse(await post('/api/scope',{scope:updated,expectedRevision:first.revision}))).project;
    assert.equal(replay.revision,saved.revision);
    assert.equal(replay.scope.displayName,'Current name');
  });
});

test('legacy mapping notes validate SDK fields and persist independently of the generation scope', async () => {
  await withServer(async ({ request, post, restart }) => {
    const { project: saved } = await jsonResponse(await post('/api/scope', { scope: scope() }));
    const { methods } = await jsonResponse(await request('/api/contracts'));
    const pay = methods.find(method => method.id === 'pay');
    assert.ok(pay.mappingFields.request.some(field => field.path === 'paymentAmount.value' && field.types.includes('integer')));
    const runtimeFields = new Set(['requestHeaders', 'channelCode', 'runtimeEnv', 'rawBody', 'domain', 'path']);
    for (const { mappingFields } of methods) {
      assert.ok([...mappingFields.request, ...mappingFields.response]
        .every(field => !runtimeFields.has(field.path.split('.')[0])));
    }
    assert.ok(!pay.mappingFields.response.some(field => field.path.startsWith('result.')));
    const plan = [{ method: 'pay', name: 'Synthetic payment', request: [
      { path: 'order', type: 'object', required: true, aisField: '' },
      { path: 'order.amount', type: 'integer', required: true, aisField: 'paymentAmount.value' },
    ], response: [{ path: 'payment.reference', type: 'string', required: true, aisField: 'paymentId' }] }];
    const submit = (project, status, interfaces = plan) => post('/api/interface-mapping', { status, interfaces,
      expectedRevision: project.revision, expectedMappingRevision: project.interfaceMapping?.revision ?? 0 });
    assert.equal(Object.hasOwn(saved, 'interfaceMapping'), false);
    const gated = await jsonResponse(await post('/api/generate', {}), 409);
    assert.match(gated.error, /缺少 ACI CLI/);
    const duplicate = structuredClone(plan);
    duplicate[0].response.push({ ...duplicate[0].response[0], path: 'alternateId' });
    await jsonResponse(await submit(saved, 'confirmed', duplicate), 422);
    const unsafePath = structuredClone(plan);
    unsafePath[0].request[1].path = '__proto__.amount';
    await jsonResponse(await submit(saved, 'confirmed', unsafePath), 422);
    const { project: draft } = await jsonResponse(await submit(saved, 'draft'));
    assert.deepEqual(draft.interfaceMapping.interfaces, plan);
    assert.equal(draft.interfaceMapping.status, 'draft');
    await jsonResponse(await submit(saved, 'confirmed'), 409);
    const { project: confirmed } = await jsonResponse(await submit(draft, 'confirmed'));
    assert.equal(confirmed.interfaceMapping.status, 'confirmed');
    assert.equal(confirmed.revision, saved.revision);
    await restart();
    const { project: reloaded } = await jsonResponse(await request('/api/state'));
    assert.deepEqual(reloaded.interfaceMapping, confirmed.interfaceMapping);
    assert.equal(reloaded.revision, saved.revision);
    const { project: changedScope } = await jsonResponse(await post('/api/scope', { scope: { ...scope(), currencies: ['USD', 'EUR'] } }));
    assert.equal(changedScope.interfaceMapping.status, confirmed.interfaceMapping.status);
    assert.deepEqual(changedScope.interfaceMapping.interfaces, plan);
    const { project: manual } = await jsonResponse(await submit(changedScope, 'manual'));
    assert.equal(manual.interfaceMapping.status, 'manual');
    assert.deepEqual(manual.interfaceMapping.interfaces, plan);
  });
});

test('saving applies edited directions and the active direction while preserving untouched legacy drafts', async () => {
  await withServer(async ({post,restart,request}) => {
    let {project} = await jsonResponse(await post('/api/scope',{scope:scope()}));
    const save = async (design,active,status=200) => {
      const result = await jsonResponse(await post('/api/interface-mapping',{
        ...mappingPayload(design),saveDirection:active,
        expectedRevision:project.revision,expectedMappingRevision:project.interfaceMapping?.revision ?? 0,
      }),status);
      if(result.project) project=result.project;
      return result;
    };
    const form=()=>createMappingDesign(project.interfaceMapping,project.spec.spi);
    const active={method:'pay',side:'request'};
    const pay=design=>design.interfaces.find(i=>i.method==='pay');
    const row=(path,aisField)=>({path,type:'string',required:false,aisField});
    const legacy=form();
    pay(legacy).response=[row('payment_ref','paymentId')];
    ({project}=await jsonResponse(await post('/api/interface-mapping',{...mappingPayload(legacy),
      expectedRevision:project.revision,expectedMappingRevision:project.interfaceMapping?.revision ?? 0})));

    let design=form();
    pay(design).request=[{...row('ref','paymentRequestId'),recommendation:'imported'}];
    await save(design,active); // The external API name can be filled later.
    assert.deepEqual(pay(project.interfaceMapping).directionStatus,{request:'confirmed',response:'draft'});
    assert.deepEqual(toCliFieldMappings(project.interfaceMapping).pay.response,[]);
    const originalVersion=project.revision;
    await save(form(),active);
    assert.equal(project.revision,originalVersion);

    design=form();
    pay(design).request[0].aisField='paymentNotifyUrl'; // Edit after recommendation import.
    delete pay(design).request[0].recommendation;
    await save(design,{method:'pay',side:'response'});
    const generated=toCliFieldMappings(project.interfaceMapping).pay;
    assert.equal(generated.request[0].aisField,'paymentNotifyUrl');
    assert.equal(generated.response[0].institutionField,'payment_ref');
    assert.equal(project.revision,originalVersion);
    design=form();
    design.interfaces.find(item=>item.method==='refund').request=[{path:'amount',type:'object',required:false,aisField:''}];
    const rejected=await save(design,active,422);
    assert.match(rejected.error,/refund.*子字段/);
    design=form();
    pay(design).request[0].aisField='';
    await save(design,active);
    assert.deepEqual(pay(project.interfaceMapping).directionStatus,{request:'draft',response:'confirmed'});
    assert.deepEqual(toCliFieldMappings(project.interfaceMapping).pay.request,[]);
    const saved=project.interfaceMapping;
    await restart();
    assert.deepEqual((await jsonResponse(await request('/api/state'))).project.interfaceMapping,saved);
  });
});

test('legacy mapping notes survive a scope change without creating delivery field assignments', async () => {
  await withServer(async ({post, request, restart}) => {
    const {project: initial} = await jsonResponse(await post('/api/scope', {scope:scope()}));
    const pay = {method:'pay', name:'Institution charge', request:[
      {path:'ref', type:'string', required:true, aisField:'paymentRequestId'},
    ], response:[]};
    const save = (name, revision) => post('/api/interface-mapping', {
      status:'confirmed', interfaces:[{...pay, name}], expectedRevision:initial.revision, expectedMappingRevision:revision,
    });
    const {project: saved} = await jsonResponse(await save(pay.name, 0));
    const {project: scanned} = await jsonResponse(await request('/api/files?kind=adapter&metadata=1', {
      method:'POST', headers:{'X-File-Name':'fixture.jar'}, body:syntheticJar(['pay'], '1'),
    }));
    assert.equal(scanned.delivery.information.interfaces[0].institutionApi, pay.name);
    assert.deepEqual(scanned.delivery.information.mapping, []);
    const {project: edited} = await jsonResponse(await save('Revised name', saved.interfaceMapping.revision));
    assert.deepEqual(edited.delivery, scanned.delivery);
    await restart();
    const restored = (await jsonResponse(await request('/api/state'))).project;
    assert.deepEqual(restored.interfaceMapping, edited.interfaceMapping);
    assert.deepEqual(restored.delivery.information.mapping, []);
    const changedScope = {...scope(), capabilities:['pay','cancel'], cancelTypes:['full']};
    const retained = (await jsonResponse(await post('/api/scope', {scope:changedScope}))).project;
    assert.deepEqual(toCliFieldMappings(retained.interfaceMapping), toCliFieldMappings(saved.interfaceMapping));
    const other = (await jsonResponse(await post('/api/scope', {scope:{...changedScope, institutionCode:'NewInstitution'}}))).project;
    assert.equal(Object.hasOwn(other, 'interfaceMapping'), false);
  });
});

test('legacy mapping decisions upgrade by direction without generating unconfirmed fields', () => {
  const previous = {status:'confirmed',interfaces:[{method:'pay',name:'Charge',
    request:[{path:'ref',type:'string',required:true,aisField:'paymentRequestId'}],response:[]}]};
  const design = createMappingDesign(previous,['pay','refund']);
  const payload = mappingPayload(design);
  assert.deepEqual(payload.interfaces.map(item=>item.directionStatus),[
    {request:'confirmed',response:'draft'},{request:'draft',response:'draft'},
  ]);
  assert.deepEqual(toCliFieldMappings(payload),toCliFieldMappings(previous));
  const manual = createMappingDesign({...previous,status:'manual'},['pay','refund']);
  assert.ok(manual.interfaces.every(item=>Object.values(item.directionStatus).every(status=>status==='draft')));
});

test('legacy mapping notes are independently versioned when edited or rebound', async () => {
  await withServer(async ({ request, post }) => {
    const { project: initial } = await jsonResponse(await post('/api/scope', { scope: scope() }));
    const submit = (project, interfaces) => post('/api/interface-mapping', {
      status: 'confirmed', expectedRevision: project.revision, expectedMappingRevision: project.interfaceMapping?.revision ?? 0, interfaces,
    });
    const interfaces = [{ method: 'pay', name: 'Synthetic payment',
      request: [
        { path: 'merchant.orderRef', type: 'string', required: true, aisField: 'paymentRequestId', recommendation: 'imported' },
        { path: 'notifyUrl', type: 'string', required: false, aisField: 'paymentNotifyUrl', recommendation: 'alias' },
      ],
      response: [{ path: 'receipt.url', type: 'string', required: false, aisField: 'normalUrl', recommendation: 'exact' }],
    }];
    const { project: recommended } = await jsonResponse(await submit(initial, interfaces));
    const { project: restored } = await jsonResponse(await request('/api/state'));
    assert.deepEqual(restored.interfaceMapping.interfaces, interfaces);

    delete interfaces[0].request[0].recommendation;
    const { project: accepted } = await jsonResponse(await submit(recommended, interfaces));
    assert.equal(accepted.revision, recommended.revision);
    assert.equal(accepted.interfaceMapping.revision, recommended.interfaceMapping.revision + 1);

    interfaces[0].request[0].aisField = 'order.referenceOrderId';
    interfaces[0].response[0].aisField = '';
    const { project: changed } = await jsonResponse(await submit(accepted, interfaces));
    assert.equal(changed.revision, accepted.revision);
    assert.equal(changed.interfaceMapping.revision, accepted.interfaceMapping.revision + 1);
    assert.equal(changed.interfaceMapping.interfaces[0].request[0].aisField, 'order.referenceOrderId');
    assert.deepEqual(changed.interfaceMapping.interfaces[0].response[0], {
      path: 'receipt.url', type: 'string', required: false, aisField: '',
    });
  });
});

test('hierarchical institution fields require complete containers before confirmation', async () => {
  await withServer(async ({ request, post }) => {
    const { project: initial } = await jsonResponse(await post('/api/scope', { scope: scope() }));
    const field = (path, type, aisField = '') => ({ path, type, required: false, aisField });
    const transaction = field('merchant.orderReference', 'string', 'paymentRequestId');
    const submit = (project, status, fields) => post('/api/interface-mapping', {
      status, expectedRevision: project.revision, expectedMappingRevision: project.interfaceMapping?.revision ?? 0,
      interfaces: [{ method: 'pay', name: 'Synthetic payment', request: [transaction, ...fields], response: [] }],
    });
    const root = field('order', 'object');
    const array = field('order.lines', 'array');
    const element = field('order.lines[]', 'object');
    const lineId = field('order.lines[].lineId', 'string');
    const nested = field('order.lines[].tags', 'array');
    const tag = field('order.lines[].tags[]', 'string');
    const { project: draft } = await jsonResponse(await submit(initial, 'draft', [root, array]));
    assert.equal(draft.interfaceMapping.status, 'draft');
    const empty = await jsonResponse(await submit(draft, 'confirmed', [root]), 422);
    assert.match(empty.error, /至少需要一个子字段/);
    const noElement = await jsonResponse(await submit(draft, 'manual', [root, array]), 422);
    assert.match(noElement.error, /需要定义元素类型/);
    await jsonResponse(await submit(draft, 'confirmed', [root, array, lineId]), 422);
    await jsonResponse(await submit(draft, 'confirmed', [root, array, field('order.lines.lineId', 'string')]), 422);
    await jsonResponse(await submit(draft, 'confirmed', [root, array, element, { ...lineId, aisField: 'paymentRequestId' }]), 422);
    const fields = [root, array, element, lineId, nested, tag];
    const { project: confirmed } = await jsonResponse(await submit(draft, 'confirmed', fields));
    assert.equal(confirmed.interfaceMapping.status, 'confirmed');
    assert.deepEqual(confirmed.interfaceMapping.interfaces[0].request, [transaction, ...fields]);
    const { project: persisted } = await jsonResponse(await request('/api/state'));
    assert.deepEqual(persisted.interfaceMapping, confirmed.interfaceMapping);
  });
});

test('object-array child mappings retain their pairs through catalog, draft, confirmation, and CLI export', async () => {
  await withServer(async ({ request, post, restart }) => {
    const { project: first } = await jsonResponse(await post('/api/scope', { scope: scope() }));
    const { methods } = await jsonResponse(await request('/api/contracts'));
    const candidates = (method, direction) => methods.find(item => item.id === method).mappingFields[direction];
    assert.ok(candidates('pay', 'request').some(field => field.path === 'order.goods[].goodsName'));
    assert.ok(candidates('pay', 'request').some(field => field.path === 'order.goods[].goodsUnitAmount.value'));
    assert.ok(candidates('inquiryPayment', 'response').some(field => field.path === 'transactions[].transactionId'));

    const field = (path, type, aisField = '', required = false) => ({ path, type, required, aisField });
    const outbound = [
      field('items', 'array'), field('items[]', 'object'),
      { ...field('items[].name', 'string', 'order.goods[].goodsName', true), recommendation: 'imported' },
      field('items[].quantity', 'integer', 'order.goods[].goodsQuantity'),
    ];
    const inbound = [
      field('records', 'array'), field('records[]', 'object'),
      field('records[].reference', 'string', 'transactions[].transactionId', true),
      field('records[].amount', 'object'),
      field('records[].amount.currency', 'string', 'transactions[].transactionAmount.currency'),
    ];
    const interfaces = [
      { method: 'pay', name: 'Synthetic payment', request: outbound, response: [] },
      { method: 'inquiryPayment', name: 'Synthetic inquiry', request: [], response: inbound },
    ];
    const submit = (project, status, entries = interfaces) => post('/api/interface-mapping', {
      status, interfaces: entries, expectedRevision: project.revision, expectedMappingRevision: project.interfaceMapping?.revision ?? 0,
    });
    const malformed = structuredClone(interfaces);
    malformed[0].request[2].aisField = 'paymentRequestId';
    assert.match((await jsonResponse(await submit(first, 'draft', malformed), 422)).error, /数组层数必须一致/);

    const conflicting = structuredClone(interfaces);
    conflicting[0].request.push(field('otherItems', 'array'), field('otherItems[]', 'object'),
      field('otherItems[].category', 'string', 'order.goods[].goodsCategory'));
    assert.match((await jsonResponse(await submit(first, 'draft', conflicting), 422)).error, /数组配对冲突/);
    const duplicated = structuredClone(interfaces);
    duplicated[1].response.push(field('records[].alternateReference', 'string', 'transactions[].transactionId'));
    assert.match((await jsonResponse(await submit(first, 'confirmed', duplicated), 422)).error, /重复赋值/);

    const { project: draft } = await jsonResponse(await submit(first, 'draft'));
    assert.deepEqual(draft.interfaceMapping.interfaces, interfaces);
    assert.deepEqual(toCliFieldMappings(draft.interfaceMapping), {});
    const { project: confirmed } = await jsonResponse(await submit(draft, 'confirmed'));
    assert.equal(confirmed.interfaceMapping.status, 'confirmed');
    assert.deepEqual(toCliFieldMappings(confirmed.interfaceMapping), {
      pay: { request: [
        { aisField: 'order.goods[].goodsName', institutionField: 'items[].name', type: 'string', required: true },
        { aisField: 'order.goods[].goodsQuantity', institutionField: 'items[].quantity', type: 'integer', required: false },
      ], response: [] },
      inquiryPayment: { request: [], response: [
        { aisField: 'transactions[].transactionId', institutionField: 'records[].reference', type: 'string', required: true },
        { aisField: 'transactions[].transactionAmount.currency', institutionField: 'records[].amount.currency', type: 'string', required: false },
      ] },
    });
    await restart();
    const { project: restored } = await jsonResponse(await request('/api/state'));
    assert.deepEqual(restored.interfaceMapping, confirmed.interfaceMapping);
  });
});

test('model import previews only the institution field definitions and does not save examples or mappings', async () => {
  await withServer(async ({ post, request }) => {
    const { project: initial } = await jsonResponse(await post('/api/scope', { scope: scope() }));
    const preview = (direction, content, method = 'pay', format = 'auto') =>
      post('/api/interface-mapping/preview', { method, direction, format, content });
    const sample = JSON.stringify({ merchant_payment_reference: 'EXAMPLE-NOT-PERSISTED', order: { amount: 800 },
      payment_amount: { currency: 'USD', value: 800 }, amount: 800, notes: [] });
    const requestPreview = await jsonResponse(await preview('request', sample));
    assert.equal(requestPreview.format, 'example');
    const requestFields = new Map(requestPreview.fields.map(field => [field.path, field]));
    assert.deepEqual(requestFields.get('merchant_payment_reference'), {
      path: 'merchant_payment_reference', type: 'string', required: false,
    });
    assert.equal(requestFields.get('order.amount').type, 'integer');
    assert.equal(requestFields.get('payment_amount.value').type, 'integer');
    assert.ok(requestPreview.fields.every(field => !Object.hasOwn(field, 'aisField') && !Object.hasOwn(field, 'recommendation')));
    assert.ok(!JSON.stringify(requestPreview).includes('EXAMPLE-NOT-PERSISTED'));

    const responseSchema = JSON.stringify({ type: 'object', required: ['payment_id'],
      properties: { payment_id: { type: 'string' }, transactionId: { type: 'string' }, resultCode: { type: 'string' } } });
    const responsePreview = await jsonResponse(await preview('response', responseSchema));
    const responseFields = new Map(responsePreview.fields.map(field => [field.path, field]));
    assert.equal(responsePreview.format, 'schema');
    assert.deepEqual(responseFields.get('payment_id'), { path: 'payment_id', type: 'string', required: true });
    assert.ok(responsePreview.fields.every(field => !Object.hasOwn(field, 'aisField') && !Object.hasOwn(field, 'recommendation')));

    const content = fields => ({ content: { 'application/json': { schema: { type: 'object', properties: fields } } } });
    const openApi = JSON.stringify({ openapi: '3.1.0', paths: {
      '/payment-notify': { post: { requestBody: content({ payment_id: { type: 'string' } }),
        responses: { 200: content({ acknowledged: { type: 'boolean' } }) } } },
      '/other': { post: { requestBody: content({ other: { type: 'string' } }) } },
    } });
    const operations = await jsonResponse(await preview('response', openApi, 'notifyPayment'));
    assert.ok(operations.operations.some(operation => operation.id === 'POST /payment-notify'));
    const notification = await jsonResponse(await post('/api/interface-mapping/preview', { method: 'notifyPayment',
      direction: 'response', content: openApi, operation: 'POST /payment-notify' }));
    assert.deepEqual(notification.fields, [{ path: 'payment_id', type: 'string', required: false }]);
    const acknowledgement = await jsonResponse(await post('/api/interface-mapping/preview', { method: 'notifyPayment',
      direction: 'request', content: openApi, operation: 'POST /payment-notify' }));
    assert.deepEqual(acknowledgement.fields, [{ path: 'acknowledged', type: 'boolean', required: false }]);

    await jsonResponse(await preview('request', sample, 'authorize'), 422);
    const { project: after } = await jsonResponse(await request('/api/state'));
    assert.deepEqual(after.interfaceMapping, initial.interfaceMapping);
    assert.equal(after.revision, initial.revision);
    assert.equal(Object.hasOwn(after.readiness, 'mapping'), false);
  });
});

test('HTTP malformed JSON form values fail cleanly without changing the workspace', async () => {
  await withServer(async ({ request, post }) => {
    const initial = await jsonResponse(await request('/api/state'));
    await jsonResponse(await post('/api/scope', null), 422);
    await jsonResponse(await post('/api/interface-mapping', null), 422);
    await jsonResponse(await post('/api/delivery', null), 422);
    await jsonResponse(await post('/api/delivery', { keyReferences: [null], merchantMapping: 'Synthetic mapping' }), 422);
    await jsonResponse(await post('/api/delivery', { keyReferences: ['not-an-object'], merchantMapping: 'Synthetic mapping' }), 422);
    await jsonResponse(await post('/api/delivery', { keyReferences: [], information: null }), 422);
    await jsonResponse(await post('/api/delivery', { keyReferences: [], information: [] }), 422);
    const current = await jsonResponse(await request('/api/state'));
    assert.deepEqual(current.project.scope, initial.project.scope);
    assert.deepEqual(current.project.delivery, initial.project.delivery);
    assert.equal(current.project.revision, initial.project.revision);
  });
});

test('delivery forms persist drafts and export one UTF-8 CSV through the normal HTTP entry point', async () => {
  await withServer(async ({ request, post, restart }) => {
    const information = createDeliveryInformation();
    Object.assign(information, {
      channelCode: 'SYNTHETIC_CHANNEL',
      protocolReference: 'Synthetic spec, revision "one"\nSection 2',
      contacts: 'Synthetic development team',
    });
    Object.assign(information.adapter, {
      name: 'synthetic-adapter.jar', version: '1.0.0', sha256: 'a'.repeat(64), handoffReference: 'OFFLINE-DELIVERY-001',
    });
    const form = { information, keyReferences: [], merchantMapping: '  合成商户映射  ', notes: 'Local CSV fixture.' };
    const submitted = { ...form, information:{...information,dependencies:[{coordinates:'user:dependency',version:'1',scope:'compile',purpose:'manual'}]} };
    const saved = await jsonResponse(await post('/api/delivery', submitted));
    assert.equal(saved.project.delivery.merchantMapping, '合成商户映射');
    assert.deepEqual(saved.project.delivery.information, information);
    assert.equal(saved.project.readiness.delivery, false);
    const csvResponse = await request('/api/export?type=delivery');
    const missing = await jsonResponse(csvResponse, 422);
    assert.ok(missing.details.some(item => item.includes('JAR')));
    const preview = readZip(Buffer.from(await (await request('/api/export?type=project')).arrayBuffer()));
    const bytes = preview.get('delivery.csv');
    assert.deepEqual(bytes.subarray(0, 3), Buffer.from([0xef, 0xbb, 0xbf]));
    const csv = bytes.toString('utf8');
    assert.ok(csv.includes('synthetic-adapter.jar'));
    assert.ok(csv.includes('合成商户映射'));
    assert.ok(csv.includes('Synthetic spec, revision ""one""\nSection 2'));
    const legacySave = await jsonResponse(await post('/api/delivery', { keyReferences: [], merchantMapping: '合成商户映射', notes: form.notes }));
    assert.deepEqual(legacySave.project.delivery.information, information);
    await restart();
    const restored = await jsonResponse(await request('/api/state'));
    assert.deepEqual(restored.project.delivery.information, information);
    const archive = readZip(Buffer.from(await (await request('/api/export?type=project')).arrayBuffer()));
    assert.ok(archive.has('delivery.csv'));
    assert.deepEqual(archive.get('delivery.csv'), bytes);
  }, { generated: true });
});

test('reference edits refresh the original source snapshot without collecting developer files', async () => {
  const original = {...scope(), unifiedNotifications:['notifyPayment'], unifiedEventRules:{notifyPayment:'old note'}};
  await withServer(async ({request, post, workspace, restart}) => {
    const stateFile = path.join(workspace,'project.json');
    const state = JSON.parse(await readFile(stateFile,'utf8'));
    const generationId = '11111111-1111-4111-8111-111111111111';
    const artifact = state.spec.artifactId;
    const build = path.join(workspace,'generated',generationId);
    const directory = path.join(build,artifact);
    await mkdir(directory,{recursive:true});
    const documents = {'integration-scope.json':JSON.stringify(original),'institution-interface-mapping.json':'{}','IMPLEMENTATION.md':'initial'};
    const stable = {'src/Payment.java':'original source','development-artifacts/template.jar':Buffer.from([0,255,15,99])};
    const archive = createZip(Object.entries({...documents,...stable}).map(([name,data])=>({name:artifact+'/'+name,data})));
    const name = artifact+'-source.zip', storagePath=path.join(build,name);
    await writeFile(storagePath,archive);
    for (const [name,body] of Object.entries(documents)) await writeFile(path.join(directory,name),body);
    await mkdir(path.join(directory,'src'));
    await writeFile(path.join(directory,'src/Payment.java'),'local work');
    await writeFile(path.join(directory,'scratch.md'),'local extra');
    await writeFile(path.join(directory,'IMPLEMENTATION.md'),'local instructions');
    Object.assign(state.generation,{generationId,requestId:generationId,files:[
      {kind:'source',name,storagePath,size:archive.length,sha256:sha256(archive),url:'/api/download/source'}]});
    await writeFile(stateFile,JSON.stringify(state));
    await restart();
    for (const note of ['first update','second update']) {
      const nextScope = {...original, unifiedEventRules:{notifyPayment:note}};
      const {project} = await jsonResponse(await post('/api/scope',{scope:nextScope}));
      assert.equal(project.generation.generationId,generationId);
      assert.equal(project.revision,state.revision);
      const bytes=Buffer.from(await (await request('/api/download/source')).arrayBuffer());
      assert.equal(project.generation.files[0].sha256,sha256(bytes));
      const updated=readZip(bytes);
      assert.deepEqual([...updated.keys()].sort(),Object.keys({...documents,...stable}).map(n=>artifact+'/'+n).sort());
      for (const [n,data] of Object.entries(stable)) assert.deepEqual(updated.get(artifact+'/'+n),Buffer.from(data));
      assert.equal(JSON.parse(updated.get(artifact+'/integration-scope.json')).unifiedEventRules.notifyPayment,note);
      assert.equal(JSON.parse(await readFile(path.join(directory,'integration-scope.json'),'utf8')).unifiedEventRules.notifyPayment,note);
      assert.equal(await readFile(path.join(directory,'src/Payment.java'),'utf8'),'local work');
      assert.equal(await readFile(path.join(directory,'IMPLEMENTATION.md'),'utf8'),'local instructions');
      assert.equal(updated.get(artifact+'/IMPLEMENTATION.md').toString(), 'initial');
    }
    await writeFile(path.join(directory,'integration-scope.json'),'local scope notes');
    await jsonResponse(await post('/api/scope',{scope:{...original,unifiedEventRules:{notifyPayment:'third update'}}}));
    assert.equal(await readFile(path.join(directory,'integration-scope.json'),'utf8'),'local scope notes');
    const good = JSON.parse(await readFile(stateFile,'utf8'));
    const last = good.generation.files[0];
    await writeFile(last.storagePath,'unexpected modification');
    await jsonResponse(await post('/api/scope',{scope:{...original,unifiedEventRules:{notifyPayment:'pending'}}}),409);
    assert.equal(JSON.parse(await readFile(stateFile,'utf8')).scope.unifiedEventRules.notifyPayment,'third update');
  }, {generated:true,testScope:original});
});

test('form delivery supports submission, internal readiness and UAT exports while repeated saves preserve the handoff', async () => {
  await withServer(async context => {
    const { request, post, workspace } = context;
    const initial = await importFormArtifact(context);
    const form = formDelivery(initial.project.spec.spi);
    form.information.adapter = initial.project.delivery.information.adapter;
    const saved = await jsonResponse(await post('/api/delivery', form));
    assert.equal(saved.project.delivery.files.length, 1);
    assert.equal(saved.project.readiness.deliveryComplete, true);
    const ready = await readyUat(context);
    const submittedAt = ready.project.delivery.submittedAt;
    assert.equal(ready.project.readiness.uatReady, true);
    assert.equal((await internalReadiness({ workspace, command: 'status' })).artifactSha256, form.information.adapter.sha256);
    const retried = await jsonResponse(await post('/api/delivery', form));
    assert.equal(retried.project.delivery.submittedAt, submittedAt);
    assert.equal(retried.project.readiness.uatReady, true);
    for (const item of retried.project.uat.cases) await recordFixture(post, item);
    const exported = await request('/api/export?type=uat');
    assert.equal(exported.status, 200);
    assert.equal(exported.headers.get('content-type'), 'application/zip');
    const entries = readZip(Buffer.from(await exported.arrayBuffer()));
    assert.ok(entries.has('uat/cases.json'));
    assert.equal(entries.has('delivery.csv'), false);
    assert.equal(JSON.parse(entries.get('uat/environment.json')).artifactSha256, form.information.adapter.sha256);
    assert.equal(JSON.parse(entries.get('uat/cases.json')).length, uatMethods(ready.project.scope).length);
    form.information.mapping[0].conversion = 'Updated synthetic mapping.';
    const changed = await jsonResponse(await post('/api/delivery', form));
    assert.equal(changed.project.delivery.status, 'draft');
    assert.equal(changed.project.delivery.submittedAt, null);
    assert.equal(changed.project.readiness.uatReady, false);
    assert.equal(changed.project.uat.exportedAt, null);
    assert.equal(changed.project.review.status, 'pending');
    const latestCsv = await (await request('/api/export?type=delivery')).text();
    assert.ok(latestCsv.includes('Updated synthetic mapping.'));
  }, { generated: true, executeRequest: fixtureGateway });
});

test('delivery packaging checks each institution API and result code and accepts source-implemented fields', async () => {
  await withServer(async context => {
    const { request, post } = context;
    const imported = await importFormArtifact(context);
    const blocked = await jsonResponse(await request('/api/export?type=delivery'), 422);
    assert.ok(blocked.details.some(item => item.includes('机构接口')));
    assert.ok(blocked.details.some(item => item.includes('结果码')));
    const form = formDelivery(imported.project.spec.spi);
    form.information.adapter = imported.project.delivery.information.adapter;
    form.information.endpoints = [];
    form.information.tests = [];
    form.information.dependencies = [];
    await jsonResponse(await post('/api/delivery', form));
    const packageResponse = await request('/api/export?type=delivery');
    assert.equal(packageResponse.status, 200);
    assert.equal(packageResponse.headers.get('content-type'), 'text/csv; charset=utf-8');
    const csv = await packageResponse.text();
    assert.ok(csv.includes('入参字段映射'));
    assert.ok(csv.includes('出参字段映射'));
    assert.ok(!csv.includes('routeKey'));
    const confirmed = await jsonResponse(await request('/api/state'));
    assert.equal(confirmed.project.delivery.status, 'submitted');
    assert.equal(confirmed.project.readiness.delivery, true);
    await request('/api/export?type=delivery');
    assert.equal((await jsonResponse(await request('/api/state'))).project.delivery.submittedAt, confirmed.project.delivery.submittedAt);
    const info = structuredClone(confirmed.project.delivery.information);
    info.mapping = [];
    await jsonResponse(await post('/api/delivery', { ...form, information: info }));
    assert.equal((await request('/api/export?type=delivery-bundle')).status, 200);
    info.resultCodes = info.resultCodes.filter(row => row.method !== 'pay');
    await jsonResponse(await post('/api/delivery', { ...form, information: info }));
    const missingCodes = await jsonResponse(await request('/api/export?type=delivery'), 422);
    assert.ok(missingCodes.details.includes('pay 结果码映射'));
    assert.equal((await jsonResponse(await request('/api/state'))).project.delivery.status, 'draft');
  }, { generated: true });
});

test('delivery packages use the adapter SDK declaration and reject old or conflicting versions', async () => {
  await withServer(async ({request,post}) => {
    const {project}=await jsonResponse(await request('/api/state'));
    const methods=project.spec.spi;
    const sdkGroup='com.alipay.iacqintegrationhub';
    async function prepare(sdk, deps, supplied=SDK_VERSION) {
      const jar=syntheticJar(methods,'2.0.0',sdk,deps);
      const {project:imported}=await jsonResponse(await request('/api/files?kind=adapter&metadata=1',{
        method:'POST',headers:{'X-File-Name':'channel.jar'},body:jar}));
      const form=formDelivery(methods);
      form.information.adapter=imported.delivery.information.adapter;
      form.information.sdkVersion=supplied;
      const saved=await jsonResponse(await post('/api/delivery',form));
      return saved.project;
    }
    const old=await prepare('',[[sdkGroup,'1.5.3']]);
    assert.deepEqual(old.readiness.declaredSdkVersions,['1.5.3']);
    assert.equal(old.delivery.information.sdkVersion,'1.5.3');
    for(const type of ['delivery','delivery-bundle']) {
      const problem=await jsonResponse(await request('/api/export?type='+type),422);
      assert.ok(problem.details.some(issue=>issue.includes('1.5.3')&&issue.includes(SDK_VERSION)));
    }
    const conflict=await prepare(SDK_VERSION,[[sdkGroup,'1.5.3']]);
    assert.deepEqual(conflict.readiness.declaredSdkVersions,[SDK_VERSION,'1.5.3']);
    assert.equal(conflict.delivery.information.sdkVersion,'');
    await jsonResponse(await request('/api/export?type=delivery-bundle'),422);
    const pom=await prepare('',[[sdkGroup,'${sdk.version}'],['com.example','9.9.9']],'1.5.3');
    assert.deepEqual(pom.readiness.declaredSdkVersions,[SDK_VERSION]);
    assert.equal(pom.delivery.information.sdkVersion,SDK_VERSION);
    const declared=await request('/api/export?type=delivery-bundle');
    assert.equal(declared.status,200);
    const manifest=JSON.parse(readZip(Buffer.from(await declared.arrayBuffer())).get('manifest.json'));
    assert.equal(manifest.sdkVersion,SDK_VERSION);
    assert.equal(manifest.sdkVersionSource,'jar');
    const unverified=await prepare('',[['com.example','9.9.9']],'1.5.3');
    assert.deepEqual(unverified.readiness.declaredSdkVersions,[]);
    await jsonResponse(await request('/api/export?type=delivery-bundle'),422);
    await prepare('',[['com.example','9.9.9']]);
    const manual=await request('/api/export?type=delivery-bundle');
    assert.equal(manual.status,200);
    assert.equal(JSON.parse(readZip(Buffer.from(await manual.arrayBuffer())).get('manifest.json')).sdkVersionSource,'developer');
  }, {generated:true});
});

test('offline delivery bundle uses the verified current JAR and CSV from one submission', async () => {
  await withServer(async context => {
    const { request, post, upload, workspace } = context;
    const {project} = await importFormArtifact(context);
    const bytes = syntheticJar(project.spec.spi);
    const artifact = project.delivery.files.find(file=>file.kind==='adapter');
    await jsonResponse(await upload('protocol','unrelated-protocol.txt',Buffer.from('Unrelated historical attachment')));
    await jsonResponse(await request('/api/export?type=delivery-bundle'),422);
    const form = formDelivery(project.spec.spi);
    form.information.adapter = project.delivery.information.adapter;
    const saved = await jsonResponse(await post('/api/delivery',form));
    const route = '/api/export?type=delivery-bundle';
    const options = {headers:{'If-Match':`"${saved.deliveryFingerprint}"`}};
    await jsonResponse(await request(route,{headers:{'If-Match':'"stale"'}}),412);
    const location = path.join(workspace,'uploads',artifact.id+'.jar');
    const corrupt = Buffer.from(bytes);
    corrupt[corrupt.length-1] ^= 1;
    await writeFile(location,corrupt);
    await jsonResponse(await request(route,options),409);
    assert.equal((await jsonResponse(await request('/api/state'))).project.delivery.status,'draft');
    await writeFile(location,bytes);
    const response = await request(route,options);
    assert.equal(response.status,200);
    assert.equal(response.headers.get('content-type'),'application/zip');
    const zip = readZip(Buffer.from(await response.arrayBuffer()));
    assert.deepEqual([...zip.keys()].sort(),[artifact.name,'delivery.csv','manifest.json'].sort());
    assert.deepEqual(zip.get(artifact.name),bytes);
    const csv = zip.get('delivery.csv');
    assert.equal(csv.includes(Buffer.from('unrelated-protocol.txt')),false);
    assert.ok(csv.includes(Buffer.from(artifact.sha256)));
    const manifest = JSON.parse(zip.get('manifest.json'));
    assert.equal(manifest.flowId,project.id);
    assert.equal(manifest.institutionCode,project.scope.institutionCode);
    assert.equal(manifest.engineeringRevision,project.revision);
    assert.match(manifest.scopeFingerprint,/^[0-9a-f]{64}$/);
    assert.ok(manifest.checkoutMethods.includes('pay'));
    for (const file of manifest.files) {
      assert.equal(file.sha256,sha256(zip.get(file.name)));
      assert.equal(file.size,zip.get(file.name).length);
    }
    const state = (await jsonResponse(await request('/api/state'))).project;
    assert.equal(state.delivery.status,'submitted');
    assert.equal(state.delivery.submittedAt,manifest.submittedAt);
    const csvOnly = await request('/api/export?type=delivery');
    assert.equal(csvOnly.headers.get('content-type'),'text/csv; charset=utf-8');
    assert.match(await csvOnly.text(),/unrelated-protocol\.txt/);
  },{generated:true});
});

test('scanned interface identities and dependencies remain authoritative and an empty scan cannot be filled manually', async () => {
  await withServer(async context => {
    const { request, post } = context;
    const imported = await importFormArtifact(context);
    const form = formDelivery(imported.project.spec.spi);
    form.information.adapter = imported.project.delivery.information.adapter;
    form.information.interfaces[0].implementationClass = 'com.example.Forged';
    form.information.dependencies = [{ coordinates: 'forged:dependency', version: '9', scope: 'runtime', purpose: 'Synthetic attempt' }];
    const saved = await jsonResponse(await post('/api/delivery', form));
    assert.ok(saved.project.delivery.information.interfaces.every(row => row.implementationClass === 'com.example.synthetic.adapter.ChannelAdapter'));
    assert.deepEqual(saved.project.delivery.information.dependencies, []);
    const empty = createZip([{ name: 'META-INF/MANIFEST.MF', data: 'Manifest-Version: 1.0\nImplementation-Version: 1\n\n' }]);
    const replaced = await jsonResponse(await request('/api/files?kind=adapter&metadata=1', { method: 'POST', headers: { 'X-File-Name': 'empty.jar' }, body: empty }));
    assert.deepEqual(replaced.project.delivery.information.interfaces, []);
    const attempted = formDelivery(imported.project.spec.spi);
    attempted.information.adapter = replaced.project.delivery.information.adapter;
    const cannotInvent = await jsonResponse(await post('/api/delivery', attempted));
    assert.deepEqual(cannotInvent.project.delivery.information.interfaces, []);
    await jsonResponse(await request('/api/export?type=delivery'), 422);
  }, { generated: true });
});

test('stale delivery forms cannot overwrite, package or replace current materials', async () => {
  await withServer(async context => {
    const { request, post } = context;
    const initial = await importFormArtifact(context);
    const version = { 'If-Match': `"${initial.deliveryFingerprint}"` };
    const delivery = initial.project.delivery;
    const form = {information:delivery.information,notes:'',merchantMapping:'',keyReferences:[]};
    const changed = await jsonResponse(await post('/api/delivery', { ...form, keyReferences: [
      {id:'KEY-REF-LOCAL',purpose:'SIGN',environment:'UAT',format:'managed',handoffReference:'offline',status:'pending'},
    ] }, version));
    assert.notEqual(changed.deliveryFingerprint, initial.deliveryFingerprint);
    await jsonResponse(await post('/api/delivery', {...form,notes:'old copy'}, version),412);
    await jsonResponse(await post('/api/delivery/rescan',{},version),412);
    for (const type of ['delivery', 'project']) {
      await jsonResponse(await request(`/api/export?type=${type}`,{headers:version}),412);
    }
    await jsonResponse(await request('/api/files?kind=adapter&metadata=1',{
      method:'POST',headers:{...version,'X-File-Name':'replacement.jar'},body:syntheticJar(['pay'],'changed'),
    }),412);
    const current = await jsonResponse(await request('/api/state'));
    assert.deepEqual(current.project.delivery, changed.project.delivery);
    assert.equal(current.deliveryFingerprint, changed.deliveryFingerprint);
    const fresh = { 'If-Match': `"${current.deliveryFingerprint}"` };
    const saved = await jsonResponse(await post('/api/delivery',{...form,keyReferences:current.project.delivery.keyReferences,notes:'fresh edit'},fresh));
    assert.equal(saved.project.delivery.notes,'fresh edit');
  },{generated:true});
});

test('workbench delivery JSON is tied to the saved draft and adds only new information', async () => {
  await withServer(async context => {
    const { request, post } = context;
    await importFormArtifact(context);
    const analysis = await jsonResponse(await request('/api/delivery/analysis'));
    const proposal = { version: 1, projectId: analysis.projectId, artifactSha256: analysis.artifactSha256,
      scopeRevision: analysis.scopeRevision, deliveryFingerprint: analysis.deliveryFingerprint,
      information: { interfaces: [{method:'pay', institutionApi:'POST /payments'}] } };
    await jsonResponse(await post('/api/delivery/supplement', {...proposal,information:{interfaces:[...proposal.information.interfaces,{method:'unknown'}]}}),422);
    assert.deepEqual((await jsonResponse(await request('/api/delivery/analysis'))).information,analysis.information);
    const saved = await jsonResponse(await post('/api/delivery/supplement',proposal));
    assert.equal(saved.project.delivery.information.interfaces.find(row=>row.method==='pay').institutionApi, 'POST /payments');
    await jsonResponse(await post('/api/delivery/supplement',proposal),409);
    const refreshed = await jsonResponse(await request('/api/delivery/analysis'));
    const replay = await jsonResponse(await post('/api/delivery/supplement',{ ...proposal,deliveryFingerprint:refreshed.deliveryFingerprint,
      information:{interfaces:[{method:'pay',institutionApi:'different',notes:'source evidence'}]} }));
    const row = replay.project.delivery.information.interfaces.find(row=>row.method==='pay');
    assert.equal(row.institutionApi,'POST /payments');
    assert.equal(row.notes,'source evidence');
  }, {generated:true});
});

test('agent delivery supplements are scoped to the current scan and reject stale human edits atomically', async () => {
  await withServer(async context => {
    const { request, post } = context;
    const imported = await importFormArtifact(context);
    const analysis = await jsonResponse(await request('/api/delivery/analysis'));
    assert.equal(analysis.projectId, imported.project.id);
    assert.match(analysis.deliveryFingerprint, /^[a-f0-9]{64}$/);
    assert.equal(analysis.artifact.url, imported.project.delivery.files.find(file => file.kind === 'adapter').url);
    assert.ok(analysis.classNames.includes('com.example.synthetic.adapter.ChannelAdapter'));
    const form = formDelivery(imported.project.spec.spi);
    const patch = { projectId: analysis.projectId, artifactSha256: analysis.artifactSha256, scopeRevision: analysis.scopeRevision, deliveryFingerprint: analysis.deliveryFingerprint,
      information: { interfaces: [{ method: 'pay', institutionApi: 'POST https://institution.example.invalid/pay', notes: 'Evidence-backed supplemental description' }],
        mapping: form.information.mapping.filter(row => row.method === 'pay'), resultCodes: form.information.resultCodes.filter(row => row.method === 'pay'),
        security: [{ ...form.information.security[0], methods: ['pay', 'notifyPayment'] }] }, notes: 'Agent-reviewed synthetic evidence' };
    const applied = await jsonResponse(await post('/api/delivery/assist', patch));
    assert.equal(applied.project.delivery.information.interfaces.find(row => row.method === 'pay').institutionApi, patch.information.interfaces[0].institutionApi);
    assert.equal(applied.project.delivery.information.interfaces.find(row => row.method === 'inquiryPayment').institutionApi, '');
    assert.deepEqual(applied.project.delivery.information.security[0].methods, ['pay', 'notifyPayment']);
    const before = structuredClone(applied.project.delivery);
    await jsonResponse(await post('/api/delivery/assist', patch), 409);
    assert.deepEqual((await jsonResponse(await request('/api/state'))).project.delivery, before);
    const refreshed = await jsonResponse(await request('/api/delivery/analysis'));
    await jsonResponse(await post('/api/delivery/assist', { ...patch, projectId: 'different-flow', deliveryFingerprint: refreshed.deliveryFingerprint }), 409);
    const immutable = { ...patch, deliveryFingerprint: refreshed.deliveryFingerprint,
      information: { interfaces: [{ method: 'pay', implementationClass: 'com.example.Forged' }] } };
    await jsonResponse(await post('/api/delivery/assist', immutable), 422);
    const unknown = { ...patch, deliveryFingerprint: refreshed.deliveryFingerprint,
      information: { mapping: [{ ...form.information.mapping[0], method: 'missingMethod' }] } };
    await jsonResponse(await post('/api/delivery/assist', unknown), 422);
    const manual = { information: applied.project.delivery.information, keyReferences: [], merchantMapping: '', notes: 'Human edit after inspect' };
    await jsonResponse(await post('/api/delivery', manual));
    await jsonResponse(await post('/api/delivery/assist', { ...patch, deliveryFingerprint: refreshed.deliveryFingerprint }), 409);
    assert.equal((await jsonResponse(await request('/api/state'))).project.delivery.notes, manual.notes);
    const scannedAgain = await jsonResponse(await post('/api/delivery/rescan', {}));
    assert.equal(scannedAgain.project.delivery.notes, manual.notes);
    assert.equal(scannedAgain.project.delivery.information.interfaces.length, analysis.interfaces.length);
  }, { generated: true });
});

test('a second server cannot open or change an active workspace', async () => {
  await withServer(async ({ request, workspace }) => {
    const before = await jsonResponse(await request('/api/state'));
    const stored = await readFile(path.join(workspace, 'project.json'), 'utf8');
    await assert.rejects(async () => {
      const duplicate = await createWorkbenchServer({ workspace, runtime: { cliReady: false, javaReady: false, mavenReady: false, workspace } });
      duplicate.close();
    });
    assert.equal(await readFile(path.join(workspace, 'project.json'), 'utf8'), stored);
    const after = await jsonResponse(await request('/api/state'));
    assert.deepEqual(after.project, before.project);
  }, { generated: true });
});

test('HTTP uploads preserve bytes and digests while rejecting secrets and nonlocal requests', async () => {
  await withServer(async ({ request, post, upload, origin }) => {
    const bytes = Buffer.from('Synthetic field mapping evidence\n', 'utf8');
    const saved = await jsonResponse(await upload('mapping', '字段映射.md', bytes));
    const material = saved.project.delivery.files.find(file => file.kind === 'mapping');
    assert.equal(material.sha256, sha256(bytes));
    assert.equal(material.size, bytes.length);
    assert.equal('storagePath' in material, false);
    const downloaded = await request(material.url);
    assert.equal(downloaded.status, 200);
    assert.match(downloaded.headers.get('content-disposition'), /attachment/);
    assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), bytes);
    await jsonResponse(await upload('security', 'secret.txt', Buffer.from('-----BEGIN PRIVATE KEY-----\nsynthetic\n-----END PRIVATE KEY-----')), 422);
    await jsonResponse(await upload('tests', 'request.json', Buffer.from('{"clientSecret":"synthetic-secret"}')), 422);
    await jsonResponse(await upload('adapter', 'adapter.jar', Buffer.from('not-a-jar')), 422);
    await jsonResponse(await upload('unsupported', 'data.txt', bytes), 422);
    await jsonResponse(await request('/api/files/unknown-file'), 404);
    await jsonResponse(await post('/api/scope', { scope: scope() }, { Origin: 'https://unrelated.example' }), 403);
    await jsonResponse(await fetch(origin + '/api/scope', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }), 403);
    const hostStatus = await new Promise((resolve, reject) => {
      const call = http.get(origin + '/api/state', { headers: { Host: 'unrelated.example' } }, response => { response.resume(); response.on('end', () => resolve(response.statusCode)); });
      call.on('error', reject);
    });
    assert.equal(hostStatus, 403);
    const state = await jsonResponse(await request('/api/state'));
    assert.equal(state.project.delivery.files.length, 1);
  });
});

test('a legacy development JAR remains downloadable and cannot be uploaded as a completed adapter', async () => {
  const scaffold = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('synthetic untouched development scaffold')]);
  await withServer(async ({ request, upload, workspace, restart }) => {
    const stateFile = path.join(workspace,'project.json');
    const prior = JSON.parse(await readFile(stateFile,'utf8'));
    const file = prior.generation.files[0];
    file.storagePath = path.join(workspace,file.name);
    await writeFile(file.storagePath,scaffold);
    await writeFile(stateFile,JSON.stringify(prior));
    await restart();
    const download = await request('/api/download/development-jar');
    assert.equal(download.status,200);
    assert.deepEqual(Buffer.from(await download.arrayBuffer()), scaffold);
    const rejected = await jsonResponse(await upload('adapter', 'renamed-completed-adapter.jar', scaffold), 422);
    assert.match(rejected.error, /脚手架/);
    const unchanged = await jsonResponse(await request('/api/state'));
    assert.equal(unchanged.project.delivery.files.some(file => file.kind === 'adapter'), false);
    assert.equal(unchanged.project.generation.files[0].sha256, sha256(scaffold));
    // Upload acceptance is only a local material record, not proof that these
    // distinct synthetic bytes passed any implementation or delivery checks.
    const differentArtifact = Buffer.concat([scaffold, Buffer.from('-distinct-synthetic-upload')]);
    const accepted = await jsonResponse(await upload('adapter', 'distinct-upload.jar', differentArtifact));
    const adapter = accepted.project.delivery.files.find(file => file.kind === 'adapter');
    assert.equal(adapter.sha256, sha256(differentArtifact));
    assert.equal(adapter.revision, accepted.project.revision);
    assert.equal(accepted.project.readiness.delivery, false);
    assert.equal(accepted.project.readiness.review, false);
  }, { generated: true, generationFiles: [{
    name: 'development-scaffold.jar', kind: 'development-jar', size: scaffold.length,
    sha256: sha256(scaffold), url: '/api/download/development-jar', purpose: 'development-scaffold', verification: 'not-run',
  }] });
});

test('an uploaded JAR populates delivery metadata, preserves form edits and supports idempotent retries', async () => {
  const jar = createZip([
    { name: 'com/example/synthetic/adapter/ChannelAdapter.class', data: createSpiClassFixture(scope().capabilities.concat(scope().notifications), { className: 'com.example.synthetic.adapter.ChannelAdapter' }) },
    { name: 'META-INF/MANIFEST.MF', data: 'Manifest-Version: 1.0\r\nImplementation-Title: synthetic-adapter\r\nImplementation-Version: 2.3.4\r\nIAIS-SDK-Version: 1.5.5\r\n\r\n' },
    { name: 'META-INF/maven/com.example/synthetic-adapter/pom.properties', data: 'groupId=com.example\nartifactId=synthetic-adapter\nversion=2.3.4\n' },
    { name: 'META-INF/spring/synthetic-adapter.xml', data: '<beans xmlns:context="http://www.springframework.org/schema/context"><context:component-scan base-package="com.example.synthetic.adapter"/></beans>' },
  ]);
  await withServer(async context => {
    const { request, post, restart } = context;
    const uploadJar = () => request('/api/files?kind=adapter&metadata=1', {
      method: 'POST', headers: { 'X-File-Name': 'synthetic-adapter.jar' }, body: jar,
    });
    const imported = await jsonResponse(await uploadJar());
    const artifact = imported.project.delivery.files.find(file => file.kind === 'adapter');
    const information = imported.project.delivery.information;
    assert.equal(information.adapter.name, 'synthetic-adapter.jar');
    assert.equal(information.adapter.version, '2.3.4');
    assert.equal(information.adapter.sha256, sha256(jar));
    assert.equal(information.adapter.handoffReference, 'synthetic-adapter.jar');
    assert.equal(information.sdkVersion, '1.5.5');
    assert.equal(information.implementationPackage, 'com.example.synthetic.adapter');
    assert.deepEqual(information.interfaces.map(row => row.method).sort(), [...imported.project.spec.spi].sort());
    assert.equal(artifact.metadata.artifactId, 'synthetic-adapter');
    const form = formDelivery(imported.project.spec.spi);
    form.information.adapter = information.adapter;
    form.notes = 'Synthetic notes entered before importing or replacing an artifact.';
    await jsonResponse(await post('/api/delivery', form));
    const ready = await readyUat(context);
    const retried = await jsonResponse(await uploadJar());
    assert.equal(retried.project.delivery.files.find(file => file.kind === 'adapter').id, artifact.id);
    assert.equal(retried.project.delivery.submittedAt, ready.project.delivery.submittedAt);
    assert.equal(retried.project.readiness.uatReady, true);
    assert.equal(retried.project.delivery.notes, form.notes);
    assert.deepEqual(retried.project.delivery.information.mapping, form.information.mapping);
    const bytes = Buffer.from(await (await request(artifact.url)).arrayBuffer());
    assert.deepEqual(bytes, jar);
    const csv = await (await request('/api/export?type=delivery')).text();
    assert.ok(csv.includes('2.3.4'));
    assert.ok(csv.includes(sha256(jar)));
    await restart();
    const restored = await jsonResponse(await request('/api/state'));
    assert.equal(restored.project.delivery.information.adapter.sha256, sha256(jar));
  }, { generated: true });
});

test('JAR replacement clears unknown metadata and rejects damaged archives without changing delivery', async () => {
  await withServer(async ({ request, post }) => {
    const uploadJar = (name, body) => request('/api/files?kind=adapter&metadata=1', {
      method: 'POST', headers: { 'X-File-Name': encodeURIComponent(name) }, body,
    });
    const firstJar = syntheticJar(scope().capabilities.concat(scope().notifications));
    const imported = await jsonResponse(await uploadJar('first.jar', firstJar));
    const form = formDelivery(imported.project.spec.spi);
    form.information.adapter = imported.project.delivery.information.adapter;
    await jsonResponse(await post('/api/delivery', form));
    const invalid = structuredClone(form);
    invalid.information.adapter.sha256 = 'b'.repeat(64);
    await jsonResponse(await post('/api/delivery', invalid), 422);
    const before = await jsonResponse(await request('/api/state'));
    await jsonResponse(await uploadJar('broken.jar', firstJar.subarray(0, firstJar.length - 8)), 422);
    const excessiveVersion = createZip([{ name: 'META-INF/MANIFEST.MF', data: `Manifest-Version: 1.0\nImplementation-Version: ${'v'.repeat(101)}\n\n` }]);
    await jsonResponse(await uploadJar('long-version.jar', excessiveVersion), 422);
    const after = await jsonResponse(await request('/api/state'));
    assert.deepEqual(after.project.delivery, before.project.delivery);
    const noMetadata = createZip([{ name: 'com/example/Synthetic.txt', data: 'Synthetic fixture, never executed.' }]);
    const replaced = await jsonResponse(await uploadJar('replacement-9.9.9.jar', noMetadata));
    assert.equal(replaced.project.delivery.information.adapter.name, 'replacement-9.9.9.jar');
    assert.equal(replaced.project.delivery.information.adapter.version, '');
    assert.equal(replaced.project.delivery.information.sdkVersion, '');
    assert.equal(replaced.project.delivery.information.implementationPackage, '');
    assert.equal(replaced.project.delivery.information.adapter.sha256, sha256(noMetadata));
    assert.equal(replaced.project.delivery.information.adapter.handoffReference, 'replacement-9.9.9.jar');
    assert.equal(replaced.project.delivery.status, 'draft');
    assert.equal(replaced.project.readiness.uatReady, false);
    assert.deepEqual(replaced.project.delivery.information.mapping, []);
  }, { generated: true });
});

test('HTTP workflow gates formal review on actual sandbox responses, including non-2xx results', async () => {
  await withServer(async ({ request, post, upload, workspace }) => {
    await jsonResponse(await post('/api/deployment', { ticket: 'D-001', endpoints: {} }), 404);
    await jsonResponse(await post('/api/delivery/submit', {}), 409);
    const jar = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('synthetic upload fixture; never executed')]);
    for (const kind of ['adapter', 'mapping', 'security', 'resultCodes', 'endpoints', 'tests', 'dependencies']) {
      await jsonResponse(await upload(kind, kind === 'adapter' ? 'adapter.jar' : `${kind}.md`, kind === 'adapter' ? jar : Buffer.from(`Synthetic ${kind} fixture evidence.`)));
    }
    const delivery = {
      keyReferences: [{ id: 'KEY-001', purpose: 'SIGN', environment: 'UAT', format: 'Managed reference', handoffReference: 'SECURE-HANDOFF-001', status: 'completed' }],
      merchantMapping: 'Synthetic merchant identity confirmed by the test fixture.', notes: 'HTTP model tests; no real payment or deployment is performed.',
    };
    const ready = await jsonResponse(await post('/api/delivery', delivery));
    assert.equal(ready.project.readiness.deliveryComplete, true);
    assert.equal(ready.project.readiness.delivery, false);
    const waiting = await jsonResponse(await post('/api/delivery/submit', {}));
    assert.equal(waiting.project.delivery.status, 'submitted');
    assert.equal(waiting.project.readiness.uatReady, false);
    assert.equal(waiting.project.readiness.uatRecordable, true);
    assert.ok(waiting.project.uat.cases.length > 0);
    await jsonResponse(await post(`/api/cases/${waiting.project.uat.cases[0].id}`, { status: 'passed' }), 409);
    const offlineEvidence = await jsonResponse(await upload('uatEvidence', 'early.txt', Buffer.from('Synthetic offline evidence'), waiting.project.uat.cases[0].id));
    assert.match(offlineEvidence.project.readiness.uatEvidenceRevision, /^local:/);
    const deployed = await readyUat({ request, post, workspace });
    assert.equal(deployed.project.readiness.uatReady, true);
    assert.equal('deployment' in deployed.project, false);
    assert.deepEqual(Object.keys(deployed.project.uatEnvironment).sort(), ['readyAt', 'revision', 'status']);
    const cases = deployed.project.uat.cases;
    assert.ok(cases.length > 0);
    await jsonResponse(await post(`/api/cases/${cases[0].id}`, { status: 'passed' }), 409);
    await jsonResponse(await request('/api/export?type=uat'), 409);
    await jsonResponse(await post('/api/review', { status: 'approved', reviewer: 'R', record: 'REVIEW-001' }), 409);
    for (const item of cases) await recordFixture(post, item);
    await jsonResponse(await upload('uatEvidence', 'observed-response.json', Buffer.from('{"synthetic":"verified by HTTP test fixture"}'), cases.at(-1).id));
    const allResponded = await jsonResponse(await request('/api/state'));
    assert.equal(allResponded.project.readiness.uat, true);
    assert.equal(allResponded.project.readiness.review, false);
    assert.equal(allResponded.project.readiness.responseCases, cases.length);
    await jsonResponse(await post('/api/review', { status: 'approved', reviewer: 'R', record: 'REVIEW-001' }), 409);
    const exported = await request('/api/export?type=uat');
    assert.equal(exported.status, 200);
    assert.equal(exported.headers.get('content-type'), 'application/zip');
    const zip = Buffer.from(await exported.arrayBuffer());
    const entries = readZip(zip);
    assert.ok(entries.has('uat/cases.json'));
    assert.ok(entries.has('uat/environment.json'));
    assert.ok(entries.has('uat/scope.json'));
    assert.equal(entries.has('uat/deployment.json'), false);
    assert.ok([...entries.keys()].some(name => name.startsWith('materials/uatEvidence/')));
    assert.ok(![...entries.keys()].some(name => name.endsWith('-early.txt')));
    const records = JSON.parse(entries.get('uat/cases.json'));
    assert.equal(records.length, uatMethods(deployed.project.scope).length);
    assert.ok(records.every(item => item.execution.statusCode === 422 && !Object.hasOwn(item, 'status')));
    const coverage = JSON.parse(entries.get('uat/coverage.json'));
    assert.equal(coverage.length, cases.length);
    assert.ok(coverage.every(item => item.httpStatus === 422 && item.executionId));
    const report = await jsonResponse(await request('/api/state'));
    assert.equal(report.project.uat.exportSha256, sha256(zip));
    assert.ok(report.project.uat.exportedAt);
    const reviewed = await jsonResponse(await post('/api/review', { status: 'approved', reviewer: 'Synthetic internal reviewer', record: 'SYNTHETIC-REVIEW-001', notes: 'Only records a fixture outcome.' }));
    assert.equal(reviewed.project.readiness.review, true);
    const newJar = Buffer.concat([jar, Buffer.from('revision-two')]);
    const replaced = await jsonResponse(await upload('adapter', 'adapter-v2.jar', newJar));
    assert.equal(replaced.project.uatEnvironment.status, 'waiting');
    assert.equal(replaced.project.delivery.status, 'draft');
    assert.equal(replaced.project.review.status, 'pending');
    assert.equal(replaced.project.uat.exportedAt, null);
    assert.ok(replaced.project.uat.cases.every(item => item.status === 'not_run' && item.request.url === checkoutSandboxUrl(item.capability)));
    assert.equal(replaced.project.readiness.uatReady, false);
    assert.equal(replaced.project.readiness.review, false);
    const exportedProject = await request('/api/export?type=project');
    const projectEntries = readZip(Buffer.from(await exportedProject.arrayBuffer()));
    const archivedState = projectEntries.get('project.json').toString('utf8');
    assert.equal(archivedState.includes('storagePath'), false);
    assert.equal(JSON.parse(archivedState).delivery.files.find(file => file.kind === 'adapter').sha256, sha256(newJar));
  }, { generated: true, executeRequest: fixtureGateway });
});

test('concurrent UAT export and new execution cannot certify a stale report', async () => {
  await withServer(async ({ request, post, upload, workspace }) => {
    const jar = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('synthetic adapter; never executed')]);
    for (const kind of ['adapter', 'mapping', 'security', 'resultCodes', 'endpoints', 'tests', 'dependencies']) {
      await jsonResponse(await upload(kind, kind === 'adapter' ? 'adapter.jar' : `${kind}.md`, kind === 'adapter' ? jar : Buffer.from(`Synthetic ${kind} fixture.`)));
    }
    const delivery = await jsonResponse(await post('/api/delivery', {
      merchantMapping: 'Synthetic test merchant mapping.', notes: '',
      keyReferences: [{ id: 'KEY-001', purpose: 'SIGN', environment: 'UAT', format: 'managed', handoffReference: 'SECURE-TEST-001', status: 'completed' }],
    }));
    assert.equal(delivery.project.readiness.deliveryComplete, true);
    const deployed = await readyUat({ request, post, workspace });
    const cases = deployed.project.uat.cases;
    for (const item of cases) await recordFixture(post, item);
    // Include an attachment read during the archive transaction.
    await jsonResponse(await upload('uatEvidence', 'synthetic-evidence.txt', Buffer.alloc(1024 * 1024, 0x45), cases.at(-1).id));
    const firstExport = await request('/api/export?type=uat');
    assert.equal(firstExport.status, 200);
    await firstExport.arrayBuffer();
    const approved = await jsonResponse(await post('/api/review', { status: 'approved', reviewer: 'Synthetic reviewer', record: 'FIXTURE-REVIEW-001' }));
    assert.equal(approved.project.readiness.review, true);

    const [archive] = await Promise.all([
      (async () => {
        const response = await request('/api/export?type=uat');
        assert.equal(response.status, 200);
        return Buffer.from(await response.arrayBuffer());
      })(),
      recordFixture(post, cases[0], 'updated-synthetic-trace'),
    ]);
    const latest = await jsonResponse(await request('/api/state'));
    assert.equal(latest.project.uat.cases[0].execution.traceId, 'updated-synthetic-trace');
    assert.equal(latest.project.review.status, 'pending');
    assert.equal(latest.project.readiness.review, false);
    if (latest.project.uat.exportedAt) {
      const archivedCases = JSON.parse(readZip(archive).get('uat/coverage.json'));
      assert.deepEqual(archivedCases.map(item => item.executionId), latest.project.uat.cases.map(item => item.execution.id),
        'The certified export must contain the current case evidence');
      assert.equal(latest.project.uat.exportSha256, sha256(archive));
    } else {
      await jsonResponse(await post('/api/review', { status: 'approved', reviewer: 'Synthetic reviewer', record: 'FIXTURE-STALE-REVIEW' }), 409);
    }
  }, { generated: true, executeRequest: fixtureGateway });
});

test('internal readiness refresh preserves evidence and revokes changed or withdrawn environments', async () => {
  await withServer(async ({ request, post, upload, workspace }) => {
    const jar = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('synthetic environment binding fixture')]);
    for (const kind of ['adapter', 'mapping', 'security', 'resultCodes', 'endpoints', 'tests', 'dependencies']) {
      await jsonResponse(await upload(kind, kind === 'adapter' ? 'adapter.jar' : `${kind}.md`, kind === 'adapter' ? jar : Buffer.from(`Synthetic ${kind} fixture.`)));
    }
    const materials = {
      merchantMapping: 'Synthetic environment mapping.', notes: '',
      keyReferences: [{ id: 'KEY-001', purpose: 'SIGN', environment: 'UAT', format: 'managed', handoffReference: 'SECURE-TEST-001', status: 'completed' }],
    };
    await jsonResponse(await post('/api/delivery', materials));
    const ready = await readyUat({ request, post, workspace });
    const item = ready.project.uat.cases[0];
    const original = (await recordFixture(post, item)).project.uat.cases[0].execution;
    await jsonResponse(await upload('uatEvidence', 'environment-bound.txt', Buffer.from('Synthetic evidence for original environment.'), item.id));
    const same = await jsonResponse(await request('/api/state'));
    assert.deepEqual(same.project.uat.cases[0].execution, original);
    assert.equal(same.project.uatEnvironment.revision, ready.project.uatEnvironment.revision);
    assert.equal(same.project.uatEnvironment.readyAt, ready.project.uatEnvironment.readyAt);

    const reconfigured = await readyUat({ request, post, workspace }, 'synthetic-2');
    assert.notEqual(reconfigured.project.uatEnvironment.revision, ready.project.uatEnvironment.revision);
    assert.ok(reconfigured.project.uat.cases.every(item => !item.execution));
    const historical = await request('/api/export?type=uat-run');
    assert.equal(historical.status, 200);
    const archived = JSON.parse(readZip(Buffer.from(await historical.arrayBuffer())).get('uat/cases.json'));
    assert.deepEqual(archived[0].execution, original);
    await internalReadiness({ workspace, command: 'uat-wait' });
    const withdrawn = await jsonResponse(await request('/api/state'));
    assert.equal(withdrawn.project.readiness.uatReady, false);
    assert.equal(withdrawn.project.delivery.status, 'submitted');
    const offline = await recordFixture(post, item, 'offline-trace');
    assert.equal(offline.project.readiness.uatRunExportable, true);
    assert.equal(offline.project.readiness.uat, false);

    await readyUat({ request, post, workspace }, 'synthetic-3');
    await jsonResponse(await post('/api/delivery', { ...materials, merchantMapping: 'Changed synthetic merchant mapping.' }));
    const resubmitted = await jsonResponse(await post('/api/delivery/submit', {}));
    assert.equal(resubmitted.project.readiness.uatReady, false);
    const stale = await jsonResponse(await request('/api/state'));
    assert.equal(stale.project.readiness.uatReady, false, 'A manifest from an earlier submission cannot unlock changed materials');

    const manifestFile = path.join(workspace, 'internal/uat-readiness.json');
    const record = JSON.parse(await readFile(manifestFile, 'utf8'));
    const config = path.join(workspace, 'invalid-readiness.json');
    await writeFile(config, JSON.stringify({ ...record, artifactSha256: 'a'.repeat(64) }));
    await assert.rejects(internalReadiness({ workspace, command: 'uat-ready', config }));
    // Even a malformed direct internal update cannot unlock the public API.
    await writeFile(manifestFile, '{malformed');
    const invalid = await jsonResponse(await request('/api/state'));
    assert.equal(invalid.project.readiness.uatReady, false);
    assert.equal(JSON.stringify(invalid).includes('SyntaxError'), false);
  }, { generated: true, executeRequest: fixtureGateway });
});

test('local UAT run exports edited requests and current evidence without granting review readiness', async () => {
  await withServer(async ({ request, post, upload, restart }) => {
    const initial = await jsonResponse(await request('/api/state'));
    const item = initial.project.uat.cases.find(candidate => candidate.capability === 'pay');
    const caseRoute = `/api/cases/${item.id}`;
    const saveRequest = data => request(caseRoute + '/request', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
    });
    const customBody = { ...item.request.body, paymentRequestId: 'UAT-CUSTOM-001' };
    await jsonResponse(await saveRequest({ body: customBody, headers: { Authorization: 'Bearer synthetic-test' } }), 422);
    await jsonResponse(await saveRequest({ body: customBody, url: 'https://example.test/' }), 422);
    const draft = await jsonResponse(await saveRequest({ body: customBody, clientId: testClientId, expectedRequestRevision: '' }));
    const edited = draft.project.uat.cases.find(candidate => candidate.id === item.id);
    assert.equal(edited.requestCustomized, true);
    assert.deepEqual(edited.request.body, customBody);
    assert.equal(edited.request.headers['Client-Id'], testClientId);
    assert.deepEqual(edited.requestExample, item.requestExample);
    await jsonResponse(await post(caseRoute, { status: 'failed' }), 409);
    await jsonResponse(await request('/api/export?type=uat-run'), 409);

    const submitted = await submitLocalDelivery({ post, upload });
    assert.equal(submitted.project.readiness.uatReady, false);
    assert.equal(submitted.project.readiness.uatRecordable, true);
    const savedRequest = submitted.project.uat.cases.find(candidate => candidate.id === item.id);
    assert.deepEqual(savedRequest.request.body, customBody);
    assert.equal(savedRequest.requestRevision, edited.requestRevision);
    await jsonResponse(await saveRequest({ reset: true, expectedRequestRevision: '' }), 409);
    await jsonResponse(await post(caseRoute, { status: 'failed', expectedRequestRevision: '' }), 409);
    await jsonResponse(await request(`/api/files?kind=uatEvidence&caseId=${item.id}&expectedRequestRevision=`, {
      method: 'POST', headers: { 'X-File-Name': 'outdated.txt' }, body: 'Synthetic stale-form evidence',
    }), 409);
    await jsonResponse(await request(`/api/files?kind=uatEvidence&caseId=${item.id}&expectedUatEvidenceRevision=old-delivery`, {
      method: 'POST', headers: { 'X-File-Name': 'outdated.txt' }, body: 'Synthetic evidence for an old delivery',
    }), 409);
    const result = await jsonResponse(await post(caseRoute + '/execute', { expectedRequestRevision: edited.requestRevision }));
    const execution = result.project.uat.cases.find(candidate => candidate.id === item.id).execution;
    const attached = await jsonResponse(await upload('uatEvidence', 'uat-result.txt', Buffer.from('Synthetic observed response'), item.id));
    const evidence = attached.project.delivery.files.find(file => file.kind === 'uatEvidence');
    assert.equal(evidence.requestRevision, edited.requestRevision);
    assert.equal(evidence.uatFingerprint, submitted.project.readiness.uatEvidenceRevision);
    assert.equal(evidence.executionId, execution.id);
    assert.equal(result.project.readiness.uatRunExportable, true);
    const archive = await request('/api/export?type=uat-run');
    assert.equal(archive.status, 200);
    const files = readZip(Buffer.from(await archive.arrayBuffer()));
    const summary = JSON.parse(files.get('uat/summary.json'));
    assert.deepEqual([summary.executedCases, summary.responseCases, summary.totalCases], [1, 1, result.project.uat.cases.length]);
    assert.equal(summary.confirmedEnvironment, false);
    const [record] = JSON.parse(files.get('uat/cases.json'));
    assert.equal(record.id, item.id);
    assert.deepEqual(record.execution.request.body, customBody);
    assert.deepEqual(record.execution, execution);
    const manifest = JSON.parse(files.get('uat/evidence.json'));
    assert.deepEqual(manifest.map(file => file.id), [evidence.id]);
    assert.equal(files.get(manifest[0].path).toString(), 'Synthetic observed response');
    assert.equal(files.has('project.json'), false);
    await jsonResponse(await request('/api/export?type=uat'), 409);
    await jsonResponse(await post('/api/review', { status: 'approved', reviewer: 'Synthetic reviewer', record: 'REVIEW-001' }), 409);

    await restart();
    const restored = await jsonResponse(await request('/api/state'));
    assert.equal(restored.project.readiness.uatRunExportable, true);
    assert.equal(restored.project.uat.exportedAt, null);
    assert.equal(restored.project.uat.cases.find(candidate => candidate.id === item.id).requestRevision, edited.requestRevision);
    const reset = await jsonResponse(await saveRequest({ reset: true, expectedRequestRevision: edited.requestRevision }));
    const resetItem = reset.project.uat.cases.find(candidate => candidate.id === item.id);
    assert.deepEqual(resetItem.request, item.requestExample);
    assert.equal(resetItem.execution, undefined);
    assert.equal(reset.project.readiness.uatRunExportable, true);
    await recordFixture(post, resetItem, 'after-reset');
    const rerun = readZip(Buffer.from(await (await request('/api/export?type=uat-run')).arrayBuffer()));
    assert.deepEqual(JSON.parse(rerun.get('uat/evidence.json')), []);
    assert.equal(rerun.has(manifest[0].path), false);
  }, { generated: true, executeRequest: fixtureGateway });
});

test('case execution locks the sandbox route and headers, then exports the redacted response', async () => {
  const encodedSignature = encodeURIComponent(testSignature);
  const sentBody = { paymentRequestId: 'UAT-EXECUTE-001', resultWanted: 'DECLINED' };
  let observed;
  await withUatEndpoint((request, response) => {
    let body = '';
    request.setEncoding('utf8');
    request.on('data', chunk => { body += chunk; });
    request.on('end', () => {
      observed = { url: request.url, method: request.method, headers: request.headers, body };
      response.writeHead(422, {
        'Content-Type': 'application/json',
        'Set-Cookie': ['synthetic=do-not-store', 'other=also-do-not-store'],
        'X-Trace-Id': 'mock-trace-001',
        'X-Synthetic-Result': 'DECLINED',
        'X-Synthetic-Echo': request.headers.signature,
      });
      response.end(JSON.stringify({ result: 'DECLINED', echoedValue: encodedSignature, echoedHeader: request.headers.signature }));
    });
  }, async executeRequest => {
    await withServer(async ({ request, post, upload, restart }) => {
      const { project: submitted } = await submitLocalDelivery({ post, upload });
      const item = submitted.uat.cases.find(candidate => candidate.capability === 'pay');
      const casesRoute = `/api/projects/${submitted.id}/cases`;
      const caseRoute = `${casesRoute}/${item.id}`;
      const saveRequest = (route, data) => request(route + '/request', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
      });
      const { project: configured } = await jsonResponse(await saveRequest(caseRoute, { body: sentBody, clientId: testClientId }));
      const saved = configured.uat.cases.find(candidate => candidate.id === item.id);
      const versions = { expectedRequestRevision: saved.requestRevision, expectedUatEvidenceRevision: configured.readiness.uatEvidenceRevision };
      await jsonResponse(await post(caseRoute + '/execute', { ...versions, expectedRequestRevision: '' }), 409);
      await jsonResponse(await post(caseRoute + '/execute', { ...versions, signature: '' }), 422);
      await jsonResponse(await post(caseRoute + '/execute', { ...versions, request: { headers: { 'X-Arbitrary': 'value' } } }), 422);
      await jsonResponse(await post(caseRoute + '/execute', { ...versions, transientHeaders: { Authorization: 'value' } }), 422);
      assert.equal(observed, undefined);
      const auth = signingFields();
      const { project: ran } = await jsonResponse(await post(caseRoute + '/execute', { ...versions, ...auth }));
      const ranCase = ran.uat.cases.find(candidate => candidate.id === item.id);
      assert.equal(observed.url, '/ams/sandbox/api/v1/payments/pay');
      assert.equal(observed.method, 'POST');
      assert.equal(observed.headers.signature, 'algorithm=RSA256,signature=' + encodedSignature);
      assert.equal(observed.headers['client-id'], auth.clientId);
      assert.equal(observed.headers['request-time'], auth.requestTime);
      assert.equal(observed.headers['content-type'], 'application/json; charset=UTF-8');
      assert.deepEqual(JSON.parse(observed.body), sentBody);
      assert.equal(ranCase.status, 'not_run');
      assert.equal(ranCase.execution.statusCode, 422);
      assert.equal(JSON.parse(ranCase.execution.body).result, 'DECLINED');
      assert.equal(ranCase.execution.redacted, true);
      assert.equal(ranCase.execution.truncated, false);
      assert.equal(ranCase.execution.traceId, 'mock-trace-001');
      assert.ok(Number.isFinite(ranCase.execution.durationMs));
      assert.equal(ranCase.execution.request.headers.Signature, '[REDACTED]');
      assert.equal(ranCase.execution.responseHeaders['content-type'], 'application/json');
      assert.equal(ranCase.execution.responseHeaders['x-trace-id'], 'mock-trace-001');
      assert.equal(ranCase.execution.responseHeaders['x-synthetic-result'], 'DECLINED');
      assert.equal(ranCase.execution.responseHeaders['x-synthetic-echo'], '[REDACTED]');
      assert.deepEqual(ranCase.execution.responseHeaders['set-cookie'], ['[REDACTED]', '[REDACTED]']);
      assert.equal(JSON.parse(ranCase.execution.body).echoedValue, '[REDACTED]');
      assert.ok(!JSON.stringify(ran).includes(encodedSignature));
      assert.doesNotMatch(JSON.stringify(ran), /do-not-store/);
      assert.equal(ran.readiness.uatRunExportable, true);
      await jsonResponse(await post(caseRoute, { ...versions, status: 'passed', executionId: 'old-execution' }), 409);
      const attach = executionId => request(`/api/projects/${submitted.id}/files?` + new URLSearchParams({
        kind: 'uatEvidence', caseId: item.id, ...versions, expectedExecutionId: executionId,
      }), { method: 'POST', headers: { 'X-File-Name': 'synthetic-execution.txt' }, body: 'Synthetic execution evidence.' });
      await jsonResponse(await attach('old-execution'), 409);
      const { project: evidenceProject } = await jsonResponse(await attach(ranCase.execution.id));
      const evidence = evidenceProject.delivery.files.find(file => file.kind === 'uatEvidence');
      assert.equal(evidence.executionId, ranCase.execution.id);
      const manualVerdict = await jsonResponse(await post(caseRoute, { ...versions, status: 'passed', executionId: ranCase.execution.id }), 409);
      assert.match(manualVerdict.error, /Antom 复核/);
      assert.equal(evidenceProject.readiness.uatRunExportable, true);
      assert.equal(evidenceProject.readiness.uat, false);
      const other = evidenceProject.uat.cases.find(candidate => candidate.capability === 'inquiryPayment');
      const otherRoute = `${casesRoute}/${other.id}`;
      const { project: savedOther } = await jsonResponse(await saveRequest(otherRoute, {
        body: { paymentRequestId: 'UAT-EXECUTE-002' }, clientId: testClientId,
      }));
      const otherRevision = savedOther.uat.cases.find(candidate => candidate.id === other.id).requestRevision;
      await jsonResponse(await post(otherRoute + '/execute', { ...versions, expectedRequestRevision: otherRevision }));
      const archive = await request('/api/export?type=uat-run');
      assert.equal(archive.status, 200);
      const files = readZip(Buffer.from(await archive.arrayBuffer()));
      const summary = JSON.parse(files.get('uat/summary.json'));
      assert.deepEqual([summary.executedCases, summary.responseCases], [2, 2]);
      const records = JSON.parse(files.get('uat/cases.json'));
      const exported = records.find(candidate => candidate.id === item.id);
      assert.equal(Object.hasOwn(exported, 'status'), false);
      assert.equal(exported.traceId, 'mock-trace-001');
      assert.deepEqual(exported.execution, ranCase.execution);
      assert.ok(!JSON.stringify(records).includes(encodedSignature));
      assert.doesNotMatch(JSON.stringify(records), /do-not-store/);
      const pending = records.find(candidate => candidate.id === other.id);
      assert.equal(pending.execution.statusCode, 422);
      const [manifest] = JSON.parse(files.get('uat/evidence.json'));
      assert.equal(manifest.executionId, ranCase.execution.id);
      assert.equal(files.get(manifest.path).toString(), 'Synthetic execution evidence.');
      await restart();
      const { project: restored } = await jsonResponse(await request('/api/state'));
      assert.deepEqual(restored.uat.cases.find(candidate => candidate.id === item.id).execution, ranCase.execution);
    }, { generated: true, executeRequest });
  });
});

test('direct Send records the latest request per interface, including a dispatched request without a response', async () => {
  const observed = [];
  await withUatEndpoint(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks));
    observed.push({ path: request.url, clientId: request.headers['client-id'], body });
    if (body.paymentRequestId === 'UAT-DIRECT-002') request.socket.destroy();
    else {
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ result: { traceId: 'mock-first-payment' } }));
    }
  }, async executeRequest => {
    await withServer(async ({ request, post, upload, restart }) => {
      const { project } = await submitLocalDelivery({ post, upload });
      const paymentCases = project.uat.cases.filter(item => item.capability === 'pay');
      assert.equal(paymentCases.length, 1);
      const [item] = paymentCases;
      const versions = { expectedRequestRevision: '', expectedUatEvidenceRevision: project.readiness.uatEvidenceRevision };
      const execute = value => post(`/api/cases/${item.id}/execute`, { ...versions, clientId: 'SANDBOX_' + value,
        request: { body: { paymentRequestId: value } } });
      const firstState = (await jsonResponse(await execute('UAT-DIRECT-001'))).project;
      const prior = firstState.uat.cases.find(candidate => candidate.id === item.id);
      assert.equal(prior.execution.traceId, 'mock-first-payment');
      assert.equal(prior.execution.request.headers['Content-Type'], 'application/json; charset=UTF-8');
      assert.deepEqual(prior.request, item.request);
      await jsonResponse(await post(`/api/cases/${item.id}/execute`, { ...versions, request: { url: 'invalid' } }), 422);
      const secondState = (await jsonResponse(await execute('UAT-DIRECT-002'))).project;
      const latest = secondState.uat.cases.find(candidate => candidate.id === item.id);
      assert.equal(latest.execution.statusCode, null);
      assert.equal(latest.execution.traceId, '');
      assert.ok(latest.execution.errorMessage);
      assert.deepEqual(observed, [
        { path: '/ams/sandbox/api/v1/payments/pay', clientId: 'SANDBOX_UAT-DIRECT-001', body: { paymentRequestId: 'UAT-DIRECT-001' } },
        { path: '/ams/sandbox/api/v1/payments/pay', clientId: 'SANDBOX_UAT-DIRECT-002', body: { paymentRequestId: 'UAT-DIRECT-002' } },
      ]);
      await jsonResponse(await post(`/api/cases/${item.id}`, { ...versions, status: 'passed', executionId: latest.execution.id }), 409);

      const readLatestExport = async () => {
        const response = await request('/api/export?type=uat-run');
        assert.equal(response.status, 200);
        const zip = readZip(Buffer.from(await response.arrayBuffer()));
        assert.equal(JSON.parse(zip.get('uat/summary.json')).executionCount, 1);
        assert.doesNotMatch(zip.get('uat/coverage.json').toString(), /mock-first-payment|UAT-DIRECT-001/);
        const records = JSON.parse(zip.get('uat/cases.json'));
        assert.equal(records.length, 1);
        assert.equal(records[0].id, item.id);
        assert.deepEqual(records[0].execution, latest.execution);
      };
      await readLatestExport();
      await jsonResponse(await request(`/api/cases/${item.id}/request`, { method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...versions, body: { paymentRequestId: 'UAT-DRAFT-003' }, clientId: testClientId }),
      }));
      await restart();
      await readLatestExport();
    }, { generated: true, executeRequest });
  });
});

test('execution keeps the workspace responsive and never applies a response to a request edited in flight', async () => {
  let notifyReceived, finishResponse;
  const received = new Promise(resolve => { notifyReceived = resolve; });
  await withUatEndpoint((request, response) => {
    request.resume();
    request.once('end', () => {
      finishResponse = () => response.end('Synthetic delayed response.');
      notifyReceived();
    });
  }, async executeRequest => {
    await withServer(async ({ request, post, upload, origin }) => {
      const { project: submitted } = await submitLocalDelivery({ post, upload });
      const item = submitted.uat.cases[0];
      const caseRoute = `/api/cases/${item.id}`;
      const saveRequest = async paymentRequestId => (await jsonResponse(await request(caseRoute + '/request', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: { paymentRequestId }, clientId: testClientId }),
        signal: AbortSignal.timeout(3000),
      }))).project.uat.cases.find(candidate => candidate.id === item.id);
      const delayed = await saveRequest('SYNTHETIC-DELAY');
      const versions = { expectedRequestRevision: delayed.requestRevision, expectedUatEvidenceRevision: submitted.readiness.uatEvidenceRevision };
      await jsonResponse(await post(caseRoute + '/execute', { ...versions, request: { url: origin + '/api/state' } }), 422);
      const execution = post(caseRoute + '/execute', versions);
      try {
        await Promise.race([received, execution.then(response => assert.fail(`Execution returned ${response.status} before the test request reached the target`))]);
        await jsonResponse(await post(caseRoute + '/execute', versions), 409);
        const state = await jsonResponse(await request('/api/state', { signal: AbortSignal.timeout(3000) }));
        assert.equal(state.project.uat.cases.find(candidate => candidate.id === item.id).execution, undefined);
        const changed = await saveRequest('SYNTHETIC-NEXT');
        assert.notEqual(changed.requestRevision, delayed.requestRevision);
      } finally { finishResponse?.(); }
      await jsonResponse(await execution, 409);
      const { project: final } = await jsonResponse(await request('/api/state'));
      assert.equal(final.uat.cases.find(candidate => candidate.id === item.id).execution, undefined);
      assert.equal(final.readiness.uatRunExportable, true);
      const archive = await request('/api/export?type=uat-run');
      assert.equal(archive.status, 200);
      const [record] = JSON.parse(readZip(Buffer.from(await archive.arrayBuffer())).get('uat/cases.json'));
      assert.equal(record.execution.request.url, checkoutSandboxUrl(item.capability));
      assert.equal(record.execution.request.body.paymentRequestId, 'SYNTHETIC-DELAY');
      assert.equal(record.execution.body, 'Synthetic delayed response.');
    }, { generated: true, executeRequest });
  });
});

test('card values entered in JSON are signed and sent with 3DS, but saved and exported without the raw values', async () => {
  const cardNumber = '9'.repeat(16);
  const cvv = '927';
  const cardToken = 'synthetic-token-fixture-234';
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  let sent, signatureMatches;
  await withUatEndpoint(async (request, response) => {
    let body = '';
    for await (const chunk of request) body += chunk;
    sent = JSON.parse(body);
    const signature = request.headers.signature.split('signature=')[1];
    const signingContent = `POST ${request.url}\n${request.headers['client-id']}.${request.headers['request-time']}.${body}`;
    signatureMatches = verify('RSA-SHA256', Buffer.from(signingContent), publicKey, Buffer.from(decodeURIComponent(signature), 'base64'));
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify({ paymentId: 'SYNTHETIC-CHECKOUT', echoed: sent.paymentMethod.paymentMethodMetaData,
      paymentMethodId: sent.paymentMethod.paymentMethodId }));
  }, async executeRequest => {
    await withServer(async ({ request, post, upload }) => {
      const { project } = await submitLocalDelivery({ post, upload });
      const item = project.uat.cases.find(candidate => candidate.id.startsWith('pay-success-'));
      assert.equal(item.checkoutTemplate, 'paytool-v1');
      const metadata = item.request.body.paymentMethod.paymentMethodMetaData;
      assert.equal(metadata.cardNo, '');
      assert.equal(metadata.cvv, '');
      assert.equal(metadata.is3DSAuthentication, false);
      const route = `/api/cases/${item.id}`;
      const editedBody = applyCardAuthentication(item.request.body, '3d');
      Object.assign(editedBody.paymentMethod.paymentMethodMetaData, { cardNo: cardNumber, cvv });
      const save = body => request(`${route}/request`, { method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body }) });
      await jsonResponse(await save(editedBody), 422);
      const { body: blankBody } = splitCheckoutTestData(editedBody, { forSave: true });
      const saved = await jsonResponse(await save(blankBody));
      assert.ok(!JSON.stringify(saved).includes(cardNumber));
      assert.equal(sent, undefined);
      const { body, transientBody } = splitCheckoutTestData(editedBody);
      const auth = signingFields();
      const signingContent = checkoutSigningContent(item.capability, auth.clientId, auth.requestTime, body, transientBody);
      auth.signature = sign('RSA-SHA256', Buffer.from(signingContent), privateKey).toString('base64');
      const result = await jsonResponse(await post(`${route}/execute`, { ...auth, request: { body }, transientBody }));
      assert.equal(signatureMatches, true);
      assert.equal(sent.paymentMethod.paymentMethodMetaData.cardNo, cardNumber);
      assert.equal(sent.paymentMethod.paymentMethodMetaData.cvv, cvv);
      assert.equal(sent.paymentMethod.paymentMethodMetaData.is3DSAuthentication, true);
      const received = result.project.uat.cases.find(candidate => candidate.id === item.id);
      assert.equal(received.request.body.paymentMethod.paymentMethodMetaData.cardNo, '');
      assert.equal(received.execution.request.body.paymentMethod.paymentMethodMetaData.cardNo, '[REDACTED]');
      assert.equal(JSON.parse(received.execution.body).echoed.cvv, '[REDACTED]');
      assert.ok(!JSON.stringify(result).includes(cardNumber));
      const archive = await request('/api/export?type=uat-run');
      assert.equal(archive.status, 200);
      const files = readZip(Buffer.from(await archive.arrayBuffer()));
      const recorded = JSON.parse(files.get('uat/cases.json')).find(candidate => candidate.id === item.id);
      assert.equal(recorded.execution.request.body.paymentMethod.paymentMethodMetaData.cvv, '[REDACTED]');
      assert.ok(!recorded.execution.body.includes(cardNumber));

      const merchantStored = applyCardPaymentMode(editedBody, 'merchant-stored');
      assert.equal(merchantStored.paymentMethod.paymentMethodMetaData.isCardOnFile, true);
      assert.equal(merchantStored.paymentMethod.paymentMethodMetaData.cardNo, cardNumber);
      assert.equal(applyCardPaymentMode(merchantStored, 'regular').paymentMethod.paymentMethodMetaData.isCardOnFile, undefined);
      const tokenBody = applyCardStorage(applyCardPaymentMode(merchantStored, 'token'), 'store');
      tokenBody.paymentMethod.paymentMethodId = cardToken;
      assert.equal(tokenBody.paymentMethod.paymentMethodMetaData.cardNo, undefined);
      assert.equal(tokenBody.paymentMethod.paymentMethodMetaData.cvv, undefined);
      assert.equal(tokenBody.paymentMethod.paymentMethodMetaData.is3DSAuthentication, true);
      assert.equal(applyCardStorage(tokenBody, 'no-store').paymentMethod.paymentMethodMetaData.tokenize, false);
      await jsonResponse(await save(tokenBody), 422);
      const tokenDraft = splitCheckoutTestData(tokenBody, { forSave: true }).body;
      assert.equal(tokenDraft.paymentMethod.paymentMethodId, '');
      const tokenAttempt = splitCheckoutTestData(tokenBody);
      const tokenAuth = signingFields();
      tokenAuth.signature = sign('RSA-SHA256', Buffer.from(checkoutSigningContent(item.capability, tokenAuth.clientId,
        tokenAuth.requestTime, tokenAttempt.body, tokenAttempt.transientBody)), privateKey).toString('base64');
      const tokenResult = await jsonResponse(await post(`${route}/execute`, { ...tokenAuth,
        request: { body: tokenAttempt.body }, transientBody: tokenAttempt.transientBody }));
      assert.equal(signatureMatches, true);
      assert.equal(sent.paymentMethod.paymentMethodId, cardToken);
      assert.equal(sent.paymentMethod.paymentMethodMetaData.tokenize, true);
      assert.ok(!JSON.stringify(tokenResult).includes(cardToken));
      const tokenArchive = await request('/api/export?type=uat-run');
      const [latest] = JSON.parse(readZip(Buffer.from(await tokenArchive.arrayBuffer())).get('uat/cases.json'));
      assert.equal(latest.execution.request.body.paymentMethod.paymentMethodId, '[REDACTED]');
      assert.equal(JSON.parse(latest.execution.body).paymentMethodId, '[REDACTED]');
    }, { generated: true, executeRequest });
  });
});

test('scenario run history isolates shared cases, preserves selected ZIP evidence and survives scope changes', async () => {
  let paymentRuns = 0;
  const sentRefunds = [];
  let signalPaymentStarted, releasePayment;
  const paymentStarted = new Promise(resolve => { signalPaymentStarted = resolve; });
  const paymentReleased = new Promise(resolve => { releasePayment = resolve; });
  await withUatEndpoint(async (request, response) => {
    let body = '';
    request.setEncoding('utf8');
    for await (const chunk of request) body += chunk;
    const fields = JSON.parse(body);
    response.setHeader('Content-Type', 'application/json');
    if (request.url.endsWith('/pay')) {
      const index = ++paymentRuns;
      if (index === 1) { signalPaymentStarted(); await paymentReleased; }
      if (index === 1) response.statusCode = 422;
      response.end(JSON.stringify({ paymentId: `UAT-SCENARIO-PAY-${index}`, paymentRequestId: fields.paymentRequestId }));
    } else if (request.url.endsWith('/refund')) {
      sentRefunds.push(fields);
      response.setHeader('X-Trace-Id', 'mock-refund-trace');
      response.end(JSON.stringify({ refundId: 'UAT-SCENARIO-REFUND-001' }));
    } else {
      response.writeHead(404); response.end('{}');
    }
  }, async executeRequest => {
    await withServer(async ({ request, post, upload, restart }) => {
      const { project: submitted } = await submitLocalDelivery({ post, upload });
      assert.deepEqual([...new Set(submitted.uat.cases.map(item => item.capability))].sort(),
        ['cancel', 'capture', 'inquiryPayment', 'inquiryRefund', 'pay', 'refund']);
      assert.ok(submitted.spec.spi.includes('capture'));
      const scenario = submitted.uat.scenarios.find(item => item.kind === 'payment-refund');
      assert.ok(scenario, 'Expected a payment and refund scenario');
      const cancel = submitted.uat.scenarios.find(item => item.kind === 'payment-cancel'
        && item.steps[0].caseId === scenario.steps[0].caseId);
      const [paymentId, refundId] = scenario.steps.map(step => step.caseId);
      assert.equal(cancel.steps[0].caseId, paymentId);
      assert.match(paymentId, /^pay-success-/);
      assert.match(refundId, /^refund-full-success-/);
      const projectRoute = `/api/projects/${submitted.id}`;
      const caseRoute = id => `${projectRoute}/cases/${id}`;
      const runRoute = id => `${projectRoute}/uat/runs${id ? '/' + id : ''}`;
      const getCase = (run, id) => run.cases.find(item => item.id === id);
      const versions = (run, id) => ({ expectedRequestRevision: getCase(run, id).requestRevision || '',
        expectedUatEvidenceRevision: run.uatEvidenceRevision });
      const configure = async (id, body) => jsonResponse(await request(caseRoute(id) + '/request', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clientId: testClientId, body }),
      }));
      const readRun = async id => (await jsonResponse(await request(runRoute(id)))).run;
      const createRun = async selected => {
        const { runId, project } = await jsonResponse(await post(runRoute(), { scenarioId: selected.id }), 201);
        const entry = project.uat.runs.find(item => item.id === runId);
        assert.equal(entry.scenarioId, selected.id);
        assert.equal(entry.cases, undefined);
        return readRun(runId);
      };
      const preview = (run, id) => post(caseRoute(id) + '/chain-preview', { ...versions(run, id),
        chain: { runId: run.id, scenarioId: run.scenarioId } });
      const execute = (run, id, previewRevision, body) => post(caseRoute(id) + '/execute', { ...versions(run, id),
        chain: { runId: run.id, scenarioId: run.scenarioId, previewRevision, ...(body ? { body } : {}) } });
      const uploadEvidence = async (run, id, name) => {
        const query = new URLSearchParams({ kind: 'uatEvidence', runId: run.id, caseId: id,
          expectedExecutionId: getCase(run, id).execution.id, ...versions(run, id) });
        await jsonResponse(await request(`${projectRoute}/files?${query}`, { method: 'POST',
          headers: { 'X-File-Name': name }, body: `Synthetic attachment for ${name}.` }));
        return readRun(run.id);
      };

      await configure(paymentId, { paymentRequestId: 'UAT-SCENARIO-REQUEST-001' });
      const configuredRefundBody = { paymentId: 'EXAMPLE-PAY', paymentRequestId: 'EXAMPLE-REQUEST', refundRequestId: 'UAT-REFUND-EXAMPLE' };
      await configure(refundId, configuredRefundBody);
      let first = await createRun(scenario);
      await jsonResponse(await request(runRoute(first.id) + '/export'), 409);
      const waiting = await jsonResponse(await preview(first, refundId));
      assert.equal(waiting.chain.blockers[0].reason, 'not-executed');
      assert.deepEqual([paymentRuns, sentRefunds.length], [0, 0]);
      const runPayment = async (current, paymentRequestId) => {
        const paymentPreview = await jsonResponse(await preview(current, paymentId));
        const result = await jsonResponse(await execute(current, paymentId, paymentPreview.previewRevision, { paymentRequestId }));
        assert.equal(getCase(result.project.uat, paymentId).execution, undefined);
        const run = await readRun(current.id);
        assert.deepEqual(result.uatScenarioExecutions[paymentId], getCase(run, paymentId).execution);
        assert.equal(getCase(run, paymentId).status, 'not_run');
        assert.ok(run.canExport);
        return run;
      };
      let second = await createRun(scenario);
      assert.notEqual(second.id, first.id);
      const firstPayment = runPayment(first, 'UAT-SCENARIO-REQUEST-001');
      try {
        await Promise.race([paymentStarted, firstPayment.then(() => assert.fail('Expected the first payment to be in flight'))]);
        const duplicatePreview = await jsonResponse(await preview(second, paymentId));
        await jsonResponse(await execute(second, paymentId, duplicatePreview.previewRevision, { paymentRequestId: 'UAT-SCENARIO-REQUEST-001' }), 409);
        assert.equal(paymentRuns, 1);
      } finally {
        releasePayment();
        first = await firstPayment;
      }
      const oldPreview = await jsonResponse(await preview(first, refundId));
      assert.equal(getCase(first, paymentId).execution.statusCode, 422);
      assert.deepEqual(oldPreview.chain.blockers, []);
      assert.equal(oldPreview.request.body.paymentId, 'UAT-SCENARIO-PAY-1');
      assert.equal(oldPreview.request.body.paymentRequestId, 'UAT-SCENARIO-REQUEST-001');

      assert.ok((await jsonResponse(await preview(second, refundId))).chain.blockers.length > 0);
      second = await runPayment(second, 'UAT-SCENARIO-REQUEST-002');
      await jsonResponse(await execute(second, refundId, oldPreview.previewRevision), 409);
      assert.deepEqual(sentRefunds, []);
      let third = await createRun(cancel);
      const cancelId = cancel.steps[1].caseId;
      assert.ok((await jsonResponse(await preview(third, cancelId))).chain.blockers.length > 0);
      third = await runPayment(third, 'UAT-SCENARIO-REQUEST-003');
      assert.deepEqual((await jsonResponse(await preview(third, cancelId))).request.body, { paymentRequestId: 'UAT-SCENARIO-REQUEST-003' });

      const refundPreview = await jsonResponse(await preview(first, refundId));
      assert.equal(refundPreview.request.body.paymentId, 'UAT-SCENARIO-PAY-1');
      assert.equal(refundPreview.chain.blockers.length, 0);
      const manualBody = { ...refundPreview.request.body, paymentRequestId: 'UAT-MANUAL-REQUEST', refundRequestId: 'UAT-REFUND-USER-EDIT' };
      await jsonResponse(await execute(first, refundId, refundPreview.previewRevision, manualBody));
      await jsonResponse(await execute(first, refundId, refundPreview.previewRevision, manualBody), 409);
      const otherRefund = await jsonResponse(await preview(second, refundId));
      const duplicateRefund = await jsonResponse(await execute(second, refundId, otherRefund.previewRevision,
        { ...otherRefund.request.body, refundRequestId: manualBody.refundRequestId }), 409);
      assert.match(duplicateRefund.error, /新的退款请求号/);
      assert.deepEqual(sentRefunds, [manualBody]);
      first = await uploadEvidence(await readRun(first.id), refundId, 'first-run.txt');
      second = await uploadEvidence(second, paymentId, 'second-run.txt');
      const refund = getCase(first, refundId);
      assert.deepEqual(refund.request.body, configuredRefundBody);
      assert.deepEqual(refund.execution.request.body, manualBody);
      assert.equal(refund.execution.responseHeaders['x-trace-id'], 'mock-refund-trace');
      assert.equal(refund.execution.chain.scenarioId, scenario.id);
      assert.match(JSON.stringify(refund.execution.chain.dependencies), new RegExp(getCase(first, paymentId).execution.id));
      const assertProjectExport = async expectedResponses => {
        const archive = await request('/api/export?type=uat-run');
        assert.equal(archive.status, 200);
        const entries = readZip(Buffer.from(await archive.arrayBuffer()));
        const summary = JSON.parse(entries.get('uat/summary.json'));
        assert.deepEqual([summary.executedCases, summary.responseCases], [expectedResponses, expectedResponses]);
        const exportedCases = JSON.parse(entries.get('uat/cases.json'));
        assert.deepEqual(exportedCases.map(item => [item.capability, item.runId]), [['pay', third.id], ['refund', first.id]]);
        assert.deepEqual(exportedCases[1].execution, refund.execution);
        assert.equal(exportedCases[0].execution.request.body.paymentRequestId, 'UAT-SCENARIO-REQUEST-003');
        assert.doesNotMatch(JSON.stringify(exportedCases), /UAT-SCENARIO-PAY-2/);
        assert.deepEqual(JSON.parse(entries.get('uat/evidence.json')).map(file => file.name), ['first-run.txt']);
      };
      await assertProjectExport(2);
      const assertExport = async () => {
        const archive = await request(runRoute(first.id) + '/export');
        assert.equal(archive.status, 200);
        const entries = readZip(Buffer.from(await archive.arrayBuffer()));
        const exportedCases = JSON.parse(entries.get('uat/cases.json'));
        const exported = exportedCases.find(item => item.id === refundId);
        assert.equal(Object.hasOwn(exported, 'status'), false);
        assert.equal(exported.execution.responseHeaders['x-trace-id'], 'mock-refund-trace');
        assert.deepEqual(exported.execution, refund.execution);
        assert.equal(JSON.parse(entries.get('uat/summary.json')).id, first.id);
        assert.ok(!JSON.stringify(exportedCases).includes('UAT-SCENARIO-PAY-2'));
        assert.ok(!JSON.stringify(exportedCases).includes('UAT-SCENARIO-PAY-3'));
        const evidence = JSON.parse(entries.get('uat/evidence.json'));
        assert.equal(evidence.length, 1);
        assert.equal(evidence[0].name, 'first-run.txt');
        assert.equal(entries.get(evidence[0].path).toString(), 'Synthetic attachment for first-run.txt.');
      };
      await assertExport();
      await jsonResponse(await post(projectRoute + '/scope', { scope: { ...submitted.scope, institutionCode: 'Changed_After_Testing' } }));
      await restart();
      const { project: restored, uatScenarioExecutions } = await jsonResponse(await request('/api/state'));
      assert.deepEqual(uatScenarioExecutions, {});
      assert.deepEqual(new Set(restored.uat.runs.map(item => item.id)), new Set([first.id, second.id, third.id]));
      const archived = await readRun(first.id);
      assert.equal(archived.active, false);
      assert.deepEqual(getCase(archived, refundId).execution, refund.execution);
      assert.equal(archived.files[0].name, 'first-run.txt');
      assert.equal(archived.files[0].storagePath, undefined);
      await assertExport();
      await assertProjectExport(0);
    }, { generated: true, executeRequest, testScope: { ...scope(), authenticationModes: ['2d'], threeDS: 'none',
      capabilities: [...scope().capabilities, 'capture', 'cancel'], transactionModes: ['auth_capture', 'sales'], captureTypes: ['full'], cancelTypes: ['full'] } });
  });
});

test('manual card authorization chains into sandbox capture and exports its execution', async () => {
  const captured = [];
  await withUatEndpoint(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks));
    const operation = request.url.split('/').at(-1);
    response.setHeader('Content-Type', 'application/json');
    if (operation === 'capture') captured.push(body);
    response.end(JSON.stringify({ paymentId: 'SYNTHETIC-CAPTURE-PAYMENT', ...(operation === 'capture' ? { captureId: 'SYNTHETIC-CAPTURE' } : {}) }));
  }, async executeRequest => {
    await withServer(async ({ request, post, upload }) => {
      const { project } = await submitLocalDelivery({ post, upload });
      const paymentCase = project.uat.cases.find(item => item.capability === 'pay');
      assert.deepEqual(paymentCase.request.body.paymentFactor, { isAuthorization: true });
      const scenario = project.uat.scenarios.find(item => item.kind === 'payment-capture-refund');
      assert.ok(scenario);
      const [pay, capture, refund] = scenario.steps;
      const { runId } = await jsonResponse(await post('/api/uat/runs', { scenarioId: scenario.id }), 201);
      const chain = { runId, scenarioId: scenario.id };
      const preview = async step => jsonResponse(await post(`/api/cases/${step.caseId}/chain-preview`, { chain }));
      const execute = async (step, previewRevision) => jsonResponse(await post(`/api/cases/${step.caseId}/execute`, {
        chain: { ...chain, previewRevision },
      }));
      const payment = await preview(pay);
      assert.equal(payment.request.body.paymentFactor.captureMode, 'MANUAL');
      await execute(pay, payment.previewRevision);
      const readyCapture = await preview(capture);
      assert.deepEqual(readyCapture.chain.blockers, []);
      assert.equal(readyCapture.request.body.paymentId, 'SYNTHETIC-CAPTURE-PAYMENT');
      assert.match(readyCapture.request.body.captureRequestId, /^UAT-[a-f0-9]+$/);
      assert.deepEqual(readyCapture.request.body.captureAmount, { currency: 'USD', value: '100' });
      await execute(capture, readyCapture.previewRevision);
      assert.deepEqual(captured, [readyCapture.request.body]);
      const readyRefund = await preview(refund);
      assert.equal(readyRefund.request.body.paymentId, 'SYNTHETIC-CAPTURE-PAYMENT');
      assert.deepEqual(readyRefund.chain.blockers, []);
      const archive = await request(`/api/uat/runs/${runId}/export`);
      assert.equal(archive.status, 200);
      const records = JSON.parse(readZip(Buffer.from(await archive.arrayBuffer())).get('uat/cases.json'));
      assert.deepEqual(records.map(item => item.capability), ['pay', 'capture']);
      assert.equal(records[1].execution.request.url, checkoutSandboxUrl('capture'));
      assert.deepEqual(records[1].execution.request.body, captured[0]);
    }, { generated: true, executeRequest, testScope: { ...scope(), authenticationModes: ['2d'], threeDS: 'none',
      capabilities: ['pay', 'capture', 'refund'], transactionModes: ['auth_capture'], captureTypes: ['full'] } });
  });
});

test('multiple flows isolate scope, attachments and exports and survive a server restart', async () => {
  await withServer(async ({ request, post, restart, workspace }) => {
    const initial = await jsonResponse(await request('/api/projects'));
    assert.equal(initial.projects.length, 1);
    const originalId = initial.defaultProjectId;
    const [a, b] = await Promise.all([
      post('/api/projects', {}).then(response => jsonResponse(response, 201)),
      post('/api/projects', {}).then(response => jsonResponse(response, 201)),
    ]);
    assert.notEqual(a.projectId, b.projectId);
    assert.notEqual(a.projectId, originalId);
    const aRoute = `/api/projects/${a.projectId}`;
    const bRoute = `/api/projects/${b.projectId}`;
    for (const prefix of [aRoute, bRoute]) {
      const empty = await jsonResponse(await request(prefix + '/state'));
      assert.equal(empty.project.scope.institutionCode, '');
      assert.equal(empty.project.delivery.files.length, 0);
      assert.equal(empty.project.readiness.scope, false);
    }
    const [savedA, savedB] = await Promise.all([
      post(aRoute + '/scope', { scope: { ...scope(), institutionCode: 'FlowA', currencies: ['USD'] } }).then(response => jsonResponse(response)),
      post(bRoute + '/scope', { scope: { ...scope(), institutionCode: 'FlowB', currencies: ['EUR'] } }).then(response => jsonResponse(response)),
    ]);
    assert.equal(savedA.project.scope.institutionCode, 'FlowA');
    assert.equal(savedB.project.scope.institutionCode, 'FlowB');
    assert.ok(savedA.project.uat.cases.every(item => item.scenario.currency === 'USD'));
    assert.ok(savedB.project.uat.cases.every(item => item.scenario.currency === 'EUR'));
    const contents = { [aRoute]: 'Synthetic attachment exclusively for FlowA.', [bRoute]: 'Synthetic attachment exclusively for FlowB.' };
    const files = [];
    for (const prefix of [aRoute, bRoute]) {
      const uploaded = await jsonResponse(await request(prefix + '/files?kind=mapping', {
        method: 'POST', headers: { 'X-File-Name': 'mapping.txt' }, body: contents[prefix],
      }));
      const file = uploaded.project.delivery.files[0];
      assert.ok(file.url.startsWith(prefix + '/files/'));
      assert.equal(await (await request(file.url)).text(), contents[prefix]);
      files.push(file);
      const deliveryExport = await request(prefix + '/export?type=delivery');
      await jsonResponse(deliveryExport, 422);
      const archive = readZip(Buffer.from(await (await request(prefix + '/export?type=project')).arrayBuffer()));
      const csv = archive.get('delivery.csv').toString('utf8').replace(/^\uFEFF/, '');
      assert.ok(csv.includes(uploaded.project.scope.institutionCode));
      assert.ok(csv.includes(file.sha256));
      assert.equal(JSON.parse(archive.get('project.json')).id, uploaded.project.id);
      assert.equal(archive.get('delivery.csv').toString('utf8').replace(/^\uFEFF/, ''), csv);
      assert.equal(archive.size, 4);
      assert.equal([...archive.values()].some(bytes => bytes.toString() === contents[prefix]), true);
    }
    await jsonResponse(await request(`${bRoute}/files/${files[0].id}`), 404);
    await jsonResponse(await request(`/api/projects/${'a'.repeat(8)}-0000-0000-0000-${'b'.repeat(12)}/state`), 404);
    await jsonResponse(await post('/api/projects', {}, { Origin: 'https://unrelated.example' }), 403);
    const legacy = await jsonResponse(await request('/api/state'));
    assert.equal(legacy.project.id, originalId);
    assert.equal(legacy.project.scope.institutionCode, '');
    const metadataA = JSON.parse(await readFile(path.join(workspace, 'projects', a.projectId, 'project.json'), 'utf8'));
    assert.equal(metadataA.delivery.files[0].storagePath.startsWith(path.join(workspace, 'projects', a.projectId, 'uploads')), true);
    const order = (await jsonResponse(await request('/api/projects'))).projects.map(item => item.id);
    await restart();
    const restored = await jsonResponse(await request('/api/projects'));
    assert.equal(restored.defaultProjectId, originalId);
    assert.equal(restored.projects.length, 3);
    assert.deepEqual(restored.projects.map(item => item.id), order);
    assert.equal(restored.projects.find(item => item.id === a.projectId).institutionCode, 'FlowA');
    assert.equal(restored.projects.find(item => item.id === b.projectId).institutionCode, 'FlowB');
    assert.equal(await (await request(files[0].url)).text(), contents[aRoute]);
    assert.equal(await (await request(files[1].url)).text(), contents[bRoute]);
  });
});

test('bundled field contracts and their renderer are available on the local workbench', async () => {
  await withServer(async ({ request }) => {
    const catalog = await jsonResponse(await request('/api/contracts'));
    assert.equal(catalog.sdkVersion, '1.5.5');
    const pay = catalog.methods.find(method => method.id === 'pay');
    assert.equal(pay.requestType, 'PayRequest');
    assert.ok(pay.requestFields.some(field => field.name === 'paymentAmount'));
    assert.equal(pay.resultCodes.missingBusiness, true);
    assert.deepEqual(catalog.methods.find(method => method.id === 'authorize').resultCodes.business.map(group => group.api), ['AUTHORIZE']);
    assert.deepEqual(catalog.methods.find(method => method.id === 'initPayment').resultCodes.business.map(group => group.api), ['INITPAYMENT']);
    assert.ok(catalog.methods.every(method => method.resultCodes.framework.some(row => row.code === 'SPI_NOT_REGISTERED')));
    assert.ok(catalog.models.some(model => model.name === 'PaymentFactor'));
    assert.ok(catalog.enums.some(model => model.name === 'CaptureMode'));
    const renderer = await request('/contracts.mjs');
    assert.equal(renderer.status, 200);
    assert.match(renderer.headers.get('content-type'), /javascript/);
    assert.match(await renderer.text(), /export function renderContracts/);
    const checkoutTemplates = await request('/checkout-templates.mjs');
    assert.equal(checkoutTemplates.status, 200);
    assert.match(checkoutTemplates.headers.get('content-type'), /javascript/);
    const jsonEditor = await request('/json-editor.mjs');
    assert.equal(jsonEditor.status, 200);
    assert.match(jsonEditor.headers.get('content-type'), /javascript/);
    assert.match(await jsonEditor.text(), /export function formatJsonEditor/);
    await jsonResponse(await request('/api/projects/not-a-project/state'), 404);
    await jsonResponse(await request('/references/guide/reference/contracts.json'), 404);
  });
});

test('the local workbench serves the bundled reconciliation file specification', async () => {
  await withServer(async ({request}) => {
    const response = await request('/billing-format.json');
    assert.match(response.headers.get('content-type'), /application\/json/);
    const {sections} = await jsonResponse(response);
    const fields = sections.filter(section => ['fields', 'fees', 'extensions'].includes(section.id)).flatMap(section => section.table.rows);
    assert.equal(new Set(fields.map(row => row[0])).size, 60);
    assert.ok(sections.some(section => section.id === 'empty-example' && section.example));
    assert.equal((await request('/billing-format.mjs')).status, 200);
    assert.equal((await request('/project.json')).status, 404);
  });
});

test('Chrome may navigate to the local entry page without allowing cross-site API access', async () => {
  await withServer(async ({ origin }) => {
    // Node fetch overwrites Sec-Fetch-Mode with "cors"; use raw HTTP to
    // reproduce Chrome's top-level navigation metadata exactly.
    const navigate = (route, headers) => new Promise((resolve, reject) => {
      http.get(origin + route, { headers }, response => {
        let text = '';
        response.on('data', chunk => { text += chunk; });
        response.on('end', () => resolve({ status: response.statusCode, text }));
      }).on('error', reject);
    });
    const headers = { 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document' };
    const page = await navigate('/', headers);
    assert.equal(page.status, 200);
    assert.match(page.text, /Antom ACI/);
    assert.equal((await navigate('/api/projects', headers)).status, 403);
    assert.equal((await navigate('/api/export?type=project', headers)).status, 403);
    assert.equal((await navigate('/', { 'Sec-Fetch-Site': 'cross-site' })).status, 403);
  });
});

test('scope confirmation after SDK migration retains delivery materials and archived evidence across restart', async () => {
  const seed = createProject();
  const validated = validateScope(scope());
  seed.scope = { ...validated.scope, capabilities: [], notifications: [],
    authenticationModes: [], threeDS: 'none', transactionModes: [],
    dispute: { supported: true, capabilities: ['acceptDispute'] } };
  seed.spec = { ...validated.spec, sdkVersion: '1.5.3', spi: ['acceptDispute'] };
  seed.generation = { ...seed.generation, status: 'ready', sdkVersion: '1.5.3',
    files: [{ name: 'previous-source.zip', kind: 'source', url: '/api/download/source' }] };
  seed.delivery.files = [{ id: 'previous-material', name: 'previous-mapping.txt', kind: 'mapping' }];
  seed.delivery.notes = 'Synthetic prior delivery notes';
  await withServer(async ({ request, post, restart }) => {
    const migrated = await jsonResponse(await request('/api/state'));
    assert.equal(migrated.project.sdkHistory.length, 1);
    assert.equal(migrated.project.scope.dispute.supported, null);
    const saved = await jsonResponse(await post('/api/scope', { scope: scope() }));
    assert.equal(saved.project.sdkHistory.length, 1);
    assert.deepEqual(saved.project.sdkHistory[0].scope.dispute.capabilities, ['acceptDispute']);
    assert.equal(saved.project.generation.status, 'idle');
    assert.equal(saved.project.generation.files[0].name, 'previous-source.zip');
    assert.equal(saved.runtime.sdkVersion, SDK_VERSION);
    assert.equal(saved.project.generation.files[0].url, undefined);
    assert.equal(saved.project.sdkHistory[0].generation.files[0].url, undefined);
    await jsonResponse(await request('/api/download/source'), 409);
    assert.equal(saved.project.delivery.files[0].id, 'previous-material');
    assert.equal(saved.project.delivery.notes, seed.delivery.notes);
    assert.equal(saved.project.delivery.status, 'draft');
    assert.equal(saved.project.readiness.generation, false);
    await restart();
    const reloaded = await jsonResponse(await request('/api/state'));
    assert.equal(reloaded.project.sdkHistory.length, 1);
    assert.equal(reloaded.project.delivery.notes, seed.delivery.notes);
    assert.equal(reloaded.project.delivery.files.length, 1);
    assert.equal(reloaded.project.generation.status, 'idle');
  }, { seedProject: seed });
});

test('a legacy card vault flow keeps its artifacts while upgrading to card binding through authorize', async () => {
  const seed=createProject();
  const old=validateScope(scope());
  seed.scope={...old.scope,vaulting:{supported:true,capabilities:['consult'],notifications:[]}};
  seed.spec={...old.spec,spi:[...old.spec.spi,'consult']};
  seed.generation={...seed.generation,status:'ready',methods:seed.spec.spi,sdkVersion:seed.spec.sdkVersion,sdkSha256:SDK_SHA256};
  seed.delivery.notes='Offline handoff note';
  await withServer(async ({request,post,restart})=>{
    const previous=(await jsonResponse(await request('/api/state'))).project;
    assert.equal(previous.scope.vaulting.supported,true);
    assert.equal(previous.readiness.generation,false);
    const updated=(await jsonResponse(await post('/api/scope',{scope:{...old.scope,capabilities:[...old.scope.capabilities,'authorize']},
      expectedRevision:previous.scopeVersion??previous.revision}))).project;
    assert.equal(updated.revision,previous.revision+1);
    assert.ok(updated.spec.spi.includes('authorize'));
    assert.equal(updated.spec.spi.includes('consult'),false);
    assert.equal(updated.generation.status,'idle');
    assert.equal(updated.delivery.notes,seed.delivery.notes);
    await restart();
    assert.deepEqual((await jsonResponse(await request('/api/state'))).project.spec,updated.spec);
  },{seedProject:seed});
});

test('HTTP selection persists actual vault and dispute methods and clears disabled families', async () => {
  await withServer(async ({ request, post }) => {
    const input = { ...scope(), institutionCode: 'Optional_SPI', paymentType: 'non-card', authenticationModes: [], threeDS: 'none',
      capabilities: [], notifications: [], cardBrands: [], transactionModes: [], refundTypes: [],
      vaulting: { supported: true, capabilities: ['consult', 'applyToken', 'revoke'], notifications: ['notifyVaulting'] },
      dispute: { supported: true, capabilities: [] },
      disputeNotifications: ['occurred', 'decision'] };
    const saved = await jsonResponse(await post('/api/scope', { scope: input }));
    const methods = ['consult', 'applyToken', 'revoke', 'notifyVaulting', 'notifyDispute'];
    assert.deepEqual(saved.project.spec.spi, methods);
    assert.equal(saved.project.spec.sdkVersion, '1.5.5');
    assert.equal(saved.project.spec.spi.some(method => ['pay', 'notifyPayment', 'disputeOccurred', 'disputeDecision'].includes(method)), false);
    assert.deepEqual(saved.project.uat.cases, []);
    await jsonResponse(await post('/api/scope', { scope: { ...input, vaulting: { ...input.vaulting, supported: null } } }), 422);
    const rejected = await jsonResponse(await post('/api/delivery', { keyReferences: [], merchantMapping: '', notes: '{"refreshToken":"unsafe-synthetic-token"}' }), 422);
    assert.equal(JSON.stringify(rejected).includes('unsafe-synthetic-token'), false);
    const disabled = await jsonResponse(await post('/api/scope', { scope: { ...scope(),
      vaulting: { supported: false, capabilities: [], notifications: [] }, dispute: { supported: false, capabilities: [] }, disputeNotifications: [] } }));
    assert.equal(disabled.project.spec.spi.some(method => methods.includes(method)), false);
    assert.equal(disabled.project.uat.cases.some(item => methods.includes(item.capability)), false);
    assert.equal(disabled.project.review.status, 'pending');
    const catalog = await jsonResponse(await request('/api/contracts'));
    assert.equal(catalog.methods.filter(method => method.availability === 'active').length, 19);
    assert.ok(catalog.methods.some(method => method.id === 'notifyCancel' && method.availability === 'active'));
    assert.equal(catalog.methods.find(method => method.id === 'notifyVaulting').requestType, 'VaultingNotifyRequest');
    assert.equal(catalog.methods.find(method => method.id === 'notifyDispute').responseType, 'NotifyResponse');
  });
});

test('legacy wallet input leaves the APM scope, UAT records and revision unchanged', async () => {
  await withServer(async ({ post }) => {
    const input = { ...scope(), paymentType: 'non-card', authenticationModes: [], threeDS: 'none',
      cardBrands: [], transactionModes: [], notifications: [] };
    const apm = (await jsonResponse(await post('/api/scope', { scope: input }))).project;
    assert.equal(apm.uat.checkoutApi, 'apm');
    assert.ok(apm.uat.cases.length);
    assert.ok(apm.uat.cases.every(item => item.checkoutApi === 'apm'));
    const wallet = (await jsonResponse(await post('/api/scope', { scope: { ...input, nonCardCheckoutApi: 'wallet' } }))).project;
    assert.equal(wallet.uat.checkoutApi, 'apm');
    assert.equal(wallet.scope.nonCardCheckoutApi, undefined);
    assert.equal(wallet.scopeVersion, apm.scopeVersion);
    assert.deepEqual(wallet, apm);
  });
});

test('a saved wallet notification flow keeps its delivery, evidence and offline approval after restart', async () => {
  const input={institutionCode:'WalletNotify',paymentType:'non-card',capabilities:[],notifications:[],
    vaulting:{supported:true,capabilities:[],notifications:['notifyVaulting']},securityFeatures:{signature:false,encryption:false}};
  const {scope,spec}=validateScope(input);
  const seed=createProject();
  seed.scope={...scope,nonCardCheckoutApi:'wallet'};
  seed.spec=spec;
  seed.interfaceMapping={status:'confirmed',revision:3,interfaces:[{method:'notifyVaulting',name:'Wallet linked'}]};
  Object.assign(seed.generation,{status:'ready',methods:spec.spi,sdkVersion:SDK_VERSION,sdkSha256:SDK_SHA256});
  const stamp='2026-01-03T10:00:00Z';
  seed.delivery.status='submitted';
  seed.delivery.submittedAt=stamp;
  seed.delivery.files=['adapter','mapping','resultCodes','endpoints','tests','dependencies'].map(kind=>({id:kind,kind,name:kind+'.txt',sha256:sha256(kind)}));
  const canonical = value => value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])) : value;
  const hash=value=>sha256(JSON.stringify(canonical(value)));
  const config={scopeFingerprint:hash(seed.scope),artifactSha256:sha256('adapter'),baseUrl:'',endpoints:{},caseFixtures:{},environmentRevision:'v1'};
  const fingerprint=hash(config);
  seed.uatEnvironment={...config,fingerprint,status:'ready',readyAt:stamp};
  const evidence={id:'local-evidence',taskId:'notifyVaulting',source:'antom-receipt',reference:'OFFLINE-WALLET',recordedAt:stamp,
    context:{projectId:seed.id,artifactSha256:config.artifactSha256,scopeFingerprint:config.scopeFingerprint,
      submittedAt:stamp,environmentFingerprint:fingerprint}};
  seed.uat.notificationEvidence=[evidence];
  const zip=createZip([{name:'uat/notification-evidence.json',data:JSON.stringify([evidence])}]);
  seed.uat.exportedAt=stamp; seed.uat.exportSha256=sha256(zip);
  seed.review={status:'approved',reviewer:'Reviewer',record:'R1',confirmedAt:stamp,
    receipt:{schemaVersion:1,flowId:seed.id,artifactSha256:config.artifactSha256,uatPackageSha256:seed.uat.exportSha256}};
  await withServer(async ({request,post,restart,workspace})=>{
    await mkdir(path.join(workspace,'internal'),{recursive:true});
    await writeFile(path.join(workspace,'internal','uat-readiness.json'),JSON.stringify({...config,schemaVersion:1,status:'ready',readyAt:stamp}));
    await writeFile(path.join(workspace,'uat-review.zip'),zip);
    for(let i=0;i<2;i++){
      const {project}=await jsonResponse(await request('/api/state'));
      assert.equal(project.scope.nonCardCheckoutApi,undefined);
      assert.equal(project.uat.checkoutApi,'apm');
      assert.deepEqual(project.spec.spi,['notifyVaulting']);
      assert.deepEqual(project.interfaceMapping,seed.interfaceMapping);
      assert.equal(project.generation.status,'ready');
      assert.equal(project.delivery.status,'submitted');
      assert.equal(project.readiness.review,true);
      assert.deepEqual(project.uat.notifications[0].evidence,evidence);
      assert.deepEqual(project.review.receipt,seed.review.receipt);
      assert.deepEqual(Buffer.from(await (await request('/api/export?type=uat')).arrayBuffer()),zip);
      const unchanged=(await jsonResponse(await post('/api/scope',{scope:seed.scope}))).project;
      assert.equal(unchanged.revision,seed.revision);
      if(i===0)await restart();
    }
  },{seedProject:seed});
});

test('dispute notifications only: delivery, offline evidence, package and Antom review', async () => {
  const testScope = {institutionCode:'DisputeOnly', paymentType:'non-card', capabilities:[], notifications:[],
    authenticationModes:[], threeDS:'none', currencies:[], cardBrands:[],
    transactionModes:[], installments:{supported:false,terms:[]}, securityFeatures:{signature:false,encryption:false},
    dispute:{supported:true,capabilities:[]}, disputeNotifications:['occurred','decision']};
  await withServer(async context => {
    const {request,post,restart}=context;
    const scanned=(await importFormArtifact(context)).project;
    assert.deepEqual(scanned.spec.spi,['notifyDispute']);
    const information=scanned.delivery.information;
    const row=information.interfaces[0];
    assert.equal(row.method,'notifyDispute');
    Object.assign(row,{institutionApi:'Dispute webhook',fixedAck:'ACK',noResultCodeReason:'Section 4 specifies notification events and a fixed ACK.'});
    information.mapping=[{method:'notifyDispute',direction:'notification',sourceField:'reference',targetField:'disputeId',
      conversion:'Copy reference',missingBehavior:'Reject missing reference'}];
    await jsonResponse(await post('/api/delivery',{information,merchantMapping:'',notes:'',keyReferences:[]}));
    const csv=await request('/api/export?type=delivery');
    assert.equal(csv.status,200);
    assert.match(await csv.text(),/Section 4/);
    await jsonResponse(await request('/api/export?type=uat'),409);
    await jsonResponse(await post('/api/uat/notification-evidence',{taskId:'notifyDispute.occurred'}),409);
    const ready=(await readyUat(context)).project;
    assert.deepEqual(ready.uat.cases,[]);
    assert.equal(ready.readiness.uatReady,true);
    assert.equal(ready.readiness.totalCases,2);
    const [occurred,decision]=ready.uat.notifications;
    assert.equal(occurred.id,'notifyDispute.occurred');
    const callback={taskId:occurred.id,context:occurred.context,expectedEvidenceId:'',source:'institution',traceId:'fixture-trace-1',
      notification:{reference:'dispute-sample-1',event:'opened'},acknowledgement:'ACK'};
    await jsonResponse(await post('/api/uat/notification-evidence',{...callback,notification:{accessToken:'synthetic-secret'}}),422);
    const partial=(await jsonResponse(await post('/api/uat/notification-evidence',callback))).project;
    assert.equal(partial.readiness.uat,false);
    assert.equal(partial.readiness.executedCases,1);
    await jsonResponse(await post('/api/uat/notification-evidence',callback),409);
    await jsonResponse(await request('/api/export?type=uat'),409);
    const receipt={taskId:decision.id,context:decision.context,expectedEvidenceId:'',source:'antom-receipt',reference:'VERIFICATION-FIXTURE-9'};
    const covered=(await jsonResponse(await post('/api/uat/notification-evidence',receipt))).project;
    assert.equal(covered.readiness.uat,true);
    assert.equal(covered.readiness.review,false);
    const review={status:'approved',reviewer:'Synthetic reviewer',record:'OFFLINE-REVIEW-FIXTURE'};
    await jsonResponse(await post('/api/review',review),409);
    await restart();
    const exported=await request('/api/export?type=uat');
    assert.equal(exported.status,200);
    const archive=Buffer.from(await exported.arrayBuffer());
    const files=readZip(archive);
    const coverage=JSON.parse(files.get('uat/coverage.json'));
    const records=JSON.parse(files.get('uat/notification-evidence.json'));
    assert.deepEqual(coverage.map(row=>row.evidenceId),records.map(row=>row.id));
    assert.equal(records[0].context.artifactSha256,information.adapter.sha256);
    assert.equal(records[0].context.scopeFingerprint,JSON.parse(files.get('uat/environment.json')).scopeFingerprint);
    assert.deepEqual(records[0].notification,callback.notification);
    assert.equal(records[1].reference,receipt.reference);
    assert.deepEqual(JSON.parse(files.get('uat/cases.json')),[]);
    const state=(await jsonResponse(await request('/api/state'))).project;
    const feedback={schemaVersion:1,...state.reviewContext,status:'changes_requested',reviewer:'Fixture reviewer',
      record:'OFFLINE-R1',notes:'Add decision example',affectedSpi:['notifyDispute']};
    assert.equal(feedback.uatPackageSha256,createHash('sha256').update(archive).digest('hex'));
    for (const mismatch of [{flowId:'different'},{artifactSha256:'different'},{uatPackageSha256:'different'},{affectedSpi:['pay']}]) {
      await jsonResponse(await post('/api/review',{receipt:{...feedback,...mismatch}}),422);
    }
    const requested=(await jsonResponse(await post('/api/review',{receipt:feedback}))).project;
    assert.equal(requested.readiness.review,false);
    assert.deepEqual(requested.review.receipt.affectedSpi,['notifyDispute']);
    const approval={...feedback,status:'approved',record:'OFFLINE-R2',affectedSpi:[]};
    assert.equal((await jsonResponse(await post('/api/review',{receipt:approval}))).project.readiness.review,true);
    await restart();
    const again=Buffer.from(await (await request('/api/export?type=uat')).arrayBuffer());
    assert.deepEqual(again,archive);
    assert.equal((await jsonResponse(await request('/api/state'))).project.review.receipt.record,'OFFLINE-R2');
    assert.equal((await jsonResponse(await post('/api/review',review))).project.readiness.review,true);
    const same=(await jsonResponse(await post('/api/uat/notification-evidence',{...receipt,expectedEvidenceId:records[1].id}))).project;
    assert.equal(same.uat.notifications[1].evidence.id,records[1].id);
    assert.equal(same.readiness.review,true);
    const changed=(await readyUat(context,'updated-environment')).project;
    assert.equal(changed.readiness.uat,false);
    assert.equal(changed.readiness.review,false);
    assert.ok(changed.uat.notifications.every(item=>!item.evidence));
    await jsonResponse(await post('/api/uat/notification-evidence',receipt),409);
  },{generated:true,testScope});
});

test('adding currencies retains each complete payment exchange and reuses the delivered adapter', async () => {
  const testScope={...scope(),capabilities:['pay','inquiryPayment'],notifications:[],authenticationModes:['2d'],threeDS:'none'};
  await withServer(async context=>{
    const {post,request,restart,upload,workspace}=context;
    // A migrated manual plan represents the implementation in the scanned test JAR.
    const initial=(await jsonResponse(await request('/api/state'))).project;
    await jsonResponse(await post('/api/interface-mapping',{expectedRevision:initial.revision,expectedMappingRevision:0,status:'manual',interfaces:[]}));
    const imported=await importFormArtifact(context);
    const form=formDelivery(imported.project.spec.spi);
    Object.assign(form.information.adapter,imported.project.delivery.information.adapter);
    await jsonResponse(await post('/api/delivery',form));
    const ready=(await readyUat(context)).project;
    const pay=ready.uat.cases.find(item=>item.capability==='pay');
    const inquiry=ready.uat.cases.find(item=>item.capability==='inquiryPayment');
    async function recordPayment(currency, fixtureId) {
      const sent = await post('/api/cases/'+pay.id+'/execute',{request:{body:{productCode:'CASHIER_PAYMENT',
        paymentAmount:{value:'100',currency}, fixtureId}}});
      const execution = (await jsonResponse(sent)).project.uat.cases.find(item=>item.id===pay.id).execution;
      await jsonResponse(await upload('uatEvidence',fixtureId+'.txt',Buffer.from(fixtureId),pay.id));
      return execution;
    }
    const payUsd=await recordPayment('USD','usd-original');
    await recordFixture(post,inquiry);
    assert.equal((await request('/api/export?type=uat')).status,200);
    const before=(await jsonResponse(await request('/api/state'))).project;
    const update=async (current,patch)=>(await jsonResponse(await post('/api/scope',{scope:{...current.scope,...patch},expectedRevision:current.scopeVersion??current.revision}))).project;
    const expanded=await update(before,{currencies:['USD','EUR']});
    assert.equal(expanded.revision,before.revision);
    assert.deepEqual(expanded.generation,before.generation);
    assert.deepEqual(expanded.interfaceMapping,before.interfaceMapping);
    assert.deepEqual(expanded.delivery,before.delivery);
    assert.equal(expanded.readiness.uatReady,true);
    assert.equal(expanded.readiness.uat,false);
    assert.equal(expanded.uat.cases.find(item=>item.id===pay.id).execution.id,payUsd.id);
    assert.deepEqual(expanded.uat.currencyTasks.map(task=>[task.currency,task.executionId]),[['USD',payUsd.id],['EUR',undefined]]);
    assert.equal((await request('/api/export?type=uat')).status,409);
    await restart();
    const resumed=(await jsonResponse(await request('/api/state'))).project;
    assert.equal(resumed.readiness.uatReady,true);
    assert.equal(resumed.uat.cases.find(item=>item.id===pay.id).execution.id,payUsd.id);
    const firstEur=await recordPayment('EUR','eur-first');
    const withEur=(await jsonResponse(await request('/api/state'))).project;
    assert.equal(withEur.readiness.uat,true);
    const withGbp=await update(withEur,{currencies:['USD','EUR','GBP']});
    assert.equal(withGbp.readiness.uat,false);
    const gbp=await recordPayment('GBP','gbp-original');
    const lastEur=await recordPayment('EUR','eur-second');
    await restart();
    const finished=(await jsonResponse(await request('/api/state'))).project;
    assert.equal(finished.readiness.uat,true);
    const formal=await request('/api/export?type=uat');
    assert.equal(formal.status,200);
    const zip=readZip(Buffer.from(await formal.arrayBuffer()));
    const payments=JSON.parse(zip.get('uat/cases.json')).filter(item=>item.capability==='pay');
    assert.deepEqual(payments.map(item=>item.execution.id),[lastEur.id]);
    const coverage=JSON.parse(zip.get('uat/currency-coverage.json'));
    assert.equal(coverage.length,3);
    for (const execution of [payUsd,lastEur,gbp]) {
      const currency=execution.request.body.paymentAmount.currency;
      const receipt=coverage.find(task=>task.method==='pay' && task.currency===currency);
      assert.equal(receipt.executionId,execution.id);
      assert.deepEqual(receipt.execution,execution);
      assert.equal(execution.traceId,execution.request.body.fixtureId);
      assert.equal(JSON.parse(execution.body).fixtureId,execution.traceId);
      assert.ok(Object.keys(execution.request.headers).length);
      assert.ok(execution.responseHeaders['content-type']);
      assert.ok([...zip.keys()].some(name=>name.endsWith('-'+execution.traceId+'.txt')));
    }
    assert.ok(![...zip.keys()].some(name=>name.endsWith('-'+firstEur.traceId+'.txt')));
    const renamed=await update(finished,{displayName:'New label'});
    assert.equal(renamed.readiness.uat,true);
    assert.ok(renamed.uat.exportedAt);
    assert.equal(renamed.delivery.information.adapter.sha256,imported.project.delivery.information.adapter.sha256);
    // An older workspace kept ID-only receipts for the additional currencies.
    const stateFile=path.join(workspace,'project.json');
    const legacy=JSON.parse(await readFile(stateFile,'utf8'));
    legacy.uat.currencyTasks=coverage.filter(task=>task.currency!=='USD').map(({execution,...task})=>task);
    legacy.uat.archivedExecutions=[{...legacy.uat.cases.find(item=>item.id===pay.id),execution:gbp}];
    await writeFile(stateFile,JSON.stringify(legacy));
    await restart();
    const recovered=(await jsonResponse(await request('/api/state'))).project;
    assert.equal(recovered.readiness.uat,false);
    assert.ok(!recovered.uat.exportSha256);
    assert.deepEqual(Object.fromEntries(recovered.uat.currencyTasks.map(task=>[task.currency,task.executionId])),
      {USD:undefined,EUR:lastEur.id,GBP:gbp.id});
    assert.equal((await request('/api/export?type=uat')).status,409);
    const repeatedUsd=await recordPayment('USD','usd-repeated');
    const repaired=readZip(Buffer.from(await (await request('/api/export?type=uat')).arrayBuffer()));
    assert.deepEqual(JSON.parse(repaired.get('uat/currency-coverage.json')).map(task=>task.execution.id).sort(),
      [repeatedUsd.id,lastEur.id,gbp.id].sort());
  },{generated:true,testScope,executeRequest:fixtureGateway});
});

test('a new mixed scope selects shared SPI methods once and creates no mapping drafts', async () => {
  await withServer(async ({post, request, restart}) => {
    const input = {...scope(), paymentType:'mixed', capabilities:['pay', 'authorize', 'refund'],
      notifications:['notifyPayment', 'notifyOnlineBankPayment', 'notifyRefund']};
    const {project} = await jsonResponse(await post('/api/scope', {scope:input}));
    assert.equal(project.spec.spi.filter(method => method === 'refund').length, 1);
    await restart();
    const {project: restored} = await jsonResponse(await request('/api/state'));
    assert.deepEqual(restored.spec.spi, project.spec.spi);
    assert.equal(Object.hasOwn(restored, 'interfaceMapping'), false);
    assert.equal(Object.hasOwn(restored.readiness, 'mapping'), false);
  });
});
