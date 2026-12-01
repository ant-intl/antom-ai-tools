import { randomUUID, createHash } from 'node:crypto';
import { deliverySdkIssue, seedDeliveryDesign } from '../assets/workbench/delivery.mjs';
import { readReviewReceipt } from '../assets/workbench/review-receipt.mjs';
import { UatChainError, buildUatChains, hasUatResponse, resolveUatChainStep, uatScenarioTitle } from './workbench-uat-chain.mjs';
import {
  applyCardTransactionMode, buildCheckoutBody, CHECKOUT_CLIENT_ID, CHECKOUT_METHODS, CHECKOUT_OPERATIONS, CHECKOUT_SANDBOX_ORIGIN, CHECKOUT_TEMPLATE_VERSION,
  CHECKOUT_TRANSIENT_BODY_FIELDS, normalizeCheckoutApi, checkoutReferencePath, checkoutRequestId, checkoutRequestIdTarget, checkoutSandboxUrl,
} from '../assets/workbench/checkout-templates.mjs';
import { deliveryInformationMissing, scannedSdkVersions, normalizeDeliveryInformation, synchronizeDeliveryInformation } from './workbench-delivery.mjs';
import {
  sharedWebhookMethods, selectedMethods, sameScope, uatScopeMissing, outdatedBindingScope, supportsAssetBinding, supportsCard, hasCardPayment, supportsPaymentSpi, NOTIFICATIONS, PAYMENT_METHODS, TRANSACTIONS, VAULT_METHODS, VAULT_NOTIFICATIONS,
  amountScopes, capabilityLabels, emptyScope, installmentTermsError, institutionCodeError,
} from '../assets/workbench/scope-options.mjs';
import { SDK_VERSION, SDK_SHA256 } from './workbench-sdk.mjs';

export { buildUatChains, hasUatResponse } from './workbench-uat-chain.mjs';

/** Local workflow records. These functions never invoke or approve a platform operation. */
export class DomainError extends Error {
  constructor(message, status = 422, details = []) {
    super(message);
    this.name = 'DomainError';
    this.status = status;
    this.details = details;
  }
}

const JAVA_KEYWORDS = new Set('abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for goto if implements import instanceof int interface long native new package private protected public return short static strictfp super switch synchronized this throw throws transient try void volatile while true false null _'.split(' '));
const now = () => new Date().toISOString();
const clone = value => structuredClone(value);
const emptyReview = () => ({ status: 'pending', reviewer: '', record: '', notes: '', confirmedAt: null });

const emptyEnvironment = () => ({ status: 'waiting', readyAt: null, artifactSha256: '', scopeFingerprint: '', endpoints: {}, caseFixtures: {} });
export function createProject() {
  return {
    schemaVersion: 3, id: randomUUID(), revision: 0, scope: emptyScope(),
    generation: { status: 'idle', message: '', files: [], createdAt: null },
    delivery: { files: [], keyReferences: [], merchantMapping: '', notes: '', status: 'draft', submittedAt: null },
    uatEnvironment: emptyEnvironment(), uat: { cases: [], runs: [], exportedAt: null },
    review: emptyReview(), history: [],
  };
}

/** Preserve supplied material while requiring legacy projects to confirm the new scenario dimensions. */
export function migrateProject(project) {
  project.delivery = { files: [], keyReferences: [], merchantMapping: '', notes: '', ...project.delivery };
  if (project.delivery.information) {
    const artifact = project.delivery.files.findLast(file => file.kind === 'adapter');
    project.delivery.information = Array.isArray(artifact?.metadata?.interfaces)
      ? synchronizeDeliveryInformation(project.delivery.information, artifact.metadata)
      : normalizeDeliveryInformation(project.delivery.information);
    if (project.delivery.status !== 'submitted' && Array.isArray(artifact?.metadata?.interfaces)) {
      project.delivery.designSeed = seedDeliveryDesign(project.delivery.information, project.interfaceMapping, project.delivery.designSeed);
    }
  }
  // Earlier card scopes stored the second 3DS step only in the generated SPI selection.
  const capabilities = project.scope?.capabilities;
  if (project.scope?.paymentType === 'card' && capabilities?.includes('pay')
    && project.spec?.spi?.includes('authenticateAuthorize') && !capabilities.includes('authenticateAuthorize')) {
    capabilities.push('authenticateAuthorize');
  }
  if (project.scope?.paymentType === 'non-card') delete project.scope.nonCardCheckoutApi;
  if (project.schemaVersion === 3) {
    migrateSdkContract(project);
    for (const item of project.uat?.cases || []) {
      item.request.headers ??= { 'Content-Type': 'application/json' };
      item.requestExample ??= clone(item.request);
      item.requestCustomized ??= false;
    }
    project.uat.runs ??= [];
    migrateScenarioRuns(project);
    retireInactiveCheckoutCases(project);
    refreshCheckoutTemplates(project);
    migrateSandboxRequests(project);
    compactCheckoutCases(project);
    if (project.uat.currencyTasks?.length) {
      const tasks = project.uat.currencyTasks;
      const previous = tasks.map(task => [task.method, task.currency, task.executionId, task.execution?.id]);
      synchronizeCurrencyTasks(project);
      const current = project.uat.currencyTasks.map(task => [task.method, task.currency, task.executionId, task.execution?.id]);
      if (JSON.stringify(previous) !== JSON.stringify(current)) invalidateUatReview(project);
    }
    return project;
  }
  const previousVersion = project.schemaVersion;
  const previousScope = project.scope || {};
  project.uat ??= { cases: [], runs: [], exportedAt: null };
  project.uat.cases ??= [];
  migrateSdkContract(project);
  project.schemaVersion = 3;
  project.scope = { ...emptyScope(), ...previousScope, ...(previousVersion === 2 ? {} : {
    cardBrands: [], currencies: [], transactionModes: [], installments: { supported: null, terms: [] },
    captureTypes: [], refundTypes: [], cancelTypes: [], disputeNotifications: [],
  }),
    vaulting: { supported: null, capabilities: [], notifications: [] },
    dispute: { supported: null, capabilities: [] },
  };
  project.delivery = { files: [], keyReferences: [], merchantMapping: '', notes: '', ...project.delivery, status: 'draft', submittedAt: null };
  delete project.deployment;
  project.uatEnvironment = emptyEnvironment();
  project.uat = { cases: [], runs: [], exportedAt: null };
  project.review = emptyReview();
  return project;
}

/** Keep prior materials as evidence while updating the active SDK capability inventory. */
function migrateSdkContract(project) {
  const removedMethods = new Set(['acceptDispute', 'supplyDefenseDocument', 'downloadDisputeEvidence']);
  const removed = project.scope?.dispute?.capabilities?.some(method => removedMethods.has(method));
  const generation = project.generation || {};
  const hasGeneration = Boolean(generation.sdkVersion || generation.sdkSha256 || generation.files?.length || generation.status === 'ready');
  const archived = generation.status === 'idle' && project.sdkHistory?.length
    && project.contractSdkVersion === SDK_VERSION && project.contractSdkSha256 === SDK_SHA256;
  const currentContract = (!project.contractSdkVersion || project.contractSdkVersion === SDK_VERSION)
    && (!project.contractSdkSha256 || project.contractSdkSha256 === SDK_SHA256);
  const currentSpec = !project.spec || project.spec.sdkVersion === SDK_VERSION;
  if (!removed && currentContract && currentSpec && (!hasGeneration || generatedWithCurrentSdk(generation) || archived)) return;
  project.sdkHistory = [...(project.sdkHistory || []), {
    sdkVersion: generation.sdkVersion || project.spec?.sdkVersion || project.contractSdkVersion || '',
    sdkSha256: generation.sdkSha256 || project.contractSdkSha256 || '',
    revision: project.revision || 0, recordedAt: now(),
    scope: clone(project.scope), spec: project.spec ? clone(project.spec) : null,
    generation: { ...clone(project.generation), files: (project.generation.files || []).map(({ storagePath, ...file }) => clone(file)) },
    uat: clone(project.uat),
    review: clone(project.review),
    deliveryStatus: project.delivery.status, submittedAt: project.delivery.submittedAt,
  }];
  project.contractSdkVersion = SDK_VERSION;
  project.contractSdkSha256 = SDK_SHA256;
  project.revision = (project.revision || 0) + 1;
  if (removed) {
    project.scope.dispute.capabilities = project.scope.dispute.capabilities.filter(method => !removedMethods.has(method));
    if (!project.scope.disputeNotifications?.length) project.scope.dispute.supported = null;
  }
  try { project.spec = validateScope(project.scope).spec; }
  catch (error) { if (!(error instanceof DomainError)) throw error; delete project.spec; }
  project.generation = { ...project.generation, status: 'idle', message: 'AIS SDK 基线已更新，请重新生成脚手架。' };
  project.delivery.status = 'draft'; project.delivery.submittedAt = null;
  preserveUatExecutions(project);
  for (const item of project.uat.cases) {
    delete item.execution; delete item.executionAttempt;
    item.status = 'not_run'; item.traceId = ''; item.actualResponse = ''; item.executedAt = null;
  }
  for (const run of project.uat.runs || []) run.superseded = true;
  project.uat.exportedAt = null; delete project.uat.exportSha256;
  project.uatEnvironment = emptyEnvironment();
  project.review = emptyReview();
}

function field(value, label, maximum = 2048) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw new DomainError(`${label}格式不正确`);
  if (value.length > maximum) throw new DomainError(`${label}内容过长`);
  return value.trim();
}

/** Reject secret values, not references to externally managed key material. */
export function assertSafeContent(value) {
  const seen = new Set();
  function visit(item, key = '', parent = '') {
    const path = parent ? `${parent}.${key}` : key;
    if (CHECKOUT_TRANSIENT_BODY_FIELDS.some(field => path === field || path.endsWith(`.${field}`))
      && item !== undefined && item !== null && item !== '' && item !== '[REDACTED]') {
      throw new DomainError('请用 [REDACTED] 脱敏收银台测试字段，实际值仅用于本次发送');
    }
    if (item && typeof item === 'object') {
      if (seen.has(item)) throw new DomainError('材料格式不正确');
      seen.add(item);
      for (const [name, nested] of Object.entries(item)) visit(nested, name, path);
      seen.delete(item);
      return;
    }
    if (/^(?:cardNo|cardNumber|pan|cvv|cvc)$/i.test(key) && typeof item === 'number') {
      throw new DomainError('请使用脱敏或合成测试材料，不要保存完整卡号或安全码');
    }
    if (typeof item !== 'string') return;
    if (/^\s*[\[{]/.test(item) && item.includes('"paymentMethodMetaData"')) {
      let parsed;
      try { parsed = JSON.parse(item); } catch { /* free-form evidence */ }
      if (parsed) visit(parsed, key, parent);
    }
    if (/-----BEGIN (?:[A-Z ]*PRIVATE KEY|OPENSSH PRIVATE KEY)-----/.test(item)
      || /["']?(?:privateKey|secretKey|apiKey|accessToken|refreshToken|authCode|clientSecret|password)["']?\s*[:=]\s*["']?(?!\[REDACTED\]|\*{3})[^\s"',}]{4,}/i.test(item)) {
      throw new DomainError('请仅填写密钥标识或安全交付记录，不要保存密钥原文');
    }
    if (/^(?:privateKey|secretKey|apiKey|accessToken|refreshToken|authCode|clientSecret|password)$/i.test(key) && item && !/^\[REDACTED\]$|^\*+$/.test(item)) {
      throw new DomainError('请仅填写密钥标识或安全交付记录，不要保存密钥原文');
    }
    if (/^(?:cardNo|cardNumber|pan|cvv|cvc)$/i.test(key) && /^\d{3,19}$/.test(item.replace(/[ -]/g, ''))) {
      throw new DomainError('请使用脱敏或合成测试材料，不要保存完整卡号或安全码');
    }
    if (/["'](?:cardNo|cardNumber|pan)["']\s*:\s*["']\d[\d -]{11,22}["']|["'](?:cvv|cvc)["']\s*:\s*["']?\d{3,4}(?:["'}\s,])/i.test(item)) {
      throw new DomainError('请使用脱敏或合成测试材料，不要保存完整卡号或安全码');
    }
  }
  visit(value);
  return value;
}

function selections(input, permitted, label) {
  if (!Array.isArray(input) || input.some(item => typeof item !== 'string' || !permitted.includes(item))) {
    throw new DomainError(`请选择有效的${label}`);
  }
  return permitted.filter(item => input.includes(item));
}

export function validateScope(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new DomainError('请填写集成场景');
  assertSafeContent(input);
  const institutionCode = field(input.institutionCode, '机构编码', 64);
  const codeError = institutionCodeError(institutionCode);
  if (codeError) throw new DomainError(codeError);
  const artifactToken = institutionCode.toLowerCase().replaceAll('_', '-');
  const token = artifactToken.replaceAll('-', '');
  const artifactId = `channel-${artifactToken}-adapter`;
  const channelCode = `acichannel${token}`;
  if (!token || !/^[a-z][a-z0-9-]{1,63}$/.test(artifactId) || !/^[a-z][a-z0-9_-]{1,63}$/.test(channelCode)) {
    throw new DomainError('机构编码无法生成有效的工程标识，请调整编码');
  }
  let namespace = token;
  if (/^\d/.test(namespace) || JAVA_KEYWORDS.has(namespace)) namespace = `channel_${namespace}`;
  const groupId = `com.${namespace}.channel`;
  const packageName = `${groupId}.adapter`;
  if (groupId.length >= 160 || packageName.length >= 160) throw new DomainError('机构编码过长');
  const paymentType = input.paymentType;
  if (!['card', 'non-card', 'mixed'].includes(paymentType)) throw new DomainError('请选择支付类型');
  const nonCardCheckoutApi = supportsAssetBinding(input) ? input.nonCardCheckoutApi : undefined;
  if (nonCardCheckoutApi !== undefined && !['apm', 'wallet'].includes(nonCardCheckoutApi)) throw new DomainError('非卡支付使用 APM');
  const capabilities = selections(input.capabilities, TRANSACTIONS, '交易能力');
  const payment = PAYMENT_METHODS.some(method => capabilities.includes(method));
  const notifications = selections(input.notifications, NOTIFICATIONS, '通知能力');
  let authenticationModes = [];
  let threeDS = 'none';
  const cardPayment = hasCardPayment({paymentType, capabilities});
  if (supportsCard(input)) {
    authenticationModes = selections(input.authenticationModes || [], ['2d', '3d'], '认证场景');
    if (cardPayment && !authenticationModes.length) throw new DomainError('请选择 2D、3DS 或同时支持');
    if (authenticationModes.includes('3d')) {
      if (!['one', 'two'].includes(input.threeDS)) throw new DomainError('请选择 3DS 调用方式');
      threeDS = input.threeDS;
    } else if (input.threeDS && input.threeDS !== 'none') {
      throw new DomainError('仅支持 2D 时不应选择 3DS 调用方式');
    }
  } else {
    const modes = selections(input.authenticationModes || [], ['2d', '3d'], '认证场景');
    if (modes.includes('3d') || (input.threeDS && input.threeDS !== 'none')) throw new DomainError('非卡支付不支持 3DS');
  }
  if (capabilities.some(method => ['inquiryPayment', 'cancel', 'capture'].includes(method)) && !payment) {
    throw new DomainError('所选交易能力需要同时选择支付');
  }
  if (capabilities.includes('inquiryRefund') && !capabilities.includes('refund')) throw new DomainError('退款查询需要同时选择退款');
  if (paymentType === 'non-card' && (capabilities.includes('capture') || notifications.includes('notifyCapture'))) {
    throw new DomainError('非卡支付不支持请款或请款通知');
  }
  const securityFeatures = input.securityFeatures;
  if (!securityFeatures || typeof securityFeatures.signature !== 'boolean' || typeof securityFeatures.encryption !== 'boolean') {
    throw new DomainError('请选择是否需要签名和加密处理');
  }
  function codes(value, label, expression, maximum, required) {
    if (!Array.isArray(value) || value.some(item => typeof item !== 'string')) throw new DomainError(`请填写${label}`);
    const result = [...new Set(value.map(item => item.trim().toUpperCase()))].sort();
    if (result.length > maximum || result.some(item => !expression.test(item))) throw new DomainError(`${label}格式不正确，最多 ${maximum} 项`);
    if (required && !result.length) throw new DomainError(`请填写${label}`);
    return result;
  }
  const cardBrands = supportsCard(input) ? codes(input.cardBrands ?? [], '卡品牌', /^[A-Z0-9][A-Z0-9_-]{0,31}$/, 16, false) : [];
  const currencies = codes(input.currencies ?? [], '支持币种', /^[A-Z]{3}$/, 32, false);
  const transactionModes = cardPayment ? selections(input.transactionModes, ['auth_capture', 'sales'], '交易模式') : [];
  if (cardPayment && !transactionModes.length) throw new DomainError('请选择交易模式');
  if (capabilities.includes('capture') && !transactionModes.includes('auth_capture')) throw new DomainError('请款能力需要授权后请款模式');
  let installments = { supported: false, terms: [] };
  if (cardPayment) {
    if (input.installments?.supported != null && typeof input.installments.supported !== 'boolean') throw new DomainError('请选择是否支持分期');
    installments.supported = input.installments?.supported ?? null;
    if (installments.supported) {
      const terms = input.installments.terms;
      const error = installmentTermsError(terms);
      if (error) throw new DomainError(error);
      installments.terms = [...new Set(terms)].sort((a, b) => a - b);
    }
  }
  const ranges = {};
  for (const [method, key, label] of amountScopes) {
    ranges[key] = capabilities.includes(method) ? selections(input[key] ?? [], ['full', 'partial'], label + '范围') : [];
  }
  function support(value, methods, label, notificationMethods = []) {
    if (value === undefined) return { supported: false, capabilities: [], ...(notificationMethods.length ? { notifications: [] } : {}) };
    if (!value || typeof value !== 'object' || Array.isArray(value) || typeof value.supported !== 'boolean') throw new DomainError(`请选择是否支持${label}`);
    if (!value.supported) return { supported: false, capabilities: [], ...(notificationMethods.length ? { notifications: [] } : {}) };
    return { supported: true, capabilities: selections(value.capabilities || [], methods, `${label}能力`),
      ...(notificationMethods.length ? { notifications: selections(value.notifications || [], notificationMethods, `${label}通知`) } : {}) };
  }
  if (input.vaulting?.supported && !supportsAssetBinding(input)) {
    throw new DomainError('绑卡请选择授权接口 authorize。机构资产绑定接口适用于非卡支付。');
  }
  const vaulting = support(input.vaulting, VAULT_METHODS, '机构资产绑定', VAULT_NOTIFICATIONS);
  const dispute = support(input.dispute, [], '拒付');
  const suppliedEvents = selections(input.disputeNotifications || [], ['occurred', 'decision'], '拒付通知');
  if (suppliedEvents.length && input.dispute === undefined) throw new DomainError('请确认是否支持拒付');
  const disputeNotifications = dispute.supported ? suppliedEvents : [];
  const unifiedNotifications = selections(input.unifiedNotifications ?? [],
    sharedWebhookMethods({notifications, dispute, disputeNotifications}), '共用 webhook 的事件');
  const rules = input.unifiedEventRules ?? {};
  if (!rules || typeof rules !== 'object' || Array.isArray(rules)
    || Object.keys(rules).some(method => !unifiedNotifications.includes(method))) {
    throw new DomainError('事件识别规则必须属于已选择的共用 webhook 通知');
  }
  const unifiedEventRules = Object.fromEntries(unifiedNotifications.map(method => {
    const note = rules[method] ?? '';
    if (typeof note !== 'string' || note.length > 2000) throw new DomainError(method + ' 事件识别依据最多 2000 个字符');
    return [method, note];
  }));
  if (vaulting.supported && !vaulting.capabilities.length && !vaulting.notifications.length) throw new DomainError('请选择需要接入的机构资产绑定能力或通知');
  if (dispute.supported && !dispute.capabilities.length && !disputeNotifications.length) throw new DomainError('请选择需要接入的拒付通知');
  if (!capabilities.length && !notifications.length && !vaulting.supported && !dispute.supported) throw new DomainError('请至少选择一项交易或通知能力');
  const scope = {
    institutionCode, displayName: field(input.displayName, '机构名称', 160), paymentType,
    authenticationModes, threeDS, capabilities, notifications,
    ...(unifiedNotifications.length ? { unifiedNotifications, unifiedEventRules } : {}),
    securityFeatures: { signature: securityFeatures.signature, encryption: securityFeatures.encryption },
    cardBrands, currencies, transactionModes, installments, ...ranges, disputeNotifications, vaulting, dispute,
  };
  // All UAT-only dimensions stay out of the CLI schema and its supported SPI list.
  const spec = {
    schemaVersion: 1, groupId, artifactId, version: '1.0.0-SNAPSHOT', packageName, channelCode,
    sdkVersion: SDK_VERSION, paymentType, threeDS,
    spi: selectedMethods(scope), securityFeatures: clone(scope.securityFeatures),
  };
  return { scope, spec };
}

export { selectedMethods } from '../assets/workbench/scope-options.mjs';

const UAT_EXAMPLE_HEADERS = Object.freeze({ 'Content-Type': 'application/json; charset=UTF-8', Accept: 'application/json' });

function sandboxDraft(method, body, clientId = '') {
  return { method: 'POST', url: checkoutSandboxUrl(method), headers: { ...UAT_EXAMPLE_HEADERS,
    ...(clientId ? { 'Client-Id': clientId } : {}) }, body };
}

function savedClientId(request) {
  const value = Object.entries(request?.headers || {}).find(([name]) => name.toLowerCase() === 'client-id')?.[1];
  const clientId = typeof value === 'string' ? value.trim() : '';
  return CHECKOUT_CLIENT_ID.test(clientId) ? clientId : '';
}

function isSandboxRequest(method, request) {
  const url = checkoutSandboxUrl(method);
  return Boolean(url) && request?.method === 'POST' && request.url === url;
}
export function checkoutApiFor(scope) {
  if (scope?.paymentType === 'card') return 'card-api';
  if (scope?.paymentType === 'non-card') return 'apm';
  return '';
}

export function uatMethods(scope) {
  return CHECKOUT_METHODS.filter(method => method === 'pay'
    ? PAYMENT_METHODS.some(payment => scope.capabilities?.includes(payment)) : scope.capabilities?.includes(method));
}

/** Institution-initiated integrations are verified from their actual callback or offline receipt. */
export function notificationTasks(scope) {
  const methods = selectedMethods(scope);
  if (!methods.length || !methods.every(method => method.startsWith('notify'))) return [];
  return methods.flatMap(method => method === 'notifyDispute'
    ? (scope.disputeNotifications || []).map(event => ({
      id: method + '.' + event, method, event, title: event === 'occurred' ? '拒付发生通知' : '拒付判责通知',
    }))
    : [{id: method, method, title: capabilityLabels[method] || method}]);
}

function notificationContext(project) {
  return {
    projectId: project.id, artifactSha256: deliveryArtifact(project)?.sha256,
    scopeFingerprint: verificationScopeFingerprint(project), environmentFingerprint: project.uatEnvironment.fingerprint,
    submittedAt: project.delivery.submittedAt,
  };
}

export function currentNotificationTasks(project) {
  const tasks = notificationTasks(project.scope);
  if (!tasks.length || outdatedBindingScope(project.scope) || project.uatEnvironment?.status !== 'ready' || project.delivery?.status !== 'submitted') return tasks;
  const context = notificationContext(project);
  const records = project.uat.notificationEvidence || [];
  const fingerprints = receiptScopeFingerprints(project);
  return tasks.map(task => ({...task, context, evidence: records.find(record => record.taskId === task.id
    && Object.entries(context).every(([key,value]) => key === 'scopeFingerprint'
      ? fingerprints.has(record.context[key]) : record.context[key] === value))}));
}

function notificationPayload(value, label) {
  if (typeof value === 'string') {
    const raw = field(value, label, 32 * 1024);
    if (!raw) throw new DomainError('请填写' + label);
    if (raw.startsWith('{') || raw.startsWith('[')) {
      let parsed;
      try { parsed = JSON.parse(raw); } catch { throw new DomainError(label + ' JSON 格式不正确'); }
      return notificationPayload(parsed, label);
    }
    return raw;
  }
  if (!value || typeof value !== 'object' || !Object.keys(value).length || JSON.stringify(value).length > 32768) {
    throw new DomainError('请填写有效的' + label);
  }
  return value;
}

export function recordNotificationEvidence(project, data) {
  if (!currentUatEnvironment(project)) throw new DomainError('请等待当前制品的 UAT 环境就绪。', 409);
  const task = currentNotificationTasks(project).find(item => item.id === data.taskId);
  if (!task) throw new DomainError('当前范围未包含此通知。', 422);
  if (Object.entries(task.context).some(([key,value]) => data.context?.[key] !== value)
    || (task.evidence?.id || '') !== data.expectedEvidenceId) throw new DomainError('制品、环境或通知记录已更新，请重新载入。', 409);
  const record = {taskId:task.id, context:task.context, source:data.source};
  if (data.source === 'institution') {
    record.traceId = field(data.traceId, 'Trace ID', 256);
    if (!record.traceId) throw new DomainError('请填写本次通知的 Trace ID。');
    record.notification = notificationPayload(data.notification, '脱敏通知报文');
    record.acknowledgement = notificationPayload(data.acknowledgement, '实际 ACK');
    // Opaque ACK bodies may be plain text. Sensitive fields still require redaction.
    const privateFields = /["']?(?:authorization|cookie|signature|cvv2|securityCode|token)["']?\s*[:=]\s*["']?(?!\[REDACTED\]|\*{3})[^\s"',}]{3,}/i;
    if ([record.notification, record.acknowledgement].some(value => privateFields.test(typeof value === 'string' ? value : JSON.stringify(value)))) {
      throw new DomainError('请先脱敏签名、令牌或安全码。');
    }
  } else if (data.source === 'antom-receipt') {
    record.reference = field(data.reference, 'Antom 验证回执编号', 512);
    if (!record.reference) throw new DomainError('请填写对应通知的 Antom 验证回执编号。');
  } else throw new DomainError('请选择验证凭据类型。');
  assertSafeContent(record);
  if (task.evidence) {
    const {id, recordedAt, ...previousContent} = task.evidence;
    if (digest(record) === digest({...previousContent, context:task.context})) return task.evidence;
  }
  record.id = randomUUID();
  record.recordedAt = now();
  const retained = (project.uat.notificationEvidence || []).filter(previous => previous.id !== task.evidence?.id);
  project.uat.notificationEvidence = [...retained, record];
  invalidateUatReview(project);
  return record;
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  return value;
}
const digest = value => createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');

export function scopeFingerprint(scope) {
  const {unifiedEventRules, ...verification} = validateScope(scope).scope;
  return digest(verification);
}

// Scope receipts from an existing installation remain valid when only its display name changes.
export function verificationScopeFingerprint(project) {
  return scopeFingerprint({...project.scope, displayName:project.verificationName ?? project.scope.displayName});
}

function scenario(fields = {}) {
  return { cardBrand: null, currency: null, transactionMode: null, authenticationMode: null,
    installmentTerm: null, amountType: null, eventType: null, grantType: null, evidenceType: null, ...fields };
}

function buildCases(scope, environment = {}, previousCases = []) {
  const profiles = scope.paymentType === 'mixed' ? ['card-api', 'apm'] : [checkoutApiFor(scope)];
  return profiles.flatMap(api => checkoutCases(scope, api, environment, previousCases));
}

function checkoutMethods(scope, api) {
  const methods = uatMethods(scope);
  if (scope.paymentType !== 'mixed') return methods;
  const card = api === 'card-api';
  return methods.filter(method => {
    if (method === 'pay') return card ? hasCardPayment(scope) : scope.capabilities.includes('pay');
    return supportsPaymentSpi(method, card ? 'card' : 'non-card');
  });
}

function checkoutCases(scope, checkoutApi, environment, previousCases) {
  const reference = scenario({
    currency: scope.currencies.includes(environment.referenceCurrency) ? environment.referenceCurrency : scope.currencies[0] || null,
  });
  if (checkoutApi === 'card-api') {
    reference.cardBrand = scope.cardBrands[0] || null;
    reference.authenticationMode = scope.authenticationModes.includes('2d') ? '2d' : scope.authenticationModes[0] || null;
    reference.transactionMode = scope.transactionModes.includes('sales') ? 'sales' : scope.transactionModes[0] || null;
  }
  return checkoutMethods(scope, checkoutApi).map(method => {
    const amountTypes = scope[`${method}Types`];
    const amountType = amountTypes?.includes('full') ? 'full' : amountTypes?.[0] || null;
    const sample = { ...reference, amountType };
    const variant = amountType ? `${amountType}-success` : 'success';
    const prefix = method + '-' + variant + '-';
    // Keep IDs already used by offline fixtures, attachments and scenario steps.
    const legacyId = scope.paymentType === 'non-card' && previousCases.length
      ? prefix + digest({...sample, checkoutApi:'wallet'}).slice(0, 16) : undefined;
    const legacy = legacyId && previousCases.find(item => item.id === legacyId);
    const identity = scope.paymentType === 'mixed' ? {...sample, checkoutApi} : sample;
    const id = legacy?.id || prefix + digest(identity).slice(0, 16);
    const fixture = environment.caseFixtures?.[id];
    const contractRequirements = method === 'cancel' && amountType === 'partial'
      ? ['收银台撤销样例仅包含原支付请求号；需提供已确认部分撤销方式和金额的完整请求。'] : [];
    const savedExample = legacy?.contractStatus === 'template' && legacy.requestExample?.body;
    const body = clone(fixture?.body || savedExample || buildCheckoutBody(method, checkoutApi, sample, amountType === 'partial' ? '40' : undefined));
    const request = sandboxDraft(method, body);
    return {
      id, title: CHECKOUT_OPERATIONS[method].label, capability: method, checkoutApi, category: '接口验证',
      ...(!fixture ? { checkoutTemplate: CHECKOUT_TEMPLATE_VERSION } : {}), checkoutPath: checkoutReferencePath(method),
      scenario: sample, request, requestExample: clone(request), requestCustomized: false,
      status: 'not_run', traceId: '', notes: '', actualResponse: '', evidenceFileId: '', executedAt: null,
      templateSource: fixture ? 'Confirmed UAT contract' : 'Paytool preview / synthetic checkout UAT',
      contractStatus: fixture ? 'confirmed' : contractRequirements.length ? 'pending' : 'template',
      contractRequirements,
    };
  });
}

function retireInactiveCheckoutCases(project) {
  const cases = project.uat.cases;
  const methods = uatMethods(project.scope);
  const active = cases.filter(item => methods.includes(item.capability));
  if (active.length === cases.length) return;
  project.uat.retiredCases = [...(project.uat.retiredCases || []), ...cases.filter(item => !methods.includes(item.capability))];
  project.uat.cases = active;
}

function compactCheckoutCases(project) {
  const current = project.uat.cases;
  const catalog = createCases(project.scope, project.uatEnvironment, current);
  if (!catalog.length && uatMethods(project.scope).length) return;
  const previous = new Map(current.map(item => [item.id, item]));
  const ids = new Set(catalog.map(item => item.id));
  const retired = current.filter(item => !ids.has(item.id));
  if (retired.length) project.uat.retiredCases = [...(project.uat.retiredCases || []), ...retired];
  project.uat.cases = catalog.map(template => {
    const item = previous.get(template.id);
    if (!item) return template;
    item.title = template.title;
    item.checkoutApi = template.checkoutApi;
    if (item.scenario?.checkoutApi === 'wallet') delete item.scenario.checkoutApi;
    if (item.checkoutTemplate === CHECKOUT_TEMPLATE_VERSION && template.checkoutTemplate
      && item.contractStatus !== 'confirmed') {
      const usesExample = digest(item.request.body) === digest(item.requestExample.body);
      item.requestExample = template.requestExample;
      if (usesExample) item.request.body = clone(template.requestExample.body);
      item.requestCustomized = digest(item.request) !== digest(item.requestExample);
    }
    return item;
  });
}

function refreshCheckoutTemplates(project) {
  const oldDefaults = project.uat.cases.filter(item => item.templateSource?.startsWith('AIS SDK ') && !item.checkoutTemplate
    && !item.requestCustomized && !item.requestRevision && digest(item.request) === digest(item.requestExample)
    && item.contractStatus !== 'confirmed' && !project.uatEnvironment?.caseFixtures?.[item.id]
    && item.status === 'not_run' && !item.execution && !item.executedAt
    && !item.traceId && !item.notes && !item.actualResponse && !item.evidenceFileId);
  if (!oldDefaults.length) return;
  const templates = new Map(createCases(project.scope).map(item => [item.id, item]));
  for (const item of oldDefaults) {
    const template = templates.get(item.id);
    if (!template) continue;
    item.request.body = clone(template.request.body);
    item.requestExample.body = clone(template.request.body);
    for (const key of ['checkoutTemplate', 'checkoutPath', 'templateSource', 'templateNote', 'contractStatus', 'contractRequirements']) item[key] = template[key];
  }
}

function migrateSandboxRequests(project) {
  const environment = project.uatEnvironment;
  if (environment?.status === 'ready' && !isSandboxEnvironment(project.scope, environment)) {
    project.uatEnvironment = emptyEnvironment();
    invalidateUatReview(project);
  }
  for (const item of project.uat.cases) {
    const previous = item.request;
    const example = item.requestExample;
    if (item.execution && !item.execution.request) item.execution.request = clone(previous);
    if (!item.execution && item.status !== 'not_run' && !isSandboxRequest(item.capability, previous)) {
      const { status, traceId, notes, actualResponse, evidenceFileId, executedAt } = item;
      item.legacyResult = { status, traceId, notes, actualResponse, evidenceFileId, executedAt, request: clone(previous) };
      resetCaseOutcome(item);
      invalidateUatReview(project);
    }
    item.request = sandboxDraft(item.capability, previous.body, savedClientId(previous));
    item.requestExample = sandboxDraft(item.capability, example.body);
    item.requestCustomized = digest(item.request) !== digest(item.requestExample);
    item.checkoutPath = checkoutReferencePath(item.capability);
  }
}

function actualRequest(item) {
  return item.execution?.request || item.request;
}

function executionTime(item) {
  return Date.parse(item.execution?.executedAt || item.executedAt) || 0;
}

function retainLatestExecution(latest, item, run = null) {
  if (!item.execution || !CHECKOUT_METHODS.includes(item.capability)) return;
  const key = item.capability + '/' + (normalizeCheckoutApi(item.checkoutApi) || '');
  const previous = latest.get(key);
  if (!previous || executionTime(item) >= executionTime(previous.item)) latest.set(key, { item, run });
}

/** Select one actual HTTP execution per interface for a local UAT handoff. */
export function latestUatExecutions(project, run) {
  const latest = new Map();
  const uat = project.uat;
  if (run) {
    for (const item of run.cases) retainLatestExecution(latest, item, run);
  } else {
    const runs = uat.runs || [];
    for (const item of uat.archivedExecutions || []) {
      const runId = item.execution?.chain?.runId;
      const source = runId ? runs.find(run => run.id === runId) : null;
      retainLatestExecution(latest, item, source || null);
    }
    for (const items of [uat.retiredCases || [], uat.cases]) {
      for (const item of items) retainLatestExecution(latest, item);
    }
    for (const scenarioRun of runs) for (const item of scenarioRun.cases) retainLatestExecution(latest, item, scenarioRun);
  }
  return [...latest.values()].sort((a,b) => CHECKOUT_METHODS.indexOf(a.item.capability) - CHECKOUT_METHODS.indexOf(b.item.capability))
    .map(entry => {
      const { item } = entry;
      const execution = { ...item.execution, traceId: item.execution.traceId ?? item.traceId ?? '', request: actualRequest(item) };
      return { ...entry, item: { ...item, execution } };
    });
}

/** Preserve only the newest displaced snapshot for each interface. */
export function preserveUatExecutions(project, cases = project.uat.cases) {
  const previous = project.uat.archivedExecutions || [];
  const latest = new Map();
  for (const item of previous) retainLatestExecution(latest, item);
  for (const item of cases) retainLatestExecution(latest, item);
  if (!latest.size) return [];
  const snapshots = Array.from(latest.values(), ({ item }) => previous.includes(item) ? item : clone(item));
  project.uat.archivedExecutions = snapshots;
  return snapshots;
}

export function createCases(scope, environment = {}, previousCases = []) {
  try { const normalized=validateScope(scope).scope; return uatScopeMissing(normalized).length ? [] : buildCases(normalized, environment, previousCases); }
  catch (error) { if (error instanceof DomainError) return []; throw error; }
}

const DELIVERY_KINDS = {
  adapter: '开发完成的 Adapter JAR', resultCodes: '结果码映射',
  endpoints: '地址与通知配置', tests: '本地测试报告', dependencies: '依赖与版本说明', security: '安全设计',
};

export function deliveryArtifact(project) {
  if (project.delivery?.information != null) {
    const adapter = project.delivery.information.adapter;
    if (!adapter || typeof adapter !== 'object' || Array.isArray(adapter)) return undefined;
    return { ...adapter, sha256: typeof adapter.sha256 === 'string' ? adapter.sha256.toLowerCase() : '', revision: project.revision };
  }
  return (project.delivery?.files || []).filter(file => file.kind === 'adapter').at(-1);
}

export function uatEvidenceFingerprint(project) {
  return project.uatEnvironment?.fingerprint || `local:${digest({ revision: project.revision,
    submittedAt: project.delivery?.submittedAt, artifactSha256: deliveryArtifact(project)?.sha256 })}`;
}

function generatedWithCurrentSdk(generation) {
  return generation.sdkVersion === SDK_VERSION && generation.sdkSha256 === SDK_SHA256;
}

export function generatedForScope(project) {
  if (outdatedBindingScope(project.scope) || project.generation?.status !== 'ready') return false;
  return project.spec?.sdkVersion === SDK_VERSION && generatedWithCurrentSdk(project.generation)
    && selectedMethods(project.scope).every(method => project.generation.methods?.includes(method));
}

export function deliveryReadiness(project) {
  const missing = [];
  try { validateScope(project.scope); } catch { missing.push('集成场景尚未确认'); }
  if (!generatedForScope(project)) missing.push('脚手架尚未按当前 SPI 与 SDK 生成');
  const uploadedAdapter = (project.delivery.files || []).findLast(file => file.kind === 'adapter');
  const declaredSdkVersions = scannedSdkVersions(uploadedAdapter?.metadata);
  if (project.scope?.unifiedNotifications?.length && !uploadedAdapter?.metadata?.unifiedHandlers?.length) {
    missing.push('共用 webhook 需要实现 UnifiedNotificationHandler 的验签和事件识别，并重新扫描交付 JAR');
  }
  const sdkIssue = deliverySdkIssue(SDK_VERSION, declaredSdkVersions, project.delivery?.information?.sdkVersion);
  if (sdkIssue) missing.push(sdkIssue);
  const security = project.scope?.securityFeatures?.signature || project.scope?.securityFeatures?.encryption;
  if (project.delivery?.information != null) {
    const uploaded = (project.delivery.files || []).findLast(file => file.kind === 'adapter');
    const scan = uploaded?.sha256 === deliveryArtifact(project)?.sha256 ? uploaded.metadata : undefined;
    missing.push(...deliveryInformationMissing(project.delivery.information, selectedMethods(project.scope), { securityRequired: security, scan }));
    const artifact = deliveryArtifact(project);
    if (artifact?.sha256 && project.generation.files?.some(file => file.kind === 'development-jar' && file.sha256 === artifact.sha256)) {
      missing.push('开发脚手架不能作为交付制品');
    }
  } else {
    const files = project.delivery?.files || [];
    const kinds = ['adapter', 'resultCodes', 'endpoints', 'tests', 'dependencies'];
    if (security) kinds.push('security');
    for (const kind of kinds) {
      if (!files.some(file => file.kind === kind && file.id && file.sha256 && (file.revision === undefined || file.revision === project.revision))) {
        missing.push(DELIVERY_KINDS[kind]);
      }
    }
  }
  if (!notificationTasks(project.scope).length && !field(project.delivery?.merchantMapping, '机构商户号对应关系')) missing.push('机构商户号对应关系');
  if (security) {
    const references = project.delivery?.keyReferences || [];
    const complete = references.length > 0 && references.every(ref =>
      ['id', 'purpose', 'environment', 'format', 'handoffReference'].every(key => typeof ref[key] === 'string' && ref[key].trim()) && ref.status === 'completed');
    if (!complete) missing.push('密钥安全交付记录');
  }
  return { ready: missing.length === 0, missing, declaredSdkVersions };
}

function environmentFingerprint(environment) {
  return digest({ artifactSha256: environment.artifactSha256, scopeFingerprint: environment.scopeFingerprint,
    baseUrl: environment.baseUrl || '', endpoints: environment.endpoints, caseFixtures: environment.caseFixtures,
    environmentRevision: environment.environmentRevision || '' });
}

function configuredUatEndpoint(endpoints, method) {
  // Earlier ready manifests omit capture, whose sandbox endpoint is fixed.
  const configured = endpoints?.[method];
  return method === 'capture' && configured === undefined ? checkoutSandboxUrl(method) : configured;
}

function isSandboxEnvironment(scope, environment) {
  const baseUrl = environment.baseUrl || '';
  return (!baseUrl || baseUrl === CHECKOUT_SANDBOX_ORIGIN || baseUrl === `${CHECKOUT_SANDBOX_ORIGIN}/`)
    && uatMethods(scope).every(method => configuredUatEndpoint(environment.endpoints, method) === checkoutSandboxUrl(method))
    && Object.values(environment.caseFixtures || {}).every(fixture => fixture && (!fixture.method || fixture.method === 'POST'));
}

// Old receipts may include event notes or use the former wallet checkout name.
function receiptScopeFingerprints(project) {
  const {unifiedEventRules, ...scope} = validateScope(project.scope).scope;
  const scopes = [];
  for (const displayName of new Set([scope.displayName, project.verificationName ?? scope.displayName])) {
    const verification = {...scope, displayName};
    scopes.push(verification);
    if (unifiedEventRules) {
      scopes.push({...verification, unifiedEventRules});
      if (project.verificationEventRules) scopes.push({...verification, unifiedEventRules:project.verificationEventRules});
    }
  }
  return new Set(scopes.flatMap(value => value.paymentType === 'non-card'
    ? [digest(value), digest({...value, nonCardCheckoutApi:'wallet'})] : [digest(value)]));
}

function validReceiptScope(project, fingerprint) {
  const fingerprints = receiptScopeFingerprints(project);
  const binding = project.uatBindingScope;
  return fingerprints.has(fingerprint) || (binding?.receipt === fingerprint && fingerprints.has(binding.current));
}

function currentUatEnvironment(project) {
  const environment = project.uatEnvironment;
  const artifact = deliveryArtifact(project);
  if (project.delivery?.status !== 'submitted' || environment?.status !== 'ready' || !artifact?.sha256
    || environment.artifactSha256 !== artifact.sha256) return false;
  try {
    if (!validReceiptScope(project,environment.scopeFingerprint)) return false;
    if (environment.fingerprint !== environmentFingerprint(environment)) return false;
    if (!isSandboxEnvironment(project.scope, environment)) return false;
    const cases = project.uat?.cases || [];
    return (cases.length > 0 || notificationTasks(project.scope).length > 0) && cases.every(item => item.contractStatus !== 'pending');
  } catch { return false; }
}

export function readiness(project) {
  let scope = false;
  try { validateScope(project.scope); scope = true; } catch { /* incomplete intake */ }
  const materials = deliveryReadiness(project);
  const delivery = materials.ready && project.delivery?.status === 'submitted';
  const uatReady = delivery && currentUatEnvironment(project);
  const cases = project.uat?.cases || [];
  const notifications = currentNotificationTasks(project);
  const notificationCount = notifications.filter(task => task.evidence).length;
  const uatRecordable = delivery && (cases.length ? project.uatEnvironment?.status !== 'ready' || uatReady : notifications.length > 0 && uatReady);
  const sent = items => items?.some(item => item.execution && CHECKOUT_METHODS.includes(item.capability));
  const uatRunExportable = notifications.length ? notificationCount > 0 : sent(cases) || sent(project.uat?.archivedExecutions) || sent(project.uat?.retiredCases)
    || (project.uat?.runs || []).some(run => sent(run.cases));
  const executions = [...currentUatExecutions(project).values()];
  const formalResponseCases = uatReady ? formalUatCases(project).filter(hasUatResponse).length : 0;
  const missingScope = uatScopeMissing(project.scope);
  const currencyTasks = project.uat?.currencyTasks || [];
  const uat = uatReady && !missingScope.length && formalResponseCases === cases.length && notificationCount === notifications.length
    && currencyTasks.every(task => task.environmentFingerprint === project.uatEnvironment.fingerprint
      && task.execution?.id === task.executionId && matchesCurrencyTask(task, task.execution));
  return {
    scope,
    generation: scope && generatedForScope(project),
    delivery, deliveryComplete: materials.ready, deliveryMissing: materials.missing, declaredSdkVersions:materials.declaredSdkVersions, uatRecordable, uatRunExportable, uatReady, uat,
    review: uat && Boolean(project.uat.exportedAt) && project.review?.status === 'approved'
      && (!project.review.receipt || project.review.receipt.uatPackageSha256 === project.uat.exportSha256),
    totalCases: cases.length + notifications.length, executedCases: executions.length + notificationCount, responseCases: executions.filter(hasUatResponse).length, formalResponseCases,
    formalEvidenceCases: formalResponseCases + notificationCount, uatScopeMissing:missingScope,
  };
}

function replaceUatCases(project, cases) {
  const previous = new Map((project.uat?.cases || []).map(item => [item.id, item]));
  const archivedExecutions = preserveUatExecutions(project);
  for (const item of cases) {
    const saved = previous.get(item.id);
    if (saved?.requestCustomized) {
      const body = digest(saved.request.body) !== digest(saved.requestExample.body) ? saved.request.body : item.request.body;
      item.request = sandboxDraft(item.capability, body, savedClientId(saved.request));
      item.requestCustomized = digest(item.request) !== digest(item.requestExample);
    }
    if (saved?.requestRevision) item.requestRevision = saved.requestRevision;
    if (saved?.legacyResult) item.legacyResult = saved.legacyResult;
  }
  const runs = project.uat?.runs || [];
  for (const run of runs) run.superseded = true;
  const retiredCases = project.uat?.retiredCases;
  project.uat = { cases, runs, ...(project.uat.currencyTasks?.length ? {currencyTasks:project.uat.currencyTasks.map(({method,currency,checkoutApi})=>({method,currency,...(checkoutApi ? {checkoutApi} : {})}))}:{}), ...(project.uat.notificationEvidence?.length ? {notificationEvidence:project.uat.notificationEvidence} : {}), ...(retiredCases?.length ? { retiredCases } : {}),
    ...(archivedExecutions.length ? { archivedExecutions } : {}), exportedAt: null };
  project.review = emptyReview();
}

export function resetUatEnvironment(project) {
  delete project.uatBindingScope;
  project.uatEnvironment = emptyEnvironment();
  replaceUatCases(project, createCases(project.scope, {}, project.uat.cases));
}

// A currency extension adds checkout work on the same artifact and confirmed network configuration.
export function updateVerificationScope(project, next) {
  const previous=project.scope;
  const currenciesOnly=sameScope({...previous, displayName:next.displayName, unifiedEventRules:next.unifiedEventRules, currencies:next.currencies}, next);
  const reference=project.uat.cases[0]?.scenario?.currency ?? previous.currencies[0];
  const retain=currenciesOnly && next.currencies.includes(reference) && !uatScopeMissing(next).length;
  const oldBinding=project.uatEnvironment.scopeFingerprint;
  project.scope=next;
  if (retain) {
    project.uatEnvironment.referenceCurrency=reference;
    if (oldBinding) project.uatBindingScope={receipt:oldBinding,current:verificationScopeFingerprint(project)};
    invalidateUatReview(project);
  } else {
    resetUatEnvironment(project);
  }
  const added=next.currencies.filter(currency=>!previous.currencies.includes(currency));
  synchronizeCurrencyTasks(project, added);
}

const CURRENCY_AMOUNT_FIELDS = { pay: 'paymentAmount', capture: 'captureAmount', refund: 'refundAmount' };

function matchesCurrencyTask({ method, currency }, execution) {
  const request = execution?.request;
  return Boolean(execution?.id && hasUatResponse({ execution }) && execution.body !== undefined
    && request?.headers && isSandboxRequest(method, request) && request.body?.[CURRENCY_AMOUNT_FIELDS[method]]?.currency === currency);
}

function recordCurrencyResponse(task, execution, fingerprint) {
  if (!matchesCurrencyTask(task, execution) || Date.parse(task.execution?.executedAt) > Date.parse(execution.executedAt)) return;
  Object.assign(task, { executionId: execution.id, traceId: execution.traceId, statusCode: execution.statusCode,
    environmentFingerprint: fingerprint, execution });
}

// Keep one full exchange per monetary operation and currency in an extended verification scope.
function synchronizeCurrencyTasks(project, added = []) {
  const { uat, scope, uatEnvironment } = project;
  const mixed = scope.paymentType === 'mixed';
  const profiles = mixed ? ['card-api', 'apm'] : [checkoutApiFor(scope)];
  const existing = (uat.currencyTasks || []).filter(task => {
    const api = mixed ? task.checkoutApi : profiles[0];
    return profiles.includes(api) && checkoutMethods(scope, api).includes(task.method)
      && Object.hasOwn(CURRENCY_AMOUNT_FIELDS, task.method) && scope.currencies.includes(task.currency);
  });
  if (!existing.length && !added.length) { uat.currencyTasks = []; return; }
  const key = (method, currency, api) => method + '/' + currency + (mixed ? '/' + api : '');
  const reference = uatEnvironment.referenceCurrency || uat.cases[0]?.scenario?.currency || scope.currencies[0];
  const tasks = new Map();
  function ensureTask(method, currency, api) {
    const id = key(method, currency, api);
    if (!tasks.has(id)) tasks.set(id, {method, currency, ...(mixed ? {checkoutApi:api} : {})});
  }
  for (const task of existing) ensureTask(task.method, task.currency, task.checkoutApi);
  for (const api of profiles) {
    for (const method of checkoutMethods(scope, api).filter(method => Object.hasOwn(CURRENCY_AMOUNT_FIELDS, method))) {
      for (const currency of [reference, ...added].filter(currency => scope.currencies.includes(currency))) {
        ensureTask(method, currency, api);
      }
    }
  }
  uat.currencyTasks = [...tasks.values()];
  if (!currentUatEnvironment(project)) return;
  const fingerprint = uatEnvironment.fingerprint;
  const legacyIds = new Map();
  for (const saved of existing) {
    if (saved.environmentFingerprint !== fingerprint) continue;
    const task = tasks.get(key(saved.method, saved.currency, saved.checkoutApi));
    if (saved.executionId) legacyIds.set(saved.executionId, task);
    if (saved.executionId === saved.execution?.id) recordCurrencyResponse(task, saved.execution, fingerprint);
  }
  // A legacy receipt binds even a displaced or retired exchange to this environment by exact ID.
  const historicalCases = [uat.archivedExecutions || [], uat.retiredCases || [], ...(uat.runs || []).map(run => run.cases)];
  for (const cases of historicalCases) {
    for (const item of cases) {
      const task = legacyIds.get(item.execution?.id);
      if (task && task.method === item.capability && (!mixed || task.checkoutApi === item.checkoutApi)) recordCurrencyResponse(task, item.execution, fingerprint);
    }
  }
  const recover = item => {
    const currency = item.execution?.request?.body?.[CURRENCY_AMOUNT_FIELDS[item.capability]]?.currency;
    const task = tasks.get(key(item.capability, currency, item.checkoutApi));
    if (task && (!task.execution || executionTime(item) > Date.parse(task.execution.executedAt))) {
      recordCurrencyResponse(task, item.execution, fingerprint);
    }
  };
  for (const item of uat.cases) recover(item);
  for (const run of uat.runs || []) if (runMatchesDelivery(project, run)) run.cases.forEach(recover);
}

export function submitDelivery(project) {
  const materials = deliveryReadiness(project);
  if (!materials.ready) throw new DomainError('请先补齐交付清单', 409, materials.missing);
  const artifact = deliveryArtifact(project);
  if (!/^[a-f\d]{64}$/i.test(artifact?.sha256 || '')) throw new DomainError('Adapter JAR 校验信息不完整');
  if (project.delivery.status === 'submitted') return project;
  project.delivery.status = 'submitted';
  project.delivery.submittedAt = now();
  resetUatEnvironment(project);
  return project;
}

/** Internal readiness import; never invoked by an external developer form. */
export function applyUatReadiness(project, record) {
  if (project.delivery?.status !== 'submitted' || !deliveryReadiness(project).ready) throw new DomainError('请先提交完整交付材料', 409);
  assertSafeContent(record);
  if (record?.schemaVersion !== 1 || record.status !== 'ready') throw new DomainError('UAT 环境记录格式不正确');
  const fingerprint = record.scopeFingerprint;
  if (!validReceiptScope(project,fingerprint)) throw new DomainError('UAT 环境与当前集成场景不匹配', 409);
  const missing = uatScopeMissing(project.scope);
  if (missing.length) throw new DomainError('请补充 UAT 验证范围', 409, missing);
  const artifact = deliveryArtifact(project);
  if (record.artifactSha256 !== artifact?.sha256) throw new DomainError('UAT 环境与当前 Adapter JAR 不匹配', 409);

  const methods = uatMethods(project.scope);
  if (!methods.length && !notificationTasks(project.scope).length) throw new DomainError('当前接入范围暂无可验证的收银台交易接口或纯通知验收任务', 409);
  const endpoints = {};
  for (const method of methods) {
    const url = checkoutSandboxUrl(method);
    if (configuredUatEndpoint(record.endpoints, method) !== url) throw new DomainError(`${CHECKOUT_OPERATIONS[method].label}请求地址必须使用固定线上沙箱地址`);
    endpoints[method] = url;
  }
  const baseUrl = field(record.baseUrl, 'UAT 环境域名', 4096).replace(/\/$/, '');
  if (baseUrl && baseUrl !== CHECKOUT_SANDBOX_ORIGIN) throw new DomainError('UAT 环境域名必须使用固定线上沙箱域名');
  const templates = buildCases(validateScope(project.scope).scope, {referenceCurrency:project.uatEnvironment.referenceCurrency}, project.uat.cases);
  const caseIds = new Set(templates.map(item => item.id));
  const retiredIds = new Set((project.uat.retiredCases || []).map(item => item.id));
  const supplied = record.caseFixtures || {};
  if (!supplied || typeof supplied !== 'object' || Array.isArray(supplied)) throw new DomainError('UAT 测试请求格式不正确');
  const caseFixtures = {};
  for (const [id, fixture] of Object.entries(supplied)) {
    if (retiredIds.has(id)) continue;
    if (!caseIds.has(id)) throw new DomainError('UAT 测试请求包含未知用例');
    if (!fixture || typeof fixture !== 'object' || Array.isArray(fixture) || Object.keys(fixture).some(key => !['body', 'method'].includes(key))
      || !fixture.body || typeof fixture.body !== 'object' || Array.isArray(fixture.body) || !Object.keys(fixture.body).length) throw new DomainError('请提供完整的 UAT 测试请求');
    const method = fixture.method || 'POST';
    if (method !== 'POST') throw new DomainError('UAT 沙箱接口仅使用 POST 请求');
    // A known placeholder is a template, never a confirmed institution contract.
    function containsPlaceholder(value) {
      if (typeof value === 'string') return /<[^>]+>/.test(value);
      if (value && typeof value === 'object') return Object.values(value).some(containsPlaceholder);
      return false;
    }
    if (containsPlaceholder(fixture.body)) throw new DomainError('请将 UAT 测试请求中的占位内容替换为已确认契约');
    caseFixtures[id] = { body: clone(fixture.body), method };
  }
  const unconfirmed = templates.filter(item => item.contractStatus === 'pending' && !caseFixtures[item.id]);
  if (unconfirmed.length) throw new DomainError(`仍有 ${unconfirmed.length} 个用例需要确认请求契约`, 409,
    unconfirmed.map(item => ({ id: item.id, requirements: item.contractRequirements })));
  const environment = {
    status: 'ready', readyAt: field(record.readyAt, 'UAT 就绪时间', 100) || now(),
    artifactSha256: artifact.sha256, scopeFingerprint: fingerprint,
    ...(project.uatEnvironment.referenceCurrency ? {referenceCurrency:project.uatEnvironment.referenceCurrency} : {}),
    baseUrl, endpoints, caseFixtures,
    environmentRevision: field(record.environmentRevision, 'UAT 环境版本', 160),
  };
  if (Number.isNaN(Date.parse(environment.readyAt))) throw new DomainError('UAT 就绪时间格式不正确');
  environment.fingerprint = environmentFingerprint(environment);
  const previous = project.uatEnvironment;
  const activeFingerprint = previous?.fingerprint && environmentFingerprint({ ...previous, scopeFingerprint:fingerprint,
    endpoints: Object.fromEntries(methods.map(method => [method, configuredUatEndpoint(previous.endpoints, method)])),
    caseFixtures: Object.fromEntries(Object.entries(previous.caseFixtures || {}).filter(([id]) => caseIds.has(id))),
  });
  if (activeFingerprint === environment.fingerprint && currentUatEnvironment(project)) {
    // Keep the original evidence fingerprint for retired methods or an inferred capture endpoint.
    if (record.readyAt) previous.readyAt = environment.readyAt;
  } else {
    project.uatEnvironment = environment;
    replaceUatCases(project, buildCases(validateScope(project.scope).scope, environment, project.uat.cases));
  }
  return project;
}

function editableCase(project, id, patch, recordable, cases = project.uat?.cases || []) {
  const item = cases.find(test => test.id === id && CHECKOUT_METHODS.includes(test.capability));
  if (!item) throw new DomainError('未找到该 UAT 用例', 404);
  if (patch?.expectedRequestRevision !== undefined && patch.expectedRequestRevision !== (item.requestRevision || '')) {
    throw new DomainError('本用例的请求已更新，请重新载入后再保存', 409);
  }
  if (patch?.expectedUatEvidenceRevision !== undefined
    && patch.expectedUatEvidenceRevision !== (recordable ? uatEvidenceFingerprint(project) : '')) {
    throw new DomainError('UAT 环境或交付版本已更新，请重新载入后再保存', 409);
  }
  return item;
}

function invalidateUatReview(project) {
  project.uat.exportedAt = null;
  delete project.uat.exportSha256;
  project.review = emptyReview();
}

function validateUatBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new DomainError('请求报文必须是 JSON 对象');
  function validate(value, depth) {
    if (depth > 32) throw new DomainError('请求报文嵌套过深');
    if (typeof value === 'number' && !Number.isFinite(value)) throw new DomainError('请求报文包含无效数值');
    if (value && typeof value === 'object') for (const [key, nested] of Object.entries(value)) {
      if (/^(?:requestHeaders|headers)$/i.test(key) && nested && typeof nested === 'object' && !Array.isArray(nested)) {
        for (const [name, headerValue] of Object.entries(nested)) assertSafeUatHeader(name, headerValue);
      }
      validate(nested, depth + 1);
    }
  }
  validate(body, 0);
  if (Buffer.byteLength(JSON.stringify(body)) > 128 * 1024) throw new DomainError('请求报文内容过长');
  return assertSafeContent(body);
}

function assertSafeUatHeader(name, value) {
  if (/(?:authorization|cookie|token|apikey|privatekey|secret|signature|password|credential)$/i.test(name.replace(/[-_]/g, ''))
    && value && (typeof value !== 'string' || !/^(?:\[REDACTED\]|\*+)$/i.test(value))) {
    throw new DomainError('请使用 [REDACTED] 脱敏请求头中的凭据');
  }
}

function validateClientId(value, optional = false) {
  const clientId = field(value, 'Client-Id', 128);
  if (!(optional && !clientId) && !CHECKOUT_CLIENT_ID.test(clientId)) throw new DomainError('请填写有效的 Client-Id');
  return clientId;
}

export function updateCaseRequest(project, id, patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new DomainError('请求格式不正确');
  if (Object.keys(patch).some(key => !['body', 'clientId', 'reset', 'runId', 'expectedRequestRevision', 'expectedUatEvidenceRevision'].includes(key))) {
    throw new DomainError('沙箱请求仅可修改报文和 Client-Id，签名仅用于发送');
  }
  const run = patch.runId === undefined ? null : activeScenarioRun(project, patch.runId);
  const item = editableCase(project, id, patch, Boolean(run) || readiness(project).uatRecordable, run?.cases);
  if (run && item.execution) throw new DomainError('该步骤已有执行记录，请新建运行后重新发送', 409);
  const example = item.requestExample;
  const body = patch.reset === true ? example.body : patch.body === undefined ? item.request.body : validateUatBody(patch.body);
  const clientId = patch.reset === true ? '' : patch.clientId === undefined ? savedClientId(item.request) : validateClientId(patch.clientId, true);
  const request = sandboxDraft(item.capability, body, clientId);
  if (digest(request) === digest(item.request)) return project;
  if (!run && item.execution) preserveUatExecutions(project, [item]);
  item.request = clone(request);
  item.requestCustomized = digest(item.request) !== digest(example);
  item.requestRevision = randomUUID();
  delete item.execution;
  resetCaseOutcome(item);
  if (run) touchScenarioRun(run);
  else invalidateUatReview(project);
  return project;
}

function resetCaseOutcome(item) {
  Object.assign(item, { status: 'not_run', traceId: '', notes: '', actualResponse: '', evidenceFileId: '', executedAt: null });
}

function runMatchesDelivery(project, run) {
  return !run.superseded && project.delivery?.status === 'submitted' && run.scopeRevision === project.revision
    && run.uatEvidenceRevision === uatEvidenceFingerprint(project)
    && run.cases.every(item => project.uat.cases.some(active => active.id === item.id)
      && isSandboxRequest(item.capability, item.request) && isSandboxRequest(item.capability, actualRequest(item)));
}

function matchesCheckoutCurrency(scope, item) {
  const body = actualRequest(item).body;
  let currency;
  if (item.capability === 'pay' && body?.productCode === 'CASHIER_PAYMENT') currency = body.paymentAmount?.currency;
  if (item.capability === 'refund' && body && Object.hasOwn(body, 'referenceRefundId') && Object.hasOwn(body, 'refundRequestId')) {
    currency = body.refundAmount?.currency;
  }
  if (item.capability === 'capture') currency = body?.captureAmount?.currency;
  return !currency || scope.currencies.includes(currency);
}

function currentUatExecutions(project, accepts = () => true) {
  const cases = project.uat?.cases || [];
  const caseIds = new Set(cases.map(item => item.id));
  const matches = new Map();
  function consider(item, runId) {
    if (!item.execution || !caseIds.has(item.id) || !accepts(item)) return;
    const previous = matches.get(item.id);
    if (!previous || executionTime(item) >= executionTime(previous)) matches.set(item.id, runId ? { ...item, runId } : item);
  }
  for (const item of cases) consider(item);
  for (const run of project.uat?.runs || []) {
    if (!runMatchesDelivery(project, run)) continue;
    for (const item of run.cases) consider(item, run.id);
  }
  return matches;
}

export function currentUatCases(project, accepts) {
  const matches = currentUatExecutions(project, accepts);
  return (project.uat?.cases || []).map(item => {
    const match = matches.get(item.id);
    if (match) return match;
    const pending = { ...item };
    delete pending.execution;
    resetCaseOutcome(pending);
    return pending;
  });
}

export function formalUatCases(project) {
  const environment = project.uatEnvironment;
  return currentUatCases(project, item => {
    const request = actualRequest(item);
    return environment?.status === 'ready' && request.url === configuredUatEndpoint(environment.endpoints, item.capability)
      && isSandboxRequest(item.capability, request) && matchesCheckoutCurrency(project.scope, item);
  });
}

function scenarioRunRecord(project, scenario, cases, createdAt) {
  let fingerprint = '';
  try { fingerprint = scopeFingerprint(project.scope); } catch (error) { if (!(error instanceof DomainError)) throw error; }
  const environment = project.uatEnvironment;
  return { id: randomUUID(), scenario: clone(scenario), cases, label: cases[0]?.title || scenario.title, checkoutApi: normalizeCheckoutApi(cases[0]?.checkoutApi) || checkoutApiFor(project.scope),
    createdAt, updatedAt: createdAt, revision: 0, scope: clone(project.scope), scopeRevision: project.revision,
    scopeFingerprint: fingerprint, uatEvidenceRevision: uatEvidenceFingerprint(project),
    artifactSha256: deliveryArtifact(project)?.sha256 || '',
    environment: { status: environment.status, readyAt: environment.readyAt, fingerprint: environment.fingerprint || '' } };
}

function runCases(scenario, cases) {
  const byId = new Map(cases.map(item => [item.id, item]));
  const hasCapture = scenario.steps.some(step => byId.get(step.caseId)?.capability === 'capture');
  return scenario.steps.map(step => {
    const item = clone(byId.get(step.caseId));
    delete item.execution;
    resetCaseOutcome(item);
    if (hasCapture && item.capability === 'pay') {
      for (const request of [item.request, item.requestExample]) {
        const body = request?.body;
        const factor = body?.paymentFactor;
        if (body?.productCode === 'CASHIER_PAYMENT' && body.paymentMethod?.paymentMethodType === 'CARD'
          && (factor == null || typeof factor === 'object' && !Array.isArray(factor))) {
          request.body = applyCardTransactionMode(body, 'auth_capture');
        }
      }
    }
    return item;
  });
}

function migrateScenarioRuns(project) {
  const cases = project.uat.cases;
  const legacy = cases.filter(item => item.execution?.chain && !item.execution.chain.runId);
  if (!legacy.length) return;
  const scenarios = new Map(buildUatChains(cases).map(scenario => [scenario.id, scenario]));
  const groups = new Map();
  for (const item of legacy) {
    const { chain, id } = item.execution;
    const key = JSON.stringify([chain.scenarioId, chain.dependencies?.[0]?.executionId || id]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  for (const items of groups.values()) {
    items.sort((left, right) => left.execution.chain.stepIndex - right.execution.chain.stepIndex);
    const { scenarioId, title } = items[0].execution.chain;
    const scenario = scenarios.get(scenarioId) || { id: scenarioId, title, kind: 'legacy',
      steps: items.map(item => ({ caseId: item.id, dependsOn: [], bindings: [] })) };
    const timestamps = items.map(item => item.execution.executedAt).filter(Boolean).sort();
    const snapshots = runCases(scenario, cases);
    const run = scenarioRunRecord(project, scenario, snapshots, timestamps[0] || project.updatedAt || now());
    run.updatedAt = timestamps.at(-1) || run.createdAt;
    run.legacy = true;
    const recorded = new Map(items.map(item => [item.id, item]));
    run.cases = snapshots.map(item => {
      if (!recorded.has(item.id)) return item;
      const source = clone(recorded.get(item.id));
      source.execution.chain.runId = run.id;
      return source;
    });
    for (const file of project.delivery?.files || []) {
      if (file.kind === 'uatEvidence' && recorded.get(file.caseId)?.execution.id === file.executionId && file.executionId) file.runId = run.id;
    }
    project.uat.runs.push(run);
  }
  for (const item of legacy) {
    delete item.execution;
    resetCaseOutcome(item);
  }
}

export function createScenarioRun(project, scenarioId) {
  if (!readiness(project).uatRecordable) throw new DomainError('请先确认本地开发交付，再新建串联运行', 409);
  const scenario = buildUatChains(project.uat.cases).find(candidate => candidate.id === scenarioId);
  if (!scenario) throw new DomainError('未找到可执行的串联场景', 404);
  const run = scenarioRunRecord(project, scenario, runCases(scenario, project.uat.cases), now());
  (project.uat.runs ??= []).push(run);
  return run;
}

export function getScenarioRun(project, runId) {
  const run = (project.uat?.runs || []).find(item => item.id === runId);
  if (!run) throw new DomainError('未找到该串联运行记录', 404);
  return run;
}

export function scenarioRunActive(project, run) {
  return !run.legacy && run.cases.every(item => CHECKOUT_METHODS.includes(item.capability))
    && runMatchesDelivery(project, run) && deliveryReadiness(project).ready
    && (project.uatEnvironment?.status !== 'ready' || currentUatEnvironment(project));
}

export function summarizeScenarioRun(project, run) {
  const { id, scenario, label, createdAt, updatedAt, revision, legacy } = run;
  const executedSteps = run.cases.filter(item => item.execution).length;
  return { id, scenarioId: scenario.id, scenario: { id: scenario.id, kind: scenario.kind, title: uatScenarioTitle(run.cases, scenario.title) },
    checkoutApi: normalizeCheckoutApi(run.checkoutApi) || checkoutApiFor(run.scope),
    label, createdAt, updatedAt, revision, legacy: Boolean(legacy), active: scenarioRunActive(project, run), canExport: executedSteps > 0,
    totalSteps: run.cases.length, executedSteps, responseSteps: run.cases.filter(hasUatResponse).length };
}

export function touchScenarioRun(run) {
  run.revision += 1;
  run.updatedAt = now();
}

function activeScenarioRun(project, runId) {
  const run = getScenarioRun(project, runId);
  if (!scenarioRunActive(project, run)) throw new DomainError('该运行属于历史交付版本，可查看和导出记录', 409);
  return run;
}

function chainScenario(run, item, scenarioId) {
  const scenario = run.scenario;
  const stepIndex = scenario.id === scenarioId ? scenario.steps.findIndex(step => step.caseId === item.id) : -1;
  if (stepIndex < 0) throw new DomainError('该用例不属于当前串联场景', 404);
  return { run, scenario, stepIndex };
}

function resolveChainRequest(item, selected, bodyOverride) {
  const { run, scenario, stepIndex } = selected;
  let resolved;
  try { resolved = resolveUatChainStep(scenario, item.id, run.cases, { bodyOverride }); }
  catch (error) {
    if (error instanceof UatChainError) throw new DomainError('请保留预览中的关联字段路径，每个关联字段只填写一次');
    throw error;
  }
  const { body, bindings, blockers, missing, dependencies } = resolved;
  const target = checkoutRequestIdTarget(item.capability, body);
  if (bodyOverride === undefined && target && target.parent[target.key] === `UAT-${item.capability.toUpperCase()}-001`) {
    const attempt = digest({ runId: run.id, caseId: item.id, dependencies, requestRevision: item.requestRevision || '' });
    target.parent[target.key] = `UAT-${attempt.slice(0, 28)}`;
  }
  if (bodyOverride === undefined && item.checkoutTemplate === CHECKOUT_TEMPLATE_VERSION) {
    const reference = digest({ runId: run.id, caseId: item.id }).slice(0, 28);
    if (item.capability === 'pay' && body.order?.referenceOrderId === 'UAT-ORDER-001') body.order.referenceOrderId = `UAT-ORDER-${reference}`;
    if (item.capability === 'refund' && body.referenceRefundId === 'UAT-REFERENCE-REFUND-001') body.referenceRefundId = `UAT-REF-${reference}`;
  }
  const request = { ...item.request, body };
  const chain = { runId: run.id, scenarioId: scenario.id, title: scenario.title, stepIndex, bindings, blockers, missing, dependencies };
  return { request, chain };
}

function chainPreview(item, selected) {
  const preview = resolveChainRequest(item, selected);
  return { ...preview, previewRevision: digest({ ...preview, requestRevision: item.requestRevision || '',
    uatEvidenceRevision: selected.run.uatEvidenceRevision }) };
}

export function previewCaseChain(project, id, patch) {
  const run = activeScenarioRun(project, patch?.chain?.runId);
  const item = editableCase(project, id, patch, true, run.cases);
  if (item.execution) throw new DomainError('该步骤已有执行记录，请新建运行后重新发送', 409);
  return chainPreview(item, chainScenario(run, item, patch.chain.scenarioId));
}

export function prepareCaseExecution(project, id, patch) {
  if (!readiness(project).uatRecordable) throw new DomainError('请先确认本地开发交付，再执行 UAT 测试', 409);
  if (patch && Object.keys(patch).some(key => !['clientId', 'requestTime', 'signature', 'transientBody', 'request', 'chain',
    'expectedRequestRevision', 'expectedUatEvidenceRevision'].includes(key))) {
    throw new DomainError('沙箱域名和固定请求头由工作台生成');
  }
  const run = patch?.chain === undefined ? null : activeScenarioRun(project, patch.chain?.runId);
  const item = editableCase(project, id, patch, true, run?.cases);
  if (run && item.execution) throw new DomainError('该步骤已有执行记录，请新建运行后重新发送', 409);
  const override = patch?.request;
  if (override !== undefined && (!override || typeof override !== 'object' || Array.isArray(override)
    || Object.keys(override).some(key => run || key !== 'body'))) {
    throw new DomainError('沙箱请求仅允许覆盖本次请求报文');
  }
  const clientId = validateClientId(patch?.clientId ?? savedClientId(item.request));
  const requestTime = patch?.requestTime;
  if (typeof requestTime !== 'string' || !/^\d{13}$/.test(requestTime)) throw new DomainError('请生成本次签名的 Request-Time');
  if (!field(patch?.signature, 'Signature', 4096)) throw new DomainError('请填写本次请求的 Signature');
  const body = override && Object.hasOwn(override, 'body') ? validateUatBody(override.body) : item.request.body;
  const request = sandboxDraft(item.capability, clone(body), clientId);
  Object.assign(request.headers, { 'Request-Time': requestTime, Signature: '[REDACTED]' });
  const { execution: _previousExecution, ...caseFields } = item;
  const snapshot = { request, case: clone(caseFields), requestRevision: item.requestRevision || '',
    uatEvidenceRevision: uatEvidenceFingerprint(project) };
  if (!run) return snapshot;
  const selected = chainScenario(run, item, patch.chain.scenarioId);
  const preview = chainPreview(item, selected);
  if (patch.chain.previewRevision !== preview.previewRevision) throw new DomainError('串联预览已更新，请重新读取前序结果后再发送', 409);
  if (preview.chain.blockers.length) throw new DomainError('请先完成当前场景的前序请求并取得响应', 409, preview.chain.blockers);
  const resolved = patch.chain.body === undefined ? preview
    : resolveChainRequest(item, selected, validateUatBody(patch.chain.body));
  if (resolved.chain.missing.length) throw new DomainError('请在请求报文中补齐关联字段', 422, resolved.chain.missing);
  if (patch.chain.body !== undefined && JSON.stringify(patch.chain.body) !== JSON.stringify(resolved.request.body)) {
    throw new DomainError('请使用字符串填写串联关联字段，并重新生成签名');
  }
  snapshot.request.body = validateUatBody(resolved.request.body);
  const requestId = checkoutRequestId(item.capability, snapshot.request.body);
  if (requestId && project.uat.runs.some(previous => previous.id !== run.id && previous.cases.some(test =>
    test.capability === item.capability && test.execution?.request?.url === snapshot.request.url
    && checkoutRequestId(item.capability, test.execution.request.body) === requestId))) {
    throw new DomainError(`该${CHECKOUT_OPERATIONS[item.capability].label}请求号已用于另一串联运行，请填写新的${CHECKOUT_OPERATIONS[item.capability].label}请求号`, 409);
  }
  return { ...snapshot, runId: run.id, chain: resolved.chain, previewRevision: preview.previewRevision };
}

function savedExecution(snapshot, result) {
  let { body, redacted } = result;
  try { assertSafeContent(body); }
  catch (error) {
    if (!(error instanceof DomainError)) throw error;
    body = '[REDACTED]';
    redacted = true;
  }
  const { statusCode, durationMs, contentType, responseHeaders, truncated } = result;
  const traceId = typeof result.traceId === 'string' && /^[a-z0-9][a-z0-9._:-]{0,127}$/i.test(result.traceId) ? result.traceId : '';
  const request = clone(snapshot.request);
  if (request.method === 'GET' || request.method === 'HEAD') request.body = null;
  else if (!Object.keys(request.headers).some(name => name.toLowerCase() === 'content-type')) request.headers['Content-Type'] = 'application/json';
  const errorMessage = statusCode === null ? assertSafeContent(field(result.errorMessage, '测试请求错误', 500)) : '';
  return { id: randomUUID(), statusCode, durationMs, body, contentType, truncated, redacted, traceId, executedAt: now(),
    request, ...(responseHeaders ? { responseHeaders: clone(responseHeaders) } : {}),
    ...(errorMessage ? { errorMessage } : {}), ...(snapshot.chain ? { chain: clone(snapshot.chain) } : {}) };
}

function attachExecution(item, execution) {
  item.execution = execution;
  resetCaseOutcome(item);
  item.traceId = execution.traceId;
}

export function recordCaseExecution(project, id, snapshot, result) {
  const execution = savedExecution(snapshot, result);
  let run, item;
  try {
    if (!readiness(project).uatRecordable) throw new DomainError('交付版本已更新', 409);
    run = snapshot.runId ? activeScenarioRun(project, snapshot.runId) : null;
    item = editableCase(project, id, {
      expectedRequestRevision: snapshot.requestRevision, expectedUatEvidenceRevision: snapshot.uatEvidenceRevision,
    }, true, run?.cases);
    if (run) {
      const selected = chainScenario(run, item, snapshot.chain.scenarioId);
      if (item.execution || chainPreview(item, selected).previewRevision !== snapshot.previewRevision) {
        throw new DomainError('串联前序结果已更新', 409);
      }
    }
  } catch (error) {
    if (!(error instanceof DomainError) || ![404, 409].includes(error.status) || snapshot.case?.id !== id) throw error;
    const original = clone(snapshot.case);
    attachExecution(original, execution);
    preserveUatExecutions(project, [original]);
    if (latestUatExecutions(project).some(entry => entry.item.execution.id === execution.id)) invalidateUatReview(project);
    return { attached: false, reason: error.message };
  }
  attachExecution(item, execution);
  if (hasUatResponse(item) && currentUatEnvironment(project)) {
    const amountKey=CURRENCY_AMOUNT_FIELDS[item.capability];
    const currency=amountKey && execution.request?.body?.[amountKey]?.currency;
    const task=project.uat.currencyTasks?.find(entry=>entry.method===item.capability && entry.currency===currency
      && (!entry.checkoutApi || entry.checkoutApi === item.checkoutApi));
    if (task) recordCurrencyResponse(task, execution, project.uatEnvironment.fingerprint);
  }
  if (run) touchScenarioRun(run);
  invalidateUatReview(project);
  return { attached: true };
}

export function reviewContext(project) {
  return {flowId:project.id, artifactSha256:deliveryArtifact(project)?.sha256 || '', uatPackageSha256:project.uat.exportSha256 || ''};
}

export function recordReview(project, patch) {
  assertSafeContent(patch);
  if (!readiness(project).uat || !project.uat.exportedAt) throw new DomainError('请先补齐当前范围的全部 UAT 验证证据并导出复核包', 409);
  let receipt;
  if (patch?.receipt !== undefined) {
    try { receipt = readReviewReceipt(patch.receipt, reviewContext(project), selectedMethods(project.scope)); }
    catch (error) { throw new DomainError(error.message); }
    patch = receipt;
  }
  if (!['approved', 'changes_requested'].includes(patch?.status)) throw new DomainError('请选择有效的复核结果');
  const reviewer = field(patch.reviewer, 'Antom 复核人', 160);
  const record = field(patch.record, '复核记录', 4096);
  if (!reviewer || !record) throw new DomainError('请填写 Antom 复核人和复核记录');
  project.review = { status: patch.status, reviewer, record, notes: field(patch.notes, '复核说明', 128 * 1024), confirmedAt: now() };
  if (receipt) project.review.receipt = receipt;
  return project;
}
