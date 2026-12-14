import { uatScopeMissing } from '../assets/workbench/scope-options.mjs';
import { emptyScope, sameScope, scopeDraft, scopeImpact, editableScope } from '../assets/workbench/scope-options.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { SDK_SHA256, SDK_VERSION } from './workbench-sdk.mjs';
import {
  DomainError, createProject, migrateProject, validateScope, selectedMethods, uatMethods, scopeFingerprint, createCases,
  deliveryReadiness, readiness, submitDelivery, applyUatReadiness, recordReview, assertSafeContent, hasUatResponse,
  updateCaseRequest, resetUatEnvironment, uatEvidenceFingerprint, prepareCaseExecution, recordCaseExecution,
  buildUatChains, previewCaseChain, createScenarioRun, getScenarioRun, summarizeScenarioRun, formalUatCases, checkoutApiFor,
  latestUatExecutions, updateVerificationScope, currentNotificationTasks,
  deliveryArtifact,
} from './workbench-model.mjs';
import { createDeliveryInformation } from '../assets/workbench/delivery.mjs';
import { synchronizeDeliveryInformation } from './workbench-delivery.mjs';
import { applyApmMethod, applyCardRegion, CHECKOUT_SANDBOX_ORIGIN, checkoutRegions, checkoutSandboxUrl,
  checkoutSigningContent, checkoutTransientBodyPaths } from '../assets/workbench/checkout-templates.mjs';

const signing = { clientId: 'SANDBOX_TEST_CLIENT', requestTime: '1794182400000', signature: 'c2FuZGJveA%3D%3D' };
const draftHeaders = { 'Content-Type': 'application/json; charset=UTF-8', Accept: 'application/json' };

const base = () => ({
  institutionCode: 'Test_Bank', displayName: 'Synthetic institution', paymentType: 'card',
  authenticationModes: ['2d', '3d'], threeDS: 'two',
  capabilities: ['initPayment', 'authenticateAuthorize', 'inquiryPayment', 'cancel', 'capture', 'refund', 'inquiryRefund'],
  notifications: ['notifyPayment', 'notifyRefund'], securityFeatures: { signature: true, encryption: true },
  cardBrands: ['VISA', 'MASTERCARD'], currencies: ['USD', 'EUR'], transactionModes: ['auth_capture', 'sales'],
  installments: { supported: false, terms: [] }, captureTypes: ['full', 'partial'],
  refundTypes: ['full', 'partial'], cancelTypes: ['full', 'partial'], disputeNotifications: [],
  vaulting: { supported: false, capabilities: [], notifications: [] }, dispute: { supported: false, capabilities: [] },
});
const sales = () => ({ ...base(), authenticationModes: ['2d'], threeDS: 'none', capabilities: ['pay'], notifications: [],
  transactionModes: ['sales'], captureTypes: [], refundTypes: [], cancelTypes: [] });
const noncard = () => ({ ...sales(), paymentType: 'non-card', authenticationModes: [], cardBrands: [],
  transactionModes: [], installments: { supported: false, terms: [] } });
const extensions = () => ({ ...noncard(), capabilities: [], notifications: [], authenticationModes: [], threeDS: 'none',
  transactionModes: [], securityFeatures: { signature: false, encryption: false },
  vaulting: { supported: true, capabilities: ['consult', 'applyToken', 'revoke'], notifications: ['notifyVaulting'] },
  dispute: { supported: true, capabilities: [] },
  disputeNotifications: ['occurred', 'decision'],
});

function suppliedProject(scope = base()) {
  const project = createProject();
  const validated = validateScope(scope);
  project.scope = validated.scope; project.spec = validated.spec;
  project.generation = { ...project.generation, status: 'ready', sdkVersion: '1.5.5', sdkSha256: SDK_SHA256, methods: validated.spec.spi };
  project.delivery.merchantMapping = 'Synthetic platform merchant maps to the test account.';
  project.delivery.files = ['adapter', 'mapping', 'resultCodes', 'endpoints', 'tests', 'dependencies', 'security'].map((kind, i) => ({
    id: `file-${i}`, kind, sha256: String(i).repeat(64), name: `${kind}.txt`, revision: 0,
  }));
  project.delivery.keyReferences = [{ id: 'KEY-001', purpose: 'SIGN', environment: 'UAT', format: 'Managed reference', handoffReference: 'HANDOFF-001', status: 'completed' }];
  return project;
}

function formDeliveryProject() {
  const project = suppliedProject();
  const information = createDeliveryInformation(SDK_VERSION);
  information.adapter = { name: 'synthetic-adapter.jar', version: '1.0.0', sha256: 'a'.repeat(64), handoffReference: 'OFFLINE-001' };
  information.implementationPackage = 'com.synthetic.adapter';
  information.interfaces = selectedMethods(project.scope).map(method => ({ method,
    implementationClass: `com.synthetic.adapter.${method}Service`, institutionApi: `Synthetic ${method}`, routeKey: '', notes: '' }));
  information.mapping = ['request', 'response'].map(direction => ({ method: '*', direction, sourceField: 'paymentId', targetField: 'reference', conversion: 'Copy synthetic identifier', missingBehavior: 'Reject absent value' }));
  information.resultCodes = [{ method: '*', institutionCode: 'OK', standardCode: 'SUCCESS', status: 'S', notes: '' }];
  information.endpoints = [{ method: '*', environment: 'UAT', url: 'https://institution.example.invalid/pay', httpMethod: 'POST', notificationAck: '' }];
  information.tests = [{ method: '*', name: 'Synthetic protocol test', expected: 'Synthetic response', actual: 'Synthetic response', status: 'passed', reference: '' }];
  information.dependencies = [{ coordinates: 'com.synthetic:adapter-library', version: '1.0.0', scope: 'provided', purpose: 'Synthetic fixture dependency' }];
  information.security = [{ method: '*', direction: 'request', mode: 'signature', algorithm: 'HMAC-SHA256', keyId: 'KEY-001', rule: 'Canonical synthetic fields', placement: 'Signature header', failurePolicy: 'Reject failed calculation' }];
  project.delivery.information = information;
  project.delivery.files = [{ id: 'scanned-adapter', kind: 'adapter', name: 'synthetic-adapter.jar', sha256: 'a'.repeat(64), metadata: { interfaces: structuredClone(information.interfaces), dependencies: [] } }];
  return project;
}

test('shared webhook delivery requires scanned handler evidence independently of mapped business methods', () => {
  const project = formDeliveryProject();
  assert.equal(deliveryReadiness(project).ready, true);
  project.scope.unifiedNotifications = ['notifyPayment', 'notifyRefund'];
  const archive = project.delivery.files.findLast(file => file.kind === 'adapter');
  assert.ok(archive.metadata.interfaces.length);
  assert.ok(deliveryReadiness(project).missing.some(message => message.includes('UnifiedNotificationHandler')));
  archive.metadata.unifiedHandlers = [{implementationClass:'example.Webhook', verificationMethod:'verifyAndDecrypt'}];
  assert.ok(!deliveryReadiness(project).missing.some(message => message.includes('UnifiedNotificationHandler')));
});

test('shared dispute dispatch needs the selected dispute SPI and its event rule', () => {
  const input = {...base(), notifications:[], dispute:{supported:true}, disputeNotifications:['decision'],
    unifiedNotifications:['notifyDispute'], unifiedEventRules:{notifyDispute:'kind = DECIDED'}};
  const {scope, spec} = validateScope(input);
  assert.deepEqual(scope.unifiedNotifications, ['notifyDispute']);
  assert.deepEqual(scope.unifiedEventRules, input.unifiedEventRules);
  assert.ok(spec.spi.includes('notifyDispute'));
  assert.throws(() => validateScope({...input, dispute:{supported:false}}), /webhook/);
  assert.throws(() => validateScope({...input, disputeNotifications:[]}), /webhook/);
  const mixed = validateScope({...input, notifications:['notifyRefund'], unifiedNotifications:['notifyRefund','notifyDispute'],
    unifiedEventRules:{notifyRefund:'kind = REFUND', ...input.unifiedEventRules}});
  assert.deepEqual(new Set(mixed.scope.unifiedNotifications), new Set(['notifyRefund','notifyDispute']));
  const dedicated = validateScope({...input, unifiedNotifications:[], unifiedEventRules:{}});
  assert.ok(dedicated.spec.spi.includes('notifyDispute'));
  assert.equal(dedicated.scope.unifiedNotifications, undefined);
});

test('form delivery submits with scanned artifact metadata and binds UAT to its hash', () => {
  const project = formDeliveryProject();
  project.delivery.information.adapter.sha256 = 'A'.repeat(64);
  assert.equal(deliveryReadiness(project).ready, true);
  assert.equal(deliveryArtifact(project).sha256, 'a'.repeat(64));
  submitDelivery(project);
  applyUatReadiness(project, environmentRecord(project));
  assert.equal(readiness(project).uatReady, true);
  project.delivery.information.adapter.sha256 = 'b'.repeat(64);
  assert.equal(readiness(project).uatReady, false);
});

test('form delivery cannot fall back to legacy files or submit a generated skeleton as final artifact', () => {
  const project = formDeliveryProject();
  const legacy = suppliedProject();
  project.delivery.files = legacy.delivery.files;
  project.delivery.information.adapter.sha256 = '';
  assert.equal(deliveryReadiness(project).ready, false);
  assert.throws(() => submitDelivery(project), /交付清单/);
  project.delivery.information.adapter.sha256 = 'a'.repeat(64);
  project.generation.files = [{ kind: 'development-jar', sha256: 'a'.repeat(64) }];
  assert.equal(deliveryReadiness(project).ready, false);
  project.generation.files = [];
  project.delivery.information.interfaces.pop();
  assert.equal(deliveryReadiness(project).ready, false);
});

test('current schema migration retains independent form rows and legacy delivery compatibility', () => {
  const project = formDeliveryProject();
  const information = synchronizeDeliveryInformation(project.delivery.information, project.delivery.files[0].metadata);
  const migrated = migrateProject(project);
  assert.deepEqual(migrated.delivery.information, information);
  assert.equal(deliveryReadiness(migrated).ready, true);
  const legacy = suppliedProject();
  migrateProject(legacy);
  assert.equal(legacy.delivery.information, undefined);
  assert.equal(deliveryReadiness(legacy).ready, true);
  assert.equal(deliveryArtifact(legacy).sha256, '0'.repeat(64));
});

test('event notes can change without invalidating the skeleton, notification evidence or an existing receipt', () => {
  const input = {institutionCode:'WebhookBank', paymentType:'non-card', capabilities:[], notifications:['notifyRefund'],
    securityFeatures:{signature:false, encryption:false}, unifiedNotifications:['notifyRefund'],
    unifiedEventRules:{notifyRefund:'type = REFUNDED'}};
  const project = suppliedProject(input);
  project.delivery.files.find(file => file.kind === 'adapter').metadata = {unifiedHandlers:[{verificationMethod:'verify'}]};
  submitDelivery(project);
  // Produced by the previous version, which included the original note in the digest.
  const legacy = '9733c0753912374628b46f9ec0b69a8f2b66436ddf2f115003ea5d83d0a1577a';
  const manifest = {...environmentRecord(project),scopeFingerprint:legacy};
  applyUatReadiness(project, manifest);
  const [task] = currentNotificationTasks(project);
  project.uat.notificationEvidence = [{id:'existing',taskId:task.id,context:{...task.context,scopeFingerprint:legacy}}];

  const updated = {...input,unifiedEventRules:{notifyRefund:'event.name = refund_completed'}};
  assert.equal(scopeImpact(input, updated), 'reference');
  assert.equal(scopeFingerprint(input), scopeFingerprint(updated));
  assert.equal(scopeImpact(input, {...updated,displayName:'New name'}), 'reference');
  assert.equal(scopeImpact(input, {...updated,currencies:['USD']}), 'uat');
  assert.equal(scopeImpact(input, {...updated,unifiedNotifications:[],unifiedEventRules:{}}), 'engineering');
  assert.deepEqual(validateScope(input).spec, validateScope(updated).spec);
  assert.deepEqual(validateScope(updated).spec, validateScope({...updated,unifiedEventRules:{}}).spec);

  project.verificationEventRules = project.scope.unifiedEventRules;
  project.verificationName = project.scope.displayName;
  project.scope = validateScope({...updated,displayName:'New name'}).scope;
  applyUatReadiness(project, manifest);
  assert.equal(currentNotificationTasks(project)[0].evidence.id, 'existing');
  applyUatReadiness(project, {...manifest,scopeFingerprint:scopeFingerprint(project.scope)});
  assert.equal(readiness(project).uat, true);
  assert.equal(currentNotificationTasks(project)[0].evidence.id, 'existing');
});

test('changing an event note while adding a currency retains the ready environment for existing currencies', () => {
  const scope = {...sales(), notifications:['notifyPayment'], unifiedNotifications:['notifyPayment'],
    unifiedEventRules:{notifyPayment:'initial reference'}};
  const project = suppliedProject(scope);
  project.delivery.files.find(file => file.kind === 'adapter').metadata = {unifiedHandlers:[{verificationMethod:'verify'}]};
  submitDelivery(project);
  applyUatReadiness(project, environmentRecord(project));
  const first = project.uatEnvironment.fingerprint;
  const next = validateScope({...scope,currencies:[...scope.currencies,'GBP'],unifiedEventRules:{notifyPayment:'new reference'}}).scope;
  assert.equal(scopeImpact(project.scope,next), 'uat');
  updateVerificationScope(project,next);
  assert.equal(project.uatEnvironment.fingerprint, first);
  assert.ok(project.uat.currencyTasks.some(task => task.currency === 'GBP'));
});

function environmentRecord(project) {
  const cases = createCases(project.scope);
  return { schemaVersion: 1, status: 'ready', artifactSha256: deliveryArtifact(project).sha256,
    scopeFingerprint: scopeFingerprint(project.scope), baseUrl: CHECKOUT_SANDBOX_ORIGIN,
    endpoints: Object.fromEntries(uatMethods(project.scope).map(method => [method, checkoutSandboxUrl(method)])),
    caseFixtures: Object.fromEntries(cases.filter(item => item.contractStatus === 'pending').map(item => [item.id,
      { body: { syntheticFixtureId: item.id, scenarioReference: 'CONFIRMED-UAT-CONTRACT-001' } }])),
  };
}

function environmentDigest({ artifactSha256, scopeFingerprint, baseUrl, endpoints, caseFixtures, environmentRevision }) {
  const canonical = value => value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
  return createHash('sha256').update(JSON.stringify(canonical({ artifactSha256, scopeFingerprint,
    baseUrl, endpoints, caseFixtures, environmentRevision }))).digest('hex');
}

function readyProject(scope = base()) {
  const project = suppliedProject(scope);
  submitDelivery(project);
  applyUatReadiness(project, environmentRecord(project));
  return project;
}

function executeCase(project, item = project.uat.cases[0], statusCode = 200) {
  const snapshot = prepareCaseExecution(project, item.id, signing);
  return recordCaseExecution(project, item.id, snapshot, {
    statusCode, durationMs: 10, body: '{"example":"synthetic"}', contentType: 'application/json',
    traceId: 'test-response-trace', truncated: false, redacted: false,
  });
}

test('empty project has five-stage readiness and no fabricated scenario defaults', () => {
  const project = createProject();
  assert.equal(project.schemaVersion, 3);
  assert.equal(project.scope.vaulting.supported, null);
  assert.equal(project.scope.dispute.supported, null);
  assert.equal(project.scope.institutionCode, '');
  assert.deepEqual(createCases(project.scope), []);
  assert.equal(project.delivery.status, 'draft');
  assert.equal(project.uatEnvironment.status, 'waiting');
  assert.equal('deployment' in project, false);
  assert.equal('deployment' in readiness(project), false);
  assert.equal(Object.hasOwn(readiness(project), 'mapping'), false);
  assert.equal(readiness(project).uatReady, false);
  assert.equal(readiness(project).review, false);
  assert.ok(uatScopeMissing(validateScope({ ...base(), currencies: [] }).scope).includes('币种'));
  assert.ok(uatScopeMissing(validateScope({ ...base(), cardBrands: [] }).scope).includes('卡品牌'));
});

test('normalized scope and fingerprint are stable while CLI schema contains supported fields only', () => {
  const input = { ...base(), cardBrands: ['visa', 'MASTERCARD', 'VISA'], currencies: ['usd', 'eur'], installments: { supported: true, terms: [12, 3, 3] },
    dispute: { supported: true, capabilities: [] }, disputeNotifications: ['decision', 'occurred'] };
  const { scope, spec } = validateScope(input);
  assert.deepEqual(scope.cardBrands, ['MASTERCARD', 'VISA']);
  assert.deepEqual(scope.currencies, ['EUR', 'USD']);
  assert.deepEqual(scope.installments.terms, [3, 12]);
  assert.equal(spec.channelCode, 'acichanneltestbank');
  assert.equal(spec.groupId, 'com.testbank.channel');
  assert.equal(spec.artifactId, 'channel-test-bank-adapter');
  assert.equal(spec.packageName, 'com.testbank.channel.adapter');
  assert.ok(spec.spi.includes('authenticateAuthorize'));
  assert.equal(spec.sdkVersion, '1.5.5');
  for (const key of ['institutionCode', 'displayName', 'authenticationModes', 'cardBrands', 'currencies', 'transactionModes', 'installments', 'captureTypes', 'refundTypes', 'cancelTypes', 'disputeNotifications', 'vaulting', 'dispute']) assert.equal(key in spec, false);
  assert.deepEqual(spec.spi.filter(method => /dispute/i.test(method)), ['notifyDispute']);
  assert.deepEqual(uatMethods(scope), ['pay', 'inquiryPayment', 'capture', 'refund', 'cancel', 'inquiryRefund']);
  assert.deepEqual(spec.spi, selectedMethods(scope));
  const reordered = { ...input, cardBrands: [...input.cardBrands].reverse(), currencies: [...input.currencies].reverse(), authenticationModes: ['3d', '2d'], transactionModes: ['sales', 'auth_capture'], installments: { supported: true, terms: [3, 12] } };
  assert.equal(scopeFingerprint(input), scopeFingerprint(reordered));
  assert.deepEqual(createCases(input).map(item => item.id), createCases(reordered).map(item => item.id));
  assert.equal(validateScope({ ...sales(), capabilities: ['authorize'], authenticationModes: ['3d'], threeDS: 'one' }).spec.spi.includes('authenticateAuthorize'), false);
  assert.equal(validateScope({ ...base(), institutionCode: '123' }).spec.groupId, 'com.channel_123.channel');
  assert.equal(validateScope({ ...base(), institutionCode: 'class' }).spec.groupId, 'com.channel_class.channel');
});

test('dependencies and dimensions are explicit and invalid choices are not silently repaired', () => {
  assert.throws(() => validateScope({ ...base(), capabilities: ['inquiryRefund'] }), /退款查询/);
  assert.throws(() => validateScope({ ...base(), capabilities: ['capture'] }), /支付/);
  assert.deepEqual(validateScope({ ...base(), notifications: ['notifyRefund'] }).scope.notifications, ['notifyRefund']);
  assert.throws(() => validateScope({ ...base(), transactionModes: ['sales'] }), /授权后请款/);
  assert.ok(uatScopeMissing(validateScope({ ...base(), captureTypes: [] }).scope).includes('请款范围'));
  assert.ok(uatScopeMissing(validateScope({ ...base(), refundTypes: [] }).scope).includes('退款范围'));
  assert.ok(uatScopeMissing(validateScope({ ...base(), cancelTypes: [] }).scope).includes('撤销范围'));
  assert.throws(() => validateScope({ ...base(), securityFeatures: { signature: null, encryption: false } }), /签名和加密/);
  assert.ok(uatScopeMissing(validateScope({ ...sales(), installments: { supported: null, terms: [] } }).scope).includes('分期'));
  assert.throws(() => validateScope({ ...sales(), installments: { supported: true, terms: [0, 3] } }), /1 至 60/);
  assert.throws(() => validateScope({ ...sales(), installments: { supported: true, terms: ['3'] } }), /1 至 60/);
  assert.throws(() => validateScope({ ...sales(), installments: { supported: true, terms: Array.from({ length: 13 }, (_, i) => i + 1) } }), /最多 12/);
  assert.throws(() => validateScope({ ...sales(), currencies: ['US'] }), /币种/);
  assert.throws(() => validateScope({ ...sales(), cardBrands: ['VISA<script>'] }), /卡品牌/);
  assert.throws(() => validateScope({ ...sales(), capabilities: [], notifications: [], disputeNotifications: ['occurred'] }), /交易或通知/);
});

test('auth-capture keeps the capture SPI opt-in and restores explicitly saved capture', () => {
  const input = { ...sales(), transactionModes: ['auth_capture'] };
  const { scope, spec } = validateScope(input);
  assert.equal(spec.spi.includes('capture'), false);
  assert.equal(uatMethods(scope).includes('capture'), false);
  assert.equal(uatScopeMissing(scope).includes('请款范围'), false);
  const saved = { ...input, capabilities: [...input.capabilities, 'capture'], captureTypes: ['full'] };
  const restored = validateScope(editableScope(saved));
  assert.ok(restored.spec.spi.includes('capture'));
  assert.ok(uatMethods(restored.scope).includes('capture'));
  assert.deepEqual(restored.scope.captureTypes, ['full']);
});

test('a card channel can receive a capture notification without implementing outbound capture', () => {
  const { scope, spec } = validateScope({ ...sales(), capabilities: [], notifications: ['notifyCapture'],
    unifiedNotifications: ['notifyCapture'], unifiedEventRules: {notifyCapture: 'event=CAPTURED'} });
  assert.deepEqual(spec.spi, ['notifyCapture']);
  assert.deepEqual(scope.unifiedNotifications, ['notifyCapture']);
});

test('shared webhook selects a subset of the registered transaction notifications', () => {
  const input = { ...base(), notifications:['notifyRefund','notifyCancel'], unifiedNotifications:['notifyCancel','notifyRefund'],
    unifiedEventRules:{notifyCancel:'event=CANCELLED', notifyRefund:'event=REFUNDED'} };
  const {scope,spec} = validateScope(input);
  assert.deepEqual(new Set(scope.unifiedNotifications), new Set(input.notifications));
  assert.equal(scope.unifiedEventRules.notifyRefund, 'event=REFUNDED');
  assert.ok(!spec.spi.includes('notifyPayment'));
  assert.ok(!spec.spi.includes('identifyNotifyType'));
  assert.throws(() => validateScope({...input, unifiedNotifications:['notifyVaulting']}), /webhook/);
  assert.throws(() => validateScope({...input, unifiedNotifications:['notifyPayment']}), /webhook/);
  assert.throws(() => validateScope({...input, unifiedEventRules:{notifyPayment:'other'}}), /识别规则/);
});

test('non-card redirect payment results support either a dedicated or a shared webhook', () => {
  const input = {...noncard(), capabilities:[], notifications:['notifyOnlineBankPayment']};
  for (const shared of [false, true]) {
    const unifiedNotifications = shared ? input.notifications : [];
    const unifiedEventRules = shared ? {notifyOnlineBankPayment:'event=REDIRECT_PAYMENT_RESULT'} : {};
    const {scope, spec} = validateScope({...input, unifiedNotifications, unifiedEventRules});
    assert.deepEqual(spec.spi, ['notifyOnlineBankPayment']);
    assert.deepEqual(scope.unifiedNotifications ?? [], unifiedNotifications);
    assert.deepEqual(scope.unifiedEventRules ?? {}, unifiedEventRules);
  }
});

test('non-card and notification-only scopes clear irrelevant dimensions without adding SPI methods', () => {
  const normalized = validateScope({ ...noncard(), capabilities: ['refund'], refundTypes: ['full'] }).scope;
  assert.deepEqual(selectedMethods(normalized), ['refund']);
  assert.deepEqual(normalized.cardBrands, []);
  assert.deepEqual(normalized.transactionModes, []);
  assert.deepEqual(normalized.installments, { supported: false, terms: [] });
  assert.ok(uatScopeMissing(validateScope({ ...noncard(), currencies: [] }).scope).includes('币种'));
  assert.throws(() => validateScope({ ...noncard(), capabilities: ['pay', 'capture'] }), /非卡/);
  assert.throws(() => validateScope({ ...noncard(), authenticationModes: ['3d'], threeDS: 'one' }), /非卡/);
  const onlyNotifications = validateScope({ ...sales(), capabilities: [], notifications: ['notifyPayment', 'notifyRefund'] });
  assert.deepEqual(onlyNotifications.spec.spi, ['notifyPayment', 'notifyRefund']);
  assert.deepEqual(onlyNotifications.scope.transactionModes, []);
  assert.deepEqual(createCases(onlyNotifications.scope), []);
});

test('all non-card scopes share the APM contract, case IDs and receipt fingerprint', () => {
  const defaults = validateScope(noncard());
  assert.equal(checkoutApiFor({}), '');
  assert.equal(checkoutApiFor(validateScope(sales()).scope), 'card-api');
  for (const nonCardCheckoutApi of ['apm','wallet']) {
    const legacy = {...noncard(),nonCardCheckoutApi};
    assert.equal(checkoutApiFor(legacy),'apm');
    assert.deepEqual(validateScope(legacy),defaults);
    assert.equal(scopeFingerprint(legacy),scopeFingerprint(defaults.scope));
    assert.deepEqual(createCases(legacy),createCases(defaults.scope));
  }
  assert.ok(createCases(defaults.scope).every(item=>item.checkoutApi==='apm'));
  assert.throws(() => validateScope({...noncard(),nonCardCheckoutApi:'card-api'}), /APM/);
});

test('reopening a legacy wallet flow preserves evidence, receipt and original checkout IDs', () => {
  const project=readyProject({...noncard(),capabilities:['pay','inquiryPayment']});
  const scopeHash='294b798be4eb4e5410c4e33027d9d58a1b65d7ac2ed3226cb91287470373c2a1';
  project.scope.nonCardCheckoutApi='wallet';
  for (const item of project.uat.cases) {
    item.checkoutApi='wallet';
    item.scenario.checkoutApi='wallet';
    item.id=item.capability+'-success-157caf2d365cbe01';
  }
  const [pay,inquiry]=project.uat.cases;
  pay.requestExample.body.settlementStrategy={settlementCurrency:'USD'};
  pay.request.body=structuredClone(pay.requestExample.body);
  pay.request.body.paymentMethod.paymentMethodType='GCASH';
  pay.requestCustomized=true;
  pay.requestRevision='wallet-draft';
  const env=project.uatEnvironment;
  env.scopeFingerprint=scopeHash;
  env.caseFixtures[inquiry.id]={method:'POST',body:structuredClone(inquiry.request.body)};
  env.fingerprint=environmentDigest(env);
  const manifest={...structuredClone(env),schemaVersion:1};
  const run=createScenarioRun(project,buildUatChains(project.uat.cases)[0].id);
  run.checkoutApi='wallet';
  executeCase(project,pay); executeCase(project,inquiry);
  project.uat.exportedAt=new Date().toISOString();
  project.uat.exportSha256='e'.repeat(64);
  recordReview(project,{status:'approved',reviewer:'Antom',record:'OFFLINE-001'});
  const originals=structuredClone({environment:env,run,request:pay.request,example:pay.requestExample,
    generation:project.generation,delivery:project.delivery,review:project.review,execution:pay.execution});
  for (let reload=0; reload<2; reload++) {
    migrateProject(project);
    assert.equal(project.scope.nonCardCheckoutApi,undefined);
    assert.equal(project.uat.cases[0].checkoutApi,'apm');
    assert.equal(project.uat.cases[0].id,'pay-success-157caf2d365cbe01');
    assert.deepEqual(project.uat.cases[0].request,originals.request);
    assert.deepEqual(project.uat.cases[0].requestExample,originals.example);
    assert.deepEqual(project.uat.cases[0].execution,originals.execution);
    assert.deepEqual(project.uatEnvironment,originals.environment);
    assert.deepEqual(project.uat.runs[0],originals.run);
    assert.equal(summarizeScenarioRun(project,project.uat.runs[0]).checkoutApi,'apm');
    assert.equal(summarizeScenarioRun(project,project.uat.runs[0]).active,true);
    assert.deepEqual(project.generation,originals.generation);
    assert.deepEqual(project.delivery,originals.delivery);
    assert.deepEqual(project.review,originals.review);
    assert.equal(readiness(project).review,true);
    applyUatReadiness(project,manifest);
    applyUatReadiness(project,{...manifest,scopeFingerprint:scopeFingerprint(project.scope)});
  }
  assert.equal(project.uat.exportSha256,'e'.repeat(64));
  assert.throws(()=>applyUatReadiness(project,{...manifest,scopeFingerprint:'a'.repeat(64)}),/不匹配/);
  const pending=createProject();
  pending.scope={...pending.scope,paymentType:'non-card',nonCardCheckoutApi:'wallet'};
  migrateProject(pending);
  assert.equal(pending.scope.nonCardCheckoutApi,undefined);
  assert.deepEqual(pending.uat.cases,[]);
});

test('each interface has one case while the declared channel dimensions remain available', () => {
  const { scope } = validateScope(base());
  const cases = createCases(scope);
  assert.deepEqual(cases.map(item => item.capability), uatMethods(scope));
  assert.deepEqual(cases.map(item => item.title), ['支付', '查询支付', '请款', '退款', '撤销交易', '查询退款']);
  assert.equal(cases[0].scenario.authenticationMode, '2d');
  assert.equal(cases[0].scenario.transactionMode, 'sales');
  assert.equal(cases[0].request.body.paymentFactor.isAuthorization, true);
  assert.equal(Object.hasOwn(cases[0].request.body.paymentFactor, 'captureMode'), false);
  assert.deepEqual(scope.authenticationModes, ['2d', '3d']);
  assert.deepEqual(scope.currencies, ['EUR', 'USD']);
  assert.deepEqual(scope.transactionModes, ['auth_capture', 'sales']);
  assert.ok(cases.every(item => item.request.url === checkoutSandboxUrl(item.capability) && item.status === 'not_run'));
  assert.equal(new Set(cases.map(item => item.id)).size, cases.length);
  assertSafeContent(cases);
});

test('a 3DS-only scope starts with the card authentication field enabled and preserves the SPI', () => {
  for (const threeDS of ['one', 'two']) {
    const capabilities = threeDS === 'two' ? ['initPayment','authenticateAuthorize'] : ['authorize'];
    const { scope, spec } = validateScope({ ...sales(), capabilities, authenticationModes: ['3d'], threeDS });
    const [pay, ...other] = createCases(scope);
    assert.deepEqual(other, []);
    assert.equal(pay.capability, 'pay');
    assert.equal(pay.checkoutApi, 'card-api');
    assert.equal(pay.scenario.authenticationMode, '3d');
    assert.equal(pay.request.body.paymentMethod.paymentMethodMetaData.is3DSAuthentication, true);
    assert.equal(spec.spi.includes('authenticateAuthorize'), threeDS === 'two');
  }
});

test('capture, refund and cancel default to full when available and partial-only cancellation needs a contract', () => {
  const cases = createCases(base());
  const find = (items, capability) => items.find(item => item.capability === capability);
  assert.equal(find(cases, 'refund').request.body.refundAmount.value, '100');
  assert.equal(find(cases, 'cancel').contractStatus, 'template');
  assert.equal(find(cases, 'cancel').scenario.amountType, 'full');
  assert.equal(find(cases, 'capture').request.body.captureAmount.value, '100');
  assert.equal(find(createCases(sales()), 'capture'), undefined);
  const partial = createCases({ ...base(), captureTypes: ['partial'], refundTypes: ['partial'], cancelTypes: ['partial'] });
  assert.equal(find(partial, 'capture').request.body.captureAmount.value, '40');
  assert.equal(find(partial, 'capture').scenario.amountType, 'partial');
  assert.equal(find(partial, 'refund').request.body.refundAmount.value, '40');
  assert.equal(find(partial, 'refund').scenario.amountType, 'partial');
  assert.equal(find(partial, 'cancel').contractStatus, 'pending');
  assert.equal('cancelAmount' in find(partial, 'cancel').request.body, false);
});

test('installments and dispute settings remain available without adding checkout cases', () => {
  const input = { ...sales(), installments: { supported: true, terms: [3, 6] },
    dispute: { supported: true, capabilities: [] }, disputeNotifications: ['occurred', 'decision'] };
  const { scope, spec } = validateScope(input);
  const [pay, ...other] = createCases(scope);
  assert.deepEqual(other, []);
  assert.deepEqual(scope.installments.terms, [3, 6]);
  assert.equal('creditPayPlanNow' in pay.request.body, false);
  assert.equal(spec.spi.filter(method => method === 'notifyDispute').length, 1);
  assert.equal(spec.spi.some(method => ['disputeOccurred', 'disputeDecision'].includes(method)), false);
});

test('submission requires complete materials and exposes only waiting UAT readiness', () => {
  const project = suppliedProject();
  assert.equal(deliveryReadiness(project).ready, true);
  assert.equal(readiness(project).deliveryComplete, true);
  assert.equal(readiness(project).delivery, false);
  assert.throws(() => applyUatReadiness(project, environmentRecord(project)), /提交/);
  project.delivery.files = project.delivery.files.filter(file => file.kind !== 'tests');
  assert.throws(() => submitDelivery(project), /交付清单/);
  const complete = suppliedProject();
  submitDelivery(complete);
  assert.ok(complete.delivery.submittedAt);
  assert.equal(readiness(complete).delivery, true);
  assert.equal(readiness(complete).uatReady, false);
  assert.ok(complete.uat.cases.length);
  assert.equal(readiness(complete).uatRecordable, true);
  assert.equal(readiness(complete).uatRunExportable, false);
  assert.equal(readiness(complete).responseCases, 0);
});

test('each interface exposes a request example before environment confirmation', () => {
  const cases = createCases({ ...base(), cancelTypes: ['partial'] });
  for (const method of ['pay', 'inquiryPayment', 'capture', 'refund', 'cancel', 'inquiryRefund']) {
    const item = cases.find(item => item.capability === method);
    assert.ok(Object.keys(item.requestExample.body).length);
    assert.deepEqual(item.requestExample.headers, draftHeaders);
    assert.deepEqual(item.request, item.requestExample);
    assert.equal(item.requestCustomized, false);
  }
  assert.ok(cases.some(item => item.contractStatus === 'pending' && item.requestExample.body));
});

test('checkout examples follow Paytool request paths and the six operation bodies', () => {
  const cases = createCases(base());
  const get = capability => cases.find(item => item.capability === capability);
  const card = get('pay');
  assert.equal(card.checkoutPath, '/ams/sandbox/api/v1/payments/pay');
  assert.equal(card.request.url, checkoutSandboxUrl('pay'));
  assert.equal(card.request.body.productCode, 'CASHIER_PAYMENT');
  assert.equal(card.request.body.env.terminalType, 'WAP');
  assert.equal(card.request.body.env.deviceLanguage, 'zh_CN');
  assert.equal(card.request.body.paymentMethod.paymentMethodType, 'CARD');
  assert.match(card.request.body.paymentMethod.paymentMethodMetaData.expiryYear, /^\d{2}$/);
  assert.equal(card.request.body.paymentMethod.paymentMethodMetaData.cardNo, '');
  assert.equal(card.request.body.paymentMethod.paymentMethodMetaData.cvv, '');
  for (const [method, fields] of Object.entries({ inquiryPayment: ['paymentRequestId'], cancel: ['paymentRequestId'],
    capture: ['captureAmount', 'captureRequestId', 'paymentId'], refund: ['paymentId', 'referenceRefundId', 'refundAmount', 'refundRequestId'],
    inquiryRefund: ['refundRequestId'] })) {
    const item = get(method);
    assert.equal(item.checkoutPath, `/ams/sandbox/api/v1/payments/${method}`);
    assert.deepEqual(Object.keys(item.request.body).sort(), fields);
  }
  for (const nonCardCheckoutApi of ['apm', 'wallet']) {
    const item = createCases({ ...noncard(), nonCardCheckoutApi })[0];
    const body = item.request.body;
    assert.equal(item.checkoutPath, '/ams/sandbox/api/v1/payments/pay');
    assert.equal(body.env.terminalType, 'WEB');
    assert.equal(body.paymentMethod.paymentMethodType, '<confirmed-payment-method-type>');
    assert.equal('paymentMethodMetaData' in body.paymentMethod, false);
    assert.equal('merchantRegion' in body, false);
  }
});

test('sandbox signing content binds the fixed path, time, client ID and exact ephemeral JSON', () => {
  const body = { label: '合成样例\n', paymentMethod: { paymentMethodMetaData: { cvv: '[REDACTED]', cardNo: '[REDACTED]' } } };
  const transientBody = {
    'paymentMethod.paymentMethodMetaData.cardNo': '1234567890123456',
    'paymentMethod.paymentMethodMetaData.cvv': '123',
  };
  const actualBody = { ...body, paymentMethod: { paymentMethodMetaData: { cvv: '123', cardNo: '1234567890123456' } } };
  assert.equal(checkoutSigningContent('pay', ` ${signing.clientId} `, signing.requestTime, body, transientBody),
    `POST /ams/sandbox/api/v1/payments/pay\n${signing.clientId}.${signing.requestTime}.${JSON.stringify(actualBody)}`);
  assert.equal(body.paymentMethod.paymentMethodMetaData.cardNo, '[REDACTED]');
  assert.throws(() => checkoutSigningContent('pay', signing.clientId, signing.requestTime, body, {}), /cardNo/);
  assert.throws(() => checkoutSigningContent('pay', signing.clientId, signing.requestTime, body, { ...transientBody, unexpected: 'test' }), /不匹配/);
  assert.throws(() => checkoutSigningContent('authenticateAuthorize', signing.clientId, signing.requestTime, body, transientBody), /沙箱接口/);
});

test('card acquiring regions and PIX update only the observed request fields', () => {
  const sample = createCases({ ...sales(), cardBrands: ['VISA'], currencies: ['USD'] })[0].request.body;
  assert.equal(sample.paymentAmount.currency, 'USD');
  for (const { id, currency } of checkoutRegions) {
    const body = applyCardRegion(sample, id);
    const metadata = body.paymentMethod.paymentMethodMetaData;
    assert.equal(body.merchantRegion, id);
    assert.deepEqual(body.paymentAmount, { ...sample.paymentAmount, currency });
    assert.deepEqual(body.order.orderAmount, { ...sample.order.orderAmount, currency });
    assert.equal(body.order.referenceOrderId, sample.order.referenceOrderId);
    assert.equal(body.paymentRequestId, sample.paymentRequestId);
    assert.deepEqual(body.settlementStrategy, sample.settlementStrategy);
    assert.equal(metadata.cvv, id === 'KR' ? undefined : '');
    assert.equal(metadata.cpf, id === 'BR' ? '' : undefined);
    assert.equal(metadata.payerEmail, id === 'BR' ? '' : undefined);
    assert.equal(metadata.businessNo, id === 'KR' ? '' : undefined);
    assert.equal(metadata.cardPasswordDigest, id === 'KR' ? '' : undefined);
    assert.deepEqual(applyCardRegion(applyCardRegion(body, 'KR'), id), body);
  }
  const nonCard = createCases(noncard())[0].request.body;
  const pix = applyApmMethod(nonCard, 'pix');
  assert.equal(pix.paymentAmount.currency, 'BRL');
  assert.equal(pix.order.orderAmount.currency, 'BRL');
  assert.equal(pix.settlementStrategy.settlementCurrency, 'BRL');
  assert.deepEqual(checkoutTransientBodyPaths(pix), []);
  assert.equal(pix.paymentMethod.paymentMethodMetaData.cpf, '');
  assert.equal(pix.paymentMethod.paymentMethodMetaData.payerEmail, '');
  for (const field of ['cpf', 'payerEmail', 'businessNo', 'cardPasswordDigest']) {
    const raw = { paymentMethod: { paymentMethodMetaData: { [field]: 'synthetic-raw-value' } } };
    assert.throws(() => assertSafeContent({ request: { body: raw } }), /脱敏/);
    assert.throws(() => assertSafeContent({ actualResponse: JSON.stringify(raw) }), /脱敏/);
  }
  assert.doesNotThrow(() => assertSafeContent(pix));
  const other = applyApmMethod(pix, 'EXAMPLE_METHOD');
  assert.deepEqual(other.paymentMethod, { paymentMethodType: 'EXAMPLE_METHOD' });
  assert.deepEqual(other.paymentAmount, pix.paymentAmount);
  assert.notEqual(nonCard.paymentAmount.currency, 'BRL');
  assert.throws(() => applyApmMethod(nonCard, 'CARD'), /APM/);
  assert.throws(() => applyCardRegion(nonCard, 'BR'), /收单区域/);
});

test('local UAT runs can record and export partial results with no manifest or formal approval', () => {
  const project = suppliedProject({ ...sales(), capabilities: ['pay', 'inquiryPayment'] });
  project.uat.cases = createCases(project.scope);
  const { id } = project.uat.cases[0];
  assert.throws(() => prepareCaseExecution(project, id, signing), /本地开发交付/);
  submitDelivery(project);
  executeCase(project, project.uat.cases[0], 422);
  const state = readiness(project);
  assert.equal(state.uatRunExportable, true);
  assert.equal(state.uatReady, false);
  assert.equal(state.uat, false);
  assert.equal(state.review, false);
  assert.ok(project.uat.cases.some(item => !item.execution));
  assert.throws(() => prepareCaseExecution(project, id, { ...signing, expectedUatEvidenceRevision: 'another-version' }), /交付版本已更新/);
  assert.equal(state.executedCases, 1);
  assert.equal(state.responseCases, 1);
  assert.throws(() => recordReview(project, { status: 'approved' }), /全部 UAT/);
});

test('case requests retain a separate example and edits invalidate only their matching results and evidence', () => {
  const project = readyProject({ ...sales(), capabilities: ['pay', 'inquiryPayment'] });
  const [item, second] = project.uat.cases;
  const { id } = item;
  const example = structuredClone(item.requestExample);
  const clientId = signing.clientId;
  const body = { ...item.request.body, paymentRequestId: 'UAT-PAY-CUSTOM' };
  project.delivery.files.push({ id: 'initial-evidence', kind: 'uatEvidence', caseId: id, uatFingerprint: uatEvidenceFingerprint(project) });
  executeCase(project, item);
  executeCase(project, second);
  const oldExecutionId = item.execution.id;
  const otherExecutionId = second.execution.id;
  project.uat.exportedAt = '2026-11-03T00:00:00Z';
  project.review.status = 'approved';
  updateCaseRequest(project, id, { body, clientId, expectedRequestRevision: '' });
  assert.deepEqual(item.request.body, body);
  assert.deepEqual(item.request.headers, { ...draftHeaders, 'Client-Id': clientId });
  assert.deepEqual(item.requestExample, example);
  assert.ok(item.requestCustomized);
  assert.equal(item.execution, undefined);
  assert.equal(second.execution.id, otherExecutionId);
  assert.ok(project.uat.archivedExecutions.some(item => item.execution.id === oldExecutionId));
  assert.equal(project.review.status, 'pending');
  assert.equal(project.uat.exportedAt, null);
  assert.throws(() => prepareCaseExecution(project, id, { ...signing, expectedRequestRevision: '' }), /请求已更新/);
  executeCase(project, item);
  const requestRevision = item.requestRevision;
  updateCaseRequest(project, id, { body, clientId });
  assert.equal(item.requestRevision, requestRevision);
  assert.ok(item.execution);
  updateCaseRequest(project, id, { reset: true, expectedRequestRevision: requestRevision });
  assert.deepEqual(item.request, example);
  assert.equal(item.requestCustomized, false);
  assert.notEqual(item.requestRevision, requestRevision);
  assert.equal(item.execution, undefined);
});

test('sandbox draft editing limits fields and redacts notification credentials', () => {
  const project = suppliedProject(sales());
  project.uat.cases = createCases(project.scope);
  const [item] = project.uat.cases;
  const update = patch => updateCaseRequest(project, item.id, { body: {}, ...patch });
  assert.throws(() => update({ body: [] }), /报文必须是 JSON 对象/);
  assert.throws(() => update({ headers: { 'X-Trace': 'a' } }), /仅可修改/);
  assert.throws(() => update({ signature: signing.signature }), /仅用于发送/);
  assert.throws(() => update({ clientId: 'bad\r\nClient-Id' }), /有效的 Client-Id/);
  assert.throws(() => update({ body: { requestHeaders: { Authorization: 'Bearer synthetic-sensitive' } } }), /脱敏/);
  assert.throws(() => update({ body: { paymentMethod: { pan: '4000000000000000' } } }), /完整卡号/);
  assert.throws(() => update({ body: { value: Infinity } }), /无效数值/);
  assert.equal(item.requestCustomized, false);
});

test('same-scope request edits survive local submission, environment import and restart', () => {
  const project = suppliedProject({ ...base(), cancelTypes: ['partial'] });
  project.uat.cases = createCases(project.scope);
  const { id } = project.uat.cases.find(item => item.contractStatus === 'pending');
  const current = () => project.uat.cases.find(item => item.id === id);
  const custom = { body: { reference: 'CUSTOM-UAT' }, clientId: signing.clientId };
  updateCaseRequest(project, id, custom);
  submitDelivery(project);
  assert.deepEqual(current().request.body, custom.body);
  const revision = current().requestRevision;
  executeCase(project, current());
  applyUatReadiness(project, environmentRecord(project));
  assert.equal(current().status, 'not_run');
  assert.equal(current().contractStatus, 'confirmed');
  assert.equal(current().requestExample.body.syntheticFixtureId, id);
  assert.deepEqual(current().request.body, custom.body);
  assert.deepEqual(current().request.headers, { ...draftHeaders, 'Client-Id': custom.clientId });
  assert.equal(current().requestRevision, revision);
  assert.deepEqual(migrateProject(JSON.parse(JSON.stringify(project))), project);
  resetUatEnvironment(project);
  assert.equal(current().contractStatus, 'pending');
  assert.deepEqual(current().request.body, custom.body);
});

test('UAT execution builds only fixed sandbox headers and records the actual HTTP response', () => {
  const project = suppliedProject(sales());
  project.uat.cases = createCases(project.scope);
  const [item] = project.uat.cases;
  const { id } = item;
  assert.throws(() => prepareCaseExecution(project, id, {}), /开发交付/);
  submitDelivery(project);
  assert.throws(() => prepareCaseExecution(project, id, {}), /有效的 Client-Id/);
  assert.throws(() => prepareCaseExecution(project, id, { clientId: signing.clientId }), /Request-Time/);
  assert.throws(() => prepareCaseExecution(project, id, { ...signing, signature: '' }), /Signature/);
  const current = project.uat.cases.find(test => test.id === id);
  const request = { body: { paymentRequestId: 'SYNTHETIC-TEST' }, clientId: signing.clientId };
  assert.throws(() => updateCaseRequest(project, id, { ...request, url: 'https://test.example.test?token=sensitive' }), /仅可修改/);
  assert.throws(() => prepareCaseExecution(project, id, { ...signing, transientHeaders: { Authorization: 'secret' } }), /固定请求头/);
  updateCaseRequest(project, id, request);
  const snapshot = prepareCaseExecution(project, id, { requestTime: signing.requestTime, signature: signing.signature,
    expectedRequestRevision: current.requestRevision });
  assert.deepEqual(snapshot.request, { method: 'POST', url: checkoutSandboxUrl('pay'), body: request.body, headers: {
    ...draftHeaders, 'Client-Id': signing.clientId, 'Request-Time': signing.requestTime, Signature: '[REDACTED]',
  } });
  assert.ok(!JSON.stringify(snapshot).includes(signing.signature));
  const result = { statusCode: 422, durationMs: 15, body: '{"code":"EXPECTED_REJECTION"}', contentType: 'application/json',
    truncated: false, redacted: false, traceId: 'response-trace' };
  recordCaseExecution(project, id, snapshot, result);
  assert.equal(current.status, 'not_run');
  assert.equal(current.execution.statusCode, 422);
  assert.equal(current.execution.body, result.body);
  assert.equal(readiness(project).uatRunExportable, true);
  assert.equal(readiness(project).responseCases, 1);
  assert.equal(current.execution.traceId, 'response-trace');
  assert.equal(current.traceId, 'response-trace');
  const executionId = current.execution.id;
  recordCaseExecution(project, id, snapshot, result);
  assert.notEqual(current.execution.id, executionId);
  const lastExecution = current.execution;
  updateCaseRequest(project, id, { ...request, clientId: 'SANDBOX_ALTERNATE' });
  assert.equal(current.execution, undefined);
  assert.equal(latestUatExecutions(project)[0].item.execution.id, lastExecution.id);
  project.uat.exportedAt = '2026-11-03T00:00:00Z';
  project.uat.exportSha256 = 'old-export-hash';
  project.review.status = 'approved';
  const late = recordCaseExecution(project, id, snapshot, { ...result, traceId: 'late-in-flight' });
  assert.equal(late.attached, false);
  assert.match(late.reason, /请求已更新/);
  assert.equal(current.execution, undefined);
  assert.equal(latestUatExecutions(project)[0].item.execution.traceId, 'late-in-flight');
  assert.equal(project.uat.exportedAt, null);
  assert.equal(project.uat.exportSha256, undefined);
  assert.equal(project.review.status, 'pending');
});

test('one-off request edits are validated and stored without overriding the sandbox route or saved example', () => {
  const project = readyProject(sales());
  const [item, ...others] = project.uat.cases;
  const saved = structuredClone(item.request);
  const request = { body: { paymentRequestId: 'ONE-OFF' } };
  assert.throws(() => prepareCaseExecution(project, item.id, { ...signing, request: { ...request, headers: { 'X-Test': 'value' } } }), /仅允许覆盖/);
  assert.throws(() => prepareCaseExecution(project, item.id, { ...signing, request: { ...request, url: 'http://127.0.0.1:5002/validate' } }), /仅允许覆盖/);
  assert.throws(() => prepareCaseExecution(project, item.id, { ...signing, request: { ...request, body: [] } }), /JSON 对象/);
  const snapshot = prepareCaseExecution(project, item.id, { ...signing, request });
  const result = { statusCode: 200, durationMs: 15, body: '{"ok":true}', contentType: 'application/json', traceId: 'one-off-trace' };
  assert.equal(recordCaseExecution(project, item.id, snapshot, result).attached, true);
  assert.deepEqual(item.request, saved);
  assert.deepEqual(item.execution.request, snapshot.request);
  for (const other of others) executeCase(project, other, 422);
  assert.equal(readiness(project).uat, true);
  assert.ok(hasUatResponse(formalUatCases(project).find(test => test.id === item.id)));
  const lastId = latestUatExecutions(project)[0].item.execution.id;
  resetUatEnvironment(project);
  project.delivery.status = 'draft';
  assert.equal(readiness(project).uatRecordable, false);
  assert.equal(readiness(project).uatRunExportable, true);
  assert.equal(latestUatExecutions(project)[0].item.execution.id, lastId);
});

test('an actually dispatched request without an HTTP response is exportable as a transport outcome', () => {
  const project = readyProject(sales());
  const [item] = project.uat.cases;
  const snapshot = prepareCaseExecution(project, item.id, signing);
  recordCaseExecution(project, item.id, snapshot, { statusCode: null, durationMs: 80, body: '', contentType: '',
    errorMessage: '测试请求已超时。' });
  const { id: executionId, traceId, errorMessage } = item.execution;
  assert.equal(traceId, '');
  assert.equal(errorMessage, '测试请求已超时。');
  assert.equal(latestUatExecutions(project)[0].item.execution.id, executionId);
  for (const other of project.uat.cases.slice(1)) executeCase(project, other);
  assert.equal(readiness(project).executedCases, project.uat.cases.length);
  assert.equal(readiness(project).responseCases, project.uat.cases.length - 1);
  assert.equal(readiness(project).uat, false);
});

test('legacy requests retain their recorded destination and cannot certify sandbox readiness', () => {
  const project = readyProject({ ...sales(), capabilities: ['pay', 'inquiryPayment'] });
  const [item, manual] = project.uat.cases;
  const url = 'https://uat.example.test/alternate';
  for (const old of [item, manual]) {
    old.request.url = url;
    old.request.headers = { 'client-id': signing.clientId, 'X-Legacy': 'old-header' };
    Object.assign(old, { status: 'passed', traceId: 'legacy-trace', notes: 'Legacy observation.' });
  }
  const previous = structuredClone(item.request);
  const manualPrevious = structuredClone(manual.request);
  item.execution = { id: 'legacy-execution', statusCode: 200, body: '{"ok":true}' };
  project.uatEnvironment.endpoints.pay = url;
  migrateProject(project);
  assert.equal(readiness(project).uatReady, false);
  assert.equal(readiness(project).uatRecordable, true);
  assert.deepEqual(item.execution.request, previous);
  assert.deepEqual(latestUatExecutions(project)[0].item.execution.request, previous);
  assert.equal(item.request.url, checkoutSandboxUrl('pay'));
  assert.deepEqual(item.request.headers, { ...draftHeaders, 'Client-Id': signing.clientId });
  assert.equal(manual.status, 'not_run');
  assert.deepEqual(manual.legacyResult.request, manualPrevious);
  assert.equal(manual.legacyResult.status, 'passed');
  assert.equal(readiness(project).uatRunExportable, true);
  assert.equal(readiness(project).uat, false);
});

test('a legacy chain response from another host cannot seed a sandbox step', () => {
  const project = readyProject({ ...sales(), capabilities: ['pay', 'inquiryPayment'], cardBrands: ['VISA'], currencies: ['USD'] });
  const scenario = buildUatChains(project.uat.cases)[0];
  const run = createScenarioRun(project, scenario.id);
  const [pay, inquiry] = run.cases;
  const legacyRequest = { ...pay.request, url: 'https://uat.example.test/pay' };
  pay.execution = { id: 'cross-host-legacy', statusCode: 200, request: legacyRequest, body: '{"paymentId":"OTHER-HOST"}' };
  pay.status = 'passed';
  migrateProject(project);
  assert.equal(summarizeScenarioRun(project, run).active, false);
  assert.equal(summarizeScenarioRun(project, run).canExport, true);
  assert.equal(latestUatExecutions(project, run)[0].item.execution.request.url, legacyRequest.url);
  assert.throws(() => previewCaseChain(project, inquiry.id, { chain: { runId: run.id, scenarioId: scenario.id } }), /历史交付版本/);
});

test('scenario runs preserve independent requests and responses across retries and delivery changes', () => {
  const project = readyProject({ ...base(), authenticationModes: ['2d'], threeDS: 'none',
    capabilities: ['pay', 'refund', 'cancel'], notifications: [], cardBrands: ['VISA'], currencies: ['USD'],
    transactionModes: ['sales'], captureTypes: [], refundTypes: ['full'], cancelTypes: ['full'] });
  const chains = buildUatChains(project.uat.cases);
  const refund = chains.find(chain => chain.kind === 'payment-refund');
  const cancel = chains.find(chain => chain.kind === 'payment-cancel');
  const [payStep, refundStep] = refund.steps;
  const firstRun = createScenarioRun(project, refund.id);
  const alternateRun = createScenarioRun(project, cancel.id);
  const repeatRun = createScenarioRun(project, refund.id);
  const context = run => ({ scenarioId: run.scenario.id, runId: run.id });
  const preview = (run, step) => previewCaseChain(project, step.caseId, { chain: context(run) });
  const prepare = (run, step, { previewRevision, request }, body = request.body, requestOverride) =>
    prepareCaseExecution(project, step.caseId, { ...signing, request: requestOverride, chain: { ...context(run), previewRevision, body } });
  const execute = (run, step, prepared, body) => recordCaseExecution(project, step.caseId, prepare(run, step, prepared),
    { statusCode: body ? 200 : null, durationMs: 15, contentType: 'application/json', truncated: false, redacted: false,
      body: body ? JSON.stringify(body) : '', errorMessage: body ? undefined : '测试请求已超时。' });
  const item = (run, step) => run.cases.find(test => test.id === step.caseId);
  const first = preview(firstRun, payStep);
  const other = preview(alternateRun, payStep);
  assert.notEqual(first.request.body.paymentRequestId, 'UAT-PAY-001');
  assert.notEqual(first.request.body.paymentRequestId, other.request.body.paymentRequestId);
  assert.notEqual(first.request.body.order.referenceOrderId, 'UAT-ORDER-001');
  assert.notEqual(first.request.body.order.referenceOrderId, other.request.body.order.referenceOrderId);
  assert.throws(() => prepare(firstRun, payStep, first, first.request.body, { body: first.request.body }), /仅允许覆盖/);
  assert.throws(() => prepare(firstRun, payStep, first, first.request.body, { headers: { 'X-Scenario': 'override' } }), /仅允许覆盖/);
  const prepared = prepare(firstRun, payStep, first);
  recordCaseExecution(project, payStep.caseId, prepared,
    { statusCode: 422, durationMs: 15, contentType: 'application/json', body: '{"data":{"paymentId":"TEST-ACCEPTED-1"}}' });
  assert.equal(item(firstRun, payStep).execution.request.headers.Signature, '[REDACTED]');
  assert.equal(item(firstRun, payStep).request.headers.Signature, undefined);
  assert.equal(summarizeScenarioRun(project, firstRun).canExport, true);
  assert.equal(summarizeScenarioRun(project, firstRun).responseSteps, 1);
  assert.throws(() => prepare(firstRun, payStep, first), /已有执行记录/);
  const refundPreview = preview(firstRun, refundStep);
  assert.equal(refundPreview.request.body.paymentId, 'TEST-ACCEPTED-1');
  assert.throws(() => prepare(firstRun, refundStep, refundPreview, { ...refundPreview.request.body, paymentId: 123 }), /字符串/);
  assert.equal('paymentRequestId' in refundPreview.request.body, false);
  assert.notEqual(refundPreview.request.body.referenceRefundId, 'UAT-REFERENCE-REFUND-001');
  assert.throws(() => prepare(alternateRun, payStep, other, first.request.body), /新的支付请求号/);
  assert.equal(preview(repeatRun, refundStep).chain.blockers.length, 1);
  execute(firstRun, refundStep, refundPreview, { refundId: 'TEST-REFUNDED-1' });
  const saved = structuredClone(firstRun.cases);
  assert.equal(formalUatCases(project).find(test => test.id === refundStep.caseId).runId, firstRun.id);
  for (const test of project.uat.cases.filter(item => ![payStep.caseId, refundStep.caseId].includes(item.id))) executeCase(project, test);
  assert.equal(readiness(project).uat, true);
  const retry = preview(repeatRun, payStep);
  assert.notEqual(retry.request.body.paymentRequestId, first.request.body.paymentRequestId);
  execute(repeatRun, payStep, retry, null);
  assert.equal(summarizeScenarioRun(project, repeatRun).executedSteps, 1);
  assert.equal(summarizeScenarioRun(project, repeatRun).responseSteps, 0);
  assert.equal(readiness(project).uat, false);
  execute(alternateRun, payStep, other, { paymentId: 'TEST-ACCEPTED-3' });
  assert.equal(project.uat.cases.find(test => test.id === payStep.caseId).execution, undefined);
  assert.deepEqual(firstRun.cases, saved);
  assert.equal(preview(repeatRun, refundStep).chain.blockers.length, 1);
  applyUatReadiness(project, { ...environmentRecord(project), environmentRevision: 'different' });
  assert.equal(summarizeScenarioRun(project, firstRun).active, false);
  assert.equal(summarizeScenarioRun(project, firstRun).canExport, true);
  assert.deepEqual(getScenarioRun(project, firstRun.id).cases, saved);
  assert.throws(() => preview(alternateRun, alternateRun.scenario.steps[1]), /历史交付版本/);
  item(alternateRun, payStep).execution.executedAt = '2099-11-11T00:00:00.000Z';
  item(firstRun, refundStep).execution.executedAt = '2099-11-11T00:00:00.000Z';
  assert.deepEqual(latestUatExecutions(project).map(entry => [entry.item.capability, entry.run?.id]),
    [['pay', alternateRun.id], ['refund', firstRun.id], ['cancel', undefined]]);
  assert.deepEqual(latestUatExecutions(project, firstRun).map(entry => entry.item.execution.id), saved.map(item => item.execution.id));
});

test('formal evidence accepts a declared checkout currency and excludes other currencies', () => {
  const project = readyProject({ ...sales(), capabilities: ['pay', 'refund'], refundTypes: ['full'], cardBrands: ['VISA'], currencies: ['USD', 'BRL'] });
  const chain = buildUatChains(project.uat.cases)[0];
  const run = createScenarioRun(project, chain.id);
  const [pay, refund] = run.cases;
  const chainContext = { scenarioId: chain.id, runId: run.id };
  const execute = (item, body, response) => {
    const { previewRevision } = previewCaseChain(project, item.id, { chain: chainContext });
    const snapshot = prepareCaseExecution(project, item.id, { ...signing, chain: { ...chainContext, previewRevision, body } });
    recordCaseExecution(project, item.id, snapshot, { statusCode: 200, durationMs: 10, contentType: 'application/json', body: JSON.stringify(response) });
  };
  const payment = previewCaseChain(project, pay.id, { chain: chainContext }).request.body;
  execute(pay, applyCardRegion(payment, 'BR'), { paymentId: 'TEST-BR-PAY' });
  const refundBody = previewCaseChain(project, refund.id, { chain: chainContext }).request.body;
  execute(refund, { ...refundBody, refundAmount: { ...refundBody.refundAmount, currency: 'BRL' } }, { refundId: 'TEST-BR-REFUND' });
  assert.equal(summarizeScenarioRun(project, run).canExport, true);
  assert.equal(summarizeScenarioRun(project, run).responseSteps, 2);
  assert.equal(formalUatCases(project).find(item => item.id === pay.id).execution.id, pay.execution.id);
  assert.equal(formalUatCases(project).find(item => item.id === refund.id).execution.id, refund.execution.id);
  assert.equal(readiness(project).uat, true);
  const direct = project.uat.cases.find(item => item.id === pay.id);
  updateCaseRequest(project, direct.id, { body: applyCardRegion(direct.request.body, 'KR') });
  executeCase(project, direct);
  assert.equal(formalUatCases(project).find(item => item.id === pay.id).execution.id, pay.execution.id);
  assert.notEqual(formalUatCases(project).find(item => item.id === pay.id).execution.id, direct.execution.id);
  assert.equal(readiness(project).uatRunExportable, true);
});

test('capture runs start with manual authorization and isolate linked capture request IDs', () => {
  const project = readyProject(base());
  const scenario = buildUatChains(project.uat.cases).find(item => item.kind === 'payment-capture-refund');
  const first = createScenarioRun(project, scenario.id);
  const second = createScenarioRun(project, scenario.id);
  const chain = run => ({ scenarioId: scenario.id, runId: run.id });
  const preview = (run, item) => previewCaseChain(project, item.id, { chain: chain(run) });
  const prepare = (run, item, body) => prepareCaseExecution(project, item.id, { ...signing, chain: {
    ...chain(run), previewRevision: preview(run, item).previewRevision, ...(body ? { body } : {}),
  } });
  const execute = (run, item, response, body) => recordCaseExecution(project, item.id, prepare(run, item, body), {
    statusCode: 200, durationMs: 10, body: JSON.stringify(response), contentType: 'application/json',
  });
  const [pay, capture, refund, inquiry] = first.cases;
  const [anotherPay, anotherCapture] = second.cases;
  assert.deepEqual(first.cases.map(item => item.capability), ['pay', 'capture', 'refund', 'inquiryRefund']);
  assert.equal(preview(first, pay).request.body.paymentFactor.captureMode, 'MANUAL');
  assert.equal(project.uat.cases[0].request.body.paymentFactor.captureMode, undefined);
  assert.throws(() => prepare(first, capture), /前序请求/);
  execute(first, pay, { paymentId: 'AUTH-001' });
  execute(second, anotherPay, { paymentId: 'AUTH-002' });
  const firstCapture = preview(first, capture).request.body;
  const secondCapture = preview(second, anotherCapture).request.body;
  assert.equal(firstCapture.paymentId, 'AUTH-001');
  assert.equal(secondCapture.paymentId, 'AUTH-002');
  assert.notEqual(firstCapture.captureRequestId, 'UAT-CAPTURE-001');
  assert.notEqual(firstCapture.captureRequestId, secondCapture.captureRequestId);
  assert.throws(() => prepare(first, refund), /前序请求/);
  execute(first, capture, { captureId: 'CAPTURED-001' }, { ...firstCapture, paymentId: 'CAPTURE-OVERRIDE' });
  assert.equal(preview(first, refund).request.body.paymentId, 'CAPTURE-OVERRIDE');
  assert.throws(() => prepare(second, anotherCapture, { ...secondCapture, captureRequestId: firstCapture.captureRequestId }), /请款请求号已用于/);
  execute(first, refund, { refundId: 'REFUND-001' });
  assert.equal(preview(first, inquiry).request.body.refundRequestId, refund.execution.request.body.refundRequestId);
  assert.equal(latestUatExecutions(project, first).find(entry => entry.item.capability === 'capture').item.execution.id, capture.execution.id);
});

test('legacy scenario executions migrate once and retain orphaned descendant evidence', () => {
  const project = readyProject({ ...sales(), capabilities: ['pay', 'inquiryPayment'], cardBrands: ['VISA'], currencies: ['USD'] });
  const scenario = buildUatChains(project.uat.cases)[0];
  const [payment, inquiry] = scenario.steps.map(step => project.uat.cases.find(item => item.id === step.caseId));
  const executedAt = '2026-11-03T00:00:00Z';
  const execution = (item, id, stepIndex, dependencies) => ({ id, body: '{"ok":true}', statusCode: 200, request: structuredClone(item.request),
    executedAt, chain: { scenarioId: scenario.id, title: scenario.title, stepIndex, dependencies } });
  Object.assign(payment, { execution: execution(payment, 'new-payment', 0, []), status: 'passed', executedAt });
  Object.assign(inquiry, { execution: execution(inquiry, 'prior-query', 1, [{ caseId: payment.id, executionId: 'overwritten-payment' }]),
    status: 'failed', notes: 'Prior chain verdict', evidenceFileId: 'old-evidence', executedAt });
  project.delivery.files.push({ id: 'old-evidence', kind: 'uatEvidence', caseId: inquiry.id, executionId: 'prior-query',
    uatFingerprint: uatEvidenceFingerprint(project) });
  delete project.uat.runs;
  migrateProject(project);
  assert.equal(project.uat.runs.length, 2);
  assert.equal(inquiry.execution, undefined);
  const run = project.uat.runs.find(candidate => candidate.cases.some(item => item.execution?.id === 'prior-query'));
  assert.equal(run.cases.find(item => item.id === inquiry.id).notes, 'Prior chain verdict');
  assert.equal(project.delivery.files.at(-1).runId, run.id);
  assert.equal(summarizeScenarioRun(project, run).active, false);
  assert.equal(summarizeScenarioRun(project, run).canExport, true);
  migrateProject(project);
  assert.equal(project.uat.runs.length, 2);
});

test('checkout migration retains earlier results, case fixtures and read-only runs outside the active policy', () => {
  const project = readyProject({ ...sales(), capabilities: ['pay', 'cancel'], cancelTypes: ['full'] });
  const payment = project.uat.cases.find(item => item.capability === 'pay');
  const cancel = buildUatChains(project.uat.cases).find(chain => chain.kind === 'payment-cancel');
  const historicalRun = createScenarioRun(project, cancel.id);
  const capture = { ...structuredClone(payment), id: 'capture-legacy-success', capability: 'capture', checkoutApi: undefined,
    status: 'passed', notes: 'Historical capture observation', execution: { id: 'legacy-capture-run', body: '{"captureId":"SYNTHETIC-1"}' } };
  const captureFixture = { method: 'POST', body: { captureId: 'SYNTHETIC-FIXTURE' } };
  historicalRun.cases.push(structuredClone(capture));
  project.uat.cases.push(capture);
  const previous = project.uatEnvironment;
  previous.endpoints.capture = 'https://uat.example.test/capture';
  previous.caseFixtures[capture.id] = captureFixture;
  previous.fingerprint = environmentDigest(previous);
  historicalRun.uatEvidenceRevision = previous.fingerprint;
  executeCase(project, payment);
  const previousExecutionId = payment.execution.id;
  const evidenceRevision = uatEvidenceFingerprint(project);
  migrateProject(project);
  assert.equal(project.uat.cases.includes(capture), false);
  assert.deepEqual(project.uat.retiredCases, [capture]);
  assert.equal(readiness(project).uatReady, true);
  assert.equal(summarizeScenarioRun(project, historicalRun).active, false);
  assert.equal(summarizeScenarioRun(project, historicalRun).canExport, true);
  assert.throws(() => prepareCaseExecution(project, capture.id, {}), /未找到该 UAT 用例/);
  const record = environmentRecord(project);
  applyUatReadiness(project, { ...record, endpoints: { ...record.endpoints, capture: previous.endpoints.capture },
    caseFixtures: { ...record.caseFixtures, [capture.id]: captureFixture } });
  assert.equal(uatEvidenceFingerprint(project), evidenceRevision);
  assert.equal(project.uat.cases.find(item => item.id === payment.id).execution.id, previousExecutionId);
  assert.deepEqual(historicalRun.cases.at(-1), capture);
  resetUatEnvironment(project);
  assert.deepEqual(project.uat.retiredCases, [capture]);
});

test('compact migration refreshes untouched examples while retaining edits, fixtures and old runs', () => {
  const project = readyProject(base());
  const chain = buildUatChains(project.uat.cases).find(item => item.kind === 'payment-query');
  const activeRun = createScenarioRun(project, chain.id);
  const [untouched, edited, confirmed, executed, recorded] = project.uat.cases;
  const oldMetadata = untouched.request.body.paymentMethod.paymentMethodMetaData;
  Object.assign(oldMetadata, { cardNo: '[REDACTED]', cvv: '[REDACTED]' });
  untouched.request.body.paymentFactor.isAuthorization = false;
  untouched.requestExample = structuredClone(untouched.request);
  untouched.title = '支付成功（VISA / USD / 2D）';
  edited.request.body.paymentRequestId = 'USER-EDITED';
  confirmed.contractStatus = 'confirmed';
  confirmed.request.body = { fixture: 'APPROVED-REFUND' };
  confirmed.requestExample = structuredClone(confirmed.request);
  executed.execution = { id: 'HISTORICAL-SINGLE', statusCode: 422, body: '{"ok":false}', request: structuredClone(executed.request) };
  recorded.notes = 'Earlier manual observation';

  const dropped = createCases({ ...base(), currencies: ['USD'] }).find(item => item.capability === 'pay');
  dropped.execution = { id: 'RETIRED-CHECKOUT', executedAt: '2026-11-08T00:00:00.000Z', statusCode: 200,
    body: '{"paymentId":"OLD-VARIANT"}', request: structuredClone(dropped.request) };
  project.uat.cases.push(dropped);
  const retiredRun = structuredClone(activeRun);
  retiredRun.id = 'legacy-variant-run';
  retiredRun.cases[0] = structuredClone(dropped);
  retiredRun.scenario.steps[0].caseId = dropped.id;
  project.uat.runs.push(retiredRun);

  const prior = structuredClone({ editedBody: edited.request.body, confirmedRequest: confirmed.request,
    execution: executed.execution, activeRun, retiredRun });
  const retainedIds = project.uat.cases.slice(0, -1).map(item => item.id);
  project.uat.exportedAt = '2026-11-08T00:00:00.000Z';
  project.uat.exportSha256 = 'a'.repeat(64);
  project.review = { status: 'approved', reviewer: 'Synthetic Antom reviewer', record: 'OLD-REVIEW' };
  const oldReview = structuredClone(project.review);
  migrateProject(project);

  assert.deepEqual(project.uat.cases.map(item => item.id), retainedIds);
  assert.equal(untouched.title, '支付');
  assert.equal(untouched.request.body.paymentMethod.paymentMethodMetaData.cardNo, '');
  assert.equal(untouched.request.body.paymentMethod.paymentMethodMetaData.cvv, '');
  assert.equal(untouched.request.body.paymentFactor.isAuthorization, true);
  assert.deepEqual(untouched.request, untouched.requestExample);
  assert.deepEqual(edited.request.body, prior.editedBody);
  assert.deepEqual(confirmed.request, prior.confirmedRequest);
  assert.deepEqual(executed.execution, prior.execution);
  assert.equal(recorded.notes, 'Earlier manual observation');
  assert.deepEqual(project.uat.retiredCases, [dropped]);
  assert.deepEqual(activeRun, prior.activeRun);
  assert.deepEqual(retiredRun, prior.retiredRun);
  assert.equal(summarizeScenarioRun(project, activeRun).active, true);
  assert.equal(summarizeScenarioRun(project, retiredRun).active, false);
  assert.equal(latestUatExecutions(project)[0].item.execution.id, dropped.execution.id);
  assert.equal(project.uat.exportedAt, '2026-11-08T00:00:00.000Z');
  assert.equal(project.uat.exportSha256, 'a'.repeat(64));
  assert.deepEqual(project.review, oldReview);
  assert.equal(readiness(project).review, false);

  const migrated = structuredClone(project.uat);
  migrateProject(project);
  assert.deepEqual(project.uat, migrated);
});

test('internal readiness binds current scope and JAR and needs every active pending contract', () => {
  const project = suppliedProject({ ...base(), dispute: { supported: true, capabilities: [] }, disputeNotifications: ['occurred'], cancelTypes: ['partial'] });
  submitDelivery(project);
  const record = environmentRecord(project);
  assert.throws(() => applyUatReadiness(project, { ...record, artifactSha256: 'f'.repeat(64) }), /JAR 不匹配/);
  assert.throws(() => applyUatReadiness(project, { ...record, scopeFingerprint: 'f'.repeat(64) }), /场景不匹配/);
  assert.throws(() => applyUatReadiness(project, { ...record, caseFixtures: {} }), /请求契约/);
  const first = Object.keys(record.caseFixtures)[0];
  assert.throws(() => applyUatReadiness(project, { ...record, caseFixtures: { ...record.caseFixtures, [first]: { body: {} } } }), /完整/);
  assert.throws(() => applyUatReadiness(project, { ...record, caseFixtures: { ...record.caseFixtures, [first]: { body: { field: '<unconfirmed>' } } } }), /占位/);
  assert.throws(() => applyUatReadiness(project, { ...record, caseFixtures: { ...record.caseFixtures, [first]: { body: { reference: 'confirmed' }, headers: { Authorization: 'no' } } } }), /完整/);
  applyUatReadiness(project, record);
  assert.equal(readiness(project).uatReady, true);
  assert.ok(project.uat.cases.every(item => item.contractStatus !== 'pending' && item.request.url === checkoutSandboxUrl(item.capability)));
  assert.ok(project.uat.cases.filter(item => item.scenario.installmentTerm || item.capability === 'cancel' && item.scenario.amountType === 'partial').every(item => item.contractStatus === 'confirmed'));
});

test('readiness accepts only the fixed sandbox endpoints and POST fixtures', () => {
  const project = suppliedProject(sales());
  submitDelivery(project);
  const record = environmentRecord(project);
  for (const invalid of ['javascript:alert(1)', 'https://u:p@uat.example.test/', 'http://127.0.0.1:8080/pay',
    `${CHECKOUT_SANDBOX_ORIGIN}/ams/api/v1/payments/pay`, `${checkoutSandboxUrl('pay')}?token=sensitive`]) {
    assert.throws(() => applyUatReadiness(project, { ...record, endpoints: { ...record.endpoints, pay: invalid } }), /固定线上沙箱/);
  }
  assert.throws(() => applyUatReadiness(project, { ...record, endpoints: {} }), /固定线上沙箱/);
  assert.throws(() => applyUatReadiness(project, { ...record, baseUrl: 'https://uat.example.test' }), /固定线上沙箱/);
  const [item] = project.uat.cases;
  assert.throws(() => applyUatReadiness(project, { ...record, caseFixtures: { [item.id]: { method: 'GET', body: { ref: 'TEST' } } } }), /POST/);
  applyUatReadiness(project, record);
  assert.equal(project.uatEnvironment.endpoints.pay, checkoutSandboxUrl('pay'));
});

test('previous ready manifests can infer the fixed capture endpoint without discarding execution evidence', () => {
  const project = readyProject(base());
  const record = environmentRecord(project);
  delete record.endpoints.capture;
  delete project.uatEnvironment.endpoints.capture;
  project.uatEnvironment.fingerprint = environmentDigest(project.uatEnvironment);
  project.uat.cases = project.uat.cases.filter(item => item.capability !== 'capture');
  executeCase(project);
  const previousExecution = project.uat.cases[0].execution.id;
  const previousRevision = uatEvidenceFingerprint(project);
  migrateProject(project);
  const capture = project.uat.cases.find(item => item.capability === 'capture');
  assert.equal(capture.request.url, checkoutSandboxUrl('capture'));
  assert.equal(readiness(project).uatReady, true);
  assert.throws(() => applyUatReadiness(project, { ...record, endpoints: { ...record.endpoints, capture: 'https://example.test/capture' } }), /请款请求地址/);
  assert.throws(() => applyUatReadiness(project, { ...record, endpoints: { ...record.endpoints, refund: 'https://example.test/refund' } }), /退款请求地址/);
  applyUatReadiness(project, record);
  assert.equal(uatEvidenceFingerprint(project), previousRevision);
  assert.equal(project.uat.cases[0].execution.id, previousExecution);
  const outsideScope = prepareCaseExecution(project, capture.id, { ...signing,
    request: { body: { ...capture.request.body, captureAmount: { currency: 'JPY', value: '100' } } },
  });
  recordCaseExecution(project, capture.id, outsideScope, { statusCode: 200, durationMs: 10, body: '{}', contentType: 'application/json' });
  assert.equal(formalUatCases(project).find(item => item.id === capture.id).execution, undefined);
  executeCase(project, capture);
  assert.equal(formalUatCases(project).find(item => item.id === capture.id).execution.id, capture.execution.id);
});

test('same environment import preserves evidence and exports; changed fixture or revision clears them', () => {
  const project = readyProject({ ...base(), cancelTypes: ['partial'] });
  const record = environmentRecord(project);
  executeCase(project);
  project.uat.exportedAt = '2026-11-03T00:00:00Z';
  project.review.status = 'approved';
  const before = structuredClone(project.uat);
  applyUatReadiness(project, { ...record, readyAt: '2026-11-03T01:00:00Z' });
  assert.deepEqual(project.uat, before);
  assert.equal(project.review.status, 'approved');
  assert.equal(project.uatEnvironment.readyAt, '2026-11-03T01:00:00Z');
  applyUatReadiness(project, record);
  assert.equal(project.uatEnvironment.readyAt, '2026-11-03T01:00:00Z');
  assert.deepEqual(project.uat, before);
  for (const changed of [
    { ...record, caseFixtures: Object.fromEntries(Object.entries(record.caseFixtures).map(([id, value]) => [id, { body: { ...value.body, contractVersion: 'v2' } }])) },
    { ...record, environmentRevision: 'environment-v2' },
  ]) {
    executeCase(project);
    project.uat.exportedAt = '2026-11-03T00:00:00Z';
    project.review.status = 'approved';
    applyUatReadiness(project, changed);
    assert.ok(project.uat.cases.every(item => !item.execution));
    assert.equal(project.uat.exportedAt, null);
    assert.equal(project.review.status, 'pending');
  }
});

test('changed scope or replacement adapter revokes UAT readiness and evidence updates', () => {
  for (const change of [project => project.scope.currencies.push('JPY'), project => project.delivery.files.push({ id: 'replacement', kind: 'adapter', sha256: 'f'.repeat(64) })]) {
    const project = readyProject();
    change(project);
    assert.equal(readiness(project).uatReady, false);
    assert.throws(() => executeCase(project), /开发交付/);
  }
});

test('legacy manual conclusions and attachments do not satisfy response coverage', () => {
  const project = readyProject(sales());
  for (const item of project.uat.cases) Object.assign(item, { status: 'passed', traceId: 'manual-trace',
    notes: 'Offline observation.', actualResponse: 'Manual response.', evidenceFileId: 'prior-attachment' });
  assert.equal(readiness(project).uat, false);
  assert.equal(readiness(project).uatRunExportable, false);
  assert.equal(readiness(project).executedCases, 0);
  assert.ok(formalUatCases(project).every(item => !item.execution && !item.traceId && !item.evidenceFileId));
  assert.ok(project.uat.cases.every(item => item.status === 'passed' && item.traceId === 'manual-trace'));
});

test('review follows all HTTP responses and a current export; subsequent execution revokes approval', () => {
  const project = readyProject(sales());
  assert.throws(() => recordReview(project, { status: 'approved', reviewer: 'R', record: 'REVIEW-001' }), /全部 UAT/);
  for (const item of project.uat.cases) executeCase(project, item, 422);
  assert.equal(readiness(project).uatRunExportable, true);
  assert.equal(readiness(project).responseCases, project.uat.cases.length);
  assert.equal(readiness(project).uat, true);
  assert.throws(() => recordReview(project, { status: 'approved', reviewer: 'R', record: 'REVIEW-001' }), /导出/);
  project.uat.exportedAt = new Date().toISOString();
  recordReview(project, { status: 'approved', reviewer: 'Internal reviewer', record: 'REVIEW-001', notes: 'Recorded confirmation.' });
  assert.equal(readiness(project).review, true);
  executeCase(project);
  assert.equal(project.uat.exportedAt, null);
  assert.equal(project.review.status, 'pending');
});

test('legacy migration preserves material and scope metadata but invalidates deployment, UAT and review', () => {
  const project = suppliedProject();
  delete project.schemaVersion;
  project.deployment = { status: 'recorded', ticket: 'OLD-RECORD', artifactSha256: '0'.repeat(64) };
  project.uat = { cases: [{ id: 'old', status: 'passed' }], exportedAt: 'old', exportSha256: 'old' };
  project.review.status = 'approved';
  project.history.push({ message: 'Legacy history' });
  const files = structuredClone(project.delivery.files);
  migrateProject(project);
  assert.equal(project.scope.institutionCode, 'Test_Bank');
  assert.deepEqual(project.delivery.files, files);
  assert.equal(project.history[0].message, 'Legacy history');
  assert.deepEqual(project.scope.currencies, []);
  assert.deepEqual(project.scope.cardBrands, []);
  assert.equal(project.scope.installments.supported, null);
  assert.equal('deployment' in project, false);
  assert.equal(project.uatEnvironment.status, 'waiting');
  assert.deepEqual(project.uat.cases, []);
  assert.equal(project.review.status, 'pending');
  assert.equal(readiness(project).scope, false);
  const migrated = structuredClone(project);
  migrateProject(project);
  assert.deepEqual(project, migrated);
});

test('raw secrets and full card data are rejected without echoing their contents', () => {
  assert.throws(() => assertSafeContent({ notes: '-----BEGIN PRIVATE KEY-----\nsynthetic\n-----END PRIVATE KEY-----' }), /密钥原文/);
  assert.throws(() => assertSafeContent({ privateKey: 'synthetic-material' }), /密钥原文/);
  assert.throws(() => assertSafeContent({ actualResponse: '{"clientSecret":"synthetic-only"}' }), /密钥原文/);
  assert.throws(() => assertSafeContent({ actualResponse: '{"cardNo":"4111111111111111"}' }), /卡号/);
  assert.throws(() => assertSafeContent({ cvv: '123' }), /安全码/);
  assert.throws(() => assertSafeContent({ cardNo: 4111111111111111 }), /卡号/);
  assert.doesNotThrow(() => assertSafeContent({ id: 'KEY-001', handoffReference: 'SECURE-001', notes: 'Record only the private key handoff reference.' }));
});

test('SDK 1.5.5 scopes select the five actual optional methods without payment dependencies', () => {
  const { scope, spec } = validateScope(extensions());
  assert.equal(spec.sdkVersion, '1.5.5');
  assert.deepEqual(spec.spi, ['consult', 'applyToken', 'revoke', 'notifyVaulting', 'notifyDispute']);
  assert.deepEqual(uatMethods(scope), []);
  assert.equal(spec.spi.includes('pay'), false);
  assert.equal(spec.spi.includes('notifyPayment'), false);
  assert.equal(spec.spi.filter(method => method === 'notifyDispute').length, 1);
  assert.deepEqual(scope.authenticationModes, []);
  assert.deepEqual(scope.transactionModes, []);
  for (const key of ['vaulting', 'dispute', 'disputeNotifications']) assert.equal(key in spec, false);
  const nonCard = validateScope({ ...extensions(), paymentType: 'non-card', cardBrands: [] });
  assert.deepEqual(nonCard.spec.spi, spec.spi);
  assert.deepEqual(createCases(nonCard.scope), []);
  const { vaulting, dispute, ...legacyInput } = sales();
  assert.equal(validateScope(legacyInput).scope.vaulting.supported, false);
  assert.equal(validateScope(legacyInput).scope.dispute.supported, false);
});

test('APM asset binding and card authorization have separate generation and scope change rules', () => {
  const apm = extensions();
  const legacyCard = {...sales(), vaulting:structuredClone(apm.vaulting)};
  assert.throws(() => validateScope(legacyCard), /authorize/);
  const corrected = editableScope(legacyCard);
  assert.equal(legacyCard.vaulting.supported,true);
  assert.equal(corrected.vaulting.supported,false);
  assert.deepEqual(validateScope(corrected).spec.spi,['pay','authorize']);
  assert.equal(scopeImpact(legacyCard,corrected),'engineering');
  assert.deepEqual(validateScope({...corrected,capabilities:['authorize']}).spec.spi,['authorize']);
  const legacyWallet = {...apm, nonCardCheckoutApi:'wallet'};
  assert.deepEqual(validateScope(legacyWallet), validateScope(apm));
  assert.deepEqual(validateScope(editableScope(legacyWallet)).spec.spi,validateScope(apm).spec.spi);
  assert.equal(scopeImpact(legacyWallet,editableScope(legacyWallet)),'display');
  const wallet = {...noncard(), nonCardCheckoutApi:'wallet'};
  assert.equal(scopeImpact(noncard(),wallet),'display');
  assert.equal(scopeImpact({...apm,capabilities:['pay']},wallet),'engineering');
});

test('SDK 1.5.5 payment entry methods keep the checkout payment case unified', () => {
  const separate = validateScope({ ...sales(), capabilities: ['initPayment'], authenticationModes: ['3d'], threeDS: 'two' });
  assert.deepEqual(separate.spec.spi, ['initPayment']);
  assert.deepEqual(uatMethods(separate.scope), ['pay']);
  assert.deepEqual(createCases(separate.scope).map(item => item.capability), ['pay']);
  const direct = validateScope({ ...sales(), capabilities: ['authorize'] });
  assert.deepEqual(direct.spec.spi, ['authorize']);
  assert.deepEqual(uatMethods(direct.scope), ['pay']);
  const staged = validateScope({ ...sales(), capabilities: ['initPayment','authenticateAuthorize'], authenticationModes: ['3d'], threeDS: 'two' });
  assert.deepEqual(staged.spec.spi, ['initPayment','authenticateAuthorize']);
  assert.deepEqual(validateScope(noncard()).spec.spi.filter(id=>id==='pay'), ['pay']);
  const historical = suppliedProject({...sales(), capabilities:['pay'], authenticationModes:['3d'], threeDS:'two'});
  historical.spec.spi.push('authenticateAuthorize');
  const mapping = { interfaces: { pay: { confirmed:true } } };
  historical.interfaceMapping = structuredClone(mapping);
  migrateProject(historical);
  assert.deepEqual(historical.scope.capabilities,['pay','authenticateAuthorize']);
  assert.deepEqual(historical.interfaceMapping,mapping);
  const revised = editableScope(historical.scope);
  assert.deepEqual(validateScope({...revised,capabilities:['pay']}).spec.spi,['pay']);
  assert.deepEqual(validateScope({...revised,capabilities:['authenticateAuthorize']}).spec.spi,['authenticateAuthorize']);
  const together = validateScope({ ...base(), capabilities: ['pay', 'initPayment', 'capture'] });
  assert.deepEqual(together.spec.spi, ['pay', 'initPayment', 'capture', 'notifyPayment', 'notifyRefund']);
  assert.equal(createCases(together.scope).filter(item => item.capability === 'pay').length, 1);
  assert.deepEqual(validateScope({ ...noncard(), capabilities: ['authorize'] }).spec.spi, ['authorize']);
  assert.deepEqual(validateScope({ ...sales(), capabilities: ['authorize'], authenticationModes: ['3d'], threeDS: 'two' }).spec.spi, ['authorize']);
  for (const method of ['acceptDispute', 'supplyDefenseDocument', 'downloadDisputeEvidence']) {
    assert.throws(() => validateScope({ ...extensions(), dispute: { supported: true, capabilities: [method] } }), DomainError);
  }
});

test('SDK migration removes obsolete choices and preserves historical materials and execution evidence once', () => {
  const project = readyProject();
  executeCase(project);
  const priorExecution = structuredClone(project.uat.cases[0].execution);
  const priorFiles = structuredClone(project.delivery.files);
  project.generation.files = [{ name: 'prior-scaffold.zip', kind: 'source' }];
  project.scope.dispute = { supported: true, capabilities: ['acceptDispute', 'supplyDefenseDocument', 'downloadDisputeEvidence'] };
  project.scope.disputeNotifications = ['occurred'];
  project.spec.sdkVersion = '1.5.3'; project.generation.sdkVersion = '1.5.3';
  project.review = { status: 'approved', reviewer: 'Synthetic review', record: 'REVIEW-001' };
  migrateProject(project);
  assert.equal(project.spec.sdkVersion, '1.5.5');
  assert.deepEqual(project.scope.dispute.capabilities, []);
  assert.equal(project.scope.dispute.supported, true);
  assert.ok(project.spec.spi.includes('notifyDispute'));
  assert.equal(project.generation.status, 'idle');
  assert.equal(project.generation.files[0].name, 'prior-scaffold.zip');
  assert.deepEqual(project.delivery.files, priorFiles);
  assert.equal(project.delivery.status, 'draft');
  assert.equal(project.uatEnvironment.status, 'waiting');
  assert.equal(project.review.status, 'pending');
  assert.equal(project.sdkHistory[0].sdkVersion, '1.5.3');
  assert.equal(project.sdkHistory[0].review.record, 'REVIEW-001');
  assert.deepEqual(project.sdkHistory[0].scope.dispute.capabilities, ['acceptDispute', 'supplyDefenseDocument', 'downloadDisputeEvidence']);
  assert.deepEqual(project.uat.archivedExecutions[0].execution, priorExecution);
  assert.ok(project.uat.cases.every(item => !item.execution));
  const migrated = structuredClone(project);
  migrateProject(project);
  assert.deepEqual(project, migrated);
  const removedOnly = suppliedProject(extensions());
  removedOnly.scope.dispute = { supported: true, capabilities: ['acceptDispute'] };
  removedOnly.scope.disputeNotifications = [];
  migrateProject(removedOnly);
  assert.equal(removedOnly.scope.dispute.supported, null);
  assert.deepEqual(removedOnly.scope.dispute.capabilities, []);
  assert.equal(removedOnly.spec, undefined);
});

test('the SDK marker cannot hide a stale spec, generation or generated SDK hash', () => {
  for (const mismatch of ['spec','generation','hash']) {
    const project = readyProject();
    project.contractSdkVersion = project.spec.sdkVersion;
    project.contractSdkSha256 = SDK_SHA256;
    if (mismatch === 'spec') project.spec.sdkVersion = '1.5.3';
    if (mismatch === 'generation') project.generation.sdkVersion = '1.5.3';
    if (mismatch === 'hash') project.generation.sdkSha256 = 'a'.repeat(64);
    const earlier = structuredClone(project.generation);
    assert.equal(readiness(project).generation, false);
    migrateProject(project);
    assert.equal(project.spec.sdkVersion, project.contractSdkVersion);
    assert.equal(project.generation.status, 'idle');
    assert.deepEqual(project.sdkHistory[0].generation, earlier);
    assert.equal(project.sdkHistory[0].sdkSha256, earlier.sdkSha256);
    assert.equal(project.delivery.status, 'draft');
    const after = structuredClone(project);
    migrateProject(project);
    assert.deepEqual(project, after);
  }
});

test('same-version SDK replacement invalidates prior generation once and preserves its evidence', () => {
  const project = readyProject();
  executeCase(project);
  const priorExecution = structuredClone(project.uat.cases[0].execution);
  const priorFiles = structuredClone(project.delivery.files);
  const priorHash = '6876e22a12a7f97e72280aaad83f688e4e8087fdd2b87b3cb13f0924bec5a550';
  project.contractSdkVersion = project.generation.sdkVersion;
  project.contractSdkSha256 = priorHash;
  project.generation.sdkSha256 = priorHash;
  assert.equal(readiness(project).generation, false);
  migrateProject(project);
  assert.equal(project.contractSdkVersion, '1.5.5');
  assert.equal(project.contractSdkSha256, SDK_SHA256);
  assert.equal(project.sdkHistory[0].sdkVersion, '1.5.5');
  assert.equal(project.sdkHistory[0].sdkSha256, priorHash);
  assert.equal(project.generation.status, 'idle');
  assert.deepEqual(project.delivery.files, priorFiles);
  assert.deepEqual(project.uat.archivedExecutions[0].execution, priorExecution);
  assert.equal(project.uatEnvironment.status, 'waiting');
  const migrated = structuredClone(project);
  migrateProject(project);
  assert.deepEqual(project, migrated);
  project.generation.status = 'ready';
  assert.equal(readiness(project).generation, false);
  project.generation.sdkSha256 = SDK_SHA256;
  assert.equal(readiness(project).generation, true);
});

test('SDK migration archives legacy manual evidence without counting it as current verification', () => {
  const project = suppliedProject();
  project.generation.sdkSha256 = 'a'.repeat(64);
  project.uat.cases = createCases(project.scope);
  const item = project.uat.cases[0];
  Object.assign(item, { status: 'passed', traceId: 'SYNTHETIC-LEGACY-TRACE',
    actualResponse: '{"syntheticLegacyResult":true}', executedAt: '2026-11-17T00:00:00Z' });
  migrateProject(project);
  const archived = project.sdkHistory[0].uat.cases.find(value => value.id === item.id);
  assert.equal(archived.traceId, 'SYNTHETIC-LEGACY-TRACE');
  assert.equal(archived.actualResponse, '{"syntheticLegacyResult":true}');
  assert.equal(archived.status, 'passed');
  assert.equal(archived.executedAt, '2026-11-17T00:00:00Z');
  assert.equal(item.traceId, '');
  assert.equal(item.status, 'not_run');
  assert.equal(readiness(project).uatReady, false);
});

test('generation without an SDK fingerprint requires regeneration, while current fingerprints remain ready', () => {
  const legacy = suppliedProject();
  delete legacy.generation.sdkSha256;
  migrateProject(legacy);
  assert.equal(legacy.generation.status, 'idle');
  assert.equal(legacy.sdkHistory.length, 1);
  const current = suppliedProject();
  migrateProject(current);
  assert.equal(current.generation.status, 'ready');
  assert.equal(readiness(current).generation, true);
  assert.equal(current.sdkHistory, undefined);
});

test('saving a current scope without generating an artifact does not create a spurious SDK migration', () => {
  const project = createProject();
  const { scope, spec } = validateScope(sales());
  project.scope = scope; project.spec = spec; project.revision = 1;
  const saved = structuredClone(project);
  migrateProject(project);
  assert.equal(project.revision, saved.revision);
  assert.deepEqual(project.generation, saved.generation);
  assert.deepEqual(project.spec, saved.spec);
  assert.equal(project.sdkHistory, undefined);
});

test('support choices are explicit, clear disabled methods and never auto-enable a different family', () => {
  for (const key of ['vaulting', 'dispute']) assert.throws(() => validateScope({ ...sales(), [key]: { supported: null, capabilities: [] } }), /是否支持/);
  assert.throws(() => validateScope({ ...noncard(), vaulting: { supported: true, capabilities: [], notifications: [] } }), /机构资产绑定能力或通知/);
  assert.throws(() => validateScope({ ...sales(), dispute: { supported: true, capabilities: [] } }), /拒付通知/);
  assert.throws(() => validateScope({ ...noncard(), vaulting: { supported: true, capabilities: ['acceptDispute'], notifications: [] } }), /机构资产绑定能力/);
  assert.throws(() => validateScope({ ...sales(), dispute: undefined, disputeNotifications: ['occurred'] }), /确认是否支持拒付/);
  const disabled = validateScope({ ...sales(), vaulting: { ...extensions().vaulting, supported: false },
    dispute: { ...extensions().dispute, supported: false }, disputeNotifications: ['occurred', 'decision'] });
  assert.deepEqual(disabled.scope.vaulting, { supported: false, capabilities: [], notifications: [] });
  assert.deepEqual(disabled.scope.dispute, { supported: false, capabilities: [] });
  assert.deepEqual(disabled.scope.disputeNotifications, []);
  assert.deepEqual(disabled.spec.spi, ['pay']);
  assert.ok(createCases(disabled.scope).every(item => item.capability === 'pay'));
  for (const method of ['consult', 'applyToken', 'revoke']) {
    const only = validateScope({ ...extensions(), vaulting: { supported: true, capabilities: [method], notifications: [] },
      dispute: { supported: false, capabilities: [] }, disputeNotifications: [] });
    assert.deepEqual(only.spec.spi, [method]);
    assert.deepEqual(createCases(only.scope), []);
  }
});

test('adapter extensions require a matching SDK generation and leave checkout readiness unavailable', () => {
  const project = suppliedProject(extensions());
  project.generation.sdkVersion = '1.5.2';
  assert.equal(readiness(project).generation, false);
  assert.equal(deliveryReadiness(project).ready, false);
  assert.throws(() => submitDelivery(project), /补齐交付/);
  project.generation.sdkVersion = '1.5.5';
  project.generation.methods = ['consult'];
  assert.equal(readiness(project).generation, false);
  project.generation.methods = selectedMethods(project.scope);
  assert.equal(readiness(project).generation, true);
  submitDelivery(project);
  const record = environmentRecord(project);
  assert.throws(() => applyUatReadiness(project, record), /暂无可验证的收银台交易接口/);
  assert.equal(readiness(project).uatReady, false);
  assert.deepEqual(project.uat.cases, []);
});

test('schema 2 migration preserves selected payment dimensions and materials but confirms new capabilities', () => {
  const project = suppliedProject();
  project.schemaVersion = 2;
  delete project.scope.vaulting; delete project.scope.dispute;
  project.scope.disputeNotifications = ['occurred', 'decision'];
  project.delivery.status = 'submitted';
  project.generation.files = [{ name: 'existing-scaffold.zip', kind: 'source' }];
  project.generation.sdkVersion = '1.5.2';
  project.uat = { cases: [{ id: 'old', status: 'passed' }], exportedAt: 'previous-export' };
  project.uatEnvironment.status = 'ready'; project.review.status = 'approved';
  const before = structuredClone(project);
  migrateProject(project);
  assert.equal(project.schemaVersion, 3);
  for (const key of ['institutionCode', 'cardBrands', 'currencies', 'authenticationModes', 'transactionModes', 'captureTypes', 'refundTypes', 'cancelTypes', 'disputeNotifications']) assert.deepEqual(project.scope[key], before.scope[key]);
  assert.deepEqual(project.delivery.files, before.delivery.files);
  assert.deepEqual(project.generation.files, before.generation.files);
  assert.equal(project.scope.vaulting.supported, null);
  assert.equal(project.scope.dispute.supported, null);
  assert.equal(project.delivery.status, 'draft');
  assert.deepEqual(project.uat, { cases: [], runs: [], exportedAt: null });
  assert.equal(project.uatEnvironment.status, 'waiting');
  assert.equal(project.review.status, 'pending');
  assert.equal(readiness(project).scope, false);
  assert.equal(selectedMethods(project.scope).includes('notifyDispute'), false);
});

test('token and authorization-code values must be redacted in evidence and UAT URLs', () => {
  for (const name of ['accessToken', 'refreshToken', 'authCode']) {
    assert.throws(() => assertSafeContent({ [name]: 'synthetic-sensitive-value' }), /密钥原文/);
    assert.throws(() => assertSafeContent({ actualResponse: JSON.stringify({ [name]: 'synthetic-sensitive-value' }) }), /密钥原文/);
    assert.doesNotThrow(() => assertSafeContent({ [name]: '[REDACTED]' }));
    assert.doesNotThrow(() => assertSafeContent({ actualResponse: JSON.stringify({ [name]: '[REDACTED]' }) }));
  }
  const project = suppliedProject(sales());
  submitDelivery(project);
  const record = environmentRecord(project);
  for (const key of ['accessToken', 'refreshToken', 'refresh_token', 'authCode', 'auth_code']) assert.throws(() =>
    applyUatReadiness(project, { ...record, endpoints: { ...record.endpoints, pay: `${checkoutSandboxUrl('pay')}?${key}=[REDACTED]` } }), /固定线上沙箱/);
});


test('draft comparison handles legacy defaults, nested selections and optional non-card modes', () => {
  const saved = {...emptyScope(), paymentType:'non-card', institutionCode:'Demo', currencies:['USD','EUR'],
    installments:{supported:false,terms:[]}, vaulting:{supported:true,capabilities:['consult','applyToken']}};
  const draft = scopeDraft(saved);
  draft.currencies.reverse();
  draft.vaulting.capabilities.reverse();
  draft.institutionCode=' Demo '; draft.installments.supported=null;
  assert.equal(sameScope({...draft,nonCardCheckoutApi:'apm'},saved),true);
  assert.equal(sameScope({...draft,nonCardCheckoutApi:'wallet'},saved),true);
  draft.vaulting.capabilities.pop();
  assert.equal(sameScope(draft,saved),false);
  assert.deepEqual(saved.vaulting.capabilities,['consult','applyToken']);
});

test('mixed scopes preserve both payment families, generate family-specific checkout cases and retain separate evidence', () => {
  const mixed = {...base(),paymentType:'mixed',capabilities:[...base().capabilities,'pay','authorize'],
    notifications:['notifyPayment','notifyOnlineBankPayment','notifyRefund'],vaulting:extensions().vaulting};
  const {scope,spec}=validateScope(mixed);
  assert.equal(spec.paymentType,'mixed');
  for (const method of ['authorize','pay','notifyPayment','notifyOnlineBankPayment','consult']) assert.ok(spec.spi.includes(method));
  const cases = createCases(scope);
  assert.equal(new Set(cases.map(item=>item.id)).size,cases.length);
  assert.deepEqual(cases.filter(item=>item.capability==='capture').map(item=>item.checkoutApi),['card-api']);
  const payments=cases.filter(item=>item.capability==='pay');
  assert.deepEqual(payments.map(item=>item.checkoutApi),['card-api','apm']);
  assert.equal(payments[0].request.body.paymentMethod.paymentMethodType,'CARD');
  assert.notEqual(payments[1].request.body.paymentMethod.paymentMethodType,'CARD');
  assert.equal(payments[1].scenario.cardBrand,null);
  assert.equal(payments[1].scenario.authenticationMode,null);
  for (const method of ['inquiryPayment','cancel','refund','inquiryRefund']) {
    assert.deepEqual(cases.filter(item=>item.capability===method).map(item=>item.checkoutApi),['card-api','apm']);
  }
  const project = suppliedProject(mixed);
  project.uat.cases=payments.map((item, i)=>({...item,execution:{id:'pay-'+i}}));
  assert.deepEqual(latestUatExecutions(project).map(entry=>entry.item.execution.id),['pay-0','pay-1']);
  resetUatEnvironment(project);
  assert.equal(project.uat.archivedExecutions.length,2);
  const partial={...noncard(),paymentType:'mixed',notifications:['notifyPayment'], capabilities:['pay','refund'],refundTypes:['full']};
  assert.deepEqual(createCases(partial).filter(item=>item.capability==='pay').map(item=>item.checkoutApi),['apm']);
  assert.deepEqual(validateScope(partial).scope.authenticationModes,[]);
});

test('extending mixed-scope currencies keeps card and APM evidence for the same interface independent', () => {
  const mixed = {...base(), paymentType:'mixed', capabilities:[...base().capabilities,'pay']};
  const project = suppliedProject(mixed);
  project.uat.cases = createCases(project.scope);
  updateVerificationScope(project, validateScope({...mixed,currencies:[...mixed.currencies,'GBP']}).scope);
  const tasks = project.uat.currencyTasks.filter(task => task.currency === 'GBP');
  for (const method of ['pay','refund']) assert.deepEqual(tasks.filter(t=>t.method===method).map(t=>t.checkoutApi),['card-api','apm']);
  assert.deepEqual(tasks.filter(t=>t.method==='capture').map(t=>t.checkoutApi),['card-api']);
  assert.ok(tasks.every(task => !task.execution));
});
