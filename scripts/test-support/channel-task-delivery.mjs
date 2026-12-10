import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createFeishuHarness} from './feishu-reply-harness.mjs';
const require=createRequire(import.meta.url);
const {createTaskManager}=require('../openclaw-runtime/channel-task-manager.cjs');
const quiet={debug(){},info(){},warn(){},error(){}};
function extracted(file,start,end,deps,name){const source=fs.readFileSync(file,'utf8'),a=source.indexOf(start),b=source.indexOf(end,a+start.length);assert.ok(a>=0&&b>a,start);return vm.runInNewContext(source.slice(a,b)+'\n'+name,{Buffer,AbortController,setTimeout,clearTimeout,console,...deps});}
export async function verifyBoundedMedia({plugins}){
 const file=path.join(plugins,'openclaw-weixin/dist/src/cdn/pic-decrypt.js');
 let fetcher,signal;
 const fetchBytes=extracted(file,'async function fetchCdnBytes(', '\n/**',{fetch:(...args)=>fetcher(...args)},'fetchCdnBytes');
 fetcher=async(_url,opts)=>{signal=opts.signal;return new Response(new Uint8Array([1,2,3]),{headers:{'content-length':'3'}});};
 assert.deepEqual([...await fetchBytes('fake','test',{maxBytes:4})],[1,2,3]);assert.equal(signal.aborted,true);
 fetcher=async(_url,opts)=>{signal=opts.signal;return new Response('huge',{headers:{'content-length':'100'}});};
 await assert.rejects(fetchBytes('fake','test',{maxBytes:4}),/size limit/);assert.equal(signal.aborted,true);
 let cancelled=false;
 fetcher=async()=>new Response(new ReadableStream({pull(c){c.enqueue(new Uint8Array(3));},cancel(){cancelled=true;}}));
 await assert.rejects(fetchBytes('fake','test',{maxBytes:4}),/size limit/);assert.equal(cancelled,true);
 fetcher=(_url,{signal})=>new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(Object.assign(Error('timeout'),{name:'AbortError'})),{once:true}));
 await assert.rejects(fetchBytes('fake','test',{timeoutMs:10}),/timeout/);
 fetcher=async()=>new Response('',{status:503});await assert.rejects(fetchBytes('fake','test'),/503/);
 const source=fs.readFileSync(path.join(plugins,'openclaw-weixin/dist/src/messaging/process-message.js'),'utf8').replace(/^import .*;\n/gm,'').replace('export async function processOneMessage','async function processOneMessage');
 for(const text of ['请总结附件','Summarize attachment']){
  const notices=[];
  const processOne=vm.runInNewContext(source+'\nprocessOneMessage',{
   path,resolvePreferredOpenClawTmpDir:()=>'/tmp',logger:quiet,isDebugMode:()=>false,
   MessageItemType:{TEXT:1,IMAGE:2,VOICE:3,FILE:4,VIDEO:5},isMediaItem:()=>false,
   a100Tasks:{run:()=>assert.fail('incomplete media reached task admission')},
   downloadMediaFromItem:async()=>({a100DownloadFailed:true}),sendWeixinErrorNotice:async p=>notices.push(p.message),
  });
  await processOne({from_user_id:'peer',context_token:'context',item_list:[{type:1,text_item:{text}},{type:4,file_item:{media:{full_url:'fake'}}}]},{accountId:'test',channelRuntime:{media:{saveMediaBuffer(){}}},log(){},errLog(){}});
  assert.equal(notices.length,1);assert.match(notices[0],text.startsWith('请')?/任务未启动/:/No task was started/);
 }
}
export async function verifyOtherChannelResults({plugins,pkg,tmp}){
 let sequence=0;
 const context=provider=>({Provider:provider,AccountId:'default',SenderId:'peer',From:'peer',To:'peer',SessionKey:'agent:main:'+provider,RawBody:'test task',MessageSid:String(++sequence),CommandAuthorized:true});
 const wecomFile=path.join(plugins,'wecom-openclaw-plugin/dist/src/monitor.js');
 for(const mode of ['success','dispatch-error','finish-error','partial-media']){
  const m=createTaskManager({file:path.join(tmp,'wecom-'+mode+'.json'),setTimer:()=>({}),clearTimer:()=>{},log(){}});m.configure({notify:async()=>true});
  let cleanups=0;
  try{
   const dispatch=extracted(wecomFile,'async function a100FinishWeComReply(ctx) {','// ============================================================================',{
    a100Tasks:m,CHANNEL_ID:'wecom-openclaw-plugin',
    getWeComRuntime:()=>({channel:{session:{recordInboundSession:async()=>{}},reply:{dispatchReplyWithBufferedBlockDispatcher:async()=>{if(mode==='dispatch-error')throw Error('dispatch failed');}}}}),
    processTemplateCardsIfNeeded:async()=>null,finishThinkingStream:async()=>{if(mode==='finish-error')throw Error('finish failed');},
   },'routeAndDispatchMessage');
   await m.run(context('wecom-openclaw-plugin'),{},()=>dispatch({ctxPayload:{},route:{},config:{},account:{},runtime:quiet,state:{hasMediaFailed:mode==='partial-media',hasMedia:mode==='partial-media'},onCleanup:()=>cleanups++}));
   assert.equal(m.snapshot().tasks[0].state,mode.endsWith('error')?'failed':'completed',mode);
   if(mode==='partial-media')assert.equal(m.snapshot().tasks[0].partialFailure,true);
   assert.equal(cleanups,1);
  }finally{m.shutdown();}
 }
 const waDir=path.join(plugins,'whatsapp/dist');
 const waFile=fs.readdirSync(waDir).map(n=>path.join(waDir,n)).find(f=>fs.readFileSync(f,'utf8').includes('async function a100OriginalWhatsAppReply(params) {'));
 for(const mode of ['success','rejected','silent','throw']){
  const m=createTaskManager({file:path.join(tmp,'wa-'+mode+'.json'),setTimer:()=>({}),clearTimer:()=>{},log(){}});m.configure({notify:async()=>true});
  try{
   const original=extracted(waFile,'async function a100OriginalWhatsAppReply(params) {','async function finalizeWhatsAppStatusReaction(',{
    a100Tasks:m,DEFAULT_TIMING:{},resolveTextChunkLimit:()=>4000,resolveChunkMode:()=>'',resolveMarkdownTableMode$1:()=>'',getAgentScopedMediaLocalRoots:()=>[],normalizeCommandTurnFromContext:()=>{},resolveWhatsAppDisableBlockStreaming:()=>true,
    resolveSendableOutboundReplyParts:p=>({text:p.text??'',hasMedia:false}),whatsAppReplyDeliveryVisibility:sent=>({visibleReplySent:sent}),
    createWhatsAppMediaOnlyReplyCoalescer:()=>({flushAll:async()=>({delivered:0})}),logWhatsAppMediaOnlyFlushResult(){},
    resolveWhatsAppDeliverablePayload:p=>p,normalizeWhatsAppOutboundPayload:p=>p,normalizeWhatsAppPayloadTextPreservingIndentation:p=>p,
    deliverInboundReplyWithMessageSendContext:async()=>({status:'unhandled'}),shouldLogVerbose$1:()=>false,
    dispatchReplyWithBufferedBlockDispatcher:async({dispatcherOptions:d})=>{
     if(mode==='throw')throw Error('real error');
     if(mode!=='silent')await d.deliver({text:'answer'},{kind:'final'});
     return {counts:{final:mode==='silent'?0:1}};
    },
    hasVisibleInboundReplyDispatch:r=>r.counts.final>0,logVerbose$1(){},
   },'a100OriginalWhatsAppReply');
   const work=()=>original({context:{},cfg:{},route:{accountId:'default',agentId:'main',sessionKey:'test'},msg:{chatType:'direct',from:'peer',platform:{chatJid:'peer'},event:{id:'event'}},replyLogger:quiet,deliverReply:async()=>({providerAccepted:mode==='success'}),rememberSentText(){}});
   if(mode==='throw')await assert.rejects(m.run(context('whatsapp'),{},work),/real error/);else await m.run(context('whatsapp'),{},work);
   assert.equal(m.snapshot().tasks[0].state,['rejected','throw'].includes(mode)?'failed':'completed',mode);
   if(mode==='rejected')assert.equal(m.snapshot().tasks[0].deliveryFailed,true);
  }finally{m.shutdown();}
 }
 // Exercise the shared native sender used by plugins that return no counters.
 const dispatcherDir=path.join(pkg,'dist');
 const dispatcherFile=fs.readdirSync(dispatcherDir).find(n=>/^reply-dispatcher.types-.*\.js$/.test(n));
 const dispatcherSource=fs.readFileSync(path.join(dispatcherDir,dispatcherFile),'utf8').replace(/^import .*;\n/gm,'').replace(/^export \{.*\};?$/gm,'');
 for(const provider of ['feishu','telegram','whatsapp','wecom-openclaw-plugin','openclaw-weixin','webchat']){
  for(const mode of ['success','failed','partial','silent','answer-failed-warning-sent','answer-sent-warning-failed','media-only']){
   const m=createTaskManager({file:path.join(tmp,provider+'-native-'+mode+'.json'),setTimer:()=>({}),clearTimer:()=>{},log(){}});m.configure({notify:async()=>true});
   try{
    const make=vm.runInNewContext(dispatcherSource+'\ncreateReplyDispatcher',{
     a100Tasks:m,sleep:async()=>{},createSubsystemLogger:()=>quiet,getReplyPayloadMetadata:()=>null,copyReplyPayloadMetadata:(_,v)=>v,
     SILENT_REPLY_TOKEN:'NO_REPLY',isSilentReplyText:t=>t==='NO_REPLY',generateSecureInt:()=>0,
     normalizeReplyPayload:p=>p.text==='NO_REPLY'?null:p,registerDispatcher:()=>({unregister(){}}),
    });
    const c=context(provider);if(provider==='webchat'){c.A100WebTask=true;c.A100WebAgent='main';c.A100TaskNotify=()=>{};}
    await m.run(c,{},async()=>{
     const dispatcher=make({deliver:async p=>{if(p.text==='fail')throw Error('send rejected');},onError(){}});
     if(mode==='answer-failed-warning-sent'){
       dispatcher.sendFinalReply({text:'fail'});dispatcher.sendFinalReply({text:'warning',isError:true});
     }else if(mode==='answer-sent-warning-failed'){
       dispatcher.sendFinalReply({text:'answer'});dispatcher.sendFinalReply({text:'fail',isError:true});
     }else if(mode==='media-only')dispatcher.sendFinalReply({mediaUrl:'/tmp/result.pdf'});
     else dispatcher.sendFinalReply({text:mode==='silent'?'NO_REPLY':mode==='success'?'answer':'fail'});
     if(mode==='partial')dispatcher.sendFinalReply({text:'second part'});
     dispatcher.markComplete();await dispatcher.waitForIdle();
     // Intentionally no returned result: Feishu/WeCom share this shape.
    });
    const row=m.snapshot().tasks[0];assert.equal(row.state,['failed','answer-failed-warning-sent'].includes(mode)?'failed':'completed',provider+':'+mode);
    if(['partial','answer-sent-warning-failed'].includes(mode))assert.equal(row.deliveryWarning,true);
    if(mode==='answer-failed-warning-sent')assert.equal(row.deliveryFailed,true);
   }finally{m.shutdown();}
  }
 }
 // Verify native metadata is forwarded by the prepared runtime, not inferred
 // from a translated warning string or a made-up payload property.
 const dist=path.join(pkg,'dist');
 const dispatchFile=fs.readdirSync(dist).map(n=>path.join(dist,n)).find(f=>/\/dispatch-/.test(f)&&fs.readFileSync(f,'utf8').includes('A100_TASK_NONTERMINAL_WARNINGS'));
 assert.match(fs.readFileSync(dispatchFile,'utf8'),/isNonTerminalWarning:a100NonTerminalWarning/);
}

export async function verifyFeishuReplyDelivery({pkg,plugins,tmp}) {
 const dist=path.join(pkg,'dist');
 const dispatcherFile=fs.readdirSync(dist).find(n=>/^reply-dispatcher.types-.*\.js$/.test(n));
 const dispatcherSource=fs.readFileSync(path.join(dist,dispatcherFile),'utf8').replace(/^import .*;\n/gm,'').replace(/^export \{.*\};?$/gm,'');
 const feishuDist=path.join(plugins,'feishu/dist');
 const feishuFile=fs.readdirSync(feishuDist).find(n=>/^monitor\.account-.*\.js$/.test(n));
 const feishuSource=fs.readFileSync(path.join(feishuDist,feishuFile),'utf8');
 let seq=0;
 const ctx=()=>({Provider:'feishu',SessionKey:'agent:main:feishu:peer',AccountId:'default',SenderId:'peer',From:'peer',To:'peer',RawBody:'review reply',CommandAuthorized:true,MessageSid:String(++seq)});
 const defer=()=>{let resolve;return {promise:new Promise(r=>resolve=r),resolve};};
 for(const mode of ['slow-close','close-false','close-error','warning-error','chunk-error','media-success','silent']){
   const m=createTaskManager({file:path.join(tmp,'feishu-native-'+mode+'.json'),setTimer:()=>({}),clearTimer(){},log(){}});
   m.configure({notify:async()=>true});
   const make=vm.runInNewContext(dispatcherSource+'\ncreateReplyDispatcherWithTyping',{
     a100Tasks:m,sleep:async()=>{},createSubsystemLogger:()=>quiet,getReplyPayloadMetadata:()=>null,copyReplyPayloadMetadata:(_,v)=>v,
     SILENT_REPLY_TOKEN:'NO_REPLY',isSilentReplyText:t=>t==='NO_REPLY',generateSecureInt:()=>0,
     normalizeReplyPayload:p=>p.text==='NO_REPLY'?null:p,registerDispatcher:()=>({unregister(){}}),
   });
   const gate=defer();let chunks=0;
   const h=createFeishuHarness(feishuSource,{tasks:m,createDispatcher:make,
     closeWait:mode==='slow-close'?gate.promise:undefined,
     failClose:mode==='close-error',closeVisible:!['close-false','media-success'].includes(mode),
     limit:mode==='chunk-error'?5:4000,
     failSend:(type,p)=>mode==='warning-error'&&p.text==='warning'||mode==='chunk-error'&&type==='card'&&++chunks===2,
   });
   try{
     let first;
     await m.ingress(()=>{first=m.run(ctx(),{},async()=>{
       await h.start();
       if(mode==='silent')h.dispatcher.sendFinalReply({text:'NO_REPLY'});
       else {
         h.dispatcher.sendFinalReply({text:mode==='chunk-error'?'long answer across chunks':'answer',...(mode==='media-success'?{mediaUrl:'/tmp/result.pdf'}:{})});
         if(!['slow-close','chunk-error'].includes(mode))h.dispatcher.sendFinalReply({text:'warning',isError:true});
       }
       h.dispatcher.markComplete();await h.dispatcher.waitForIdle();
     });return first;});
     if(mode==='slow-close'){
       let second,ran=false;
       await m.ingress(()=>{second=m.run(ctx(),{},()=>{ran=true;});return second;});
       await new Promise(setImmediate);
       assert.equal(ran,false);assert.deepEqual(m.snapshot().tasks.map(t=>t.state),['running','queued']);
       gate.resolve();await first;await second;assert.equal(ran,true);
     }else await first;
     const row=m.snapshot().tasks[0];
     assert.equal(row.state,['close-false','close-error'].includes(mode)?'failed':'completed','feishu '+mode);
     if(['close-false','close-error'].includes(mode)){
       assert.equal(row.deliveryFailed,true);assert.ok(h.visible().some(e=>e.text==='warning'));
     }
     if(['warning-error','chunk-error','media-success'].includes(mode))assert.equal(row.deliveryWarning,true);
   }finally{gate.resolve();m.shutdown();}
 }
}
