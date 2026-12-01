// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import test from 'node:test';
import { MappingImportError, parseMappingImport } from './workbench-mapping-import.mjs';

const field = (path, type, required = false) => ({ path, type, required });

test('pasted JSON code blocks use the same automatic detection as local JSON files', () => {
  for (const example of [{ order: { id: 'example' } }, { type: 'object', properties: { sequence: { type: 'integer' } } }]) {
    const source = JSON.stringify(example);
    assert.deepEqual(parseMappingImport({ source: ['```json', source, '```'].join('\n') }), parseMappingImport({ source }));
  }
});

test('JSON examples extract nested types without retaining the example values or guessing requiredness', () => {
  const source = `{"order":{"id":"never-retain-value","count":15,"active":true,"price":0.2},"items":[{"internal":"not-exported"},3],"empty":null,"_code":"synthetic","a.b":"ignored","__proto__":{"bad":12}}`;
  const data = parseMappingImport({ source });
  assert.equal(data.format, 'example');
  assert.deepEqual(data.fields, [field('order', 'object'), field('order.id', 'string'), field('order.count', 'integer'),
    field('order.active', 'boolean'), field('order.price', 'number'), field('items', 'array'), field('_code', 'string')]);
  assert.ok(data.warnings.some(value => /非必填/.test(value)));
  assert.ok(data.warnings.some(value => /数组/.test(value)));
  assert.ok(data.warnings.some(value => /null/.test(value)));
  assert.doesNotMatch(JSON.stringify(data), /never-retain-value|not-exported|synthetic|__proto__/);
  assert.throws(() => parseMappingImport({ source: '[{"id":123}]' }), MappingImportError);
  assert.throws(() => parseMappingImport({ source: '{"invalidRawValue":"unclosed' }), error =>
    error instanceof MappingImportError && !error.message.includes('invalidRawValue'));
});

test('JSON Schema preserves only unconditional nonnull requiredness and skips references without local shapes', () => {
  const schema = {
    $schema: 'https://json-schema.org/draft/2020-12/schema', type: 'object', required: ['metadata', 'reference', 'nullable'],
    properties: {
      metadata: { allOf: [{ $ref: '#/$defs/Meta' }, { type: 'object', properties: { sequence: { type: 'integer' } } }] },
      optional: { $ref: '#/$defs/Meta' }, reference: { type: 'string', readOnly: true },
      nullable: { type: ['number', 'null'] }, opaque: { $ref: 'https://invalid.example/referenced.json' },
      data: { type: ['number', 'string'] },
    },
    $defs: { Meta: { type: 'object', required: ['id'], properties: { id: { type: 'string' } } } },
  };
  const source = JSON.stringify(schema);
  const data = parseMappingImport({ source });
  assert.equal(data.format, 'schema');
  assert.deepEqual(data.fields, [field('metadata', 'object', true), field('metadata.id', 'string', true),
    field('metadata.sequence', 'integer'), field('optional', 'object'), field('optional.id', 'string'), field('nullable', 'number')]);
  assert.ok(data.warnings.some(value => value.includes('非文档内引用')));
  assert.ok(data.warnings.some(value => value.includes('条件必填')));
  assert.doesNotMatch(JSON.stringify(data), /invalid\.example/);
  assert.ok(parseMappingImport({ source, direction: 'response' }).fields.some(item => item.path === 'reference' && item.required));
});

test('JSON example arrays import consistent element trees and leave empty or heterogeneous elements unresolved', () => {
  const source = JSON.stringify({
    items: [{ reference: 'first-example', flags: [true, false] }, { flags: [true], reference: 'second-example' }],
    matrix: [[1, 2], [3]],
    empty: [],
    mixed: [{ reference: 'one-example' }, { active: true }],
    nullable: [null, 'uncertain-example'],
  });
  const data = parseMappingImport({ source });
  assert.deepEqual(data.fields, [
    field('items', 'array'), field('items[]', 'object'), field('items[].reference', 'string'),
    field('items[].flags', 'array'), field('items[].flags[]', 'boolean'),
    field('matrix', 'array'), field('matrix[]', 'array'), field('matrix[][]', 'integer'),
    field('empty', 'array'), field('mixed', 'array'), field('nullable', 'array'),
  ]);
  assert.match(data.warnings.join('\n'), /数组的元素结构无法确定/);
  assert.doesNotMatch(JSON.stringify(data), /first-example|second-example|one-example|uncertain-example/);
});

test('arrays in Schema resolve local item definitions and preserve requirements within each element', () => {
  const schema = { type: 'object', properties: {
    items: { type: 'array', items: { $ref: '#/$defs/Item' } },
    matrix: { type: 'array', items: { type: 'array', items: { type: 'number' } } },
    tuple: { type: 'array', prefixItems: [{ type: 'number' }, { type: 'string' }] },
  }, $defs: { Item: { type: 'object', required: ['reference', 'returned', 'sent'], properties: {
    reference: { type: 'string' }, returned: { type: 'boolean', readOnly: true }, sent: { type: 'boolean', writeOnly: true },
  } } } };
  const source = JSON.stringify(schema);
  const { fields, warnings } = parseMappingImport({ source });
  assert.deepEqual(fields, [field('items', 'array'), field('items[]', 'object'), field('items[].reference', 'string', true),
    field('items[].sent', 'boolean', true), field('matrix', 'array'), field('matrix[]', 'array'), field('matrix[][]', 'number'), field('tuple', 'array')]);
  assert.match(warnings.join('\n'), /数组的元素结构无法确定/);
  const response = parseMappingImport({ source, direction: 'response' });
  assert.ok(response.fields.some(item => item.path === 'items[].returned' && item.required));
  assert.ok(!response.fields.some(item => item.path === 'items[].sent'));
});

test('OpenAPI operation selection is explicit and conflicting successful response schemas do not merge', () => {
  const json = schema => ({ content: { 'application/json': { schema } } });
  const schema = { type: 'object', required: ['id'], properties: { id: { type: 'string' } } };
  const spec = {
    openapi: '3.0.3', paths: {
      '/one': { post: { requestBody: { $ref: '#/components/requestBodies/Order' }, responses: { 200: json(schema), 201: json({ ...schema, properties: { other: { type: 'string' } } }) } } },
      '/two': { get: { responses: { 200: json(schema), 204: {} } } },
    }, components: { requestBodies: { Order: json(schema) } },
  };
  const source = JSON.stringify(spec);
  assert.deepEqual(parseMappingImport({ source }).operations, [{ id: 'POST /one', label: 'POST /one' }, { id: 'GET /two', label: 'GET /two' }]);
  assert.deepEqual(parseMappingImport({ source, operation: 'POST /one' }).fields, [field('id', 'string', true)]);
  assert.deepEqual(parseMappingImport({ source, operation: 'GET /two', direction: 'response' }).fields, [field('id', 'string', true)]);
  assert.throws(() => parseMappingImport({ source, operation: 'POST /one', direction: 'response' }), /多个不同/);
  assert.throws(() => parseMappingImport({ source, operation: 'GET /gone' }), /请选择/);
});

test('Markdown field tables select the requested side and exclude header fields, invalid paths and raw note content', () => {
  const source = [
    '# API', '## 请求参数', '| 字段名 | 类型 | 是否必填 | 说明 |', '| --- | --- | --- | --- |',
    '| `order.id` | String(32) | 是 | `secret-synthetic-note` |', '| `__proto__` | String | 否 | skipped |',
    '| _request_id | 整数 | 可选 | identity |', '### 请求头', '| Field | Type |', '| --- | --- |', '| Authorization | String |',
    '## Response Body', '| Path | Data Type | Required |', '| --- | --- | --- |',
    '| `$.data.id` | string | yes |', '| history | List<String> | no |', '| `rows[].name` | String | yes |', '| result | unknown | no |',
  ].join('\n');
  assert.deepEqual(parseMappingImport({ source }).fields, [field('order.id', 'string', true), field('_request_id', 'integer')]);
  const response = parseMappingImport({ source, direction: 'response' });
  assert.deepEqual(response.fields, [field('data.id', 'string', true), field('history', 'array'), field('history[]', 'string'),
    field('rows', 'array'), field('rows[]', 'object'), field('rows[].name', 'string', true)]);
  assert.doesNotMatch(JSON.stringify(response), /secret-synthetic-note|Authorization/);
  assert.throws(() => parseMappingImport({ source: '这段文档没有字段表。' }), MappingImportError);
});

test('import limits payloads and field count, and skips recursive references and deep paths', () => {
  const sample = Object.fromEntries(Array.from({ length: 66 }, (_, index) => [`id_${index}`, index]));
  const data = parseMappingImport({ source: JSON.stringify(sample) });
  assert.equal(data.fields.length, 64);
  assert.ok(data.warnings.some(value => value.includes('64')));
  assert.throws(() => parseMappingImport({ source: '空'.repeat(45_000) }), /128 KiB/);
  const schema = { type: 'object', properties: { cyclic: { $ref: '#/$defs/Tree' } }, $defs: {
    Tree: { properties: { self: { $ref: '#/$defs/Tree' }, id: { type: 'string' } } },
  } };
  const tree = parseMappingImport({ source: JSON.stringify(schema) });
  assert.deepEqual(tree.fields, [field('cyclic', 'object'), field('cyclic.id', 'string')]);
  assert.ok(tree.warnings.some(value => value.includes('循环引用')));
  const deep = parseMappingImport({ source: '{"a":{"b":{"c":{"d":{"e":{"f":{"g":0}}}}}}}' });
  assert.equal(deep.fields.at(-1).path, 'a.b.c.d.e.f');
  const nestedArrays = parseMappingImport({ source: '{"a":[[[[[[{"reference":5}]]]]]]}' });
  assert.equal(nestedArrays.fields.at(-1).path, 'a[][][][][]');
  assert.ok(nestedArrays.warnings.some(value => value.includes('补全')));

  const definitions = { Size: { properties: { value: { type: 'integer' } } } };
  let previous = 'Size';
  for (let index = 0; index < 12; index++) {
    const name = `Level${index}`;
    definitions[name] = { allOf: Array.from({ length: 8 }, () => ({ $ref: `#/$defs/${previous}` })) };
    previous = name;
  }
  const repeated = { $ref: `#/$defs/${previous}`, $defs: definitions };
  assert.deepEqual(parseMappingImport({ source: JSON.stringify(repeated) }).fields, [field('value', 'integer')]);
});
