import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {createTaskManager}=require('../openclaw-runtime/channel-task-manager.cjs');
const defer=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const turn=()=>new Promise(setImmediate);

// Exercise the exact patched native receive handler, including its debounce
// decision, with a slow media transport and the real durable task manager.
export async function verifyFeishuTaskIntake({plugins,tmp}) {
 const dir=path.join(plugins,'feishu/dist');
 const file=fs.readdirSync(dir).find(n=>/^monitor\.account-.*\.js$/.test(n));
 const source=fs.readFileSync(path.join(dir,file),'utf8');
 const start=source.indexOf('function createFeishuMessageReceiveHandler('),end=source.indexOf('\n//#endregion',start);
 const notes=[],errors=[],order=[],downloads=new Map(),done=[],debounced=[];
 const m=createTaskManager({file:path.join(tmp,'feishu-prepared-intake.json'),setTimer:()=>({}),clearTimer:()=>{},log(){}});
 m.configure({notify:async p=>{notes.push(p.content);return true;},transcribe:()=>assert.fail('task naming must not transcribe audio')});
 const active=defer();let activeSignal,sequence=0;
 const context=(text,extra={})=>({Provider:'feishu',AccountId:'default',SenderId:'peer',From:'peer',To:'peer',SessionKey:'agent:main:feishu:peer',RawBody:text,CommandBody:text,CommandAuthorized:true,MessageSid:String(++sequence),...extra});
 const running=context('当前长任务');
 await m.ingress(()=>{done.push(m.run(running,{},()=>m.attempt({sessionId:'active'},async p=>{
  activeSignal=p.abortSignal;activeSignal.addEventListener('abort',()=>active.resolve());order.push('A');await active.promise;
 })));});
 const create=vm.runInNewContext(source.slice(start,end)+'\ncreateFeishuMessageReceiveHandler',{
  a100Tasks:m,Map,Set,Promise,console,
  createSequentialQueue:()=>()=>assert.fail('native full-handler queue must not hold media preparation'),
  parseFeishuMessageEventPayload:v=>v,resolveFeishuMessageDedupeKey:v=>v.message.message_id,
  tryBeginFeishuMessageProcessing:()=>true,releaseFeishuMessageProcessing(){},
 });
 const handler=create({cfg:{},accountId:'default',runtime:{log(){},error:s=>errors.push(s)},fireAndForget:false,
  resolveDebounceText:({event})=>JSON.parse(event.message.content).text??'',
  hasProcessedMessage:async()=>false,recordProcessedMessage:async()=>{},
  channelRuntime:{commands:{isControlCommandMessage:t=>m.isInteraction(t)},debounce:{
   resolveInboundDebounceMs:()=>0,createInboundDebouncer:p=>({enqueue:async event=>{
    debounced.push({text:JSON.parse(event.message.content).text,merge:p.shouldDebounce(event)});
    return p.onFlush([event]);
   }})}},
  handleMessage:async({event})=>{
   const text=JSON.parse(event.message.content).text;
   if(downloads.has(text))await downloads.get(text).promise;
   const c=context(text,{MessageSid:event.message.message_id,CommandAuthorized:event.authorized!==false,
    ...(event.message.message_type==='audio'?{RawBody:'<media:audio>',CommandBody:'<media:audio>',MediaUrl:'https://media.invalid/audio.wav',MediaType:'audio/wav'}:{})});
   const work=m.run(c,{},()=>{order.push(text);});done.push(work);return work;
  }});
 const send=(text,type='text',extra={})=>handler({authorized:true,...extra,sender:{sender_id:{open_id:'peer'}},message:{message_id:String(++sequence),chat_id:'chat',message_type:type,content:JSON.stringify({text})}});
 try {
  downloads.set('B',defer());
  const B=send('B','audio');await turn();
  const C=send('C');await turn();
  assert.deepEqual(order,['A']);assert.equal(m.snapshot().tasks.length,1,'C cannot be admitted before B');
  await send('查看任务');assert.match(notes.at(-1),/当前长任务/);
  assert.equal(debounced.at(-1).merge,false,'task control is not merged into ordinary text');
  await send('停下当前任务','text',{authorized:false});assert.match(notes.at(-1),/没有任务管理权限/);
  assert.equal(activeSignal.aborted,false,'unauthorized controls cannot stop A');
  await send('stop current task');await done[0];
  assert.equal(activeSignal.aborted,true,'stop must reach A while B is still downloading');
  assert.deepEqual(order,['A'],'ordinary tasks still wait for the earlier media');
  downloads.get('B').resolve();await B;await C;await turn();await turn();
  assert.equal(m.snapshot().tasks.length,3);
  assert.deepEqual(m.snapshot().tasks.slice(1).map(t=>t.summary),['语音任务','C']);
  await Promise.all(done);assert.deepEqual(order,['A','B','C']);
  // A failed download releases its admission position, without creating a task.
  downloads.set('bad',defer());const bad=send('bad','audio');await turn();const D=send('D');await turn();
  downloads.get('bad').reject(Error('download failed'));await bad;await D;await Promise.all(done);
  assert.equal(m.snapshot().tasks.some(t=>t.request==='bad'),false);assert.equal(order.at(-1),'D');
  assert.ok(errors.some(s=>s.includes('download failed')));
  // Original text, including quoted control-like text, remains a normal task.
  await send('请解释“查看任务”是什么意思');await Promise.all(done);
  assert.equal(order.at(-1),'请解释“查看任务”是什么意思');
 } finally {active.resolve();m.shutdown();}
 // Optional data fetches are skipped only for recognized text controls;
 // native authorization and thread route construction remain in the source.
 assert.match(source,/!a100TextTaskControl && \(feishuCfg\?\.resolveSenderNames/);
 assert.match(source,/!a100TextTaskControl && ctx\.parentId/);
 assert.match(source,/a100TextTaskControl \? \{\} : await resolveThreadContextForAgent/);
 assert.ok(source.indexOf('resolveFeishuDmIngressAccess')<source.indexOf('a100Tasks.run(a100TaskContext'));
 assert.ok(source.indexOf('const commandAuthorized =')<source.indexOf('a100Tasks.run(a100TaskContext'));
}
