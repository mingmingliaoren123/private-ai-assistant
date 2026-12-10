import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {createTaskManager,parseCommand}=require('./openclaw-runtime/channel-task-manager.cjs');
const {createResourceNotices}=require('./openclaw-runtime/arm-resource-notices.cjs');
const policy=JSON.parse(fs.readFileSync(new URL('../config/arm-resource-notices.json',import.meta.url)));
const turn=()=>new Promise(setImmediate);
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
function setup(t,opts={}) {
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'a100-tasks-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 let time=1000; const notes=[],timers=new Set(),log=[];
 const manager=createTaskManager({file:path.join(dir,'ledger.json'),now:()=>time,setTimer:f=>{timers.add(f);return f;},clearTimer:f=>timers.delete(f),log:x=>log.push(x),...opts});
 manager.configure({notify:async p=>notes.push(p)});t.after(()=>manager.shutdown());
 return {manager,notes,dir,timers,log,advance:ms=>time+=ms};
}
let message=0;
function ctx(text,extra={}){return {Provider:'feishu',SessionKey:'agent:main:feishu:account:direct:peer',AccountId:'account',SenderId:'peer',From:'peer',To:'peer',CommandAuthorized:true,RawBody:text,CommandBody:text,MessageSid:String(++message),...extra};}
async function submit(m,c,run){let done;await m.ingress(()=>{done=m.run(c,{},run);return done;});return {done};}
test('strict bilingual command parsing never interprets mentions, quotes or code',()=>{
 for(const v of ['查看任务','tasks','/tasks','停止当前任务','stop current task','取消任务 12','cancel task #12','优先执行任务 3','删除任务记录 5','补充当前任务：只检查磁盘'])assert.ok(parseCommand(v),v);
 for(const v of ['请分析“停止当前任务”是什么意思','取消定时任务并检查天气','请写取消任务 12的说明','`停止当前任务`','```\n查看任务\n```','> 查看任务','[引用: 停止当前任务]','停止当前任务\n查询天气','cancel task 1 then email me','取消任务 -1','取消任务 0','任务停止了吗'])assert.equal(parseCommand(v),null,v);
});
test('history pages accept Chinese spacing variants while keeping strict command boundaries',()=>{
 for(const value of ['查看历史任务2','查看历史任务 2','查看历史任务第2页','查看历史任务 第 2 页','查看历史任务　2','task history 2','TASK HISTORY 2']){
  assert.deepEqual(parseCommand(value),{action:'history',page:2},value);
 }
 for(const value of ['请解释查看历史任务2是什么意思','“查看历史任务2”','> 查看历史任务2','`查看历史任务2`','查看历史任务2然后删除','查看历史任务2\n停止当前任务','查看历史任务0','查看历史任务-1','查看历史任务1.5','查看历史任务10000','task history2']){
  assert.equal(parseCommand(value),null,value);
 }
});
test('A remains serial, B promptly acknowledged; native controls bypass queue and priority works',async t=>{
 const {manager:m,notes}=setup(t);const a=deferred();const order=[];
 const A=await submit(m,ctx('A'),async()=>{order.push('A');await a.promise;return 'A result';});
 const B=await submit(m,ctx('B'),async()=>{order.push('B');return 'B result';});
 const C=await submit(m,ctx('C'),async()=>{order.push('C');return 'C result';});
 assert.deepEqual(order,['A']);assert.match(notes[0].content,/Queued: B/);
 await m.run(ctx('查看任务'),{},()=>assert.fail());
 await m.run(ctx('优先执行任务 2'),{},()=>assert.fail());
 await m.run(ctx('/approve abc allow-once'),{},()=>order.push('approval'));
 await m.run(ctx('查看任务'),{},()=>assert.fail());assert.match(notes.at(-1).content,/当前任务/);
 a.resolve();assert.equal(await A.done,'A result');await B.done;await C.done;
 assert.deepEqual(order,['A','approval','C','B']);assert.deepEqual(m.snapshot().tasks.map(x=>x.state),['completed','completed','completed']);
});
test('cancel queued task does not run; stop does not advance queue until original settles',async t=>{
 const {manager:m}=setup(t);const a=deferred();let stopped=false,bRan=false;
 const A=await submit(m,ctx('A'),()=>m.attempt({sessionId:'session-A'},async p=>{p.abortSignal.addEventListener('abort',()=>stopped=true);await a.promise;}));
 const B=await submit(m,ctx('B'),()=>{bRan=true;});
 const C=await submit(m,ctx('C'),()=>assert.fail('cancelled task ran'));
 await m.run(ctx('查看任务'),{},()=>assert.fail());
 await m.run(ctx('取消任务 2'),{},()=>assert.fail());await C.done;
 await m.run(ctx('停止当前任务'),{},()=>assert.fail());assert.equal(stopped,true);assert.equal(bRan,false);
 assert.equal(m.snapshot().tasks[0].state,'stopping');a.resolve();await A.done;await B.done;assert.equal(bRan,true);
});
test('session/account/sender isolation and authorization preserved',async t=>{
 const {manager:m,notes}=setup(t);const a=deferred();let done;
 const A=await submit(m,ctx('private task'),()=>a.promise);
 await m.run(ctx('停止任务 1',{SenderId:'other'}),{},()=>assert.fail());assert.equal(m.snapshot().tasks[0].state,'running');
 await m.run(ctx('停止任务 1',{CommandAuthorized:false}),{},()=>assert.fail());assert.match(notes.at(-1).content,/没有任务管理权限/);
 const B=await submit(m,ctx('other channel',{Provider:'telegram'}),()=>{done=true;});assert.equal(done,undefined,'the same actual session is serialized across channels');
 await m.run(ctx('UI',{Provider:'webchat'}),{},()=>42);
 assert.equal(m.snapshot().tasks.length,2);a.resolve();await A.done;await B.done;assert.ok(done);
});
test('duplicate delivery, bounded queue, failure and notification failure never replay work',async t=>{
 const {manager:m,notes}=setup(t,{maxQueued:1});const a=deferred();const c=ctx('A');let calls=0;
 const A=await submit(m,c,()=>{calls++;return a.promise;});
 await m.run(c,{},()=>assert.fail('duplicate'));
 const B=await submit(m,ctx('B'),()=>{throw Error('model error');});
 await m.run(ctx('C'),{},()=>assert.fail('queue overflow'));assert.match(notes.at(-1).content,/queue is full/);
 m.configure({notify:async()=>{throw Error('offline');}});a.resolve();await A.done;await assert.rejects(B.done,/model error/);assert.equal(calls,1);
 assert.equal(m.snapshot().tasks[1].state,'failed');
});
test('identical queued text is accepted once across five channels and replay remains deduplicated after completion',async t=>{
 for(const Provider of ['feishu','telegram','whatsapp','openclaw-weixin','wecom-openclaw-plugin']){
  const {manager:m,notes}=setup(t,{maxQueued:1}),hold=deferred();let calls=0;
  const A=await submit(m,ctx('blocking',{Provider}),()=>hold.promise);
  const B=await submit(m,ctx('查询深圳天气',{Provider}),()=>{calls++;});
  const repeated=ctx('查询深圳天气',{Provider});
  await m.run(repeated,{},()=>assert.fail('duplicate text ran'));
  assert.equal(m.snapshot().tasks.length,2);assert.match(notes.at(-1).content,/相同任务已在等待队列中/);
  hold.resolve();await A.done;await B.done;assert.equal(calls,1);
  await m.run(repeated,{},()=>assert.fail('replayed duplicate ran'));
  await m.run(ctx('查询深圳天气',{Provider}),{},()=>{calls++;});
  assert.equal(calls,2); // A new request after completion still runs.
 }
});
test('queued text deduplication preserves different text, attachments and sender/thread scope',async t=>{
 const {manager:m,dir}=setup(t),hold=deferred();
 const attachment=path.join(dir,'a.txt');fs.writeFileSync(attachment,'original attachment');
 const A=await submit(m,ctx('blocking'),()=>hold.promise);
 const inputs=[ctx('same task'),ctx('same  task'),ctx('same task',{MediaPath:attachment}),ctx('same task',{A100TaskAttachments:[{content:'different attachment'}]}),ctx('same task',{SenderId:'other'}),ctx('same task',{MessageThreadId:'other'})];
 const jobs=[];let calls=0;
 for(const input of inputs)jobs.push(await submit(m,input,()=>{calls++;}));
 assert.equal(m.snapshot().tasks.length,7);
 hold.resolve();await A.done;await Promise.all(jobs.map(j=>j.done));assert.equal(calls,6);
});
test('a running task does not suppress a new identical task, but its queued copy does',async t=>{
 const {manager:m}=setup(t),hold=deferred();let calls=0;
 const A=await submit(m,ctx('same task'),()=>hold.promise);
 const B=await submit(m,ctx('same task'),()=>{calls++;});
 await m.run(ctx('same task'),{},()=>assert.fail('third task ran'));
 assert.equal(m.snapshot().tasks.length,2);
 hold.resolve();await A.done;await B.done;assert.equal(calls,1);
});
test('concurrent identical text waits for durable admission before acknowledging its queued copy',async t=>{
 const {manager:m}=setup(t),hold=deferred(),capture=deferred();let acknowledged=false;
 const A=await submit(m,ctx('blocking'),()=>hold.promise);
 m.configure({capture:()=>capture.promise});
 const B=m.run(ctx('same task'),{},()=>{});await turn();
 const duplicate=m.run(ctx('same task',{A100TaskAccepted:()=>{acknowledged=true;}}),{},()=>assert.fail('duplicate ran'));
 await turn();assert.equal(acknowledged,false);
 capture.resolve({});await duplicate;assert.equal(acknowledged,true);
 assert.equal(m.snapshot().tasks.length,2);hold.resolve();await A.done;await B;
});
test('failed original admission does not swallow the subsequent identical request',async t=>{
 const {manager:m}=setup(t),hold=deferred();let rejectCapture,captures=0,calls=0;
 const capture=new Promise((_,reject)=>{rejectCapture=reject;});
 const A=await submit(m,ctx('blocking'),()=>hold.promise);
 m.configure({capture:()=>++captures===1?capture:Promise.resolve({})});
 const B=m.run(ctx('same task'),{},()=>assert.fail('failed capture ran'));await turn();
 const C=m.run(ctx('same task'),{},()=>{calls++;});await turn();
 rejectCapture(Error('configuration unavailable'));await B;await turn();
 assert.equal(m.snapshot().tasks.length,2);hold.resolve();await A.done;await C;assert.equal(calls,1);
});
test('queued duplicate message IDs survive restart without suppressing a new request against recovery history',async t=>{
 const {manager:m,dir}=setup(t),hold=deferred();
 const A=await submit(m,ctx('blocking'),()=>hold.promise);
 const B=await submit(m,ctx('same task'),()=>assert.fail('old task started'));
 const repeated=ctx('same task');await m.run(repeated,{},()=>assert.fail('duplicate ran'));
 m.shutdown();await A.done;await B.done;hold.resolve();
 const next=createTaskManager({file:path.join(dir,'ledger.json'),now:()=>1000,setTimer:()=>({}),clearTimer:()=>{}}),notes=[];
 next.configure({notify:async p=>notes.push(p)});t.after(()=>next.shutdown());
 await next.run(repeated,{},()=>assert.fail('replayed duplicate after restart ran'));
 assert.match(notes.at(-1).content,/Already received/);
 let ran=false;await next.run(ctx('same task'),{},()=>{ran=true;});assert.equal(ran,true);
 assert.equal(next.snapshot().tasks.filter(t=>t.state==='pending_recovery').length,1);
});
test('unwritable duplicate receipt does not acknowledge a second queued task or run it',async t=>{
 const {manager:m,dir,notes}=setup(t),hold=deferred();
 const A=await submit(m,ctx('blocking'),()=>hold.promise);
 const B=await submit(m,ctx('same task'),()=>assert.fail('unwritable task started'));
 const file=path.join(dir,'ledger.json');fs.unlinkSync(file);fs.mkdirSync(file);
 await m.run(ctx('same task'),{},()=>assert.fail('duplicate ran'));
 assert.match(notes.at(-1).content,/receipt could not be saved/);assert.equal(m.snapshot().tasks.length,2);
 fs.rmSync(file,{recursive:true});m.shutdown();await A.done;await B.done;hold.resolve();
});
test('resource waiting remains the same task; recheck cannot run while high; next task stays queued',async t=>{
 const {manager:m}=setup(t);let disk=90,work=0;
 const resources=createResourceNotices({taskManager:m,arch:'arm64',policyPath:'/policy',readFile:f=>f==='/policy'?JSON.stringify(policy):'MemTotal: 4096000 kB\nMemAvailable: 3000000 kB\n',statfs:()=>({blocks:100,bfree:100-disk,bavail:100-disk}),setTimer:()=>({}),clearTimer:()=>{},log:()=>{}});
 const run=c=>m.run(c,{},()=>resources.runReply({ctx:c},()=>{work++;return 'result';}));
 await run(ctx('original A'));assert.equal(m.snapshot().tasks[0].state,'waiting_resource');
 let bRan=false;const B=await submit(m,ctx('B'),()=>{bRan=true;});
 await run(ctx('重新检测'));assert.equal(work,0);assert.equal(bRan,false);assert.equal(m.snapshot().tasks.length,2);
 await run(ctx('先清理'));assert.equal(work,0);assert.equal(bRan,false);
 disk=40;await run(ctx('重新检测'));await B.done;assert.equal(work,1);assert.equal(m.snapshot().tasks[0].state,'completed');
});
test('cancelling an unrelated queued task preserves the original resource choice',async t=>{
 const {manager:m}=setup(t);let disk=90,runs=0;
 const resources=createResourceNotices({taskManager:m,arch:'arm64',policyPath:'/policy',readFile:f=>f==='/policy'?JSON.stringify(policy):'MemTotal: 4096000 kB\nMemAvailable: 3000000 kB\n',statfs:()=>({blocks:100,bfree:100-disk,bavail:100-disk}),setTimer:()=>({}),clearTimer:()=>{},log:()=>{}});
 const run=c=>m.run(c,{},()=>resources.runReply({ctx:c},()=>{runs++;}));
 await run(ctx('original A'));const B=await submit(m,ctx('B'),()=>assert.fail('cancelled'));
 await m.run(ctx('查看任务'),{},()=>assert.fail());await m.run(ctx('取消任务1'),{},()=>assert.fail());await B.done;
 assert.equal(resources.pendingChoice(ctx('重新检测')),true);disk=40;await run(ctx('重新检测'));
 assert.equal(runs,1);assert.deepEqual(m.snapshot().tasks.map(task=>task.state),['completed','cancelled']);
});
test('browser cancellation of a queued task preserves another task resource choice',async t=>{
 const {manager:m}=setup(t);let disk=90,runs=0;
 const resources=createResourceNotices({taskManager:m,arch:'arm64',policyPath:'/policy',readFile:f=>f==='/policy'?JSON.stringify(policy):'MemTotal: 4096000 kB\nMemAvailable: 3000000 kB\n',statfs:()=>({blocks:100,bfree:100-disk,bavail:100-disk}),setTimer:()=>({}),clearTimer:()=>{},log:()=>{}});
 const extra={A100WebTask:true,A100WebAgent:'main',A100TaskNotify:()=>{}};
 const a=ctx('original A',extra);await m.run(a,{},()=>resources.runReply({ctx:a},()=>{runs++;}));
 const b=ctx('B',extra);const B=await submit(m,b,()=>assert.fail('cancelled'));
 await m.abortWeb({sessionKey:b.SessionKey,agentId:'main',runId:b.MessageSid});await B.done;
 const check=ctx('重新检测',extra);assert.equal(resources.pendingChoice(check),true);disk=40;
 await m.run(check,{},()=>resources.runReply({ctx:check},()=>{runs++;}));assert.equal(runs,1);
});
for(const action of ['停止当前任务','/stop','/new','expire','shutdown'])test(`held task resource choice is cleared by its own lifecycle: ${action}`,async t=>{
 const {manager:m,advance}=setup(t);
 const resources=createResourceNotices({taskManager:m,arch:'arm64',policyPath:'/policy',readFile:f=>f==='/policy'?JSON.stringify(policy):'MemTotal: 4096000 kB\nMemAvailable: 3000000 kB\n',statfs:()=>({blocks:100,bfree:10,bavail:10}),setTimer:()=>({}),clearTimer:()=>{},log:()=>{}});
 const original=ctx('original task');await m.run(original,{},()=>resources.runReply({ctx:original},()=>assert.fail('resource-held task ran')));
 assert.equal(resources.pendingChoice(ctx('重新检测')),true);
 if(action==='expire'){advance(policy.choiceTimeoutSeconds*1000+1);m.tick();}
 else if(action==='shutdown')m.shutdown();
 else await m.run(ctx(action),{},()=>{});
 assert.equal(resources.pendingChoice(ctx('重新检测')),false);
 assert.notEqual(m.snapshot().tasks[0].state,'waiting_resource');
});
test('nested ingress releases outer intake without early completion and no unhandled rejection',async t=>{
 const {manager:m}=setup(t);const a=deferred();let completed=false;
 await m.ingress(()=>m.ingress(async()=>{await m.run(ctx('A'),{},()=>a.promise);completed=true;}));
 assert.equal(completed,false);a.resolve();await turn();assert.equal(completed,true);
});
test('restart records interrupted tasks and never automatically executes uncertain actions',async t=>{
 const {manager:m,dir}=setup(t);const a=deferred();const A=await submit(m,ctx('sensitive original'),()=>a.promise);const B=await submit(m,ctx('waiting'),()=>assert.fail());
 const recovered=createTaskManager({file:path.join(dir,'ledger.json')});assert.deepEqual(recovered.snapshot().tasks.map(x=>x.state),['interrupted','pending_recovery']);
 assert.equal(recovered.snapshot().tasks[0].request,'sensitive original');m.shutdown();await A.done;await B.done;a.resolve();
 assert.equal(fs.statSync(path.join(dir,'ledger.json')).mode&0o777,0o600);
});
test('persistence failure blocks execution; corrupted file is not overwritten',async t=>{
 const {manager:m,dir,notes}=setup(t);fs.writeFileSync(path.join(dir,'ledger.json'),'broken');
 await m.run(ctx('must not run'),{},()=>assert.fail());assert.match(notes[0].content,/could not be read/);assert.equal(fs.readFileSync(path.join(dir,'ledger.json'),'utf8'),'broken');
});
test('progress does not call model; tool cancellation and explicit supplement use original run',async t=>{
 const {manager:m,notes,advance}=setup(t,{progressMs:100,firstProgressMs:100});const a=deferred();let supplement;
 m.configure({supplement:async(id,text)=>{supplement={id,text};return {queued:true};}});
 const A=await submit(m,ctx('A'),()=>m.attempt({sessionId:'session-A'},()=>a.promise));
 await m.run(ctx('补充当前任务：只读检查'),{},()=>assert.fail());assert.deepEqual(supplement,{id:'session-A',text:'只读检查'});
 advance(101);m.tick();await turn();assert.match(notes.at(-1).content,/A · Running less than 1 min/);
 a.resolve();await A.done;assert.equal(m.snapshot().tasks.length,1);
});
test('cancel before acknowledgement completes cannot execute; failed writes fail closed',async t=>{
 const {manager:m,dir}=setup(t);const a=deferred(),notice=deferred();
 const A=await submit(m,ctx('A'),()=>a.promise);
 m.configure({notify:p=>p.content.startsWith('Queued: B')?notice.promise:Promise.resolve()});
 const B=await submit(m,ctx('B'),()=>assert.fail('cancelled during acknowledgement'));
 // A separate command uses its own bounded notification, unblock it after state mutation.
 await m.run(ctx('查看任务'),{},()=>assert.fail());
 const cancel=m.run(ctx('取消任务 1'),{},()=>assert.fail());await cancel;assert.equal(m.snapshot().tasks[1].state,'cancelled');notice.resolve();await B.done;
 a.resolve();await A.done;
 fs.rmSync(path.join(dir,'ledger.json'));fs.mkdirSync(path.join(dir,'ledger.json'));
 await m.run(ctx('C'),{},()=>assert.fail('write failure executed'));
 assert.equal(m.snapshot().tasks.length,2);
});
test('all five channels handle authenticated controls with account/thread isolation',async t=>{
 for(const channel of ['feishu','telegram','whatsapp','openclaw-weixin','wecom-openclaw-plugin']){
  const {manager:m,notes}=setup(t);const a=deferred();
  const A=await submit(m,ctx('Task A',{Provider:channel}),()=>a.promise);
  await m.run(ctx('查看任务',{Provider:channel,MessageThreadId:'other'}),{},()=>assert.fail());assert.match(notes.at(-1).content,/没有待处理任务/);
  await m.run(ctx('查看任务',{Provider:channel}),{},()=>assert.fail());assert.match(notes.at(-1).content,/当前任务/);
  a.resolve();await A.done;
 }
});
test('runtime monitoring notices do not create tasks and history deletion preserves monotonic numbers',async t=>{
 const {manager:m}=setup(t);await m.run(ctx('A'),{},()=>1);
 await m.run(ctx('查看历史任务'),{},()=>assert.fail());
 await m.run(ctx('删除任务记录 1'),{},()=>assert.fail());
 await m.run(ctx('B'),{},()=>2);assert.equal(m.snapshot().tasks[0].number,2);
 await m.run(ctx('timer',{InboundEventKind:'heartbeat'}),{},()=>3);assert.equal(m.snapshot().tasks.length,1);
});
test('resource expiry and cancellation release next task exactly once',async t=>{
 const {manager:m,advance}=setup(t);let b=0;
 await m.run(ctx('A'),{},()=>{m.resourceEvent(null,'choice','token',100);});
 const B=await submit(m,ctx('B'),()=>++b);advance(101);m.tick();await B.done;
 assert.equal(b,1);assert.deepEqual(m.snapshot().tasks.map(t=>t.state),['interrupted','completed']);
});
test('resource expiry during revalidation retains ownership and never executes expired input',async t=>{
 const {manager:m,advance}=setup(t),checking=deferred(),order=[];let validations=0;
 m.configure({isResourceChoice:c=>c.RawBody==='重新检测',revalidate:()=>++validations===1?checking.promise:{}});
 await m.run(ctx('原任务'),{},()=>m.resourceEvent(null,'choice','token',100));
 const B=await submit(m,ctx('下个任务'),()=>order.push('next'));
 advance(99);
 const recheck=m.run(ctx('重新检测'),{},()=>{order.push('expired');m.resourceEvent(null,'resumed');});
 await turn();advance(2);m.tick();await turn();
 assert.deepEqual(order,[]);assert.equal(m.snapshot().tasks[0].state,'waiting_resource');
 checking.resolve({});await recheck;await B.done;
 assert.deepEqual(order,['next']);assert.equal(m.snapshot().tasks[0].state,'interrupted');
});
test('expired resource confirmation waits for in-flight reply cleanup before releasing next task',async t=>{
 const {manager:m,advance}=setup(t),reply=deferred(),order=[];
 m.configure({isResourceChoice:c=>c.RawBody==='重新检测'});
 await m.run(ctx('原任务'),{},()=>m.resourceEvent(null,'choice','token',100));
 const B=await submit(m,ctx('下个任务'),()=>order.push('next'));
 const checking=m.run(ctx('重新检测'),{},()=>reply.promise);
 await turn();advance(101);m.tick();assert.deepEqual(order,[]);
 reply.resolve({});await checking;await B.done;assert.deepEqual(order,['next']);
 assert.equal(m.snapshot().tasks[0].state,'interrupted');
});
test('same-process restart resumes admission only after old work drains',async t=>{
 const {manager:m}=setup(t);const a=deferred();let ran=false;
 await submit(m,ctx('A'),()=>a.promise);m.shutdown();m.startup();
 const B=await submit(m,ctx('B'),()=>{ran=true;});assert.equal(ran,false);
 a.resolve();await B.done;assert.equal(ran,true);assert.deepEqual(m.snapshot().tasks.map(x=>x.state),['interrupted','completed']);
});
test('first progress is after one execution minute, then every five; queued time is separate',async t=>{
 const {manager:m,notes,advance}=setup(t);const a=deferred(),b=deferred();
 const A=await submit(m,ctx('中文任务A'),()=>a.promise);
 const B=await submit(m,ctx('中文任务B'),()=>b.promise);
 advance(59999);m.tick();await turn();assert.equal(notes.length,1);
 advance(1);m.tick();await turn();assert.match(notes.at(-1).content,/中文任务A · 已执行1分钟/);
 const count=notes.length;advance(299999);m.tick();await turn();assert.equal(notes.length,count);
 advance(1);m.tick();await turn();assert.match(notes.at(-1).content,/中文任务A · 已执行6分钟/);
 a.resolve();await A.done;await turn();const started=notes.length;
 m.tick();await turn();assert.equal(notes.length,started);
 advance(60000);m.tick();await turn();assert.match(notes.at(-1).content,/中文任务B · 已执行1分钟/);
 await m.run(ctx('查看任务'),{},()=>assert.fail());assert.match(notes.at(-1).content,/已等待6分钟/);
 b.resolve();await B.done;advance(3600000);
 await m.run(ctx('查看历史任务'),{},()=>assert.fail());assert.match(notes.at(-1).content,/中文任务B · 已完成 · 已执行1分钟/);
});
test('history keeps the most recently finished 100 records without age expiry or dropping active work',async t=>{
 const {manager:m,dir}=setup(t);
 const tasks=Array.from({length:2005},(_,i)=>({number:i+1,owner:'owner',lane:'lane',state:'completed',createdAt:-999999999,endedAt:-i}));
 fs.writeFileSync(path.join(dir,'ledger.json'),JSON.stringify({version:1,sequence:2005,tasks}));
 const history=m.snapshot().tasks;assert.equal(history.length,100);assert.equal(history.some(x=>x.number===2005),false);assert.equal(history.some(x=>x.number===1),true);
 await m.run(ctx('new work'),{},()=>1);assert.equal(m.snapshot().tasks.length,100);assert.equal(m.snapshot().tasks.at(-1).number,2006);
});
test('resource confirmation wait is not execution time or a progress notification',async t=>{
 const {manager:m,notes,advance}=setup(t);let resumed;
 m.configure({isResourceChoice:c=>c.RawBody==='继续执行'});
 await m.run(ctx('原任务'),{},()=>m.resourceEvent(null,'choice','token',1200000));
 advance(600000);m.tick();await turn();assert.equal(notes.length,0);
 const done=deferred();resumed=m.run(ctx('继续执行'),{},async()=>{m.resourceEvent(null,'resumed');await done.promise;});
 advance(59999);m.tick();await turn();assert.equal(notes.length,0);
 advance(1);m.tick();await turn();assert.match(notes.at(-1).content,/已执行1分钟/);done.resolve();await resumed;
});
test('history limit excludes active tasks and is enforced again on shutdown',async t=>{
 const {manager:m,advance}=setup(t),a=deferred();
 const A=await submit(m,ctx('still running'),()=>a.promise);
 for(let i=0;i<105;i++){advance(1);await m.run(ctx('finished '+i,{SessionKey:'agent:main:other'}),{},()=>1);}
 const before=m.snapshot().tasks;assert.equal(before.length,101);assert.equal(before.find(t=>t.number===1).state,'running');
 advance(1);m.shutdown();const after=m.snapshot().tasks;assert.equal(after.length,100);assert.equal(after.find(t=>t.number===1).state,'interrupted');
 await A.done;a.resolve();await turn();
});

test('recoverable tool failures are recorded without failing a successful overall reply',async t=>{
 const {manager:m}=setup(t);
 for(const mode of ['error-result','throw','progress']){
  await m.run(ctx('recover '+mode),{},async()=>{
   if(mode==='error-result')await m.tool('exec',async()=>({isError:true,content:[{type:'text',text:'command failed'}]}));
   if(mode==='throw')try{await m.tool('exec',async()=>{throw Error('recoverable');});}catch{}
   if(mode==='progress')m.observeResult({isError:true},'tool');
   m.observeResult({text:'Completed using a working source.'},'final');
   return {counts:{tool:1,block:0,final:1}};
  });
  const row=m.snapshot().tasks.at(-1);assert.equal(row.state,'completed');assert.equal(row.partialFailure,true);
 }
});
test('final errors and unhandled exceptions remain overall failures',async t=>{
 const {manager:m}=setup(t);
 await m.run(ctx('final model failure'),{},async()=>{m.observeResult({isError:true,text:'Model unavailable'},'final');});
 assert.equal(m.snapshot().tasks.at(-1).state,'failed');
 await m.run(ctx('explicit error'),{},async()=>({error:Error('failed')}));
 assert.equal(m.snapshot().tasks.at(-1).state,'failed');
 await m.run(ctx('retryable failure'),{},async()=>({kind:'failed-retryable'}));
 assert.equal(m.snapshot().tasks.at(-1).state,'failed');
 await assert.rejects(m.run(ctx('uncaught failure'),{},async()=>{throw Error('unhandled');}),/unhandled/);
 assert.equal(m.snapshot().tasks.at(-1).state,'failed');
});
test('intermediate delivery failure does not fail a delivered final reply',async t=>{
 const {manager:m,notes}=setup(t);
 await m.run(ctx('partial delivery'),{},async()=>({counts:{tool:0,block:0,final:1},failedCounts:{tool:1,block:1,final:0}}));
 const row=m.snapshot().tasks.at(-1);assert.equal(row.state,'completed');assert.equal(row.deliveryWarning,true);assert.equal(row.partialFailure,undefined);
 await m.run(ctx('查看历史任务'),{},()=>assert.fail());assert.match(notes.at(-1).content,/部分消息未送达/);
});
test('undelivered final response is visible as delivery failure without replaying work',async t=>{
 const {manager:m,notes}=setup(t);let runs=0;
 await m.run(ctx('lost final'),{},async()=>{runs++;return {counts:{tool:0,block:0,final:0},failedCounts:{tool:0,block:0,final:1}};});
 const row=m.snapshot().tasks.at(-1);assert.equal(row.state,'failed');assert.equal(row.deliveryFailed,true);assert.equal(row.reason,'delivery-failed');assert.equal(runs,1);
 await m.run(ctx('查看历史任务'),{},()=>assert.fail());assert.match(notes.at(-1).content,/结果未成功送达/);
 await m.run(ctx('task history'),{},()=>assert.fail());assert.match(notes.at(-1).content,/Result not delivered/);
});
test('silent replies, attachments and successfully recovered final delivery remain valid',async t=>{
 const {manager:m}=setup(t);
 for(const [name,result] of [ ['silent',undefined], ['no reply',{counts:{tool:0,block:0,final:0}}],
  ['attachment',{mediaUrl:'/tmp/file.pdf'}], ['partly delivered',{counts:{tool:0,block:0,final:1},failedCounts:{tool:0,block:0,final:1}}] ]){
  await m.run(ctx(name),{},async()=>result);assert.equal(m.snapshot().tasks.at(-1).state,'completed',name);
 }
 assert.equal(m.snapshot().tasks.at(-1).deliveryWarning,true);
});
test('policy confirmations and tool errors followed by attachments retain correct task outcomes',async t=>{
 const {manager:m}=setup(t);
 await m.run(ctx('policy decision'),{},async()=>{
  await m.tool('exec',async()=>({isError:true,details:{a100ExecutionPolicy:true}}));
  m.observeResult({isError:true,details:{a100ExecutionPolicy:true}},'final');
  m.observeResult({isError:true,text:'retry failed'},'tool');
  m.observeResult({mediaUrl:'/tmp/result.pdf'},'final');
 });
 const row=m.snapshot().tasks.at(-1);assert.equal(row.state,'completed');assert.equal(row.partialFailure,true);
});
test('a final error cannot be hidden by a subsequent normal part of the same final response',async t=>{
 const {manager:m}=setup(t);
 await m.run(ctx('multipart failure'),{},async()=>{
  m.observeResult({isError:true,text:'Final reply failed'},'final');
  m.observeResult({text:'Usage summary'},'final');
 });
 assert.equal(m.snapshot().tasks.at(-1).state,'failed');
});
test('partial failure is retained through background completion without failing the parent',async t=>{
 const {manager:m}=setup(t);
 await m.run(ctx('with background work'),{},async()=>{
  await m.tool('web_fetch',async()=>({isError:true}));m.child('background-child');
  return {counts:{final:1}};
 });
 assert.equal(m.snapshot().tasks.at(-1).state,'background');
 m.childEnded('background-child');
 const row=m.snapshot().tasks.at(-1);assert.equal(row.state,'completed');assert.equal(row.partialFailure,true);
});
