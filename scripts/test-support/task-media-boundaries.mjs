import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {createTaskManager}=createRequire(import.meta.url)('../openclaw-runtime/channel-task-manager.cjs');
const turn=()=>new Promise(setImmediate);
const defer=()=>{let resolve;return {promise:new Promise(r=>resolve=r),resolve};};
const quiet={log(){},info(){},debug(){},warn(){},error(){}};
const extract=(s,start,end)=>{const a=s.indexOf(start),b=s.indexOf(end,a+start.length);assert.ok(a>=0&&b>a,start);return s.slice(a,b);};
const evaluate=(source,expr,deps={})=>vm.runInNewContext(source+'\n'+expr,{Promise,Map,Set,Error,AbortController,AbortSignal,setTimeout,clearTimeout,...deps});
let seq=0;
const ctx=(text,provider='wecom',extra={})=>({Provider:provider,SessionKey:'agent:main:'+provider,AccountId:'a',SenderId:'peer',From:'peer',To:'peer',RawBody:text,CommandAuthorized:true,MessageSid:String(++seq),...extra});
export async function verifyTaskMediaBoundaries({plugins,tmp,dist}) {
 const managers=[];
 const make=name=>{const m=createTaskManager({file:path.join(tmp,'media-'+name+'.json'),setTimer:()=>({}),clearTimer:()=>{},log(){}});m.configure({notify:async()=>true});managers.push(m);return m;};
 const wecom=fs.readFileSync(path.join(plugins,'wecom-openclaw-plugin/dist/src/monitor.js'),'utf8');
 const waDir=path.join(plugins,'whatsapp/dist');
 const wa=fs.readFileSync(path.join(waDir,fs.readdirSync(waDir).find(n=>/^monitor-/.test(n))),'utf8');
 const fDir=path.join(plugins,'feishu/dist');
 const feishu=fs.readFileSync(path.join(fDir,fs.readdirSync(fDir).find(n=>/^monitor\.account-/.test(n))),'utf8');
 try {
 // The original parser still receives the quote. Only its promotion into a
 // user-authored control is removed, including English/numbered commands.
 const parser=fs.readFileSync(path.join(plugins,'wecom-openclaw-plugin/dist/src/message-parser.js'),'utf8');
 const parse=evaluate(parser.slice(parser.indexOf('export function parseMessageContent(')).replace('export ',''),'parseMessageContent');
 const prepare=evaluate(extract(wecom,'async function prepareWeComMessage(params) {','/**\n * 处理企业微信消息（Step 5-7）'),'prepareWeComMessage',{
  parseMessageContent:parse,checkDmPolicy:async()=>({allowed:true}),downloadAndSaveImages:async()=>[],downloadAndSaveFiles:async()=>[],MediaOversizeError:class extends Error{}
 });
 for(const text of ['停止任务','stop task','取消任务1','查看任务']){
  const entry=await prepare({frame:{headers:{req_id:'quote'},body:{msgid:'q',msgtype:'text',text:{content:''},from:{userid:'peer'},quote:{msgtype:'text',text:{content:text}}}},account:{},config:{},runtime:quiet});
  const m=make('quote-'+seq++);assert.equal(m.parseCommand(entry.text),null);assert.equal(entry.quoteContent,text);
  const direct=await prepare({frame:{headers:{req_id:'direct'},body:{msgid:'d',msgtype:'text',text:{content:text},from:{userid:'peer'}}},account:{},config:{},runtime:quiet});
  assert.ok(m.parseCommand(direct.text),'direct commands remain available');
 }
 // Real WeCom message listener: slow attachment preparation cannot reorder
 // ordinary messages, while task controls bypass it after native authorization.
 {
  const m=make('wecom-order'),slow=defer(),order=[],handlers={},controller=new AbortController();
  const listener=extract(wecom,'        wsClient.on("message", async (frame) => {','\n        // 监听所有事件回调');
  evaluate(listener,'void 0',{
   a100Tasks:m,wsClient:{on:(name,fn)=>handlers[name]=fn},account:{accountId:'a'},config:{},runtime:quiet,abortSignal:controller.signal,
   prepareWeComMessage:async({frame})=>{if(frame.body.text.content==='A')await slow.promise;return frame;},
   processWeComMessageNow:frame=>m.run(ctx(frame.body.text.content),{},()=>order.push(frame.body.text.content))
  });
  const frame=text=>({body:{from:{userid:'peer'},text:{content:text}}});
  const A=handlers.message(frame('A')),B=handlers.message(frame('B'));await turn();assert.deepEqual(order,[]);
  await handlers.message(frame('查看任务'));assert.deepEqual(order,[]);
  slow.resolve();await A;await B;await turn();assert.deepEqual(order,['A','B']);
 }
 // Real WeCom finalizer + media sender + route: no fabricated upload receipt.
 for(const mode of ['all-failed','partial','text-and-failure','silent']){
  const m=make('wecom-send-'+mode),sent=[];let uploads=0;
  const code=extract(wecom,'async function sendMediaBatch(ctx, mediaUrls) {','async function prepareWeComMessage(params) {');
  const route=evaluate(code,'routeAndDispatchMessage',{
   a100Tasks:m,CHANNEL_ID:'wecom',StreamExpiredError:class extends Error{},
   getExtendedMediaLocalRoots:async()=>[],uploadAndSendMedia:async()=>({ok:mode==='partial'&&++uploads===1}),buildMediaErrorSummary:()=> '文件发送失败 / File delivery failed',
   processTemplateCardsIfNeeded:async()=>null,sendWeComReply:async p=>sent.push(p.text),maskTemplateCardBlocks:x=>x,
   getWeComRuntime:()=>({channel:{session:{recordInboundSession:async()=>{}},reply:{dispatchReplyWithBufferedBlockDispatcher:async({dispatcherOptions:d})=>{
    if(mode==='silent')return;
    const payload={mediaUrls:mode==='partial'?['one','two']:['one'],...(mode==='text-and-failure'?{text:'answer'}:{})};
    await m.deliverReply(payload,'final',()=>d.deliver(payload,{kind:'final'}));
   }}}})
  });
  await m.run(ctx('send attachment'),{},()=>route({ctxPayload:{},route:{},config:{},account:{},runtime:quiet,state:{accumulatedText:'',streamId:'s'},frame:{body:{from:{userid:'peer'}}},wsClient:{},onCleanup(){}}));
  const row=m.snapshot().tasks[0];assert.equal(row.state,mode==='all-failed'?'failed':'completed',mode);
  if(mode==='all-failed'){assert.equal(row.deliveryFailed,true);assert.ok(sent.some(s=>s.includes('File delivery failed')));}
  if(mode==='silent')assert.deepEqual(sent,[]);
  else assert.equal(sent.length,mode==='text-and-failure'?2:1,'native intermediate and final messages are preserved');
 }
 // Feishu: failed single/mixed media must not become a successful empty list.
 {
  const resolve=evaluate(extract(feishu,'async function resolveFeishuMediaList(params) {','//#endregion'),'resolveFeishuMediaList',{
   parseMediaKeys:()=>({fileKey:'file'}),toMessageResourceType:()=> 'file',saveMessageResourceFeishu:async()=>{throw Error('network');},
   parsePostContent:()=>({imageKeys:['one','two'],mediaKeys:[]}),resolveSavedFeishuMedia:async()=>({path:'file'})
  });
  for(const messageType of ['file','audio','post'])await assert.rejects(resolve({messageType,content:'{}'}),/A100_INBOUND_MEDIA_UNAVAILABLE/);
  assert.equal((await resolve({messageType:'text'})).length,0);
  const success=evaluate(extract(feishu,'async function resolveFeishuMediaList(params) {','//#endregion'),'resolveFeishuMediaList',{
   parseMediaKeys:()=>({fileKey:'file'}),inferPlaceholder:()=>'<media:document>',toMessageResourceType:()=> 'file',saveMessageResourceFeishu:async()=>({}),
   parsePostContent:()=>({imageKeys:['one','two'],mediaKeys:[]}),resolveSavedFeishuMedia:async()=>({path:'file'})
  });
  assert.equal((await success({messageType:'post'})).length,2);
  assert.equal((await success({messageType:'file'})).length,1);
 }
 // WhatsApp failure state and language: terminate before native journal/dedupe
 // success and before the model sees a misleading media placeholder.
 {
  const enrichCode=extract(wa,'const enrichInboundMessage = async','const enqueueInboundMessage =');
  const enrich=evaluate(enrichCode,'enrichInboundMessage',{
   options:{},sock:{},unwrapMessage:x=>x,extractLocationData:()=>null,extractContactContext:()=>null,extractText:()=>'',extractMediaPlaceholder:()=>'<media:document>',describeReplyContext:()=>null,
   downloadInboundMedia:async()=>{throw Error('network');},logWhatsAppVerbose(){}
  });
  const result=await enrich({message:{documentMessage:{}}});assert.equal(result.a100MediaFailed,true);
  const quoted=evaluate(enrichCode,'enrichInboundMessage',{
   options:{},sock:{},unwrapMessage:x=>x,extractLocationData:()=>null,extractContactContext:()=>null,extractText:()=> 'text referring to a previous message',describeReplyContext:()=>({id:'quote'}),
   downloadInboundMedia:async()=>undefined,downloadQuotedInboundMedia:async()=>{throw Error('old attachment unavailable');},logWhatsAppVerbose(){}
  });
  const optional=await quoted({message:{conversation:'text'}});
  assert.equal(optional.a100MediaFailed,undefined);assert.equal(optional.body,'text referring to a previous message');
 }
 // The actual WhatsApp preparation wrapper keeps two different native batches
 // in receipt order. A later control remains independent from the download.
 {
  const m=make('wa-order'),slow=defer(),order=[],notices=[],executed=[];
  const file=fs.readdirSync(dist).find(n=>/^inbound-debounce-.*\.js$/.test(n));
  const debounceCode=fs.readFileSync(path.join(dist,file),'utf8').replace(/^import .*;\n/gm,'').replace(/^export \{.*$/gm,'');
  const factory=evaluate(debounceCode,'createInboundDebouncer',{a100Tasks:m});
  const debouncer=factory({debounceMs:10,buildKey:()=> 'peer',shouldDebounce:()=>true,
   onFlush:entries=>m.run(ctx(entries.map(e=>e.payload.body).join('\n'),'whatsapp'),{},()=>{
    assert.equal(m.preparationSignal(),undefined);executed.push(entries.map(e=>e.payload.body).join('\n'));
   })});
  const code=extract(wa,'const processDurableInboundMessage =','const replayPendingDurableInboundMessages =');
  const process=evaluate(code,'processDurableInboundMessage',{
   a100Tasks:m,options:{accountId:'a'},normalizeInboundMessage:async msg=>({id:msg.text,remoteJid:'peer',access:{}}),buildReadReceiptTarget:()=>null,shouldSkipStaleAppend:()=>false,
   createWhatsAppDurableInboundMessageId:({id})=>id,buildDurableInboundPayload:()=>({}),durableInboundJournal:{accept:async()=>({kind:'accepted'})},
   extractText:msg=>msg.text,enrichInboundMessage:async msg=>{if(msg.text==='A')await slow.promise;return {body:msg.text,...msg.failed?{a100MediaFailed:true}:{}};},
   claimRecentInboundMessageDelivery:async()=> 'claimed',recordAcceptedInboundActivity(){},enqueueInboundMessage:async(_msg,_inbound,enriched)=>{
    order.push(enriched.body);void debouncer.enqueue({payload:{body:enriched.body}});
   },
   sendTrackedMessage:async(_to,p)=>notices.push(p.text),completeUndeliverableDurableInbound:async()=>{},maybeMarkReadReceiptAfterCompletedDelivery:async()=>{},inboundLogger:quiet,inboundConsoleLog:quiet,formatError:String
  });
  const msg=text=>({text,message:{text},key:{remoteJid:'peer'}});
  const A=process(msg('A')),B=process(msg('B'));await turn();assert.deepEqual(order,[]);
  await process(msg('查看任务'));assert.deepEqual(order,['查看任务']);
  slow.resolve();await A;await B;assert.deepEqual(order,['查看任务','A','B']);
  for(const text of ['请读取附件','read attachment'])await process({...msg(text),failed:true});
  assert.equal(order.length,3);assert.match(notices[0],/任务未启动/);assert.match(notices[1],/No task was started/);
  await debouncer.flushKey('peer');
  assert.ok(executed.some(text=>text.includes('A')&&text.includes('B')),'delayed native debounce dispatch survives preparation completion');
 }
 // The real WeChat poll loop can receive a second batch/control while media is
 // preparing, but cannot persist its cursor ahead of the first batch's admission.
 {
  const m=make('wx-order'),slow=defer(),second=defer(),stopPoll=defer(),controller=new AbortController(),seen=[],saved=[];let polls=0;
  const source=fs.readFileSync(path.join(plugins,'openclaw-weixin/dist/src/monitor/monitor.js'),'utf8').replace(/^import .*;\n/gm,'').replace('export async function monitorWeixinProvider','async function monitorWeixinProvider');
  const monitor=evaluate(source,'monitorWeixinProvider',{
   a100Tasks:m,logger:{withAccount:()=>quiet},redactBody:x=>x,SESSION_EXPIRED_ERRCODE:-14,
   WeixinConfigManager:class{getCached(){return {};}async getForUser(){return {}; }},resumeSession(){},pauseSession(){},getRemainingPauseMs:()=>0,
   getSyncBufFilePath:()=>'',loadGetUpdatesBuf:()=>'',saveGetUpdatesBuf:(_p,cursor)=>saved.push(cursor),
   accountRecovery:()=>({healthy(){},begin(){},failure(){},managed(){},wait:async()=>{}}),
   getUpdates:async()=>{polls++;if(polls===1)return {ret:0,get_updates_buf:'one',msgs:[{message_id:'A',from_user_id:'peer'}]};if(polls===2)return {ret:0,get_updates_buf:'two',msgs:[{message_id:'status',from_user_id:'peer',item_list:[{text_item:{text:'查看任务'}}]}]};second.resolve();await stopPoll.promise;controller.abort();return {ret:0,msgs:[]};},
   processOneMessage:async full=>{if(full.message_id==='A')await slow.promise;seen.push(full.message_id);return m.run(ctx(full.message_id==='status'?'查看任务':'attachment','openclaw-weixin'),{},()=>{});}
  });
  const work=monitor({accountId:'a',channelRuntime:{},abortSignal:controller.signal});await second.promise;await turn();
  assert.deepEqual(seen,['status']);assert.deepEqual(saved,['one','two'],'both batches are durable before their cursors advance');
  slow.resolve();await turn();await turn();assert.deepEqual(seen,['status','A']);assert.deepEqual(saved,['one','two']);
  stopPoll.resolve();await work;
 }
 // Restarted monitors own their cursor. An old download that finishes later
 // cannot overwrite the new monitor's cursor; failed admission saves nothing.
 {
  const m=make('wx-cursor'),oldMedia=defer(),newReady=defer(),oldPoll=defer(),newPoll=defer(),saved=[];
  const oldController=new AbortController(),newController=new AbortController();
  const source=fs.readFileSync(path.join(plugins,'openclaw-weixin/dist/src/monitor/monitor.js'),'utf8').replace(/^import .*;\n/gm,'').replace('export async function monitorWeixinProvider','async function monitorWeixinProvider');
  const counts={old:0,new:0};
  const monitor=evaluate(source,'monitorWeixinProvider',{
   a100Tasks:m,logger:{withAccount:()=>quiet},redactBody:x=>x,SESSION_EXPIRED_ERRCODE:-14,
   WeixinConfigManager:class{getCached(){return {};}async getForUser(){return {}; }},resumeSession(){},pauseSession(){},getRemainingPauseMs:()=>0,
   getSyncBufFilePath:()=>'',loadGetUpdatesBuf:()=>'',saveGetUpdatesBuf:(_p,cursor)=>saved.push(cursor),
   accountRecovery:()=>({healthy(){},begin(){},failure(){},managed(){},wait:async()=>{}}),
   getUpdates:async({token})=>{
    if(++counts[token]===1)return {ret:0,get_updates_buf:token,msgs:[{message_id:token,from_user_id:token}]};
    if(token==='new'){newReady.resolve();await newPoll.promise;newController.abort();}
    else {await oldPoll.promise;oldController.abort();}
    return {ret:0,msgs:[]};
   },
   processOneMessage:async full=>{if(full.message_id==='old')await oldMedia.promise;return m.run(ctx(full.message_id,'openclaw-weixin',{SenderId:full.message_id}),{},()=>{});}
  });
  const old=monitor({accountId:'a',token:'old',channelRuntime:{},abortSignal:oldController.signal});await turn();
  const fresh=monitor({accountId:'a',token:'new',channelRuntime:{},abortSignal:newController.signal});await newReady.promise;await turn();
  assert.deepEqual(saved,['old','new']);oldMedia.resolve();await turn();await turn();assert.deepEqual(saved,['old','new']);
  newPoll.resolve();oldPoll.resolve();await Promise.all([old,fresh]);
 }
 {
  const m=make('wx-rejected'),controller=new AbortController(),saved=[];let polls=0;
  const source=fs.readFileSync(path.join(plugins,'openclaw-weixin/dist/src/monitor/monitor.js'),'utf8').replace(/^import .*;\n/gm,'').replace('export async function monitorWeixinProvider','async function monitorWeixinProvider');
  const monitor=evaluate(source,'monitorWeixinProvider',{
   a100Tasks:m,logger:{withAccount:()=>quiet},redactBody:x=>x,SESSION_EXPIRED_ERRCODE:-14,
   WeixinConfigManager:class{getCached(){return {};}async getForUser(){return {}; }},resumeSession(){},pauseSession(){},getRemainingPauseMs:()=>0,
   getSyncBufFilePath:()=>'',loadGetUpdatesBuf:()=>'',saveGetUpdatesBuf:(_p,cursor)=>saved.push(cursor),
   accountRecovery:()=>({healthy(){},begin(){},failure(){},managed(){},wait:async()=>{}}),
   getUpdates:async()=>{if(++polls===1)return {ret:0,get_updates_buf:'failed',msgs:[{message_id:'bad',from_user_id:'peer'}]};await turn();controller.abort();return {ret:0,get_updates_buf:'later',msgs:[]};},
   processOneMessage:async()=>{throw Error('preparation failed');}
  });
  await monitor({accountId:'a',channelRuntime:{},abortSignal:controller.signal});await turn();
  assert.deepEqual(saved,['failed','later'],'failed message is durable before cursor advances');
  const inbox=m.createReceiveInbox({accountId:'a'});assert.ok(inbox.pending()>=1,'unadmitted message survives for retry');
 }
 } finally {for(const m of managers)m.shutdown();}
}
