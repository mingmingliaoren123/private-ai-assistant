// Shared per-account transport recovery. No model calls, credentials or payloads.
import fs from 'node:fs';
const defaults = {retryDelaysMs:[60000,120000,300000,600000,1800000],stableResetMs:120000,stopGraceMs:4000};
let configured = {};
try { configured = JSON.parse(fs.readFileSync(new URL('./a100-channel-recovery.json', import.meta.url), 'utf8')); } catch {}
export const recoveryPolicy = {
  retryDelaysMs: Array.isArray(configured.retryDelaysMs) && configured.retryDelaysMs.length && configured.retryDelaysMs.every(n=>Number.isSafeInteger(n)&&n>=1000&&n<=3600000) ? configured.retryDelaysMs : defaults.retryDelaysMs,
  stableResetMs: Number.isSafeInteger(configured.stableResetMs)&&configured.stableResetMs>=1000 ? configured.stableResetMs : defaults.stableResetMs,
  stopGraceMs: Number.isSafeInteger(configured.stopGraceMs)&&configured.stopGraceMs>=100&&configured.stopGraceMs<=4000 ? configured.stopGraceMs : defaults.stopGraceMs,
};
const registryKey = Symbol.for('a100.channel-recovery.v1');
const registry = globalThis[registryKey] ??= new Map();
export const managedChannels = new Set(['openclaw-weixin','whatsapp','feishu','wecom','telegram']);
// Compare inside the process; credentials must never enter status snapshots.
export function connectionMatchesAccount(channel, accountId, account) {
  return registry.get(JSON.stringify([channel,accountId || 'default']))?.connectionMatches?.(account) === true;
}
export function terminalRecoveryReason(channel, error) {
  const code = error?.output?.statusCode ?? error?.error_code ?? error?.errorCode ?? error?.statusCode ?? error?.status;
  const message = String(error?.message ?? error ?? '').toLowerCase();
  if (channel === 'whatsapp' && (code === 401 || message === 'logged-out' || message === 'logged out')) return 'relink';
  if (channel === 'openclaw-weixin' && (code === -14 || message === 'session-expired')) return 'relink';
  if (channel === 'feishu' && (/invalid app_secret|app secret is invalid|invalid app id|pullconnectconfig failed: code=514\b/.test(message))) return 'credentials';
  if (channel === 'telegram' && (code === 401 || /\b401\b.*unauthorized|\bunauthorized\b.*\b401\b/.test(message))) return 'credentials';
  if (channel === 'telegram' && (code === 409 || /terminated by other getupdates|conflict.*getupdates/.test(message))) return 'conflict';
  if (channel === 'wecom' && /auth failure attempts exhausted|invalid bot_id or secret/.test(message)) return 'credentials';
  if (channel === 'wecom' && /kicked by server|connected by another instance|new connection was established elsewhere/.test(message)) return 'conflict';
  if (channel === 'whatsapp' && message === 'conflict') return 'conflict';
  return '';
}
export function abortError() { const err = new Error('Channel transport stopped'); err.name='AbortError'; return err; }
export function abortableDelay(ms, signal) {
  return new Promise((resolve,reject)=>{
    if(signal?.aborted) return reject(abortError());
    const finish=(err)=>{clearTimeout(timer);signal?.removeEventListener('abort',onAbort);err?reject(err):resolve();};
    const onAbort=()=>finish(abortError());
    const timer=setTimeout(()=>finish(),Math.max(0,ms));
    signal?.addEventListener('abort',onAbort,{once:true});
    if(signal?.aborted) onAbort();
  });
}
export function abortableOperation(task, signal, onAbort=()=>{}) {
  return new Promise((resolve,reject)=>{
    let settled=false;
    const finish=(error,value)=>{if(settled)return;settled=true;signal?.removeEventListener('abort',stop);error?reject(error):resolve(value);};
    const stop=()=>{try{onAbort();}catch{}finish(abortError());};
    Promise.resolve(task).then(value=>finish(null,value),error=>finish(error));
    signal?.addEventListener('abort',stop,{once:true});
    if(signal?.aborted)stop();
  });
}
export async function boundedCleanup(task, ms=recoveryPolicy.stopGraceMs) {
  let timer;
  try { return await Promise.race([Promise.resolve(task).then(()=>true,()=>false),new Promise(resolve=>{timer=setTimeout(()=>resolve(false),ms);})]); }
  finally {clearTimeout(timer);}
}
export function accountRecovery(channel, accountId='default', report) {
  const key=JSON.stringify([channel,accountId || 'default']);
  let record=registry.get(key);
  if(!record){
    record={failures:0,next:0,state:'',reason:'',healthySince:0,managed:false,report:null};
    registry.set(key,record);
  }
  if(report) record.report=report;
  const emit=()=>record.report?.(snapshot());
  const snapshot=()=>({a100RecoveryState:record.state,a100RecoveryReason:record.reason,a100RetryAt:record.next,a100TransportManaged:record.managed,...record.connection});
  const api={
    snapshot,
    // Opt-in connection evidence for Feishu binding. A replaced/closed socket
    // cannot publish a late success for the current account lifecycle.
    trackConnection({appId,domain}={}, matchesAccount){
      const owner={};let closed=false;
      record.connectionOwner=owner;
      record.connectionMatches=matchesAccount;
      record.connection={a100ConnectionReady:false,a100ConnectionAppId:String(appId??''),a100ConnectionDomain:String(domain??'feishu')};
      emit();
      return {
        ready(){if(closed||record.connectionOwner!==owner)return;record.connection.a100ConnectionReady=true;emit();},
        close(){closed=true;if(record.connectionOwner!==owner)return;record.connection.a100ConnectionReady=false;emit();}
      };
    },
    reset(){record.failures=0;record.next=0;record.state='';record.reason='';record.healthySince=0;emit();},
    managed(value=true){record.managed=value;emit();},
    begin(){
      // A normal initial/configuration start is not a transport failure.
      // Only a retry following a recorded failure enters recovery state.
      if(record.state==='cooldown'||record.state==='reconnecting'){
        record.next=0;record.state='reconnecting';
      }
      emit();
    },
    healthy(now=Date.now()){
      if(record.state==='blocked')return;
      if(!record.healthySince)record.healthySince=now;
      if(now-record.healthySince>=recoveryPolicy.stableResetMs)record.failures=0;
      record.state='';record.reason='';record.next=0;emit();
    },
    failure(error, reason=terminalRecoveryReason(channel,error),now=Date.now()){
      if(record.state==='blocked')return {terminal:true,delayMs:0};
      if(reason){record.state='blocked';record.reason=reason;record.next=0;record.healthySince=0;emit();return {terminal:true,delayMs:0};}
      if(record.next>now)return {terminal:false,delayMs:record.next-now};
      if(record.healthySince&&now-record.healthySince>=recoveryPolicy.stableResetMs)record.failures=0;
      record.healthySince=0;
      record.failures++;
      const delayMs=recoveryPolicy.retryDelaysMs[Math.min(record.failures-1,recoveryPolicy.retryDelaysMs.length-1)];
      record.state='cooldown';record.reason='network';record.next=now+delayMs;emit();
      return {terminal:false,delayMs};
    },
    async wait(signal){
      if(record.state==='blocked'){
        // Manual reconnect/configuration change stops this lifecycle first.
        while(!signal?.aborted)await abortableDelay(3600000,signal);
        throw abortError();
      }
      await abortableDelay(Math.max(0,record.next-Date.now()),signal);
    }
  };
  return api;
}
