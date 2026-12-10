import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {createStabilityDiagnostics}=require('./openclaw-runtime/stability-diagnostics.cjs');
const {createRequestDiagnostics}=require('./openclaw-runtime/request-diagnostics.cjs');
const turn=()=>new Promise(setImmediate);
const defer=()=>{let resolve;return {promise:new Promise(r=>resolve=r),resolve};};
function fixture(extra={}){
 const events=[],reads=[],timers=[],cleared=[],lifecycle=new EventEmitter();let clock=100000,enabled=0,disabled=0;
 const d=createStabilityDiagnostics({
  log:line=>events.push(JSON.parse(line.slice(line.indexOf('{')))),now:()=>clock,lifecycle,pid:42,invocationId:'a'.repeat(32),
  memoryUsage:()=>({rss:500,heapUsed:100,heapTotal:200,external:50,arrayBuffers:10,private:'ignored'}),uptime:()=>12,
  readFile:async file=>{reads.push(file);if(file==='/proc/meminfo')return 'MemTotal: 4000000 kB\nMemAvailable: 1000000 kB\nSwapTotal: 10000 kB\nSwapFree: 5000 kB\n';if(file==='/proc/vmstat')return 'oom_kill 3\n';return 'some avg10=0.12 avg60=0.00 total=0\n';},
  statfs:async()=>({blocks:100,bsize:4096,bavail:30,files:50,ffree:20}),
  createDelayMonitor:()=>({enable(){enabled++;},disable(){disabled++;},percentile:()=>1000000,max:2000000,reset(){}}),
  setTimer:(fn,ms)=>{const timer={fn,ms,unref(){}};timers.push(timer);return timer;},clearTimer:timer=>cleared.push(timer),...extra,
 });
 return {d,events,reads,timers,cleared,lifecycle,advance:ms=>clock+=ms,monitors:()=>({enabled,disabled})};
}
test('sampling starts only with the Gateway, runs once per minute and never installs signal handlers',async()=>{
 const f=fixture();assert.equal(f.reads.length,0);assert.equal(f.timers.length,0);
 const stop=f.d.startGateway({instanceId:'42:1000'});await turn();
 assert.deepEqual(f.events.map(e=>e.event),['gateway_start','initial_sample']);
 assert.equal(f.timers.length,1);assert.equal(f.timers[0].ms,60000);
 assert.deepEqual(f.lifecycle.eventNames().sort(),['exit','uncaughtExceptionMonitor']);
 const snap=f.d.snapshot();assert.equal(snap.resources.memory.availableBytes,1024000000);assert.equal(snap.resources.disk.availableBytes,122880);
 assert.equal(snap.resources.disk.freeInodes,20);assert.equal(snap.resources.eventLoop.maxMs,2);assert.equal(snap.resources.systemOomKillCount,3);
 f.advance(60000);f.timers[0].fn();await turn();assert.equal(f.events.at(-1).event,'sample');
 stop('shutdown');assert.equal(f.events.at(-1).reason,'shutdown');assert.deepEqual(f.lifecycle.eventNames(),[]);
 assert.deepEqual(f.monitors(),{enabled:1,disabled:1});assert.equal(f.cleared.length,1);
});
test('failure snapshots correlate stages without additional resource reads or logging content',async()=>{
 const f=fixture(),lines=[],d=createRequestDiagnostics({diagnostics:f.d,log:line=>lines.push(JSON.parse(line.slice(line.indexOf('{'))))});
 const stop=f.d.startGateway({instanceId:'42:1000'});await turn();const readCount=f.reads.length;
 const error=Error('private credential and message');
 await assert.rejects(d.model({runId:'private-run',sessionKey:'private-session',provider:'minimax',modelId:'MiniMax-M3'},()=>
  d.tool({toolName:'exec'},async()=>{assert.equal(f.d.snapshot().activity.tool,1);throw error;})),e=>e===error);
 assert.equal(f.reads.length,readCount);assert.equal(lines.length,2);
 assert.equal(lines[0].stability.activity.tool,1);assert.equal(lines[0].stability.activity.model,1);
 assert.equal(lines[0].run,lines[1].run);assert.equal(lines[0].stability.instanceId,'42:1000');
 assert.equal(f.d.snapshot().activity.model,0);assert.equal(f.d.snapshot().activity.tool,0);
 assert.doesNotMatch(JSON.stringify([...f.events,...lines]),/private credential|private-run|private-session/);stop();
});
test('sampling errors are marked unknown and never change successful or failed operations',async()=>{
 const f=fixture({readFile:async()=>{throw Error('private path');},statfs:async()=>{throw Error('private path');},memoryUsage(){throw Error('unavailable');},createDelayMonitor(){throw Error('unavailable');}});
 const stop=f.d.startGateway();await turn();const s=f.d.snapshot();
 assert.equal(s.resources.memoryUnavailable,true);assert.equal(s.resources.diskUnavailable,true);assert.equal(s.processMemory,undefined);
 assert.doesNotMatch(JSON.stringify(f.events),/private path/);stop();
 const d=createRequestDiagnostics({log(){throw Error();},diagnostics:{begin(){throw Error();},snapshot(){throw Error();}}});
 const answer={untouched:true},failure=Error('original');
 assert.equal(await d.model({},async()=>answer),answer);assert.equal(await d.tool({},async()=>answer),answer);
 await assert.rejects(d.model({},async()=>{throw failure;}),e=>e===failure);
 await assert.rejects(d.tool({},async()=>{throw failure;}),e=>e===failure);
});
test('restarts clean up the previous sampler and ignore its late filesystem results',async()=>{
 const hold=defer();let first=true;
 const f=fixture({statfs:async()=>{if(first){first=false;await hold.promise;}return {blocks:10,bsize:1,bavail:5};}});
 const old=f.d.startGateway({instanceId:'42:1000'});await turn();
 const fresh=f.d.startGateway({instanceId:'42:2000'});await turn();
 hold.resolve();await turn();
 assert.equal(f.events.filter(e=>e.event==='initial_sample').length,1);
 assert.equal(f.d.snapshot().instanceId,'42:2000');assert.equal(f.lifecycle.listenerCount('exit'),1);
 old();assert.equal(f.d.snapshot().instanceId,'42:2000');fresh('restart');
 assert.deepEqual(f.monitors(),{enabled:2,disabled:2});assert.equal(f.lifecycle.listenerCount('exit'),0);
});
test('diagnostic cleanup failures cannot replace native results or errors',async()=>{
 const d=createRequestDiagnostics({log(){},diagnostics:{begin(){return ()=>{throw Error('diagnostic cleanup');};},snapshot(){throw Error('diagnostic snapshot');}}});
 const result={untouched:true},failure=Error('native failure');
 assert.equal(await d.model({},async()=>result),result);
 assert.equal(await d.tool({},async()=>result),result);
 await assert.rejects(d.model({},async()=>{throw failure;}),e=>e===failure);
 await assert.rejects(d.tool({},async()=>{throw failure;}),e=>e===failure);
});
test('failed sampler setup releases its monitor and process listeners',()=>{
 const f=fixture({setTimer(){throw Error('timer unavailable');}});
 const stop=f.d.startGateway({instanceId:'42:1000'});
 assert.equal(typeof stop,'function');stop();
 assert.deepEqual(f.lifecycle.eventNames(),[]);
 assert.deepEqual(f.monitors(),{enabled:1,disabled:1});
 assert.equal(f.d.snapshot().instanceId,undefined);
 assert.equal(f.events.at(-1).reason,'startup_failed');
});
test('overlapping samples are skipped, crash monitoring preserves native process behavior',async()=>{
 const hold=defer(),f=fixture({statfs:()=>hold.promise});const stop=f.d.startGateway();await turn();const count=f.reads.length;
 f.timers[0].fn();f.timers[0].fn();await turn();assert.equal(f.reads.length,count);
 f.lifecycle.emit('uncaughtExceptionMonitor',Error('secret error'));
 assert.equal(f.events.at(-1).event,'uncaught_exception');assert.equal(f.lifecycle.listenerCount('uncaughtException'),0);
 f.lifecycle.emit('exit',1);assert.equal(f.events.at(-1).reason,'process_failure');assert.equal(f.cleared.length,1);
 hold.resolve({blocks:1,bsize:1,bavail:0});await turn();assert.equal(f.events.some(e=>e.event==='initial_sample'),false);stop();
});
