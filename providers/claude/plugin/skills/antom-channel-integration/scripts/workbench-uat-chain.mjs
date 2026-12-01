import { CHECKOUT_OPERATIONS, normalizeCheckoutApi } from '../assets/workbench/checkout-templates.mjs';

const SAFE_PATH = /^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*){0,5}$/;
const RESERVED_FIELDS = new Set(['__proto__', 'prototype', 'constructor']);
const RESPONSE_WRAPPERS = ['data', 'result', 'response'];
const REQUEST_WRAPPERS = ['data', 'request', 'body'];
const EXAMPLE_ID = /^UAT-(?:PAY|ACCEPTED|CAPTURE|REFUND|REFUND-ACCEPTED)-001$/;

export class UatChainError extends Error {}

const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export function uatScenarioTitle(cases, fallback) {
  const labels = cases.map(item => CHECKOUT_OPERATIONS[item?.capability]?.label || item?.title);
  return labels.length && labels.every(Boolean) ? labels.join(' → ') : fallback;
}

function dimensions(item) {
  const { cardBrand, currency, transactionMode, authenticationMode } = item.scenario || {};
  return JSON.stringify([normalizeCheckoutApi(item.checkoutApi), cardBrand, currency, transactionMode, authenticationMode]);
}

function binding(from, source, path, required = true) {
  return { fromCaseId: from.id, source, sourcePath: path, targetPath: path, required };
}

function requestBindings(item, candidates) {
  return candidates.filter(({ targetPath }) => [targetPath, ...REQUEST_WRAPPERS.map(wrapper => `${wrapper}.${targetPath}`)]
    .some(path => getField(item.request?.body, path) !== undefined));
}

function paymentBindings(payment, item) {
  const { capability } = item;
  const candidates = requestBindings(item, [binding(payment, 'response', 'paymentId', capability !== 'inquiryPayment'),
    binding(payment, 'request', 'paymentRequestId')]);
  if (capability === 'cancel' && candidates.length === 2) candidates[1].required = false;
  return candidates;
}

/** Use the generated case variants with matching payment dimensions. */
export function buildUatChains(cases) {
  const indexed = new Map();
  for (const item of cases) indexed.set(`${item.id.slice(0, item.id.lastIndexOf('-'))}:${dimensions(item)}`, item);
  const chains = [];
  for (const pay of cases.filter(item => item.capability === 'pay' && item.id.startsWith('pay-success-'))) {
    const find = (capability, variant = 'success') => indexed.get(`${capability}-${variant}:${dimensions(pay)}`);
    const fullOrPartial = capability => find(capability, 'full-success') || find(capability, 'partial-success');
    const paymentStep = item => ({ item, bindings: paymentBindings(pay, item) });
    const add = (kind, operations) => {
      const sequence = [{ item: pay, bindings: [] }, ...operations];
      const steps = sequence.map(({ item, bindings }, index, all) => ({
        id: item.id, caseId: item.id, dependsOn: index ? [all[index - 1].item.id] : [], bindings,
      }));
      const title = uatScenarioTitle(sequence.map(step => step.item));
      chains.push({ id: `${kind}:${pay.id}`, kind, title, steps });
    };
    const query = find('inquiryPayment');
    const cancel = fullOrPartial('cancel');
    const capture = fullOrPartial('capture');
    if (query) add('payment-query', [paymentStep(query)]);
    if (cancel) add('payment-cancel', [paymentStep(cancel)]);
    if (capture) add('payment-capture', [paymentStep(capture)]);

    const refund = fullOrPartial('refund');
    if (refund) {
      const refundQuery = find('inquiryRefund');
      const inquiry = refundQuery ? [{ item: refundQuery, bindings: requestBindings(refundQuery, [binding(refund, 'response', 'refundId', false),
        binding(refund, 'request', 'refundRequestId'), binding(refund, 'request', 'paymentRequestId')]) }] : [];
      if (pay.scenario?.transactionMode !== 'auth_capture') add('payment-refund', [paymentStep(refund), ...inquiry]);
      if (capture) {
        const captureReferences = ['paymentId', 'paymentRequestId'].map(path => {
          const candidate = binding(capture, 'request', path);
          return requestBindings(capture, [candidate]).length ? candidate : binding(capture, 'response', path);
        });
        add('payment-capture-refund', [paymentStep(capture),
          { item: refund, bindings: requestBindings(refund, captureReferences) }, ...inquiry]);
      }
    }
  }
  return chains;
}

function pathParts(path) {
  if (typeof path !== 'string' || path.length > 128 || !SAFE_PATH.test(path)) throw new UatChainError('Invalid chain field path');
  const keys = path.split('.');
  if (keys.some(key => RESERVED_FIELDS.has(key))) throw new UatChainError('Invalid chain field path');
  return keys;
}

function getField(value, path) {
  return pathParts(path).reduce((entry, key) => record(entry) && Object.hasOwn(entry, key) ? entry[key] : undefined, value);
}

function writeField(body, path, value) {
  const keys = pathParts(path);
  const leaf = keys.pop();
  let parent = body;
  for (const key of keys) {
    if (!Object.hasOwn(parent, key) || !record(parent[key])) {
      if (value === null) return;
      parent[key] = {};
    }
    parent = parent[key];
  }
  if (value === null) delete parent[leaf];
  else parent[leaf] = value;
}

function identifier(value) {
  if (Number.isSafeInteger(value)) value = String(value);
  return typeof value === 'string' && value.trim() && value.length <= 64
    && !/^(?:\[REDACTED\]|\*+|<[^>]+>)$/i.test(value.trim()) && !/[\x00-\x1f\x7f]/.test(value) ? value : null;
}

function parseResponse(execution) {
  try { return JSON.parse(execution.body); }
  catch { return null; }
}

function readBinding(spec, origin) {
  if (!origin) return { value: null, resolvedSourcePath: null };
  const { source, sourcePath } = spec;
  const sourceBody = source === 'response' ? parseResponse(origin.execution) : origin.execution.request?.body;
  const wrappers = source === 'response' ? RESPONSE_WRAPPERS : REQUEST_WRAPPERS;
  const paths = [sourcePath, ...wrappers.map(wrapper => `${wrapper}.${sourcePath}`)];
  const matches = paths.map(path => ({ value: identifier(getField(sourceBody, path)), resolvedSourcePath: path })).filter(entry => entry.value !== null);
  if (!matches.length || matches.some(entry => entry.value !== matches[0].value)) return { value: null, resolvedSourcePath: null };
  return matches[0];
}

function requestTargetPath(path, savedBody, editedBody) {
  const candidates = [path, ...REQUEST_WRAPPERS.map(wrapper => `${wrapper}.${path}`)];
  const find = body => {
    const matches = candidates.filter(candidate => getField(body, candidate) !== undefined);
    if (matches.length > 1) throw new UatChainError(`Ambiguous chain request field path: ${path}`);
    return matches[0];
  };
  const saved = find(savedBody);
  const edited = find(editedBody);
  if (saved && edited && saved !== edited) throw new UatChainError(`Changed chain request field path: ${path}`);
  return saved || edited || path;
}

export function hasUatResponse(item) {
  const statusCode = item?.execution?.statusCode;
  return Number.isInteger(statusCode) && statusCode >= 100 && statusCode <= 599;
}

/** Resolve one step from prior HTTP exchanges in the same chain and preserve field provenance. */
export function resolveUatChainStep(chain, caseId, cases, { bodyOverride } = {}) {
  const position = chain.steps.findIndex(step => step.caseId === caseId);
  const byId = new Map(cases.map(item => [item.id, item]));
  const item = byId.get(caseId);
  if (position < 0 || !item) throw new UatChainError('Case is not in the selected chain');
  const draft = bodyOverride === undefined ? item.request?.body : bodyOverride;
  if (!record(draft)) throw new UatChainError('Chain request must be a JSON object');
  const body = structuredClone(draft);
  const blockers = [];
  const dependencies = [];
  const origins = new Map();
  for (const { caseId: previousId } of chain.steps.slice(0, position)) {
    const previous = byId.get(previousId);
    const execution = previous?.execution;
    const lineage = execution?.chain?.dependencies;
    let reason = '';
    if (!execution?.id) reason = 'not-executed';
    else if (execution.chain?.scenarioId !== chain.id) reason = 'different-scenario';
    else if (!hasUatResponse(previous)) reason = 'no-response';
    else if (blockers.length || !Array.isArray(lineage) || lineage.length !== dependencies.length
      || lineage.some((dependency, index) => dependency?.caseId !== dependencies[index].caseId
        || dependency?.executionId !== dependencies[index].executionId)) {
      reason = 'stale-execution';
    }
    if (reason) blockers.push({ caseId: previousId, reason });
    else {
      dependencies.push({ caseId: previousId, executionId: execution.id });
      origins.set(previousId, previous);
    }
  }

  const missing = [];
  const bindings = chain.steps[position].bindings.map(spec => {
    const referenced = readBinding(spec, origins.get(spec.fromCaseId));
    const targetPath = requestTargetPath(spec.targetPath, item.request?.body, body);
    const manual = bodyOverride === undefined ? referenced.value : identifier(getField(body, targetPath));
    const value = referenced.value === null && EXAMPLE_ID.test(manual || '') ? null : manual;
    const origin = value === null ? 'missing' : value === referenced.value ? 'reference' : 'override';
    if (origin === 'missing' && spec.required) missing.push(targetPath);
    writeField(body, targetPath, value);
    return { ...spec, targetPath, value, origin, sourceValue: referenced.value, resolvedSourcePath: referenced.resolvedSourcePath };
  });
  return { body, bindings, blockers, missing, dependencies };
}
