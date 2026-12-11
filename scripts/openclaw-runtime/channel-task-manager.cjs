'use strict';
const i18n=require('./a100-i18n.cjs');
// The ledger is separate from session transcripts. It never stores cfg or credentials.
const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomBytes } = require('node:crypto');
const { AsyncLocalStorage } = require('node:async_hooks');
const recovery = require('./channel-task-recovery.cjs');
const {taskTitle,duration,createTaskPresentation} = require('./channel-task-presentation.cjs');
const preparation = require('./channel-task-preparation.cjs');
const {createReceiveInbox}=require('./channel-receive-inbox.cjs');
// Use channel IDs emitted by inbound contexts, not extension package IDs.
const CHANNELS = new Set(['feishu', 'telegram', 'whatsapp', 'openclaw-weixin', 'wecom']);
const TERMINAL = new Set(['completed', 'failed', 'cancelled', 'interrupted']);
// Presentation only. Never change native mutation/retry/approval decisions.
// Recognize simple read pipelines the native conservative classifier rejects.
function isReadOnlyToolCall(name,args,nativeMutation) {
  if (typeof nativeMutation !== 'function') return false;
  if (nativeMutation(name,args) === false) return true;
  if (!['exec','bash'].includes(name)) return false;
  const command=args?.command??args?.cmd;
  if(typeof command!=='string'||/[;&<>\n\r`\\]/.test(command)||command.includes('$('))return false;
  const parts=[];let quote='',part='';
  for(const char of command){
    if(char===quote)quote='';
    else if(!quote&&(char==='"'||char==="'"))quote=char;
    else if(!quote&&char==='|'){if(!part.trim())return false;parts.push(part.trim());part='';continue;}
    part+=char;
  }
  if(quote||!part.trim())return false;
  parts.push(part.trim());
  return parts.length>1&&parts.every(value=>
    nativeMutation(name,{command:value})===false || /^uniq(?:\s+(?:-[cdu]+|--count|--repeated|--unique))*$/.test(value));
}
const textOf = ctx => String(ctx?.A100TaskText ?? ctx?.A100ResourceReplyText ?? ctx?.BodyForCommands ?? ctx?.CommandBody ?? ctx?.RawBody ?? ctx?.Body ?? '').trim();
const isNativeControl = text => /^(?:\/(?:help|commands|status|whoami|id|context|tools|usage|approvals|models|stop|abort|new|reset)|\/approve\s+\S+\s+(?:allow-once|allow-always|deny)|\/(?:think|thinking)\s+(?:off|minimal|low|medium|high|xhigh|max|default)|\/(?:verbose|reasoning|elevated|activation|send)\s+\S+|\/model(?:\s+[^\s]+)?|\/subagents(?:\s+(?:list|help))?)$/i.test(String(text??'').trim());
const isInteraction = text => isNativeControl(text) || Boolean(parseCommand(text)) || Boolean(i18n.resourceAction(text)) || /^(?:继续执行|继续|先清理|重新检测|continue|continue execution|clean up first|recheck|A100_RESOURCE [a-f0-9]{32} (?:CONTINUE|DEFER|RECHECK))$/i.test(String(text??'').trim());
// Only classification for intake capacity; execution still requires native authorization.
function isIntakeControl(value) {
  if(typeof value==='string')return isInteraction(value);
  let text=value?.text ?? value?.body ?? value?.message?.text ?? value?.ctx?.message?.text ?? value?.context?.message?.text ?? value?.payload?.body;
  if(text===undefined&&typeof value?.message?.content==='string'){
    try{text=JSON.parse(value.message.content)?.text;}catch{}
  }
  return isInteraction(text??'');
}
function parseCommand(text) {
  if (typeof text !== 'string' || text.length > 8192 || /[\r\n`]/.test(text)) return null;
  const value = text.trim();
  const french=i18n.taskCommand(value);if(french)return french;
  const exact = { '查看任务': 'list', '任务列表': 'list', '/tasks': 'list', 'tasks': 'list', '查看历史任务': 'history', 'task history': 'history', '停止任务': 'stop', '停止当前任务': 'stop', '停下当前任务': 'stop', 'stop task': 'stop', 'stop current task': 'stop', '恢复所有待恢复任务': 'resumeAll', '恢复全部待恢复任务': 'resumeAll', 'resume all pending tasks': 'resumeAll' };
  if (Object.hasOwn(exact,value.toLowerCase())) return { action: exact[value.toLowerCase()] };
  const history = /^(?:查看历史任务\s*|task history\s+)(?:第\s*)?([1-9]\d{0,3})(?:\s*页)?$/i.exec(value);
  if(history)return {action:'history',page:Number(history[1]??1)};
  const detail = /^(?:查看任务|view task)\s*#?([1-9]\d{0,8})$/i.exec(value);
  if(detail)return {action:'detail',number:Number(detail[1])};
  const resume=/^(?:恢复任务|resume task)\s*#?([1-9]\d{0,8})$/i.exec(value);
  if(resume)return {action:'resume',number:Number(resume[1])};
  const continuation=/^(?:继续执行任务|continue task)\s*#?([1-9]\d{0,8})$/i.exec(value);
  if(continuation)return {action:'continueHelp',number:Number(continuation[1])};
  const match = /^(取消任务|停止任务|优先执行任务|删除任务记录|cancel task|stop task|prioritize task|delete task record)\s*#?([1-9]\d{0,8})$/i.exec(value);
  if (match) return { action: /^(取消|cancel)/i.test(match[1]) ? 'cancel' : /^(停止|stop)/i.test(match[1]) ? 'stop' : /^(优先|prioritize)/i.test(match[1]) ? 'priority' : 'delete', number: Number(match[2]) };
  const supplement = /^(?:补充当前任务|supplement current task)\s*[:：]\s*(\S.*)$/i.exec(value);
  return supplement ? { action: 'supplement', text: supplement[1] } : null;
}
function createTaskManager({ file = process.env.A100_CHANNEL_TASKS_PATH || path.resolve(__dirname, '../../.upgrade/state/channel-tasks/tasks.json'), now = Date.now,
  progressMs = 300000, firstProgressMs = 60000, maxQueued = 20, maxActive = 100, maxBytes = 8 * 1024 * 1024, maxTaskBytes = 256 * 1024, maxAttachmentBytes = 16 * 1024 * 1024, maxHistoryBytes = 1024 * 1024,
  maxRecovery = 100, maxRecoveryBytes = 8 * 1024 * 1024, recoveryTtlMs = 7 * 24 * 60 * 60 * 1000, recoveryNoticeTimeoutMs = 5000,
  log = message => console.warn('[A100 channel tasks] ' + message), setTimer = setInterval, clearTimer = clearInterval } = {}) {
  const context = new AsyncLocalStorage(), ingressContext = new AsyncLocalStorage();
  const prepareIngressPool=preparation.createPreparationPool({limit:2});
  const prepareTextPool=preparation.createPreparationPool({limit:8});
  const runtime = new Map(), lanes = new Map(), childOwners = new Map();
  const announcing = new Set(),restoring=new Set(),recoveryInFlight=new Set(),bulkRestoring=new Set();
  let recoveryConfig;
  let recoveryEpoch=0;
  const handledControls=new Map();
  const pendingAdmissions=new Map();
  const preparingIngress=new Map();
  let data, loadError, closing = false, storeFailed = false, timer, adapters = {}, ingressCount = 0, managementCount = 0, pollingChildren = false;
  const language = ctx => i18n.detect(textOf(ctx),ctx?.A100TaskLanguage);
  const zh = ctx => language(ctx)==='zh';
  const say = (ctx, cn, en) => zh(ctx) ? cn : i18n.translate(en,language(ctx));
  const digest = value => createHash('sha256').update(value).digest('hex');
  function identity(ctx) {
    const channel = ctx?.A100WebTask === true ? 'webchat' : ctx?.OriginatingChannel ?? ctx?.Provider ?? ctx?.Surface;
    if (!(CHANNELS.has(channel) || (channel === 'webchat' && ctx.A100WebTask === true)) || !ctx?.SessionKey || /:(cron|subagent):/.test(ctx.SessionKey) || ctx.InputProvenance || ['system','heartbeat','room_event'].includes(ctx.InboundEventKind)) return null;
    const scope = [channel, ctx.AccountId ?? '', ctx.SessionKey];
    if (channel === 'webchat') scope.push(ctx.A100WebAgent ?? '');
    const ownerScope = digest(JSON.stringify(scope));
    const agent=ctx.A100WebAgent??ctx.AgentId??/^agent:([^:]+):/.exec(ctx.SessionKey)?.[1]??'main';
    const lane = digest(ctx.A100TaskExecutionScope??JSON.stringify([agent,ctx.SessionKey]));
    return { lane, owner: digest(JSON.stringify([ownerScope, ctx.SenderId ?? ctx.From ?? '', ctx.MessageThreadId ?? ctx.ThreadId ?? ''])) };
  }
  async function executionIdentity(ctx,cfg) {
    const id=identity(ctx);if(!id||!adapters.executionScope)return id;
    return {...id,lane:digest(await adapters.executionScope(ctx,cfg))};
  }
  function canStop(task,ctx) {
    const item=runtime.get(task.number);
    // Operator UI capabilities are closures created only after native RPC
    // validation; inbound channel text cannot manufacture these permissions.
    if(ctx.A100WebTask&&typeof ctx.A100TaskCanStop==='function')return ctx.A100TaskCanStop({task,owner:item?.ctx.A100TaskAbortOwner??{}})===true;
    return task.owner===identity(ctx)?.owner;
  }
  function save() {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const temp = file + '.' + randomBytes(6).toString('hex') + '.tmp';
    let fd;
    try {
      fd = fs.openSync(temp, 'wx', 0o600); fs.writeFileSync(fd, JSON.stringify(data)); fs.fsyncSync(fd); fs.closeSync(fd); fd = undefined;
      fs.renameSync(temp, file);
      const dir = fs.openSync(path.dirname(file), 'r'); try { fs.fsyncSync(dir); } finally { fs.closeSync(dir); }
    } finally { if (fd !== undefined) fs.closeSync(fd); try { fs.unlinkSync(temp); } catch {} }
  }
  function load() {
    if (loadError) throw loadError;
    if (data) return;
    try {
      try { data = JSON.parse(fs.readFileSync(file, 'utf8')); }
      catch (err) { if (err.code !== 'ENOENT') throw err; data = { version: 1, sequence: 0, tasks: [] }; }
      if (data.version !== 1 || !Number.isSafeInteger(data.sequence) || !Array.isArray(data.tasks) || data.tasks.some(t => !t.owner || !t.lane || !Number.isSafeInteger(t.number))) throw Error('invalid ledger');
      let changed = false;
      for (const task of data.tasks) if (!TERMINAL.has(task.state)&&task.state!=='pending_recovery') { preserveForRecovery(task,'restart');changed=true; }
      changed=expireRecovery()||changed;
      const trimmed = trimHistory();
      if (changed || trimmed) save();
    } catch (err) { data = undefined; loadError = err; throw err; }
  }
  function safePersist() { try { persist(); return true; } catch { return false; } }
  function ensureTimer() { if(!timer){timer=setTimer(tick,Math.min(10000,firstProgressMs,progressMs));timer.unref?.();} }
  const needsRecoveryNotice=t=>t.recoveryAt&&!t.recoveryNotifiedAt&&(t.state==='pending_recovery'||t.state==='interrupted');
  function hasRecoveryWork() {
    return recoveryConfig!==undefined && data?.tasks.some(t=>needsRecoveryNotice(t)&&!t.route?.A100WebTask&&t.route&&(t.recoveryNoticeAttempts??0)<3&&(!adapters.canNotify||adapters.canNotify(t.route,recoveryConfig)));
  }
  function idleTimer() {if(!runtime.size&&!hasRecoveryWork()&&![...lanes.values()].some(l=>l.reset)&&timer){clearTimer(timer);timer=undefined;}}
  function taskNote(task,item,terminal=false) {
    if(item?.ctx.A100WebTask && typeof item.ctx.A100TaskNotify==='function') {
      void notify(item.ctx,item.cfg,terminal?'':status(task,language(item.ctx)),{key:'state:'+task.number,terminal,number:task.number,remove:terminal});
    }
  }
  function rejectTask(ctx,cfg,cn,en) { const message=say(ctx,cn,en);ctx.A100TaskRejected?.(message);admitted();return notify(ctx,cfg,message); }
  function acceptTask(ctx,task) {ctx.A100TaskAccepted?.(task?{number:task.number,state:task.state}:null);admitted();}
  function persist() { try { save(); } catch (err) { closing = true; storeFailed = true; log('ledger write failed; new task execution stopped'); throw err; } }
  function bounded(operation, ms = 5000) {
    let timeout;
    const pending = Promise.resolve().then(operation);
    return Promise.race([pending, new Promise((_, reject) => { timeout = setTimeout(() => reject(Error('notification timeout')), ms); timeout.unref?.(); })]).finally(() => clearTimeout(timeout));
  }
  async function notify(ctx, cfg, message, tag = randomBytes(8).toString('hex'), delivery = {}) {
    try {
      const check=result=>{if(delivery.strict&&(result===false||result?.ok===false||result?.success===false||result?.suppressed===true||result?.deliveryStatus==='suppressed'||result?.dryRun===true))throw Error('notification not delivered');return result;};
      if (ctx.A100WebTask === true && typeof ctx.A100TaskNotify === 'function') { await bounded(()=>{const pending=Promise.resolve().then(()=>ctx.A100TaskNotify(message,tag)).then(check);delivery.track?.(pending);return pending;}); return true; }
      if (!adapters.notify) throw Error('missing notifier');
      const controller=new AbortController();
      try { await bounded(() => {const pending=Promise.resolve().then(()=>adapters.notify({ cfg, channel: ctx.OriginatingChannel ?? ctx.Provider ?? ctx.Surface,
        to: ctx.OriginatingTo ?? ctx.To ?? ctx.From, accountId: ctx.AccountId, threadId: ctx.MessageThreadId,
        requesterSessionKey: ctx.SessionKey, requesterSenderId: ctx.SenderId, content: message,
        idempotencyKey: 'a100-task:' + (typeof tag==='object'?tag.key+':'+now():tag), abortSignal:controller.signal })).then(check);delivery.track?.(pending);return pending;}, delivery.timeoutMs??5000); } finally {controller.abort();}
      return true;
    } catch { log('status delivery failed; task is not retried'); return false; }
  }
  function admitted() { const scope=ingressContext.getStore();if(scope?.admissionContext)scope.admissionContext.admitted=true;scope?.resolve(); }
  function preparationAuthorized(ctx,cfg,allowed=ctx.CommandAuthorized===true){const state=ingressContext.getStore()?.admissionContext;if(state && allowed)state.authorized={ctx,cfg};}
  async function ingress(run, options = {}) {
    // Nested adapters share one admission slot and the same release gate.
    if (ingressContext.getStore()) return run();
    // Preparation is bounded independently of the durable execution queue.
    const management = options.reserved === true || options.authorized === true && isInteraction(options.text);
    if (ingressCount >= 128 && (!management || managementCount>=8)) throw Error('A100 channel intake is busy; retry later');
    const reserved=ingressCount>=128;ingressCount++;if(reserved)managementCount++;
    const parent=ingressContext.getStore();
    let released=false;const releaseSlot=()=>{if(released)return;released=true;ingressCount--;if(reserved)managementCount--;};
    let resolve; const gate = new Promise(r => { resolve = r; });
    const complete = ingressContext.run({ beforeAdmission:options.beforeAdmission, signal:options.signal, admissionContext:options.admissionContext, resolve:()=>{releaseSlot();resolve();parent?.resolve();} }, () => Promise.resolve().then(run));
    complete.finally(() => { releaseSlot();resolve(); }).catch(() => log('channel handler failed after admission'));
    // Keep the native handler alive for its own cleanup/dedupe, but release
    // only its sequencing gate once the task is durably admitted.
    return Promise.race([complete, gate]);
  }
  // Prepare channel media concurrently, but admit ordinary messages in their
  // original receive order. Only explicitly recognized controls may pass them;
  // native authentication and command authorization still run in the handler.
  async function prepareIngress(key,run,options={}) {
    const previous=preparingIngress.get(key)??Promise.resolve();
    let release;
    const own=new Promise(resolve=>{release=resolve;});
    const ordered=previous.then(()=>own);
    if(!options.reserved)preparingIngress.set(key,ordered);
    const controller=new AbortController();
    const signal=options.signal?AbortSignal.any([controller.signal,options.signal]):controller.signal;
    let finishPreparation;
    const prepared=new Promise(resolve=>{finishPreparation=resolve;});
    let expired=false,timer;
    let admission;
    const admissionContext={};
    const beforeAdmission=ctx=>admission??=(async()=>{
      if(expired)throw Error('Channel message preparation expired before task admission');
      signal.throwIfAborted();
      // Later model execution and replies are outside the preparation deadline.
      // Preparation has finished. Waiting for an earlier ordinary message is
      // queue time, not another media-preparation timeout.
      clearTimeout(timer);
      finishPreparation();
      if(!isInteraction(textOf(ctx)))await previous;
      if(expired)throw Error('Channel message preparation expired before task admission');
      signal.throwIfAborted();
      // Native debouncers may retain this async scope after preparation ends.
      // Consume its gate once; the preparation controller must never cancel
      // the eventual model run or a combined native message.
      const scope=ingressContext.getStore();
      if(scope){scope.signal=undefined;scope.beforeAdmission=undefined;}
    })();
    try {
      // Exit any outer debounce admission scope: each received message needs
      // its own gate, including when several messages share a debounce flush.
      const intake=()=>{
        if(expired)throw Error('Channel message preparation expired before starting');
        return ingressContext.exit(()=>ingress(run,{...options,beforeAdmission,signal,admissionContext}));
      };
      // Bound media preparation on ARM; local controls use neither this pool
      // nor the ordinary message-order gate.
      const pending=options.reserved?intake():new Promise((resolve,reject)=>{
        (options.media === false ? prepareTextPool : prepareIngressPool)(async()=>{
          const work=intake();work.then(resolve,reject);
          // Release the download slot before waiting for an earlier message
          // to be admitted; other chats must not wait on this chat's order.
          await Promise.race([prepared,work.then(()=>{},()=>{})]);
        },signal).catch(reject);
      });
      await Promise.race([pending,new Promise((_,reject)=>{
        timer=setTimeout(()=>{expired=true;reject(Error('Channel message preparation timed out'));},options.timeoutMs??300000);
        timer.unref?.();
      })]);
    } catch(err) {
      if(!options.signal?.aborted && admissionContext?.authorized && !admissionContext.admitted){
        const {ctx,cfg}=admissionContext.authorized;
        if(await notify(ctx,cfg,say(ctx,'消息准备失败，任务尚未接收，请稍后重新发送。','Message preparation failed. The task was not accepted; send it again later.'),undefined,{strict:true}))err.a100AdmissionRejected=true;
      }
      log('channel preparation failed: '+i18n.redact(err?.message??err));
      throw err;
    } finally {
      clearTimeout(timer);controller.abort();release();
      if(preparingIngress.get(key)===ordered)ordered.then(()=>{
        if(preparingIngress.get(key)===ordered)preparingIngress.delete(key);
      });
    }
  }
  // Some native transports enqueue into their debouncer before calling run().
  // Finish their ordered preparation first, without changing native merging.
  async function prepareAdmission(ctx) {await ingressContext.getStore()?.beforeAdmission?.(ctx);}
  function laneFor(id) {
    let lane = lanes.get(id);
    if (!lane) { lane = { current: null, queue: [], frozen:0 }; lanes.set(id, lane); }
    return lane;
  }
  function trimHistory() {
    const completed = data.tasks.filter(t => TERMINAL.has(t.state)).sort((a,b)=>(a.endedAt??a.createdAt)-(b.endedAt??b.createdAt)||a.number-b.number);
    const remove = new Set(completed.slice(0, Math.max(0, completed.length - 100)).map(t => t.number));
    data.tasks = data.tasks.filter(t => !remove.has(t.number));
    let changed=remove.size>0;
    let bytes=0;for(const task of completed.reverse()){if(remove.has(task.number)||!task.request)continue;const size=Buffer.byteLength(task.request);if(bytes+size>maxHistoryBytes){delete task.request;task.requestOmitted=true;changed=true;}else bytes+=size;}
    return changed;
  }
  function rememberNativeRecovery(task) {
    const key=task.nativeSessionKey??task.route?.SessionKey,sessionId=task.nativeSessionId;
    if(!key||!sessionId||!task.modelStarted)return;
    data.nativeRecovery??={};data.nativeRecovery[digest(key+'\n'+sessionId)]={at:now(),runIds:task.nativeRunIds??[]};
    const keys=Object.keys(data.nativeRecovery).sort((a,b)=>data.nativeRecovery[a].at-data.nativeRecovery[b].at);
    for(const old of keys.slice(0,Math.max(0,keys.length-1000)))delete data.nativeRecovery[old];
  }
  function preserveForRecovery(task,reason) {
    rememberNativeRecovery(task);
    const recoverable=['queued','waiting_resource'].includes(task.state)&&task.saved&&!task.modelStarted;
    task.state=recoverable?'pending_recovery':'interrupted';task.reason=reason;task.recoveryAt=now();
    if(recoverable){task.recoveryExpiresAt??=now()+recoveryTtlMs;delete task.endedAt;}
    else {task.endedAt=now();delete task.saved;}
    delete task.resourceToken;delete task.resourceExpiresAt;delete task.resourceHardBlocked;delete task.recoveryNotifiedAt;
    delete task.recoveryNoticeAttempts;delete task.recoveryNoticeNextAt;
  }
  function expireRecovery() {
    let changed=false;
    for(const task of data.tasks)if(task.state==='pending_recovery'&&now()>task.recoveryExpiresAt){
      task.state='interrupted';task.reason='recovery-expired';task.endedAt=now();delete task.saved;changed=true;
    }
    return changed;
  }
  async function announceOwner(ctx,cfg,owner) {
    if(closing)return;
    const tasks=data.tasks.filter(t=>t.owner===owner&&needsRecoveryNotice(t)&&(t.recoveryNoticeAttempts??0)<3&&now()>=(t.recoveryNoticeNextAt??0));
    if(!tasks.length||announcing.has(owner)||recoveryInFlight.has(owner))return;
    announcing.add(owner);
    try{
      const generations=new Map(tasks.map(t=>[t,t.recoveryAt])),epoch=recoveryEpoch;
      for(const t of tasks){t.recoveryNoticeAttempts=(t.recoveryNoticeAttempts??0)+1;t.recoveryNoticeNextAt=now()+(t.recoveryNoticeAttempts===1?30000:120000);}
      if(!safePersist())return;
      const waiting=tasks.filter(t=>t.state==='pending_recovery').length,interrupted=tasks.length-waiting;
      const languageCtx={...ctx,A100TaskLanguage:tasks.at(-1).route?.A100TaskLanguage??ctx.A100TaskLanguage};
      let recorded=false;
      const delivered=()=>{if(recorded||closing||epoch!==recoveryEpoch)return;recorded=true;for(const t of tasks)if(needsRecoveryNotice(t)&&t.recoveryAt===generations.get(t))t.recoveryNotifiedAt=now();safePersist();};
      if(await notify(ctx,cfg,say(languageCtx,`服务已恢复：${waiting} 个任务待恢复，${interrupted} 个任务已中断。回复“查看任务”处理。`,`Service restored: ${waiting} task(s) awaiting recovery, ${interrupted} interrupted. Reply “tasks” to review.`),'recovery:'+owner+':'+tasks.map(t=>t.number+'@'+t.recoveryAt).join(','),{strict:true,track:pending=>{
        recoveryInFlight.add(owner);
        pending.then(delivered,()=>{}).finally(()=>{recoveryInFlight.delete(owner);idleTimer();});
      },timeoutMs:recoveryNoticeTimeoutMs})){
        delivered();
      }
    }finally{announcing.delete(owner);idleTimer();}
  }
  async function announceRecovery(cfg) {
    try{load();recoveryConfig=cfg;if(!closing&&hasRecoveryWork())ensureTimer();const owners=new Set();for(const task of data.tasks){if(closing)break;if(owners.has(task.owner)||!task.route||task.route.A100WebTask)continue;owners.add(task.owner);if(adapters.canNotify&&!adapters.canNotify(task.route,cfg))continue;await announceOwner(task.route,cfg,task.owner);}idleTimer();}
    catch{log('recovery notice unavailable; task records remain unchanged');}
  }
  async function announceWebRecovery({sessionKey,agentId,cfg,notify:send}) {
    try{
      load();const owners=new Set();
      for(const task of data.tasks){const route=task.route;
        if(!route?.A100WebTask||route.SessionKey!==sessionKey||route.A100WebAgent!==agentId||owners.has(task.owner))continue;
        owners.add(task.owner);await announceOwner({...route,A100TaskNotify:send},cfg,task.owner);
      }
    }catch{log('browser recovery notice unavailable');}
  }
  function completeTask(task, state, settlePending = true) {
    if (TERMINAL.has(task.state)) return;
    if(task.stageStartedAt!=null)log(`task ${task.number} end=${state} stage=${task.stage} elapsedMs=${Math.max(0,now()-task.stageStartedAt)}`);
    task.state = state; task.endedAt = now(); delete task.resourceToken; delete task.resourceHardBlocked;
    const item = runtime.get(task.number);
    if(item) {
      task.replyOutcome={nativeFinished:item.nativeFinished===true,missingReply:task.reason==='missing-reply',
        answerSent:item.replyDelivery?.answerSent===true,blockSent:item.replyDelivery?.blockSent===true,
        observedDelivery:item.observedReplyDelivery===true,intentionalSilence:item.intentionalSilence===true,
        finalCount:item.finalReplyCount??0};
      log(`task ${task.number} outcome=${JSON.stringify({state,reason:task.reason??null,runIds:task.nativeRunIds??[],...task.replyOutcome})}`);
      if(task.reason==='missing-reply'&&!item.missingReplyNotified){
        item.missingReplyNotified=true;
        void notify(item.ctx,item.cfg,missingReplyText(item.ctx),'missing-reply:'+task.number,{strict:true});
      }
    }
    delete task.request;delete task.saved;
    item?.resolveFinished?.(); item?.off?.(); runtime.delete(task.number);
    for (const [key, owner] of childOwners) if (owner === task.number) childOwners.delete(key);
    const lane = laneFor(task.lane);
    if (lane.current === task.number) lane.current = null;
    lane.queue = lane.queue.filter(n => n !== task.number);
    taskNote(task,item,true);
    trimHistory(); safePersist(); if(settlePending&&(state==='cancelled'||state==='interrupted'))item?.resolve?.({cancelled:true});
    pump(task.lane);
    idleTimer();
  }
  function clearTaskResource(task,item) {
    if(task?.resourceToken && item?.ctx)adapters.clearResource?.(item.ctx,task.resourceToken);
  }
  function expireTaskResource(task,item) {
    clearTaskResource(task,item);completeTask(task,'interrupted');
    void notify(item.ctx,item.cfg,say(item.ctx,`${title(task,item.ctx)}：资源确认已过期，任务未执行。需要时请重新提交。`,`${title(task,item.ctx)}: resource confirmation expired. The task did not run; resubmit if needed.`));
  }
  function executionMs(task, at = task.endedAt ?? now()) {
    return Math.max(0, at - (task.startedAt ?? at) - (task.pausedMs ?? 0) - (task.resourceWaitAt == null ? 0 : at - task.resourceWaitAt));
  }
  const presentation=createTaskPresentation({now,tasks:()=>data?.tasks??[],laneFor,executionMs,stageName});
  const status=(task,language)=>presentation.status(task,language);
  const title=(task,ctx)=>taskTitle(task,language(ctx));
  const taskTag=(task,suffix='state',extra={})=>({key:suffix+':'+task.number,number:task.number,...extra});
  function selectedCommand(command,ctx,id) {
    if(!command.number)return command;
    const task=presentation.resolve(id.owner,command.number);
    return task?{...command,number:task.number}:null;
  }
  const staleSelection=(ctx,cfg)=>notify(ctx,cfg,say(ctx,'任务列表已变化或尚未查看，请回复“查看任务”后再操作；历史任务请先回复“查看历史任务”。','The task list changed or has not been viewed. Reply “tasks” before acting, or “task history” for past tasks.'));
  function setStage(task,stage) {
    if(task.stage===stage)return;
    const previous=task.stage,elapsed=task.stageStartedAt==null?0:Math.max(0,now()-task.stageStartedAt);
    task.stage=stage;task.stageStartedAt=now();
    log(`task ${task.number} stage=${stage}${previous?' previous='+previous+' elapsedMs='+elapsed:''}`);
  }
  function stageName(task,locale) { const language=locale===true||locale==='zh';const value=task.state==='stopping'?(language?'等待停止完成':'waiting for stop'):task.state==='background'?(language?'后台子任务':'background subtasks'):task.stage==='preparing'?(language?'准备执行':'preparing'):task.stage==='cleanup'?(language?'结束处理中':'finishing'):task.stage==='delivery'?(language?'回复发送中':'sending reply'):task.stage==='tool'?(language?'工具执行中':'tool execution'):(language?'模型处理中':'model processing');return i18n.translate(value,typeof locale==='boolean'?(locale?'zh':'en'):locale); }
  function finishWork(task,item,state) {
    if(TERMINAL.has(task.state))return;
    state=resultState(task,item,state);
    if(state==='failed'&&!task.failureCode)task.failureCode=task.deliveryFailed?'delivery':'execution';
    item.attachmentBytes=0;
    if(item.children.size){
      item.mainDone=true;item.mainState=state;task.state=state==='cancelled'?'stopping':'background';task.mainEndedAt=now();
      const lane=laneFor(task.lane);if(lane.current===task.number)lane.current=null;
      safePersist();taskNote(task,item);pump(task.lane);
    }else completeTask(task,state,false);
  }
  async function execute(task, item) {
    try {
      if (recovery.validate(task.saved)) throw Object.assign(Error('Saved attachment changed or is unavailable'), {
        a100TaskReason:'附件已变化或不可用，请重新上传。',a100TaskReasonEn:'The attachment changed or is unavailable. Upload it again.'
      });
      if (item.wasQueued && adapters.revalidate) {
        const current = await adapters.revalidate(item.ctx,item.cfg,item.pin);
        if(item.controller.signal.aborted)throw Object.assign(Error('Task stopped'),{name:'AbortError'});
        item.cfg=current??item.cfg;
      }
      const result = await context.run({ task, item, restoredInput:item.restoredInput }, ()=>item.run(item.cfg));
      recordOutcome(task,item,result);
      if (task.state === 'waiting_resource') { item.resolve(result); return; }
      const stopped=task.state==='stopping';
      finishWork(task,item,stopped?'cancelled':item.failed?'failed':'completed');
      if(stopped&&!item.children.size)void notify(item.ctx,item.cfg,say(item.ctx,`已停止：${title(task,item.ctx)} · ${duration(executionMs(task),true,'run')}。已完成的操作不会回滚。`,`Stopped: ${title(task,item.ctx)} · ${duration(executionMs(task),language(item.ctx),'run')}. Completed actions were not rolled back.`));
      item.resolve(result);
    } catch (err) {
      // Cancel not-yet-started children as well; never release a running child
      // merely because its parent failed. Its native cleanup must settle.
      item.controller.abort();
      const stopped = task.state === 'stopping' && isAbortError(err);
      if(!stopped)task.failureCode=err.a100TaskReason?'precondition':'execution';
      finishWork(task,item,stopped?'cancelled':err.a100TaskReason?'interrupted':'failed');
      void notify(item.ctx, item.cfg, stopped
        ? say(item.ctx,`已停止：${title(task,item.ctx)} · ${duration(executionMs(task),true,'run')}。已完成的操作不会回滚。`,`Stopped: ${title(task,item.ctx)} · ${duration(executionMs(task),language(item.ctx),'run')}. Completed actions were not rolled back.`)
        : say(item.ctx, `${title(task,item.ctx)}：未完成 · ${duration(executionMs(task),true,'run')}。${err.a100TaskReason??'请核对结果后再决定是否重新提交。'}`, `${title(task,item.ctx)}: not completed · ${duration(executionMs(task),language(item.ctx),'run')}. ${i18n.translate(err.a100TaskReasonEn??'Check results before resubmitting.',language(item.ctx))}`));
      if(stopped)item.resolve({cancelled:true});else item.reject(err);
    } finally {
      // A same-process Gateway restart must not overlap work that has not drained.
      item.mainSettled=true;item.resolveDrain?.();releaseDetached(task,item);
    }
  }
  function observeDelivery(result) {const scope=context.getStore();if(scope)recordOutcome(scope.task,scope.item,result);}
  function observeDispatch(dispatcher) {
    const queued=dispatcher.getQueuedCounts(),failed=dispatcher.getFailedCounts?.()??{},cancelled=dispatcher.getCancelledCounts?.()??{};
    const counts={};
    for(const kind of ['tool','block','final'])counts[kind]=Math.max(0,(queued[kind]??0)-(failed[kind]??0)-(cancelled[kind]??0));
    observeDelivery({counts,failedCounts:failed,cancelledCounts:cancelled});
  }
  function recordOutcome(task,item,result) {
    if(result?.kind==='failed-retryable'||result?.error)item.failed=true;
    if(result?.a100MissingReplyNoticeSent===true)item.missingReplyNotified=true;
    if(result?.a100IntentionalSilence===true)item.intentionalSilence=true;
    if(result?.observedReplyDelivery===true)item.observedReplyDelivery=true;
    if(result?.sendPolicyDenied===true||result?.sourceReplyDeliveryMode==='message_tool_only'||result?.beforeAgentRunBlocked===true)item.replyExempt=true;
    if(result?.noVisibleReplyFallbackEligible===true)item.missingReplyEligible=true;
    if(Number.isSafeInteger(result?.counts?.final)&&result.counts.final>0)item.finalReplyCount=Math.max(item.finalReplyCount??0,result.counts.final);
    const counts=result?.failedCounts;
    if((counts?.tool??0)>0||(counts?.block??0)>0)task.deliveryWarning=true;
    if((counts?.final??0)>0){
      if((result?.counts?.final??0)>0){task.deliveryWarning=true;item.deliveryFailed=false;}
      else item.deliveryFailed=true;
    }else if((result?.counts?.final??0)>0)item.deliveryFailed=false;
    if((result?.cancelledCounts?.final??0)>0){
      if((result?.counts?.final??0)>0)task.deliveryWarning=true;
      else item.deliveryFailed=true;
    }
  }
  function resultState(task,item,state) {
    if(state!=='completed')return state;
    if(item.failed||item.finalReplyFailed){task.failureCode='execution';return 'failed';}
    // A successfully sent error notice is not delivery of the answer itself.
    const receipt=item.replyDelivery;
    if(receipt?.answerSent&&receipt.answerFailed)item.deliveryFailed=false;
    else if(receipt?.answerFailed)item.deliveryFailed=true;
    if(receipt?.answerFailed||receipt?.noticeFailed)task.deliveryWarning=true;
    if(item.deliveryFailed){task.deliveryFailed=true;task.reason='delivery-failed';task.failureCode='delivery';return 'failed';}
    // Only native evidence of a missing reply can fail an otherwise successful
    // run. Zero counters alone include legitimate silent/control turns.
    // Registered children may still produce the answer; decide after they end.
    const hasDeliveredAnswer=receipt?.answerSent||receipt?.blockSent||!receipt&&(item.finalReplyCount??0)>0;
    if(!item.children.size&&item.missingReplyEligible&&!item.intentionalSilence&&!item.replyExempt&&!item.observedReplyDelivery&&!hasDeliveredAnswer){
      task.reason='missing-reply';task.failureCode='missing_reply';return 'failed';
    }
    return state;
  }
  function missingReplyText(ctx) {
    return say(ctx,'本次任务已结束，但未生成有效回复，无法确认任务完成。请核对已执行的操作后再决定是否重试。',
      'This run ended without a usable reply, so task completion could not be confirmed. Review any actions already performed before deciding whether to retry.');
  }
  function releaseDetached(task,item) {
    if(item.detached && item.mainSettled && !item.children.size && runtime.get(task.number)===item){
      runtime.delete(task.number);const lane=laneFor(task.lane);
      if(lane.current===task.number)lane.current=null;
      lane.queue=lane.queue.filter(n=>n!==task.number);item.resolveFinished?.();pump(task.lane);
      idleTimer();
    }
  }
  function pump(id) {
    if (closing) return;
    const lane = laneFor(id);
    if (lane.current !== null || lane.frozen) return;
    const number = lane.queue[0]; if (number === undefined) { lanes.delete(id); return; }
    const task = data.tasks.find(t => t.number === number), item = runtime.get(number);
    if (!task || !item || !item.ready) return;
    lane.queue.shift(); lane.current = number; task.state = 'running'; task.startedAt = now(); item.nextNoticeAt = task.startedAt + firstProgressMs; setStage(task,'preparing');
    try { persist(); } catch (err) { completeTask(task,'interrupted');item.resolve({cancelled:true});return; }
    if (item.wasQueued) void notify(item.ctx, item.cfg, say(item.ctx, `开始执行：${title(task,item.ctx)} · ${duration(now()-task.createdAt,true,'wait')}。`, `Starting: ${title(task,item.ctx)} · ${duration(now()-task.createdAt,language(item.ctx),'wait')}.`), taskTag(task));
    void execute(task, item);
  }
  function tick() {
    for(const lane of lanes.values())if(lane.reset && now()>=lane.reset.nextNoticeAt){
      lane.reset.nextNoticeAt=now()+progressMs;
      void notify(lane.reset.ctx,lane.reset.cfg,resetText(lane.reset,lane.reset.ctx));
    }
    if(!closing&&hasRecoveryWork())void announceRecovery(recoveryConfig);
    if(!pollingChildren && adapters.childStatus && childOwners.size){pollingChildren=true;void pollChildren().catch(()=>log('child status unavailable')).finally(()=>pollingChildren=false);}
    try { for (const [number, item] of runtime) {
      const task = data.tasks.find(t => t.number === number);
      if (!task) continue;
      if (task.state === 'waiting_resource' && !item.resolving && now() > task.resourceExpiresAt) {
        expireTaskResource(task,item);
      } else if (item.cleanupWaits?.size) {
        const since=Math.min(...item.cleanupWaits.values());
        if(now()>=Math.max(since+30000,item.nextCleanupNoticeAt??0)){
          item.nextCleanupNoticeAt=now()+progressMs;
          void notify(item.ctx,item.cfg,say(item.ctx,`${title(task,item.ctx)} · ${duration(executionMs(task),true,'run')}。仍在等待上一轮清理完成，同一会话的后续任务保持排队；可查看任务，其他会话不受影响。`,`${title(task,item.ctx)} · ${duration(executionMs(task),language(item.ctx),'run')}. Still waiting for the previous run to finish cleanup. Later tasks in this conversation remain queued; task status and other conversations remain available.`),taskTag(task));
        }
      } else if (['running','stopping','background'].includes(task.state) && now() >= item.nextNoticeAt) {
        item.nextNoticeAt = now() + progressMs;
        void notify(item.ctx,item.cfg,say(item.ctx,`${title(task,item.ctx)} · ${duration(executionMs(task),true,'run')} · ${stageName(task,true)}。`,`${title(task,item.ctx)} · ${duration(executionMs(task),language(item.ctx),'run')} · ${stageName(task,language(item.ctx))}.`),{key:'state:'+number,number});
      }
    } } catch {safePersist();log('task timer failed; new work remains blocked');}
  }
  function makeItem(ctx,cfg,work,wasQueued,attachmentBytes=0) {
    let resolve,reject,resolveDrain,resolveFinished;
    const done=new Promise((a,b)=>{resolve=a;reject=b;});done.catch(()=>{});
    const item={ctx,cfg,run:work,done,resolve,reject,controller:new AbortController(),sessions:new Set(),children:new Set(),webRunIds:new Set([String(ctx.MessageSid??'')]),attachmentBytes,ready:false,wasQueued,nextNoticeAt:Infinity,
      drained:new Promise(r=>resolveDrain=r),finished:new Promise(r=>resolveFinished=r)};
    item.resolveDrain=resolveDrain;item.resolveFinished=resolveFinished;return item;
  }
  async function startQueuedTask(task,item) {
    try {
      if(item.controller.signal.aborted||closing||runtime.get(task.number)!==item||task.state!=='queued')return;
      if(item.wasQueued){
        const blocker=queueBlocker(task,item.ctx);
        const lane=laneFor(task.lane),current=data.tasks.find(t=>t.number===lane.current);
        const finishing=current?.state==='stopping'||runtime.get(lane.current)?.cleanupWaits?.size;
        await notify(item.ctx,item.cfg,(blocker?blocker+'\n':'')+say(item.ctx,`已排队：${title(task,item.ctx)}\n排在第${lane.queue.indexOf(task.number)+1}位 · ${duration(now()-task.createdAt,true,'wait')}\n${finishing?'上一任务仍在结束处理中，完成后再执行。\n':''}回复“查看任务”可查看或调整顺序。`,`Queued: ${title(task,item.ctx)}\nPosition ${lane.queue.indexOf(task.number)+1} · ${duration(now()-task.createdAt,language(item.ctx),'wait')}\n${finishing?i18n.translate('The previous task is finishing cleanup; this task will start afterward.\n',language(item.ctx)):''}Reply “tasks” to view or change the order.`),taskTag(task));
      }
      if(item.controller.signal.aborted||closing||runtime.get(task.number)!==item||task.state!=='queued')return;
      item.ready=true;pump(task.lane);
    } catch(err) {
      if(item.controller.signal.aborted||runtime.get(task.number)!==item||task.state!=='queued')return;
      completeTask(task,'interrupted');
      void notify(item.ctx,item.cfg,say(item.ctx,'任务保存失败，未开始执行，请重新发送。','Task saving failed. No task was started; send it again.'));
    }
  }
  async function resumeTask(command,ctx,cfg,id,work,{batch=false}={}) {
    const decline=(reason,cn,en,reject=false)=>batch?{queued:false,reason}:reject?rejectTask(ctx,cfg,cn,en):notify(ctx,cfg,say(ctx,cn,en));
    if(ctx.CommandAuthorized!==true)return decline('unauthorized','当前账号没有任务管理权限。','This account is not authorized to manage tasks.');
    const task=data.tasks.find(t=>t.owner===id.owner&&t.number===command.number);
    if(task?.reason==='recovery-expired')return decline('expired','任务恢复期限已过，请重新提交任务。','The task recovery period has expired. Resubmit the task.');
    if(!task||task.state!=='pending_recovery')return decline('changed','该任务不可直接恢复。请查看任务；已执行的任务需先核对结果再重新提交。','This task cannot be resumed. Check its status; review the results of started tasks before resubmitting.');
    if(restoring.has(task.number))return decline('busy','正在恢复该任务，请稍候。','This task is being restored. Please wait.');
    if(closing)return decline('unavailable','服务正在重启或记录不可写，请稍后恢复任务。','The service is restarting or task records are not writable. Resume the task later.',true);
    const problem=recovery.validate(task.saved);
    if(problem)return decline(problem,problem==='attachment'?'原任务附件已失效或发生变化，请重新发送附件和任务。':'缺少原始任务内容，请重新提交任务。',problem==='attachment'?'The original attachment is missing or changed. Resend the attachment and task.':'The original task content is unavailable. Resubmit the task.');
    let lane=laneFor(id.lane);const active=data.tasks.filter(t=>!TERMINAL.has(t.state)&&t.state!=='pending_recovery');
    if(lane.queue.length>=maxQueued||active.length>=maxActive)return decline('capacity','等待任务过多，请稍后恢复。','The task queue is full. Resume later.');
    restoring.add(task.number);
    try {
      const restored=recovery.input(ctx,task.saved);
      const current=adapters.revalidate?await bounded(()=>adapters.revalidate(restored,cfg,task.pin)):cfg;
      if(closing)return decline('unavailable','服务正在重启或记录不可写，请稍后恢复任务。','The service is restarting or task records are not writable. Resume the task later.',true);
      if(task.state!=='pending_recovery'||now()>task.recoveryExpiresAt)return decline('changed','任务状态已变化，请重新查看任务。','The task status changed. Check your tasks again.');
      lane=laneFor(id.lane);
      if(lane.queue.length>=maxQueued||data.tasks.filter(t=>!TERMINAL.has(t.state)&&t.state!=='pending_recovery').length>=maxActive)return decline('capacity','等待任务过多，请稍后恢复。','The task queue is full. Resume later.');
      // Each restored browser run needs its own native idempotency/abort ID.
      // The bulk command itself is acknowledged and finishes independently.
      const recoveryRunId=batch?'a100-recovery-'+randomBytes(16).toString('hex'):undefined;
      if(recoveryRunId)restored.MessageSid=recoveryRunId;
      const item=makeItem(restored,current,work,lane.current!==null||lane.queue.length>0||lane.frozen>0,Buffer.byteLength(JSON.stringify(task.saved.content)));
      item.pin=task.pin;item.restoredInput=task.saved;item.recoveryRunId=recoveryRunId;
      const before={...task};
      // Admission is explicit and durable; no old approval or runtime callback is reused.
      task.lane=id.lane;task.state='queued';task.resumeMessageIds=[...(task.resumeMessageIds??[]),String(ctx.MessageSid??'')].slice(-20);
      task.resumeRequestedAt=now();delete task.endedAt;delete task.startedAt;delete task.resourceWaitAt;delete task.pausedMs;
      runtime.set(task.number,item);lane.queue.push(task.number);
      try{persist();}catch{
        runtime.delete(task.number);lane.queue=lane.queue.filter(n=>n!==task.number);
        for(const key of Object.keys(task))delete task[key];Object.assign(task,before);
        return decline('storage','恢复任务保存失败，未执行，请检查磁盘后重试。','The resumed task could not be saved and was not run. Check disk space and retry.',true);
      }
      ensureTimer();
      if(!batch){
        acceptTask(ctx,task);
        void notify(ctx,cfg,say(ctx,`已重新排队：${title(task,ctx)}。执行前将重新检测资源。`,`Queued again: ${title(task,ctx)}. Resources will be checked before execution.`),taskTag(task));
      }
      item.ready=true;pump(id.lane);
      return batch?{queued:true}:item.done;
    } catch(err){return decline('configuration',err.a100TaskReason??'恢复检查未通过，请查看配置后重试。',err.a100TaskReasonEn??'Recovery checks failed. Check configuration and retry.');}
    finally{restoring.delete(task.number);}
  }
  async function resumeAll(ctx,cfg,id,work) {
    if(bulkRestoring.has(id.owner)){acceptTask(ctx);return notify(ctx,cfg,say(ctx,'正在恢复待恢复任务，请稍候。','Pending tasks are being restored. Please wait.'));}
    const candidates=data.tasks.filter(t=>t.owner===id.owner&&t.state==='pending_recovery').sort((a,b)=>a.createdAt-b.createdAt||a.number-b.number);
    if(!candidates.length){acceptTask(ctx);return notify(ctx,cfg,say(ctx,'当前没有待恢复任务。','There are no pending tasks to resume.'));}
    bulkRestoring.add(id.owner);
    let queued=0;const skipped=new Map();
    const count=reason=>skipped.set(reason,(skipped.get(reason)??0)+1);
    try {
      // The command receipt was persisted by run() before reaching here.
      // Release intake before slow validation; this is not a success count.
      acceptTask(ctx);
      await notify(ctx,cfg,say(ctx,'正在检查待恢复任务，完成后将告知结果。','Checking pending tasks. A summary will follow.'));
      for(let index=0;index<candidates.length;index++){
        const result=await resumeTask({number:candidates[index].number},ctx,cfg,id,work,{batch:true});
        if(result.queued)queued++;else count(result.reason);
        if(['storage','unavailable'].includes(result.reason)){
          for(let remaining=index+1;remaining<candidates.length;remaining++)count(result.reason);
          break;
        }
      }
      // The summary reports durable admissions, not successful execution.
      const reasons={attachment:['附件失效','attachment unavailable'],missing:['原始内容缺失','original content unavailable'],configuration:['配置检查未通过','configuration check failed'],capacity:['队列已满','queue full'],busy:['正在恢复','already being restored'],changed:['任务状态已变化','task state changed'],expired:['恢复期限已过','recovery expired'],storage:['记录保存失败','record save failed'],unavailable:['服务暂不可用','service unavailable'],unauthorized:['没有操作权限','not authorized']};
      const details=[...skipped].map(([reason,n])=>`${i18n.translate((reasons[reason]??reasons.changed)[zh(ctx)?0:1],language(ctx))} ${n}${zh(ctx)?'项':''}`).join(zh(ctx)?'，':', ');
      const failed=candidates.length-queued;
      return notify(ctx,cfg,say(ctx,
        `${queued?'已将 '+queued+' 项待恢复任务加入队列，按顺序执行。':'未恢复任何任务。'}${failed?'未恢复 '+failed+' 项：'+details+'。':''}回复“查看任务”查看。`,
        `${queued?i18n.format('{0} pending task(s) added to the queue in order.',[queued],language(ctx)):i18n.translate('No tasks were resumed.',language(ctx))}${failed?i18n.format(' {0} not resumed: {1}.',[failed,details],language(ctx)):''} Reply “tasks” to check.`));
    } finally {bulkRestoring.delete(id.owner);}
  }
  function resetText(reset,ctx) {
    const elapsed=duration(now()-reset.at,language(ctx),'wait');
    return say(ctx,
      `正在创建新会话 · ${elapsed}。${reset.phase==='cleanup'?'等待上一任务结束处理，完成后会通知你。':'正在确认会话重置结果，完成后会通知你。'}`,
      i18n.format(reset.phase==='cleanup'
        ? 'Creating a new conversation · {0}. Waiting for the previous task to finish cleanup. You will be notified when ready.'
        : 'Creating a new conversation · {0}. Confirming the reset result. You will be notified when ready.',[elapsed],language(ctx)));
  }
  function queueBlocker(id,ctx) {
    const lane=lanes.get(id.lane);if(!lane)return '';
    if(lane.reset)return resetText(lane.reset,ctx);
    const current=data.tasks.find(t=>t.number===lane.current);
    if(!current || current.owner===id.owner)return '';
    // Other owners share execution, never their title, history or permissions.
    return say(ctx,'同一会话的其他入口正在处理任务，结束后按顺序执行。','Another entry point is processing a task in this conversation. Queued tasks will run after it finishes.');
  }
  async function control(command, ctx, cfg, id) {
    if (ctx.CommandAuthorized !== true) return notify(ctx,cfg,say(ctx,'当前账号没有任务管理权限。','This account is not authorized to manage tasks.'));
    const mine = data.tasks.filter(t => t.owner === id.owner);
    const active = mine.filter(t => !TERMINAL.has(t.state));
    const task = command.number ? mine.find(t => t.number === command.number)
      : command.action==='stop' && ctx.A100WebTask && typeof ctx.A100TaskCanStop==='function'
        ? data.tasks.find(t=>t.lane===id.lane&&['running','waiting_resource','stopping'].includes(t.state))??active.find(t=>t.state==='background')
        : active.find(t => ['running','waiting_resource'].includes(t.state))??active.find(t=>t.state==='stopping');
    if (command.action === 'list' || command.action === 'history') {
      await presentation.show(id.owner,language(ctx),command.action==='history',Math.max(1,command.page??1),message=>notify(ctx,cfg,[command.action==='list'?queueBlocker(id,ctx):'',message].filter(Boolean).join('\n\n'),undefined,{strict:true}));return;
    }
    if (!task) {
      if(command.action==='stop'&&typeof ctx.A100TaskStop==='function') {
        const result=await ctx.A100TaskStop();
        if(result?.aborted)return notify(ctx,cfg,say(ctx,'已请求停止当前任务。','The current task was requested to stop.'));
        if(result?.unauthorized)return notify(ctx,cfg,say(ctx,'当前账号没有停止该任务的权限。','This account is not authorized to stop this task.'));
      }
      return notify(ctx,cfg,say(ctx,'未找到你的对应任务，请回复“查看任务”。','Task not found. Reply “tasks” to check your tasks.'));
    }
    if(command.action==='continueHelp') {
      const help=task.state==='queued'
        ? say(ctx,'该任务正在排队，会自动执行；需要调整顺序，请使用“优先执行任务”。','This task is queued and will run automatically. Use “prioritize task” to change its order.')
        : task.state==='pending_recovery'
          ? say(ctx,`该任务待恢复，请回复“恢复任务${command.displayNumber}”。`,`This task is awaiting recovery. Reply “resume task ${command.displayNumber}”.`)
          : task.state==='waiting_resource'
            ? say(ctx,'该任务等待资源确认，请按原资源提示操作；可回复“重新检测”。','This task is waiting for resource confirmation. Follow its resource notice or reply “recheck”.')
            : ['running','background','stopping'].includes(task.state)
              ? say(ctx,'该任务仍在处理，无需重复继续。请回复“查看任务”了解状态。','This task is still being processed. No resume is needed. Reply “tasks” for its status.')
              : say(ctx,'该任务已结束，不能直接继续。请先核对结果，需要时重新提交。','This task has ended and cannot be continued directly. Review its results and resubmit if needed.');
      return notify(ctx,cfg,help);
    }
    if(command.action==='stop'&&!canStop(task,ctx))return notify(ctx,cfg,say(ctx,'当前账号没有停止该任务的权限。','This account is not authorized to stop this task.'));
    if(command.action==='detail')return notify(ctx,cfg,status(task,language(ctx))+'\n'+(task.request??task.summary??'')+(task.requestOmitted?say(ctx,'\n长正文已清理，摘要保留。','\nLong request text was cleared; its summary remains.'):''));
    const item = runtime.get(task.number), lane = laneFor(task.lane);
    if (command.action === 'delete') {
      if (!TERMINAL.has(task.state)) return notify(ctx,cfg,say(ctx,'请先停止或取消任务，再删除记录。','Stop or cancel the task before deleting its record.'));
      data.tasks = data.tasks.filter(t=>t!==task); persist();
    } else if (command.action === 'priority') {
      if (task.state !== 'queued') return notify(ctx,cfg,say(ctx,'只能调整等待中任务的顺序。','Only queued tasks can be prioritized.'));
      lane.queue = [task.number,...lane.queue.filter(n=>n!==task.number)]; persist();pump(task.lane);
    } else if (command.action === 'supplement') {
      if (task.state !== 'running' || !item?.sessionId) return notify(ctx,cfg,say(ctx,'当前任务暂不能接收补充，请稍后重试或单独发送新任务。','This task cannot accept a supplement yet. Try later or send a new task.'));
      let outcome; try { outcome = await bounded(()=>adapters.supplement?.(item.sessionId,command.text)); } catch {}
      return notify(ctx,cfg,outcome?.queued ? say(ctx,'补充已交给当前任务。','Supplement delivered to the current task.') : say(ctx,'补充未被当前任务接收，未作为新任务执行。','The current task did not accept the supplement; no new task was started.'));
    } else if (task.state === 'queued' || task.state==='pending_recovery' || task.state === 'waiting_resource' && !item?.resolving) {
      clearTaskResource(task,item); completeTask(task,'cancelled');
    } else if ((['running','stopping','background'].includes(task.state) && command.action === 'stop') || task.state === 'waiting_resource' && item?.resolving) {
      if(typeof ctx.A100TaskStop==='function')await ctx.A100TaskStop(task);else stopItem(task,item);
      return notify(ctx,cfg,say(ctx,`正在停止：${title(task,ctx)} · ${duration(executionMs(task),true,'run')}。已发出的操作不会回滚，结束后再执行下一项。`,`Stopping: ${title(task,ctx)} · ${duration(executionMs(task),language(ctx),'run')}. Issued actions are not rolled back; the next task starts after it ends.`));
    } else return notify(ctx,cfg,say(ctx,'该任务当前不能执行此操作。','This action is not available for the task in its current state.'));
    const action=command.action==='priority'?say(ctx,'已调整为优先执行','Prioritized'):command.action==='delete'?say(ctx,'已删除记录','Record deleted'):say(ctx,'已取消','Cancelled');
    return notify(ctx,cfg,action+'：'+title(task,ctx)+(command.action==='priority'?say(ctx,'。当前任务结束后开始。','. It will start after the current task ends.'):'。'));
  }
  function stopItem(task,item) {
    if(!item||task.state==='stopping')return;
    if(task.state==='waiting_resource')clearTaskResource(task,item);
    task.state='stopping';task.reason='user-stop';item.controller.abort();
    for(const sessionId of item.sessions){try{Promise.resolve(adapters.abort?.(sessionId)).catch(()=>{});}catch{}}
    if(!safePersist())task.recordWriteFailed=true;
    taskNote(task,item);
  }
  async function resetScope(ctx,cfg,id,work) {
    if(closing)return rejectTask(ctx,cfg,'服务正在重启，请稍后再重置会话。','The service is restarting. Reset the conversation later.');
    if(data.tasks.some(t=>t.lane===id.lane&&t.owner!==id.owner&&!TERMINAL.has(t.state))){
      acceptTask(ctx);
      return notify(ctx,cfg,say(ctx,'当前会话还有其他用户的任务，请等任务结束后再重置。','Other users have tasks in this conversation. Wait for them to finish before resetting it.'));
    }
    const lane=laneFor(id.lane);
    if(lane.reset){acceptTask(ctx);return notify(ctx,cfg,resetText(lane.reset,ctx));}
    lane.reset={at:now(),ctx,cfg,phase:'cleanup',nextNoticeAt:now()+30000};
    lane.frozen++;acceptTask(ctx);ensureTimer();let removed=0;
    try {
      void notify(ctx,cfg,resetText(lane.reset,ctx));
      const waits=[];
      for(const task of data.tasks.filter(t=>t.owner===id.owner&&!TERMINAL.has(t.state))){
        const item=runtime.get(task.number);
        if(['running','stopping','background'].includes(task.state)||item?.resolving) {stopItem(task,item);if(item?.finished)waits.push(item.finished);}
        else {clearTaskResource(task,item);removed++;task.reason='session-reset';completeTask(task,'interrupted');}
      }
      await Promise.all(waits);
      if(closing)throw Error('Gateway is restarting; conversation reset was not applied');
      lane.reset.phase='reset';
      const before=adapters.capture?await adapters.capture(ctx,cfg):undefined;
      const result=await context.run({resetSessionKey:ctx.SessionKey},()=>work(cfg));
      if(adapters.capture){
        const after=await adapters.capture(ctx,cfg);
        if(!after?.sessionId || before?.sessionId===after.sessionId)throw Error('Session reset could not be confirmed');
      }
      if(removed)await notify(ctx,cfg,say(ctx,`已中断 ${removed} 项旧任务，请在新会话重新提交需要的任务。`,`${removed} queued task(s) interrupted. Resubmit needed tasks in the new session.`));
      void notify(ctx,cfg,say(ctx,'新会话已创建，可以发送任务。','The new conversation is ready. You can send a task.'));
      return result;
    } catch(err) {
      log('session reset failed: '+i18n.redact(err?.message??err));
      return rejectTask(ctx,cfg,'未能确认新会话已创建，请查看任务状态后重试。','The new conversation could not be confirmed. Check task status before retrying.');
    } finally {delete lane.reset;lane.frozen--;pump(id.lane);idleTimer();}
  }
  async function run(ctx,cfg,work) {
    if(!ctx.A100TaskLanguage){
      const owner=identity(ctx)?.owner;
      const previous=owner?data?.tasks?.filter(t=>t.owner===owner&&t.route?.A100TaskLanguage).at(-1)?.route.A100TaskLanguage:undefined;
      const detected=i18n.detect(textOf(ctx),undefined,previous);
      if(detected==='fr')ctx={...ctx,A100TaskLanguage:'fr'};
    }
    if (!identity(ctx)) return work();
    const activeScope=context.getStore();
    if(activeScope?.resetSessionKey===ctx.SessionKey && /^\/(?:new|reset)$/i.test(textOf(ctx)))return work(cfg);
    if(activeScope?.task){const result=await work();recordOutcome(activeScope.task,activeScope.item,result);return result;}
    const beforeAdmission=ingressContext.getStore()?.beforeAdmission;
    if(beforeAdmission)await beforeAdmission(ctx);
    let id;
    try{id=adapters.executionScope?await executionIdentity(ctx,cfg):identity(ctx);}catch{return rejectTask(ctx,cfg,'无法确认原会话，未启动新任务，请稍后重试。','The original conversation could not be resolved. No new task was started; try again later.');}
    try { load(); } catch { return rejectTask(ctx,cfg,'任务记录无法读取，未启动任务，请检查应用日志。','Task records could not be read. The task was not started; check application logs.'); }
    if(expireRecovery()){trimHistory();if(!safePersist())return rejectTask(ctx,cfg,'任务记录不可写，请检查磁盘后重试。','Task records are not writable. Check disk space and retry.');}
    void announceOwner(ctx,cfg,id.owner);
    const text = textOf(ctx), command = parseCommand(text)??(ctx.A100WebTask&&ctx.A100TaskNativeStop?{action:'stop'}:null);
    if(command && ctx.CommandAuthorized!==true){acceptTask(ctx);return notify(ctx,cfg,say(ctx,'当前账号没有任务管理权限。','This account is not authorized to manage tasks.'));}
    if(command){
      const messageId=String(ctx.MessageSid??ctx.MessageSidFirst??'');
      const controlKey=messageId&&!['list','history','detail','continueHelp'].includes(command.action)?digest(JSON.stringify([id.owner,messageId])):null;
      if(controlKey&&(handledControls.has(controlKey)||data.controlReceipts?.includes(controlKey))){acceptTask(ctx);return notify(ctx,cfg,say(ctx,'该操作已处理，请回复“查看任务”确认当前状态。','This action was already handled. Reply “tasks” to check its current state.'));}
      const selected=selectedCommand(command,ctx,id);
      if(!selected){acceptTask(ctx);return staleSelection(ctx,cfg);}
      // Remember indexed mutations before acting: a platform replay after a
      // restart must not target another task in a newly numbered list.
      if(controlKey&&(command.number||command.action==='resumeAll')){
        data.controlReceipts=[...(data.controlReceipts??[]),controlKey].slice(-1000);
        if(!safePersist()&&command.action!=='stop')return rejectTask(ctx,cfg,'任务操作无法保存，未执行。请检查磁盘和任务记录后重试。','The task action could not be saved and was not applied. Check disk space and task records before retrying.');
      }
      if(controlKey){handledControls.set(controlKey,now());if(handledControls.size>1000)handledControls.delete(handledControls.keys().next().value);}
      if(laneFor(id.lane).reset && ['resume','resumeAll','supplement'].includes(selected.action))return rejectTask(ctx,cfg,
        '会话正在重置，本条任务尚未接收。请收到完成提示后重新发送。',
        'The conversation is resetting. This task was not accepted. Send it again after the completion notice.');
      if(selected.action==='resume')return resumeTask(selected,ctx,cfg,id,work);
      if(selected.action==='resumeAll')return resumeAll(ctx,cfg,id,work);
      acceptTask(ctx);return control({...selected,displayNumber:command.number},ctx,cfg,id);
    }
    if(ctx.CommandAuthorized===true && /^\/(?:new|reset)$/i.test(text)) return resetScope(ctx,cfg,id,work);
    if(laneFor(id.lane).reset && !/^\/(?:help|commands|status|whoami|id|context|tools|usage|approvals|models|stop|abort)$/i.test(text))return rejectTask(ctx,cfg,
      '会话正在重置，本条任务尚未接收。请收到完成提示后重新发送。',
      'The conversation is resetting. This task was not accepted. Send it again after the completion notice.');
    const resourceChoice = adapters.isResourceChoice?.(ctx);
    if (resourceChoice) {
      if(closing)return rejectTask(ctx,cfg,'服务正在重启，资源选择未执行，请恢复后重新查看任务。','The service is restarting. The resource choice was not applied; check your tasks after recovery.');
      const held = data.tasks.find(t=>t.owner===id.owner && t.state==='waiting_resource');
      if (held && runtime.has(held.number)) {
        const item = runtime.get(held.number);
        acceptTask(ctx,held);
        if (item.resolving) return notify(ctx,cfg,say(ctx,'正在处理资源选择，请稍候。','The resource choice is being processed. Please wait.'));
        item.resolving = true;item.mainSettled=false;item.webRunIds?.add(String(ctx.MessageSid??''));
        try {
          return await context.run({task:held,item},async()=>{
            try {
              if(adapters.revalidate)item.cfg=await adapters.revalidate(item.ctx,item.cfg,item.pin);
              if(item.controller.signal.aborted)throw Object.assign(Error('Task stopped'),{name:'AbortError'});
              if(runtime.get(held.number)!==item||held.state!=='waiting_resource'||closing)return {cancelled:true};
              if(now()>held.resourceExpiresAt){expireTaskResource(held,item);return {cancelled:true};}
              const result = await work(item.cfg);recordOutcome(held,item,result);
              if(item.resourceExpired)completeTask(held,'interrupted');
              else if(held.state==='waiting_resource'&&now()>held.resourceExpiresAt)expireTaskResource(held,item);
              else if(held.state==='running'||held.state==='stopping')finishWork(held,item,held.state==='stopping'?'cancelled':item.failed?'failed':'completed');
              return result;
            }
            catch(err) { const stopped=held.state==='stopping'&&isAbortError(err);finishWork(held,item,stopped?'cancelled':'failed');if(stopped)return {cancelled:true};throw err; }
          });
        } finally { item.resolving = false;item.mainSettled=true;releaseDetached(held,item); }
      }
      acceptTask(ctx); return work(cfg);
    }
    if (isNativeControl(text)) {
      if(ctx.CommandAuthorized===true && /^\/(?:stop|abort)$/i.test(text)){
        for(const t of data.tasks.filter(t=>t.owner===id.owner&&!TERMINAL.has(t.state))){
          const item=runtime.get(t.number);if(['running','stopping','background'].includes(t.state)||item?.resolving)stopItem(t,item);
          else if(t.state==='waiting_resource'){clearTaskResource(t,item);completeTask(t,'cancelled');}
        }
      }
      acceptTask(ctx);return work(cfg);
    }
    if (closing) return rejectTask(ctx,cfg,'服务正在恢复或任务记录不可写，未启动新任务，请稍后重试。','The service is recovering or task records are not writable. No new task was started; try again later.');
    const lane = laneFor(id.lane), active = data.tasks.filter(t=>!TERMINAL.has(t.state)&&t.state!=='pending_recovery');
    const messageId = String(ctx.MessageSid ?? ctx.MessageSidFirst ?? '');
    const duplicate = messageId && data.tasks.find(t=>t.owner===id.owner && (t.messageId===messageId||t.resumeMessageIds?.includes(messageId)||t.duplicateMessageIds?.includes(messageId)));
    if (duplicate) {
      const admission=pendingAdmissions.get(duplicate.number);
      if(admission){
        await admission;
        if(!data.tasks.includes(duplicate))return rejectTask(ctx,cfg,'任务未能保存，未执行。请检查配置和磁盘后重新提交。','The task could not be saved and was not run. Check configuration and disk space before resubmitting.');
        return run(ctx,cfg,work);
      }
      acceptTask(ctx,duplicate); await notify(ctx,cfg,say(ctx,`这条任务已接收，无需重复提交：${title(duplicate,ctx)}。`,`Already received; no need to resubmit: ${title(duplicate,ctx)}.`)); return; }
    const request = text;
    // Suppress only identical plain-text tasks that are still queued for this
    // owner. Different attachments and already-started tasks retain their
    // original admission behavior. Never acknowledge an unsaved first copy.
    const hasMedia=value=>['MediaPath','MediaPaths','MediaUrl','MediaUrls','MediaType','MediaTypes','A100TaskAttachments'].some(key=>{
      const field=value?.[key];return Array.isArray(field)?field.length>0:field!=null&&field!=='';
    });
    const queuedDuplicate=request&&!hasMedia(ctx)&&data.tasks.find(t=>t.owner===id.owner&&t.state==='queued'&&t.request===request&&!hasMedia(t.saved?.content)&&recovery.sameReference(ctx,t.saved?.content));
    if(queuedDuplicate){
      const admission=pendingAdmissions.get(queuedDuplicate.number);
      if(admission){await admission;return run(ctx,cfg,work);}
      if(messageId){
        queuedDuplicate.duplicateMessageIds=[...(queuedDuplicate.duplicateMessageIds??[]),messageId].slice(-100);
        if(!safePersist())return rejectTask(ctx,cfg,'重复任务确认无法保存，未接收新任务。请检查磁盘后重试。','The duplicate-task receipt could not be saved. No new task was accepted; check disk space and retry.');
      }
      acceptTask(ctx,queuedDuplicate);
      await notify(ctx,cfg,say(ctx,`相同任务已在等待队列中，未重复添加：${title(queuedDuplicate,ctx)}。`,`An identical task is already queued and was not added again: ${title(queuedDuplicate,ctx)}.`),taskTag(queuedDuplicate));
      return;
    }
    let attachmentBytes;try{attachmentBytes=Buffer.byteLength(JSON.stringify(ctx.A100TaskAttachments??[ctx.MediaPaths,ctx.MediaUrls,ctx.MediaPath]));}catch{attachmentBytes=Infinity;}
    if (attachmentBytes>maxAttachmentBytes || active.reduce((n,t)=>n+(runtime.get(t.number)?.attachmentBytes??0),0)+attachmentBytes>maxAttachmentBytes || lane.queue.length >= maxQueued || active.length >= maxActive || Buffer.byteLength(request)>maxTaskBytes || active.reduce((n,t)=>n+Buffer.byteLength(t.request??''),0)+Buffer.byteLength(request)>maxBytes) {
      return rejectTask(ctx,cfg,'等待任务过多或消息、附件过大，未接收本任务。请查看任务，稍后再发。','The queue is full or the message or attachments are too large. This task was not accepted; check your tasks and try later.');
    }
    let saved;try{saved=recovery.snapshot(ctx,text);}catch{return rejectTask(ctx,cfg,'任务内容无法保存，请重新发送。','The task content could not be saved. Send it again.');}
    const retained=data.tasks.filter(t=>t.saved);
    if(retained.length>=maxRecovery||retained.reduce((n,t)=>n+Buffer.byteLength(JSON.stringify(t.saved)),0)+Buffer.byteLength(JSON.stringify(saved))>maxRecoveryBytes)return rejectTask(ctx,cfg,'待恢复任务或附件占用过多，请查看任务并取消不再需要的任务。','Saved tasks or attachments exceed the recovery limit. Review your tasks and cancel unneeded ones.');
    if(!ctx.A100TaskLanguage&&!preparation.description(ctx,request)){
      const recent=data.tasks.filter(t=>t.owner===id.owner&&t.route?.A100TaskLanguage).at(-1);
      ctx.A100TaskLanguage=recent?.route.A100TaskLanguage??'zh';saved.route.A100TaskLanguage=ctx.A100TaskLanguage;
    }
    const titleText=preparation.description(saved.content,request);
    const task = { ...id,number:++data.sequence,messageId,request,saved,route:saved.route,summary:taskTitle({request,saved},language(ctx)),titleFinal:true,...(!titleText?{titleKind:preparation.attachmentKind(saved.content)}:{}),createdAt:now(),state:'queued' };
    const item=makeItem(ctx,cfg,work,lane.current!==null||lane.queue.length>0||lane.frozen>0,attachmentBytes),done=item.done;
    let releaseAdmission;
    pendingAdmissions.set(task.number,new Promise(resolve=>{releaseAdmission=resolve;}));
    data.tasks.push(task);runtime.set(task.number,item);lane.queue.push(task.number);
    try {if(adapters.capture)item.pin=await adapters.capture(ctx,cfg);task.pin=item.pin;if(TERMINAL.has(task.state)||task.state==='pending_recovery'){rejectTask(ctx,cfg,'任务在接收前已中断，请查看任务后重新提交。','The task was interrupted before admission. Check your tasks and resubmit.');return done;}trimHistory();persist();}
    catch {data.tasks=data.tasks.filter(t=>t!==task);runtime.delete(task.number);lane.queue=lane.queue.filter(n=>n!==task.number);pump(id.lane);return rejectTask(ctx,cfg,'任务保存或配置读取失败，未执行。请检查配置和磁盘后重试。','The task could not be saved or its configuration could not be read. Check configuration and disk space, then retry.');}
    finally{pendingAdmissions.delete(task.number);releaseAdmission();}
    ensureTimer();acceptTask(ctx,task);
    void startQueuedTask(task,item);return done;
  }
  function bindRun(params) {
    let scope=context.getStore();
    if (!scope && childOwners.has(params.sessionKey)) {
      const number=childOwners.get(params.sessionKey),task=data?.tasks.find(t=>t.number===number),item=runtime.get(number);
      if (task&&item) scope={task,item};
    }
    if (!scope) return params;
    const {item,task}=scope;
    if(!childOwners.has(params.sessionKey)){
      const runId=params.runId;
      if(!task.modelStarted||runId&&!task.nativeRunIds?.includes(runId)){
        task.modelStarted=true;task.nativeSessionId=params.sessionId;task.nativeSessionKey=params.sessionKey??task.route?.SessionKey;
        if(runId)task.nativeRunIds=[...(task.nativeRunIds??[]),runId].slice(-20);persist();
      }
    }
    if(!childOwners.has(params.sessionKey))item.sessionId ??= params.sessionId; if(params.sessionId)item.sessions.add(params.sessionId);
    if(task.state==='stopping') item.controller.abort();
    return {...params,...(item.ctx.A100TaskLanguage?{A100TaskLanguage:item.ctx.A100TaskLanguage}:{}),abortSignal:params.abortSignal?AbortSignal.any([params.abortSignal,item.controller.signal]):item.controller.signal};
  }
  function child(sessionKey) { const scope=context.getStore();if(scope){childOwners.set(sessionKey,scope.task.number);scope.item.children.add(sessionKey);} }
  async function spawnChild(work,params={}) {
    const scope=context.getStore();if(!scope)return work();
    const before=new Set(scope.item.children);let result;
    try {if(scope.item.controller.signal.aborted)throw Object.assign(Error('Task stopped'),{name:'AbortError'});result=await work(options(params));return result;} finally {
      if(result?.status!=='accepted')for(const key of [...scope.item.children])if(!before.has(key))childEnded(key,false);
    }
  }
  function childSpawned(sessionKey,accepted) {if(!accepted)childEnded(sessionKey,false);}
  function childEnded(sessionKey,failed=false) {
    const number=childOwners.get(sessionKey),item=runtime.get(number),task=data?.tasks.find(t=>t.number===number);
    childOwners.delete(sessionKey);if(!item||!task)return;
    item.children.delete(sessionKey);if(failed)item.failed=true;
    if(item.detached){releaseDetached(task,item);return;}
    if(item.mainDone&&!item.children.size)completeTask(task,resultState(task,item,task.state==='stopping'?'cancelled':item.failed?'failed':item.mainState));
  }
  async function pollChildren() {
    for(const key of [...childOwners.keys()]){const item=runtime.get(childOwners.get(key));if(item?.nativeChildren?.has(key))continue;const state=await adapters.childStatus(key);if(item?.nativeChildren?.has(key))continue;if(state?.ended)childEnded(key,state.failed);}
  }
  async function abortWeb({sessionKey,agentId,runId,taskNumber,authorize,afterAbort}) {
    load();
    const id=await executionIdentity({A100WebTask:true,A100WebAgent:agentId,SessionKey:sessionKey},{});
    const matches=data.tasks.filter(t=>{const item=runtime.get(t.number);return item&&t.lane===id.lane&&(taskNumber==null||t.number===taskNumber)&&(!runId||item.webRunIds?.has(runId)||t.nativeRunIds?.includes(runId))&&!TERMINAL.has(t.state);});
    const task=matches.find(t=>['running','stopping'].includes(t.state))??matches.find(t=>t.state==='waiting_resource')??matches.find(t=>t.state==='background')??matches[0];
    if(!task)return false;const item=runtime.get(task.number);
    // Legacy internal callers may stop their web tasks; all RPC callers must
    // supply the native ownership check, especially for cross-entry stops.
    if(authorize ? authorize({task,owner:item.ctx.A100TaskAbortOwner??{}})!==true : !item.ctx.A100WebTask)return false;
    const lane=laneFor(task.lane);lane.frozen++;
    try {
      if(task.state==='queued'||task.state==='waiting_resource'&&!item.resolving){clearTaskResource(task,item);completeTask(task,'cancelled');}else stopItem(task,item);
      // Native partial-transcript persistence must finish before the next
      // task can write this conversation, even if cancellation settles fast.
      await afterAbort?.();
    } finally {lane.frozen--;pump(task.lane);}
    return runId||task.messageId;
  }
  function isAbortError(error) {return error?.name==='AbortError'||error?.code==='ABORT_ERR';}
  function isUserStop(error) {return context.getStore()?.task.state==='stopping'&&isAbortError(error);}

  async function attempt(params,work) {
    let scope=context.getStore();
    if(!scope&&childOwners.has(params.sessionKey)){const number=childOwners.get(params.sessionKey);const task=data?.tasks.find(t=>t.number===number),item=runtime.get(number);if(task&&item)scope={task,item};}
    // Each native attempt owns its own promises, including child attempts.
    // Never mistake the abortable outer prompt returning for actual settlement.
    if(scope)scope={...scope,settlements:new Set()};
    const execute=async()=>{
      try {
        if(scope){
          if(scope.item.controller.signal.aborted)throw Object.assign(Error('Task stopped'),{name:'AbortError'});
          setStage(scope.task,scope.item.pendingDeliveries?'delivery':scope.item.toolCount?'tool':'model');
        }
        return await work(bindRun(params));
      } finally {await settleAttempt();}
    };
    return scope?context.run(scope,execute):execute();
  }
  function trackSettlement(promise) {
    const pending=context.getStore()?.settlements;
    if(!pending)return;
    pending.add(promise);
    // Observe rejection without changing the promise or its native error path.
    Promise.resolve(promise).then(()=>pending.delete(promise),()=>pending.delete(promise));
  }
  async function settleAttempt() {
    const scope=context.getStore(),pending=scope?.settlements;
    if(!pending?.size)return;
    const {item,task}=scope;
    item.cleanupWaits??=new Map();item.cleanupWaits.set(pending,now());
    setStage(task,'cleanup');
    try {
      // Re-read after each settlement: abort may register another promise while
      // a prompt is unwinding. No timeout is allowed to release this lane.
      while(pending.size)await Promise.allSettled([...pending]);
    } finally {
      item.cleanupWaits.delete(pending);
      if(!item.cleanupWaits.size){delete item.nextCleanupNoticeAt;item.nextNoticeAt=now()+progressMs;}
    }
  }
  // This wraps the whole native run, outside all prompt retries and inside the
  // caller's normal reply delivery. Registry removal alone is not completion.
  async function nativeRun(params,work) {
    const number=childOwners.get(params.sessionKey),childItem=runtime.get(number);
    const scope=number!==undefined&&childItem?{task:data.tasks.find(t=>t.number===number),item:childItem}:context.getStore();
    if(!scope)return work(params);
    const childRun={};
    if(childItem){childItem.nativeChildren??=new Map();let runs=childItem.nativeChildren.get(params.sessionKey);if(!runs)childItem.nativeChildren.set(params.sessionKey,runs=new Set());runs.add(childRun);}
    let failed=false;
    if(!childItem)scope.item.nativeFinished=false;
    const execute=async()=>{
      try {
        if(scope.item.controller.signal.aborted)throw Object.assign(Error('Task stopped'),{name:'AbortError'});
        const result=await work(options(params));
        failed=Boolean(result?.meta?.error||result?.payloads?.some(p=>p.isError&&!nonTerminalWarning(p)));
        if(result?.payloads?.some(p=>p.isError&&nonTerminalWarning(p)))scope.task.partialFailure=true;
        if(failed)scope.item.failed=true;
        return result;
      } catch(error){failed=true;scope.item.failed=true;throw error;}
      finally {
        if(!childItem){scope.item.nativeFinished=true;setStage(scope.task,scope.item.pendingDeliveries?'delivery':'cleanup');}
        // Ownership can disappear during shutdown. Never let an old callback
        // complete another task, or release a parent while its work is active.
        if(childItem){const runs=childItem.nativeChildren.get(params.sessionKey);runs?.delete(childRun);if(runs?.size===0){childItem.nativeChildren.delete(params.sessionKey);if(runtime.get(number)===childItem&&childOwners.get(params.sessionKey)===number)childEnded(params.sessionKey,failed);}}
      }
    };
    return context.run(scope,execute);
  }
  function contextFailureText(fallback) {
    const scope=context.getStore();if(!scope)return fallback;
    return say(scope.item.ctx,'会话内容过长，压缩后仍无法继续。本次任务已停止，历史记录保留。请新建会话后分段处理附件或缩小任务范围。','The conversation is too large to continue after compaction. This task has stopped; its history is preserved. Start a new session and process the attachment in sections or reduce the task scope.');
  }
  async function tool(name,work) {
    const scope=context.getStore();
    if(scope) { if(scope.item.controller.signal.aborted)throw Object.assign(Error('Task stopped'),{name:'AbortError'}); scope.item.toolCount=(scope.item.toolCount??0)+1; setStage(scope.task,scope.item.pendingDeliveries?'delivery':'tool'); }
    try {
      const result=await work();
      if(scope&&result?.isError&&!result?.details?.a100ExecutionPolicy)scope.task.partialFailure=true;
      return result;
    } catch(error){if(scope&&!isUserStop(error))scope.task.partialFailure=true;throw error;}
    finally { if(scope){scope.item.toolCount=Math.max(0,(scope.item.toolCount??1)-1);setStage(scope.task,scope.item.pendingDeliveries?'delivery':scope.item.toolCount?'tool':'model');} }
  }
  function nonTerminalWarning(result) {return adapters.isNonTerminalWarning?.(result)===true;}
  // Only native structured metadata may identify a recoverable warning. Never
  // infer success from warning text, answer length or a partial streamed reply.
  function deferToolWarning(payload) {
    return Boolean(context.getStore()?.task && adapters.warningTurn?.(payload));
  }
  function suppressToolWarning(payload) {
    const scope=context.getStore();
    if(!deferToolWarning(payload)||!scope)return false;
    const {task,item}=scope,receipt=item.replyDelivery;
    return task.state==='running' && !item.failed && !item.finalReplyFailed
      && !item.controller.signal.aborted && !item.children.size
      && receipt?.answerSent===true && receipt.answerFailed!==true
      && item.warningAnswerTurns?.has(adapters.warningTurn(payload));
  }
  function observeResult(result,kind='fatal') {
    const scope=context.getStore();if(!scope||result?.details?.a100ExecutionPolicy)return;
    if(result?.isError&&nonTerminalWarning(result)){scope.task.partialFailure=true;return;}
    if(kind==='tool'||kind==='progress'){if(result?.isError)scope.task.partialFailure=true;return;}
    if(kind==='final'){
      if(result?.isError)scope.item.finalReplyFailed=true;
      return;
    }
    if(result?.isError)scope.item.failed=true;
  }
  async function delivery(work) {
    const scope=context.getStore();
    if(!scope||TERMINAL.has(scope.task.state))return work();
    scope.item.pendingDeliveries=(scope.item.pendingDeliveries??0)+1;
    setStage(scope.task,'delivery');
    try{return await work();}
    finally {
      scope.item.pendingDeliveries--;
      setStage(scope.task,scope.item.pendingDeliveries?'delivery':scope.item.toolCount?'tool':scope.item.nativeFinished?'cleanup':'model');
    }
  }
  function observeReplyDelivery(payload,kind,outcome) {
    const scope=context.getStore();
    if(!scope||TERMINAL.has(scope.task.state)||scope.task.state==='waiting_resource'||!['final','block'].includes(kind)||payload?.isReasoning||outcome==='skipped')return;
    const hasContent=Boolean(payload?.text?.trim()||payload?.mediaUrl||payload?.mediaUrls?.length);
    if(!hasContent)return;
    const receipt=scope.item.replyDelivery??={};
    if(kind==='block'){if(payload.isError!==true&&outcome==='sent')receipt.blockSent=true;return;}
    const category=payload.isError===true?'notice':'answer';
    receipt[category+(outcome==='sent'?'Sent':'Failed')]=true;
    const answerTurn=adapters.answerTurn?.(payload);
    if(category==='answer' && outcome==='sent' && answerTurn)(scope.item.warningAnswerTurns??=new WeakSet()).add(answerTurn);
  }
  async function deliverReply(payload,kind,work) {
    return delivery(async()=>{
      try {
        const result=await work();
        if(!result?.a100DeliveryDeferred)observeReplyDelivery(payload,kind,result?.a100DeliverySkipped?'skipped':'sent');
        return result;
      } catch(error) {observeReplyDelivery(payload,kind,'failed');throw error;}
    });
  }
  function deliveryFailureText(ctx) {
    return say(ctx,'回复未能送达，结果仍保留在 OpenClaw 会话中。可回复“查看历史任务”核对状态，请勿重复执行已完成的操作。',
      'The reply could not be delivered. Results remain in the OpenClaw conversation. Reply “task history” to check the status; do not repeat completed actions.');
  }
  function resourceEvent(ctx,kind,token,ttl=1200000,details={}) {
    const scope=context.getStore();if(!scope)return;
    if(scope.item.controller.signal.aborted){if(token)adapters.clearResource?.(scope.item.ctx,token);throw Object.assign(Error('Task stopped'),{name:'AbortError'});}
    if(TERMINAL.has(scope.task.state))return;
    if(kind==='choice'||kind==='deferred') { if(scope.task.resourceWaitAt==null)scope.task.resourceWaitAt=now(); scope.task.state='waiting_resource'; scope.task.resourceHardBlocked=details.hardBlocked===true; if(scope.task.resourceToken!==token)scope.task.resourceExpiresAt=now()+ttl; scope.task.resourceToken=token; persist(); }
    else if(kind==='resumed') { if(scope.task.resourceWaitAt!=null){const waited=now()-scope.task.resourceWaitAt;scope.task.pausedMs=(scope.task.pausedMs??0)+waited;scope.item.nextNoticeAt+=waited;delete scope.task.resourceWaitAt;} scope.task.state='running';delete scope.task.resourceToken;delete scope.task.resourceHardBlocked;
      // A decision prompt belongs to the previous paused turn, not the answer
      // produced after resources recover.
      for(const key of ['intentionalSilence','observedReplyDelivery','replyExempt','missingReplyEligible','finalReplyCount'])delete scope.item[key];
      persist(); }
    else if(kind==='expired') scope.item.resourceExpired=true;
  }
  function options(options={}) { const scope=context.getStore();if(!scope)return options;return {...options,abortSignal:options.abortSignal?AbortSignal.any([options.abortSignal,scope.item.controller.signal]):scope.item.controller.signal}; }
  function input(ctx) {
    const scope=context.getStore(),sameSession=scope?.item.ctx.SessionKey===ctx.SessionKey;
    // chat.send has already consumed the queued RPC input and parsed/staged its
    // attachments. Do not replace native media paths with the original base64.
    if(sameSession&&ctx.A100TaskNativePrepared===true)return ctx;
    const restored=recovery.input(ctx,sameSession?(scope.restoredInput??scope.item.restoredInput):undefined);
    return sameSession&&scope.item.recoveryRunId?{...restored,MessageSid:scope.item.recoveryRunId,A100TaskRunId:scope.item.recoveryRunId}:restored;
  }
  function ownsNativeRecovery(sessionKey,entry) {
    load();
    const fence=data.nativeRecovery?.[digest(sessionKey+'\n'+entry.sessionId)];
    const runIds=[...(entry.restartRecoveryRuns??[]).map(r=>r.runId),entry.restartRecoveryDeliveryRunId].filter(Boolean);
    return Boolean(fence&&(!runIds.length||runIds.some(id=>fence.runIds.includes(id))));
  }
  function beginShutdown(){closing=true;recoveryEpoch++;presentation.clear();}
  function startup() { presentation.clear();if(!storeFailed){closing=false;if(runtime.size||hasRecoveryWork())ensureTimer();} }
  function shutdown() {
    closing=true;recoveryEpoch++;recoveryConfig=undefined; presentation.clear(); if(timer)clearTimer(timer);timer=undefined;
    if(!data)return;
    for(const task of data.tasks)if(!TERMINAL.has(task.state)){
      const item=runtime.get(task.number),wasRunning=['running','stopping','background'].includes(task.state)||item?.resolving||item?.children.size;
      if(task.state==='pending_recovery')continue;
      clearTaskResource(task,item);
      preserveForRecovery(task,'shutdown');
      if(item){
        item.controller.abort();item.resolve({cancelled:true});
        if(wasRunning)item.detached=true;
        else {item.resolveFinished?.();runtime.delete(task.number);const lane=laneFor(task.lane);if(lane.current===task.number)lane.current=null;lane.queue=lane.queue.filter(n=>n!==task.number);}
      }
    }
    trimHistory();try{persist();}catch{}
  }
  return { createReceiveInbox:opts=>createReceiveInbox({...opts,file:opts.file??path.join(path.dirname(file),'receive',digest(String(opts.accountId))+'.json')}), isReadOnlyToolCall, preparationAuthorized, deferToolWarning, suppressToolWarning, configure:value=>{adapters={...adapters,...value};},run,ingress,prepareIngress,prepareAdmission,preparationSignal:()=>ingressContext.getStore()?.signal,parseCommand,identity,textOf,input,ownsNativeRecovery,announceRecovery,announceWebRecovery,beginShutdown,attempt,trackSettlement,settleAttempt,nativeRun,contextFailureText,tool,delivery,deliverReply,deliveryFailureText,observeReplyDelivery,child,spawnChild,childSpawned,childEnded,abortWeb,isUserStop,config:fallback=>context.getStore()?.item.cfg??fallback,options,observeResult,observeDelivery,observeDispatch,resourceEvent,startup,shutdown,tick,
    hasActiveTask:()=>Boolean(context.getStore()?.task),snapshot:()=>{load();return structuredClone(data);},isIntakeControl,isTaskCommand:text=>Boolean(parseCommand(text)),isInteraction,isManaged:ctx=>Boolean(identity(ctx)) };
}
module.exports=createTaskManager();
module.exports.createTaskManager=createTaskManager;
module.exports.parseCommand=parseCommand;
