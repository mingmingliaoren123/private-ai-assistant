import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { after, test } from 'node:test';
import notices from './openclaw-runtime/arm-resource-notices.cjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const configDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'a100-resource-lock-config-'));
const previousEnv = { OPENCLAW_CONFIG_PATH: process.env.OPENCLAW_CONFIG_PATH, OPENCLAW_STATE_DIR: process.env.OPENCLAW_STATE_DIR };
process.env.OPENCLAW_CONFIG_PATH = path.join(configDir, 'openclaw.json');
process.env.OPENCLAW_STATE_DIR = configDir;
await fsp.writeFile(process.env.OPENCLAW_CONFIG_PATH, '{}');
after(async () => {
  for (const [name, value] of Object.entries(previousEnv)) {
    if (value === undefined) delete process.env[name]; else process.env[name] = value;
  }
  await fsp.rm(configDir, { recursive: true, force: true });
});
const native = process.env.A100_TEST_OPENCLAW_ROOT || path.join(root, 'release/sta100-dev-amd64/openclaw');
const dist = path.join(native, 'dist');
const find = (pattern, anchor) => fs.readdirSync(dist).filter(name => pattern.test(name))
  .map(name => path.join(dist, name)).find(file => fs.readFileSync(file, 'utf8').includes(anchor));
const source = fs.readFileSync(find(/^selection-.*\.js$/, 'function createEmbeddedAttemptSessionLockController'), 'utf8');
const lockSource = source.slice(source.indexOf('const TRANSCRIPT_ONLY_OPENCLAW_ASSISTANT_MODELS'), source.indexOf('function installPromptSubmissionLockRelease'));
const transcriptSource = fs.readFileSync(find(/^transcript-.*\.js$/, 'function withOwnedSessionTranscriptWrites'), 'utf8');
const transcript = await import(pathToFileURL(find(/^transcript-.*\.js$/, 'function withOwnedSessionTranscriptWrites')));
const lock = await import(pathToFileURL(find(/^session-write-lock-.*\.js$/, 'async function acquireSessionWriteLock')));
function exportedName(text, local) {
  const match = text.match(new RegExp('\\b' + local + ' as (\\w+)'));
  assert.ok(match, 'pinned native export: ' + local);
  return match[1];
}
const withOwned = transcript[exportedName(transcriptSource, 'withOwnedSessionTranscriptWrites')];
const appendAssistant = transcript[exportedName(transcriptSource, 'appendAssistantMessageToSessionTranscript')];
const acquire = lock.i;
const sandbox = { fs$1: fsp, statSync: fs.statSync, readFileSync: fs.readFileSync, createReadStream: fs.createReadStream,
  createHash, isDeepStrictEqual, AsyncLocalStorage, Buffer, setTimeout, clearTimeout,
  normalizeStringEntries: values => values.map(value => value.trim()).filter(Boolean),
  resolveEmbeddedSessionFileKey: file => path.resolve(file), resolveGlobalSingleton: (_key, create) => create(),
  isSessionWriteLockAcquireError: error => error?.name?.includes('SessionWriteLock'),
};
vm.createContext(sandbox);
vm.runInContext(lockSource + '\nthis.createController = createEmbeddedAttemptSessionLockController;', sandbox);
const policy = JSON.parse(fs.readFileSync(path.join(root, 'config/arm-resource-notices.json')));

test('resource notices use the real native transcript writer while the prompt fence is released', { timeout: 10000 }, async t => {
  const work = await fsp.mkdtemp(path.join(os.tmpdir(), 'a100-resource-lock-'));
  t.after(() => fsp.rm(work, { recursive: true, force: true }));
  const sessionFile = path.join(work, 'session.jsonl'), storePath = path.join(work, 'sessions.json');
  const sessionKey = 'agent:main:resource-regression', sessionId = 'resource-regression';
  await fsp.writeFile(sessionFile, JSON.stringify({ type: 'session', version: 3, id: sessionId, timestamp: new Date().toISOString(), cwd: work }) + '\n'
    + JSON.stringify({ type: 'message', id: 'original-user', parentId: null, message: { role: 'user', content: 'original task' } }) + '\n');
  await fsp.writeFile(storePath, JSON.stringify({ [sessionKey]: { sessionId, sessionFile, updatedAt: Date.now() } }));
  const controller = await sandbox.createController({ acquireSessionWriteLock: acquire,
    lockOptions: { sessionFile, timeoutMs: 1000, staleMs: 60000, maxHoldMs: 60000 } });
  t.after(() => controller.dispose());
  let memory = 60, time = 0, fallbackCalls = 0, stop;
  const timers = new Set(), seen = [];
  const runtime = notices.createResourceNotices({ arch: 'arm64', policyPath: '/policy', now: () => time,
    readFile: file => file === '/policy' ? JSON.stringify(policy) : `MemTotal: 4096000 kB\nMemAvailable: ${Math.round(4096000 * (1 - memory / 100))} kB\n`,
    statfs: () => ({ blocks: 100, bfree: 50, bavail: 50 }),
    setTimer: callback => { timers.add(callback); return callback; }, clearTimer: callback => timers.delete(callback),
  });
  let observed;
  runtime.configure({ mirror: async params => {
    const result = await appendAssistant({ ...params, storePath });
    assert.equal(result.ok, true);
    observed?.();
    return result;
  } });
  const ctx = { SessionKey: sessionKey, Provider: 'webchat', SenderId: 'user', Body: 'original task' };
  await runtime.runReply({ ctx, opts: { onBlockReply: reply => seen.push(reply),
    userTurnTranscriptRecorder: { persistFallback: () => { fallbackCalls++; throw Error('must not run'); } } } }, () =>
    runtime.monitorRun({ sessionId, sessionKey }, async () => {
      stop = runtime.bindSessionWriter((operation, guard) => withOwned({ sessionFile, sessionKey,
        withSessionWriteLock: (write, options) => guard(() => controller.withSessionWriteLock(write, options)),
      }, operation));
      for (const level of [78, 90]) {
        memory = level; time += 31000;
        await controller.releaseForPrompt();
        const persisted = new Promise(resolve => { observed = resolve; });
        for (const callback of timers) callback();
        await persisted;
        await controller.reacquireAfterPrompt();
        await new Promise(setImmediate);
      }
      await stop();
    }));
  assert.equal(fallbackCalls, 0);
  assert.equal(seen.length, 2);
  const rows = (await fsp.readFile(sessionFile, 'utf8')).trim().split('\n').map(JSON.parse);
  assert.equal(rows.filter(row => row.message?.role === 'user').length, 1);
  assert.equal(rows.filter(row => row.message?.model === 'delivery-mirror').length, 2);
  assert.equal(controller.hasSessionTakeover(), false);
  // An unrelated writer must still be rejected; do not disable native safety.
  await controller.releaseForPrompt();
  await fsp.appendFile(sessionFile, JSON.stringify({ type: 'message', message: { role: 'user', content: 'uncoordinated write' } }) + '\n');
  await assert.rejects(controller.reacquireAfterPrompt(), /session file changed while embedded prompt lock was released/);
});
