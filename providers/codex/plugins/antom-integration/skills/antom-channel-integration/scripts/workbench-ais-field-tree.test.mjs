import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAisFieldTree } from '../assets/workbench/ais-field-tree.mjs';
import { bindMappingField, compatibleMappingTargets, mappingImportSectionName, renderMappingImportDialog, prepareMappingImport, renderMappingAggregateDialog, renderMappingDesign } from '../assets/workbench/mapping-design.mjs';
import { loadContracts } from './workbench-contracts.mjs';

function flatten(nodes) {
  return nodes.flatMap(node => [node, ...flatten(node.children)]);
}

test('AIS field trees expose the complete supported mappings for each message direction', async () => {
  const catalog = await loadContracts();
  for (const contract of catalog.methods) {
    for (const side of ['request', 'response']) {
      const expected = contract.mappingFields[side].map(({ path, types }) => [path, types]);
      const nodes = flatten(buildAisFieldTree(contract, catalog, side));
      const actual = nodes.filter(node => node.selectable).map(({ path, types }) => [path, types]);
      assert.deepEqual(new Map(actual), new Map(expected), `${contract.id} ${side}`);
    }
  }
});

test('AIS field trees show nested amount, result and collection structure with appropriate selection', async () => {
  const catalog = await loadContracts();
  const pay = catalog.methods.find(method => method.id === 'pay');
  const request = buildAisFieldTree(pay, catalog, 'request');
  const amount = request.find(node => node.name === 'paymentAmount');
  assert.equal(amount.selectable, false);
  assert.ok(amount.children.some(node => node.path === 'paymentAmount.value' && node.selectable));

  const goods = request.find(node => node.name === 'order').children.find(node => node.name === 'goods');
  assert.equal(goods.selectable, false);
  assert.ok(goods.children.some(node => node.path === 'order.goods[].goodsName' && node.selectable));
  assert.ok(flatten([goods]).some(node => node.path === 'order.goods[].goodsUnitAmount.currency' && node.selectable));

  const response = buildAisFieldTree(pay, catalog, 'response');
  assert.ok(response.some(node => node.name === 'paymentId' && node.selectable));
  assert.ok(!response.some(node => node.name === 'paymentRequestId'));
  const result = response.find(node => node.name === 'result');
  assert.ok(result.children.some(node => node.path === 'result.resultCode'));
  assert.ok(flatten([result]).every(node => !node.selectable));

  const notify = catalog.methods.find(method => method.id === 'notifyPayment');
  assert.deepEqual(buildAisFieldTree(notify, catalog, 'request').map(node => [node.path,node.types]), [['responseText',['string']]]);
  assert.ok(buildAisFieldTree(notify, catalog, 'response').some(node => node.name === 'paymentRequestId' && node.selectable));
});

test('cyclic model relationships stop without creating synthetic fields', () => {
  const details = { name: 'details', type: 'Details', nestedTypes: ['Details'] };
  const enclosing = { name: 'enclosing', type: 'Request', nestedTypes: ['Request'] };
  const catalog = { models: [{ name: 'Details', fields: [enclosing] }, { name: 'Request', fields: [details] }] };
  const contract = { id: 'pay', requestType: 'Request', requestFields: [details], mappingFields: { request: [] } };
  const nodes = flatten(buildAisFieldTree(contract, catalog, 'request'));
  assert.deepEqual(nodes.map(node => node.path), ['details', 'details.enclosing']);
});

test('AIS mapping models exclude shared platform fields without hiding the contract or similarly named nested fields', async () => {
  const catalog = await loadContracts();
  const pay = catalog.methods.find(method => method.id === 'pay');
  const fields = ['requestHeaders', 'channelCode', 'runtimeEnv', 'rawBody', 'domain', 'path'];
  assert.ok(fields.every(name => pay.requestFields.some(field => field.name === name)));
  const tree = buildAisFieldTree(pay, catalog, 'request');
  assert.ok(fields.every(name => !tree.some(node => node.name === name)));

  const channelCode = { name: 'channelCode', type: 'String' };
  const custom = { requestFields: [channelCode, { name: 'details', type: 'Details', nestedTypes: ['Details'] }] };
  const detailCatalog = { models: [{ name: 'Details', fields: [channelCode] }] };
  assert.deepEqual(flatten(buildAisFieldTree(custom, detailCatalog, 'request')).map(node => node.path), ['details', 'details.channelCode']);
});

test('mapping panes keep call and notification model order for each message direction', async () => {
  const catalog = await loadContracts();
  for (const method of ['pay', 'notifyPayment']) {
    const amount = { path: 'amount', type: 'string', aisField: '' };
    const item = { method, name: 'Payment', request: [amount], response: [amount] };
    const design = { status: 'draft', interfaces: [item] };
    const notify = method.startsWith('notify');
    for (const direction of ['request', 'response']) {
      const html = renderMappingDesign(design, item, catalog, {}, { direction });
      assert.equal(html.indexOf('data-mapping-scroll="ais"') < html.indexOf('data-mapping-scroll="institution"'), !notify);
      assert.match(html, new RegExp(`data-mapping-rules-import="${direction}"`));
      assert.doesNotMatch(html, /data-mapping-recommend-prompt/);
    }
  }
});

test('every AIS mapping row has a separate contract button for its SPI direction and field path', async () => {
  const catalog = await loadContracts();
  for (const contract of catalog.methods) {
    const item = { method: contract.id, name: '', request: [], response: [] };
    for (const direction of ['request', 'response']) {
      const expected = flatten(buildAisFieldTree(contract, catalog, direction)).map(node => node.path);
      const html = renderMappingDesign({ interfaces: [item] }, item, catalog, {}, { direction });
      const buttons = [...html.matchAll(/<button\b[^>]*\bdata-mapping-field-contract\b[^>]*>/g)].map(match => match[0]);
      for (const button of buttons) {
        assert.ok(button.includes('type="button"') && button.includes('aria-haspopup="dialog"'));
        assert.ok(button.includes(`data-mapping-side="${direction}"`));
        assert.doesNotMatch(button, /\bdata-mapping-(?:ais|institution|ais-toggle|drag-handle)(?:\s|=|>)/);
      }
      const paths = buttons.map(button => button.match(/\bdata-mapping-path="([^"]+)"/)[1]);
      assert.deepEqual(paths.sort(), expected.sort(), `${contract.id} ${direction}`);
    }
  }
});

test('the aggregate chooser shows the full child paths in pane order', () => {
  const members = [
    { institution: 'order.value', ais: 'paymentAmount.value', source: 'imported' },
    { institution: 'order.currency', ais: 'paymentAmount.currency', source: '' },
  ];
  const outbound = renderMappingAggregateDialog(members, '');
  const notify = renderMappingAggregateDialog(members, '', 'institution');
  for (const html of [outbound, notify]) {
    assert.match(html, /role="dialog"/);
    assert.deepEqual([...html.matchAll(/data-mapping-aggregate-member="(\d+)"/g)].map(match => match[1]), ['0', '1']);
    assert.match(html, /class="mapping-aggregate-member-type recommended">JSON \u5bfc\u5165</);
    assert.match(html, /class="mapping-aggregate-member-type">\u624b\u52a8/);
  }
  assert.ok(outbound.indexOf('<code>paymentAmount.value</code>') < outbound.indexOf('<code>order.value</code>'));
  assert.ok(notify.indexOf('<code>order.currency</code>') < notify.indexOf('<code>paymentAmount.currency</code>'));
});

test('model import adds only structure and preserves existing field definitions', () => {
  const existing = { path: 'reference', type: 'string', aisField: 'paymentId', required: true, recommendation: 'exact' };
  const { additions, rows } = prepareMappingImport([existing], [
    { path: 'reference', type: 'number', required: true, aisField: 'normalUrl' },
    { path: 'amount', type: 'string', required: false, aisField: 'paymentAmount.value', recommendation: 'alias' },
  ]);
  assert.deepEqual(additions, [{ path: 'amount', type: 'string', required: false, aisField: '' }]);
  assert.equal(rows[0].aisField, '');
  assert.equal(existing.aisField, 'paymentId');
});

test('field import uses one paste area and optional file input for every direction', () => {
  for (const [method, side] of [['pay','request'],['notifyPayment','response'],['notifyPayment','request']]) {
    const dialog=renderMappingImportDialog(method,side,'');
    assert.ok(dialog.includes(mappingImportSectionName(method,side)));
    assert.equal((dialog.match(/<textarea /g)||[]).length,1);
    assert.match(dialog,/type="file"[^>]*hidden/);
    assert.doesNotMatch(dialog,/<select|data-copy-schema-prompt/);
  }
});

test('drop targets follow binding rules and preserve existing mappings until a valid change', () => {
  const targets = [
    { path: 'current', types: ['string'] },
    { path: 'occupied', types: ['string'] },
    { path: 'details.id', types: ['string'] },
    { path: 'amount', types: ['integer'] },
  ];
  const contract = { mappingFields: { request: targets, response: targets } };
  const fields = [
    { path: 'reference', type: 'string', aisField: 'current', recommendation: 'exact' },
    { path: 'other', type: 'string', aisField: 'occupied' },
    { path: 'items[].id', type: 'string' },
  ];
  assert.deepEqual([...compatibleMappingTargets(fields, 'reference', 'response', contract)], ['current', 'details.id']);
  assert.deepEqual([...compatibleMappingTargets(fields, 'reference', 'request', contract)], ['current', 'occupied', 'details.id']);
  assert.equal(compatibleMappingTargets(fields, 'items[].id', 'request', contract).size, 0);
  assert.throws(() => bindMappingField(fields, 'reference', 'occupied', 'response', contract));
  assert.throws(() => bindMappingField(fields, 'reference', 'amount', 'response', contract));
  assert.strictEqual(bindMappingField(fields, 'reference', 'current', 'response', contract), fields);
  const updated = bindMappingField(fields, 'reference', 'details.id', 'response', contract);
  assert.deepEqual(updated[0], { path: 'reference', type: 'string', aisField: 'details.id' });
  assert.equal(fields[0].recommendation, 'exact');
  assert.equal(fields[0].aisField, 'current');
});

test('array leaves share their confirmed array pair and exclude scalar targets', async () => {
  const catalog = await loadContracts();
  const pay = catalog.methods.find(method => method.id === 'pay');
  const fields = [
    { path: 'items[].name', type: 'string', aisField: '' },
    { path: 'items[].quantity', type: 'integer', aisField: '' },
    { path: 'other[].name', type: 'string', aisField: '' },
    { path: 'rootName', type: 'string', aisField: '' },
  ];
  const name = 'order.goods[].goodsName';
  const quantity = 'order.goods[].goodsQuantity';
  assert.ok(compatibleMappingTargets(fields, 'items[].name', 'request', pay).has(name));
  assert.ok(!compatibleMappingTargets(fields, 'items[].name', 'request', pay).has('paymentRequestId'));
  assert.ok(!compatibleMappingTargets(fields, 'rootName', 'request', pay).has(name));
  const named = bindMappingField(fields, 'items[].name', name, 'request', pay);
  assert.ok(compatibleMappingTargets(named, 'items[].quantity', 'request', pay).has(quantity));
  assert.equal(compatibleMappingTargets(named, 'other[].name', 'request', pay).size, 0);
  assert.throws(() => bindMappingField(named, 'other[].name', name, 'request', pay));
  assert.throws(() => bindMappingField(named, 'rootName', name, 'request', pay));
});
