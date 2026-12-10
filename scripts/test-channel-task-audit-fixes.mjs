import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {createTaskManager}=require('./openclaw-runtime/channel-task-manager.cjs');
const recovery=require('./openclaw-runtime/channel-task-recovery.cjs');
const turn=()=>new Promise(setImmediate);
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};};
let seq=0;
const ctx=(text,extra={})=>({Provider:'feishu',SessionKey:'agent:main:feishu:direct:peer',AccountId:'default',SenderId:'peer',From:'peer',To:'peer',CommandAuthorized:true,RawBody:text,MessageSid:String(++seq),...extra});
function setup(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'a100-audit-fixed-'));const notes=[];let now=1000;const m=createTaskManager({file:path.join(dir,'tasks.json'),now:()=>now,setTimer:()=>({}),clearTimer:()=>{},log:()=>{}});m.configure({notify:async p=>{notes.push(p.content);return true;}});t.after(()=>{m.shutdown();fs.rmSync(dir,{recursive:true,force:true});});return{m,dir,notes,advance:ms=>now+=ms};}
async function submit(m,c,run){let done;await m.ingress(()=>{done=m.run(c,{},run);return done;});return{done};}
for(const fail of [false,true])test(`duplicate platform message waits for durable admission (${fail?'failure':'success'})`,async t=>{
 const {m,notes}=setup(t),capture=deferred(),work=deferred();let accepted=0,runs=0;
 m.configure({capture:()=>capture.promise});const c=ctx('original');const first=m.run(c,{},()=>{runs++;return work.promise;});await turn();
 const duplicate=m.run({...c,A100TaskAccepted:()=>accepted++},{},()=>assert.fail('duplicate executed'));await turn();assert.equal(accepted,0);assert.equal(notes.length,0);
 if(fail)capture.reject(Error('disk/config unavailable'));else capture.resolve({});
 await duplicate;if(fail){await first;assert.equal(accepted,0);assert.equal(runs,0);assert.equal(m.snapshot().tasks.length,0);assert.match(notes.at(-1),/could not be saved/);}else{assert.equal(accepted,1);work.resolve();await first;assert.equal(runs,1);}
});
test('only native nonterminal warning metadata is exempt from overall failure',async t=>{
 const {m}=setup(t),warnings=new WeakSet();m.configure({isNonTerminalWarning:payload=>warnings.has(payload)});
 const warning={isError:true,text:'nonfatal'};warnings.add(warning);
 await m.run(ctx('normal reply'),{},()=>m.nativeRun({},async()=>{m.observeResult(warning,'final');return{payloads:[{text:'answer'},warning]};}));
 assert.equal(m.snapshot().tasks[0].state,'completed');assert.equal(m.snapshot().tasks[0].partialFailure,true);
 for(const result of [{payloads:[{text:'answer'},{isError:true,text:'real failure'}]},{meta:{error:{kind:'failed'}},payloads:[{text:'answer'}]}]){
  await m.run(ctx('real failure'),{},()=>m.nativeRun({},async()=>result));assert.equal(m.snapshot().tasks.at(-1).state,'failed');
 }
});

test('a delivered resource prompt cannot hide later failure to deliver the actual answer',async t=>{
 const {m}=setup(t);m.configure({isResourceChoice:c=>c.RawBody==='重新检测'});
 await m.run(ctx('原始任务'),{},async()=>{
   m.resourceEvent(null,'choice','token');
   await m.deliverReply({text:'请选择资源处理方式'},'final',async()=>{});
 });
 await m.run(ctx('重新检测'),{},async()=>{
   m.resourceEvent(null,'resumed');
   await assert.rejects(m.deliverReply({text:'实际答案'},'final',async()=>{throw Error('offline');}));
   await m.deliverReply({text:'错误提示',isError:true},'final',async()=>{});
   m.observeDelivery({counts:{final:1},failedCounts:{final:1}});
 });
 const task=m.snapshot().tasks[0];assert.equal(task.state,'failed');assert.equal(task.deliveryFailed,true);
});
for(const mode of ['changed','missing'])test(`queued attachment is checked before execution (${mode})`,async t=>{
 const {m,dir,notes}=setup(t),hold=deferred(),file=path.join(dir,'original.txt');fs.writeFileSync(file,'original');
 const A=await submit(m,ctx('block'),()=>hold.promise);let ran=false,after=false;
 const B=await submit(m,ctx('read file',{MediaPath:file}),()=>{ran=true;});const failure=assert.rejects(B.done,/attachment/i);
 const C=await submit(m,ctx('next'),()=>{after=true;});
 if(mode==='changed')fs.writeFileSync(file,'changed file content');else fs.unlinkSync(file);
 hold.resolve();await A.done;await failure;await C.done;assert.equal(ran,false);assert.equal(after,true);assert.equal(m.snapshot().tasks[1].state,'interrupted');await turn();assert.ok(notes.some(note=>/Upload it again/.test(note)));
});
test('distinct quoted requests survive deduplication; recovery restores only original reference',async t=>{
 const {m}=setup(t),hold=deferred();const A=await submit(m,ctx('block'),()=>hold.promise);
 const B=await submit(m,ctx('summarize',{ReplyToBody:'quote one',ReplyToId:'one'}),()=>{});
 const C=await submit(m,ctx('summarize',{ReplyToBody:'quote two',ReplyToId:'two'}),()=>{});
 await m.run(ctx('summarize',{ReplyToBody:'quote two',ReplyToId:'two'}),{},()=>assert.fail('same reference duplicated'));
 assert.equal(m.snapshot().tasks.length,3);hold.resolve();await Promise.all([A.done,B.done,C.done]);
 const saved=recovery.snapshot(ctx('summarize',{ReplyToBody:'original quote',ReplyToId:'old'}),'summarize');
 const restored=recovery.input(ctx('resume task 1',{ReplyToBody:'new quote',ReplyToId:'new',CommandAuthorized:false}),saved);
 assert.equal(restored.ReplyToBody,'original quote');assert.equal(restored.ReplyToId,'old');assert.equal(restored.CommandAuthorized,false);
 const plain=recovery.input(ctx('resume task 1',{ReplyToBody:'new quote'}),recovery.snapshot(ctx('plain'),'plain'));assert.equal(plain.ReplyToBody,undefined);
});
for(const result of [false,{ok:false},{success:false},{suppressed:true},{deliveryStatus:'suppressed'},{dryRun:true}])test(`an undelivered list cannot activate task numbers: ${JSON.stringify(result)}`,async t=>{
 const {m}=setup(t),hold=deferred();const A=await submit(m,ctx('block'),()=>hold.promise),B=await submit(m,ctx('queued'),()=>{});
 await m.run(ctx('tasks'),{},()=>{});m.configure({notify:async()=>result});await m.run(ctx('tasks'),{},()=>{});
 await m.run(ctx('cancel task 1'),{},()=>{});assert.equal(m.snapshot().tasks[1].state,'queued');
 hold.resolve();await Promise.all([A.done,B.done]);
});
test('normal intake cannot use reserved slots and nested adapters consume only one slot',async t=>{
 const {m}=setup(t),hold=deferred(),jobs=[];
 for(let i=0;i<128;i++)jobs.push(m.ingress(()=>m.ingress(()=>hold.promise)));
 await assert.rejects(m.ingress(()=>1),/busy/);
 for(let i=0;i<8;i++)jobs.push(m.ingress(()=>hold.promise,{reserved:true}));
 await assert.rejects(m.ingress(()=>1,{reserved:true}),/busy/);
 hold.resolve();await Promise.all(jobs);assert.equal(await m.ingress(()=>42),42);
 for(const value of ['stop current task',{text:'查看任务'},{message:{content:'{"text":"停下当前任务"}'}},{payload:{body:'cancel task 1'}}])assert.equal(m.isIntakeControl(value),true);
 for(const value of ['explain stop current task',{text:'`查看任务`'},{message:{content:'broken json'}}])assert.equal(m.isIntakeControl(value),false);
});
test('ordinary intake saturation still admits an authorized stop without executing another task',async t=>{
 const {m}=setup(t),hold=deferred(),jobs=[];let signal;
 const A=await submit(m,ctx('running'),()=>m.attempt({},p=>{signal=p.abortSignal;return hold.promise;}));
 for(let i=0;i<128;i++)jobs.push(m.ingress(()=>hold.promise));
 await m.ingress(()=>m.run(ctx('stop current task'),{},()=>assert.fail()),{authorized:true,text:'stop current task'});
 assert.equal(signal.aborted,true);hold.resolve();await Promise.all([...jobs,A.done]);
});
test('stages distinguish preparation, model, tools, delivery and cleanup without exposing message content',async t=>{
 const {m,advance,notes}=setup(t),prepare=deferred(),model=deferred(),send=deferred(),first=deferred();m.configure({revalidate:()=>prepare.promise});
 const A=await submit(m,ctx('first'),()=>first.promise);
 const B=await submit(m,ctx('sensitive user request'),async()=>{
  await m.nativeRun({},()=>m.attempt({},()=>model.promise));
  await m.delivery(()=>send.promise);
 });
 first.resolve();await A.done;await turn();assert.equal(m.snapshot().tasks.at(-1).stage,'preparing');
 await m.run(ctx('查看任务'),{},()=>{});assert.match(notes.at(-1),/准备执行/);
 prepare.resolve({});await turn();assert.equal(m.snapshot().tasks.at(-1).stage,'model');
 advance(60001);m.tick();await turn();assert.match(notes.at(-1),/model processing/);
 model.resolve({payloads:[{text:'answer'}]});await turn();assert.equal(m.snapshot().tasks.at(-1).stage,'delivery');
 await m.run(ctx('查看任务'),{},()=>{});assert.match(notes.at(-1),/回复发送中/);
 send.resolve();await B.done;assert.equal(m.snapshot().tasks.at(-1).state,'completed');assert.ok(m.snapshot().tasks.at(-1).stageStartedAt>=1000);
});
