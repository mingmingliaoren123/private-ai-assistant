import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {createTaskManager}=require('./openclaw-runtime/channel-task-manager.cjs');
const {createReceiveInbox}=require('./openclaw-runtime/channel-receive-inbox.cjs');
const turn=()=>new Promise(setImmediate);
const defer=()=>{let resolve;return {promise:new Promise(r=>resolve=r),resolve};};
let seq=0;
const ctx=(text,extra={})=>({Provider:'openclaw-weixin',AccountId:'a',SenderId:'p',To:'p',SessionKey:'agent:main:shared',RawBody:text,CommandAuthorized:true,MessageSid:String(++seq),...extra});
function setup(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'a100-receive-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));const notes=[];const m=createTaskManager({file:path.join(dir,'tasks.json'),setTimer:()=>({}),clearTimer:()=>{},log(){}});m.configure({notify:async p=>{notes.push(p.content);return true;}});t.after(()=>m.shutdown());return {dir,m,notes};}
async function submit(m,c,work){let done;await m.ingress(()=>done=m.run(c,{},work));return {done};}
for(const lang of ['zh','en','fr'])test(`${lang}: reset rejects new work, keeps controls available and confirms actual session change`,async t=>{
 const {m,notes}=setup(t),hold=defer();let sid='old',resets=0;
 m.configure({capture:()=>({sessionId:sid})});
 const first=await submit(m,ctx('long',{A100TaskLanguage:lang}),()=>m.attempt({},async()=>{m.trackSettlement(hold.promise);return {};}));
 const resetting=m.run(ctx('/new',{A100TaskLanguage:lang}),{},()=>{resets++;sid='new';});await turn();
 await m.run(ctx('fresh',{A100TaskLanguage:lang}),{},()=>assert.fail('work admitted during reset'));
 await m.run(ctx('/new',{A100TaskLanguage:lang}),{},()=>assert.fail('repeated reset executed'));
 await m.run(ctx('查看任务',{A100TaskLanguage:lang}),{},()=>assert.fail());
 assert.equal(m.snapshot().tasks.length,1);assert.equal(resets,0);assert.ok(notes.some(n=>/正在创建|Creating a new|Création d’une/.test(n)));
 assert.ok(notes.some(n=>/尚未接收|not accepted|n’a pas été acceptée/.test(n)));
 hold.resolve();await first.done;await resetting;assert.equal(resets,1);
 assert.match(notes.at(-1),/新会话已创建|new conversation is ready|nouvelle conversation est prête/);
 await m.run(ctx('after'),{},()=>1);assert.equal(m.snapshot().tasks.at(-1).state,'completed');
});
test('reset does not report success when native session did not change',async t=>{
 const {m,notes}=setup(t);m.configure({capture:()=>({sessionId:'same'})});await m.run(ctx('/new'),{},()=>{});
 assert.match(notes.at(-1),/could not be confirmed/);assert.ok(!notes.some(n=>n.includes('is ready')));
});
test('shared lane status discloses the blocker but not another owner title',async t=>{
 const {m,notes}=setup(t),hold=defer();const A=await submit(m,ctx('secret title',{A100WebTask:true,A100WebAgent:'main',A100TaskNotify:()=>{}}),()=>hold.promise);
 const B=await submit(m,ctx('public question'),()=>1);await m.run(ctx('查看任务'),{},()=>{});
 assert.ok(notes.some(n=>n.includes('其他入口')));assert.ok(notes.every(n=>!n.includes('secret title')));hold.resolve();await A.done;await B.done;
});
test('native controls bypass media preparation but command-like prose does not',async t=>{
 const {m}=setup(t),hold=defer(),ran=[];const A=m.prepareIngress('a',async()=>{await hold.promise;return m.run(ctx('A'),{},()=>{});});await turn();
 for(const command of ['/status','/stop','/new']){assert.equal(m.isInteraction(command),true);await m.prepareIngress('a',()=>m.run(ctx(command),{},()=>ran.push(command)),{reserved:m.isInteraction(command)});}
 assert.equal(m.isInteraction('/new find weather'),false);assert.equal(m.isInteraction('explain /stop'),false);assert.deepEqual(ran,['/status','/stop','/new']);hold.resolve();await A;
});
test('two media requests do not consume text preparation capacity; same peer ordering remains',async t=>{
 const {m}=setup(t),hold=defer(),ran=[];const jobs=['a','b'].map(key=>m.prepareIngress(key,async()=>{await hold.promise;return m.run(ctx(key,{SessionKey:key}),{},()=>ran.push(key));}));await turn();
 await m.prepareIngress('text',()=>m.run(ctx('text',{SessionKey:'text'}),{},()=>ran.push('text')),{media:false});assert.deepEqual(ran,['text']);
 const queued=m.prepareIngress('a',()=>m.run(ctx('next',{SessionKey:'a'}),{},()=>ran.push('next')),{media:false});await turn();assert.deepEqual(ran,['text']);hold.resolve();await Promise.all([...jobs,queued]);assert.ok(ran.indexOf('next')>ran.indexOf('a'));
});
test('inbox survives restart, retries failed admission and removes only successful messages',async t=>{
 const {dir}=setup(t);const file=path.join(dir,'inbox.json');let time=0;
 const box=createReceiveInbox({file,accountId:'a',now:()=>time});box.stage([{message_id:'bad'},{message_id:'good'}]);box.drain(m=>{if(m.message_id==='bad')throw Error('offline');});await turn();assert.equal(box.pending(),1);
 time=300000;const restart=createReceiveInbox({file,accountId:'a',now:()=>time});const seen=[];restart.drain(m=>seen.push(m.message_id));await turn();assert.deepEqual(seen,['bad']);assert.equal(restart.pending(),0);
 assert.equal(fs.statSync(file).mode&0o777,0o600);
});
test('failed or full inbox cannot mutate durable entries',async t=>{
 const {dir}=setup(t),file=path.join(dir,'inbox.json');const box=createReceiveInbox({file,accountId:'a',maxEntries:1});box.stage([{message_id:'one'}]);assert.throws(()=>box.stage([{message_id:'two'}]),/capacity/);assert.equal(box.pending(),1);assert.equal(JSON.parse(fs.readFileSync(file))[0].id,'one');
});
test('replaced monitor cannot overwrite the new inbox',async t=>{
 const {dir}=setup(t),file=path.join(dir,'inbox.json'),hold=defer();let current=true;
 const old=createReceiveInbox({file,accountId:'a',isCurrent:()=>current});old.stage([{message_id:'one'}]);old.drain(()=>hold.promise);await turn();current=false;
 const fresh=createReceiveInbox({file,accountId:'a'});fresh.stage([{message_id:'two'}]);hold.resolve();await turn();assert.equal(fresh.pending(),2);assert.equal(JSON.parse(fs.readFileSync(file)).length,2);assert.throws(()=>old.stage([]),/Obsolete/);
});
test('explicit rejection is not silently retried',async t=>{
 const {dir}=setup(t);const box=createReceiveInbox({file:path.join(dir,'inbox.json'),accountId:'a'});box.stage([{message_id:'one'}]);box.drain(()=>{throw Object.assign(Error('user notified'),{a100AdmissionRejected:true});});await turn();assert.equal(box.pending(),0);
});
test('authorized preparation failures notify once; unauthorized failures do not respond',async t=>{
 const {m,notes}=setup(t);
 await assert.rejects(m.prepareIngress('a',()=>{m.preparationAuthorized(ctx('msg'),{});throw Error('failure');}),e=>e.a100AdmissionRejected===true);
 assert.equal(notes.length,1);await assert.rejects(m.prepareIngress('b',()=>{m.preparationAuthorized(ctx('msg',{CommandAuthorized:false}),{});throw Error('failure');}));assert.equal(notes.length,1);
});

test('inbox persists before admission; replay of an admitted task does not execute it twice',async t=>{
 const {dir,m}=setup(t),file=path.join(dir,'receive.json');let executions=0;
 const box=createReceiveInbox({file,accountId:'a'});const message={message_id:'stable'};box.stage([message]);
 await m.run(ctx('once',{MessageSid:'stable'}),{},()=>executions++);
 // Crash after durable task admission but before removing the receive record.
 const restarted=createReceiveInbox({file,accountId:'a'});
 restarted.drain(msg=>m.ingress(()=>m.run(ctx('once',{MessageSid:msg.message_id}),{},()=>executions++)));
 for(let n=0;n<10&&restarted.pending();n++)await turn();
 assert.equal(executions,1);assert.equal(restarted.pending(),0);
});

test('native reset forwarding crosses the shared dispatcher once without becoming a second reset',async t=>{
 const {m,notes}=setup(t);let sid='old',called=0;m.configure({capture:()=>({sessionId:sid})});
 const original=ctx('/new');await m.run(original,{},()=>m.run(original,{},()=>{sid='new';called++;}));
 assert.equal(called,1);assert.match(notes.at(-1),/new conversation is ready/);
});
