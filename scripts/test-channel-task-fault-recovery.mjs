import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
const {createTaskManager}=createRequire(import.meta.url)('./openclaw-runtime/channel-task-manager.cjs');
const turn=()=>new Promise(setImmediate);
const deferred=()=>{let resolve,reject;return {promise:new Promise((a,b)=>{resolve=a;reject=b;}),resolve,reject};};
let messageId=0;
const ctx=(text,extra={})=>({Provider:'feishu',SessionKey:'agent:main:feishu:default:direct:user',AccountId:'default',SenderId:'user',From:'user',To:'user',RawBody:text,CommandAuthorized:true,MessageSid:String(++messageId),...extra});
function setup(t,options={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'task-faults-')),file=path.join(dir,'tasks.json'),managers=[],notes=[],timers=new Set();let time=1000;
 const make=()=>{const m=createTaskManager({file,now:()=>time,setTimer:f=>{timers.add(f);return f;},clearTimer:f=>timers.delete(f),log:()=>{},...options});m.configure({notify:async p=>{notes.push(p);return {ok:true};}});managers.push(m);return m;};
 t.after(()=>{for(const m of managers)m.shutdown();fs.rmSync(dir,{recursive:true,force:true});});
 return {make,notes,timers,advance:n=>time+=n,file};
}
async function submit(m,c,work){let done;await m.ingress(()=>{done=m.run(c,{},work);return done;});return {done};}
async function recovered(s){const old=s.make(),hold=deferred();const a=await submit(old,ctx('A'),()=>hold.promise);const b=await submit(old,ctx('B'),()=>assert.fail('old queue ran'));old.shutdown();await a.done;await b.done;hold.resolve();await turn();return s.make();}

test('actual child exit settles a background parent even when native terminal registry is unavailable',async t=>{
 const s=setup(t),m=s.make(),child=deferred();let run;
 m.configure({childStatus:async()=>null});
 await m.run(ctx('parent'),{},()=>m.spawnChild(async()=>{m.child('child');run=m.nativeRun({sessionKey:'child'},()=>child.promise);return {status:'accepted'};}));
 assert.equal(m.snapshot().tasks[0].state,'background');
 child.resolve({meta:{error:{kind:'context_overflow'}},payloads:[{isError:true}]});await run;
 assert.equal(m.snapshot().tasks[0].state,'failed');
 await m.run(ctx('next'),{},()=>1);assert.equal(m.snapshot().tasks[1].state,'completed');
});
test('stale registry completion does not release an executing child or allow reset before cleanup',async t=>{
 const s=setup(t),m=s.make(),child=deferred();let childRun,reset=false;
 m.configure({childStatus:async()=>({ended:true,failed:true})});
 await m.run(ctx('parent'),{},()=>m.spawnChild(async()=>{m.child('child');childRun=m.nativeRun({sessionKey:'child'},()=>child.promise);return {status:'accepted'};}));
 m.tick();await turn();assert.equal(m.snapshot().tasks[0].state,'background');
 const resetting=m.run(ctx('/new'),{},()=>{reset=true;});await turn();assert.equal(reset,false);
 child.resolve({payloads:[{text:'done'}]});await childRun;await resetting;assert.equal(reset,true);
 assert.equal(m.snapshot().tasks[0].state,'cancelled');
});
test('native main failure is recorded, but the next task waits for original reply cleanup',async t=>{
 const s=setup(t),m=s.make(),delivery=deferred();let next=false;
 const a=await submit(m,ctx('parent'),async()=>{await m.nativeRun({sessionKey:'main'},async()=>({meta:{error:{kind:'context_overflow'}}}));await delivery.promise;});
 const b=await submit(m,ctx('next'),()=>{next=true;});
 assert.equal(next,false);delivery.resolve();await a.done;await b.done;
 assert.equal(m.snapshot().tasks[0].state,'failed');assert.equal(next,true);
});
test('multiple native runs of one child retain ownership until every run really exits',async t=>{
 const s=setup(t),m=s.make(),first=deferred(),second=deferred();let one,two;
 m.configure({childStatus:async()=>({ended:true})});
 await m.run(ctx('parent'),{},()=>m.spawnChild(async()=>{
  m.child('child');one=m.nativeRun({sessionKey:'child'},()=>first.promise);two=m.nativeRun({sessionKey:'child'},()=>second.promise);
  return {status:'accepted'};
 }));
 first.resolve({meta:{error:{kind:'failed'}}});await one;m.tick();await turn();
 assert.equal(m.snapshot().tasks[0].state,'background');
 second.resolve({});await two;assert.equal(m.snapshot().tasks[0].state,'failed');
});
test('stopping parent cancels pending spawn and never permits a late child to launch',async t=>{
 const s=setup(t),m=s.make(),entered=deferred();let signal,launched=false;
 const a=await submit(m,ctx('parent'),async()=>{
  await m.spawnChild(async options=>{signal=options.abortSignal;entered.resolve();await new Promise(r=>signal.addEventListener('abort',r,{once:true}));return {status:'error'};});
  await assert.rejects(m.spawnChild(()=>{launched=true;}),{name:'AbortError'});
 });
 await entered.promise;await m.run(ctx('停止当前任务'),{},()=>assert.fail());await a.done;
 assert.equal(signal.aborted,true);assert.equal(m.snapshot().tasks[0].state,'cancelled');
 assert.equal(launched,false);
});
test('recovery notifications retry at bounded intervals, survive restart, and do not run tasks',async t=>{
 const s=setup(t),m=await recovered(s);let attempts=0;const keys=[];
 m.configure({notify:async p=>{attempts++;keys.push(p.idempotencyKey);throw Error('network');}});
 await m.announceRecovery({});assert.equal(attempts,1);assert.ok(s.timers.size);
 await m.announceRecovery({});assert.equal(attempts,1);
 s.advance(30000);m.tick();await turn();assert.equal(attempts,2);
 s.advance(120000);m.tick();await turn();assert.equal(attempts,3);assert.equal(s.timers.size,0);
 s.advance(600000);await m.announceRecovery({});assert.equal(attempts,3);
 assert.equal(new Set(keys).size,1);assert.ok(m.snapshot().tasks.every(t=>!t.recoveryNotifiedAt));
 const again=s.make();again.configure({notify:()=>assert.fail('exhausted retry restarted')});await again.announceRecovery({});
 assert.deepEqual(again.snapshot().tasks.map(t=>t.state),['interrupted','pending_recovery']);
});
test('suppressed delivery is not success; later success is persisted once and keeps routing',async t=>{
 const s=setup(t),m=await recovered(s);let count=0;
 m.configure({notify:async p=>{s.notes.push(p);return ++count===1?{deliveryStatus:'suppressed'}:{ok:true};}});
 await m.announceRecovery({});assert.ok(m.snapshot().tasks.every(t=>!t.recoveryNotifiedAt));
 s.advance(30000);await m.announceRecovery({});assert.ok(m.snapshot().tasks.every(t=>t.recoveryNotifiedAt));
 assert.equal(s.notes.at(-1).channel,'feishu');assert.equal(s.notes.at(-1).accountId,'default');assert.equal(s.notes.at(-1).to,'user');
 await m.announceRecovery({});assert.equal(count,2);assert.equal(s.timers.size,0);
});
test('new recovery records cannot reset exhausted older notification attempts',async t=>{
 const s=setup(t),m=await recovered(s);m.configure({notify:async()=>false});
 await m.announceRecovery({});s.advance(30000);await m.announceRecovery({});s.advance(120000);await m.announceRecovery({});
 // A new unsent record for the same owner must not restart the old batch.
 m.shutdown();const data=JSON.parse(fs.readFileSync(s.file));
 const fresh={...data.tasks[0],number:++data.sequence,recoveryAt:data.tasks[0].recoveryAt+1};
 delete fresh.recoveryNoticeAttempts;delete fresh.recoveryNoticeNextAt;data.tasks.push(fresh);fs.writeFileSync(s.file,JSON.stringify(data));
 const next=s.make();next.configure({notify:async()=>false});await next.announceRecovery({});
 assert.deepEqual(next.snapshot().tasks.map(t=>t.recoveryNoticeAttempts),[3,3,1]);
});
test('a timed-out send never overlaps a retry; late success is recorded without another send',async t=>{
 const s=setup(t,{recoveryNoticeTimeoutMs:5}),m=await recovered(s),send=deferred();let count=0;
 m.configure({notify:()=>{count++;return send.promise;}});
 const keepAlive=setTimeout(()=>{},100);await m.announceRecovery({});clearTimeout(keepAlive);
 assert.equal(count,1);assert.ok(m.snapshot().tasks.every(t=>!t.recoveryNotifiedAt));
 s.advance(120000);await m.announceRecovery({});assert.equal(count,1);
 send.resolve({ok:true});await turn();assert.ok(m.snapshot().tasks.every(t=>t.recoveryNotifiedAt));
 await m.announceRecovery({});assert.equal(count,1);
});
test('recovery notification never marks a newer shutdown generation as delivered',async t=>{
 const s=setup(t),m=await recovered(s),send=deferred();m.configure({notify:()=>send.promise});
 const pending=m.announceRecovery({});await turn();m.shutdown();m.startup();send.resolve({ok:true});await pending;
 assert.ok(m.snapshot().tasks.every(t=>!t.recoveryNotifiedAt));
});
test('terminal context guidance is bilingual and unrelated callers keep their native message',async t=>{
 const s=setup(t),m=s.make();assert.equal(m.contextFailureText('native'),'native');
 for(const [text,pattern]of [['分析附件',/历史记录保留/],['analyze attachment',/history is preserved/]]){
  await m.run(ctx(text),{},()=>assert.match(m.contextFailureText('native'),pattern));
 }
});
