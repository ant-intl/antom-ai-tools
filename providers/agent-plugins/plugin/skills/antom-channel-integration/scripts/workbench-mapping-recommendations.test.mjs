import assert from 'node:assert/strict';
import test from 'node:test';
import { planMappingImport } from '../assets/workbench/mapping-recommendations.mjs';
import { mappingRuleExample } from '../assets/workbench/mapping-design.mjs';
import { loadContracts } from './workbench-contracts.mjs';

const field = (path, type = 'string', aisField = '') => ({ path, type, required: false, aisField });
const pair = (institutionField, aisField) => ({ institutionField, aisField });
const json = (mappings, scope = {}) => JSON.stringify({ version: 1, spi: 'pay', direction: 'request', mappings, ...scope });
const catalog = await loadContracts();
const contract = catalog.methods.find(method => method.id === 'pay');

test('format examples follow the current contract and round-trip after replacing the institution path', () => {
  for (const method of catalog.methods) {
    for (const side of ['request', 'response']) {
      if (!method.mappingFields[side].length) continue;
      const item = { method: method.id, routeKey: 'V2', [side]: [] };
      const example = JSON.parse(mappingRuleExample(item, side, method));
      assert.equal(example.direction, side);
      assert.equal(example.spi, method.id);
      assert.equal(example.routeKey, 'V2');
      const row = example.mappings[0];
      const target = method.mappingFields[side].find(ais => ais.path === row.aisField);
      assert.ok(target);
      row.institutionField = row.aisField.includes('[]') ? 'items[].ref' : 'merchant.ref';
      item[side].push(field(row.institutionField, target.types[0]));
      assert.equal(planMappingImport(JSON.stringify(example), item, side, method).applied, 1);
    }
  }
  const item = {method: 'pay', request: [field('items[].name', 'string', 'order.goods[].goodsName')]};
  const actual = JSON.parse(mappingRuleExample(item, 'request', contract));
  assert.equal(actual.routeKey, 'DEFAULT');
  assert.deepEqual(actual.mappings, [pair('items[].name', 'order.goods[].goodsName')]);
});

test('pasted mapping JSON accepts a BOM and reports malformed or oversized text without editing the draft', () => {
  const item = { method: 'pay', request: [field('orderRef')] };
  const preview = text => planMappingImport(text, item, 'request', contract);
  const source = json([pair('orderRef', 'paymentRequestId')]);
  assert.equal(preview('\uFEFF' + source).applied, 1);
  assert.throws(() => preview('   '));
  assert.throws(() => preview('{\n  !}'), error => error instanceof SyntaxError && /\b2\b.+\b3\b/.test(error.message));
  for (const invalid of ['[]', 'null', '"/local/rules.json"', '```json\n' + source + '\n```']) {
    assert.throws(() => preview(invalid), SyntaxError);
  }
  assert.throws(() => preview(json([], { note: '\u4e00'.repeat(44000) })), /128 KB/);
  assert.throws(() => preview(json(Array(65).fill(pair('orderRef', 'paymentRequestId')))), /64/);
  assert.equal(item.request[0].aisField, '');
});

test('JSON preview applies compatible pairs and preserves existing manual assignments', () => {
  const existing = field('merchant.manualRef', 'string', 'paymentRequestId');
  const item = { method: 'pay', request: [existing, field('merchant.orderRef'), field('amount', 'integer'), field('currency', 'object')] };
  const plan = planMappingImport(json([
    pair('merchant.orderRef', 'paymentRequestId'),
    pair('merchant.manualRef', 'paymentRedirectUrl'),
    pair('amount', 'channelCode'),
    pair('currency', 'paymentAmount.currency'),
    pair('missing', 'paymentRequestId'),
  ]), item, 'request', contract);
  assert.equal(plan.applied, 1);
  assert.deepEqual(plan.rows.filter(row => row.importable).map(row => row.institutionField), ['merchant.orderRef']);
  assert.strictEqual(plan.fields[0], existing);
  assert.deepEqual(plan.fields[1], { ...item.request[1], aisField: 'paymentRequestId', recommendation: 'imported' });
  assert.equal(item.request[1].aisField, '');
  const repeated = planMappingImport(json([pair('merchant.orderRef', 'paymentRequestId')]), { ...item, request: plan.fields }, 'request', contract);
  assert.equal(repeated.applied, 0);
  assert.strictEqual(repeated.fields, plan.fields);
});

test('rules with stale direction or duplicate assignments are rejected without changes', () => {
  const item = { method: 'pay', request: [field('requestRef')], response: [field('a'), field('b'), field('c', 'string', 'paymentId')] };
  const validate = (source, direction) => planMappingImport(source, item, direction, contract);
  assert.throws(() => validate(json([], { spi: 'cancel' }), 'request'));
  assert.throws(() => validate(json([], { version: 2 }), 'request'));
  assert.throws(() => validate(json([], { direction: 'response' }), 'request'));
  assert.throws(() => validate(json([pair('items[]', 'paymentRequestId')]), 'request'));
  assert.throws(() => validate(json([pair('requestRef', 'paymentRequestId'), pair('requestRef', 'paymentRedirectUrl')]), 'request'));
  assert.throws(() => validate(json([pair('a', 'paymentId'), pair('b', 'paymentId')], { direction: 'response' }), 'response'));
  const plan = validate(json([pair('a', 'paymentId')], { direction: 'response' }), 'response');
  assert.equal(plan.applied, 0);
  assert.strictEqual(plan.fields, item.response);
});

test('imported array mappings keep members of one array pair together', () => {
  const item = { method: 'pay', request: [field('items[].name'), field('items[].quantity', 'integer'), field('other[].name'), field('name')] };
  const plan = planMappingImport(json([
    pair('items[].name', 'order.goods[].goodsName'),
    pair('items[].quantity', 'order.goods[].goodsQuantity'),
    pair('other[].name', 'order.goods[].goodsName'),
    pair('name', 'order.goods[].goodsName'),
  ]), item, 'request', contract);
  assert.equal(plan.applied, 2);
  assert.ok(plan.fields.slice(0, 2).every(row => row.recommendation === 'imported'));
  assert.ok(plan.fields.slice(2).every(row => !row.aisField));
  assert.ok(plan.rows.slice(2).every(row => !row.importable));
});
