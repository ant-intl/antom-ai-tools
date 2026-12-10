import test from 'node:test';
import assert from 'node:assert/strict';
import { CHECKOUT_OPERATIONS, applyApmMethod, buildCheckoutBody } from '../assets/workbench/checkout-templates.mjs';
import { createCases } from './workbench-model.mjs';
import { buildUatChains, resolveUatChainStep, UatChainError } from './workbench-uat-chain.mjs';

function fixture(overrides = {}, editCases) {
  const scope = {
    institutionCode: 'Chain_Test', paymentType: 'card', authenticationModes: ['2d'], threeDS: 'none',
    capabilities: ['pay', 'capture', 'refund', 'cancel', 'inquiryPayment', 'inquiryRefund'], notifications: [],
    securityFeatures: { signature: false, encryption: false }, cardBrands: ['VISA'], currencies: ['USD'],
    transactionModes: ['auth_capture', 'sales'], installments: { supported: false, terms: [] },
    captureTypes: ['full'], refundTypes: ['full'], cancelTypes: ['full'], disputeNotifications: [],
    vaulting: { supported: false, capabilities: [], notifications: [] }, dispute: { supported: false, capabilities: [] },
    ...overrides,
  };
  const cases = createCases(scope);
  editCases?.(cases);
  const chains = buildUatChains(cases);
  const get = id => cases.find(item => item.id === id);
  const select = kind => chains.find(chain => chain.kind === kind);
  return { cases, chains, get, select };
}

function responded(item, chain, id, body, dependencies = [], request = item.request.body) {
  item.execution = { id, statusCode: 200, body: JSON.stringify(body), request: { ...item.request, body: request },
    chain: { scenarioId: chain.id, dependencies } };
}

test('a wallet shares the APM payment template and chain while keeping its concrete method and amounts', () => {
  const sample = { currency: 'CNY' };
  const apm = buildCheckoutBody('pay', 'apm', sample);
  assert.deepEqual(buildCheckoutBody('pay', 'wallet', sample), apm);
  assert.equal(apm.paymentMethod.paymentMethodType, '<confirmed-payment-method-type>');
  const wallet = { ...apm, paymentRequestId:'WALLET-REQUEST-777', paymentMethod: { paymentMethodType: 'CHANNEL_WALLET', walletId: 'example' },
    settlementStrategy: { settlementCurrency: 'USD' } };
  const changed = applyApmMethod(wallet, 'OTHER_WALLET');
  assert.deepEqual(changed, { ...wallet, paymentMethod: { ...wallet.paymentMethod, paymentMethodType: 'OTHER_WALLET' } });
  delete wallet.settlementStrategy;
  assert.deepEqual(applyApmMethod(wallet, 'CHANNEL_WALLET'), wallet);
  const { select, get } = fixture({ paymentType:'non-card', authenticationModes:[], transactionModes:[], cardBrands:[],
    capabilities:['pay','inquiryPayment'], currencies:['CNY'] }, cases => {
    const pay = cases.find(item => item.capability === 'pay');
    pay.checkoutApi = 'wallet';
    pay.request.body = wallet;
  });
  const chain = select('payment-query');
  assert.ok(chain);
  const [payment, query] = chain.steps.map(step => get(step.caseId));
  responded(payment, chain, 'wallet-run', { paymentId:'WALLET-777' });
  assert.equal(resolveUatChainStep(chain, query.id, [payment, query]).body.paymentRequestId, 'WALLET-REQUEST-777');
  assert.deepEqual(payment.request.body, wallet);
});

test('checkout chains match scope dimensions and require a paid transaction for refunds', () => {
  const { cases, chains, get, select } = fixture();
  const capabilities = chain => chain.steps.map(step => get(step.caseId).capability);
  assert.deepEqual(capabilities(select('payment-cancel')), ['pay', 'cancel']);
  assert.deepEqual(capabilities(select('payment-query')), ['pay', 'inquiryPayment']);
  assert.deepEqual(capabilities(select('payment-capture')), ['pay', 'capture']);
  assert.deepEqual(capabilities(select('payment-refund')), ['pay', 'refund', 'inquiryRefund']);
  assert.deepEqual(capabilities(select('payment-capture-refund')), ['pay', 'capture', 'refund', 'inquiryRefund']);
  for (const chain of chains) {
    const root = get(chain.steps[0].caseId);
    if (root.scenario.transactionMode === 'auth_capture') assert.equal(chain.kind === 'payment-refund', false);
    chain.steps.forEach(({ caseId, dependsOn }, index) => {
      assert.equal(get(caseId).scenario.transactionMode, root.scenario.transactionMode);
      assert.deepEqual(dependsOn, index ? [chain.steps[index - 1].caseId] : []);
    });
  }
  assert.deepEqual(buildUatChains(cases), chains);
  assert.equal(new Set(chains.map(chain => chain.id)).size, chains.length);
  const authOnly = fixture({ transactionModes: ['auth_capture'] });
  assert.equal(authOnly.select('payment-refund'), undefined);
  assert.ok(authOnly.select('payment-cancel'));
  assert.ok(authOnly.select('payment-capture-refund'));
  assert.ok(chains.every(chain => capabilities(chain).every(method => ['pay', 'inquiryPayment', 'capture', 'refund', 'cancel', 'inquiryRefund'].includes(method))));
});

test('capture uses the authorization payment ID and refund follows the actual capture payment ID', () => {
  const { cases, get, select } = fixture({ transactionModes: ['auth_capture'] });
  const chain = select('payment-capture-refund');
  assert.equal(chain.title, ['pay','capture','refund','inquiryRefund'].map(id => CHECKOUT_OPERATIONS[id].label).join(' → '));
  const [pay, capture, refund] = chain.steps.map(step => get(step.caseId));
  responded(pay, chain, 'pay-1', { data: { paymentId: 'AUTHORIZED-ID' } });
  const capturePreview = resolveUatChainStep(chain, capture.id, cases);
  assert.equal(capturePreview.body.paymentId, 'AUTHORIZED-ID');
  assert.deepEqual(resolveUatChainStep(chain, refund.id, cases).blockers, [{ caseId: capture.id, reason: 'not-executed' }]);
  responded(capture, chain, 'capture-1', { captureId: 'CAPTURED' }, capturePreview.dependencies, { ...capturePreview.body, paymentId: 'OVERRIDE-ID' });
  const refundPreview = resolveUatChainStep(chain, refund.id, cases);
  assert.deepEqual(refundPreview.blockers, []);
  assert.equal(refundPreview.body.paymentId, 'OVERRIDE-ID');
  assert.deepEqual(refundPreview.bindings.map(({ fromCaseId, source, origin }) => ({ fromCaseId, source, origin })),
    [{ fromCaseId: capture.id, source: 'request', origin: 'reference' }]);
});

test('checkout cancellation uses the actual payment request ID and never adds a payment ID', () => {
  const { cases, get, select } = fixture();
  const chain = select('payment-cancel');
  const [pay, cancel] = chain.steps.map(step => get(step.caseId));
  const initial = resolveUatChainStep(chain, cancel.id, cases);
  assert.deepEqual(initial.blockers, [{ caseId: pay.id, reason: 'not-executed' }]);
  assert.deepEqual(initial.missing, ['paymentRequestId']);
  assert.equal('paymentId' in initial.body, false);
  assert.equal('paymentRequestId' in initial.body, false);
  responded(pay, select('payment-query'), 'other-run', { paymentId: 'OTHER-ID' });
  assert.deepEqual(resolveUatChainStep(chain, cancel.id, cases).blockers, [{ caseId: pay.id, reason: 'different-scenario' }]);

  responded(pay, chain, 'payment-run', { data: { paymentId: 'ACCEPTED-987' }, paymentRequestId: 'WRONG-SOURCE' }, [],
    { paymentRequestId: 'ACTUAL-REQUEST-654' });
  const prepared = resolveUatChainStep(chain, cancel.id, cases);
  assert.deepEqual(prepared.blockers, []);
  assert.deepEqual(prepared.missing, []);
  assert.deepEqual(prepared.body, { paymentRequestId: 'ACTUAL-REQUEST-654' });
  assert.deepEqual(prepared.dependencies, [{ caseId: pay.id, executionId: 'payment-run' }]);
  assert.equal(prepared.bindings[0].resolvedSourcePath, 'paymentRequestId');
  assert.deepEqual(prepared.bindings.map(item => item.origin), ['reference']);
  assert.notEqual(cancel.request.body.paymentRequestId, prepared.body.paymentRequestId);
});

test('a response with the required field unlocks the next step without a verdict', () => {
  const { cases, get, select } = fixture();
  const chain = select('payment-refund');
  const [pay, refund] = chain.steps.map(step => get(step.caseId));
  responded(pay, chain, 'pay-1', { data: { paymentId: 'PAYMENT-FROM-RESPONSE' } });
  pay.execution.statusCode = 422;

  assert.equal(pay.status, 'not_run');
  const prepared = resolveUatChainStep(chain, refund.id, cases);
  assert.deepEqual(prepared.blockers, []);
  assert.deepEqual(prepared.missing, []);
  assert.equal(prepared.body.paymentId, 'PAYMENT-FROM-RESPONSE');
  assert.equal(prepared.bindings[0].resolvedSourcePath, 'data.paymentId');
});

test('a transport error blocks the next step even when a binding is overridden', () => {
  const { cases, get, select } = fixture();
  const chain = select('payment-refund');
  const [pay, refund] = chain.steps.map(step => get(step.caseId));
  responded(pay, chain, 'pay-1', {});
  pay.execution.statusCode = null;
  const prepared = resolveUatChainStep(chain, refund.id, cases, {
    bodyOverride: { ...refund.request.body, paymentId: 'MANUAL-ID' },
  });
  assert.deepEqual(prepared.blockers, [{ caseId: pay.id, reason: 'no-response' }]);
  assert.deepEqual(prepared.dependencies, []);
});

test('a missing request snapshot cannot supply a draft identifier', () => {
  const { cases, get, select } = fixture();
  const chain = select('payment-cancel');
  const [pay, cancel] = chain.steps.map(step => get(step.caseId));
  responded(pay, chain, 'pay-1', {});
  delete pay.execution.request;
  assert.ok(pay.request.body.paymentRequestId);
  const prepared = resolveUatChainStep(chain, cancel.id, cases);
  assert.deepEqual(prepared.blockers, []);
  assert.deepEqual(prepared.missing, ['paymentRequestId']);
  assert.equal('paymentRequestId' in prepared.body, false);
});

test('manual refund overrides flow to refund inquiry and a new payment invalidates the old lineage', () => {
  const { cases, get, select } = fixture();
  const chain = select('payment-refund');
  const [pay, refund, inquiry] = chain.steps.map(step => get(step.caseId));
  responded(pay, chain, 'pay-1', { paymentId: 'ORIGINAL-ID' }, [], { paymentRequestId: 'ORIGINAL-REQUEST' });
  const refundPreview = resolveUatChainStep(chain, refund.id, cases);
  const refundRun = resolveUatChainStep(chain, refund.id, cases, {
    bodyOverride: { ...refundPreview.body, paymentId: 'MANUAL-ID' },
  });
  assert.deepEqual(refundRun.bindings.map(item => item.origin), ['override']);
  assert.deepEqual(refundRun.bindings.map(item => item.sourceValue), ['ORIGINAL-ID']);
  assert.deepEqual(refundRun.blockers, []);
  assert.equal(refundRun.body.paymentId, 'MANUAL-ID');
  assert.equal('paymentRequestId' in refundRun.body, false);
  responded(refund, chain, 'refund-1', { result: { refundId: 'REFUND-RESULT-ID' } }, refundRun.dependencies,
    { ...refundRun.body, refundRequestId: 'ACTUAL-REFUND-REQUEST' });
  const inquiryRun = resolveUatChainStep(chain, inquiry.id, cases);
  assert.deepEqual(inquiryRun.body, { refundRequestId: 'ACTUAL-REFUND-REQUEST' });

  responded(pay, chain, 'pay-2', { paymentId: 'NEW-ID' });
  assert.deepEqual(resolveUatChainStep(chain, inquiry.id, cases).blockers, [{ caseId: refund.id, reason: 'stale-execution' }]);
});

test('fills the existing request wrapper and reports the original value after manual editing', () => {
  const { cases, get, select } = fixture({}, items => {
    for (const item of items.filter(item => item.capability === 'cancel')) {
      item.request.body = { data: { ...item.request.body, paymentId: 'UAT-ACCEPTED-001' }, signatureVersion: '1' };
    }
  });
  const chain = select('payment-cancel');
  const [pay, cancel] = chain.steps.map(step => get(step.caseId));
  responded(pay, chain, 'pay-1', { data: { paymentId: 'RESPONSE-ID' } }, [], { request: { paymentRequestId: 'REQUEST-ID' } });
  const preview = resolveUatChainStep(chain, cancel.id, cases);
  assert.equal(preview.body.data.paymentId, 'RESPONSE-ID');
  assert.equal(preview.body.data.paymentRequestId, 'REQUEST-ID');
  assert.equal('paymentId' in preview.body, false);
  assert.equal(preview.bindings[0].targetPath, 'data.paymentId');
  const manual = resolveUatChainStep(chain, cancel.id, cases, { bodyOverride: { ...preview.body,
    data: { ...preview.body.data, paymentId: 'MANUAL-ID' } } });
  assert.equal(manual.body.data.paymentId, 'MANUAL-ID');
  assert.equal(manual.bindings[0].origin, 'override');
  assert.equal(manual.bindings[0].sourceValue, 'RESPONSE-ID');
  assert.throws(() => resolveUatChainStep(chain, cancel.id, cases, { bodyOverride: { ...preview.body, paymentId: 'AMBIGUOUS-ID' } }),
    /Ambiguous chain request field path/);
});

test('missing or ambiguous response identifiers need explicit replacement and unsafe paths are rejected', () => {
  const { cases, get, select } = fixture({}, items => {
    for (const item of items.filter(item => item.capability === 'cancel')) item.request.body.paymentId = 'UAT-ACCEPTED-001';
  });
  const chain = select('payment-cancel');
  const [pay, cancel] = chain.steps.map(step => get(step.caseId));
  responded(pay, chain, 'pay-1', { paymentId: 'ONE', data: { paymentId: 'TWO' } });
  let preview = resolveUatChainStep(chain, cancel.id, cases, { bodyOverride: cancel.request.body });
  assert.deepEqual(preview.missing, ['paymentId']);
  assert.equal('paymentId' in preview.body, false);
  pay.execution.body = 'not JSON';
  preview = resolveUatChainStep(chain, cancel.id, cases, { bodyOverride: { ...cancel.request.body, paymentId: 'MANUAL-ID' } });
  assert.deepEqual(preview.missing, []);
  assert.equal(preview.body.paymentId, 'MANUAL-ID');
  assert.equal(preview.bindings[0].origin, 'override');
  assert.throws(() => resolveUatChainStep(chain, cancel.id, cases, { bodyOverride: [] }), UatChainError);
  const unsafe = structuredClone(chain);
  unsafe.steps[1].bindings[0].targetPath = '__proto__.polluted';
  assert.throws(() => resolveUatChainStep(unsafe, cancel.id, cases), UatChainError);
  assert.equal(Object.prototype.polluted, undefined);
});

test('3DS checkout chains use the actual card payment request', () => {
  const { cases, get, select } = fixture({ authenticationModes: ['3d'], threeDS: 'two' });
  const chain = select('payment-cancel');
  const [pay, cancel] = chain.steps.map(step => get(step.caseId));
  assert.deepEqual(chain.steps.map(step => get(step.caseId).capability), ['pay', 'cancel']);
  assert.equal(pay.checkoutApi, 'card-api');
  responded(pay, chain, '3ds-authorized', { response: { paymentId: 'AUTHORIZED-ID' } }, [], { paymentRequestId: 'PAYMENT-REQUEST' });
  const next = resolveUatChainStep(chain, cancel.id, cases);
  assert.deepEqual(next.body, { paymentRequestId: 'PAYMENT-REQUEST' });
  assert.equal(next.dependencies.length, 1);
});
