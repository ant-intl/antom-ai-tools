// Declaration order is the order of the generated SPI list.
const methods = [
  ['pay', '非卡支付建单', 'payment', 'non-card'], ['initPayment', '卡 3DS 核身初始化', 'payment', 'card'], ['authorize', '卡 2D 资金授权', 'payment', 'card'],
  ['authenticateAuthorize', '3DS 核身后资金授权', 'payment', 'card'],
  ['inquiryPayment', '支付、授权、请款及撤销结果查询', 'transaction', 'both'], ['cancel', '撤销', 'transaction', 'both'], ['capture', '请款', 'transaction', 'card'],
  ['refund', '退款', 'transaction', 'both'], ['inquiryRefund', '退款查询', 'transaction', 'both'],
  ['notifyPayment', '卡授权结果通知', 'notification', 'card'], ['notifyOnlineBankPayment', '非卡跳转支付结果通知', 'notification', 'non-card'], ['notifyCapture', '请款结果通知', 'notification', 'card'], ['notifyRefund', '退款结果通知', 'notification', 'both'], ['notifyCancel', '撤销结果通知', 'notification', 'both'],
  ['consult', '机构资产绑定咨询', 'vault', 'non-card'], ['applyToken', '申请／刷新机构资产绑定令牌', 'vault', 'non-card'], ['revoke', '解除机构资产绑定', 'vault', 'non-card'],
  ['notifyVaulting', '机构资产绑定结果通知', 'vaultNotification', 'non-card'], ['notifyDispute', '拒付发生及判责通知', 'disputeNotification', 'both'],
];

export const capabilityLabels = Object.fromEntries(methods.map(([id, label]) => [id, label]));
const idsFor = (...groups) => methods.filter(([, , group]) => groups.includes(group)).map(([id]) => id);
const paymentFamilies = new Map(methods.map(([id, , , family]) => [id, family]));
export const isSharedPaymentSpi = method => paymentFamilies.get(method) === 'both';
export const supportsPaymentSpi = (method, family) => isSharedPaymentSpi(method) || paymentFamilies.get(method) === family;
export const METHOD_ORDER = methods.map(([id]) => id);
export const PAYMENT_METHODS = idsFor('payment');
export const TRANSACTIONS = idsFor('payment', 'transaction');
export const NOTIFICATIONS = idsFor('notification');
export const SHARED_WEBHOOK_METHODS = idsFor('notification', 'disputeNotification');
export const VAULT_METHODS = idsFor('vault');
export const VAULT_NOTIFICATIONS = idsFor('vaultNotification');
export const amountScopes = [
  ['capture', 'captureTypes', '请款'], ['refund', 'refundTypes', '退款'], ['cancel', 'cancelTypes', '撤销'],
];

export function emptyScope() {
  return {
    institutionCode: '', displayName: '', paymentType: '', authenticationModes: [], threeDS: '',
    capabilities: [], notifications: [], unifiedNotifications: [], unifiedEventRules: {}, securityFeatures: { signature: null, encryption: null },
    cardBrands: [], currencies: [], transactionModes: [], installments: { supported: null, terms: [] },
    captureTypes: [], refundTypes: [], cancelTypes: [], disputeNotifications: [],
    vaulting: { supported: null, capabilities: [], notifications: [] }, dispute: { supported: null, capabilities: [] },
  };
}

export function institutionCodeError(value) {
  const code = value.trim();
  if (!code) return '请输入机构编码';
  if (!/^[A-Za-z0-9_-]+$/.test(code)) return '机构编码仅支持字母、数字、连字符和下划线';
  if (!/[A-Za-z0-9]/.test(code)) return '机构编码至少包含一个字母或数字';
  if (('channel-' + code + '-adapter').length > 64) return '机构编码最多 48 个字符';
  return '';
}

export function installmentTermsError(terms) {
  if (!Array.isArray(terms) || !terms.length || terms.some(term => !Number.isInteger(term) || term < 1 || term > 60)) return '请填写 1 至 60 的分期期数';
  return new Set(terms).size > 12 ? '分期期数最多 12 项' : '';
}

export const hasPayment = scope => PAYMENT_METHODS.some(method => scope.capabilities?.includes(method));

export const supportsCard = scope => scope.paymentType === 'card' || scope.paymentType === 'mixed';
export const supportsAssetBinding = scope => scope.paymentType === 'non-card' || scope.paymentType === 'mixed';
export function hasCardPayment(scope) {
  if (!supportsCard(scope)) return false;
  if (scope.paymentType === 'card') return hasPayment(scope);
  return scope.capabilities?.some(method => PAYMENT_METHODS.includes(method) && supportsPaymentSpi(method, 'card')) || false;
}
export const outdatedBindingScope = scope => scope?.vaulting?.supported === true && !supportsAssetBinding(scope);

export function sharedWebhookMethods(scope) {
  const methods = NOTIFICATIONS.filter(method => scope.notifications.includes(method));
  if (scope.dispute?.supported && scope.disputeNotifications?.length) methods.push('notifyDispute');
  return methods;
}

export function sharedWebhookDisabledReasons(scope) {
  const eligible = sharedWebhookMethods(scope);
  const reasons = {};
  for (const method of SHARED_WEBHOOK_METHODS) {
    if (eligible.includes(method)) continue;
    if (method === 'notifyDispute') {
      reasons[method] = '先接入拒付通知并选择拒付事件';
    } else if (scope.paymentType === 'card' && !supportsPaymentSpi(method, 'card')) {
      reasons[method] = '先选择非卡支付及对应通知';
    } else if (scope.paymentType === 'non-card' && !supportsPaymentSpi(method, 'non-card')) {
      reasons[method] = '先选择卡支付及对应通知';
    } else {
      reasons[method] = '先勾选对应的交易通知';
    }
  }
  return reasons;
}

export function scopeDraft(value) {
  function restore(defaults, saved) {
    for (const [key, initial] of Object.entries(defaults)) {
      const entry = saved?.[key];
      if (Array.isArray(initial)) defaults[key] = Array.isArray(entry) ? [...entry] : [];
      else if (initial && typeof initial === 'object') restore(initial, entry);
      else defaults[key] = entry ?? initial;
    }
    return defaults;
  }
  const scope = restore(emptyScope(), value);
  scope.unifiedEventRules = Object.fromEntries(sharedWebhookMethods(scope).filter(method => scope.unifiedNotifications.includes(method)
    && value?.unifiedEventRules?.[method]).map(method => [method, value.unifiedEventRules[method]]));
  return scope;
}

export function sameScope(first, second) {
  function canonical(input) {
    const scope = scopeDraft(input);
    scope.institutionCode = scope.institutionCode.trim();
    scope.displayName = scope.displayName.trim();
    if (!hasCardPayment(scope)) scope.installments = {supported:false, terms:[]};
    // Multiple selections are sets; order of selection has no effect on the generated project.
    return JSON.stringify(scope, (_, value) => Array.isArray(value) ? [...value].sort() : value);
  }
  return canonical(first) === canonical(second);
}

// Keep the original scope and its historical artifacts until the developer saves the revised selection.
export function editableScope(value) {
  const scope = scopeDraft(value);
  if (scope.paymentType === 'card' && outdatedBindingScope(scope)) {
    if (!scope.capabilities.includes('authorize')) scope.capabilities.push('authorize');
    scope.vaulting = {supported:false, capabilities:[], notifications:[]};
  }
  return scope;
}

export function selectedMethods(scope) {
  const selected = new Set([...(scope.capabilities || []), ...(scope.notifications || [])]);
  if (supportsAssetBinding(scope) && scope.vaulting?.supported) for (const method of [...(scope.vaulting.capabilities || []), ...(scope.vaulting.notifications || [])]) selected.add(method);
  if (scope.dispute?.supported) {
    for (const method of scope.dispute.capabilities || []) selected.add(method);
    if (scope.disputeNotifications?.length) selected.add('notifyDispute');
  }
  return METHOD_ORDER.filter(method => selected.has(method));
}


export function scopeImpact(previous, next) {
  if (outdatedBindingScope(previous)) return 'engineering';
  const engineering = input => {
    const scope=scopeDraft(input);
    return [scope.institutionCode.trim(), scope.paymentType, scope.threeDS, selectedMethods(scope),
      scope.securityFeatures.signature, scope.securityFeatures.encryption,
      [...scope.unifiedNotifications].sort()];
  };
  if (JSON.stringify(engineering(previous)) !== JSON.stringify(engineering(next))) return 'engineering';
  const renamed = {...previous, displayName:next.displayName};
  if (sameScope(renamed, next)) return 'display';
  if (sameScope({...renamed, unifiedEventRules:next.unifiedEventRules}, next)) return 'reference';
  return 'uat';
}

export function uatScopeMissing(scope) {
  if (!scope?.capabilities?.length) return [];
  const missing = [];
  if (!scope.currencies?.length) missing.push('币种');
  if (hasCardPayment(scope)) {
    if (!scope.cardBrands?.length) missing.push('卡品牌');
    if (scope.installments?.supported == null) missing.push('分期');
  }
  for (const [method,key,label] of amountScopes) {
    if (scope.capabilities.includes(method) && !scope[key]?.length) missing.push(label+'范围');
  }
  return missing;
}
