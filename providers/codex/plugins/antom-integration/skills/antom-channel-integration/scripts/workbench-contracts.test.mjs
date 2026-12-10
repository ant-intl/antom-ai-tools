import test from 'node:test';
import assert from 'node:assert/strict';
import { loadContracts } from './workbench-contracts.mjs';
import { renderContracts } from '../assets/workbench/contracts.mjs';

test('bundled catalog retains SDK method, model and enum identity with complete references', async () => {
  const catalog = await loadContracts();
  assert.equal(catalog.sdkVersion, '1.5.5');
  assert.equal(catalog.methods.length, 20);
  assert.equal(catalog.methods.filter(method => method.availability === 'active').length, 19);
  assert.equal(catalog.models.length, 132);
  assert.equal(catalog.unifiedWebhook.httpPath, '/{channelCode}/channel/commonNotify/{merchantId}');
  assert.deepEqual(catalog.unifiedWebhook.events, {
    PAYMENT_RESULT: 'notifyPayment', ONLINE_BANK_PAYMENT_RESULT: 'notifyOnlineBankPayment', CAPTURE_RESULT: 'notifyCapture', REFUND_RESULT: 'notifyRefund', CANCEL_RESULT: 'notifyCancel',
    DISPUTE_RESULT: 'notifyDispute',
  });
  for (const event of Object.values(catalog.unifiedWebhook.events)) {
    assert.ok(catalog.methods.some(method => method.id === event && method.availability === 'active'));
  }
  assert.ok(!catalog.methods.some(method => ['verify', 'verifyAndDecrypt', 'identifyNotifyType'].includes(method.id)));
  const modelNames = new Set(catalog.models.map(model => model.name));
  for (const method of catalog.methods) {
    assert.ok(modelNames.has(method.requestType));
    assert.ok(modelNames.has(method.responseType));
    for (const field of [...method.requestFields, ...method.responseFields]) {
      for (const name of [...field.nestedTypes, ...field.enumTypes]) assert.ok(modelNames.has(name), `${method.id}.${field.name}: ${name}`);
    }
  }
  for (const model of catalog.models) for (const field of model.fields) {
    for (const name of [...field.nestedTypes, ...field.enumTypes]) assert.ok(modelNames.has(name), `${model.name}.${field.name}: ${name}`);
  }
  const api = catalog.enums.find(model => model.name === 'ResultCodeApi');
  assert.deepEqual(api.values.find(value => value.name === 'PAYMENT_NOTIFY').arguments, ['"paymentNotify"']);
  const captureMode = catalog.enums.find(model => model.name === 'CaptureMode');
  assert.deepEqual(captureMode.values.map(value => value.name), ['AUTOMATIC', 'MANUAL']);
  assert.equal(Object.isFrozen(catalog), true);
  assert.equal(await loadContracts(), catalog);
});

test('platform entry availability distinguishes explicit registration from SDK-only methods', async () => {
  const catalog = await loadContracts();
  assert.deepEqual(catalog.methods.filter(method => method.availability === 'sdk_only').map(method => method.id),
    ['notifyReceivePayment']);
  for (const id of ['notifyOnlineBankPayment', 'initPayment', 'authorize', 'authenticateAuthorize', 'consult', 'applyToken', 'revoke', 'notifyVaulting', 'notifyDispute']) {
    const method = catalog.methods.find(method => method.id === id);
    assert.equal(method.availability, 'active');
    assert.ok(method.endpointTemplate, id);
  }
  const authenticate = catalog.methods.find(method => method.id === 'authenticateAuthorize');
  assert.equal(authenticate.operation, 'AUTHENTICATE_AUTHORIZE');
  assert.equal(authenticate.endpointTemplate, '/{channelCode}/channel/authenticateAuthorize');
  for (const id of ['notifyVaulting', 'notifyDispute']) {
    const method = catalog.methods.find(method => method.id === id);
    assert.equal(method.routeKey, '');
    assert.match(method.endpointTemplate, /\{merchantId\}/);
  }
});

test('field business constraints, inheritance and unknown requiredness are kept distinct', async () => {
  const catalog = await loadContracts();
  const pay = catalog.methods.find(method => method.id === 'pay');
  assert.equal(pay.requestFields.find(field => field.name === 'paymentRequestId').requirement, 'required');
  assert.equal(pay.requestFields.find(field => field.name === 'paymentFactor').requirement, 'conditional');
  assert.equal(pay.requestFields.find(field => field.name === 'paymentExpiryTime').requirement, 'optional');
  assert.equal(pay.requestFields.find(field => field.name === 'paymentRedirectUrl').requirement, 'unspecified');
  assert.equal(pay.requestFields.find(field => field.name === 'channelCode').requirement, 'platform');
  assert.equal(pay.requestFields.find(field => field.name === 'channelCode').inheritedFrom, 'BaseChannelRequest');
  assert.equal(pay.responseFields.find(field => field.name === 'result').inheritedFrom, 'BaseResponse');
  assert.equal(pay.requestFields.some(field => field.name === 'extendInfo'), false);
  const authorize = catalog.methods.find(method => method.id === 'authenticateAuthorize');
  assert.equal(authorize.requestFields.find(field => field.name === 'paymentAmount').requirement, 'unspecified');
  assert.equal(authorize.requestFields.some(field => field.name === 'env'), false);
  assert.match(catalog.models.find(model => model.name === 'Amount').fields.find(field => field.name === 'value').description, /smallest currency unit/);
  assert.deepEqual(catalog.models.find(model => model.name === 'PaymentFactor').fields.map(field => field.name), ['isAuthorization', 'captureMode', 'installmentInfo', 'recurringType', 'transactionSource', 'cardOnFileFlag', 'authRecurringFirst', 'sendCardOnFile', 'saveAsset', 'merchantCardSchemeTransactionId', 'customerCardSchemeTransactionId']);
  const captureMode = catalog.models.find(model => model.name === 'PaymentFactor').fields.find(field => field.name === 'captureMode');
  assert.equal(captureMode.type, 'String');
  assert.deepEqual(captureMode.enumTypes, []);
  assert.deepEqual(captureMode.relatedEnumTypes, ['CaptureMode']);
  const capture = catalog.methods.find(method => method.id === 'capture');
  const requestMode = capture.requestFields.find(field => field.path === 'captureMode');
  assert.equal(requestMode.type, captureMode.type);
  assert.equal(capture.mappingFields.request.find(field => field.path === 'captureMode').type, 'String');
  assert.deepEqual(requestMode.relatedEnumTypes, captureMode.relatedEnumTypes);
  assert.equal(requestMode.requirement, 'optional');
  assert.equal(capture.responseFields.some(field => field.name === 'captureMode'), false);
});

test('SDK 1.5.5 payment contracts include token, 3DS and transparent fields without retaining removed SPIs', async () => {
  const catalog = await loadContracts();
  const model = name => catalog.models.find(item => item.name === name);
  const field = (name, key) => model(name).fields.find(item => item.name === key);
  for (const method of ['initPayment', 'authorize']) assert.ok(catalog.methods.some(item => item.id === method));
  for (const method of ['acceptDispute', 'supplyDefenseDocument', 'downloadDisputeEvidence']) assert.equal(catalog.methods.some(item => item.id === method), false);
  for (const name of ['DisputeService', 'AcceptDisputeRequest', 'SupplyDefenseDocumentRequest', 'DownloadDisputeEvidenceRequest', 'CreditPayPlanNow']) assert.equal(model(name), undefined);
  assert.equal(field('PaymentFactor', 'installmentInfo').type, 'CreditPayPlan');
  assert.equal(field('CreditPayPlan', 'installmentNum').type, 'String');
  assert.equal(field('PaymentMethodMetadata', 'extendInfoMap'), undefined);
  assert.equal(field('PaymentMethodMetadata', 'outerThreeDSResult').type, 'ThreeDSResult');
  assert.equal(field('PaymentMethodMetadata', 'useNetworkTokenFlag').type, 'Boolean');
  assert.equal(field('PaymentMethodMetadata', 'networkTokenCryptogram').requirement, 'unspecified');
  assert.equal(field('Merchant', 'channelMerchantId').type, 'String');
  assert.equal(field('Buyer', 'buyerNameInfo').type, 'UserName');
  assert.equal(field('BrowserInfo', 'acceptHeader').type, 'String');
  assert.equal(field('Env', 'ipCountryCode').type, 'String');
  assert.equal(field('Shipping', 'shippingEmail').type, 'String');
  assert.equal(field('ShippingName', 'fullName').type, 'String');
  assert.deepEqual(model('ChannelRouteKey').values.map(value => value.name), ['DEFAULT', ...Array.from({ length: 9 }, (_, index) => `V${index + 1}`)]);
  for (const name of ['PayRequest', 'InitPaymentRequest']) assert.equal(field(name, 'transparentInfo'), undefined);
  assert.equal(field('AuthorizeRequest', 'transparentInfo').type.replaceAll(' ', ''), 'Map<String,String>');
  assert.equal(field('AuthorizeResponse', 'transparentInfo').type, 'String');
  assert.equal(field('AuthorizeResponse', 'paymentId').type, 'String');
  for (const name of ['requestHeaders', 'rawBody', 'domain']) {
    assert.ok(field('BaseIpayRequest', name).annotations.some(annotation => /JSONField.*serialize\s*=\s*false/.test(annotation)));
  }
  assert.ok(catalog.models.every(item => item.fields.every(value => !['extendInfo', 'extendInfoMap', 'lifecycleTransparentInfo'].includes(value.name))));
});

test('SDK redirect and transaction fields reach their own SPI and mapping direction', async () => {
  const catalog = await loadContracts();
  const method = id => catalog.methods.find(item => item.id === id);
  const redirect = method('initPayment').responseFields;
  const redirectMethod = redirect.find(field => field.name === 'redirectMethod');
  assert.equal(redirectMethod.requirement, 'optional');
  assert.match(redirectMethod.format, /Defaults to GET/);
  assert.equal(redirect.find(field => field.name === 'redirectParams').type, 'Map<String, String>');
  const inquiry = method('inquiryPayment').requestFields.find(field => field.name === 'transactionType');
  assert.match(inquiry.note, /PAY for a non-card payment/);
  assert.deepEqual(catalog.enums.find(type => type.name === 'TransactionType').values
    .find(value => value.name === 'PAY').arguments, ['"PAY"']);
  for (const [id, side, path] of [
    ['initPayment', 'response', 'redirectMethod'], ['cancel', 'request', 'cancelNotifyUrl'],
    ['cancel', 'response', 'transparentInfo'], ['refund', 'response', 'transparentInfo'],
    ['inquiryRefund', 'request', 'transparentInfo'],
  ]) {
    const operation = method(id);
    assert.equal(operation[side + 'Fields'].find(field => field.path === path)?.type, 'String');
    assert.equal(operation.mappingFields[side].find(field => field.path === path)?.type, 'String');
  }
  assert.ok(!method('inquiryRefund').responseFields.some(field => field.name === 'transparentInfo'));
  const callback = catalog.models.find(type => type.name === 'OnlineBankUrlCallbackRequest');
  assert.equal(callback.fields.find(field => field.name === 'queryParameters').type, 'Map<String, String[]>');
  assert.ok(!catalog.methods.some(item => item.requestType === callback.name));
});

test('security contracts distinguish explicit key lookup from optional signing material', async () => {
  const { models } = await loadContracts();
  const model = name => models.find(item => item.name === name);
  const field = (name, key) => model(name).fields.find(item => item.name === key);
  const signingKey = field('SecuritySignRequest', 'keyBase64');
  assert.equal(signingKey.requirement, 'optional');
  assert.ok(signingKey.annotations.includes('@ToString.Exclude'));
  assert.equal(field('SecurityVerifyRequest', 'keyBase64'), undefined);
  assert.equal(field('SecurityKeyRequest', 'keyType').type, 'SecurityKeyType');
  assert.equal(field('SecurityKeyMaterial', 'codeType').type, 'String');
  for (const [name, required] of [
    ['SecurityKeyType', ['USER_NAME', 'PASSWORD', 'PRIVATE', 'PUBLIC', 'SALT', 'SecretKey', 'PRIVATE_PWD', 'KEY_ID']],
    ['SecurityKeyPurpose', ['AUTH', 'COMMON', 'PGP', 'SIGNANDENCRYPT']],
    ['SecurityKeyAlgorithm', ['RSA2Base64', 'RSA512', 'PGPSHA256', 'ECC_P384v1', 'SHA256withRSA_PSS']],
  ]) {
    const values = new Set(model(name).values.map(value => value.name));
    for (const value of required) assert.ok(values.has(value), name + '.' + value);
  }
});

test('interface result catalogs retain API scope, source order and distinct status-code combinations', async () => {
  const catalog = await loadContracts();
  const codes = id => catalog.methods.find(method => method.id === id).resultCodes;
  assert.equal(codes('pay').missingBusiness, true);
  assert.deepEqual(codes('pay').business, []);
  assert.deepEqual(codes('authenticateAuthorize').business.map(group => group.api), ['AUTHENTICATEAUTHORIZE']);
  const [authorize] = codes('authorize').business;
  const [initialPayment] = codes('initPayment').business;
  assert.deepEqual([authorize.api, authorize.scenario, authorize.rows.length], ['AUTHORIZE','2D',54]);
  assert.deepEqual([initialPayment.api, initialPayment.scenario, initialPayment.rows.length], ['INITPAYMENT','3DS',54]);
  assert.deepEqual(authorize.rows[0], { status: 'S', code: 'SUCCESS' });
  assert.deepEqual(authorize.rows.filter(row => row.code === 'AUTHENTICATION_REQUIRED'), [{ status: 'U', code: 'AUTHENTICATION_REQUIRED' }]);
  assert.deepEqual(initialPayment.rows.filter(row => row.code === 'AUTHENTICATION_REQUIRED'), [{ status: 'F', code: 'AUTHENTICATION_REQUIRED' }]);
  assert.equal(authorize.rows.filter(row => row.code === 'RISK_REJECT').length, 2);
  const inquiry = codes('inquiryPayment').business;
  assert.deepEqual(inquiry.map(group => [group.api, group.rows.length]), [
    ['AUTHORIZEQUERY', 59], ['CAPTUREQUERY', 40], ['COMMONCANCELQUERY', 17],
  ]);
  assert.deepEqual(inquiry[0].rows[0], { status: 'S', code: 'APPROVED' });
  for (const group of inquiry.slice(1)) {
    assert.match(group.note, /Confirm.*transactionType.*invocation entry/);
    assert.match(group.scenario, /transactionType = (CAPTURE|CANCEL)/);
  }
  assert.deepEqual(codes('inquiryRefund').business[0].rows.find(row => row.code === 'TIMEOUT'), { status: 'U', code: 'TIMEOUT' });
  const groups = catalog.methods.flatMap(method => method.resultCodes.business);
  assert.equal(groups.reduce((total, group) => total + group.rows.length, 0), 437);
  assert.equal(groups.some(group => group.api === 'ACSURLCALLBACK'), false);
});

test('every interface has framework error evidence without inventing uncovered business codes', async () => {
  const catalog = await loadContracts();
  const covered = new Set(['authorize', 'initPayment', 'authenticateAuthorize', 'cancel', 'capture', 'inquiryPayment', 'refund', 'inquiryRefund', 'notifyPayment', 'notifyCapture', 'notifyRefund']);
  for (const method of catalog.methods) {
    const codes = method.resultCodes;
    assert.equal(codes.missingBusiness, !covered.has(method.id));
    assert.equal(codes.business.length === 0, !covered.has(method.id));
    assert.equal(codes.framework.length, 7);
    assert.deepEqual(codes.framework.find(row => row.code === 'SPI_NOT_REGISTERED'), {
      code: 'SPI_NOT_REGISTERED', status: 'F', meaning: 'SPI implementation unavailable', action: 'Check beans, module loading and capabilities',
    });
    assert.equal(codes.framework.find(row => row.code === 'SYSTEM_ERROR').status, 'U or F');
    assert.match(codes.framework.find(row => row.code === 'SYSTEM_ERROR').meaning, /Facade.* U;.*Web.* F/);
    assert.equal(codes.source.business, 'references/result-code-catalog.md');
    assert.equal(codes.source.framework, 'references/result-code-rules.md');
    assert.equal(Object.isFrozen(codes.framework[0]), true);
  }
});

test('contract renderer supports searches, nested fields, enums and SDK-only availability without raw HTML', async () => {
  const catalog = await loadContracts();
  const methodHtml = renderContracts(catalog, { method: 'pay' });
  assert.match(methodHtml, /data-contract-model="Amount"/);
  assert.match(methodHtml, /data-contract-path="paymentAmount"/);
  const modelHtml = renderContracts(catalog, { method: 'pay', model: 'Amount', path: 'paymentAmount' });
  assert.match(modelHtml, /paymentAmount\.currency/);
  assert.match(renderContracts(catalog, { model: 'CaptureMode' }), /AUTOMATIC/);
  assert.match(renderContracts(catalog, { model: 'PaymentFactor' }), /data-contract-model="CaptureMode"/);
  assert.match(renderContracts(catalog, { model: 'Order', path: 'order' }), /data-contract-path="order\.goods\[\*\]"/);
  assert.match(renderContracts(catalog, { query: 'refundAmount' }), /data-contract-method="refund"/);
  assert.match(renderContracts(catalog, { method: 'notifyReceivePayment' }), /SDK \u58f0\u660e\uff0c\u672a\u5f00\u653e\u5165\u53e3/);
  const malicious = structuredClone(catalog);
  malicious.models.find(model => model.name === 'Amount').description = '<img src=x onerror="alert(1)">';
  malicious.models.find(model => model.name === 'Amount').extends = ['PaymentFactor<String>', 'NotInCatalog'];
  const escaped = renderContracts(malicious, { model: 'Amount' });
  assert.equal(escaped.includes('<img src=x'), false);
  assert.ok(escaped.includes('&lt;img src=x'));
  const search = renderContracts(malicious, { query: '<script>' });
  assert.equal(search.includes('<script>'), false);
  assert.ok(search.includes('value="&lt;script&gt;"'));
  assert.equal(escaped.includes('data-contract-model="PaymentFactor&lt;String&gt;"'), false);
  assert.equal(escaped.includes('data-contract-model="NotInCatalog"'), false);
  assert.ok(escaped.includes('data-contract-model="PaymentFactor"'));
  assert.equal(methodHtml.includes('<h1>'), false);
});
