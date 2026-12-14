import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mappingFields } from './workbench-interface-mapping.mjs';

const REFERENCE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../references/guide/reference');
const RESULT_CODE_APIS = {
  authorize: [{ api: 'AUTHORIZE', scenario: '2D' }],
  initPayment: [{ api: 'INITPAYMENT', scenario: '3DS' }],
  authenticateAuthorize: [{ api: 'AUTHENTICATEAUTHORIZE' }],
  cancel: [{ api: 'COMMONCANCEL' }],
  capture: [{ api: 'CAPTURE' }],
  inquiryPayment: [{ api: 'AUTHORIZEQUERY', scenario: 'transactionType = PAYMENT' },
    { api: 'CAPTUREQUERY', scenario: 'transactionType = CAPTURE', note: 'Confirm the supported transactionType and invocation entry before using this reference.' },
    { api: 'COMMONCANCELQUERY', scenario: 'transactionType = CANCEL', note: 'Confirm the supported transactionType and invocation entry before using this reference.' }],
  refund: [{ api: 'REFUND' }],
  inquiryRefund: [{ api: 'REFUNDQUERY' }],
  notifyPayment: [{ api: 'AUTHORIZENOTIFY' }],
  notifyCapture: [{ api: 'CAPTURENOTIFY' }],
  notifyRefund: [{ api: 'REFUNDNOTIFY' }],
};
let cached;

function plain(value = '') {
  return String(value).replace(/<br\s*\/?>/gi, '\n').replace(/<\/?(?:p|strong|em|code|a|span)(?:\s[^>]*)?>/gi, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/`([^`]+)`/g, '$1').replace(/\*\*([^*]+)\*\*/g, '$1').trim();
}

function tables(markdown) {
  const result = []; let table;
  for (const line of markdown.split('\n')) {
    if (!line.trim().startsWith('|')) { table = null; continue; }
    const cells = line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(cell => plain(cell.replace(/\\\|/g, '|')));
    if (cells.every(cell => /^:?-{2,}:?$/.test(cell))) continue;
    if (!table) { table = { headers: cells, rows: [] }; result.push(table); }
    else table.rows.push(cells);
  }
  return result;
}

function rows(markdown) {
  return tables(markdown).filter(table => /^Field$/i.test(table.headers[0])).flatMap(table => table.rows.map(cells => {
    const row = Object.fromEntries(table.headers.map((key, index) => [key, cells[index] || '']));
    const requirementKey = table.headers.find(key => /requirement/i.test(key));
    const descriptionKey = table.headers.find(key => /description|meaning/i.test(key));
    return { name: cells[0], requirementText: requirementKey ? row[requirementKey] : '', description: descriptionKey ? row[descriptionKey] : '', source: row.Source || '' };
  }));
}

function requirement(text) {
  if (!text || /unspecified|not explicitly|not specified|does not (?:declare|infer)/i.test(text)) return 'unspecified';
  if (/^(?:provided|injected) by|^platform|not supplied for notification/i.test(text)) return 'platform';
  if (/^optional/i.test(text)) return 'optional';
  if (/conditional|^required (?:if|when|for)/i.test(text)) return 'conditional';
  if (/^required|^must be|^must provide|^not null/i.test(text)) return 'required';
  if (/as agreed|confirmed.*contract|integration contract/i.test(text)) return 'contract';
  return 'unspecified';
}

function section(markdown, name) {
  const heading = new RegExp('^## ' + name + '\\s*$', 'm').exec(markdown);
  if (!heading) return '';
  return markdown.slice(heading.index + heading[0].length).split(/^## /m)[0];
}

function resultCodeCatalog(catalogMarkdown, rulesMarkdown) {
  const business = new Map();
  const headings = [...catalogMarkdown.matchAll(/^### ([A-Z][A-Z0-9]*) — ([^\n]+)$/gm)];
  for (const [index, match] of headings.entries()) {
    const body = catalogMarkdown.slice(match.index + match[0].length, headings[index + 1]?.index ?? catalogMarkdown.length);
    const table = tables(body).find(item => item.headers[0] === 'Platform standard status');
    if (!table?.rows.length) throw new Error(`Missing result-code table: ${match[1]}`);
    business.set(match[1], { api: match[1], title: plain(match[2]),
      rows: table.rows.map(([status, code]) => ({ status, code })) });
  }
  const frameworkTable = tables(section(rulesMarkdown, 'Framework error codes are separate from institution business codes'))
    .find(table => table.headers[0] === 'resultCode');
  if (!frameworkTable?.rows.length) throw new Error('Missing framework result codes.');
  const framework = frameworkTable.rows.map(([code, status, meaning, action]) => ({ code, status, meaning, action }));
  return method => {
    const groups = (RESULT_CODE_APIS[method] || []).map(({ api, scenario = '', note = '' }) => {
      const group = business.get(api);
      if (!group) throw new Error(`Missing result codes for ${method}: ${api}`);
      return { ...group, scenario, note };
    });
    return { business: groups, framework, missingBusiness: groups.length === 0,
      scopeNote: groups.length ? 'The business catalog primarily covers card payments. Confirm applicability for other payment methods. Result status alone does not determine the final transaction outcome.' : '',
      source: { business: 'references/result-code-catalog.md', framework: 'references/result-code-rules.md' } };
  };
}

async function optionalFile(filename) {
  try { return await readFile(path.join(REFERENCE_ROOT, filename), 'utf8'); }
  catch (error) { if (error.code === 'ENOENT') return ''; throw error; }
}

function freeze(value) {
  if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); }
  return value;
}

/** Build a read-only catalog from bundled SDK evidence and field notes. */
async function buildContracts() {
  const [raw, paymentNotes, refundNotes, vaultDisputeNotes, catalogMarkdown, rulesMarkdown] = await Promise.all([
    readFile(path.join(REFERENCE_ROOT, 'contracts.json'), 'utf8'),
    readFile(path.join(REFERENCE_ROOT, 'payment-field-notes.json'), 'utf8'),
    readFile(path.join(REFERENCE_ROOT, 'refund-field-notes.json'), 'utf8'),
    readFile(path.join(REFERENCE_ROOT, 'vault-dispute-field-notes.json'), 'utf8'),
    readFile(path.resolve(REFERENCE_ROOT, '../../result-code-catalog.md'), 'utf8'),
    readFile(path.resolve(REFERENCE_ROOT, '../../result-code-rules.md'), 'utf8'),
  ]);
  const snapshot = JSON.parse(raw);
  const resultCodesFor = resultCodeCatalog(catalogMarkdown, rulesMarkdown);
  const notes = { ...JSON.parse(paymentNotes).methods, ...JSON.parse(refundNotes).methods, ...JSON.parse(vaultDisputeNotes).methods };
  const typeIndex = new Map(snapshot.types.map(type => [type.name, type]));
  const modelMarkdown = new Map(await Promise.all(snapshot.types.map(async type => [type.name, await optionalFile(`models/${type.name}.md`)])));
  const modelRows = new Map([...modelMarkdown].map(([name, markdown]) => [name, rows(markdown)]));

  function fields(typeName, { rules = {}, markdownRows = [], prefix = '' } = {}, seen = new Set()) {
    const type = typeIndex.get(typeName);
    if (!type || seen.has(typeName)) return [];
    const nextSeen = new Set([...seen, typeName]);
    const inherited = (type.extends || []).flatMap(base => fields(base.replace(/<.*>/, ''), { rules, markdownRows, prefix }, nextSeen));
    const own = (type.fields || []).map(field => {
      const rule = rules[field.name] || {};
      const reference = markdownRows.find(row => row.name === field.name) || modelRows.get(typeName)?.find(row => row.name === field.name) || {};
      const requirementText = plain(rule.requirement || reference.requirementText || 'Not specified');
      const tokens = [...new Set(field.type.match(/[A-Za-z_$][\w$]*/g) || [])].filter(name => typeIndex.has(name));
      const result = {
        name: field.name, path: prefix + field.name, type: field.type,
        description: plain(rule.description || reference.description || field.description),
        requirement: requirement(requirementText), requirementText,
        format: plain(rule.format || ''), note: plain(rule.note || ''),
        inheritedFrom: type.name,
        nestedTypes: tokens.filter(name => !typeIndex.get(name).enumValues?.length),
        enumTypes: tokens.filter(name => typeIndex.get(name).enumValues?.length),
        // A documented String value reference is not a Java enum binding.
        relatedEnumTypes: ['PaymentFactor', 'CaptureRequest'].includes(typeName) && field.name === 'captureMode'
          && /AUTOMATIC/.test(field.description) && /MANUAL/.test(field.description) && typeIndex.has('CaptureMode') ? ['CaptureMode'] : [],
        annotations: [...(field.annotations || [])],
        source: { path: type.source, line: field.line },
      };
      if (Object.hasOwn(field, 'initializer')) result.defaultValue = field.initializer;
      return result;
    });
    const ownNames = new Set(own.map(field => field.name));
    return [...inherited.filter(field => !ownNames.has(field.name)), ...own];
  }

  const models = snapshot.types.map(type => ({
    name: type.name, qualifiedName: type.qualifiedName, kind: type.enumValues?.length ? 'enum' : 'model',
    description: plain(type.description), extends: [...(type.extends || [])], fields: fields(type.name),
    values: (type.enumValues || []).map(value => ({ name: value.name, arguments: [...(value.arguments || [])], description: plain(value.description) })),
    source: { path: type.source, sha256: type.sourceSha256 || type.sha256 },
  }));
  const methods = await Promise.all(snapshot.spi.map(async spi => {
    const markdown = await optionalFile(spi.documentation);
    const methodNotes = notes[spi.method] || {};
    return {
      id: spi.method, service: spi.spi, name: spi.method, label: spi.purpose,
      signature: `${spi.responseType} ${spi.method}(${spi.requestType} request)`,
      availability: spi.status, purpose: spi.purpose,
      requestType: spi.requestType, responseType: spi.responseType,
      mappingFields: mappingFields({ id: spi.method, requestType: spi.requestType, responseType: spi.responseType }),
      requestFields: fields(spi.requestType, { rules: methodNotes.input, markdownRows: rows(section(markdown, 'Request')) }),
      responseFields: fields(spi.responseType, { rules: methodNotes.output, markdownRows: rows(section(markdown, 'Response')) }),
      resultCodes: resultCodesFor(spi.method),
      notes: [...new Set([...(methodNotes.notes || []), ...section(markdown, 'Usage constraints').split('\n').filter(line => /^- /.test(line)).map(line => plain(line.slice(2)))])],
      operation: spi.operation || null,
      endpointTemplate: spi.httpPath || '', routeKey: spi.routeKey || '', defaultBehavior: spi.defaultBehavior,
      source: { documentation: `references/guide/reference/${spi.documentation}`, api: methodNotes.source || null },
    };
  }));
  return freeze({ schemaVersion: 1, sdkVersion: snapshot.sdk.version, asOf: snapshot.asOf,
    requirednessPolicy: snapshot.requirednessPolicy, unifiedWebhook: snapshot.unifiedWebhook, methods, models, enums: models.filter(model => model.kind === 'enum') });
}

export function loadContracts() {
  if (!cached) cached = buildContracts().catch(error => { cached = undefined; throw error; });
  return cached;
}
