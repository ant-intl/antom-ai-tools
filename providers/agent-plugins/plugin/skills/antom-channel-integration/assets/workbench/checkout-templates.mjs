export const CHECKOUT_TEMPLATE_VERSION = 'paytool-v1';
export const CHECKOUT_OPERATIONS = Object.freeze({
  pay: { label: '支付', requestId: 'paymentRequestId' },
  inquiryPayment: { label: '查询支付' },
  capture: { label: '请款', requestId: 'captureRequestId' },
  refund: { label: '退款', requestId: 'refundRequestId' },
  cancel: { label: '撤销交易', requestId: 'cancelRequestId' },
  inquiryRefund: { label: '查询退款' },
});
export const CHECKOUT_METHODS = Object.freeze(Object.keys(CHECKOUT_OPERATIONS));
export const CHECKOUT_SANDBOX_ORIGIN = 'https://open-sea-global.alipay.com';
export const CHECKOUT_CLIENT_ID = /^[A-Za-z0-9_-]{1,128}$/;
export const checkoutRegions = Object.freeze([
  { id: 'SG', label: '新加坡', currency: 'SGD' },
  { id: 'BR', label: '巴西', currency: 'BRL' },
  { id: 'EU', label: '欧洲', currency: 'EUR' },
  { id: 'KR', label: '韩国', currency: 'KRW' },
  { id: 'HK', label: '香港', currency: 'HKD' },
].map(region => Object.freeze(region)));

const REDACTED = '[REDACTED]';
const REQUEST_BODY_WRAPPERS = ['data', 'request', 'body'];
const META_PATH = 'paymentMethod.paymentMethodMetaData';
const TOKEN_PATH = 'paymentMethod.paymentMethodId';
export const CHECKOUT_TRANSIENT_BODY_FIELDS = Object.freeze([
  ...['cardNo', 'cvv', 'cpf', 'payerEmail', 'businessNo', 'cardPasswordDigest'].map(name => `${META_PATH}.${name}`),
  TOKEN_PATH,
]);

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const ownField = (object, key) => isRecord(object) && Object.hasOwn(object, key) ? object[key] : undefined;
const checkoutMetadata = body => ownField(ownField(body, 'paymentMethod'), 'paymentMethodMetaData');
const fieldName = path => path.slice(path.lastIndexOf('.') + 1);
const testDataParent = (body, path) => path === TOKEN_PATH ? ownField(body, 'paymentMethod') : checkoutMetadata(body);

/** Existing local case and scenario records may still use the former wallet label. */
export function normalizeCheckoutApi(api) {
  return api === 'wallet' ? 'apm' : api;
}

export function checkoutRequestIdField(method) {
  return Object.hasOwn(CHECKOUT_OPERATIONS, method) ? CHECKOUT_OPERATIONS[method].requestId || '' : '';
}

export function checkoutRequestIdTarget(method, body) {
  const key = checkoutRequestIdField(method);
  if (!key || !isRecord(body)) return null;
  const parents = [body, ...REQUEST_BODY_WRAPPERS.map(wrapper => ownField(body, wrapper))]
    .filter(parent => isRecord(parent) && Object.hasOwn(parent, key));
  return parents.length === 1 ? { parent: parents[0], key } : null;
}

export function checkoutRequestId(method, body) {
  const target = checkoutRequestIdTarget(method, body);
  return target ? target.parent[target.key] : undefined;
}

export function checkoutTestDataValue(body, path) {
  return ownField(testDataParent(body, path), fieldName(path));
}

export function checkoutTransientBodyPaths(body) {
  return CHECKOUT_TRANSIENT_BODY_FIELDS.filter(path => checkoutTestDataValue(body, path) === REDACTED);
}

/** Keep test data out of saved drafts and execution snapshots. */
export function splitCheckoutTestData(body, { forSave = false } = {}) {
  if (!isRecord(body)) throw new Error('请求报文必须是 JSON 对象。');
  const result = structuredClone(body);
  const transientBody = {};
  for (const path of CHECKOUT_TRANSIENT_BODY_FIELDS) {
    const name = fieldName(path);
    const parent = testDataParent(result, path);
    const value = ownField(parent, name);
    if (value === undefined) continue;
    if (forSave) {
      parent[name] = '';
    } else if (value !== null && value !== '' && value !== REDACTED) {
      if (typeof value !== 'string') throw new Error(`请在 JSON 中使用字符串填写 ${name}。`);
      transientBody[path] = value;
      parent[name] = REDACTED;
    }
  }
  return { body: result, transientBody };
}

export function checkoutReferencePath(method) {
  if (!CHECKOUT_METHODS.includes(method)) return '';
  return `/ams/sandbox/api/v1/payments/${method}`;
}

export function checkoutSandboxUrl(method) {
  const path = checkoutReferencePath(method);
  return path ? CHECKOUT_SANDBOX_ORIGIN + path : '';
}

export function checkoutBodyWithTransientFields(body, transientBody = {}) {
  const paths = checkoutTransientBodyPaths(body);
  if (!isRecord(transientBody) || Object.keys(transientBody).some(path => !paths.includes(path))) {
    throw new Error('临时报文字段与当前请求不匹配。');
  }
  for (const path of paths) {
    const value = ownField(transientBody, path);
    if (typeof value !== 'string' || !value.trim() || value === REDACTED) {
      throw new Error(`请填写本次请求的 ${fieldName(path)}。`);
    }
  }
  if (!paths.length) return body;
  const resolved = structuredClone(body);
  for (const path of paths) testDataParent(resolved, path)[fieldName(path)] = transientBody[path];
  return resolved;
}

export function checkoutSigningContent(method, clientId, requestTime, body, transientBody = {}) {
  const path = checkoutReferencePath(method);
  if (!path || !isRecord(body)) throw new Error('请选择沙箱接口并填写 JSON 请求报文。');
  if (typeof clientId !== 'string' || !CHECKOUT_CLIENT_ID.test(clientId.trim())) throw new Error('请填写有效的 Client-Id。');
  if (typeof requestTime !== 'string' || !/^\d{13}$/.test(requestTime)) throw new Error('请生成本次签名的 Request-Time。');
  return `POST ${path}\n${clientId.trim()}.${requestTime}.${JSON.stringify(checkoutBodyWithTransientFields(body, transientBody))}`;
}

function updateCurrency(body, currency) {
  body.paymentAmount.currency = currency;
  body.order.orderAmount.currency = currency;
}

function checkoutOperationAmount(body) {
  return [body?.captureAmount, body?.refundAmount].find(isRecord);
}

export function applyCheckoutCurrency(body, currency) {
  const payment = body?.productCode === 'CASHIER_PAYMENT' && isRecord(body.paymentAmount) && isRecord(body.order?.orderAmount);
  if (typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency) || (!payment && !checkoutOperationAmount(body))) {
    throw new Error('请选择适用于当前请求的币种。');
  }
  const result = structuredClone(body);
  if (payment) updateCurrency(result, currency);
  else checkoutOperationAmount(result).currency = currency;
  return result;
}

function setCardRegion(body, region) {
  body.merchantRegion = region.id;
  updateCurrency(body, region.currency);
  const metadata = body.paymentMethod.paymentMethodMetaData;
  if (region.id === 'BR') {
    metadata.cpf ??= '';
    metadata.payerEmail ??= '';
  } else {
    delete metadata.cpf;
    delete metadata.payerEmail;
  }
  if (region.id === 'KR') {
    delete metadata.cvv;
    metadata.businessNo ??= '';
    metadata.cardPasswordDigest ??= '';
  } else {
    delete metadata.businessNo;
    delete metadata.cardPasswordDigest;
    if (!Object.hasOwn(body.paymentMethod, 'paymentMethodId')) metadata.cvv ??= '';
  }
  return body;
}

export function applyCardRegion(body, region) {
  const selected = checkoutRegions.find(candidate => candidate.id === region);
  if (!selected || body?.productCode !== 'CASHIER_PAYMENT' || body.paymentMethod?.paymentMethodType !== 'CARD'
    || !isRecord(body.paymentMethod.paymentMethodMetaData) || !isRecord(body.paymentAmount) || !isRecord(body.order?.orderAmount)) {
    throw new Error('请选择适用于卡支付请求的收单区域');
  }
  return setCardRegion(structuredClone(body), selected);
}

export function applyCardAuthentication(body, mode) {
  if (!['2d', '3d'].includes(mode) || body?.productCode !== 'CASHIER_PAYMENT'
    || body.paymentMethod?.paymentMethodType !== 'CARD' || !isRecord(checkoutMetadata(body))) {
    throw new Error('请选择适用于卡支付请求的认证方式。');
  }
  const result = structuredClone(body);
  const metadata = checkoutMetadata(result);
  metadata.is3DSAuthentication = mode === '3d';
  metadata.enableAuthenticationUpgrade = false;
  return result;
}

export function applyCardPaymentMode(body, mode) {
  if (!['regular', 'token', 'merchant-stored'].includes(mode) || body?.productCode !== 'CASHIER_PAYMENT'
    || body.paymentMethod?.paymentMethodType !== 'CARD' || !isRecord(checkoutMetadata(body))) {
    throw new Error('请选择适用于卡支付请求的交易模式。');
  }
  const result = structuredClone(body);
  const metadata = checkoutMetadata(result);
  if (mode === 'token') {
    for (const name of ['cardholderName', 'cardNo', 'cvv', 'expiryMonth', 'expiryYear']) delete metadata[name];
    result.paymentMethod.paymentMethodId ??= '';
    metadata.isCardOnFile = true;
  } else {
    delete result.paymentMethod.paymentMethodId;
    metadata.cardholderName ??= { firstName: 'Test', lastName: 'Cardholder' };
    metadata.cardNo ??= '';
    metadata.expiryMonth ??= '12';
    metadata.expiryYear ??= '30';
    if (result.merchantRegion !== 'KR') metadata.cvv ??= '';
    if (mode === 'merchant-stored') metadata.isCardOnFile = true;
    else delete metadata.isCardOnFile;
  }
  return result;
}

export function applyCardStorage(body, mode) {
  if (!['no-store', 'store'].includes(mode) || body?.productCode !== 'CASHIER_PAYMENT'
    || body.paymentMethod?.paymentMethodType !== 'CARD' || !isRecord(checkoutMetadata(body))) {
    throw new Error('请选择适用于卡支付请求的存卡方式。');
  }
  const result = structuredClone(body);
  checkoutMetadata(result).tokenize = mode === 'store';
  return result;
}

export function applyCardTransactionMode(body, mode) {
  if (!['sales', 'auth_capture'].includes(mode) || body?.productCode !== 'CASHIER_PAYMENT'
    || body.paymentMethod?.paymentMethodType !== 'CARD' || (body.paymentFactor != null && !isRecord(body.paymentFactor))) {
    throw new Error('请选择适用于卡支付请求的请款模式。');
  }
  const result = structuredClone(body);
  result.paymentFactor ??= {};
  result.paymentFactor.isAuthorization = true;
  if (mode === 'auth_capture') result.paymentFactor.captureMode = 'MANUAL';
  else delete result.paymentFactor.captureMode;
  return result;
}

export function applyCardInstallment(body, term) {
  const installmentNum = Number.isSafeInteger(term) ? String(term) : term;
  if ((installmentNum !== '' && (typeof installmentNum !== 'string' || !/^[1-9]\d*$/.test(installmentNum)))
    || body?.productCode !== 'CASHIER_PAYMENT' || body.paymentMethod?.paymentMethodType !== 'CARD'
    || (body.creditPayPlan != null && !isRecord(body.creditPayPlan))) {
    throw new Error('请选择适用于卡支付请求的分期期数。');
  }
  const result = structuredClone(body);
  if (installmentNum) {
    result.creditPayPlan ??= {};
    result.creditPayPlan.installmentNum = installmentNum;
  } else if (result.creditPayPlan) {
    delete result.creditPayPlan.installmentNum;
    if (!Object.keys(result.creditPayPlan).length) delete result.creditPayPlan;
  }
  return result;
}

export function applyCheckoutAmount(body, value) {
  if (!checkoutOperationAmount(body) || typeof value !== 'string' || !/^(?:0|[1-9]\d*)$/.test(value)) {
    throw new Error('请填写以最小货币单位计的金额。');
  }
  const result = structuredClone(body);
  checkoutOperationAmount(result).value = value;
  return result;
}

export function applyApmMethod(body, method) {
  const code = typeof method === 'string' ? method.trim().toUpperCase() : '';
  if (!/^[A-Z0-9][A-Z0-9_]{0,63}$/.test(code) || code === 'CARD' || body?.productCode !== 'CASHIER_PAYMENT'
    || !isRecord(body.paymentMethod) || body.paymentMethod.paymentMethodType === 'CARD'
    || !isRecord(body.paymentAmount) || !isRecord(body.order?.orderAmount)
    || (body.settlementStrategy != null && !isRecord(body.settlementStrategy))
    || (body.paymentMethod.paymentMethodMetaData != null && !isRecord(body.paymentMethod.paymentMethodMetaData))) {
    throw new Error('请填写有效的 APM 支付方式编码');
  }
  const result = structuredClone(body);
  const paymentMethod = result.paymentMethod;
  if (code === 'PIX') {
    updateCurrency(result, 'BRL');
    result.settlementStrategy ??= {};
    result.settlementStrategy.settlementCurrency = 'BRL';
    paymentMethod.paymentMethodMetaData ??= {};
    paymentMethod.paymentMethodMetaData.cpf ??= '';
    paymentMethod.paymentMethodMetaData.payerEmail ??= '';
  } else if (paymentMethod.paymentMethodType === 'PIX' && paymentMethod.paymentMethodMetaData) {
    delete paymentMethod.paymentMethodMetaData.cpf;
    delete paymentMethod.paymentMethodMetaData.payerEmail;
    if (!Object.keys(paymentMethod.paymentMethodMetaData).length) delete paymentMethod.paymentMethodMetaData;
  }
  paymentMethod.paymentMethodType = code;
  return result;
}

export function buildCheckoutBody(method, api, sample, value = '100') {
  const amount = { currency: sample.currency, value };
  switch (method) {
    case 'inquiryPayment':
    case 'cancel': return { paymentRequestId: 'UAT-PAY-001' };
    case 'capture': return { captureRequestId: 'UAT-CAPTURE-001', paymentId: 'UAT-ACCEPTED-001', captureAmount: amount };
    case 'refund': return { paymentId: 'UAT-ACCEPTED-001', refundAmount: amount, referenceRefundId: 'UAT-REFERENCE-REFUND-001', refundRequestId: 'UAT-REFUND-001' };
    case 'inquiryRefund': return { refundRequestId: 'UAT-REFUND-001' };
    case 'pay': break;
    default: throw new Error('Unsupported checkout operation');
  }

  const card = api === 'card-api';
  const body = {
    productCode: 'CASHIER_PAYMENT', paymentRequestId: 'UAT-PAY-001', paymentAmount: amount,
    order: { orderAmount: { ...amount }, orderDescription: 'Synthetic UAT order', referenceOrderId: 'UAT-ORDER-001' },
    env: { terminalType: card ? 'WAP' : 'WEB' },
    paymentMethod: { paymentMethodType: card ? 'CARD' : '<confirmed-payment-method-type>' },
    settlementStrategy: { settlementCurrency: card ? 'USD' : '<confirmed-settlement-currency>' },
    paymentNotifyUrl: '<confirmed-payment-notify-url>', paymentRedirectUrl: '<confirmed-payment-redirect-url>',
  };
  if (card) {
    body.order.buyer = { buyerEmail: 'uat@example.invalid', referenceBuyerId: 'UAT-BUYER-001' };
    Object.assign(body.env, { osType: 'ANDROID', clientIp: '127.0.0.1', deviceId: 'UAT-DEVICE-001', deviceLanguage: 'zh_CN' });
    body.paymentMethod.paymentMethodMetaData = {
      cardholderName: { firstName: 'Test', lastName: 'Cardholder' }, cardNo: '', cvv: '',
      expiryMonth: '12', expiryYear: '30', tokenize: false, enableAuthenticationUpgrade: false,
      is3DSAuthentication: sample.authenticationMode === '3d',
    };
    body.paymentFactor = { isAuthorization: true };
    const region = checkoutRegions.find(candidate => candidate.currency === sample.currency);
    if (region) setCardRegion(body, region);
    else body.merchantRegion = checkoutRegions[0].id;
  }
  return body;
}
