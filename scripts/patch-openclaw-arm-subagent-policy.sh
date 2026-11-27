#!/usr/bin/env bash
set -euo pipefail

# Keep ARM subagent limits isolated from the rest of the OpenClaw patches. The
# runtime reads the shipped JSON policy, so changing limits never requires
# editing this injected code.
ROOT="${1:-}"
[[ -n "$ROOT" && -d "$ROOT/dist" ]] || { echo "usage: $0 <openclaw-package-root>" >&2; exit 2; }
node - "$ROOT" "$(dirname "${BASH_SOURCE[0]}")/openclaw-runtime/arm-execution-policy.cjs" <<'NODE'
const fs=require('node:fs'), path=require('node:path');
const {subagentDefaults}=require(path.resolve(process.argv[3]));
const root=path.resolve(process.argv[2]);
const candidates=fs.readdirSync(path.join(root,'dist'),{withFileTypes:true})
  .filter(e=>e.isFile()&&/^openclaw-tools-[A-Za-z0-9_-]+\.js$/.test(e.name))
  .map(e=>path.join(root,'dist',e.name))
  .filter(p=>fs.readFileSync(p,'utf8').includes('async function spawnSubagentDirect(params, ctx)'));
if(candidates.length!==1) throw new Error(`expected one subagent runtime module, found ${candidates.length}`);
const file=candidates[0]; let s=fs.readFileSync(file,'utf8');
const deliveryCandidates=fs.readdirSync(path.join(root,'dist'),{withFileTypes:true})
  .filter(e=>e.isFile()&&/^task-registry-delivery-runtime-[A-Za-z0-9_-]+\.js$/.test(e.name))
  .map(e=>e.name);
if(deliveryCandidates.length!==1) throw new Error(`expected one OpenClaw delivery runtime module, found ${deliveryCandidates.length}`);
const deliveryModule=deliveryCandidates[0];
const registryCandidates=fs.readdirSync(path.join(root,'dist'),{withFileTypes:true})
  .filter(e=>e.isFile()&&/^subagent-registry-[A-Za-z0-9_-]+\.js$/.test(e.name))
  .map(e=>path.join(root,'dist',e.name))
  .filter(p=>fs.readFileSync(p,'utf8').includes('function countActiveRunsForSession(requesterSessionKey)'));
if(registryCandidates.length!==1) throw new Error(`expected one subagent registry module, found ${registryCandidates.length}`);
const registryFile=registryCandidates[0]; let registrySource=fs.readFileSync(registryFile,'utf8');
if(!registrySource.includes('countActiveRunsGlobal')){
  const registryNeedle='function countActiveRunsForSession(requesterSessionKey) {\n\treturn countActiveRunsForSessionFromRuns(subagentRegistryDeps.getSubagentRunsSnapshotForRead(subagentRuns), requesterSessionKey);\n}\n';
  if(!registrySource.includes(registryNeedle)) throw new Error(`unexpected subagent registry shape: ${registryFile}`);
  registrySource=registrySource.replace(registryNeedle,registryNeedle+'function countActiveRunsGlobal() {\n\tlet count = 0;\n\tfor (const entry of subagentRegistryDeps.getSubagentRunsSnapshotForRead(subagentRuns).values()) if (entry?.execution?.status === "running" && entry?.endedAt == null) count += 1;\n\treturn count;\n}\n');
  registrySource=registrySource.replace('countActiveRunsForSession as i,', 'countActiveRunsForSession as i, countActiveRunsGlobal as z,');
}
if(!registrySource.includes('A100_ARM_PENDING_SUBAGENT_CANCELLATION')){
  registrySource=registrySource.replace('function countActiveRunsGlobal() {', `// A100_ARM_PENDING_SUBAGENT_CANCELLATION: only not-yet-started ARM work.
const a100ArmPendingSubagentCancellers=new Map();
function a100RegisterPendingSubagentCancellation(keys,cancel){
  const unique=[...new Set(keys.filter(Boolean))];
  for(const key of unique){let entries=a100ArmPendingSubagentCancellers.get(key);if(!entries)a100ArmPendingSubagentCancellers.set(key,entries=new Set());entries.add(cancel)}
  return ()=>{for(const key of unique){const entries=a100ArmPendingSubagentCancellers.get(key);entries?.delete(cancel);if(entries?.size===0)a100ArmPendingSubagentCancellers.delete(key)}};
}
function a100CancelPendingSubagents(key){
  const entries=[...(a100ArmPendingSubagentCancellers.get(key)??[])];
  for(const cancel of entries)cancel();
  return entries.length;
}
function countActiveRunsGlobal() {`);
  registrySource=registrySource.replace('countActiveRunsGlobal as z,', 'countActiveRunsGlobal as z, a100RegisterPendingSubagentCancellation as w, a100CancelPendingSubagents as q,');
}
if(!s.includes('countActiveRunsGlobal')){
  const importNeedle='import { h as registerSubagentRun, i as countActiveRunsForSession } from "./'+path.basename(registryFile)+'";';
  if(!s.includes(importNeedle)) throw new Error(`unexpected subagent registry import: ${file}`);
  s=s.replace(importNeedle,'import { h as registerSubagentRun, i as countActiveRunsForSession, z as countActiveRunsGlobal } from "./'+path.basename(registryFile)+'";');
}
if(!s.includes('w as a100RegisterPendingSubagentCancellation')){
  const importNeedle='z as countActiveRunsGlobal } from "./'+path.basename(registryFile)+'";';
  if(!s.includes(importNeedle))throw new Error('missing ARM queue cancellation import');
  s=s.replace(importNeedle,'z as countActiveRunsGlobal, w as a100RegisterPendingSubagentCancellation } from "./'+path.basename(registryFile)+'";');
}
const abortFiles=fs.readdirSync(path.join(root,'dist')).filter(n=>/^abort-.*\.js$/.test(n)).map(n=>path.join(root,'dist',n))
  .filter(f=>fs.readFileSync(f,'utf8').includes('function stopSubagentsForRequester(params) {'));
if(abortFiles.length!==1)throw new Error('unexpected native subagent stop entry');
const abortFile=abortFiles[0];let abortSource=fs.readFileSync(abortFile,'utf8');
if(!abortSource.includes('A100_ARM_CANCEL_PENDING_ON_STOP')){
  abortSource='import { q as a100CancelPendingSubagents } from "./'+path.basename(registryFile)+'";\n'+abortSource;
  const point='\tif (!requesterKey) return { stopped: 0 };\n';
  if(!abortSource.includes(point))throw new Error('missing normalized parent stop key');
  abortSource=abortSource.replace(point,point+'\t// A100_ARM_CANCEL_PENDING_ON_STOP\n\tconst a100QueuedStopped=a100CancelPendingSubagents(requesterKey);\n');
  const start=abortSource.indexOf('function stopSubagentsForRequester(params) {'), end=abortSource.indexOf('async function tryFastAbortFromMessage(params)',start);
  if(end<start)throw new Error('unexpected native parent stop function');
  let body=abortSource.slice(start,end);
  if(!body.includes('if (runs.length === 0) return { stopped: 0 };')||!body.includes('let stopped = 0;'))throw new Error('unexpected native stop counters');
  body=body.replace('if (runs.length === 0) return { stopped: 0 };','if (runs.length === 0) return { stopped: a100QueuedStopped };').replace('let stopped = 0;','let stopped = a100QueuedStopped;');
  abortSource=abortSource.slice(0,start)+body+abortSource.slice(end);
}
const marker='A100_ARM_SUBAGENT_RESOURCE_POLICY';
const spawnNeedle='async function spawnSubagentDirect(params, ctx) {\n';
if(!s.includes(spawnNeedle)) throw new Error(`unexpected subagent runtime shape: ${file}`);
const helper=`/** ${marker}: FIFO admission for constrained ARM appliances. */
const a100ArmSubagentPolicyDefaults=${JSON.stringify(subagentDefaults)};
let a100ArmSubagentPolicyCache;
const a100ArmSubagentQueue=[];
const a100ArmSubagentReservations=new Map();
let a100SharedResourceNotices;
try{a100SharedResourceNotices=require('../scripts/arm-resource-notices.cjs')}catch{}
let a100ArmSubagentQueueTimer;
function a100ReadArmSubagentPolicy(){
  if(process.arch!=="arm64")return {...a100ArmSubagentPolicyDefaults,enabled:false};
  if(a100ArmSubagentPolicyCache)return a100ArmSubagentPolicyCache;
  const fallback={...a100ArmSubagentPolicyDefaults};
  try{const p=process.env.A100_SUBAGENT_POLICY_PATH;const raw=p?JSON.parse(require('node:fs').readFileSync(p,'utf8')):{};const result=require('../scripts/arm-execution-policy.cjs').normalizeSubagentPolicy(raw);a100ArmSubagentPolicyCache=result.policy;if(result.invalidFields.length)console.warn('[A100 ARM policy] Invalid fields use defaults: '+result.invalidFields.join(', '))}catch{a100ArmSubagentPolicyCache=fallback}
  return a100ArmSubagentPolicyCache;
}
function a100ArmMemorySnapshot(){
  try{const text=require('node:fs').readFileSync('/proc/meminfo','utf8');const total=Number(/MemTotal:\\s+(\\d+)/.exec(text)?.[1]||0)*1024;const available=Number(/MemAvailable:\\s+(\\d+)/.exec(text)?.[1]||0)*1024;return {percent:total>0?((total-available)/total)*100:0,available}}
  catch{return {percent:0,available:Number.MAX_SAFE_INTEGER}}
}
function a100ArmDiskSnapshot(){
  try{const fs=require('node:fs');const path=process.env.A100_SUBAGENT_POLICY_PATH||process.cwd();const stats=fs.statfsSync(path);const blocks=Number(stats.blocks||0);const free=Number(stats.bfree??stats.bavail??0);return {percent:blocks>0?((blocks-free)/blocks)*100:0}}
  catch{return {percent:0}}
}
function a100ArmQueueNumber(value, fallback, minimum=0){const parsed=Number(value);return Number.isFinite(parsed)&&parsed>=minimum?parsed:fallback}
function a100ArmQueuedReservations(requesterKey){return a100ArmSubagentReservations.get(requesterKey)||0}
function a100ArmReservationCount(){let total=0;for(const count of a100ArmSubagentReservations.values())total+=count;return total}
function a100ArmReserve(requesterKey){a100ArmSubagentReservations.set(requesterKey,a100ArmQueuedReservations(requesterKey)+1);let released=false;return {release(){if(released)return;released=true;const remaining=a100ArmQueuedReservations(requesterKey)-1;if(remaining>0)a100ArmSubagentReservations.set(requesterKey,remaining);else a100ArmSubagentReservations.delete(requesterKey);queueMicrotask(a100DrainArmSubagentQueue)}}}
function a100ArmRejectReason(policy){const memory=a100ArmMemorySnapshot();const rejectPercent=a100ArmQueueNumber(policy.memoryRejectPercent,85);const minimumBytes=a100ArmQueueNumber(policy.minimumAvailableBytes,314572800);if(memory.percent>=rejectPercent||memory.available<minimumBytes)return "A100 ARM resource policy: child Agent was not started because memory pressure is "+Math.round(memory.percent)+"% (available "+Math.floor(memory.available/1048576)+" MB). Free memory and retry.";return null}
function a100ArmCanStart(requesterKey, policy){if(a100ArmRejectReason(policy))return false;const memory=a100ArmMemorySnapshot();if(memory.percent>=a100ArmQueueNumber(policy.memoryPausePercent,75))return false;const perAgentMax=Math.max(1,a100ArmQueueNumber(policy.perAgentMaxChildren,1,1));if(countActiveRunsForSession(requesterKey)+a100ArmQueuedReservations(requesterKey)>=perAgentMax)return false;const globalMax=Math.max(1,a100ArmQueueNumber(policy.globalMaxConcurrent,2,1));return countActiveRunsGlobal()+a100ArmReservationCount()<globalMax}
function a100ArmNotificationText(status, task){
  const chinese=/[\u3400-\u9fff]/.test(String(task??""));
  const seconds=a100ReadArmSubagentPolicy().queueTimeoutSeconds;
  const waitText=seconds%60===0?(seconds/60)+(chinese?" 分钟":" minutes"):seconds+(chinese?" 秒":" seconds");
  const messages=chinese?{
    queued:"当前设备资源较高，子任务已排队等待，将在资源恢复后自动继续。",
    started:"设备资源已恢复，子任务已开始执行。",
    queue_full:"当前子任务队列已满，请稍后重试。",
    memory_rejected:"设备内存不足，未启动子任务。请结束占用资源的任务或释放内存后重试。",
    queue_timeout:"任务等待 "+waitText+"后资源仍未恢复，未启动执行。请释放设备资源后重试。",
    cancelled:"主任务已停止或超时，排队子任务已取消，未启动执行。",
    disk_warning:"设备磁盘使用率已达到 "+Math.round(a100ArmDiskSnapshot().percent)+"%，请尽快清理磁盘空间。"
  }:{
    queued:"Device resources are currently high. The subtask is queued and will continue automatically when resources recover.",
    started:"Device resources recovered. The subtask has started.",
    queue_full:"The subtask queue is full. Please try again later.",
    memory_rejected:"Device memory is insufficient, so the subtask was not started. Free resources and try again.",
    queue_timeout:"Resources did not recover after the task waited for "+waitText+", so the subtask was not started. Free resources and try again.",
    cancelled:"The parent task stopped or timed out. The queued subtask was cancelled and was not started.",
    disk_warning:"Device disk usage has reached "+Math.round(a100ArmDiskSnapshot().percent)+"%. Please free disk space as soon as possible."
  };
  return messages[status]??"";
}
function a100ArmCreateNotificationSink(params){
  const origin=params.origin;
  if(isCronSessionKey(params.requesterSessionKey)||!origin?.channel||!origin?.to)return ()=>{};
  const sent=new Set(),exhausted=new Set(),pending=new Map();
  let latest;
  return status=>{
    if(sent.has(status)||exhausted.has(status)||pending.has(status))return;
    latest=status;
    // Cancel only unsent, obsolete notices. Never abort a send whose outcome
    // is unknown and start a second copy alongside it.
    for(const [key,record] of pending)if(key!==status&&record.timer){clearTimeout(record.timer);pending.delete(key)}
    const content=a100ArmNotificationText(status,params.task);
    if(!content)return;
    const idempotencyKey="a100-arm-subagent-resource:"+params.notificationId+":"+status;
    const policy=a100ReadArmSubagentPolicy(),record={attempts:0,timer:null};
    pending.set(status,record);
    const attempt=async()=>{
      record.timer=null;
      if(latest!==status){pending.delete(status);return}
      record.attempts++;
      const controller=new AbortController();
      const timeout=setTimeout(()=>controller.abort(),policy.notificationTimeoutSeconds*1000);timeout.unref?.();
      let delivered=false;
      try{
        const {sendMessage}=await import("./${deliveryModule}");
        const result=await sendMessage({cfg:params.cfg,channel:origin.channel,to:origin.to,accountId:origin.accountId,threadId:origin.threadId,content,requesterSessionKey:params.requesterSessionKey,agentId:params.agentId,idempotencyKey,bestEffort:true,queuePolicy:"best_effort",abortSignal:controller.signal,gateway:{timeoutMs:policy.notificationTimeoutSeconds*1000},mirror:{sessionKey:params.requesterSessionKey,agentId:params.agentId,idempotencyKey}});
        delivered=result?.via==="direct"?Boolean(result.result)&&result.deliveryStatus!=="suppressed":result!==false&&result?.ok!==false;
      }catch{}finally{clearTimeout(timeout)}
      if(delivered){sent.add(status);pending.delete(status);return}
      if(latest!==status||record.attempts>=policy.notificationMaxAttempts){pending.delete(status);exhausted.add(status);return}
      record.timer=setTimeout(()=>void attempt(),policy.notificationRetrySeconds*1000);record.timer.unref?.();
    };
    void attempt();
  };
}
function a100ArmNotify(sink,status){void Promise.resolve(sink?.(status)).catch(()=>{});}
function a100ArmWarnIfDiskHigh(policy,notify){if(a100SharedResourceNotices?.isEnabled())return;if(a100ArmDiskSnapshot().percent>=a100ArmQueueNumber(policy.diskWarningPercent,85))a100ArmNotify(notify,"disk_warning")}
function a100StopArmSubagentQueueTimer(){if(a100ArmSubagentQueue.length||!a100ArmSubagentQueueTimer)return;clearInterval(a100ArmSubagentQueueTimer);a100ArmSubagentQueueTimer=undefined}
function a100EnsureArmSubagentQueueTimer(){if(a100ArmSubagentQueueTimer)return;a100ArmSubagentQueueTimer=setInterval(a100DrainArmSubagentQueue,1000);a100ArmSubagentQueueTimer.unref?.()}
function a100ArmCancelledAdmission(){return {error:"A100 ARM resource policy: parent task stopped or timed out; the queued child Agent was cancelled before starting.",cancelled:true}}
function a100DrainArmSubagentQueue(){const policy=a100ReadArmSubagentPolicy();const waitMs=Math.max(1,a100ArmQueueNumber(policy.queueTimeoutSeconds,600,1))*1000;for(;;){const entry=a100ArmSubagentQueue[0];if(!entry)break;if(entry.signal?.aborted){entry.cancel();continue}const rejection=policy.enabled===false?null:a100ArmRejectReason(policy);if(rejection){entry.finish({error:rejection},"memory_rejected");continue}if(Date.now()-entry.enqueuedAt>=waitMs){entry.finish({error:"A100 ARM resource policy: child Agent waited "+Math.ceil(waitMs/60000)+" minutes in the queue and was not started because resources did not recover."},"queue_timeout");continue}if(policy.enabled!==false&&!a100ArmCanStart(entry.requesterKey,policy))break;entry.finish({lease:a100ArmReserve(entry.requesterKey)},"started")}a100StopArmSubagentQueueTimer()}
async function a100ArmAcquireAdmission(requesterKey,notify,{signal,controllerKey}={}){
  const policy=a100ReadArmSubagentPolicy();if(policy.enabled===false)return {lease:{release(){}}};
  if(signal?.aborted)return a100ArmCancelledAdmission();
  a100ArmWarnIfDiskHigh(policy,notify);const rejection=a100ArmRejectReason(policy);if(rejection){a100ArmNotify(notify,"memory_rejected");return {error:rejection}}
  if(a100ArmSubagentQueue.length===0&&a100ArmCanStart(requesterKey,policy))return {lease:a100ArmReserve(requesterKey)};
  const queueLimit=Math.max(0,a100ArmQueueNumber(policy.queueLimit,3));if(a100ArmSubagentQueue.length>=queueLimit){a100ArmNotify(notify,"queue_full");return {error:"A100 ARM resource policy: child Agent queue is full ("+queueLimit+" waiting). Wait for existing tasks to start or finish, then retry."}}
  return new Promise(resolve=>{
    let finished=false,unregister=()=>{};
    const entry={requesterKey,enqueuedAt:Date.now(),notify,signal,
      finish(result,status){if(finished)return;finished=true;const index=a100ArmSubagentQueue.indexOf(entry);if(index>=0)a100ArmSubagentQueue.splice(index,1);signal?.removeEventListener("abort",entry.cancel);unregister();if(status)a100ArmNotify(notify,status);resolve(result);a100StopArmSubagentQueueTimer()},
      cancel(){entry.finish(a100ArmCancelledAdmission(),"cancelled");queueMicrotask(a100DrainArmSubagentQueue)}
    };
    a100ArmSubagentQueue.push(entry);
    unregister=a100RegisterPendingSubagentCancellation([requesterKey,controllerKey],entry.cancel);
    signal?.addEventListener("abort",entry.cancel,{once:true});
    if(signal?.aborted){entry.cancel();return}
    a100ArmNotify(notify,"queued");a100EnsureArmSubagentQueueTimer();a100DrainArmSubagentQueue();
  });
}
${spawnNeedle}`;
const markerStart=s.indexOf(`/** ${marker}`);
const spawnStart=s.indexOf(spawnNeedle);
if(markerStart>=0){
  if(markerStart>spawnStart) throw new Error(`invalid ARM subagent policy placement: ${file}`);
  s=s.slice(0,markerStart)+helper+s.slice(spawnStart+spawnNeedle.length);
}else s=s.replace(spawnNeedle,helper);
const oldAdmission='\tconst a100ArmAdmissionError = a100ArmSubagentAdmission(cfg, requesterInternalKey, activeChildren);\n\tif (a100ArmAdmissionError) return { status: "forbidden", error: a100ArmAdmissionError };\n';
s=s.replace(oldAdmission,'');
const nativeGate='\tif (activeChildren >= maxChildren) return {\n\t\tstatus: "forbidden",\n\t\terror: `sessions_spawn has reached max active children for this session (${activeChildren}/${maxChildren})`\n\t};\n';
const nativeGatePatched='\tif (a100ReadArmSubagentPolicy().enabled===false && activeChildren >= maxChildren) return {\n\t\tstatus: "forbidden",\n\t\terror: `sessions_spawn has reached max active children for this session (${activeChildren}/${maxChildren})`\n\t};\n';
if(s.includes(nativeGate)) s=s.replace(nativeGate,nativeGatePatched);
else if(!s.includes(nativeGatePatched)) throw new Error(`missing native subagent admission point: ${file}`);
const agentStart='\ttry {\n\t\tconst { spawnedBy: _spawnedBy, workspaceDir: _workspaceDir, ...publicSpawnedMetadata } = spawnedMetadata;\n';
if(!s.includes(agentStart)) throw new Error(`missing child Agent start point: ${file}`);
const admissionPrefix='\tconst a100ArmNotificationSink = a100ArmCreateNotificationSink({ cfg, requesterSessionKey: requesterInternalKey, origin: requesterOrigin, agentId: requesterAgentId, notificationId: childSessionKey, task });\n\tconst a100ArmAdmission = await a100ArmAcquireAdmission(requesterInternalKey, a100ArmNotificationSink);\n\tif (a100ArmAdmission.error) return { status: "forbidden", error: a100ArmAdmission.error, childSessionKey };\n';
s=s.replace(admissionPrefix,'');
// Upgrade releases that already contain the previous queue admission call.
const legacyAdmissionPrefix='\tconst a100ArmAdmission = await a100ArmAcquireAdmission(requesterInternalKey);\n\tif (a100ArmAdmission.error) return { status: "forbidden", error: a100ArmAdmission.error, childSessionKey };\n';
s=s.replace(legacyAdmissionPrefix,'');
const admissionV2=`\t// A100_ARM_ADMISSION_CLEANUP_AND_ABORT
\tconst a100ArmNotificationSink = a100ArmCreateNotificationSink({ cfg, requesterSessionKey: requesterInternalKey, origin: requesterOrigin, agentId: requesterAgentId, notificationId: childSessionKey, task });
\tconst a100ArmAdmission = await a100ArmAcquireAdmission(requesterInternalKey, a100ArmNotificationSink, {signal:ctx.abortSignal,controllerKey:ownership.controllerSessionKey});
\tif (a100ArmAdmission.error || (a100ReadArmSubagentPolicy().enabled!==false && ctx.abortSignal?.aborted)) {
\t\ta100ArmAdmission.lease?.release();
\t\ttry { await rollbackPreparedContextEngine(contextEnginePreparation); } catch {}
\t\tawait cleanupFailedSpawnBeforeAgentStart({childSessionKey,attachmentAbsDir,emitLifecycleHooks:threadBindingReady,deleteTranscript:true});
\t\treturn {status:a100ArmAdmission.cancelled || ctx.abortSignal?.aborted ? "error" : "forbidden",error:a100ArmAdmission.error ?? a100ArmCancelledAdmission().error,childSessionKey};
\t}
`;
if(!s.includes('A100_ARM_ADMISSION_CLEANUP_AND_ABORT'))s=s.replace(agentStart,admissionV2+agentStart);
// The native adapter already supplies the parent run's combined abort/timeout
// signal. Preserve it only for the ARM waiting phase, before any child starts.
const toolBegin=s.indexOf('function createSessionsSpawnTool(opts) {'),toolEnd=s.indexOf('//#region src/agents/tools/sessions-yield-tool.ts',toolBegin);
if(toolBegin<0||toolEnd<toolBegin)throw new Error('unexpected sessions_spawn tool boundary');
let toolSource=s.slice(toolBegin,toolEnd);
if(!toolSource.includes('abortSignal: signal')){
  const execute='execute: async (_toolCallId, args) => {';
  const context='\t\t\t}, {\n\t\t\t\tagentSessionKey: opts?.agentSessionKey,';
  const contextAt=toolSource.lastIndexOf(context);
  if(!toolSource.includes(execute)||contextAt<0)throw new Error('missing native sessions_spawn signal insertion');
  toolSource=toolSource.replace(execute,'execute: async (_toolCallId, args, signal) => {');
  const targetAt=toolSource.lastIndexOf(context);
  toolSource=toolSource.slice(0,targetAt)+toolSource.slice(targetAt).replace(context,'\t\t\t}, {\n\t\t\t\tabortSignal: signal,\n\t\t\t\tagentSessionKey: opts?.agentSessionKey,');
  s=s.slice(0,toolBegin)+toolSource+s.slice(toolEnd);
}
const agentCatch='\t} catch (err) {\n\t\tawait rollbackPreparedContextEngine(contextEnginePreparation);\n';
const agentCatchPatched='\t} catch (err) {\n\t\ta100ArmAdmission.lease.release();\n\t\tawait rollbackPreparedContextEngine(contextEnginePreparation);\n';
if(s.includes(agentCatch)) s=s.replace(agentCatch,agentCatchPatched);
else if(!s.includes(agentCatchPatched)) throw new Error(`missing child Agent failure handler: ${file}`);
const registerCatch='\t} catch (err) {\n\t\tawait rollbackPreparedContextEngine(contextEnginePreparation);\n\t\tif (attachmentAbsDir) try {\n\t\t\tawait promises.rm(attachmentAbsDir, {\n';
const registerCatchPatched='\t} catch (err) {\n\t\ta100ArmAdmission.lease.release();\n\t\tawait rollbackPreparedContextEngine(contextEnginePreparation);\n\t\tif (attachmentAbsDir) try {\n\t\t\tawait promises.rm(attachmentAbsDir, {\n';
if(s.includes(registerCatch)) s=s.replace(registerCatch,registerCatchPatched);
else if(!s.includes(registerCatchPatched)) throw new Error(`missing child Agent registration failure handler: ${file}`);
const afterRegister='\t}\n\tif (hookRunner?.hasHooks("subagent_spawned")) try {';
const afterRegisterPatched='\t}\n\ta100ArmAdmission.lease.release();\n\tif (hookRunner?.hasHooks("subagent_spawned")) try {';
if(s.includes(afterRegister)) s=s.replace(afterRegister,afterRegisterPatched);
else if(!s.includes(afterRegisterPatched)) throw new Error(`missing child Agent registration completion point: ${file}`);
// The launcher bootstrap writes runTimeoutSeconds into agents.defaults. The
// native resolver then applies the same value to every spawn, including ACP.
// Break cache/release hardlinks and validate the complete patch before writes.
const edits=[[registryFile,registrySource],[abortFile,abortSource],[file,s]];
try{
  for(const [target,source] of edits){const staged=target+'.a100-arm-policy-tmp.js';fs.writeFileSync(staged,source);require('node:child_process').execFileSync(process.execPath,['--check',staged])}
  for(const [target] of edits)fs.renameSync(target+'.a100-arm-policy-tmp.js',target);
}finally{for(const [target] of edits)fs.rmSync(target+'.a100-arm-policy-tmp.js',{force:true})}
if(!s.includes(marker)||!s.includes('a100ArmAcquireAdmission')||!s.includes('queueTimeoutSeconds'))throw new Error(`ARM subagent policy patch incomplete: ${file}`);
NODE
node --check "$(find "$ROOT/dist" -maxdepth 1 -type f -name 'openclaw-tools-*.js' -print | head -n1)"
echo "ARM subagent resource policy patched: $ROOT"
