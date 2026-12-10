import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {createTaskManager}=require('./openclaw-runtime/channel-task-manager.cjs');
const {createWebTaskBridge}=require('./openclaw-runtime/channel-task-web.cjs');
const wait=()=>new Promise(setImmediate);
const deferred=()=>{let resolve;return {promise:new Promise(r=>resolve=r),resolve};};
function setup(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'web-tasks-'));
 const manager=createTaskManager({file:path.join(dir,'tasks.json'),setTimer:()=>({}),clearTimer:()=>{}});
 t.after(()=>{manager.shutdown();fs.rmSync(dir,{recursive:true,force:true});});
 const bridge=createWebTaskBridge(manager),events=[],responses=[],runs=[],errors=[],finals=[];
 const ctx=(text,id)=>({A100WebTask:true,A100WebAgent:'main',SessionKey:'agent:main:main',Provider:'webchat',SenderId:'operator',RawBody:text,MessageSid:id,CommandAuthorized:true,A100TaskNotify:(message,tag)=>events.push({message,tag})});
 const send=(text,id,run=()=>{})=>bridge({ctx:ctx(text,id),cfg:{},respond:(...p)=>responses.push(p),work:async respond=>{runs.push(id);respond(true,{runId:id,status:'started'});return run();},finish:()=>finals.push(id),fail:e=>errors.push(e)});
 return {manager,send,ctx,events,responses,runs,errors,finals};
}
test('browser A streams while B is durably acknowledged; local controls skip native transcripts',async t=>{
 const s=setup(t),a=deferred();const A=s.send('中文任务A','a',()=>a.promise);await wait();
 const B=s.send('中文任务B','b');await wait();
 assert.deepEqual(s.runs,['a']);assert.equal(s.responses.length,2);assert.match(s.events[0].message,/已排队：中文任务B/);
 await s.send('查看任务','c');assert.deepEqual(s.runs,['a']);assert.ok(s.finals.includes('c'));
 await s.send('取消任务 1','d');await B;assert.ok(s.finals.includes('b'));
 a.resolve();await A;assert.deepEqual(s.errors,[]);
});
test('browser history pages finish locally without entering native chat execution',async t=>{
 const s=setup(t);
 for(let i=1;i<=12;i++)await s.send(`历史任务${i}`,`history-${i}`);
 const before=s.manager.snapshot(),runs=[...s.runs];
 for(const [index,command] of ['查看历史任务 2','查看历史任务2','查看历史任务第2页','task history 2'].entries()){
  const id=`page-${index}`;
  await s.send(command,id,()=>assert.fail('history entered native chat'));
  assert.ok(s.finals.includes(id));
  assert.match(s.events.at(-1).message,/第2\/2页|Page 2\/2/);
  assert.deepEqual(s.runs,runs);
  assert.deepEqual(s.manager.snapshot(),before);
 }
 assert.deepEqual(s.errors,[]);
});
test('duplicate in-flight browser request never ends or executes the original twice',async t=>{
 const s=setup(t),a=deferred();const A=s.send('A','id',()=>a.promise);await wait();await s.send('A','id');
 assert.deepEqual(s.runs,['id']);assert.deepEqual(s.finals,[]);assert.equal(s.responses.at(-1)[1].status,'in_flight');a.resolve();await A;
});
test('browser identical queued text closes only the duplicate request and keeps the original queued task',async t=>{
 const s=setup(t),hold=deferred();
 const A=s.send('blocking','a',()=>hold.promise);await wait();
 const B=s.send('查询深圳天气','b');await wait();
 await s.send('查询深圳天气','c',()=>assert.fail('duplicate task ran'));
 assert.deepEqual(s.runs,['a']);assert.equal(s.manager.snapshot().tasks.length,2);
 assert.ok(s.finals.includes('c'));assert.ok(!s.finals.includes('b'));
 assert.match(s.events.at(-1).message,/相同任务已在等待队列中/);
 hold.resolve();await A;await B;
 assert.deepEqual(s.runs,['a','b']);assert.deepEqual(s.errors,[]);
});
test('browser stop reaches only original attempt and starts queued B after its cleanup',async t=>{
 const s=setup(t),a=deferred();let aborted=false;
 const A=s.send('A','a',()=>s.manager.attempt({sessionId:'original'},async p=>{p.abortSignal.addEventListener('abort',()=>aborted=true);await a.promise;}));await wait();
 const B=s.send('B','b');await wait();await s.send('停止当前任务','stop');assert.equal(aborted,true);assert.deepEqual(s.runs,['a']);
 a.resolve();await A;await B;assert.deepEqual(s.runs,['a','b']);
});
test('browser queue scopes do not cross selected global agents or automation',async t=>{
 const s=setup(t),a=deferred();const A=s.send('A','a',()=>a.promise);await wait();let ran=false;
 await s.manager.run({...s.ctx('B','b'),A100WebAgent:'other'}, {},()=>{ran=true;});assert.equal(ran,true);
 await s.manager.run({...s.ctx('automatic','auto'),InputProvenance:{kind:'internal'}},{},()=>1);
 assert.equal(s.manager.snapshot().tasks.length,2);a.resolve();await A;
});
test('web resource choice resumes the held original task while B stays queued',async t=>{
 const s=setup(t);s.manager.configure({isResourceChoice:c=>c.RawBody==='重新检测'});
 await s.send('A','a',()=>s.manager.resourceEvent(null,'choice','token'));
 const B=s.send('B','b');await wait();let count=0;
 await s.send('重新检测','check',()=>{s.manager.resourceEvent(null,'resumed');count++;});await B;
 assert.equal(count,1);assert.equal(s.manager.snapshot().tasks.length,2);assert.deepEqual(s.runs,['a','check','b']);
});
test('native webchat resource identity matches admission identity, including routed channel accounts',async t=>{
 const {createResourceNotices}=require('./openclaw-runtime/arm-resource-notices.cjs');
 const policy=JSON.parse(fs.readFileSync(new URL('../config/arm-resource-notices.json',import.meta.url)));
 const s=setup(t);let disk=90,runs=0;
 const resources=createResourceNotices({taskManager:s.manager,arch:'arm64',policyPath:'/policy',readFile:p=>p==='/policy'?JSON.stringify(policy):'MemTotal: 4096000 kB\nMemAvailable: 3000000 kB\n',statfs:()=>({blocks:100,bfree:100-disk,bavail:100-disk}),setTimer:()=>({}),clearTimer:()=>{},log:()=>{}});
 const native=text=>({SessionKey:'agent:main:main',Provider:'webchat',Surface:'webchat',OriginatingChannel:'feishu',AccountId:'account',MessageThreadId:'thread',CommandAuthorized:true,RawBody:text});
 const run=async(text,id)=>s.manager.run({...native(text),A100WebTask:true,A100WebAgent:'main',MessageSid:id,A100TaskNotify:()=>{}},{},()=>resources.runReply({ctx:native(text)},()=>++runs));
 await run('原始任务','a');assert.equal(s.manager.snapshot().tasks[0].state,'waiting_resource');
 await run('重新检测','b');assert.equal(runs,0);assert.equal(s.manager.snapshot().tasks.length,1);
 disk=10;await run('重新检测','c');assert.equal(runs,1);assert.equal(s.manager.snapshot().tasks[0].state,'completed');
});
