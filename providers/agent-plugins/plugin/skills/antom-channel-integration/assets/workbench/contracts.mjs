import { capabilityLabels } from './scope-options.mjs';
import { fieldType } from './ais-field-tree.mjs';
import { getLocale, msg, t } from './i18n.mjs';

const labels = { ...capabilityLabels, notifyReceivePayment: '线下收款结果通知' };
const serviceLabels = {
  PaymentService: '支付', RefundService: '退款', NotificationService: '交易通知',
  VaultService: '机构资产绑定', VaultNotificationService: '机构资产绑定通知', DisputeNotificationService: '拒付通知',
};
const requirements = { required:'必填', conditional:'条件必填', optional:'选填', platform:'平台提供', unspecified:'未声明', contract:'依约定' };
const resultCodeNotes = {
  'The business catalog primarily covers card payments. Confirm applicability for other payment methods. Result status alone does not determine the final transaction outcome.': '非卡支付需确认适用范围。交易终态以业务结果为准。',
  'Confirm the supported transactionType and invocation entry before using this reference.': '需确认支持的 transactionType 及调用入口。',
};
const methodLabel = method => Object.hasOwn(labels, method.id) ? t(labels[method.id]) : method.name;
const resultCodeNote = note => getLocale() === 'zh-CN' && Object.hasOwn(resultCodeNotes, note) ? resultCodeNotes[note] : note;
const esc = (value = '') => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function modelLink(name, path = '', section = '', label = name, target = '') {
  return `<button type="button" class="contract-model-link" data-contract-model="${esc(name)}"
    ${path ? `data-contract-path="${esc(path)}"` : ''}
    ${target ? `data-contract-target="${esc(target)}"` : ''}
    ${section ? `data-contract-section="${esc(section)}"` : ''}>${esc(label)}</button>`;
}

function fieldSearchText(field) {
  return [field.path, field.name, field.type, field.description, field.requirementText, t(requirements[field.requirement] || '未声明'),
    field.inheritedFrom, field.format, field.note, field.defaultValue, ...(field.nestedTypes || []),
    ...(field.enumTypes || []), ...(field.relatedEnumTypes || [])].join('\n');
}

const searchCatalogs = new WeakMap();
const searchTerm = value => String(value || '').toLowerCase().replace(/\[(?:\*|\d+)?\]/g, '[]');

function searchCatalog(data) {
  const locale = getLocale();
  if (!searchCatalogs.has(data)) searchCatalogs.set(data, new Map());
  const localized = searchCatalogs.get(data);
  if (localized.has(locale)) return localized.get(locale);
  const rows = [];
  const models = modelIndex(data.models);
  function add(kind, title, context, route, words = [], name = title) {
    const text = searchTerm([title, name, kind, context, ...words].join(' '));
    rows.push({kind, title, context, route, name: searchTerm(name), key: searchTerm(title), text});
  }
  for (const method of data.methods) {
    const title = methodLabel(method);
    const qualified = `${method.service}.${method.name}`;
    const context = `${title} · ${qualified}`;
    const route = {method: method.id};
    add('SPI', title, qualified, route, [t(serviceLabels[method.service] || '接口'), method.signature, ...(method.notes || [])], method.name);
    for (const [section, kind] of contractSections.slice(0, 2)) {
      const owner = method[section+'Type'];
      function visit(fields, prefix, ancestors) {
        for (const field of fields || []) {
          const target = prefix ? `${prefix}.${field.name}` : field.path || field.name;
          add(t(kind), target, context, {...route, section, target}, [owner, fieldSearchText(field)], field.name);
          const child = field.nestedTypes?.length === 1 && models.get(field.nestedTypes[0]);
          if (child?.fields?.length && !ancestors.has(child.name)) {
            visit(child.fields, target + arraySuffix(field.type), new Set([...ancestors, child.name]));
          }
        }
      }
      visit(method[section+'Fields'], '', new Set([owner]));
    }
    const codes = method.resultCodes || {};
    for (const group of [{api:'framework',title:t('平台通用'),rows:codes.framework}, ...(codes.business || [])]) {
      const byCode = new Map();
      for (const row of group.rows || []) {
        if (!byCode.has(row.code)) byCode.set(row.code, []);
        byCode.get(row.code).push(row.status, row.meaning, row.action);
      }
      for (const [target, words] of byCode) {
        add(t('错误码'), target, `${context} · ${group.api === 'framework' ? group.title : group.api}`,
          {...route, section:'errors', target, group: group.api}, [...words, group.title, group.scenario,
          resultCodeNote(group.note), resultCodeNote(codes.scopeNote)]);
      }
    }
  }
  for (const model of data.models) {
    const kind = t(model.kind === 'enum' ? '枚举' : '模型');
    const route = {model:model.name};
    add(kind, model.name, model.description || kind, route, model.extends || []);
    for (const field of model.fields || []) {
      add(t('模型字段'), field.name, model.name, {...route, target:field.path || field.name}, [fieldSearchText(field)]);
    }
    for (const value of model.values || []) {
      add(t('枚举值'), value.name, model.name, {...route, target:value.name}, [value.description, ...(value.arguments || [])]);
    }
  }
  localized.set(locale, rows);
  return rows;
}

const contractSections = [['request', '入参'], ['response', '出参'], ['errors', '错误码']];
const arraySuffix = type => '[*]'.repeat(fieldType(type || '').collectionDepth);
const normalizePath = path => String(path || '').replaceAll('[]', '[*]');
const pathWithin = (path, parent) => path.startsWith(parent + '.');
const modelCatalogs = new WeakMap();
function modelIndex(models) {
  if (!modelCatalogs.has(models)) modelCatalogs.set(models, new Map(models.map(model => [model.name, model])));
  return modelCatalogs.get(models);
}

function fieldConstraints(field, owner) {
  const requirement = field.requirementText?.trim();
  const constraints = [];
  if (requirement && field.requirement !== 'unspecified' && requirement.toLowerCase() !== field.requirement) {
    constraints.push(['适用条件', requirement]);
  }
  if (field.format && field.format !== field.type) constraints.push(['格式', field.format]);
  if (field.note) constraints.push(['约束', field.note]);
  if (Object.hasOwn(field, 'defaultValue')) constraints.push(['初始值', field.defaultValue]);
  if (field.inheritedFrom && field.inheritedFrom !== owner) constraints.push(['继承自', field.inheritedFrom]);
  return constraints;
}

/** Read the method-specific root first, then follow the same collection shapes as the AIS mapping tree. */
export function renderContractFieldDefinition(catalog, methodId, side, path) {
  if (!['request', 'response'].includes(side) || !path) return '';
  const method = catalog?.methods?.find(item => item.id === methodId);
  if (!method) return '';
  if (side === 'request' && methodId.startsWith('notify') && path === 'responseText') {
    const ackMethod='build'+methodId.slice('notify'.length)+'Ack';
    return `<div class="contract-field-definition"><p><code>${esc(method.service)}.${esc(ackMethod)}</code> · <code>String</code></p>
      <h3><code>responseText</code></h3><p>${t('回执构造方法接收的原始字符串，包含空串、空格及换行。渠道可用它生成机构约定的 HTTP 应答。')}</p></div>`;
  }
  const models = modelIndex(catalog.models);
  const root = method[side + 'Type'];
  const segments = normalizePath(path).split('.');
  let owner = root;
  let fields = method[side + 'Fields'];
  let field;
  for (const [index, segment] of segments.entries()) {
    const name = segment.split('[')[0];
    field = fields?.find(candidate => candidate.name === name);
    if (!field) return '';
    const { collectionDepth, modelName } = fieldType(field.type || '');
    const last = index === segments.length - 1;
    if (segment !== name + '[*]'.repeat(collectionDepth) && !(last && segment === name)) return '';
    if (!last) {
      if (!field.nestedTypes?.includes(modelName)) return '';
      owner = modelName;
      fields = models.get(owner)?.fields;
    }
  }
  const direction = side === 'request' ? '入参' : '出参';
  const requiredness = requirements[field.requirement] || '未声明';
  const declaredEnums = new Set(field.enumTypes || []);
  const enumNames = new Set([...declaredEnums, ...(field.relatedEnumTypes || [])]);
  const enums = [...enumNames].map(name => {
    const model = models.get(name);
    if (!model?.values?.length) return '';
    return `<section class="contract-definition-enum"><h4>${t(declaredEnums.has(name) ? '枚举取值' : '枚举参考')} <code>${esc(name)}</code></h4>${enumTable(model)}</section>`;
  }).join('');
  return `<div class="contract-field-definition">
    <p class="contract-definition-context"><code>${esc(method.service)}.${esc(method.name)}</code><span>${t(direction)}</span><code>${esc(root)}</code></p>
    <h3><code>${esc(normalizePath(path).replaceAll('[*]', '[]'))}</code></h3>
    ${field.description ? `<p class="contract-definition-description">${esc(field.description)}</p>` : ''}
    <dl class="contract-definition-facts">
      <dt>${t('类型')}</dt><dd><code>${esc(field.type)}</code></dd>
      <dt>${t('要求')}</dt><dd title="${esc(field.requirementText)}">${t(requiredness)}</dd>
      ${owner !== root ? `<dt>${t('所属模型')}</dt><dd><code>${esc(owner)}</code></dd>` : ''}
      ${fieldConstraints(field, owner).map(([label, value]) => `<dt>${t(label)}</dt><dd>${esc(value)}</dd>`).join('')}
    </dl>${enums}
  </div>`;
}

function fieldTable(fields, prefix, label, owner, models, state) {
  if (!fields?.length) return `<p class="field-hint">${t('当前类型没有字段定义。')}</p>`;
  const target = normalizePath(state.target);
  function rows(list, parent, ownerName, seen, depth) {
    const inherited = field => Boolean(field.inheritedFrom && field.inheritedFrom !== ownerName);
    const sorted = [...list].sort((a, b) => Number(inherited(a)) - Number(inherited(b)));
    return sorted.map(field => {
      const fullPath = parent ? `${parent}.${field.name}` : field.path || field.name;
      const childPath = fullPath + arraySuffix(field.type);
      const linkedTypes = new Set([...(field.nestedTypes || []), ...(field.enumTypes || [])]);
      const nested = (field.nestedTypes || []).map(name => models.get(name)).filter(m => m?.fields?.length);
      const child = nested.length === 1 && !seen.has(nested[0].name) ? nested[0] : null;
      const open = child && (state.expanded?.has(childPath) || pathWithin(target, childPath));
      const active = Boolean(target && (fullPath === target || childPath === target));
      const modelPath = state.rootModel ? `${state.rootModel}.${childPath}` : childPath;
      const type = String(field.type || '').split(/([A-Za-z_$][\w$]*)/)
        .map(token => linkedTypes.has(token) ? modelLink(token, modelPath, state.section) : esc(token)).join('');
      const requireNote = field.requirementText?.trim();
      const notes = fieldConstraints(field, ownerName);
      const name = `<code>${esc(field.name)}</code>`;
      return `<tr tabindex="-1" data-contract-target-row="${esc(fullPath)}" class="contract-field-row${active ? ' contract-target' : ''}">
        <td><div class="contract-field-key" style="--field-depth:${Math.min(depth,5)}" title="${esc(fullPath)}">
          ${child ? `<button type="button" data-contract-expand="${esc(childPath)}" aria-expanded="${Boolean(open)}" aria-label="${t(open?'折叠':'展开')} ${esc(fullPath)}"><span class="contract-caret" aria-hidden="true"></span>${name}</button>` : `<span class="contract-leaf">${name}</span>`}
        </div>${active && parent ? `<small class="contract-hit-path"><code>${esc(fullPath)}</code></small>` : ''}</td>
        <td><code>${type}</code>${field.relatedEnumTypes?.length ? `<small class="contract-field-note">${t('枚举参考')} ${field.relatedEnumTypes.map(n => modelLink(n, modelPath, state.section)).join(' · ')}</small>` : ''}</td>
        <td><span class="contract-requiredness ${esc(field.requirement)}" title="${esc(requireNote)}">${t(requirements[field.requirement] || '未声明')}</span></td>
        <td><p>${esc(field.description || '—')}</p>${notes.length ? `<details class="contract-field-detail"><summary>${t('字段约束')}</summary>${notes.map(([label, value]) => `<p>${t(label)} · ${esc(value)}</p>`).join('')}</details>` : ''}</td>
      </tr>${open ? rows(child.fields, childPath, child.name, new Set([...seen, child.name]), depth + 1) : ''}`;
    }).join('');
  }
  return `<div class="contract-table-wrap" role="region" aria-label="${esc(t(label))}" tabindex="0"><table class="contract-table contract-field-table"><thead><tr><th scope="col">${t('字段')}</th><th scope="col">${t('类型')}</th><th scope="col">${t('要求')}</th><th scope="col">${t('说明')}</th></tr></thead><tbody>${rows(fields, prefix, owner, new Set([owner]), 0)}</tbody></table></div>`;
}

function enumTable(model, target) {
  const rows = (model.values || []).map(value => `<tr tabindex="-1" data-contract-target-row="${esc(value.name)}" class="${target === value.name ? 'contract-target' : ''}">
    <td><code>${esc(value.name)}</code></td><td><code>${esc(value.arguments?.join(', ') || '—')}</code></td><td>${esc(value.description || '—')}</td>
  </tr>`);
  return `<div class="contract-table-wrap" role="region" aria-label="${t('枚举值')}" tabindex="0"><table class="contract-table"><thead><tr>
    <th scope="col">${t('名称')}</th><th scope="col">${t('构造值')}</th><th scope="col">${t('说明')}</th>
  </tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
}

function resultCodeTable(rows, framework, target) {
  const body = rows.map(row => `<tr tabindex="-1" data-contract-target-row="${esc(row.code)}" class="${target === row.code ? 'contract-target' : ''}">
    <td><code>${esc(row.code)}</code></td><td><code>${esc(row.status)}</code></td>
    ${framework ? `<td>${esc(row.meaning)}${row.action ? `<small class="contract-field-note">${esc(row.action)}</small>` : ''}</td>` : ''}
  </tr>`);
  return `<div class="contract-table-wrap" role="region" aria-label="${t(framework ? '平台通用结果码' : '业务结果码')}" tabindex="0"><table class="contract-table contract-code-table"><thead><tr>
    <th scope="col">resultCode</th><th scope="col">resultStatus</th>${framework ? `<th scope="col">${t('触发与处理')}</th>` : ''}
  </tr></thead><tbody>${body.join('')}</tbody></table></div>`;
}

function resultCodeSection(method, state) {
  const { business = [], framework = [], scopeNote } = method.resultCodes || {};
  function groupView(key, heading, rows, note, first, common = false) {
    const eligible = !state.group || state.group === key;
    const open = state.target ? eligible && rows.some(row => row.code === state.target) : first;
    return `<details class="contract-error-group${common ? ' contract-framework-codes' : ''}" data-contract-code-group="${esc(key)}" ${open ? 'open' : ''}>
      <summary>${heading}<small>${msg('{0} 条', rows.length)}</small></summary>
      ${note ? `<p class="field-hint">${esc(resultCodeNote(note))}</p>` : ''}
      ${resultCodeTable(rows, common, eligible ? state.target : '')}
    </details>`;
  }
  const groups = business.map((group, i) => {
    const label = group.scenario || group.title;
    const heading = `<code>${esc(group.api)}</code>${label ? `<span title="${esc(group.title || label)}">${esc(label)}</span>` : ''}`;
    return groupView(group.api, heading, group.rows || [], group.note, i === 0);
  });
  return `<section class="contract-error-codes" aria-label="${t('错误码')}" data-contract-panel="errors">
    <div class="contract-section-heading"><h3>${t('业务结果码')}</h3></div>
    ${scopeNote ? `<p class="field-hint">${esc(resultCodeNote(scopeNote))}</p>` : ''}
    ${groups.length ? groups.join('') : `<p class="field-hint">${t('该接口的业务错误码待确认。')}</p>`}
    ${framework.length ? groupView('framework', `<span>${t('平台通用结果码')}</span>`, framework, '', !business.length, true) : ''}
  </section>`;
}

function methodArticle(method, catalog, options = {}) {
  if (!method) return `<div class="empty-state"><h3>${t('没有可用的接口契约')}</h3></div>`;
  const section = contractSections.some(([key]) => key === options.section) ? options.section : 'request';
  const state = { ...options, section };
  const availability = { sdk_only: 'SDK 声明，未开放入口', configurable: 'UAT 入口待确认' }[method.availability];
  const switches = contractSections.map(([key, label]) => `<button type="button" data-contract-section="${key}" aria-pressed="${section === key}">${t(label)}</button>`);
  function fieldSection() {
    const label = section === 'request' ? '入参' : '出参';
    const type = method[section + 'Type'];
    return `<section data-contract-panel="${section}" aria-label="${t(label)}">
      <div class="contract-section-heading"><h3>${t(section === 'request' ? '请求字段' : '响应字段')}</h3>${modelLink(type, '', section)}</div>
      ${fieldTable(method[section + 'Fields'], '', label, type, modelIndex(catalog), state)}
    </section>`;
  }
  return `<article class="contract-article"><div class="contract-article-heading"><div><h2>${esc(methodLabel(method))}</h2>
    <p>${esc(method.service)}.<code>${esc(method.name)}</code></p></div>${availability ? `<span class="tag">${t(availability)}</span>` : ''}</div>
    <div class="contract-signature"><code>${esc(method.signature)}</code></div>
    <div class="contract-sections work-item-tabs" role="group" aria-label="${t('接口内容')}">${switches.join('')}</div>
    ${section === 'errors' ? resultCodeSection(method, state) : fieldSection()}
    ${method.notes?.length ? `<details class="contract-notes"><summary>${t('使用约束')}</summary><ul>${method.notes.map(note => `<li>${esc(note)}</li>`).join('')}</ul></details>` : ''}
  </article>`;
}

function catalogGroups(methods) {
  const groups = new Map();
  for (const item of methods) {
    const group = item.service || '';
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(item);
  }
  return [...groups].map(([service, items]) => {
    const title = Object.hasOwn(serviceLabels, service) ? t(serviceLabels[service]) : service || t('接口');
    return { service: service || '接口', title, items };
  });
}

function methodNavigation(groups, selectedId, enums, enumName, openGroups) {
  function group(key, title, items, attribute, activeId) {
    const active = items.some(item => item.id === activeId);
    const open = openGroups ? openGroups.has(key) : active;
    return `<details class="contract-nav-group" data-contract-service="${esc(key)}" ${open ? 'open' : ''}><summary><span>${esc(title)}</span><small>${items.length}</small></summary>${items.map(item =>
      `<button type="button" class="contract-nav-button" data-contract-${attribute}="${esc(item.id)}" title="${esc(item.subtitle || item.title)}" ${item.id === activeId ? 'aria-current="page"' : ''}><span>${esc(item.title)}</span>${item.subtitle ? `<small>${esc(item.subtitle)}</small>` : ''}</button>`
    ).join('')}</details>`;
  }
  return `<div class="contract-nav-heading"><h2>${t('接口目录')}</h2><small>${groups.reduce((sum, item) => sum + item.items.length, 0)}</small></div>` +
    groups.map(({service, title, items}) => group(service, title, items.map(item => ({id:item.id, title:methodLabel(item), subtitle:item.name})), 'method', selectedId)).join('') +
    (enums.length ? group('enums', t('枚举定义'), enums.map(item => ({id:item.name, title:item.name})), 'model', enumName) : '');
}

function compactNavigation(groups, enums, selectedId, modelName) {
  const enumSelected = enums.some(item => item.name === modelName);
  return `<div class="field contract-picker"><label for="contract-picker">${t('接口与枚举')}</label>
    <select id="contract-picker" data-contract-picker>
      <option value="" disabled ${!selectedId && !enumSelected ? 'selected' : ''}>${t('选择接口或枚举')}</option>
      ${groups.map(({ title, items }) => `<optgroup label="${esc(title)}">${items.map(item =>
        `<option value="method:${esc(item.id)}" data-contract-method="${esc(item.id)}" ${item.id === selectedId ? 'selected' : ''}>${esc(methodLabel(item))}</option>`).join('')}</optgroup>`).join('')}
      ${enums.length ? `<optgroup label="${t('枚举定义')}">${enums.map(item =>
        `<option value="model:${esc(item.name)}" data-contract-model="${esc(item.name)}" ${item.name === modelName ? 'selected' : ''}>${esc(item.name)}</option>`).join('')}</optgroup>` : ''}
    </select></div>`;
}

function modelTrail(method, prefix, model, models, preferred) {
  const parts = prefix ? prefix.split('.') : [];
  const sides = preferred === 'response' ? ['response', 'request'] : ['request', 'response'];
  const roots = method ? sides.map(side => ({
    name: method[side + 'Type'], fields: method[side + 'Fields'], side,
  })) : [];
  const libraryRoot = models.get(parts[0]);
  if (libraryRoot) roots.unshift({ name: libraryRoot.name, fields: libraryRoot.fields, library: true });

  for (const root of roots) {
    const segments = root.library ? parts.slice(1) : parts;
    const nodes = [];
    let fields = root.fields || [];
    let path = root.library ? root.name : '';
    let type = root.name;
    for (const [index, segment] of segments.entries()) {
      const field = fields.find(item => item.name === segment.replace(/\[\*\]$/, ''));
      if (!field) break;
      const names = [...(field.nestedTypes || []), ...(field.enumTypes || []), ...(field.relatedEnumTypes || [])];
      const next = index === segments.length - 1 ? model.name : field.nestedTypes?.[0];
      if (!names.includes(next)) break;
      path = path ? `${path}.${segment}` : segment;
      nodes.push({ name: next, path, label: segment });
      type = next;
      fields = models.get(next)?.fields || [];
    }
    if (nodes.length === segments.length && type === model.name) return { root, nodes };
  }
  return null;
}

function modelBreadcrumb(method, trail, prefix, section) {
  const separator = '<span aria-hidden="true" class="contract-crumb-separator">/</span>';
  const parts = [];
  if (trail?.root.library) {
    const target = trail.nodes[0]?.label.replace(/\[\*\]$/, '') || '';
    parts.push(modelLink(trail.root.name, '', '', trail.root.name, target));
  } else if (method) {
    const label = methodLabel(method);
    const [side, sideLabel] = contractSections.find(([key]) => key === (trail?.root.side || section)) || [];
    const target = trail ? prefix.replace(/\[\*\]$/, '') : '';
    parts.push(`<button type="button" data-contract-back="${esc(method.id)}"
      ${side ? `data-contract-section="${esc(side)}" data-contract-target="${esc(target)}"` : ''}>
      ${sideLabel ? `${esc(label)} · ${t(sideLabel)}` : esc(msg('返回{0}', label))}
    </button>`);
  }
  for (const [index, node] of (trail?.nodes || []).entries()) {
    parts.push(index === trail.nodes.length - 1
      ? `<code aria-current="location">${esc(node.label)}</code>`
      : modelLink(node.name, node.path, trail.root.side, node.label, trail.nodes[index + 1].path.replace(/\[\*\]$/, '')));
  }
  if (prefix && !trail) parts.push(`<code aria-current="location">${esc(prefix)}</code>`);
  return parts.length ? `<nav class="contract-breadcrumb" aria-label="${t('字段路径')}">${parts.join(separator)}</nav>` : '';
}

function modelArticle(model, method, path, catalog, options = {}) {
  const models = modelIndex(catalog);
  const prefix = normalizePath(path);
  const trail = modelTrail(method, prefix, model, models, options.section);
  const section = trail?.root.side || options.section;
  const parents = (model.extends || []).map(base => {
    return String(base).split(/([A-Za-z_$][\w$]*)/).map(token =>
      models.has(token) ? modelLink(token, '', section) : esc(token)).join('');
  });
  const isEnum = model.kind === 'enum';
  const state = { ...options, section, rootModel: !trail && !prefix ? model.name : '' };
  return `<article class="contract-article contract-model-article">
    ${modelBreadcrumb(method, trail, prefix, options.section)}
    <div class="contract-article-heading"><div><h2>${esc(model.name)}</h2>
      ${model.description ? `<p>${esc(model.description)}</p>` : ''}</div><span class="tag">${t(isEnum ? '枚举' : '模型')}</span></div>
    ${parents.length ? `<p class="contract-parents">${t('继承自')} <code>${parents.join(' · ')}</code></p>` : ''}
    <div class="contract-section-heading"><h3>${t(isEnum ? '枚举值' : '字段定义')}</h3></div>
    ${isEnum ? enumTable(model, options.target) : fieldTable(model.fields, prefix, '字段定义', model.name, models, state)}
    ${isEnum ? `<p class="field-hint contract-enum-note">${t('能力开放范围与 String 字段的取值以具体接口契约为准。')}</p>` : ''}
  </article>`;
}

function highlight(text, query) {
  const term = query.trim().toLowerCase().replaceAll('[]', '[*]');
  const index = text.toLowerCase().indexOf(term);
  if (index < 0 || !term) return esc(text);
  return esc(text.slice(0,index)) + '<mark>' + esc(text.slice(index,index + term.length)) + '</mark>' + esc(text.slice(index + term.length));
}

function searchResults(data, query, limit) {
  const term = searchTerm(query.trim());
  const words = term.split(/\s+/);
  const matches = [];
  const catalog = searchCatalog(data);
  const exactMethod = catalog.find(row => row.kind === 'SPI' && searchTerm(row.context) === term);
  for (const row of exactMethod ? [exactMethod] : catalog) {
    if (!words.every(word => row.text.includes(word))) continue;
    const score = row.key === term || row.name === term ? 0 : row.key.startsWith(term) || row.name.startsWith(term) ? 1 : row.key.includes(term) ? 2 : 3;
    matches.push({row, score});
  }
  matches.sort((a,b) => a.score - b.score);
  const visible = matches.slice(0, limit);
  return `<section class="contract-search-results"><div class="contract-search-heading"><h2>${t('搜索结果')}</h2><p role="status">${msg('{0} 条匹配', matches.length)}</p></div>
    ${matches.length ? `<ul class="contract-result-list">${visible.map(({row}) => {
      const attrs = Object.entries(row.route).map(([key,value]) => `data-contract-${key}="${esc(value)}"`).join(' ');
      return `<li><button type="button" data-contract-result ${attrs}><span class="contract-result-kind">${esc(row.kind)}</span><span class="contract-result-copy"><strong>${highlight(row.title,query)}</strong><small>${highlight(row.context,query)}</small></span><span class="contract-result-arrow" aria-hidden="true">›</span></button></li>`;
    }).join('')}</ul>${matches.length > visible.length ? `<button type="button" class="btn btn-secondary btn-small contract-more" data-contract-more>${t('显示更多')}</button>` : ''}` :
      `<div class="contract-empty"><strong>${t('未找到匹配项')}</strong><p>${t('试试字段名、SPI 方法名或错误码。')}</p></div>`}</section>`;
}

/** Render bundled contract evidence without raw HTML or external document frames. */
export function renderContracts(data, { method = 'pay', model = '', query = '', path = '', section = '', target = '', group = '', expanded, openGroups, limit = 32 } = {}) {
  if (!data?.methods || !data?.models) return `<section class="content-card"><div class="card-body"><p>${t('正在加载字段契约…')}</p></div></section>`;
  const selected = data.methods.find(item => item.id === method) || data.methods[0];
  const selectedModel = data.models.find(item => item.name === model);
  const groups = catalogGroups(data.methods);
  const search = query.trim();
  const selectedId = !selectedModel && !search ? selected?.id : '';
  const enumName = !search && selectedModel?.kind === 'enum' ? selectedModel.name : '';
  const options = {section,target,group,expanded};
  return `<section class="contract-browser" aria-label="${t('字段契约')}">
    <div class="contract-toolbar">
      <div class="field contract-search" role="search">
        <label class="visually-hidden" for="contract-search">${t('搜索字段契约')}</label>
        <div class="contract-search-input">
          <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="5.5"></circle><path d="m15 15 4 4"></path></svg>
          <input type="search" id="contract-search" data-contract-search value="${esc(query)}" placeholder="${t('搜索 SPI、字段路径、模型或错误码')}" autocomplete="off" spellcheck="false">
          ${query ? `<button type="button" class="contract-search-clear" data-contract-clear aria-label="${t('清空搜索')}">×</button>` : ''}
        </div>
      </div>
      <span class="contract-sdk">AIS SDK <b>${esc(data.sdkVersion)}</b></span>
    </div>
    ${compactNavigation(groups, data.enums || [], selectedId, enumName)}
    <div class="contract-layout">
      <nav class="contract-nav" aria-label="${t('接口契约')}">
        ${methodNavigation(groups, selectedId, data.enums || [], enumName, openGroups)}
      </nav>
      <div class="contract-main">${search ? searchResults(data, search, limit) : selectedModel ? modelArticle(selectedModel, selected, path, data.models, options) : methodArticle(selected, data.models, options)}</div>
    </div>
  </section>`;
}
