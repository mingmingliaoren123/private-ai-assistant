import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {createTaskManager,parseCommand}=require('./openclaw-runtime/channel-task-manager.cjs');
const {createTaskConfigAdapter}=require('./openclaw-runtime/channel-task-config.cjs');
const {createWebTaskBridge}=require('./openclaw-runtime/channel-task-web.cjs');
const turn=()=>new Promise(setImmediate);
const deferred=()=>{let resolve,reject;return {promise:new Promise((a,b)=>{resolve=a;reject=b;}),resolve,reject};};
let sequence=0;
const ctx=(text,extra={})=>({Provider:'feishu',SessionKey:'agent:main:shared',AccountId:'default',SenderId:'peer',RawBody:text,CommandAuthorized:true,MessageSid:String(++sequence),...extra});
const web=(text,extra={})=>ctx(text,{A100WebTask:true,A100WebAgent:'main',A100TaskNotify:()=>{},...extra});
function setup(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'a100-shared-'));
 const m=createTaskManager({file:path.join(dir,'tasks.json'),setTimer:()=>({}),clearTimer:()=>{}}),notes=[];
 m.configure({notify:async p=>notes.push(p.content)});
 t.after(()=>{m.shutdown();fs.rmSync(dir,{recursive:true,force:true});});
 return {m,notes};
}
async function submit(m,c,work){let done;await m.ingress(()=>done=m.run(c,{},work));return {done};}

test('native canonical session scope shares aliases and survives session creation/reset; global agents stay isolated',()=>{
 let sessionId;
 const a=createTaskConfigAdapter({loadSession:(key,{agentId})=>({storePath:`/state/${agentId}/sessions.json`,canonicalKey:key==='alias'?'main':key,entry:sessionId?{sessionId}:undefined})});
 const channel=ctx('A',{SessionKey:'alias'}),browser=web('B',{SessionKey:'main'});
 assert.equal(a.executionScope(channel),a.executionScope(browser));
 const original=a.executionScope(channel);sessionId='first';assert.equal(a.executionScope(channel),original);
 sessionId='after-new';assert.equal(a.executionScope(channel),original);
 assert.notEqual(a.executionScope(web('A',{SessionKey:'global',A100WebAgent:'main'})),a.executionScope(web('B',{SessionKey:'global',A100WebAgent:'other'})));
});

test('shared channel/browser queue precedes all session writes; different sessions continue concurrently',async t=>{
 const {m}=setup(t),gate=deferred(),writes=[];
 const adapter=createTaskConfigAdapter({loadSession:key=>({storePath:'/state/main',canonicalKey:key==='alias'?'agent:main:shared':key})});
 m.configure({executionScope:adapter.executionScope});
 const A=await submit(m,ctx('A',{SessionKey:'alias'}),async()=>{writes.push('A');await gate.promise;});
 const B=await submit(m,web('B'),()=>writes.push('B'));
 assert.deepEqual(writes,['A']);assert.equal(m.snapshot().tasks[1].state,'queued');
 assert.equal(m.snapshot().tasks[0].lane,m.snapshot().tasks[1].lane);
 assert.notEqual(m.snapshot().tasks[0].owner,m.snapshot().tasks[1].owner);
 await m.run(ctx('C',{SessionKey:'agent:main:separate'}),{},()=>writes.push('C'));
 assert.deepEqual(writes,['A','C']);gate.resolve();await A.done;await B.done;assert.deepEqual(writes,['A','C','B']);
});

test('unresolvable session fails closed before acknowledgement or writes',async t=>{
 const {m,notes}=setup(t);let accepted=false;
 m.configure({executionScope:()=>{throw Error('store unavailable');}});
 await m.run(ctx('A',{A100TaskAccepted:()=>accepted=true}),{},()=>assert.fail('must not write'));
 assert.equal(accepted,false);assert.equal(m.snapshot().tasks.length,0);assert.match(notes.at(-1),/无法确认原会话|conversation could not be resolved/);
});

test('authorized browser stop targets the channel original and freezes queue through native partial persistence',async t=>{
 const {m}=setup(t),cleanup=deferred(),partials=deferred();let aborted=false,bRan=false,seen;
 const A=await submit(m,ctx('A'),()=>m.attempt({sessionId:'original'},async p=>{
   p.abortSignal.addEventListener('abort',()=>aborted=true);await cleanup.promise;throw Object.assign(Error('aborted'),{name:'AbortError'});
 }));
 const B=await submit(m,web('B'),()=>bRan=true);
 const stop=m.run(web('停下当前任务',{
   A100TaskCanStop:details=>{seen=details.task.messageId;return true;},
   A100TaskStop:task=>m.abortWeb({sessionKey:'agent:main:shared',agentId:'main',runId:task.messageId,authorize:()=>true,afterAbort:()=>partials.promise})
 }),{},()=>assert.fail('stop must not enter transcript'));
 await turn();assert.equal(seen,m.snapshot().tasks[0].messageId);assert.equal(aborted,true);
 cleanup.resolve();await A.done;await turn();assert.equal(bRan,false,'native partial writes still own the lane');
 partials.resolve();await stop;await B.done;assert.equal(bRan,true);
 assert.equal(m.snapshot().tasks[0].state,'cancelled');assert.equal(m.snapshot().tasks[0].reason,'user-stop');
});

test('channel cannot stop another sender and denied browser native authorization never cancels',async t=>{
 const {m}=setup(t),gate=deferred();let aborted=false;
 const A=await submit(m,ctx('A'),()=>m.attempt({sessionId:'original'},async p=>{p.abortSignal.addEventListener('abort',()=>aborted=true);await gate.promise;}));
 await m.run(ctx('停下当前任务',{SenderId:'stranger'}),{},()=>assert.fail());
 await m.run(web('停下当前任务',{A100TaskCanStop:()=>false,A100TaskStop:()=>assert.fail('denied')}),{},()=>assert.fail());
 assert.equal(await m.abortWeb({sessionKey:'agent:main:shared',agentId:'main',authorize:()=>false}),false);
 assert.equal(aborted,false);assert.equal(m.snapshot().tasks[0].state,'running');gate.resolve();await A.done;
});

test('browser ownership is checked even when two devices share the same task owner',async t=>{
 const {m}=setup(t),gate=deferred();
 const A=await submit(m,web('A',{A100TaskAbortOwner:{ownerDeviceId:'one'}}),()=>gate.promise);
 await m.run(web('停止当前任务',{A100TaskCanStop:({owner})=>owner.ownerDeviceId==='two'}),{},()=>assert.fail());
 assert.equal(m.snapshot().tasks[0].state,'running');gate.resolve();await A.done;
});

test('stop aliases and numbered continuation are exact commands only',()=>{
 for(const value of ['停下当前任务','停止当前任务','stop current task'])assert.equal(parseCommand(value).action,'stop');
 for(const value of ['继续执行任务1','continue task 1'])assert.equal(parseCommand(value).action,'continueHelp');
 for(const value of ['请解释停下当前任务','“停下当前任务”','> 停下当前任务','`停下当前任务`','继续执行任务1并发邮件','停下当前任务\n查看任务','恢复任务1并继续'])assert.equal(parseCommand(value),null,value);
});

test('numbered continuation guides queued and terminal tasks without executing, resuming or granting resources',async t=>{
 const {m,notes}=setup(t),gate=deferred();let runs=0;
 const A=await submit(m,ctx('A'),()=>gate.promise);
 const B=await submit(m,ctx('B'),()=>runs++);
 await m.run(ctx('查看任务'),{},()=>assert.fail());
 await m.run(ctx('继续执行任务1'),{},()=>assert.fail('guidance cannot run original or command'));
 assert.match(notes.at(-1),/正在排队/);assert.equal(runs,0);
 gate.resolve();await A.done;await B.done;
 await m.run(ctx('查看历史任务'),{},()=>assert.fail());
 await m.run(ctx('继续执行任务1'),{},()=>assert.fail());assert.match(notes.at(-1),/已结束/);assert.equal(runs,1);
});

test('numbered continuation guides pending recovery using the displayed number',async t=>{
 const {m,notes}=setup(t),gate=deferred();
 const A=await submit(m,ctx('A'),()=>gate.promise),B=await submit(m,ctx('B'),()=>assert.fail());
 m.shutdown();await A.done;await B.done;gate.resolve();await turn();m.startup();
 await m.run(ctx('查看任务'),{},()=>assert.fail());
 await m.run(ctx('继续执行任务1'),{},()=>assert.fail());
 assert.match(notes.at(-1),/恢复任务1/);assert.equal(m.snapshot().tasks[1].state,'pending_recovery');
});

test('user abort closes the browser task without failure while genuine errors during stop remain failures',async t=>{
 for(const genuine of [false,true]){
   const {m}=setup(t),gate=deferred(),errors=[];
   const bridge=createWebTaskBridge(m),input=web('A');
   const A=bridge({ctx:input,cfg:{},respond:()=>{},work:()=>m.attempt({sessionId:'s'},async()=>{await gate.promise;throw Object.assign(Error(genuine?'real failure':'aborted'),{name:genuine?'Error':'AbortError'});}),finish:()=>{},fail:e=>errors.push(e)});
   await turn();await m.run(web('停下当前任务'),{},()=>assert.fail());gate.resolve();await A;
   assert.equal(m.snapshot().tasks[0].state,genuine?'failed':'cancelled');assert.equal(errors.length,genuine?1:0);
 }
});

test('all five channels handle stop before ordinary queued work and preserve partial failure outcomes',async t=>{
 for(const Provider of ['feishu','openclaw-weixin','telegram','whatsapp','wecom-openclaw-plugin']){
   const {m}=setup(t),gate=deferred();
   const A=await submit(m,ctx('A',{Provider}),()=>gate.promise);
   const B=await submit(m,ctx('B',{Provider}),async()=>{
     await m.tool('exec',async()=>({isError:true}));m.observeResult({isError:true},'tool');return {reply:'usable reply'};
   });
   await m.run(ctx('停下当前任务',{Provider}),{},()=>assert.fail());assert.equal(m.snapshot().tasks[0].state,'stopping');
   gate.resolve();await A.done;await B.done;
   assert.equal(m.snapshot().tasks[1].state,'completed');assert.equal(m.snapshot().tasks[1].partialFailure,true);
 }
});
