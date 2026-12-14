import assert from 'node:assert/strict';
import test from 'node:test';
import { hasCardPayment, isSharedPaymentSpi, METHOD_ORDER, scopeDraft, selectedMethods,
  SHARED_WEBHOOK_METHODS, sharedWebhookDisabledReasons, sharedWebhookMethods,
  supportsAssetBinding, supportsCard, supportsPaymentSpi, uatScopeMissing } from '../assets/workbench/scope-options.mjs';

test('mixed selection exposes card and non-card methods while counting each shared SPI once', () => {
  const scope = scopeDraft({paymentType:'mixed', capabilities:['pay','authorize','refund'],
    notifications:['notifyPayment','notifyOnlineBankPayment','notifyRefund'],
    vaulting:{supported:true, capabilities:['consult']}, dispute:{supported:true}, disputeNotifications:['occurred']});
  assert.equal(supportsCard(scope), true);
  assert.equal(supportsAssetBinding(scope), true);
  assert.equal(hasCardPayment(scope), true);
  assert.deepEqual(selectedMethods(scope), ['pay','authorize','refund','notifyPayment','notifyOnlineBankPayment','notifyRefund','consult','notifyDispute']);
  assert.deepEqual(METHOD_ORDER.filter(isSharedPaymentSpi), ['inquiryPayment','cancel','refund','inquiryRefund','notifyRefund','notifyCancel','notifyDispute']);
  assert.equal(supportsPaymentSpi('initPayment','non-card'), false);
  assert.equal(supportsPaymentSpi('notifyOnlineBankPayment','card'), false);
  assert.equal(supportsPaymentSpi('inquiryRefund','card'), true);
  assert.equal(supportsPaymentSpi('inquiryRefund','non-card'), true);
});

test('mixed scopes ask for card details only when a card payment SPI is selected', () => {
  const scope = scopeDraft({paymentType:'mixed', capabilities:['pay'], notifications:['notifyPayment'], currencies:['USD']});
  assert.equal(hasCardPayment(scope), false);
  assert.deepEqual(uatScopeMissing(scope), []);
  assert.deepEqual(uatScopeMissing({...scope, capabilities:['pay','authorize']}), ['卡品牌','分期']);
  assert.equal(hasCardPayment({...scope, paymentType:'card'}), true);
  assert.equal(supportsAssetBinding({...scope, paymentType:'card'}), false);
});

test('the webhook offers every routable event and enables only the selected notifications', () => {
  assert.deepEqual(SHARED_WEBHOOK_METHODS, [
    'notifyPayment', 'notifyOnlineBankPayment', 'notifyCapture', 'notifyRefund', 'notifyCancel', 'notifyDispute',
  ]);
  const card = scopeDraft({paymentType:'card'});
  assert.deepEqual(Object.keys(sharedWebhookDisabledReasons(card)), SHARED_WEBHOOK_METHODS);
  assert.deepEqual(selectedMethods(card), []);
  card.notifications = ['notifyPayment'];
  const reasons = sharedWebhookDisabledReasons(card);
  assert.equal(reasons.notifyPayment, undefined);
  assert.match(reasons.notifyRefund, /勾选对应的交易通知/);
  assert.match(reasons.notifyOnlineBankPayment, /选择非卡支付/);
  assert.match(reasons.notifyDispute, /选择拒付事件/);
  assert.deepEqual(card.unifiedNotifications, []);
  assert.deepEqual(selectedMethods(card), ['notifyPayment']);
  assert.equal(sharedWebhookDisabledReasons({...card,notifications:['notifyOnlineBankPayment']}).notifyOnlineBankPayment, undefined);
  const apm = scopeDraft({paymentType:'non-card', notifications:['notifyOnlineBankPayment']});
  assert.match(sharedWebhookDisabledReasons(apm).notifyPayment, /选择卡支付/);
  const mixed = scopeDraft({paymentType:'mixed', notifications:['notifyPayment','notifyOnlineBankPayment','notifyCapture','notifyRefund','notifyCancel'],
    dispute:{supported:true}, disputeNotifications:['decision'], vaulting:{supported:true,notifications:['notifyVaulting']}});
  assert.deepEqual(sharedWebhookDisabledReasons(mixed), {});
  assert.deepEqual(sharedWebhookMethods(mixed), SHARED_WEBHOOK_METHODS);
  assert.ok(selectedMethods(mixed).includes('notifyVaulting'));
  assert.deepEqual(mixed.unifiedNotifications, []);
});
