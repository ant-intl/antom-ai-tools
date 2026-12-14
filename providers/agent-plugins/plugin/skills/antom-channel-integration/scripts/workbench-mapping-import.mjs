// SPDX-License-Identifier: Apache-2.0

const MAX_SOURCE_BYTES = 128 * 1024;
const MAX_FIELDS = 64;
const MAX_DEPTH = 6;
const MAX_PATH_LENGTH = 140;
const ARRAY_ITEM = Symbol('array element');
const FIELD_TYPES = new Set(['string', 'integer', 'number', 'boolean', 'object', 'array']);
const RESERVED_NAMES = new Set(['__proto__', 'prototype', 'constructor', 'class']);
const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete', 'options', 'head', 'trace'];
const FORMATS = new Set(['auto', 'example', 'schema', 'markdown']);

export class MappingImportError extends Error {
  constructor(message) {
    super(message);
    this.name = 'MappingImportError';
  }
}

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);

/** Import field structure locally without retaining example values or reading references over the network. */
export function parseMappingImport({ source, format = 'auto', direction = 'request', operation } = {}) {
  if (typeof source !== 'string' || Buffer.byteLength(source) > MAX_SOURCE_BYTES || !source.trim()) {
    throw new MappingImportError('请提供不超过 128 KiB 的接口文档或 JSON 示例。');
  }
  if (!FORMATS.has(format) || !['request', 'response'].includes(direction)) {
    throw new MappingImportError('导入格式或报文方向无效。');
  }
  const trimmed = source.trim();
  const fencedJson = format === 'auto' && /^```(?:json)?[\t ]*\r?\n([\s\S]*?)\r?\n```$/i.exec(trimmed);
  const content = fencedJson ? fencedJson[1].trim() : trimmed;
  const collector = newFieldCollector();
  let resolvedFormat = format;
  if (format === 'markdown' || (format === 'auto' && !/^[{\[]/.test(content))) {
    resolvedFormat = 'markdown';
    readMarkdown(content, direction, collector);
  } else {
    let document;
    try { document = JSON.parse(content); }
    catch { throw new MappingImportError('JSON 格式有误，请检查报文或文档。'); }
    if (!object(document)) throw new MappingImportError('请导入以对象为根节点的 JSON，数组可作为对象的字段。');
    if (format === 'auto') resolvedFormat = looksLikeSchema(document) ? 'schema' : 'example';
    if (resolvedFormat === 'example') {
      collector.warn('示例无法确定必填性，导入字段默认为非必填。');
      readExampleRecord(document, [], collector);
    }
    else {
      const resolver = makeResolver(document, collector);
      const selected = isOpenApi(document) ? selectOperation(document, operation, direction, resolver) : { schema: document };
      if (selected.operations) return { format: 'schema', fields: [], warnings: [], operations: selected.operations };
      readSchema(selected.schema, [], false, { collector, resolve: resolver, direction });
    }
  }
  const { fields, warnings } = collector.result();
  if (!fields.length) throw new MappingImportError('没有找到可导入的字段。请检查报文方向、字段路径和类型。');
  return { format: resolvedFormat, fields, warnings };
}

function validSegment(segment) {
  return /^[A-Za-z_][A-Za-z0-9_-]*$/.test(segment) && !RESERVED_NAMES.has(segment.toLowerCase());
}

function formatPath(segments) {
  return segments.reduce((path, segment) => {
    if (segment === ARRAY_ITEM) return path + '[]';
    return path ? `${path}.${segment}` : segment;
  }, '');
}

function parseDocumentPath(path) {
  const withoutRoot = path.replace(/^\$\./, '');
  if (!/^[A-Za-z_][A-Za-z0-9_-]*(?:\[\])*(?:\.[A-Za-z_][A-Za-z0-9_-]*(?:\[\])*)*$/.test(withoutRoot)) return [];
  return withoutRoot.match(/[A-Za-z_][A-Za-z0-9_-]*|\[\]/g).map(part => part === '[]' ? ARRAY_ITEM : part);
}

function newFieldCollector() {
  const fields = new Map();
  const warnings = new Set();
  const warn = message => warnings.add(message);
  return {
    warn,
    full() {
      if (fields.size < MAX_FIELDS) return false;
      warn('只预览前 64 个字段。请截取需要导入的字段。');
      return true;
    },
    path(segments) {
      const path = formatPath(segments);
      if (path && segments.length <= MAX_DEPTH && path.length <= MAX_PATH_LENGTH
        && segments.every(segment => segment === ARRAY_ITEM || validSegment(segment))) return path;
      warn('已跳过路径过深、过长或包含不支持字符的字段。');
      return null;
    },
    add(path, type, required) {
      const existing = fields.get(path);
      if (existing && (existing.type !== type || existing.required !== required)) {
        throw new MappingImportError('同一字段有冲突的类型或必填性，请分别导入相应的报文定义。');
      }
      fields.set(path, { path, type, required });
    },
    result() {
      const resolved = new Map();
      for (const field of fields.values()) {
        const parts = parseDocumentPath(field.path);
        const branch = new Map();
        for (let index = 1; index < parts.length; index++) {
          const path = formatPath(parts.slice(0, index));
          const type = parts[index] === ARRAY_ITEM ? 'array' : 'object';
          const ancestor = fields.get(path) || resolved.get(path);
          if (ancestor && ancestor.type !== type) throw new MappingImportError('父字段类型与子级结构不符，请核对文档。');
          if (!resolved.has(path) && (ancestor || type === 'array' || parts[index - 1] === ARRAY_ITEM)) {
            branch.set(path, ancestor || { path, type, required: false });
          }
        }
        if (!resolved.has(field.path)) branch.set(field.path, field);
        if (resolved.size + branch.size > MAX_FIELDS) {
          warn('只预览前 64 个字段。请截取需要导入的字段。');
          break;
        }
        for (const [path, node] of branch) resolved.set(path, node);
      }
      const paths = [...resolved.keys()];
      for (const field of resolved.values()) {
        if (field.type === 'array' && !resolved.has(`${field.path}[]`)) {
          warn('部分数组的元素结构无法确定，请在字段树中补全。');
        }
        if (field.type === 'object' && !paths.some(path => path.startsWith(`${field.path}.`))) {
          warn('部分对象没有可导入的子字段，请在字段树中补全。');
        }
      }
      return { fields: [...resolved.values()], warnings: [...warnings] };
    },
  };
}

function exampleType(value) {
  if (value === null || (typeof value === 'number' && !Number.isFinite(value))) return null;
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'number' && Number.isInteger(value)) return 'integer';
  return typeof value;
}

function exampleShape(value, depth) {
  const type = exampleType(value);
  if (!type || depth === 0) return type;
  if (type === 'object') {
    const properties = Object.keys(value).sort().map(key => [key, exampleShape(value[key], depth - 1)]);
    return ['object', properties];
  }
  if (type === 'array') return ['array', uniformExampleShape(value, depth - 1)];
  return type;
}

function uniformExampleShape(values, depth) {
  if (!values.length) return null;
  const first = exampleShape(values[0], depth);
  if (first === null) return null;
  for (let index = 1; index < values.length; index++) {
    if (!sameJson(first, exampleShape(values[index], depth))) return null;
  }
  return first;
}

function readExampleRecord(record, parents, collector) {
  for (const [name, value] of Object.entries(record)) {
    if (collector.full()) break;
    readExampleValue(value, [...parents, name], collector);
  }
}

function readExampleValue(value, path, collector) {
  const fieldPath = collector.path(path);
  if (!fieldPath) return;
  const type = exampleType(value);
  if (!type) {
    collector.warn('已跳过 null 或无法确定类型的字段，请按接口约定补录。');
    return;
  }
  collector.add(fieldPath, type, false);
  if (type === 'object') readExampleRecord(value, path, collector);
  if (type === 'array' && !collector.full()) {
    if (!value.length || path.length >= MAX_DEPTH || !uniformExampleShape(value, MAX_DEPTH - path.length - 1)) return;
    readExampleValue(value[0], [...path, ARRAY_ITEM], collector);
  }
}

function isOpenApi(document) {
  return typeof document.openapi === 'string' && /^3\.\d+(?:\.\d+)?$/.test(document.openapi) && object(document.paths);
}

function looksLikeSchema(document) {
  if (isOpenApi(document) || typeof document.$schema === 'string' || typeof document.$ref === 'string' || Array.isArray(document.allOf)) return true;
  if (!object(document.properties)) return false;
  return document.type === 'object' || Object.values(document.properties).every(property => property === true || property === false ||
    (object(property) && (typeof property.type === 'string' || Array.isArray(property.type) || typeof property.$ref === 'string' || object(property.properties))));
}

function makeResolver(document, collector) {
  const cached = new Map();
  return function resolve(node) {
    const visited = new Set();
    while (object(node) && typeof node.$ref === 'string') {
      const pointer = node.$ref;
      if (visited.size >= 20 || visited.has(pointer)) {
        collector.warn('已跳过循环引用的字段。');
        return undefined;
      }
      visited.add(pointer);
      if (!pointer.startsWith('#/')) {
        collector.warn('已跳过非文档内引用。请粘贴引用字段的本地定义。');
        return undefined;
      }
      if (!cached.has(pointer)) cached.set(pointer, atPointer(document, pointer));
      node = cached.get(pointer);
      if (node === undefined) collector.warn('已跳过无法解析的文档内引用。');
    }
    return node;
  };
}

function atPointer(document, pointer) {
  let reference;
  try { reference = decodeURIComponent(pointer.slice(2)); }
  catch { return undefined; }
  return reference.split('/').reduce((node, token) => {
    const name = token.replace(/~1/g, '/').replace(/~0/g, '~');
    if (node === null || typeof node !== 'object' || !Object.hasOwn(node, name)) return undefined;
    return node[name];
  }, document);
}

function selectOperation(document, selectedId, direction, resolve) {
  const operations = [];
  for (const [path, definition] of Object.entries(document.paths)) {
    const endpoint = resolve(definition);
    if (!/^\/[A-Za-z0-9_/%{}.+~-]{0,159}$/.test(path) || !object(endpoint)) continue;
    for (const method of HTTP_METHODS) {
      if (!object(endpoint[method])) continue;
      const id = `${method.toUpperCase()} ${path}`;
      operations.push({ id, label: id, definition: endpoint[method] });
    }
  }
  if (!operations.length) throw new MappingImportError('OpenAPI 文档中没有可选择的接口。');
  if (operations.length > 100) throw new MappingImportError('接口数量过多，请截取需要导入的 OpenAPI 接口定义。');
  if (!selectedId && operations.length > 1) return { operations: operations.map(({ id, label }) => ({ id, label })) };
  const chosen = selectedId ? operations.find(item => item.id === selectedId) : operations[0];
  if (!chosen) throw new MappingImportError('请选择当前 OpenAPI 文档中的接口。');
  const { definition } = chosen;
  if (direction === 'request') {
    const schema = jsonContentSchema(resolve(definition.requestBody));
    if (!schema) throw new MappingImportError('此接口没有 JSON 请求体定义。');
    return { schema };
  }
  const responses = object(definition.responses) ? definition.responses : {};
  const candidates = Object.keys(responses).filter(status => /^2(?:\d{2}|XX)$/i.test(status));
  const schemas = candidates.map(status => jsonContentSchema(resolve(responses[status]))).filter(Boolean);
  if (!schemas.length) throw new MappingImportError('此接口没有可导入的 JSON 成功响应定义。');
  const first = resolve(schemas[0]);
  if (!first) throw new MappingImportError('此接口的响应引用无法解析，请导入所需响应的本地 Schema。');
  if (schemas.some(schema => !sameJson(resolve(schema), first))) {
    throw new MappingImportError('此接口有多个不同的成功响应定义，请单独导入所需响应的 JSON Schema。');
  }
  return { schema: first };
}

function jsonContentSchema(message) {
  if (!object(message?.content)) return undefined;
  if (message.content['application/json']?.schema) return message.content['application/json'].schema;
  const options = Object.entries(message.content)
    .filter(([type, entry]) => /(?:^application\/json$|\+json$)/i.test(type.split(';')[0].trim()) && entry?.schema)
    .map(([, entry]) => entry.schema);
  if (options.length > 1) throw new MappingImportError('存在多个 JSON 媒体类型，请单独导入所需的 JSON Schema。');
  return options[0];
}

function sameJson(left, right) {
  const pending = [[left, right]];
  let examined = 0;
  while (pending.length) {
    if (++examined > 4096) return false;
    const [a, b] = pending.pop();
    if (a === b) continue;
    if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
    const keys = Object.keys(a);
    if (Object.keys(b).length !== keys.length) return false;
    for (const key of keys) {
      if (!Object.hasOwn(b, key)) return false;
      pending.push([a[key], b[key]]);
    }
  }
  return true;
}

function schemaType(schema) {
  const types = Array.isArray(schema.type) ? [...new Set(schema.type)].filter(type => type !== 'null') : [schema.type];
  if (types.length === 1 && FIELD_TYPES.has(types[0])) return types[0];
  if (schema.type !== undefined) return undefined;
  if (object(schema.properties) || Array.isArray(schema.allOf)) return 'object';
  if (object(schema.items)) return 'array';
  return undefined;
}

function schemaProperties(schema, resolve, collector) {
  const visited = new Set();
  const properties = new Map();
  const required = new Set();
  function merge(current, ancestors) {
    if (ancestors.includes(current)) { collector.warn('已跳过循环引用的字段。'); return; }
    if (visited.has(current)) return;
    if (ancestors.length >= 16 || visited.size >= 256) throw new MappingImportError('组合 Schema 过于复杂，请截取需要导入的字段定义。');
    visited.add(current);
    for (const name of Array.isArray(current.required) ? current.required : []) required.add(name);
    for (const [name, field] of Object.entries(object(current.properties) ? current.properties : {})) {
      if (!properties.has(name)) properties.set(name, []);
      properties.get(name).push(field);
    }
    if (Array.isArray(current.allOf)) {
      for (const definition of current.allOf) {
        const part = resolve(definition);
        if (object(part) && schemaType(part) === 'object') merge(part, [...ancestors, current]);
        else collector.warn('已跳过无法识别的组合 Schema，请核对字段。');
      }
    }
  }
  merge(schema, []);
  return { properties, required };
}

function readSchema(raw, parents, required, context, ancestors = []) {
  const { collector, resolve, direction } = context;
  const schema = resolve(raw);
  if (!object(schema) || ancestors.includes(schema)) {
    collector.warn(ancestors.includes(schema) ? '已跳过循环引用的字段。' : '已跳过无法确定类型的 Schema 字段。');
    return;
  }
  const type = schemaType(schema);
  if (!type || (type !== 'object' && !parents.length)) {
    if (!parents.length) {
      if (Array.isArray(schema.anyOf) || Array.isArray(schema.oneOf)) {
        throw new MappingImportError('Schema 包含多个备选结构，请导入所需分支。');
      }
      throw new MappingImportError('请导入描述 JSON 对象的 Schema。');
    }
    collector.warn('已跳过无法确定单一类型的 Schema 字段。');
    return;
  }
  const readOnly = schema.readOnly === true || raw?.readOnly === true;
  const writeOnly = schema.writeOnly === true || raw?.writeOnly === true;
  if (parents.length && ((direction === 'request' && readOnly) || (direction === 'response' && writeOnly))) return;
  const nullable = schema.nullable === true || raw?.nullable === true || (Array.isArray(schema.type) && schema.type.includes('null'));
  if (required && nullable) collector.warn('允许空值的必填字段已设为非必填，请核对实际约定。');
  if (Array.isArray(schema.anyOf) || Array.isArray(schema.oneOf)) collector.warn('备选 Schema 分支需要单独导入。');
  const applicableRequired = required && !nullable;
  if (parents.length) {
    const path = collector.path(parents);
    if (!path) return;
    collector.add(path, type, applicableRequired);
  }
  if (type === 'array') {
    const tuple = Array.isArray(schema.items) || (Array.isArray(schema.prefixItems) && schema.prefixItems.length > 0);
    if (!tuple && object(schema.items) && !collector.full()) {
      readSchema(schema.items, [...parents, ARRAY_ITEM], false, context, [...ancestors, schema]);
    }
    return;
  }
  if (type !== 'object') return;
  const parts = schemaProperties(schema, resolve, collector);
  // An array element has no required flag. Named members can still be required within each element.
  const requiredAncestor = !parents.length || applicableRequired || (parents.at(-1) === ARRAY_ITEM && !nullable);
  for (const [name, definitions] of parts.properties) {
    if (collector.full()) break;
    if (definitions.length > 1 && !definitions.every(item => sameJson(item, definitions[0]))) {
      throw new MappingImportError('组合 Schema 中存在不同的同名字段定义，请先合并需导入的字段。');
    }
    const childRequired = parts.required.has(name);
    if (childRequired && !requiredAncestor) collector.warn('可选父对象中的条件必填字段已设为非必填，请核对实际约定。');
    readSchema(definitions[0], [...parents, name], requiredAncestor && childRequired, context, [...ancestors, schema]);
  }
}

const TABLE_HEADERS = {
  path: new Set(['path', 'field', 'fieldname', 'name', 'parameter', 'parametername', 'param', 'key', '字段', '字段路径', '字段名', '字段名称', '参数', '参数名', '参数名称', '变量名']),
  type: new Set(['type', 'datatype', 'fieldtype', 'parametertype', '类型', '数据类型', '字段类型', '参数类型']),
  required: new Set(['required', 'mandatory', 'isrequired', '必填', '是否必填', '必须', '是否必须', '必选', '是否必选']),
  direction: new Set(['direction', 'inout', '方向', '出入参', '输入输出']),
};
const MARKDOWN_TYPES = {
  string: 'string', str: 'string', text: 'string', char: 'string', varchar: 'string', '字符串': 'string',
  integer: 'integer', int: 'integer', int32: 'integer', int64: 'integer', long: 'integer', bigint: 'integer', '整数': 'integer', '整型': 'integer',
  number: 'number', decimal: 'number', bigdecimal: 'number', float: 'number', double: 'number', '数字': 'number', '数值': 'number', '小数': 'number',
  boolean: 'boolean', bool: 'boolean', '布尔': 'boolean', '布尔值': 'boolean',
  object: 'object', map: 'object', jsonobject: 'object', '对象': 'object', '字典': 'object',
  array: 'array', list: 'array', jsonarray: 'array', '数组': 'array', '列表': 'array',
};

function cleanCell(value) {
  return String(value ?? '').replace(/\\\|/g, '|').trim().replace(/^(`+|\*\*|\*)(.*?)\1$/, '$2').trim();
}

function headingRole(label) {
  if (/\b(headers?|path parameters?|query parameters?|error codes?|status codes?)\b|请求头|响应头|报文头|路径参数|查询参数|错误码|状态码/i.test(label)) return 'ignore';
  const request = /\b(requests?|input|payload)\b|请求|入参|输入/.test(label.toLowerCase());
  const response = /\b(responses?|output|result fields?)\b|响应|应答|返回|出参|输出/.test(label.toLowerCase());
  if (request && !response) return 'request';
  if (response && !request) return 'response';
  return undefined;
}

function tableCells(line) {
  return line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/).map(cleanCell);
}

function fieldColumns(line) {
  const keys = tableCells(line).map(cell => cell.toLowerCase().replace(/(?:（[^）]+）|\([^)]*\))$/, '').replace(/[\s_-]/g, ''));
  return Object.fromEntries(Object.entries(TABLE_HEADERS).map(([name, aliases]) => [name, keys.findIndex(key => aliases.has(key))]));
}

function parseMarkdownFields(lines) {
  const headings = [];
  const tables = [];
  let withinCode = false;
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (/^\s*(?:```|~~~)/.test(line)) { withinCode = !withinCode; continue; }
    if (withinCode) continue;
    const heading = /^\s{0,3}(#{1,6})\s+(.+)$/.exec(line);
    if (heading) {
      const level = heading[1].length;
      while (headings.length && headings.at(-1).level >= level) headings.pop();
      headings.push({ level, role: headingRole(heading[2]), id: index });
      continue;
    }
    if (!line.includes('|') || !lines[index + 1]?.includes('|')) continue;
    const separator = tableCells(lines[index + 1]);
    if (separator.length !== tableCells(line).length || !separator.every(cell => /^:?-{3,}:?$/.test(cell))) continue;
    const columns = fieldColumns(line);
    if (columns.path === -1 || columns.type === -1) continue;
    index += 2;
    const rows = [];
    while (index < lines.length && lines[index].includes('|')) {
      const cells = tableCells(lines[index]);
      if (cells.length === separator.length) rows.push(cells);
      index++;
    }
    index--;
    const role = headings.findLast(section => section.role);
    const section = role?.role && headings.find(heading => heading.role === role.role);
    tables.push({ columns, rows, role: role?.role, section: section?.id });
  }
  return tables;
}

function readMarkdown(content, direction, collector) {
  const tables = parseMarkdownFields(content.split(/\r?\n/)).filter(table => table.role !== 'ignore');
  const categorized = tables.some(table => table.role || table.columns.direction !== -1);
  const chosen = tables.filter(table => table.role === direction || (!table.role && (!categorized || table.columns.direction !== -1)));
  if (new Set(chosen.filter(table => table.role).map(table => table.section)).size > 1) {
    throw new MappingImportError('文档包含多个同方向的接口字段表，请截取要导入的一个接口。');
  }
  for (const table of chosen) {
    if (table.columns.required === -1) collector.warn('未声明必填性的字段默认为非必填。');
    for (const cells of table.rows) {
      if (collector.full()) break;
      const { path: pathColumn, type: typeColumn, required: requiredColumn, direction: directionColumn } = table.columns;
      if (directionColumn !== -1 && headingRole(cells[directionColumn]) !== direction) continue;
      const segments = parseDocumentPath(cells[pathColumn]);
      const path = collector.path(segments);
      const type = markdownType(cells[typeColumn]);
      if (!path) continue;
      if (!type) { collector.warn('已跳过类型无法识别的字段，请按接口约定补录。'); continue; }
      const requiredValue = (cells[requiredColumn] || '').toLowerCase();
      const required = /^(?:required|mandatory|true|yes|y|1|是|必填|必须|必选|✔|✓)$/.test(requiredValue);
      if (!required && requiredValue && !/^(?:optional|false|no|n|0|否|可选|非必填|-)$/i.test(requiredValue)) {
        collector.warn('条件必填或其他特殊必填规则需要手工确认。');
      }
      collector.add(path, type, segments.at(-1) !== ARRAY_ITEM && required);
      if (type === 'array') addMarkdownArrayItems(cells[typeColumn], segments, collector);
    }
  }
}

function markdownType(value) {
  const normalized = value.toLowerCase().replace(/\s/g, '').replace(/[（(]\d+(?:,\d+)?[）)]$/, '');
  if (/\[\]$/.test(normalized) || /^(?:array|list)</.test(normalized)) return 'array';
  if (/^(?:map|object)</.test(normalized)) return 'object';
  return Object.hasOwn(MARKDOWN_TYPES, normalized) ? MARKDOWN_TYPES[normalized] : undefined;
}

function addMarkdownArrayItems(declaration, segments, collector) {
  const normalized = declaration.trim();
  const itemDeclaration = normalized.endsWith('[]') ? normalized.slice(0, -2)
    : /^(?:array|list)\s*<(.+)>$/i.exec(normalized)?.[1];
  if (!itemDeclaration || collector.full()) return;
  const type = markdownType(itemDeclaration);
  if (!type) return;
  const children = [...segments, ARRAY_ITEM];
  const path = collector.path(children);
  if (!path) return;
  collector.add(path, type, false);
  if (type === 'array') addMarkdownArrayItems(itemDeclaration, children, collector);
}
