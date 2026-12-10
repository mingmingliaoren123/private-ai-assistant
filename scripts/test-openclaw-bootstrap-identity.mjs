import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bootstrap = path.join(root, 'scripts/openclaw-runtime/bootstrap-state.sh');

function fixture(t, config, identity, manifest) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'a100-bootstrap-identity-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const state = path.join(dir, 'state');
  const home = path.join(dir, 'home');
  const configPath = path.join(state, 'openclaw.json');
  const workspace = path.join(home, '.openclaw', 'workspace');
  fs.mkdirSync(state, { recursive: true });
  if (config !== undefined) fs.writeFileSync(configPath, JSON.stringify(config));
  if (identity !== undefined) {
    fs.mkdirSync(workspace, { recursive: true });
    fs.writeFileSync(path.join(workspace, 'IDENTITY.md'), identity);
  }
  const manifestPath = path.join(state, 'agents.manifest.json');
  if (manifest !== undefined) fs.writeFileSync(manifestPath, JSON.stringify(manifest));
  execFileSync('bash', [bootstrap], {
    env: { ...process.env, OPENCLAW_STATE_DIR: state, OPENCLAW_CONFIG_PATH: configPath, OPENCLAW_HOME: home, OPENCLAW_AGENT_MANIFEST: manifestPath, OPENCLAW_PROFILE: 'a100' },
  });
  return {
    config: JSON.parse(fs.readFileSync(configPath, 'utf8')),
    identity: fs.readFileSync(path.join(workspace, 'IDENTITY.md'), 'utf8'),
    manifest: fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : undefined,
  };
}

test('fresh initialization gives the main Agent the AI Assistant identity', t => {
  const result = fixture(t);
  const main = result.config.agents.list.find(agent => agent.id === 'main');
  assert.equal(main.identity.name, 'AI Assistant');
  assert.equal(result.config.agents.defaults.workspace, '~/.openclaw/workspace');
  assert.equal(result.config.agents.defaults.timeoutSeconds, 7200);
  assert.equal(result.config.agents.defaults.compaction.reserveTokensFloor, 35000);
  assert.equal(result.config.agents.defaults.compaction.midTurnPrecheck.enabled, true);
  assert.equal(result.config.tools.web.fetch.timeoutSeconds, 60);
	assert.equal(result.config.session.dmScope, 'per-account-channel-peer');
  assert.match(result.identity, /\*\*Name:\*\* AI Assistant/);
  assert.match(result.identity, /不要使用内部 Profile、目录或技术代号/);
});

test('migration fills blank main identity without changing unrelated configuration', t => {
  const result = fixture(t, {
    gateway: { mode: 'local' },
    agents: { defaults: { maxConcurrent: 2, timeoutSeconds: 1800 }, list: [{ id: 'main', identity: {} }, { id: 'other', identity: { name: 'Other' } }] },
    channels: { telegram: { enabled: false } },
		session: { idleMinutes: 30 },
    custom: { keep: true },
  }, '# IDENTITY.md - Who Am I?\n\n- **Name:**\n  _(pick something you like)_\n');
  assert.equal(result.config.agents.list.find(agent => agent.id === 'main').identity.name, 'AI Assistant');
  assert.equal(result.config.agents.list.find(agent => agent.id === 'other').identity.name, 'Other');
  assert.equal(result.config.agents.defaults.workspace, '~/.openclaw/workspace');
  assert.equal(result.config.agents.defaults.maxConcurrent, 2);
  assert.equal(result.config.agents.defaults.timeoutSeconds, 1800);
  assert.equal(result.config.channels.telegram.enabled, false);
	assert.equal(result.config.session.dmScope, 'per-account-channel-peer');
	assert.equal(result.config.session.idleMinutes, 30);
  assert.deepEqual(result.config.custom, { keep: true });
  assert.match(result.identity, /\*\*Name:\*\* AI Assistant/);
});

test('migrates the previous managed A100 identity to AI Assistant', t => {
  const legacyIdentity = '# IDENTITY.md - A100 助手\n\n- **Name:** A100 助手\n- **Nature:** A100 应用的默认 AI 助手\n- **Role:** 通过 OpenClaw 为用户提供聊天、通道和工具能力\n\n自我介绍或说明身份时，统一使用“A100 助手”，不要使用内部 Profile、目录或技术代号作为产品名称。\n';
  const result = fixture(t, {
    agents: { defaults: {}, list: [{ id: 'main', identity: { name: 'A100 助手' } }] },
  }, legacyIdentity);
  assert.equal(result.config.agents.list.find(agent => agent.id === 'main').identity.name, 'AI Assistant');
  assert.match(result.identity, /\*\*Name:\*\* AI Assistant/);
});

test('migrates the previous A100 Assistant default without changing custom identities', t => {
  const legacyIdentity = '# IDENTITY.md - A100 Assistant\n\n- **Name:** A100 Assistant\n- **Nature:** A100 应用的默认 AI 助手\n- **Role:** 通过 OpenClaw 为用户提供聊天、通道和工具能力\n\n自我介绍或说明身份时，统一使用“A100 Assistant”，不要使用内部 Profile、目录或技术代号作为产品名称。\n';
  const result = fixture(t, {
    agents: { defaults: {}, list: [{ id: 'main', identity: { name: 'A100 Assistant' } }] },
  }, legacyIdentity);
  assert.equal(result.config.agents.list.find(agent => agent.id === 'main').identity.name, 'AI Assistant');
  assert.match(result.identity, /\*\*Name:\*\* AI Assistant/);
});

test('explicit custom default workspace is preserved', t => {
  const result = fixture(t, {
    agents: { defaults: { workspace: '~/company-openclaw-workspace' }, list: [{ id: 'main' }] },
  });
  assert.equal(result.config.agents.defaults.workspace, '~/company-openclaw-workspace');
});

test('explicit custom main identity and workspace file are preserved', t => {
  const customIdentity = '# IDENTITY.md\n\n- **Name:** 企业自定义助手\n- **Role:** Custom role\n';
  const result = fixture(t, {
    agents: { defaults: {}, list: [{ id: 'main', identity: { name: '企业自定义助手', emoji: 'custom' } }] },
  }, customIdentity);
  const main = result.config.agents.list.find(agent => agent.id === 'main');
  assert.deepEqual(main.identity, { name: '企业自定义助手', emoji: 'custom' });
  assert.equal(result.identity, customIdentity);
});

test('free-form identity files without a Name field are preserved', t => {
  const customIdentity = '# My Identity\n\nI am a deliberately customized company assistant.\n';
  const result = fixture(t, {
    agents: { defaults: {}, list: [{ id: 'main' }] },
  }, customIdentity);
  assert.equal(result.config.agents.list.find(agent => agent.id === 'main').identity.name, 'AI Assistant');
  assert.equal(result.identity, customIdentity);
});

test('updates only the A100-managed mail_reader instruction', t => {
  const manifest = { agents: [
    { id: 'main', instructions: 'Keep this main instruction.' },
    { id: 'mail_reader', instructions: 'Old A100 mail instruction.', workspace: '~/.openclaw/workspace-mail-reader' },
    { id: 'custom', instructions: 'Keep this custom instruction.' },
  ] };
  const result = fixture(t, undefined, undefined, manifest);
  const mail = result.manifest.agents.find(agent => agent.id === 'mail_reader');
  assert.match(mail.instructions, /mailbox=sent/);
  assert.equal(result.manifest.agents.find(agent => agent.id === 'main').instructions, 'Keep this main instruction.');
  assert.equal(result.manifest.agents.find(agent => agent.id === 'custom').instructions, 'Keep this custom instruction.');
  assert.equal(mail.workspace, '~/.openclaw/workspace-mail-reader');
});


test('web fetch default preserves explicit network configuration', t => {
  const tools = { profile: 'coding', web: {
    fetch: { enabled: false, timeoutSeconds: 42, maxChars: 10000 },
    search: { enabled: false, provider: 'brave', apiKey: 'fixture-not-a-real-key' },
  } };
  const result = fixture(t, { tools });
  assert.deepEqual(result.config.tools.web, tools.web);
});

test('compaction enables native mid-turn recovery and raises only a lower reserve floor', t => {
  for (const reserveTokensFloor of [undefined, 0, 20000, 35000, 50000]) {
    const compaction = {
      mode: 'safeguard', reserveTokensFloor, reserveTokens: 60000,
      keepRecentTokens: 16000, model: 'existing/model',
      midTurnPrecheck: { enabled: false }, memoryFlush: { enabled: false },
    };
    const defaults = { contextTokens: 131072, timeoutSeconds: 7200, compaction };
    const result = fixture(t, { agents: { defaults } });
    assert.deepEqual(result.config.agents.defaults.compaction, {
      ...compaction,
      reserveTokensFloor: Math.max(35000, reserveTokensFloor ?? 0),
      midTurnPrecheck: { enabled: true },
    });
    assert.equal(result.config.agents.defaults.contextTokens, defaults.contextTokens);
    assert.equal(result.config.agents.defaults.timeoutSeconds, defaults.timeoutSeconds);
    const again = fixture(t, result.config);
    assert.deepEqual(again.config.agents.defaults.compaction, result.config.agents.defaults.compaction);
  }
});
