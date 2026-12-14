import assert from 'node:assert/strict';
import test from 'node:test';
import { implementationMapping, mappingDefinition, normalizeInterfaceMapping, rebaseInterfaceMapping } from './workbench-interface-mapping.mjs';
import { deliveryCsv } from './workbench-delivery.mjs';
import { DomainError } from './workbench-model.mjs';

const contract = { methods: ['pay','notifyPayment'].map(id => ({ id, mappingFields: {
  request: [{ path:'paymentRequestId', types:['string'] }], response:[{ path:'paymentId', types:['string'] }],
} })) };
const mapping = (path, aisField) => [{path, aisField, required:true, type:'string'}];
const base = {method:'pay', name:'charge', request:mapping('order','paymentRequestId'),
  response:mapping('receipt','paymentId'), directionStatus:{request:'confirmed',response:'confirmed'}};
const v2 = {...base, routeKey:'V2', name:'charge-v2', serviceUrl:'https://example.test/v2/{id}', matchRule:'version = 2',
  reuseMapping:{request:true,response:false}, request:[], response:mapping('reference','paymentId')};
const save = (rows, extra = {}, previous) => normalizeInterfaceMapping(
  {schemaVersion:2,interfaces:rows,...extra}, ['pay','notifyPayment'], contract, previous);

test('design, rebase, handoff and delivery retain both protocols of a single SPI', () => {
  const design = save([v2,base]);
  assert.deepEqual(design.interfaces.map(i => [i.method,i.routeKey || 'DEFAULT']), [['pay','DEFAULT'],['pay','V2'],['notifyPayment','DEFAULT']]);
  assert.equal(design.interfaces[1].reuseMapping.request,true);
  assert.equal(design.interfaces[1].response[0].path,'reference');
  assert.deepEqual(mappingDefinition(rebaseInterfaceMapping(design,['pay','notifyPayment'],['pay','notifyPayment'])),mappingDefinition(design));
  assert.equal(implementationMapping(design).interfaces.length,2);
  const notes = save([base,{...v2,matchRule:'protocol = 2',security:'detached JWS'}]);
  const revision = mapping => implementationMapping(mapping, {includeNotes:false});
  assert.deepEqual(revision(notes), revision(design));
  assert.match(deliveryCsv({interfaceMapping:notes}), /detached JWS/);
  assert.equal(mappingDefinition(notes).interfaces[1].matchRule, 'protocol = 2');
  assert.equal(mappingDefinition(notes).interfaces[1].security, 'detached JWS');
  assert.notDeepEqual(revision(save([base])), revision(design));
  const csv = deliveryCsv({interfaceMapping:design});
  assert.match(csv,/pay\/DEFAULT/);
  assert.match(csv,/pay\/V2/);
  assert.match(csv,/charge-v2/);
  assert.match(csv,/reference/);
});

test('a branch edit preserves the default and removing the branch retains the legacy mapping', () => {
  const initial = save([base,v2]);
  const revised = save([base,{...v2,response:mapping('new_reference','paymentId')}],{saveDirection:{method:'pay',routeKey:'V2',side:'response'}},initial);
  assert.deepEqual(revised.interfaces[0],initial.interfaces[0]);
  const removed = save([base],{saveDirection:{method:'pay',side:'response'}},revised);
  assert.equal(removed.interfaces.some(i=>i.routeKey==='V2'),false);
  assert.equal(removed.interfaces[0].request[0].path,'order');
});

test('invalid, conflicting and inbound-only route settings are rejected before saving', () => {
  assert.throws(()=>save([base,{...v2,routeKey:'V10'}]),/DEFAULT/);
  assert.throws(()=>save([base,v2,v2]),DomainError);
  assert.throws(()=>save([base,{...v2,request:base.request}]),/DEFAULT/);
  assert.throws(()=>save([base,{...v2,serviceUrl:'/charge'}]),/HTTP\(S\) URL/);
  assert.throws(()=>save([{...v2,method:'notifyPayment'}]),/URL/);
});

test('only shared SPI mappings start with separate card and non-card branches in a mixed scope', () => {
  const mixed = {paymentType:'mixed'};
  const methods = ['authorize','pay','notifyPayment','notifyOnlineBankPayment','refund','notifyRefund','notifyDispute'];
  const design = rebaseInterfaceMapping(undefined, [], methods, undefined, mixed);
  const branches = id => design.interfaces.filter(item => item.method === id);
  for (const id of methods.slice(0,4)) assert.deepEqual(branches(id).map(i => i.routeKey || 'DEFAULT'), ['DEFAULT']);
  for (const id of methods.slice(4)) {
    const [card, apm] = branches(id);
    assert.equal(card.paymentFamily, 'card');
    assert.equal(card.routeKey, undefined);
    assert.equal(apm.paymentFamily, 'non-card');
    assert.equal(apm.routeKey, 'V1');
    assert.notEqual(card.request, apm.request);
    assert.notEqual(card.response, apm.response);
    assert.equal(apm.reuseMapping, undefined);
  }
  const removed = {...design, interfaces:design.interfaces.filter(row => row.method !== 'refund' || !row.routeKey)};
  assert.deepEqual(rebaseInterfaceMapping(removed,methods,methods,mixed,mixed), removed);
  const legacy = rebaseInterfaceMapping(undefined, [], methods, undefined, {paymentType:'card'});
  assert.ok(legacy.interfaces.every(item => !item.routeKey && !item.paymentFamily));
});

test('a non-card DEFAULT moves to V1 with its mapped fields; existing named branches keep inherited values', () => {
  const request = mapping('original','paymentRequestId');
  const old = {schemaVersion:2, interfaces:[
    {...base, method:'refund', name:'APM refund', request},
    {...v2, method:'refund'},
  ]};
  const design = rebaseInterfaceMapping(old,['refund'],['refund'],{paymentType:'non-card'},{paymentType:'mixed'});
  const [card,apm,custom] = design.interfaces;
  assert.deepEqual(card.request, []);
  assert.equal(apm.name, 'APM refund');
  assert.deepEqual(apm.request,request);
  assert.equal(custom.routeKey,'V2');
  assert.deepEqual(custom.request,request);
  assert.equal(custom.reuseMapping,undefined);
  assert.equal(old.interfaces[1].reuseMapping.request,true);
  const existingV1 = {...old,interfaces:[old.interfaces[0],{...old.interfaces[1],routeKey:'V1'}]};
  const preserved = rebaseInterfaceMapping(existingV1,['refund'],['refund'],{paymentType:'non-card'},{paymentType:'mixed'});
  assert.deepEqual(preserved.interfaces,existingV1.interfaces);
});

test('narrowing a mixed scope uses the surviving family as DEFAULT and restores the hidden draft on expansion', () => {
  const methods = ['refund'];
  const mixed = {paymentType:'mixed'};
  const single = {paymentType:'non-card'};
  const catalog = {methods:[{...contract.methods[0],id:'refund'}]};
  const initial = rebaseInterfaceMapping(undefined,[],methods,undefined,mixed);
  initial.interfaces[0].name='card-only';
  initial.interfaces[1].name='apm-only';
  const narrow = rebaseInterfaceMapping(initial,methods,methods,mixed,single);
  assert.deepEqual(narrow.interfaces.map(row=>[row.name,row.routeKey]),[['apm-only',undefined]]);
  assert.ok(!JSON.stringify(mappingDefinition(narrow)).includes('card-only'));
  const saved = normalizeInterfaceMapping({schemaVersion:2,interfaces:[{...narrow.interfaces[0],name:'edited-apm'}]},methods,catalog,narrow);
  const restored = rebaseInterfaceMapping(JSON.parse(JSON.stringify(saved)),methods,methods,single,mixed);
  assert.deepEqual(restored.interfaces.map(row=>[row.name,row.routeKey]),[['card-only',undefined],['edited-apm','V1']]);
  assert.equal(restored.familyDrafts,undefined);
  const onlyCard=rebaseInterfaceMapping(initial,methods,methods,mixed,{paymentType:'card'});
  assert.deepEqual(onlyCard.interfaces.map(item=>item.name),['card-only']);
  assert.deepEqual(rebaseInterfaceMapping(onlyCard,methods,methods,{paymentType:'card'},mixed).interfaces,initial.interfaces);
});
