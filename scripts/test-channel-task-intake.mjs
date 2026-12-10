import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {createTaskManager}=require('./openclaw-runtime/channel-task-manager.cjs');
const turn=()=>new Promise(setImmediate);
const defer=()=>{let resolve;return {promise:new Promise(r=>resolve=r),resolve};};
let seq=0;
const ctx=(text,peer='peer')=>({Provider:'feishu',AccountId:'default',SenderId:peer,From:peer,To:peer,SessionKey:'agent:main:feishu:'+peer,RawBody:text,CommandAuthorized:true,MessageSid:String(++seq)});
function setup(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'a100-task-intake-'));
 const notes=[],m=createTaskManager({file:path.join(dir,'tasks.json'),setTimer:()=>({}),clearTimer:()=>{},log(){}});
 m.configure({notify:async p=>{notes.push(p.content);return true;}});
 t.after(()=>{m.shutdown();fs.rmSync(dir,{recursive:true,force:true});});return {m,notes};
}
test('earlier preparation holds ordinary admission even when a later preparation completes first',async t=>{
 const {m}=setup(t),first=defer(),order=[],works=[];
 const A=m.prepareIngress('chat',async()=>{await first.promise;works.push(m.run(ctx('A'),{},()=>order.push('A')));return works.at(-1);});
 const B=m.prepareIngress('chat',()=>{works.push(m.run(ctx('B'),{},()=>order.push('B')));return works.at(-1);});
 await turn();assert.equal(m.snapshot().tasks.length,0);
 first.resolve();await A;await B;await Promise.all(works);
 assert.deepEqual(order,['A','B']);
});
test('preparation in another conversation does not wait and failures release only their own position',async t=>{
 const {m}=setup(t),hold=defer();const order=[];
 const A=m.prepareIngress('chatA',async()=>{await hold.promise;throw Error('download failed');});
 const caught=assert.rejects(A,/download failed/);
 const B=m.prepareIngress('chatA',()=>m.run(ctx('B'),{},()=>order.push('B')));
 await m.prepareIngress('chatB',()=>m.run(ctx('D','other'),{},()=>order.push('D')));
 assert.deepEqual(order,['D']);hold.resolve();await caught;await B;await turn();assert.deepEqual(order,['D','B']);
});
test('outer debounce scope cannot release a later message before its own predecessor',async t=>{
 const {m}=setup(t),hold=defer(),order=[];let A,B;
 await m.ingress(async()=>{
  A=m.prepareIngress('chat',async()=>{await hold.promise;return m.run(ctx('A'),{},()=>order.push('A'));});
  B=m.prepareIngress('chat',()=>m.run(ctx('B'),{},()=>order.push('B')));
 });
 await turn();assert.deepEqual(order,[]);hold.resolve();await A;await B;await turn();assert.deepEqual(order,['A','B']);
});
test('expired media preparation cannot create a late task after later messages proceed',async t=>{
 const {m}=setup(t),hold=defer(),order=[];
 let late;
 const A=m.prepareIngress('chat',async()=>{await hold.promise;late=m.run(ctx('expired'),{},()=>assert.fail('expired task ran'));late.catch(()=>{});return late;},{timeoutMs:10});
 const failure=assert.rejects(A,/timed out/);
 await new Promise(r=>setTimeout(r,25));await failure;
 await m.prepareIngress('chat',()=>m.run(ctx('B'),{},()=>order.push('B')));await turn();
 hold.resolve();await turn();await assert.rejects(late,/expired/);
 assert.deepEqual(order,['B']);assert.equal(m.snapshot().tasks.length,1);
});
test('restart prevents prepared but not yet admitted messages from starting',async t=>{
 const {m}=setup(t),hold=defer();
 const A=m.prepareIngress('chat',async()=>{await hold.promise;return m.run(ctx('late'),{},()=>assert.fail('started after shutdown'));});
 m.shutdown();hold.resolve();await A;assert.equal(m.snapshot().tasks.length,0);
});
test('resource controls bypass media preparation without authorizing an unrelated task',async t=>{
 const {m}=setup(t),hold=defer();let checks=0,ran=false;
 m.configure({isResourceChoice:c=>c.RawBody==='重新检测'});
 const A=m.prepareIngress('chat',async()=>{await hold.promise;return m.run(ctx('A'),{},()=>{ran=true;});});
 await m.prepareIngress('chat',()=>m.run(ctx('重新检测'),{},()=>checks++),{reserved:true});
 assert.equal(checks,1);assert.equal(ran,false);hold.resolve();await A;await turn();assert.equal(ran,true);
});
test('two occupied media slots do not block controls or start unlimited downloads',async t=>{
 const {m,notes}=setup(t),hold=defer(),calls=[];
 const jobs=['one','two','three'].map(key=>m.prepareIngress(key,async()=>{
  calls.push(key);await hold.promise;return m.run(ctx(key,key),{},()=>{});
 }));
 await turn();assert.deepEqual(calls,['one','two']);
 await m.prepareIngress('one',()=>m.run(ctx('查看任务','one'),{},()=>assert.fail('control reached model')),{reserved:true});
 assert.ok(notes.length);assert.deepEqual(calls,['one','two']);
 hold.resolve();await Promise.all(jobs);assert.deepEqual(calls,['one','two','three']);
});
test('timed out preparation aborts underlying work and frees both slots for another conversation',async t=>{
 const {m}=setup(t),started=[],aborted=[];
 const stalled=key=>m.prepareIngress(key,async()=>{
  started.push(key);const signal=m.preparationSignal();
  await new Promise(resolve=>signal.addEventListener('abort',()=>{aborted.push(key);resolve();},{once:true}));
  return m.run(ctx('late',key),{},()=>assert.fail('expired work ran'));
 },{timeoutMs:20});
 const first=stalled('one'),second=stalled('two');
 await Promise.all([assert.rejects(first,/timed out/),assert.rejects(second,/timed out/)]);
 await turn();await m.prepareIngress('three',()=>m.run(ctx('third','third'),{},()=>started.push('third')),{timeoutMs:200});
 assert.deepEqual(aborted.sort(),['one','two']);assert.deepEqual(started,['one','two','third']);
});
test('preparation signal no longer affects execution after task admission',async t=>{
 const {m}=setup(t),hold=defer();let signal;
 await m.prepareIngress('chat',()=>m.run(ctx('task'),{},async()=>{await hold.promise;signal=m.preparationSignal();}));
 hold.resolve();await turn();assert.equal(signal,undefined);
});
test('native delayed dispatch consumes the preparation gate only once',async t=>{
 const {m}=setup(t),hold=defer();let dispatch,signal,ran=false;
 await m.prepareIngress('chat',async()=>{
  await m.prepareAdmission(ctx('original'));
  dispatch=hold.promise.then(()=>m.run(ctx('native combined body'),{},()=>{
   signal=m.preparationSignal();ran=true;
  }));
 });
 hold.resolve();await dispatch;
 assert.equal(ran,true);assert.equal(signal,undefined);
 assert.equal(m.snapshot().tasks[0].state,'completed');
});
test('external abort while waiting for ordered admission cannot release a late task',async t=>{
 const {m}=setup(t),hold=defer(),controller=new AbortController(),order=[];
 const A=m.prepareIngress('chat',async()=>{await hold.promise;return m.run(ctx('A'),{},()=>order.push('A'));});
 const B=m.prepareIngress('chat',()=>m.run(ctx('B'),{},()=>assert.fail('aborted task ran')),{signal:controller.signal});
 const rejected=assert.rejects(B,/abort/i);await turn();controller.abort();hold.resolve();
 await A;await rejected;await turn();assert.deepEqual(order,['A']);
});
test('control preparation bypass does not bypass native task permissions',async t=>{
 const {m,notes}=setup(t),hold=defer();let ran=false;
 const A=m.prepareIngress('chat',async()=>{await hold.promise;return m.run(ctx('A'),{},()=>{ran=true;});});
 await m.prepareIngress('chat',()=>m.run({...ctx('停止任务'),CommandAuthorized:false},{},()=>assert.fail('unauthorized model call')),{reserved:true});
 assert.equal(ran,false);assert.ok(notes.some(text=>text.includes('没有任务管理权限')));
 hold.resolve();await A;await turn();assert.equal(ran,true);
});
