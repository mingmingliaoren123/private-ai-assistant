import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import policyRuntime from './openclaw-runtime/arm-execution-policy.cjs';
import { copyLocales } from './test-support/copy-locales.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const policyPath = path.join(root, 'config/arm-execution-policy.json');
const policy = JSON.parse(fs.readFileSync(policyPath, 'utf8'));
const createPolicy = options => policyRuntime.createArmExecutionPolicy({ arch: 'arm64', policyPath, ...options });

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'a100-arm-execution-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('ARM seeds native defaults without changing permissions, task timeouts or resource admission', () => {
  const config = {
    tools: { profile: 'coding', exec: { timeoutSec: 1200 } },
    agents: { defaults: { subagents: { maxChildrenPerAgent: 1, runTimeoutSeconds: 1200 } } },
    channels: { telegram: { enabled: true } },
  };
  const original = structuredClone(config);
  createPolicy().applyLoopDetection(config);
  assert.deepEqual(config.tools.loopDetection, policy.loopDetection);
  delete config.tools.loopDetection;
  assert.deepEqual(config, original);
  const lines = createPolicy().buildPromptLines().join('\n');
  assert.match(lines, /Reuse relevant results/);
  assert.match(lines, /refresh results when state may have changed or current information is needed/);
  assert.match(lines, /background process/);
  assert.match(lines, /retain errors and verification evidence/);
  assert.match(lines, /Expand checks when evidence is insufficient and provide complete content when requested/);
  assert.equal(lines.split('## ARM execution efficiency').length - 1, 1);
  assert.ok(lines.length < 750, 'ARM model guidance should remain compact');
});

test('ARM retires only the previous global cap and preserves per-agent settings', () => {
  const runtime = createPolicy();
  const config = { agents: { defaults: { maxConcurrent: 4, timeoutSeconds: 600, compaction: { mode: 'safeguard' }, subagents: { runTimeoutSeconds: 1200 } }, list: [
    { id: 'main', thinkingDefault: 'high', heartbeat: { every: '30m' }, contextTokens: 131072 },
    { id: 'mail_reader', tools: { alsoAllow: ['a100_mail'] } }
  ] }, cron: { enabled: true, maxConcurrentRuns: 8 } };
  const expected = structuredClone(config);
  runtime.removeLegacyContextCap(config);
  assert.deepEqual(config, expected);
  runtime.removeLegacyContextCap(config);
  assert.deepEqual(config, expected);
  config.agents.defaults.thinkingDefault = 'high';
  config.agents.defaults.contextTokens = 65536;
  config.agents.defaults.heartbeat = { every: '1h', target: 'last' };
  const explicit = structuredClone(config);
  runtime.removeLegacyContextCap(config);
  assert.deepEqual(config, explicit);
  const partial = { agents: { defaults: { heartbeat: { target: 'none', lightContext: true } } } };
  runtime.removeLegacyContextCap(partial);
  assert.deepEqual(partial.agents.defaults.heartbeat, { target: 'none', lightContext: true });
});

test('old ARM policy files never seed context, thinking or heartbeat defaults', t => {
  const file = path.join(fixture(t), 'thinking-heartbeat.json');
  fs.writeFileSync(file, JSON.stringify({ ...policy, agentDefaults: {
    thinkingDefault: 'low', heartbeat: { every: '0m' }, contextTokens: 131072,
  } }));
  const runtime = createPolicy({ policyPath: file });
  const fresh = {};
  runtime.removeLegacyContextCap(fresh);
  assert.deepEqual(fresh, {});
  for (const defaults of [
    { thinkingDefault: 'low', heartbeat: { every: '0m' }, contextTokens: 65536 },
    { thinkingDefault: 'adaptive', heartbeat: { every: '30m', target: 'last' }, contextTokens: 262144 },
  ]) {
    const config = { agents: { defaults: structuredClone(defaults) } };
    runtime.removeLegacyContextCap(config);
    assert.deepEqual(config.agents.defaults, defaults);
  }
});

test('invalid ARM initialization values do not enter OpenClaw configuration', t => {
  const file = path.join(fixture(t), 'invalid-defaults.json');
  for (const agentDefaults of [null, [], { thinkingDefault: 'wrong', contextTokens: 100, heartbeat: { every: 'invalid' } }, { contextTokens: 65536.5 }]) {
    fs.writeFileSync(file, JSON.stringify({ ...policy, agentDefaults }));
    const config = {};
    createPolicy({ policyPath: file }).removeLegacyContextCap(config);
    assert.equal(config.agents?.defaults?.thinkingDefault, undefined);
    assert.equal(config.agents?.defaults?.contextTokens, undefined);
    assert.equal(config.agents?.defaults?.heartbeat, undefined);
  }
});

test('X86 has no new guidance or loop defaults', () => {
  const config = { tools: { profile: 'coding' }, agents: { defaults: { contextTokens: 131072 } } };
  const runtime = createPolicy({ arch: 'x64' });
  runtime.applyLoopDetection(config);
  runtime.removeLegacyContextCap(config);
  assert.deepEqual(config, { tools: { profile: 'coding' }, agents: { defaults: { contextTokens: 131072 } } });
  assert.deepEqual(runtime.buildPromptLines(), []);
});

test('operator loop settings and per-agent overrides are preserved', () => {
  for (const loopDetection of [{ enabled: false }, { enabled: true, warningThreshold: 35, criticalThreshold: 45 }]) {
    const config = { tools: { loopDetection }, agents: { list: [{ id: 'custom', tools: { loopDetection: { enabled: false } } }] } };
    const original = structuredClone(config);
    createPolicy().applyLoopDetection(config);
    assert.deepEqual(config, original);
  }
});

test('disabled, missing or malformed policy does not prevent existing tasks', t => {
  const dir = fixture(t);
  for (const [name, text] of [
    ['disabled.json', JSON.stringify({ ...policy, enabled: false })],
    ['malformed.json', '{'],
    ['missing.json', undefined],
  ]) {
    const file = path.join(dir, name);
    if (text !== undefined) fs.writeFileSync(file, text);
    const runtime = createPolicy({ policyPath: file });
    const config = {};
    runtime.applyLoopDetection(config);
    runtime.removeLegacyContextCap(config);
    assert.deepEqual(config, {});
    assert.deepEqual(runtime.buildPromptLines(), []);
  }
});

test('invalid thresholds cannot write an invalid native configuration', t => {
  const dir = fixture(t);
  const file = path.join(dir, 'invalid.json');
  fs.writeFileSync(file, JSON.stringify({ ...policy, loopDetection: { ...policy.loopDetection, warningThreshold: 40 } }));
  const config = {};
  createPolicy({ policyPath: file }).applyLoopDetection(config);
  assert.deepEqual(config, {});
});

test('policy is read once per process and prompt generation does not spawn commands', t => {
  const dir = fixture(t);
  const file = path.join(dir, 'policy.json');
  fs.writeFileSync(file, JSON.stringify(policy));
  const runtime = createPolicy({ policyPath: file });
  const initial = runtime.buildPromptLines();
  fs.writeFileSync(file, '{');
  assert.deepEqual(runtime.buildPromptLines(), initial);
  const config = {};
  runtime.applyLoopDetection(config);
  assert.deepEqual(config.tools.loopDetection, policy.loopDetection);
});

test('only confirmed running long polls receive the waiting exemption', () => {
  const params = { action: 'poll', sessionId: 'live-job', timeout: 30000 };
  const result = { details: { status: 'running' } };
  const arm = createPolicy();
  assert.equal(arm.isActiveProcessWait('process', params, result), true);
  assert.equal(createPolicy({ arch: 'x64' }).isActiveProcessWait('process', params, result), false);
  assert.equal(arm.isActiveProcessWait('process', { ...params, timeout: 0 }, result), false);
  assert.equal(arm.isActiveProcessWait('process', { ...params, action: 'log' }, result), false);
  assert.equal(arm.isActiveProcessWait('process', { ...params, sessionId: '' }, result), false);
  assert.equal(arm.isActiveProcessWait('exec', params, result), false);
  assert.equal(arm.isActiveProcessWait('process', params, { isError: true, details: { status: 'running' } }), false);
  assert.equal(arm.isActiveProcessWait('process', params, { details: { status: 'completed' } }), false);
});

test('full bootstrap seeds ARM settings idempotently and preserves explicit settings', t => {
  const dir = fixture(t);
  const preload = path.join(dir, 'arm.cjs');
  fs.writeFileSync(preload, 'Object.defineProperty(process, "arch", {value:"arm64"});\n');
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin);
  const quote = value => "'" + value.replaceAll("'", "'\\''") + "'";
  fs.writeFileSync(path.join(bin, 'node'), `#!/bin/sh\nexec ${quote(process.execPath)} --require ${quote(preload)} "$@"\n`, { mode: 0o755 });
  const state = path.join(dir, 'state');
  const home = path.join(dir, 'home');
  const configPath = path.join(state, 'openclaw.json');
  const subagentPolicyPath = path.join(dir, 'subagent-policy.json');
  const subagentPolicy = { globalMaxConcurrent: 1.5, perAgentMaxChildren: '4', maxSpawnDepth: -1,
    runTimeoutSeconds: 900, memoryPausePercent: 95, memoryRejectPercent: 80 };
  fs.writeFileSync(subagentPolicyPath, JSON.stringify(subagentPolicy));
  const env = {
    ...process.env, PATH: bin + path.delimiter + process.env.PATH,
    OPENCLAW_STATE_DIR: state, OPENCLAW_CONFIG_PATH: configPath,
    OPENCLAW_HOME: home, OPENCLAW_REPO: '',
    A100_EXECUTION_POLICY_PATH: policyPath,
    A100_SUBAGENT_POLICY_PATH: subagentPolicyPath,
    OPENCLAW_AGENT_MANIFEST: path.join(state, 'agents.manifest.json'),
  };
  const run = () => execFileSync('bash', [path.join(root, 'scripts/openclaw-runtime/bootstrap-state.sh')], { env });
  run();
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  assert.deepEqual(config.tools.loopDetection, policy.loopDetection);
  assert.equal(config.tools.profile, 'coding');
  assert.equal(config.agents.defaults.thinkingDefault, undefined);
  assert.equal(config.agents.defaults.contextTokens, undefined);
  assert.equal(config.agents.defaults.timeoutSeconds, 7200);
  assert.equal(config.tools.web.fetch.timeoutSeconds, 60);
  assert.equal(config.agents.defaults.heartbeat, undefined);
  const normalized = policyRuntime.normalizeSubagentPolicy(subagentPolicy).policy;
  assert.equal(config.agents.defaults.subagents.maxChildrenPerAgent, normalized.perAgentMaxChildren);
  assert.equal(config.agents.defaults.subagents.maxSpawnDepth, normalized.maxSpawnDepth);
  assert.equal(config.agents.defaults.subagents.runTimeoutSeconds, normalized.runTimeoutSeconds);
  assert.equal(config.agents.list.find(agent => agent.id === 'mail_reader').tools.alsoAllow.includes('a100_mail'), true);
  run();
  assert.deepEqual(JSON.parse(fs.readFileSync(configPath, 'utf8')), config);
  config.tools.loopDetection = { enabled: false };
  config.agents.defaults.thinkingDefault = 'high';
  config.agents.defaults.contextTokens = 65536;
  config.agents.defaults.heartbeat = { every: '30m', target: 'none' };
  config.agents.defaults.timeoutSeconds = 1800;
  config.tools.web.fetch = { enabled: false, timeoutSeconds: 45 };
  config.agents.list.find(a => a.id === 'mail_reader').thinkingDefault = 'off';
  fs.writeFileSync(configPath, JSON.stringify(config));
  run();
  assert.deepEqual(JSON.parse(fs.readFileSync(configPath, 'utf8')).tools.loopDetection, { enabled: false });
  const preserved = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  assert.equal(preserved.agents.defaults.thinkingDefault, 'high');
  assert.equal(preserved.agents.defaults.contextTokens, 65536);
  assert.equal(preserved.agents.defaults.timeoutSeconds, 1800);
  assert.deepEqual(preserved.tools.web.fetch, { enabled: false, timeoutSeconds: 45 });
  assert.deepEqual(preserved.agents.defaults.heartbeat, { every: '30m', target: 'none' });
  assert.equal(preserved.agents.list.find(a => a.id === 'mail_reader').thinkingDefault, 'off');
  fs.writeFileSync(subagentPolicyPath, JSON.stringify({ enabled: false, runTimeoutSeconds: 600 }));
  run();
  assert.deepEqual(JSON.parse(fs.readFileSync(configPath, 'utf8')).agents.defaults.subagents, preserved.agents.defaults.subagents);
  // Upgrading an old ARM installation removes only the retired global value.
  const marker = path.join(state, '.a100-model-context-defaults-v1');
  fs.rmSync(marker);
  const legacy = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  legacy.agents.defaults.contextTokens = 131072;
  legacy.agents.list.find(a => a.id === 'main').contextTokens = 65536;
  legacy.models = { providers: { minimax: { models: [{id:'MiniMax-M4',contextWindow:1000000,maxTokens:131072}] } } };
  fs.writeFileSync(configPath, JSON.stringify(legacy));
  run();
  const upgraded = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  assert.equal(upgraded.agents.defaults.contextTokens, undefined);
  assert.equal(upgraded.agents.list.find(a => a.id === 'main').contextTokens, 65536);
  assert.deepEqual(upgraded.models, legacy.models);
  assert.deepEqual(upgraded.agents.defaults.compaction, legacy.agents.defaults.compaction);
  assert.equal(fs.readFileSync(marker, 'utf8'), '1\n');
  run();
  assert.deepEqual(JSON.parse(fs.readFileSync(configPath, 'utf8')), upgraded);
  // An operator can still deliberately choose 131072 after migration.
  upgraded.agents.defaults.contextTokens = 131072;
  fs.writeFileSync(configPath, JSON.stringify(upgraded));
  run();
  assert.equal(JSON.parse(fs.readFileSync(configPath, 'utf8')).agents.defaults.contextTokens, 131072);
});

const nativeRoot = process.env.A100_TEST_OPENCLAW_ROOT;
test('native context guard follows each model and respects explicit user caps', { skip: !nativeRoot }, async () => {
  const name = fs.readdirSync(path.join(nativeRoot, 'dist')).find(name => /^context-window-guard-.*\.js$/.test(name)
    && fs.readFileSync(path.join(nativeRoot, 'dist', name), 'utf8').includes('function resolveContextWindowInfo(params)'));
  const { s: resolve, r: evaluate } = await import(pathToFileURL(path.join(nativeRoot, 'dist', name)));
  const config = {};
  createPolicy().removeLegacyContextCap(config);
  for (const [window, expected] of [[65536, 65536], [131072,131072], [200000, 200000], [1000000, 1000000], [1048576,1048576]]) {
    const info = resolve({ cfg: config, provider: 'test', modelId: 'test', modelContextWindow: window });
    assert.equal(info.tokens, expected);
    assert.equal(evaluate({ info }).shouldBlock, false);
  }
  config.agents = { defaults: { contextTokens: 65536 } };
  assert.equal(resolve({ cfg: config, provider: 'test', modelId: 'test', modelContextWindow: 200000 }).tokens, 65536);
});

test('native prompt patch is repeatable and includes ARM guidance in full and subagent prompts', { skip: !nativeRoot }, t => {
  const dir = fixture(t);
  const packageRoot = path.join(dir, 'openclaw');
  fs.mkdirSync(path.join(packageRoot, 'dist'), { recursive: true });
  fs.mkdirSync(path.join(packageRoot, 'scripts'));
  copyLocales(path.join(packageRoot, 'scripts'));
  fs.copyFileSync(path.join(nativeRoot, 'package.json'), path.join(packageRoot, 'package.json'));
  fs.copyFileSync(path.join(root, 'scripts/openclaw-runtime/arm-execution-policy.cjs'), path.join(packageRoot, 'scripts/arm-execution-policy.cjs'));
  // A published runtime can already import other independent A100 helpers.
  // Include those fixture dependencies without modifying the live runtime.
  const nativeScripts = path.join(nativeRoot, 'scripts');
  if (fs.existsSync(nativeScripts)) for (const helper of fs.readdirSync(nativeScripts)) {
    const destination = path.join(packageRoot, 'scripts', helper);
    if (helper.endsWith('.cjs') && !fs.existsSync(destination)) fs.copyFileSync(path.join(nativeScripts, helper), destination);
  }
  const executionConfig = path.resolve(nativeRoot, '../runtime/agent-execution-policy.json');
  if (fs.existsSync(executionConfig)) {
    fs.mkdirSync(path.join(dir, 'runtime'), { recursive: true });
    fs.copyFileSync(executionConfig, path.join(dir, 'runtime/agent-execution-policy.json'));
  }
  const name = fs.readdirSync(path.join(nativeRoot, 'dist')).find(name => /^system-prompt-config-.*\.js$/.test(name));
  const target = path.join(packageRoot, 'dist', name);
  fs.copyFileSync(path.join(nativeRoot, 'dist', name), target);
  const loopName = fs.readdirSync(path.join(nativeRoot, 'dist')).find(name => /^tool-loop-detection-[A-Za-z0-9_-]+\.js$/.test(name) && !name.startsWith('tool-loop-detection-config-'));
  const loopTarget = path.join(packageRoot, 'dist', loopName);
  fs.copyFileSync(path.join(nativeRoot, 'dist', loopName), loopTarget);
  // Reuse the actual dependency modules without modifying the release tree.
  for (const entry of fs.readdirSync(path.join(nativeRoot, 'dist'))) {
    if (entry !== name && entry !== loopName) fs.symlinkSync(path.join(nativeRoot, 'dist', entry), path.join(packageRoot, 'dist', entry));
  }
  fs.symlinkSync(path.join(nativeRoot, 'node_modules'), path.join(packageRoot, 'node_modules'));
  const patch = path.join(root, 'scripts/patch-openclaw-arm-execution-policy.sh');
  execFileSync('bash', [patch, packageRoot]);
  const once = fs.readFileSync(target, 'utf8');
  const loopOnce = fs.readFileSync(loopTarget, 'utf8');
  execFileSync('bash', [patch, packageRoot]);
  assert.equal(fs.readFileSync(target, 'utf8'), once);
  assert.equal(fs.readFileSync(loopTarget, 'utf8'), loopOnce);
  execFileSync(process.execPath, ['--check', target]);
  execFileSync(process.execPath, ['--check', loopTarget]);
  const start = once.indexOf('function buildAgentSystemPrompt(params) {');
  const end = once.indexOf('\nfunction buildActiveProcessSessionReferenceLines', start);
  assert.ok(once.slice(start, end).includes('lines.push(...a100ArmExecutionPolicy.buildPromptLines());'));
  assert.equal(once.split('lines.push(...a100ArmExecutionPolicy.buildPromptLines());').length - 1, 1);
  execFileSync(process.execPath, ['--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    import {pathToFileURL} from 'node:url';
    const [originalPath, patchedPath, helperPath, policyPath, loopPath] = process.argv.slice(1);
    const original = (await import(pathToFileURL(originalPath))).t;
    const patched = (await import(pathToFileURL(patchedPath))).t;
    const helper = (await import(pathToFileURL(helperPath))).default;
    const base = {
      workspaceDir: '/workspace', toolNames: ['exec', 'process', 'read', 'a100_mail', 'web_search', 'sessions_spawn', 'sessions_yield'],
      extraSystemPrompt: 'Preserve this task context.',
    };
    // Before enabling ARM, rendered X86 prompts must be byte-for-byte equal.
    for (const promptMode of ['full', 'minimal', 'none']) {
      assert.equal(patched({...base, promptMode}), original({...base, promptMode}));
    }
    helper.buildPromptLines = helper.createArmExecutionPolicy({arch:'arm64', policyPath}).buildPromptLines;
    helper.isActiveProcessWait = helper.createArmExecutionPolicy({arch:'arm64', policyPath}).isActiveProcessWait;
    for (const [agentId, channel, promptMode] of [
      ['main', 'webchat', 'full'], ['main', 'openclaw-weixin', 'full'],
      ['mail_reader', 'a100-mail', 'full'], ['child', 'feishu', 'minimal'],
    ]) {
      const result = patched({...base, promptMode, promptSurface: promptMode === 'minimal' ? 'subagent' : 'openclaw_main', runtimeInfo:{agentId, channel}});
      assert.equal(result.split('## ARM execution efficiency').length - 1, 1);
      assert.ok(result.includes('Preserve this task context.'));
      assert.ok(result.includes('a100_mail'));
      assert.ok(result.includes('do not restart healthy work or spawn unnecessary replacements'));
      assert.ok(result.includes('refresh results when state may have changed or current information is needed'));
      assert.ok(result.includes('Expand checks when evidence is insufficient and provide complete content when requested'));
    }
    assert.equal(patched({...base, promptMode:'none'}), original({...base, promptMode:'none'}));
    const {n:recordCall, r:recordOutcome, t:detect} = await import(pathToFileURL(loopPath));
    const config = ${JSON.stringify(policy.loopDetection)};
    function exercise(params, result, expectedLevel) {
      const state = {};
      const scope = {runId:'long-wait-test'};
      for (let i=0; i<60; i++) {
        const check = detect(state, 'process', params, config, scope);
        if (expectedLevel === 'critical' && check.level === 'critical') return;
        assert.notEqual(check.level, 'critical');
        recordCall(state, 'process', params, String(i), config, scope);
        recordOutcome(state, {toolName:'process', toolParams:params, toolCallId:String(i), result, config, runId:scope.runId});
      }
      assert.notEqual(expectedLevel, 'critical', 'expected native no-progress protection');
    }
    exercise({action:'poll', sessionId:'live', timeout:30000}, {details:{status:'running'},content:[{type:'text',text:'no new output'}]});
    exercise({action:'poll', sessionId:'live', timeout:0}, {details:{status:'running'},content:[{type:'text',text:'no new output'}]}, 'critical');
    exercise({action:'poll', sessionId:'done', timeout:30000}, {details:{status:'completed'},content:[{type:'text',text:'finished'}]}, 'critical');
  `, path.join(nativeRoot, 'dist', name), target, path.join(packageRoot, 'scripts/arm-execution-policy.cjs'), policyPath, loopTarget], { stdio: 'pipe' });
});

test('native loop engine blocks stalled repeats but allows progressing calls and new runs', { skip: !nativeRoot }, async () => {
  const name = fs.readdirSync(path.join(nativeRoot, 'dist')).find(name => /^tool-loop-detection-[A-Za-z0-9_-]+\.js$/.test(name) && !name.startsWith('tool-loop-detection-config-'));
  const { n: recordCall, r: recordOutcome, t: detect } = await import(pathToFileURL(path.join(nativeRoot, 'dist', name)));
  const config = policy.loopDetection;
  const scope = { runId: 'first' };
  function record(state, toolName, params, result, id) {
    recordCall(state, toolName, params, id, config, scope);
    recordOutcome(state, { toolName, toolParams: params, result, toolCallId: id, runId: scope.runId, config });
  }
  const stalled = {};
  const params = { command: 'check-one-state' };
  for (let i = 0; i < 20; i++) record(stalled, 'exec', params, { content: [{ type: 'text', text: 'unchanged' }], details: { status: 'completed', exitCode: 0 } }, String(i));
  assert.equal(detect(stalled, 'exec', params, config, scope).level, 'critical');
  assert.equal(detect(stalled, 'exec', params, config, { runId: 'new-run' }).stuck, false);
  const progressing = {};
  for (let i = 0; i < 60; i++) {
    const step = { command: 'step-' + i };
    assert.equal(detect(progressing, 'exec', step, config, scope).stuck, false);
    record(progressing, 'exec', step, { content: [{ type: 'text', text: 'progress-' + i }] }, String(i));
  }
  const background = {};
  const poll = { action: 'poll', sessionId: 'existing-job', timeout: 30000 };
  for (let i = 0; i < 60; i++) {
    assert.notEqual(detect(background, 'process', poll, config, scope).level, 'critical');
    record(background, 'process', poll, { content: [{ type: 'text', text: 'completed-step-' + i }], details: { status: 'running', sessionId: 'existing-job', aggregated: 'completed-step-' + i } }, String(i));
  }
});
