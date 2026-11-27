import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { before, after, test } from 'node:test';
import armRuntime from './openclaw-runtime/arm-execution-policy.cjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const native = process.env.A100_TEST_OPENCLAW_ROOT || path.join(root, '.deps/openclaw/package-linux-arm64');
const policy = JSON.parse(fs.readFileSync(path.join(root, 'config/arm-subagent-policy.json')));
let work, tools, registry, abort;
before(() => {
  work = fs.mkdtempSync(path.join(os.tmpdir(), 'a100-arm-queue-'));
  const pkg = path.join(work, 'openclaw'), dist = path.join(pkg, 'dist');
  fs.mkdirSync(dist, { recursive: true });
  fs.copyFileSync(path.join(native, 'package.json'), path.join(pkg, 'package.json'));
  const selected = [
    [/^openclaw-tools-.*\.js$/, 'async function spawnSubagentDirect(params, ctx)'],
    [/^subagent-registry-.*\.js$/, 'function countActiveRunsForSession(requesterSessionKey)'],
    [/^abort-.*\.js$/, 'function stopSubagentsForRequester(params)'],
    [/^task-registry-delivery-runtime-.*\.js$/, 'export { sendMessage }'],
  ].map(([pattern, anchor]) => fs.readdirSync(path.join(native, 'dist')).find(name => pattern.test(name) && fs.readFileSync(path.join(native, 'dist', name), 'utf8').includes(anchor)));
  for (const name of selected) fs.copyFileSync(path.join(native, 'dist', name), path.join(dist, name));
  const patch = path.join(root, 'scripts/patch-openclaw-arm-subagent-policy.sh');
  execFileSync('bash', [patch, pkg]);
  const first = selected.map(name => fs.readFileSync(path.join(dist, name), 'utf8'));
  execFileSync('bash', [patch, pkg]);
  assert.deepEqual(selected.map(name => fs.readFileSync(path.join(dist, name), 'utf8')), first, 'patch must be idempotent');
  [tools, registry, abort] = first;
});
after(() => { if (work) fs.rmSync(work, { recursive: true, force: true }); });

function setup({ arch = 'arm64', memory = 80, overrides = {}, sendMessage } = {}) {
  let time = 0;
  const timers = new Set(), events = [], counts = new Map();
  const sandbox = {
    process: { arch, env: { A100_SUBAGENT_POLICY_PATH: '/policy' } },
    require: name => {
      if (name === '../scripts/arm-execution-policy.cjs') return armRuntime;
      if (name === '../scripts/arm-resource-notices.cjs') return { isEnabled: () => true };
      if (name === 'node:fs') return { readFileSync: file => file === '/policy' ? JSON.stringify({ ...policy, ...overrides }) : `MemTotal: 4096000 kB\nMemAvailable: ${Math.round(4096000 * (1 - memory / 100))} kB\n` };
      throw Error('unexpected dependency: ' + name);
    },
    setInterval: callback => { const timer = { callback, unref() {} }; timers.add(timer); return timer; },
    clearInterval: timer => timers.delete(timer), queueMicrotask,
    setTimeout: (callback, delay) => { const timer = { callback, delay, unref() {} }; timers.add(timer); return timer; },
    clearTimeout: timer => timers.delete(timer), AbortController, console,
    a100TestSendMessage: sendMessage,
    Date: { now: () => time },
    countActiveRunsForSession: key => counts.get(key) ?? 0,
    countActiveRunsGlobal: () => [...counts.values()].reduce((sum, value) => sum + value, 0),
  };
  vm.createContext(sandbox);
  vm.runInContext(registry.slice(registry.indexOf('// A100_ARM_PENDING_SUBAGENT_CANCELLATION'), registry.indexOf('function countActiveRunsGlobal()')), sandbox);
  const helpers = tools.slice(tools.indexOf('/** A100_ARM_SUBAGENT_RESOURCE_POLICY'), tools.indexOf('async function spawnSubagentDirect(params, ctx)'));
  vm.runInContext(helpers.replace(/const \{sendMessage\}=await import\("[^"\n]+"\);/, 'const sendMessage=a100TestSendMessage;'), sandbox);
  const stopStart = abort.indexOf('function stopSubagentsForRequester(params)'), stopEnd = abort.indexOf('async function tryFastAbortFromMessage(params)', stopStart);
  Object.assign(sandbox, { normalizeRequesterSessionKey: (_, key) => key, abortDeps: { listSubagentRunsForController: () => [] } });
  vm.runInContext(abort.slice(stopStart, stopEnd), sandbox);
  return { sandbox, timers, events, counts,
    memory: value => { memory = value; }, advance: ms => { time += ms; },
    acquire: (key = 'parent', options) => sandbox.a100ArmAcquireAdmission(key, status => events.push([key, status]), options),
    drain: () => sandbox.a100DrainArmSubagentQueue(),
  };
}

test('parent run abort/timeout removes queued work, releases timer and never starts it after recovery', async () => {
  for (const reason of ['user stopped', 'run timed out']) {
    const t = setup(), controller = new AbortController();
    const result = t.acquire('parent', { signal: controller.signal });
    assert.equal(t.timers.size, 1);
    controller.abort(Error(reason));
    assert.equal((await result).cancelled, true);
    assert.equal(t.timers.size, 0);
    t.memory(60); t.drain();
    assert.deepEqual(t.events, [['parent', 'queued'], ['parent', 'cancelled']]);
    assert.equal(t.sandbox.a100CancelPendingSubagents('parent'), 0, 'cancel callback must be removed');
  }
});

test('native /stop finds queued work even before any child has entered the run registry', async () => {
  const t = setup();
  const result = t.acquire('parent', { controllerKey: 'controller' });
  const stopped = t.sandbox.stopSubagentsForRequester({ cfg: {}, requesterSessionKey: 'controller' });
  assert.equal(stopped.stopped, 1);
  assert.equal((await result).cancelled, true);
  assert.equal(t.sandbox.a100CancelPendingSubagents('parent'), 0);
  assert.equal(t.sandbox.a100CancelPendingSubagents('controller'), 0);
  t.memory(60); t.drain();
  assert.equal(t.events.some(([, status]) => status === 'started'), false);
});

test('cancelling one sender frees one slot and leaves other queued tasks in FIFO order', async () => {
  const t = setup(), controller = new AbortController();
  const first = t.acquire('first'), middle = t.acquire('middle', { signal: controller.signal }), last = t.acquire('last');
  assert.match((await t.acquire('overflow')).error, /queue is full/);
  controller.abort(); assert.equal((await middle).cancelled, true);
  const fourth = t.acquire('fourth');
  t.memory(60); t.drain();
  const a = await first, b = await last;
  assert.deepEqual(t.events.filter(([, status]) => status === 'started').map(([key]) => key), ['first', 'last']);
  a.lease.release(); await new Promise(setImmediate);
  const c = await fourth;
  assert.deepEqual(t.events.filter(([, status]) => status === 'started').map(([key]) => key), ['first', 'last', 'fourth']);
  b.lease.release(); c.lease.release();
  assert.equal(t.timers.size, 0);
});

test('memory rejection and queue expiry release cancellation registrations without granting a lease', async () => {
  for (const mode of ['memory', 'timeout']) {
    const t = setup(); const result = t.acquire();
    if (mode === 'memory') t.memory(90); else t.advance(600000);
    t.drain(); const rejected = await result;
    assert.ok(rejected.error); assert.equal(rejected.lease, undefined);
    assert.equal(t.timers.size, 0); assert.equal(t.sandbox.a100CancelPendingSubagents('parent'), 0);
    t.memory(60); t.drain();
    assert.equal(t.events.some(([, status]) => status === 'started'), false);
  }
});

test('healthy immediate admission, ARM concurrency and x86 behavior retain their original limits', async () => {
  const t = setup({ memory: 60 });
  const first = await t.acquire('parent');
  const second = t.acquire('parent');
  assert.equal(t.timers.size, 1, 'same parent still limited to one child');
  first.lease.release(); await new Promise(setImmediate);
  const admitted = await second; admitted.lease.release();
  assert.equal(t.timers.size, 0);
  const x86 = setup({ arch: 'x64', memory: 95 });
  const cancelled = new AbortController(); cancelled.abort();
  assert.ok((await x86.acquire('parent', { signal: cancelled.signal })).lease, 'ARM-specific behavior must remain disabled on x86');
});

test('queue policy validates invalid values and timeout notices use the actual setting', async () => {
  const t = setup({ overrides: { globalMaxConcurrent: 1.5, perAgentMaxChildren: '9', queueLimit: -1,
    memoryPausePercent: 95, memoryRejectPercent: 80, queueTimeoutSeconds: 75 } });
  const p = t.sandbox.a100ReadArmSubagentPolicy();
  assert.equal(p.globalMaxConcurrent, 2); assert.equal(p.perAgentMaxChildren, 1); assert.equal(p.queueLimit, 3);
  assert.equal(p.memoryPausePercent, 75); assert.equal(p.memoryRejectPercent, 85);
  assert.equal(p.heavyTaskSerial, undefined); assert.equal(p.reclaimOrphans, undefined);
  assert.match(t.sandbox.a100ArmNotificationText('queue_timeout', '任务'), /75 秒/);
  assert.match(t.sandbox.a100ArmNotificationText('queue_timeout', 'task'), /75 seconds/);
  const pending = t.acquire(); t.advance(75000); t.drain(); assert.ok((await pending).error);
  const disabled = setup({ memory: 95, overrides: { enabled: false } });
  assert.ok((await disabled.acquire()).lease);
});

const flush = () => new Promise(resolve => setImmediate(resolve));
function notification(t) {
  t.sandbox.isCronSessionKey = () => false;
  return t.sandbox.a100ArmCreateNotificationSink({ origin: { channel: 'feishu', to: 'user', accountId: 'account', threadId: 'thread' },
    requesterSessionKey: 'session', agentId: 'main', notificationId: 'child', task: 'task' });
}
function fireTimer(t, delay) {
  const timer = [...t.timers].find(item => item.delay === delay);
  assert.ok(timer, 'expected timer for ' + delay);
  t.timers.delete(timer); timer.callback();
}

test('subagent notices retry failed delivery only, retain routing and deduplicate success', async () => {
  const calls = [];
  const t = setup({ sendMessage: async params => {
    calls.push(params);
    return calls.length === 1 ? { via: 'direct' } : { via: 'direct', result: { messageId: 'sent' } };
  } });
  const send = notification(t);
  send('queued'); send('queued'); await flush();
  assert.equal(calls.length, 1); fireTimer(t, 30000); await flush();
  assert.equal(calls.length, 2);
  assert.equal(calls[0].idempotencyKey, calls[1].idempotencyKey);
  for (const call of calls) { assert.equal(call.to, 'user'); assert.equal(call.accountId, 'account'); assert.equal(call.threadId, 'thread'); }
  send('queued'); await flush(); assert.equal(calls.length, 2);
  assert.equal(t.timers.size, 0);
});

test('subagent notice retries are bounded and obsolete queue notices are not retried', async () => {
  let calls = 0;
  const t = setup({ sendMessage: async () => { calls++; throw Error('offline'); } });
  const send = notification(t);
  send('queued'); await flush();
  for (let i = 0; i < 2; i++) { fireTimer(t, 30000); await flush(); }
  assert.equal(calls, 3); assert.equal(t.timers.size, 0);
  send('queued'); await flush(); assert.equal(calls, 3);
  const sent = [];
  const recovered = setup({ sendMessage: async params => {
    sent.push(params.content); if (sent.length === 1) throw Error('offline');
    return { via: 'direct', result: { messageId: 'sent' } };
  } });
  const notify = notification(recovered);
  notify('queued'); await flush(); notify('started'); await flush();
  assert.equal(sent.length, 2); assert.match(sent[1], /started/);
  assert.equal(recovered.timers.size, 0);
});

test('a slow notice never launches overlapping retries and late success is deduplicated', async () => {
  let calls = 0, resolveSend, signal;
  const t = setup({ sendMessage: params => { calls++; signal = params.abortSignal; return new Promise(resolve => { resolveSend = resolve; }); } });
  const send = notification(t);
  send('queued'); await flush(); fireTimer(t, 2000);
  assert.equal(signal.aborted, true);
  send('queued'); await flush(); assert.equal(calls, 1);
  resolveSend({ via: 'direct', result: { messageId: 'late-success' } }); await flush();
  send('queued'); await flush(); assert.equal(calls, 1); assert.equal(t.timers.size, 0);
});

test('native sessions_spawn passes its actual parent signal into subagent admission', async () => {
  const start = tools.indexOf('function createSessionsSpawnTool(opts) {'), end = tools.indexOf('//#region src/agents/tools/sessions-yield-tool.ts', start);
  const controller = new AbortController(); let received;
  const sandbox = {
    isAcpRuntimeSpawnAvailable: () => false, hasAnyThreadAvailability: () => false, resolveSessionsSpawnThreadAvailability: () => ({}),
    SESSIONS_SPAWN_SUBAGENT_TOOL_DISPLAY_SUMMARY: 'test', describeSessionsSpawnTool: () => 'test', createSessionsSpawnToolSchema: () => ({}),
    UNSUPPORTED_SESSIONS_SPAWN_PARAM_KEYS: [], UNSUPPORTED_SESSIONS_SPAWN_TIMEOUT_PARAM_KEYS: [],
    readStringParam: (args, key) => args[key], normalizeSubagentTaskName: () => ({}), normalizeToolModelOverride: value => value,
    jsonResult: value => value, addRoleToFailureResult: value => value,
    spawnSubagentDirect: async (_, ctx) => { received = ctx.abortSignal; return { status: 'accepted' }; },
  };
  vm.createContext(sandbox); vm.runInContext(tools.slice(start, end), sandbox);
  assert.equal((await sandbox.createSessionsSpawnTool({ agentSessionKey: 'parent' }).execute('call', { task: 'task' }, controller.signal)).status, 'accepted');
  assert.equal(received, controller.signal);
});

test('every failed admission cleans the provisional native session, attachments and prepared context before returning', async () => {
  const start = tools.indexOf('\t// A100_ARM_ADMISSION_CLEANUP_AND_ABORT'), end = tools.indexOf('\n\ttry {', start);
  const cleanupStart = tools.indexOf('async function cleanupFailedSpawnBeforeAgentStart(params)'), cleanupEnd = tools.indexOf('function resolveSpawnMode(params)', cleanupStart);
  for (const failure of ['memory rejected', 'queue full', 'queue expired', 'cancelled', 'abort-after-grant']) {
    const sessions = new Set(['child']), attachments = new Set(['/attachment']); let rollback = 0, released = 0;
    const controller = new AbortController();
    const sandbox = {
      cfg: {}, requesterInternalKey: 'parent', requesterOrigin: {}, requesterAgentId: 'main', childSessionKey: 'child', task: 'task',
      ownership: { controllerSessionKey: 'parent' }, ctx: { abortSignal: controller.signal }, contextEnginePreparation: {}, attachmentAbsDir: '/attachment', threadBindingReady: true,
      a100ArmCreateNotificationSink: () => () => {}, a100ReadArmSubagentPolicy: () => ({ enabled: true }),
      a100ArmCancelledAdmission: () => ({ error: 'cancelled', cancelled: true }),
      a100ArmAcquireAdmission: async () => {
        if (failure === 'abort-after-grant') { controller.abort(); return { lease: { release: () => released++ } }; }
        return { error: failure, cancelled: failure === 'cancelled' };
      },
      rollbackPreparedContextEngine: async () => { rollback++; if (failure === 'queue full') throw Error('rollback failed'); },
      promises: { rm: async dir => { attachments.delete(dir); } },
      cleanupProvisionalSession: async (key, opts) => { assert.equal(opts.deleteTranscript, true); sessions.delete(key); },
    };
    vm.createContext(sandbox);
    vm.runInContext(tools.slice(cleanupStart, cleanupEnd) + '\nasync function probe(){' + tools.slice(start, end) + '\nreturn {status:"would-start"};}', sandbox);
    const result = await sandbox.probe();
    assert.notEqual(result.status, 'would-start'); assert.equal(rollback, 1);
    assert.equal(sessions.size, 0); assert.equal(attachments.size, 0);
    assert.equal(released, failure === 'abort-after-grant' ? 1 : 0);
  }
});
