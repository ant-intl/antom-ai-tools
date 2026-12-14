import {getLocale, setLocale, t, msg, translateError} from './i18n.mjs';
import { renderContracts } from './contracts.mjs';
import { renderBillingFormat } from './billing-format.mjs';
import { formatDeliveryActivity, formatDeliveryError } from './i18n-delivery.mjs';
import { readReviewReceipt } from './review-receipt.mjs';
import { createDeliveryInformation, deliverySdkIssue, deliveryProposalPrompt, missingInterfaceSections, planDeliverySupplement, DELIVERY_ADAPTER_FIELDS, DELIVERY_INFORMATION_FIELDS, DELIVERY_TABLES } from './delivery.mjs';
import { CHECKOUT_CLIENT_ID, CHECKOUT_METHODS, CHECKOUT_OPERATIONS, applyApmMethod, applyCardAuthentication, applyCardInstallment, applyCardPaymentMode, applyCardRegion, applyCardStorage, applyCardTransactionMode, applyCheckoutAmount, applyCheckoutCurrency, checkoutRegions, normalizeCheckoutApi, checkoutRequestIdTarget, checkoutSandboxUrl, checkoutSigningContent, splitCheckoutTestData } from './checkout-templates.mjs';
import { focusJsonEditorError, formatJsonEditor, parseJsonObject, refreshJsonEditor, renderJsonEditor } from './json-editor.mjs';

import {
  NOTIFICATIONS, SHARED_WEBHOOK_METHODS, TRANSACTIONS, VAULT_METHODS, VAULT_NOTIFICATIONS, sharedWebhookDisabledReasons,
  amountScopes, capabilityLabels, emptyScope, hasCardPayment, hasPayment, isSharedPaymentSpi, supportsCard, supportsPaymentSpi, installmentTermsError, institutionCodeError, sameScope, editableScope, outdatedBindingScope, supportsAssetBinding, scopeImpact, selectedMethods, sharedWebhookMethods, uatScopeMissing,
} from './scope-options.mjs';

const app = document.querySelector('#app');
const stages = [
  {key:'scope',name:'接入范围',readiness:'scope',summary:true,guide:'选择机构、接口能力和安全要求。'},
  {key:'scaffold',name:'源码工程',readiness:'generation',guide:'根据已选渠道能力生成源码工程，在本地实现机构协议。'},
  {key:'delivery',name:'制品交付',readiness:'delivery',guide:'选择正式 JAR，核对接口资料并导出交付物。'},
  {key:'uat',name:'UAT 验证',readiness:'uat',guide:'执行沙箱请求或登记机构通知证据，导出本次记录。'},
  {key:'review',name:'Antom 复核',readiness:'review',guide:'交付验证材料，登记 Antom 的复核结论。'},
];
const stageIndex=key=>stages.findIndex(stage=>stage.key===key);
const SCOPE_STAGE=stageIndex('scope'), SCAFFOLD_STAGE=stageIndex('scaffold');
const DELIVERY_STAGE=stageIndex('delivery'), UAT_STAGE=stageIndex('uat'), REVIEW_STAGE=stageIndex('review');
const renderScreen={scope:renderScope,scaffold:renderScaffold,delivery:renderDelivery,uat:renderUat,review:renderReview};
const stageFromHash=hash=>stageIndex(({deployment:'uat',development:'scaffold',mapping:'scaffold'})[hash.slice(1)]||hash.slice(1));
const checkoutOptionTransforms = {
  'checkout-region':applyCardRegion, 'checkout-authentication':applyCardAuthentication, 'checkout-transaction-mode':applyCardTransactionMode,
  'checkout-currency':applyCheckoutCurrency, 'checkout-installment':applyCardInstallment,
  'checkout-payment-mode':applyCardPaymentMode, 'checkout-card-storage':applyCardStorage,
};
const checkoutPaymentModes = [['regular','常规支付'],['token','Token 支付'],['merchant-stored','商户存卡支付']];
const checkoutStorageModes = [['no-store','不存卡'],['store','存卡']];
const cardBrandChoices = ['VISA','MASTERCARD','AMEX','JCB','UNIONPAY','DISCOVER','DINERS','MAESTRO'];
const currencyChoices = ['USD','EUR','GBP','CNY','HKD','JPY','SGD','AUD','CAD','MYR','THB','IDR','PHP','KRW','BRL'];
const modeLabels = {auth_capture:'Auth-Capture',sales:'Sales'};
let state = {project:null,runtime:{}};
let projectList = [];
let selectedProjectId = '';
let selectionVersion = 0;
let switchingProject = false;
const references = new Map([
  ['contracts', {title:'字段契约', icon:'book', endpoint:'/api/contracts', loading:'正在加载字段契约'}],
  ['billing', {title:'账单格式规范', icon:'document', endpoint:'/billing-format.json', loading:'正在加载账单格式规范'}],
]);
let activeView = references.has(location.hash.slice(1)) ? location.hash.slice(1) : 'workflow';
let billingSection = activeView === 'billing' ? new URL(location.href).searchParams.get('section') || '' : '';
function readContractRoute(url) {
  const get = key => url.searchParams.get(key) || '';
  return {method:get('method') || 'pay', model:get('model'), path:get('field'), section:get('section'),
    target:get('target').replaceAll('[]','[*]'), group:get('group'), query:get('q')};
}
let contractRoute = readContractRoute(new URL(location.href));
let contractExpanded = new Set();
const contractPageSize = 32;
let contractLimit = contractPageSize;

let draft = emptyScope();
let scopeDraftRevision;
let scopeConflict = false;
let institutionAccepted = false;
let coverageExpanded = false;
let activeStage = Math.max(SCOPE_STAGE, stageFromHash(location.hash));
let implementationHandoff;
let busy = false;
let errorMessage = '';
let initialLoad = true;
let polling;
let listPolling;
let listRefreshing = false;
let selectedCase = '';
let uatMode = 'case';
let selectedScenario = '';
let selectedScenarioRun = '';
let selectedScenarioStep = '';
let scenarioPreview;
let scenarioRunDetail;
let executingCaseId = '';
let requestTimeClock;
let deliveryDraft;
let deliveryDraftInitial;
let deliveryOpenSections = new Set(['interface:0']);
let deliveryPackageIssues = [];
let deliveryOpenRecords = new Set();
let deliveryOverviewOpen = false;
let scopeTexts = {};
let reviewDraft;
let confirmationResolver;
let modalReturnFocus;
const caseRequestDrafts = new Map();
const scenarioBodyDrafts = new Map();
const projectDrafts = new Map();
const autoRequestIdProjects = new Set();

const paths = {
  arrow:'M5 12h14m-5-5 5 5-5 5',chevron:'m9 5 7 7-7 7',check:'m5 12 4 4L19 6',close:'m6 6 12 12M6 18 18 6',
  back:'M19 12H5m5-5-5 5 5 5',
  grid:'M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z',
  sliders:'M4 6h9m4 0h3M4 12h3m4 0h9M4 18h11m4 0h1M13 3v6M7 9v6m8 0v6',
  package:'m12 3 9 5-9 5-9-5 9-5Zm-9 5v9l9 5 9-5V8m-9 5v9M7.5 5.5l9 5',
  folder:'M3 7V5a1 1 0 0 1 1-1h5l2 3h9a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7Z',
  cloud:'M7 18H6a4 4 0 0 1-.8-7.9A7 7 0 0 1 19 8.5a4.7 4.7 0 0 1-.5 9.5H17M12 21V11m-4 4 4-4 4 4',
  checklist:'M9 5h12M9 12h12M9 19h12M3 5l1 1 2-3M3 12l1 1 2-3M3 19l1 1 2-3',
  shield:'m12 3 8 3v6c0 4-4 7-8 9-4-2-8-5-8-9V6l8-3Zm-4 9 3 3 5-6',
  download:'M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4',upload:'M12 16V4m-4 4 4-4 4 4M4 17v4h16v-4',
  document:'M14 3H5v18h14V8l-5-5Zm0 0v5h5M8 12h8M8 16h6',code:'m8 6-6 6 6 6m8-12 6 6-6 6m-3-15-2 18',
  card:'M3 5h18v14H3zM3 9h18M6 15h4',wallet:'M19 8V5H4v15h17V8H4m12 4h5v5h-5z',
  bolt:'m13 2-9 12h7l-1 8 10-13h-7l1-7Z',repeat:'m17 2 4 4-4 4M3 10V6h18M7 22l-4-4 4-4m14 0v4H3',
  circle:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z',info:'M12 16v-5m0-4h.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z',
  clock:'M12 7v5l3 2m-3 7a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z',copy:'M8 8h13v13H8zM16 8V3H3v13h5',
  search:'m21 21-6-6m2-6a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z',key:'M15 9a5 5 0 1 1-2-4m1 3 7-6m-3 2 3 3m-5-1 3 3',
  plus:'M12 5v14M5 12h14',trash:'M3 6h18M8 6V3h8v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
  book:'M12 6c-3-3-6-3-10-2v15c4-1 7-1 10 2m0-15c3-3 6-3 10-2v15c-4-1-7-1-10 2V6Z',
  external:'M14 4h6v6m0-6-9 9M10 5H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-5',
  monitor:'M4 4h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Zm8 13v3m-4 0h8',
  terminal:'m4 6 5 6-5 6m9 0h7',link:'m9 15 6-6m-7 3-2 2a4 4 0 0 0 6 6l2-2m2-6 2-2a4 4 0 0 0-6-6l-2 2',
  lock:'M5 10h14v11H5zM8 10V6a4 4 0 0 1 8 0v4m-4 5v2',refresh:'M20 7v5h-5m-11 5v-5h5m-5 0a8 8 0 0 1 13-7l3 3m0 4a8 8 0 0 1-13 7l-3-3',
  globe:'M21 12H3m9 9c5-5 5-13 0-18-5 5-5 13 0 18Zm0 0a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z',
};
function icon(name,cls='') {return `<svg ${cls?`class="${cls}"`:''} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]||paths.document}"/></svg>`;}
function esc(value=''){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function niceDate(value){if(!value)return '—';const d=new Date(value);return Number.isNaN(d.getTime())?'—':new Intl.DateTimeFormat(getLocale(),{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(d);}
function formatSize(value){if(!value)return '—';return value>1024*1024?`${(value/1024/1024).toFixed(1)} MB`:`${Math.max(1,Math.round(value/1024))} KB`;}
function project(){return state.project||{};}
function files(){return project().delivery?.files||[];}
function cases(){return project().uat?.cases||[];}
function hasHttpResponse(item){const status=item?.execution?.statusCode;return Number.isInteger(status)&&status>=100&&status<=599;}
function hasAdapterRecord(){return project().delivery?.information?Boolean(project().delivery.information.adapter?.sha256):files().some(file=>file.kind==='adapter');}
function needsSecurity(){return !!(project().scope?.securityFeatures?.signature||project().scope?.securityFeatures?.encryption);}
function scopeSaved(){return project().readiness?.scope??(!!project().scope?.institutionCode&&!!project().scope?.paymentType);}
function uatReady(){return project().readiness?.uatReady===true;}
function uatRecordable(){return project().readiness?.uatRecordable??uatReady();}
function formError(message){errorMessage=message;const target=document.querySelector('[data-form-error]');if(target){target.innerHTML=esc(translateError(message));target.scrollIntoView({behavior:'smooth',block:'nearest'});}else toast(message,true);}

function clearFieldError(form) {
  const control = form?.querySelector('[data-field-validation]');
  if (!control) return;
  const error = form.querySelector('[data-form-error]');
  const descriptions = (control.getAttribute('aria-describedby') || '').split(/\s+/).filter(id => id && id !== error.id);
  if (descriptions.length) control.setAttribute('aria-describedby', descriptions.join(' '));
  else control.removeAttribute('aria-describedby');
  control.removeAttribute('aria-invalid');
  delete control.dataset.fieldValidation;
  error.textContent = '';
  error.classList.remove('field-error');
  errorMessage = '';
}

function showFieldError(form, name, message) {
  clearFieldError(form);
  const control = form.querySelector(`[name="${CSS.escape(name)}"]:not(:disabled)`);
  const error = form.querySelector('[data-form-error]');
  if (!control || !error) { formError(message); return; }
  for (let collapsed = control.closest('details:not([open])'); collapsed; collapsed = collapsed.parentElement.closest('details:not([open])')) {
    collapsed.open = true;
  }
  const region = control.closest('.compact-choice-group, .security-choices, .option-grid, .field');
  if (region) region.after(error);
  error.id = `${form.id}-validation`;
  error.classList.add('field-error');
  control.dataset.fieldValidation = '';
  control.setAttribute('aria-invalid', 'true');
  const descriptions = control.getAttribute('aria-describedby');
  control.setAttribute('aria-describedby', descriptions ? `${descriptions} ${error.id}` : error.id);
  errorMessage = message;
  error.textContent = translateError(message);
  control.focus({ preventScroll: true });
  const bounds = (region || control).getBoundingClientRect();
  const top = app.querySelector('.global-header').getBoundingClientRect().bottom;
  if (bounds.top < top || error.getBoundingClientRect().bottom > window.innerHeight) {
    (region || control).scrollIntoView({ block: 'center' });
  }
}

function toast(message,isError=false){const region=document.querySelector('#toast-region');const el=document.createElement('div');el.className=`toast${isError?' error':''}`;el.innerHTML=icon(isError?'info':'check')+`<span>${esc(isError?translateError(message):t(message))}</span>`;region.append(el);setTimeout(()=>el.remove(),5000);}
let editingUatRange=false;
function setStage(index,historyMode='pushState'){
  editingUatRange=false;
  closeWorkItemDialog();
  captureDraft();
  activeView='workflow';
  activeStage=Math.max(0,Math.min(stages.length-1,index));
  errorMessage='';
  updateLocation(historyMode);
  render();
  document.getElementById('work-item-title')?.focus({preventScroll:true});
  window.scrollTo({top:0,behavior:'instant'});
}
function applyState(value,{resetScope=false,reloadScopeOnly=false}={}){
  if(!value?.project)throw new Error('工作台返回了无效的项目数据');
  const previous=project();
  const incoming=value.project;
  const changedEnvironment=!initialLoad&&(
    previous.readiness?.uatEvidenceRevision!==incoming.readiness?.uatEvidenceRevision
    ||previous.uatEnvironment?.revision!==incoming.uatEnvironment?.revision
    ||previous.readiness?.uatReady!==incoming.readiness?.uatReady);
  const scopeReplaced = !initialLoad && JSON.stringify(previous.scope) !== JSON.stringify(incoming.scope);
  const reloadScope = initialLoad || resetScope || reloadScopeOnly || (scopeReplaced && sameScope(draft, previous.scope));
  if (reloadScope || (!scopeReplaced && scopeDraftRevision === (previous.scopeVersion??previous.revision))) scopeDraftRevision = incoming.scopeVersion??incoming.revision;
  state=value;
  updateProjectSummary();
  if(changedEnvironment||JSON.stringify(previous.review)!==JSON.stringify(incoming.review)
    || (reviewDraft?.receipt && reviewDraft.receipt.uatPackageSha256!==incoming.uat?.exportSha256))reviewDraft=undefined;
  if(reloadScope){
    scopeConflict=false;
    draft=editableScope(incoming.scope);
    scopeTexts={};
    institutionAccepted=!!draft.institutionCode;
    draft.vaulting.supported ??= false;
    draft.dispute.supported ??= false;
    initialLoad=false;
  }
  if(incoming.generation?.status==='running'||incoming.delivery?.status==='submitted')schedulePoll();
  else if(polling){clearTimeout(polling);polling=null;}
}
function projectUrl(route,id=selectedProjectId){if(!id)throw new Error('请选择渠道集成流程');return `/api/projects/${encodeURIComponent(id)}${route.replace(/^\/api/,'')}`;}
async function requestApi(route, body, options={}) {
  const response = await fetch(route, {
    method:body===undefined?'GET':'POST', headers:body===undefined?{}:{'Content-Type':'application/json'},
    body:body===undefined?undefined:JSON.stringify(body), ...options,
  });
  const data = await response.json();
  if (!response.ok) {
    const message = [data.error, ...(Array.isArray(data.details)?data.details:[])].filter(Boolean).join('；');
    const error = new Error(message || '操作失败，请重试');
    error.status = response.status;
    throw error;
  }
  return data;
}
async function api(route,body,options={}){return requestApi(projectUrl(route),body,options);}
function updateLocation(mode='replaceState') {
  const url=new URL(location.href);
  if(selectedProjectId) url.searchParams.set('project',selectedProjectId);
  const {method,model,path:field,section,target,group,query:q} = contractRoute;
  const contractParams = activeView==='contracts' ? {method,model,field,section,target,group,q} : {section:activeView==='billing' && billingSection};
  for(const key of ['method','model','field','section','target','group','q']) {
    if(contractParams[key]) url.searchParams.set(key,contractParams[key]); else url.searchParams.delete(key);
  }
  url.hash=references.has(activeView)?activeView:stages[activeStage].key;
  if (url.href!==location.href) history[mode](null,'',url);
}

function projectName(item){return item.displayName||item.institutionCode||msg('新渠道集成 {0}',String(item.id).slice(0,6));}
function projectStatus(item){if(item.reviewStatus==='approved')return '已完成';if(item.reviewStatus==='changes_requested')return '复核待补充';if(item.deliveryStatus==='submitted')return item.uatRecordable||item.uatReady?`UAT ${item.executedCases||0}/${item.totalCases||0}`:'UAT 准备中';if(item.generationStatus==='running')return '正在生成';if(item.generationStatus==='ready')return '制品交付';if(item.scopeReady)return '源码工程';return item.institutionCode?'接入范围':'待配置';}
function updateProjectSummary(){if(!state.project)return;const p=project(),index=projectList.findIndex(item=>item.id===p.id);const reviewStatus=p.review.status==='approved'&&!p.readiness?.review?'pending':p.review.status;const item={...(projectList[index]||{}),id:p.id,institutionCode:p.scope.institutionCode,displayName:p.scope.displayName,revision:p.revision,scopeReady:p.readiness?.scope,generationStatus:p.generation.status,deliveryStatus:p.delivery.status,uatReady:p.readiness?.uatReady,uatRecordable:p.readiness?.uatRecordable,totalCases:p.readiness?.totalCases,executedCases:p.readiness?.executedCases,reviewStatus};if(index>=0)projectList[index]=item;else projectList.push(item);}
function deliveryBaseline(value){return JSON.stringify({merchantMapping:value?.merchantMapping||'',notes:value?.notes||'',keyReferences:value?.keyReferences||[],information:value?.information||null});}
function saveProjectDraft(){
  if(!selectedProjectId||!state.project||project().id!==selectedProjectId)return;
  captureDraft();
  projectDrafts.set(selectedProjectId,structuredClone({
    draft,scopeDraftRevision,institutionAccepted,coverageExpanded,scopeTexts,scopeEdited:!sameScope(draft,project().scope),deliveryDraft,deliveryDraftInitial,deliveryOpenSections,deliveryOpenRecords,deliveryOverviewOpen,reviewDraft,caseRequestDrafts,scenarioBodyDrafts,
    selectedCase,uatMode,selectedScenario,selectedScenarioRun,selectedScenarioStep,stage:activeStage,
    scopeRevision:project().revision,environmentRevision:project().readiness?.uatEvidenceRevision,
    deliveryBaseline:deliveryBaseline(project().delivery),reviewBaseline:JSON.stringify(project().review),
  }));
}
function restoreProjectDraft(id){
  const cached=projectDrafts.get(id);
  if(!cached||cached.scopeRevision!==project().revision)return;
  const sameScopeVersion=cached.scopeDraftRevision===(project().scopeVersion??project().revision);
  if(sameScopeVersion||cached.scopeEdited){
    draft=structuredClone(cached.draft);scopeDraftRevision=cached.scopeDraftRevision;institutionAccepted=cached.institutionAccepted;
    coverageExpanded=!!cached.coverageExpanded;scopeTexts=structuredClone(cached.scopeTexts);
    scopeConflict=!sameScopeVersion;
  }
  const editedDelivery=cached.deliveryDraft&&deliveryBaseline(cached.deliveryDraft)!==cached.deliveryDraftInitial;
  if(editedDelivery||cached.deliveryBaseline===deliveryBaseline(project().delivery)){
    deliveryDraft=structuredClone(cached.deliveryDraft);deliveryDraftInitial=cached.deliveryDraftInitial;
    if(editedDelivery&&deliveryDraft.fingerprint!==state.deliveryFingerprint)deliveryDraft.conflict=true;
  }
  deliveryOpenSections=new Set(cached.deliveryOpenSections||['interface:0']);
  deliveryOpenRecords=new Set(cached.deliveryOpenRecords||[]);
  deliveryOverviewOpen=cached.deliveryOverviewOpen||false;
  selectedCase=cached.selectedCase;
  uatMode=cached.uatMode;selectedScenario=cached.selectedScenario;selectedScenarioRun=cached.selectedScenarioRun;selectedScenarioStep=cached.selectedScenarioStep;
  for(const [key,value] of cached.caseRequestDrafts)caseRequestDrafts.set(key,structuredClone(value));
  for(const [key,value] of cached.scenarioBodyDrafts)scenarioBodyDrafts.set(key,structuredClone(value));
  if(cached.environmentRevision===project().readiness?.uatEvidenceRevision){
    if(cached.reviewBaseline===JSON.stringify(project().review))reviewDraft=structuredClone(cached.reviewDraft);
  }
}
function resetProjectDrafts(){editingUatRange=false;if(polling){clearTimeout(polling);polling=null;}draft=emptyScope();institutionAccepted=false;coverageExpanded=false;initialLoad=true;deliveryDraft=undefined;deliveryDraftInitial=undefined;deliveryOpenSections=new Set(['interface:0']);deliveryPackageIssues=[];deliveryOpenRecords=new Set();deliveryOverviewOpen=false;reviewDraft=undefined;scopeTexts={};caseRequestDrafts.clear();scenarioBodyDrafts.clear();scenarioPreview=undefined;scenarioRunDetail=undefined;selectedCase='';uatMode='case';selectedScenario='';selectedScenarioRun='';selectedScenarioStep='';errorMessage='';}
async function switchProject(id,{stage,preserveView=false,historyMode='pushState'}={}){if(busy||!projectList.some(item=>item.id===id))return;closeWorkItemDialog();saveProjectDraft();const previousId=selectedProjectId,previousState=state,previousStage=activeStage,previousView=activeView;const version=++selectionVersion;busy=true;switchingProject=true;resetProjectDrafts();selectedProjectId=id;activeStage=stage??projectDrafts.get(id)?.stage??0;if(!preserveView)activeView='workflow';render();try{const result=await requestApi(projectUrl('/api/state',id));if(version!==selectionVersion)return;applyState(result,{resetScope:true});restoreProjectDraft(id);updateLocation(historyMode);return true;}catch(error){if(version===selectionVersion){selectedProjectId=previousId;activeStage=previousStage;activeView=previousView;applyState(previousState,{resetScope:true});restoreProjectDraft(previousId);updateLocation();toast(error.message,true);}}finally{if(version===selectionVersion){busy=false;switchingProject=false;render();}}}

async function newProject(){if(busy)return;captureDraft();busy=true;render();try{const result=await requestApi('/api/projects',{});projectList=result.projects;busy=false;if(await switchProject(result.projectId))toast('已新建渠道集成流程');}catch(error){busy=false;toast(error.message,true);render();}}
async function loadReference(key) {
  const ref = references.get(key);
  if (ref.data) return;
  if (!ref.request) {
    ref.error = '';
    ref.request = requestApi(ref.endpoint)
      .then(data => { ref.data = data; })
      .catch(error => { ref.error = error.message; })
      .finally(() => { ref.request = undefined; if (activeView === key) render(); });
  }
  return ref.request;
}
async function showReference(key,historyMode='pushState'){
  const entering=activeView!==key;
  closeWorkItemDialog();
  if(activeView === 'workflow') captureDraft();
  activeView=key;
  updateLocation(historyMode);
  render();
  if(entering)window.scrollTo({top:0,behavior:'instant'});
  await loadReference(key);
  if(activeView !== key) return;
  if(key === 'contracts') {
    revealContractNavigation();
    if (contractRoute.query) { app.querySelector('[data-contract-search]')?.focus({preventScroll:true}); return; }
    if (contractRoute.target || !entering) { focusContractContent(); return; }
  }
  app.querySelector('#main-content')?.focus({preventScroll:true});
}

function openContract({method=contractRoute.method,model='',path='',section='',target='',group=''}={}) {
  contractRoute = {method,model,path,section,target:target.replaceAll('[]','[*]'),group,query:''};
  contractExpanded = new Set();
  contractLimit = contractPageSize;
  updateLocation('pushState');
  render();
  revealContractNavigation();
  focusContractContent();
}

function revealContractNavigation() {
  const item = app.querySelector('.contract-nav [aria-current="page"]');
  const nav = item?.closest('.contract-nav');
  if (!nav) return;
  item.closest('details').open = true;
  const row = item.getBoundingClientRect(), bounds = nav.getBoundingClientRect();
  if (row.top < bounds.top) nav.scrollTop += row.top - bounds.top;
  else if (row.bottom > bounds.bottom) nav.scrollTop += row.bottom - bounds.bottom;
}

function focusContractContent(){
  const content=app.querySelector('.contract-main');
  if(!content)return;
  let row;
  if (contractRoute.target) {
    const group = contractRoute.group && content.querySelector(`[data-contract-code-group="${CSS.escape(contractRoute.group)}"]`);
    const candidates = (group || content).querySelectorAll('[data-contract-target-row]');
    row = [...candidates].find(el => !el.closest('[hidden]') &&
      (el.dataset.contractTargetRow === contractRoute.target || el.dataset.contractTargetRow + '[*]' === contractRoute.target));
  }
  const focus = row || content.querySelector('h2') || content;
  focus.tabIndex = -1;
  focus.focus({preventScroll:true});
  const bounds=focus.getBoundingClientRect();
  let top = app.querySelector('.global-header').getBoundingClientRect().bottom;
  for (const bar of app.querySelectorAll('.contract-toolbar, .contract-sections')) {
    const style = getComputedStyle(bar);
    const stickyTop = parseFloat(style.top);
    const rect = bar.getBoundingClientRect();
    if (style.position === 'sticky' && rect.height && rect.top <= stickyTop + 1) top = Math.max(top, rect.bottom);
  }
  if(bounds.top < top || bounds.bottom > window.innerHeight) focus.scrollIntoView({block:row?'center':'start'});
}

function searchContracts(value) {
  if (value === contractRoute.query) return;
  const start = !contractRoute.query;
  contractRoute.query = value;
  contractLimit = contractPageSize;
  updateLocation(start && value ? 'pushState' : 'replaceState');
  render();
  if (!value) revealContractNavigation();
}

function contractControl(button) {
  const {contractModel:model,contractMethod:method,contractBack:back,contractPath:path,
    contractSection:section,contractTarget:target,contractGroup:group} = button.dataset;
  if (model) {
    const side = section || (button.closest('.contract-article') ? contractRoute.section : '');
    openContract({model,method,path,section:side,target});
    return true;
  }
  if (method || back || section) {
    openContract({method:method || back,section:section || 'request',target,group});
    if (section && !method && !back) app.querySelector('.contract-sections [aria-pressed="true"]')?.focus({preventScroll:true});
    return true;
  }
  if (button.matches('[data-contract-expand]')) {
    const panel = button.closest('[data-contract-panel]') || button.closest('.contract-main');
    const key = button.dataset.contractExpand;
    const open = button.getAttribute('aria-expanded') === 'true';
    contractExpanded = new Set([...panel.querySelectorAll('[data-contract-expand][aria-expanded="true"]')].map(node => node.dataset.contractExpand));
    if (open) {
      contractExpanded.delete(key);
      for (const child of contractExpanded) if (child.startsWith(key+'.')) contractExpanded.delete(child);
      if (contractRoute.target.startsWith(key+'.')) {
        contractRoute.target = '';
        updateLocation();
      }
    } else contractExpanded.add(key);
    render();
    app.querySelector(`.contract-main [data-contract-expand="${CSS.escape(key)}"]:not([hidden] *)`)?.focus({preventScroll:true});
    return true;
  }
  if (button.matches('[data-contract-clear]')) {
    searchContracts('');
    app.querySelector('[data-contract-search]')?.focus({preventScroll:true});
    return true;
  }
  if (button.matches('[data-contract-more]')) {
    const previous = contractLimit;
    contractLimit += contractPageSize;
    render();
    app.querySelectorAll('[data-contract-result]')[previous]?.focus();
    return true;
  }
  return false;
}

async function operation(fn,{message,resetScope=false,reloadScopeOnly=false,onError}={}){if(busy)return;const version=selectionVersion;captureDraft();busy=true;errorMessage='';render();try{const result=await fn();if(version!==selectionVersion)return;if(result?.project)applyState(result,{resetScope,reloadScopeOnly});if(message)toast(message);return result;}catch(error){if(version===selectionVersion){onError?.(error);formError(error.message);}}finally{if(version===selectionVersion){busy=false;render();}}}
function schedulePoll(){
  if(polling||!state.project)return;
  if(activeStage!==DELIVERY_STAGE&&project().generation?.status!=='running'&&project().delivery?.status!=='submitted')return;
  const id=selectedProjectId,version=selectionVersion;
  polling=setTimeout(async()=>{
    polling=null;
    if(version!==selectionVersion||id!==selectedProjectId)return;
    if(busy){schedulePoll();return;}
    try{
      const beforeRequest=state;
      const result=await requestApi(projectUrl('/api/state',id));
      if(version!==selectionVersion||id!==selectedProjectId)return;
      if(busy||state!==beforeRequest||JSON.stringify(result)===JSON.stringify(state)){schedulePoll();return;}
      captureDraft();
      const previous=project().generation?.status,wasReady=uatReady();
      const changedDelivery=deliveryBaseline(result.project.delivery)!==deliveryBaseline(project().delivery);
      if(changedDelivery&&deliveryDraftChanged()){
        deliveryDraft.conflict=true;
        document.querySelector('[data-delivery-conflict]')?.removeAttribute('hidden');
        schedulePoll();return;
      }
      applyState(result);
      if(changedDelivery){deliveryDraft=undefined;deliveryDraftInitial=undefined;deliveryPackageIssues=[];}
      if(previous==='running'&&project().generation?.status==='ready')toast('开发工程已生成，可以下载到本地');
      if(!wasReady&&uatReady())toast('UAT 环境已就绪，可以开始验证');
      render({preserveCredentials:true});
    }catch(error){
      if(version===selectionVersion){toast(error.message,true);schedulePoll();}
    }
  },3000);
}

function projectNavItems() {
  return projectList.map(item => {
    const active = item.id === selectedProjectId && activeView === 'workflow';
    const name = projectName(item);
    const code = item.institutionCode && item.institutionCode !== name ? item.institutionCode + ' · ' : '';
    return `<button type="button" data-project-id="${esc(item.id)}" class="project-nav-item ${active?'active':''}"
      ${busy?'disabled':''} ${active?'aria-current="page"':''}>${icon('folder')}<span class="project-nav-main">
      <strong title="${esc(name)}">${esc(name)}</strong><small>${esc(code+t(projectStatus(item)))}</small></span>
      ${item.reviewStatus==='approved'?icon('check'):''}</button>`;
  }).join('');
}
function projectOptions() {
  return projectList.map(item=>`<option value="${esc(item.id)}" ${item.id===selectedProjectId?'selected':''}>${esc(projectName(item))}</option>`).join('');
}
function startProjectListPoll(){
  if(listPolling)return;
  listPolling=setInterval(async()=>{
    if(busy||listRefreshing||!state.project)return;
    const version=selectionVersion;
    listRefreshing=true;
    try {
      const result=await requestApi('/api/projects');
      if(busy||version!==selectionVersion)return;
      const before=JSON.stringify(projectList);
      projectList=result.projects;
      if(before===JSON.stringify(projectList))return;
      const focusedId=app.querySelector('[data-project-id]:focus')?.dataset.projectId;
      app.querySelector('.project-nav').innerHTML=projectNavItems();
      app.querySelector('#project-switcher').innerHTML=projectOptions();
      app.querySelector('[data-project-count]').textContent=projectList.length;
      if(focusedId) app.querySelector(`[data-project-id="${CSS.escape(focusedId)}"]`)?.focus({preventScroll:true});
    } catch { /* Retain the last list until the next poll. */ }
    finally {listRefreshing=false;}
  },6000);
}
function input(id,label,value='',options={}){
  const description=options.hint?` aria-describedby="${id}-hint"`:'';
  return `<div class="field ${options.className||''}"><label for="${id}">${t(label)}${options.required?'<span class="required-star" aria-hidden="true">*</span>':''}</label><input id="${id}" name="${id}" type="${options.type||'text'}" value="${esc(value)}" ${options.required?'required':''} ${options.maxLength?`maxlength="${options.maxLength}"`:''} ${options.placeholder?`placeholder="${esc(t(options.placeholder))}"`:''} ${options.disabled?'disabled':''} autocomplete="off"${description} ${options.attrs||''}>${options.hint?`<small class="field-hint" id="${id}-hint">${t(options.hint)}</small>`:''}</div>`;
}
function textarea(id,label,value='',options={}){
  const description=options.hint?` aria-describedby="${id}-hint"`:'';
  return `<div class="field ${options.className||''}"><label for="${id}">${t(label)}${options.required?'<span class="required-star" aria-hidden="true">*</span>':''}</label><textarea id="${id}" name="${id}" rows="${options.rows||3}" ${options.placeholder?`placeholder="${esc(t(options.placeholder))}"`:''} ${options.required?'aria-required="true"':''} ${options.disabled?'disabled':''} ${options.code?'spellcheck="false" autocapitalize="off"':''}${description} ${options.attrs||''}>${esc(value)}</textarea>${options.hint?`<small class="field-hint" id="${id}-hint">${t(options.hint)}</small>`:''}</div>`;
}
function statusTag(text,color=''){return `<span class="tag ${color}">${esc(t(text))}</span>`;}
function notice(text,type=''){return `<div class="notice ${type}">${icon(type==='success'?'check':'info')}<p>${t(text)}</p></div>`;}
function emptyState(title,description='',button=''){return `<div class="empty-state">${icon('folder')}<h3>${t(title)}</h3>${description?`<p>${t(description)}</p>`:''}${button}</div>`;}
function errorBox(){return `<div class="inline-error" data-form-error role="alert">${esc(translateError(errorMessage))}</div>`;}
function cardHeading(title,{actions=''}={}){
  return `<header class="card-heading"><h2 id="work-item-title" tabindex="-1">${esc(t(title))}</h2>${actions}</header>`;
}
function footer(primary='',secondary='',note=''){return `<div class="form-footer">${note?`<span class="footer-copy">${t(note)}</span>`:''}<div class="footer-actions">${secondary}${primary}</div></div>`;}
function btn(label,action,iconName='',extra='',style='primary'){
  const glyph=iconName?icon(iconName):'';
  const copy=t(label);
  const content=iconName==='arrow'?copy+glyph:glyph+copy;
  return `<button type="button" class="btn btn-${style}" data-action="${action}" ${busy?'disabled':''} ${extra}>${content}</button>`;
}

function renderUatRange() {
  const scope=project().scope;
  if(!scopeSaved()||!scope.capabilities.length)return '';
  const missing=uatScopeMissing(scope);
  const tasks=project().uat?.currencyTasks||[];
  const details=tasks.map(task=>`${esc([t(CHECKOUT_OPERATIONS[task.method]?.label||task.method),checkoutFamilyLabel(task),task.currency].filter(Boolean).join(' · '))} · ${t(task.executionId?'已记录':'待执行')}`).join('　');
  return `<div class="uat-range"><div class="uat-range-summary"><strong>${t('验证范围')}</strong>
    <span>${missing.length?esc(msg('待补充 {0}',missing.map(t).join(getLocale()==='en'?', ':'、'))):esc(scope.currencies.join(' / '))}</span>
    ${btn('编辑范围','edit-uat-scope','','','ghost btn-small')}</div>${details?`<p>${t('币种补验')} · ${details}</p>`:''}</div>`;
}

function languageControl() {
  return `<div class="language-switch" role="group" aria-label="${t('界面语言')}">${[['zh-CN','中文'],['en','English']].map(([code,label]) =>
    `<button type="button" lang="${code}" data-locale="${code}" aria-pressed="${getLocale()===code}">${label}</button>`).join('')}</div>`;
}
function localizeDocument() {
  if(document.documentElement)document.documentElement.lang=getLocale();
  document.title=t('渠道集成工作台 · Antom ACI');
  const description=document.querySelector('meta[name="description"]');
  if(description)description.content=t('Antom 渠道集成本地工作台');
  const skip=document.querySelector('.skip-link');
  if(skip)skip.textContent=t('跳到主要内容');
  const loading=app.querySelector('.boot-screen p');
  if(loading)loading.textContent=t('正在打开工作台…');
}
function changeLanguage(code) {
  if(code===getLocale())return;
  if(activeView==='workflow')captureDraft();
  if(!setLocale(code))return;
  localizeDocument();
  if(state.project)render({preserveCredentials:true});
  else { void boot(); return; }
  app.querySelector(`[data-locale="${getLocale()}"]`)?.focus({preventScroll:true});
}

function renderWorkflow() {
  const readiness = project().readiness || {};
  const stage = stages[activeStage];
  const completed = stages.map(item => Boolean(readiness[item.readiness || item.key]
    && (item.key !== 'uat' || project().uat?.exportedAt)));
  const showSummary = stage.summary && institutionAccepted;
  const steps = stages.map((item, index) => {
    const current = stage === item;
    return `<li><button type="button" class="flow-step ${current?'active ':''}${completed[index]?'done':''}" data-stage="${index}"
      ${busy?'disabled':''} ${current?'aria-current="step"':''}><span class="step-circle" aria-hidden="true">${completed[index]?icon('check'):index+1}</span>
      <span class="step-name">${t(item.name)}</span>${completed[index]?`<span class="visually-hidden">${t('已完成')}</span>`:''}</button></li>`;
  }).join('');
  return `<section class="flow-panel" aria-label="${t('接入进度')}"><nav class="flow-track" aria-label="${t('接入阶段')}"><ol>${steps}</ol></nav>
    <span class="flow-count">${msg('{0} / {1} 已完成',completed.filter(Boolean).length,stages.length)}</span></section>
    <div class="workspace-grid ${showSummary?'':'wide'}"><section class="content-card" aria-labelledby="work-item-title">${renderScreen[stage.key]()}</section>
    ${showSummary?renderSummary():''}</div>`;
}

function render({preserveCredentials=false}={}){
  if(!state.project)return;
  const previousFocus=document.activeElement;
  const focusId=previousFocus?.id;
  const focusName=previousFocus?.name;
  const focusValue=focusId?undefined:previousFocus?.value;
  const selectionStart=previousFocus?.selectionStart,selectionEnd=previousFocus?.selectionEnd;
  const contractNav = app.querySelector('.contract-nav');
  const contractNavScroll = contractNav?.scrollTop;
  const openGroups = contractNav && new Set([...contractNav.querySelectorAll('[data-contract-service][open]')].map(el => el.dataset.contractService));
  const caseListScroll=app.querySelector('.case-list')?.scrollTop;
  const previousEditor=preserveCredentials&&app.querySelector('[data-checkout-editor-scope]');
  const editorScroll=previousEditor&&[previousEditor.scrollTop,previousEditor.scrollLeft];
  const previousSigning=preserveCredentials&&app.querySelector('[data-signing-scope]');
  const scope = project().scope || {};
  const title = scope.displayName || scope.institutionCode || t('新渠道集成');
  const ref = references.get(activeView);
  let content;
  if (switchingProject) content = `<div class="contracts-loading"><span class="spinner"></span><p>${t('正在打开渠道集成流程')}</p></div>`;
  else if (!ref) content = renderWorkflow();
  else if (ref.error) content = `<div class="notice warning"><p>${esc(translateError(ref.error))}</p></div>${btn('重新加载','reload-reference','refresh','','secondary')}`;
  else if (!ref.data) content = `<div class="contracts-loading"><span class="spinner"></span><p>${t(ref.loading)}</p></div>`;
  else if (activeView === 'billing') content = renderBillingFormat(ref.data, billingSection);
  else content = renderContracts(ref.data,{...contractRoute,expanded:contractExpanded,limit:contractLimit,openGroups});
  app.innerHTML=`
    <header class="global-header">
      <a class="brand" href="#scope" aria-label="${t('Antom 渠道集成')}"><img class="brand-logo" src="/brand/antom-logo.svg" alt="Antom" width="119" height="26"><span class="product-name">${t('渠道集成')}</span></a>
      <nav class="header-links" aria-label="${t('帮助与文档')}"><a href="https://docs.antom.com/" target="_blank" rel="noreferrer">${t('文档中心')}${icon('external')}</a><button type="button" data-action="guide">${t('使用说明')}</button>${languageControl()}</nav>
    </header>
    <aside class="sidebar" aria-label="${t('工作台导航')}">
      <div class="sidebar-body"><div class="project-nav-heading"><h2>${t('渠道集成流程')} <span data-project-count>${projectList.length}</span></h2>
        <button type="button" class="new-project-button" data-action="new-project" aria-label="${t('新建流程')}" ${busy?'disabled':''}>${icon('plus')}${t('新建')}</button></div>
        <nav class="side-nav project-nav" aria-label="${t('渠道集成流程')}">${projectNavItems()}</nav>
        <div class="reference-nav"><p class="nav-label">${t('集成文档')}</p><nav class="side-nav" aria-label="${t('集成文档')}">${[...references].map(([key,item]) => `<button type="button" data-action="${key}" class="${key===activeView?'active':''}" ${busy?'disabled':''} ${key===activeView?'aria-current="page"':''}>${icon(item.icon)}<span>${t(item.title)}</span></button>`).join('')}</nav></div>
      </div><div class="sidebar-context">${icon('monitor')}${t('本地工作空间')}</div>
    </aside>
    <div class="app-shell">
      <div class="mobile-workspace-nav"><label class="visually-hidden" for="project-switcher">${t('渠道集成流程')}</label><select id="project-switcher" ${busy?'disabled':''}>${projectOptions()}</select><button type="button" class="btn btn-secondary btn-small" data-action="new-project" ${busy?'disabled':''}>${icon('plus')}${t('新建')}</button>${[...references].filter(([key])=>key!==activeView).map(([key,item])=>btn(item.title,key,item.icon,'','secondary')).join('')}</div>
      <main class="main ${ref?'contracts-page':''}" id="main-content" tabindex="-1">
        <div class="page-intro"><div><h1>${esc(ref?t(ref.title):title)}</h1></div><div class="intro-actions">${ref?btn('返回当前流程','return-workflow','back','','secondary'):btn('导出项目','export-project','download','','secondary')}</div></div>
        ${content}
      </main>
    </div>`;
  if (contractNavScroll) {
    const nextNav = app.querySelector('.contract-nav');
    if (nextNav) nextNav.scrollTop = contractNavScroll;
  }
  if(activeView==='workflow'&&activeStage===DELIVERY_STAGE)schedulePoll();
  if(caseListScroll&&app.querySelector('.case-list'))app.querySelector('.case-list').scrollTop=caseListScroll;
  const editor=app.querySelector('[data-checkout-editor-scope]');
  const keepEditor=editor&&previousEditor&&editor.dataset.checkoutEditorScope===previousEditor.dataset.checkoutEditorScope;
  if(keepEditor){
    editor.value=previousEditor.value;
    syncCheckoutBodyInputs(editor);
  }
  if(previousSigning)retainSigningCredentials(previousSigning,app.querySelector('[data-signing-scope]'));
  refreshCheckoutRequestClock();
  if(focusId||focusName){const next=focusId?document.getElementById(focusId):document.querySelector(`[name="${CSS.escape(focusName)}"][value="${CSS.escape(focusValue||'')}"]`);if(next&&!next.disabled&&next.type!=='file'){next.focus({preventScroll:true});if(typeof selectionStart==='number'&&['text','search','url','tel','password','textarea'].includes(next.type))next.setSelectionRange(selectionStart,selectionEnd);}}
  if(editor){
    if(keepEditor)[editor.scrollTop,editor.scrollLeft]=editorScroll;
    refreshJsonEditor(editor);
  }
  loadScenarioRun();
  loadScenarioPreview();
}

function scopeChangeNotice(){
  if(!scopeSaved()||sameScope(project().scope,draft))return '';
  return t({
    engineering:'工程变更 · 重新生成工程并交付 JAR',
    uat:'UAT 范围变更 · 沿用当前工程和已交付 JAR',
    display:'名称变更 · 保留验收进度',
    reference:'实现参考变更 · 沿用当前脚手架和验收进度',
  }[scopeImpact(project().scope,draft)]);
}

function renderSummary(){
  const methods=selectedMethods(draft);
  return `<aside class="summary-column" aria-labelledby="scope-summary-title">
    <div class="summary-head"><h3 id="scope-summary-title">${t('接入接口')}</h3><span>${msg('{0} 个 SPI', methods.length)}</span></div>
    ${methods.length?`<ul class="scope-method-list">${methods.map(method=>`<li><span>${esc(t(capabilityLabels[method]))}</span><code>${esc(method)}</code></li>`).join('')}</ul>`:`<p class="scope-method-empty">${t('尚未选择接口')}</p>`}
  </aside>`;
}

function option(name,value,label,detail,selected,type='radio') {
  return `<label class="option-card ${selected?'selected':''}"><input type="${type}" name="${name}" value="${value}" ${selected?'checked':''}>
    <span><strong>${esc(t(label))}</strong>${detail?`<small>${esc(t(detail))}</small>`:''}</span></label>`;
}
function chips(name, items, values, labels = {}, disabledReasons = {}) {
  const options = items.map(value => {
    const id = esc(`scope-${name}-${value}`);
    const knownLabel = labels[value] || capabilityLabels[value];
    const label = esc(knownLabel ? t(knownLabel) : value);
    const reason = disabledReasons[value];
    return `<label class="chip-choice">
      <input type="checkbox" name="${esc(name)}" value="${esc(value)}" ${values.includes(value) ? 'checked' : ''}
        aria-labelledby="${id}-label" ${reason ? `disabled aria-describedby="${id}-reason"` : ''}>
      <span class="choice-copy"><span class="choice-label" id="${id}-label">${label}</span>${reason ? `<small class="choice-reason" id="${id}-reason">${esc(t(reason))}</small>` : ''}</span>
    </label>`;
  });
  return `<div class="compact-choice-group" data-choice-group="${esc(name)}">${options.join('')}</div>`;
}
function scopeRow(title,body,required=false){
  const label=esc(`scope-${title.replace(/\s+/g,'-')}`);
  return `<div class="scope-choice-row" role="group" aria-labelledby="${label}"><span class="scope-row-label" id="${label}">${esc(t(title))}${required?'<span class="required-star" aria-hidden="true">*</span>':''}</span><div class="scope-row-controls">${body}</div></div>`;
}
function scopeGroup(title,body){
  return `<section class="scope-group"><h3>${esc(t(title))}</h3><div class="scope-choice-table">${body}</div></section>`;
}
function booleanChoices(name,value,label,words=['支持','不支持']) {
  return `<div class="security-choices" role="group" aria-label="${esc(t(label))}">${[true,false].map((choice,i)=>
    `<label class="inline-choice"><input type="radio" name="${name}" value="${choice}" ${value===choice?'checked':''}>${esc(t(words[i]))}</label>`
  ).join('')}</div>`;
}
function listText(value){return String(value||'').split(/[,，\s]+/).map(v=>v.trim()).filter(Boolean);}
function scopeText(key,choices){return scopeTexts[key]??draft[key].filter(v=>!choices.includes(v)).join(', ');}
function readScopeText(){
  const coverage=app.querySelector('#scope-coverage');
  if(coverage) coverageExpanded=coverage.open;
  for(const [key,id,choices]of [['cardBrands','customCardBrands',cardBrandChoices],['currencies','customCurrencies',currencyChoices]]){const field=document.getElementById(id);if(field){scopeTexts[key]=field.value;const selected=[...document.querySelectorAll(`[name="${key}"]:checked`)].map(el=>el.value);draft[key]=[...new Set([...selected,...listText(field.value).map(v=>v.toUpperCase())])];}}
  const terms=document.getElementById('installmentTerms');if(terms){scopeTexts.installmentTerms=terms.value;draft.installments.terms=[...new Set(listText(terms.value).map(Number))];}
}
function clearInapplicableScope(){
  if(!supportsCard(draft)){draft.cardBrands=[];draft.authenticationModes=[];draft.threeDS='none';draft.notifications=draft.notifications.filter(v=>v!=='notifyCapture');scopeTexts.cardBrands=undefined;}
  if(!hasCardPayment(draft)){draft.transactionModes=[];draft.installments={supported:null,terms:[]};scopeTexts.installmentTerms=undefined;}
  if(!draft.transactionModes.includes('auth_capture'))draft.capabilities=draft.capabilities.filter(v=>v!=='capture');
  for(const [cap,key]of amountScopes)if(!draft.capabilities.includes(cap))draft[key]=[];
  if(draft.installments.supported!==true){draft.installments.terms=[];scopeTexts.installmentTerms=undefined;}
  if(!hasCardPayment(draft)){draft.authenticationModes=[];draft.threeDS='none';}
  if(!supportsAssetBinding(draft))draft.vaulting.supported=false;
  if(draft.vaulting.supported!==true){draft.vaulting.capabilities=[];draft.vaulting.notifications=[];}
  if(draft.dispute.supported!==true){draft.dispute.capabilities=[];draft.disputeNotifications=[];}
  const eligible = sharedWebhookMethods(draft);
  draft.unifiedNotifications=draft.unifiedNotifications.filter(method=>eligible.includes(method));
  draft.unifiedEventRules=Object.fromEntries(Object.entries(draft.unifiedEventRules).filter(([method])=>draft.unifiedNotifications.includes(method)));
}
function validateScope(){
  const codeError = institutionCodeError(draft.institutionCode);
  if (codeError) return ['institutionCode', codeError];
  if(!draft.paymentType)return ['paymentType','请选择支付类型'];
  if(draft.cardBrands.some(v=>!/^[A-Z0-9][A-Z0-9_-]*$/.test(v)))return ['customCardBrands','卡品牌代码仅支持字母、数字、连字符和下划线'];
  if(draft.currencies.some(v=>!/^[A-Z]{3}$/.test(v)))return ['customCurrencies','币种请填写 3 位英文字母代码'];
  if(hasCardPayment(draft)&&!draft.authenticationModes.length)return ['authMode','请选择 2D 或 3DS 场景'];
  if(hasCardPayment(draft)&&draft.authenticationModes.includes('3d')&&!['one','two'].includes(draft.threeDS))return ['threeDS','请选择 3DS 交互方式'];
  if(draft.vaulting.supported&&!draft.vaulting.capabilities.length&&!draft.vaulting.notifications.length)return ['vaultCapabilities','请选择需要接入的机构资产绑定能力或通知'];
  if(draft.dispute.supported&&!draft.dispute.capabilities.length&&!draft.disputeNotifications.length)return ['disputeNotifications','请选择需要对接的拒付通知'];
  if(!draft.capabilities.length&&!draft.notifications.length&&!draft.vaulting.capabilities.length&&!draft.vaulting.notifications.length&&!draft.dispute.capabilities.length&&!draft.disputeNotifications.length)return ['capabilities','请至少选择一项交易能力或通知能力'];
  if(draft.capabilities.some(c=>['inquiryPayment','cancel','capture'].includes(c))&&!hasPayment(draft))return ['capabilities','所选交易能力需要同时选择「支付」'];
  if(draft.capabilities.includes('inquiryRefund')&&!draft.capabilities.includes('refund'))return ['capabilities','退款查询需要同时选择「退款」'];
  if(hasCardPayment(draft)){
    if(!draft.transactionModes.length)return ['transactionModes','请选择 Auth-Capture 或 Sales 交易模式'];
    const termsError = draft.installments.supported && installmentTermsError(draft.installments.terms);
    if (termsError) return ['installmentTerms', termsError];
  }
  if(draft.securityFeatures.signature===null)return ['signature','请选择是否需要签名处理'];
  if(draft.securityFeatures.encryption===null)return ['encryption','请选择是否需要加密处理'];
  return null;
}
function scopeStartsGeneration() {
  if (!state.runtime?.javaReady || !state.runtime?.cliReady || project().generation?.status === 'running') return false;
  if (!scopeSaved()) return true;
  if (sameScope(draft, project().scope)) {
    return !editingUatRange && ['idle','failed'].includes(project().generation?.status);
  }
  return scopeImpact(project().scope, draft) === 'engineering';
}

function renderScope(){
  const title=cardHeading('接入范围');
  if(!institutionAccepted)return `${title}<div class="card-body"><form id="institution-form" novalidate><div class="institution-start">${input('institutionCode','机构编码',draft.institutionCode,{required:true,maxLength:48,hint:'支持字母、数字、连字符和下划线。',attrs:'data-scope-field="institutionCode" autocapitalize="off" spellcheck="false"'})}${errorBox()}<button type="submit" class="btn btn-primary" ${busy?'disabled':''}>${t('继续配置')}${icon('arrow')}</button></div></form></div>`;
  const isCard=supportsCard(draft);
  const mixed=draft.paymentType==='mixed';
  const cardPayment=hasCardPayment(draft);
  const auth=draft.authenticationModes;
  const authValue=auth.length===2?'both':auth[0];
  const authCapture=draft.transactionModes.includes('auth_capture');
  const sharedEvents=scopeRow('共用 webhook 的事件',
    chips('unifiedNotifications',SHARED_WEBHOOK_METHODS,draft.unifiedNotifications,{},sharedWebhookDisabledReasons(draft))
    +`<p class="field-hint">${t('勾选的事件共用 commonNotify 地址。可补充机构报文中的识别依据，供开发者实现时核对。')}</p>`
    + draft.unifiedNotifications.map(method=>`<div class="field"><label for="event-rule-${esc(method)}">${esc(msg('{0}识别依据（选填）', t(capabilityLabels[method])))}</label>
      <textarea id="event-rule-${esc(method)}" data-event-rule="${esc(method)}" rows="2" maxlength="2000" placeholder="${esc(t('机构报文中的事件字段、取值或文档章节'))}">
${esc(draft.unifiedEventRules[method])}</textarea></div>`).join(''));
  const binding=supportsAssetBinding(draft)?scopeRow('机构资产绑定',chips('vaultCapabilities',VAULT_METHODS,draft.vaulting.capabilities)+chips('vaultNotifications',VAULT_NOTIFICATIONS,draft.vaulting.notifications)):'';
  const dispute=booleanChoices('disputeSupported',draft.dispute.supported,'是否接入拒付通知',['接入','不接入'])
    +(draft.dispute.supported?chips('disputeNotifications',['occurred','decision'],draft.disputeNotifications,{occurred:'拒付发生',decision:'拒付判责'}):'');
  const transactionChoices = list => chips('capabilities', list, draft.capabilities, {},
    authCapture ? {} : {capture:'需 Auth-Capture'});
  const notificationChoices = list => chips('notifications', list, draft.notifications);
  let methodRows;
  if (mixed) {
    const choicesFor = filter => transactionChoices(TRANSACTIONS.filter(filter)) + notificationChoices(NOTIFICATIONS.filter(filter));
    const exclusiveTo = family => method => supportsPaymentSpi(method, family) && !isSharedPaymentSpi(method);
    methodRows = scopeRow('卡支付', choicesFor(exclusiveTo('card')))
      + scopeRow('非卡支付', choicesFor(exclusiveTo('non-card')))
      + scopeRow('卡与非卡共用', choicesFor(isSharedPaymentSpi)
        + `<p class="field-hint">${t('共用 SPI 的卡支付与非卡支付逻辑在源码工程中实现。')}</p>`);
  } else {
    const transactions = TRANSACTIONS.filter(id => draft.capabilities.includes(id) || supportsPaymentSpi(id, draft.paymentType));
    const notifications = NOTIFICATIONS.filter(id => draft.notifications.includes(id) || supportsPaymentSpi(id, draft.paymentType));
    methodRows = scopeRow('交易接口',transactionChoices(transactions)
      +(isCard && draft.capabilities.includes('pay')?`<p class="field-hint">${t('已保留原配置中的 pay。仅接入卡支付时可取消勾选，按渠道协议选择卡授权或 3DS 核身接口。')}</p>`:''))
      + scopeRow('交易通知',notificationChoices(notifications));
  }
  const interfaces=scopeGroup('接入能力',[
    methodRows,
    binding,scopeRow('拒付通知',dispute),
    sharedEvents,
  ].join(''));
  const authentication=cardPayment?scopeGroup('卡支付配置',[
    scopeRow('交易模式',chips('transactionModes',Object.keys(modeLabels),draft.transactionModes,modeLabels),true),
    scopeRow('认证场景',`<div class="option-grid three">${option('authMode','2d','2D','',authValue==='2d')}${option('authMode','3d','3DS','',authValue==='3d')}${option('authMode','both','2D + 3DS','',authValue==='both')}</div>`,true),
    auth.includes('3d')?scopeRow('3DS 交互',`<div class="option-grid">${option('threeDS','one','一次调用','页面跳转与授权一并完成',draft.threeDS==='one')}${option('threeDS','two','两次调用','获取 3DS 页面，回调后授权',draft.threeDS==='two')}</div>`,true):'',
  ].join('')):'';
  const security=scopeGroup('安全处理',Object.entries({signature:'签名',encryption:'加密'}).map(([name,label])=>
    scopeRow(label,booleanChoices(name,draft.securityFeatures[name],label+'处理',['需要','不需要']),true)).join(''));
  const paymentOptions=`<div class="option-grid">${option('paymentType','card','卡支付','',isCard,'checkbox')}
    ${option('paymentType','non-card','非卡支付（APM）','含钱包',supportsAssetBinding(draft),'checkbox')}</div>`;
  return `${title}<form id="scope-form" novalidate><fieldset class="scope-fields" ${busy?'disabled':''}><legend class="visually-hidden">${t('接入范围配置')}</legend><div class="card-body">
    <div class="form-row">${input('institutionCode','机构编码',draft.institutionCode,{required:true,maxLength:48,attrs:'data-scope-field="institutionCode" autocapitalize="off" spellcheck="false"'})}
      ${input('displayName','渠道名称（选填）',draft.displayName,{maxLength:160,attrs:'data-scope-field="displayName"'})}</div>
    <div class="scope-payment">${scopeRow('支付类型',paymentOptions,true)}</div>
    ${outdatedBindingScope(project().scope)?notice('请核对原绑卡范围。涉及卡资金授权时请选择 authorize。'):''}
    ${draft.paymentType?interfaces+authentication+security:''}
    ${draft.capabilities.length?renderScopeCoverage(isCard,cardPayment):''}
    ${errorBox()}${scopeConflict?btn('重新载入已保存配置','reload-scope','refresh','','secondary'):''}
  </div></fieldset><p class="scope-change-impact" role="status">${scopeChangeNotice()}</p>
    ${footer(`<button type="submit" class="btn btn-primary" ${busy?'disabled':''}><span data-scope-submit>${t(scopeStartsGeneration()?'生成源码工程':'保存并继续')}</span>${icon('arrow')}</button>`)}</form>`;
}

function renderScopeCoverage(isCard,cardPayment){
  const dimensions=[
    isCard?scopeRow('卡品牌',chips('cardBrands',cardBrandChoices,draft.cardBrands)
      +input('customCardBrands','其他卡品牌',scopeText('cardBrands',cardBrandChoices),{placeholder:'多个代码以逗号分隔',attrs:'autocapitalize="characters" spellcheck="false"'})):'',
    scopeRow('币种',chips('currencies',currencyChoices,draft.currencies)
      +input('customCurrencies','其他币种',scopeText('currencies',currencyChoices),{placeholder:'三位币种代码，以逗号分隔',attrs:'autocapitalize="characters" spellcheck="false"'})),
  ].join('');
  const installmentTerms=draft.installments.supported?input('installmentTerms','期数',scopeTexts.installmentTerms??draft.installments.terms.join(', '),{required:true,hint:'1–60 期，多个期数以逗号分隔。'}):'';
  const installment=cardPayment?scopeRow('分期',booleanChoices('installmentsSupported',draft.installments.supported,'是否支持分期')+installmentTerms):'';
  const ranges=amountScopes.filter(([cap])=>draft.capabilities.includes(cap)).map(([,key,label])=>
    scopeRow(label+'范围',chips(key,['full','partial'],draft[key],{full:'全部',partial:'部分'}))).join('');
  return `<details class="scope-coverage" id="scope-coverage" ${coverageExpanded?'open':''}>
    <summary><strong>${t('UAT 验证范围')}</strong><span>${esc(scopeCoverageLabel())}</span>${icon('chevron')}</summary>
    <div class="scope-choice-table">${dimensions}${installment}${ranges}</div></details>`;
}
function scopeCoverageLabel(){
  return uatScopeMissing(draft).length?t('可稍后补充'):draft.currencies.join(' / ');
}

async function generateProject() {
  await operation(() => api('/api/generate', {requestId:crypto.randomUUID(), expectedRevision:project().revision}),
    {message:'已开始生成源码工程'});
}

function renderScaffold(){
  const generation=project().generation||{};
  const ready=project().readiness?.generation===true,running=generation.status==='running';
  const runtime=state.runtime||{};
  const generated=ready?(generation.files||[]).filter(file=>file.url):[];
  const artifactId=project().spec?.artifactId||'channel-adapter';
  const hasScope=scopeSaved();
  const runtimeReady=runtime.javaReady&&runtime.cliReady;
  const sdkMismatch = '生成工程的 SDK 与工作台的 AIS SDK {0} 不一致，请重新安装完整 Skill。';
  const generationMessage = runtime.sdkVersion && generation.message === sdkMismatch.replace('{0}', runtime.sdkVersion)
    ? msg(sdkMismatch, runtime.sdkVersion) : t(generation.message || '');
  const quote = value => "'" + value.replaceAll("'", "'\\''") + "'";
  const deliveryCommand = runtime.cliLauncher && `sh ${quote(runtime.cliLauncher)} package --project . --json`;
  const commandBox = (label, command) => `<div class="command-box"><small>${esc(t(label))}</small><code>${esc(command)}</code><button type="button" class="icon-button" data-copy-text="${esc(command)}" aria-label="${esc(msg('复制{0}', t(label)))}">${icon('copy')}</button></div>`;
  return `${cardHeading('源码工程')}<div class="card-body scaffold-body">
      ${!hasScope?notice('完成接入范围配置后即可生成适配工程。'):''}
      <section class="scaffold-console" aria-labelledby="scaffold-status-heading" aria-busy="${running}">
        <div class="generation-hero">
          <div class="generation-icon" aria-hidden="true">${running?'<span class="spinner"></span>':icon('package')}</div>
          <div class="generation-copy" role="status">
            <h3 id="scaffold-status-heading">${t(running?'正在生成源码工程':ready?'源码工程已就绪':'生成源码工程')}</h3>
            <p>${ready && !running ? msg('生成于 {0}', niceDate(generation.createdAt)) : t(running ? '正在生成工程文件。' : runtimeReady ? '根据接入范围生成所选 SPI 的 Java 源码和适配器配置。' : !runtime.cliReady ? '安装包缺少 ACI CLI，请重新安装 Skill。' : '请安装 Java 或设置 JAVA_HOME 后重新打开工作台。')}</p>
          </div>
          ${btn(running?'生成中…':ready?'重新生成':'生成源码工程','generate','',!hasScope||!runtimeReady||running?'disabled':'')}
        </div>
        <ul class="status-strip" aria-label="${t('本地生成环境')}">
          ${runtime.sdkVersion?`<li class="runtime-item"><strong>AIS SDK</strong><span>${esc(runtime.sdkVersion)}</span></li>`:''}
          ${[['Java',runtime.javaReady],['ACI CLI',runtime.cliReady]].map(([name,ok])=>`<li class="runtime-item ${ok?'ready':''}">${icon(ok?'check':'circle')}<strong>${name}</strong><span>${t(ok?'已就绪':'未就绪')}</span></li>`).join('')}
        </ul>
      </section>
      ${generationMessage?notice(esc(generationMessage),generation.status==='failed'?'warning':''):''}
      ${ready?`<section aria-labelledby="scaffold-development-heading">
        <div class="subsection-heading"><h3 id="scaffold-development-heading">${t('本地开发')}</h3></div>
        <p>${t('打开工程，按机构文档实现所选接口的请求、响应和通知处理。')}</p>
        <div class="file-row implementation-project">
          <span class="file-symbol" aria-hidden="true">${icon('folder')}</span>
          <div class="file-row-main"><strong>${esc(artifactId)}</strong>
            ${generation.implementationFile?`<small>${t('实现入口')} <code>${esc(generation.implementationFile)}</code></small>`:''}</div>
          ${btn('在桌面应用中打开','implementation-handoff','external',`aria-haspopup="dialog" ${running||!hasScope?'disabled':''}`,'secondary btn-small')}
        </div>
        <details class="scaffold-checks"><summary>${t('本地检查')}</summary>
          ${commandBox('结构自测','mvn -Dtest=GeneratedStructureTest test')}
          ${deliveryCommand?commandBox('交付检查',deliveryCommand):''}
        </details>
      </section>`:''}
      ${generated.length?`<section aria-labelledby="scaffold-downloads-heading"><div class="subsection-heading"><h3 id="scaffold-downloads-heading">${t('开发材料')}</h3>${statusTag(msg('{0} 个文件', generated.length))}</div>
        <ul class="file-downloads">${generated.map(file=>{
          const jar=file.kind==='jar'||file.name?.endsWith('.jar');
          const config=file.name?.endsWith('.json');
          return `<li class="file-row"><span class="file-symbol" aria-hidden="true">${icon(jar?'package':config?'code':'folder')}</span>
            <div class="file-row-main"><strong>${esc(file.name)}</strong><small>${t(jar?'开发用 JAR':config?'生成配置':'源码工程')} · ${formatSize(file.size)}</small></div>
            <a class="btn btn-secondary btn-small" href="${safeHref(file.url)}" download aria-label="${esc(msg('下载 {0}', file.name))}">${icon('download')}${t('下载')}</a></li>`;
        }).join('')}</ul></section>`:''}
      ${errorBox()}
    </div>${footer(btn('进入制品交付','next-stage','arrow',!ready?'disabled':''),btn('返回接入范围','prev-stage','back','','secondary'))}`;
}

function deliveryArtifactScan(){
  const artifact=files().filter(file=>file.kind==='adapter').at(-1);
  return Array.isArray(artifact?.metadata?.interfaces)?artifact.metadata:null;
}
function deliveryMethods(){
  return [...new Set((deliveryArtifactScan()?.interfaces||[]).map(item=>item.method))];
}
function deliveryValues(){
  if(deliveryDraft && deliveryDraft.fingerprint !== state.deliveryFingerprint){
    if(deliveryDraftChanged())deliveryDraft.conflict=true;
    else {deliveryDraft=undefined;deliveryDraftInitial=undefined;deliveryPackageIssues=[];}
  }
  if(!deliveryDraft){
    const saved=project().delivery||{};
    const information=saved.information?structuredClone(saved.information):createDeliveryInformation();
    if(!saved.information){
      const artifact=files().filter(file=>file.kind==='adapter').at(-1);
      if(artifact)information.adapter={...information.adapter,name:artifact.name,sha256:artifact.sha256};
      information.interfaces=structuredClone(deliveryArtifactScan()?.interfaces||[]);
    }
    deliveryDraft={
      fingerprint:state.deliveryFingerprint,
      information,merchantMapping:saved.merchantMapping||'',notes:saved.notes||'',
      keyReferences:structuredClone(saved.keyReferences||[]),
    };
    deliveryDraftInitial=deliveryBaseline(deliveryDraft);
  }
  return deliveryDraft;
}

function deliveryHeaders(){
  if(deliveryDraft?.conflict)throw new Error('请载入最新交付信息后继续。');
  const fingerprint=deliveryDraft?.fingerprint??state.deliveryFingerprint;
  if(!fingerprint)throw new Error('请刷新工作台，载入交付信息后重试。');
  return {'If-Match':`"${fingerprint}"`};
}

function flagDeliveryConflict(error){
  if(error.status===412)deliveryValues().conflict=true;
}

async function persistDeliveryDraft(){
  if(!deliveryDraftChanged())return;
  const {information,merchantMapping,notes,keyReferences}=deliveryValues();
  try{
    const saved=await api('/api/delivery',{information,merchantMapping,notes,keyReferences},{
      headers:{'Content-Type':'application/json',...deliveryHeaders()},
    });
    applyState(saved);
    deliveryDraft=undefined;
    deliveryDraftInitial=undefined;
  }catch(error){flagDeliveryConflict(error);throw error;}
}
const deliveryKeyColumns=[
  {key:'id',label:'材料标识',required:true},
  {key:'purpose',label:'用途',required:true,options:[['SIGN','请求签名'],['VERIFY','响应 / 通知验签'],['ENCRYPT','请求加密'],['DECRYPT','响应 / 通知解密']]},
  {key:'environment',label:'环境',required:true,options:[['sandbox','沙箱 / UAT'],['normal','正式环境']]},
  {key:'format',label:'材料格式',required:true,options:[['PEM','PEM'],['DER','DER'],['Base64','Base64'],['managed','平台管理'],['other','其他']]},
  {key:'handoffReference',label:'安全交付引用',required:true},
  {key:'status',label:'交付状态',required:true,options:[['pending','待交付'],['completed','已交付']]},
];
function deliveryRows(table){
  const values=deliveryValues();
  return table==='keyReferences'?values.keyReferences:values.information[table];
}
function deliveryRecordOptions(table,column){
  if(column.key!=='method')return column.options;
  return deliveryMethods().map(method=>[method,`${capabilityLabels[method]?t(capabilityLabels[method]):method} · ${method}`]);
}
function renderDeliveryMethodChoices(row,index){
  const selected=new Set(row.methods||[]);
  const methods=deliveryMethods();
  return `<fieldset class="delivery-method-choices delivery-record-field-wide" data-delivery-method-group="${index}">
    <legend>${t('适用接口')}<span class="required-star">*</span></legend>
    ${methods.length?`
    <div class="delivery-method-shortcuts">
      <button type="button" class="btn btn-secondary btn-small" data-action="select-security-methods" data-delivery-row="${index}" data-method-family="calls" ${methods.some(method=>!method.startsWith('notify'))?'':'disabled'}>${t('全选调用接口')}</button>
      <button type="button" class="btn btn-secondary btn-small" data-action="select-security-methods" data-delivery-row="${index}" data-method-family="notifications" ${methods.some(method=>method.startsWith('notify'))?'':'disabled'}>${t('全选通知接口')}</button>
    </div>
    <div class="delivery-method-grid">${methods.map(method=>`<label><input type="checkbox" value="${esc(method)}" data-security-method ${selected.has(method)?'checked':''}><span>${esc(capabilityLabels[method]?t(capabilityLabels[method]):method)}<small>${esc(method)}</small></span></label>`).join('')}</div>`:
    `<p class="field-hint">${t('选择交付 JAR 后可设置适用接口。')}</p>`}
  </fieldset>`;
}
function deliveryRecordField(table,column,row,index){
  if(column.multiple||column.key==='methods')return renderDeliveryMethodChoices(row,index);
  const id=`delivery-${table}-${index}-${column.key}`;
  const value=row[column.key]||'';
  const attrs=`data-delivery-table="${table}" data-delivery-row="${index}" data-delivery-column="${column.key}"`;
  const options=deliveryRecordOptions(table,column);
  const full=column.multiline?' delivery-record-field-wide':'';
  const fieldLabel=`<label for="${id}">${esc(t(column.label))}${column.required?'<span class="required-star">*</span>':''}</label>`;
  if(options){
    const choices=options.map(([key,label])=>[key,t(label)]);
    if(value&&!choices.some(([key])=>key===value))choices.unshift([value,value]);
    return `<div class="field${full}">${fieldLabel}<select id="${id}" ${attrs} ${column.required?'aria-required="true"':''}>
      <option value="">${t('请选择')}</option>${choices.map(([key,text])=>`<option value="${esc(key)}" ${value===key?'selected':''}>${esc(text)}</option>`).join('')}
    </select></div>`;
  }
  const settings={required:column.required,maxLength:column.maxLength||8000,placeholder:column.placeholder,attrs,className:full.trim()};
  return column.multiline?textarea(id,column.label,value,{...settings,rows:2,attrs:`${attrs} maxlength="${column.maxLength||8000}"`}):input(id,column.label,value,settings);
}
function deliveryRecordSummary(table,row,columns){
  const methods=row.methods||[];
  const firstMethod=methods[0]||row.method;
  const method=methods.length>1?msg('{0} 个接口',methods.length):capabilityLabels[firstMethod]?t(capabilityLabels[firstMethod]):firstMethod;
  let title=method||row.coordinates||row.name||row.id||t('待填写');
  if(table==='resultCodes')title=`${row.institutionCode||t('机构结果码')} → ${row.standardCode||t('AIS 标准结果码')}`;
  const summaryFields=table==='keyReferences'?['purpose','environment']:table==='resultCodes'?[]:DELIVERY_TABLES[table].summaryFields||[];
  const details=summaryFields.map(key=>{
    const column=columns.find(column=>column.key===key);
    const label=column?.options?.find(([value])=>value===row[key])?.[1];
    return label?t(label):row[key];
  }).filter(Boolean).join(' / ');
  const complete=columns.every(column=>!column.required||(column.multiple||column.key==='methods'?Array.isArray(row[column.key])&&row[column.key].length>0:String(row[column.key]||'').trim()));
  return {title,details,complete};
}
function deliveryRecordSummaryMarkup(table,row,index,columns){
  const {title,details,complete}=deliveryRecordSummary(table,row,columns);
  return `<span class="delivery-record-number">${index+1}</span>
    <span class="delivery-record-caption"><strong data-delivery-record-title>${esc(title)}</strong><small data-delivery-record-detail ${details?'':'hidden'}>${esc(details)}</small></span>
    <span class="tag ${complete?'green':''}" data-delivery-record-state>${t(complete?'已填写':'待补充')}</span>${icon('chevron')}`;
}
function renderDeliveryRecords(table,title,entries,columns){
  if(!entries.length)return '';
  return `<div class="delivery-record-list">${entries.map(({row,index})=>{
    const record=`${table}:${index}`;
    return `<details class="delivery-record" data-delivery-record="${record}" ${deliveryOpenRecords.has(record)?'open':''}>
      <summary>${deliveryRecordSummaryMarkup(table,row,index,columns)}</summary>
      <div class="delivery-record-editor">
        <div class="delivery-record-grid">${columns.map(column=>deliveryRecordField(table,column,row,index)).join('')}</div>
        <div class="delivery-record-actions"><button type="button" class="btn btn-ghost btn-small delivery-remove" data-action="remove-delivery-row" data-delivery-table="${table}" data-delivery-row="${index}" aria-label="${esc(msg('删除{0}第 {1} 条记录',t(title),index+1))}">${icon('trash')}${t('删除记录')}</button></div>
      </div>
    </details>`;
  }).join('')}</div>`;
}
function renderDeliverySection(table,title,rows,columns){
  return `<details class="delivery-section" data-delivery-section="${table}" ${deliveryOpenSections.has(table)?'open':''}>
    <summary><span>${esc(t(title))}</span><span class="tag">${msg('{0} 条',rows.length)}</span>${icon('chevron')}</summary>
    <div class="delivery-section-body">
      ${renderDeliveryRecords(table,title,rows.map((row,index)=>({row,index})),columns)}
      <button type="button" class="btn btn-secondary btn-small" data-action="add-delivery-row" data-delivery-table="${table}" ${rows.length>=(table==='keyReferences'?30:200)?'disabled':''}>${icon('plus')}${t(table==='keyReferences'?'添加密钥记录':'添加安全规则')}</button>
    </div>
  </details>`;
}
function renderResultCodes(method,interfaceIndex){
  const table='resultCodes', title='结果码映射';
  const rows=deliveryRows(table);
  const entries=rows.map((row,index)=>({row,index})).filter(({row})=>row.method===method);
  const part=`interface:${interfaceIndex}:${table}:rules`;
  const columns=DELIVERY_TABLES[table].columns.filter(column=>column.key!=='method');
  return `<details class="delivery-interface-part" data-delivery-section="${part}" ${deliveryOpenSections.has(part)?'open':''}>
    <summary><span>${t(title)}</span><span class="tag">${msg('{0} 条',entries.length)}</span>${icon('chevron')}</summary>
    <div class="delivery-interface-part-body">
      ${renderDeliveryRecords(table,title,entries,columns)}
      <button type="button" class="btn btn-secondary btn-small" data-action="add-delivery-row" data-delivery-table="${table}" data-delivery-method="${esc(method)}" data-delivery-interface="${interfaceIndex}" ${rows.length>=200?'disabled':''}>${icon('plus')}${t('添加结果码映射')}</button>
    </div>
  </details>`;
}
function renderDeliveryInterfaces(information,artifact){
  const scan=deliveryArtifactScan();
  const interfaces=scan?information.interfaces:[];
  return `<section class="delivery-interface-section" aria-labelledby="delivery-interfaces-heading" data-delivery-module="interfaces">
    <header class="delivery-interface-heading"><div><h3 id="delivery-interfaces-heading">${t('接口实现')}</h3>${scan?`<span class="delivery-count">${msg('{0} 个接口',interfaces.length)}</span>`:''}</div>
      ${artifact?.metadata?.interfaces?.length?renderDeliveryAssist():''}</header>
    ${interfaces.length?`<div class="delivery-interface-list">${interfaces.map((row,index)=>{
      const section=`interface:${index}`;
      const complete=!missingInterfaceSections(information,row.method).length;
      return `<details class="delivery-interface" data-delivery-section="${section}" ${deliveryOpenSections.has(section)?'open':''}>
        <summary><span class="delivery-record-caption"><strong>${esc(capabilityLabels[row.method]?t(capabilityLabels[row.method]):row.method)}<code>${esc(row.method)}</code></strong></span><span class="tag ${complete?'green':''}">${t(complete?'已填写':'待补充')}</span>${icon('chevron')}</summary>
        <div class="delivery-interface-body">
          <div class="delivery-record-grid">${DELIVERY_TABLES.interfaces.columns.filter(column=>['institutionApi','notes'].includes(column.key)||(row.method.startsWith('notify')&&['fixedAck','noResultCodeReason'].includes(column.key))).map(column=>deliveryRecordField('interfaces',column,row,index)).join('')}</div>
          <details class="delivery-interface-part" data-delivery-section="${section}:contract" ${deliveryOpenSections.has(section+':contract')?'open':''}>
            <summary>${t('SPI 契约')}${icon('chevron')}</summary><dl class="delivery-interface-contract">${[['SPI',row.spi],['实现类',row.implementationClass],['入参类型',row.requestType],['出参类型',row.responseType]].map(([label,value])=>`<div><dt>${t(label)}</dt><dd>${esc(value||'—')}</dd></div>`).join('')}</dl>
          </details>
          ${renderResultCodes(row.method,index)}
        </div>
      </details>`;
    }).join('')}</div>`:`<div class="delivery-record-empty">${t(scan?'JAR 中未识别到 AIS 接口实现。':artifact?'尚未扫描 JAR。':'选择 JAR 后自动列出接口。')}${artifact&&!scan?`<button type="button" class="btn btn-secondary btn-small" data-action="rescan-delivery">${icon('refresh')}${t('重新扫描 JAR')}</button>`:''}</div>`}
  </section>`;
}
function renderDeliveryAssist(){
  return `<div class="delivery-interface-tools" role="group" aria-label="${t('批量补充交付信息')}">
    <button type="button" class="btn btn-secondary btn-small" data-action="copy-delivery-assist" title="${t('将提示词和机构协议交给 Agent，生成交付 JSON')}">${icon('copy')}${t('复制 AI 提示词')}</button>
    <button type="button" class="btn btn-secondary btn-small" data-action="choose-delivery-proposal">${icon('upload')}${t('导入交付 JSON')}</button>
    <input type="file" id="delivery-proposal-file" hidden accept=".json,application/json"></div>`;
}

function confirmDeliveryProposal(plan){
  modalReturnFocus=document.querySelector('[data-action="choose-delivery-proposal"]');
  modalRoot.innerHTML=`<div class="modal-backdrop" data-close-modal>
    <section class="modal mapping-import-modal" role="dialog" aria-modal="true" aria-labelledby="delivery-preview-title">
      <div class="modal-heading"><h2 id="delivery-preview-title">${t('导入交付信息')}</h2><button type="button" class="icon-button" data-close-modal aria-label="${t('关闭')}">${icon('close')}</button></div>
      <p>${plan.skipped?msg('{0} 条待补充，{1} 条已存在。',plan.changes.length,plan.skipped):msg('{0} 条待补充。',plan.changes.length)}</p>
      ${plan.changes.length ? `<div class="mapping-import-table" tabindex="0" role="region" aria-label="${t('交付信息预览')}"><table><thead><tr><th>${t('接口')}</th><th>${t('类别')}</th><th>${t('内容')}</th></tr></thead>
      <tbody>${plan.changes.map(({section,row})=>{
        const columns=DELIVERY_TABLES[section].columns.filter(({key})=>!['method','methods'].includes(key)&&row[key]);
        return `<tr><td>${esc(row.method||row.methods.join(t('、')))}</td><td>${esc(t(DELIVERY_TABLES[section].title))}</td><td>${columns.map(({key,label})=>`<div>${esc(t(label))}${t('：')}${esc(row[key])}</div>`).join('')}</td></tr>`;
      }).join('')}</tbody></table></div>` : ''}
      <div class="mapping-import-actions"><button type="button" class="btn btn-secondary" data-close-modal>${t('关闭')}</button>
        ${plan.changes.length ? `<button type="button" class="btn btn-primary" data-apply-delivery-proposal>${t('确认导入')}</button>` : ''}</div>
    </section></div>`;
  modalRoot.querySelector('[data-apply-delivery-proposal]')?.addEventListener('click',()=>closeModal(true),{once:true});
  modalRoot.querySelector('button[data-close-modal]').focus();
  return new Promise(resolve=>{confirmationResolver=resolve;});
}

async function importDeliveryProposal(file){
  if(!file)return;
  const flow=selectedProjectId;
  const result=await operation(async()=>{
    if(deliveryDraftChanged())throw new Error('请先保存交付草稿，再导入 JSON。');
    if(file.size>256*1024)throw new Error('交付 JSON 不能超过 256 KB。');
    let proposal;
    try{proposal=JSON.parse((await file.text()).replace(/^\uFEFF/,''));}
    catch{throw new Error('请选择有效的 JSON 文件。');}
    if(flow!==selectedProjectId)return;
    const analysis=await api('/api/delivery/analysis');
    if(flow!==selectedProjectId||activeView!=='workflow'||activeStage!==DELIVERY_STAGE)return;
    const plan=planDeliverySupplement(proposal,analysis);
    if(!await confirmDeliveryProposal(plan)||flow!==selectedProjectId||activeView!=='workflow'||activeStage!==DELIVERY_STAGE)return;
    return api('/api/delivery/supplement',proposal);
  });
  if(result){deliveryDraft=undefined;deliveryDraftInitial=undefined;deliveryPackageIssues=[];render();toast('已导入交付信息');}
}
function uploadedDeliveryArtifact(information){
  const file=files().filter(file=>file.kind==='adapter').at(-1);
  return file&&file.name===information.adapter.name&&file.sha256===information.adapter.sha256?file:null;
}
function renderDeliveryInformationField(field,information){
  const settings={required:field.required,maxLength:field.maxLength,attrs:`data-delivery-field="${field.key}"`};
  return field.multiline?textarea(`delivery-info-${field.key}`,field.label,information[field.key],{...settings,rows:2}):input(`delivery-info-${field.key}`,field.label,information[field.key],settings);
}
function renderDeliveryArtifact(information,artifact){
  const adapter=information.adapter;
  const scanned=Array.isArray(artifact?.metadata?.interfaces);
  const keyFields=DELIVERY_ADAPTER_FIELDS.filter(field=>!['sha256','handoffReference'].includes(field.key)&&!(artifact&&field.key==='name'));
  const sdkField=DELIVERY_INFORMATION_FIELDS.find(field=>field.key==='sdkVersion');
  const packageField=DELIVERY_INFORMATION_FIELDS.find(field=>field.key==='implementationPackage');
  const target=state.runtime.sdkVersion;
  const declared=project().readiness?.declaredSdkVersions||[];
  const sdkIssue=deliverySdkIssue(target,declared,information.sdkVersion);
  const knownFields=[...keyFields,packageField].filter(field=>artifact?.metadata?.[field.key]);
  const showDetails=artifact||Object.values(adapter).some(Boolean);
  return `<section class="delivery-artifact" aria-label="${t('Adapter JAR 制品')}" data-delivery-module="artifact">
    <div class="delivery-artifact-heading">
      <span class="delivery-artifact-symbol" aria-hidden="true">${icon('package')}</span>
      <div class="delivery-artifact-caption">
        <strong>${esc(artifact?.name||'Adapter JAR')}</strong>
        <small>${artifact?formatSize(artifact.size):t('最大 40 MB')} · ${esc(msg('目标 AIS SDK {0}',target))}</small>
        ${artifact&&!scanned?`<span class="tag">${t('待扫描')}</span>`:''}
      </div>
      <input type="file" id="delivery-adapter-file" accept=".jar" hidden>
      <button type="button" class="btn ${artifact?'btn-secondary':'btn-primary'}" data-action="choose-adapter">${icon('upload')}${t(artifact?'更换 JAR':'选择 JAR')}</button>
    </div>
    ${showDetails?`<div class="delivery-artifact-body">
      ${sdkIssue?`<div class="notice warning">${esc(formatDeliveryError(sdkIssue,t,msg))} <button type="button" class="btn btn-secondary btn-small" data-stage="${SCAFFOLD_STAGE}">${t('打开工程生成')}</button></div>`:''}
      ${knownFields.length||declared.length?`<dl class="delivery-artifact-facts">${declared.length?`<div><dt>${t('制品 AIS SDK')}</dt><dd>${esc(declared.join(' / '))}</dd></div>`:''}${knownFields.map(({key,label})=>`<div><dt>${esc(t(label))}</dt><dd>${esc(artifact.metadata[key])}</dd></div>`).join('')}</dl>`:''}
      <div class="delivery-overview-grid">
        ${keyFields.filter(field=>!knownFields.includes(field)).map(field=>input(`delivery-adapter-${field.key}`,field.label,adapter[field.key],{required:field.required,maxLength:field.maxLength,attrs:`data-delivery-adapter="${field.key}" spellcheck="false"`})).join('')}
        ${declared.length?'':renderDeliveryInformationField({...sdkField,label:'制品 AIS SDK 版本（补录）'},information)}
        ${knownFields.includes(packageField)?'':renderDeliveryInformationField(packageField,information)}
      </div>
      <details class="delivery-artifact-digest">
        <summary>${icon('chevron')}SHA-256</summary>
        ${artifact?`<div class="delivery-digest-value"><code>${esc(artifact.sha256)}</code><button type="button" class="icon-button" data-copy-text="${esc(artifact.sha256)}" aria-label="${t('复制制品 SHA-256')}">${icon('copy')}</button></div>`:input('delivery-adapter-sha256','SHA-256',adapter.sha256,{maxLength:64,attrs:'data-delivery-adapter="sha256" spellcheck="false"'})}
      </details>
    </div>`:''}
  </section>`;
}
function renderDeliveryIssues(){
  if(!deliveryPackageIssues.length)return errorBox();
  return `<div class="inline-error delivery-issues" data-form-error role="alert"><strong>${t('交付材料需要补充')}</strong><ul>${deliveryPackageIssues.map(issue=>`<li>${esc(formatDeliveryError(issue,t,msg))}</li>`).join('')}</ul></div>`;
}
function renderDelivery(){
  const delivery=deliveryValues();
  const info=delivery.information;
  const artifact=uploadedDeliveryArtifact(info);
  const submitted=project().readiness?.delivery;
  const historicalFiles=files().filter(file=>file.kind!=='uatEvidence'&&file.id!==artifact?.id);
  const disabled=busy||!scopeSaved();
  const additionalFields=DELIVERY_INFORMATION_FIELDS.filter(field=>!['sdkVersion','implementationPackage'].includes(field.key));
  const handoffField=DELIVERY_ADAPTER_FIELDS.find(field=>field.key==='handoffReference');
  const securityColumns=DELIVERY_TABLES.security.columns;
  return `${cardHeading('制品交付')}
    <form id="delivery-form" novalidate>
      <div class="card-body delivery-body">
        <div class="notice" data-delivery-conflict role="alert" ${delivery.conflict?'':'hidden'}>${t('交付信息已更新。载入最新版本会替换本页草稿。')}
          <button type="button" class="btn btn-secondary btn-small" data-action="reload-delivery" ${busy?'disabled':''}>${t('载入最新交付信息')}</button></div>
        ${!scopeSaved()?notice('请先完成接入范围配置。'):''}
        <fieldset class="delivery-fields" ${disabled?'disabled':''}>
          <legend class="visually-hidden">${t('制品交付信息')}</legend>
          <div class="delivery-material-grid">
            ${renderDeliveryArtifact(info,artifact)}
            <section class="delivery-handoff" aria-labelledby="delivery-handoff-title">
              <h3 id="delivery-handoff-title">${t('交付资料')}</h3>
              ${artifact||Object.values(info.adapter).some(Boolean)?input('delivery-adapter-handoffReference',handoffField.label,info.adapter.handoffReference,{required:handoffField.required,maxLength:handoffField.maxLength,attrs:'data-delivery-adapter="handoffReference"'}):''}
              ${textarea('merchantMapping','机构商户号对应关系',delivery.merchantMapping,{rows:2,required:!project().uat?.notifications?.length,hint:project().uat?.notifications?.length?'通知协议使用商户标识时填写。':'iPay 商户标识与机构商户号或 Client-Id 的对应关系。'})}
            </section>
            <details class="delivery-overview-details" data-delivery-overview ${deliveryOverviewOpen?'open':''}><summary>${t('其他交付信息（选填）')}${icon('chevron')}</summary>
              <div class="delivery-overview-grid">${additionalFields.map(field=>renderDeliveryInformationField(field,info)).join('')}
                ${textarea('deliveryNotes','交付说明',delivery.notes,{rows:2,className:'delivery-overview-wide'})}</div>
            </details>
          </div>
          ${renderDeliveryInterfaces(info,artifact)}
          <div class="delivery-sections">
            ${needsSecurity()||info.security.length?renderDeliverySection('security','安全处理',info.security,securityColumns):''}
            ${renderDeliverySection('keyReferences','密钥交付',delivery.keyReferences,deliveryKeyColumns)}
          </div>
        </fieldset>
        ${historicalFiles.length?`<details class="delivery-legacy"><summary>${msg('历史材料 · {0} 份',historicalFiles.length)}</summary><ul>${historicalFiles.map(file=>`<li><a href="${safeHref(file.url)}" download>${esc(file.name)}</a></li>`).join('')}</ul></details>`:''}
        ${renderDeliveryIssues()}
      </div>
      ${footer(btn('打包交付物','export-delivery','download',disabled?'disabled':''),`<button type="submit" class="btn btn-secondary" ${disabled?'disabled':''}>${t('保存草稿')}</button>${btn('UAT 验证','next-stage','arrow','','secondary')}`,submitted?msg('已确认 · {0}',niceDate(project().delivery.submittedAt)):t('JAR、CSV 和校验清单'))}
    </form>`;
}
function deliveryDraftChanged(){
  return Boolean(deliveryDraft)&&deliveryBaseline(deliveryDraft)!==deliveryDraftInitial;
}
function updateDeliveryConfirmation(field){
  captureDeliveryDraft();
  if(deliveryPackageIssues.length){deliveryPackageIssues=[];errorMessage='';document.querySelector('[data-form-error]')?.replaceChildren();}
  const interfaceCard=field?.closest('.delivery-interface');
  if(interfaceCard){
    const index=Number(interfaceCard.dataset.deliverySection.split(':')[1]);
    const information=deliveryValues().information;
    const complete=!missingInterfaceSections(information,information.interfaces[index].method).length;
    const status=interfaceCard.querySelector(':scope > summary > .tag');
    if(status){status.textContent=t(complete?'已填写':'待补充');status.className=`tag ${complete?'green':''}`;}
  }
  const record=field?.closest('[data-delivery-record]');
  if(record){
    const [table,index]=record.dataset.deliveryRecord.split(':');
    const rows=deliveryRows(table);
    const columns=table==='keyReferences'?deliveryKeyColumns:DELIVERY_TABLES[table].columns;
    record.querySelector('summary').innerHTML=deliveryRecordSummaryMarkup(table,rows[Number(index)],Number(index),columns);
  }
}
function captureDeliveryDraft(){
  if(!deliveryDraft)return;
  const delivery=deliveryDraft;
  delivery.merchantMapping=document.getElementById('merchantMapping')?.value??delivery.merchantMapping;
  delivery.notes=document.getElementById('deliveryNotes')?.value??delivery.notes;
  document.querySelectorAll('[data-delivery-adapter]').forEach(field=>{delivery.information.adapter[field.dataset.deliveryAdapter]=field.value;});
  document.querySelectorAll('[data-delivery-field]').forEach(field=>{delivery.information[field.dataset.deliveryField]=field.value;});
  document.querySelectorAll('[data-delivery-column]').forEach(field=>{
    const row=deliveryRows(field.dataset.deliveryTable)[Number(field.dataset.deliveryRow)];
    if(row)row[field.dataset.deliveryColumn]=field.value;
  });
  document.querySelectorAll('[data-delivery-method-group]').forEach(group=>{
    const row=delivery.information.security[Number(group.dataset.deliveryMethodGroup)];
    if(row)row.methods=[...group.querySelectorAll('[data-security-method]:checked')].map(field=>field.value);
  });
  const sections=document.querySelectorAll('[data-delivery-section]');
  if(sections.length){
    deliveryOpenSections=new Set([...sections].filter(section=>section.open).map(section=>section.dataset.deliverySection));
    deliveryOpenRecords=new Set([...document.querySelectorAll('[data-delivery-record]')].filter(record=>record.open).map(record=>record.dataset.deliveryRecord));
    deliveryOverviewOpen=document.querySelector('[data-delivery-overview]')?.open||false;
  }
}
function revealDeliveryIssues(issues){
  deliveryPackageIssues=[...new Set(issues.filter(Boolean))];
  const details=deliveryPackageIssues.join(' ');
  deliveryValues().information.interfaces.forEach((row,index)=>{
    if(!details.includes('接口')&&!details.includes('映射')&&!details.includes(row.method))return;
    deliveryOpenSections.add(`interface:${index}`);
    if(/结果码|resultCodes/.test(details))deliveryOpenSections.add(`interface:${index}:resultCodes:rules`);
  });
  for(const table of ['resultCodes','security']){
    const relevant=table==='resultCodes'?/结果码|resultCodes/.test(details):/安全|security/.test(details);
    if(!relevant)continue;
    const columns=DELIVERY_TABLES[table].columns;
    deliveryRows(table).forEach((row,index)=>{
      const incomplete=columns.some(column=>column.required&&(column.multiple||column.key==='methods'?!Array.isArray(row[column.key])||!row[column.key].length:!String(row[column.key]||'').trim()));
      if(incomplete)deliveryOpenRecords.add(`${table}:${index}`);
    });
  }
  if(/安全|security/.test(details))deliveryOpenSections.add('security');
  if(/密钥|key/.test(details)){
    deliveryOpenSections.add('keyReferences');
    deliveryValues().keyReferences.forEach((_,index)=>deliveryOpenRecords.add(`keyReferences:${index}`));
  }
}

function caseEvidence(c){
  const run=scenarioContext()?.run;
  return (run?.files||files()).filter(file=>file.kind==='uatEvidence'&&file.caseId===c.id
    &&(file.requestRevision||'')===(c.requestRevision||'')
    &&(file.executionId||'')===(c.execution?.id||'')
    &&file.uatFingerprint===(run?.uatEvidenceRevision||project().readiness?.uatEvidenceRevision));
}
function savedCaseRequest(c){
  const headers=Object.entries(c.request?.headers??{});
  return {body:editableCheckoutText(c.request?.body??{}),clientId:headers.find(([name])=>name.toLowerCase()==='client-id')?.[1]||''};
}
function caseRequestDraftKey(c){
  const context=scenarioContext();
  return context?scenarioDraftKey(context):c.id;
}
function caseRequestValues(c){
  const saved=savedCaseRequest(c);
  const baseline=JSON.stringify([project().revision,c.requestRevision,saved]);
  const cached=caseRequestDrafts.get(caseRequestDraftKey(c));
  return cached?.baseline===baseline?cached:{baseline,...saved};
}
function renderUatCaseWorkspace(list){
  const mixed=project().scope.paymentType==='mixed';
  const operations=CHECKOUT_METHODS.flatMap(capability=>{
    const matches=list.filter(item=>item.capability===capability);
    if (!mixed) return matches.slice(0,1);
    return [...new Map(matches.map(item=>[item.checkoutApi,item])).values()];
  });
  if(!operations.length)return scopeSaved()&&uatScopeMissing(project().scope).length?emptyState('请补充 UAT 验证范围','',btn('编辑验证范围','edit-uat-scope','','','secondary')):emptyState('当前没有收银台请求用例');
  const recent=c=>state.uatScenarioExecutions?.[c.id]||c.execution;
  const current=operations.find(c=>c.id===selectedCase)||operations[0];
  selectedCase=current.id;
  return `<div class="uat-grid interface-grid">
    <nav class="case-list interface-list" aria-label="${t('UAT 测试接口')}">${operations.map(c=>{
      const [status,color,symbol]=caseExecutionStatus({...c,execution:recent(c)});
      const active=c.id===selectedCase;
      return `<button type="button" class="case-list-item ${active?'active':''}" data-case="${esc(c.id)}" aria-pressed="${active}" ${busy?'disabled':''}>
        <span class="case-status-icon ${color}" aria-hidden="true">${icon(symbol)}</span>
        <span><strong>${esc([checkoutCaseTitle(c),mixed&&checkoutFamilyLabel(c)].filter(Boolean).join(' · '))}</strong><small class="case-list-state">${status}</small></span>
      </button>`;
    }).join('')}</nav>
    <div class="case-detail">${renderCase(current,null,{execution:recent(current)})}</div>
  </div>`;
}
function uatCase(id){return cases().find(item=>item.id===id);}
function scenarioRuns(){return project().uat?.runs||[];}
function runDetailKey(summary){return JSON.stringify([summary.id,summary.revision,summary.updatedAt,summary.active]);}
function currentRunDetail(){
  const summary=scenarioRuns().find(run=>run.id===selectedScenarioRun);
  return summary&&scenarioRunDetail?.key===runDetailKey(summary)?scenarioRunDetail:null;
}
function runCase(run,caseId){return run.cases.find(item=>item.id===caseId);}
function loadScenarioRun(refresh=false){
  if(activeStage!==UAT_STAGE||activeView!=='workflow'||uatMode!=='scenario'||busy)return;
  const summary=scenarioRuns().find(run=>run.id===selectedScenarioRun);
  if(!summary)return;
  const key=runDetailKey(summary);
  if(!refresh&&scenarioRunDetail?.key===key)return;
  const pending={key};
  scenarioRunDetail=pending;
  const version=selectionVersion;
  const complete=next=>{
    if(scenarioRunDetail!==pending||version!==selectionVersion)return;
    scenarioRunDetail={key,...next};
    if(currentRunDetail()&&activeStage===UAT_STAGE&&activeView==='workflow'&&uatMode==='scenario'&&!busy)render();
  };
  if(refresh)render();
  void api(`/api/uat/runs/${encodeURIComponent(summary.id)}`).then(({run})=>complete({run}),error=>complete({error:error.message}));
}
function scenarioContext(){
  if(activeStage!==UAT_STAGE||activeView!=='workflow'||uatMode!=='scenario')return null;
  const run=currentRunDetail()?.run;
  if(!run||!run.active)return null;
  const {scenario}=run;
  const index=scenario.steps.findIndex(step=>step.caseId===selectedScenarioStep);
  const item=runCase(run,selectedScenarioStep);
  return item&&index>=0?{run,scenario,index,item}:null;
}
function selectedUatCase(){
  const context=scenarioContext();
  return context?.item||(uatMode==='case'?uatCase(selectedCase):null);
}
function scenarioDraftKey(context){return `${context.run.id}/${context.item.id}`;}
function scenarioPreviewKey(context){
  const {run,scenario,index,item}=context;
  return JSON.stringify([run.id,item.id,item.requestRevision,project().readiness?.uatEvidenceRevision,
    ...scenario.steps.slice(0,index).map(({caseId})=>[caseId,runCase(run,caseId)?.execution?.id])]);
}
function loadScenarioPreview(refresh=false){
  const context=scenarioContext();
  if(!context||context.item.execution||busy||!uatRecordable())return;
  const key=scenarioPreviewKey(context);
  if(!refresh&&scenarioPreview?.key===key)return;
  const pending={key};
  scenarioPreview=pending;
  const version=selectionVersion;
  const {run,scenario,item}=context;
  if(refresh)render();
  const complete=next=>{
    if(scenarioPreview!==pending||version!==selectionVersion)return;
    const current=scenarioContext();
    const visible=current&&scenarioPreviewKey(current)===key;
    if(visible)captureDraft();
    scenarioPreview={key,...next};
    if(visible&&!busy)render();
  };
  void api(`/api/cases/${encodeURIComponent(item.id)}/chain-preview`,{...caseVersions(item),chain:{runId:run.id,scenarioId:scenario.id}})
    .then(data=>complete({data}),error=>complete({error:error.message}));
}
function currentScenarioPreview(context){
  return scenarioPreview?.key===scenarioPreviewKey(context)?scenarioPreview:null;
}
function scenarioBody(context,data){
  const saved=scenarioBodyDrafts.get(scenarioDraftKey(context));
  return saved?.revision===data.previewRevision?saved.body:editableCheckoutText(data.request.body);
}
function caseExecutionStatus(item){
  if(item?.id&&executingCaseId===item.id)return [t('发送中'),'blue','clock'];
  if(!item?.execution)return [t('待执行'),'','circle'];
  if(!hasHttpResponse(item))return [t('未收到响应'),'red','info'];
  const code=item.execution.statusCode;
  return [`HTTP ${code}`,code>=400?'red':code>=200&&code<300?'green':'blue','document'];
}
function checkoutFamilyLabel(item){
  const api=normalizeCheckoutApi(item?.checkoutApi);
  if (api==='card-api') return t('卡');
  if (api==='apm') return t('非卡');
  return '';
}
function checkoutCaseTitle(item){
  const label=CHECKOUT_OPERATIONS[item?.capability]?.label;
  return label&&(!item.title||item.title===label)?t(label):item?.title;
}
function scenarioLabel(scenario){
  const first=uatCase(scenario.steps?.[0]?.caseId);
  const family=project().scope.paymentType==='mixed' && checkoutFamilyLabel(first||scenario);
  const operations=Object.values(CHECKOUT_OPERATIONS).map(operation=>operation.label);
  const steps=scenario.title?.split(' → ');
  const title=steps?.length&&steps.every(label=>operations.includes(label))?steps.map(label=>t(label)).join(' → '):scenario.title;
  return [title,family,scenario.retiredLabel].filter(Boolean).join(' · ');
}
function scenarioRunState(run){
  if(run.legacy)return t('历史导入');
  if(run.executedSteps===run.totalSteps)return t('已执行');
  return run.active?t('进行中'):t('历史记录');
}
function renderScenarioRun(scenarioRun){
  const detail=currentRunDetail();
  if(detail?.error)return `${notice(esc(translateError(detail.error)),'warning')}${btn('重新加载运行记录','reload-scenario-run','refresh','','secondary')}`;
  if(!detail?.run)return `<p class="field-hint" role="status">${t('正在加载运行记录…')}</p>`;
  const run=detail.run;
  const {scenario}=run;
  if(!scenario.steps.some(step=>step.caseId===selectedScenarioStep))selectedScenarioStep=scenario.steps[0]?.caseId||'';
  const selected=runCase(run,selectedScenarioStep);
  const context=scenarioContext();
  const next=context&&scenario.steps[context.index+1];
  const evidence=run.files?.find(file=>file.id===selected?.evidenceFileId);
  return `<div class="scenario-run-meta">${statusTag(scenarioRunState(scenarioRun),scenarioRun.active?'blue':'')}
    <p class="field-hint">${esc(msg('已执行 {0} / {1} 步',scenarioRun.executedSteps,scenarioRun.totalSteps))}</p>
  </div>
  <div class="uat-grid scenario-grid">
    <nav class="case-list scenario-steps" aria-label="${t('场景执行步骤')}">
      <ol>${scenario.steps.map((step,index)=>{
        const item=runCase(run,step.caseId);
        const active=step.caseId===selectedScenarioStep;
        const [status,color]=caseExecutionStatus(item);
        return `<li><button type="button" class="case-list-item ${active?'active':''}" data-scenario-step="${esc(step.caseId)}" ${active?'aria-current="step"':''} ${busy?'disabled':''}>
          <span class="scenario-step-number">${index+1}</span><span><strong>${esc(checkoutCaseTitle(item)||step.caseId)}</strong>${statusTag(status,color)}</span>
        </button></li>`;
      }).join('')}</ol>
    </nav>
    <div class="case-detail">${selected?renderCase(selected,context,{readOnly:!context,evidence}):emptyState('请选择串联步骤')}
      ${next&&hasHttpResponse(selected)?`<div class="case-save-row"><button type="button" class="btn btn-secondary btn-small" data-scenario-step="${esc(next.caseId)}" ${busy?'disabled':''}>${t('下一步骤')}${icon('arrow')}</button></div>`:''}
    </div>
  </div>`;
}
function renderUatScenarioWorkspace(){
  const current=project().uat?.scenarios||[];
  const catalog=new Map(current.map(scenario=>[scenario.id,scenario]));
  const runs=scenarioRuns();
  for(const run of runs)if(!catalog.has(run.scenarioId))catalog.set(run.scenarioId,{...run.scenario,retiredLabel:t('历史')});
  if(!catalog.size)return emptyState('当前没有可串联的场景','请在接入范围中选择支付及至少一项后续交易能力。');
  if(!catalog.has(selectedScenario))selectedScenario=catalog.keys().next().value;
  const available=runs.filter(run=>run.scenarioId===selectedScenario).sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));
  const run=available.find(item=>item.id===selectedScenarioRun)||available[0];
  selectedScenarioRun=run?.id||'';
  const canStart=current.some(scenario=>scenario.id===selectedScenario)&&uatRecordable();
  return `<div class="scenario-run-toolbar">
    <div class="field"><label for="uat-scenario">${t('串联场景')}</label><select id="uat-scenario" ${busy?'disabled':''}>${[...catalog].map(([id,scenario])=>`<option value="${esc(id)}" ${id===selectedScenario?'selected':''}>${esc(scenarioLabel(scenario))}</option>`).join('')}</select></div>
      <div class="field"><label for="uat-scenario-run">${t('运行记录')}</label><select id="uat-scenario-run" ${busy||!available.length?'disabled':''}>${available.length?available.map((item,index)=>`<option value="${esc(item.id)}" ${item.id===selectedScenarioRun?'selected':''}>${esc([msg('第 {0} 次运行',available.length-index),niceDate(item.createdAt),scenarioRunState(item)].join(' · '))}</option>`).join(''):`<option>${t('暂无运行记录')}</option>`}</select></div>
    <div class="scenario-run-actions">
      ${btn('新建运行','new-scenario-run','plus',busy||!canStart?'disabled':'','secondary')}
      ${btn('导出本次运行 ZIP','export-scenario-run','download',busy||!run?.canExport?'disabled':'','primary')}
    </div>
  </div>${run?renderScenarioRun(run):emptyState('暂无运行记录',canStart?'':'确认开发交付后可新建运行。')}`;
}
function renderUatRequestRoute(){
  const description=t('UAT 工作台向 Antom 沙箱网关发送请求，网关调用 iPay 内部系统。iPay 将标准请求交给反接平台，平台调用 Adapter JAR 中的渠道 SPI 完成适配，再将机构报文发往外部收单机构系统。');
  const glyph=(name,x,y)=>`<path class="uat-route-glyph" d="${paths[name]}" transform="translate(${x} ${y})"/>`;
  const station=(name,label,x,y,compact=false)=>`<g transform="translate(${x} ${y})">
    <rect class="uat-route-tile" x="-20" y="-20" width="40" height="40" rx="10"/>
    ${glyph(name,-12,-12)}
    <text x="${compact?36:0}" y="${compact?5:52}" text-anchor="${compact?'start':'middle'}">${esc(t(label))}</text>
  </g>`;
  const jar=(x,y,width)=>`<g class="uat-route-artifact" transform="translate(${x} ${y})">
    <rect class="uat-route-jar" width="${width}" height="44" rx="8"/>
    ${glyph('package',12,10)}
    <text class="uat-route-jar-label" x="46" y="28">Adapter JAR</text>
  </g>`;
  const diagram=(layout,viewBox,content)=>`<svg class="uat-route-diagram uat-route-${layout}" viewBox="${viewBox}" role="img" aria-label="${description}">${content}</svg>`;
  return `<figure class="uat-request-route" aria-labelledby="uat-request-route-title">
    <figcaption id="uat-request-route-title" class="visually-hidden">${t('UAT 请求链路')}</figcaption>
    ${diagram('wide','0 0 1080 80',`
      <rect class="uat-route-platform" x="644" y="2" width="190" height="76" rx="9"/>
      <path class="uat-route-link" d="M153 44h38m-6-4 6 4-6 4 M353 44h38m-6-4 6 4-6 4"/>
      <path class="uat-route-link uat-route-link-active" d="M571 44h72m-6-4 6 4-6 4 M834 44h44m-6-4 6 4-6 4"/>
      ${station('terminal','UAT 工作台',23,44,true)}
      ${station('shield','Antom 网关',220,44,true)}
      ${station('grid','iPay 内部系统',424,44,true)}
      <text class="uat-route-platform-label" x="739" y="23" text-anchor="middle">${t('反接平台')}</text>
      ${jar(658,28,162)}
      ${station('globe','外部收单机构系统',907,44,true)}
    `)}
    ${diagram('compact','0 0 320 356',`
      <rect class="uat-route-platform" x="4" y="180" width="312" height="112" rx="14"/>
      <path class="uat-route-link" d="M38 48V62m-4-5 4 5 4-5 M38 110V124m-4-5 4 5 4-5"/>
      <path class="uat-route-link uat-route-link-active" d="M38 172V218m-4-6 4 6 4-6 M38 262V310m-4-6 4 6 4-6"/>
      ${station('terminal','UAT 工作台',38,24,true)}
      ${station('shield','Antom 网关',38,86,true)}
      <text class="uat-route-note" x="${getLocale()==='en'?204:178}" y="91">${t('沙箱请求入口')}</text>
      ${station('grid','iPay 内部系统',38,148,true)}
      <text class="uat-route-platform-label" x="74" y="205">${t('反接平台')}</text>
      ${jar(14,218,292)}
      <text class="uat-route-note" x="74" y="282">${t('渠道 SPI · 报文适配')}</text>
      ${station('globe','外部收单机构系统',38,334,true)}
    `)}
  </figure>`;
}
function renderNotificationUat(tasks) {
  const ready = project().readiness.uatReady;
  const recorded = tasks.filter(task => task.evidence).length;
  const complete = project().readiness.uat;
  return `<div class="card-body">
    <div class="subsection-heading"><h3>${t('机构通知验证')}</h3>${statusTag(msg('{0} / {1} 已登记',recorded,tasks.length))}</div>
    ${ready ? '' : notice(project().readiness.delivery ? '收到 Antom 的沙箱就绪文件后，请交给 Skill 导入本流程。' : '请先完成制品交付。')}
    <ul class="file-downloads">${tasks.map(task => `<li class="file-row"><div class="file-row-main">
      <strong>${esc(t(task.title))}</strong><small>${esc(task.method)}${task.evidence ? ' · '+esc(task.evidence.reference || task.evidence.traceId) : ''}</small></div>
      <button type="button" class="btn btn-secondary btn-small" data-notification-task="${esc(task.id)}" ${!ready||busy?'disabled':''}>${t(task.evidence?'查看或更新':'登记凭据')}</button></li>`).join('')}</ul>
    ${errorBox()}</div>${footer(btn(complete?'导出 Antom 复核包':'打包已登记凭据','export-uat-results','download',!recorded?'disabled':''),
      project().uat.exportedAt ? btn('登记 Antom 复核结论','next-stage','arrow','','secondary') : '')}`;
}

function showNotificationEvidence(id) {
  const task = project().uat.notifications.find(item => item.id === id);
  if (!task?.context) return;
  const previous = task.evidence || {};
  const format = value => typeof value === 'string' ? value : value ? JSON.stringify(value,null,2) : '';
  modalReturnFocus=document.activeElement;
  modalRoot.innerHTML=`<div class="modal-backdrop" data-close-modal><section class="modal mapping-import-modal" role="dialog" aria-modal="true" aria-labelledby="evidence-title">
    <div class="modal-heading"><h2 id="evidence-title">${esc(t(task.title))}</h2><button type="button" class="icon-button" data-close-modal aria-label="${t('关闭')}">${icon('close')}</button></div>
    <form id="notification-evidence-form" class="form-stack"><div class="field"><label for="evidence-source">${t('凭据来源')}</label>
      <select id="evidence-source"><option value="institution">${t('机构通知记录')}</option><option value="antom-receipt">${t('Antom 验证回执')}</option></select></div>
      <div data-evidence-institution class="form-stack">${textarea('evidence-notification','脱敏通知报文',format(previous.notification),{rows:5})}
        ${textarea('evidence-ack','实际 ACK',format(previous.acknowledgement),{rows:2})}${input('evidence-trace','Trace ID',previous.traceId)}</div>
      <div data-evidence-receipt>${input('evidence-reference','Antom 验证回执编号',previous.reference)}</div>
      <div class="inline-error" data-evidence-error role="alert"></div>
      <div class="mapping-import-actions"><button type="button" class="btn btn-secondary" data-close-modal>${t('取消')}</button><button type="submit" class="btn btn-primary">${t('保存凭据')}</button></div>
    </form></section></div>`;
  const form=modalRoot.querySelector('form');
  const source=form.querySelector('#evidence-source');
  source.value=previous.source || 'institution';
  const showSource=()=>{
    form.querySelector('[data-evidence-institution]').hidden=source.value!=='institution';
    form.querySelector('[data-evidence-receipt]').hidden=source.value!=='antom-receipt';
  };
  source.addEventListener('change',showSource);
  showSource(); source.focus();
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    const button=form.querySelector('[type="submit"]');
    if(button.disabled)return;
    button.disabled=true;
    const evidence = {source:source.value, taskId:id, expectedEvidenceId:previous.id || '', context:task.context};
    if(source.value==='institution') Object.assign(evidence,{notification:form.elements['evidence-notification'].value,
      acknowledgement:form.elements['evidence-ack'].value, traceId:form.elements['evidence-trace'].value});
    else evidence.reference=form.elements['evidence-reference'].value;
    try {
      const updated=await requestApi(projectUrl('/api/uat/notification-evidence',task.context.projectId), evidence);
      if(selectedProjectId===task.context.projectId){applyState(updated);render();}
      if(form.isConnected)closeModal();
      toast('通知凭据已保存');
    } catch(error){form.querySelector('[data-evidence-error]').textContent=translateError(error.message);}
    finally{button.disabled=false;}
  });
}

function renderUat(){
  if(project().uat?.notifications?.length) return cardHeading('UAT 验证') + renderUatRange() + renderNotificationUat(project().uat.notifications);
  const list=cases().filter(c=>CHECKOUT_METHODS.includes(c.capability));
  const recorded=Math.min(list.length,project().readiness?.executedCases??list.filter(c=>c.execution).length);
  const canExport=project().readiness?.uatRunExportable??recorded>0;
  const modes = [['case','单接口'],['scenario','场景串联']].map(([value,label]) =>
    `<button type="button" data-uat-mode="${value}" aria-pressed="${uatMode===value}" ${busy?'disabled':''}>${t(label)}</button>`).join('');
  return `${cardHeading('UAT 验证',{actions:`<div class="work-item-tabs" role="group" aria-label="${t('UAT 执行方式')}">${modes}</div>`})}
    <div class="card-body uat-body">
      <div class="uat-toolbar">
        ${renderUatRange()}
        <div class="uat-mode-actions">
          ${uatMode==='case'&&list.length?`<div class="uat-summary">
            <span>${t('已执行')} <strong>${recorded} / ${list.length}</strong></span>
            <div class="uat-progress" role="progressbar" aria-label="${t('UAT 已执行接口')}" aria-valuenow="${recorded}" aria-valuemin="0" aria-valuemax="${list.length}"><div style="width:${recorded/list.length*100}%"></div></div>
          </div>`:''}
          <button type="button" class="btn btn-secondary btn-small" data-action="export-uat-results" title="${t('按接口打包最近一次执行记录')}" ${!canExport||busy?'disabled':''}>${icon('download')}${t('打包 UAT 结果')}</button>
        </div>
      </div>
      ${renderUatRequestRoute()}
      ${uatMode==='scenario'?renderUatScenarioWorkspace():renderUatCaseWorkspace(list)}
      ${project().uat?.exportedAt?`<div class="quiet-note">${icon('check')}${t('Antom 复核包已导出')} · ${niceDate(project().uat.exportedAt)}</div>`:''}
    </div>
    ${footer(btn('Antom 复核','next-stage','arrow',!project().readiness?.uat||!project().uat?.exportedAt?'disabled':''),btn('返回制品交付','prev-stage','back','','secondary'))}`;
}
function checkoutRequestApi(c){
  return normalizeCheckoutApi(c.checkoutApi||project().uat?.checkoutApi||'');
}
function checkoutSelect(id,label,choices,selected,disabled){
  if(!choices.length)return '';
  const hasSelection=choices.some(([key])=>key===selected);
  return `<div class="field"><label for="${id}">${t(label)}</label><select id="${id}" ${disabled?'disabled':''}>
    ${hasSelection?'':`<option value="" selected disabled>${t('请选择')}</option>`}
    ${choices.map(([key,text])=>`<option value="${esc(key)}" ${key===selected?'selected':''}>${esc(t(text))}</option>`).join('')}
  </select></div>`;
}
function checkoutCurrency(body){
  return body?.paymentAmount?.currency??body?.refundAmount?.currency??body?.captureAmount?.currency;
}
function checkoutAuthentication(body){
  const required=body?.paymentMethod?.paymentMethodMetaData?.is3DSAuthentication;
  return required===true?'3d':required===false?'2d':'';
}
function checkoutCaptureMode(body){
  return body?.paymentFactor?.captureMode==='MANUAL'?'auth_capture':'sales';
}
function checkoutPaymentMode(body){
  const method=body?.paymentMethod;
  if(method&&Object.hasOwn(method,'paymentMethodId'))return 'token';
  return method?.paymentMethodMetaData?.isCardOnFile===true?'merchant-stored':'regular';
}
function checkoutStorageMode(body){
  return body?.paymentMethod?.paymentMethodMetaData?.tokenize===true?'store':'no-store';
}
function checkoutRequestOptions(c,body,disabled){
  if(!body)return '';
  const scope=project().scope||{};
  const currencyChoices=(scope.currencies||[]).map(code=>[code,code]);
  const currency=checkoutCurrency(body);
  const currencyOption=checkoutSelect('checkout-currency','交易币种',currencyChoices,currency,disabled);
  if(['refund','capture'].includes(c.capability)&&body[`${c.capability}Amount`]){
    const {capability}=c;
    const label=CHECKOUT_OPERATIONS[capability].label;
    return `<div class="checkout-request-options" role="group" aria-label="${t('场景选项')}">
      ${currencyOption}
      <div class="checkout-value-option">
        ${input(`checkout-${capability}-amount`,`${label}金额（最小货币单位）`,body[`${capability}Amount`].value??'',{disabled,attrs:'inputmode="numeric"'})}
        <button type="button" class="btn btn-secondary btn-small" data-action="apply-checkout-${capability}" ${disabled?'disabled':''}>${t('应用')}</button>
      </div>
    </div>`;
  }
  if(c.capability!=='pay'||body.productCode!=='CASHIER_PAYMENT'||!body.paymentMethod||!body.paymentAmount||!body.order?.orderAmount)return '';
  const api=checkoutRequestApi(c);
  if(api==='card-api'&&body.paymentMethod.paymentMethodType==='CARD'&&body.paymentMethod.paymentMethodMetaData){
    const auth=[['2d','强制 2D'],['3d','强制 3D']].filter(([key])=>scope.authenticationModes?.includes(key));
    const captureMode=checkoutCaptureMode(body);
    const modes=[['sales','自动请款']];
    if(scope.transactionModes?.includes('auth_capture')||captureMode==='auth_capture')modes.push(['auth_capture','手动请款']);
    const regions=checkoutRegions.map(({id,label,currency})=>[id,`${t(label)} · ${currency}`]);
    const terms=scope.installments?.supported?scope.installments.terms||[]:[];
    const installments=terms.length?[['','不分期'],...terms.map(term=>[String(term),msg('{0} 期',term)])]:[];
    return `<div class="checkout-request-options" role="group" aria-label="${t('场景选项')}">
      ${checkoutSelect('checkout-payment-mode','交易模式',checkoutPaymentModes,checkoutPaymentMode(body),disabled)}
      ${checkoutSelect('checkout-card-storage','存卡',checkoutStorageModes,checkoutStorageMode(body),disabled)}
      ${checkoutSelect('checkout-authentication','认证方式',auth,checkoutAuthentication(body),disabled)}
      ${checkoutSelect('checkout-transaction-mode','请款模式',modes,captureMode,disabled)}
      ${checkoutSelect('checkout-region','收单区域',regions,body.merchantRegion,disabled)}
      ${currencyOption}
      ${checkoutSelect('checkout-installment','分期',installments,String(body.creditPayPlan?.installmentNum??''),disabled)}
    </div>`;
  }
  if(api==='apm'&&body.paymentMethod.paymentMethodType!=='CARD'){
    const code=typeof body.paymentMethod.paymentMethodType==='string'?body.paymentMethod.paymentMethodType:'';
    return `<div class="checkout-request-options" role="group" aria-label="${t('场景选项')}">
      <div class="checkout-value-option">
        ${input('checkout-apm-method','APM 支付方式编码',code.startsWith('<')?'':code,{maxLength:64,disabled,attrs:'spellcheck="false" autocapitalize="characters"'})}
        <button type="button" class="btn btn-secondary btn-small" data-action="apply-checkout-apm" ${disabled?'disabled':''}>${t('应用')}</button>
      </div>
      ${currencyOption}
    </div>`;
  }
  return currencyOption?`<div class="checkout-request-options" role="group" aria-label="${t('场景选项')}">${currencyOption}</div>`:'';
}
function readCheckoutBody(text){
  try{
    const parsed=JSON.parse(text);
    return parsed&&typeof parsed==='object'&&!Array.isArray(parsed)?parsed:null;
  }
  catch{return null;}
}
function editableCheckoutText(body){
  return JSON.stringify(splitCheckoutTestData(body,{forSave:true}).body,null,2);
}
function safeCheckoutDraft(text,fallback){
  const body=readCheckoutBody(text);
  return body?editableCheckoutText(body):fallback;
}
function checkoutCurrencyMismatch(body){
  const configured=project().scope?.currencies||[];
  const currency=checkoutCurrency(body);
  return configured.length&&typeof currency==='string'&&currency&&!configured.includes(currency)
    ?msg('报文币种 {0} 超出接入范围，仅用于自测。',currency):'';
}
function checkoutCurrencyNote(c,body){
  if(!['pay','refund','capture'].includes(c.capability))return '';
  const message=checkoutCurrencyMismatch(body);
  return `<p class="field-hint checkout-currency-note" data-checkout-currency aria-live="polite" ${message?'':'hidden'}>${esc(message)}</p>`;
}
function runCredentialScope(c,context,previewRevision){
  return JSON.stringify([selectedProjectId,context?.run.id,c.id,c.requestRevision,project().readiness?.uatEvidenceRevision,previewRevision]);
}
const checkoutRequestTimeFormatter=new Intl.DateTimeFormat('en-GB',{
  timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',
  hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23',
});
function formatCheckoutRequestTime(timestamp){
  const {year,month,day,hour,minute,second}=Object.fromEntries(checkoutRequestTimeFormatter.formatToParts(Number(timestamp))
    .map(({type,value})=>[type,value]));
  return `${year}-${month}-${day} ${hour}:${minute}:${second} ${t('北京时间')}`;
}
function renderSigningCredentials(c,clientId,context,previewRevision,chainReady){
  const scope=runCredentialScope(c,context,previewRevision);
  return `<div class="request-signing" role="group" aria-label="${t('请求签名')}" data-signing-scope="${esc(scope)}">
    ${input('case-client-id','Client-Id',clientId,{maxLength:128,disabled:busy,attrs:'spellcheck="false" autocapitalize="off"'})}
    <div class="field">
      <div class="request-signature-label"><label for="case-signature">Signature</label>
        <button type="button" id="case-copy-signing" data-action="copy-checkout-signing" ${busy||!chainReady?'disabled':''}>${icon('copy')}${t('复制待签名串')}</button>
      </div>
      <input id="case-signature" name="case-signature" type="password" maxlength="4096" autocomplete="off"
        spellcheck="false" autocapitalize="off" ${busy?'disabled':''}>
    </div>
    <div class="request-signing-time field">
      <label for="case-request-time">Request-Time</label>
      <output id="case-request-time" aria-live="off">${formatCheckoutRequestTime(Date.now())}</output>
    </div>
  </div>`;
}
function retainSigningCredentials(previous,current){
  if(!current||current.dataset.signingScope!==previous.dataset.signingScope)return;
  const [oldTime,time]=[previous,current].map(section=>section.querySelector('#case-request-time'));
  const requestTime=oldTime.dataset.requestTime;
  if(!requestTime)return;
  time.value=formatCheckoutRequestTime(requestTime);
  time.dataset.requestTime=requestTime;
  current.querySelector('#case-signature').value=previous.querySelector('#case-signature').value;
}
function renderChainStatus(context,preview){
  if(preview?.error)return `<div class="scenario-references">${notice(esc(translateError(preview.error)),'warning')}${btn('重新加载串联报文','reload-chain-preview','refresh','','secondary')}</div>`;
  if(!preview?.data)return `<p class="field-hint request-caption" role="status">${t('正在准备串联报文…')}</p>`;
  const reasons={'not-executed':'请先执行','no-response':'未收到 HTTP 响应','different-scenario':'请在当前场景重新执行','stale-execution':'前序执行记录已更新，请重新执行'};
  const blockers=preview.data.chain.blockers||[];
  return blockers.length?notice(blockers.map(({caseId,reason})=>esc(msg('{0}「{1}」',t(reasons[reason]||'请检查前序步骤'),checkoutCaseTitle(runCase(context.run,caseId))||caseId))).join(t('；')),'warning'):'';
}
function renderChainBindings(context,preview){
  if(!preview?.data)return '';
  const {data}=preview;
  const bindings=data.chain.bindings||[];
  const missing=data.chain.missing||[];
  return `${bindings.length?`<details class="scenario-references">
    <summary>${t('前序字段引用')}</summary>
    <ul class="scenario-binding-list">${bindings.map(binding=>`<li>
      <code>${esc(binding.targetPath)}</code><span>${esc(checkoutCaseTitle(runCase(context.run,binding.fromCaseId))||binding.fromCaseId)} · ${t(binding.source==='request'?'请求':'响应')} <code>${esc(binding.resolvedSourcePath||binding.sourcePath)}</code></span>
      <strong>${binding.value==null?t('未获取'):esc(binding.value)}</strong>
    </li>`).join('')}</ul>${btn('刷新引用','reload-chain-preview','refresh','','secondary')}
  </details>`:''}
    ${missing.length&&!data.chain.blockers?.length?`<p class="field-hint">${msg('在请求报文中补齐 {0}。',missing.map(path=>`<code>${esc(path)}</code>`).join(t('、')))}</p>`:''}`;
}
function renderHeaderTable(rows){
  return `<table class="request-header-table">
    <thead><tr><th scope="col">${t('名称')}</th><th scope="col">${t('值')}</th></tr></thead>
    <tbody>${rows.map(([name,value])=>`<tr><td><code>${esc(name)}</code></td><td><code>${esc(Array.isArray(value)?value.join('\n'):value)}</code></td></tr>`).join('')}</tbody>
  </table>`;
}
function renderRecordHeaders(label,headers){
  const rows=Object.entries(headers??{});
  return `<details class="record-headers"><summary>${label}${headers?` <span class="record-header-count">(${rows.length})</span>`:''}</summary>
    ${rows.length?renderHeaderTable(rows):`<p class="field-hint">${t(headers?'无':'未记录')}</p>`}
  </details>`;
}
function renderCheckoutControls(c,body,disabled){
  const options=checkoutRequestOptions(c,body,disabled);
  const replaceId=checkoutRequestIdTarget(c.capability,body);
  if(!options&&!replaceId)return '';
  return `<div class="request-options">
    <div class="request-options-heading">${options?`<h4>${t('报文选项')}</h4>`:''}
      ${replaceId?`<label class="inline-choice" title="${t('复制待签名串时更换本次请求号')}"><input type="checkbox" id="checkout-auto-request-id" ${autoRequestIdProjects.has(selectedProjectId)?'checked':''} ${disabled?'disabled':''}>${t('自动更换请求号')}</label>`:''}
    </div>
    ${options}
  </div>${checkoutCurrencyNote(c,body)}`;
}
function renderCaseRequest(c,context){
  const d=caseRequestValues(c);
  const url=checkoutSandboxUrl(c.capability);
  const executing=executingCaseId===c.id;
  const preview=context&&currentScenarioPreview(context);
  const chainReady=!context||Boolean(preview?.data&&!preview.data.chain.blockers?.length);
  const canSend=uatRecordable()&&chainReady;
  const bodyText=context&&preview?.data?scenarioBody(context,preview.data):d.body;
  const body=readCheckoutBody(bodyText);
  const bodyDisabled=busy||Boolean(context&&!preview?.data);
  const editorScope=runCredentialScope(c,context,preview?.data?.previewRevision);
  return `<form id="case-request-form" data-case-id="${esc(c.id)}" aria-label="${t('测试请求')}" aria-busy="${executing}" novalidate>
    <div class="request-url" role="group" aria-label="${t('请求地址')}">
      <span class="http-method">POST</span>
      <code id="case-request-url">${esc(url)}</code>
      <span class="request-environment">${t('线上沙箱')}</span>
    </div>
    ${renderSigningCredentials(c,d.clientId,context,preview?.data?.previewRevision,chainReady)}
    ${context?renderChainStatus(context,preview):''}
    <div class="request-body">
      ${context?renderChainBindings(context,preview):''}
      ${c.contractStatus==='pending'&&c.contractRequirements?.length?`<p class="field-hint request-caption">${esc(c.contractRequirements.map(requirement=>t(requirement)).join(' '))}</p>`:''}
      <div class="case-request-field">
        ${renderJsonEditor(context?'case-scenario-body':'case-request-body',bodyText,{rows:13,disabled:bodyDisabled,scope:editorScope})}
      </div>
      <div data-checkout-controls>${renderCheckoutControls(c,body,bodyDisabled)}</div>
    </div>
    <div class="case-save-row case-request-actions">
      ${btn('恢复示例','reset-case-request','refresh','','ghost')}
      ${!uatRecordable()?`<span class="field-hint">${t(project().readiness?.delivery?'请更新当前制品的沙箱就绪信息。':'请先完成制品交付。')}</span>`:''}
      ${context?'':btn('保存请求','save-case-request','','','secondary')}
      <button type="submit" class="btn btn-primary" id="case-send" ${busy||!canSend?'disabled':''}>${executing?`<span class="spinner" aria-hidden="true"></span>${t('正在发送…')}`:t('发送请求')}</button>
    </div>
  </form>`;
}
function renderRecordPayload(side, body, headers, note=''){
  const label=t(side==='request'?'请求报文':'响应报文');
  const text = body == null ? '' : typeof body === 'string' ? body : JSON.stringify(body, null, 2);
  return `<section class="execution-body execution-${side}"><h5>${label}</h5>
    ${text ? `<pre tabindex="0" aria-label="${label}"><code>${esc(text)}</code></pre>` : `<p class="record-empty">${t(side==='request'?'无请求正文':'空响应')}</p>`}
    ${note?`<p class="record-note">${t(note)}</p>`:''}
    ${renderRecordHeaders(t(side==='request'?'请求头':'响应头'), headers)}</section>`;
}
function renderCaseExecution(c,evidence){
  const execution=c.execution;
  const sending=executingCaseId===c.id;
  if(!execution&&!sending)return '';
  const request=execution?.request;
  const hasResponse=hasHttpResponse(c);
  const traceId=execution?.traceId??c.traceId;
  const [status,responseTone]=caseExecutionStatus(c);
  const timestamp = execution?.executedAt ? new Date(execution.executedAt).getTime() : NaN;
  return `<section class="case-execution" aria-labelledby="case-execution-heading" aria-busy="${sending}">
    <div class="case-execution-header"><h4 id="case-execution-heading" tabindex="-1">${t('执行记录')}</h4>
      ${execution&&!sending?`<span class="case-http-meta">
        ${statusTag(status,responseTone)}
        ${execution.durationMs!=null?`<span>${esc(execution.durationMs)} ${t('毫秒')}</span>`:''}
        ${Number.isFinite(timestamp)?`<time datetime="${esc(execution.executedAt)}">${esc(formatCheckoutRequestTime(timestamp))}</time>`:''}
      </span>`:''}
    </div>
    ${sending?`<p class="field-hint" role="status">${t('等待沙箱响应…')}</p>`:`
      ${request||traceId?`<dl class="execution-meta">
        ${request?`<dt>${t('请求地址')}</dt><dd class="record-url"><span class="http-method">${esc(request.method||'POST')}</span><code>${esc(request.url||'—')}</code></dd>`:''}
        ${traceId?`<dt>Trace ID</dt><dd class="case-trace"><code>${esc(traceId)}</code>
          <button type="button" class="record-copy" data-copy-text="${esc(traceId)}" aria-label="${t('复制 Trace ID')}" title="${t('复制 Trace ID')}">${icon('copy')}</button></dd>`:''}
      </dl>`:''}
      <div class="execution-payloads">
        ${request?renderRecordPayload('request',request.body,request.headers):''}
        ${hasResponse?renderRecordPayload('response',execution.body,execution.responseHeaders,execution.truncated?'响应已截断':'')
          :`<div class="execution-body execution-response"><h5>${t('响应报文')}</h5><p class="execution-error">${esc(translateError(execution.errorMessage||'未收到 HTTP 响应。'))}</p></div>`}
      </div>
      ${evidence?`<a class="file-link execution-evidence" href="${safeHref(evidence.url)}" download>${esc(evidence.name)}</a>`:''}
    `}
  </section>`;
}
function renderCase(c,context,{readOnly=false,evidence,execution=c.execution}={}){
  const expected=c.expected&&typeof c.expected==='object'?JSON.stringify(c.expected,null,2):c.expected;
  const recorded={...c,execution};
  const showRequest=!readOnly&&(!context||!c.execution);
  return `<div class="case-detail-header">
    <h3>${esc(checkoutCaseTitle(c))}</h3>
    ${showRequest&&execution?btn('查看执行记录','show-execution','document','','ghost btn-small'):''}
  </div>
  ${!readOnly&&(c.description||expected||c.preconditions?.length)?`<details class="case-preconditions"><summary>${t('用例说明')}</summary>
    ${c.description?`<p>${esc(c.description)}</p>`:''}
    ${expected?`<p>${esc(msg('预期：{0}',expected))}</p>`:''}
    ${c.preconditions?.length?`<ol>${c.preconditions.map(v=>`<li>${esc(v)}</li>`).join('')}</ol>`:''}
  </details>`:''}
  ${showRequest?renderCaseRequest(c,context):''}
  ${errorBox()}
  ${readOnly&&!execution?`<p class="field-hint">${t('本步骤未执行。')}</p>`:renderCaseExecution(recorded,evidence||caseEvidence(recorded).find(file=>file.id===c.evidenceFileId))}`;
}

function reviewValues(){
  if(!reviewDraft){
    const saved=project().review || {};
    reviewDraft={status:saved.status==='pending'?'':saved.status||'',reviewer:saved.reviewer||'',record:saved.record||'',
      notes:saved.notes||'',...(saved.receipt?{receipt:saved.receipt}:{})};
  }
  return reviewDraft;
}
async function previewReviewReceipt(file){
  if(!file)return;
  const flow=selectedProjectId;
  try{
    if(file.size>128*1024)throw new Error('复核回执不能超过 128 KB。');
    let value;
    try{value=JSON.parse((await file.text()).replace(/^\uFEFF/,''));}catch{throw new Error('请选择有效的 JSON 文件。');}
    if(flow!==selectedProjectId || activeView!=='workflow' || activeStage!==REVIEW_STAGE)return;
    const receipt=readReviewReceipt(value, project().reviewContext, project().spec.spi);
    reviewDraft={status:receipt.status, reviewer:receipt.reviewer,record:receipt.record,notes:receipt.notes,receipt};
    errorMessage='';render();
    document.getElementById('review-form-heading')?.focus();
    toast('已读取回执，请核对并保存');
  }catch(error){if(flow===selectedProjectId&&activeView==='workflow'&&activeStage===REVIEW_STAGE)formError(error.message);}
}
function renderReviewMaterials(reviewable){
  const readiness = project().readiness || {};
  const adapterReady = hasAdapterRecord();
  const packagedAt = project().uat?.exportedAt;
  const checks = [
    ['Adapter JAR', readiness.delivery ? '已交付' : adapterReady ? '已登记' : '待登记', readiness.delivery, 'package'],
    ['UAT 验证凭据', readiness.totalCases ? msg('{0} / {1} 项',readiness.formalEvidenceCases||0,readiness.totalCases) : '待验证', readiness.uat, 'checklist'],
    ['Antom 复核包', packagedAt ? '已导出' : '待导出', Boolean(packagedAt), 'folder'],
  ];
  return `<aside class="review-materials" aria-labelledby="review-materials-heading">
    <h3 id="review-materials-heading">${t('复核材料')}</h3>
    <ul class="review-checklist">${checks.map(([label,status,ready,symbol])=>
      `<li>${icon(symbol)}<span>${t(label)}</span><small>${ready?icon('check'):''}${esc(t(status))}</small></li>`).join('')}</ul>
    ${reviewable?'':`<a class="review-follow-up" href="${readiness.delivery?'#uat':'#delivery'}">${t(readiness.delivery?'前往 UAT 验证':'前往制品交付')}${icon('arrow')}</a>`}
  </aside>`;
}
function renderReviewRecord(r){
  if(!r.receipt)return `<fieldset class="choice-fieldset"><legend>${t('复核结果')}<span class="required-star" aria-hidden="true">*</span></legend>
      <div class="option-grid review-choices">${option('reviewStatus','approved','复核通过','',r.status==='approved')}${option('reviewStatus','changes_requested','需要补充','',r.status==='changes_requested')}</div>
    </fieldset>
    <div class="form-row">${input('reviewer','Antom 复核人',r.reviewer,{required:true,maxLength:160})}${input('reviewRecord','复核记录或工单编号',r.record,{required:true,maxLength:4096})}</div>
    ${textarea('reviewNotes','复核说明（选填）',r.notes,{rows:2})}`;
  return `<dl class="review-receipt-facts"><div><dt>${t('回执结论')}</dt><dd>${t(r.status==='approved'?'复核通过':'需要补充')}</dd></div>
    <div><dt>${t('Antom 复核人')}</dt><dd>${esc(r.reviewer)}</dd></div>
    <div><dt>${t('复核记录或工单编号')}</dt><dd>${esc(r.record)}</dd></div>
    ${r.notes?`<div><dt>${t('复核说明')}</dt><dd>${esc(r.notes)}</dd></div>`:''}
    ${r.receipt.affectedSpi?.length?`<div><dt>${t('待补充接口')}</dt><dd class="review-methods">${r.receipt.affectedSpi.map(method=>`<code>${esc(method)}</code>`).join('')}</dd></div>`:''}
  </dl><button type="button" class="btn btn-ghost btn-small review-manual" data-review-manual>${t('转为手动登记')}</button>`;
}
function renderReview(){
  const r=reviewValues();
  const {review,readiness,uat,reviewContext}=project();
  const reviewable=readiness?.uat&&Boolean(uat?.exportedAt);
  const savedStatus=readiness?.review?'复核通过':review?.status==='changes_requested'?'需要补充':'';
  const canImport=reviewable&&reviewContext?.uatPackageSha256;
  const history = (project().history || []).slice(0, 6);
  return `${cardHeading('Antom 复核',{actions:savedStatus?statusTag(savedStatus,readiness.review?'green':'orange'):''})}
    <form id="review-form" novalidate>
      <div class="card-body">
        <div class="review-workspace">
          ${renderReviewMaterials(reviewable)}
          <section class="review-record" aria-labelledby="review-form-heading">
            <div class="review-record-heading"><h3 id="review-form-heading" tabindex="-1">${t(r.receipt?'线下复核回执':'复核登记')}</h3>
              ${canImport?`<div class="review-record-actions">
                <button type="button" class="btn btn-ghost btn-small" data-copy-review-format>${icon('copy')}${t('复制回执格式')}</button>
                <button type="button" class="btn btn-secondary btn-small" data-select-review-receipt>${icon('upload')}${t('导入回执 JSON')}</button>
                <input type="file" id="review-receipt-file" hidden accept=".json,application/json"></div>`:''}
            </div>
            ${renderReviewRecord(r)}${errorBox()}
          </section>
        </div>
      </div>
      ${footer(`<button type="submit" class="btn btn-primary" ${busy||!reviewable?'disabled':''}>${t('保存复核记录')}</button>`,'',!reviewable?t('完成 UAT 并导出复核包后可保存。'):review?.confirmedAt?msg('上次登记 · {0}',niceDate(review.confirmedAt)):'')}
    </form>
    ${history.length?`<details class="review-history"><summary>${t('近期接入活动')}${icon('chevron')}</summary>
      <ol>${history.map(item=>`<li><time>${niceDate(item.time||item.at||item.timestamp||item.createdAt)}</time><span>${esc(item.message?formatDeliveryActivity(item.message,t,msg):item.description||item.action||item.type||t('更新接入记录'))}</span></li>`).join('')}</ol>
    </details>`:''}`;
}

function captureDraft(){
  if(!state.project)return;
  if(activeStage===SCOPE_STAGE){readScopeText();for(const key of ['institutionCode','displayName']){const field=document.querySelector(`[data-scope-field="${key}"]`);if(field)draft[key]=field.value;}}
  if(activeStage===DELIVERY_STAGE)captureDeliveryDraft();
  if(activeStage===UAT_STAGE){
    const c=selectedUatCase();
    if(c){
      const clientId=document.getElementById('case-client-id')?.value;
      if(clientId!==undefined){
        const request=caseRequestValues(c),saved=savedCaseRequest(c);
        const body=safeCheckoutDraft(document.getElementById('case-request-body')?.value,request.body);
        const key=caseRequestDraftKey(c);
        if(clientId!==saved.clientId||body!==saved.body)caseRequestDrafts.set(key,{baseline:request.baseline,clientId,body});
        else caseRequestDrafts.delete(key);
      }
      const context=scenarioContext();
      const preview=context&&currentScenarioPreview(context)?.data;
      const chainBody=document.getElementById('case-scenario-body')?.value;
      if(preview&&chainBody!==undefined){
        const key=scenarioDraftKey(context);
        const body=safeCheckoutDraft(chainBody,scenarioBody(context,preview));
        if(body!==editableCheckoutText(preview.request.body))scenarioBodyDrafts.set(key,{revision:preview.previewRevision,body});
        else scenarioBodyDrafts.delete(key);
      }
    }
  }
  if(activeStage===REVIEW_STAGE&&reviewDraft){for(const [id,key]of [['reviewer','reviewer'],['reviewRecord','record'],['reviewNotes','notes']])reviewDraft[key]=document.getElementById(id)?.value??reviewDraft[key];reviewDraft.status=document.querySelector('[name="reviewStatus"]:checked')?.value||reviewDraft.status;}
}

function safeHref(value){if(typeof value!=='string')return '#';try{const u=new URL(value,location.origin);return u.origin===location.origin&&['http:','https:'].includes(u.protocol)?esc(u.pathname+u.search):'#';}catch{return '#';}}
async function copy(value, message='已复制') {
  if (!value) return false;
  try {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(value);
    else {
      const previous = document.activeElement;
      const field = document.createElement('textarea');
      field.className = 'visually-hidden';
      field.value = value;
      document.body.append(field);
      try {
        field.select();
        if (!document.execCommand('copy')) throw new Error();
      } finally { field.remove(); previous?.focus({preventScroll:true}); }
    }
    toast(message);
    return true;
  } catch { toast('复制失败，请手动复制',true); return false; }
}
async function copyPrompt(text, message) {
  if (!text || await copy(text, message)) return;
  let dialog=modalRoot.querySelector('[role="dialog"]');
  if (!dialog) {
    modalReturnFocus=document.activeElement;
    modalRoot.innerHTML=`<div class="modal-backdrop" data-close-modal><section class="modal mapping-import-modal" role="dialog" aria-modal="true" aria-labelledby="prompt-copy-title">
      <div class="modal-heading"><h2 id="prompt-copy-title">${t('复制 Prompt')}</h2><button type="button" class="icon-button" data-close-modal aria-label="${t('关闭')}">${icon('close')}</button></div></section></div>`;
    dialog=modalRoot.querySelector('[role="dialog"]');
  }
  let field=dialog.querySelector('[data-prompt-fallback]');
  if(!field) {
    field=document.createElement('textarea');
    field.readOnly=true; field.rows=10; field.spellcheck=false;
    field.dataset.promptFallback=''; field.setAttribute('aria-label',t('手动复制 Prompt'));
    const wrap=document.createElement('div'); wrap.className='field'; wrap.append(field); dialog.append(wrap);
  }
  field.value=text; field.focus(); field.select();
}

async function showImplementationHandoff() {
  const selected = selectedProjectId;
  const handoff = await operation(() => api('/api/implementation-handoff'));
  if (!handoff || selected !== selectedProjectId || activeView !== 'workflow' || activeStage !== SCAFFOLD_STAGE) return;
  if (handoff.launchMode !== 'desktop') {
    formError('请重新启动本地工作台，然后选择桌面应用。');
    return;
  }
  implementationHandoff = {...handoff, projectId:selected};
  modalReturnFocus = app.querySelector('[data-action="implementation-handoff"]');
  modalRoot.innerHTML = `<div class="modal-backdrop" data-close-modal><section class="modal desktop-handoff" role="dialog" aria-modal="true" aria-labelledby="desktop-handoff-heading">
    <div class="modal-heading"><h2 id="desktop-handoff-heading">${t('选择桌面应用')}</h2><button type="button" class="icon-button" data-close-modal aria-label="${t('关闭')}">${icon('close')}</button></div>
    <fieldset class="desktop-apps" aria-label="${t('桌面应用')}">${handoff.tools.map(tool =>
      `<button type="button" class="desktop-app" data-launch-desktop="${esc(tool.id)}" ${tool.available?'':'disabled'}>
        <span>${esc(tool.label)}</span><span class="desktop-app-action">${tool.available?`${t('打开')} ${icon('external')}`:t('不可用')}</span>
      </button>`).join('')}</fieldset>
    <div class="desktop-directory"><div class="desktop-directory-heading"><strong>${t('工程目录')}</strong>
      <button type="button" class="icon-button" data-copy-project-directory aria-label="${t('复制工程目录')}" title="${t('复制工程目录')}">${icon('copy')}</button></div>
      <code>${esc(handoff.directory)}</code></div>
    <p data-desktop-status role="status"></p>
    ${handoff.prompt?`<button type="button" class="btn btn-ghost btn-small" data-copy-implementation hidden>${t('复制实现说明')}</button>`:''}
    <div data-desktop-error class="inline-error" role="alert"></div>
  </section></div>`;
  (modalRoot.querySelector('[data-launch-desktop]:enabled') || modalRoot.querySelector('[data-copy-project-directory]')).focus();
}

async function launchImplementationDesktop(button) {
  const session = implementationHandoff;
  if (!session || selectedProjectId !== session.projectId || session.launching) return;
  const tool = session.tools.find(item => item.id === button.dataset.launchDesktop && item.available);
  if (!tool) return;
  const group = button.closest('fieldset');
  const status = modalRoot.querySelector('[data-desktop-status]');
  const errorBox = modalRoot.querySelector('[data-desktop-error]');
  const copyInstructions = modalRoot.querySelector('[data-copy-implementation]');
  session.launching = true;
  group.disabled = true;
  if (document.activeElement === document.body) modalRoot.querySelector('[data-copy-project-directory]').focus({preventScroll:true});
  status.textContent = msg('正在打开 {0}…',tool.label);
  errorBox.textContent = '';
  if (copyInstructions) copyInstructions.hidden = true;
  try {
    const result = await api('/api/implementation-desktop',{tool:tool.id,requestId:session.requestId});
    if (implementationHandoff !== session) return;
    if (result?.launched !== true || !['project','app'].includes(result.mode)) throw new Error('未能确认桌面应用的启动结果。');
    if (result.mode === 'project') {
      closeModal();
      toast(msg('已向 {0} 发送打开工程的请求',tool.label));
    } else {
      status.textContent = msg('请在 {0} 中选择上方工程目录，并读取 IMPLEMENTATION.md。',tool.label);
      if (copyInstructions) copyInstructions.hidden = false;
    }
  } catch (error) {
    if (implementationHandoff === session) {
      status.textContent = '';
      errorBox.textContent = translateError(error.message);
    }
  } finally {
    session.launching = false;
    if (group.isConnected) {
      group.disabled = false;
      if (document.activeElement === document.body) button.focus({preventScroll:true});
    }
  }
}

function caseVersions(c){
  return {expectedRequestRevision:c.requestRevision||'',expectedUatEvidenceRevision:project().readiness?.uatEvidenceRevision||''};
}
function checkoutEditor(){
  return app.querySelector('[data-checkout-editor-scope]');
}
function reportCheckoutError(error){
  const editor=checkoutEditor();
  if(editor&&focusJsonEditorError(editor))return;
  formError(error.message);
}
function updateCheckoutBody(transform){
  const editor=checkoutEditor();
  if(busy||!editor||editor.disabled)return;
  try{
    const body=transform(parseJsonObject(editor.value));
    editor.value=JSON.stringify(body,null,2);
    setCheckoutRequestTime('');
    errorMessage='';
    captureDraft();
    render({preserveCredentials:true});
  }catch(error){reportCheckoutError(error);}
}
function applyCheckoutApm(){
  const method=document.getElementById('checkout-apm-method')?.value;
  updateCheckoutBody(body=>applyApmMethod(body,method));
}
function updateCheckoutAmount(capability){
  const amount=document.getElementById(`checkout-${capability}-amount`)?.value;
  updateCheckoutBody(body=>applyCheckoutAmount(body,amount?.trim()));
}
const checkoutControlMarkup=new WeakMap();
function syncCheckoutBodyInputs(editor){
  const body=readCheckoutBody(editor.value);
  const controls=editor.form?.querySelector('[data-checkout-controls]');
  const item=selectedUatCase();
  if(!controls||!item)return;
  if(!body){
    checkoutControlMarkup.delete(controls);
    for(const input of controls.querySelectorAll('input, select, button'))input.disabled=true;
    return;
  }
  const markup=renderCheckoutControls(item,body,editor.disabled);
  if(checkoutControlMarkup.get(controls)!==markup){
    controls.innerHTML=markup;
    checkoutControlMarkup.set(controls,markup);
  }
}
function refreshCheckoutRequestClock(){
  const time=document.getElementById('case-request-time');
  if(time&&!time.dataset.requestTime){
    time.value=formatCheckoutRequestTime(Date.now());
    requestTimeClock??=setInterval(refreshCheckoutRequestClock,1000);
  }else if(requestTimeClock!==undefined){
    clearInterval(requestTimeClock);
    requestTimeClock=undefined;
  }
}
function setCheckoutRequestTime(value){
  const time=document.getElementById('case-request-time');
  if(!time)return;
  time.dataset.requestTime=value;
  if(value)time.value=formatCheckoutRequestTime(value);
  document.getElementById('case-signature').value='';
  refreshCheckoutRequestClock();
}
function checkoutFieldError(id,message){
  document.getElementById(id)?.focus();
  return new Error(message);
}
function readCheckoutAttempt(freshIdFor){
  const context=scenarioContext();
  const preview=context&&currentScenarioPreview(context)?.data;
  if(context&&(!preview||preview.chain.blockers?.length))throw new Error('请先完成前序步骤。');
  const clientId=document.getElementById('case-client-id').value.trim();
  if(!CHECKOUT_CLIENT_ID.test(clientId))throw checkoutFieldError('case-client-id','请填写有效的沙箱 Client-Id。');
  const editorId=context?'case-scenario-body':'case-request-body';
  let request,refreshedBody;
  const editor=document.getElementById(editorId);
  try{
    const body=parseJsonObject(editor.value);
    const target=freshIdFor&&checkoutRequestIdTarget(freshIdFor,body);
    if(target){
      target.parent[target.key]='UAT-'+crypto.randomUUID();
      refreshedBody=JSON.stringify(body,null,2);
    }
    request=splitCheckoutTestData(body);
  }
  catch(error){throw checkoutFieldError(editorId,error.message);}
  const chain=context?{runId:context.run.id,scenarioId:context.scenario.id,previewRevision:preview.previewRevision,body:request.body}:null;
  return {clientId,...request,chain,editor,refreshedBody};
}
async function copyCheckoutSigning(c){
  if(!c||busy)return;
  try{
    const {clientId,body,transientBody,editor,refreshedBody}=readCheckoutAttempt(autoRequestIdProjects.has(selectedProjectId)?c.capability:'');
    const requestTime=String(Date.now());
    const content=checkoutSigningContent(c.capability,clientId,requestTime,body,transientBody);
    const original=editor.value;
    if(!await copy(content)||editor!==checkoutEditor()||editor.value!==original
      ||document.getElementById('case-client-id')?.value.trim()!==clientId)return;
    if(refreshedBody){
      editor.value=refreshedBody;
      refreshJsonEditor(editor);
    }
    setCheckoutRequestTime(requestTime);
  }catch(error){reportCheckoutError(error);}
}
async function saveCaseRequest(c,patch,message){
  const runId=scenarioContext()?.run.id;
  const key=caseRequestDraftKey(c);
  const result=await operation(async()=>{
    const result=await api(`/api/cases/${encodeURIComponent(c.id)}/request`,{...patch,...caseVersions(c),runId},{method:'PUT'});
    caseRequestDrafts.delete(key);
    return result;
  },{message});
  if(result&&!runId&&result.project.uat.cases.find(item=>item.id===c.id)?.requestRevision!==c.requestRevision)reviewDraft=undefined;
}
async function executeCaseRequest(c){
  if(busy||!c||!uatRecordable())return;
  captureDraft();
  let data;
  try{
    const {clientId,body,chain,transientBody}=readCheckoutAttempt();
    const requestTime=document.getElementById('case-request-time').dataset.requestTime;
    if(!requestTime)throw checkoutFieldError('case-copy-signing','请先复制待签名串。');
    const signature=document.getElementById('case-signature').value.trim();
    if(!signature)throw checkoutFieldError('case-signature','请填写 Signature。');
    data={...caseVersions(c),clientId,requestTime,signature,transientBody,...(chain?{chain}:{request:{body}})};
  }catch(error){reportCheckoutError(error);return;}
  setCheckoutRequestTime('');
  executingCaseId=c.id;
  const result=await operation(async()=>{
    try{return await api(`/api/cases/${encodeURIComponent(c.id)}/execute`,data);}
    finally{executingCaseId='';}
  },{message:'测试请求已记录'});
  if(result&&activeView==='workflow'&&activeStage===UAT_STAGE&&selectedUatCase()?.id===c.id)document.querySelector('#case-execution-heading')?.focus();
}
async function uploadAdapter(file){
  if(!file||busy)return;
  if(!file.name.toLowerCase().endsWith('.jar')){toast('请选择 .jar 制品文件',true);return;}
  if(file.size>40*1024*1024){toast('JAR 大小不能超过 40 MB',true);return;}
  const result=await operation(async()=>{
    await persistDeliveryDraft();
    const response=await fetch(projectUrl('/api/files?kind=adapter&metadata=1'),{
      method:'POST',headers:{...deliveryHeaders(),'Content-Type':'application/octet-stream','X-File-Name':encodeURIComponent(file.name)},body:file,
    });
    const data=await response.json();
    if(!response.ok)throw Object.assign(new Error(data.error||'JAR 读取失败'),{status:response.status});
    return data;
  },{message:'JAR 制品信息已读取',onError:flagDeliveryConflict});
  if(result){deliveryDraft=undefined;deliveryDraftInitial=undefined;deliveryPackageIssues=[];deliveryOpenSections.add('interface:0');reviewDraft=undefined;render();}
}
async function newScenarioRun(){
  if(!selectedScenario)return;
  await operation(async()=>{
    const result=await api('/api/uat/runs',{scenarioId:selectedScenario});
    selectedScenarioRun=result.runId;selectedScenarioStep='';scenarioRunDetail=undefined;scenarioPreview=undefined;
    return result;
  },{message:'已新建运行'});
}
async function downloadExport(type,runId){
  if(busy)return;
  captureDraft();
  if(type==='delivery')deliveryPackageIssues=[];
  busy=true;
  errorMessage='';
  render();
  try{
    const includesDelivery=type==='delivery'||type==='project';
    if(includesDelivery)await persistDeliveryDraft();
    const route=runId?`/api/uat/runs/${encodeURIComponent(runId)}/export`:`/api/export?type=${encodeURIComponent(type==='delivery'?'delivery-bundle':type)}`;
    const response=await fetch(projectUrl(route),{headers:includesDelivery?deliveryHeaders():{}});
    if(!response.ok){
      const data=await response.json();
      if(type==='delivery')revealDeliveryIssues(Array.isArray(data.details)&&data.details.length?data.details:[data.error||'请补齐交付信息']);
      throw Object.assign(new Error(data.error||'导出失败'),{status:response.status});
    }
    const blob=await response.blob();
    const url=URL.createObjectURL(blob);
    const disposition=response.headers.get('Content-Disposition')||'';
    const match=disposition.match(/filename\*=UTF-8''([^;]+)|filename="?([^";]+)"?/i);
    const name=match?decodeURIComponent(match[1]||match[2]):`aci-${type}-package.zip`;
    const anchor=document.createElement('a');
    anchor.href=url;
    anchor.download=name;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
    applyState(await api('/api/state'));
    const message=type==='delivery'?'交付物已打包':runId?'本次运行 ZIP 已导出，可线下交付':type==='uat'?'Antom 复核包已导出，可线下交付':type==='uat-run'?'UAT 结果包已导出，可线下交付':'材料包已导出，可线下交付';
    toast(message);
  }catch(error){
    flagDeliveryConflict(error);
    if(type==='delivery'){
      errorMessage=error.message;
      if(!deliveryPackageIssues.length)revealDeliveryIssues([error.message]);
    }else toast(error.message,true);
  }finally{
    busy=false;
    render();
    if(type==='delivery'&&deliveryPackageIssues.length)document.querySelector('[data-form-error]')?.scrollIntoView({behavior:'smooth',block:'nearest'});
  }
}
function showGuide(){modalReturnFocus=document.activeElement;const root=document.querySelector('#modal-root');root.innerHTML=`<div class="modal-backdrop" data-close-modal><section class="modal" role="dialog" aria-modal="true" aria-labelledby="guide-title"><div class="modal-heading"><h2 id="guide-title">${t('渠道集成流程')}</h2><button type="button" class="icon-button" data-close-modal aria-label="${t('关闭使用指南')}">${icon('close')}</button></div><ol>${stages.map(stage=>`<li><strong>${t(stage.name)}</strong>　${t(stage.guide)}</li>`).join('')}</ol><p>${t('材料保存在本机。密钥通过双方约定的安全渠道交付。')}</p></section></div>`;root.querySelector('button')?.focus();}
function confirmScopeChange(){modalReturnFocus=document.activeElement;const root=document.querySelector('#modal-root');root.innerHTML=`<div class="modal-backdrop" data-close-modal><section class="modal" role="dialog" aria-modal="true" aria-labelledby="confirm-title"><div class="modal-heading"><h2 id="confirm-title">${t('更新本次接入范围？')}</h2><button type="button" class="icon-button" data-close-modal aria-label="${t('关闭确认')}">${icon('close')}</button></div><p>${t('更新后需按新范围生成源码工程和交付材料，并执行新范围的用例。既有场景运行可在历史中查看和导出。')}</p><div class="footer-actions modal-actions"><button type="button" class="btn btn-secondary" data-close-modal>${t('返回修改')}</button><button type="button" class="btn btn-primary" data-confirm-scope>${t('确认更新')}${icon('arrow')}</button></div></section></div>`;root.querySelector('button[data-close-modal]')?.focus();return new Promise(resolve=>{confirmationResolver=resolve;});}

app.addEventListener('click',async event=>{
  const target=event.target.closest('button');if(!target)return;
  if(target.disabled)return;
  if(target.dataset.locale){changeLanguage(target.dataset.locale);return;}
  if(target.dataset.projectId){if(busy)return;if(target.dataset.projectId===selectedProjectId)setStage(activeStage);else await switchProject(target.dataset.projectId);return;}
  if(target.dataset.billingSection && activeView==='billing'){
    billingSection=target.dataset.billingSection;
    updateLocation('pushState'); render();
    app.querySelector('#billing-section-title')?.focus();
    return;
  }
  if (target.closest('.contract-browser') && contractControl(target)) return;
  if(target.dataset.stage!==undefined){setStage(Number(target.dataset.stage));return;}
  if(target.dataset.notificationTask){showNotificationEvidence(target.dataset.notificationTask);return;}
  if(target.hasAttribute('data-select-review-receipt')){document.querySelector('#review-receipt-file')?.click();return;}
  if(target.hasAttribute('data-copy-review-format')){
    copy(JSON.stringify({schemaVersion:1,...project().reviewContext,status:'',reviewer:'',record:'',notes:'',affectedSpi:[]},null,2),
      '回执格式已复制。status 可填 approved（通过）或 changes_requested（需补充）。');return;
  }
  if(target.hasAttribute('data-review-manual')){
    delete reviewValues().receipt;
    errorMessage='';render();
    app.querySelector('[name="reviewStatus"]:checked')?.focus();
    return;
  }
  if(target.dataset.uatMode){captureDraft();uatMode=target.dataset.uatMode;errorMessage='';render();return;}
  if(target.dataset.scenarioStep){captureDraft();selectedScenarioStep=target.dataset.scenarioStep;errorMessage='';render();return;}
  if(target.dataset.case){captureDraft();selectedCase=target.dataset.case;errorMessage='';render();return;}
  if(target.dataset.copyText!==undefined){copy(target.dataset.copyText);return;}
  const action=target.dataset.action;if(!action)return;
  if(action==='implementation-handoff'){await showImplementationHandoff();return;}
  if(action==='show-execution'){
    const heading=app.querySelector('#case-execution-heading');
    heading?.focus({preventScroll:true});
    heading?.scrollIntoView({block:'start'});
    return;
  }
  if(action==='next-stage'){setStage(activeStage+1);return;}if(action==='prev-stage'){setStage(activeStage-1);return;}if(action==='go-scope'){setStage(SCOPE_STAGE);return;}
  if(action==='reload-scope'){await operation(()=>api('/api/state'),{reloadScopeOnly:true,message:'已载入最新配置'});return;}
  if(action==='edit-uat-scope'){
    setStage(SCOPE_STAGE);editingUatRange=true;coverageExpanded=true;render();
    app.querySelector('#scope-coverage summary')?.focus();return;
  }
  if(action==='guide'){showGuide();return;}
  if(action==='choose-adapter'){document.getElementById('delivery-adapter-file')?.click();return;}
  if(action==='new-project'){await newProject();return;}
  if(references.has(action)){await showReference(action);return;}
  if(action==='reload-reference' && references.has(activeView)){await showReference(activeView,'replaceState');return;}
  if(action==='return-workflow'){setStage(activeStage);return;}
  if(action==='new-scenario-run'){await newScenarioRun();return;}
  if(action==='reload-scenario-run'){loadScenarioRun(true);return;}
  if(action==='export-scenario-run'){if(selectedScenarioRun)await downloadExport('scenario-run',selectedScenarioRun);return;}
  if(action==='export-uat-results'){await downloadExport(project().readiness?.uat?'uat':'uat-run');return;}
  if(action.startsWith('export-')){await downloadExport(action.slice(7));return;}
  if(action==='reload-chain-preview'){captureDraft();errorMessage='';loadScenarioPreview(true);return;}
  if(action==='apply-checkout-apm'){applyCheckoutApm();return;}
  if(action==='apply-checkout-refund'||action==='apply-checkout-capture'){updateCheckoutAmount(action.slice('apply-checkout-'.length));return;}
  if(action==='format-json-editor'){
    const editor=checkoutEditor();
    if(editor)formatJsonEditor(editor);
    return;
  }
  if(action==='copy-checkout-signing'){await copyCheckoutSigning(selectedUatCase());return;}
  if(action==='save-case-request'){
    const c=selectedUatCase();
    if(!c||scenarioContext())return;
    captureDraft();
    const d=caseRequestValues(c);
    let patch;
    try{
      const clientId=d.clientId.trim();
      if(clientId&&!CHECKOUT_CLIENT_ID.test(clientId))throw checkoutFieldError('case-client-id','请填写有效的沙箱 Client-Id。');
      const editor=document.getElementById('case-request-body');
      const {body}=splitCheckoutTestData(parseJsonObject(editor.value),{forSave:true});
      patch={body,clientId};
    }
    catch(error){reportCheckoutError(error);return;}
    await saveCaseRequest(c,patch,'测试请求已保存到本地');
    return;
  }
  if(action==='reset-case-request'){
    const c=selectedUatCase();
    const context=scenarioContext();
    if(context)scenarioBodyDrafts.delete(scenarioDraftKey(context));
    if(c?.requestCustomized)await saveCaseRequest(c,{reset:true},'已恢复默认请求示例');
    else if(c){caseRequestDrafts.delete(caseRequestDraftKey(c));errorMessage='';render();}
    return;
  }
  if(action==='copy-delivery-assist'){
    await operation(async()=>{
      if(deliveryDraftChanged())throw new Error('请先保存交付草稿，再复制 Prompt。');
      const analysis=await api('/api/delivery/analysis');
      if(analysis.projectId===selectedProjectId)await copyPrompt(deliveryProposalPrompt(analysis,t));
    });
    return;
  }
  if(action==='reload-delivery'){
    const saved=await operation(()=>api('/api/state'));
    if(saved){deliveryDraft=undefined;deliveryDraftInitial=undefined;deliveryPackageIssues=[];render();toast('已载入最新交付信息');}
    return;
  }
  if(action==='choose-delivery-proposal'){document.getElementById('delivery-proposal-file')?.click();return;}
  if(action==='rescan-delivery'){
    const result=await operation(async()=>{
      await persistDeliveryDraft();
      return api('/api/delivery/rescan',{}, {headers:{'Content-Type':'application/json',...deliveryHeaders()}});
    },{message:'JAR 接口信息已更新',onError:flagDeliveryConflict});
    if(result){deliveryDraft=undefined;deliveryDraftInitial=undefined;deliveryPackageIssues=[];deliveryOpenSections.add('interface:0');render();}
    return;
  }
  if(action==='select-security-methods'){
    captureDraft();
    const index=Number(target.dataset.deliveryRow);
    const row=deliveryValues().information.security[index];
    if(!row)return;
    const selected=new Set(row.methods||[]);
    for(const method of deliveryMethods()){
      if(method.startsWith('notify')===(target.dataset.methodFamily==='notifications'))selected.add(method);
    }
    row.methods=deliveryMethods().filter(method=>selected.has(method));
    render();
    return;
  }
  if(action==='add-delivery-row'||action==='remove-delivery-row'){
    captureDraft();
    const table=target.dataset.deliveryTable;
    if(!['resultCodes','security','keyReferences'].includes(table))return;
    const rows=deliveryRows(table);
    if(action==='add-delivery-row'){
      if(rows.length>=(table==='keyReferences'?30:200))return;
      let row=table==='keyReferences'?{status:'pending'}:table==='security'?{methods:[]}:{};
      if(table==='resultCodes'){
        const method=target.dataset.deliveryMethod;
        if(!deliveryMethods().includes(method))return;
        row={method};
      }
      rows.push(row);
      if(table==='resultCodes'){
        const part=`interface:${target.dataset.deliveryInterface}:${table}:rules`;
        deliveryOpenSections.add(part);
      }else deliveryOpenSections.add(table);
      deliveryOpenRecords.add(`${table}:${rows.length-1}`);
    }else{
      const index=Number(target.dataset.deliveryRow);
      if(!Number.isInteger(index)||index<0||index>=rows.length)return;
      rows.splice(index,1);
      deliveryOpenRecords=new Set([...deliveryOpenRecords].flatMap(record=>{
        const [recordTable,recordIndex]=record.split(':');
        if(recordTable!==table)return [record];
        const position=Number(recordIndex);
        if(position===index)return [];
        return [`${table}:${position>index?position-1:position}`];
      }));
    }
    render();
    if(action==='add-delivery-row')document.querySelector(`[data-delivery-record="${table}:${rows.length-1}"] input,[data-delivery-record="${table}:${rows.length-1}"] select,[data-delivery-record="${table}:${rows.length-1}"] textarea`)?.focus();
    return;
  }
  if(action==='generate')await generateProject();
});
app.addEventListener('keydown',event=>{
  if(event.target.id==='checkout-apm-method'&&event.key==='Enter'){event.preventDefault();applyCheckoutApm();return;}
  if(event.key==='Enter'&&['checkout-refund-amount','checkout-capture-amount'].includes(event.target.id)){
    event.preventDefault();
    updateCheckoutAmount(event.target.id==='checkout-capture-amount'?'capture':'refund');
    return;
  }
  if(event.key==='Enter'&&['case-client-id','case-signature'].includes(event.target.id)){event.preventDefault();return;}
});
app.addEventListener('change',async event=>{
  const el=event.target;
  clearFieldError(el.closest('#institution-form, #scope-form, #review-form'));
  if(el.matches('[data-contract-picker]')){
    const choice=el.selectedOptions[0]?.dataset;
    if(choice?.contractMethod) openContract({method:choice.contractMethod});
    else if(choice?.contractModel) openContract({model:choice.contractModel});
    return;
  }
  if(el.id==='delivery-proposal-file'){const file=el.files?.[0];el.value='';await importDeliveryProposal(file);return;}
  if(el.id==='review-receipt-file'){const file=el.files?.[0];el.value='';await previewReviewReceipt(file);return;}
  if(el.id==='delivery-adapter-file'){const file=el.files?.[0];el.value='';await uploadAdapter(file);return;}
  if(el.closest('#delivery-form')){updateDeliveryConfirmation(el);return;}
  if(el.id==='checkout-auto-request-id'){
    if(el.checked)autoRequestIdProjects.add(selectedProjectId);
    else autoRequestIdProjects.delete(selectedProjectId);
    setCheckoutRequestTime('');
    return;
  }
  if(Object.hasOwn(checkoutOptionTransforms,el.id)){updateCheckoutBody(body=>checkoutOptionTransforms[el.id](body,el.value));return;}
  if(el.id==='project-switcher'){if(el.value===selectedProjectId)setStage(activeStage);else switchProject(el.value);return;}
  if(el.id==='uat-scenario'){captureDraft();selectedScenario=el.value;selectedScenarioRun='';selectedScenarioStep='';errorMessage='';render();return;}
  if(el.id==='uat-scenario-run'){captureDraft();selectedScenarioRun=el.value;selectedScenarioStep='';errorMessage='';render();return;}
  if(activeView!=='workflow'||activeStage!==SCOPE_STAGE)return;
  captureDraft();
  const group = {
    capabilities:[draft,'capabilities'], transactionModes:[draft,'transactionModes'],
    ...Object.fromEntries(amountScopes.map(([,key])=>[key,[draft,key]])), disputeNotifications:[draft,'disputeNotifications'],
    vaultCapabilities:[draft.vaulting,'capabilities'], vaultNotifications:[draft.vaulting,'notifications'], notifications:[draft,'notifications'],
    unifiedNotifications:[draft,'unifiedNotifications'],
  }[el.name];
  const flag = {
    installmentsSupported:[draft.installments,'supported'],
    disputeSupported:[draft.dispute,'supported'], signature:[draft.securityFeatures,'signature'], encryption:[draft.securityFeatures,'encryption'],
  }[el.name];
  if (group) {
    const [owner,key]=group;
    owner[key]=Array.from(app.querySelectorAll(`[name="${CSS.escape(el.name)}"]:checked`),input=>input.value);

    if(owner===draft.vaulting)owner.supported=Boolean(owner.capabilities.length||owner.notifications.length);
  } else if(flag) {
    const [owner,key]=flag;
    owner[key]=el.value==='true';
  } else if (el.name === 'paymentType') {
    const types = [...app.querySelectorAll('[name="paymentType"]:checked')].map(input => input.value);
    draft.paymentType = types.length === 2 ? 'mixed' : types[0] || '';
    if (!draft.paymentType) { render(); return; }
    if (draft.paymentType !== 'mixed') {
      draft.capabilities = draft.capabilities.filter(method => supportsPaymentSpi(method, draft.paymentType));
      draft.notifications = draft.notifications.filter(method => supportsPaymentSpi(method, draft.paymentType));
    }
  } else if(el.name==='threeDS') draft.threeDS=el.value;
  else if(el.name==='authMode') {
    draft.authenticationModes=el.value==='both'?['2d','3d']:[el.value];
    draft.threeDS=el.value==='2d'?'none':['one','two'].includes(draft.threeDS)?draft.threeDS:'';
  } else if(el.name!=='cardBrands'&&el.name!=='currencies') return;
  clearInapplicableScope();
  render();

});
app.addEventListener('input',event=>{
  const el=event.target;
  clearFieldError(el.closest('#institution-form, #scope-form, #review-form'));
  if(el.closest('#delivery-form')){updateDeliveryConfirmation(el);return;}
  if(el.id==='case-request-body'||el.id==='case-scenario-body'){
    setCheckoutRequestTime('');
    refreshJsonEditor(el);
    syncCheckoutBodyInputs(el);
    return;
  }
  if(el.id==='case-client-id'){setCheckoutRequestTime('');return;}
  if(el.matches('[data-contract-search]')){if(!event.isComposing)searchContracts(el.value);return;}
  if(el.dataset.scopeField)draft[el.dataset.scopeField]=el.value;
  if(el.dataset.eventRule&&draft.unifiedNotifications.includes(el.dataset.eventRule))draft.unifiedEventRules[el.dataset.eventRule]=el.value;
  if(['customCardBrands','customCurrencies','installmentTerms'].includes(el.id))readScopeText();
  if(el.closest('#scope-form')){
    app.querySelector('.scope-change-impact').textContent=scopeChangeNotice();
    app.querySelector('[data-scope-submit]').textContent=t(scopeStartsGeneration()?'生成源码工程':'保存并继续');
    if(el.closest('#scope-coverage'))app.querySelector('#scope-coverage summary span').textContent=scopeCoverageLabel();
  }
});
app.addEventListener('compositionend',event=>{
  if(event.target.matches('[data-contract-search]')) searchContracts(event.target.value);
});
app.addEventListener('keydown',event=>{
  if(event.isComposing || event.keyCode===229) return;
  if(event.target.matches('[data-contract-result]')) {
    const row = event.target.closest('li');
    if(event.key==='ArrowDown' || event.key==='ArrowUp') {
      const next = event.key==='ArrowDown' ? row.nextElementSibling?.firstElementChild : row.previousElementSibling?.firstElementChild || app.querySelector('[data-contract-search]');
      if (next) { event.preventDefault(); next.focus(); }
    } else if(event.key==='Escape') {
      event.preventDefault();
      app.querySelector('[data-contract-search]')?.focus();
    }
    return;
  }
  if(!event.target.matches('[data-contract-search]')) return;
  if(event.key==='Escape' && contractRoute.query) {
    event.preventDefault();
    searchContracts('');
  } else if(event.key==='Enter' || event.key==='ArrowDown') {
    const first = app.querySelector('[data-contract-result]');
    if(!first) return;
    event.preventDefault();
    if(event.key==='Enter') first.click(); else first.focus();
  }
});
app.addEventListener('submit',async event=>{
  event.preventDefault();captureDraft();const form=event.target;
  if(form.id==='institution-form'){
    const code=draft.institutionCode.trim();
    const error = institutionCodeError(code);
    if (error) { showFieldError(form,'institutionCode',error); return; }
    draft.institutionCode=code;
    institutionAccepted=true;
    errorMessage='';
    render();
    app.querySelector('[name="paymentType"]')?.focus();
    return;
  }
  if(form.id==='scope-form'){
    const issue=validateScope();
    if(issue){showFieldError(form,...issue);return;}
    const startGeneration=scopeStartsGeneration();
    if(scopeSaved()&&sameScope(draft,project().scope)){
      setStage(editingUatRange?UAT_STAGE:SCAFFOLD_STAGE);
      if(startGeneration)await generateProject();
      return;
    }
    const firstScope=!scopeSaved();
    const impact=firstScope?'engineering':scopeImpact(project().scope,draft);
    if(impact==='engineering'&&(scopeSaved()||outdatedBindingScope(project().scope))&&(project().generation?.status==='ready'||files().length||project().delivery?.status==='submitted')){
      if(!await confirmScopeChange())return;
    }
    const savedMessage = {uat:'UAT 验证范围已保存', reference:'实现参考已保存'}[impact] || '接入范围已保存';
    const result=await operation(()=>api('/api/scope',{scope:draft,expectedRevision:scopeDraftRevision}),
      {message:savedMessage,resetScope:impact==='engineering',reloadScopeOnly:impact!=='engineering',onError:error=>{scopeConflict=error.status===409;}});
    if(result){
      if(impact==='engineering'){deliveryDraft=undefined;reviewDraft=undefined;caseRequestDrafts.clear();scenarioBodyDrafts.clear();scenarioPreview=undefined;}
      setStage(firstScope||impact==='engineering'?SCAFFOLD_STAGE:impact==='uat'?UAT_STAGE:SCOPE_STAGE);
      if(startGeneration)await generateProject();
    }
    return;
  }
  if(form.id==='delivery-form'){
    await operation(async()=>{deliveryHeaders();await persistDeliveryDraft();},{message:'交付信息已保存'});
    return;
  }
  if(form.id==='case-request-form'){
    const c=selectedUatCase();
    if(c?.id===form.dataset.caseId)await executeCaseRequest(c);
    return;
  }
  if(form.id==='review-form'){
    const r=reviewValues();
    if(!r.status){showFieldError(form,'reviewStatus','请选择 Antom 复核结果。');return;}
    if(!r.reviewer.trim()){showFieldError(form,'reviewer','请输入 Antom 复核人。');return;}
    if(!r.record.trim()){showFieldError(form,'reviewRecord','请输入复核记录或工单凭据。');return;}
    if(!project().readiness?.uat||!project().uat?.exportedAt){formError('完成 UAT 并导出复核包后，可登记 Antom 复核结论。');return;}
    await operation(()=>api('/api/review',r.receipt?{receipt:r.receipt}:r),{message:'Antom 复核记录已保存'});
  }
});
function closeWorkItemDialog() {
  if (implementationHandoff) closeModal();
}

function closeModal(confirmed=false){
  implementationHandoff=undefined;
  modalRoot.replaceChildren();
  const resolve=confirmationResolver;
  confirmationResolver=undefined;
  resolve?.(confirmed);
  if (modalReturnFocus?.isConnected) modalReturnFocus.focus();
  modalReturnFocus=undefined;
}
const modalRoot = document.querySelector('#modal-root');
modalRoot.addEventListener('click',event=>{
  if(event.target.closest('[data-launch-desktop]'))void launchImplementationDesktop(event.target.closest('[data-launch-desktop]'));
  else if(event.target.closest('[data-copy-project-directory]')&&implementationHandoff)void copy(implementationHandoff.directory,'已复制工程目录');
  else if(event.target.closest('[data-copy-implementation]')&&implementationHandoff)void copyPrompt(implementationHandoff.prompt,'已复制实现说明');
  else if(event.target.closest('[data-confirm-scope]'))closeModal(true);
  else if(event.target.hasAttribute('data-close-modal')||event.target.closest('button[data-close-modal]'))closeModal();
});
document.addEventListener('keydown', event => {
  const dialog = modalRoot.querySelector('[role="dialog"]');
  // An open native select picker handles its own Escape and Tab before the dialog.
  if (!dialog || event.target.closest?.('option')) return;
  if (event.key === 'Escape' && !dialog.matches('dialog')) {
    closeModal();
    return;
  }
  if (event.key !== 'Tab') return;
  const elements = [...dialog.querySelectorAll('button,a[href],input,select,textarea,[tabindex="0"]')]
    .filter(el => !el.disabled && !el.closest('[hidden],fieldset[disabled]'));
  const first = elements[0], last = elements.at(-1);
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last?.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first?.focus();
  }
});
document.querySelector('.skip-link')?.addEventListener('click', event => {
  const main = app.querySelector('#main-content');
  if (main) { event.preventDefault(); main.focus({preventScroll:true}); main.scrollIntoView({block:'start'}); }
});
window.addEventListener('popstate', async () => {
  if (!state.project) return;
  if (busy) { updateLocation(); return; }
  const url = new URL(location.href);
  const id = url.searchParams.get('project');
  const view = url.hash.slice(1);
  const reference = references.has(view);
  const stage = stageFromHash(url.hash);
  if (!reference && stage < 0) return;
  if (id && id !== selectedProjectId && projectList.some(item=>item.id===id)) {
    if (!await switchProject(id,{stage:reference?undefined:stage,historyMode:'replaceState',preserveView:true})) return;
  }
  if (reference) {
    if (view === 'contracts') {
      contractRoute = readContractRoute(url);
      contractExpanded = new Set();
      contractLimit = contractPageSize;
    } else billingSection = url.searchParams.get('section') || '';
    await showReference(view,'replaceState');
  } else setStage(stage,'replaceState');
});
async function boot() {
  try {
    const list=await requestApi('/api/projects');
    projectList=list.projects;
    const requested=new URL(location.href).searchParams.get('project');
    selectedProjectId=projectList.some(item=>item.id===requested)?requested:list.defaultProjectId;
    applyState(await requestApi(projectUrl('/api/state')));
    updateLocation(); render(); startProjectListPoll();
    if(references.has(activeView)) await showReference(activeView,'replaceState');
  } catch(error) {
    app.innerHTML=`<main class="error-page"><img class="boot-logo" src="/brand/antom-logo.svg" alt="Antom" width="119" height="26">
      <h1>${t('无法连接本地工作台')}</h1><p>${esc(translateError(error.message))}</p>${languageControl()}<button type="button" class="btn btn-primary" id="reconnect">${icon('refresh')}${t('重新连接')}</button></main>`;
    document.querySelector('#reconnect').addEventListener('click',boot,{once:true});
  }
}
localizeDocument();
boot();
