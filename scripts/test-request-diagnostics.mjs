import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const { createRequestDiagnostics } = require('./openclaw-runtime/request-diagnostics.cjs');

test('model and nested tool failures correlate without logging secrets or message content', async () => {
  const lines = [], d = createRequestDiagnostics({ log: line => lines.push(line) });
  const rawKey = 'private-test-api-key';
  const params = { runId: 'private-run', sessionKey: 'agent:main:feishu:private-user', messageChannel: 'feishu',
    provider: 'minimax', modelId: 'MiniMax-M3', resolvedApiKey: rawKey,
    model: { api: 'anthropic-messages', baseUrl: 'https://username:password@api.example/private-path?apiKey=' + rawKey }, prompt: 'private prompt' };
  const error = new Error(`Error: {'type': 'authorized_error', 'message': 'invalid api key (2049)', 'http_code': '401'} ${rawKey}`);
  const result = { lastAssistant: { errorMessage: error.message } };
  assert.equal(await d.model(params, async () => {
    const toolResult = { isError: true, content: [{ type: 'text', text: error.message }] };
    assert.equal(await d.tool({ toolName: 'web_search' }, async () => toolResult), toolResult);
    return result;
  }), result);
  const events = lines.map(line => JSON.parse(line.slice(line.indexOf('{'))));
  assert.equal(events.length, 2);
  assert.equal(events[0].kind, 'tool'); assert.equal(events[0].tool, 'web_search');
  assert.equal(events[1].kind, 'model');
  for (const event of events) {
    assert.equal(event.channel, 'feishu'); assert.equal(event.httpStatus, 401);
    assert.equal(event.providerCode, '2049'); assert.equal(event.category, 'authentication');
    assert.equal(event.endpoint, 'https://api.example');
    assert.equal(event.run, events[0].run); assert.equal(event.session, events[0].session);
  }
  assert.doesNotMatch(lines.join('\n'), /private-|username|password/);
});

test('diagnostics retain error identity and successful native results, even if logging fails', async () => {
  const d = createRequestDiagnostics({ log() { throw Error('log unavailable'); } });
  const failure = new Error('timeout');
  await assert.rejects(d.model({}, () => Promise.reject(failure)), error => error === failure);
  await assert.rejects(d.tool({}, () => Promise.reject(failure)), error => error === failure);
  const result = { value: 1 };
  assert.equal(await d.model({}, async () => result), result);
  assert.equal(await d.tool({}, async () => result), result);
});

test('independent concurrent runs keep their channels and identifiers isolated', async () => {
  const events = [], d = createRequestDiagnostics({ log: line => events.push(JSON.parse(line.slice(line.indexOf('{')))) });
  await Promise.all(['feishu', 'openclaw-weixin'].map(channel => d.model({ runId: channel, messageChannel: channel }, async () => {
    await new Promise(resolve => setImmediate(resolve));
    await d.tool({ toolName: 'exec' }, async () => ({ details: { status: 'error', error: 'HTTP 401' } }));
    return {};
  })));
  const tools = events.filter(event => event.kind === 'tool');
  assert.equal(tools.length, 2);
  assert.deepEqual(new Set(tools.map(event => event.channel)), new Set(['feishu', 'openclaw-weixin']));
  assert.notEqual(tools[0].run, tools[1].run);
});

test('native diagnostic patch is idempotent, wraps the real model/tool calls and preserves upgrade guards', async t => {
  const native = process.env.A100_TEST_OPENCLAW_ROOT || new URL('../release/sta100-dev-amd64/openclaw/', import.meta.url).pathname;
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'a100-request-diagnostic-'));
  t.after(() => fs.rmSync(work, { recursive: true, force: true }));
  fs.mkdirSync(path.join(work, 'dist')); fs.mkdirSync(path.join(work, 'scripts'));
  fs.copyFileSync(path.join(native, 'package.json'), path.join(work, 'package.json'));
  fs.copyFileSync(new URL('./openclaw-runtime/request-diagnostics.cjs', import.meta.url), path.join(work, 'scripts/request-diagnostics.cjs'));
  const selected = [[/^selection-.*\.js$/, 'async function runEmbeddedAttempt(params) {'],
    [/^agent-tools.before-tool-call-.*\.js$/, 'function wrapToolWithBeforeToolCallHook(']].map(([pattern, anchor]) =>
    fs.readdirSync(path.join(native, 'dist')).find(name => pattern.test(name) && fs.readFileSync(path.join(native, 'dist', name), 'utf8').includes(anchor)));
  const before = selected.map(name => fs.readFileSync(path.join(native, 'dist', name), 'utf8'));
  selected.forEach((name, i) => fs.writeFileSync(path.join(work, 'dist', name), before[i]));
  const patch = new URL('./patch-openclaw-request-diagnostics.sh', import.meta.url).pathname;
  execFileSync('bash', [patch, work]);
  const after = selected.map(name => fs.readFileSync(path.join(work, 'dist', name), 'utf8'));
  execFileSync('bash', [patch, work]);
  assert.deepEqual(selected.map(name => fs.readFileSync(path.join(work, 'dist', name), 'utf8')), after);
  assert.match(after[1], /a100RequestDiagnostics\.tool\(\{toolName:normalizedToolName,ctx\},\(\)=>execute\(toolCallId, effectiveParams, signal, onUpdate\)\)/);
  for (const guard of ['A100_CHAT_UPDATES_DISABLED_BEFORE_AGENT_RUN', 'A100_MANAGED_WEIXIN_REMOVAL_DISABLED', 'A100_SHARED_EXECUTION_RUN']) {
    assert.equal(after[0].includes(guard), before[0].includes(guard));
  }
  const calls = [], result = { untouched: true };
  const sandbox = {
    a100Tasks: { attempt: (params, run) => run(params) },
    a100RequestDiagnostics: createRequestDiagnostics({ log: () => {} }),
    resolveAttemptStreamAuthProfileId: () => undefined,
    a100ResourceNotices: { monitorRun: (params, run) => { calls.push(params); return run(); } },
    a100RunEmbeddedAttemptWithResourceMonitor: () => result,
  };
  vm.createContext(sandbox);
  vm.runInContext(after[0].slice(after[0].indexOf('async function runEmbeddedAttempt(params) {'),
    after[0].indexOf('async function a100RunEmbeddedAttemptWithResourceMonitor(params) {')), sandbox);
  assert.equal(await sandbox.runEmbeddedAttempt({ runId: 'test-run' }), result);
  assert.equal(calls.length, 1);
});
