import { readFileSync } from 'node:fs';
import { arrayMappingConflict, isMappableFieldPath, mappingPathParts } from '../assets/workbench/mapping-array-rules.mjs';
import { directionStatus, mappingDirections as directions, planStatus, routeKeys, sameRoute, savesDirection } from '../assets/workbench/mapping-directions.mjs';
import { isSharedPaymentSpi } from '../assets/workbench/scope-options.mjs';
import { DomainError } from './workbench-model.mjs';
import { isMappingRecommendation } from './workbench-mapping-recommend.mjs';

let sdkModels;
const scalarTypes = {
  String: ['string', 'integer', 'number', 'boolean'],
  int: ['integer', 'number', 'string'], Integer: ['integer', 'number', 'string'],
  long: ['integer', 'number', 'string'], Long: ['integer', 'number', 'string'],
  boolean: ['boolean', 'string'], Boolean: ['boolean', 'string'],
};
const fieldTypes = new Set(['string', 'integer', 'number', 'boolean', 'object', 'array']);
const modes = new Set(['draft', 'confirmed', 'manual']);


export function mappingFields(method) {
  sdkModels ??= JSON.parse(readFileSync(new URL('./aci-cli/src/main/resources/mapping-sdk-fields.json', import.meta.url), 'utf8'));
  return {
    request: method.id.startsWith('notify')
      ? [{ path: 'responseText', type: 'String', types: ['string'] }] : scalarFields(method.requestType),
    response: scalarFields(method.responseType),
  };
}

function scalarFields(model, parents = [], visited = new Set()) {
  if (parents.length >= 6 || visited.has(model) || !Object.hasOwn(sdkModels, model)) return [];
  const nextVisited = new Set(visited).add(model);
  return Object.entries(sdkModels[model].fields).flatMap(([name, type]) => {
    const segments = [...parents, name];
    const path = segments.join('.');
    if (!isMappableFieldPath(path)) return [];
    if (Object.hasOwn(scalarTypes, type)) return [{ path, type, types: scalarTypes[type] }];
    const element = /^List<([A-Za-z_][A-Za-z0-9_]*)>$/.exec(type)?.[1];
    if (element) {
      if (path.includes('[]')) return [];
      return scalarFields(element, [...parents, `${name}[]`], nextVisited);
    }
    return scalarFields(type, segments, nextVisited);
  });
}

function fieldLabel(path) {
  return path.replace(/\[\]/g, '.数组元素').split('.').join(' › ');
}

function textField(value, label, maximum) {
  if (typeof value !== 'string' || value.trim().length > maximum || /[\x00-\x1f\x7f]/.test(value)) {
    throw new DomainError(`${label}格式不正确`);
  }
  return value.trim();
}

function branchId(method, routeKey = 'DEFAULT') {
  return method + '/' + routeKey;
}

function branchDesign(item) {
  const routeKey = item.routeKey === undefined ? 'DEFAULT' : item.routeKey;
  if (!routeKeys.includes(routeKey)) throw new DomainError('请选择 DEFAULT 或 V1 至 V9 路由');
  const result = {};
  if (routeKey !== 'DEFAULT') result.routeKey = routeKey;
  if (item.paymentFamily != null) {
    const valid = (item.paymentFamily === 'card' && routeKey === 'DEFAULT') || (item.paymentFamily === 'non-card' && routeKey === 'V1');
    if (!valid || !isSharedPaymentSpi(item.method)) throw new DomainError('支付类型与 SPI 映射分支不匹配');
    result.paymentFamily = item.paymentFamily;
  }
  for (const field of ['serviceUrl', 'sandboxServiceUrl']) {
    const url = textField(item[field] ?? '', field, 2048);
    if (!url) continue;
    if (item.method.startsWith('notify')) throw new DomainError('通知按本地协议分支处理，无需配置出口 URL');
    let parsed;
    try { parsed = new URL(url); } catch { throw new DomainError(field + ' 需要完整 HTTP(S) URL'); }
    if (!['http:', 'https:'].includes(parsed.protocol) || !/^https?:\/\//i.test(url) || parsed.username || parsed.password || parsed.hash) {
      throw new DomainError(field + ' 需要不含凭据及片段的完整 HTTP(S) URL');
    }
    result[field] = url;
  }
  for (const field of ['matchRule', 'security']) {
    const value = item[field] ?? '';
    if (typeof value !== 'string' || value.length > 2000 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value)) throw new DomainError('路由或安全规则格式无效');
    if (value.trim()) result[field] = value.trim();
  }
  const reuse = item.reuseMapping ?? {};
  if (typeof reuse !== 'object' || Array.isArray(reuse) || Object.entries(reuse)
    .some(([side, flag]) => !directions.includes(side) || typeof flag !== 'boolean')) throw new DomainError('映射复用配置无效');
  if (directions.some(side => reuse[side])) {
    if (routeKey === 'DEFAULT') throw new DomainError('仅命名路由可以复用 DEFAULT 映射');
    result.reuseMapping = Object.fromEntries(directions.map(side => [side, reuse[side] === true]));
  }
  return result;
}

export function normalizeInterfaceMapping(input, methods, catalog, previous) {
  const directional = input?.schemaVersion === 2;
  if ((!directional && (input?.schemaVersion !== undefined || !modes.has(input?.status)))
    || !Array.isArray(input?.interfaces) || input.interfaces.length > methods.length * (directional ? routeKeys.length : 1)) {
    throw new DomainError('请填写当前接入范围内的机构接口');
  }
  const active = input.saveDirection;
  if (active !== undefined && (!directional || !methods.includes(active?.method) || !directions.includes(active?.side)
    || !input.interfaces.some(item => sameRoute(item, active)))) {
    throw new DomainError('请选择当前接口的报文方向');
  }
  const records = new Map();
  const contracts = new Map(catalog.methods.map(method => [method.id, method]));
  for (const item of input.interfaces) {
    const method = item?.method;
    const key = branchId(method, item?.routeKey);
    if (!methods.includes(method) || records.has(key) || !contracts.has(method)) throw new DomainError('接口或路由重复，或不在当前 SPI 范围内');
    if (!directional && item.routeKey && item.routeKey !== 'DEFAULT') throw new DomainError('多路由需要按报文方向保存');
    const name = textField(item.name, `${method} 的机构接口名称`, 160);
    const fields = contracts.get(method).mappingFields;
    const prior = previous?.interfaces?.find(entry => sameRoute(entry, item));
    const normalized = { method, name, ...branchDesign({...item, paymentFamily: prior?.paymentFamily ?? item.paymentFamily}) };
    if (directional) normalized.directionStatus={};
    for (const direction of directions) {
      if (normalized.reuseMapping?.[direction]) {
        if (item[direction]?.length) throw new DomainError('复用 DEFAULT 的方向不可同时保存分支字段');
        normalized[direction] = [];
        normalized.directionStatus[direction] = 'draft';
        continue;
      }
      let status = directional ? item.directionStatus?.[direction] : input.status;
      const edited = active && savesDirection(item,prior,direction,active);
      if (active) status = !edited && directionStatus(previous,prior,direction)==='confirmed' ? 'confirmed' : 'draft';
      if (directional && !modes.has(status)) throw new DomainError(`${method} 的报文方向状态无效`);
      const rows = normalizeFields(item[direction], fields[direction], method, direction,
        directional ? edited || status === 'confirmed' : status !== 'draft');
      if (edited && rows.some(field=>field.aisField)) status='confirmed';
      if (directional && status === 'confirmed' && !rows.some(field=>field.aisField)) {
        throw new DomainError(`${method} 当前方向至少需要一条字段映射`);
      }
      normalized[direction] = rows;
      if (directional) normalized.directionStatus[direction] = status;
    }
    if (!directional && input.status === 'confirmed' && !name && directions.some(direction => normalized[direction].length)) {
      throw new DomainError(`请填写 ${method} 对应的机构接口名称`);
    }
    if (directional || name || directions.some(direction => normalized[direction].length)) records.set(key, normalized);
  }
  const interfaces = methods.flatMap(method => routeKeys.map(key => records.get(branchId(method, key))).filter(Boolean));
  if (directional) {
    const baseline=rebaseInterfaceMapping(active ? previous : undefined,methods,methods);
    const all = methods.flatMap(method => [
      records.get(branchId(method)) ?? baseline.interfaces.find(item => item.method === method && (item.routeKey ?? 'DEFAULT') === 'DEFAULT'),
      ...interfaces.filter(item => item.method === method && item.routeKey),
    ]);
    return {schemaVersion:2, status:planStatus(all), interfaces:all, ...(previous?.familyDrafts ? {familyDrafts:previous.familyDrafts} : {})};
  }
  if (input.status === 'confirmed' && !interfaces.some(item => directions.some(direction => item[direction].some(row => row.aisField)))) {
    throw new DomainError('请至少保存一条字段映射');
  }
  return { status: input.status, interfaces, ...(previous?.familyDrafts ? {familyDrafts:previous.familyDrafts} : {}) };
}

// Preserve inherited field values before changing the default route's payment family.
function materializeInherited(branch, base) {
  if (!branch.reuseMapping) return branch;
  const own = {...branch, directionStatus:{...branch.directionStatus}};
  for (const side of directions) if (branch.reuseMapping[side]) {
    own[side] = structuredClone(base[side]);
    own.directionStatus[side] = base.directionStatus[side];
  }
  delete own.reuseMapping;
  return own;
}

function hasMappingDesign(row) {
  return row && (row.name || row.serviceUrl || row.sandboxServiceUrl || row.matchRule || row.security || row.reuseMapping
    || directions.some(side => row[side].length || row.directionStatus[side] !== 'draft'));
}

// The caller only passes mappings from the same institution.
export function rebaseInterfaceMapping(previous, oldMethods, newMethods, oldScope, newScope) {
  const familyDrafts = Object.fromEntries(Object.entries(previous?.familyDrafts ?? {}).filter(([id]) => newMethods.includes(id)));
  const interfaces = newMethods.flatMap(method => {
    const retained = oldMethods.includes(method);
    const saved = retained ? (previous?.interfaces ?? []).filter(item => item.method === method) : [];
    const fresh = () => ({method, name:'', request:[], response:[], directionStatus:{request:'draft',response:'draft'}});
    const original = saved.find(item => (item.routeKey ?? 'DEFAULT') === 'DEFAULT') ?? fresh();
    const rows = [original,...saved.filter(item => item.routeKey && item.routeKey !== 'DEFAULT')].map(item => ({
      ...item, directionStatus:Object.fromEntries(directions.map(side => [side,directionStatus(previous,item,side)])),
    }));
    const oldType = retained ? oldScope?.paymentType : undefined;
    const newType = newScope?.paymentType;
    if (!newType || oldType === newType || !isSharedPaymentSpi(method)) return rows;

    const [base, ...named] = rows;
    const v1 = named.find(item => item.routeKey === 'V1');
    // A manually configured V1 already has a routing meaning assigned by the developer.
    if (v1 && !v1.paymentFamily) return rows;
    const other = named.filter(item => item !== v1);
    const drafts = {...familyDrafts[method]};
    if (newType === 'mixed') {
      const fromApm = oldType === 'non-card';
      const card = fromApm ? drafts.card ?? fresh() : base;
      const apm = fromApm ? base : drafts['non-card'] ?? fresh();
      delete familyDrafts[method];
      return [{...card, paymentFamily:'card'}, {...apm, routeKey:'V1', paymentFamily:'non-card'},
        ...other.map(row => fromApm ? materializeInherited(row, base) : row)];
    }
    if (oldType !== 'mixed' && !familyDrafts[method]) return rows;
    const families = {...drafts};
    if (oldType === 'mixed') {
      if (base.paymentFamily !== 'card') return rows;
      families.card = base;
      if (v1) families['non-card'] = v1;
    } else {
      families[oldType] = base;
    }
    const inactive = newType === 'card' ? 'non-card' : 'card';
    if (hasMappingDesign(families[inactive])) familyDrafts[method] = {[inactive]:families[inactive]};
    else delete familyDrafts[method];
    const next = materializeInherited(families[newType] ?? fresh(), base);
    const {routeKey, paymentFamily, ...active} = next;
    const defaultChanges = (oldType === 'mixed' ? 'card' : oldType) !== newType;
    return [active, ...other.map(row => defaultChanges ? materializeInherited(row, base) : row)];
  });
  return {schemaVersion:2, status:planStatus(interfaces), interfaces, ...(Object.keys(familyDrafts).length ? {familyDrafts} : {})};
}

function normalizeFields(rows, available, method, direction, requireComplete) {
  const sections = method.startsWith('notify') ? { request: '通知应答', response: '通知报文' } : { request: '请求', response: '响应' };
  const label = `${method} ${sections[direction]}`;
  if (!Array.isArray(rows) || rows.length > 64) throw new DomainError(`${label}最多定义 64 个字段`);
  const fields = new Map(available.map(item => [item.path, item]));
  const institutionPaths = new Map();
  const segmentsByPath = new Map();
  const writtenAis = new Set();
  for (const row of rows) {
    const path = textField(row?.path, `${label}的机构字段`, 140);
    const segments = mappingPathParts(path);
    if (!segments || institutionPaths.has(path)) throw new DomainError(`${label}存在无效或重复的机构字段`);
    if (!fieldTypes.has(row.type) || typeof row.required !== 'boolean') throw new DomainError(`${label}的字段类型或必填设置无效`);
    const aisField = textField(row.aisField ?? '', `${label}的 AIS 字段`, 140);
    if (aisField && !fields.get(aisField)?.types.includes(row.type)) throw new DomainError(`${label}的机构字段「${fieldLabel(path)}」与所选 AIS 字段无法映射`);
    if (aisField) {
      const conflict = arrayMappingConflict(institutionPaths.values(), path, aisField);
      if (conflict === 'depth') throw new DomainError(`${label}的机构字段「${fieldLabel(path)}」与所选 AIS 字段的数组层数必须一致。自动映射支持一层对象数组的子字段。`);
      if (conflict === 'pairing') throw new DomainError(`${label}的机构字段「${fieldLabel(path)}」与现有数组配对冲突。`);
    }
    if (aisField && direction === 'response' && writtenAis.has(aisField)) throw new DomainError(`${label}的 AIS 字段 ${aisField} 被重复赋值`);
    if (aisField) writtenAis.add(aisField);
    const definition = { path, type: row.type, required: segments.at(-1) !== '[]' && row.required, aisField };
    if (aisField && isMappingRecommendation(row.recommendation)) definition.recommendation = row.recommendation;
    institutionPaths.set(path, definition);
    segmentsByPath.set(path, segments);
  }
  validateFieldHierarchy(institutionPaths, segmentsByPath, label, requireComplete);
  return [...institutionPaths.values()];
}

function validateFieldHierarchy(fields, segmentsByPath, label, requireComplete) {
  const hasChild = new Set();
  for (const parts of segmentsByPath.values()) {
    let parentPath = parts[0];
    for (const segment of parts.slice(1)) {
      const parent = fields.get(parentPath);
      if (segment === '[]') {
        if (parent?.type !== 'array') throw new DomainError(`${label}中「${fieldLabel(parentPath)}」必须是数组才能定义元素类型`);
      } else if ((parent && parent.type !== 'object') || (!parent && parentPath.endsWith('[]'))) {
        throw new DomainError(`${label}中「${fieldLabel(parentPath)}」必须是对象才能包含子字段`);
      }
      hasChild.add(parentPath);
      parentPath += segment === '[]' ? segment : '.' + segment;
    }
  }
  if (!requireComplete) return;
  for (const field of fields.values()) {
    if (hasChild.has(field.path)) continue;
    if (field.type === 'object') throw new DomainError(`${label}的对象「${fieldLabel(field.path)}」至少需要一个子字段`);
    if (field.type === 'array') throw new DomainError(`${label}的数组「${fieldLabel(field.path)}」需要定义元素类型`);
  }
}

/** A recommendation label does not change the mapping definition applied to the scaffold. */
export function mappingDefinition(mapping) {
  return {
    ...(mapping.schemaVersion ? {schemaVersion:mapping.schemaVersion} : {}), status:mapping.status,
    interfaces:mapping.interfaces.map(item => ({
      method:item.method, name:item.name, ...branchDesign(item),
      ...(item.directionStatus ? {directionStatus:item.directionStatus} : {}),
      ...Object.fromEntries(directions.map(side => [side, item[side].map(({recommendation, ...field}) => field)])),
    })),
  };
}

export function toCliFieldMappings(mapping) {
  if (!mapping?.interfaces) return {};
  const methods = [];
  for (const item of mapping.interfaces) {
    if (item.routeKey && item.routeKey !== 'DEFAULT') continue;
    const rules = Object.fromEntries(directions.map(direction => [direction,
      directionStatus(mapping, item, direction) !== 'confirmed' ? [] : item[direction].filter(row => row.aisField).map(row => ({
        aisField: row.aisField, institutionField: row.path, type: row.type, required: row.required,
      })),
    ]));
    if (rules.request.length || rules.response.length) methods.push([item.method, rules]);
  }
  return Object.fromEntries(methods);
}

/** Confirmed field pairs and branch design; engineering revisions exclude advisory text. */
export function implementationMapping(mapping, {includeNotes = true} = {}) {
  if (!mapping?.interfaces) return {};
  const branches = [];
  for (const item of mapping.interfaces) {
    const design = branchDesign(item);
    if (!includeNotes) {
      delete design.matchRule;
      delete design.security;
    }
    const fields = Object.fromEntries(directions.map(side => [side, directionStatus(mapping, item, side) === 'confirmed'
      ? (item[side] ?? []).filter(row => row.aisField).map(({ path, type, required, aisField }) => ({ path, type, required, aisField })) : []]));
    if (Object.keys(design).length || directions.some(side => fields[side].length)) {
      branches.push({ method: item.method, name: item.name, ...design, ...fields });
    }
  }
  return branches.length ? { interfaces: branches } : {};
}
