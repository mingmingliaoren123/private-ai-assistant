import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';

const source = fs.readFileSync(new URL('../a100-web/assets/app.js', import.meta.url), 'utf8');
const sync = source.slice(source.indexOf('function syncOpenClawGatePrompt()'), source.indexOf('\nasync function loadOpenClawModels('));

function runPrompt({ gatewayState = '', manualRestarting = false, modelSyncing = false, phase, operation, lang = 'zh' } = {}) {
  const backdrop = { hidden: false };
  const banner = { hidden: true, dataset: {} };
  const copy = { textContent: '' };
  const iconSlot = { innerHTML: '' };
  const classes = new Set();
  const action = { hidden: true, innerHTML: '', classList: { toggle(name,on) { if(on)classes.add(name);else classes.delete(name); }, contains:name=>classes.has(name) } };
  const nodes = { gatewayBlockBackdrop: backdrop, openClawStatusBanner: banner, openClawStatusCopy: copy, openClawStatusIcon: iconSlot, openClawStatusAction: action };
  const sandbox = {
    state: {
      openClawOperationState: { gateway: { state: gatewayState, ready: gatewayState === 'ready' }, operation },
      openClawModels: { gatewaySyncState: modelSyncing ? 'syncing' : 'ready' },
      openClawRestart: { phase: phase ?? (manualRestarting ? 'restarting' : 'idle') },
      openClawGatePromptState: '',
    },
    document: { getElementById: id => nodes[id] || null },
    icon: name => `<i data-lucide="${name}"></i>`,
    text: (zh,en) => lang === 'zh' ? zh : en,
    applyIcons() {},
  };
  vm.createContext(sandbox);
  vm.runInContext(extract('openClawRestartButtonState')+sync, sandbox);
  sandbox.syncOpenClawGatePrompt();
  return { backdrop, banner, copy, iconSlot, action, sandbox };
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

for(const lang of ['zh','en'])test(`banner and Settings share restart button state and language: ${lang}`,()=>{
 const cases=[
  {gatewayState:'failed',label:lang==='zh'?'重启 OpenClaw':'Restart OpenClaw',disabled:false},
  {gatewayState:'degraded',label:lang==='zh'?'重启 OpenClaw':'Restart OpenClaw',disabled:false},
  {gatewayState:'unknown',label:lang==='zh'?'重启 OpenClaw':'Restart OpenClaw',disabled:false},
  {gatewayState:'failed',manualRestarting:true,label:lang==='zh'?'重启中':'Restarting',disabled:true,spinning:true},
  {gatewayState:'restarting',operation:{kind:'gateway-restart'},label:lang==='zh'?'重启中':'Restarting',disabled:true,spinning:true},
  {gatewayState:'unknown',phase:'uncertain',operation:{kind:'gateway-restart'},label:lang==='zh'?'等待结果':'Awaiting result',disabled:true},
  {gatewayState:'failed',operation:{kind:'model-config'},label:lang==='zh'?'重启 OpenClaw':'Restart OpenClaw',disabled:true},
 ];
 for(const scenario of cases){
  const {action,sandbox}=runPrompt({...scenario,lang});
  assert.equal(action.hidden,false);assert.equal(action.disabled,scenario.disabled);assert.equal(action.classList.contains('is-loading'),Boolean(scenario.spinning));
  assert.ok(action.innerHTML.includes(scenario.label));assert.doesNotMatch(action.innerHTML,/Open System|打开系统页面/);
  Object.assign(sandbox,{renderWebSearchRow:()=>'',renderLongMemoryRow:()=>'',escapeHTML:v=>String(v),escapeAttr:v=>String(v)});
  vm.runInContext(extract('renderSettings'),sandbox);const html=sandbox.renderSettings();
  assert.ok(html.includes(action.innerHTML));assert.equal(/data-action="restart-openclaw" disabled/.test(html),scenario.disabled);
 }
 const failed=runPrompt({gatewayState:'failed',lang});
 assert.match(failed.copy.textContent,lang==='zh'?/未运行/:/not running/);
 assert.doesNotMatch(failed.copy.textContent,/启动失败|failed to start/);
 const degraded=runPrompt({gatewayState:'degraded',lang});assert.doesNotMatch(degraded.copy.textContent,/系统页面|check System/);
});

test('restart button visibility follows recovery without trapping local pages',()=>{
 const starting=runPrompt({gatewayState:'starting'});assert.equal(starting.action.hidden,true);assert.equal(starting.backdrop.hidden,true);
 const ready=runPrompt({gatewayState:'ready'});assert.equal(ready.banner.hidden,true);
 const syncing=runPrompt({gatewayState:'ready',modelSyncing:true});assert.equal(syncing.action.hidden,true);assert.equal(syncing.banner.hidden,false);
 const recovered=runPrompt({gatewayState:'failed'});recovered.sandbox.state.openClawOperationState.gateway={state:'ready',ready:true};recovered.sandbox.syncOpenClawGatePrompt();assert.equal(recovered.banner.hidden,true);
});

function restartHarness(overrides={}) {
 const context={state:{openClawRestart:{phase:'idle'},openClawOperationState:{gateway:{state:'failed'}}},AbortController,setTimeout:()=>1,clearTimeout(){},window:{confirm:()=>true},text:(zh,en)=>en,monitorOpenClawOperationState(){},renderPage(){},syncOpenClawGatePrompt(){},loadOpenClawStatus:async()=>{},loadOpenClawOperationState:async()=>{},toast(){},...overrides};
 vm.createContext(context);vm.runInContext(extract('restartOpenClaw'),context);return context;
}
test('banner is wired to the same restart handler; alternating entries submit once',async()=>{
 const html=fs.readFileSync(new URL('../a100-web/index.html',import.meta.url),'utf8');
 assert.match(html, /id="openClawStatusAction" data-action="restart-openclaw"/);
 assert.doesNotMatch(html,/gateway-open-system/);
 const binding=source.match(/'restart-openclaw':[^\n]+/)[0];
 let finish,calls=0,confirmations=0;const result=new Promise(r=>finish=r);
 const context=restartHarness({window:{confirm:()=>{confirmations++;return true;}},apiFetch:async(url,options)=>{
  calls++;assert.equal(url,'/api/v1/openclaw/restart');assert.equal(options.method,'POST');return result;
 }});
 const handler=vm.runInContext('({'+binding+'})["restart-openclaw"]',context);
 handler();await context.restartOpenClaw();handler();assert.equal(calls,1);assert.equal(confirmations,1);
 finish({restarted:true,operation:{id:'same-operation',phase:'completed'}});await new Promise(setImmediate);
 assert.equal(context.state.openClawRestart.phase,'completed');
});
test('cancelling restart or another active configuration operation sends no request',async()=>{
 for(const busy of [false,true]){
  let confirmations=0;const context=restartHarness({window:{confirm:()=>{confirmations++;return false;}},apiFetch:()=>assert.fail('unexpected restart')});
  if(busy)context.state.openClawOperationState.operation={kind:'channel-config'};
  await context.restartOpenClaw();assert.equal(confirmations,busy?0:1);assert.equal(context.state.openClawRestart.phase,'idle');
 }
});
