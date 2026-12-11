import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

const {createTaskManager}=createRequire(import.meta.url)('../openclaw-runtime/channel-task-manager.cjs');
const turn=()=>new Promise(setImmediate);
const defer=()=>{let resolve;return {promise:new Promise(r=>resolve=r),resolve};};
const quiet={log(){},error(){}};
function section(source,start,end){
 const a=source.indexOf(start),b=source.indexOf(end,a+start.length);
 assert.ok(a>=0&&b>a,start);return source.slice(a,b);
}
function evaluate(source,expression,deps={}){
 return vm.runInNewContext(source+'\n'+expression,{console,Promise,Map,Set,Error,Date,AbortController,AbortSignal,setTimeout,clearTimeout,...deps});
}
function findFile(dir,pattern,anchor){
 const files=fs.readdirSync(dir).filter(n=>pattern.test(n)).map(n=>path.join(dir,n)).filter(f=>fs.readFileSync(f,'utf8').includes(anchor));
 assert.equal(files.length,1,anchor);return files[0];
}

// Do not manufacture Provider in these fixtures: use the pinned plugin's
// constant/context builder, so a package ID cannot masquerade as a channel ID.
export async function verifyNativeChannelIdentity({plugins,dist,tmp}){
 const wecomDir=path.join(plugins,'wecom-openclaw-plugin');
 const constants=fs.readFileSync(path.join(wecomDir,'dist/src/const.js'),'utf8');
 const channelId=evaluate(constants.replaceAll('export ',''),'CHANNEL_ID');
 const manifest=JSON.parse(fs.readFileSync(path.join(wecomDir,'openclaw.plugin.json'),'utf8'));
 assert.equal(channelId,'wecom');assert.ok(manifest.channels.includes(channelId));assert.notEqual(manifest.id,channelId);
 const wecom=fs.readFileSync(path.join(wecomDir,'dist/src/monitor.js'),'utf8');
 const construct=section(wecom,'function buildMessageContext(', '/**\n * 发送');
 const nativeProcess=section(wecom,'async function processWeComMessageNow(', '// ============================================================================\n// 创建 SDK Logger');
 const listener=section(wecom,'        wsClient.on("message", async (frame) => {','\n        // 监听所有事件回调');
 for(const locale of ['zh','en','fr']){
  const notes=[],writes=[],routes=[],handlers={},errors=[],block=defer(),other=defer();let seq=0,activeSignal;
  const m=createTaskManager({file:path.join(tmp,`native-wecom-${locale}.json`),setTimer:()=>({}),clearTimer(){},log(){}});
  const cfg={channels:{wecom:{enabled:true,accounts:{default:{enabled:true}}}}};
  const core={channel:{routing:{resolveAgentRoute:({accountId,peer})=>({agentId:'main',accountId,sessionKey:'agent:main:wecom:'+peer.id.toLowerCase()})},
   session:{resolveStorePath:()=>'/state/main/sessions.json'},
   reply:{finalizeInboundContext:ctx=>({...ctx,A100TaskLanguage:locale})}}};
  const build=evaluate(construct,'buildMessageContext',{CHANNEL_ID:channelId,getWeComRuntime:()=>core,
   processDynamicRouting:()=>({routeModified:false}),MEDIA_IMAGE_PLACEHOLDER:'<media:image>',MEDIA_DOCUMENT_PLACEHOLDER:'<media:document>'});
  m.configure({notify:async p=>{notes.push(p);assert.equal(p.channel,'wecom');assert.ok(p.to.startsWith('wecom:'));return true;}});
  const process=evaluate(nativeProcess,'processWeComMessageNow',{a100Tasks:m,buildMessageContext:build,
   setReqIdForChat:(_chat,req)=>writes.push('req:'+req),generateReqId:()=>String(++seq),setMessageState(){},deleteMessageState(){},setSessionChatInfo(){},
   routeAndDispatchMessage:async p=>{
    routes.push(p);writes.push(p.text??p.ctxPayload.RawBody);
    if(p.ctxPayload.RawBody==='first')return m.attempt({sessionId:'first'},async args=>{activeSignal=args.abortSignal;await block.promise;});
    if(p.ctxPayload.RawBody==='other chat')return other.promise;
   }});
  evaluate(listener,'void 0',{a100Tasks:m,wsClient:{on:(name,fn)=>handlers[name]=fn},account:{accountId:'default'},config:cfg,
   runtime:{log(){},error:message=>errors.push(message)},abortSignal:new AbortController().signal,
   prepareWeComMessage:async({frame,account,config,runtime,wsClient})=>({frame,account,config,runtime,wsClient,text:frame.body.text.content,
    mediaList:[],messageId:frame.body.msgid,chatId:frame.body.chatid||frame.body.from.userid,reqId:frame.headers.req_id}),processWeComMessageNow:process});
  const send=async(text,peer='MixedCasePeer')=>{
   await handlers.message({headers:{req_id:'request-'+(++seq)},body:{msgid:'message-'+seq,msgtype:'text',chattype:'single',from:{userid:peer},text:{content:text}}});
   // Intake returns at admission. Let status delivery finish before emulating
   // a user choosing a number from the received list.
   await turn();
  };
  try{
   await send('first');await send('second');await send('third');await send('fourth');
   assert.deepEqual(errors,[]);
   assert.deepEqual(m.snapshot().tasks.map(t=>t.state),['running','queued','queued','queued']);
   assert.deepEqual(routes.map(p=>p.ctxPayload.RawBody),['first'],'only the running task reaches session writes/dispatch');
   assert.equal(writes.filter(s=>s.startsWith('req:')).length,1,'queued messages cannot replace the active reply request ID');
   assert.equal(notes.length,3);assert.ok(notes.every(p=>p.to==='wecom:MixedCasePeer'),'original case is retained for outbound replies');
   assert.match(notes[0].content,locale==='zh'?/已排队/:locale==='fr'?/En attente/:/Queued/);
   const list=locale==='zh'?'查看任务':'tasks';
   await send(list);assert.match(notes.at(-1).content,/1\. second/);assert.match(notes.at(-1).content,/2\. third/);
   await send('prioritize task 2');await send(list);assert.match(notes.at(-1).content,/1\. third/);assert.match(notes.at(-1).content,/2\. second/);
   await send('cancel task 3');assert.equal(m.snapshot().tasks[3].state,'cancelled');
   await send('other chat','AnotherPeer');assert.ok(routes.some(p=>p.ctxPayload.RawBody==='other chat'),'different conversations remain independent');
   await send('stop current task');assert.equal(activeSignal.aborted,true);
   assert.deepEqual(routes.filter(p=>p.ctxPayload.SenderId==='MixedCasePeer').map(p=>p.ctxPayload.RawBody),['first'],'stop waits for real cleanup');
   block.resolve();other.resolve();for(let i=0;i<12;i++)await turn();
   assert.deepEqual(routes.filter(p=>p.ctxPayload.SenderId==='MixedCasePeer').map(p=>p.ctxPayload.RawBody),['first','third','second']);
   assert.equal(m.snapshot().tasks[0].state,'cancelled');
   assert.equal(m.snapshot().tasks[1].state,'completed');assert.equal(m.snapshot().tasks[2].state,'completed');
   assert.deepEqual(errors,[]);
   assert.equal(notes.some(p=>p.channel===manifest.id),false);
  }finally{block.resolve();other.resolve();m.shutdown();}
 }

 // WhatsApp and Telegram share this native context projector. Exercise the
 // real projection with each adapter's pinned channel literal.
 const kernel=fs.readFileSync(findFile(dist,/^kernel-.*\.js$/,'function buildChannelInboundEventContext(params) {'),'utf8');
 const project=evaluate(section(kernel,'function buildChannelInboundEventContext(params) {','//#endregion'),'buildChannelInboundEventContext',{
  resolveChannelCommandContext:()=>undefined,resolveAccessFactsCommandAuthorized:a=>a?.commands?.authorized,
  finalizeChannelInboundContext:p=>({context:p.context}),isPromiseLike:v=>Boolean(v?.then)});
 const waDir=path.join(plugins,'whatsapp/dist');
 const wa=fs.readFileSync(findFile(waDir,/^monitor-.*\.js$/,'async function buildWhatsAppInboundContext(params) {'),'utf8');
 const buildWa=evaluate(section(wa,'async function buildWhatsAppInboundContext(params) {','function normalizeCommandTurnFromContext('),'buildWhatsAppInboundContext',{
  buildChannelInboundEventContext:project,finalizeInboundContext:x=>x,toInboundMediaFacts:x=>x,formatGroupMembers:()=>undefined});
 const telegram=fs.readFileSync(findFile(dist,/^bot-.*\.js$/,'function getTelegramSequentialKey(ctx)'),'utf8');
 const tgContext=section(telegram,'\tconst ctxPayload = await sessionRuntime.buildChannelInboundEventContext({','\n\tif (inboundEventKind === "room_event"');
 const buildTg=text=>evaluate('(async()=>{'+tgContext+';return ctxPayload;})()','',{
  sessionRuntime:{buildChannelInboundEventContext:project},route:{agentId:'main',accountId:'default',sessionKey:'agent:main:telegram:peer'},
  options:undefined,msg:{message_id:text,date:1,chat:{}},telegramFrom:'telegram:peer',telegramTo:'telegram:peer',senderId:'peer',senderName:'Peer',senderUsername:'',
  conversationKind:'direct',chatId:'peer',conversationLabel:'peer',threadSpec:{},replyHead:undefined,visibleReplyTarget:undefined,
  inboundEventKind:'user_request',combinedBody:text,rawBody:text,bodyText:text,commandBody:text,inboundHistory:undefined,commandAuthorized:true,commandSource:undefined,
  currentMediaFacts:[],visibleForwardOrigin:undefined,replyMediaFacts:[],isGroup:false,groupConfig:undefined,groupSystemPrompt:undefined,promptContext:[],contextVisibilityMode:undefined,
  primaryCtx:{me:{}},visibleReplyChain:[],effectiveWasMentioned:false,allMedia:[],locationContext:undefined,isForum:false,topicName:undefined
 });
 for(const [channel,build] of [['whatsapp',text=>buildWa({combinedBody:text,route:{agentId:'main',accountId:'default',sessionKey:'agent:main:whatsapp:peer'},
   msg:{chatType:'direct',payload:{body:text},event:{id:text},from:'peer',platform:{recipientJid:'peer'}},sender:{id:'peer'},commandAuthorized:true})],['telegram',buildTg]]){
  const notes=[],order=[],held=defer();
  const m=createTaskManager({file:path.join(tmp,'native-identity-'+channel+'.json'),setTimer:()=>({}),clearTimer(){},log(){}});
  m.configure({notify:async p=>{notes.push(p);return true;}});
  try{
   const a=await build('first'),b=await build('second'),q=await build('tasks');
   for(const c of [a,b,q]){assert.equal(c.Provider,channel);assert.equal(c.OriginatingChannel,channel);assert.equal(m.isManaged(c),true);}
   let A,B;await m.ingress(()=>A=m.run(a,{},async()=>{order.push('first');await held.promise;}));
   await m.ingress(()=>B=m.run(b,{},()=>order.push('second')));
   await m.run(q,{},()=>assert.fail('task query reached the model'));
   assert.deepEqual(order,['first']);assert.deepEqual(m.snapshot().tasks.map(t=>t.state),['running','queued']);
   assert.ok(notes.some(n=>n.content.includes('second')));assert.ok(notes.every(n=>n.channel===channel));
   held.resolve();await A;await B;assert.deepEqual(order,['first','second']);
  }finally{held.resolve();m.shutdown();}
 }
}
