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
if(!s.includes(marker)){
  const needle='async function spawnSubagentDirect(params, ctx) {\n';
  if(!s.includes(needle)) throw new Error(`unexpected subagent runtime shape: ${file}`);
  const helper=`/** ${marker}: resource admission for constrained ARM appliances. */
const a100ArmSubagentPolicyDefaults={enabled:true,globalMaxConcurrent:2,perAgentMaxChildren:1,maxSpawnDepth:1,runTimeoutSeconds:1200,queueLimit:3,memoryPausePercent:75,memoryRejectPercent:85,minimumAvailableBytes:314572800,heavyTaskSerial:true,reclaimOrphans:true};
let a100ArmSubagentPolicyCache;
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
function a100ArmSubagentAdmission(cfg, requesterKey, activeChildren){
  const p=a100ReadArmSubagentPolicy(); if(p.enabled===false)return null;
  const max=Math.max(1,Number(p.perAgentMaxChildren)||1); if(activeChildren>=max)return "A100 ARM resource policy: this Agent already has the maximum "+max+" active child Agent. Wait for it to finish before starting another.";
  const globalMax=Math.max(1,Number(p.globalMaxConcurrent)||2); if(countActiveRunsGlobal()>=globalMax)return "A100 ARM resource policy: the device is already running the maximum "+globalMax+" child Agents. Retry after a current task finishes.";
  const memory=a100ArmMemorySnapshot(); if(memory.available<Number(p.minimumAvailableBytes||0)||memory.percent>=Number(p.memoryRejectPercent||85)||memory.percent>=Number(p.memoryPausePercent||75)&&activeChildren>0)return "A100 ARM resource policy: memory pressure is "+Math.round(memory.percent)+"%; new child Agents are temporarily paused. Retry after the current task finishes.";
  return null;
}
${needle}`;
  s=s.replace(needle,helper);
  const gateNeedle='\tconst maxChildren = cfg.agents?.defaults?.subagents?.maxChildrenPerAgent ?? 5;\n\tconst activeChildren = countActiveRunsForSession(requesterInternalKey);\n';
  if(!s.includes(gateNeedle)) throw new Error(`missing subagent admission point: ${file}`);
  const gate=gateNeedle+'\tconst a100ArmAdmissionError = a100ArmSubagentAdmission(cfg, requesterInternalKey, activeChildren);\n\tif (a100ArmAdmissionError) return { status: "forbidden", error: a100ArmAdmissionError };\n';
  s=s.replace(gateNeedle,gate);
  // The launcher bootstrap writes runTimeoutSeconds into agents.defaults. The
  // native resolver then applies the same value to every spawn, including ACP.
  fs.writeFileSync(file,s);
}
if(!s.includes(marker)||!s.includes('a100ArmSubagentAdmission'))throw new Error(`ARM subagent policy patch incomplete: ${file}`);
NODE
node --check "$(find "$ROOT/dist" -maxdepth 1 -type f -name 'openclaw-tools-*.js' -print | head -n1)"
echo "ARM subagent resource policy patched: $ROOT"
