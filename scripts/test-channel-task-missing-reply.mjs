import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
const {createTaskManager}=createRequire(import.meta.url)('./openclaw-runtime/channel-task-manager.cjs');
const turn=()=>new Promise(setImmediate);
let serial=0;
const missing=()=>({queuedFinal:false,counts:{tool:0,block:0,final:0},noVisibleReplyFallbackEligible:true});
function setup(t,provider='openclaw-weixin',lang='zh'){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'a100-empty-reply-')),notes=[],logs=[];
 const m=createTaskManager({file:path.join(dir,'tasks.json'),setTimer:()=>0,clearTimer(){},log:value=>logs.push(value)});
 m.configure({notify:async p=>{notes.push(p.content);return true;}});
 t.after(()=>{m.shutdown();fs.rmSync(dir,{recursive:true,force:true});});
 const ctx=()=>({Provider:provider,SessionKey:'agent:main:test:'+provider,AccountId:'default',SenderId:'peer',To:'peer',CommandAuthorized:true,RawBody:'private task text',A100TaskLanguage:lang,MessageSid:String(++serial),...(provider==='webchat'?{A100WebTask:true,A100WebAgent:'main',A100TaskNotify:message=>notes.push(message)}:{})});
 return {m,notes,logs,ctx};
}
for(const provider of ['openclaw-weixin','feishu','telegram','whatsapp','wecom','webchat'])test(`${provider}: explicit missing reply fails, notifies once, and does not replay or hold the next task`,async t=>{
 const {m,notes,logs,ctx}=setup(t,provider);let calls=0;
 await m.run(ctx(),{},async()=>{calls++;return missing();});await turn();
 const task=m.snapshot().tasks[0];assert.equal(task.state,'failed');assert.equal(task.failureCode,'missing_reply');assert.equal(task.replyOutcome.missingReply,true);
 assert.equal(notes.filter(x=>x.includes('未生成有效回复')).length,1);
 assert.ok(logs.some(x=>x.includes('"reason":"missing-reply"')));assert.ok(logs.every(x=>!x.includes('private task text')));
 await m.run({...ctx(),RawBody:'next task'}, {},async()=>{calls++;return {counts:{final:1}};});
 assert.equal(m.snapshot().tasks[1].state,'completed');assert.equal(calls,2);
});
for(const locale of ['en','fr'])test(`${locale}: missing reply notice is localized`,async t=>{
 const {m,notes,ctx}=setup(t,'openclaw-weixin',locale);await m.run(ctx(),{},async()=>missing());await turn();
 assert.ok(notes.some(x=>x.includes(locale==='fr'?'sans réponse exploitable':'without a usable reply')));
});
for(const mode of ['silent','no-evidence','settled-final','direct-message','message-only-policy','send-policy','blocked','block-answer','attachment'])test(`${mode}: legitimate no-final cases remain valid`,async t=>{
 const {m,notes,ctx}=setup(t);
 await m.run(ctx(),{},async()=>{
  if(mode==='no-evidence')return {counts:{final:0}};
  if(mode==='settled-final'){m.observeDelivery(missing());return {counts:{final:1}};}
  if(mode==='silent')m.observeDelivery({a100IntentionalSilence:true});
  if(mode==='block-answer')await m.deliverReply({text:'answer'},'block',async()=>{});
  if(mode==='attachment')await m.deliverReply({mediaUrl:'/tmp/result.pdf'},'final',async()=>{});
  return {...missing(),...(mode==='direct-message'?{observedReplyDelivery:true}:{}),...(mode==='message-only-policy'?{sourceReplyDeliveryMode:'message_tool_only'}:{}),...(mode==='send-policy'?{sendPolicyDenied:true}:{}),...(mode==='blocked'?{beforeAgentRunBlocked:true}:{})};
 });await turn();assert.equal(m.snapshot().tasks[0].state,'completed');assert.equal(notes.length,0);
});
test('nested dispatch preserves missing-reply evidence even when channel wrapper returns undefined',async t=>{
 const {m,ctx}=setup(t);const c=ctx();
 await m.run(c,{},async()=>{await m.run(c,{},async()=>missing());});
 assert.equal(m.snapshot().tasks[0].failureCode,'missing_reply');
});
test('warning delivery does not substitute for an answer; normal final after partial failure does',async t=>{
 const {m,ctx}=setup(t);
 await m.run(ctx(),{},async()=>{await m.deliverReply({isError:true,text:'tool failed'},'final',async()=>{});return missing();});
 assert.equal(m.snapshot().tasks[0].failureCode,'missing_reply');
 await m.run({...ctx(),RawBody:'new task'}, {},async()=>{m.observeResult({isError:true},'tool');await m.deliverReply({text:'answer'},'final',async()=>{});return missing();});
 assert.equal(m.snapshot().tasks[1].state,'completed');assert.equal(m.snapshot().tasks[1].partialFailure,true);
});
test('background children settle before deciding whether a reply is missing',async t=>{
 const {m,notes,ctx}=setup(t);await m.run(ctx(),{},async()=>{m.child('child');return missing();});
 assert.equal(m.snapshot().tasks[0].state,'background');assert.equal(notes.length,0);
 m.childEnded('child');await turn();assert.equal(m.snapshot().tasks[0].failureCode,'missing_reply');assert.equal(notes.length,1);
});
test('resource decisions clear old exemptions and keep a pending task out of history',async t=>{
 const {m,notes,ctx}=setup(t);m.configure({isResourceChoice:c=>c.RawBody==='重新检测'});
 await m.run(ctx(),{},async()=>{m.resourceEvent(null,'choice','test');m.observeDelivery({a100IntentionalSilence:true,beforeAgentRunBlocked:true});return missing();});
 assert.equal(m.snapshot().tasks[0].state,'waiting_resource');assert.equal(notes.length,0);
 await m.run({...ctx(),RawBody:'重新检测'}, {},async()=>{m.resourceEvent(null,'resumed');return missing();});await turn();
 assert.equal(m.snapshot().tasks[0].failureCode,'missing_reply');assert.equal(notes.length,1);
});
test('failed fallback delivery never retries execution or hides the missing result',async t=>{
 const {m,ctx}=setup(t);let sends=0,runs=0;m.configure({notify:async()=>{sends++;throw Error('offline');}});
 await m.run(ctx(),{},async()=>{runs++;return missing();});await turn();await turn();
 assert.equal(sends,1);assert.equal(runs,1);assert.equal(m.snapshot().tasks[0].failureCode,'missing_reply');
});
test('a native channel fallback is not duplicated or counted as a successful answer',async t=>{
 const {m,notes,ctx}=setup(t,'feishu');
 await m.run(ctx(),{},async()=>{m.observeDelivery(missing());m.observeDelivery({a100MissingReplyNoticeSent:true});});
 await turn();assert.equal(m.snapshot().tasks[0].failureCode,'missing_reply');assert.equal(notes.length,0);
});
test('registered tool execution keeps the original task running until the native work settles',async t=>{
 const {m,ctx}=setup(t);let release;
 const pending=new Promise(r=>release=r);
 const task=m.run(ctx(),{},async()=>{await m.nativeRun({},async()=>{await m.tool('exec',()=>pending);return {payloads:[]};});return missing();});
 await turn();assert.equal(m.snapshot().tasks[0].state,'running');assert.equal(m.snapshot().tasks[0].stage,'tool');
 release({content:[]});await task;assert.equal(m.snapshot().tasks[0].failureCode,'missing_reply');
});
