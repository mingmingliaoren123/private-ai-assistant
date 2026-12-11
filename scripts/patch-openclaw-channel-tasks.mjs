import {patchWebTasks} from "./patch-openclaw-web-tasks.mjs";
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
const root=path.resolve(process.argv[2]??''), plugins=process.argv[3]&&path.resolve(process.argv[3]);
if(JSON.parse(fs.readFileSync(path.join(root,'package.json'))).version!=='2026.6.8')throw Error('Unsupported OpenClaw channel task version');
const edits=new Map();
const read=file=>edits.get(file)??fs.readFileSync(file,'utf8');
function unique(dir,pattern,anchor){const files=fs.readdirSync(dir).filter(n=>pattern.test(n)).map(n=>path.join(dir,n)).filter(f=>read(f).includes(anchor));if(files.length!==1)throw Error('Unexpected channel task anchor: '+anchor);return files[0];}
function change(file,marker,fn,header=''){let source=read(file);if(source.includes(marker))return;source=fn(source);edits.set(file,header+'// '+marker+'\n'+source);}
function replace(source,before,after){if(source.split(before).length!==2)throw Error('Ambiguous channel task insertion: '+before.slice(0,160));return source.replace(before,after);}
const dist=path.join(root,'dist');
const header='import a100Tasks from "../scripts/channel-task-manager.cjs";\n';
const retiredPreparationHeader='import {createPreparationAdapters as a100PreparationAdapters} from "../scripts/channel-task-preparation-runtime.cjs";\nimport a100PreparationResources from "../scripts/arm-resource-notices.cjs";\na100Tasks.configure(a100PreparationAdapters({resources:a100PreparationResources}));\n';
const delivery=unique(dist,/^task-registry-delivery-runtime-.*\.js$/,'export { sendMessage }');
const runs=unique(dist,/^runs-.*\.js$/,'function abortEmbeddedAgentRun(');
const dispatch=unique(dist,/^dispatch-.*\.js$/,'async function dispatchReplyFromConfig(params) {');
// Remove the retired auxiliary model/audio setup from already patched runtimes.
change(dispatch,'A100_TASK_LOCAL_NAMES',s=>s.replace(retiredPreparationHeader,''));
const sessions=unique(dist,/^session-utils-.*\.js$/,'function loadSessionEntry(');
const registry=unique(dist,/^subagent-registry-.*\.js$/,'function registerSubagentRun(');
const configure=`import {canNotifyChannel as a100CanNotifyChannel} from "../scripts/channel-task-config.cjs";\n a100Tasks.configure({executionScope:async(ctx)=>{const {createTaskConfigAdapter}=await import("../scripts/channel-task-config.cjs");const {u:loadSession}=await import("./${path.basename(sessions)}");return createTaskConfigAdapter({loadSession}).executionScope(ctx);},canNotify:(ctx,cfg)=>a100CanNotifyChannel(ctx,cfg),capture:async(ctx,cfg)=>{const {createTaskConfigAdapter}=await import("../scripts/channel-task-config.cjs");const {u:loadSession,b:resolveModel}=await import("./${path.basename(sessions)}");return createTaskConfigAdapter({loadSession,resolveModel}).capture(ctx,cfg);},revalidate:async(ctx,cfg,pin)=>{const {createTaskConfigAdapter}=await import("../scripts/channel-task-config.cjs");const {u:loadSession,b:resolveModel}=await import("./${path.basename(sessions)}");return createTaskConfigAdapter({loadSession,resolveModel}).revalidate(ctx,cfg,pin);},childStatus:async key=>{const {s:get}=await import("./${path.basename(registry)}");const row=get(key);return row&&typeof row.endedAt==="number"?{ended:true,failed:row.outcome?.status!=="ok"}:null;},notify:async p=>{const {sendMessage}=await import("./${path.basename(delivery)}");return sendMessage({...p,bestEffort:false,queuePolicy:"best_effort"});},abort:async id=>{const {n:abort}=await import("./${path.basename(runs)}");return abort(id);},supplement:async(id,text)=>{const {m:queue}=await import("./${path.basename(runs)}");return queue(id,text,{steeringMode:"all"});}});\n`;
// Also update prepared runtimes without replacing existing lifecycle patches.
change(dispatch,'A100_TASK_SHARED_SESSION_SCOPE',s=>s,`a100Tasks.configure({executionScope:async ctx=>{const {createTaskConfigAdapter}=await import("../scripts/channel-task-config.cjs");const {u:loadSession}=await import("./${path.basename(sessions)}");return createTaskConfigAdapter({loadSession}).executionScope(ctx);}});\n`);
change(dispatch,'A100_CHANNEL_TASK_DISPATCH',s=>{
 for(const name of ['dispatchReplyFromConfig','dispatchInboundMessage','dispatchInboundMessageWithBufferedDispatcher','dispatchInboundMessageWithDispatcher']){
  const anchor=`async function ${name}(params) {`;
  s=replace(s,anchor,`${anchor}\n\treturn a100Tasks.run(params.ctx,params.cfg,()=>a100TasksOriginal_${name}({...params,ctx:a100Tasks.input(params.ctx),cfg:a100Tasks.config(params.cfg),replyOptions:a100Tasks.options(params.replyOptions)}));\n}\nasync function a100TasksOriginal_${name}(params) {`);
 }
 const anchor='\t\t\t...getReplyOptions(),';
 s=replace(s,anchor,'\t\t\t...a100Tasks.options(getReplyOptions()),');
 // Record model error payloads as task failures without changing delivery.
 const resolver='\t\tconst replyResolver = params.replyResolver ?? (await traceReplyPhase("reply.load_reply_resolver", () => loadGetReplyFromConfigRuntime())).getReplyFromConfig;';
 s=replace(s,resolver,resolver.replace('const replyResolver =','const a100OriginalReplyResolver =')+'\n\t\tconst replyResolver=async (...args)=>{const result=await a100OriginalReplyResolver(...args);for(const payload of Array.isArray(result)?result:[result])a100Tasks.observeResult(payload);return result;};');
 s=replace(s,'\t\tconst runId = runState.runId;','\t\ta100Tasks.observeResult(payload);\n\t\tconst runId = runState.runId;');
 return s;
},header+configure);
// Upgrade already prepared runtimes too: intermediate tool/progress errors
// are different from a final error reply. Keep the native delivery untouched.
change(dispatch,'A100_CHANNEL_TASK_RESULT_KINDS',s=>{
 s=replace(s,'a100Tasks.observeResult(payload);return result;',"a100Tasks.observeResult(payload,'final');return result;");
 return replace(s,'a100Tasks.observeResult(payload);\n\t\tconst runId = runState.runId;',"a100Tasks.observeResult(payload,info.kind === 'tool' ? 'tool' : info.kind === 'final' ? 'final' : 'progress');\n\t\tconst runId = runState.runId;");
});
// Read the native private metadata rather than guessing from warning text.
const payloadMetadata=unique(dist,/^reply-payload-.*\.js$/,'function isReplyPayloadNonTerminalToolErrorWarning(');
change(dispatch,'A100_TASK_NONTERMINAL_WARNINGS',s=>s,`import {o as a100NonTerminalWarning} from "./${path.basename(payloadMetadata)}";\na100Tasks.configure({isNonTerminalWarning:a100NonTerminalWarning});\n`);
// Mark only confirmed read-only tool summaries accompanying a normally
// completed answer. Native mutation and recovery decisions stay unchanged.
const toolPayloads=unique(dist,/^payloads-.*\.js$/,'function buildEmbeddedRunPayloads(params) {');
change(toolPayloads,'A100_RECOVERED_TOOL_WARNING',s=>{
 s=replace(s,'\t\t\ttext: cleanedText,\n\t\t\tmedia: mediaUrls,','\t\t\ttext: cleanedText,\n\t\t\ta100AssistantAnswer: true,\n\t\t\tmedia: mediaUrls,');
 s=replace(s,'\tif (params.lastToolError) {',`\t// A100_RECOVERED_TOOL_WARNING
\tconst a100RecoveredToolWarning = Boolean(a100Tasks.hasActiveTask() && params.lastToolError
\t\t&& hasUserFacingAssistantReply && lastAssistantStopReason === "stop" && !runAborted && !lastAssistantNeedsErrorSurface
\t\t&& (params.lastToolError.mutatingAction === false || params.lastToolError.a100ReadOnlyTool === true)
\t\t&& !params.lastToolError.timedOut && !params.lastToolError.middlewareError);
\tconst a100WarningTurn = a100RecoveredToolWarning ? {} : undefined;
\tif (params.lastToolError) {`);
 s=replace(s,'nonTerminalToolErrorWarning: hasUserFacingAssistantReply && shouldMarkNonTerminalToolErrorWarning(params.lastToolError)',
  'nonTerminalToolErrorWarning: a100RecoveredToolWarning || hasUserFacingAssistantReply && shouldMarkNonTerminalToolErrorWarning(params.lastToolError),\n\t\t\t\ta100RecoveredToolWarning');
 return replace(s,'\t\tif (item.nonTerminalToolErrorWarning) setReplyPayloadMetadata(payload, { nonTerminalToolErrorWarning: true });',
  '\t\tif (item.nonTerminalToolErrorWarning) setReplyPayloadMetadata(payload, { nonTerminalToolErrorWarning: true });\n\t\tif (item.a100RecoveredToolWarning) setReplyPayloadMetadata(payload, { a100RecoveredToolWarning: a100WarningTurn });\n\t\tif (a100WarningTurn && item.a100AssistantAnswer) setReplyPayloadMetadata(payload, { a100RecoveredToolAnswer: a100WarningTurn });');
},header);
change(dispatch,'A100_RECOVERED_TOOL_WARNING_POLICY',s=>s,
 `import {i as a100WarningMetadata} from "./${path.basename(payloadMetadata)}";\na100Tasks.configure({warningTurn:payload=>a100WarningMetadata(payload)?.a100RecoveredToolWarning,answerTurn:payload=>a100WarningMetadata(payload)?.a100RecoveredToolAnswer});\n`);
change(dispatch,'A100_WARNING_DISPATCH_FAILURE',s=>replace(s,
 '\t\treturn await params.run();\n\t} finally {\n\t\tawait settleReplyDispatcher(params);',
 '\t\treturn await params.run();\n\t} catch (error) {\n\t\ta100Tasks.observeResult({isError:true});\n\t\tthrow error;\n\t} finally {\n\t\tawait settleReplyDispatcher(params);'));
const replyDispatcher=unique(dist,/^reply-dispatcher.types-.*\.js$/,'function createReplyDispatcher(options) {');
change(replyDispatcher,'A100_TASK_DISPATCHER_SETTLED_RESULTS',s=>{
 s=replace(s,'await options.deliver(deliverPayload, dispatchInfo);','await a100Tasks.delivery(()=>options.deliver(deliverPayload, dispatchInfo));');
 return replace(s,'waitForIdle: () => sendChain,',`waitForIdle: () => sendChain.then(()=>{
   a100Tasks.observeDispatch({getQueuedCounts:()=>({...queuedCounts}),getFailedCounts:()=>({...failedCounts}),getCancelledCounts:()=>({...cancelledCounts})});
 }),`);
},header);
change(replyDispatcher,'A100_TASK_REPLY_DELIVERY_RECEIPTS',s=>{
 s=replace(s,'await a100Tasks.delivery(()=>options.deliver(deliverPayload, dispatchInfo));','await a100Tasks.deliverReply(deliverPayload, dispatchInfo.kind,()=>options.deliver(deliverPayload, dispatchInfo));');
 s=replace(s,'cancelledCounts[kind] += 1;','cancelledCounts[kind] += 1;\n                    a100Tasks.observeReplyDelivery(normalized,kind,"failed");');
 return replace(s,'failedCounts[kind] += 1;','failedCounts[kind] += 1;\n            a100Tasks.observeReplyDelivery(normalized,kind,"failed");');
});
change(replyDispatcher,'A100_DEFERRED_TOOL_WARNINGS',s=>{
 s=replace(s,'\tlet completeCalled = false;', '\tlet completeCalled = false;\n\tconst a100DeferredWarnings = [];');
 s=replace(s,'\tconst enqueue = (kind, payload) => {',`\tconst enqueue = (kind, payload, a100FlushingWarning = false) => {
\t\tif (!a100FlushingWarning && a100Tasks.deferToolWarning?.(payload)) {
\t\t\tif (!completeCalled) { a100DeferredWarnings.push({kind,payload}); return true; }
\t\t}`);
 s=replace(s,'\t\t\tconst dispatchInfo = buildReplyDispatchRuntimeInfo(normalized, kind);',`\t\t\tif (a100FlushingWarning) {
\t\t\t\ttry { await options.a100BeforeDeferredToolWarnings?.(); }
\t\t\t\tcatch (error) { a100Tasks.observeResult({isError:true}); options.onError?.(error,buildReplyDispatchRuntimeInfo(normalized,kind)); }
\t\t\t\tif (a100Tasks.suppressToolWarning(normalized)) return;
\t\t\t}
\t\t\tconst dispatchInfo = buildReplyDispatchRuntimeInfo(normalized, kind);`);
 return replace(s,'\t\tcompleteCalled = true;',`\t\tcompleteCalled = true;
\t\tfor (const {kind,payload} of a100DeferredWarnings.splice(0)) enqueue(kind,payload,true);`);
});
// Preserve exact native NO_REPLY semantics even when the enclosing dispatch
// advertises its generic empty-reply fallback. Do not infer silence from text.
change(replyDispatcher,'A100_TASK_INTENTIONAL_SILENCE',s=>replace(s,
 '\t\tif (!normalized) {',
 '\t\tif (!normalized) {\n            if(kind === "final" && originalWasExactSilent)a100Tasks.observeDelivery({a100IntentionalSilence:true});'));
const agentRunner=unique(dist,/^agent-runner\.runtime-.*\.js$/,'async function buildReplyPayloads(params) {');
change(agentRunner,'A100_TASK_NORMALIZED_SILENCE',s=>replace(s,
 '\t\tif (parsed.isSilent) mediaNormalizedPayload.text = void 0;',
 '\t\tif (parsed.isSilent) {\n            a100Tasks.observeDelivery({a100IntentionalSilence:true});\n            mediaNormalizedPayload.text = void 0;\n        }'),header);
const commands=unique(dist,/^command-detection-.*\.js$/,'function isControlCommandMessage(');
change(commands,'A100_CHANNEL_TASK_COMMAND_AUTH',s=>replace(s,'function isControlCommandMessage(text, cfg, options) {','function isControlCommandMessage(text, cfg, options) {\n\tif(a100Tasks.isInteraction(text))return true;'),header+configure);
const debounce=unique(dist,/^inbound-debounce-.*\.js$/,'function createInboundDebouncer(params) {');
change(debounce,'A100_CHANNEL_TASK_INGRESS',s=>replace(s,'\tconst runFlush = async (items) => {','\tconst runFlush = items => a100Tasks.ingress(()=>a100OriginalRunFlush(items),{reserved:true});\n\tconst a100OriginalRunFlush = async (items) => {'),header);
const selection=unique(dist,/^selection-.*\.js$/,'async function runEmbeddedAttempt(params) {');
const mutation=unique(dist,/^tool-mutation-.*\.js$/,'function isMutatingToolCall(');
change(selection,'A100_READ_ONLY_WARNING_METADATA',s=>{
 s=replace(s,'\t\tmutatingAction: mutation.mutatingAction,','\t\tmutatingAction: mutation.mutatingAction,\n\t\ta100ReadOnlyTool: a100Tasks.isReadOnlyToolCall(toolName,args,a100NativeMutation),');
 return replace(s,'\t\t\tmutatingAction: callSummary?.mutatingAction,','\t\t\tmutatingAction: callSummary?.mutatingAction,\n\t\t\ta100ReadOnlyTool: callSummary?.a100ReadOnlyTool,');
},`import {r as a100NativeMutation} from "./${path.basename(mutation)}";\n`);
change(selection,'A100_CHANNEL_TASK_ATTEMPT',s=>replace(s,'async function runEmbeddedAttempt(params) {','async function runEmbeddedAttempt(params) {\n\treturn a100Tasks.attempt(params,next=>a100TaskOriginalAttempt(next));\n}\nasync function a100TaskOriginalAttempt(params) {'),header);
// Keep native locks/fences and error handling. For managed attempts only, wait
// for the real prompt/abort promises before acquiring cleanup locks or disposing
// the session; the native bounded abort wait alone does not prove completion.
change(selection,'A100_TASK_ACTUAL_ABORT_SETTLEMENT',s=>{
 s=replace(s,'const trackSettlePromise = (promises, promise) => {','const trackSettlePromise = (promises, promise) => {\n\t\t\t\ta100Tasks.trackSettlement(promise);');
 return replace(s,'const cleanupSessionLock = await sessionLockController.acquireForCleanup({ session });','await a100Tasks.settleAttempt();\n\t\t\t\tconst cleanupSessionLock = await sessionLockController.acquireForCleanup({ session });');
});
const embedded=unique(dist,/^embedded-agent-.*\.js$/,'async function runEmbeddedAgentInternal(paramsInput) {');
change(embedded,'A100_TASK_NATIVE_RUN_COMPLETION',s=>replace(s,'function runEmbeddedAgent(paramsInput) {','function runEmbeddedAgent(paramsInput) {\n return a100Tasks.nativeRun(paramsInput,next=>a100TaskOriginalRun(next));\n}\nfunction a100TaskOriginalRun(paramsInput) {'),header);
change(embedded,'A100_TASK_BOUNDED_CONTEXT_RECOVERY',s=>{
 s=replace(s,'let overflowCompactionAttempts = 0;','let overflowCompactionAttempts = 0;\n\t\t\tlet a100EarlyRecoveryRetries = 0;');
 const start=s.indexOf('\t\t\t\t\t\tconst kind = isCompactionFailure ? "compaction_failure" : "context_overflow";');
 const end=s.indexOf('\n\t\t\t\t\t}\n\t\t\t\t\tif (promptErrorSource ===',start);
 if(start<0||end<0)throw Error('Missing native terminal context overflow result');
 // Reuse the native terminal result and lifecycle handling, including its
 // error metadata. Do not delete or reset the transcript automatically.
 const terminal=s.slice(start,end).replace('const kind = isCompactionFailure ? "compaction_failure" : "context_overflow";', 'const kind = "context_overflow";\n const errorText = "Repeated preflight context recovery did not make the prompt usable";')
  .replace('const overflowRecoveryText = "Context overflow: prompt too large for the model. Try /reset (or /new) to start a fresh session, or use a larger-context model.";', 'const overflowRecoveryText = a100Tasks.contextFailureText("Context recovery could not make the prompt usable. Start a new session or reduce the task scope; history is preserved.");');
 s=replace(s,'if (preflightRecovery?.handled) {','if (preflightRecovery?.handled) {\n if (++a100EarlyRecoveryRetries > MAX_OVERFLOW_COMPACTION_ATTEMPTS) {\n'+terminal+'\n }');
 s=replace(s,'const requestedSelection = shouldSwitchToLiveModel({','a100EarlyRecoveryRetries = 0;\n\t\t\t\t\tconst requestedSelection = shouldSwitchToLiveModel({');
 return s;
});
const tool=unique(dist,/^agent-tools.before-tool-call-.*\.js$/,'function wrapToolWithBeforeToolCallHook(');
change(tool,'A100_CHANNEL_TASK_TOOL',s=>{
 const lines=s.split('\n').filter(line=>line.includes('const result = await a100AgentExecutionPolicy.runTool('));
 if(lines.length!==1)throw Error('Unexpected tool execution wrapper');
 const line=lines[0],expression=line.trim().slice('const result = await '.length,-1);
 return replace(s,line,line.slice(0,line.indexOf('const'))+'const result = await a100Tasks.tool(normalizedToolName,()=>'+expression+');');
},header);
const child=unique(dist,/^openclaw-tools-.*\.js$/,'async function spawnSubagentDirect(params, ctx) {');
change(child,'A100_CHANNEL_TASK_CHILD',s=>{s=replace(s,'async function spawnSubagentDirect(params, ctx) {','async function spawnSubagentDirect(params, ctx) {\n return a100Tasks.spawnChild(()=>a100OriginalSpawnSubagentDirect(params,ctx));\n}\nasync function a100OriginalSpawnSubagentDirect(params, ctx) {');return replace(s,'\tconst childSessionKey = `agent:${targetAgentId}:subagent:${crypto.randomUUID()}`;','\tconst childSessionKey = `agent:${targetAgentId}:subagent:${crypto.randomUUID()}`;\n\ta100Tasks.child(childSessionKey);');},header);
change(child,'A100_TASK_PARENT_SPAWN_CANCELLATION',s=>replace(s,'a100Tasks.spawnChild(()=>a100OriginalSpawnSubagentDirect(params,ctx))','a100Tasks.spawnChild(next=>a100OriginalSpawnSubagentDirect(params,{...ctx,abortSignal:next.abortSignal}),ctx)'));
const shutdown=path.join(dist,'server-close.runtime.js');
change(shutdown,'A100_CHANNEL_TASK_SHUTDOWN',s=>{
 s=replace(s,'\t\t\tshutdownLog.info(`shutdown started: ${reason}`);','\t\t\ta100Tasks.beginShutdown();\n\t\t\tshutdownLog.info(`shutdown started: ${reason}`);');
 return replace(s,'\t\t\tif (params.bonjourStop) await shutdownStep(', '\t\t\ta100Tasks.shutdown();\n\t\t\tif (params.bonjourStop) await shutdownStep(');
},header);
// Reapplying the patch to a prepared local runtime must also remove the old
// misplaced startup call. The native factory is created lazily during close,
// never during boot, so it cannot reopen admission after an in-process restart.
change(shutdown,'A100_CHANNEL_TASK_CLOSE_ONLY',s=>s.includes('function createGatewayCloseHandler(params) {\n\ta100Tasks.startup();')
 ?replace(s,'function createGatewayCloseHandler(params) {\n\ta100Tasks.startup();','function createGatewayCloseHandler(params) {'):s);
const recovery=unique(dist,/^main-session-restart-recovery-.*\.js$/,'async function recoverStore(params) {');
change(recovery,'A100_TASK_NATIVE_RECOVERY',s=>replace(s,'\t\tconst resumeDedupeKey = sessionKey;',`\t\tif (a100Tasks.ownsNativeRecovery(sessionKey,entry)) {
            await markSessionFailed({storePath:params.storePath,sessionKey,reason:"A100 task requires explicit recovery"});
            result.skipped++;
            continue;
        }
\t\tconst resumeDedupeKey = sessionKey;`),header);
const startup=unique(dist,/^server-startup-post-attach-.*\.js$/,'scheduleRestartAbortedMainSessionRecovery({ cfg: params.cfgAtStart });');
change(startup,'A100_TASK_RECOVERY_NOTICE',s=>replace(s,'\t\t\tscheduleRestartAbortedMainSessionRecovery({ cfg: params.cfgAtStart });','\t\t\tscheduleRestartAbortedMainSessionRecovery({ cfg: params.cfgAtStart });\n\t\t\tvoid a100Tasks.announceRecovery(params.cfgAtStart);'),header+configure);
// Run synchronously on every actual Gateway startup, before channels start.
// A delayed startup belonging to an already closing instance must not reopen
// the queue. startup() deliberately retains the ledger write-failure latch.
change(startup,'A100_CHANNEL_TASK_STARTUP',s=>replace(s,
 'async function startGatewayPostAttachRuntime(params, runtimeDeps = defaultGatewayPostAttachRuntimeDeps) {',
 'async function startGatewayPostAttachRuntime(params, runtimeDeps = defaultGatewayPostAttachRuntimeDeps) {\n\tif (params.isClosing?.() !== true) a100Tasks.startup();'));
const telegram=unique(dist,/^bot-.*\.js$/,'function getTelegramSequentialKey(ctx)');
change(telegram,'A100_CHANNEL_TASK_TELEGRAM',s=>{
 const anchor='const dispatchTelegramMessage = async ({ context, bot, cfg, runtime, replyToMode, streamMode, textLimit, telegramCfg, telegramDeps: injectedTelegramDeps, opts, retryDispatchErrors = false, suppressFailureFallback = false }) => {';
 s=replace(s,anchor,'const dispatchTelegramMessage = args => {\n\tconst resolved=resolveDispatchTelegramContext({cfg:args.cfg,context:args.context});\n\treturn a100Tasks.run(resolved.ctxPayload,args.cfg,()=>a100OriginalDispatchTelegramMessage({...args,context:resolved}));\n};\nconst a100OriginalDispatchTelegramMessage = async ({ context, bot, cfg, runtime, replyToMode, streamMode, textLimit, telegramCfg, telegramDeps: injectedTelegramDeps, opts, retryDispatchErrors = false, suppressFailureFallback = false }) => {');
 s=replace(s,'\tbot.use(botRuntime.sequentialize(getTelegramSequentialKey));','\tconst a100TelegramSequence=botRuntime.sequentialize(getTelegramSequentialKey);\n\tbot.use((ctx,next)=>a100TelegramSequence(ctx,()=>a100Tasks.ingress(next,{reserved:true})));');
 return s;
},header);
change(telegram,'A100_TASK_TELEGRAM_DELIVERY_RESULT',s=>replace(s,'const deliverySummary = deliveryState.snapshot();',`const deliverySummary = deliveryState.snapshot();
 a100Tasks.observeDelivery({error:dispatchError,counts:{final:deliverySummary.delivered?1:0},failedCounts:{final:deliverySummary.failedNonSilent??0}});`));
change(telegram,'A100_TASK_TELEGRAM_RESERVED_INTAKE',s=>replace(s,'a100Tasks.ingress(next,{reserved:true})','a100Tasks.ingress(next,{reserved:a100Tasks.isInteraction(ctx.message?.text??ctx.message?.caption??ctx.callbackQuery?.data??"")})'));
change(telegram,'A100_TASK_TELEGRAM_AUDIO_PREPARATION',s=>{
 // Group preflight participates in mention/auth decisions and stays native.
 s=replace(s,'if (hasAudio && !hasUserText && (!isGroup || requireMention && mentionRegexes.length > 0 && !disableAudioPreflight && senderAllowedForAudioPreflight)) try {',
   'if (hasAudio && !hasUserText && isGroup && requireMention && mentionRegexes.length > 0 && !disableAudioPreflight && senderAllowedForAudioPreflight) try {');
 s=replace(s,'\t\tbodyText,\n\t\trawBody,\n\t\thistoryKey,','\t\tbodyText,\n\t\trawBody,\n\t\ta100Transcript:preflightTranscript,\n\t\thistoryKey,');
 return replace(s,'\tconst canShowStatusReaction = ctxPayload.InboundEventKind !== "room_event";',
   '\tif(bodyResult.a100Transcript)ctxPayload.Transcript=bodyResult.a100Transcript;\n\tif (isGroup && allMedia.some(media=>media.contentType?.startsWith("audio/"))) ctxPayload.A100TaskAudioAttempted=true;\n\tconst canShowStatusReaction = ctxPayload.InboundEventKind !== "room_event";');
});
change(debounce,'A100_TASK_DEBOUNCE_RESERVED_INTAKE',s=>replace(s,'a100Tasks.ingress(()=>a100OriginalRunFlush(items),{reserved:true})','a100Tasks.ingress(()=>a100OriginalRunFlush(items),{reserved:items.length===1&&a100Tasks.isIntakeControl(items[0])})'));
// External channel code imports a tiny package-exported adapter, so all copies
// share the exact same runtime singleton even when plugins live under state/.
const pkgFile=path.join(root,'package.json'),pkg=JSON.parse(read(pkgFile));
pkg.exports['./plugin-sdk/a100-channel-tasks']='./dist/plugin-sdk/a100-channel-tasks.js';
edits.set(pkgFile,JSON.stringify(pkg,null,2)+'\n');
edits.set(path.join(dist,'plugin-sdk/a100-channel-tasks.js'),'import a100Tasks from "../../scripts/channel-task-manager.cjs";\n'+configure.replaceAll('../scripts/channel-task-config.cjs','../../scripts/channel-task-config.cjs').replaceAll('./'+path.basename(sessions),'../'+path.basename(sessions)).replaceAll('./'+path.basename(registry),'../'+path.basename(registry)).replaceAll('./'+path.basename(delivery),'../'+path.basename(delivery)).replaceAll('./'+path.basename(runs),'../'+path.basename(runs))+'export default a100Tasks;\n');
const ph='import a100Tasks from "openclaw/plugin-sdk/a100-channel-tasks";\n';
if(plugins){
 const weixin=path.join(plugins,'openclaw-weixin/dist/src/messaging/process-message.js');
 change(weixin,'A100_CHANNEL_TASK_WEIXIN',s=>{
  const anchor='    const humanDelay = deps.channelRuntime.reply.resolveHumanDelayConfig(deps.config, route.agentId);';
  s=replace(s,anchor,'    if(full.message_id != null)finalized.MessageSid=String(full.message_id);\n    finalized.SenderId ??= senderId;\n    return a100Tasks.run(finalized,deps.config,async()=>{\n'+anchor);
  s=replace(s,'        rawBody,\n        isGroup: false,','        rawBody: a100Tasks.isTaskCommand(textBody) ? textBody : rawBody,\n        isGroup: false,');
  // The last brace closes processOneMessage; keep all native cleanup inside.
  const end=s.lastIndexOf('\n}');if(end<0)throw Error('Missing WeChat function end');
  return s.slice(0,end)+'\n    });'+s.slice(end);
 },ph);
 change(weixin,'A100_TASK_WEIXIN_BEFORE_SESSION_RECORD',s=>{
  const admission='    if(full.message_id != null)finalized.MessageSid=String(full.message_id);\n    finalized.SenderId ??= senderId;\n    return a100Tasks.run(finalized,deps.config,async()=>{\n';
  s=replace(s,admission,'');
  const token='    const contextToken = getContextTokenFromMsgContext(ctx);\n    if (contextToken) {\n        setContextToken(deps.accountId, full.from_user_id ?? "", contextToken);\n    }\n';
  s=replace(s,token,'');
  // The reply token must exist for the admission acknowledgement. It is
  // transport metadata, not a session/transcript write.
  return replace(s,'    await deps.channelRuntime.session.recordInboundSession({',token+admission+'    await deps.channelRuntime.session.recordInboundSession({');
 });
 change(weixin,'A100_TASK_WEIXIN_DELIVERY_OUTCOME',s=>{
  s=replace(s,'    const debugDeliveries = [];','    const debugDeliveries = [];\n    const a100SuppressedCounts = {tool:0,block:0,final:0};');
  s=replace(s,'        deliver: async (payload) => {','        deliver: async (payload, info) => a100Tasks.delivery(async () => {');
  s=replace(s,'                logger.info(`outbound: cancelled by message_sending hook to=${ctx.To}`);','                a100SuppressedCounts[info.kind]++;\n                logger.info(`outbound: cancelled by message_sending hook to=${ctx.To}`);');
  s=replace(s,'        },\n        onError: (err, info) => {','        }),\n        onError: (err, info) => {');
  s=replace(s,'            void sendWeixinErrorNotice({',
    '            if(info.kind === "final") notice = a100Tasks.deliveryFailureText(finalized);\n            void sendWeixinErrorNotice({');
  s=replace(s,'        await deps.channelRuntime.reply.withReplyDispatcher({','        const a100DispatchResult = await deps.channelRuntime.reply.withReplyDispatcher({');
  const done='        logger.debug(`dispatchReplyFromConfig: done agentId=${route.agentId ?? "(none)"}`);';
  return replace(s,done,done+`
        // Read delivery counters only after native dispatcher cleanup settles.
        // Queued payloads are not proof that WeChat received the reply.
        const queued=dispatcher.getQueuedCounts();
        const failed=dispatcher.getFailedCounts?.()??{tool:0,block:0,final:0};
        const nativeCancelled=dispatcher.getCancelledCounts?.()??{tool:0,block:0,final:0};
        const counts={},cancelledCounts={};
        for(const kind of ["tool","block","final"]){
            cancelledCounts[kind]=(nativeCancelled[kind]??0)+a100SuppressedCounts[kind];
            counts[kind]=Math.max(0,(queued[kind]??0)-(failed[kind]??0)-cancelledCounts[kind]);
        }
        return {...a100DispatchResult,counts,failedCounts:failed,cancelledCounts};`);
 });
 change(weixin,'A100_TASK_WEIXIN_SUPPRESSED_RECEIPT',s=>replace(s,
  'logger.info(`outbound: cancelled by message_sending hook to=${ctx.To}`);\n                return;',
  'logger.info(`outbound: cancelled by message_sending hook to=${ctx.To}`);\n                a100Tasks.observeReplyDelivery(payload,info.kind,"failed");\n                return {a100DeliverySkipped:true};'));
 change(weixin,'A100_TASK_WEIXIN_MEDIA_NAMES',s=>replace(s,
  '    const finalized = deps.channelRuntime.reply.finalizeInboundContext(ctx);',
  '    if(mainMediaItem?.file_item?.file_name)ctx.A100TaskMediaNames=[mainMediaItem.file_item.file_name];\n    const finalized = deps.channelRuntime.reply.finalizeInboundContext(ctx);'));
 change(weixin,'A100_TASK_WEIXIN_AUDIO_AUTH',s=>replace(s,
  'rawBody: a100Tasks.isTaskCommand(textBody) ? textBody : rawBody,',
  'rawBody: a100Tasks.isTaskCommand(textBody) ? textBody : ctx.MediaType?.startsWith("audio/")&&!rawBody?"/status":rawBody,'));
 const wxApi=path.join(plugins,'openclaw-weixin/dist/src/api/api.js');
 change(wxApi,'A100_WEIXIN_SEND_RESULT_VALIDATION',s=>{
  const start=s.indexOf('export async function sendMessage(params) {');
  const end=s.indexOf('\n}',start);
  if(start<0||end<start)throw Error('Missing WeChat send API boundary');
  let body=s.slice(start,end);
  body=replace(body,'    await apiPostFetch({','    const rawText = await apiPostFetch({');
  body+=`
    let result;
    try { result=JSON.parse(rawText); } catch {
        throw new Error("WeChat sendMessage returned an invalid response");
    }
    if(!result||typeof result!=="object"||Array.isArray(result))throw new Error("WeChat sendMessage returned an invalid response");
    for(const field of ["ret","errcode"]){
        if(result[field]==null)continue;
        if(typeof result[field]!=="number"&&!(typeof result[field]==="string"&&/^[+-]?\\d+$/.test(result[field])))
            throw new Error("WeChat sendMessage returned an invalid response");
        const code=Number(result[field]);
        if(!Number.isFinite(code))throw new Error("WeChat sendMessage returned an invalid response");
        if(code!==0){
            const error=new Error("WeChat sendMessage rejected ("+field+"="+code+")");
            error.code="WEIXIN_SEND_REJECTED";
            throw error;
        }
    }`;
  return s.slice(0,start)+body+s.slice(end);
 });
 // Keep the existing 100 MiB media policy, enforcing it while reading rather
 // than after buffering. AES padding can add at most one 16-byte block.
 const wxCdn=path.join(plugins,'openclaw-weixin/dist/src/cdn/pic-decrypt.js');
 change(wxCdn,'A100_TASK_WEIXIN_BOUNDED_DOWNLOAD',s=>{
  const start=s.indexOf('async function fetchCdnBytes(url, label) {'),end=s.indexOf('\n/**',start);
  if(start<0||end<0)throw Error('Missing WeChat CDN download boundary');
  return s.slice(0,start)+`async function fetchCdnBytes(url, label, {timeoutMs=60000,maxBytes=100*1024*1024+16}={}) {
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),timeoutMs);
    let reader;
    try {
        const res=await fetch(url,{signal:controller.signal});
        if(!res.ok)throw Error(label+': CDN download HTTP '+res.status);
        const size=Number(res.headers.get('content-length'));
        if(Number.isFinite(size)&&size>maxBytes)throw Error('WeChat attachment exceeds size limit');
        if(!res.body)throw Error('WeChat attachment response has no body');
        reader=res.body.getReader();
        const chunks=[];let received=0;
        while(true){
            const {done,value}=await reader.read();
            if(done)break;
            received+=value.byteLength;
            if(received>maxBytes)throw Error('WeChat attachment exceeds size limit');
            chunks.push(Buffer.from(value));
        }
        return Buffer.concat(chunks,received);
    } finally {
        clearTimeout(timeout);
        controller.abort();
        if(reader){try{await reader.cancel();}catch{}reader.releaseLock();}
    }
}
`+s.slice(end);
 });
 const wxMedia=path.join(plugins,'openclaw-weixin/dist/src/media/media-download.js');
 change(wxMedia,'A100_TASK_WEIXIN_DOWNLOAD_FAILURE',s=>{
  const needle='        catch (err) {';
  if(s.split(needle).length!==5)throw Error('Unexpected WeChat media branches');
  return s.split(needle).join(needle+'\n            result.a100DownloadFailed=true;');
 });
 change(weixin,'A100_TASK_WEIXIN_REJECT_INCOMPLETE_MEDIA',s=>replace(s,'        Object.assign(mediaOpts, downloaded);',`
        if(downloaded.a100DownloadFailed||!Object.values(downloaded).some(value=>typeof value==='string'&&value)){
            void sendWeixinErrorNotice({to:full.from_user_id??'',contextToken:full.context_token,
              message:!textBody||/[\\u3400-\\u9fff]/.test(textBody)
                ?'附件下载未完成，可能超时、超过大小限制或网络异常。任务未启动，请重新发送附件。'
                :'The attachment download failed or exceeded the time or size limit. No task was started. Send the attachment again.',
              baseUrl:deps.baseUrl,token:deps.token,errLog:deps.errLog});
            return;
        }
        Object.assign(mediaOpts, downloaded);`));
 const wxmon=path.join(plugins,'openclaw-weixin/dist/src/monitor/monitor.js');
 change(wxmon,'A100_CHANNEL_TASK_WEIXIN_INTAKE',s=>{
  s=replace(s,'export async function monitorWeixinProvider(opts) {','export async function monitorWeixinProvider(opts) {\n    let a100ActiveMessages=0;');
  // Advance the polling cursor only after every message reaches durable
  // admission (or an explicit native rejection), never before processing.
  const cursor='            if (resp.get_updates_buf != null && resp.get_updates_buf !== "") {\n                saveGetUpdatesBuf(syncFilePath, resp.get_updates_buf);\n                getUpdatesBuf = resp.get_updates_buf;\n                aLog.debug(`Saved new get_updates_buf (${getUpdatesBuf.length} bytes)`);\n            }\n';
  s=replace(s,cursor,'');
  s=replace(s,'        }\n        catch (err) {',cursor+'        }\n        catch (err) {');
  s=replace(s,'                setStatus?.({accountId, busy:true, lastRunActivityAt:Date.now()});\n                try {','                a100ActiveMessages++;\n                setStatus?.({accountId, busy:true, lastRunActivityAt:Date.now()});\n                await a100Tasks.ingress(async()=>{\n                try {');
  s=replace(s,'                } finally {setStatus?.({accountId,busy:false});}','                } finally {a100ActiveMessages--;setStatus?.({accountId,busy:a100ActiveMessages>0});}\n                },{reserved:true});');return s;
 },ph);
 const feishu=unique(path.join(plugins,'feishu/dist'),/^monitor\.account-.*\.js$/,'function createFeishuMessageReceiveHandler(');
 const feishuClient=unique(path.join(plugins,'feishu/dist'),/^client-.*\.js$/,'function createTimeoutHttpInstance(defaultTimeoutMs)');
 change(feishuClient,'A100_TASK_FEISHU_INTAKE_ABORT',s=>replace(s,
  '\tfunction injectTimeout(opts) {\n\t\treturn {\n\t\t\ttimeout: defaultTimeoutMs,\n\t\t\t...opts\n\t\t};\n\t}',
  '\tfunction injectTimeout(opts) {\n\t\tconst signal=a100Tasks.preparationSignal();\n\t\treturn {\n\t\t\ttimeout: defaultTimeoutMs,\n\t\t\t...opts,\n\t\t\t...(signal?{signal:opts?.signal?AbortSignal.any([signal,opts.signal]):signal}:{})\n\t\t};\n\t}'),ph);
 const feishuMedia=unique(path.join(plugins,'feishu/dist'),/^send-.*\.js$/,'async function saveFeishuResponseMedia(params)');
 change(feishuMedia,'A100_TASK_FEISHU_MEDIA_ABORT',s=>{
  s=replace(s,'async function saveFeishuResponseMedia(params) {',`async function a100SaveFeishuStream(stream, contentType, maxBytes, fileName) {
 const signal=a100Tasks.preparationSignal();
 // Native stream cancellation also handles an abort before the media writer
 // attaches its reader, avoiding an unhandled stream error during file setup.
 if(signal?.aborted){stream.destroy?.();signal.throwIfAborted();}
 if(signal && typeof stream.destroy==="function" && typeof stream.on==="function")a100AddAbortSignal(signal,stream);
 signal?.throwIfAborted();
 const result=await saveMediaStream(stream,contentType,"inbound",maxBytes,fileName);
 signal?.throwIfAborted();
 return result;
}
async function saveFeishuResponseMedia(params) {`);
  s=replace(s,'return saveMediaStream(response.getReadableStream(), contentType, "inbound", maxBytes, fileName);','return a100SaveFeishuStream(response.getReadableStream(), contentType, maxBytes, fileName);');
  s=replace(s,'return saveMediaStream(responseWithOptionalFields, contentType, "inbound", maxBytes, fileName);','return a100SaveFeishuStream(responseWithOptionalFields, contentType, maxBytes, fileName);');
  return replace(s,'return saveMediaStream(response, contentType, "inbound", maxBytes, fileName);','return a100SaveFeishuStream(response, contentType, maxBytes, fileName);');
 },ph+'import {addAbortSignal as a100AddAbortSignal} from "node:stream";\n');
 change(feishu,'A100_CHANNEL_TASK_FEISHU',s=>{
  s=replace(s,'\t\tawait enqueue(sequentialKey, task);','\t\tawait enqueue(sequentialKey,()=>a100Tasks.ingress(task,{reserved:true}));');
  const start='\t\tif (broadcastAgents) {\n\t\t\tif (!await tryRecordMessagePersistent';
  s=replace(s,start,'\t\tconst a100TaskContext=await buildCtxPayloadForAgent(route.agentId,route.sessionKey,route.accountId,ctx.mentionedBot);\n\t\treturn await a100Tasks.run(a100TaskContext,effectiveCfg,async()=>{\n'+start);
  s=replace(s,'\t\t\tconst ctxPayload = await buildCtxPayloadForAgent(route.agentId, route.sessionKey, route.accountId, ctx.mentionedBot);','\t\t\tconst ctxPayload = a100TaskContext;');
  s=replace(s,'\t} catch (err) {\n\t\terror(`feishu[${account.accountId}]: failed to dispatch message: ${String(err)}`);','\t\t});\n\t} catch (err) {\n\t\terror(`feishu[${account.accountId}]: failed to dispatch message: ${String(err)}`);');
  return s;
 },ph);
 // Feishu already sends its own empty-reply fallback. Keep that native notice
 // and record it separately from an actual answer to prevent a second notice.
 change(feishu,'A100_TASK_FEISHU_EMPTY_REPLY_NOTICE',s=>{
   for(const reason of ['broadcast-dispatch-complete-no-visible-reply','dispatch-complete-no-visible-reply']){
     s=replace(s,`await ensureNoVisibleReplyFallback("${reason}");`,
       `if(await ensureNoVisibleReplyFallback("${reason}"))a100Tasks.observeDelivery({a100MissingReplyNoticeSent:true});`);
   }
   return s;
 });
 change(feishu,'A100_TASK_FEISHU_AUDIO_PREPARATION',s=>{
  s=replace(s,'const audioTranscript = await resolveFeishuAudioPreflightTranscript({','const audioTranscript = isGroup ? await resolveFeishuAudioPreflightTranscript({');
  s=replace(s,'\t\t\tlog\n\t\t});\n\t\tconst preflightAudioIndex', '\t\t\tlog\n\t\t}) : void 0;\n\t\tconst preflightAudioIndex');
  return replace(s,'\t\tconst a100TaskContext=await buildCtxPayloadForAgent(route.agentId,route.sessionKey,route.accountId,ctx.mentionedBot);',
   '\t\tconst a100TaskContext=await buildCtxPayloadForAgent(route.agentId,route.sessionKey,route.accountId,ctx.mentionedBot);\n\t\tif(isGroup && ctx.content.trim()==="<media:audio>")a100TaskContext.A100TaskAudioAttempted=true;');
 });
 change(feishu,'A100_TASK_FEISHU_AUDIO_AUTH',s=>{
 s=replace(s,
  'const commandAuthorized = (audioTranscript === void 0 ? effectiveShouldComputeCommandAuthorized : core.channel.commands.shouldComputeCommandAuthorized(effectiveCommandProbeBody, effectiveCfg)) ?',
  'const commandAuthorized = ((isDirect && ctx.content.trim()==="<media:audio>" && mediaList.some(media=>media.contentType?.startsWith("audio/"))) || (audioTranscript === void 0 ? effectiveShouldComputeCommandAuthorized : core.channel.commands.shouldComputeCommandAuthorized(effectiveCommandProbeBody, effectiveCfg))) ?');
 return replace(s,'isDirect && audioTranscript === void 0 && effectiveDmIngress ?',
  'isDirect && audioTranscript === void 0 && ctx.content.trim()!=="<media:audio>" && effectiveDmIngress ?');
 });
 const whatsapp=unique(path.join(plugins,'whatsapp/dist'),/^monitor-.*\.js$/,'async function dispatchWhatsAppBufferedReply(params) {');
 change(whatsapp,'A100_CHANNEL_TASK_WHATSAPP',s=>replace(s,'async function dispatchWhatsAppBufferedReply(params) {','async function dispatchWhatsAppBufferedReply(params) {\n\treturn a100Tasks.run(params.context,params.cfg,()=>a100OriginalWhatsAppReply(params));\n}\nasync function a100OriginalWhatsAppReply(params) {'),ph);
 change(whatsapp,'A100_TASK_WHATSAPP_BEFORE_SESSION_RECORD',s=>{
  s=replace(s,'\tconst turnResult = await runChannelInboundEvent({','\treturn a100Tasks.run(ctxPayload,params.cfg,async()=>{\n\tconst turnResult = await runChannelInboundEvent({');
  return replace(s,'\treturn didSendReply;\n}', '\treturn didSendReply;\n\t});\n}');
 });
 change(whatsapp,'A100_TASK_WHATSAPP_AUDIO_PREPARATION',s=>{
  s=replace(s,'const canRunEarlyAudioPreflight = msg.chatType === "group" || msg.accessControlPassed === true;', 'const canRunEarlyAudioPreflight = msg.chatType === "group";');
  s=replace(s,'if (params.preflightAudioTranscript === void 0 && hasAudioBody && params.msg.payload.media?.path) try {', 'if (params.msg.chatType === "group" && params.preflightAudioTranscript === void 0 && hasAudioBody && params.msg.payload.media?.path) try {');
  return replace(s,'\treturn a100Tasks.run(ctxPayload,params.cfg,async()=>{',
   '\tif(params.msg.chatType === "group" && hasAudioBody)ctxPayload.A100TaskAudioAttempted=true;\n\treturn a100Tasks.run(ctxPayload,params.cfg,async()=>{');
 });
 change(whatsapp,'A100_TASK_WHATSAPP_AUDIO_AUTH',s=>replace(s,
  'const shouldCheckCommandAuth = shouldComputeCommandAuthorized(params.msg.payload.body, params.cfg);',
  'const shouldCheckCommandAuth = hasAudioBody || shouldComputeCommandAuthorized(params.msg.payload.body, params.cfg);'));
 const wecom=path.join(plugins,'wecom-openclaw-plugin/dist/src/monitor.js');
 change(wecom,'A100_CHANNEL_TASK_WECOM',s=>{
  const anchor='    const { ctxPayload, route, storePath, chatId: resolvedChatId, chatType, } = buildMessageContext(frame, account, config, text, mediaList, quoteContent, runtime);';
  s=replace(s,anchor,'');
  s=replace(s,'    // Step 5: 初始化消息状态',anchor+'\n    return a100Tasks.run(ctxPayload,config,async()=>{\n    // Step 5: 初始化消息状态');
  s=replace(s,'        runtime.error?.(`[wecom][plugin] Message processing failed: ${String(err)}`);','        a100Tasks.observeResult({isError:true});\n        runtime.error?.(`[wecom][plugin] Message processing failed: ${String(err)}`);');
  s=replace(s,'}\n// ============================================================================\n// 创建 SDK Logger 适配器','    });\n}\n// ============================================================================\n// 创建 SDK Logger 适配器');return s;
 },ph);

 change(wxmon,'A100_TASK_WEIXIN_RESERVED_INTAKE',s=>replace(s,'},{reserved:true});','},{reserved:a100Tasks.isInteraction(full.item_list?.find(item=>item.text_item)?.text_item?.text??"")});'));
 change(feishu,'A100_TASK_FEISHU_RESERVED_INTAKE',s=>replace(s,'a100Tasks.ingress(task,{reserved:true})','a100Tasks.ingress(task,{reserved:a100Tasks.isInteraction(resolveText({event,botOpenId:getBotOpenId(accountId),botName:getBotName(accountId)}).trim())})'));
 change(feishu,'A100_TASK_FEISHU_PARALLEL_PREPARATION',s=>{
  s=replace(s,
   'await enqueue(sequentialKey,()=>a100Tasks.ingress(task,{reserved:a100Tasks.isInteraction(resolveText({event,botOpenId:getBotOpenId(accountId),botName:getBotName(accountId)}).trim())}));',
   'await a100Tasks.prepareIngress(sequentialKey,task,{reserved:a100Tasks.isInteraction(resolveText({event,botOpenId:getBotOpenId(accountId),botName:getBotName(accountId)}).trim())});');
  // Task controls need no contact name, quoted text or thread history.
  // Keep all native sender/group/mention checks and the original reply routing.
  s=replace(s,'\tlet permissionErrorForAgent;\n\tif (feishuCfg?.resolveSenderNames ?? true) {',
   '\tconst a100TextTaskControl=event.message.message_type === "text" && a100Tasks.isInteraction(isGroup ? normalizeFeishuCommandProbeBody(ctx.content) : ctx.content);\n\tlet permissionErrorForAgent;\n\tif (!a100TextTaskControl && (feishuCfg?.resolveSenderNames ?? true)) {');
  s=replace(s,'\t\tif (ctx.parentId) try {','\t\tif (!a100TextTaskControl && ctx.parentId) try {');
  s=replace(s,'\t\t\tconst groupName = await resolveGroupNameForLabel();\n\t\t\tconst threadContext = await resolveThreadContextForAgent(agentId, agentSessionKey, groupName);',
   '\t\t\tconst groupName = a100TextTaskControl ? void 0 : await resolveGroupNameForLabel();\n\t\t\tconst threadContext = a100TextTaskControl ? {} : await resolveThreadContextForAgent(agentId, agentSessionKey, groupName);');
  return s;
 });
 change(whatsapp,'A100_TASK_WHATSAPP_ACCEPTED_RESULT',s=>{
  s=replace(s,'let didSendReply = false;','let didSendReply = false;\n let a100ProviderRejected=false;');
  s=replace(s,'"auto-reply was not accepted by WhatsApp provider");','"auto-reply was not accepted by WhatsApp provider");\n a100ProviderRejected=true;');
  return replace(s,'const didDeliverVisibleReply = didSendReply || dispatchResult.observedReplyDelivery === true;',`const didDeliverVisibleReply = didSendReply || dispatchResult.observedReplyDelivery === true;
 a100Tasks.observeDelivery({counts:{final:didDeliverVisibleReply?1:0},failedCounts:{final:a100ProviderRejected?1:0}});`);
 });
 change(wecom,'A100_TASK_WECOM_DELIVERY_RESULT',s=>{
  s=replace(s,'runtime.error?.(`[wecom][plugin] Failed to process message: ${String(err)}`);','a100Tasks.observeResult({isError:true});\n        runtime.error?.(`[wecom][plugin] Failed to process message: ${String(err)}`);');
  s=replace(s,'// 关闭 thinking 流\n        await finishThinkingStream(ctx);','// 关闭 thinking 流\n        await a100Tasks.delivery(()=>finishThinkingStream(ctx));\n        if(state.hasMediaFailed)a100Tasks.observeResult({isError:true},"tool");');
  return s;
 });
 change(wecom,'A100_TASK_WECOM_QUOTE_ONLY',s=>{
  // Preserve quoted material for the model, but never promote it to a command.
  s=replace(s,'        text = quoteContent;','        text = "[Quoted message]\\n" + quoteContent;');
  return s;
 });
 change(wecom,'A100_TASK_WECOM_FINAL_RECEIPT',s=>{
  s=replace(s,'    if (finishText) {','    if (!finishText && state.hasMediaFailed) finishText = state.mediaErrorSummary || "文件未能发送，请稍后重试。 / The file could not be sent. Try again later.";\n    if (finishText) {');
  const helper=`async function a100FinishWeComReply(ctx) {
    await finishThinkingStream(ctx);
    const {state}=ctx;
    const answered=Boolean(state.accumulatedText || state.hasMedia || state.hasTemplateCard);
    if(answered || state.hasMediaFailed)a100Tasks.observeReplyDelivery({text:"wecom-result"},"final",answered?"sent":"failed");
}
`;
  s=replace(s,'async function routeAndDispatchMessage(params) {',helper+'async function routeAndDispatchMessage(params) {');
  s=replace(s,'await a100Tasks.delivery(()=>finishThinkingStream(ctx));','await a100Tasks.delivery(()=>a100FinishWeComReply(ctx));');
  s=replace(s,'            await finishThinkingStream(ctx);','            await a100Tasks.delivery(()=>a100FinishWeComReply(ctx));');
  // The dispatcher has only accumulated text here. The actual final send is
  // performed by finishThinkingStream, so its result owns the final receipt.
  return replace(s,'                },\n                onError: (err, info) => {','                    return {a100DeliveryDeferred:true};\n                },\n                onError: (err, info) => {');
 });
 change(feishu,'A100_TASK_FEISHU_REQUIRED_MEDIA',s=>{
  const start=s.indexOf('async function resolveFeishuMediaList(params) {'),end=s.indexOf('\n//#endregion',start);
  if(start<0||end<0)throw Error('Missing Feishu media boundary');
  let body=s.slice(start,end);
  // Report all failures, including a missing file key, before starting a task.
  body=replace(body,'const out = [];','const out = [];\n\tlet a100MediaFailed=false;');
  body=body.replaceAll('} catch (err) {','} catch (err) {\n\t\ta100MediaFailed=true;');
  body=body.replaceAll('return out;','if(a100MediaFailed)throw Error("A100_INBOUND_MEDIA_UNAVAILABLE");\n\treturn out;');
  body=replace(body,'if (!mediaKeys.imageKey && !mediaKeys.fileKey) return [];','if (!mediaKeys.imageKey && !mediaKeys.fileKey) throw Error("A100_INBOUND_MEDIA_UNAVAILABLE");');
  s=s.slice(0,start)+body+s.slice(end);
  s=replace(s,'\t\tconst mediaList = await resolveFeishuMediaList({','\t\tlet mediaList;\n\t\ttry { mediaList = await resolveFeishuMediaList({');
  return replace(s,'\t\tif (!ctx.content.trim() && mediaList.length === 0) {',`\t\t} catch (err) {
            if(err?.message!=="A100_INBOUND_MEDIA_UNAVAILABLE")throw err;
            await sendMessageFeishu({cfg:effectiveCfg,to:ctx.chatId,accountId:account.accountId,
              replyToMessageId:replyTargetMessageId,replyInThread,
              text:!ctx.content || /[\\u3400-\\u9fff]/.test(ctx.content) || /^<media:/.test(ctx.content)
                ?"附件未完整下载，任务未启动，请重新发送附件。"
                :"The attachment download was incomplete. No task was started. Send the attachment again."});
            return;
        }
\t\tif (!ctx.content.trim() && mediaList.length === 0) {`);
 });
 change(whatsapp,'A100_TASK_WHATSAPP_REQUIRED_MEDIA',s=>{
  s=replace(s,'logVerbose(`downloadMediaMessage failed: ${String(err)}`);\n\t\treturn;','logVerbose(`downloadMediaMessage failed: ${String(err)}`);\n\t\tthrow err;');
  s=replace(s,'\t\t\tlogWhatsAppVerbose(options.verbose, `Inbound media download failed: ${String(err)}`);',`\t\t\tlogWhatsAppVerbose(options.verbose, \`Inbound media download failed: \${String(err)}\`);
            const media=unwrapMessage(msg.message);
            if(media&&(media.imageMessage||media.videoMessage||media.documentMessage||media.audioMessage||media.stickerMessage))return {body,a100MediaFailed:true};`);
  return replace(s,'\t\tconst enriched = await enrichInboundMessage(msg);',`\t\tconst enriched = await enrichInboundMessage(msg);
        if(enriched?.a100MediaFailed){
            const text=!enriched.body || /[\\u3400-\\u9fff]/.test(enriched.body) || /^<media:/.test(enriched.body)
              ?"附件未完整下载，任务未启动，请重新发送附件。"
              :"The attachment download was incomplete. No task was started. Send the attachment again.";
            await sendTrackedMessage(inbound.remoteJid,{text});
            await completeUndeliverableDurableInbound(durableId,durableMetadata);
            await maybeMarkReadReceiptAfterCompletedDelivery(inbound,deliveryReadReceipt);
            return;
        }`);
 });
 change(wecom,'A100_TASK_WECOM_ORDERED_PREPARATION',s=>{
  const start=s.indexOf('        wsClient.on("message", async (frame) => {'),end=s.indexOf('\n        // 监听所有事件回调',start);
  if(start<0||end<0)throw Error('Missing WeCom inbound event boundary');
  let body=s.slice(start,end);
  body=replace(body,'        wsClient.on("message", async (frame) => {',`        wsClient.on("message", async (frame) => {
          try { await a100Tasks.prepareIngress(JSON.stringify(["wecom",account.accountId,frame.body.chatid||frame.body.from.userid]),async()=>{`);
  const close=body.lastIndexOf('        });');
  if(close<0)throw Error('Missing WeCom inbound event end');
  body=body.slice(0,close)+`          },{reserved:a100Tasks.isInteraction(frame.body.text?.content??frame.body.voice?.content??""),signal:abortSignal});
          } catch(err) {runtime.error?.("[wecom] Message preparation failed: "+String(err));}
        });`+body.slice(close+'        });'.length);
  return s.slice(0,start)+body+s.slice(end);
 });
 change(whatsapp,'A100_TASK_WHATSAPP_ORDERED_PREPARATION',s=>{
  const anchor='\tconst processDurableInboundMessage = async (msg, upsertType, receiveOrder, stored) => {';
  s=replace(s,anchor,`\tconst processDurableInboundMessage = (msg,upsertType,receiveOrder,stored) =>
        a100Tasks.prepareIngress(JSON.stringify(["whatsapp",options.accountId,msg.key?.remoteJid]),()=>a100ProcessDurableInboundMessage(msg,upsertType,receiveOrder,stored),
          {reserved:a100Tasks.isInteraction(extractText(msg.message??{})),media:!msg.message?.conversation && !msg.message?.extendedTextMessage});
    const a100ProcessDurableInboundMessage = async (msg, upsertType, receiveOrder, stored) => {`);
  s=replace(s,'\t\tconst dedupeKey = inbound.id ?', '\t\tawait a100Tasks.prepareAdmission({RawBody:enriched.body});\n\t\tconst dedupeKey = inbound.id ?');
  // Start all entries before awaiting their admission. A control in the same
  // native batch must not wait for another message's media download.
  s=replace(s,'\t\tfor (const msg of upsert.messages ?? []) {','\t\tconst a100Admissions=[];\n\t\tfor (const msg of upsert.messages ?? []) {');
  s=replace(s,'\t\t\tawait processDurableInboundMessage(msg, upsert.type, receiveOrder);','\t\t\ta100Admissions.push(processDurableInboundMessage(msg, upsert.type, receiveOrder));');
  return replace(s,'\t};\n\tconst handleMessagesUpsertEvent = (upsert) => {','\t\tawait Promise.allSettled(a100Admissions).then(results=>{for(const result of results)if(result.status==="rejected")throw result.reason;});\n\t};\n\tconst handleMessagesUpsertEvent = (upsert) => {');
 });
 change(wxmon,'A100_TASK_WEIXIN_ORDERED_PREPARATION',s=>{
  s='const a100CursorOwners=new Map();\n'+s;
  s=replace(s,'    let a100ActiveMessages=0;','    let a100ActiveMessages=0;\n    let a100CursorCommit=Promise.resolve();\n    const a100CursorOwner={};\n    a100CursorOwners.set(opts.accountId,a100CursorOwner);');
  s=replace(s,'            const list = resp.msgs ?? [];','            const list = resp.msgs ?? [];\n            const a100Admissions=[];');
  s=replace(s,'                await a100Tasks.ingress(async()=>{','                a100Admissions.push(a100Tasks.prepareIngress(JSON.stringify(["weixin",accountId,fromUserId]),async()=>{');
  s=replace(s,'                },{reserved:a100Tasks.isInteraction(full.item_list?.find(item=>item.text_item)?.text_item?.text??"")});',
   '                },{reserved:a100Tasks.isInteraction(full.item_list?.find(item=>item.text_item)?.text_item?.text??""),signal:abortSignal}));');
  s=replace(s,'                a100ActiveMessages++;\n                setStatus?.({accountId, busy:true, lastRunActivityAt:Date.now()});\n                a100Admissions.push', '                a100Admissions.push');
  s=replace(s,'["weixin",accountId,fromUserId]),async()=>{','["weixin",accountId,fromUserId]),async()=>{\n                a100ActiveMessages++;\n                setStatus?.({accountId, busy:true, lastRunActivityAt:Date.now()});');
  s=replace(s,"                    if(abortSignal?.aborted) return;\n                    errLog('WeChat message processing failed: '+String(err));", "                    if(!abortSignal?.aborted)errLog('WeChat message processing failed: '+String(err));\n                    throw err;");
  s=replace(s,'            if (resp.get_updates_buf != null && resp.get_updates_buf !== "") {', '            const a100Admitted=Promise.allSettled(a100Admissions);\n            if (resp.get_updates_buf != null && resp.get_updates_buf !== "") {');
  const cursor='                saveGetUpdatesBuf(syncFilePath, resp.get_updates_buf);\n                getUpdatesBuf = resp.get_updates_buf;';
  // Poll using the new in-memory cursor so controls can arrive. Persist cursors
  // in batch order only after preceding messages finish durable admission.
  s=replace(s,cursor,`                getUpdatesBuf = resp.get_updates_buf;
                const a100BatchCursor=getUpdatesBuf;
                a100CursorCommit=Promise.all([a100CursorCommit,a100Admitted]).then(([,results])=>{
                  if(results.some(result=>result.status==="rejected"))throw Error("WeChat batch admission incomplete");
                  if(a100CursorOwners.get(accountId)===a100CursorOwner)saveGetUpdatesBuf(syncFilePath,a100BatchCursor);
                });
                a100CursorCommit.catch(err=>errLog("WeChat cursor not committed: "+String(err)));`);
  return s;
 });
 // A100 receive reliability: persist messages before advancing the platform
 // cursor; failed admissions stay recoverable without replaying model work.
 change(wxmon,'A100_TASK_WEIXIN_DURABLE_INBOX',s=>{
  s=replace(s,'    const configManager = new WeixinConfigManager({ baseUrl, token }, log);',
    '    const configManager = new WeixinConfigManager({ baseUrl, token }, log);\n    const receiveInbox=a100Tasks.createReceiveInbox({accountId,log:errLog,isCurrent:()=>a100CursorOwners.get(accountId)===a100CursorOwner});');
  const start=s.indexOf('            const list = resp.msgs ?? [];');
  const end=s.indexOf('\n        }\n        catch (err)',start);
  if(start<0||end<0)throw Error('Missing WeChat receive cursor boundary');
  let block=s.slice(start,end);
  const processStart=block.indexOf('                a100Admissions.push('),processEnd=block.indexOf('\n            }\n            const a100Admitted',processStart);
  if(processStart<0||processEnd<0)throw Error('Missing WeChat admission handler');
  let dispatch=block.slice(processStart,processEnd).trim().replace('a100Admissions.push(', 'return ');
  dispatch=dispatch.replace('signal:abortSignal}));','signal:abortSignal,media:!full.item_list?.every(item=>item.text_item)});');
  dispatch=dispatch.replace('                const cachedConfig = await configManager.getForUser(fromUserId, full.context_token);',
    '                const text=full.item_list?.find(item=>item.text_item)?.text_item?.text??"";\n                const cachedConfig = a100Tasks.isInteraction(text) ? configManager.getCached(fromUserId) : await configManager.getForUser(fromUserId, full.context_token);');
  const replacement=`            receiveInbox.stage(resp.msgs ?? []);
            // Durable inbox owns retry from here, including after a restart.
            if (resp.get_updates_buf != null && resp.get_updates_buf !== "") {
                if(a100CursorOwners.get(accountId)===a100CursorOwner)saveGetUpdatesBuf(syncFilePath,resp.get_updates_buf);
                getUpdatesBuf=resp.get_updates_buf;
            }
            receiveInbox.drain(dispatchReceived);`;
  s=s.slice(0,start)+replacement+s.slice(end);
  const anchor='    try {\n    while (!abortSignal?.aborted) {';
  s=replace(s,anchor,`    function dispatchReceived(full) {
      const fromUserId=full.from_user_id??"";
      aLog.info('inbound message: from='+fromUserId+' types='+(full.item_list?.map(i=>i.type).join(',')??'none'));
      setStatus?.({accountId,lastInboundAt:Date.now()});
      ${dispatch}
    }
    receiveInbox.drain(dispatchReceived);
    try {
    while (!abortSignal?.aborted) {
        receiveInbox.drain(dispatchReceived);`);
  return s.replace('    let a100CursorCommit=Promise.resolve();\n','');
 });
 const wxChannel=path.join(plugins,'openclaw-weixin/dist/src/channel.js');
 change(wxChannel,'A100_TASK_WEIXIN_CONNECTION_EVIDENCE',s=>replace(s,
  '                running: true,', '                running: true,\n                connected: false,'));
 change(wecom,'A100_TASK_WECOM_TEXT_INTAKE',s=>{
  s=replace(s,'signal:abortSignal});','signal:abortSignal,media:frame.body.msgtype!=="text"});');
  return replace(s,'    return a100Tasks.run(ctxPayload,config,async()=>{','    a100Tasks.preparationAuthorized(ctxPayload,config);\n    return a100Tasks.run(ctxPayload,config,async()=>{');
 });
 change(whatsapp,'A100_TASK_WHATSAPP_PREPARATION_AUTH',s=>replace(s,
  '\treturn a100Tasks.run(ctxPayload,params.cfg,async()=>{',
  '\ta100Tasks.preparationAuthorized(ctxPayload,params.cfg);\n\treturn a100Tasks.run(ctxPayload,params.cfg,async()=>{'));
 const wxConfig=path.join(plugins,'openclaw-weixin/dist/src/api/config-cache.js');
 change(wxConfig,'A100_TASK_WEIXIN_OPTIONAL_CONFIG',s=>{
  s=replace(s,'    cache = new Map();','    cache = new Map();\n    pending = new Map();');
  s=replace(s,'    async getForUser(userId, contextToken) {',`    getCached(userId) { return this.cache.get(userId)?.config??{typingTicket:""}; }
    async getForUser(userId, contextToken) {
      const entry=this.cache.get(userId);
      if(entry && Date.now()<entry.nextFetchAt)return entry.config;
      let pending=this.pending.get(userId);
      if(!pending){pending=this.fetchForUser(userId,contextToken);this.pending.set(userId,pending);pending.finally(()=>{if(this.pending.get(userId)===pending)this.pending.delete(userId);}).catch(()=>{});}
      let timer;
      try{return await Promise.race([pending,new Promise(resolve=>{timer=setTimeout(()=>resolve(this.getCached(userId)),250);})]);}
      finally{clearTimeout(timer);}
    }
    async fetchForUser(userId, contextToken) {`);
  return replace(s,'                    contextToken,','                    contextToken,\n                    timeoutMs:2000,');
 });
 change(weixin,'A100_TASK_WEIXIN_PREPARATION_FAILURE',s=>replace(s,
  '    return a100Tasks.run(finalized,deps.config,async()=>{',
  '    a100Tasks.preparationAuthorized(finalized,deps.config,true);\n    return a100Tasks.run(finalized,deps.config,async()=>{'));
 change(feishu,'A100_TASK_FEISHU_TEXT_INTAKE',s=>{
  s=replace(s,'await a100Tasks.prepareIngress(sequentialKey,task,{reserved:', 'await a100Tasks.prepareIngress(sequentialKey,task,{media:event.message.message_type!=="text",reserved:');
  return replace(s,'\t\treturn await a100Tasks.run(a100TaskContext,effectiveCfg,async()=>{',
    '\t\ta100Tasks.preparationAuthorized(a100TaskContext,effectiveCfg,true);\n\t\treturn await a100Tasks.run(a100TaskContext,effectiveCfg,async()=>{');
 });

}
patchWebTasks({dist,unique,change,replace,header});
for(const[file,source]of edits){if(file.endsWith('.js')){const temp=file+'.a100-task-check.mjs';try{fs.writeFileSync(temp,source);execFileSync(process.execPath,['--check',temp]);}finally{fs.rmSync(temp,{force:true});}}}
for(const[file,source]of edits){const temp=file+'.a100-task-tmp';fs.writeFileSync(temp,source,{mode:fs.existsSync(file)?fs.statSync(file).mode:0o644});fs.renameSync(temp,file);}
console.log(`A100 channel task adapters verified and patched (${edits.size} files)`);
