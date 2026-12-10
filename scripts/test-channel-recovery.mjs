import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {test,after} from 'node:test';
import {getEventListeners} from 'node:events';
import {accountRecovery,connectionMatchesAccount,terminalRecoveryReason,abortableDelay,abortableOperation,boundedCleanup,recoveryPolicy} from './openclaw-runtime/channel-recovery.mjs';

const root=path.resolve(import.meta.dirname,'..');
const fixture=fs.mkdtempSync(path.join(os.tmpdir(),'a100-channel-recovery-'));
after(()=>fs.rmSync(fixture,{recursive:true,force:true}));
const live=path.resolve(process.env.A100_RECOVERY_FIXTURE_ROOT || path.join(root,'release/sta100-dev-amd64'));
const targets={gateway:path.join(live,'openclaw'),weixin:path.join(live,'preinstalled-channel-plugins/openclaw-weixin'),whatsapp:path.join(live,'preinstalled-channel-plugins/whatsapp'),feishu:path.join(live,'preinstalled-channel-plugins/feishu'),wecom:path.join(live,'preinstalled-channel-plugins/wecom-openclaw-plugin')};
const patched={};
for(const [kind,source] of Object.entries(targets)){
 const dest=path.join(fixture,kind);fs.mkdirSync(dest);
 fs.copyFileSync(path.join(source,'package.json'),path.join(dest,'package.json'));
 fs.cpSync(path.join(source,'dist'),path.join(dest,'dist'),{recursive:true});
 if(kind==='feishu'){
  const sdkSource=path.join(source,'node_modules/@larksuiteoapi/node-sdk');
  const sdkDest=path.join(dest,'node_modules/@larksuiteoapi/node-sdk');
  fs.mkdirSync(sdkDest,{recursive:true});
  fs.copyFileSync(path.join(sdkSource,'package.json'),path.join(sdkDest,'package.json'));
  for(const variant of ['lib','es'])fs.cpSync(path.join(sdkSource,variant),path.join(sdkDest,variant),{recursive:true});
  fs.symlinkSync(path.join(source,'node_modules'),path.join(sdkDest,'node_modules'),'dir');
 }
 for(let i=0;i<2;i++)execFileSync('python3',[path.join(root,'scripts/patch-channel-recovery.py'),kind,dest]);
 patched[kind]=dest;
}
function find(kind,prefix,marker=''){
 const dir=path.join(patched[kind],'dist');
 const name=fs.readdirSync(dir).find(n=>n.startsWith(prefix)&&n.endsWith('.js')&&fs.readFileSync(path.join(dir,n),'utf8').includes(marker));
 assert.ok(name,prefix);return fs.readFileSync(path.join(dir,name),'utf8');
}
function evaluate(source,dependencies,names){
 const context=vm.createContext({a100Tasks:{ingress:run=>run()},setTimeout,clearTimeout,setInterval,clearInterval,setImmediate,AbortController,Date,Map,Set,Promise,Error,...dependencies});
 source=source.replace(/^import .*;\n/gm,'').replace(/^export \{[^\n]*\};?$/gm,'').replaceAll('export async function','async function').replaceAll('export function','function').replaceAll('export const','const');
 vm.runInContext(source+`\n;globalThis.exports={${names}}`,context);
 return context.exports;
}
const silent={info(){},warn(){},error(){},debug(){}};

test('Feishu connection evidence belongs to the current socket and is cleared on close',()=>{
 const reports=[],recovery=accountRecovery('feishu','binding-evidence',value=>reports.push(value));
 const old=recovery.trackConnection({appId:'old-app',domain:'feishu'});
 assert.equal(recovery.snapshot().a100ConnectionReady,false);
 old.ready();assert.equal(recovery.snapshot().a100ConnectionReady,true);
 const current=recovery.trackConnection({appId:'new-app',domain:'lark'});
 old.ready();old.close();assert.equal(recovery.snapshot().a100ConnectionReady,false);
 current.ready();
 assert.equal(recovery.snapshot().a100ConnectionAppId,'new-app');
 assert.equal(recovery.snapshot().a100ConnectionDomain,'lark');
 assert.equal(recovery.snapshot().a100ConnectionReady,true);
 current.close();current.ready();assert.equal(recovery.snapshot().a100ConnectionReady,false);
 assert.ok(reports.some(value=>value.a100ConnectionReady===true));
 assert.equal(accountRecovery('openclaw-weixin','binding-evidence').snapshot().a100ConnectionReady,undefined);
});

test('Feishu connection evidence rejects stale credentials without publishing them',()=>{
 const account={appId:'app',appSecret:'test-secret',domain:'feishu'};
 const recovery=accountRecovery('feishu','credential-evidence');
 recovery.trackConnection(account,current=>current?.appId===account.appId&&current?.appSecret===account.appSecret&&current?.domain===account.domain).ready();
 assert.equal(connectionMatchesAccount('feishu','credential-evidence',{...account}),true);
 assert.equal(connectionMatchesAccount('feishu','credential-evidence',{...account,appSecret:'replacement'}),false);
 assert.equal(connectionMatchesAccount('feishu','other',account),false);
 assert.equal(JSON.stringify(recovery.snapshot()).includes(account.appSecret),false);
});

test('per-account recovery is bounded, shared across layers and stable connections reset it',()=>{
 for(const channel of ['whatsapp','openclaw-weixin','wecom','feishu','telegram']){
  const a=accountRecovery(channel,'policy');a.reset();
  let now=Date.now();
  for(const expected of [...recoveryPolicy.retryDelaysMs,1800000,1800000]){
   assert.equal(a.failure('timeout','',now).delayMs,expected);
   assert.equal(accountRecovery(channel,'policy').failure('timeout','',now).delayMs,expected);
   assert.equal(accountRecovery(channel,'other').snapshot().a100RecoveryState,'');
   now+=expected+1;a.begin();
  }
  a.healthy(now);a.healthy(now+120000);
  assert.equal(a.failure('timeout','',now+120001).delayMs,60000);
 }
});
test('normal starts stay clear while real failures alone enter recovery, isolated per account',()=>{
 for(const channel of ['whatsapp','openclaw-weixin','wecom','feishu','telegram']){
  const first=accountRecovery(channel,'start-state');first.reset();first.begin();
  assert.equal(first.snapshot().a100RecoveryState,'');
  assert.equal(first.snapshot().a100RetryAt,0);
  first.failure('network','',Date.now());first.begin();
  assert.equal(first.snapshot().a100RecoveryState,'reconnecting');
  const second=accountRecovery(channel,'other-start-state');second.reset();second.begin();
  assert.equal(second.snapshot().a100RecoveryState,'');
  first.healthy();assert.equal(first.snapshot().a100RecoveryState,'');
  first.begin();assert.equal(first.snapshot().a100RecoveryState,'');
  first.failure('expired','relink');first.begin();
  assert.equal(first.snapshot().a100RecoveryState,'blocked');
  first.reset();first.begin();assert.equal(first.snapshot().a100RecoveryState,'');
 }
});

test('only explicit transport authentication codes block; 408 and model errors do not mean logout',()=>{
 assert.equal(terminalRecoveryReason('whatsapp',{status:408}),'');
 assert.equal(terminalRecoveryReason('whatsapp',{status:401}),'relink');
 assert.equal(terminalRecoveryReason('openclaw-weixin',{status:-14}),'relink');
 assert.equal(terminalRecoveryReason('telegram',{error_code:409}),'conflict');
 assert.equal(terminalRecoveryReason('feishu','model API key invalid'),'');
 assert.equal(terminalRecoveryReason('wecom','HTTP 401 from model provider'),'');
 const a=accountRecovery('whatsapp','expired');a.reset();a.failure('logged-out');
 a.healthy();assert.equal(a.snapshot().a100RecoveryState,'blocked');
 a.reset();assert.equal(a.snapshot().a100RecoveryState,'');
});
test('abortable waits and cleanup release listeners without killing outstanding work',async()=>{
 const ctl=new AbortController();const pending=abortableDelay(3600000,ctl.signal);ctl.abort();
 await assert.rejects(pending,{name:'AbortError'});assert.equal(getEventListeners(ctl.signal,'abort').length,0);
 const second=new AbortController();assert.equal(await abortableOperation(Promise.resolve(2),second.signal),2);
 assert.equal(getEventListeners(second.signal,'abort').length,0);
 let released=false;let finish;const task=new Promise(resolve=>finish=resolve).then(()=>released=true);
 assert.equal(await boundedCleanup(task,10),false);assert.equal(released,false);finish();await task;
 assert.equal(released,true);
});

test('WeChat HTTP timeout covers stalled response bodies and external abort is not treated as an empty poll',async()=>{
 const source=fs.readFileSync(path.join(patched.weixin,'dist/src/api/api.js'),'utf8');
 const a=source.indexOf('async function apiPostFetch'),b=source.indexOf('/** Get a pre-signed',a);
 const code=source.slice(a,b);
 let stalledBody=true;
 const {apiPostFetch,getUpdates}=evaluate(code,{
  ensureTrailingSlash:url=>url+'/',buildHeaders:()=>({}),buildBaseInfo:()=>({}),logger:silent,redactBody:x=>x,redactUrl:x=>x,
  DEFAULT_LONG_POLL_TIMEOUT_MS:35000,
  URL,fetch:async(url,opts)=>{if(!stalledBody) return new Promise((resolve,reject)=>opts.signal.addEventListener('abort',()=>{const e=new Error('aborted');e.name='AbortError';reject(e);},{once:true}));return ({ok:true,status:200,text:()=>new Promise((resolve,reject)=>{const fail=()=>{const error=new Error('aborted');error.name='AbortError';reject(error);};if(opts.signal.aborted)fail();else opts.signal.addEventListener('abort',fail,{once:true});})});}
 },'apiPostFetch,getUpdates');
 await assert.rejects(apiPostFetch({baseUrl:'https://test.invalid',endpoint:'poll',body:'{}',timeoutMs:10}),{name:'AbortError'});
 const ctl=new AbortController();const promise=getUpdates({baseUrl:'https://test.invalid',signal:ctl.signal,timeoutMs:10000});ctl.abort();
 await assert.rejects(promise,{name:'AbortError'});
 await assert.rejects(getUpdates({baseUrl:'https://test.invalid',timeoutMs:10}),{name:'AbortError'});
 stalledBody=false;
 const normal=await getUpdates({baseUrl:'https://test.invalid',timeoutMs:10});assert.equal(normal.a100PollTimedOut,true);
});

test('WeChat idle long-poll startup is not reported as failure and a real response clears recovery',async()=>{
 const source=fs.readFileSync(path.join(patched.weixin,'dist/src/monitor/monitor.js'),'utf8');
 const ctl=new AbortController();let polls=0;
 const recovery=accountRecovery('openclaw-weixin','idle-test');recovery.reset();recovery.begin();
 const {monitorWeixinProvider}=evaluate(source,{
  accountRecovery,logger:{withAccount:()=>silent},redactBody:x=>x,
  WeixinConfigManager:class{},SESSION_EXPIRED_ERRCODE:-14,
  resumeSession(){},pauseSession(){},getRemainingPauseMs:()=>0,getSyncBufFilePath:()=>'',loadGetUpdatesBuf:()=>'',saveGetUpdatesBuf(){},
  getUpdates:async()=>{
   polls++;
   if(polls===1)return {ret:0,msgs:[],a100PollTimedOut:true};
   if(polls===2){assert.equal(recovery.snapshot().a100RecoveryState,'');recovery.failure('offline');return {ret:0,msgs:[]};}
   assert.equal(recovery.snapshot().a100RecoveryState,'');ctl.abort();return {ret:0,msgs:[]};
  },processOneMessage:async()=>{}
 },'monitorWeixinProvider');
 await monitorWeixinProvider({accountId:'idle-test',channelRuntime:{},abortSignal:ctl.signal,setStatus(){}});
 assert.equal(polls,3);assert.equal(recovery.snapshot().a100RecoveryState,'');
});

test('WeChat long-running messages preserve ordering and do not stop on a second polling loop',async()=>{
 const source=fs.readFileSync(path.join(patched.weixin,'dist/src/monitor/monitor.js'),'utf8');
 const ctl=new AbortController();let polls=0;const handled=[],statuses=[];
 const {monitorWeixinProvider}=evaluate(source,{
  accountRecovery,logger:{withAccount:()=>silent},redactBody:x=>x,
  WeixinConfigManager:class{async getForUser(){return {}}},SESSION_EXPIRED_ERRCODE:-14,
  resumeSession(){},pauseSession(){},getRemainingPauseMs:()=>3600000,getSyncBufFilePath:()=>'',loadGetUpdatesBuf:()=>'',saveGetUpdatesBuf(){},
  getUpdates:async()=>{polls++;return {ret:0,msgs:[{from_user_id:'first'},{from_user_id:'second'}]};},
  processOneMessage:async full=>{handled.push(full.from_user_id);await new Promise(r=>setTimeout(r,5));assert.equal(polls,1);if(handled.length===2)ctl.abort();}
 },'monitorWeixinProvider');
 await monitorWeixinProvider({accountId:'order',channelRuntime:{},abortSignal:ctl.signal,setStatus:s=>statuses.push(s)});
 assert.deepEqual(handled,['first','second']);assert.equal(statuses.at(-1).busy,false);
});

test('WhatsApp connection setup cancels promptly and removes socket handlers',async()=>{
 const source=find('whatsapp','session-','async function waitForWaConnection');
 const a=source.indexOf('async function waitForWaConnection'),b=source.indexOf('function newConnectionId',a);
 const listeners=new Set();
 const {waitForWaConnection}=evaluate(source.slice(a,b),{toLintErrorObject:err=>err,createConnectionTimeoutError:()=>new Error('timeout')},'waitForWaConnection');
 const ctl=new AbortController();const pending=waitForWaConnection({ev:{on:(_,fn)=>listeners.add(fn),off:(_,fn)=>listeners.delete(fn)}},{timeoutMs:60000,signal:ctl.signal});
 ctl.abort();await assert.rejects(pending,{name:'AbortError'});
 assert.equal(listeners.size,0);assert.equal(getEventListeners(ctl.signal,'abort').length,0);
});

test('health monitor cannot reset or duplicate managed transport retries',async()=>{
 let check;const calls=[];
 const source=find('gateway','server-runtime-startup-services-','function startChannelHealthMonitor');
 const stop=source.indexOf('//#region src/gateway/server-runtime-startup-services.ts');
 let now=Date.now();
 const states={};
 for(const channel of ['whatsapp','openclaw-weixin','wecom','feishu','telegram']){
  accountRecovery(channel,'mon').reset();accountRecovery(channel,'mon').managed();accountRecovery(channel,'mon').failure('offline');
  states[channel]={mon:{running:true,connected:false}};
 }
 const {startChannelHealthMonitor}=evaluate(source.slice(0,stop),{
  accountRecovery,managedChannels:new Set(Object.keys(states)),resolveTimerTimeoutMs:x=>x,
  createSubsystemLogger:()=>silent,evaluateChannelHealth:()=>({healthy:false,reason:'disconnected'}),resolveChannelRestartReason:()=> 'disconnected',
  Date:{now:()=>now},setInterval:fn=>{check=fn;return {unref(){}}},clearInterval(){},
 },'startChannelHealthMonitor');
 const monitor=startChannelHealthMonitor({checkIntervalMs:1000,startupGraceMs:0,channelManager:{
  getRuntimeSnapshot:()=>({channelAccounts:states}),isHealthMonitorEnabled:()=>true,isManuallyStopped:()=>false,
  stopChannel:async()=>calls.push('stop'),startChannel:async()=>calls.push('start'),resetRestartAttempts:()=>calls.push('reset')
 }});
 for(let i=0;i<100;i++){now+=600000;await check();}
 monitor.stop();assert.deepEqual(calls,[]);
});

test('Gateway manager preserves one recovery loop per account and manual stop cancels it',async()=>{
 const source=find('gateway','server-channels-');
 let starts=0,waits=0;let scheduled;
 const plugin={id:'whatsapp',meta:{label:'WhatsApp'},config:{listAccountIds:()=>['default'],resolveAccount:()=>({}),isConfigured:()=>true},gateway:{startAccount:async()=>{starts++;}},status:{}};
 const {createChannelManager}=evaluate(source,{
  accountRecovery:(channel,id,report)=>{const r=accountRecovery(channel,'manager-test',report);return {...r,wait:async signal=>{waits++;scheduled=signal;await abortableDelay(3600000,signal);}};},
  managedChannels:new Set(['whatsapp']),boundedCleanup,terminalRecoveryReason,
  getChannelPlugin:()=>plugin,listChannelPlugins:()=>[plugin],formatErrorMessage:String,
  createSubsystemLogger:()=>({...silent,child:()=>silent}),runtimeForLogger:()=>silent,resetDirectoryCache(){},
  runTasksWithConcurrency:async({tasks})=>{await Promise.all(tasks.map(task=>task()));return {hasError:false};},
  createTaskScopedChannelRuntime:({channelRuntime})=>({channelRuntime,dispose(){}}),
  resolveChannelApprovalCapability:()=>null,resolveChannelDefaultAccountId:()=>"default",
 },'createChannelManager');
 const manager=createChannelManager({getRuntimeConfig:()=>({}),channelLogs:{},channelRuntimeEnvs:{},channelRuntime:{}});
 await manager.startChannel('whatsapp','default');
 for(let i=0;i<8;i++)await new Promise(r=>setImmediate(r));
 assert.equal(starts,1);assert.equal(waits,1);assert.equal(scheduled.aborted,false);
 await manager.startChannel('whatsapp','default');assert.equal(starts,1);
 await manager.stopChannel('whatsapp','default');assert.equal(scheduled.aborted,true);
 assert.equal(manager.getRuntimeSnapshot().channelAccounts.whatsapp.default.running,false);
});

test('Gateway normal and repeated starts never mark binding as recovery; other channels stay independent',async()=>{
 const source=find('gateway','server-channels-');
 const plugins=new Map();const starts=[];
 for(const id of ['openclaw-weixin','feishu','wecom']) plugins.set(id,{
  id,meta:{label:id},config:{listAccountIds:()=>['default'],resolveAccount:()=>({}),isConfigured:()=>true},
  gateway:{startAccount:({abortSignal,setStatus})=>new Promise(resolve=>{
   starts.push(id);setStatus({connected:true});abortSignal.addEventListener('abort',resolve,{once:true});
  })},status:{}
 });
 const {createChannelManager}=evaluate(source,{
  accountRecovery:(channel,id,report)=>accountRecovery(channel,'binding-manager-'+id,report),
  managedChannels:new Set(plugins.keys()),boundedCleanup,terminalRecoveryReason,
  getChannelPlugin:id=>plugins.get(id),listChannelPlugins:()=>[...plugins.values()],formatErrorMessage:String,
  createSubsystemLogger:()=>({...silent,child:()=>silent}),runtimeForLogger:()=>silent,resetDirectoryCache(){},
  runTasksWithConcurrency:async({tasks})=>{await Promise.all(tasks.map(task=>task()));return {hasError:false};},
  createTaskScopedChannelRuntime:({channelRuntime})=>({channelRuntime,dispose(){}}),
  resolveChannelApprovalCapability:()=>null,resolveChannelDefaultAccountId:()=>"default",
 },'createChannelManager');
 const manager=createChannelManager({getRuntimeConfig:()=>({}),channelLogs:{},channelRuntimeEnvs:{},channelRuntime:{}});
 try{
  for(const channel of plugins.keys()){
   await manager.startChannel(channel,'default');
   await manager.startChannel(channel,'default');
   const statuses=manager.getRuntimeSnapshot().channelAccounts;
   for(const started of starts){
    assert.equal(statuses[started].default.a100RecoveryState,'');
    assert.equal(statuses[started].default.connected,true);
   }
  }
  assert.deepEqual(starts,[...plugins.keys()]);
  // A Gateway/configuration restart uses the same stop/start lifecycle.
  for(const channel of plugins.keys())await manager.stopChannel(channel,'default');
  for(const channel of plugins.keys())await manager.startChannel(channel,'default');
  for(const channel of plugins.keys()){
   const state=manager.getRuntimeSnapshot().channelAccounts[channel].default;
   assert.equal(state.a100RecoveryState,'');assert.equal(state.connected,true);
  }
 }finally{for(const channel of plugins.keys())await manager.stopChannel(channel,'default');}
});

test('Feishu closes an interrupted client once and abort cancels its recovery wait',async()=>{
 const source=find('feishu','monitor.account-');
 const begin=source.indexOf('async function monitorWebSocket('),end=source.indexOf('async function monitorWebhook(',begin);
 const ctl=new AbortController();const clients=new Map();let starts=0,closed=0,options;
 const r=accountRecovery('feishu','sdk-test');r.reset();
 const {monitorWebSocket}=evaluate(source.slice(begin,end),{
  accountRecovery:()=>({...r,wait:async signal=>{ctl.abort();throw new Error('stopped');}}),abortableOperation,
  wsClients:clients,console:silent,
  createFeishuWSClient:async(account,callbacks)=>{options=callbacks;const client={wsConfig:{updateWs(){}},async start(){starts++;callbacks.onReady();setImmediate(()=>callbacks.onReconnecting());},close(){closed++;}};return client;},
  cleanupFeishuWsClient:({accountId,wsClient})=>{wsClient?.close();clients.delete(accountId);},
  waitForFeishuWsCycleEnd:({terminalError})=>terminalError,
  formatFeishuWsErrorForLog:String
 },'monitorWebSocket');
 await monitorWebSocket({account:{},accountId:'sdk-test',runtime:{log(){},error(){}},abortSignal:ctl.signal,eventDispatcher:{}});
 assert.equal(starts,1);assert.ok(closed>=1 && closed<=2);assert.equal(clients.size,0);assert.equal(options.autoReconnect,false);
 assert.equal(r.snapshot().a100TransportManaged,false);
});

test('Telegram retry ownership leaves runner payload and spool operations intact',()=>{
 const source=find('gateway','monitor-polling.runtime-');
 assert.match(source,/runner:\{\.\.\.this\.opts\.runnerOptions\?\.runner, maxRetryTime:0\}/);
 assert.match(source,/this\.#a100Recovery\.failure\(\{error_code:message\.errorCode/);
 assert.match(source,/writeTelegramSpooledUpdate\(/);
 const worker=fs.readFileSync(path.join(patched.gateway,'dist/telegram-ingress-worker.runtime.js'),'utf8');
 assert.doesNotMatch(worker,/await sleep\(resolveBackoff/);
 assert.match(worker,/await requestSpoolUpdate\(/);
});

test('WeChat expired session pause can be cleared per account without clearing credentials',()=>{
 const source=fs.readFileSync(path.join(patched.weixin,'dist/src/api/session-guard.js'),'utf8');
 const {pauseSession,resumeSession,isSessionPaused}=evaluate(source,{logger:silent},'pauseSession,resumeSession,isSessionPaused');
 pauseSession('one');pauseSession('two');resumeSession('one');
 assert.equal(isSessionPaused('one'),false);assert.equal(isSessionPaused('two'),true);
});

test('WeCom preserves authentication retry count, marks expired credentials and stops cleanly',async()=>{
 const source=fs.readFileSync(path.join(patched.wecom,'dist/src/monitor.js'),'utf8');
 const part=source.slice(source.indexOf('export async function monitorWeComProvider'));
 const clients=[];const statuses=[];let connects=0,options;
 class AuthFailure extends Error{}
 class ReconnectExhausted extends Error{}
 class Client {
  constructor(opts){options=opts;this.handlers={};clients.push(this);}
  on(event,fn){this.handlers[event]=fn;}
  connect(){connects++;}
  disconnect(){}
 }
 const {monitorWeComProvider}=evaluate(part,{
  accountRecovery,boundedCleanup,WSClient:Client,WSAuthFailureError:AuthFailure,WSReconnectExhaustedError:ReconnectExhausted,
  PLUGIN_VERSION:'fixture',WS_HEARTBEAT_INTERVAL_MS:30000,WS_MAX_AUTH_FAILURE_ATTEMPTS:5,SCENE_WECOM_OPENCLAW:'fixture',
  EVENT_ENTER_CHECK_UPDATE:'update',createSdkLogger:()=>silent,startMessageStateCleanup(){},stopMessageStateCleanup(){},cleanupAccount:async()=>{},setWeComWebSocket(){},warmupReqIdStore:async()=>0,
 },'monitorWeComProvider');
 const ctl=new AbortController();const account={accountId:'wecom-fixture'};
 const running=monitorWeComProvider({account,config:{},runtime:silent,abortSignal:ctl.signal,setStatus:s=>statuses.push(s)});
 await new Promise(r=>setImmediate(r));
 assert.equal(connects,1);assert.equal(options.maxReconnectAttempts,0);assert.equal(options.maxAuthFailureAttempts,5);
 clients[0].handlers.authenticated();assert.equal(statuses.at(-1).connected,true);
 await clients[0].handlers.error(new AuthFailure('bad auth'));
 assert.equal(accountRecovery('wecom',account.accountId).snapshot().a100RecoveryReason,'credentials');
 assert.equal(statuses.at(-1).connected,false);
 ctl.abort();await running;assert.equal(accountRecovery('wecom',account.accountId).snapshot().a100TransportManaged,false);
 await monitorWeComProvider({account,config:{},runtime:silent,abortSignal:ctl.signal});assert.equal(clients.length,1);
});

test('real Feishu SDK disconnect notifies account recovery without a second connection', {timeout:5000}, async()=>{
 const require=createRequire(path.join(patched.feishu,'package.json'));
 const {WSClient}=require('@larksuiteoapi/node-sdk');
 const {WebSocketServer}=createRequire(path.join(patched.feishu,'node_modules/@larksuiteoapi/node-sdk/package.json'))('ws');
 const server=new WebSocketServer({port:0,host:'127.0.0.1'});
 await new Promise(r=>server.on('listening',r));
 let connections=0,client;const logs=[];const ctl=new AbortController();
 const connectionReports=[];
 const record=accountRecovery('feishu','real-sdk',value=>connectionReports.push(value));record.reset();
 const source=find('feishu','monitor.account-');const begin=source.indexOf('async function monitorWebSocket('),end=source.indexOf('async function monitorWebhook(',begin);
 const clients=new Map();
 server.on('connection',socket=>{connections++;setTimeout(()=>socket.terminate(),10);});
 const {monitorWebSocket}=evaluate(source.slice(begin,end),{
  accountRecovery:()=>({...record,wait:async()=>{ctl.abort();throw new Error('stopped');}}),abortableOperation,wsClients:clients,console:silent,
  createFeishuWSClient:async(account,callbacks)=>client=new WSClient({
   appId:'cli_0123456789abcdef',appSecret:'fixture',...callbacks,logger:silent,
   httpInstance:{request:async()=>({code:0,data:{URL:`ws://127.0.0.1:${server.address().port}?device_id=fixture&service_id=1`,ClientConfig:{PingInterval:30,ReconnectCount:5,ReconnectInterval:1,ReconnectNonce:0}}})}
  }),
  cleanupFeishuWsClient:({accountId,wsClient})=>{wsClient?.close({force:true});clients.delete(accountId);},
  waitForFeishuWsCycleEnd:({terminalError})=>terminalError,formatFeishuWsErrorForLog:String
 },'monitorWebSocket');
 try{
  await monitorWebSocket({account:{appId:'cli_0123456789abcdef',domain:'feishu'},accountId:'real-sdk',runtime:{log:m=>logs.push(m),error:m=>logs.push(m)},abortSignal:ctl.signal,eventDispatcher:{}});
  assert.equal(connections,1,JSON.stringify(logs));assert.equal(record.snapshot().a100RecoveryState,'cooldown');
  assert.ok(connectionReports.some(value=>value.a100ConnectionReady===true&&value.a100ConnectionAppId==='cli_0123456789abcdef'));
  assert.equal(record.snapshot().a100ConnectionReady,false);
  assert.equal(client.dataCache.a100ClearTimer,undefined);
 }finally{
  ctl.abort();client?.close({force:true});for(const socket of server.clients)socket.terminate();
  await new Promise(r=>server.close(r));
 }
});
