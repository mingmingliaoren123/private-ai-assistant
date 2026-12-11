import {copyLocales} from './test-support/copy-locales.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {Readable,addAbortSignal} from 'node:stream';
import {verifyWeixinConfigCache} from './test-support/weixin-config-cache.mjs';
import {verifyWeixinTaskDelivery} from './test-support/weixin-task-delivery.mjs';
import {verifyFeishuTaskIntake} from './test-support/feishu-task-intake.mjs';
import {verifyTaskMediaBoundaries} from './test-support/task-media-boundaries.mjs';
import {verifyBoundedMedia,verifyOtherChannelResults,verifyFeishuReplyDelivery} from './test-support/channel-task-delivery.mjs';
import {patchFeishuReplyDisplay} from './patch-feishu-reply-display.mjs';
import {verifyDashboardLanguage} from './test-support/dashboard-language.mjs';
import {verifyRecoveredToolWarnings} from './test-support/recovered-tool-warnings.mjs';
import {verifyNativeChannelIdentity} from './test-support/channel-identity.mjs';
const require=createRequire(import.meta.url);
const {createTaskManager}=require('./openclaw-runtime/channel-task-manager.cjs');
const root=path.resolve(import.meta.dirname,'..');
const runtime=path.join(root,'scripts/openclaw-runtime');
const defer=()=>{let resolve;return {promise:new Promise(r=>resolve=r),resolve};};
function moduleFile(dir,pattern,anchor){const list=fs.readdirSync(dir).filter(n=>pattern.test(n)).map(n=>path.join(dir,n)).filter(f=>fs.readFileSync(f,'utf8').includes(anchor));assert.equal(list.length,1,anchor);return list[0];}
const invoke=(file,from,to,deps,expression)=>{
 const source=fs.readFileSync(file,'utf8');const a=source.indexOf(from),b=source.indexOf(to,a+from.length);assert.ok(a>=0&&b>a,from);
 return vm.runInNewContext(source.slice(a,b)+'\n'+expression,{...deps,AbortSignal,AbortController,Map,Set,Promise,Error,Date,setTimeout,clearTimeout,console});
};
for(const arch of ['amd64','arm64'])test(`${arch}: exact pinned adapters patch clean runtime idempotently and preserve boundaries`,async t=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'a100-task-patch-'));t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
 const pkg=path.join(tmp,'openclaw'),plugins=path.join(tmp,'plugins');
 fs.mkdirSync(pkg,{recursive:true});fs.mkdirSync(path.join(pkg,'scripts'));fs.mkdirSync(plugins);
 const original=path.join(root,'.deps/openclaw/package-linux-'+arch);
 fs.copyFileSync(path.join(original,'package.json'),path.join(pkg,'package.json'));fs.cpSync(path.join(original,'dist'),path.join(pkg,'dist'),{recursive:true});
 copyLocales(path.join(pkg,'scripts'));
 for(const name of ['channel-receive-inbox.cjs','channel-task-manager.cjs','channel-task-web.cjs','channel-task-config.cjs','channel-task-recovery.cjs','channel-task-presentation.cjs','channel-task-preparation.cjs','agent-execution-policy.cjs','arm-execution-policy.cjs','arm-resource-notices.cjs','resource-choice-ui.js'])fs.copyFileSync(path.join(runtime,name),path.join(pkg,'scripts',name));
 for(const id of ['feishu','openclaw-weixin','whatsapp','wecom-openclaw-plugin']){
  const dest=path.join(plugins,id);fs.mkdirSync(dest);const src=path.join(root,'.deps/openclaw/channel-plugins/linux-'+arch,id);
  fs.copyFileSync(path.join(src,'package.json'),path.join(dest,'package.json'));fs.cpSync(path.join(src,'dist'),path.join(dest,'dist'),{recursive:true});
  fs.copyFileSync(path.join(src,'openclaw.plugin.json'),path.join(dest,'openclaw.plugin.json'));
 }
 execFileSync('bash',[path.join(root,'scripts/patch-openclaw-arm-subagent-policy.sh'),pkg]);
 execFileSync('bash',[path.join(root,'scripts/patch-openclaw-agent-execution-policy.sh'),pkg]);
 execFileSync('bash',[path.join(root,'scripts/patch-weixin-resource-choice.sh'),path.join(plugins,'openclaw-weixin')]);
 // Channel recovery prepares the exact insertion boundary used by the intake.
 execFileSync('python3',[path.join(root,'scripts/patch-channel-recovery.py'),'weixin',path.join(plugins,'openclaw-weixin')]);
 const feishuReplyFile=patchFeishuReplyDisplay(path.join(plugins,'feishu'));
 const replyDisplay=source=>source.slice(source.indexOf('function createFeishuReplyDispatcher(params) {'),source.indexOf('\n//#endregion',source.indexOf('function createFeishuReplyDispatcher(params) {')));
 const feishuReplyBeforeTasks=replyDisplay(fs.readFileSync(feishuReplyFile,'utf8'));
 const patch=path.join(root,'scripts/patch-openclaw-channel-tasks.mjs');execFileSync(process.execPath,[patch,pkg,plugins]);
 assert.equal(replyDisplay(fs.readFileSync(feishuReplyFile,'utf8')),feishuReplyBeforeTasks,'task patches preserve the reply display fix');
 const changed=[moduleFile(path.join(pkg,'dist'),/^dispatch-.*\.js$/,'A100_CHANNEL_TASK_DISPATCH'),moduleFile(path.join(pkg,'dist'),/^bot-.*\.js$/,'A100_CHANNEL_TASK_TELEGRAM'),path.join(plugins,'openclaw-weixin/dist/src/messaging/process-message.js'),moduleFile(path.join(plugins,'feishu/dist'),/^monitor.account-.*\.js$/,'A100_CHANNEL_TASK_FEISHU'),moduleFile(path.join(plugins,'whatsapp/dist'),/^monitor-.*\.js$/,'A100_CHANNEL_TASK_WHATSAPP'),path.join(plugins,'wecom-openclaw-plugin/dist/src/monitor.js')];
 const feishuClient=moduleFile(path.join(plugins,'feishu/dist'),/^client-.*\.js$/,'A100_TASK_FEISHU_INTAKE_ABORT');
 const feishuMedia=moduleFile(path.join(plugins,'feishu/dist'),/^send-.*\.js$/,'A100_TASK_FEISHU_MEDIA_ABORT');
 changed.push(moduleFile(path.join(pkg,'dist'),/^chat-.*\.js$/,'A100_WEB_TASK_ADMISSION'),moduleFile(path.join(pkg,'dist/control-ui/assets'),/^index-.*\.js$/,'A100_WEB_TASK_UI'));
 const recoveryFile=moduleFile(path.join(pkg,'dist'),/^main-session-restart-recovery-.*\.js$/,'A100_TASK_NATIVE_RECOVERY');
 const closeFile=path.join(pkg,'dist/server-close.runtime.js');
 const startupFile=moduleFile(path.join(pkg,'dist'),/^server-startup-post-attach-.*\.js$/,'async function startGatewayPostAttachRuntime(');
 const wxMonitor=path.join(plugins,'openclaw-weixin/dist/src/monitor/monitor.js');
 changed.push(recoveryFile,closeFile,startupFile,wxMonitor,feishuClient,feishuMedia);
 const embeddedFile=moduleFile(path.join(pkg,'dist'),/^embedded-agent-.*\.js$/,'A100_TASK_NATIVE_RUN_COMPLETION');
 const selectionFile=moduleFile(path.join(pkg,'dist'),/^selection-.*\.js$/,'A100_TASK_ACTUAL_ABORT_SETTLEMENT');
 const spawnFile=moduleFile(path.join(pkg,'dist'),/^openclaw-tools-.*\.js$/,'A100_TASK_PARENT_SPAWN_CANCELLATION');
 changed.push(embeddedFile,spawnFile,selectionFile,path.join(plugins,'openclaw-weixin/dist/src/api/api.js'),path.join(plugins,'openclaw-weixin/dist/src/cdn/pic-decrypt.js'),path.join(plugins,'openclaw-weixin/dist/src/media/media-download.js'),moduleFile(path.join(pkg,'dist'),/^reply-dispatcher.types-.*\.js$/,'function createReplyDispatcher('),moduleFile(path.join(pkg,'dist'),/^payloads-.*\.js$/,'A100_RECOVERED_TOOL_WARNING'));
 const once=changed.map(f=>fs.readFileSync(f,'utf8'));execFileSync(process.execPath,[patch,pkg,plugins]);assert.deepEqual(changed.map(f=>fs.readFileSync(f,'utf8')),once);
 await verifyNativeChannelIdentity({plugins,dist:path.join(pkg,'dist'),tmp});
 {
   const runner=moduleFile(path.join(pkg,'dist'),/^agent-runner\.runtime-.*\.js$/,'A100_TASK_NORMALIZED_SILENCE');
   const source=fs.readFileSync(runner,'utf8');
   const begin=source.indexOf('if (parsed.isSilent) {'),end=source.indexOf('\n\t\treturn mediaNormalizedPayload;',begin);
   assert.ok(begin>=0&&end>begin);
   for(const silent of [true,false]){
     const observed=[],payload={text:silent?'NO_REPLY':'answer'};
     vm.runInNewContext(source.slice(begin,end),{parsed:{isSilent:silent},mediaNormalizedPayload:payload,a100Tasks:{observeDelivery:r=>observed.push(r)}});
     assert.equal(observed.length,silent?1:0);
     if(silent){assert.equal(observed[0].a100IntentionalSilence,true);assert.equal(payload.text,undefined);}
     else assert.equal(payload.text,'answer');
   }
   execFileSync(process.execPath,[patch,pkg,plugins]);assert.equal(fs.readFileSync(runner,'utf8'),source);
 }
 {
 const controller=new AbortController(),existing=new AbortController(),requests=[];
 const testClient=invoke(feishuClient,'function createTimeoutHttpInstance(defaultTimeoutMs) {','/**\n* Create or get a cached Feishu client',{
  feishuClientSdk:{defaultHttpInstance:{get:(url,opts)=>requests.push({url,opts})}},a100Tasks:{preparationSignal:()=>controller.signal}
 },'createTimeoutHttpInstance(30000)');
 testClient.get('/test',{signal:existing.signal});assert.equal(requests[0].opts.timeout,30000);controller.abort();assert.equal(requests[0].opts.signal.aborted,true);
 const stream=new Readable({read(){}}),mediaAbort=new AbortController(),writerReady=defer();
 const save=invoke(feishuMedia,'async function a100SaveFeishuStream(', 'async function saveFeishuResponseMedia(params) {',{
  a100AddAbortSignal:addAbortSignal,a100Tasks:{preparationSignal:()=>mediaAbort.signal},saveMediaStream:async source=>{
   await writerReady.promise;
   for await(const chunk of source)assert.fail('aborted stream returned media');
  }
 },'a100SaveFeishuStream');
 const saving=save(stream,'audio/ogg',100,'voice'),rejected=assert.rejects(saving,{name:'AbortError'});
 mediaAbort.abort();await new Promise(setImmediate);assert.equal(stream.destroyed,true);writerReady.resolve();await rejected;
 const preAborted=new Readable({read(){}});await assert.rejects(save(preAborted,'audio/ogg',100,'voice'),{name:'AbortError'});assert.equal(preAborted.destroyed,true);
 const normalSignal=new AbortController(),normalStream=Readable.from(['voice']);let observed='';
 const saveNormally=invoke(feishuMedia,'async function a100SaveFeishuStream(', 'async function saveFeishuResponseMedia(params) {',{
  a100AddAbortSignal:addAbortSignal,a100Tasks:{preparationSignal:()=>normalSignal.signal},saveMediaStream:async source=>{
   for await(const chunk of source)observed+=chunk;
   return {id:'saved'};
  }
 },'a100SaveFeishuStream');
 const saved=await saveNormally(normalStream,'audio/ogg',100,'voice');assert.equal(saved.id,'saved');assert.equal(observed,'voice');
 }
 // Both fresh builds and a reused build directory must have no retired
 // auxiliary provider setup or unresolved import after the runtime is removed.
 assert.doesNotMatch(once[0],/createPreparationAdapters|channel-task-preparation-runtime/);
 const shim=path.join(pkg,'dist/plugin-sdk/a100-channel-tasks.js');
 assert.doesNotMatch(fs.readFileSync(shim,'utf8'),/createPreparationAdapters|channel-task-preparation-runtime/);
 const retired='import {createPreparationAdapters as a100PreparationAdapters} from "../scripts/channel-task-preparation-runtime.cjs";\nimport a100PreparationResources from "../scripts/arm-resource-notices.cjs";\na100Tasks.configure(a100PreparationAdapters({resources:a100PreparationResources}));\n';
 fs.writeFileSync(changed[0],retired+once[0].replace('// A100_TASK_LOCAL_NAMES\n',''));
 execFileSync(process.execPath,[patch,pkg,plugins]);
 const migrated=fs.readFileSync(changed[0],'utf8');
 assert.equal(migrated.replace('// A100_TASK_LOCAL_NAMES\n',''),once[0].replace('// A100_TASK_LOCAL_NAMES\n',''),'reused runtime drops only the obsolete naming setup');
 execFileSync(process.execPath,[patch,pkg,plugins]);
 assert.equal(fs.readFileSync(changed[0],'utf8'),migrated,'reused runtime migration is idempotent');
 // Exercise the pinned native promise tracker, abort timeout and the patched
 // pre-lock barrier together. Shorten only the native timeout for this test.
 {
  const manager=createTaskManager({file:path.join(tmp,'settlement-tasks.json'),setTimer:()=>({}),clearTimer:()=>{},log:()=>{}});
  t.after(()=>manager.shutdown());manager.configure({notify:async()=>({ok:true})});
  const source=fs.readFileSync(selectionFile,'utf8'),trackerStart=source.indexOf('const inFlightPromptSettlePromises ='),trackerEnd=source.indexOf('\n\t\t\tabortSessionForYield =',trackerStart);
  assert.ok(trackerStart>0&&trackerEnd>trackerStart);
  const makeTracker=vm.runInNewContext(`()=>{let abortActiveSessionForExternalSignal,buildAbortSettlePromise;${source.slice(trackerStart,trackerEnd)};return {trackPromptSettlePromise,abortActiveSession,buildAbortSettlePromise};}`,{a100Tasks:manager,Set,Promise,activeSession:{abort:()=>Promise.resolve()}});
  const warnings=[];
  const nativeWait=invoke(selectionFile,'async function waitForEmbeddedAbortSettle(params) {','/**\n* Identity helper',{
   EMBEDDED_ABORT_SETTLE_TIMEOUT_MS:5,log$2:{warn:text=>warnings.push(text)}
  },'waitForEmbeddedAbortSettle');
  const barrierStart=source.indexOf('await a100Tasks.settleAttempt();'),barrierEnd=source.indexOf('\n\t\t\t\tawait cleanupEmbeddedAttemptResources(',barrierStart);
  assert.ok(barrierStart>0&&barrierEnd>barrierStart);
  const writes=[],prompt=defer(),timedOut=defer();let lockAcquired=false;
  const lock={acquireForCleanup:async()=>{lockAcquired=true;return {};}};
  const cleanup=vm.runInNewContext(`async()=>{${source.slice(barrierStart,barrierEnd)}}`,{a100Tasks:manager,sessionLockController:lock,session:{}});
  const input=text=>({Provider:'openclaw-weixin',SessionKey:'agent:main:wx',AccountId:'default',SenderId:'user',To:'user',RawBody:text,CommandAuthorized:true,MessageSid:text});
  let first;
  await manager.ingress(()=>first=manager.run(input('first'),{},()=>manager.attempt({},async()=>{
   const native=makeTracker();native.trackPromptSettlePromise(prompt.promise.then(()=>writes.push('old-final-write')));
   await nativeWait({promise:native.buildAbortSettlePromise(),runId:'run',sessionId:'session'});
   timedOut.resolve();await cleanup();
   throw Object.assign(Error('aborted'),{name:'AbortError'});
  })));
  await timedOut.promise;await manager.run(input('停止任务'),{},()=>assert.fail());
  let next;await manager.ingress(()=>next=manager.run(input('next'),{},()=>writes.push('next-write')));
  await new Promise(setImmediate);
  assert.ok(warnings.some(w=>w.includes('timed out')),'pinned native wait timed out while the underlying prompt remained active');
  assert.equal(lockAcquired,false,'cleanup must not reacquire the session lock before the old prompt settles');
  assert.deepEqual(writes,[]);assert.equal(manager.snapshot().tasks[1].state,'queued');
  prompt.resolve();await first;await next;
  assert.equal(lockAcquired,true);assert.deepEqual(writes,['old-final-write','next-write']);
  assert.equal(manager.snapshot().tasks[0].state,'cancelled');
 }
 await verifyWeixinTaskDelivery({pkg,plugins,tmp});
 await verifyBoundedMedia({plugins});
 await verifyOtherChannelResults({pkg,plugins,tmp});
 await verifyFeishuReplyDelivery({pkg,plugins,tmp});
 await verifyRecoveredToolWarnings({pkg,plugins,tmp});
 await verifyFeishuTaskIntake({plugins,tmp});
 await verifyWeixinConfigCache({plugins});
 await verifyTaskMediaBoundaries({plugins,tmp,dist:path.join(pkg,'dist')});
 const embeddedSource=fs.readFileSync(embeddedFile,'utf8');
 const earlyStart=embeddedSource.indexOf('if (preflightRecovery?.handled) {'),earlyEnd=embeddedSource.indexOf('const requestedSelection =',earlyStart);
 const earlyBody=embeddedSource.slice(earlyStart,earlyEnd);
 const contextTrial=(handled)=>vm.runInNewContext(`(()=>{let a100EarlyRecoveryRetries=0;for(let i=0;i<handled.length;i++){const preflightRecovery=handled[i]?{handled:true,source:'mid-turn'}:null;${earlyBody}return {normal:true,attempts:i+1};}return {exhausted:true};})()`,{
  handled,MAX_OVERFLOW_COMPACTION_ATTEMPTS:3,a100Tasks:{contextFailureText:()=> '会话内容过长，历史记录保留。'},
  log$1:{warn(){},info(){}},provider:'test',modelId:'test',model:{id:'test'},started:Date.now(),
  setTerminalLifecycleMeta(){},resolveReplayInvalidForAttempt:()=>false,continueFromCurrentTranscript(){},
  sessionIdUsed:'s',activeSessionFile:'unchanged.jsonl',ctxInfo:{tokens:131072},usageAccumulator:{},lastRunPromptUsage:null,
  sessionLastAssistant:null,lastTurnTotal:0,buildErrorAgentMeta:x=>x,attempt:{},params:{},Date
 });
 const failed=contextTrial([true,true,true,true,true]);
 assert.equal(failed.meta.error.kind,'context_overflow');assert.equal(failed.meta.livenessState,'blocked');assert.match(failed.payloads[0].text,/历史记录保留/);
 assert.equal(contextTrial([true,true,true,false]).normal,true,'successful next prompt after recovery remains allowed');
 assert.match(fs.readFileSync(spawnFile,'utf8'),/spawnChild\(next=>a100OriginalSpawnSubagentDirect\(params,\{\.\.\.ctx,abortSignal:next.abortSignal\}\),ctx\)/);
 assert.ok(once[0].indexOf('a100Tasks.run(params.ctx')<once[0].indexOf('beginForegroundReplyFence(finalized)'));
 assert.ok(once[2].indexOf('directDmOutcome ===')<once[2].indexOf('a100Tasks.run(finalized'));
 assert.ok(once[2].indexOf('a100Tasks.run(finalized')<once[2].indexOf('await deps.channelRuntime.session.recordInboundSession'));
 assert.ok(once[2].indexOf('setContextToken(deps.accountId')<once[2].indexOf('a100Tasks.run(finalized'),'first-contact queue acknowledgements retain the current transport token');
 assert.ok(once[3].indexOf('a100Tasks.run(a100TaskContext')<once[3].indexOf('const { dispatcher, replyOptions',once[3].indexOf('a100Tasks.run(a100TaskContext')));
 assert.ok(once[5].indexOf('a100Tasks.run(ctxPayload')<once[5].indexOf('setReqIdForChat(chatId'));
 assert.ok(once[4].indexOf('a100Tasks.run(ctxPayload')<once[4].indexOf('const turnResult = await runChannelInboundEvent'));

 assert.match(once[0], /observeResult\(payload,'final'\)/);
 assert.match(once[0], /observeResult\(payload,info.kind === 'tool'/);
 assert.doesNotMatch(once[0], /observeResult\(payload\);/);
 const observed=[];
 const beforeDeliver=invoke(changed[0],'function buildReplyPayloadSendingBeforeDeliver(', 'function bindReplyPayloadRunState(',{
  a100Tasks:{observeResult:(payload,kind)=>observed.push({payload,kind})},
  finalizeInboundContext:x=>x,deriveInboundMessageHookContext:()=>({}),
  consumeReplyUsageState:()=>({}),toPluginMessageContext:()=>({}),
  runReplyPayloadSendingHook:async p=>p.payload,hasOutboundReplyContent:()=>true,
 },'buildReplyPayloadSendingBeforeDeliver')({Provider:'feishu'},{runId:'test'});
 for(const kind of ['tool','block','final']){
  const payload={text:kind,isError:true};assert.equal(await beforeDeliver(payload,{kind}),payload);
 }
 assert.deepEqual(observed.map(x=>x.kind),['tool','progress','final']);
 const chat=once[6];
 assert.ok(chat.indexOf('send blocked by session policy')<chat.indexOf('if (!a100Managed'));
 assert.ok(chat.indexOf('const originatingRoute =')<chat.indexOf('const taskCtx ='));
 assert.ok(chat.indexOf('if (!a100Managed')<chat.indexOf('const activeRunAbort = registerChatAbortController'));
 assert.match(chat,/await measureDiagnosticsTimelineSpan\("gateway.chat_send.dispatch_inbound"/);
 assert.match(chat,/AccountId:originatingRoute.accountId,MessageThreadId:originatingRoute.messageThreadId/);
 assert.match(chat,/message:taskInput.RawBody,attachments:taskInput.A100TaskAttachments/);
 assert.match(chat,/idempotencyKey:taskInput.A100TaskRunId\?\?params.idempotencyKey/);
 assert.match(chat,/runId:recoveryRunId\?\?clientRunId/);
 const audioInputStart=chat.indexOf('if(a100Managed){ctx.A100TaskNativePrepared=true;');
 const audioInputEnd=chat.indexOf('const isInternalTextSlashCommandTurn',audioInputStart);
 assert.ok(audioInputStart>=0&&audioInputEnd>audioInputStart);
 const preparedWeb={};
 vm.runInNewContext(chat.slice(audioInputStart,audioInputEnd),{a100Managed:true,ctx:preparedWeb,sessionKey:'test',mediaPathOffloadTypes:['audio/wav'],a100Tasks:{input:()=>({Transcript:'查询天气',MediaTranscribedIndexes:[1]})}});
 assert.equal(preparedWeb.A100TaskNativePrepared,true);assert.equal(preparedWeb.Transcript,'查询天气');assert.deepEqual(Array.from(preparedWeb.MediaTranscribedIndexes),[0],'native media index excludes inline images');
 // Use the pinned release's own abort ownership functions, not test copies.
 const nativeAbortAuth=invoke(changed[6],'function resolveChatAbortRequester(', 'function canRequesterAbortChatRunWithoutSessionMatch(',{
   normalizeOptionalText:value=>typeof value==='string'&&value.trim()?value.trim():undefined,ADMIN_SCOPE:'operator.admin'
 },'({resolveChatAbortRequester,canRequesterAbortChatRun})');
 const authorizeTask=invoke(changed[6],'function a100CanAbortTask(', 'const chatHandlers = {',nativeAbortAuth,'a100CanAbortTask');
 const authContext={chatAbortControllers:new Map()},task={messageId:'run'},owner={ownerDeviceId:'device-one'};
 const client=(device,admin=false)=>({connId:'new-connection',connect:{device:{id:device},scopes:admin?['operator.admin']:[]}});
 assert.equal(authorizeTask(authContext,client('device-one'),{task,owner}),true);
 assert.equal(authorizeTask(authContext,client('device-two'),{task,owner}),false);
 assert.equal(authorizeTask(authContext,client('device-two',true),{task,owner}),true);
 assert.equal(authorizeTask(authContext,client('device-two'),{task,owner:{}}),true,'channel runs follow native ownerless-run policy');
 authContext.chatAbortControllers.set('run',{ownerDeviceId:'device-one'});
 assert.equal(authorizeTask(authContext,client('device-two'),{task,owner:{}}),false,'active native ownership overrides an absent fallback owner');
 assert.match(chat,/if\(!a100NativeAbort&&isBrowserOperatorUiClient/);
 assert.match(chat,/afterAbort:\(\)=>chatHandlers\["chat.abort"\]/);
 assert.ok(chat.indexOf('const requester = resolveChatAbortRequester(client);',chat.indexOf('"chat.abort":'))<chat.indexOf('const id=await a100Tasks.abortWeb'));
 assert.match(chat,/if\(a100Tasks.isUserStop\(err\)\)return/);
 // All debounce-capable channels delegate command classification to this
 // actual shared detector; the other two dispatch individual messages.
 const detectorFile=moduleFile(path.join(pkg,'dist'),/^command-detection-.*\.js$/,'function isControlCommandMessage(');
 const detector=invoke(detectorFile,'function isControlCommandMessage(', '/**',{
   a100Tasks:{isInteraction:text=>Boolean(require('./openclaw-runtime/channel-task-manager.cjs').parseCommand(text))},
   hasControlCommand:()=>false,isAbortTrigger:()=>false,normalizeOptionalLowercaseString:x=>x,normalizeCommandBody:x=>x,stripInboundMetadata:x=>x
 },'isControlCommandMessage');
 for(const command of ['停下当前任务','查看任务','继续执行任务1'])assert.equal(detector(command,{}),true);
 for(const text of ['今天深圳天气','请解释停下当前任务','`停下当前任务`'])assert.equal(detector(text,{}),false);
 assert.match(once[3],/!channelRuntime.commands.isControlCommandMessage\(text, cfg\)/);
 assert.match(once[4],/!isControlCommandMessage\(normalized.payload.body, cfg\)/);
 assert.match(once[1],/shouldDebounceTextInbound/);
 const close=fs.readFileSync(closeFile,'utf8');
 assert.ok(close.indexOf('a100Tasks.beginShutdown()')<close.indexOf('await measureCloseStep("reply-drain"'));
 assert.ok(close.indexOf('a100Tasks.shutdown()')>close.indexOf('if (params.drainActiveSessionsForShutdown)'));
 assert.ok(close.indexOf('a100Tasks.shutdown()')<close.indexOf('shutdownStep(`channel/'));
 assert.doesNotMatch(close,/a100Tasks\.startup\(/,'closing must never reopen task intake');
 const lifecycle=createTaskManager({file:path.join(tmp,'lifecycle.json'),setTimer:()=>({}),clearTimer:()=>{},log:()=>{}});
 const lifecycleNotes=[];lifecycle.configure({notify:async p=>lifecycleNotes.push(p)});t.after(()=>lifecycle.shutdown());
 const boot=invoke(startupFile,'async function startGatewayPostAttachRuntime(', 'const testing = {',{
  a100Tasks:lifecycle,measureStartup:async(_trace,_name,fn)=>fn()
 },'startGatewayPostAttachRuntime');
 const start=closing=>boot({minimalTestGateway:true,pluginRegistry:{plugins:[]},isClosing:()=>closing,log:{warn(){}}},{logGatewayStartup:async()=>{}});
 const noop=()=>{};
 const closeFactory=invoke(closeFile,'function createGatewayCloseHandler(params) {','//#endregion',{
  a100Tasks:lifecycle,normalizeOptionalString:v=>v,measureGatewayRestartTrace:(_name,fn)=>fn(),
  shutdownLog:{info:noop,warn:noop},shutdownStep:async(_name,fn)=>{await fn();return true;},
  triggerGatewayLifecycleHookWithTimeout:async()=> 'completed',createInternalHookEvent:noop,GATEWAY_SHUTDOWN_HOOK_TIMEOUT_MS:5000,
  disposeRegisteredAgentHarnesses:noop,disposeRuntimeWithShutdownGrace:async p=>p.dispose(),
  disposeAllSessionMcpRuntimes:noop,disposeAllBundleLspRuntimesOnDemand:noop,MCP_RUNTIME_CLOSE_GRACE_MS:5000,LSP_RUNTIME_CLOSE_GRACE_MS:5000,
  closePluginStateSqliteStore:noop,stopGmailWatcherOnDemand:noop,recordGatewayRestartTrace:noop,collectGatewayProcessMemoryUsageMb:()=>[],clearInterval:noop,
  createTimeoutRace:invoke(closeFile,'function createTimeoutRace(', '/** Run one shutdown step',{},'createTimeoutRace'),
  WEBSOCKET_CLOSE_GRACE_MS:1000,WEBSOCKET_CLOSE_FORCE_CONTINUE_MS:250,HTTP_CLOSE_GRACE_MS:1000,HTTP_CLOSE_FORCE_WAIT_MS:5000,
  waitForHttpClose:async p=>{await p.closePromise;return true;}
 },'createGatewayCloseHandler');
 const closeNative=()=>closeFactory({channelIds:[],configReloader:{stop:noop},cron:{stop:noop},heartbeatRunner:{stop:noop},
  nodePresenceTimers:new Map(),clients:new Set(),broadcast:noop,chatRunState:{clear:noop},wss:{clients:new Set(),close:fn=>fn()},
  httpServer:{close:fn=>fn()}})({reason:'test in-process restart'});
 let message=0,runs=0;
 const input=provider=>({Provider:provider,SessionKey:'agent:main:'+provider+':test',AccountId:'default',SenderId:'peer',From:'peer',To:'peer',RawBody:'new task',MessageSid:String(++message),CommandAuthorized:true});
 await start(false);
 for(let cycle=0;cycle<3;cycle++){
  await closeNative();
  await lifecycle.run(input('feishu'),{},()=>assert.fail('shutdown admitted a task'));
  assert.match(lifecycleNotes.at(-1).content,/service is recovering/i);
  await start(true);
  await lifecycle.run(input('openclaw-weixin'),{},()=>assert.fail('closing startup reopened intake'));
  await start(false);
  for(const provider of ['feishu','openclaw-weixin','telegram','whatsapp','wecom'])await lifecycle.run(input(provider),{},()=>++runs);
  assert.equal(runs,(cycle+1)*5,'actual post-attach startup must accept tasks after every in-process restart');
 }
 // A real persistence fault must stay fail-closed even after the startup hook.
 const ledger=path.join(tmp,'lifecycle.json');fs.unlinkSync(ledger);fs.mkdirSync(ledger);
 await lifecycle.run(input('feishu'),{},()=>assert.fail('unpersisted task ran'));
 fs.rmdirSync(ledger);await start(false);
 await lifecycle.run(input('feishu'),{},()=>assert.fail('startup cleared persistence failure'));
 assert.equal(runs,15);
 const wxSource=fs.readFileSync(wxMonitor,'utf8');
 assert.match(wxSource,/receiveInbox.stage\(resp.msgs \?\? \[\]\)/);
 assert.ok(wxSource.indexOf('saveGetUpdatesBuf(syncFilePath,resp.get_updates_buf)')>wxSource.indexOf('receiveInbox.stage(resp.msgs'));
 const recoveryCalls=[],marked=[];
 const recover=invoke(recoveryFile,'async function recoverStore(params) {','async function resolveRestartRecoveryStorePaths',{
  a100Tasks:{ownsNativeRecovery:(key,entry)=>key==='owned'&&entry.sessionId==='original'},
  normalizeStringSet:v=>new Set(v??[]),listActiveEmbeddedRunSessionIds:()=>[],listActiveEmbeddedRunSessionKeys:()=>[],
  loadSessionStore:()=>({owned:{status:'running',abortedLastRun:true,sessionId:'original'},other:{status:'running',abortedLastRun:true,sessionId:'different'}}),
  shouldSkipMainRecovery:()=>false,isRoutableRecoveryStore:()=>true,hasCurrentProcessOwner:()=>false,
  markSessionFailed:async p=>marked.push(p.sessionKey),readSessionMessagesAsync:async()=>[{role:'user'}],resolveMainSessionResumeBlockReason:()=>null,
  resumeMainSession:async p=>{recoveryCalls.push(p.sessionKey);return true;},log:{warn(){}}
 },'recoverStore');
 const recovered=await recover({cfg:{},storePath:'unused',resumedSessionKeys:new Set()});
 assert.deepEqual(marked,['owned']);assert.deepEqual(recoveryCalls,['other']);assert.equal(recovered.recovered,1);assert.equal(recovered.skipped,1);
 const restorePath=path.join(tmp,'restore.json'),restoreOld=createTaskManager({file:restorePath,setTimer:()=>({}),clearTimer:()=>{},log:()=>{}});
 restoreOld.configure({notify:async()=>{}});const hold=defer();
 const c=text=>({Provider:'feishu',SessionKey:'agent:main:feishu:restore',AccountId:'default',SenderId:'sender',CommandAuthorized:true,RawBody:text,MessageSid:text});
 let first,second;await restoreOld.ingress(()=>first=restoreOld.run(c('running'),{},()=>hold.promise));
 await restoreOld.ingress(()=>second=restoreOld.run(c('original content'),{},()=>assert.fail('queued work ran')));
 restoreOld.shutdown();await first;await second;hold.resolve();await new Promise(setImmediate);
 const restoreNew=createTaskManager({file:restorePath,setTimer:()=>({}),clearTimer:()=>{},log:()=>{}});restoreNew.configure({notify:async()=>{}});t.after(()=>restoreNew.shutdown());
 let restoredInput;
 const dispatchRestored=invoke(changed[0],'async function dispatchInboundMessageWithBufferedDispatcher(params) {','async function a100TasksOriginal_dispatchInboundMessageWithBufferedDispatcher(params) {',{
  a100Tasks:restoreNew,a100TasksOriginal_dispatchInboundMessageWithBufferedDispatcher:async p=>{restoredInput=p.ctx.RawBody;return p.ctx.RawBody;}
 },'dispatchInboundMessageWithBufferedDispatcher');
 await restoreNew.run(c('查看任务'),{},()=>assert.fail());
 await dispatchRestored({ctx:c('恢复任务 1'),cfg:{},dispatcherOptions:{}});
 assert.equal(restoredInput,'original content');assert.equal(restoreNew.snapshot().tasks[1].state,'completed');
 const receiveFile=path.join(tmp,'wechat-receive.json'),receiveManager=createTaskManager({file:receiveFile,setTimer:()=>({}),clearTimer:()=>{},log:()=>{}});
 receiveManager.configure({notify:async()=>{}});t.after(()=>receiveManager.shutdown());
 const waiting=defer(),controller=new AbortController(),cursorWrites=[];let polls=0;
 const silent={info(){},error(){},warn(){},debug(){}};
 const monitor=vm.runInNewContext(wxSource.replace(/^import .*;\n/gm,'').replace('export async function monitorWeixinProvider','async function monitorWeixinProvider')+'\nmonitorWeixinProvider',{
  a100Tasks:receiveManager,logger:{withAccount:()=>silent},redactBody:x=>x,SESSION_EXPIRED_ERRCODE:-14,
  WeixinConfigManager:class{getCached(){return {};}async getForUser(){return {};}},resumeSession(){},pauseSession(){},getRemainingPauseMs:()=>0,
  getSyncBufFilePath:()=>'',loadGetUpdatesBuf:()=>'',saveGetUpdatesBuf:(_file,cursor)=>{cursorWrites.push(cursor);assert.ok(receiveManager.createReceiveInbox({accountId:'default'}).pending()>=0);},
  accountRecovery:()=>({healthy(){},begin(){},failure(){},managed(){},wait:async()=>{}}),
  getUpdates:async()=>{if(++polls===1)return {ret:0,get_updates_buf:'accepted-cursor',msgs:[{message_id:'A',from_user_id:'peer'},{message_id:'B',from_user_id:'peer'}]};await new Promise(setImmediate);controller.abort();return {ret:0,msgs:[]};},
  processOneMessage:full=>receiveManager.run({...c(full.message_id),Provider:'openclaw-weixin'}, {},()=>full.message_id==='A'?waiting.promise:1),
  AbortController,Date,Promise,Map,Set,console,setTimeout,clearTimeout
 });
 await monitor({accountId:'default',channelRuntime:{},abortSignal:controller.signal});
 assert.deepEqual(cursorWrites,['accepted-cursor']);assert.equal(receiveManager.snapshot().tasks[1].state,'queued');
 waiting.resolve();await new Promise(setImmediate);
 const sendQueued=invoke(changed[7],'async function a100SendQueued(e,p){','async function vy(e,t,n){',{
  qv:()=>{},a_:async(e,p)=>({runId:p.runId,status:'started'}),Yv:(e,id)=>e.removed=id,Iv:()=>true,
  f_:(e,text)=>e.posted=text,xs:()=>{},td:()=>{},wy:()=>[],Vm:String,Ev:(e,msg)=>e.error=msg
 },'a100SendQueued');
 const uiState={connected:true,client:{},chatRunId:'A',chatStream:'partial answer',chatSending:false,sessionKey:'main'};
 await sendQueued(uiState,{id:'queue-B',sendRunId:'B',text:'next request',sessionKey:'main',createdAt:1});

 const noteHelpers=invoke(changed[7],'function a100RestoreTaskNotes(e){','async function a100SendQueued(e,p){',{UL:(e,session)=>e.sessionKey===session},'({receive:a100ReceiveTaskNote,restore:a100RestoreTaskNotes})');
 const noteState={sessionKey:'one',chatMessages:[]};
 noteHelpers.receive(noteState,{sessionKey:'one',message:'Task #1 · running 1 min',tag:'progress-one'});
 noteHelpers.receive(noteState,{sessionKey:'other',message:'private task',tag:'other'});
 assert.equal(noteState.chatMessages.length,1);
 noteState.chatMessages=[];noteHelpers.restore(noteState);assert.equal(noteState.chatMessages.length,1);
 noteHelpers.restore(noteState);assert.equal(noteState.chatMessages.length,1);
 for(let i=0;i<60;i++)noteHelpers.receive(noteState,{sessionKey:'one',message:'progress '+i,tag:'p'+i});
 assert.equal(noteState.a100TaskNotices.length,50);
 assert.equal(noteState.chatMessages.filter(m=>m.a100TaskNote).length,50);
 const finishedState={sessionKey:'one',chatMessages:[{role:'user',content:'request'},{role:'assistant',content:'actual answer'}]};
 noteHelpers.receive(finishedState,{sessionKey:'one',agentId:'main',number:7,message:'Queued: B',tag:'queued:7'});
 noteHelpers.receive(finishedState,{sessionKey:'one',agentId:'main',number:8,message:'Other task',tag:'state:8'});
 noteHelpers.receive(finishedState,{sessionKey:'one',agentId:'main',number:7,message:'',tag:'state:7',remove:true});
 assert.equal(finishedState.chatMessages.some(m=>m.content==='Queued: B'),false);
 assert.equal(finishedState.chatMessages.some(m=>m.content==='actual answer'),true);
 assert.equal(finishedState.chatMessages.some(m=>m.content==='Other task'),true);
 noteHelpers.receive(finishedState,{sessionKey:'one',agentId:'main',number:7,message:'Late progress',tag:'state:7'});
 assert.equal(finishedState.chatMessages.some(m=>m.content==='Late progress'),false);
 finishedState.chatMessages=finishedState.chatMessages.filter(m=>!m.a100TaskNote);noteHelpers.restore(finishedState);
 assert.equal(finishedState.chatMessages.some(m=>m.content==='Late progress'),false);
 assert.equal(uiState.chatRunId,'A');assert.equal(uiState.chatStream,'partial answer');assert.equal(uiState.chatSending,false);assert.equal(uiState.removed,'queue-B');assert.equal(uiState.posted,'next request');
 assert.match(once[3],/processingClaimHeld: true/);assert.match(once[4],/finalizeInboundDelivery\(orderedEntries\)/);
 const notes=[],a=defer(),order=[];
 const manager=createTaskManager({file:path.join(tmp,'ledger.json'),setTimer:()=>({}),clearTimer:()=>{},log:()=>{}});t.after(()=>manager.shutdown());manager.configure({notify:async p=>notes.push(p)});
 const make=text=>({SessionKey:'agent:main:telegram:account:peer',Provider:'telegram',AccountId:'account',SenderId:'peer',From:'peer',To:'peer',MessageSid:text,RawBody:text,CommandAuthorized:true});
 // Execute the actual adapter wrapper with an authenticated context, while
 // replacing only native model work. This catches entry/fence ordering bugs.
 const telegram=invoke(changed[1],'const dispatchTelegramMessage = args => {','const a100OriginalDispatchTelegramMessage = async',{
  a100Tasks:manager,resolveDispatchTelegramContext:args=>({ctxPayload:args.context.ctxPayload??args.context}),a100OriginalDispatchTelegramMessage:async args=>{order.push(args.context.ctxPayload.RawBody);if(args.context.ctxPayload.RawBody==='A')await a.promise;return 'native-'+args.context.ctxPayload.RawBody;}
 },'dispatchTelegramMessage');
 let A,B;await manager.ingress(()=>A=telegram({context:make('A'),cfg:{}}));await manager.ingress(()=>B=telegram({context:make('B'),cfg:{}}));assert.deepEqual(order,['A']);assert.match(notes[0].content,/Queued: B/);
 await telegram({context:make('查看任务'),cfg:{}});assert.match(notes.at(-1).content,/当前任务/);a.resolve();assert.equal(await A,'native-A');assert.equal(await B,'native-B');
 // Actual pinned debounce runs the next same-key intake after durable admission,
 // retaining the first handler until its original completion.
 const debounceFile=moduleFile(path.join(pkg,'dist'),/^inbound-debounce-.*\.js$/,'function createInboundDebouncer(params) {');
 const debounceSource=fs.readFileSync(debounceFile,'utf8').replace(/^import .*;\n/gm,'').replace(/^export \{.*$/gm,'');
 const factory=vm.runInNewContext(debounceSource+'\ncreateInboundDebouncer',{a100Tasks:manager,Map,Set,Promise,Math,Number,setTimeout,clearTimeout});
 const stalled=defer(),seen=[];
 const debouncer=factory({debounceMs:0,buildKey:()=> 'peer',onFlush:async entries=>{const c=make(entries[0]);c.MessageSid+='-debounce';await manager.run(c,{},async()=>{seen.push(entries[0]);if(entries[0]==='first')await stalled.promise;});}});
 await debouncer.enqueue('first');await debouncer.enqueue('second');assert.deepEqual(seen,['first']);stalled.resolve();await new Promise(setImmediate);assert.deepEqual(seen,['first','second']);
 // The release locale layer is applied last, for either CPU architecture.
 execFileSync('bash',[path.join(root,'scripts/patch-openclaw-no-update.sh'),pkg]);
 execFileSync('bash',[path.join(root,'scripts/patch-openclaw-resource-notices.sh'),pkg]);
 const frenchPatch=path.join(root,'scripts/patch-openclaw-french.mjs');
 execFileSync(process.execPath,[frenchPatch,pkg]);
 const localized=changed.map(file=>fs.readFileSync(file,'utf8'));
 const assetDir=path.join(pkg,'dist/control-ui/assets'),entryHTML=path.join(pkg,'dist/control-ui/index.html');
 const localeAssets=[entryHTML,...fs.readdirSync(assetDir).filter(name=>name.endsWith('.js')).map(name=>path.join(assetDir,name))];
 const localeAssetContents=localeAssets.map(file=>fs.readFileSync(file,'utf8'));
 const entryVersion=/\?a100-ui=([a-f0-9]+)/.exec(localeAssetContents[0])?.[1];
 assert.ok(entryVersion);
 for(const source of localeAssetContents.slice(1)){
   for(const match of source.matchAll(/["'`](\.\/[^"'`\s]+\.js(?:\?[^"'`\s]+)?)["'`]/g))assert.ok(match[1].endsWith('?a100-ui='+entryVersion),match[1]);
 }
 execFileSync(process.execPath,[frenchPatch,pkg]);
 assert.deepEqual(changed.map(file=>fs.readFileSync(file,'utf8')),localized);
 assert.deepEqual(localeAssets.map(file=>fs.readFileSync(file,'utf8')),localeAssetContents,'locale scripts and cache versions are idempotent');
 const localeUI=moduleFile(path.join(pkg,'dist/control-ui/assets'),/^index-.*\.js$/,'A100_DASHBOARD_ENTRY_LOCALE');
 const entryLocation={search:''},localeWrites=[];
 const applyEntryLocale=invoke(localeUI,'function a100ApplyDashboardEntryLocale(', 'function WF(',{
   URLSearchParams,window:{location:entryLocation},
   zF:(host,settings)=>{host.settings=settings;},g:{setLocale:locale=>localeWrites.push(locale)},
 },'a100ApplyDashboardEntryLocale');
 for(const previous of ['en','zh-CN','fr'])for(const [language,locale]of [['en','en'],['zh','zh-CN'],['fr','fr']]){
   const host={settings:{locale:previous,sessionKey:'existing',token:'private-token',theme:'dark'}};
   entryLocation.search='?session=existing&lang='+language;applyEntryLocale(host);
   assert.equal(host.settings.locale,locale);assert.equal(localeWrites.at(-1),locale);
   assert.equal(host.settings.sessionKey,'existing');assert.equal(host.settings.token,'private-token');assert.equal(host.settings.theme,'dark');
 }
 for(const search of ['', '?lang=unknown', '?lang=__proto__']){
   const host={settings:{locale:'fr'}};const settings=host.settings,count=localeWrites.length;
   entryLocation.search=search;applyEntryLocale(host);assert.equal(host.settings,settings);assert.equal(localeWrites.length,count);
 }
 await verifyDashboardLanguage(path.join(pkg,'dist/control-ui'));
 const nativeFailureFile=moduleFile(path.join(pkg,'dist'),/^reply-usage-state-.*\.js$/,'A100_FRENCH_NATIVE_FAILURES');
 const nativeFailureSource=fs.readFileSync(nativeFailureFile,'utf8');
 execFileSync(process.execPath,[frenchPatch,pkg]);
 assert.equal(fs.readFileSync(nativeFailureFile,'utf8'),nativeFailureSource,'failure localization is idempotent');
 const nativeHelpers=invoke(nativeFailureFile,'function a100FrenchFailurePayload(', 'async function a100OriginalRunAgentTurnWithFallback(',{
   a100FailureLocale:require('./openclaw-runtime/a100-i18n.cjs'),
   a100OriginalRunAgentTurnWithFallback:async params=>params.result,
 },'({a100FrenchFailurePayload,runAgentTurnWithFallback})');
 const generic='⚠️ Something went wrong while processing your request. Please try again, or use /new to start a fresh session.';
 for(const lang of ['fr','zh','en']){
   const metadata=Symbol('native-metadata'),payload={text:generic,isError:true,[metadata]:true};
   const result={kind:'final',payload};
   assert.equal(await nativeHelpers.runAgentTurnWithFallback({sessionCtx:{A100TaskLanguage:lang},result}),result);
   assert.equal(result.payload,payload);assert.equal(payload[metadata],true);assert.equal(payload.isError,true);
   if(lang==='fr')assert.match(payload.text,/Une erreur/);else assert.equal(payload.text,generic);
   const normal={text:generic},silence={isError:true,text:'NO_REPLY'};
   const success={kind:'success',runResult:{payloads:[normal,silence,{text:generic,isError:true}]}};
   await nativeHelpers.runAgentTurnWithFallback({sessionCtx:{A100TaskLanguage:lang},result:success});
   assert.equal(normal.text,generic,'ordinary model replies are untouched even if they quote error text');
   assert.equal(silence.text,'NO_REPLY');
   assert.equal(success.runResult.payloads[2].text===generic,lang!=='fr');
 }
 const heartbeat={kind:'final',payload:{text:generic,isError:true}};
 await nativeHelpers.runAgentTurnWithFallback({sessionCtx:{A100TaskLanguage:'fr'},isHeartbeat:true,result:heartbeat});
 assert.equal(heartbeat.payload.text,generic,'native heartbeat failure identification remains unchanged');
 assert.match(localized[6],/A100TaskLanguage:client\?\.connect\?\.locale/);
 assert.match(localized[6],/ctx.A100TaskLanguage=prepared.A100TaskLanguage/);
 assert.match(localized[7],/locale:document.querySelector\("openclaw-app"\)\?\.settings\?\.locale\|\|navigator.language/);
 assert.ok(fs.existsSync(path.join(pkg,'dist/control-ui/assets/fr-CppcGv3s.js')));
 const html=fs.readFileSync(path.join(pkg,'dist/control-ui/index.html'),'utf8');
 assert.ok(html.indexOf('./a100-i18n.js?v=')<html.indexOf('./resource-choice-ui.js?v='));
 const localizedWeb={};
 const frStart=localized[6].indexOf('if(a100Managed){ctx.A100TaskNativePrepared=true;');
 vm.runInNewContext(localized[6].slice(frStart,localized[6].indexOf('const isInternalTextSlashCommandTurn',frStart)),{a100Managed:true,ctx:localizedWeb,sessionKey:'test',mediaPathOffloadTypes:[],a100Tasks:{input:()=>({A100TaskLanguage:'fr'})}});
 assert.equal(localizedWeb.A100TaskLanguage,'fr');
 assert.ok(localized[7].includes('function WF(e){a100ApplyDashboardEntryLocale(e);if(UF'),'native language is selected before connection');
 const entry={settings:{locale:'en'}},selected=[];
 invoke(localeUI,'function a100ApplyDashboardEntryLocale(', 'function WF(',{
   window:{location:{search:'?lang=fr'}},URLSearchParams,g:{setLocale:value=>selected.push(value)},zF:(host,settings)=>{host.settings=settings;},
 },'a100ApplyDashboardEntryLocale')(entry);
 assert.equal(entry.settings.locale,'fr');assert.deepEqual(selected,['fr']);
 const localizedPolicy=fs.readFileSync(selectionFile,'utf8');
 const messageStart=localizedPolicy.indexOf('function a100UpgradeBlockMessageForPrompt(prompt) {');
 const messageEnd=localizedPolicy.indexOf('function a100BlocksChatRuntimeUpgrade(prompt) {',messageStart);
 const translatePolicy=vm.runInNewContext(localizedPolicy.slice(messageStart,messageEnd)+'\na100UpgradeBlockMessageForPrompt;',{
   a100Locale:require('./openclaw-runtime/a100-i18n.cjs'),params:{A100TaskLanguage:'fr'},
   a100UpgradeBlockMessageEnglish:'A100/OpenClaw upgrades cannot be performed through chat or channels. Import a signed offline upgrade package and confirm it in AI Assistant system settings.'});
 assert.match(translatePolicy('update OpenClaw'),/mises à niveau/);

});
test('deployed WeChat polling accepts B while A runs and busy remains true until completion',async t=>{
 const source=fs.readFileSync(path.join(root,'release/sta100-dev-amd64/preinstalled-channel-plugins/openclaw-weixin/dist/src/monitor/monitor.js'),'utf8');
 // Run after deployment: fail if an older serial adapter remains installed.
 assert.match(source,/a100ActiveMessages/);
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'a100-wechat-intake-'));t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
 const manager=createTaskManager({file:path.join(tmp,'ledger.json'),setTimer:()=>({}),clearTimer:()=>{},log:()=>{}});t.after(()=>manager.shutdown());manager.configure({notify:async()=>{}});
 const controller=new AbortController(),a=defer(),order=[],statuses=[];let polls=0;
 const silent={info(){},error(){},warn(){},debug(){}};
 const clean=source.replace(/^import .*;\n/gm,'').replace('export async function monitorWeixinProvider','async function monitorWeixinProvider');
 const monitor=vm.runInNewContext(clean+'\nmonitorWeixinProvider',{
  a100Tasks:manager,logger:{withAccount:()=>silent},redactBody:x=>x,SESSION_EXPIRED_ERRCODE:-14,
  WeixinConfigManager:class{getCached(){return {};}async getForUser(){return {}; }},resumeSession(){},pauseSession(){},getRemainingPauseMs:()=>0,
  getSyncBufFilePath:()=>'',loadGetUpdatesBuf:()=>'',saveGetUpdatesBuf(){},
  accountRecovery:()=>({healthy(){},begin(){},failure(){},managed(){},wait:async()=>{}}),
  getUpdates:async()=>{polls++;if(polls===1)return {ret:0,msgs:[{from_user_id:'peer',message_id:'A'},{from_user_id:'peer',message_id:'B'}]};
   // Preparation is asynchronous and abort-aware. Let both messages reach
   // durable admission before ending the poll loop; aborting here immediately
   // instead tests pre-admission cancellation, not continued polling.
   for(let attempt=0;attempt<50&&manager.snapshot().tasks.length<2;attempt++)await new Promise(setImmediate);
   controller.abort();return {ret:0,msgs:[]};},
  processOneMessage:async full=>{const ctx={SessionKey:'agent:main:weixin:test',Provider:'openclaw-weixin',AccountId:'account',SenderId:'peer',From:'peer',To:'peer',MessageSid:full.message_id,RawBody:full.message_id,CommandAuthorized:true};return manager.run(ctx,{},async()=>{order.push(full.message_id);if(full.message_id==='A')await a.promise;});},
  AbortController,Date,Promise,Map,Set,console,setTimeout,clearTimeout
 });
 await monitor({accountId:'account',channelRuntime:{},abortSignal:controller.signal,setStatus:s=>statuses.push(s)});
 assert.equal(polls,2);assert.deepEqual(order,['A']);assert.equal(statuses.filter(s=>'busy'in s).at(-1).busy,true);
 a.resolve();await new Promise(setImmediate);assert.deepEqual(order,['A','B']);assert.equal(statuses.filter(s=>'busy'in s).at(-1).busy,false);
});
