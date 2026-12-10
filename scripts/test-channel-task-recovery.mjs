import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {createTaskManager,parseCommand}=require('./openclaw-runtime/channel-task-manager.cjs');
const {createTaskConfigAdapter,canNotifyChannel}=require('./openclaw-runtime/channel-task-config.cjs');
const {createWebTaskBridge}=require('./openclaw-runtime/channel-task-web.cjs');
const {createResourceNotices}=require('./openclaw-runtime/arm-resource-notices.cjs');
const policy=JSON.parse(fs.readFileSync(new URL('../config/arm-resource-notices.json',import.meta.url)));
const turn=()=>new Promise(setImmediate);
const deferred=()=>{let resolve;return {promise:new Promise(r=>resolve=r),resolve};};
let sid=0;
const ctx=(text,extra={})=>({Provider:'feishu',SessionKey:'agent:main:feishu:a:direct:p',AccountId:'a',SenderId:'p',From:'p',To:'p',RawBody:text,Body:text,MessageSid:String(++sid),CommandAuthorized:true,...extra});
function setup(t,options={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'task-recovery-')),file=path.join(dir,'tasks.json'),all=[],notes=[];let time=10000;
 const make=()=>{const m=createTaskManager({file,now:()=>time,setTimer:()=>({}),clearTimer:()=>{},log:()=>{},...options});m.configure({notify:async p=>notes.push(p)});all.push(m);return m;};
 t.after(()=>{for(const m of all)m.shutdown();fs.rmSync(dir,{recursive:true,force:true});});
 return {dir,file,notes,make,advance:n=>time+=n};
}
async function submit(m,c,work){let done;await m.ingress(()=>{done=m.run(c,{},work);return done;});return {done};}
async function pending(m,text='original',extra={}){
 const a=deferred(),A=await submit(m,ctx('running',extra),()=>a.promise),c=ctx(text,extra),B=await submit(m,c,()=>assert.fail('pending task auto-ran'));
 m.shutdown();await A.done;await B.done;a.resolve();await turn();return c;
}
test('resume commands are exact, bilingual, and never match ordinary prose',()=>{
 for(const s of ['恢复任务 2','resume task #2'])assert.deepEqual(parseCommand(s),{action:'resume',number:2});
 for(const s of ['请解释恢复任务 2','恢复任务 2 后发邮件','`resume task 2`','> 恢复任务 2','恢复任务 0','恢复任务 2\n删除文件'])assert.equal(parseCommand(s),null);
});
test('graceful close freezes admission, lets A finish, preserves B and never starts B automatically',async t=>{
 const s=setup(t),m=s.make(),a=deferred();let signal;
 const A=await submit(m,ctx('A'),()=>m.attempt({sessionId:'session',sessionKey:'key',runId:'run-A'},p=>{signal=p.abortSignal;return a.promise;}));
 const B=await submit(m,ctx('B'),()=>assert.fail());m.beginShutdown();
 assert.equal(signal.aborted,false);await m.run(ctx('C'),{},()=>assert.fail());
 a.resolve();await A.done;assert.equal(m.snapshot().tasks[0].state,'completed');assert.equal(m.snapshot().tasks[1].state,'queued');
 m.shutdown();await B.done;const next=s.make();assert.deepEqual(next.snapshot().tasks.map(t=>t.state),['completed','pending_recovery']);
});
test('fresh process restores saved input only after user command, with fresh route and authority',async t=>{
 const s=setup(t),old=s.make();const original=await pending(old,'查询天气',{MediaUrls:['https://example.test/a'],apiKey:'must-not-save',CommandAuthorized:true});
 const m=s.make();assert.equal(m.snapshot().tasks[1].state,'pending_recovery');assert.doesNotMatch(fs.readFileSync(s.file,'utf8'),/must-not-save|CommandAuthorized/);
 await m.run(ctx('查看任务'),{},()=>assert.fail());
 let got;const command=ctx('恢复任务 1',{To:'current-target',CommandAuthorized:true});
 await m.run(command,{},()=>{got=m.input(command);});
 assert.equal(got.RawBody,original.RawBody);assert.equal(got.To,'current-target');assert.equal(got.CommandAuthorized,true);assert.deepEqual(got.MediaUrls,['https://example.test/a']);
 assert.equal(m.snapshot().tasks.length,2);assert.equal(m.snapshot().tasks[1].state,'completed');
 await m.run(original,{},()=>assert.fail('original platform replay executed twice'));
 assert.match(s.notes.at(-1).content,/无需重复提交/);
});
test('all five channels and web use authenticated recovery; other peers/accounts/threads cannot restore',async t=>{
 for(const channel of ['feishu','telegram','whatsapp','openclaw-weixin','wecom-openclaw-plugin','webchat']){
  const s=setup(t),old=s.make(),extra=channel==='webchat'?{Provider:'webchat',A100WebTask:true,A100WebAgent:'main',A100TaskNotify:()=>{}}:{Provider:channel};
  await pending(old,'original',extra);const m=s.make();
  for(const deny of [{SenderId:'other'},{AccountId:'other'},{MessageThreadId:'other'},{CommandAuthorized:false}])await m.run(ctx('恢复任务 1',{...extra,...deny}),{},()=>assert.fail());
  assert.equal(m.snapshot().tasks[1].state,'pending_recovery');
  await m.run(ctx('查看任务',extra),{},()=>assert.fail());
  let runs=0;await m.run(ctx('resume task 1',extra),{},()=>runs++);assert.equal(runs,1);
 }
});
test('recovery commands race safely with cancellation, duplicate messages and queue limits',async t=>{
 const s=setup(t),old=s.make();await pending(old);const m=s.make(),validation=deferred();
 await m.run(ctx('查看任务'),{},()=>assert.fail());
 m.configure({revalidate:()=>validation.promise});const c=ctx('恢复任务 1');
 const first=m.run(c,{},()=>assert.fail());await turn();await m.run(c,{},()=>assert.fail());
 await m.run(ctx('取消任务 1'),{},()=>assert.fail());validation.resolve({});await first;
 assert.equal(m.snapshot().tasks[1].state,'cancelled');
});
test('restored task joins current queue, remains cancellable and uses the latest configuration',async t=>{
 const s=setup(t),old=s.make();await pending(old);const m=s.make(),a=deferred();let key='latest',got;
 m.configure({revalidate:async()=>({key})});const A=await submit(m,ctx('new running'),()=>a.promise);
 await m.run(ctx('查看任务'),{},()=>assert.fail());
 const c=ctx('恢复任务 1'),B=await submit(m,c,cfg=>got=[m.input(c).RawBody,cfg.key]);
 assert.equal(m.snapshot().tasks.find(t=>t.number===2).state,'queued');key='updated-again';a.resolve();await A.done;await B.done;
 assert.deepEqual(got,['original','updated-again']);
});
test('recovered files must still exist unchanged; errors keep the request available',async t=>{
 const s=setup(t),file=path.join(s.dir,'attachment.txt');fs.writeFileSync(file,'original');const old=s.make();await pending(old,'file task',{MediaPath:file});
 fs.writeFileSync(file,'changed and longer');const m=s.make();await m.run(ctx('查看任务'),{},()=>assert.fail());await m.run(ctx('恢复任务 1'),{},()=>assert.fail());
 assert.match(s.notes.at(-1).content,/附件已失效或发生变化/);assert.equal(m.snapshot().tasks[1].state,'pending_recovery');
});
test('recoverable entries outlive 100 completed records; expiry clears content without running it',async t=>{
 const s=setup(t,{recoveryTtlMs:100}),old=s.make();await pending(old);const m=s.make();
 for(let i=0;i<105;i++)await m.run(ctx('new '+i,{SessionKey:'another'}),{},()=>1);
 assert.equal(m.snapshot().tasks.filter(t=>t.state==='pending_recovery').length,1);assert.equal(m.snapshot().tasks.length,101);
 await m.run(ctx('查看任务'),{},()=>assert.fail());s.advance(101);await m.run(ctx('恢复任务 1'),{},()=>assert.fail());
 const ended=m.snapshot().tasks.find(t=>t.number===2);assert.equal(ended.reason,'recovery-expired');assert.equal(ended.saved,undefined);
});
test('recovery limits reject new intake without silently evicting pending requests',async t=>{
 const s=setup(t,{maxRecovery:2}),old=s.make();await pending(old);const m=s.make();
 const a=deferred(),A=await submit(m,ctx('new A'),()=>a.promise);
 await m.run(ctx('new B'),{},()=>assert.fail());assert.match(s.notes.at(-1).content,/exceed the recovery limit/);
 assert.equal(m.snapshot().tasks[1].state,'pending_recovery');a.resolve();await A.done;
});
test('native recovery is held only for an interrupted owned run, never unrelated sessions or runs',async t=>{
 const s=setup(t),m=s.make(),a=deferred();
 const A=await submit(m,ctx('A'),()=>m.attempt({sessionKey:'canonical',sessionId:'s',runId:'owned'},()=>a.promise));
 m.shutdown();await A.done;a.resolve();await turn();const next=s.make();
 assert.equal(next.ownsNativeRecovery('canonical',{sessionId:'s',restartRecoveryRuns:[{runId:'owned'}]}),true);
 assert.equal(next.ownsNativeRecovery('canonical',{sessionId:'s',restartRecoveryRuns:[{runId:'unrelated'}]}),false);
 assert.equal(next.ownsNativeRecovery('other',{sessionId:'s'}),false);assert.equal(next.ownsNativeRecovery('canonical',{sessionId:'new'}),false);
 await next.run(ctx('恢复任务 1'),{},()=>assert.fail('partially executed task was replayed'));
});
test('normal completion does not claim native recovery of a later unmanaged run',async t=>{
 const s=setup(t),m=s.make();await m.run(ctx('A'),{},()=>m.attempt({sessionKey:'k',sessionId:'s',runId:'done'},()=>1));
 assert.equal(m.ownsNativeRecovery('k',{sessionId:'s'}),false);
});
test('restart sends one local summary per owner; failed notices never execute requests',async t=>{
 const s=setup(t),old=s.make();await pending(old);const m=s.make();s.notes.length=0;
 await m.announceRecovery({});await m.announceRecovery({});assert.equal(s.notes.length,1);assert.match(s.notes[0].content,/Service restored: 1 task\(s\) awaiting recovery, 1 interrupted/);
 await m.run(ctx('查看任务'),{},()=>assert.fail());assert.match(s.notes.at(-1).content,/待恢复/);
 const again=s.make();await again.announceRecovery({});assert.equal(s.notes.filter(n=>n.content.startsWith('Service restored')).length,1);
});
test('same-process shutdown clears old resource consent and recovered tasks must recheck',async t=>{
 const s=setup(t),m=s.make();let disk=90,runs=0;
 const resources=createResourceNotices({taskManager:m,arch:'arm64',policyPath:'/policy',readFile:p=>p==='/policy'?JSON.stringify(policy):'MemTotal: 4096000 kB\nMemAvailable: 3000000 kB\n',statfs:()=>({blocks:100,bfree:100-disk,bavail:100-disk}),setTimer:()=>({}),clearTimer:()=>{},log:()=>{}});
 const original=ctx('original');await m.run(original,{},()=>resources.runReply({ctx:original},()=>runs++));
 m.shutdown();m.startup();await m.run(ctx('查看任务'),{},()=>assert.fail());const command=ctx('恢复任务 1');
 await m.run(command,{},()=>resources.runReply({ctx:m.input(command)},()=>runs++));
 assert.equal(runs,0);assert.equal(m.snapshot().tasks[0].state,'waiting_resource');
 const choice=ctx('重新检测');disk=40;await m.run(choice,{},()=>resources.runReply({ctx:choice},effective=>{assert.equal(effective.RawBody,'original');runs++;}));
 assert.equal(runs,1);assert.equal(m.snapshot().tasks[0].state,'completed');
});
test('browser recovery injects the original content into the native chat request',async t=>{
 const s=setup(t),old=s.make(),extra={Provider:'webchat',A100WebTask:true,A100WebAgent:'main',A100TaskNotify:()=>{}};
 await pending(old,'original browser task',extra);const m=s.make(),bridge=createWebTaskBridge(m);let content;
 await m.run(ctx('查看任务',extra),{},()=>assert.fail());
 await bridge({ctx:ctx('恢复任务 1',extra),cfg:{},respond:()=>{},work:async(_respond,_cfg,input)=>{content=input.RawBody;},finish:()=>{},fail:assert.fail});
 assert.equal(content,'original browser task');
});
test('reset conversation invalidates pending recovery and original session changes block revalidation',async t=>{
 const s=setup(t),old=s.make();await pending(old);const m=s.make();await m.run(ctx('/new'),{},()=>{});
 await m.run(ctx('恢复任务 1'),{},()=>assert.fail());assert.equal(m.snapshot().tasks[1].state,'interrupted');
 let entry={sessionId:'old'},cfg={};const adapter=createTaskConfigAdapter({loadSession:()=>({cfg,entry}),resolveModel:()=>({provider:'p',model:'m'})});
 const c=ctx('A'),pin=adapter.capture(c,cfg);entry={sessionId:'new'};assert.throws(()=>adapter.revalidate(c,cfg,pin),/conversation was reset/);
});
test('failed recovery persistence cannot execute and retains the saved request',async t=>{
 const s=setup(t),old=s.make();await pending(old);const m=s.make();m.snapshot();await m.run(ctx('查看任务'),{},()=>assert.fail());
 fs.unlinkSync(s.file);fs.mkdirSync(s.file);
 await m.run(ctx('恢复任务 1'),{},()=>assert.fail());
 const task=m.snapshot().tasks.find(t=>t.number===2);assert.equal(task.state,'pending_recovery');assert.equal(task.saved.content.RawBody,'original');
 assert.match(s.notes.at(-1).content,/任务操作无法保存|恢复任务保存失败/);fs.rmSync(s.file,{recursive:true});
});
test('web summaries are shown only in the matching agent and session, once',async t=>{
 const s=setup(t),old=s.make(),extra={Provider:'webchat',A100WebTask:true,A100WebAgent:'main',A100TaskNotify:()=>{}};
 const original=await pending(old,'original',extra),m=s.make(),notes=[];
 for(const target of [{sessionKey:'other',agentId:'main'},{sessionKey:original.SessionKey,agentId:'other'}])await m.announceWebRecovery({...target,cfg:{},notify:message=>notes.push(message)});
 assert.deepEqual(notes,[]);
 await m.announceWebRecovery({sessionKey:original.SessionKey,agentId:'main',cfg:{},notify:message=>notes.push(message)});
 await m.announceWebRecovery({sessionKey:original.SessionKey,agentId:'main',cfg:{},notify:message=>notes.push(message)});
 assert.equal(notes.length,1);assert.match(notes[0],/Service restored/);
});
test('recovered input does not replace nested operations for other sessions',async t=>{
 const s=setup(t),old=s.make();await pending(old);const m=s.make(),c=ctx('恢复任务 1');
 await m.run(ctx('查看任务'),{},()=>assert.fail());
 await m.run(c,{},()=>{assert.equal(m.input(c).RawBody,'original');assert.equal(m.input(ctx('other task',{SessionKey:'another'})).RawBody,'other task');});
});
test('startup summary respects saved language and skips disabled or removed channel accounts',async t=>{
 const s=setup(t),old=s.make();await pending(old,'中文任务');const m=s.make();m.configure({canNotify:canNotifyChannel});s.notes.length=0;
 await m.announceRecovery({channels:{feishu:{accounts:{other:{}}}}});assert.equal(s.notes.length,0);
 await m.announceRecovery({channels:{feishu:{accounts:{a:{enabled:false}}}}});assert.equal(s.notes.length,0);
 await m.announceRecovery({channels:{feishu:{accounts:{a:{}}}}});assert.equal(s.notes.length,1);assert.match(s.notes[0].content,/服务已恢复/);
});
