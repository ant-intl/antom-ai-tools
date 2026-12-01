import test from 'node:test';
import { formatDeliveryError } from '../assets/workbench/i18n-delivery.mjs';
import { readReviewReceipt } from '../assets/workbench/review-receipt.mjs';
import { msg, setLocale, t } from '../assets/workbench/i18n.mjs';
import assert from 'node:assert/strict';
import { createDeliveryInformation, seedDeliveryDesign, deliveryProposalPrompt, planDeliverySupplement, DELIVERY_LABELS } from '../assets/workbench/delivery.mjs';
import { deliveryCsv, deliveryInformationMissing, normalizeDeliveryInformation, synchronizeDeliveryInformation } from './workbench-delivery.mjs';

test('rescanning records artifact metadata and retains supplements when implementation order changes', () => {
  const information = createDeliveryInformation();
  information.interfaces = [{method:'pay',implementationClass:'ExampleB\nExampleA',institutionApi:'POST /pay',notes:'verified'}];
  const scan = {sdkVersion:'fixture-sdk',implementationPackage:'example.channel',version:'v1',
    interfaces:['ExampleA','ExampleB'].map(implementationClass=>({method:'pay',implementationClass}))};
  const result = synchronizeDeliveryInformation(information,scan);
  assert.equal(result.interfaces[0].notes,'verified');
  assert.equal(result.interfaces[0].institutionApi,'POST /pay');
  assert.equal(result.sdkVersion,scan.sdkVersion);
  assert.equal(result.implementationPackage,scan.implementationPackage);
  assert.equal(result.adapter.version,scan.version);
});

test('scans inherit institution API names and leave historical field records untouched', () => {
  const information = createDeliveryInformation();
  information.interfaces = [{method:'notifyPayment',institutionApi:'',implementationClass:'ActualClass'}];
  const shape = {schemaVersion:2,interfaces:[{
    method:'notifyPayment',name:'Incoming payment',directionStatus:{response:'confirmed',request:'manual'},
    request:[{path:'ack',type:'string',aisField:''}],
    response:[{path:'incoming.reference',type:'string',required:false,aisField:'paymentId'}],
  }]};
  const applied=seedDeliveryDesign(information,shape);
  assert.equal(information.interfaces[0].implementationClass,'ActualClass');
  assert.equal(information.interfaces[0].institutionApi,'Incoming payment');
  assert.deepEqual(information.mapping,[]);
  const historical = {method:'notifyPayment', direction:'notification', sourceField:'incoming.reference',
    targetField:'paymentId', conversion:'Verified in previous project', missingBehavior:'Reject'};
  information.mapping.push({...historical});
  information.interfaces[0].institutionApi='';
  seedDeliveryDesign(information,shape,[...applied, JSON.stringify(['notifyPayment','notification','paymentId'])]);
  assert.equal(information.interfaces[0].institutionApi,'');
  shape.interfaces[0].directionStatus.response = 'manual';
  seedDeliveryDesign(information,shape);
  assert.equal(information.interfaces[0].institutionApi,'Incoming payment');
  assert.deepEqual(information.mapping,[historical]);
});

test('delivery JSON imports only new evidence and preserves existing rules, scanner fields and method coverage', () => {
  const information = createDeliveryInformation();
  assert.equal(information.sdkVersion, '');
  information.interfaces = ['pay', 'refund'].map(method => ({method, implementationClass: 'Example', notes: '', institutionApi: 'existing'}));
  const identity = {projectId:'project', artifactSha256:'hash', scopeRevision:1, deliveryFingerprint:'draft'};
  const analysis = {...identity, information, interfaces:information.interfaces, merchantMapping:'PRIVATE'};
  const prompt = deliveryProposalPrompt(analysis);
  assert.ok(prompt.includes('delivery-supplement.json') && prompt.includes('resultCodes') && !prompt.includes('PRIVATE') && !prompt.includes('existing'));
  assert.doesNotMatch(prompt, /"mapping"|sourceField|targetField/);
  const rule = {methods:['pay'], direction:'request', mode:'signature', algorithm:'sample', keyId:'alias', rule:'prior', placement:'header', failurePolicy:'stop'};
  information.security.push(rule);
  const code = {method:'pay',institutionCode:'OK',standardCode:'SUCCESS',status:'S',notes:''};
  const proposal = {...identity,version:1,information:{
    interfaces:[{method:'pay', institutionApi:'replace', notes:'derived'}],
    resultCodes:[code, {...code,standardCode:'OTHER'}],
    security:[{...rule,methods:['pay','refund'],rule:'new rule'}],
  }};
  const result = planDeliverySupplement(proposal,analysis);
  assert.equal(result.changes.length,3);
  assert.equal(result.skipped,1);
  assert.equal(result.information.interfaces[0].institutionApi,'existing');
  assert.equal(information.interfaces[0].notes,'');
  assert.deepEqual(result.information.security,[rule,{...rule,methods:['refund'],rule:'new rule'}]);
  assert.equal(result.information.resultCodes[0].standardCode,'SUCCESS');
  assert.equal(planDeliverySupplement(proposal,{...analysis,information:result.information}).changes.length,0);
  for (const broken of [{...proposal,deliveryFingerprint:'old'}, {...proposal,information:{unknown:[]}},
    {...proposal,information:{mapping:[]}},
    {...proposal,information:{interfaces:[{method:'pay',implementationClass:'Forged'}]}},
    {...proposal,information:{security:[{...rule,methods:['missing']}]}},
    {...proposal,information:{resultCodes:[{...code,status:'bogus'}]}}]) {
    assert.throws(()=>planDeliverySupplement(broken,analysis));
  }
});

test('delivery information retains partial drafts and rejects malformed table shapes and enum values', () => {
  const information = createDeliveryInformation();
  information.adapter.name = 'synthetic.jar';
  information.adapter.sha256 = 'ABC';
  const normalized = normalizeDeliveryInformation(information);
  assert.equal(normalized.adapter.sha256, 'abc');
  assert.ok(deliveryInformationMissing(normalized, ['pay']).length > 0);
  for (const broken of [null, [], { ...information, version: 2 }, { ...information, endpoints: null },
    { ...information, mapping: [null] }, { ...information, adapter: { sha256: 123 } },
    { ...information, dependencies: [{ scope: 'unknown-scope' }] }, { ...information, tests: [{ status: 'unverified-success' }] },
    { ...information, unexpected: 'synthetic' }, { ...information, notes: 'x'.repeat(8001) }]) {
    assert.throws(() => normalizeDeliveryInformation(broken), error => error.status === 422);
  }
});

test('scanned calls and notifications can be packaged without field records, including partial historical records', () => {
  const information = createDeliveryInformation('fixture-sdk');
  information.adapter = {name:'fixture.jar', version:'1', sha256:'a'.repeat(64), handoffReference:'fixture'};
  information.implementationPackage = 'com.example';
  const methods = ['pay','notifyPayment'];
  information.interfaces = methods.map(method => ({method, implementationClass:'Example', institutionApi:'Fixture API'}));
  const scan = {interfaces:information.interfaces};
  const missing = () => deliveryInformationMissing(information, methods, {scan});
  assert.deepEqual(missing(), methods.map(method => `${method} ${DELIVERY_LABELS.resultRules}`));
  information.resultCodes = [{method:'pay', institutionCode:'OK', standardCode:'SUCCESS', status:'S'}];
  information.interfaces[1].noResultCodeReason = 'The institution expects a fixed acknowledgment.';
  assert.deepEqual(missing(), []);
  information.mapping = [{method:'pay', direction:'request', sourceField:'reference'}];
  assert.deepEqual(missing(), []);
});

test('CSV export preserves multiline data and neutralizes formula prefixes in all user-controlled cells', () => {
  const information = createDeliveryInformation();
  information.channelCode = '=SYNTHETIC()';
  information.contacts = 'Synthetic contact, "QA"\r\nSecond line';
  information.mapping = [{ method: 'pay', direction: 'request', sourceField: '+VALUE', targetField: '@VALUE', conversion: '-VALUE', missingBehavior: 'Reject' }];
  const project = { id: 'flow-1', revision: 2, scope: { institutionCode: '=INSTITUTION()', currencies: ['USD', 'EUR'] },
    delivery: { information, merchantMapping: '\tDANGEROUS', notes: '\rDANGEROUS', keyReferences: [{ id: '=KEY()' }], files: [] } };
  const csv = deliveryCsv(project);
  assert.ok(csv.startsWith('\uFEFF"institutionCode","channelCode","section","record","field","value"\r\n'));
  assert.ok(csv.endsWith('\r\n'));
  assert.ok(csv.includes('"Synthetic contact, ""QA""\r\nSecond line"'));
  for (const dangerous of ['=SYNTHETIC()', '=INSTITUTION()', '+VALUE', '@VALUE', '-VALUE', '\tDANGEROUS', '\rDANGEROUS', '=KEY()']) {
    assert.ok(csv.includes(`"'${dangerous}"`));
  }
  assert.ok(csv.includes('"[""USD"",""EUR""]"'));
});

test('legacy delivery CSV keeps historical references and excludes storage paths and UAT attachment records', () => {
  const csv = deliveryCsv({ id: 'legacy-flow', scope: { institutionCode: 'synthetic' }, delivery: {
    merchantMapping: 'Synthetic merchant', notes: 'Prior offline handoff', keyReferences: [],
    files: [{ kind: 'adapter', name: 'original.jar', sha256: 'a'.repeat(64), storagePath: '/private/workspace/attachment' },
      { kind: 'uatEvidence', name: 'uat-attachment.txt' }],
  } });
  assert.ok(csv.includes('original.jar'));
  assert.ok(csv.includes('a'.repeat(64)));
  assert.ok(!csv.includes('/private/workspace'));
  assert.ok(!csv.includes('uat-attachment.txt'));
  assert.ok(csv.includes('Synthetic merchant'));
});

test('English prompts and validation preserve the proposal schema and receipt data', context => {
  setLocale('en');
  context.after(() => setLocale('zh-CN'));
  const information = createDeliveryInformation();
  information.interfaces = [{method:'pay',implementationClass:'example.复核说明'}];
  const analysis = {projectId:'项目',artifactSha256:'jar',scopeRevision:1,deliveryFingerprint:'draft',
    information,interfaces:information.interfaces};
  const prompt = deliveryProposalPrompt(analysis,t);
  assert.match(prompt, /"projectId": "项目"/);
  assert.match(prompt, /"key": "institutionApi",\s*"label": "Institution API"/);
  assert.match(prompt, /"implementationClass": "example.复核说明"/);
  assert.doesNotMatch(prompt, /机构接口|仅填写有依据/);

  const invalid = {version:1,...analysis,information:{resultCodes:[{method:'pay'}]}};
  delete invalid.interfaces;
  assert.throws(() => planDeliverySupplement(invalid,analysis), error => {
    assert.equal(error.message,'结果码映射第 1 条：缺少机构结果码。');
    assert.equal(formatDeliveryError(error.message,t,msg),'Result code mapping, record 1: Missing Institution result code.');
    return true;
  });
  assert.equal(formatDeliveryError('notifyPayment JAR 实现接口',t,msg),'notifyPayment Interface implementation in the JAR');
  assert.equal(formatDeliveryError('外部系统说明',t,msg),'外部系统说明');

  const identity = {flowId:'flow',artifactSha256:'jar',uatPackageSha256:'uat'};
  const receipt = {schemaVersion:1,...identity,status:'changes_requested',reviewer:'复核说明',
    record:'编号',notes:'需要补充',affectedSpi:['pay']};
  assert.deepEqual(readReviewReceipt(receipt,identity,['pay']), receipt);
  assert.throws(() => readReviewReceipt({...receipt,artifactSha256:'old'},identity,['pay']), error => {
    assert.equal(formatDeliveryError(error.message,t,msg),'The receipt does not match the current delivery JAR.');
    return true;
  });
});
