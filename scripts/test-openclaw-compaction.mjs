import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { test } from 'node:test';

const root = path.resolve(import.meta.dirname, '..');

// Exercise the pinned native algorithms without loading providers, credentials
// or native binaries. The production source remains unchanged.
function nativeCompaction(arch) {
  const dist = path.join(root, '.deps/openclaw/package-linux-' + arch, 'dist');
  const read = name => fs.readFileSync(path.join(dist, name), 'utf8');
  const plain = source => source.replace(/^import .*;\r?\n/gm, '').replace(/^export .*;\r?\n?/gm, '');
  const region = (source, start, end) => {
    const a = source.indexOf(start), b = source.indexOf(end, a + start.length);
    assert.ok(a >= 0 && b > a, 'pinned native compaction boundary');
    return source.slice(a, b);
  };
  const selection = read('selection-kQiC501t.js');
  const scope = vm.createContext({
    isRecord: value => value !== null && typeof value === 'object' && !Array.isArray(value),
    normalizeLowercaseStringOrEmpty: value => typeof value === 'string' ? value.toLowerCase() : '',
    log$2: { debug() {} },
  });
  vm.runInContext([
    plain(read('agent-compaction-constants-BHnSZLzH.js')),
    plain(read('cjk-chars-BtjJDifS.js')),
    read('compaction-planning-BD_0nYm1.js').match(/^const SAFETY_MARGIN = .*;$/m)[0],
    plain(read('agent-settings-R-XbC6UK.js')),
    plain(read('tool-result-truncation-CE7-U3RC.js')),
    plain(region(read('attempt.tool-run-context-CT5r1Qgk.js'), '//#region src/agents/embedded-agent-runner/run/preemptive-compaction.ts', '//#endregion')),
    region(selection, '//#region src/agents/embedded-agent-runner/run/midturn-precheck.ts', 'function installContextEngineLoopHook('),
    region(selection, 'function installToolResultContextGuard(', '\n//#endregion'),
    'globalThis.native = { applyAgentCompactionSettingsFromConfig, installToolResultContextGuard, isMidTurnPrecheckSignal, shouldPreemptivelyCompactBeforePrompt };',
  ].join('\n'), scope);
  return scope.native;
}

const user = text => ({ role: 'user', content: [{ type: 'text', text }] });
const result = (id, text) => ({ role: 'toolResult', toolCallId: id, content: [{ type: 'text', text }] });
const toolCall = id => ({ role: 'assistant', content: [{ type: 'toolCall', id, name: 'read', arguments: { path: 'notes.txt' } }] });

for (const arch of ['amd64', 'arm64']) {
  const native = nativeCompaction(arch);

  test(`${arch}: native reserve preserves higher budgets and small model clamps`, () => {
    for (const [current, configured, budget, expected] of [
      [16384, undefined, 131072, 35000],
      [50000, undefined, 131072, 50000],
      [16384, 60000, 131072, 60000],
      [16384, undefined, 32768, 24768],
    ]) {
      let overrides;
      const applied = native.applyAgentCompactionSettingsFromConfig({
        cfg: { agents: { defaults: { compaction: { reserveTokensFloor: 35000, reserveTokens: configured } } } },
        contextTokenBudget: budget,
        settingsManager: {
          getCompactionReserveTokens: () => current,
          getCompactionKeepRecentTokens: () => 20000,
          applyOverrides: value => { overrides = value; },
        },
      });
      assert.equal(applied.compaction.reserveTokens, expected);
      assert.equal(applied.compaction.keepRecentTokens, 20000);
      if (overrides) assert.equal(overrides.compaction.keepRecentTokens, undefined);
    }
  });

  function guard({ enabled = true, fence = 1, original } = {}) {
    const checks = [];
    const agent = { transformContext: original };
    const uninstall = native.installToolResultContextGuard({
      agent, contextWindowTokens: 131072,
      midTurnPrecheck: enabled ? {
        enabled: true, contextTokenBudget: 131072,
        reserveTokens: () => 35000, toolResultMaxChars: 32000,
        getPrePromptMessageCount: () => fence,
        getSystemPrompt: () => '', onMidTurnPrecheck: request => checks.push(request),
      } : undefined,
    });
    return { agent, checks, uninstall };
  }

  test(`${arch}: ordinary tool loop preserves results and the native context hook`, async () => {
    let calls = 0;
    const original = async messages => { calls++; return messages; };
    const g = guard({ original });
    const messages = [user('读取要点'), toolCall('read-1'), result('read-1', '完成')];
    assert.equal(await g.agent.transformContext(messages), messages);
    assert.equal(calls, 1);
    assert.equal(g.checks.length, 0);
    g.uninstall();
    assert.equal(g.agent.transformContext, original);
  });

  test(`${arch}: new tool output triggers recovery before the legacy overflow threshold`, async () => {
    // 85k Latin input tokens + tools fit the old 90% character guard, but do
    // not fit the reserved budget. No tool result is itself oversized.
    const messages = [user('x'.repeat(340000)), toolCall('read-1'), result('read-1', 'done')];
    const snapshot = JSON.stringify(messages);
    const g = guard();
    await assert.rejects(g.agent.transformContext(messages), error => native.isMidTurnPrecheckSignal(error));
    assert.equal(g.checks[0].route, 'compact_only');
    assert.equal(g.checks[0].effectiveReserveTokens, 35000);
    assert.equal(JSON.stringify(messages), snapshot, 'precheck must not rewrite the source transcript');
    g.uninstall();
    const disabled = guard({ enabled: false });
    assert.equal(await disabled.agent.transformContext(messages), messages);
    disabled.uninstall();
  });

  test(`${arch}: old tool history alone does not trigger the mid-turn guard`, async () => {
    const messages = [user('x'.repeat(340000)), result('old', 'previous output')];
    const g = guard({ fence: messages.length });
    assert.equal(await g.agent.transformContext(messages), messages);
    assert.equal(g.checks.length, 0);
    g.uninstall();
  });

  test(`${arch}: accumulated output uses native truncation recovery and can continue`, async () => {
    const messages = [user('read the files')];
    for (let i = 0; i < 8; i++) messages.push(toolCall(`read-${i}`), result(`read-${i}`, 'x'.repeat(25000)));
    const g = guard();
    await assert.rejects(g.agent.transformContext(messages), error => native.isMidTurnPrecheckSignal(error));
    assert.equal(g.checks[0].route, 'truncate_tool_results_only');
    assert.equal(messages.at(-1).content[0].text.length, 25000);
    g.uninstall();
    const recovered = [user('read the files'), toolCall('read-7'), result('read-7', 'Recovered relevant summary')];
    const next = guard();
    assert.equal(await next.agent.transformContext(recovered), recovered);
    assert.equal(next.checks.length, 0);
    next.uninstall();
  });

  test(`${arch}: Chinese input participates in the native token pressure estimate`, () => {
    const decision = native.shouldPreemptivelyCompactBeforePrompt({
      messages: [user('资料'.repeat(42000)), result('read-1', '完成')],
      systemPrompt: '', prompt: '', contextTokenBudget: 131072,
      reserveTokens: 35000, toolResultMaxChars: 32000,
    });
    assert.equal(decision.route, 'compact_only');
    assert.ok(decision.estimatedPromptTokens > decision.promptBudgetBeforeReserve);
  });

  test(`${arch}: native mid-turn continuation preserves the session and avoids resaving the request`, () => {
    const dist = path.join(root, '.deps/openclaw/package-linux-' + arch, 'dist');
    const source = fs.readFileSync(path.join(dist, 'embedded-agent-BgvyyCVT.js'), 'utf8');
    const prompt = source.match(/^const MID_TURN_PRECHECK_CONTINUATION_PROMPT = .*;$/m)[0];
    const resume = source.match(/const continueFromCurrentTranscript = \(\) => \{[\s\S]*?\n\s*\};/)[0];
    const state = vm.runInNewContext(`
      ${prompt}
      let nextAttemptPromptOverride = null, suppressNextUserMessagePersistence = false;
      const activeSessionId = 'existing-session', activeSessionFile = 'existing.jsonl';
      ${resume}
      continueFromCurrentTranscript();
      ({nextAttemptPromptOverride, suppressNextUserMessagePersistence, activeSessionId, activeSessionFile});
    `);
    assert.equal(state.suppressNextUserMessagePersistence, true);
    assert.equal(state.activeSessionId, 'existing-session');
    assert.equal(state.activeSessionFile, 'existing.jsonl');
    assert.match(state.nextAttemptPromptOverride, /after the latest tool result/);
    assert.match(state.nextAttemptPromptOverride, /do not rerun completed tools/);
  });
}
