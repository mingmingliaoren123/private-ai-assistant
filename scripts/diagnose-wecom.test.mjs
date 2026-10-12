import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRedactor, configSummary, currentA100Identity, legacyA100Identity, diagnosticLogLines, gatewayStatus } from './diagnose-wecom.mjs';

test('reports never expose nested credentials, identifiers or log credentials', () => {
  const redact = createRedactor();
  const config = { channels: { wecom: { botId: 'fixture-bot-123456', secret: 'fixture-secret-987654' } }, gateway: { auth: { token: 'fixture-token-111111' } } };
  redact.learn(config);
  const cleaned = redact.clean({ secret: 'new-unknown-secret', secretPresent: true, botIdPresent: true,
    lastError: 'fixture-secret-987654 / fixture-token-111111 / fixture-bot-123456',
    text: 'Secret="unknown-password" BotID=unknown-bot token=other-token url=https://user:pass@example.test/x' });
  const output = JSON.stringify(cleaned);
  for (const forbidden of ['fixture-secret', 'fixture-token', 'fixture-bot', 'new-unknown', 'unknown-password', 'unknown-bot', 'other-token', 'user:pass']) assert.ok(!output.includes(forbidden), forbidden);
  assert.equal(cleaned.secretPresent, true);
  assert.equal(cleaned.botIdPresent, true);
});

test('configuration evidence distinguishes populated, empty and missing blocks without credentials', () => {
  const config = { channels: { wecom: { enabled: true, botId: 'fixture-bot', secret: 'fixture-secret', accounts: { work: { botId: 'another-bot', secret: 'another-secret' } } } },
    bindings: [{ agentId: 'main', match: { channel: 'wecom', accountId: 'default' } }, { agentId: 'main', match: { channel: 'telegram', accountId: 'default' } }] };
  const report = configSummary(config);
  assert.equal(report.defaultAccount.botIdPresent, true);
  assert.equal(report.accounts.work.secretPresent, true);
  assert.equal(report.defaultAccount.botFingerprint.length, 12);
  assert.equal(report.wecomBindings.length, 1);
  assert.equal(report.bindingCount, 2);
  assert.ok(!JSON.stringify(report).includes('fixture-secret'));
  assert.ok(!JSON.stringify(report).includes('fixture-bot'));
  assert.equal(configSummary({ channels: { wecom: {} } }).wecomEmpty, true);
  assert.equal(configSummary({}).wecomExists, false);
});

test('identity simulation reproduces old lock rules and rejects native layout', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'a100-wecom-diag-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const state = path.join(root, 'data', 'openclaw-state');
  const folder = path.join(state, 'tmp', 'openclaw-1000');
  fs.mkdirSync(folder, { recursive: true });
  const probe = () => ({ startTime: '100', argv: [] });
  fs.writeFileSync(path.join(folder, 'gateway.12345678.lock'), JSON.stringify({ pid: 100, createdAt: 'now', startTime: 100, configPath: '/config' }));
  assert.equal(legacyA100Identity(state, probe).identity, '');
  fs.writeFileSync(path.join(folder, 'gateway.state.lock'), JSON.stringify({ pid: 100, createdAt: 'now', ownerId: 'old-owner', port: 18789 }));
  assert.equal(currentA100Identity(state, probe).identity, 'old-owner');
});

test('current identity recognizes native systemd lock and rejects a reused PID or other profile', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'a100-native-lock-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const state = path.join(root, 'data', 'openclaw-state');
  const configPath = path.join(state, 'openclaw.json');
  const folder = path.join(root, 'openclaw-1000');
  fs.mkdirSync(folder, { recursive: true });
  const file = path.join(folder, `gateway.${crypto.createHash('sha256').update(configPath).digest('hex').slice(0, 8)}.lock`);
  const probe = () => ({ startTime: '100', argv: [] });
  const options = { configPath, uid: 1000, tmpDirs: [root] };
  fs.writeFileSync(file, JSON.stringify({ pid: 123, configPath, startTime: 100 }));
  assert.equal(currentA100Identity(state, probe, options).identity, '123:100');
  assert.equal(legacyA100Identity(state, probe).identity, '');
  fs.writeFileSync(file, JSON.stringify({ pid: 123, configPath, startTime: 99 }));
  assert.equal(currentA100Identity(state, probe, options).identity, '');
  fs.writeFileSync(file, JSON.stringify({ pid: 123, configPath: '/other/config', startTime: 100 }));
  assert.equal(currentA100Identity(state, probe, options).identity, '');
});

test('log collection retains diagnostic events and excludes chat payload', () => {
  const redact = createRedactor();
  const result = diagnosticLogLines('wecom Authentication successful\nconfig.patch changedPaths=channels.wecom\nwecom payload={"text":"private mail"}\nwecom received message: private text\nwecom token=unlearned-token\nnormal unrelated line', redact);
  assert.equal(result.length, 3);
  assert.ok(result[0].includes('Authentication successful'));
  assert.ok(!result.join('\n').includes('private'));
  assert.ok(!result.join('\n').includes('unlearned-token'));
});

test('invalid Gateway port does not open a connection', async () => {
  assert.match((await gatewayStatus({ gateway: { port: -1 } })).error, /invalid Gateway port/);
});

test('RPC sends only connect and read-only non-probing status requests; selects only WeCom', async t => {
  const Original = globalThis.WebSocket;
  const calls = [];
  class FakeSocket extends EventTarget {
    constructor() {
      super(); queueMicrotask(() => this.receive({ type: 'event', event: 'connect.challenge' }));
    }
    receive(frame) { this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(frame) })); }
    send(raw) {
      const request = JSON.parse(raw); calls.push(request);
      const payload = request.method === 'connect' ? { type: 'hello-ok' } : {
        channels: { wecom: { running: true }, telegram: { token: 'must-not-collect' } },
        channelAccounts: { wecom: [{ accountId: 'default', running: true, secret: 'must-not-collect' }] },
      };
      queueMicrotask(() => this.receive({ type: 'res', id: request.id, ok: true, payload }));
    }
    close() {}
  }
  globalThis.WebSocket = FakeSocket;
  t.after(() => { globalThis.WebSocket = Original; });
  const result = await gatewayStatus({ gateway: { port: 18789, auth: { mode: 'token', token: 'internal-only' } } });
  assert.deepEqual(calls.map(call => call.method), ['connect', 'channels.status']);
  assert.equal(calls[0].params.auth.token, 'internal-only');
  assert.deepEqual(calls[1].params, { channel: 'wecom', probe: false, timeoutMs: 3000 });
  assert.equal(result.accounts[0].running, true);
  assert.ok(!JSON.stringify(result).includes('must-not-collect'));
  assert.ok(!JSON.stringify(result).includes('internal-only'));
});
