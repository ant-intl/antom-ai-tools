import {
  DELIVERY_ADAPTER_FIELDS, DELIVERY_INFORMATION_FIELDS, DELIVERY_LABELS, DELIVERY_TABLES,
  completeDeliveryRow, createDeliveryInformation, missingInterfaceSections,
} from '../assets/workbench/delivery.mjs';

import { SDK_COORDINATES } from './workbench-sdk.mjs';
import { implementationMapping } from './workbench-interface-mapping.mjs';

export function scannedSdkVersions(scan) {
  const declared = (scan?.dependencies || []).filter(row => row.coordinates === SDK_COORDINATES && row.scope !== 'test')
    .map(row => row.version);
  return [...new Set([scan?.sdkVersion, ...declared].filter(value =>
    typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.+~-]{0,99}$/.test(value) && !['LATEST', 'RELEASE'].includes(value)))];
}

class DeliveryInformationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'DeliveryInformationError';
    this.status = 422;
  }
}

function record(value, allowed, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || Object.keys(value).some(key => !allowed.includes(key))) {
    throw new DeliveryInformationError(`${label} ${DELIVERY_LABELS.invalid}`);
  }
}

function text(value, definition) {
  if (value === undefined) return '';
  if (typeof value !== 'string') throw new DeliveryInformationError(`${definition.label} ${DELIVERY_LABELS.invalid}`);
  if (value.length > (definition.maxLength || 8000)) throw new DeliveryInformationError(`${definition.label} ${DELIVERY_LABELS.tooLong}`);
  const normalized = value.trim();
  if (normalized && definition.options && !definition.options.some(([option]) => option === normalized)) {
    throw new DeliveryInformationError(`${definition.label} ${DELIVERY_LABELS.invalid}`);
  }
  return normalized;
}

function columnValue(value, definition) {
  if (!definition.multiple) return text(value, definition);
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 50 || value.some(item => typeof item !== 'string' || item.length > 128)) {
    throw new DeliveryInformationError(`${definition.label} ${DELIVERY_LABELS.invalid}`);
  }
  return [...new Set(value.map(item => item.trim()).filter(Boolean))];
}

function concreteRows(rows, methods) {
  return rows.flatMap(row => row.method === '*' && methods.length ? methods.map(method => ({ ...row, method })) : [row]);
}

/** Normalize drafts while preserving earlier handoff information. */
export function normalizeDeliveryInformation(input) {
  const initial = createDeliveryInformation();
  record(input, Object.keys(initial), DELIVERY_LABELS.overview);
  if (input.version !== 1) throw new DeliveryInformationError(DELIVERY_LABELS.invalid);
  if (input.adapter !== undefined) record(input.adapter, DELIVERY_ADAPTER_FIELDS.map(({ key }) => key), DELIVERY_LABELS.adapter);
  const information = { version: 1,
    adapter: Object.fromEntries(DELIVERY_ADAPTER_FIELDS.map(definition => [definition.key, text(input.adapter?.[definition.key], definition)])),
    ...Object.fromEntries(DELIVERY_INFORMATION_FIELDS.map(definition => [definition.key, text(input[definition.key], definition)])),
  };
  information.adapter.sha256 = information.adapter.sha256.toLowerCase();
  for (const [key, table] of Object.entries(DELIVERY_TABLES)) {
    const rows = input[key] === undefined ? [] : input[key];
    if (!Array.isArray(rows) || rows.length > (key === 'mapping' ? 4096 : 1000)) throw new DeliveryInformationError(`${table.title} ${DELIVERY_LABELS.invalid}`);
    information[key] = rows.map(row => {
      const legacyFields = key === 'interfaces' ? ['routeKey'] : key === 'security' ? ['method'] : [];
      record(row, [...table.columns.map(({ key }) => key), ...legacyFields], table.title);
      const normalized = Object.fromEntries(table.columns.map(column => [column.key, columnValue(row[column.key], column)]));
      if (key === 'security' && row.methods === undefined && row.method) {
        if (typeof row.method !== 'string') throw new DeliveryInformationError(DELIVERY_LABELS.invalid);
        normalized.methods = [row.method.trim()];
      }
      return normalized;
    });
  }
  const methods = [...new Set(information.interfaces.map(row => row.method).filter(Boolean))];
  information.security = information.security.map(row => ({ ...row,
    methods: row.methods.includes('*') && methods.length ? methods : row.methods,
  }));
  for (const item of information.interfaces) {
    const endpoints = information.endpoints.filter(row => row.method === item.method || row.method === '*');
    if (!item.institutionApi && endpoints.length) item.institutionApi = endpoints.map(row => `${row.httpMethod} ${row.url}`.trim()).join('\n');
    if (!item.notes) item.notes = endpoints.filter(row => row.notificationAck).map(row => `${row.environment} ACK ${row.notificationAck}`).join('\n');
  }
  return information;
}

/** Replace scanned identity with the artifact's actual inventory, preserving supplements only. */
export function synchronizeDeliveryInformation(input, scan) {
  const information = normalizeDeliveryInformation(input);
  if (scan.version) information.adapter.version = scan.version;
  if (scan.implementationPackage) information.implementationPackage = scan.implementationPackage;
  const versions = scannedSdkVersions(scan);
  if (versions.length) information.sdkVersion = versions.length === 1 ? versions[0] : '';
  const grouped = new Map();
  for (const item of scan.interfaces || []) {
    const current = grouped.get(item.method);
    if (current) {
      if (!current.implementationClass.split('\n').includes(item.implementationClass)) current.implementationClass += `\n${item.implementationClass}`;
    } else grouped.set(item.method, { method: item.method, implementationClass: item.implementationClass,
      spi: item.spi || '', requestType: item.requestType || '', responseType: item.responseType || '' });
  }
  information.interfaces = [...grouped.values()].map(scanned => {
    const previous = information.interfaces.find(row => row.method === scanned.method);
    return { ...scanned, institutionApi: previous?.institutionApi || '', notes: previous?.notes || '',
      ...(scanned.method.startsWith('notify') ? {fixedAck:previous?.fixedAck || '', noResultCodeReason:previous?.noResultCodeReason || ''} : {}) };
  });
  const methods = [...grouped.keys()];
  for (const key of ['mapping', 'resultCodes']) information[key] = concreteRows(information[key], methods).filter(row => methods.includes(row.method));
  information.security = information.security.map(row => ({ ...row,
    methods: row.methods.includes('*') ? methods : row.methods.filter(method => methods.includes(method)),
  }));
  information.dependencies = (scan.dependencies || []).map(row => Object.fromEntries(DELIVERY_TABLES.dependencies.columns.map(({ key }) => [key, row[key] || ''])));
  return normalizeDeliveryInformation(information);
}

export function deliveryInformationMissing(input, methods, { securityRequired = false, scan } = {}) {
  let information;
  try { information = normalizeDeliveryInformation(input); }
  catch (error) { return [error.message]; }
  const missing = [];
  for (const definition of DELIVERY_ADAPTER_FIELDS) {
    if (!information.adapter[definition.key]) missing.push(definition.label);
  }
  if (information.adapter.name && !/^[^/\\]+\.jar$/i.test(information.adapter.name)) missing.push(DELIVERY_ADAPTER_FIELDS[0].label);
  if (information.adapter.sha256 && !/^[a-f\d]{64}$/.test(information.adapter.sha256)) missing.push(DELIVERY_ADAPTER_FIELDS[2].label);
  for (const definition of DELIVERY_INFORMATION_FIELDS) {
    if (definition.required && !information[definition.key]) missing.push(definition.label);
  }
  if (information.implementationPackage && !/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+$/.test(information.implementationPackage)) missing.push(DELIVERY_INFORMATION_FIELDS.find(({ key }) => key === 'implementationPackage').label);
  const scanned = scan?.interfaces;
  if (!Array.isArray(scanned) || !scanned.length) missing.push(DELIVERY_LABELS.scanRequired);
  const actualMethods = [...new Set((scanned || []).map(row => row.method))];
  for (const method of methods) if (!actualMethods.includes(method)) missing.push(`${method} ${DELIVERY_LABELS.scannedInterfaces}`);
  for (const method of actualMethods) missing.push(...missingInterfaceSections(information, method).map(label => `${method} ${label}`));
  if (securityRequired && !information.security.length) missing.push(DELIVERY_TABLES.security.title);
  if (information.security.some(row => !completeDeliveryRow('security', row) || row.methods.some(method => !actualMethods.includes(method)))) missing.push(DELIVERY_LABELS.securityMethods);
  return [...new Set(missing)];
}

function cell(value) {
  const raw = value === undefined || value === null ? '' : String(value);
  const safe = /^[\t\r\n]|^[\s\u0000-\u001f]*[=+@-]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
}

/** One CSV contains typed records from every delivery section. */
export function deliveryCsv(project) {
  const institution = project.scope?.institutionCode || '';
  const information = project.delivery?.information == null ? null : normalizeDeliveryInformation(project.delivery.information);
  const channel = information?.channelCode || '';
  const rows = [['institutionCode', 'channelCode', 'section', 'record', 'field', 'value']];
  const append = (section, index, field, value) => rows.push([institution, channel, section, index, field, value]);
  const flatten = (section, index, value, prefix = '') => {
    for (const [key, child] of Object.entries(value || {})) {
      const name = prefix ? `${prefix}.${key}` : key;
      if (Array.isArray(child)) append(section, index, name, JSON.stringify(child));
      else if (child && typeof child === 'object') flatten(section, index, child, name);
      else append(section, index, name, child);
    }
  };
  append(DELIVERY_LABELS.overview, 1, 'flowId', project.id || '');
  append(DELIVERY_LABELS.overview, 1, 'scopeRevision', project.revision ?? '');
  flatten(DELIVERY_LABELS.scope, 1, project.scope);
  const branches = implementationMapping(project.interfaceMapping).interfaces || [];
  const routedMethods = new Set(branches.filter(branch => branch.routeKey || branch.serviceUrl || branch.sandboxServiceUrl ||
    branch.matchRule || branch.security).map(branch => branch.method));
  for (const branch of branches.filter(branch => routedMethods.has(branch.method))) {
    const routeKey = branch.routeKey || 'DEFAULT';
    flatten('SPI 路由设计', branch.method + '/' + routeKey, { ...branch, routeKey });
  }
  if (information) {
    for (const { key, label } of DELIVERY_INFORMATION_FIELDS) append(DELIVERY_LABELS.overview, 1, label, information[key]);
    if (information.sdkVersion) {
      const file = project.delivery.files?.findLast(item => item.kind === 'adapter' && item.sha256 === information.adapter.sha256);
      append(DELIVERY_LABELS.overview, 1, DELIVERY_LABELS.sdkSource, scannedSdkVersions(file?.metadata).length ? 'jar' : 'developer');
    }
    for (const { key, label } of DELIVERY_ADAPTER_FIELDS) append(DELIVERY_LABELS.adapter, 1, label, information.adapter[key]);
    for (const [tableKey, table] of Object.entries(DELIVERY_TABLES)) {
      information[tableKey].forEach((row, index) => {
        for (const { key, label } of table.columns) append(tableKey === 'mapping' ? `${row.method} ${row.direction === 'response' ? DELIVERY_LABELS.outputMappings : DELIVERY_LABELS.inputMappings}` : table.title, index + 1, label, Array.isArray(row[key]) ? JSON.stringify(row[key]) : row[key]);
      });
    }
  }
  for (const key of ['merchantMapping', 'notes']) append(DELIVERY_LABELS.overview, 1, DELIVERY_LABELS[key], project.delivery?.[key] || '');
  (project.delivery?.keyReferences || []).forEach((key, index) => {
    for (const field of ['id', 'purpose', 'environment', 'format', 'handoffReference', 'status']) append(DELIVERY_LABELS.keys, index + 1, DELIVERY_LABELS[field], key[field]);
  });
  (project.delivery?.files || []).filter(file => file.kind !== 'uatEvidence').forEach((file, index) => {
    for (const key of ['kind', 'name', 'sha256', 'revision', 'uploadedAt']) append(DELIVERY_LABELS.legacy, index + 1, key, file[key]);
  });
  return '\uFEFF' + rows.map(row => row.map(cell).join(',')).join('\r\n') + '\r\n';
}
