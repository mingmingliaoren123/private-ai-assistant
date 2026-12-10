import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {createTaskManager}=require('./openclaw-runtime/channel-task-manager.cjs');
const {taskTitle}=require('./openclaw-runtime/channel-task-presentation.cjs');
const turn=()=>new Promise(setImmediate);
const defer=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
let sequence=0;
const ctx=(text,extra={})=>({Provider:'feishu',SessionKey:'agent:main:feishu:default:peer',AccountId:'default',SenderId:'peer',From:'peer',To:'peer',CommandAuthorized:true,RawBody:text,MessageSid:String(++sequence),...extra});
function setup(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'task-display-')),file=path.join(dir,'tasks.json'),notes=[];let time=1000;
 const m=createTaskManager({file,now:()=>time,setTimer:()=>({}),clearTimer:()=>{},log:()=>{}});
 m.configure({notify:async p=>notes.push(p)});
 t.after(()=>{m.shutdown();fs.rmSync(dir,{recursive:true,force:true});});
 const send=(text,work=()=>assert.fail('management called a model'),extra={})=>m.run(ctx(text,extra),{},work);
 const submit=async(text,work,extra={})=>{let done;await m.ingress(()=>{done=send(text,work,extra);return done;});return {done};};
 return {m,file,notes,send,submit,advance:ms=>time+=ms};
}
test('names are bounded locally by Unicode characters while execution retains full original input',async t=>{
 for(const text of ['请帮我查询深圳过去30天气温','Please help me check the weather','查'.repeat(80),'😀'.repeat(45)]){
  const name=taskTitle({request:text});assert.ok(Array.from(name).length<=31);assert.ok(!name.includes('\uFFFD'));
 }
 assert.equal(taskTitle({request:'请帮我查询深圳过去30天气温'}),'请帮我查询深圳过去30天气温');
 const s=setup(t),hold=defer(),original='请帮我查询深圳'.repeat(15)+'，只分析，不要发送邮件';
 const A=await s.submit(original,()=>hold.promise);
 assert.equal(s.m.snapshot().tasks[0].request,original);
 await s.send('查看任务');assert.doesNotMatch(s.notes.at(-1).content,/#\d|0分钟/);
 assert.ok(s.notes.at(-1).content.includes(taskTitle({request:original})));
 hold.resolve();await A.done;
});
test('system attachment titles follow display language while user text and filenames remain unchanged',async t=>{
 const s=setup(t),hold=defer();
 const A=await s.submit('<media:audio>',()=>hold.promise,{MediaType:'audio/ogg',MediaUrl:'https://invalid/audio'});
 await s.send('tasks');assert.match(s.notes.at(-1).content,/Voice task/);assert.doesNotMatch(s.notes.at(-1).content,/语音任务/);
 await s.send('查看任务');assert.match(s.notes.at(-1).content,/语音任务/);
 hold.resolve();await A.done;await s.send('task history');assert.match(s.notes.at(-1).content,/Voice task/);
 assert.equal(taskTitle({titleFinal:true,summary:'语音任务',titleKind:undefined},false),'语音任务');
 assert.equal(taskTitle({titleFinal:true,summary:'我的文件.pdf'},false),'我的文件.pdf');
});
test('history failure detail gives a safe reason without saving error text or input',async t=>{
 const s=setup(t);await assert.rejects(s.send('ordinary task '.repeat(4)+'private suffix',()=>{throw Error('secret diagnostic data');}));
 const row=s.m.snapshot().tasks[0];assert.equal(row.failureCode,'execution');assert.equal(row.request,undefined);
 assert.doesNotMatch(JSON.stringify(row),/secret diagnostic data|private suffix/);
 await s.send('task history');assert.match(s.notes.at(-1).content,/Execution error; check the conversation or logs/);
 await s.send('查看历史任务');assert.match(s.notes.at(-1).content,/执行出错，请查看会话或日志/);
});
test('queue positions start at one and action uses the displayed task rather than current position',async t=>{
 const s=setup(t),hold=defer(),b=defer(),order=[];
 await s.send('old history',()=>{}); // internal IDs differ from display positions
 const A=await s.submit('A',()=>hold.promise);
 const B=await s.submit('B',()=>{order.push('B');return b.promise;});
 const C=await s.submit('C',()=>order.push('C'));
 await s.send('取消任务1');assert.match(s.notes.at(-1).content,/尚未查看/);assert.equal(s.m.snapshot().tasks[2].state,'queued');
 await s.send('查看任务');assert.match(s.notes.at(-1).content,/1\. B/);assert.match(s.notes.at(-1).content,/2\. C/);assert.doesNotMatch(s.notes.at(-1).content,/old history|#\d|恢复任务/);
 hold.resolve();await A.done;await turn();assert.deepEqual(order,['B']);
 await s.send('取消任务1');assert.match(s.notes.at(-1).content,/列表已变化/);assert.equal(s.m.snapshot().tasks[3].state,'queued');
 await s.send('取消任务2');await C.done;assert.equal(s.m.snapshot().tasks[3].state,'cancelled');
 await s.send('查看任务');assert.doesNotMatch(s.notes.at(-1).content,/\d\. /);
 b.resolve();await B.done;await s.send('查看任务');assert.equal(s.notes.at(-1).content,'当前没有待处理任务。');
});
test('priority list follows actual order, and old displayed positions never target the replacement',async t=>{
 const s=setup(t),hold=defer();const A=await s.submit('A',()=>hold.promise);
 const B=await s.submit('B',()=>{}),C=await s.submit('C',()=>assert.fail('cancelled'));
 await s.send('tasks');await s.send('prioritize task 2');
 await s.send('tasks');assert.match(s.notes.at(-1).content,/1\. C[\s\S]*2\. B/);
 await s.send('cancel task 1');await C.done;
 await s.send('cancel task 1');assert.match(s.notes.at(-1).content,/list changed/);assert.equal(s.m.snapshot().tasks[1].state,'queued');
 await s.send('tasks');assert.match(s.notes.at(-1).content,/1\. B/);assert.doesNotMatch(s.notes.at(-1).content,/2\. /);
 hold.resolve();await A.done;await B.done;
});
test('same-name tasks are distinct, and selections are scoped to sender, account, thread and expire',async t=>{
 const s=setup(t),hold=defer();const A=await s.submit('same',()=>hold.promise);
 // Different original requests can intentionally have the same short title.
 const prefix='查询深圳过去一个月每天的天气并且分析温度和降水变化'.repeat(2);
 const first=prefix+'，分析上午',second=prefix+'，分析下午';
 assert.equal(taskTitle({request:first}),taskTitle({request:second}));
 const B=await s.submit(first,()=>{}),C=await s.submit(second,()=>{});
 await s.send('查看任务');
 for(const extra of [{SenderId:'other'},{AccountId:'other'},{MessageThreadId:'other'},{CommandAuthorized:false}])await s.send('取消任务2',undefined,extra);
 assert.equal(s.m.snapshot().tasks[2].state,'queued');
 s.advance(600001);await s.send('取消任务2');assert.match(s.notes.at(-1).content,/列表已变化/);
 await s.send('查看任务');await s.send('取消任务2');await C.done;
 assert.equal(s.m.snapshot().tasks[1].state,'queued');hold.resolve();await A.done;await B.done;
});
test('restart invalidates display positions, pending recovery receives fresh consecutive positions',async t=>{
 const s=setup(t),hold=defer();const A=await s.submit('running',()=>hold.promise);
 const B=await s.submit('recover me',()=>assert.fail());await s.send('查看任务');
 s.m.shutdown();await A.done;await B.done;hold.resolve();await turn();s.m.startup();
 await s.send('恢复任务1');assert.match(s.notes.at(-1).content,/尚未查看/);
 await s.send('查看任务');assert.match(s.notes.at(-1).content,/待恢复\n1\. recover me/);assert.doesNotMatch(s.notes.at(-1).content,/#\d/);
 let ran=0;await s.send('恢复任务1',()=>{ran++;});assert.equal(ran,1);
 await s.send('恢复任务1');assert.equal(ran,1);assert.match(s.notes.at(-1).content,/列表已变化/);
});
test('queued and pending recovery share one numbering scheme without renumbering the foreground task',async t=>{
 const s=setup(t),hold=defer();const A=await s.submit('old running',()=>hold.promise),B=await s.submit('old pending',()=>assert.fail());
 s.m.shutdown();await A.done;await B.done;hold.resolve();await turn();s.m.startup();
 const current=defer(),C=await s.submit('current',()=>current.promise),D=await s.submit('queued',()=>{});
 await s.send('查看任务');const text=s.notes.at(-1).content;
 assert.match(text,/当前任务\ncurrent/);assert.match(text,/等待执行\n1\. queued/);assert.match(text,/待恢复\n2\. old pending/);assert.match(text,/恢复任务2/);
 const resumed=s.send('恢复任务2',()=>{});await turn();current.resolve();await C.done;await D.done;await resumed;
});
test('failed list delivery does not authorize any indexed action and lists are delivered sequentially',async t=>{
 const s=setup(t),hold=defer();const A=await s.submit('A',()=>hold.promise),B=await s.submit('B',()=>{});
 s.m.configure({notify:async()=>{throw Error('offline');}});await s.send('查看任务');
 const notes=[];s.m.configure({notify:async p=>notes.push(p)});await s.send('取消任务1');assert.match(notes.at(-1).content,/尚未查看/);
 const wait=defer();let lists=0;
 s.m.configure({notify:async p=>{notes.push(p);if(p.content.includes('Current task')||p.content.includes('当前任务')){lists++;if(lists===1)await wait.promise;}}});
 const first=s.send('查看任务'),second=s.send('tasks');await turn();assert.equal(lists,1);
 await s.send('取消任务1');assert.match(notes.at(-1).content,/尚未查看/);
 wait.resolve();await first;await second;assert.equal(lists,2);
 await s.send('cancel task 1');await B.done;hold.resolve();await A.done;
});
test('history only appears on request and indexed deletion cannot fall back to a persistent ID',async t=>{
 const s=setup(t);await s.send('first',()=>{});s.advance(1);await s.send('second',()=>{});
 await s.send('查看任务');assert.equal(s.notes.at(-1).content,'当前没有待处理任务。');
 await s.send('删除任务记录1');assert.equal(s.m.snapshot().tasks.length,2);
 await s.send('查看历史任务');assert.match(s.notes.at(-1).content,/1\. second[\s\S]*2\. first/);
 await s.send('删除任务记录1');assert.equal(s.m.snapshot().tasks.length,1);assert.equal(s.m.snapshot().tasks[0].request,undefined);assert.equal(s.m.snapshot().tasks[0].summary,'first');
});
test('history navigation remains read-only and bypasses active work across all channels and web chat', {timeout:5000}, async t=>{
 const surfaces=['feishu','telegram','whatsapp','openclaw-weixin','wecom-openclaw-plugin','webchat'];
 for(const Provider of surfaces){
  const s=setup(t),extra={Provider,...(Provider==='webchat'?{A100WebTask:true,A100WebAgent:'main'}:{})};
  for(let i=1;i<=12;i++){await s.send(`历史示例${i}`,()=>{},extra);s.advance(1);}
  const hold=defer();t.after(()=>hold.resolve());
  const A=await s.submit('正在执行的任务',()=>hold.promise,extra);
  let queuedRan=false;
  const B=await s.submit('等待任务',()=>{queuedRan=true;},extra);
  const before=s.m.snapshot();
  await s.send('查看历史任务',undefined,extra);
  assert.match(s.notes.at(-1).content,/第1\/2页/);
  const next=/“(查看历史任务 2)”/.exec(s.notes.at(-1).content)?.[1];
  assert.equal(next,'查看历史任务 2');
  for(const command of [next,'查看历史任务2','查看历史任务第2页','task history 2']){
   assert.equal(s.m.isInteraction(command),true);
   await s.send(command,undefined,extra);
   const output=s.notes.at(-1).content;
   assert.match(output,/1\. 历史示例2[\s\S]*2\. 历史示例1/);
   assert.match(output,/第2\/2页|Page 2\/2/);
   assert.equal(queuedRan,false,'history queries must not advance queued work');
   assert.deepEqual(s.m.snapshot(),before,'history queries must not create or modify task records');
  }
  hold.resolve();await A.done;await B.done;
 }
});
test('history page selection controls only rows on the last displayed page and respects ownership',async t=>{
 const s=setup(t);
 for(let i=1;i<=12;i++){await s.send(`历史示例${i}`,()=>{});s.advance(1);}
 const before=s.m.snapshot();
 await s.send('查看历史任务2',undefined,{CommandAuthorized:false});
 assert.match(s.notes.at(-1).content,/没有任务管理权限/);
 assert.deepEqual(s.m.snapshot(),before);
 await s.send('查看历史任务2',undefined,{SenderId:'other'});
 assert.equal(s.notes.at(-1).content,'暂无历史任务。');
 await s.send('查看历史任务2');
 await s.send('删除任务记录1');
 const remaining=s.m.snapshot().tasks;
 assert.equal(remaining.length,11);
 assert.equal(remaining.some(task=>task.summary==='历史示例2'),false);
 assert.equal(remaining.some(task=>task.summary==='历史示例12'),true);
});
test('history guides to current tasks without mixing active rows or other owners into history',async t=>{
 const s=setup(t),hold=defer();
 const A=await s.submit('running',()=>hold.promise);
 await s.send('查看历史任务');assert.match(s.notes.at(-1).content,/还有未结束任务/);assert.doesNotMatch(s.notes.at(-1).content,/running ·/);
 await s.send('task history');assert.match(s.notes.at(-1).content,/Some tasks have not ended/);
 await s.send('查看历史任务',undefined,{SenderId:'other'});assert.equal(s.notes.at(-1).content,'暂无历史任务。');
 hold.resolve();await A.done;await s.send('查看历史任务');assert.doesNotMatch(s.notes.at(-1).content,/还有未结束任务/);
});
test('sending stage survives nested tool updates, and the next task returns to preparation',async t=>{
 const s=setup(t),hold=defer();
 const A=await s.submit('original',()=>s.m.delivery(async()=>{
   await s.m.tool('local',async()=>{});
   await s.m.delivery(async()=>{});
   await hold.promise;
 }));
 await s.send('查看任务');assert.match(s.notes.at(-1).content,/回复发送中/);
 await s.send('tasks');assert.match(s.notes.at(-1).content,/sending reply/);
 const next=defer(),B=await s.submit('next',()=>next.promise);
 hold.resolve();await A.done;await turn();
 await s.send('查看任务');assert.match(s.notes.at(-1).content,/准备执行/);assert.doesNotMatch(s.notes.at(-1).content,/回复发送中/);
 next.resolve();await B.done;
});
test('a replayed management message cannot act on a newly renumbered task',async t=>{
 const s=setup(t),hold=defer();const A=await s.submit('A',()=>hold.promise),B=await s.submit('B',()=>{}),C=await s.submit('C',()=>{});
 await s.send('查看任务');const command=ctx('取消任务1');
 await s.m.run(command,{},()=>assert.fail());await B.done;
 await s.send('查看任务');assert.match(s.notes.at(-1).content,/1\. C/);
 await s.m.run(command,{},()=>assert.fail());assert.match(s.notes.at(-1).content,/该操作已处理/);assert.equal(s.m.snapshot().tasks[2].state,'queued');
 hold.resolve();await A.done;await C.done;
});
test('indexed action receipts survive a new process and reject old commands after a new list',async t=>{
 const s=setup(t),hold=defer();const A=await s.submit('A',()=>hold.promise),B=await s.submit('B',()=>{}),C=await s.submit('C',()=>assert.fail());
 await s.send('查看任务');const original=ctx('取消任务1');await s.m.run(original,{},()=>assert.fail());await B.done;
 s.m.shutdown();await A.done;await C.done;hold.resolve();await turn();
 const next=createTaskManager({file:s.file,now:()=>1000,setTimer:()=>({}),clearTimer:()=>{},log:()=>{}});next.configure({notify:async p=>s.notes.push(p)});t.after(()=>next.shutdown());
 await next.run(ctx('查看任务'),{},()=>assert.fail());assert.match(s.notes.at(-1).content,/1\. C/);
 await next.run(original,{},()=>assert.fail());assert.match(s.notes.at(-1).content,/该操作已处理/);
 assert.equal(next.snapshot().tasks.find(t=>t.summary==='C').state,'pending_recovery');
});
test('browser success clears only task status notes and does not create a completed status card',async t=>{
 const s=setup(t),events=[],hold=defer();
 const extra={Provider:'webchat',A100WebTask:true,A100WebAgent:'main',A100TaskNotify:(message,tag)=>events.push({message,tag})};
 const A=await s.submit('A',()=>hold.promise,extra),B=await s.submit('B',()=>{},extra);
 assert.ok(events.some(e=>e.message.includes('Queued: B')));
 hold.resolve();await A.done;await B.done;
 assert.ok(events.filter(e=>e.tag.remove).length===2);
 assert.equal(events.some(e=>/completed|已完成|#\d/i.test(e.message)),false);
});
