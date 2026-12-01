import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';

const source = fs.readFileSync(new URL('../a100-web/assets/app.js', import.meta.url), 'utf8');
const sync = source.slice(source.indexOf('function syncOpenClawGatePrompt()'), source.indexOf('\nasync function loadOpenClawModels('));

function runPrompt({ gatewayState = '', manualRestarting = false, modelSyncing = false } = {}) {
  const backdrop = { hidden: false };
  const banner = { hidden: true, dataset: {} };
  const copy = { textContent: '' };
  const iconSlot = { innerHTML: '' };
  const action = { hidden: true, innerHTML: '' };
  const nodes = { gatewayBlockBackdrop: backdrop, openClawStatusBanner: banner, openClawStatusCopy: copy, openClawStatusIcon: iconSlot, openClawStatusAction: action };
  const sandbox = {
    state: {
      openClawOperationState: { gateway: { state: gatewayState } },
      openClawModels: { gatewaySyncState: modelSyncing ? 'syncing' : 'ready' },
      openClawRestart: { phase: manualRestarting ? 'restarting' : 'idle' },
      openClawGatePromptState: '',
    },
    document: { getElementById: id => nodes[id] || null },
    icon: name => `<i data-lucide="${name}"></i>`,
    text: zh => zh,
    applyIcons() {},
  };
  vm.createContext(sandbox);
  vm.runInContext(sync, sandbox);
  sandbox.syncOpenClawGatePrompt();
  return { backdrop, banner, copy, iconSlot, action };
}

test('automatic OpenClaw restart uses the shared spinning loader icon', () => {
  const result = runPrompt({ gatewayState: 'restarting' });
  assert.equal(result.banner.hidden, false);
  assert.equal(result.banner.dataset.state, 'restarting');
  assert.match(result.iconSlot.innerHTML, /loader-circle/);
});

test('manual operation does not override a Gateway confirmed ready', () => {
  const result = runPrompt({ gatewayState: 'ready', manualRestarting: true });
  assert.equal(result.banner.hidden, true);
});

test('a failed gateway remains an error state even during a manual restart request', () => {
  const result = runPrompt({ gatewayState: 'failed', manualRestarting: true });
  assert.equal(result.banner.dataset.state, 'failed');
  assert.match(result.iconSlot.innerHTML, /triangle-alert/);
});

function extract(name) {
 const asyncStart = source.indexOf(`async function ${name}(`);
 const start = asyncStart >= 0 ? asyncStart : source.indexOf(`function ${name}(`);
 const tail=source.slice(start);
 const next=/\n(?:async )?function /.exec(tail.slice(1));
 return next?tail.slice(0,next.index+1):tail;
}

test('only matching restart terminal results end the pending operation',()=>{
 const context={state:{openClawRestart:{phase:'restarting',operationID:'new'}}, text:(zh,en)=>en};
 vm.createContext(context);vm.runInContext(extract('gatewayRestartFailureMessage')+extract('reconcileOpenClawRestart'),context);
 context.reconcileOpenClawRestart({lastOperation:{id:'old',phase:'completed'}});
 assert.equal(context.state.openClawRestart.phase,'restarting');
 context.reconcileOpenClawRestart({lastOperation:{id:'new',phase:'failed'}});
 assert.equal(context.state.openClawRestart.phase,'failed');
 context.state.openClawRestart={phase:'uncertain',operationID:'new'};
 context.reconcileOpenClawRestart({lastOperation:{id:'new',phase:'completed'}});
 assert.equal(context.state.openClawRestart.phase,'completed');
});

test('status query failure displays unknown instead of restarting and stays bounded',async()=>{
 const context={state:{openClawOperationState:{gateway:{state:'ready'}},openClawRestart:{phase:'idle'},channelActionLoading:{}},text:(zh,en)=>en,apiFetch:async()=>{throw Error('timeout')},AbortController,setTimeout,clearTimeout,syncOpenClawGatePrompt(){},reconcileOpenClawRestart(){},monitorOpenClawOperationState(){},stopOpenClawOperationMonitor(){},isSettingsPage:()=>false,renderPage(){}};
 vm.createContext(context);vm.runInContext(extract('loadOpenClawOperationState'),context);
 await context.loadOpenClawOperationState(true);
 assert.equal(context.state.openClawOperationState.gateway.state,'unknown');
 assert.match(context.state.openClawOperationState.error,/could not be confirmed/);
});

test('query failure banner has a warning, never an endless spinner',()=>{
 const result=runPrompt({gatewayState:'unknown',manualRestarting:true});
 assert.equal(result.banner.dataset.state,'unknown');
 assert.match(result.iconSlot.innerHTML,/triangle-alert/);
 assert.doesNotMatch(result.iconSlot.innerHTML,/loader-circle/);
});

for(const lang of ['zh','en'])test(`restart failure reasons are localized: ${lang}`,()=>{
 const context={text:(zh,en)=>lang==='zh'?zh:en};vm.createContext(context);vm.runInContext(extract('gatewayRestartFailureMessage'),context);
 for(const errorCode of ['rpc_unavailable','gateway_failed','timeout','restart_failed','restart_not_applied','full_restart_denied']){
   const text=context.gatewayRestartFailureMessage({errorCode});assert.ok(text.length>10);
   if(lang==='en')assert.doesNotMatch(text,/[\u3400-\u9fff]/);else assert.match(text,/[\u3400-\u9fff]/);
 }
});

test('unchanged Gateway is reported as an unapplied restart, not a stopped service',()=>{
 const context={text:(zh,en)=>en};vm.createContext(context);vm.runInContext(extract('gatewayRestartFailureMessage'),context);
 assert.match(context.gatewayRestartFailureMessage({errorCode:'restart_not_applied'}),/previous OpenClaw instance is still running/);
});

test('full service restart permission errors have a localized API fallback',()=>{
 assert.match(source,/OPENCLAW_FULL_RESTART_DENIED: 'Could not fully restart the OpenClaw service/);
 const context={text:(zh,en)=>en};vm.createContext(context);vm.runInContext(extract('gatewayRestartFailureMessage'),context);
 assert.match(context.gatewayRestartFailureMessage({errorCode:'full_restart_denied'}),/no in-process restart was attempted/);
});

for(const scenario of ['success','mismatched result','network failure','server failure'])test(`restart request handles ${scenario} without assumed success`,async()=>{
 const context={state:{openClawRestart:{phase:'idle'},openClawOperationState:{gateway:{state:'ready'}}},AbortController,setTimeout:()=>1,clearTimeout(){},window:{confirm:()=>true},text:(zh,en)=>en,monitorOpenClawOperationState(){},renderPage(){},syncOpenClawGatePrompt(){},loadOpenClawStatus:async()=>{},toasts:[]};
 context.toast=(title,message,type)=>context.toasts.push({title,message,type});
 context.loadOpenClawOperationState=async()=>{};
 context.apiFetch=async()=>{
  context.state.openClawRestart.operationID='expected';
  if(scenario==='network failure')throw Error('connection reset');
  if(scenario==='server failure')throw Object.assign(Error('Control connection is unavailable'),{status:503});
  return {restarted:true,operation:{id:scenario==='success'?'expected':'wrong',phase:'completed'}};
 };
 vm.createContext(context);vm.runInContext(extract('restartOpenClaw'),context);
 await context.restartOpenClaw();
 assert.equal(context.state.openClawRestart.phase,scenario==='success'?'completed':scenario==='server failure'?'failed':'uncertain');
 assert.equal(context.toasts.some(t=>t.type==='success'),scenario==='success');
});

test('ready gateway permits chat during final verification but still blocks configuration mutations',()=>{
 const context={state:{openClawOperationState:{gateway:{state:'ready'},operation:{kind:'gateway-restart',phase:'verifying'}}},text:(zh,en)=>en};
 vm.createContext(context);vm.runInContext(extract('openClawCapabilityBlockReason'),context);
 assert.equal(context.openClawCapabilityBlockReason('chat'),null);
 assert.ok(context.openClawCapabilityBlockReason('model-write'));
 assert.ok(context.openClawCapabilityBlockReason('channel-write'));
 context.state.openClawOperationState.operation.kind='restore-initial';
 assert.ok(context.openClawCapabilityBlockReason('chat'));
});
