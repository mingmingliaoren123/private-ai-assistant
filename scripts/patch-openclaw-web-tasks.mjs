// Called inside the channel patch transaction, before any changed file is written.
import path from 'node:path';
export function patchWebTasks({dist,unique,change,replace,header}) {
 const chat=unique(dist,/^chat-.*\.js$/,'const chatHandlers = {');
 change(chat,'A100_WEB_TASK_ADMISSION',s=>{
  s=replace(s,'a as isOperatorUiClient, n as isGatewayCliClient, o as isWebchatClient','a as isOperatorUiClient, n as isGatewayCliClient, o as isWebchatClient, t as isBrowserOperatorUiClient');
  s=replace(s,'async function handleChatHistoryRequest({ params, respond, context, method, includeAgentsList, includeMetadata }) {','async function handleChatHistoryRequest({ params, respond, context, client, method, includeAgentsList, includeMetadata }) {');
  s=replace(s,'\tconst resolvedSessionModel = resolveSessionModelRef(cfg, entry, sessionAgentId);','\tconst resolvedSessionModel = resolveSessionModelRef(cfg, entry, sessionAgentId);\n\tif(isBrowserOperatorUiClient(client?.connect?.client))void a100Tasks.announceWebRecovery({sessionKey:canonicalKey,agentId:sessionAgentId,cfg,notify:message=>context.broadcast("plugin.a100.task",{sessionKey:canonicalKey,agentId:sessionAgentId,message,tag:"recovery:"+canonicalKey})});');
  s=replace(s,'"chat.send": async ({ params, respond, context, client }) => {','"chat.send": async ({ params, respond, context, client, a100Managed = false, a100TaskConfig }) => {');
  s=replace(s,'const { cfg, entry, canonicalKey: sessionKey, legacyKey } = sessionLoadResult;','const { cfg:a100LoadedCfg, entry, canonicalKey: sessionKey, legacyKey } = sessionLoadResult;\n        const cfg=a100TaskConfig??a100LoadedCfg;');
  s=replace(s,'if (stopCommand) {','if (stopCommand && (!isBrowserOperatorUiClient(client?.connect?.client) || a100Managed)) {');
  const anchor='\t\tconst activeChatSendDedupeKey = buildActiveChatSendDedupeKey({';
  s=replace(s,anchor,`
        // Queue only authenticated operator chat. Automation and explicit channel
        // delivery keep their native path. Validation/policy checks above still run.
        if (!a100Managed && isBrowserOperatorUiClient(client?.connect?.client) && !systemInputProvenance && !systemProvenanceReceipt && !suppressCommandInterpretation && !explicitOriginResult.value) {
            const taskCtx = {A100WebTask:true,A100WebAgent:agentId,Provider:"webchat",SessionKey:sessionKey,
                AccountId:originatingRoute.accountId,MessageThreadId:originatingRoute.messageThreadId,CommandAuthorized:true,RawBody:inboundMessage,MessageSid:clientRunId,
                A100TaskAttachments:normalizedAttachments,A100TaskModel:resolvedSessionModel,AgentId:agentId,
                A100TaskNotify:(message,tag)=>context.broadcast("plugin.a100.task",{sessionKey,agentId,runId:clientRunId,message,tag:typeof tag==="object"?tag.key:tag,...typeof tag==="object"?tag:{}})};
            return a100WebTasks({ctx:taskCtx,cfg,respond,
                work:(nativeRespond,currentConfig,taskInput)=>chatHandlers["chat.send"]({params:{...params,message:taskInput.RawBody,attachments:taskInput.A100TaskAttachments??params.attachments},respond:nativeRespond,context,client,a100Managed:true,a100TaskConfig:currentConfig}),
                finish:()=>broadcastChatFinal({context,sessionKey,agentId,runId:clientRunId}),
                fail:message=>broadcastChatError({context,sessionKey,agentId,runId:clientRunId,errorMessage:message})});
        }
`+anchor);
  s=replace(s,'\t\tconst requester = resolveChatAbortRequester(client);','\t\tconst requester = resolveChatAbortRequester(client);\n        if(isBrowserOperatorUiClient(client?.connect?.client)){\n          const id=await a100Tasks.abortWeb({sessionKey:canonicalAbortSessionKey,agentId:abortAgentId,runId});\n          if(id&&!context.chatAbortControllers.has(id)){respond(true,{ok:true,aborted:true,runIds:[id]});return;}\n        }');
  // Await the complete native lifecycle, not just the initial RPC acknowledgement.
  s=replace(s,'\t\t\tmeasureDiagnosticsTimelineSpan("gateway.chat_send.dispatch_inbound", async () => {','\t\t\tawait measureDiagnosticsTimelineSpan("gateway.chat_send.dispatch_inbound", async () => {');
  s=replace(s,'\t\t\t}).catch(async (err) => {\n\t\t\t\tawait (userTurnRecorder.hasPersisted()', '\t\t\t}).catch(async (err) => {\n\t\t\t\ta100Tasks.observeResult({isError:true});\n\t\t\t\tawait (userTurnRecorder.hasPersisted()');
  return s;
 },header+'import {createWebTaskBridge} from "../scripts/channel-task-web.cjs";\nconst a100WebTasks=createWebTaskBridge(a100Tasks);\n');
 change(chat,'A100_WEB_TASK_AUTHORIZED_CONTROL',s=>{
  const helper=`function a100CanAbortTask(context,client,{task,owner}) {
    const requester=resolveChatAbortRequester(client);
    const entries=[task.messageId,...task.nativeRunIds??[]].map(id=>context.chatAbortControllers.get(id)).filter(Boolean);
    return entries.length?entries.every(entry=>canRequesterAbortChatRun(entry,requester)):canRequesterAbortChatRun(owner,requester);
  }
`;
  s=replace(s,'const chatHandlers = {',helper+'const chatHandlers = {');
  s=replace(s,'"chat.abort": async ({ params, respond, context, client }) => {','"chat.abort": async ({ params, respond, context, client, a100NativeAbort = false, a100TaskNumber }) => {');
  s=replace(s,'if(isBrowserOperatorUiClient(client?.connect?.client)){\n          const id=await a100Tasks.abortWeb({sessionKey:canonicalAbortSessionKey,agentId:abortAgentId,runId});',`if(!a100NativeAbort&&isBrowserOperatorUiClient(client?.connect?.client)){
          let nativeResult;
          const id=await a100Tasks.abortWeb({sessionKey:canonicalAbortSessionKey,agentId:abortAgentId,runId,taskNumber:a100TaskNumber,
            authorize:details=>a100CanAbortTask(context,client,details),
            afterAbort:()=>chatHandlers["chat.abort"]({params,context,client,a100NativeAbort:true,respond:(...args)=>{nativeResult=args;}})});
          if(id&&nativeResult){
            if(nativeResult[0])nativeResult[1]={...nativeResult[1],aborted:true,runIds:[...new Set([...(nativeResult[1]?.runIds??[]),id])]};
            respond(...nativeResult);return;
          }`);
  s=replace(s,'A100TaskAttachments:normalizedAttachments,A100TaskModel:resolvedSessionModel,AgentId:agentId,',`A100TaskAttachments:normalizedAttachments,A100TaskModel:resolvedSessionModel,AgentId:agentId,
                A100TaskNativeStop:stopCommand,
                A100TaskAbortOwner:{ownerConnId:normalizeOptionalText(client?.connId),ownerDeviceId:normalizeOptionalText(client?.connect?.device?.id)},
                A100TaskCanStop:details=>a100CanAbortTask(context,client,details),
                A100TaskStop:task=>new Promise((resolve,reject)=>{
                  Promise.resolve(chatHandlers["chat.abort"]({params:{sessionKey,agentId,...task?{runId:task.nativeRunIds?.at(-1)??task.messageId}:{}},context,client,a100TaskNumber:task?.number,
                    respond:(ok,payload,error)=>ok?resolve(payload):reject(Error(error?.message??"Task stop failed"))})).catch(reject);
                }),`);
  s=replace(s,'\t\t\t\ta100Tasks.observeResult({isError:true});',`\t\t\t\tif(a100Tasks.isUserStop(err))return;
\t\t\t\ta100Tasks.observeResult({isError:true});`);
  return s;
 });
 change(chat,'A100_WEB_TASK_BULK_RECOVERY_IDS',s=>{
  s=replace(s,'params:{...params,message:taskInput.RawBody,attachments:taskInput.A100TaskAttachments??params.attachments}', 'params:{...params,idempotencyKey:taskInput.A100TaskRunId??params.idempotencyKey,message:taskInput.RawBody,attachments:taskInput.A100TaskAttachments??params.attachments}');
  return replace(s,'fail:message=>broadcastChatError({context,sessionKey,agentId,runId:clientRunId,errorMessage:message})','fail:(message,recoveryRunId)=>broadcastChatError({context,sessionKey,agentId,runId:recoveryRunId??clientRunId,errorMessage:message})');
 });
 change(chat,'A100_WEB_TASK_AUDIO_PREPARED',s=>{
  s=replace(s,'const taskCtx = {A100WebTask:true,A100WebAgent:agentId,Provider:"webchat",SessionKey:sessionKey,',
    'const taskCtx = {A100WebTask:true,A100WebAgent:agentId,Provider:"webchat",ChatType:"direct",SessionKey:sessionKey,');
  return replace(s,
  '\t\t\tconst isInternalTextSlashCommandTurn = ctx.Provider === "webchat" && ctx.CommandSource === "text";',
  '\t\t\tif(a100Managed){ctx.A100TaskNativePrepared=true;const prepared=a100Tasks.input({SessionKey:sessionKey});if(prepared.Transcript){ctx.Transcript=prepared.Transcript;const audioIndex=mediaPathOffloadTypes.findIndex(type=>type.startsWith("audio/"));if(audioIndex>=0)ctx.MediaTranscribedIndexes=[audioIndex];}}\n\t\t\tconst isInternalTextSlashCommandTurn = ctx.Provider === "webchat" && ctx.CommandSource === "text";');
 });
 const ui=unique(path.join(dist,'control-ui/assets'),/^index-.*\.js$/,'async function vy(e,t,n)');
 change(ui,'A100_WEB_TASK_UI',s=>{
  // Keep local status notes across native history refreshes without writing
  // the transcript. The bounded buffer lives only in the current browser tab.
  s=replace(s,'async function $g(e,t,n,r,i){','async function $g(e,t,n,r,i){try{return await a100NativeHistory(e,t,n,r,i)}finally{a100RestoreTaskNotes(e)}}async function a100NativeHistory(e,t,n,r,i){');
  // Send B through the same native serializer, keeping A's stream/run untouched.
  const busy='if(Ov(e)){Wv(e,p.id,e=>({...e,sendError:void 0,sendState:void 0})),ry(e,p,`queued-busy`,a);return}';
  s=replace(s,busy,'if(Ov(e)){if(p.skillWorkshopRevision){Wv(e,p.id,e=>({...e,sendError:void 0,sendState:void 0}));ry(e,p,`queued-busy`,a);return}await a100SendQueued(e,p);return}');
  const anchor='async function vy(e,t,n){';
  s=replace(s,anchor,`function a100RestoreTaskNotes(e){
    const notes=(e.a100TaskNotices??[]).filter(p=>UL(e,p.sessionKey,p.agentId));
    const missing=notes.filter(p=>!e.chatMessages.some(m=>m.a100TaskNote===p.tag));
    if(missing.length)e.chatMessages=[...e.chatMessages,...missing.map(p=>({role:\`system\`,content:p.message,timestamp:p.at,a100TaskNote:p.tag}))];
  }
  function a100ReceiveTaskNote(e,p){
    if(!p||typeof p.message!==\`string\`||!p.tag)return;
    const identity=JSON.stringify([p.sessionKey,p.agentId,p.number]);
    if(p.number!=null){
      if(p.remove)e.a100FinishedTaskNotices=[...(e.a100FinishedTaskNotices??[]).filter(k=>k!==identity),identity].slice(-100);
      else if((e.a100FinishedTaskNotices??[]).includes(identity))return;
    }
    const notes=e.a100TaskNotices??[];
    const keep=n=>n.tag!==p.tag&&!(p.remove&&p.number!=null&&n.number===p.number&&n.sessionKey===p.sessionKey&&n.agentId===p.agentId);
    e.a100TaskNotices=[...notes.filter(keep),...p.remove?[]:[{...p,at:Date.now()}]].slice(-50);
    const retained=new Set(e.a100TaskNotices.map(n=>n.tag));
    e.chatMessages=e.chatMessages.filter(m=>!m.a100TaskNote||(m.a100TaskNote!==p.tag&&retained.has(m.a100TaskNote)));
    a100RestoreTaskNotes(e);
  }
  async function a100SendQueued(e,p){
    if(!e.connected||!e.client){qv(e,p.sessionKey,p.id,p=>({...p,sendState:\`waiting-reconnect\`}));return}
    const session=p.sessionKey??e.sessionKey;
    qv(e,session,p.id,p=>({...p,sendState:\`sending\`,sendError:void 0}));
    try {
      await a_(e,{message:p.text,attachments:p.attachments,runId:p.sendRunId,sessionKey:session,agentId:p.agentId});
      Yv(e,p.id,session);
      if(Iv(e,session,p.agentId)){f_(e,p.text,p.attachments,p.createdAt);xs(e,!0)}
      td(wy(e,p.attachments??[]));
    } catch(err) {
      qv(e,session,p.id,p=>({...p,sendState:\`failed\`,sendError:Vm(err)}));
      if(Iv(e,session,p.agentId))Ev(e,Vm(err));
    }
  }
`+anchor);
  s=replace(s,'if(t.event===`chat`){rR(e,t.payload);return}', 'if(t.event===`plugin.a100.task`){const p=t.payload;a100ReceiveTaskNote(e,p);if(p&&UL(e,p.sessionKey,p.agentId))xs(e,!0);return}if(t.event===`chat`){rR(e,t.payload);return}');
  return s;
 });
}
