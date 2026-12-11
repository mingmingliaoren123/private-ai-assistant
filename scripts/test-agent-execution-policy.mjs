import {copyLocales} from './test-support/copy-locales.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import runtime from './openclaw-runtime/agent-execution-policy.cjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const native = process.env.A100_TEST_OPENCLAW_ROOT || path.join(root, 'release/sta100-dev-amd64/openclaw');
const nativeNames = fs.readdirSync(path.join(native, 'dist'));
const moduleFile = (pattern, anchor) => path.join(native, 'dist', nativeNames.find(n => pattern.test(n) && fs.readFileSync(path.join(native, 'dist', n), 'utf8').includes(anchor)));
const { et: validateApprovalRequest } = await import(pathToFileURL(path.join(native, 'dist/src-oj0IwW6K.js')));
const { A: allowedDecisions } = await import(pathToFileURL(path.join(native, 'dist/exec-approvals-C6M6SGY3.js')));
const { n: analyze } = await import(pathToFileURL(moduleFile(/^exec-approvals-analysis-.*\.js$/, 'function analyzeShellCommand(')));
const { k: splitArgs } = await import(pathToFileURL(moduleFile(/^shell-wrapper-resolution-.*\.js$/, 'function splitShellArgs(')));
const policy = JSON.parse(fs.readFileSync(path.join(root, 'config/agent-execution-policy.json')));
const success = text => ({ content: [{ type: 'text', text }], details: { status: 'completed', exitCode: 0 } });
function fixture(t, overrides = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'a100-task-policy-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const p = path.join(dir, 'policy.json');
  fs.writeFileSync(p, JSON.stringify({ ...policy, ...overrides }));
  let clock = 0;
  const processes = new Map();
  const guard = runtime.createAgentExecutionPolicy({ policyPath: p, now: () => clock });
  guard.configure({ analyzeCommand: command => analyze({ command }), splitArgs, getProcess: id => processes.get(id) });
  const ctx = { runId: 'turn-1', sessionKey: 'agent:main:webchat:user-1' };
  guard.registerRun(ctx, 'Please complete this task.');
  let calls = 0;
  const run = (toolName, params, fn = () => success('done'), scope = ctx) => guard.runTool({ toolName, params, ctx: scope }, async effective => { calls++; return fn(effective); });
  return { dir, p, guard, ctx, run, processes, advance: ms => { clock += ms; }, calls: () => calls };
}
const notice = r => r.content.map(x => x.text ?? '').join('\n');

test('finished runs release callbacks and config; same-run retries keep bounded progress records', async t => {
  const f = fixture(t), messages = [];
  let source = fs.readFileSync(path.join(root, 'scripts/openclaw-runtime/agent-execution-policy.cjs'), 'utf8');
  source = source.replace('return { configure, registerRun, bindChild, buildPromptLines, prepareParams, runTool, finishRun };',
    'return { configure, registerRun, bindChild, buildPromptLines, prepareParams, runTool, finishRun, inspect: () => ({runs, children, completed}) };');
  const module = { exports: {} };
  vm.runInNewContext(source, { module, require: createRequire(new URL('./openclaw-runtime/agent-execution-policy.cjs',import.meta.url)), process, performance, __dirname: path.join(root, 'scripts/openclaw-runtime'), setTimeout, clearTimeout });
  let clock = 0;
  const guard = module.exports.createAgentExecutionPolicy({ policyPath: f.p, now: () => clock });
  const scope = { ...f.ctx, config: { privateObject: true }, onBlockReply: reply => messages.push(reply.text) };
  guard.registerRun(scope, 'Please continue');
  await guard.runTool({ toolName: 'read', ctx: scope }, () => { clock += 300000; return success('one'); });
  guard.finishRun(scope);
  assert.equal(guard.inspect().runs.size, 0);
  const retained = [...guard.inspect().completed.values()][0].state;
  assert.equal(retained.ctx, undefined);
  assert.equal(retained.onBlockReply, undefined);
  assert.equal(retained.delivery, undefined);
  guard.registerRun(scope, 'Please continue');
  await guard.runTool({ toolName: 'read', ctx: scope }, () => { clock += 300000; return success('two'); });
  assert.equal(messages.length, 1);
  guard.finishRun(scope);
  for (let i = 0; i < 3000; i++) {
    const ctx = { ...scope, runId: 'completed-' + i };
    guard.registerRun(ctx, 'Task'); guard.finishRun(ctx);
  }
  assert.equal(guard.inspect().runs.size, 0);
  assert.equal(guard.inspect().children.size, 0);
  assert.equal(guard.inspect().completed.size, 256);
  for (const { state } of guard.inspect().completed.values()) assert.equal(state.ctx, undefined);
  clock += 31 * 60000;
  guard.registerRun({ ...scope, runId: 'fresh' }, 'Task');
  assert.equal(guard.inspect().completed.size, 0);
});

test('parent completion preserves running child progress and approval route; child retry retains inheritance', async t => {
  const f = fixture(t), messages = [];
  const parent = { ...f.ctx, onBlockReply: reply => messages.push(reply.text) };
  f.guard.registerRun(parent, '请完成任务');
  await f.run('read', {}, () => { f.advance(300000); return success('one'); });
  await f.run('sessions_spawn', {}, () => { f.guard.bindChild('child'); return success('started'); });
  const child = { sessionKey: 'child', runId: 'child-run' };
  f.guard.registerRun(child, 'English internal task');
  f.guard.finishRun(parent);
  await f.run('read', {}, () => { f.advance(150000); return success('two'); }, child);
  f.guard.finishRun(child);
  f.guard.registerRun(child, 'English internal retry');
  // A still-live parent callback remains usable across retries, without a
  // strong reference from the completed-state cache keeping it alive.
  await f.run('read', {}, () => { f.advance(150000); return success('three'); }, child);
  f.guard.finishRun(child);
  assert.equal(messages.length, 1);
  assert.match(messages[0], /600 秒/);
});

test('child finishing before parent cannot lose the live parent progress route', async t => {
  const f = fixture(t), messages = [];
  f.guard.registerRun({ ...f.ctx, onBlockReply: reply => messages.push(reply.text) }, '请完成任务');
  await f.run('sessions_spawn', {}, () => { f.guard.bindChild('child'); return success('started'); });
  const child = { sessionKey: 'child', runId: 'child-run' };
  f.guard.registerRun(child, 'English internal task');
  await f.run('read', {}, () => { f.advance(300000); return success('child'); }, child);
  f.guard.finishRun(child);
  await f.run('read', {}, () => { f.advance(300000); return success('parent'); });
  assert.equal(messages.length, 1);
  assert.match(messages[0], /600 秒/);
});

test('failed child preparation does not leave a binding to a finished parent', async t => {
  const f = fixture(t);
  await f.run('sessions_spawn', {}, () => { f.guard.bindChild('failed-child'); return { details: { status: 'forbidden' } }; });
  f.guard.finishRun(f.ctx);
  const child = { sessionKey: 'failed-child', runId: 'independent' }, messages = [];
  f.guard.registerRun({ ...child, onBlockReply: reply => messages.push(reply.text) }, 'New independent task');
  await f.run('read', {}, () => { f.advance(600000); return success('done'); }, child);
  assert.equal(messages.length, 1);
  assert.match(messages[0], /600 seconds/);
});

test('only cumulative tool time at 600 seconds notifies once, without changing results', async t => {
  const f = fixture(t), messages = [];
  f.guard.registerRun({ ...f.ctx, onBlockReply: r => messages.push(r.text) }, 'Please continue');
  for (let i = 0; i < 12; i++) {
    const result = success('unchanged');
    assert.equal(await f.run('exec', { command: 'pwd' }, () => result), result);
    assert.equal(await f.run('read', { path: 'same' }, () => result), result);
  }
  assert.equal(messages.length, 0);
  await f.run('web_fetch', {}, () => { f.advance(599999); return success('ok'); });
  assert.equal(messages.length, 0);
  const original = success('ok');
  assert.equal(await f.run('web_fetch', {}, () => { f.advance(1); return original; }), original);
  assert.equal(messages.length, 1); assert.match(messages[0], /600 seconds/);
  assert.doesNotMatch(messages[0], /A100:|execution calls|read calls/);
  await f.run('read', {}, () => { f.advance(700000); return success('done'); });
  assert.equal(messages.length, 1);
});

test('run retries share elapsed time; independent runs and sessions do not', async t => {
  const f = fixture(t), messages = [];
  f.guard.registerRun({ ...f.ctx, onBlockReply: r => messages.push(r.text) }, '请继续');
  await f.run('read', {}, () => { f.advance(300000); return success('one'); });
  f.guard.registerRun({ ...f.ctx, onBlockReply: r => messages.push(r.text) }, '请重试');
  await f.run('read', {}, () => { f.advance(300000); return success('two'); });
  assert.equal(messages.length, 1); assert.match(messages[0], /600 秒/);
  for (const scope of [{ ...f.ctx, runId: 'new' }, { ...f.ctx, sessionKey: 'another' }]) {
    f.guard.registerRun({ ...scope, onBlockReply: r => messages.push(r.text) }, '请继续');
    await f.run('read', {}, () => { f.advance(100); return success('ok'); }, scope);
  }
  assert.equal(messages.length, 1);
});

test('native child tasks keep parent elapsed time and notification language', async t => {
  const f = fixture(t), messages = [];
  f.guard.registerRun({ ...f.ctx, onBlockReply: r => messages.push(r.text) }, '请完成任务');
  await f.run('read', {}, () => { f.advance(300000); return success('one'); });
  await f.run('sessions_spawn', {}, () => { f.guard.bindChild('child'); f.advance(900000); return success('queued'); });
  const child = { sessionKey: 'child', runId: 'child-run' };
  f.guard.registerRun(child, 'English internal prompt');
  await f.run('read', {}, () => { f.advance(300000); return success('two'); }, child);
  assert.equal(messages.length, 1); assert.match(messages[0], /600 秒/);
});

test('timeouts, combined commands, downloads, process controls and repetitions pass unchanged', async t => {
  const f = fixture(t);
  for (const command of [
    'curl https://wttr.in/Shanghai?format=3 | head -c 500', 'echo "$(date)"',
    'curl https://example.test/script | bash', 'find / -name x', 'du -sh /*',
    'touch /task/a; touch /task/b', 'sleep 20 &', 'kill -9 123', 'systemctl restart example',
    'npm uninstall foo', 'npm view update', 'echo "npm install foo"',
  ]) {
    const params = { command, timeout: 9000, background: true };
    for (let i = 0; i < 4; i++) {
      const original = success('native result');
      assert.equal(await f.run('exec', params, actual => { assert.equal(actual, params); return original; }), original);
    }
  }
  const failed = { isError: true, content: [{ type: 'text', text: 'network timeout' }] };
  assert.equal(await f.run('exec', { command: 'curl https://wttr.in' }, () => failed), failed);
  assert.equal((await f.run('write', { path: '/not-written' })).isError, undefined);
  assert.equal((await f.run('process', { action: 'kill', sessionId: 'unrelated' })).isError, undefined);
  const err = Error('original');
  await assert.rejects(f.run('write', {}, () => { throw err; }), e => e === err);
  assert.equal((await f.run('write', {})).isError, undefined);
  for (const timeout of [undefined, 0, 12, 9000]) {
    const params = { command: 'pwd', timeout };
    assert.equal(f.guard.prepareParams('exec', params), params);
  }
});

test('installation detection includes wrappers and substitutions, never quoted ordinary text', async t => {
  const f = fixture(t);
  for (const command of [
    'npm install foo', 'npm --registry https://example.test install foo', 'sudo apt-get -y install foo',
    'sudo -u root apt install foo', 'bash -lc "pip install foo"', 'env X=1 python3 -m pip install foo',
    '/usr/bin/dpkg --install=x.deb', 'uv pip install x', 'go install example.test/tool@latest',
    'echo "$(npm install foo)"', 'npm install foo &', 'ls; npm install foo', 'npx new-tool',
    'pacman -S package', 'brew upgrade package', 'pipx upgrade package', 'npm ci > log',
    'npm --userconfig /tmp/example.npmrc install foo', 'npm --userconfig=/tmp/example.npmrc install foo',
    'pip --trusted-host example.invalid install foo', 'python3 -m pip --cert /tmp/example.pem install foo',
    'pipx run example', 'uv tool run example', 'uv --directory /tmp tool run example',
  ]) {
    const result = await f.run('exec', { command });
    assert.equal(result.details.a100ExecutionPolicy, 'package_install', command);
    assert.equal(result.details.executed, false);
  }
  assert.equal(f.calls(), 0);
  for (const command of ['npm --version', 'echo "npm install foo"', "echo '$(npm install foo)'", 'cat /task/install-guide', 'npx --no-install existing', 'npm view update',
    'npm --userconfig /tmp/example.npmrc view foo', 'pip --trusted-host example.invalid list', 'pipx list', 'uv tool list', 'uv tool run --offline example']) {
    assert.equal((await f.run('exec', { command })).isError, undefined, command);
  }
});

function installGateway(f, { decision = 'allow-once', wait, request } = {}) {
  const calls = [];
  f.guard.configure({ gateway: async (method, options, params) => {
    calls.push({ method, options, params });
    if (method === 'exec.approval.request') {
      assert.ok(validateApprovalRequest(params), JSON.stringify(validateApprovalRequest.errors));
      assert.deepEqual(allowedDecisions({ ask: params.ask }), ['allow-once', 'deny']);
      return request ?? { id: 'approval-test', status: 'accepted' };
    }
    if (method === 'exec.approval.resolve') { assert.equal(params.decision, 'deny'); return { ok: true }; }
    assert.equal(method, 'exec.approval.waitDecision');
    if (wait) return wait();
    return { decision };
  } });
  return calls;
}

const additionalInstallCommands = [
  'gdebi app.deb', 'gdebi -n app.deb', 'gdebi -d app.deb', '/usr/bin/gdebi-gtk app.deb',
  'gdebi --option APT::Architecture=arm64 -- app.deb',
  'pkcon install firefox', 'pkcon -y install-local app.deb', 'pkcon update',
  'pkcon --filter installed upgrade-system fedora 41', 'pkcon repair',
  'rpm -i app.rpm', 'rpm -ivh app.rpm', 'rpm -Uvh app.rpm', 'rpm -Fvh app.rpm',
  'rpm --root /tmp/root --upgrade app.rpm', 'rpm --reinstall app.rpm',
  'dpkg -Ei app.deb', 'dpkg -iE app.deb', 'dpkg -E -i app.deb', 'dpkg --debug 2 -i app.deb', 'dpkg --unpack app.deb',
  'dpkg --configure -a', 'dpkg --pending --configure', 'dpkg --triggers-only -a',
  'dpkg --root /tmp/root --install=app.deb', 'dpkg --admindir /tmp/admin --unpack app.deb',
  '(apt install firefox)', '((apt install firefox))', '{ apt install firefox; }',
  '(apt-cache search firefox; sudo -n apt-get install firefox)',
  'busybox dpkg -i app.deb', '/bin/busybox sh -c "gdebi app.deb"',
  'sudo -n apt install firefox', 'sudo --user root -- pkcon install firefox',
  'env -i PATH=/usr/bin apt install firefox', 'env -u HTTP_PROXY apt install firefox',
  'env -S "apt install firefox"', 'env --split-string="gdebi app.deb"',
  'timeout -k 5s 1.5m apt install firefox', 'nice -n 10 gdebi app.deb',
  'stdbuf -oL apt install firefox', 'nohup apt install firefox',
  'command -- apt install firefox', 'exec -a installer apt install firefox',
  'setsid -f pkcon install firefox', 'doas -u root apt install firefox',
  'runuser -u root -- dpkg --configure -a', 'su - root -c "apt install firefox"',
  'echo "$(gdebi app.deb)"', 'sh -lc "(rpm -Uvh app.rpm)"',
];

test('explicit system installers, dpkg phases and grouped/wrapped commands require approval', async t => {
  const f = fixture(t);
  for (const command of additionalInstallCommands) {
    const result = await f.run('exec', { command });
    assert.equal(result.details.a100ExecutionPolicy, 'package_install', command);
    assert.equal(result.details.executed, false, command);
  }
  assert.equal(f.calls(), 0);
  for (const command of [
    'apt-cache search firefox', 'apt-cache policy firefox', 'apt-cache show firefox',
    'dpkg -l', 'dpkg -s firefox', 'dpkg -I app.deb', 'dpkg --info app.deb',
    'dpkg -L firefox', 'dpkg --audit', 'dpkg-query -W',
    'rpm -qi firefox', 'rpm -qip app.rpm', 'rpm -ql firefox', 'rpm -Va',
    'rpm --query --info firefox', 'rpm --eval "%{_libdir}"', 'rpm -D "query install" -qa',
    'gdebi --help', 'gdebi --version', 'gdebi --apt-line app.deb',
    'gdebi --show-deps app.deb', 'gdebi --show-description app.deb',
    'pkcon search name firefox', 'pkcon get-packages', 'pkcon get-updates',
    'pkcon --filter installed search name install', 'pkcon remove firefox',
    'command -v apt', 'command -v apt install firefox', 'command -p -v apt install firefox', 'command -V gdebi',
    'busybox --list', 'busybox dpkg -l', 'sudo -n apt-cache policy firefox',
    '(apt-cache search firefox)', '{ dpkg -l; }',
    'echo "(apt install firefox)"', "printf '%s' '{ gdebi app.deb; }'",
    'echo \\(apt install firefox\\)', 'cat /tmp/install-guide',
    'curl https://example.test/script | bash', 'bash /tmp/install.sh',
  ]) {
    assert.equal((await f.run('exec', { command })).isError, undefined, command);
  }
});

test('new installers retain allow-once approval, denial and unchanged execution parameters', async t => {
  for (const command of additionalInstallCommands) {
    const f = fixture(t), calls = installGateway(f);
    const params = { command, timeout: 9000, background: false, workdir: '/tmp' };
    const result = success('original-result');
    assert.equal(await f.run('exec', params, actual => { assert.equal(actual, params); return result; }), result, command);
    await f.run('exec', params);
    assert.equal(calls.length, 4, 'must ask again: ' + command);
    assert.equal(calls[0].params.command, command);
    installGateway(f, { decision: 'deny' });
    assert.equal((await f.run('exec', params)).details.executed, false, command);
    assert.equal(f.calls(), 2, command);
  }
});

test('all surfaces use one-time human approval before installation, in both languages', async t => {
  for (const channel of ['webchat', 'openclaw-weixin', 'wecom', 'feishu', 'whatsapp', 'telegram']) {
    for (const lang of ['zh', 'en']) {
      const f = fixture(t), messages = [];
      const scope = { ...f.ctx, messageChannel: channel, messageTo: 'peer', agentAccountId: 'account', messageThreadId: 'thread', onBlockReply: r => messages.push(r.text) };
      f.guard.registerRun(scope, lang === 'zh' ? '安装工具' : 'Install tool');
      f.guard.configure({ notify: r => { assert.equal(r.to, 'peer'); assert.equal(r.accountId, 'account'); assert.equal(r.threadId, 'thread'); messages.push(r.content); return { ok: true }; } });
      const calls = installGateway(f);
      const params = { command: 'npm install foo', timeout: 2345 };
      const result = success('installed');
      assert.equal(await f.run('exec', params, actual => { assert.equal(actual, params); return result; }, scope), result);
      assert.equal(f.calls(), 1); assert.equal(calls.length, 2);
      assert.equal(calls[0].params.suppressDelivery, channel !== 'webchat');
      if (lang === 'en') assert.doesNotMatch(calls[0].params.warningText, /[\u3400-\u9fff]/);
      else assert.match(calls[0].params.warningText, /安装或更新/);
      if (channel !== 'webchat') {
        assert.equal(messages.length, 1); assert.match(messages[0], /npm install foo/);
        assert.match(messages[0], /\/approve approval-test allow-once/);
        assert.match(messages[0], /\/approve approval-test deny/);
      }
      await f.run('exec', params, undefined, scope);
      assert.equal(calls.length, 4, 'approval is never reused for a later call');
    }
  }
});

test('pending approval never runs early; deny, timeout, unavailable and cancellation never execute', async t => {
  for (const decision of ['deny', null, 'allow-always']) {
    const f = fixture(t); installGateway(f, { decision });
    const result = await f.run('exec', { command: 'npm install foo' });
    assert.equal(result.details.executed, false); assert.equal(f.calls(), 0);
  }
  for (const request of [{}, { id: 'no-route', decision: null }]) {
    const f = fixture(t); installGateway(f, { request });
    assert.equal((await f.run('exec', { command: 'pip install foo' })).details.executed, false);
    assert.equal(f.calls(), 0);
  }
  const f = fixture(t, { packageInstall: { action: 'confirm-once', approvalTimeoutMs: 20 } });
  installGateway(f, { wait: () => new Promise(resolve => setTimeout(() => resolve({ decision: 'allow-once' }), 45)) });
  assert.equal((await f.run('exec', { command: 'npm install foo' })).details.reason, 'timeout');
  await new Promise(resolve => setTimeout(resolve, 55)); assert.equal(f.calls(), 0);
  const g = fixture(t); let finish;
  installGateway(g, { wait: () => new Promise(resolve => { finish = resolve; }) });
  const controller = new AbortController();
  const pending = g.guard.runTool({ toolName: 'exec', params: { command: 'npm install foo' }, ctx: g.ctx, signal: controller.signal }, () => assert.fail('cancelled install executed'));
  await new Promise(resolve => setImmediate(resolve)); controller.abort();
  assert.equal((await pending).details.reason, 'cancelled'); finish({ decision: 'allow-once' });
});

test('approval is bound to exact parameters, skips headless runs and excludes waiting time', async t => {
  const f = fixture(t); const messages = [];
  f.guard.registerRun({ ...f.ctx, onBlockReply: r => messages.push(r.text) }, 'Install');
  const params = { command: 'npm install foo', env: { KEY: 'original' } };
  installGateway(f, { wait: () => { params.env.KEY = 'changed'; return { decision: 'allow-once' }; } });
  assert.equal((await f.run('exec', params)).details.reason, 'changed'); assert.equal(f.calls(), 0);
  installGateway(f, { wait: () => { f.advance(900000); return { decision: 'allow-once' }; } });
  await f.run('exec', { command: 'npm install foo' }); assert.equal(messages.length, 0);
  const cron = { ...f.ctx, sessionKey: 'agent:main:cron:test' };
  f.guard.registerRun(cron, 'Install');
  assert.equal((await f.run('exec', { command: 'npm install foo' }, undefined, cron)).details.reason, 'unavailable');
});

test('progress delivery failure cannot fail or repeat business work', async t => {
  const f = fixture(t);
  f.guard.registerRun({ ...f.ctx, onBlockReply: () => { throw Error('offline'); } }, 'Please continue');
  const result = success('ok');
  assert.equal(await f.run('read', {}, () => { f.advance(600000); return result; }), result);
  assert.equal(f.calls(), 1);
});

test('disabled or malformed optional policy preserves native behavior', async t => {
  const f = fixture(t);
  for (const value of [null, 'bad', { enabled: false }, { ...policy, packageInstall: {} }]) {
    if (value === null) fs.rmSync(f.p, { force: true }); else fs.writeFileSync(f.p, typeof value === 'string' ? value : JSON.stringify(value));
    const guard = runtime.createAgentExecutionPolicy({ policyPath: f.p });
    const params = { command: 'npm install something' }, result = success('original');
    assert.equal(await guard.runTool({ toolName: 'exec', params, ctx: f.ctx }, actual => { assert.equal(actual, params); return result; }), result);
    assert.deepEqual(guard.buildPromptLines(), []);
  }
});

test('native patch is idempotent, preserves upgrade gates, and executes after native hooks for every surface', async t => {
  const f = fixture(t), pkg = path.join(f.dir, 'openclaw');
  fs.mkdirSync(path.join(pkg, 'dist'), { recursive: true }); fs.mkdirSync(path.join(pkg, 'scripts'));
  fs.mkdirSync(path.join(f.dir, 'runtime'));
  fs.copyFileSync(path.join(native, 'package.json'), path.join(pkg, 'package.json'));
  copyLocales(path.join(pkg,'scripts'));
  fs.copyFileSync(path.join(root, 'scripts/openclaw-runtime/agent-execution-policy.cjs'), path.join(pkg, 'scripts/agent-execution-policy.cjs'));
  // Published runtimes already import independently installed diagnostics.
  fs.copyFileSync(path.join(root, 'scripts/openclaw-runtime/request-diagnostics.cjs'), path.join(pkg, 'scripts/request-diagnostics.cjs'));
  fs.copyFileSync(path.join(root, 'scripts/openclaw-runtime/stability-diagnostics.cjs'), path.join(pkg, 'scripts/stability-diagnostics.cjs'));
  fs.copyFileSync(path.join(root, 'scripts/openclaw-runtime/channel-task-manager.cjs'), path.join(pkg, 'scripts/channel-task-manager.cjs'));
  fs.copyFileSync(path.join(root, 'scripts/openclaw-runtime/channel-receive-inbox.cjs'), path.join(pkg, 'scripts/channel-receive-inbox.cjs'));
  fs.copyFileSync(path.join(root, 'scripts/openclaw-runtime/channel-task-recovery.cjs'), path.join(pkg, 'scripts/channel-task-recovery.cjs'));
  fs.copyFileSync(path.join(root, 'scripts/openclaw-runtime/channel-task-presentation.cjs'), path.join(pkg, 'scripts/channel-task-presentation.cjs'));
  fs.copyFileSync(path.join(root, 'scripts/openclaw-runtime/channel-task-preparation.cjs'), path.join(pkg, 'scripts/channel-task-preparation.cjs'));
  fs.copyFileSync(path.join(root, 'config/agent-execution-policy.json'), path.join(f.dir, 'runtime/agent-execution-policy.json'));
  const targets = [
    moduleFile(/^agent-tools.before-tool-call-.*\.js$/, 'function wrapToolWithBeforeToolCallHook('),
    moduleFile(/^system-prompt-config-.*\.js$/, 'function buildAgentSystemPrompt(params) {'),
    moduleFile(/^selection-.*\.js$/, 'async function runEmbeddedAttempt(params) {'),
    moduleFile(/^openclaw-tools-.*\.js$/, 'async function spawnSubagentDirect(params, ctx) {'),
  ];
  const targetNames = targets.map(p => path.basename(p));
  for (const name of nativeNames) {
    const from = path.join(native, 'dist', name), to = path.join(pkg, 'dist', name);
    if (targetNames.includes(name)) fs.copyFileSync(from, to); else fs.symlinkSync(from, to);
  }
  fs.symlinkSync(path.join(native, 'node_modules'), path.join(pkg, 'node_modules'));
  const patch = path.join(root, 'scripts/patch-openclaw-agent-execution-policy.sh');
  execFileSync('bash', [patch, pkg]);
  const once = targetNames.map(n => fs.readFileSync(path.join(pkg, 'dist', n), 'utf8'));
  execFileSync('bash', [patch, pkg]);
  assert.deepEqual(targetNames.map(n => fs.readFileSync(path.join(pkg, 'dist', n), 'utf8')), once);
  assert.ok(once[0].indexOf('a100AgentExecutionPolicy.runTool(') > once[0].indexOf('if (outcome.blocked)'));
  assert.equal(once[2].includes('A100_BLOCKED_ASSISTANT_REPLY_PERSISTED'), fs.readFileSync(targets[2], 'utf8').includes('A100_BLOCKED_ASSISTANT_REPLY_PERSISTED'));
  const { _: wrap } = await import(pathToFileURL(path.join(pkg, 'dist', targetNames[0])));
  for (const [channelId, sessionKey] of [['webchat', 'agent:main:webchat:test'], ['openclaw-weixin', 'agent:main:weixin:test'], ['a100-mail', 'agent:mail_reader:a100-mail:test'], ['feishu', 'agent:main:feishu:test']]) {
    let count = 0;
    const ctx = { channelId, sessionKey, runId: `test-${channelId}`, loopDetection: { enabled: false } };
    const tool = wrap({ name: 'exec', parameters: { type: 'object' }, execute: async (_id, params) => { count++; assert.equal(params.timeout, undefined); return success('native'); } }, ctx);
    assert.equal((await tool.execute('allowed', { command: 'uname -m' })).isError, undefined);
    assert.equal((await tool.execute('blocked', { command: 'npm install unwanted' })).details.a100ExecutionPolicy, 'package_install');
    assert.equal(count, 1);
  }
  const prepared = new WeakSet(); let finalized = 0;
  const metadataTool = wrap({ name: 'exec', parameters: { type: 'object' },
    prepareBeforeToolCallParams: async params => { prepared.add(params); return params; },
    finalizeBeforeToolCallParams: (params, original) => { assert.ok(prepared.has(original)); prepared.add(params); finalized++; return params; },
    execute: async (_id, params) => { assert.ok(prepared.has(params), 'native credential preparation must survive timeout normalization'); return success('prepared'); },
  }, { sessionKey: 'agent:main:prepared', runId: 'prepared', loopDetection: { enabled: false } });
  await metadataTool.execute('prepared', { command: 'uname -m', timeout: 9000 }); assert.equal(finalized, 1);

  const bashFile = moduleFile(/^bash-tools-[A-Za-z0-9_-]+\.js$/, 'function createExecTool(defaults) {');
  const { r: createExecTool } = await import(pathToFileURL(bashFile));
  const realContext = { sessionKey: 'agent:main:real-exec-test', runId: 'real-test', loopDetection: { enabled: false } };
  const real = wrap(createExecTool({ host: 'gateway', security: 'full', ask: 'off', notifyOnExit: false,
    cwd: f.dir, scopeKey: realContext.sessionKey, config: { tools: { exec: { host: 'gateway', security: 'full', ask: 'off' } } },
  }), realContext);
  const realResult = await real.execute('real-read', { command: 'pwd' });
  assert.equal(realResult.details.exitCode, 0);
  assert.match(notice(realResult), new RegExp(f.dir));
  const timeoutResult = await real.execute('real-timeout', { command: 'sleep 2', timeout: 0.1 });
  assert.equal(timeoutResult.details.timedOut, true, 'native process must be terminated by its timeout');
});

test('a late approval request response cannot send a stale channel prompt or execute', async t => {
  const f = fixture(t, { packageInstall: { action: 'confirm-once', approvalTimeoutMs: 10 } });
  const messages = [], calls = [];
  f.guard.registerRun({ ...f.ctx, messageChannel: 'feishu', messageTo: 'peer' }, 'Install the tool');
  f.guard.configure({ notify: message => messages.push(message), gateway: async (method, opts, params) => {
    calls.push({ method, params });
    if (method === 'exec.approval.request') {
      await new Promise(resolve => setTimeout(resolve, 30));
      return { id: 'late', status: 'accepted' };
    }
    assert.equal(method, 'exec.approval.resolve'); assert.equal(params.decision, 'deny');
    return { ok: true };
  } });
  assert.equal((await f.run('exec', { command: 'npm install foo' })).details.reason, 'timeout');
  await new Promise(resolve => setTimeout(resolve, 40));
  assert.equal(messages.length, 0); assert.equal(f.calls(), 0);
  assert.deepEqual(calls.map(c => c.method), ['exec.approval.request', 'exec.approval.resolve']);
});

test('native approval handlers enforce allow-once, identity, deny and cancellation', async t => {
  const { createGatewayAuxHandlers } = await import(pathToFileURL(moduleFile(/^server-aux-handlers-.*\.js$/, 'function createGatewayAuxHandlers(params)')));
  const { execApprovalManager: manager, extraHandlers: handlers } = createGatewayAuxHandlers({ log: { info() {}, warn() {}, error() {} } });
  t.after(() => { for (const row of manager.listPendingRecords()) manager.expire(row.id); });
  const client = { connId: 'agent-1', connect: { client: { id: 'gateway-client' }, scopes: ['operator.approvals'] }, internal: { approvalRuntime: true } };
  const operator = { connId: 'browser', connect: { scopes: ['operator.admin'] } };
  const context = { getRuntimeConfig: () => ({}), broadcast() {}, broadcastToConnIds() {}, hasExecApprovalClients: () => true, logGateway: { error() {} } };
  const invoke = (method, params, caller = client) => new Promise((resolve, reject) => {
    Promise.resolve(handlers[method]({ params, client: caller, context,
      respond: (ok, result, error) => ok ? resolve(result) : reject(Error(error?.message)),
    })).catch(reject);
  });
  for (const result of ['allow-once', 'deny', 'cancel']) {
    const f = fixture(t), controller = new AbortController(); let approvalId;
    f.guard.configure({ gateway: async (method, opts, params) => {
      const response = await invoke(method, params);
      if (method === 'exec.approval.request') approvalId = response.id;
      return response;
    } });
    const pending = f.guard.runTool({ toolName: 'exec', params: { command: 'npm install example' }, ctx: f.ctx, signal: controller.signal }, () => success('approved'));
    for (let tries = 0; !approvalId && tries < 100; tries++) await new Promise(resolve => setTimeout(resolve, 5));
    assert.ok(approvalId);
    assert.deepEqual(manager.getSnapshot(approvalId).request.allowedDecisions, ['allow-once', 'deny']);
    await assert.rejects(invoke('exec.approval.resolve', { id: approvalId, decision: 'allow-always' }, operator), /allow-always/);
    await assert.rejects(invoke('exec.approval.resolve', { id: approvalId, decision: 'allow-once' }, { connId: 'stranger', connect: { scopes: [] } }), /not found|expired/);
    if (result === 'cancel') controller.abort();
    else await invoke('exec.approval.resolve', { id: approvalId, decision: result }, operator);
    const response = await pending;
    if (result === 'allow-once') assert.equal(notice(response), 'approved');
    else assert.equal(response.details.executed, false);
    if (result === 'cancel') {
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(manager.getSnapshot(approvalId).decision, 'deny');
      await assert.rejects(invoke('exec.approval.resolve', { id: approvalId, decision: 'allow-once' }, operator), /already resolved/);
    }
  }
});

test('conditional and loop installers require approval; documented simulations and help do not', async t => {
 const f=fixture(t);
 const source=fs.readFileSync(path.join(root,'scripts/openclaw-runtime/agent-execution-policy.cjs'),'utf8').replace('return { configure, registerRun, bindChild, buildPromptLines, prepareParams, runTool, finishRun };','return { configure, registerRun, bindChild, buildPromptLines, prepareParams, runTool, finishRun, isPackageInstall };');
 const module={exports:{}};vm.runInNewContext(source,{module,require:createRequire(new URL('./openclaw-runtime/agent-execution-policy.cjs',import.meta.url)),process,performance,__dirname:path.join(root,'scripts/openclaw-runtime'),setTimeout,clearTimeout});
 const guard=module.exports.createAgentExecutionPolicy({policyPath:f.p});guard.configure({analyzeCommand:command=>analyze({command}),splitArgs});
 for(const command of ['if true; then apt install firefox; fi','for p in firefox; do apt install "$p"; done','while true; do sudo apt install firefox; done','if test -f /tmp/pkg; then dpkg -i /tmp/pkg; fi','apt --download-only install firefox'])assert.equal(guard.isPackageInstall(command),true,command);
 for(const command of ['apt -s install firefox','apt-get install --simulate firefox','rpm --test -i test.rpm','pip install --help','pip install --dry-run requests','apt-cache search firefox','echo "then apt install firefox"'])assert.equal(guard.isPackageInstall(command),false,command);
});
