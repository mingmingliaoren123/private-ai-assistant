#!/usr/bin/env bash
set -euo pipefail

# Keep ARM subagent limits isolated from the rest of the OpenClaw patches. The
# runtime reads the shipped JSON policy, so changing limits never requires
# editing this injected code.
ROOT="${1:-}"
[[ -n "$ROOT" && -d "$ROOT/dist" ]] || { echo "usage: $0 <openclaw-package-root>" >&2; exit 2; }
node - "$ROOT" <<'NODE'
const fs=require('node:fs'), path=require('node:path');
const root=path.resolve(process.argv[2]);
const candidates=fs.readdirSync(path.join(root,'dist'),{withFileTypes:true})
  .filter(e=>e.isFile()&&/^openclaw-tools-[A-Za-z0-9_-]+\.js$/.test(e.name))
  .map(e=>path.join(root,'dist',e.name))
  .filter(p=>fs.readFileSync(p,'utf8').includes('async function spawnSubagentDirect(params, ctx)'));
if(candidates.length!==1) throw new Error(`expected one subagent runtime module, found ${candidates.length}`);
const file=candidates[0]; let s=fs.readFileSync(file,'utf8');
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
  fs.writeFileSync(registryFile,registrySource);
}
if(!s.includes('countActiveRunsGlobal')){
  const importNeedle='import { h as registerSubagentRun, i as countActiveRunsForSession } from "./'+path.basename(registryFile)+'";';
  if(!s.includes(importNeedle)) throw new Error(`unexpected subagent registry import: ${file}`);
  s=s.replace(importNeedle,'import { h as registerSubagentRun, i as countActiveRunsForSession, z as countActiveRunsGlobal } from "./'+path.basename(registryFile)+'";');
}
const marker='A100_ARM_SUBAGENT_RESOURCE_POLICY';
const spawnNeedle='async function spawnSubagentDirect(params, ctx) {\n';
if(!s.includes(spawnNeedle)) throw new Error(`unexpected subagent runtime shape: ${file}`);
const helper=`/** ${marker}: FIFO admission for constrained ARM appliances. */
const a100ArmSubagentPolicyDefaults={enabled:true,globalMaxConcurrent:2,perAgentMaxChildren:1,maxSpawnDepth:1,runTimeoutSeconds:1200,queueLimit:3,queueTimeoutSeconds:600,memoryPausePercent:75,memoryRejectPercent:85,minimumAvailableBytes:314572800,heavyTaskSerial:true,reclaimOrphans:true};
let a100ArmSubagentPolicyCache;
const a100ArmSubagentQueue=[];
const a100ArmSubagentReservations=new Map();
let a100ArmSubagentQueueTimer;
function a100ReadArmSubagentPolicy(){
  if(process.arch!=="arm64")return {...a100ArmSubagentPolicyDefaults,enabled:false};
  if(a100ArmSubagentPolicyCache)return a100ArmSubagentPolicyCache;
  const fallback={...a100ArmSubagentPolicyDefaults};
  try{const p=process.env.A100_SUBAGENT_POLICY_PATH;const raw=p?JSON.parse(require('node:fs').readFileSync(p,'utf8')):{};a100ArmSubagentPolicyCache={...fallback,...raw}}catch{a100ArmSubagentPolicyCache=fallback}
  return a100ArmSubagentPolicyCache;
}
function a100ArmMemorySnapshot(){
  try{const text=require('node:fs').readFileSync('/proc/meminfo','utf8');const total=Number(/MemTotal:\\s+(\\d+)/.exec(text)?.[1]||0)*1024;const available=Number(/MemAvailable:\\s+(\\d+)/.exec(text)?.[1]||0)*1024;return {percent:total>0?((total-available)/total)*100:0,available}}
  catch{return {percent:0,available:Number.MAX_SAFE_INTEGER}}
}
function a100ArmQueueNumber(value, fallback, minimum=0){const parsed=Number(value);return Number.isFinite(parsed)&&parsed>=minimum?parsed:fallback}
function a100ArmQueuedReservations(requesterKey){return a100ArmSubagentReservations.get(requesterKey)||0}
function a100ArmReservationCount(){let total=0;for(const count of a100ArmSubagentReservations.values())total+=count;return total}
function a100ArmReserve(requesterKey){a100ArmSubagentReservations.set(requesterKey,a100ArmQueuedReservations(requesterKey)+1);let released=false;return {release(){if(released)return;released=true;const remaining=a100ArmQueuedReservations(requesterKey)-1;if(remaining>0)a100ArmSubagentReservations.set(requesterKey,remaining);else a100ArmSubagentReservations.delete(requesterKey);queueMicrotask(a100DrainArmSubagentQueue)}}}
function a100ArmRejectReason(policy){const memory=a100ArmMemorySnapshot();const rejectPercent=a100ArmQueueNumber(policy.memoryRejectPercent,85);const minimumBytes=a100ArmQueueNumber(policy.minimumAvailableBytes,314572800);if(memory.percent>=rejectPercent||memory.available<minimumBytes)return "A100 ARM resource policy: child Agent was not started because memory pressure is "+Math.round(memory.percent)+"% (available "+Math.floor(memory.available/1048576)+" MB). Free memory and retry.";return null}
function a100ArmCanStart(requesterKey, policy){if(a100ArmRejectReason(policy))return false;const memory=a100ArmMemorySnapshot();if(memory.percent>=a100ArmQueueNumber(policy.memoryPausePercent,75))return false;const perAgentMax=Math.max(1,a100ArmQueueNumber(policy.perAgentMaxChildren,1,1));if(countActiveRunsForSession(requesterKey)+a100ArmQueuedReservations(requesterKey)>=perAgentMax)return false;const globalMax=Math.max(1,a100ArmQueueNumber(policy.globalMaxConcurrent,2,1));return countActiveRunsGlobal()+a100ArmReservationCount()<globalMax}
function a100StopArmSubagentQueueTimer(){if(a100ArmSubagentQueue.length||!a100ArmSubagentQueueTimer)return;clearInterval(a100ArmSubagentQueueTimer);a100ArmSubagentQueueTimer=undefined}
function a100EnsureArmSubagentQueueTimer(){if(a100ArmSubagentQueueTimer)return;a100ArmSubagentQueueTimer=setInterval(a100DrainArmSubagentQueue,1000);a100ArmSubagentQueueTimer.unref?.()}
function a100DrainArmSubagentQueue(){const policy=a100ReadArmSubagentPolicy();if(policy.enabled===false){while(a100ArmSubagentQueue.length)a100ArmSubagentQueue.shift().resolve({lease:a100ArmReserve("")});a100StopArmSubagentQueueTimer();return}const waitMs=Math.max(1,a100ArmQueueNumber(policy.queueTimeoutSeconds,600,1))*1000;for(;;){const entry=a100ArmSubagentQueue[0];if(!entry)break;const rejection=a100ArmRejectReason(policy);if(rejection){a100ArmSubagentQueue.shift();entry.resolve({error:rejection});continue}if(Date.now()-entry.enqueuedAt>=waitMs){a100ArmSubagentQueue.shift();entry.resolve({error:"A100 ARM resource policy: child Agent waited "+Math.ceil(waitMs/60000)+" minutes in the queue and was not started because resources did not recover."});continue}if(!a100ArmCanStart(entry.requesterKey,policy))break;a100ArmSubagentQueue.shift();entry.resolve({lease:a100ArmReserve(entry.requesterKey)})}a100StopArmSubagentQueueTimer()}
async function a100ArmAcquireAdmission(requesterKey){const policy=a100ReadArmSubagentPolicy();if(policy.enabled===false)return {lease:{release(){}}};const rejection=a100ArmRejectReason(policy);if(rejection)return {error:rejection};if(a100ArmSubagentQueue.length===0&&a100ArmCanStart(requesterKey,policy))return {lease:a100ArmReserve(requesterKey)};const queueLimit=Math.max(0,a100ArmQueueNumber(policy.queueLimit,3));if(a100ArmSubagentQueue.length>=queueLimit)return {error:"A100 ARM resource policy: child Agent queue is full ("+queueLimit+" waiting). Wait for existing tasks to start or finish, then retry."};const result=await new Promise(resolve=>{a100ArmSubagentQueue.push({requesterKey,enqueuedAt:Date.now(),resolve});a100EnsureArmSubagentQueueTimer();a100DrainArmSubagentQueue()});return result}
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
const admissionPrefix='\tconst a100ArmAdmission = await a100ArmAcquireAdmission(requesterInternalKey);\n\tif (a100ArmAdmission.error) return { status: "forbidden", error: a100ArmAdmission.error, childSessionKey };\n';
s=s.replace(admissionPrefix,'');
s=s.replace(agentStart,'\tconst a100ArmAdmission = await a100ArmAcquireAdmission(requesterInternalKey);\n\tif (a100ArmAdmission.error) return { status: "forbidden", error: a100ArmAdmission.error, childSessionKey };\n\ttry {\n\t\tconst { spawnedBy: _spawnedBy, workspaceDir: _workspaceDir, ...publicSpawnedMetadata } = spawnedMetadata;\n');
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
fs.writeFileSync(file,s);
if(!s.includes(marker)||!s.includes('a100ArmAcquireAdmission')||!s.includes('queueTimeoutSeconds'))throw new Error(`ARM subagent policy patch incomplete: ${file}`);
NODE
node --check "$(find "$ROOT/dist" -maxdepth 1 -type f -name 'openclaw-tools-*.js' -print | head -n1)"
echo "ARM subagent resource policy patched: $ROOT"
