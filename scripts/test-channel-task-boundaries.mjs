import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {createTaskManager,parseCommand}=require('./openclaw-runtime/channel-task-manager.cjs');
const {createWebTaskBridge}=require('./openclaw-runtime/channel-task-web.cjs');
const {createTaskConfigAdapter}=require('./openclaw-runtime/channel-task-config.cjs');
const turn=()=>new Promise(setImmediate);
function deferred(){let resolve;return {promise:new Promise(r=>resolve=r),resolve};}
let id=0;
const ctx=(text,extra={})=>({Provider:'feishu',SessionKey:'agent:main:feishu:account:direct:peer',AccountId:'account',SenderId:'peer',CommandAuthorized:true,RawBody:text,MessageSid:String(++id),...extra});
function setup(t,options={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'task-boundaries-')),file=path.join(dir,'tasks.json'),notes=[];let time=1;
 const m=createTaskManager({file,now:()=>time,setTimer:()=>({}),clearTimer:()=>{},log:()=>{},...options});
 m.configure({notify:async p=>notes.push(p)});
 t.after(()=>{m.shutdown();fs.rmSync(dir,{recursive:true,force:true});});
 return {m,notes,file,advance:ms=>time+=ms};
}
async function submit(m,c,work){let done;await m.ingress(()=>{done=m.run(c,{},work);return done;});return {done};}
test('inherited object names stay ordinary messages and cannot cancel held work',async t=>{
 for(const s of ['constructor','__proto__','toString','valueOf','hasOwnProperty'])assert.equal(parseCommand(s),null);
 const {m}=setup(t);await m.run(ctx('原任务'),{},()=>m.resourceEvent(null,'choice','token'));
 const B=await submit(m,ctx('constructor'),()=>{});assert.equal(m.snapshot().tasks[0].state,'waiting_resource');assert.equal(m.snapshot().tasks[1].state,'queued');
 await m.run(ctx('查看任务'),{},()=>assert.fail());
 await m.run(ctx('取消任务 1'),{},()=>{});await B.done;
});
test('inline native directives stay queued; approvals and pure queries bypass without an LLM task',async t=>{
 const {m}=setup(t);const a=deferred(),order=[];
 const A=await submit(m,ctx('A'),()=>{order.push('A');return a.promise;});
 const jobs=[];for(const text of ['/think low 查询天气','/new 查询天气','/status 然后删除文件'])jobs.push(await submit(m,ctx(text),()=>order.push(text)));
 await m.run(ctx('/status'),{},()=>order.push('status'));await m.run(ctx('/approve id allow-once'),{},()=>order.push('approve'));
 assert.deepEqual(order,['A','status','approve']);a.resolve();await A.done;await Promise.all(jobs.map(j=>j.done));assert.equal(order.length,6);
});
test('reset freezes queue, stops original work, interrupts old pending jobs and executes only after drain',async t=>{
 const {m,notes}=setup(t),a=deferred(),order=[];let stopped=false;
 const A=await submit(m,ctx('A'),()=>m.attempt({sessionId:'A'},p=>{p.abortSignal.addEventListener('abort',()=>stopped=true);order.push('A');return a.promise;}));
 const B=await submit(m,ctx('B'),()=>assert.fail('old queued task ran'));
 const reset=m.run(ctx('/new'),{},()=>order.push('reset'));
 await turn();assert.equal(stopped,true);assert.deepEqual(order,['A']);a.resolve();await A.done;await B.done;await reset;
 assert.deepEqual(order,['A','reset']);assert.equal(m.snapshot().tasks[1].state,'interrupted');assert.ok(notes.some(n=>/queued task\(s\) interrupted/.test(n.content)));assert.match(notes.at(-1).content,/new conversation is ready/);
 await m.run(ctx('fresh'),{},()=>order.push('fresh'));assert.equal(order.at(-1),'fresh');
});
test('reset while waiting resources never starts the old queue',async t=>{
 const {m}=setup(t);await m.run(ctx('A'),{},()=>m.resourceEvent(null,'choice','t'));
 const B=await submit(m,ctx('B'),()=>assert.fail());let reset=false;
 await m.run(ctx('/reset'),{},()=>reset=true);await B.done;assert.equal(reset,true);assert.deepEqual(m.snapshot().tasks.map(t=>t.state),['interrupted','interrupted']);
});
test('shared-session reset never interrupts or races another sender task',async t=>{
 const {m,notes}=setup(t),a=deferred();let reset=false;
 const A=await submit(m,ctx('A'),()=>a.promise);
 await m.run(ctx('/new',{SenderId:'other'}),{},()=>reset=true);
 assert.equal(reset,false);assert.equal(m.snapshot().tasks[0].state,'running');assert.match(notes.at(-1).content,/Other users/);
 a.resolve();await A.done;
 await m.run(ctx('/new',{SenderId:'other'}),{},()=>reset=true);assert.equal(reset,true);
});
test('stop still reaches execution when task ledger cannot be written; timers do not throw',async t=>{
 const {m,file,advance}=setup(t),a=deferred();let signal;
 const A=await submit(m,ctx('A'),()=>m.attempt({sessionId:'A'},p=>{signal=p.abortSignal;return a.promise;}));
 fs.unlinkSync(file);fs.mkdirSync(file);await m.run(ctx('停止当前任务'),{},()=>{});
 assert.equal(signal.aborted,true);assert.equal(m.snapshot().tasks[0].recordWriteFailed,true);
 advance(60001);assert.doesNotThrow(()=>m.tick());fs.rmSync(file,{recursive:true});a.resolve();await A.done;
});
test('resource expiry with disk failure stays contained and new work remains blocked',async t=>{
 const {m,file,advance,notes}=setup(t);await m.run(ctx('A'),{},()=>m.resourceEvent(null,'choice','t',1));
 fs.unlinkSync(file);fs.mkdirSync(file);advance(2);assert.doesNotThrow(()=>m.tick());
 await m.run(ctx('B'),{},()=>assert.fail());assert.match(notes.at(-1).content,/not writable/);fs.rmSync(file,{recursive:true});
});
test('web acknowledgement follows durable capture and write; failure produces an RPC failure',async t=>{
 const {m,file}=setup(t),capture=deferred(),events=[];m.configure({capture:()=>capture.promise});const bridge=createWebTaskBridge(m);
 const c=ctx('A',{A100WebTask:true,A100WebAgent:'main',A100TaskNotify:()=>{}});
 const done=bridge({ctx:c,cfg:{},respond:ok=>{events.push(ok);if(ok)assert.ok(fs.existsSync(file));},work:()=>events.push('work'),finish:()=>{},fail:()=>{}});
 await turn();assert.deepEqual(events,[]);capture.resolve({});await done;assert.deepEqual(events,[true,'work']);
 const c2={...c,MessageSid:'bad'};fs.unlinkSync(file);fs.mkdirSync(file);events.length=0;
 await bridge({ctx:c2,cfg:{},respond:ok=>events.push(ok),work:()=>assert.fail(),finish:()=>events.push('final'),fail:()=>{}});
 assert.deepEqual(events,[false]);fs.rmSync(file,{recursive:true});
});
test('browser abort cancels exactly the queued request and retains original native run',async t=>{
 const {m}=setup(t),a=deferred();const extra={A100WebTask:true,A100WebAgent:'main',A100TaskNotify:()=>{}};
 const ca=ctx('A',extra),cb=ctx('B',extra);const A=await submit(m,ca,()=>a.promise);const B=await submit(m,cb,()=>assert.fail());
 assert.equal(await m.abortWeb({sessionKey:ca.SessionKey,agentId:'other',runId:cb.MessageSid}),false);
 assert.equal(await m.abortWeb({sessionKey:ca.SessionKey,agentId:'main',runId:cb.MessageSid}),cb.MessageSid);await B.done;
 assert.equal(m.snapshot().tasks[0].state,'running');a.resolve();await A.done;
});
test('background child survives parent reply, does not block next task, and remains stoppable',async t=>{
 const {m}=setup(t);let childSignal;
 await m.run(ctx('A'),{},()=>m.spawnChild(async()=>{m.child('child');return {status:'accepted'};}));
 assert.equal(m.snapshot().tasks[0].state,'background');
 await m.attempt({sessionKey:'child',sessionId:'child-run'},p=>childSignal=p.abortSignal);
 await m.run(ctx('B'),{},()=>1);assert.equal(m.snapshot().tasks[1].state,'completed');
 await m.run(ctx('查看任务'),{},()=>assert.fail());
 await m.run(ctx('停止任务 1'),{},()=>{});assert.equal(childSignal.aborted,true);assert.equal(m.snapshot().tasks[0].state,'stopping');
 m.childEnded('child');assert.equal(m.snapshot().tasks[0].state,'cancelled');
});
test('failed child spawn releases association; native terminal outcome finalizes retained parent',async t=>{
 const {m}=setup(t);await m.run(ctx('failed spawn'),{},()=>m.spawnChild(async()=>{m.child('bad');return {status:'forbidden'};}));assert.equal(m.snapshot().tasks[0].state,'completed');
 let ended=false;m.configure({childStatus:async()=>({ended,failed:true})});
 await m.run(ctx('with child'),{},()=>m.spawnChild(async()=>{m.child('live');return {status:'accepted'};}));
 m.tick();await turn();assert.equal(m.snapshot().tasks[1].state,'background');ended=true;m.tick();await turn();assert.equal(m.snapshot().tasks[1].state,'failed');
});
test('reset waits for associated background children to stop before resetting',async t=>{
 const {m}=setup(t);await m.run(ctx('parent'),{},()=>m.spawnChild(async()=>{m.child('child');return {status:'accepted'};}));
 let reset=false;const resetting=m.run(ctx('/new'),{},()=>reset=true);await turn();assert.equal(reset,false);
 m.childEnded('child');await resetting;assert.equal(reset,true);
});
test('attachments and retained interrupted text are bounded without truncating active requests',async t=>{
 const {m,file}=setup(t,{maxAttachmentBytes:40,maxHistoryBytes:20});let ran=false;
 await m.run(ctx('A',{A100TaskAttachments:[{content:'x'.repeat(100)}]}),{},()=>ran=true);assert.equal(ran,false);assert.equal(m.snapshot().tasks.length,0);
 const tasks=Array.from({length:105},(_,i)=>({owner:'owner',lane:'lane',number:i+1,state:'interrupted',createdAt:i,endedAt:i,request:'x'.repeat(10)}));
 // Use a fresh manager to validate load-time trimming, including persisted bytes.
 m.shutdown();fs.writeFileSync(file,JSON.stringify({version:1,sequence:105,tasks}));
 const other=createTaskManager({file,maxHistoryBytes:20,setTimer:()=>({}),clearTimer:()=>{}});t.after(()=>other.shutdown());
 const history=other.snapshot().tasks;assert.equal(history.length,100);assert.equal(history.reduce((n,t)=>n+(t.request?.length??0),0),20);
 assert.equal(JSON.parse(fs.readFileSync(file)).tasks.reduce((n,t)=>n+(t.request?.length??0),0),20);
});
test('history pages and details obey ownership; presentation translates current stage on demand',async t=>{
 const {m,notes}=setup(t);for(let i=0;i<12;i++)await m.run(ctx('task '+i),{},()=>1);
 await m.run(ctx('查看历史任务 2'),{},()=>assert.fail());assert.match(notes.at(-1).content,/第2\/2页/);assert.doesNotMatch(notes.at(-1).content,/#12 /);
 await m.run(ctx('view task 1'),{},()=>assert.fail());assert.match(notes.at(-1).content,/task 1/);
 await m.run(ctx('view task 1',{SenderId:'stranger'}),{},()=>assert.fail());assert.match(notes.at(-1).content,/list changed/);
 const a=deferred();const A=await submit(m,ctx('English work'),()=>m.attempt({sessionId:'session'},()=>a.promise));
 await m.run(ctx('查看任务'),{},()=>assert.fail());assert.match(notes.at(-1).content,/模型处理中/);assert.doesNotMatch(notes.at(-1).content,/model processing/);a.resolve();await A.done;
});
test('normal capacity cannot consume reserved management intake and unauthorized controls remain denied',async t=>{
 const {m,notes}=setup(t),a=deferred(),intakes=[];
 for(let i=0;i<128;i++)intakes.push(m.ingress(()=>a.promise));
 await assert.rejects(m.ingress(()=>1),/busy/);
 await m.ingress(()=>m.run(ctx('查看任务'),{},()=>assert.fail()),{authorized:true,text:'查看任务'});
 await m.ingress(()=>m.run(ctx('停止任务 1',{CommandAuthorized:false}),{},()=>assert.fail()),{reserved:true});assert.match(notes.at(-1).content,/没有任务管理权限/);
 a.resolve();await Promise.all(intakes);
});
test('queue configuration refresh retains original model and latest keys; deleted accounts/models and explicit switch stop execution',()=>{
 let cfg={agents:{list:[{id:'main',model:'minimax/original'}]},models:{providers:{minimax:{apiKey:'old',models:[{id:'original'}]}}},channels:{feishu:{accounts:{account:{enabled:true}}}}},entry={};
 const adapter=createTaskConfigAdapter({loadSession:()=>({cfg,entry}),resolveModel:()=>({provider:'minimax',model:'original'})});const c=ctx('A');const pin=adapter.capture(c,cfg);
 assert.doesNotMatch(JSON.stringify(pin),/apiKey|old/);
 cfg=structuredClone(cfg);cfg.models.providers.minimax.apiKey='new';cfg.agents.list[0].model='other/default';
 const fresh=adapter.revalidate(c,{},pin);assert.equal(fresh.models.providers.minimax.apiKey,'new');assert.equal(fresh.agents.list[0].model.primary,'minimax/original');assert.equal(cfg.agents.list[0].model,'other/default');
 entry={providerOverride:'other',modelOverride:'new'};assert.throws(()=>adapter.revalidate(c,{},pin),/model changed/);entry={};
 cfg.channels.feishu.accounts.account.enabled=false;assert.throws(()=>adapter.revalidate(c,{},pin),/disabled or removed/);cfg.channels.feishu.accounts.account.enabled=true;
 cfg.models.providers.minimax.models=[];assert.throws(()=>adapter.revalidate(c,{},pin),/model was removed/);
});
test('queued execution uses refreshed configuration and does not replay after revalidation rejection',async t=>{
 const {m}=setup(t),a=deferred();let config={key:'old'},runKey,blocked=false;
 m.configure({capture:async()=>({model:'same'}),revalidate:async()=>{if(blocked)throw Object.assign(Error('removed'),{a100TaskReason:'模型已删除'});return config;}});
 const A=await submit(m,ctx('A'),()=>a.promise);const B=await submit(m,ctx('B'),cfg=>{runKey=cfg.key;blocked=true;});const C=await submit(m,ctx('C'),()=>assert.fail());
 config={key:'new'};a.resolve();await A.done;await B.done;assert.equal(runKey,'new');
 // C may have begun when B resolved, so validate another isolated rejection.
 await assert.rejects(C.done,/removed/);assert.equal(m.snapshot().tasks[2].state,'interrupted');
});
test('stopping during resource revalidation cannot resume the original task',async t=>{
 const {m}=setup(t),validation=deferred();let ran=false;
 m.configure({isResourceChoice:c=>c.RawBody==='重新检测',revalidate:()=>validation.promise});
 await m.run(ctx('原任务'),{},()=>m.resourceEvent(null,'choice','token'));
 const checking=m.run(ctx('重新检测'),{},()=>{ran=true;m.resourceEvent(null,'resumed');});
 await turn();await m.run(ctx('停止当前任务'),{},()=>assert.fail());
 assert.equal(m.snapshot().tasks[0].state,'stopping');validation.resolve({});
 assert.deepEqual(await checking,{cancelled:true});assert.equal(ran,false);assert.equal(m.snapshot().tasks[0].state,'cancelled');
});
test('same-process restart retains abort ownership of not-yet-started child runs',async t=>{
 const {m}=setup(t);
 await m.run(ctx('parent'),{},()=>m.spawnChild(async()=>{m.child('child');return {status:'accepted'};}));
 m.shutdown();m.startup();let started=false;
 await assert.rejects(m.attempt({sessionKey:'child',sessionId:'later-child-run'},()=>{started=true;}),{name:'AbortError'});
 assert.equal(started,false);m.childEnded('child');assert.equal(m.snapshot().tasks[0].state,'interrupted');
 await m.run(ctx('next task'),{},()=>1);assert.equal(m.snapshot().tasks[1].state,'completed');
});
test('browser stop without run ID selects foreground work before older background children',async t=>{
 const {m}=setup(t),a=deferred();const extra={A100WebTask:true,A100WebAgent:'main',A100TaskNotify:()=>{}};
 await m.run(ctx('background',extra),{},()=>m.spawnChild(async()=>{m.child('child');return {status:'accepted'};}));
 const foreground=ctx('foreground',extra),A=await submit(m,foreground,()=>a.promise);
 assert.equal(await m.abortWeb({sessionKey:foreground.SessionKey,agentId:'main'}),foreground.MessageSid);
 assert.equal(m.snapshot().tasks[0].state,'background');assert.equal(m.snapshot().tasks[1].state,'stopping');
 a.resolve();await A.done;m.childEnded('child');
});
test('queued model pin preserves configured fallback models and never mutates configuration',()=>{
 let cfg={agents:{defaults:{model:{primary:'one/main',fallbacks:['two/backup']}},list:[{id:'main'}]},models:{providers:{one:{models:[{id:'main'}]}}}};
 const adapter=createTaskConfigAdapter({loadSession:()=>({cfg,entry:{}}),resolveModel:()=>({provider:'one',model:'main'})});
 const c=ctx('work'),pin=adapter.capture(c,cfg),fresh=adapter.revalidate(c,{},pin);
 assert.deepEqual(fresh.agents.list[0].model,{primary:'one/main',fallbacks:['two/backup']});assert.equal(cfg.agents.list[0].model,undefined);
 cfg.agents.list[0].model={primary:'one/main',fallbacks:['three/backup']};
 assert.deepEqual(adapter.revalidate(c,{},pin).agents.list[0].model.fallbacks,['three/backup']);
});
test('duplicate browser requests wait for durable admission and share admission failure',async t=>{
 const {m}=setup(t),capture=deferred(),responses=[];m.configure({capture:()=>capture.promise});
 const bridge=createWebTaskBridge(m),c=ctx('work',{A100WebTask:true,A100WebAgent:'main',A100TaskNotify:()=>{}});
 const args={ctx:c,cfg:{},respond:ok=>responses.push(ok),work:()=>assert.fail(),finish:()=>{},fail:()=>{}};
 const A=bridge(args),B=bridge(args);await turn();assert.deepEqual(responses,[]);
 capture.resolve(Promise.reject(Error('configuration unavailable')));await Promise.all([A,B]);assert.deepEqual(responses,[false,false]);
});
