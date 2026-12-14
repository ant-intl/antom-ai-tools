import assert from 'node:assert/strict';
import test from 'node:test';
import { getLocale, setLocale, translateError } from '../assets/workbench/i18n.mjs';
import { checkoutRequestIdField, checkoutRequestIdTarget, checkoutSigningContent, splitCheckoutTestData } from '../assets/workbench/checkout-templates.mjs';

test('auto-replacement targets only the current operation request ID', () => {
  const pay = { paymentRequestId: 'old', order: { referenceOrderId: 'merchant-order' } };
  const capture = { paymentId: 'previous-payment', captureRequestId: 'old' };
  const refund = { paymentRequestId: 'previous-pay-request', refundRequestId: 'old', referenceRefundId: 'merchant-refund' };
  const cancel = { paymentRequestId: 'previous-pay-request', cancelRequestId: 'old' };

  for (const [method, body, field] of [
    ['pay', pay, 'paymentRequestId'],
    ['capture', capture, 'captureRequestId'],
    ['refund', refund, 'refundRequestId'],
    ['cancel', cancel, 'cancelRequestId'],
  ]) {
    assert.equal(checkoutRequestIdField(method), field);
    const { parent, key } = checkoutRequestIdTarget(method, body);
    parent[key] = 'new';
  }

  assert.deepEqual(pay, { paymentRequestId: 'new', order: { referenceOrderId: 'merchant-order' } });
  assert.deepEqual(capture, { paymentId: 'previous-payment', captureRequestId: 'new' });
  assert.deepEqual(refund, { paymentRequestId: 'previous-pay-request', refundRequestId: 'new', referenceRefundId: 'merchant-refund' });
  assert.deepEqual(cancel, { paymentRequestId: 'previous-pay-request', cancelRequestId: 'new' });
});

test('selects an existing wrapped ID only when its location is unambiguous', () => {
  for (const wrapper of ['data', 'request', 'body']) {
    const body = { [wrapper]: { refundRequestId: '' } };
    assert.deepEqual(checkoutRequestIdTarget('refund', body), { parent: body[wrapper], key: 'refundRequestId' });
  }
  assert.equal(checkoutRequestIdTarget('pay', { order: { referenceOrderId: 'merchant-order' } }), null);
  assert.equal(checkoutRequestIdTarget('pay', { paymentRequestId: 'top', data: { paymentRequestId: 'nested' } }), null);
  assert.equal(checkoutRequestIdTarget('pay', { request: { paymentRequestId: 'first' }, body: { paymentRequestId: 'second' } }), null);
  assert.equal(checkoutRequestIdTarget('cancel', { paymentRequestId: 'previous-pay-request' }), null);
  assert.equal(checkoutRequestIdTarget('inquiryPayment', { paymentRequestId: 'previous-pay-request' }), null);
  assert.equal(checkoutRequestIdTarget('inquiryRefund', { refundRequestId: 'previous-refund-request' }), null);
  assert.equal(checkoutRequestIdTarget('pay', Object.create({ paymentRequestId: 'inherited' })), null);
  assert.equal(checkoutRequestIdField('constructor'), '');
});

test('the displayed checkout error follows the locale while the signing string stays byte-identical', context => {
  const initialLocale = getLocale();
  context.after(() => setLocale(initialLocale));

  const sign = () => checkoutSigningContent('pay', 'uat-client', '1700000000000', { paymentRequestId: 'user-01' });
  const invalidCard = { paymentMethod: { paymentMethodMetaData: { cardNo: 42 } } };
  setLocale('zh-CN');
  const signed = sign();
  let issue;
  assert.throws(() => splitCheckoutTestData(invalidCard), error => {
    issue = error.message;
    return translateError(issue) === issue;
  });

  setLocale('en');
  assert.equal(translateError(issue), 'Enter cardNo as a JSON string.');
  assert.equal(sign(), signed);
});
