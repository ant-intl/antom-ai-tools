import { directionStatus, mappingDirections, planStatus, routeKeyOf, routeKeys } from './mapping-directions.mjs';
import { buildAisFieldTree } from './ais-field-tree.mjs';
import { arrayMappingConflict, arrayMappingPrefixes, isMappableFieldPath } from './mapping-array-rules.mjs';

const fieldTypes = [
  ['string', '字符串'], ['integer', '整数'], ['number', '数字'], ['boolean', '布尔值'],
  ['object', '对象'], ['array', '数组'],
];
const fieldTypeLabels = Object.fromEntries(fieldTypes);
const mappingSourceLabels = new Map([['imported', 'JSON 导入'], ['exact', '历史推荐'], ['alias', '历史推荐']]);
export const mappingRuleFormat = Object.freeze({version: 1, maxMappings: 64, maxKiB: 128});
export function mappingSaveLabel(item, side, dirty) {
  if (dirty) return '有未保存修改';
  if (item.directionStatus?.[side] === 'confirmed') return '已保存';
  if (item[side].some(field => field.aisField)) return '待保存映射';
  return item[side].length ? '已保存字段' : '待映射';
}
const maxFields = 64;
const maxDepth = 6;
const maxPathLength = 140;
const reservedNames = new Set(['__proto__', 'prototype', 'constructor', 'class']);
const esc = (value = '') => String(value ?? '').replace(/[&<>"']/g, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

export function mappingFieldParent(path) {
  return path.endsWith('[]') ? path.slice(0, -2) : path.slice(0, Math.max(0, path.lastIndexOf('.')));
}

export function mappingFieldName(path) {
  return path.endsWith('[]') ? '数组元素' : path.split('.').at(-1);
}

function mappingDepth(path) {
  return path.split('.').length + (path.match(/\[\]/g)?.length || 0);
}

function mappingAncestors(path) {
  const parents = [];
  for (let parent = mappingFieldParent(path); parent; parent = mappingFieldParent(parent)) parents.unshift(parent);
  return parents;
}

function requiredParentType(path) {
  return path.endsWith('[]') ? 'array' : 'object';
}

function withMappingParents(fields) {
  const explicit = new Map(fields.map(field => [field.path, field]));
  const ordered = new Map();
  for (const field of fields) {
    const lineage = [...mappingAncestors(field.path), field.path];
    for (let index = 0; index < lineage.length; index++) {
      const path = lineage[index];
      if (!ordered.has(path)) {
        ordered.set(path, explicit.get(path) || {
          path, type: requiredParentType(lineage[index + 1]), required: false, aisField: '', implicit: true,
        });
      }
    }
  }
  return [...ordered.values()];
}

const isContainer = type => type === 'object' || type === 'array';
const explicitFieldCount = fields => fields.filter(field => !field.implicit).length;
export const mappingNodeKey = (method, side, path) => `${method}:${side}:${path}`;

export function isMappingDescendant(path, parent) {
  return path.startsWith(`${parent}.`) || path.startsWith(`${parent}[]`);
}

export function mappingChildren(fields, path) {
  return fields.filter(field => mappingFieldParent(field.path) === path);
}

export function mappingMissingChildren(item, side) {
  return item[side].find(field => isContainer(field.type) && !mappingChildren(item[side], field.path).length);
}

function canAddMappingChild(fields, path) {
  return explicitFieldCount(fields) < maxFields && mappingDepth(path) < maxDepth && path.length + 2 <= maxPathLength;
}

export function createMappingDesign(saved, methods) {
  const entries = saved?.interfaces || [];
  return {
    interfaces: methods.flatMap(method => {
      const routes = entries.filter(item => item.method === method);
      const keys = routeKeys.filter(key => key === 'DEFAULT' || routes.some(item => routeKeyOf(item) === key));
      return keys.map(key => {
        const previous = routes.find(item => routeKeyOf(item) === key);
        const item = structuredClone(previous || {method, name:'', request:[], response:[]});
        item.directionStatus = Object.fromEntries(mappingDirections.map(side => [side, directionStatus(saved,previous,side)==='confirmed'?'confirmed':'draft']));
        for (const side of mappingDirections) item[side] = withMappingParents(item[side]);
        return item;
      });
    }),
  };
}

export function mappingPayload(design) {
  const interfaces = design.interfaces.map(item => ({
    method:item.method, name:item.name.trim(), directionStatus:{...item.directionStatus},
    ...(item.paymentFamily ? {paymentFamily:item.paymentFamily} : {}),
    ...(routeKeyOf(item) === 'DEFAULT' ? {} : {routeKey:item.routeKey, reuseMapping:{...item.reuseMapping}}),
    ...Object.fromEntries(['matchRule','security','serviceUrl','sandboxServiceUrl'].filter(key => item[key]?.trim()).map(key => [key,item[key].trim()])),
    ...Object.fromEntries(mappingDirections.map(side=>[side,item.reuseMapping?.[side] ? [] : item[side].filter(field=>!field.implicit)])),
  }));
  return {schemaVersion:2, status:planStatus(interfaces), interfaces};
}

function availableFields(contract, side, type) {
  const fields = contract?.mappingFields?.[side] || [];
  return fields.filter(field => field.types.includes(type));
}

export function canBindMappingField(field, contract, side) {
  if (!field || isContainer(field.type) || !isMappableFieldPath(field.path)) return false;
  const depth = arrayMappingPrefixes(field.path).length;
  return availableFields(contract, side, field.type).some(candidate => arrayMappingPrefixes(candidate.path).length === depth);
}

function mappingTargetOccupied(fields, field, aisPath, side) {
  return side === 'response' && aisPath !== field.aisField
    && fields.some(row => row !== field && row.aisField === aisPath);
}

export function compatibleMappingTargets(fields, institutionPath, side, contract) {
  const field = fields.find(row => row.path === institutionPath);
  if (!canBindMappingField(field, contract, side)) return new Set();
  return new Set(availableFields(contract, side, field.type)
    .filter(candidate => !mappingTargetOccupied(fields, field, candidate.path, side)
      && !arrayMappingConflict(fields, institutionPath, candidate.path))
    .map(candidate => candidate.path));
}

export function bindMappingField(fields, institutionPath, aisPath, side, contract) {
  const field = fields.find(row => row.path === institutionPath);
  if (!field || isContainer(field.type) || !isMappableFieldPath(field.path)
    || !availableFields(contract, side, field.type).some(candidate => candidate.path === aisPath)) {
    throw new Error('请选择与机构字段类型兼容的 AIS 字段。');
  }
  if (field.aisField === aisPath) return fields;
  const arrayConflict = arrayMappingConflict(fields, institutionPath, aisPath);
  if (arrayConflict === 'depth') throw new Error('数组内字段须与另一侧数组内的字段映射。');
  if (arrayConflict === 'pairing') throw new Error('同一数组只能与另一侧的一个数组配对。');
  if (mappingTargetOccupied(fields, field, aisPath, side)) {
    throw new Error('这个 AIS 字段已关联其他机构字段，请先解除原映射。');
  }
  return fields.map(row => row === field ? withMapping(row, aisPath) : row);
}

function withMapping(field, aisField) {
  const { recommendation, ...row } = field;
  return { ...row, aisField };
}

export function unlinkMappingField(fields, path) {
  return fields.map(field => field.path === path ? withMapping(field, '') : field);
}

export function fieldTypePreservesMapping(field, type, side, contract) {
  return !field?.aisField || availableFields(contract, side, type).some(candidate => candidate.path === field.aisField);
}

export function saveMappingField(fields, { originalPath, parent, name, type, required }, side, contract) {
  const previous = fields.find(field => field.path === originalPath);
  const owner = fields.find(field => field.path === parent);
  if ((originalPath && !previous) || (parent && (!owner || !isContainer(owner.type)))) throw new Error('字段层级已更新，请重新打开编辑。');
  const element = owner?.type === 'array';
  const token = name?.trim();
  if (!element && (!/^[A-Za-z_][A-Za-z0-9_-]*$/.test(token || '') || reservedNames.has(token.toLowerCase()))) {
    throw new Error('字段名须以字母或下划线开头，可包含字母、数字、下划线和连字符。');
  }
  if (!Object.hasOwn(fieldTypeLabels, type)) throw new Error('请选择字段类型。');
  const path = element ? `${parent}[]` : parent ? `${parent}.${token}` : token;
  const descendants = originalPath ? fields.filter(field => isMappingDescendant(field.path, originalPath)) : [];
  if (descendants.length && previous.type !== type) throw new Error('请先调整子字段，再修改容器类型。');
  const implicit = previous?.implicit && previous.type === type && previous.required === required;
  if ((!previous || (previous.implicit && !implicit)) && explicitFieldCount(fields) >= maxFields) {
    throw new Error('每组最多保留 64 个字段。');
  }
  if (mappingDepth(path) > maxDepth || path.length > maxPathLength || descendants.some(field => path.length + field.path.length - originalPath.length > maxPathLength)) {
    throw new Error('字段层级最多 6 层，完整名称不能超过 140 个字符。');
  }
  const destination = new Set([path, ...descendants.map(field => path + field.path.slice(originalPath.length))]);
  const unrelated = fields.filter(field => field !== previous && !descendants.includes(field));
  if (unrelated.some(field => destination.has(field.path))) throw new Error('同一层级已存在这个字段。');
  const aisField = previous?.type === type || fieldTypePreservesMapping(previous, type, side, contract) ? previous?.aisField || '' : '';
  const row = { path, type, required: !element && required, aisField, ...(implicit ? { implicit: true } : {}) };
  if (aisField && previous?.recommendation && previous.path === path && previous.type === type) row.recommendation = previous.recommendation;
  if (!previous) return { path, fields: [...fields, row] };
  return { path, fields: fields.map(field => {
    if (field === previous) return row;
    if (path !== originalPath && descendants.includes(field)) {
      return { ...withMapping(field, field.aisField), path: path + field.path.slice(originalPath.length) };
    }
    return field;
  }) };
}

export function removeMappingField(fields, path) {
  const retained = fields.filter(field => field.path !== path && !isMappingDescendant(field.path, path));
  return retained.filter(field => !field.implicit || retained.some(child => !child.implicit && isMappingDescendant(child.path, field.path)));
}

export function renderMappingFieldDialog(fields, { path, parent }, closeIcon) {
  const field = fields.find(candidate => candidate.path === path);
  const owner = fields.find(candidate => candidate.path === parent);
  const element = owner?.type === 'array';
  const hasChildren = path && mappingChildren(fields, path).length > 0;
  const type = field?.type || 'string';
  const context = [...mappingAncestors(parent), parent].filter(Boolean).map(mappingFieldName).join(' / ');
  const addsChild = parent && !element;
  const title = field ? (element ? '编辑数组元素' : '编辑字段') : element ? '定义数组元素' : addsChild ? '添加子字段' : '添加字段';
  return `<div class="modal-backdrop" data-close-modal>
    <section class="modal mapping-field-modal" role="dialog" aria-modal="true" aria-labelledby="mapping-field-title">
      <div class="modal-heading">
        <div><h2 id="mapping-field-title">${title}</h2>${context ? `<p>${esc(context)}</p>` : ''}</div>
        <button type="button" class="icon-button" data-close-modal aria-label="关闭字段编辑">${closeIcon}</button>
      </div>
      <form id="mapping-field-form">
        <div class="mapping-field-form-fields">
          ${element ? '' : `<div class="field mapping-field-name">
            <label for="mapping-field-name">字段名称</label>
            <input id="mapping-field-name" name="name" type="text" value="${esc(field ? mappingFieldName(path) : '')}"
              required maxlength="140" spellcheck="false" autocomplete="off" autocapitalize="off">
          </div>`}
          <div class="field">
            <label for="mapping-field-type">${element ? '元素类型' : '字段类型'}</label>
            <select id="mapping-field-type" name="type" ${hasChildren ? 'aria-describedby="mapping-field-type-hint"' : ''}>${fieldTypes.map(([key, label]) => `<option value="${esc(key)}" ${key === type ? 'selected' : ''} ${hasChildren && key !== type ? 'disabled' : ''}>${esc(label)}</option>`).join('')}</select>
            ${hasChildren ? '<span id="mapping-field-type-hint" class="field-hint">如需更换类型，请先调整子字段。</span>' : ''}
          </div>
          ${element ? '' : `<label class="mapping-field-required"><input type="checkbox" name="required" ${field?.required ? 'checked' : ''}>必填</label>`}
          ${field?.aisField ? `<p class="field-hint" data-mapping-type-warning hidden>新类型与当前 AIS 字段不兼容，保存后将解除映射。</p>` : ''}
        </div>
        <p class="mapping-field-error" data-mapping-field-error role="alert" hidden></p>
        <div class="mapping-import-actions">
          <button type="button" class="btn btn-secondary" data-close-modal>取消</button>
          <button type="submit" class="btn btn-primary">${field ? '保存字段' : title}</button>
        </div>
      </form>
    </section>
  </div>`;
}

export function renderMappingRemovalDialog(path, descendants, closeIcon) {
  return `<div class="modal-backdrop" data-close-modal>
    <section class="modal mapping-field-modal" role="dialog" aria-modal="true" aria-labelledby="mapping-remove-title">
      <div class="modal-heading">
        <h2 id="mapping-remove-title">移除字段？</h2>
        <button type="button" class="icon-button" data-close-modal aria-label="关闭移除确认">${closeIcon}</button>
      </div>
      <p>将从草稿中移除「${esc(mappingFieldName(path))}」及其 ${descendants} 个下级字段。</p>
      <div class="mapping-import-actions">
        <button type="button" class="btn btn-secondary" data-close-modal>取消</button>
        <button type="button" class="btn btn-danger" data-mapping-remove-confirm>移除字段</button>
      </div>
    </section>
  </div>`;
}

function renderEndpoint(content, path, side, source, selectable, selected, title = '') {
  if (!selectable) return `<div class="mapping-tree-name" title="${esc(title)}">${content}</div>`;
  return `<button type="button" class="mapping-tree-name mapping-endpoint" data-mapping-${source} data-mapping-side="${side}"
    data-mapping-path="${esc(path)}" aria-pressed="${selected}" ${title ? `title="${esc(title)}"` : ''}>${content}</button>`;
}

function fieldDisplayPath(path) {
  return [...mappingAncestors(path), path].map(mappingFieldName).join(' › ');
}

function childTreeId(source, path) {
  return `mapping-${source}-children-${esc(path)}`;
}

const fieldToolPaths = {
  add: 'M12 5v14M5 12h14',
  edit: 'm14 5 5 5M4 20l4-1 12-12a2 2 0 0 0-4-4L4 15z',
  unlink: 'm8 13-2 2a3.5 3.5 0 0 0 5 5l2-2m3-7 2-2a3.5 3.5 0 0 0-5-5l-2 2M3 3l18 18',
  remove: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7m4-7v7',
  fields: 'M8 4H4v5h4zm12 7h-5v4h5zm0 7h-5v4h5zM6 9v11h9M6 13h9',
  contract: 'M12 6c-3-3-6-3-10-2v15c4-1 7-1 10 2m0-15c3-3 6-3 10-2v15c-4-1-7-1-10 2V6Z',
};

function fieldToolIcon(name) {
  return `<svg class="mapping-tool-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${fieldToolPaths[name]}"/></svg>`;
}

function fieldTool(name, label, data) {
  return `<button type="button" class="mapping-row-tool mapping-tool-${name}" ${data} aria-label="${esc(label)}" title="${esc(label)}">${fieldToolIcon(name)}</button>`;
}

function renderInstitutionLink(field) {
  const label = mappingSourceLabels.get(field.recommendation);
  const path = fieldDisplayPath(field.aisField);
  return `<div class="mapping-tree-link" title="${esc(path)}"><small>AIS</small><code>${esc(path)}</code>
    ${label ? `<span class="mapping-recommendation">${label}</span>` : ''}</div>`;
}

function renderTree(fields, options, parent = '') {
  const { method, side, collapsed, contract, selectedInstitution, activeInstitution } = options;
  const nodes = mappingChildren(fields, parent);
  if (!nodes.length) return '';
  const hidden = parent && collapsed.has(mappingNodeKey(method, side, parent));
  return `<ul class="mapping-field-tree" ${parent ? `id="${childTreeId('institution', parent)}"` : ''} ${hidden ? 'hidden' : ''}>${nodes.map(field => {
    const { path, type } = field;
    const children = mappingChildren(fields, path);
    const container = isContainer(type);
    const expanded = !collapsed.has(mappingNodeKey(method, side, path));
    const name = mappingFieldName(path);
    const fieldData = `data-mapping-side="${side}" data-mapping-path="${esc(path)}"`;
    const add = container && canAddMappingChild(fields, path) && (type !== 'array' || !children.length);
    const selectable = canBindMappingField(field, contract, side);
    const selected = path === selectedInstitution;
    const related = activeInstitution.has(path);
    const label = `<code>${esc(name)}</code><small>${esc(fieldTypeLabels[type])}${field.required ? '<span class="mapping-field-marker">必填</span>' : ''}</small>`;
    return `<li class="mapping-tree-node">
      <div class="mapping-tree-row${selected ? ' endpoint-selected' : related ? ' endpoint-related' : ''}">
        <div class="mapping-tree-field">
          ${children.length ? `<button type="button" class="mapping-tree-toggle" data-mapping-toggle ${fieldData} aria-expanded="${expanded}" aria-controls="${childTreeId('institution', path)}" aria-label="${expanded ? '折叠' : '展开'} ${esc(name)}"><span aria-hidden="true"></span></button>` : '<span class="mapping-tree-spacer"></span>'}
          <div class="mapping-tree-content">${renderEndpoint(label, path, side, 'institution', selectable, selected)}
            ${field.aisField ? renderInstitutionLink(field) : ''}
          </div>
          ${container && !children.length ? `<span class="mapping-tree-incomplete">${type === 'array' ? '待定义元素' : '待添加子字段'}</span>` : ''}
        </div>
        <div class="mapping-tree-actions">
          ${add ? fieldTool('add', `${type === 'array' ? '定义数组元素' : '添加子字段'} · ${name}`, `data-mapping-add="${side}" data-mapping-parent="${esc(path)}"`) : ''}
          ${fieldTool('edit', `编辑 ${name}`, `data-mapping-edit ${fieldData}`)}
          ${field.aisField ? fieldTool('unlink', `解除 ${name} 的映射`, `data-mapping-unlink ${fieldData}`) : ''}
          ${fieldTool('remove', `移除 ${name}`, `data-mapping-remove ${fieldData}`)}
        </div>
      </div>
      ${renderTree(fields, options, path)}
    </li>`;
  }).join('')}</ul>`;
}

function renderAisTree(nodes, options, hidden = false, parent = '') {
  const { method, side, aisExpansion, links, selectedAis, activeAis } = options;
  if (!nodes.length) return '';
  return `<ul class="mapping-field-tree" ${parent ? `id="${childTreeId('ais', parent)}"` : ''} ${hidden ? 'hidden' : ''}>${nodes.map(node => {
    const { path, name, type, children, selectable, description } = node;
    const key = mappingNodeKey(method, side, path);
    const expanded = aisExpansion.get(key)
      ?? [...links.keys(), ...activeAis].some(linked => isMappingDescendant(linked, path));
    const selected = path === selectedAis;
    const related = activeAis.has(path);
    const label = `<code>${esc(name)}</code><small>${esc(type)}</small>`;
    const institutionPaths = links.get(path)?.map(field => fieldDisplayPath(field.path)).join('、');
    return `<li class="mapping-tree-node">
      <div class="mapping-tree-row${selected ? ' endpoint-selected' : related ? ' endpoint-related' : ''}">
        <div class="mapping-tree-field">
          ${children.length ? `<button type="button" class="mapping-tree-toggle" data-mapping-ais-toggle data-mapping-side="${side}"
            data-mapping-path="${esc(path)}" aria-expanded="${expanded}" aria-controls="${childTreeId('ais', path)}" aria-label="${expanded ? '折叠' : '展开'} AIS ${esc(name)}"><span aria-hidden="true"></span></button>` : '<span class="mapping-tree-spacer"></span>'}
          <div class="mapping-tree-content">${renderEndpoint(label, path, side, 'ais', selectable, selected, description)}
            ${institutionPaths ? `<div class="mapping-tree-link" title="${esc(institutionPaths)}"><small>机构</small><code>${esc(institutionPaths)}</code></div>` : ''}
          </div>
          ${fieldTool('contract', `查看 ${path} 的字段契约`, `data-mapping-field-contract data-mapping-side="${side}" data-mapping-path="${esc(path)}" aria-haspopup="dialog"`)}
        </div>
      </div>
      ${renderAisTree(children, options, !expanded, path)}
    </li>`;
  }).join('')}</ul>`;
}

function mappingLinks(fields) {
  const links = new Map();
  for (const field of fields) {
    if (!field.aisField) continue;
    if (!links.has(field.aisField)) links.set(field.aisField, []);
    links.get(field.aisField).push(field);
  }
  return links;
}

function pairHighlights(fields, links, { pending, recent, selectedConnection }) {
  const activeInstitution = new Set();
  const activeAis = new Set();
  const selectedInstitution = pending?.source === 'institution' ? pending.path : '';
  const selectedAis = pending?.source === 'ais' ? pending.path : '';
  if (selectedInstitution) {
    const target = fields.find(field => field.path === selectedInstitution)?.aisField;
    if (target) activeAis.add(target);
  } else if (selectedAis) {
    activeAis.add(selectedAis);
    for (const field of links.get(selectedAis) || []) activeInstitution.add(field.path);
  } else if (selectedConnection || recent) {
    const pair = selectedConnection || recent;
    activeInstitution.add(pair.institution);
    activeAis.add(pair.ais);
  }
  return { selectedInstitution, selectedAis, activeInstitution, activeAis };
}

function renderPairStatus(side, canMap, { pending, recent, selectedConnection, error }) {
  let message = canMap ? '拖动或点选字段建立映射' : '';
  if (pending) {
    const path = esc(fieldDisplayPath(pending.path));
    message = pending.source === 'institution' ? `已选机构字段 ${path}，请选择 AIS 字段。` : `已选 AIS 字段 ${path}，请选择机构字段。`;
  } else if (selectedConnection) {
    message = '';
  } else if (recent) {
    message = `已关联 ${esc(fieldDisplayPath(recent.institution))} 与 ${esc(fieldDisplayPath(recent.ais))}。`;
  }
  if (!message && !error) return '';
  return `<div class="mapping-pair-status">
    <p role="status">${message}</p>
    ${pending ? `<button type="button" class="btn btn-ghost btn-small" data-mapping-clear-selection="${side}">取消选择</button>` : ''}
    ${error ? `<p class="mapping-pair-error" role="alert">${esc(error)}</p>` : ''}
  </div>`;
}

function connectionStyle(field) {
  return mappingSourceLabels.has(field.recommendation) ? 'recommended' : 'manual';
}

function connectionLabel(field) {
  return `${fieldDisplayPath(field.path)} 与 ${fieldDisplayPath(field.aisField)}`;
}

function renderConnectionLegend(fields) {
  const sources = new Map(fields.map(field => [mappingSourceLabels.get(field.recommendation) || '手动', connectionStyle(field)]));
  return `<div class="mapping-connection-legend" aria-label="连线样式">
    ${Array.from(sources, ([label, style]) => `<span><i class="mapping-connection-swatch ${style}" aria-hidden="true"></i>${label}</span>`).join('')}
  </div>`;
}

function renderSelectedConnection(field, side, rebinding) {
  if (!field) return '';
  const data = `data-mapping-path="${esc(field.path)}" data-mapping-side="${side}"`;
  return `<div class="mapping-selected-connection" aria-label="所选映射">
    <div class="mapping-selected-connection-title"><i class="mapping-connection-swatch ${connectionStyle(field)}" aria-hidden="true"></i>
      <span>${esc(connectionLabel(field))}</span>
    </div>
    <div class="mapping-selected-connection-actions">
      <button type="button" class="btn btn-secondary btn-small" data-mapping-connection-rebind ${data} ${rebinding ? 'disabled' : ''}>改绑</button>
      <button type="button" class="btn btn-ghost btn-small" data-mapping-connection-unlink ${data}>解除映射</button>
    </div>
  </div>`;
}

function connectionData(field, side) {
  return `data-mapping-connection data-mapping-side="${side}" data-mapping-path="${esc(field.path)}"`;
}

function renderConnections(fields, side, selected) {
  if (!fields.length) return '';
  const ordered = fields.filter(field => field !== selected);
  if (selected) ordered.push(selected);
  return `<svg class="mapping-connection-layer" aria-label="字段映射连线">
    ${ordered.map(field => {
      const style = connectionStyle(field);
      const label = mappingSourceLabels.get(field.recommendation) || '手动';
      return `<g class="mapping-connection ${style}" role="button" tabindex="-1" aria-hidden="true" aria-pressed="${field === selected}"
        aria-label="${label}映射，${esc(connectionLabel(field))}" ${connectionData(field, side)} data-mapping-ais-path="${esc(field.aisField)}" data-mapping-source="${esc(field.recommendation || '')}">
        <path class="mapping-connection-stroke"></path>
        <path class="mapping-connection-hit"></path>
        <circle class="mapping-connection-terminal" r="3"></circle>
        <circle class="mapping-connection-terminal" r="5"></circle>
        <circle class="mapping-connection-handle" data-mapping-drag-handle r="11" aria-hidden="true"><title>拖动改绑</title></circle>
      </g>`;
    }).join('')}
  </svg>`;
}

function renderConnectionList(fields, side, selected) {
  if (!fields.length) return '';
  return `<div class="mapping-connection-list" role="group" aria-label="映射关系" hidden>
    <span class="mapping-connection-list-title">映射关系</span>
    ${fields.map(field => {
      const style = connectionStyle(field);
      const label = mappingSourceLabels.get(field.recommendation) || '手动';
      return `<button type="button" class="mapping-connection-item" ${connectionData(field, side)} data-mapping-connection-item
        aria-pressed="${field === selected}" aria-label="${label}映射，${esc(connectionLabel(field))}">
        <i class="mapping-connection-swatch ${style}" aria-hidden="true"></i>
        <span>${esc(connectionLabel(field))}</span>
      </button>`;
    }).join('')}
  </div>`;
}

export function renderMappingAggregateDialog(members, closeIcon, leftModel = 'ais') {
  const ais = { key: 'ais', title: 'AIS 字段' };
  const institution = { key: 'institution', title: '机构字段' };
  const columns = leftModel === 'institution' ? [institution, ais] : [ais, institution];
  return `<div class="modal-backdrop" data-close-modal>
    <section class="modal mapping-aggregate-modal" role="dialog" aria-modal="true" aria-labelledby="mapping-aggregate-title" aria-describedby="mapping-aggregate-description">
      <div class="modal-heading">
        <div>
          <h2 id="mapping-aggregate-title">字段映射</h2>
          <p id="mapping-aggregate-description">${members.length} 条映射，选择一条定位两端字段。</p>
        </div>
        <button type="button" class="icon-button" data-close-modal aria-label="关闭">${closeIcon}</button>
      </div>
      <div class="mapping-aggregate-columns" aria-hidden="true">
        ${columns.map(column => `<span>${column.title}</span>`).join('')}<span>方式</span>
      </div>
      <ul class="mapping-aggregate-members" role="list">
        ${members.map((member, index) => {
          const source = mappingSourceLabels.get(member.source);
          const label = source || '手动';
          const fields = columns.map(column => esc(member[column.key]));
          return `<li><button type="button" class="mapping-aggregate-member" data-mapping-aggregate-member="${index}"
            aria-label="${columns[0].title} ${fields[0]}，${columns[1].title} ${fields[1]}，${label}">
            ${fields.map(field => `<code>${field}</code>`).join('')}
            <span class="mapping-aggregate-member-type${source ? ' recommended' : ''}">${label}</span>
          </button></li>`;
        }).join('')}
      </ul>
    </section>
  </div>`;
}

function hasSelectableAisField(node) {
  return node.selectable || node.children.some(hasSelectableAisField);
}

function renderInstitutionPane(fields, options) {
  const { side } = options;
  const full = explicitFieldCount(fields) >= maxFields;
  return `<div class="mapping-compare-pane mapping-institution-pane" role="region" aria-label="机构字段">
    <div class="mapping-pane-heading">
      <h4>机构模型</h4>
      <div class="mapping-direction-actions">
        ${fields.length ? `<button type="button" class="btn btn-secondary btn-small" data-mapping-import="${side}" ${full ? 'disabled' : ''}>批量导入</button>` : ''}
        <button type="button" class="btn btn-secondary btn-small" data-mapping-add="${side}" ${full ? 'disabled' : ''}>添加字段</button>
      </div>
    </div>
    <div class="mapping-tree-scroll" data-mapping-scroll="institution" role="group" aria-label="机构字段树" tabindex="0">
      ${fields.length ? renderTree(fields, options) : `<div class="mapping-empty">${fieldToolIcon('fields')}<p>暂无机构字段</p><button type="button" class="btn btn-secondary btn-small" data-mapping-import="${side}">批量导入</button></div>`}
    </div>
  </div>`;
}

function renderAisPane(nodes, model, ack, options) {
  const interactive = nodes.filter(hasSelectableAisField);
  const readOnly = nodes.filter(node => !interactive.includes(node));
  return `<div class="mapping-compare-pane mapping-ais-pane" role="region" aria-label="AIS 字段">
    <div class="mapping-pane-heading"><h4>AIS 反接模型</h4>${model ? `<code>${esc(model)}</code>` : ''}</div>
    <div class="mapping-tree-scroll" data-mapping-scroll="ais" role="group" aria-label="AIS 字段树" tabindex="0">
      ${nodes.length ? renderAisTree([...interactive, ...readOnly], options)
        : `<div class="mapping-empty"><p>${ack ? '机构 ACK 按接口契约实现。' : '当前报文没有 AIS 字段。'}</p></div>`}
    </div>
  </div>`;
}

export function mappingRuleExample(item, side, contract) {
  const existing = item[side].find(field => field.aisField && availableFields(contract, side, field.type).some(ais => ais.path === field.aisField));
  const aisField = existing?.aisField || contract.mappingFields[side][0].path;
  const institutionField = existing?.path || (aisField.includes('[]') ? 'items[].yourField' : 'yourField');
  return JSON.stringify({
    version: mappingRuleFormat.version, spi: item.method, routeKey: routeKeyOf(item), direction: side,
    mappings: [{ institutionField, aisField }],
  }, null, 2);
}

export function renderMappingRuleFormat(example, side) {
  return `<pre class="mapping-format-example"><code>${esc(example)}</code></pre>
    <ul class="mapping-format-notes">
      <li><code>version</code> 固定为 ${mappingRuleFormat.version}。<code>spi</code> 填当前接口，<code>direction</code> 填当前报文方向。<code>routeKey</code> 填协议分支，默认分支可省略。</li>
      <li><code>institutionField</code> 和 <code>aisField</code> 分别填两侧模型中类型兼容的机构字段和 AIS 字段。使用完整路径，如 <code>order.id</code> 或 <code>items[].name</code>。</li>
      <li>${side === 'response' ? '机构字段和 AIS 字段在本组均不可重复。' : '同一机构字段在本组只可赋值一次。'}每组最多 ${mappingRuleFormat.maxMappings} 条，JSON 最大 ${mappingRuleFormat.maxKiB} KB。</li>
    </ul>`;
}

function renderDirection(item, side, notification, contract, catalog, options) {
  const { collapsed, aisExpansion, pair } = options;
  const fields = item[side];
  const nodes = buildAisFieldTree(contract, catalog, side);
  const links = mappingLinks(fields);
  const highlights = pairHighlights(fields, links, pair);
  const mappedFields = fields.filter(field => field.aisField);
  const selected = mappedFields.find(field => field.path === pair.selectedConnection?.institution && field.aisField === pair.selectedConnection?.ais);
  const canMap = nodes.some(hasSelectableAisField);
  const canImportRules = fields.some(field => canBindMappingField(field, contract, side));
  const ack = notification && side === 'request';
  const model = ack ? '' : contract?.[side === 'request' ? 'requestType' : 'responseType'];
  const institution = renderInstitutionPane(fields, { method: item.method, side, collapsed, contract, ...highlights });
  const ais = renderAisPane(nodes, model, ack, { method: item.method, side, aisExpansion, links, ...highlights });
  const inherited = item.reuseMapping?.[side];
  const section = mappingImportSectionName(item.method, side);
  const current = esc(paymentRouteLabel(item));
  const flow = side === 'request' ? 'AIS → 机构' : '机构 → AIS';
  return `<section class="form-section mapping-direction" aria-labelledby="mapping-${side}-heading">
    <h3 id="mapping-${side}-heading" class="route-mapping-heading">${current} · ${esc(section)}映射（${flow}）</h3>
    <div class="mapping-direction-toolbar">
      <div class="mapping-direction-tabs" role="group" aria-label="报文方向">
        ${['request', 'response'].map(value => {
          const name = notification ? (value === 'response' ? '通知报文' : 'ACK') : (value === 'request' ? '请求' : '响应');
          return `<button type="button" data-mapping-direction="${value}" aria-pressed="${value === side}">${name}</button>`;
        }).join('')}
      </div>
      ${canMap && !inherited ? `<div class="mapping-rules-help">
        <button type="button" class="btn btn-secondary btn-small" data-mapping-rules-import="${side}" aria-haspopup="dialog" aria-describedby="mapping-rules-format-tip" ${canImportRules ? '' : 'aria-disabled="true"'}>导入映射 JSON</button>
        <div id="mapping-rules-format-tip" class="mapping-rules-tooltip" role="tooltip" popover="manual">
          <strong class="mapping-format-title">映射 JSON 格式</strong>
          ${renderMappingRuleFormat(mappingRuleExample(item, side, contract), side)}
        </div>
      </div>` : ''}
    </div>
    ${routeKeyOf(item) !== 'DEFAULT' ? `<label class="route-reuse"><input type="checkbox" data-reuse-mapping="${side}" ${inherited ? 'checked' : ''}>沿用 DEFAULT 的${esc(mappingImportSectionName(item.method, side))}映射</label>` : ''}
    ${inherited ? `<p class="field-hint">取消勾选后，可单独编辑 ${current} 的字段映射。</p>` : `<div class="mapping-direction-summary">
      ${ack ? '<p class="field-hint">机构要求自定义应答时，可将 responseText 映射到应答字段。留空沿用平台标准应答。</p>' : ''}
      ${renderPairStatus(side, canMap && canImportRules, pair)}
      ${mappedFields.length ? renderConnectionLegend(mappedFields) : ''}
    </div>
    ${renderSelectedConnection(selected, side, pair.rebinding)}
    ${renderConnectionList(mappedFields, side, selected)}
    <div class="mapping-compare" data-mapping-flow="${notification ? 'notify' : 'outbound'}" data-mapping-scroll-context="${esc(item.method)}:${routeKeyOf(item)}:${side}">
      ${notification ? institution + ais : ais + institution}
      ${renderConnections(mappedFields, side, selected)}
    </div>`}
  </section>`;
}

function paymentRouteLabel(item) {
  const key = routeKeyOf(item);
  if (item.paymentFamily === 'card') return key + ' · 卡支付';
  if (item.paymentFamily === 'non-card') return key + ' · 非卡支付';
  return key;
}

function renderRouteControls(design, item, notification) {
  const current = routeKeyOf(item);
  const branches = new Map(design.interfaces.filter(row => row.method === item.method).map(row => [routeKeyOf(row), row]));
  const options = routeKeys.filter(key => branches.has(key));
  const available = routeKeys.filter(key => !branches.has(key));
  const field = (key, label, placeholder, max) => `<div class="field"><label for="route-${key}">${label}</label>
    <input id="route-${key}" data-route-field="${key}" maxlength="${max}" value="${esc(item[key])}" placeholder="${esc(placeholder)}"></div>`;
  return `<div class="mapping-routes">
    <div class="route-toolbar">
      <div class="route-switcher" role="group" aria-label="编辑协议分支">
        ${options.map(key => `<button type="button" class="btn btn-secondary btn-small" data-edit-mapping-route="${key}" aria-pressed="${key === current}">${esc(paymentRouteLabel(branches.get(key)))}${key === current ? ' · 正在编辑' : ''}</button>`).join('')}
      </div>
      ${available.length ? `<details class="route-add"><summary>新增分支</summary>
        <div class="route-choices">${available.map(key => `<button type="button" class="btn btn-secondary btn-small" data-add-mapping-route="${key}">添加 ${key}</button>`).join('')}</div>
      </details>` : ''}
      ${current !== 'DEFAULT' ? `<button type="button" class="btn btn-ghost btn-small" data-remove-mapping-route>移除 ${esc(current)}</button>` : ''}
    </div>
    <div class="route-details">
      <div class="field">
        <label for="mapping-api-name">机构接口名称（选填）</label>
        <input id="mapping-api-name" data-mapping-api-name value="${esc(item.name)}" maxlength="160" autocomplete="off">
      </div>
      ${current === 'DEFAULT' ? '' : field('matchRule','选用此分支的条件（Agent 实现参考）','例如机构请求中的协议版本等于 2',2000)}
      ${notification ? '' : field('serviceUrl','服务 URL','机构服务的完整 URL',2000) + field('sandboxServiceUrl','沙箱服务 URL','沙箱服务的完整 URL',2000)}
      ${field('security','安全处理约定（Agent 实现参考）','留空沿用渠道默认，按需填写签名或加密差异',2000)}
    </div>
  </div>`;
}

export function renderMappingDesign(design, item, contracts, labels, {
  dirty, disabled, collapsed = new Set(), aisExpansion = new Map(), direction, pair = {},
} = {}) {
  const contract = contracts.methods.find(method => method.id === item.method);
  const notification = item.method.startsWith('notify');
  const side = direction || (notification ? 'response' : 'request');
  return `<fieldset class="mapping-editor" ${disabled ? 'disabled' : ''}>
    <div class="mapping-editor-heading">
      <div class="field">
        <label for="mapping-method">反接 SPI</label>
        <select id="mapping-method">${[...new Set(design.interfaces.map(entry => entry.method))].map(method => {
          return `<option value="${esc(method)}" ${method === item.method ? 'selected' : ''}>${esc(labels[method] || method)} · ${esc(method)}</option>`;
        }).join('')}</select>
      </div>
      <span class="tag ${!dirty && item.directionStatus?.[side] === 'confirmed' ? 'blue' : ''}" id="mapping-save-status" aria-live="polite">${mappingSaveLabel(item,side,dirty)}</span>
    </div>
    ${renderRouteControls(design, item, notification)}
    ${renderDirection(item, side, notification, contract, contracts, { collapsed, aisExpansion, pair })}
  </fieldset>`;
}

export function mappingImportSectionName(method, side) {
  if (method.startsWith('notify')) return side === 'request' ? '机构 ACK 字段' : '机构通知报文';
  return side === 'request' ? '机构请求字段' : '机构响应字段';
}

export function prepareMappingImport(existing, imported) {
  const current = new Map(withMappingParents(existing).map(row => [row.path, row]));
  const additions = [];
  const rows = withMappingParents(imported).map(field => {
    const row = { path: field.path, type: field.type, required: field.required, aisField: '' };
    if (current.has(row.path)) return { ...row, note: '保留原字段' };
    const parentPath = mappingFieldParent(row.path);
    const owner = current.get(parentPath);
    const blocked = (parentPath && owner?.type !== requiredParentType(row.path))
      || mappingChildren([...current.values()], row.path).some(child => row.type !== requiredParentType(child.path));
    if (blocked) return { ...row, note: '跳过路径冲突' };
    if (!field.implicit && explicitFieldCount(existing) + explicitFieldCount(additions) >= maxFields) return { ...row, note: '已达字段上限' };

    const addition = { ...row, ...(field.implicit ? { implicit: true } : {}) };
    additions.push(addition);
    current.set(row.path, addition);
    return row;
  });
  const retained = additions.filter(field => !field.implicit || additions.some(child => !child.implicit && isMappingDescendant(child.path, field.path)));
  return { rows, additions: retained };
}

export function renderMappingImportDialog(method, side, closeIcon) {
  return `<div class="modal-backdrop" data-close-modal>
    <section class="modal mapping-import-modal" role="dialog" aria-modal="true" aria-labelledby="mapping-import-title">
      <div class="modal-heading">
        <div>
          <h2 id="mapping-import-title">批量导入${mappingImportSectionName(method, side)}</h2>
          <p>${esc(method)}</p>
        </div>
        <button type="button" class="icon-button" data-close-modal aria-label="关闭字段导入">${closeIcon}</button>
      </div>
      <form id="mapping-import-form" class="mapping-import-form">
        <fieldset data-mapping-import-input class="mapping-import-input">
          <div class="field">
            <div class="mapping-import-source"><label for="mapping-import-content">接口文档或 JSON 示例</label>
              <button type="button" class="btn btn-secondary btn-small" data-mapping-choose-file>选择文件</button>
              <input type="file" id="mapping-import-file" hidden accept=".json,.md,.markdown,.txt,application/json,text/markdown,text/plain">
            </div>
            <textarea id="mapping-import-content" rows="7" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="粘贴 JSON、OpenAPI 或 Markdown 字段表"></textarea>
          </div>
          <div class="field" data-mapping-import-operation hidden></div>
        </fieldset>
        <p data-mapping-import-message class="mapping-import-message" role="status" hidden></p>
        <div data-mapping-import-preview hidden></div>
        <div class="mapping-import-actions" data-mapping-import-editor-actions>
          <button type="button" class="btn btn-secondary" data-close-modal>取消</button>
          <button type="submit" class="btn btn-primary" data-mapping-import-scan>预览字段</button>
        </div>
        <div class="mapping-import-actions" data-mapping-import-preview-actions hidden>
          <button type="button" class="btn btn-secondary" data-mapping-import-back>返回修改</button>
          <button type="button" class="btn btn-primary" data-mapping-import-apply>导入字段</button>
        </div>
      </form>
    </section>
  </div>`;
}

export function renderMappingImportOperations(operations) {
  return `<div role="group" aria-label="选择文档中的接口" class="mapping-import-operations">
    ${operations.map(item => `<button type="button" class="btn btn-secondary btn-small" data-import-operation="${esc(item.id)}">${esc(item.label)}</button>`).join('')}
  </div>`;
}

export function renderMappingImportPreview(rows, count, warnings) {
  const types = Object.fromEntries(fieldTypes);
  return `<p class="mapping-import-summary" tabindex="-1" data-mapping-import-summary>识别 ${rows.length} 个字段，可加入 ${count} 个。</p>
    ${warnings.length ? `<ul class="mapping-import-warnings">${warnings.map(warning => `<li>${esc(warning)}</li>`).join('')}</ul>` : ''}
    <div class="mapping-import-table" role="region" aria-label="导入字段预览" tabindex="0">
      <table>
        <thead><tr><th scope="col">机构字段</th><th scope="col">类型</th><th scope="col">必填</th><th scope="col">导入状态</th></tr></thead>
        <tbody>${rows.map(row => `<tr>
          <td>${mappingAncestors(row.path).length ? `<small>${esc(mappingAncestors(row.path).map(mappingFieldName).join(' › '))}</small>` : ''}<code>${esc(mappingFieldName(row.path))}</code></td><td>${esc(types[row.type] || row.type)}</td><td>${row.required ? '是' : '—'}</td>
          <td>${esc(row.note || '加入')}</td>
        </tr>`).join('')}</tbody>
      </table>
    </div>`;
}
