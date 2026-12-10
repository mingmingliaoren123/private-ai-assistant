'use strict';

// Passive, bounded local sampling. Never calls a model, changes readiness,
// handles termination signals, or modifies task/session/resource policy.
const fs = require('node:fs/promises');
const path = require('node:path');
const {monitorEventLoopDelay} = require('node:perf_hooks');

function createStabilityDiagnostics({log = line => console.warn(line), now = Date.now,
  readFile = file => fs.readFile(file, 'utf8'), statfs = file => fs.statfs(file),
  memoryUsage = () => process.memoryUsage(), uptime = () => process.uptime(),
  createDelayMonitor = () => monitorEventLoopDelay({resolution:100}),
  setTimer = setInterval, clearTimer = clearInterval, lifecycle = process,
  diskPath = process.env.OPENCLAW_STATE_DIR || path.resolve(__dirname, '../../data'),
  invocationId = process.env.INVOCATION_ID, pid = process.pid,
} = {}) {
  const intervalMs=60000, active=new Map();
  let current, sequence=0, cached;
  const finite = value => Number.isFinite(value) && value >= 0 ? Math.round(value*100)/100 : undefined;
  function emit(fields) {try{log('[A100 stability diagnostic] '+JSON.stringify(fields));}catch{}}
  function memory() {
    try {const raw=memoryUsage();return Object.fromEntries(['rss','heapUsed','heapTotal','external','arrayBuffers'].map(k=>[k,finite(raw[k])]));}
    catch {return undefined;}
  }
  function activities() {
    const counts={model:0,tool:0};let oldest;
    for(const row of active.values()){
      counts[row.stage]++;
      if(!oldest||row.startedAt<oldest.startedAt)oldest=row;
    }
    return {...counts,stage:counts.tool?'tool':counts.model?'model':'idle',...(oldest?{oldest:{...oldest,elapsedMs:Math.max(0,now()-oldest.startedAt)}}:{})};
  }
  function snapshot() {
    let seconds;try{seconds=finite(uptime());}catch{}
    return {pid,instanceId:current?.instanceId,uptimeSeconds:seconds,processMemory:memory(),
      activity:activities(),...(cached?{sampledAt:cached.sampledAt,sampleAgeMs:Math.max(0,now()-cached.at),resources:cached.resources}:{})};
  }
  function begin(stage, meta={}) {
    const id=++sequence;
    // Store only identifiers already hashed/validated by request diagnostics.
    const row={stage,startedAt:now()};
    for(const key of ['run','session','channel','provider','model','tool'])
      if(typeof meta[key]==='string'&&/^[a-zA-Z0-9_./:-]{1,100}$/.test(meta[key]))row[key]=meta[key];
    // Native concurrency is bounded; retain a hard cap even for bad callers.
    if(active.size<256)active.set(id,row);
    return ()=>active.delete(id);
  }
  async function sample(scope, event) {
    if(scope!==current||scope.sampling)return;
    scope.sampling=true;
    try {
      const resources={};
      await Promise.all([
        (async()=>{try{
          const raw=await readFile('/proc/meminfo');
          const bytes=key=>{const match=new RegExp('^'+key+':\\s+(\\d+)\\s+kB','m').exec(raw);return match?finite(Number(match[1])*1024):undefined;};
          resources.memory={totalBytes:bytes('MemTotal'),availableBytes:bytes('MemAvailable'),swapTotalBytes:bytes('SwapTotal'),swapFreeBytes:bytes('SwapFree')};
        }catch{resources.memoryUnavailable=true;}})(),
        (async()=>{try{
          const s=await statfs(diskPath);
          resources.disk={totalBytes:finite(Number(s.blocks)*Number(s.bsize)),availableBytes:finite(Number(s.bavail)*Number(s.bsize)),
            totalInodes:finite(Number(s.files)),freeInodes:finite(Number(s.ffree))};
        }catch{resources.diskUnavailable=true;}})(),
        (async()=>{try{
          const raw=await readFile('/proc/vmstat'),match=/^oom_kill\s+(\d+)/m.exec(raw);
          if(match)resources.systemOomKillCount=finite(Number(match[1]));
        }catch{}})(),
        ...['memory','io'].map(kind=>(async()=>{try{
          const raw=await readFile('/proc/pressure/'+kind),match=/^some avg10=([\d.]+)/m.exec(raw);
          if(match)resources[kind+'PressureAvg10']=finite(Number(match[1]));
        }catch{}})()),
      ]);
      if(scope!==current)return;
      try {
        if(scope.delay){resources.eventLoop={p99Ms:finite(scope.delay.percentile(99)/1e6),maxMs:finite(scope.delay.max/1e6)};scope.delay.reset();}
      }catch{}
      cached={at:now(),sampledAt:new Date(now()).toISOString(),resources};
      emit({event,...snapshot()});
    } catch { /* Sampling must never reject into native Gateway work. */ }
    finally{scope.sampling=false;}
  }
  function startGateway({instanceId}={}) {
    try {
      current?.stop('replaced');
      const scope={instanceId:/^\d+:\d+$/.test(instanceId??'')?instanceId:undefined};
      current=scope;cached=undefined;
      try{scope.delay=createDelayMonitor();scope.delay.enable();}catch{}
      const exit=code=>scope.stop(code===0?'process_exit':'process_failure');
      const fatal=()=>emit({event:'uncaught_exception',...snapshot()});
      scope.stop=reason=>{
        if(current!==scope)return;
        emit({event:'gateway_stop',reason:['replaced','startup_failed','restart','shutdown','process_exit','process_failure'].includes(reason)?reason:'shutdown',...snapshot()});
        current=undefined;
        try{clearTimer(scope.timer);}catch{}
        try{scope.delay?.disable();}catch{}
        lifecycle.removeListener('exit',exit);lifecycle.removeListener('uncaughtExceptionMonitor',fatal);
      };
      lifecycle.once('exit',exit);lifecycle.on('uncaughtExceptionMonitor',fatal);
      scope.timer=setTimer(()=>{void sample(scope,'sample');},intervalMs);scope.timer.unref?.();
      emit({event:'gateway_start',...snapshot(),...(typeof invocationId==='string'&&/^[a-f0-9]{32}$/i.test(invocationId)?{serviceInvocation:invocationId}:{})});
      void sample(scope,'initial_sample');
      return scope.stop;
    }catch{try{current?.stop?.('startup_failed');}catch{}return ()=>{};}
  }
  return {startGateway,snapshot,begin};
}
module.exports={...createStabilityDiagnostics(),createStabilityDiagnostics};
