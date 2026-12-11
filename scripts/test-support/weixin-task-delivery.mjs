import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {createTaskManager}=require('../openclaw-runtime/channel-task-manager.cjs');
const turn=()=>new Promise(setImmediate);
const defer=()=>{let resolve,reject;return {promise:new Promise((a,b)=>{resolve=a;reject=b;}),resolve,reject};};
const quiet={debug(){},info(){},warn(){},error(){}};

// Exercise the patched, shipped WeChat function and the pinned native
// dispatcher together. No platform calls or model tokens are used.
export async function verifyWeixinTaskDelivery({pkg,plugins,tmp}) {
 const dist=path.join(pkg,'dist');
 const dispatcherFile=fs.readdirSync(dist).find(n=>/^reply-dispatcher.types-.*\.js$/.test(n)&&fs.readFileSync(path.join(dist,n),'utf8').includes('function createReplyDispatcher('));
 const dispatcherSource=fs.readFileSync(path.join(dist,dispatcherFile),'utf8').replace(/^import .*;\n/gm,'').replace(/^export \{.*\};?$/gm,'');
 let currentManager;
 const makeDispatcher=vm.runInNewContext(dispatcherSource+'\ncreateReplyDispatcherWithTyping',{
   a100Tasks:{delivery:work=>currentManager.delivery(work),deliverReply:(...args)=>currentManager.deliverReply(...args),observeReplyDelivery:(...args)=>currentManager.observeReplyDelivery(...args),observeDelivery:result=>currentManager.observeDelivery(result),observeDispatch:dispatcher=>currentManager.observeDispatch(dispatcher)},
   sleep:async()=>{},createSubsystemLogger:()=>quiet,getReplyPayloadMetadata:()=>null,copyReplyPayloadMetadata:(_,v)=>v,
   SILENT_REPLY_TOKEN:'NO_REPLY',isSilentReplyText:text=>text==='NO_REPLY',generateSecureInt:()=>0,
   normalizeReplyPayload:p=>p.text==='NO_REPLY'?null:p,registerDispatcher:()=>({unregister(){}})
 });
 const apiSource=fs.readFileSync(path.join(plugins,'openclaw-weixin/dist/src/api/api.js'),'utf8');
 const start=apiSource.indexOf('export async function sendMessage(params) {'),end=apiSource.indexOf('\n}',start)+2;
 assert.ok(start>=0&&end>start);
 let apiResult='{}',apiCalls=0;
 const sendApi=vm.runInNewContext(apiSource.slice(start,end).replace('export ','')+'\nsendMessage',{
   apiPostFetch:async()=>{apiCalls++;return apiResult;},buildBaseInfo:()=>({}),DEFAULT_API_TIMEOUT_MS:15000
 });
 for(const response of ['{}','{"ret":0}','{"ret":0,"errcode":0}','{"ret":"0"}']){
   apiResult=response;await sendApi({body:{}});
 }
 for(const response of ['{"ret":-1,"errmsg":"private-token"}','{"ret":0,"errcode":-14}','{"ret":"private-token"}','{"ret":[]}','{"ret":false}','null','[]','not json']){
   apiResult=response;
   await assert.rejects(sendApi({body:{}}),error=>/rejected|invalid response/.test(error.message)&&!error.message.includes('private-token'));
 }
 const processSource=fs.readFileSync(path.join(plugins,'openclaw-weixin/dist/src/messaging/process-message.js'),'utf8')
   .replace(/^import .*;\n/gm,'').replace('export async function processOneMessage','async function processOneMessage');
 let sequence=0;
 for(const mode of ['success','voice','partial-success','attachment','business-rejection','network-error','slow-send','hook-cancel','native-cancel','silent','empty','stop']){
   const ledger=path.join(tmp,'weixin-delivery-'+mode+'.json'),m=createTaskManager({file:ledger,setTimer:()=>({}),clearTimer:()=>{},log:()=>{}});
   currentManager=m;
   const notes=[],generated=[],notices=[],sendCalls=[],mediaCalls=[],errors=[],sendGate=defer(),modelGate=defer();
   let transcriptions=0;
   m.configure({notify:async p=>notes.push(p.content),transcribe:()=>{transcriptions++;return 'B';}});
   const voicePath=path.join(tmp,'inbound-voice.wav');if(mode==='voice')fs.writeFileSync(voicePath,'test-audio');
   assert.match(m.deliveryFailureText({RawBody:'中文任务'}),/回复未能送达/);
   assert.match(m.deliveryFailureText({RawBody:'English task'}),/reply could not be delivered/);
   const processOne=vm.runInNewContext(processSource+'\nprocessOneMessage',{
     path,a100Tasks:m,logger:quiet,resolvePreferredOpenClawTmpDir:()=>'/tmp',isDebugMode:()=>false,
     MessageItemType:{TEXT:1,IMAGE:2,VIDEO:5,FILE:4,VOICE:3},TypingStatus:{},isMediaItem:()=>false,
     weixinMessageToMsgContext:(msg,account,media)=>({Body:msg.item_list[0].text_item?.text??'',From:msg.from_user_id,To:msg.from_user_id,AccountId:account,OriginatingChannel:'openclaw-weixin',Provider:'openclaw-weixin',context_token:msg.context_token,...media.decryptedVoicePath?{MediaPath:media.decryptedVoicePath,MediaType:'audio/wav'}:{}}),
     downloadMediaFromItem:async()=>({decryptedVoicePath:voicePath}),
     resolveSenderCommandAuthorizationWithRuntime:async()=>({senderAllowedForCommands:true,commandAuthorized:true}),resolveDirectDmAuthorizationOutcome:()=> 'allowed',
     getContextTokenFromMsgContext:c=>c.context_token,setContextToken(){},redactBody:()=>'',redactToken:()=>'',createTypingCallbacks:()=>({}),
     StreamingMarkdownFilter:class{feed(t){return t}flush(){return ''}},
     applyWeixinMessageSendingHook:async p=>({text:p.text,cancelled:mode==='hook-cancel'&&p.text==='B answer'}),emitWeixinMessageSent(){},
     sendMessageWeixin:async p=>{
       sendCalls.push(p.text);
       if(p.text!=='B answer')return;
       if(mode==='network-error'||mode==='partial-success')throw Error('network error');
       if(['slow-send','stop'].includes(mode))return sendGate.promise;
       apiResult=mode==='business-rejection'?'{"ret":-1,"errcode":-9}':'{"ret":0}';
       return sendApi({body:{}});
     },
     sendWeixinMediaFile:async p=>mediaCalls.push(p),
     sendWeixinErrorNotice:async p=>notices.push(p.message),readFrameworkAllowFromList:()=>[],loadWeixinAccount:()=>({}),console
   });
   const deps={accountId:'account',config:{},log(){},errLog:e=>errors.push(e),channelRuntime:{commands:{},media:{saveMediaBuffer(){}},
     routing:{resolveAgentRoute:()=>({agentId:'main',sessionKey:'agent:main:wx',mainSessionKey:'agent:main:main'})},
     session:{resolveStorePath:()=>'/tmp/test',recordInboundSession:async()=>{}},
     reply:{finalizeInboundContext:c=>({...c}),resolveHumanDelayConfig:()=>({mode:'off'}),
       createReplyDispatcherWithTyping:options=>{
         const result=makeDispatcher(options);
         if(mode==='native-cancel')result.dispatcher.appendBeforeDeliver(p=>p.text==='B answer'?null:p);
         return result;
       },
       withReplyDispatcher:async p=>{try{return await p.run();}finally{p.dispatcher.markComplete();await p.dispatcher.waitForIdle();}},
       dispatchReplyFromConfig:async p=>{
         if(p.ctx.Body==='A')await modelGate.promise;
         // Simulate existing execution-time audio handling, not title preparation.
         if(mode==='voice'&&p.ctx.MediaType==='audio/wav'){assert.equal(p.ctx.Body,'');p={...p,ctx:{...p.ctx,Body:'B'}};}
         generated.push(p.ctx.Body);
         if(mode==='empty'&&p.ctx.Body==='B')return {queuedFinal:false,counts:p.dispatcher.getQueuedCounts(),noVisibleReplyFallbackEligible:true};
         p.dispatcher.sendFinalReply({text:mode==='silent'&&p.ctx.Body==='B'?'NO_REPLY':p.ctx.Body+' answer',
           ...mode==='attachment'&&p.ctx.Body==='B'?{mediaUrl:'/tmp/task.pdf'}:{}});
         if(mode==='partial-success'&&p.ctx.Body==='B')p.dispatcher.sendFinalReply({text:'B followup'});
         return {queuedFinal:true,counts:p.dispatcher.getQueuedCounts(),...(mode==='silent'&&p.ctx.Body==='B'?{noVisibleReplyFallbackEligible:true}:{})};
       }
     }
   }};
   const msg=body=>({from_user_id:'peer',message_id:String(++sequence),context_token:'context-'+sequence,item_list:[mode==='voice'&&body==='B'?{type:3,voice_item:{media:{full_url:'mock-audio'}}}:{type:1,text_item:{text:body}}]});
   const command=text=>m.run({Provider:'openclaw-weixin',OriginatingChannel:'openclaw-weixin',AccountId:'account',SessionKey:'agent:main:wx',SenderId:'peer',From:'peer',RawBody:text,CommandAuthorized:true},{},()=>assert.fail('local control reached model'));
   let A,B,C;
   try {
     await m.ingress(()=>A=processOne(msg('A'),deps));
     await m.ingress(()=>B=processOne(msg('B'),deps));
     await m.ingress(()=>C=processOne(msg('C'),deps));
     assert.deepEqual(generated,[]);
     modelGate.reject(Error('first task failed'));await assert.rejects(A,/first task failed/);await turn();
     if(['slow-send','stop'].includes(mode)){
       assert.deepEqual(generated,['B']);
       assert.equal(m.snapshot().tasks[1].stage,'delivery');
       await command('查看任务');assert.match(notes.at(-1),/回复发送中/);
       await command('tasks');assert.match(notes.at(-1),/sending reply/);
       await command('查看历史任务');assert.match(notes.at(-1),/还有未结束任务/);assert.doesNotMatch(notes.at(-1),/B ·/);
       await command('task history');assert.match(notes.at(-1),/Some tasks have not ended/);
       if(mode==='stop')await command('停下当前任务');
       assert.deepEqual(generated,['B'],'next task waits for actual dispatcher drain');
       if(mode==='stop')sendGate.resolve();else sendGate.reject(Error('send timeout'));
     }
     await B;await C;await turn();
     assert.deepEqual(generated,['B','C'],'no model task replay');
     assert.equal(transcriptions,0,'task names do not request speech recognition');
     const rows=m.snapshot().tasks;
     assert.equal(rows[0].state,'failed');assert.equal(rows[2].state,'completed');
     const failed=['business-rejection','network-error','slow-send','hook-cancel','native-cancel'].includes(mode);
     assert.equal(rows[1].state,mode==='stop'?'cancelled':failed||mode==='empty'?'failed':'completed',mode);
     if(mode==='empty'){
       assert.equal(rows[1].failureCode,'missing_reply');assert.equal(rows[1].reason,'missing-reply');
       assert.equal(notes.filter(x=>x.includes('without a usable reply')).length,1);
       await command('查看历史任务');assert.match(notes.at(-1),/未生成有效回复/);
     }
     if(failed){assert.equal(rows[1].deliveryFailed,true);await command('查看历史任务');assert.match(notes.at(-1),/B · 结果未成功送达/);}
     if(mode==='partial-success')assert.equal(rows[1].deliveryWarning,true);
     if(mode==='attachment'){
       assert.equal(mediaCalls.length,1);assert.equal(mediaCalls[0].filePath,'/tmp/task.pdf');
       assert.equal(mediaCalls[0].to,'peer');assert.ok(mediaCalls[0].opts.contextToken.startsWith('context-'));
     }
     if(['business-rejection','network-error','slow-send','partial-success'].includes(mode)){
       assert.equal(notices.length,1,'one bounded error notice, not a retry of the answer');
       assert.match(notices[0],/reply could not be delivered/);assert.equal(errors.length,1);
     }
     assert.equal(sendCalls.filter(x=>x==='B answer').length,['native-cancel','hook-cancel','silent','empty','attachment'].includes(mode)?0:1);
     assert.equal(rows[2].deliveryFailed,undefined,'delivery failure must not leak to the next task');
     assert.equal(JSON.parse(fs.readFileSync(ledger)).tasks[1].state,rows[1].state);
   } finally {m.shutdown();}
 }
 assert.ok(apiCalls>0);
}
