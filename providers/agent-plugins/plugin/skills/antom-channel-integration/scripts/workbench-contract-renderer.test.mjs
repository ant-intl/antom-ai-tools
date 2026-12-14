import test from 'node:test';
import assert from 'node:assert/strict';
import { loadContracts } from './workbench-contracts.mjs';
import { renderContracts, renderContractFieldDefinition } from '../assets/workbench/contracts.mjs';
import { buildAisFieldTree } from '../assets/workbench/ais-field-tree.mjs';
import { getLocale, setLocale } from '../assets/workbench/i18n.mjs';

const missingBusiness = '\u8be5\u63a5\u53e3\u7684\u4e1a\u52a1\u9519\u8bef\u7801\u5f85\u786e\u8ba4\u3002';

function article(catalog, state) {
  const html = renderContracts(catalog, state);
  const content = /<div\b[^>]*\bclass="contract-main"[^>]*>/.exec(html);
  assert.ok(content, 'Missing contract content');
  return html.slice(content.index + content[0].length);
}

function buttons(html, attributes) {
  return [...html.matchAll(/<button\b[^>]*>/g)].map(([tag]) => tag)
    .filter(tag => Object.entries(attributes).every(([name, value]) => tag.includes(` ${name}="${value}"`)));
}

function errorGroup(html, group) {
  return [...html.matchAll(/<details\b[^>]*data-contract-code-group="([^"]+)"[^>]*>[\s\S]*?<\/details>/g)]
    .find(([, key]) => key === group)?.[0];
}

test('each SPI opens its request, response and error contracts independently', async () => {
  const catalog = await loadContracts();
  for (const method of catalog.methods) {
    for (const section of ['request', 'response', 'errors']) {
      const html = article(catalog, { method: method.id, section });
      const panel = html.match(new RegExp(`<section\\b[^>]*data-contract-panel="${section}"[^>]*>`))?.[0];
      assert.ok(panel, method.id);
      assert.doesNotMatch(panel, /\bhidden\b/, method.id);
      assert.ok(buttons(html, { 'data-contract-section': section, 'aria-pressed': 'true' }).length, method.id);
      if (section === 'errors') {
        assert.ok(errorGroup(html, 'framework')?.includes('SPI_NOT_REGISTERED'), method.id);
        assert.equal(html.includes(missingBusiness), !method.resultCodes.business.length, method.id);
        for (const group of method.resultCodes.business) assert.ok(errorGroup(html, group.api), group.api);
      } else {
        for (const field of method[section + 'Fields']) {
          assert.ok(html.includes(`data-contract-target-row="${field.name}"`), `${method.id}.${section}.${field.name}`);
        }
      }
    }
  }
});

test('each visible AIS mapping node resolves in its own SPI direction, including containers and arrays', async () => {
  const catalog = await loadContracts();
  for (const method of catalog.methods) {
    for (const side of ['request', 'response']) {
      const inspect = nodes => {
        for (const node of nodes) {
          const definition = renderContractFieldDefinition(catalog, method.id, side, node.path);
          const ack = method.id.startsWith('notify') && side === 'request';
          const operation = ack ? 'build'+method.id.slice(6)+'Ack' : method.name;
          assert.ok(definition.includes(`<code>${method.service}.${operation}</code>`), method.id);
          assert.ok(definition.includes(`<code>${ack ? 'String' : method[side + 'Type']}</code>`), side);
          assert.ok(definition.includes(`<code>${node.path}</code>`), node.path);
          inspect(node.children);
        }
      };
      inspect(buildAisFieldTree(method, catalog, side));
    }
  }
});

test('the field inspector keeps actual method constraints and enum references with the selected field', async () => {
  const catalog = await loadContracts();
  const request = renderContractFieldDefinition(catalog, 'pay', 'request', 'paymentAmount');
  const response = renderContractFieldDefinition(catalog, 'pay', 'response', 'paymentAmount');
  assert.ok(request.includes('title="Required"'));
  assert.ok(request.includes('smallest currency unit'));
  assert.ok(response.includes('title="Optional"'));
  assert.ok(!response.includes('smallest currency unit'));
  const id = renderContractFieldDefinition(catalog, 'pay', 'request', 'paymentRequestId');
  assert.ok(id.includes('String(64)'));
  const item = renderContractFieldDefinition(catalog, 'pay', 'request', 'order.goods[].goodsName');
  assert.ok(item.includes('Goods name.'));
  assert.ok(item.includes('<code>Good</code>'));
  assert.equal(renderContractFieldDefinition(catalog, 'pay', 'request', 'order.goods[*].goodsName'), item);
  const capture = renderContractFieldDefinition(catalog, 'pay', 'request', 'paymentFactor.captureMode');
  assert.ok(capture.includes('<code>String</code>'));
  assert.ok(capture.includes('<code>CaptureMode</code>'));
  assert.ok(capture.includes('<code>AUTOMATIC</code>') && capture.includes('<code>MANUAL</code>'));
  const invalid = [
    ['pay', 'request', 'order.goods.goodsName'], ['pay', 'request', 'order[].goods[].goodsName'],
    ['pay', 'response', 'paymentRequestId'], ['pay', 'errors', 'paymentRequestId'],
    ['absent', 'request', 'paymentAmount'], ['pay', 'request', 'order.missing'],
  ];
  for (const [method, side, path] of invalid) assert.equal(renderContractFieldDefinition(catalog, method, side, path), '', path);
});

test('the field inspector escapes definitions and renders source defaults including zero', () => {
  const payload = '<img src=x onerror="boom">';
  const field = { name: payload, type: 'String', description: payload, note: payload, format: payload,
    defaultValue: 0, requirement: 'conditional', requirementText: payload };
  const catalog = { models: [], methods: [{ id: 'pay', service: payload, name: 'pay', requestFields: [field], requestType: 'PayRequest' }] };
  const html = renderContractFieldDefinition(catalog, 'pay', 'request', payload);
  assert.ok(!html.includes('<img'));
  assert.ok(html.includes('title="&lt;img src=x onerror=&quot;boom&quot;&gt;"'));
  assert.ok(html.includes('<dd>0</dd>'));
});

test('business error groups preserve distinct statuses and duplicate source rows', async () => {
  const catalog = structuredClone(await loadContracts());
  const authorizeMethod = catalog.methods.find(method => method.id === 'authorize');
  authorizeMethod.resultCodes.business[0].rows.push({ status: 'PD', code: 'SYNTHETIC_DUPLICATE' }, { status: 'PD', code: 'SYNTHETIC_DUPLICATE' });
  const target = 'AUTHENTICATION_REQUIRED';
  const authorize = errorGroup(article(catalog, {method:'authorize', section:'errors'}), 'AUTHORIZE');
  const init = errorGroup(article(catalog, {method:'initPayment', section:'errors', group:'INITPAYMENT', target}), 'INITPAYMENT');
  assert.match(init, /^<details[^>]*\bopen\b/);
  assert.match(authorize, /<code>AUTHENTICATION_REQUIRED<\/code><\/td><td><code>U<\/code>/);
  assert.match(init, /<code>AUTHENTICATION_REQUIRED<\/code><\/td><td><code>F<\/code>/);
  assert.equal(authorize.match(/<code>SYNTHETIC_DUPLICATE<\/code>/g)?.length, 2);
  assert.equal(authorize.match(/<code>PD<\/code>/g)?.length, 2);
});

test('error-code search opens only matching methods and distinguishes business and framework groups', async () => {
  const catalog = await loadContracts();
  const result = (html, method, target, group) => buttons(html, { 'data-contract-method': method, 'data-contract-section': 'errors',
    'data-contract-target': target, 'data-contract-group': group });
  const code = 'REFUND_AMOUNT_EXCEED';
  const business = article(catalog, { query: code });
  assert.ok(result(business, 'refund', code, 'REFUND').length);
  assert.ok(result(business, 'notifyRefund', code, 'REFUNDNOTIFY').length);
  assert.equal(buttons(business, { 'data-contract-method': 'consult' }).length, 0);
  const framework = article(catalog, { query: 'spi_not_registered' });
  for (const method of catalog.methods) assert.ok(result(framework, method.id, 'SPI_NOT_REGISTERED', 'framework').length, method.id);
  const shared = article(catalog, { query: 'AUTHENTICATION_REQUIRED' });
  for (const [method, group] of [['authorize','AUTHORIZE'], ['initPayment','INITPAYMENT']]) {
    assert.ok(result(shared, method, 'AUTHENTICATION_REQUIRED', group).length);
    assert.equal(result(shared, 'pay', 'AUTHENTICATION_REQUIRED', group).length, 0);
  }
});

test('contract searches resolve qualified methods and fields and exclude internal evidence paths', async () => {
  const catalog = await loadContracts();
  const results = query => article(catalog, { query });
  const qualified = results('paymentservice.pay');
  assert.equal(buttons(qualified, { 'data-contract-method': 'pay' }).length, 1);
  assert.equal(buttons(qualified, { 'data-contract-method': 'refund' }).length, 0);
  assert.ok(buttons(results('requestHeaders'), { 'data-contract-method': 'pay', 'data-contract-target': 'requestHeaders' }).length);
  assert.match(results('references/result-code-rules.md'), /class="contract-empty"/);
});

test('switching languages refreshes contract search and leaves source fields and error codes intact', async () => {
  const catalog = await loadContracts();
  const previousLocale = getLocale();
  try {
    setLocale('zh-CN');
    assert.match(article(catalog, { query: 'paymentservice.pay' }), /非卡支付建单/);

    setLocale('en');
    const search = article(catalog, { query: 'create a non-card payment' });
    assert.ok(buttons(search, { 'data-contract-method': 'pay' }).length);
    assert.match(search, /<mark>Create a non-card payment<\/mark>/i);
    const fields = article(catalog, { method: 'pay', section: 'request', target: 'order.goods[*].goodsName' });
    assert.match(fields, />Request fields</);
    assert.ok(fields.includes('data-contract-target-row="order.goods[*].goodsName"'));
    const errors = article(catalog, { method: 'authorize', section: 'errors' });
    assert.match(errors, />Business result codes</);
    assert.ok(errorGroup(errors, 'AUTHORIZE')?.includes('AUTHENTICATION_REQUIRED'));
    assert.doesNotMatch(search + fields + errors, /\p{Script=Han}/u);

    setLocale('zh-CN');
    assert.match(article(catalog, { query: 'paymentservice.pay' }), /非卡支付建单/);
  } finally {
    setLocale(previousLocale);
  }
});

test('nested array searches lead to expanded ancestors and the matching request field', async () => {
  const catalog = await loadContracts();
  const target = 'order.goods[*].goodsName';
  for (const query of ['goodsName', 'order.goods[].goodsName', target]) {
    const hits = article(catalog, { query });
    assert.ok(buttons(hits, { 'data-contract-method': 'pay', 'data-contract-section': 'request', 'data-contract-target': target }).length, query);
  }
  const initial = article(catalog, { method: 'pay' });
  assert.equal(initial.includes(`data-contract-target-row="${target}"`), false);
  const selected = article(catalog, { method: 'pay', section: 'request', target });
  for (const path of ['order', 'order.goods[*]']) {
    assert.ok(buttons(selected, { 'data-contract-expand': path, 'aria-expanded': 'true' }).length, path);
  }
  const row = [...selected.matchAll(/<tr\b[^>]*>/g)].map(([tag]) => tag).find(tag => tag.includes(`data-contract-target-row="${target}"`));
  assert.match(row, /class="[^"]*\bcontract-target\b/);
});

test('fields of a reused model remain reachable through both branches of a recursive contract', () => {
  const object = name => ({ name, type: 'Node', nestedTypes: ['Node'] });
  const model = { name: 'Node', kind: 'model', fields: [{ name: 'label', type: 'String' }, object('parent')] };
  const method = { id: 'inspect', name: 'inspect', service: 'ExampleService', requestType: 'InspectRequest',
    requestFields: [object('first'), object('second')], responseFields: [] };
  const catalog = { methods: [method], models: [model] };
  const hits = article(catalog, { query: 'label' });
  for (const branch of ['first', 'second']) {
    const target = branch + '.label';
    assert.ok(buttons(hits, { 'data-contract-method': 'inspect', 'data-contract-target': target }).length, target);
    const html = article(catalog, { method: 'inspect', target });
    assert.ok(html.includes(`data-contract-target-row="${target}"`));
    assert.equal(buttons(html, { 'data-contract-expand': branch + '.parent' }).length, 0);
    assert.ok(buttons(html, { 'data-contract-model': 'Node', 'data-contract-path': branch + '.parent' }).length);
  }
});

test('new SDK services appear in both navigation layouts and SDK-only entries retain their availability', async () => {
  const catalog = structuredClone(await loadContracts());
  catalog.methods.push({ ...catalog.methods[0], id: 'settle', name: 'settle', service: 'SettlementService' });
  const html = renderContracts(catalog, { method: 'settle' });
  assert.match(html, /<optgroup label="SettlementService">[\s\S]*?<option[^>]*value="method:settle"[^>]*selected/);
  assert.ok(buttons(html, { 'data-contract-method': 'settle', 'aria-current': 'page' }).length);
  const enumPage = renderContracts(catalog, { model: 'CaptureMode' });
  assert.match(enumPage, /<option[^>]*value="model:CaptureMode"[^>]*selected/);
  for (const method of catalog.methods.filter(item => item.availability === 'sdk_only')) {
    assert.match(article(catalog, { method: method.id }), /SDK \u58f0\u660e\uff0c\u672a\u5f00\u653e\u5165\u53e3/);
  }
});

test('nested model pages retain path context and an inline link within the Java generic type', async () => {
  const catalog = await loadContracts();
  const order = article(catalog, { model: 'Order', path: 'order' });
  assert.match(order, /<code>List&lt;<button[^>]*data-contract-model="Good"[^>]*data-contract-path="order\.goods\[\*\]"[^>]*>Good<\/button>&gt;<\/code>/);
  const item = article(catalog, { model: 'Good', path: 'order.goods[*]' });
  assert.ok(item.includes('data-contract-target-row="order.goods[*].goodsName"'));
  assert.ok(buttons(item, { 'data-contract-model': 'Order', 'data-contract-path': 'order', 'data-contract-target': 'order.goods' }).length);
  const inherited = article(catalog, { method: 'pay', model: 'BaseResponse', section: 'response' });
  assert.ok(buttons(inherited, { 'data-contract-back': 'pay', 'data-contract-section': 'response' }).length);
});

test('error descriptions, groups, values and navigation targets escape HTML', async () => {
  const catalog = structuredClone(await loadContracts());
  const codes = catalog.methods.find(method => method.id === 'authorize').resultCodes;
  const payload = '<img src=x onerror="alert(1)">';
  Object.assign(codes.business[0], { api: payload, scenario: payload, note: payload });
  Object.assign(codes.business[0].rows[0], { status: payload, code: payload });
  Object.assign(codes.framework[0], { code: payload, status: payload, meaning: payload, action: payload });
  Object.assign(codes, { scopeNote: payload, source: { business: payload, framework: payload } });
  const html = article(catalog, { method: 'authorize', section: 'errors', group: payload, target: payload });
  assert.equal(html.includes('<img'), false);
  const safe = '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;';
  for (const context of [`<code>${safe}</code>`, `data-contract-code-group="${safe}"`, `data-contract-target-row="${safe}"`]) {
    assert.ok(html.includes(context), context);
  }
});
