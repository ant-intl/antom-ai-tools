import assert from 'node:assert/strict';
import test from 'node:test';
import { setLocale } from '../assets/workbench/i18n.mjs';
import { createDeliveryInformation } from '../assets/workbench/delivery.mjs';
import { renderBillingFormat } from '../assets/workbench/billing-format.mjs';
import { scopeDraft, scopeImpact, selectedMethods, sharedWebhookMethods } from '../assets/workbench/scope-options.mjs';

// Run the real workflow handlers against an in-memory project. No HTTP server or browser is needed.
async function openWorkbench(t, { hash = '#scope', hasScope = false, runtimeReady = true, projectData = {}, billingFormat } = {}) {
  const location = new URL('http://localhost/' + hash);
  const handlers = {};
  const app = { querySelector:() => null, addEventListener:(event, fn) => { handlers[event] = fn; } };
  const placeholder = { append() {}, addEventListener() {}, scrollIntoView() {} };
  const document = {
    querySelector:selector => selector === '#app' ? app : ['#toast-region','#modal-root','[data-form-error]'].includes(selector) ? placeholder : null,
    querySelectorAll:() => [], getElementById:() => null, createElement:() => ({}), addEventListener() {},
  };
  const navigate = (_, __, url) => { location.href = url.href; };
  const project = {id:'sample', revision:1, review:{}, delivery:{files:[]}, generation:{status:'idle'},
    readiness:{scope:hasScope}, scope:scopeDraft({institutionCode:'sample',paymentType:'non-card',capabilities:['pay'],
      securityFeatures:{signature:false,encryption:false}}), ...projectData};
  const state = {project, runtime:{javaReady:runtimeReady,cliReady:true}};
  const requests = [];
  const response = (body, status = 200) => ({ok:status === 200,status,json:async () => structuredClone(body)});
  const fetch = async (endpoint, options) => {
    if (endpoint === '/api/projects') return response({defaultProjectId:project.id,projects:[{id:project.id}]});
    if (endpoint === '/api/projects/sample/state') return response(state);
    if (endpoint === '/billing-format.json' && billingFormat) return response(billingFormat);
    const body = JSON.parse(options.body);
    requests.push({endpoint,body});
    if (endpoint === '/api/projects/sample/scope') {
      project.scope = body.scope;
      project.revision++;
      project.readiness.scope = true;
      return response(state);
    }
    if (endpoint === '/api/projects/sample/generate') {
      if (requests.filter(item => item.endpoint === endpoint).length === 1) return response({error:'生成失败，请重试'}, 500);
      project.generation = {status:'ready', files:[{name:'sample.zip',kind:'source',url:'/source.zip'}]};
      project.readiness.generation = true;
      return response(state);
    }
    throw new Error('Unexpected request ' + endpoint);
  };
  const globals = {location, document, history:{replaceState:navigate,pushState:navigate},
    window:{scrollTo() {},addEventListener() {}}, fetch, setInterval:() => 1, setTimeout:() => 1};
  for (const [key, value] of Object.entries(globals)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, {value,writable:true,configurable:true});
    t.after(() => { if (previous) Object.defineProperty(globalThis, key, previous); else delete globalThis[key]; });
  }
  await import('../assets/workbench/app.mjs?test=' + encodeURIComponent(t.name));
  await new Promise(resolve => setImmediate(resolve));
  return {
    app, location, requests,
    submit:() => handlers.submit({preventDefault() {},target:{id:'scope-form'}}),
    click:dataset => {
      const button = {dataset,closest:() => null,hasAttribute:() => false};
      return handlers.click({target:{closest:() => button}});
    },
  };
}

test('the billing reference supports chapter links, locale switching and return to the project', async t => {
  t.after(() => setLocale('zh-CN'));
  const billingFormat = {sections:[
    {id:'file', title:{zh:'文件',en:'Files'}, paragraphs:[{zh:'测试说明',en:'File instructions'}]},
    {id:'fields', title:{zh:'字段',en:'Fields'}, table:{headers:[{zh:'字段名',en:'Field name'}],rows:[['<sample>']]}},
    {id:'example', title:{zh:'样例',en:'Example'}, example:'<sample>,100\n'},
  ]};
  const {app, click, location} = await openWorkbench(t, {hash:'?section=fields#billing',billingFormat});
  assert.match(app.innerHTML, /<h1>账单格式规范<\/h1>/);
  assert.match(app.innerHTML, /data-billing-section="fields"\s+aria-current="page"/);
  assert.match(app.innerHTML, /<td><code>&lt;sample&gt;<\/code><\/td>/);
  await click({locale:'en'});
  assert.match(app.innerHTML, /Field name/);
  await click({billingSection:'example'});
  assert.equal(location.searchParams.get('section'), 'example');
  assert.match(app.innerHTML, /<code>&lt;sample&gt;,100\n<\/code>/);
  assert.doesNotMatch(app.innerHTML, /<sample>/);
  await click({action:'return-workflow'});
  assert.equal(location.hash, '#scope');
  assert.equal(location.searchParams.has('section'), false);
  await click({action:'billing'});
  assert.match(app.innerHTML, /data-billing-section="example"\s+aria-current="page"/);
  assert.match(renderBillingFormat(billingFormat, 'missing'), /File instructions/);
});

test('confirming capabilities saves the scope and starts generation once, with retry on the source page', async t => {
  const {app, location, requests, submit, click} = await openWorkbench(t);
  assert.match(app.innerHTML, /data-scope-submit>生成源码工程/);
  await submit();
  assert.equal(location.hash, '#scaffold');
  assert.deepEqual(requests.map(({endpoint}) => endpoint), ['/api/projects/sample/scope','/api/projects/sample/generate']);
  assert.deepEqual(requests[0].body.scope.capabilities, ['pay']);
  assert.deepEqual(Object.keys(requests[1].body).sort(), ['expectedRevision','requestId']);
  assert.equal(requests[1].body.expectedRevision, 2);
  assert.match(app.innerHTML, /生成失败，请重试/);
  await click({action:'generate'});
  assert.match(app.innerHTML, /源码工程已就绪/);
  assert.doesNotMatch(app.innerHTML, /<strong>Maven<|开发用 JAR/);
  assert.match(app.innerHTML, /mvn -Dtest=GeneratedStructureTest test/);
  assert.match(app.innerHTML, /href="\/source.zip" download/);
  await click({stage:'0'});
  await submit();
  assert.equal(location.hash, '#scaffold');
  assert.equal(requests.length, 3);
});

for (const hash of ['#development','#mapping']) {
  test(hash + ' opens the source page without reading or editing old mappings', async t => {
    const {app, location, requests} = await openWorkbench(t, {hash,hasScope:true});
    assert.equal(location.hash, '#scaffold');
    assert.match(app.innerHTML, /data-action="generate"/);
    assert.doesNotMatch(app.innerHTML, /字段映射|interface-mapping-form|data-mapping-/);
    assert.equal(requests.length, 0);
  });
}

test('saving capabilities with Java unavailable preserves the scope for later generation', async t => {
  const {app, location, requests, submit} = await openWorkbench(t, {runtimeReady:false});
  assert.match(app.innerHTML, /data-scope-submit>保存并继续/);
  await submit();
  assert.equal(location.hash, '#scaffold');
  assert.deepEqual(requests.map(({endpoint}) => endpoint), ['/api/projects/sample/scope']);
  assert.match(app.innerHTML, /请安装 Java/);
});

test('a legacy development JAR remains available when an older project contains one', async t => {
  const generation = {status:'ready',files:[{kind:'development-jar',name:'dev.jar',url:'/dev.jar'}]};
  const {app} = await openWorkbench(t, {hash:'#scaffold',projectData:{generation,readiness:{scope:true,generation:true}}});
  assert.match(app.innerHTML, /开发用 JAR/);
  assert.match(app.innerHTML, /href="\/dev.jar" download/);
});

test('legacy delivery information renders the scanned interface without field mapping editors', async t => {
  const information = createDeliveryInformation();
  const artifact = {id:'file',kind:'adapter',name:'sample.jar',sha256:'a'.repeat(64),metadata:{interfaces:[{method:'pay'}]}};
  Object.assign(information.adapter, {name:artifact.name,sha256:artifact.sha256});
  information.interfaces = [{method:'pay',institutionApi:'Checkout'}];
  information.mapping = [{method:'pay',direction:'response',sourceField:'legacySource',targetField:'legacyTarget'}];
  const delivery = {information,files:[artifact],designSeed:['legacy']};
  const {app} = await openWorkbench(t, {hash:'#delivery',hasScope:true,projectData:{delivery}});
  assert.match(app.innerHTML, /value="Checkout"/);
  assert.match(app.innerHTML, /结果码映射/);
  assert.doesNotMatch(app.innerHTML, /字段映射|data-delivery-table="mapping"|legacySource/);
});

test('shared webhook selections retain their event rules and local notification routing', () => {
  const scope=scopeDraft({notifications:['notifyCancel','notifyRefund'],unifiedNotifications:['notifyRefund','notifyCancel'],
    unifiedEventRules:{notifyRefund:'type=refund',notifyCancel:'type=void'}});
  assert.deepEqual(selectedMethods(scope),['notifyRefund','notifyCancel']);
  assert.deepEqual(scopeDraft(scope).unifiedEventRules,scope.unifiedEventRules);
  assert.equal(scopeImpact(scope,{...scope,unifiedNotifications:[]}), 'engineering');

});

test('a dispute-only webhook can keep its event rule when the saved scope reopens', () => {
  const saved = {dispute:{supported:true}, disputeNotifications:['occurred','decision'],
    unifiedNotifications:['notifyDispute'], unifiedEventRules:{notifyDispute:'kind in [opened,decided]'}};
  const scope = scopeDraft(saved);
  assert.deepEqual(sharedWebhookMethods(scope), ['notifyDispute']);
  assert.deepEqual(selectedMethods(scope), ['notifyDispute']);
  assert.deepEqual(scope.unifiedEventRules, saved.unifiedEventRules);
  assert.deepEqual(sharedWebhookMethods({...scope, disputeNotifications:[]}), []);
  assert.deepEqual(sharedWebhookMethods({...scope, dispute:{supported:false}}), []);
});

test('English delivery renders controls, scan warnings and user-authored Chinese fields together', async context => {
  setLocale('en');
  context.after(() => setLocale('zh-CN'));
  const information = createDeliveryInformation();
  const artifact = {id:'jar',kind:'adapter',name:'机构.jar',sha256:'a'.repeat(64),
    metadata:{interfaces:[{method:'pay'}]}};
  Object.assign(information.adapter,{name:artifact.name,sha256:artifact.sha256});
  information.interfaces = [{method:'pay',implementationClass:'example.Pay',institutionApi:'交付资料',notes:'机构备注'}];
  information.resultCodes = [{method:'pay',institutionCode:'机构码',standardCode:'SUCCESS',status:'S'}];
  information.security = [{methods:['pay'],mode:'signature',placement:'X-Signature',rule:'协议条款'}];
  const keyReferences = [{id:'密钥编号',purpose:'VERIFY',environment:'sandbox',format:'PEM',status:'pending'}];
  const {app} = await openWorkbench(context,{hash:'#delivery',projectData:{
    readiness:{scope:true,declaredSdkVersions:['1.2','1.3']},delivery:{information,files:[artifact],keyReferences},
  }});
  assert.match(app.innerHTML, /Replace JAR/);
  assert.match(app.innerHTML, /multiple AIS SDK versions \(1\.2, 1\.3\)/);
  assert.match(app.innerHTML, /aria-label="Bulk import delivery information"/);
  assert.match(app.innerHTML, /Add result code mapping/);
  assert.match(app.innerHTML, /data-delivery-record-title>机构码 → SUCCESS/);
  assert.match(app.innerHTML, /value="交付资料"/);
  assert.match(app.innerHTML, />机构备注<\/textarea>/);
  assert.match(app.innerHTML, />机构\.jar<\/strong>/);
  assert.match(app.innerHTML, /value="signature" selected>Signing/);
  assert.match(app.innerHTML, /Response \/ notification signature verification/);
  const form = app.innerHTML.match(/<form id="delivery-form"[\s\S]*?<\/form>/)[0];
  const copy = form.replaceAll('机构.jar','').replaceAll('value="交付资料"','').replaceAll('机构备注','')
    .replaceAll('机构码','').replaceAll('协议条款','').replaceAll('密钥编号','');
  assert.doesNotMatch(copy, /\p{Script=Han}/u);
});

test('English review keeps imported reviewer, notes, ticket and history filenames verbatim', async context => {
  setLocale('en');
  context.after(() => setLocale('zh-CN'));
  const review = {status:'changes_requested',reviewer:'复核说明',notes:'需要补充',record:'票据-14',
    receipt:{affectedSpi:['pay']}};
  const {app} = await openWorkbench(context,{hash:'#review',projectData:{
    review,uat:{exportedAt:'2026-05-08T03:15:00Z'},reviewContext:{uatPackageSha256:'sample'},
    readiness:{scope:true,delivery:true,uat:true,totalCases:2,formalEvidenceCases:2},
    history:[{time:'2026-05-08T04:00:00Z',message:'已保存附件：复核结果.json'}, {message:'确认导入'}],
  }});
  assert.match(app.innerHTML, /Offline review receipt/);
  assert.match(app.innerHTML, /Import receipt JSON/);
  assert.match(app.innerHTML, /Antom reviewer<\/dt><dd>复核说明/);
  assert.match(app.innerHTML, /Review notes<\/dt><dd>需要补充/);
  assert.match(app.innerHTML, /ticket ID<\/dt><dd>票据-14/);
  assert.match(app.innerHTML, /Attachment saved: 复核结果\.json/);
  assert.match(app.innerHTML, /<span>确认导入<\/span>/);
  assert.match(app.innerHTML, /2 of 2 verified/);
});

test('language controls switch the current project in place without translating its display name or issuing requests', async t => {
  setLocale('zh-CN');
  t.after(() => setLocale('zh-CN'));
  const scope = scopeDraft({institutionCode:'my-channel',displayName:'字段契约',paymentType:'non-card',capabilities:['pay']});
  const {app,click,requests,location} = await openWorkbench(t,{hasScope:true,projectData:{scope}});
  const originalRoute = location.href;
  const saved = new Map();
  window.localStorage = {setItem:(key,value)=>saved.set(key,value),getItem:key=>saved.get(key)??null};
  await click({locale:'en'});
  assert.match(app.innerHTML, /data-locale="en" aria-pressed="true"/);
  assert.match(app.innerHTML, /Integration scope/);
  assert.match(app.innerHTML, /<h1>字段契约<\/h1>/); // A user-entered label may also be a catalog key.
  assert.equal(document.title, 'Channel integration workbench · Antom ACI');
  assert.equal(saved.get('antom.aci.workbench.locale'),'en');
  await click({locale:'zh-CN'});
  assert.match(app.innerHTML, /data-locale="zh-CN" aria-pressed="true"/);
  assert.equal(location.href,originalRoute);
  assert.deepEqual(requests,[]);
});
