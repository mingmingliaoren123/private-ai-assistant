import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
const {createTaskManager,parseCommand}=createRequire(import.meta.url)('./openclaw-runtime/channel-task-manager.cjs');
const turn=()=>new Promise(setImmediate);
const defer=()=>{let resolve,reject;return {promise:new Promise((a,b)=>{resolve=a;reject=b;}),resolve,reject};};
let seq=0;
const ctx=(text,extra={})=>({Provider:'openclaw-weixin',SessionKey:'agent:main:shared',AccountId:'default',SenderId:'user',To:'user',RawBody:text,CommandAuthorized:true,MessageSid:String(++seq),...extra});
function setup(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'a100-stop-')),notes=[];let time=1000;
  const m=createTaskManager({file:path.join(dir,'tasks.json'),now:()=>time,setTimer:()=>({}),clearTimer:()=>{},log:()=>{}});
  m.configure({notify:async p=>{notes.push(p.content);return {ok:true};}});
  t.after(()=>{m.shutdown();fs.rmSync(dir,{recursive:true,force:true});});
  return {m,notes,advance:n=>time+=n};
}
async function submit(m,c,work){let done;await m.ingress(()=>done=m.run(c,{},work));return {done};}
const abortError=()=>Object.assign(Error('stopped'),{name:'AbortError'});

test('unqualified stop commands remain exact, authorized control commands',()=>{
  for(const text of ['停止任务','stop task','STOP TASK'])assert.equal(parseCommand(text)?.action,'stop');
  for(const text of ['请不要停止任务','解释停止任务的含义','“停止任务”','`停止任务`','停止任务\n然后继续','stop tasks'])assert.equal(parseCommand(text),null);
});

for(const entry of ['openclaw-weixin','feishu','telegram','whatsapp','wecom-openclaw-plugin','web'])test(`${entry}: stop keeps the shared conversation queued until real prompt and abort settlement`,async t=>{
  const {m,notes,advance}=setup(t),prompt=defer(),abort=defer(),entered=defer(),writes=[];let abortCalls=0;
  const extra=entry==='web'?{A100WebTask:true,A100WebAgent:'main',A100TaskNotify:text=>notes.push(text)}:{Provider:entry};
  m.configure({abort:()=>{abortCalls++;}});
  const A=await submit(m,ctx('原任务',extra),()=>m.nativeRun({sessionKey:'agent:main:shared'},()=>m.attempt({sessionId:'session'},async p=>{
    m.trackSettlement(prompt.promise);entered.resolve();
    await new Promise(r=>p.abortSignal.addEventListener('abort',r,{once:true}));
    m.trackSettlement(abort.promise);
    throw abortError(); // Outer prompt has exited, but both real promises remain pending.
  })));
  await entered.promise;
  await m.run(ctx('停止任务',extra),{},()=>assert.fail('control must not write to the conversation'));
  await turn();
  await m.run(ctx('停止任务',extra),{},()=>assert.fail('repeated stop entered the model'));
  assert.equal(abortCalls,1);
  const B=await submit(m,ctx('后续问题',extra),()=>writes.push('next'));
  assert.equal(m.snapshot().tasks[0].state,'stopping');assert.equal(m.snapshot().tasks[1].state,'queued');
  assert.ok(notes.some(n=>/结束处理中|finishing cleanup/.test(n)));
  const count=notes.length;advance(30000);m.tick();await turn();
  assert.equal(notes.length,count+1);assert.match(notes.at(-1),/清理完成|finish cleanup/);
  m.tick();await turn();assert.equal(notes.length,count+1,'cleanup warnings are rate limited');
  await m.run(ctx('查看任务',extra),{},()=>assert.fail('status must bypass the task queue'));
  await m.run(ctx('别的会话',{...extra,SessionKey:'agent:main:other'}),{},()=>writes.push('other'));
  assert.deepEqual(writes,['other']);
  prompt.resolve();await turn();assert.deepEqual(writes,['other'],'abort still owns the conversation');
  abort.resolve();await A.done;await B.done;
  assert.deepEqual(writes,['other','next']);assert.equal(m.snapshot().tasks[0].state,'cancelled');
});

test('a late abort promise registered during prompt unwind cannot escape cleanup; errors are preserved',async t=>{
  const {m}=setup(t),prompt=defer(),late=defer();let next=false;
  const error=Error('original failure');
  const A=await submit(m,ctx('原任务'),()=>m.attempt({},async()=>{
    m.trackSettlement(prompt.promise);
    prompt.promise.then(()=>m.trackSettlement(late.promise));
    throw error;
  }));
  const rejected=assert.rejects(A.done,e=>e===error);
  const B=await submit(m,ctx('后续'),()=>next=true);
  prompt.resolve();await turn();assert.equal(next,false);
  late.reject(Error('abort cleanup failure'));await rejected;await B.done;
  assert.equal(m.snapshot().tasks[0].state,'failed');assert.equal(next,true);
});

test('unmanaged native attempts keep their original cleanup behavior',async t=>{
  const {m}=setup(t),pending=defer();
  await m.attempt({},async()=>{m.trackSettlement(pending.promise);await m.settleAttempt();});
  pending.resolve();assert.equal(m.snapshot().tasks.length,0);
});

test('unauthorized stop and cross-entry queue respect real settlement',async t=>{
  const {m}=setup(t),pending=defer();let aborted=false;
  const A=await submit(m,ctx('原任务'),()=>m.attempt({sessionId:'s'},async p=>{
    m.trackSettlement(pending.promise);
    await new Promise(r=>p.abortSignal.addEventListener('abort',()=>{aborted=true;r();},{once:true}));
    throw abortError();
  }));
  await m.run(ctx('停止任务',{CommandAuthorized:false}),{},()=>assert.fail());assert.equal(aborted,false);
  const webCtx=ctx('后续网页任务',{A100WebTask:true,A100WebAgent:'main',A100TaskNotify:()=>{}});
  let ran=false;const B=await submit(m,webCtx,()=>ran=true);
  await m.run(ctx('停止任务'),{},()=>assert.fail());await turn();assert.equal(ran,false);
  pending.resolve();await A.done;await B.done;assert.equal(ran,true);
});

test('session reset waits for actual cleanup and cancels only its own queued tasks',async t=>{
  const {m}=setup(t),pending=defer();let reset=false;
  const A=await submit(m,ctx('原任务'),()=>m.attempt({},async()=>{m.trackSettlement(pending.promise);return {};}));
  const B=await submit(m,ctx('后续问题'),()=>assert.fail('reset cancelled the queued task'));
  const resetting=m.run(ctx('/new'),{},()=>reset=true);await turn();assert.equal(reset,false);
  pending.resolve();await A.done;await B.done;await resetting;assert.equal(reset,true);
});

test('same-process shutdown and child registry completion cannot release unsettled work',async t=>{
  const {m}=setup(t),pending=defer();let childRun,next=false;
  m.configure({childStatus:async()=>({ended:true})});
  await m.run(ctx('父任务'),{},()=>m.spawnChild(async()=>{
    m.child('child');childRun=m.nativeRun({sessionKey:'child'},()=>m.attempt({sessionKey:'child'},async()=>{
      m.trackSettlement(pending.promise);return {};
    }));return {status:'accepted'};
  }));
  m.tick();await turn();assert.equal(m.snapshot().tasks[0].state,'background');
  m.shutdown();m.startup();
  // The original child retains its own ownership until its real promises settle.
  pending.resolve();await childRun;
  await m.run(ctx('新任务'),{},()=>next=true);assert.equal(next,true);
});

test('same-process restart leaves the old main conversation occupied until actual settlement',async t=>{
  const {m}=setup(t),pending=defer();let next=false;
  const A=await submit(m,ctx('原任务'),()=>m.nativeRun({},()=>m.attempt({},async()=>{m.trackSettlement(pending.promise);return {};})));
  m.shutdown();await A.done;m.startup();
  const B=await submit(m,ctx('新问题'),()=>next=true);
  await turn();assert.equal(next,false);assert.equal(m.snapshot().tasks.at(-1).state,'queued');
  pending.resolve();await B.done;assert.equal(next,true);
});

test('cleanup warning is bilingual, bounded and never reports successful cancellation early',async t=>{
  for(const language of ['zh','en']){
    const {m,notes,advance}=setup(t),pending=defer();
    const extra={A100TaskLanguage:language};
    const A=await submit(m,ctx('Long task',extra),()=>m.attempt({},async()=>{m.trackSettlement(pending.promise);return {};}));
    await m.run(ctx('stop task',extra),{},()=>assert.fail());const before=notes.length;
    advance(29000);m.tick();await turn();assert.equal(notes.length,before);
    advance(1000);m.tick();await turn();assert.equal(notes.length,before+1);
    assert.match(notes.at(-1),language==='zh'?/仍在等待上一轮清理完成/:/Still waiting for the previous run/);
    advance(299000);m.tick();await turn();assert.equal(notes.length,before+1);
    advance(1000);m.tick();await turn();assert.equal(notes.length,before+2);
    assert.equal(m.snapshot().tasks[0].state,'stopping');pending.resolve();await A.done;
  }
});
