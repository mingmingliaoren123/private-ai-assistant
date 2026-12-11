import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import visibility from './openclaw-runtime/skill-tool-visibility.cjs';

const root = path.resolve(import.meta.dirname, '..');
const native = process.env.A100_TEST_OPENCLAW_ROOT || path.join(root, 'release/sta100-dev-amd64/openclaw');
const patcher = path.join(root, 'scripts/patch-openclaw-skill-visibility.mjs');
const { filterSkillsPrompt, requirements } = visibility;
const block = (name, description = 'Skill description') => `  <skill>\n    <name>${name}</name>\n    <description>${description}</description>\n    <location>/workspace/skills/${name}/SKILL.md</location>\n  </skill>`;
const catalog = blocks => 'Use the relevant skill.\n<available_skills>\n' + blocks.join('\n') + '\n</available_skills>';
const exemptions = ['weather', 'himalaya', 'node-connect', 'wecom-send-media', 'wecom-send-template-card', 'wecom-custom', 'feishu-custom', 'constructor'];

test('hides only audited tool-dependent skills, retaining shell skills, custom skills and native channel delivery', () => {
  for (const description of ['中文说明，保留原有回复流程。', 'Keep the existing reply flow.']) {
    const retained = exemptions.map(name => block(name, description));
    const hidden = Object.keys(requirements).map(name => block(name, description));
    const source = catalog([...hidden, ...retained]);
    const result = filterSkillsPrompt(source, ['read', 'exec', 'process', 'a100_mail']);
    for (const item of retained) assert.ok(result.includes(item));
    for (const item of hidden) assert.ok(!result.includes(item));
    assert.ok(source.includes(hidden[0]), 'the cached source remains intact');
  }
});

test('each available tool restores exactly its skills; full tool availability preserves the prompt byte for byte', () => {
  const source = catalog(Object.keys(requirements).map(name => block(name)));
  for (const tool of new Set(Object.values(requirements))) {
    const result = filterSkillsPrompt(source, new Set([tool]));
    for (const [name, required] of Object.entries(requirements)) assert.equal(result.includes(block(name)), tool === required, name);
  }
  assert.equal(filterSkillsPrompt(source, Object.values(requirements)), source);
  assert.equal(filterSkillsPrompt(source, []), '');
});

test('missing inputs and unrecognized prompt formats are not guessed; scopes and repeated calls do not leak grants', () => {
  const source = catalog([block('browser-automation'), block('wecom-send-media')]);
  assert.equal(filterSkillsPrompt(source), source);
  assert.equal(filterSkillsPrompt(source, null), source);
  assert.equal(filterSkillsPrompt(source, 'browser'), source);
  assert.equal(filterSkillsPrompt(undefined, []), undefined);
  assert.equal(filterSkillsPrompt('custom instructions', []), 'custom instructions');
  const malformed = '<available_skills><skill><name>browser-automation</name>';
  assert.equal(filterSkillsPrompt(malformed, []), malformed);
  assert.equal(filterSkillsPrompt(source, [' BROWSER ']), source);
  const denied = filterSkillsPrompt(source, []);
  assert.ok(!denied.includes(block('browser-automation')));
  assert.equal(filterSkillsPrompt(source, ['browser']), source, 'a later authorized run restores the cached entry');
  assert.equal(filterSkillsPrompt(source, []), denied, 'another agent gets no inherited grant');
});

const nativeNames = fs.readdirSync(path.join(native, 'dist'));
function nativeFile(pattern, anchor) {
  const found = nativeNames.filter(name => pattern.test(name) && fs.readFileSync(path.join(native, 'dist', name), 'utf8').includes(anchor));
  assert.equal(found.length, 1);
  return found[0];
}

test('uses final native coding, alsoAllow, agent and provider denial policies without changing them', async () => {
  const load = name => import(pathToFileURL(path.join(native, 'dist', name)));
  const { n: resolve } = await load(nativeFile(/^agent-tools\.policy-.*\.js$/, 'function resolveEffectiveToolPolicy('));
  const { g: profile, l: merge, p: expand } = await load(nativeFile(/^tool-policy-.*\.js$/, 'function mergeAlsoAllowPolicy('));
  const { n: steps, t: apply } = await load(nativeFile(/^tool-policy-pipeline-.*\.js$/, 'function applyToolPolicyPipeline('));
  const source = catalog([block('browser-automation'), block('feishu-doc'), block('wecom-msg'), block('weather')]);
  const tools = [...new Set([...expand(profile('coding').allow), ...Object.values(requirements), 'a100_mail'])].map(name => ({ name }));
  const pluginId = name => name.startsWith('feishu_') ? 'feishu' : name === 'wecom_mcp' ? 'wecom-openclaw-plugin' : name === 'a100_mail' ? 'a100-mail' : undefined;
  for (const [agentTools, providerPolicy, expected] of [
    [{}, {}, []],
    [{ alsoAllow: ['browser', 'a100_mail'] }, {}, ['browser-automation']],
    [{ alsoAllow: ['feishu_doc', 'wecom_mcp'] }, {}, ['feishu-doc', 'wecom-msg']],
    [{ alsoAllow: ['browser'], deny: ['browser'] }, {}, []],
    [{ alsoAllow: ['browser'] }, { deny: ['browser'] }, []],
    [{ profile: 'full' }, {}, ['browser-automation', 'feishu-doc', 'wecom-msg']],
  ]) {
    const config = { tools: { profile: 'coding', byProvider: { deepseek: providerPolicy } }, agents: { list: [{ id: 'main', tools: agentTools }] } };
    const original = structuredClone(config);
    const resolved = resolve({ config, agentId: 'main', modelProvider: 'deepseek' });
    const effective = apply({ tools, toolMeta: tool => pluginId(tool.name) ? { pluginId: pluginId(tool.name) } : undefined,
      steps: steps({ ...resolved, profilePolicy: merge(profile(resolved.profile), resolved.profileAlsoAllow) }), warn() {} });
    const output = filterSkillsPrompt(source, effective.map(tool => tool.name));
    for (const name of ['browser-automation', 'feishu-doc', 'wecom-msg']) assert.equal(output.includes(block(name)), expected.includes(name));
    assert.ok(output.includes(block('weather')));
    assert.deepEqual(config, original);
    if (agentTools.alsoAllow?.includes('a100_mail')) assert.ok(effective.some(tool => tool.name === 'a100_mail'));
  }
});

function patchedFixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'a100-skill-visibility-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const target = path.join(dir, 'openclaw');
  fs.mkdirSync(path.join(target, 'dist'), { recursive: true });
  fs.mkdirSync(path.join(target, 'scripts'));
  fs.copyFileSync(path.join(native, 'package.json'), path.join(target, 'package.json'));
  fs.symlinkSync(path.join(native, 'node_modules'), path.join(target, 'node_modules'));
  const modified = [
    nativeFile(/^system-prompt-config-.*\.js$/, 'function buildAgentSystemPrompt(params) {'),
    nativeFile(/^selection-.*\.js$/, 'async function runEmbeddedAttempt(params) {'),
    nativeFile(/^run-attempt-.*\.js$/, 'function renderCodexSkillsCollaborationInstructions(params) {'),
  ];
  const originals = new Map();
  for (const name of nativeNames) {
    const from = path.join(native, 'dist', name), to = path.join(target, 'dist', name);
    if (modified.includes(name)) { fs.linkSync(from, to); originals.set(from, fs.readFileSync(from, 'utf8')); }
    else fs.symlinkSync(from, to);
  }
  for (const name of fs.readdirSync(path.join(native, 'scripts'))) {
    if (name !== 'skill-tool-visibility.cjs') fs.symlinkSync(path.join(native, 'scripts', name), path.join(target, 'scripts', name));
  }
  // ARM preparation caches can contain patched modules before release
  // assembly installs their helpers. Complete that existing packaging step
  // inside the fixture, without altering the source cache or live runtime.
  for (const name of ['arm-execution-policy.cjs', 'agent-execution-policy.cjs']) {
    if (!fs.existsSync(path.join(target, 'scripts', name))) {
      fs.copyFileSync(path.join(root, 'scripts/openclaw-runtime', name), path.join(target, 'scripts', name));
    }
  }
  fs.copyFileSync(path.join(root, 'scripts/openclaw-runtime/skill-tool-visibility.cjs'), path.join(target, 'scripts/skill-tool-visibility.cjs'));
  const apply = () => execFileSync(process.execPath, [patcher, target], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  return { target, modified, originals, apply };
}

test('patch is repeatable, preserves cache hard links, and is packaged for both architectures', t => {
  const f = patchedFixture(t);
  f.apply();
  const once = f.modified.map(name => fs.readFileSync(path.join(f.target, 'dist', name), 'utf8'));
  f.apply();
  assert.deepEqual(f.modified.map(name => fs.readFileSync(path.join(f.target, 'dist', name), 'utf8')), once);
  for (const [file, before] of f.originals) assert.equal(fs.readFileSync(file, 'utf8'), before);
  const deploy = fs.readFileSync(path.join(root, 'scripts/deploy-local-release.sh'), 'utf8');
  assert.match(deploy, /install -m 0644 .*skill-tool-visibility\.cjs/);
  const patchAt = deploy.indexOf('node "$ROOT/scripts/patch-openclaw-skill-visibility.mjs"');
  assert.ok(patchAt > 0 && patchAt < deploy.indexOf('if [[ "$GOARCH" == arm64 ]]; then', patchAt));
});

test('native shared renderer filters skills and retains authorized deferred tools, Chinese and English content', async t => {
  const f = patchedFixture(t);
  f.apply();
  const { t: render } = await import(pathToFileURL(path.join(f.target, 'dist', f.modified[0])));
  for (const lang of ['中文说明', 'English instructions']) {
    const skillsPrompt = catalog([block('browser-automation', lang), block('wecom-send-media', lang), block('weather', lang)]);
    for (const extra of [[], ['browser']]) {
      const result = render({ config: {}, agentId: 'main', workspaceDir: '/workspace', skillsPrompt,
        toolNames: ['read', 'exec', 'tool_search'], capabilityToolNames: ['read', 'exec', ...extra], runtimeInfo: { channel: 'feishu' } });
      assert.equal(result.includes(block('browser-automation', lang)), extra.includes('browser'));
      assert.ok(result.includes(block('wecom-send-media', lang)));
      assert.ok(result.includes(block('weather', lang)));
    }
  }
  const result = render({ config: {}, agentId: 'mail_reader', workspaceDir: '/workspace', toolNames: ['read', 'exec', 'a100_mail'], skillsPrompt: catalog([block('canvas')]) });
  assert.ok(!result.includes('<available_skills>'));
  assert.ok(result.includes('a100_mail'));
});

test('normal and Codex paths filter only per-run skill text after effective tools are known; reports use it too', t => {
  const f = patchedFixture(t);
  f.apply();
  const run = fs.readFileSync(path.join(f.target, 'dist', f.modified[1]), 'utf8');
  const filterAt = run.indexOf('skillsPrompt = a100SkillToolVisibility.filterSkillsPrompt(skillsPrompt, capabilityToolNames);');
  assert.ok(filterAt > run.indexOf('const toolSearchRunPlan = buildToolSearchRunPlan('));
  assert.ok(filterAt < run.indexOf('skillsPrompt: effectiveSkillsPrompt,', filterAt));
  assert.match(run.slice(filterAt), /const systemPromptReport = buildSystemPromptReport\([\s\S]*?\n\t\t\tskillsPrompt,/);
  const codex = fs.readFileSync(path.join(f.target, 'dist', f.modified[2]), 'utf8');
  assert.match(codex, /filterSkillsPrompt\(params\.skillsSnapshot\?\.prompt, toolBridge\.availableSpecs\.map\(tool => tool\.name\)\)/);
  assert.match(codex, /skillsPrompt: visibleSkillsPrompt\n/);
  assert.match(codex, /skillsPrompt: skillsCollaborationInstructions \? visibleSkillsPrompt \?\? "" : ""/);
  for (const content of [run, codex]) assert.doesNotMatch(content, /params\.skillsSnapshot\.prompt\s*=/);
});

test('unsupported bundles and changed insertion points fail before modifying other modules', t => {
  const f = patchedFixture(t);
  fs.writeFileSync(path.join(f.target, 'package.json'), '{"type":"module","version":"2027.1.0"}');
  assert.throws(f.apply);
  fs.copyFileSync(path.join(native, 'package.json'), path.join(f.target, 'package.json'));
  const changed = path.join(f.target, 'dist', f.modified[2]);
  const content = fs.readFileSync(changed, 'utf8');
  fs.unlinkSync(changed); // Break the fixture hard link before simulating upstream change.
  const anchor=content.includes('A100_SKILL_TOOL_VISIBILITY_CODEX')?'skillsPrompt: visibleSkillsPrompt\n':'skillsPrompt: params.skillsSnapshot?.prompt\n';
  assert.ok(content.includes(anchor),'the fixture must actually change an active insertion point');
  fs.writeFileSync(changed, content.replace(anchor, 'skillsPrompt: upstreamChanged\n'));
  const before = f.modified.map(name => fs.readFileSync(path.join(f.target, 'dist', name), 'utf8'));
  assert.throws(f.apply);
  assert.deepEqual(f.modified.map(name => fs.readFileSync(path.join(f.target, 'dist', name), 'utf8')), before);
  for (const [file, original] of f.originals) assert.equal(fs.readFileSync(file, 'utf8'), original);
});
