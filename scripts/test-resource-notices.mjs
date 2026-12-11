import {copyLocales} from './test-support/copy-locales.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const { createResourceNotices } = require('./openclaw-runtime/arm-resource-notices.cjs');
const defaults = JSON.parse(fs.readFileSync(new URL('../config/arm-resource-notices.json', import.meta.url)));
function setup(overrides = {}) {
  let time = 0, memory = 60, availableMB, disk = 50, token = 0, memoryUnknown = false;
  const timers = new Map(), messages = [], mirrored = [], diagnostics = [];
  const policy = { ...defaults, ...overrides };
  const instance = createResourceNotices({
    policyPath: '/policy', arch: 'arm64', now: () => time, token: () => (++token).toString(16).padStart(32, '0'),
    readFile: file => file === '/policy' ? JSON.stringify(policy) : memoryUnknown ? '' : `MemTotal: 4096000 kB\nMemAvailable: ${availableMB === undefined ? Math.round(4096000 * (1 - memory / 100)) : availableMB * 1024} kB\n`,
    statfs: () => ({ blocks: 10000, bfree: 10000 - disk * 100, bavail: 10000 - disk * 100 }),
    setTimer: callback => { const key = {}; timers.set(key, callback); return key; }, clearTimer: key => timers.delete(key),
    log: text => diagnostics.push(text),
  });
  instance.configure({ notify: async value => { messages.push(value); return { ok: true }; }, mirror: async value => { mirrored.push(value); return { ok: true }; } });
  const monitorRun = instance.monitorRun;
  // Model the pinned runner binding its native owner after initialization.
  instance.monitorRun = (params, run) => monitorRun(params, () => {
    instance.bindSessionWriter((operation, guardWrite) => guardWrite(operation));
    return run();
  });
  return { instance, timers, messages, mirrored, diagnostics, policy,
    memory(value) { memory = value; }, available(value) { availableMB = value; }, disk(value) { disk = value; }, advance(ms) { time += ms; },
    unknownMemory(value) { memoryUnknown = value; },
    async poll() { for (const callback of timers.values()) callback(); await new Promise(resolve => setImmediate(resolve)); },
  };
}
function ctx(body = 'summarize the report', fields = {}) {
  return { SessionKey: 'agent:main:main', Provider: 'webchat', From: 'browser', SenderId: 'user-1', Body: body, RawBody: body, BodyForAgent: body, ...fields };
}
function data(reply) { return JSON.parse(Buffer.from(/\[A100_RESOURCE:([^\]]+)\]/.exec(reply.text)[1], 'base64url')); }
function select(id, action = 'CONTINUE', fields = {}) { return ctx(`A100_RESOURCE ${id} ${action}`, fields); }

test('each channel admission refreshes cached resources without sharing another channel consent', async () => {
  for (const Provider of ['webchat', 'openclaw-weixin', 'feishu', 'telegram', 'whatsapp', 'wecom']) {
    const t = setup();
    t.instance.snapshot(); // A background sample still says resources are fine.
    t.disk(91);
    const fields = { Provider, SessionKey: 'agent:main:' + Provider + ':peer', AccountId: 'default' };
    const reply = await t.instance.runReply({ ctx: ctx('task', fields) }, () => assert.fail('stale sample admitted work'));
    assert.match(reply.text, /91%/);
    await t.instance.runReply({ ctx: ctx('继续执行', fields) }, () => 'accepted');
    await t.instance.runReply({ ctx: ctx('next task', fields) }, () => assert.fail('consent leaked to next task'));
    await t.instance.runReply({ ctx: ctx('other peer', { ...fields, SenderId: 'another' }) }, () => assert.fail('consent leaked to another peer'));
    t.disk(50);
    assert.equal(await t.instance.runReply({ ctx: ctx('resources recovered', fields) }, () => 'ran'), 'ran');
  }
});

test('simple bilingual choices resume the original task across all five channels exactly once', async () => {
  for (const channel of ['openclaw-weixin', 'wecom', 'feishu', 'whatsapp', 'telegram']) {
    for (const action of ['继续执行', '了解风险，继续执行', 'Continue', 'Continue, accepting the risk']) {
      const t = setup(); t.disk(90); let calls = 0;
      const fields = { Provider: channel, AccountId: 'account-a', From: 'peer-a', MessageThreadId: 'thread-a' };
      const original = '请查询原任务';
      const reply = await t.instance.runReply({ ctx: ctx(original, fields) }, () => assert.fail());
      assert.match(reply.text, /请在 10 分钟内选择/);
      assert.doesNotMatch(reply.text, /A100_RESOURCE [a-f0-9]{32} CONTINUE/);
      const execute = effective => { calls++; assert.equal(effective.Body, original); return 'native result'; };
      const results = await Promise.all([
        t.instance.runReply({ ctx: ctx(action, fields) }, execute),
        t.instance.runReply({ ctx: ctx(action, fields) }, execute),
      ]);
      assert.equal(results[0], 'native result'); assert.match(results[1].text, /此前任务已确认执行/); assert.equal(calls, 1);
      assert.doesNotMatch(reply.text + results[1].text, /A100_RESOURCE/);
      await new Promise(setImmediate);
      assert.equal(t.messages.length, 1); assert.match(t.messages[0].content, /正在执行此前暂存的原任务/);
      assert.doesNotMatch(t.messages[0].content, /A100_RESOURCE/);
      assert.equal(t.messages[0].accountId, fields.AccountId); assert.equal(t.messages[0].threadId, fields.MessageThreadId);
    }
  }
});

test('copying the full displayed bilingual option, including its explanation, is accepted', async () => {
  for (const [action, expected] of [
    ['继续执行（了解风险，仅继续原任务）', 'CONTINUE'],
    ['- 继续执行：接受风险，执行原任务。', 'CONTINUE'],
    ['- 先清理：暂不执行，请自行清理资源后再来重试任务。', 'DEFER'],
    ['- 重新检测：清理后检测，资源恢复才执行。', 'RECHECK'],
    ['- Continue: accept the risk and run the original task.', 'CONTINUE'],
    ['- Clean up first: do not run the task yet. Free up resources yourself, then retry the task.', 'DEFER'],
    ['- Recheck: check after cleanup; run only once resources recover.', 'RECHECK'],
    ['先清理（暂不执行，不会自动清理）', 'DEFER'],
    ['重新检测（清理后检测，资源恢复才执行）', 'RECHECK'],
    ['Continue (accept the risk and run only the original task)', 'CONTINUE'],
    ['Clean up first (hold the task; no automatic cleanup)', 'DEFER'],
    ['Recheck (run only after resources recover)', 'RECHECK'],
  ]) {
    const t = setup(); t.disk(90); let calls = 0;
    const first = await t.instance.runReply({ ctx: ctx('original task') }, () => assert.fail());
    const id = data(first).token;
    if (expected === 'DEFER') {
      const reply = await t.instance.runReply({ ctx: ctx(action) }, () => assert.fail());
      assert.match(reply.text, /任务尚未执行|task has not run/); assert.equal(calls, 0);
    } else if (expected === 'RECHECK') {
      const reply = await t.instance.runReply({ ctx: ctx(action) }, () => assert.fail());
      assert.equal(data(reply).token, id); assert.equal(calls, 0);
    } else {
      assert.equal(await t.instance.runReply({ ctx: ctx(action) }, () => { calls++; return 'executed'; }), 'executed');
      assert.equal(calls, 1);
    }
  }
});

test('resource-facing text includes current measurements and configured thresholds', async () => {
  for (const provider of ['webchat', 'openclaw-weixin', 'wecom', 'feishu', 'whatsapp', 'telegram']) {
    for (const task of ['分析任务', 'Analyze the report']) {
      const t = setup({ memoryWarningPercent: 76, memoryCriticalPercent: 86, minimumAvailableBytes: 320 * 1048576, diskWarningPercent: 87 }); t.memory(90); t.disk(91);
      const fields = { Provider: provider, AccountId: 'account', From: 'peer' };
      const reply = await t.instance.runReply({ ctx: ctx(task, fields) }, () => assert.fail());
      const visible = reply.text.replace(/\n\[A100_RESOURCE:[A-Za-z0-9_-]+\]$/, '');
      for (const value of ['90%', '76%', '86%', '400 MB', '320 MB', '91%', '87%']) assert.ok(visible.includes(value), value);
      if (task.startsWith('Analyze')) assert.doesNotMatch(visible, /[\u3400-\u9fff]/);
    }
  }
});

test('concise resource copy matches channels and Control UI and reflects remaining configured time', async () => {
  const source = fs.readFileSync(new URL('../a100-web/assets/a100-i18n.js', import.meta.url), 'utf8') + '\n' + fs.readFileSync(new URL('./openclaw-runtime/resource-choice-ui.js', import.meta.url), 'utf8');
  for (const lang of ['zh', 'en']) for (const seconds of [600, 180]) {
    const t = setup({ choiceTimeoutSeconds: seconds }); t.disk(100); t.memory(90);
    let time = 0;
    const sandbox = { location: { href: 'http://localhost/chat?lang=' + lang }, URL, atob, Uint8Array, TextDecoder,
      Date: { now: () => time }, document: { readyState: 'loading', addEventListener() {}, querySelector: () => null } };
    vm.createContext(sandbox); vm.runInContext(source, sandbox);
    const first = await t.instance.runReply({ ctx: ctx(lang === 'zh' ? '检查报告' : 'Review the report') }, () => assert.fail());
    const metadata = data(first);
    const visible = first.text.replace(/\n\[A100_RESOURCE:[^\]]+\]$/, '');
    assert.equal(sandbox.A100ResourceUI.describe(metadata), visible);
    assert.match(visible, lang === 'zh' ? new RegExp(`请在 ${seconds / 60} 分钟内选择`) : new RegExp(`Choose within ${seconds / 60} minutes`));
    assert.doesNotMatch(visible, /子 Agent|subagent|A100_RESOURCE/);
    assert.match(visible, /100%/); assert.match(visible, /85%/);
    time = 61000; t.advance(time);
    const deferred = await t.instance.runReply({ ctx: ctx(lang === 'zh' ? '先清理' : 'Clean up first') }, () => assert.fail());
    assert.equal(data(deferred).expiresAt, metadata.expiresAt, 'a new prompt must not extend the choice lifetime');
    assert.equal(sandbox.A100ResourceUI.describe(data(deferred)), deferred.text.replace(/\n\[A100_RESOURCE:[^\]]+\]$/, ''));
    time = seconds * 1000;
    assert.match(sandbox.A100ResourceUI.describe(metadata), lang === 'zh' ? /已过期/ : /expired/);
  }
});

test('failed sampling never invents memory or disk values in a warning', async () => {
  for (const missing of ['memory', 'disk']) {
    const runtime = createResourceNotices({ arch: 'arm64', policyPath: '/policy',
      readFile: file => file === '/policy' ? JSON.stringify(defaults) : missing === 'memory' ? 'invalid' : 'MemTotal: 4096000 kB\nMemAvailable: 400000 kB\n',
      statfs: () => { if (missing === 'disk') throw Error('unavailable'); return { blocks: 100, bfree: 9, bavail: 9 }; }, log() {} });
    const reply = await runtime.runReply({ ctx: ctx('Analyze') }, () => assert.fail());
    const visible = reply.text.split('\n[A100_RESOURCE:')[0];
    if (missing === 'memory') { assert.doesNotMatch(visible, /Memory usage|available memory/); assert.match(visible, /91%/); }
    else { assert.doesNotMatch(visible, /filesystem/); assert.match(visible, /90%/); }
  }
});

test('all channel choice states hide internal codes while native history retains web choice metadata', async () => {
  for (const channel of ['openclaw-weixin', 'wecom', 'feishu', 'whatsapp', 'telegram']) {
    for (const lang of ['en', 'zh']) {
      const t = setup(); t.disk(90);
      const input = body => ctx(body, { Provider: channel, AccountId: 'account', From: 'peer' });
      const task = lang === 'zh' ? '分析报告' : 'Analyze the report';
      const check = async body => {
        const reply = await t.instance.runReply({ ctx: input(body) }, () => assert.fail('choice must not execute work'));
        assert.doesNotMatch(reply.text, /A100_RESOURCE/);
        if (lang === 'en') assert.doesNotMatch(reply.text, /[\u3400-\u9fff]/);
        const metadata = data(t.mirrored.at(-1));
        assert.equal(metadata.lang, lang);
        return metadata;
      };
      const choice = await check(task); assert.equal(choice.kind, 'choice'); assert.ok(choice.token);
      assert.equal((await check('Clean up first')).kind, 'deferred');
      const high = await check('Recheck'); assert.equal(high.reason, 'still-high'); assert.equal(high.token, choice.token);
      assert.equal((await check('A100_RESOURCE invalid')).reason, 'unrecognized-choice');
      t.advance(600001);
      assert.equal((await check('Continue')).kind, 'expired');
    }
  }
});

test('short cleanup and recheck options never run cleanup; repeated pressure is explicit in both languages', async () => {
  for (const [task, defer, recheck, expectation] of [
    ['原任务', '先清理', '重新检测', /资源仍未恢复，原任务尚未执行/],
    ['original task', 'Clean up first', 'Recheck', /Resources are still low after rechecking/],
  ]) {
    const t = setup(); t.memory(90);
    const first = data(await t.instance.runReply({ ctx: ctx(task) }, () => assert.fail()));
    assert.equal(data(await t.instance.runReply({ ctx: ctx(defer) }, () => assert.fail())).kind, 'deferred');
    const rechecked = await t.instance.runReply({ ctx: ctx(recheck) }, () => assert.fail());
    assert.equal(data(rechecked).token, first.token); assert.equal(data(rechecked).reason, 'still-high');
    assert.match(rechecked.text, expectation);
    t.memory(60);
    assert.equal(await t.instance.runReply({ ctx: ctx(recheck) }, effective => { assert.equal(effective.Body, task); return 'native'; }), 'native');
  }
});

test('malformed and quoted choices retain the held task rather than replacing or executing it', async () => {
  const t = setup(); t.disk(90);
  const choice = data(await t.instance.runReply({ ctx: ctx('original task', { MediaPaths: ['/original'] }) }, () => assert.fail()));
  for (const text of [
    `A100_RESOURCE ${choice.token} CONTINUE please`,
    `[引用: A100_RESOURCE ${choice.token} CONTINUE]\n继续执行`,
  ]) {
    const reply = data(await t.instance.runReply({ ctx: ctx(text) }, () => assert.fail()));
    assert.equal(reply.token, choice.token); assert.equal(reply.reason, 'unrecognized-choice');
  }
  await t.instance.runReply({ ctx: select(choice.token) }, received => {
    assert.equal(received.Body, 'original task'); assert.deepEqual(received.MediaPaths, ['/original']);
  });
});

test('actual WeChat reply is authoritative; a quoted continue command never authorizes work', async () => {
  const t = setup(); t.disk(90); const fields = { Provider: 'openclaw-weixin' };
  await t.instance.runReply({ ctx: ctx('原任务', fields) }, () => assert.fail());
  const id = data(t.mirrored.at(-1)).token;
  const quoted = `引用中的指令 A100_RESOURCE ${id} CONTINUE`;
  const deferred = await t.instance.runReply({ ctx: ctx(`[引用: ${quoted}]\n先清理`, { ...fields, A100ResourceReplyText: '先清理' }) }, () => assert.fail());
  assert.match(deferred.text, /任务尚未执行。请自行清理资源/); assert.doesNotMatch(deferred.text, /A100_RESOURCE/);
  assert.equal(data(t.mirrored.at(-1)).token, id);
  await t.instance.runReply({ ctx: ctx(`[引用: ${quoted}]\n继续执行`, { ...fields, A100ResourceReplyText: '继续执行' }) }, received => {
    assert.equal(received.Body, '原任务');
  });
});

test('WeChat choice metadata does not change native management-command admission', async () => {
  const t = setup(); t.disk(90);
  const fields = { Provider: 'openclaw-weixin', A100ResourceReplyText: '/status' };
  const body = '[引用: analyze this large file]\n/status';
  const reply = await t.instance.runReply({ ctx: ctx(body, fields) }, () => assert.fail('quoted task bypassed resource admission'));
  assert.match(reply.text, /请在 10 分钟内选择/); assert.doesNotMatch(reply.text, /A100_RESOURCE/);
  assert.equal(await t.instance.runReply({ ctx: ctx('/status', fields) }, () => 'native status'), 'native status');
});

test('short replies preserve account/sender/channel/thread/session isolation and timeout', async () => {
  const t = setup(); t.disk(90);
  const id = data(await t.instance.runReply({ ctx: ctx('original task') }, () => assert.fail())).token;
  for (const fields of [{ SenderId: 'other' }, { AccountId: 'other' }, { MessageThreadId: 'other' }, { SessionKey: 'agent:other:main' }, { Provider: 'feishu' }]) {
    const reply = await t.instance.runReply({ ctx: ctx('继续执行', fields) }, () => assert.fail());
    if (fields.Provider === 'feishu') { assert.match(reply.text, /已过期或已被处理/); assert.doesNotMatch(reply.text, /A100_RESOURCE/); }
    else assert.equal(data(reply).kind, 'expired');
  }
  t.advance(600001); t.disk(40);
  assert.equal(data(await t.instance.runReply({ ctx: ctx('Continue') }, () => assert.fail())).kind, 'expired');
  assert.equal(data(await t.instance.runReply({ ctx: select(id) }, () => assert.fail())).kind, 'expired');
  const normal = setup();
  assert.equal(await normal.instance.runReply({ ctx: ctx('continue') }, () => 'normal conversation'), 'normal conversation');
});

test('accepted levels do not immediately repeat; new or escalated levels still warn without stopping work', async () => {
  const t = setup(); t.disk(90); t.memory(78);
  const input = text => ctx(text, { Provider: 'openclaw-weixin', From: 'peer' });
  await t.instance.runReply({ ctx: input('original task') }, () => assert.fail());
  await t.instance.runReply({ ctx: input('Continue') }, () => t.instance.monitorRun({}, async () => {
    await t.poll(); assert.equal(t.messages.length, 1, 'only the acknowledgement, no duplicate same-level warning');
    assert.match(t.messages[0].content, /Confirmed/);
    t.advance(600001); await t.poll(); assert.equal(t.messages.length, 1, 'accepted levels apply only throughout this task');
    t.memory(90); t.advance(30001); await t.poll(); assert.equal(t.messages.length, 2);
    assert.match(t.messages[1].content, /Memory usage is 90%/);
  }));
  const reply = await t.instance.runReply({ ctx: input('new task') }, () => assert.fail());
  assert.match(reply.text, /The task has not started/); assert.doesNotMatch(reply.text, /A100_RESOURCE/);
});

test('acknowledgement delivery failure does not retry the original task or hide native errors', async () => {
  const t = setup(); t.disk(90); let calls = 0;
  const input = text => ctx(text, { Provider: 'telegram', From: 'peer' });
  await t.instance.runReply({ ctx: input('original task') }, () => assert.fail());
  t.instance.configure({ notify: async () => { throw Error('offline'); }, mirror: async () => { throw Error('offline'); } });
  await assert.rejects(t.instance.runReply({ ctx: input('Continue') }, () => { calls++; throw Error('native task failed'); }), /native task failed/);
  assert.match((await t.instance.runReply({ ctx: input('Continue') }, () => assert.fail())).text, /already accepted for execution/);
  assert.equal(calls, 1);
});

test('a normal new task after recovery restores ordinary follow-up conversation', async () => {
  const t = setup(); t.disk(90);
  await t.instance.runReply({ ctx: ctx('original task') }, () => assert.fail());
  await t.instance.runReply({ ctx: ctx('Continue') }, () => 'original');
  t.disk(40); t.advance(30001);
  assert.equal(await t.instance.runReply({ ctx: ctx('new task') }, () => 'new result'), 'new result');
  assert.equal(await t.instance.runReply({ ctx: ctx('continue') }, () => 'normal follow-up'), 'normal follow-up');
});

test('WeChat plugin patch is idempotent, leaves cache hardlinks untouched and retains real quote context', async t => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const cached = path.join(root, '.deps/openclaw/channel-plugins/linux-arm64/openclaw-weixin');
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'a100-weixin-choice-'));
  t.after(() => fs.rmSync(work, { recursive: true, force: true }));
  const relative = 'dist/src/messaging/process-message.js';
  fs.mkdirSync(path.dirname(path.join(work, relative)), { recursive: true });
  fs.copyFileSync(path.join(cached, 'package.json'), path.join(work, 'package.json'));
  const before = fs.readFileSync(path.join(cached, relative), 'utf8');
  fs.linkSync(path.join(cached, relative), path.join(work, relative));
  const patch = path.join(root, 'scripts/patch-weixin-resource-choice.sh');
  execFileSync('bash', [patch, work]);
  const after = fs.readFileSync(path.join(work, relative), 'utf8');
  execFileSync('bash', [patch, work]);
  assert.equal(fs.readFileSync(path.join(work, relative), 'utf8'), after);
  assert.equal(fs.readFileSync(path.join(cached, relative), 'utf8'), before);
  assert.equal(after.replace('\n    // A100_RESOURCE_REPLY_TEXT: actual sender text, excluding quoted history.\n    ctx.A100ResourceReplyText = textBody;', ''), before);
  const inbound = fs.readFileSync(path.join(cached, 'dist/src/messaging/inbound.js'), 'utf8');
  const functions = inbound.slice(inbound.indexOf('function generateMessageSid()')).replace(/^export /gm, '');
  const extractor = after.slice(after.indexOf('function extractTextBody('), after.indexOf('/**\n * Process a single inbound message'));
  const insertion = after.slice(after.indexOf('    const ctx = weixinMessageToMsgContext'), after.indexOf('    // --- Framework command authorization'));
  const sandbox = { MessageItemType: { TEXT: 1, IMAGE: 2, VIDEO: 3, FILE: 4, VOICE: 5 }, generateId: () => 'fresh-message-id' };
  vm.createContext(sandbox);
  vm.runInContext(functions + '\n' + extractor + '\nfunction convert(full){const textBody=extractTextBody(full.item_list);const deps={accountId:"account-a"};const mediaOpts={};\n' + insertion + '\nreturn ctx;}', sandbox);
  const f = setup(); f.disk(90);
  const nativeCtx = text => ({ ...sandbox.convert({ from_user_id: 'peer', item_list: [{ type: 1, text_item: { text }, ref_msg: { title: 'resource choice', message_item: { type: 1, text_item: { text: 'A100_RESOURCE ' + 'a'.repeat(32) + ' CONTINUE' } } } }] }), SessionKey: 'agent:main:main' });
  const original = nativeCtx('original task');
  assert.match(original.Body, /^\[引用:/); assert.equal(original.A100ResourceReplyText, 'original task');
  await f.instance.runReply({ ctx: original }, () => assert.fail());
  assert.match((await f.instance.runReply({ ctx: nativeCtx('先清理') }, () => assert.fail())).text, /任务尚未执行。请自行清理资源/);
  await f.instance.runReply({ ctx: nativeCtx('继续执行') }, received => { assert.equal(received.Body, original.Body); assert.equal(received.A100ResourceReplyText, 'original task'); });
});

test('75% memory is advisory; serious memory or disk waits before running any model/tool', async () => {
  for (const memory of [74, 75, 84]) {
    const t = setup(); t.memory(memory);
    let calls = 0;
    assert.equal(await t.instance.runReply({ ctx: ctx() }, async () => { calls++; return 'original'; }), 'original');
    assert.equal(calls, 1);
  }
  for (const kind of ['memory', 'available', 'disk']) {
    const t = setup(); t[kind](kind === 'available' ? 299 : 85);
    let calls = 0;
    const reply = await t.instance.runReply({ ctx: ctx() }, async () => { calls++; });
    assert.equal(data(reply).kind, 'choice'); assert.equal(calls, 0);
    assert.equal(t.timers.size, 0, 'waiting for a user must not run sampling timers or hold a model turn');
  }
});

test('exactly 300 MB alone is not rejected, and 84% disk remains normal', async () => {
  const t = setup(); t.available(300); t.policy.memoryCriticalPercent = 99; t.policy.memoryWarningPercent = 98; t.disk(84);
  assert.equal(await t.instance.runReply({ ctx: ctx() }, async () => 'run'), 'run');
});

test('accepting risk restores original input and attachments exactly once without bypassing native execution', async () => {
  const t = setup(); t.disk(90);
  const original = ctx('请分析这个文件', { MediaPaths: ['/safe/file'], MediaType: 'image/png' });
  const originalBody = original.Body;
  const originalImages = [{ type: 'image', data: 'test-image-data' }];
  const choice = data(await t.instance.runReply({ ctx: original, opts: { images: originalImages } }, () => assert.fail('started before consent')));
  let calls = 0;
  const execute = async (effective, opts) => {
    calls++; assert.equal(effective.Body, originalBody); assert.equal(effective.RawBody, originalBody);
    assert.deepEqual(effective.MediaPaths, ['/safe/file']); assert.equal(opts.images, originalImages);
    assert.equal(effective.MessageSid, 'choice-message-id'); return 'native-result';
  };
  const replies = await Promise.all([
    t.instance.runReply({ ctx: select(choice.token, 'CONTINUE', { MessageSid: 'choice-message-id' }) }, execute),
    t.instance.runReply({ ctx: select(choice.token) }, execute),
  ]);
  assert.equal(replies[0], 'native-result'); assert.equal(data(replies[1]).kind, 'expired'); assert.equal(calls, 1);
  assert.equal(original.Body, originalBody, 'received user input must not be mutated');
  assert.equal(data(await t.instance.runReply({ ctx: ctx('another task') }, execute)).kind, 'choice', 'permission is for one task only');
});

test('clean up first never runs cleanup or the task; recheck resumes only after serious pressure clears', async () => {
  const t = setup(); t.memory(90);
  const id = data(await t.instance.runReply({ ctx: ctx() }, () => assert.fail())).token;
  assert.equal(data(await t.instance.runReply({ ctx: select(id, 'DEFER') }, () => assert.fail())).kind, 'deferred');
  assert.equal(data(await t.instance.runReply({ ctx: select(id, 'RECHECK') }, () => assert.fail())).kind, 'choice');
  t.memory(78);
  assert.equal(await t.instance.runReply({ ctx: select(id, 'RECHECK') }, () => 'executed-original'), 'executed-original');
});

test('recheck forces a fresh sample even inside the 30-second shared cache', async () => {
  const t = setup(); t.disk(86);
  const id = data(await t.instance.runReply({ ctx: ctx() }, () => assert.fail())).token;
  t.disk(50);
  assert.equal(await t.instance.runReply({ ctx: select(id, 'RECHECK') }, () => 'ok'), 'ok');
});

test('a different sender, account, thread, session, or channel cannot confirm a pending task', async () => {
  const t = setup(); t.disk(90);
  const id = data(await t.instance.runReply({ ctx: ctx() }, () => assert.fail())).token;
  for (const fields of [{ SenderId: 'other' }, { AccountId: 'other' }, { MessageThreadId: 'other' }, { SessionKey: 'agent:other:main' }, { Provider: 'feishu' }]) {
    const reply = await t.instance.runReply({ ctx: select(id, 'CONTINUE', fields) }, () => assert.fail());
    if (fields.Provider === 'feishu') { assert.match(reply.text, /expired or has already been handled/); assert.doesNotMatch(reply.text, /A100_RESOURCE/); }
    else assert.equal(data(reply).kind, 'expired');
  }
  assert.equal(await t.instance.runReply({ ctx: select(id) }, () => 'owner'), 'owner');
});

test('choices expire; a new task and /new invalidate the previous token', async () => {
  for (const invalidation of ['timeout', 'new-task', 'reset']) {
    const t = setup(); t.disk(90);
    const id = data(await t.instance.runReply({ ctx: ctx() }, () => assert.fail())).token;
    if (invalidation === 'timeout') t.advance(600001);
    if (invalidation === 'new-task') await t.instance.runReply({ ctx: ctx('different task') }, () => assert.fail());
    if (invalidation === 'reset') assert.equal(await t.instance.runReply({ ctx: ctx('/new') }, () => 'native-reset'), 'native-reset');
    assert.equal(data(await t.instance.runReply({ ctx: select(id) }, () => assert.fail())).kind, 'expired');
  }
});

test('pending task count and memory are bounded; oversized attachments are never silently dropped', async () => {
  const t = setup({ maximumPendingChoices: 1, maximumTaskBytes: 1000 }); t.disk(90);
  assert.equal(data(await t.instance.runReply({ ctx: ctx() }, () => assert.fail())).kind, 'choice');
  assert.equal(data(await t.instance.runReply({ ctx: ctx('new', { SenderId: 'other' }) }, () => assert.fail())).kind, 'full');
  const retained = data(await t.instance.runReply({ ctx: ctx('oversized'), opts: { images: ['x'.repeat(1100)] } }, () => assert.fail()));
  assert.equal(retained.kind, 'choice');
  assert.equal(retained.reason, 'replacement-too-large');
});

test('reset with a task, skills, host commands and unknown slash commands still require resource consent', async () => {
  for (const body of ['/new analyze this report', '/reset 请生成报告', '/skill summarize report', '/bash expensive-command', '/plugin-task run', '/model example analyze this report']) {
    const t = setup(); t.memory(90);
    const original = ctx(body);
    const choice = data(await t.instance.runReply({ ctx: original }, () => assert.fail('task ran without consent')));
    assert.equal(choice.kind, 'choice');
    assert.equal(await t.instance.runReply({ ctx: select(choice.token) }, received => { assert.equal(received.Body, body); return 'native'; }), 'native');
  }
  for (const body of ['/new', '/reset', '/stop', '/abort', '/status', '/help', '/model status', '/subagents kill all']) {
    const t = setup(); t.memory(95);
    assert.equal(await t.instance.runReply({ ctx: ctx(body) }, () => 'native-control'), 'native-control');
  }
});

test('failed replacement retains original task and attachments, and valid replacements explain what changed', async () => {
  for (const body of ['original task', '原任务']) {
    const t = setup({ maximumTaskBytes: 1000, maximumPendingChoices: 1 }); t.disk(90);
    const choice = data(await t.instance.runReply({ ctx: ctx(body, { MediaPaths: ['/original'] }) }, () => assert.fail()));
    await t.instance.runReply({ ctx: select(choice.token, 'DEFER') }, () => assert.fail());
    const rejected = await t.instance.runReply({ ctx: ctx('large replacement'), opts: { images: ['x'.repeat(1100)] } }, () => assert.fail());
    assert.equal(data(rejected).token, choice.token);
    assert.equal(data(rejected).reason, 'replacement-too-large');
    assert.match(rejected.text, body === '原任务' ? /未替换此前任务/ : /previous task is retained/);
    await t.instance.runReply({ ctx: select(choice.token) }, input => {
      assert.equal(input.Body, body); assert.deepEqual(input.MediaPaths, ['/original']);
    });
    const next = data(await t.instance.runReply({ ctx: ctx(body) }, () => assert.fail()));
    const replacement = await t.instance.runReply({ ctx: ctx(body + ' 2') }, () => assert.fail());
    assert.equal(data(replacement).reason, 'replaced');
    assert.match(replacement.text, body === '原任务' ? /旧任务不会执行/ : /previous task will not run/);
    assert.equal(data(await t.instance.runReply({ ctx: select(next.token) }, () => assert.fail())).kind, 'expired');
  }
});

test('recovery starts a new task normally and explicitly reports replacement of the old held task', async () => {
  const t = setup(); t.disk(90);
  const held = data(await t.instance.runReply({ ctx: ctx('old task') }, () => assert.fail()));
  t.disk(40); t.advance(30001);
  assert.equal(await t.instance.runReply({ ctx: ctx('new task') }, input => { assert.equal(input.Body, 'new task'); return 'normal'; }), 'normal');
  await new Promise(setImmediate);
  assert.ok(t.mirrored.some(value => data(value).kind === 'replaced'));
  assert.equal(data(await t.instance.runReply({ ctx: select(held.token) }, () => assert.fail())).kind, 'expired');
});

test('failed notices retry every minute with a limit and stable delivery identity', async () => {
  const t = setup(); t.memory(78);
  const attempts = [];
  t.instance.configure({ notify: async params => { attempts.push(params); throw Error('offline'); }, mirror: async () => { throw Error('history unavailable'); } });
  await t.instance.runReply({ ctx: ctx('task', { Provider: 'telegram', From: 'peer' }) }, () => t.instance.monitorRun({}, async () => {
    await t.poll(); assert.equal(attempts.length, 1);
    t.advance(59999); await t.poll(); assert.equal(attempts.length, 1);
    t.advance(1); await t.poll(); assert.equal(attempts.length, 2);
    t.advance(60000); await t.poll(); assert.equal(attempts.length, 3);
    t.advance(60000); await t.poll(); assert.equal(attempts.length, 3);
    assert.equal(new Set(attempts.map(item => item.idempotencyKey)).size, 1);
    t.instance.configure({ notify: async params => { attempts.push(params); return { ok: true }; } });
    t.advance(1800000); await t.poll(); assert.equal(attempts.length, 4);
    t.advance(30000); await t.poll(); assert.equal(attempts.length, 4);
  }));
});

test('failed transcript persistence does not suppress a visible browser warning', async () => {
  const t = setup(); t.memory(78); const seen = [];
  t.instance.configure({ mirror: async () => { throw Error('history unavailable'); } });
  await t.instance.runReply({ ctx: ctx(), opts: { onBlockReply: reply => seen.push(reply) } }, () => t.instance.monitorRun({}, () => t.poll()));
  assert.equal(seen.length, 1); assert.equal(data(seen[0]).kind, 'notice');
});

test('slow notification gets an abort signal and cannot stack or duplicate after late success', async () => {
  const t = setup({ notificationTimeoutSeconds: 0.01 }); t.memory(78);
  let attempts = 0, finish, signal;
  t.instance.configure({ notify: params => { attempts++; signal = params.abortSignal; return new Promise(resolve => { finish = resolve; }); }, mirror: async () => { throw Error('unavailable'); } });
  await t.instance.runReply({ ctx: ctx('task', { Provider: 'telegram', From: 'peer' }) }, () => t.instance.monitorRun({}, async () => {
    await new Promise(resolve => setTimeout(resolve, 40));
    assert.equal(signal.aborted, true);
    t.advance(30000); await t.poll(); assert.equal(attempts, 1);
    finish({ ok: true }); await new Promise(setImmediate);
    t.advance(30000); await t.poll(); assert.equal(attempts, 1);
  }));
});

test('webchat receives a notice and a persistent history mirror, with no external send', async () => {
  const t = setup(); t.memory(76);
  const seen = [], events = [];
  await t.instance.runReply({ ctx: ctx(), opts: { onBlockReply: reply => seen.push(reply), userTurnTranscriptRecorder: { persistFallback: () => events.push('user-persisted') } } }, () =>
    t.instance.monitorRun({ sessionKey: 'agent:main:main' }, async () => { await t.poll(); assert.equal(t.timers.size, 1); return 'main-result'; }));
  assert.equal(t.messages.length, 0); assert.equal(seen.length, 1); assert.equal(t.mirrored.length, 1);
  assert.equal(events.length, 0, 'running notices must not persist user messages'); assert.equal(data(seen[0]).kind, 'notice'); assert.equal(t.timers.size, 0);
});

test('native owner binding starts monitoring after initialization and drains only active writes', async () => {
  const t = setup(); t.memory(78);
  const monitor = createResourceNotices({ arch: 'arm64', policyPath: '/policy',
    readFile: file => file === '/policy' ? JSON.stringify(defaults) : 'MemTotal: 4096000 kB\nMemAvailable: 900000 kB\n',
    statfs: () => ({ blocks: 100, bfree: 50, bavail: 50 }),
    setTimer: callback => { const id = {}; t.timers.set(id, callback); return id; }, clearTimer: id => t.timers.delete(id),
  });
  let finish, started, stop;
  const ready = new Promise(resolve => { started = resolve; });
  monitor.configure({ mirror: async () => { started(); await new Promise(resolve => { finish = resolve; }); return { ok: true }; } });
  const result = monitor.runReply({ ctx: ctx(), opts: { userTurnTranscriptRecorder: { persistFallback: () => assert.fail('runtime user fallback') } } }, () =>
    monitor.monitorRun({ sessionKey: 'agent:main:main' }, async () => {
      assert.equal(t.timers.size, 0, 'initialization must not start a competing writer');
      stop = monitor.bindSessionWriter((operation, guard) => guard(operation));
      await ready;
      let closed = false;
      const closing = stop().then(() => { closed = true; });
      await new Promise(setImmediate);
      assert.equal(closed, false, 'native owner cannot be disposed during a transcript append');
      assert.equal(t.timers.size, 0);
      finish(); await closing;
      return 'business result';
    }));
  assert.equal(await result, 'business result');
  await stop();
});

test('a late channel send cannot write through an already closed native session owner', async () => {
  const t = setup(); t.memory(78);
  let sent, finish, writes = 0;
  const ready = new Promise(resolve => { sent = resolve; });
  t.instance.configure({ notify: () => { sent(); return new Promise(resolve => { finish = resolve; }); },
    mirror: () => { writes++; return { ok: true }; } });
  await t.instance.runReply({ ctx: ctx('task', { Provider: 'feishu', From: 'peer' }) }, () =>
    t.instance.monitorRun({}, async () => { await ready; return 'complete'; }));
  assert.equal(writes, 0);
  finish({ ok: true }); await new Promise(setImmediate);
  assert.equal(writes, 0);
  assert.equal(t.timers.size, 0);
});

test('all five external channels retain account, sender, thread and session routes', async () => {
  for (const channel of ['openclaw-weixin', 'wecom', 'feishu', 'whatsapp', 'telegram']) {
    const t = setup(); t.memory(78);
    const original = ctx('请查询资料', { Provider: channel, AccountId: 'account-a', From: 'peer-a', MessageThreadId: 'thread-a' });
    await t.instance.runReply({ ctx: original }, () => t.instance.monitorRun({}, () => t.poll()));
    assert.equal(t.messages.length, 1); const reply = t.messages[0];
    assert.equal(reply.channel, channel); assert.equal(reply.to, 'peer-a'); assert.equal(reply.accountId, 'account-a');
    assert.equal(reply.threadId, 'thread-a'); assert.equal(reply.mirror, undefined);
    assert.equal(t.mirrored[0].sessionKey, original.SessionKey);
    assert.match(reply.content, /当前任务继续执行/);
    assert.doesNotMatch(reply.content, /A100_RESOURCE/);
  }
});

test('external-channel choices are also mirrored into the matching native session without starting work', async () => {
  const t = setup(); t.disk(90);
  const original = ctx('请分析资料', { Provider: 'feishu', From: 'peer', AccountId: 'account' });
  const reply = await t.instance.runReply({ ctx: original, prepareHeldTurn: async () => ({ sessionKey: original.SessionKey, sessionId: 'session-1', agentId: 'main', storePath: '/native/store' }) }, () => assert.fail());
  assert.match(reply.text, /请在 10 分钟内选择/); assert.doesNotMatch(reply.text, /A100_RESOURCE/); assert.equal(t.mirrored.length, 1);
  assert.equal(data(t.mirrored[0]).kind, 'choice', 'native history retains metadata needed by the web dialog');
  assert.equal(t.mirrored[0].expectedSessionId, 'session-1'); assert.equal(t.mirrored[0].sessionKey, original.SessionKey);
  assert.equal(t.messages.length, 0, 'the original native reply pipeline sends the choice, so there is no duplicate outbound send');
});

test('active tasks continue, severity escalation is immediate on the next sample, and warnings are deduplicated', async () => {
  const t = setup(); const seen = [];
  await t.instance.runReply({ ctx: ctx(), opts: { onBlockReply: reply => seen.push(data(reply)) } }, () => t.instance.monitorRun({}, async () => {
    t.memory(78); t.advance(30001); await t.poll(); assert.equal(seen.length, 1);
    await t.poll(); assert.equal(seen.length, 1);
    t.memory(90); t.advance(30001); await t.poll(); assert.equal(seen.length, 2);
    assert.ok(seen[1].levels.includes('memory-critical'));
    t.disk(90); t.advance(30001); await t.poll(); assert.equal(seen.length, 3);
    assert.ok(seen[2].levels.includes('disk-warning'));
    t.advance(600001); await t.poll(); assert.equal(seen.length, 3);
    t.advance(1200000); await t.poll(); assert.equal(seen.length, 4);
    assert.ok(seen.every(reply => reply.kind === 'notice'), 'no confirmation gate may interrupt an active task');
  }));
  assert.equal(t.timers.size, 0);
});

test('notification failure does not rerun or fail a business operation, and uses history fallback', async () => {
  const t = setup(); t.memory(78); let calls = 0;
  t.instance.configure({ notify: async () => { throw Error('channel disconnected'); } });
  const input = ctx('task', { Provider: 'telegram', From: 'peer' });
  const result = await t.instance.runReply({ ctx: input }, () => t.instance.monitorRun({}, async () => { calls++; await t.poll(); return 'finished'; }));
  assert.equal(result, 'finished'); assert.equal(calls, 1); assert.equal(t.mirrored.length, 1);
});

test('df-style reserved blocks and rounding are respected; missing readings remain unknown', () => {
  const t = setup();
  const logs = [];
  const runtime = createResourceNotices({ policyPath: '/policy', arch: 'arm64', readFile: file => file === '/policy' ? JSON.stringify(defaults) : 'invalid',
    statfs: () => ({ blocks: 1000, bfree: 160, bavail: 110 }), log: value => logs.push(value) });
  const sample = runtime.snapshot(); assert.equal(sample.disk.percent, 89); assert.equal(sample.memory, null); assert.ok(logs.length);
  assert.deepEqual(runtime.levels(sample), ['disk-warning']);
});

test('x86, missing or invalid policy, heartbeat, cron, subagent, and native commands retain normal behavior', async () => {
  const disabled = createResourceNotices({ arch: 'x64', readFile: () => JSON.stringify(defaults) });
  assert.equal(await disabled.runReply({ ctx: ctx() }, () => 'x86'), 'x86');
  const invalid = createResourceNotices({ arch: 'arm64', readFile: () => { throw Error('missing'); } });
  assert.equal(await invalid.runReply({ ctx: ctx() }, () => 'normal'), 'normal');
  const t = setup(); t.memory(95);
  for (const [input, opts] of [[ctx('/status')], [ctx('/help')], [ctx(), { isHeartbeat: true }], [ctx('cron', { SessionKey: 'agent:main:cron:123' })], [ctx('child', { SessionKey: 'agent:main:subagent:123' })]]) {
    assert.equal(await t.instance.runReply({ ctx: input, opts }, () => 'original'), 'original');
  }
  await t.instance.runReply({ ctx: ctx(), opts: { isHeartbeat: true } }, () => t.instance.monitorRun({ sessionKey: 'agent:main:main' }, () => t.poll()));
  assert.equal(t.mirrored.length, 0); assert.equal(t.timers.size, 0);
  await t.instance.monitorRun({ sessionKey: 'agent:main:main', bootstrapContextRunKind: 'heartbeat' }, () => t.poll());
  assert.equal(t.timers.size, 0);
});

test('browser resource messages follow UI language without rewriting user messages or unrelated replies', () => {
  const source = fs.readFileSync(new URL('../a100-web/assets/a100-i18n.js', import.meta.url), 'utf8') + '\n' + fs.readFileSync(new URL('./openclaw-runtime/resource-choice-ui.js', import.meta.url), 'utf8');
  for (const lang of ['en', 'zh']) {
    const sandbox = { globalThis: null, location: { href: 'http://localhost/chat?lang=' + lang }, URL, atob, Uint8Array, TextDecoder,
      document: { readyState: 'loading', addEventListener() {}, querySelector: () => null } };
    sandbox.globalThis = sandbox; vm.createContext(sandbox); vm.runInContext(source, sandbox);
    const data = { kind: 'choice', levels: ['disk-warning'], memoryPercent: null, availableMB: null, diskPercent: 89, token: 'a'.repeat(32), lang: 'zh' };
    const text = '原始中文\n[A100_RESOURCE:' + Buffer.from(JSON.stringify(data)).toString('base64url') + ']';
    const output = sandbox.A100ResourceUI.localizeMessage({ role: 'assistant', content: [{ type: 'text', text }] });
    assert.ok(output.content[0].text.includes(lang === 'en' ? 'has not started' : '任务尚未开始'));
    assert.equal(output.a100ResourceNotice.token, data.token, 'normalization must retain the choice after removing the visible marker');
    assert.doesNotMatch(output.content[0].text, /A100_RESOURCE:/);
    if (lang === 'en') assert.doesNotMatch(output.content[0].text, /[\u3400-\u9fff]/);
    const user = { role: 'user', text }; assert.equal(sandbox.A100ResourceUI.localizeMessage(user), user);
    const event = sandbox.A100ResourceUI.localizeMessage({ content: text }, { assistant: true });
    assert.doesNotMatch(event.content, /A100_RESOURCE:/);
    assert.equal(event.role, 'assistant');
    assert.equal(event.a100ResourceNotice.token, data.token);
    assert.equal(sandbox.A100ResourceUI.localizeMessage(user, { assistant: true }), user);
    const prefix = '[A100_RESOURCE:';
    for (let end = 1; end <= prefix.length; end++) {
      assert.equal(sandbox.A100ResourceUI.visibleStream('warning\n' + prefix.slice(0, end)), 'warning\n');
    }
    assert.doesNotMatch(sandbox.A100ResourceUI.visibleStream(text), /A100_RESOURCE|eyJraW/);
    assert.equal(sandbox.A100ResourceUI.visibleStream('normal answer [reference]'), 'normal answer [reference]');
    assert.equal(sandbox.A100ResourceUI.localizeText('ordinary reply'), 'ordinary reply');
    const ordinary = { role: 'assistant', content: [{ type: 'text', text: 'ordinary reply' }] };
    assert.equal(sandbox.A100ResourceUI.localizeMessage(ordinary), ordinary);
    assert.equal(sandbox.A100ResourceUI.decode('[A100_RESOURCE:invalid]'), null);
    const malformed = sandbox.A100ResourceUI.localizeMessage({ role: 'assistant', content: 'warning\n[A100_RESOURCE:invalid]' });
    assert.doesNotMatch(malformed.content, /A100_RESOURCE:/, 'unreadable markers must be removed from assistant text');
    for (const value of ['[A100_RESOURCE:invalid!]', '[A100_RESOURCE:eyJraW', '[A100_RESOURCE:invalid]\n[A100_RESOURCE:bad]']) {
      assert.doesNotMatch(sandbox.A100ResourceUI.localizeText('warning ' + value), /A100_RESOURCE|eyJraW/);
      const input = { role: 'user', content: value }; assert.equal(sandbox.A100ResourceUI.localizeMessage(input), input);
    }
    assert.equal(sandbox.A100ResourceUI.localizeText('  ordinary reply\n'), '  ordinary reply\n');
    const wrapped = text.replace(/([A-Za-z0-9_-]{45})(?=[A-Za-z0-9_-])/g, '$1\n');
    const wrapResult = sandbox.A100ResourceUI.localizeMessage({ role: 'assistant', content: wrapped });
    assert.equal(wrapResult.a100ResourceNotice.token, data.token);
    assert.doesNotMatch(wrapResult.content, /A100_RESOURCE|eyJraW/);
    const dualField = sandbox.A100ResourceUI.localizeMessage({ role: 'assistant', content: 'warning', text });
    assert.equal(dualField.a100ResourceNotice.token, data.token);
    assert.doesNotMatch(dualField.text, /A100_RESOURCE|eyJraW/);
    assert.doesNotMatch(dualField.content, /A100_RESOURCE|eyJraW/);
    assert.doesNotMatch(sandbox.A100ResourceUI.localizeText('warning [A100_RESOURCE:invalid\nunfinished-token]'), /A100_RESOURCE|unfinished-token/);
    const markerAt = text.indexOf('[A100_RESOURCE:') + 30;
    const split = sandbox.A100ResourceUI.localizeMessage({ role: 'assistant', content: [
      { type: 'text', text: text.slice(0, markerAt) }, { type: 'text', text: text.slice(markerAt) }, { type: 'image', source: 'unchanged' }] });
    assert.equal(split.a100ResourceNotice.token, data.token);
    assert.equal(split.content[1].text, ''); assert.equal(split.content[2].source, 'unchanged');
    assert.doesNotMatch(split.content[0].text, /A100_RESOURCE:/);
    const incomplete = sandbox.A100ResourceUI.localizeMessage({ role: 'assistant', content: [
      { type: 'text', text: 'warning [A100_RESOURCE:invalid' }, { type: 'text', text: '-unfinished-id' }] });
    assert.equal(incomplete.content[0].text, 'warning ');
    assert.equal(incomplete.content[1].text, '');
    for (const [kind, reason] of [['resumed'], ['handled'], ['choice', 'unrecognized-choice'], ['choice', 'still-high']]) {
      const localized = sandbox.A100ResourceUI.describe({ ...data, kind, reason });
      assert.ok(localized.length > 0);
      if (lang === 'en') assert.doesNotMatch(localized, /[\u3400-\u9fff]/);
      else assert.match(localized, /[\u3400-\u9fff]/);
    }
  }
});

test('pinned native integration is idempotent, retains upgrade guards, and routes both gate and monitor to original implementations', async t => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const native = process.env.A100_TEST_OPENCLAW_ROOT || path.join(root, 'release/sta100-dev-amd64/openclaw');
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'a100-resource-native-'));
  t.after(() => fs.rmSync(work, { recursive: true, force: true }));
  const pkg = path.join(work, 'openclaw'), dist = path.join(pkg, 'dist');
  fs.mkdirSync(path.join(pkg, 'scripts'), { recursive: true }); fs.mkdirSync(path.join(dist, 'control-ui/assets'), { recursive: true });
  fs.copyFileSync(path.join(native, 'package.json'), path.join(pkg, 'package.json'));
  const files = fs.readdirSync(path.join(native, 'dist'));
  const selectFile = (regex, anchor) => files.find(name => regex.test(name) && fs.readFileSync(path.join(native, 'dist', name), 'utf8').includes(anchor));
  const replyName = selectFile(/^get-reply-.*\.js$/, 'async function getReplyFromConfig(ctx, opts, configOverride) {');
  const runnerName = selectFile(/^selection-.*\.js$/, 'async function runEmbeddedAttempt(params) {');
  const toolsName = selectFile(/^openclaw-tools-.*\.js$/, 'async function spawnSubagentDirect(params, ctx)');
  const registryName = selectFile(/^subagent-registry-.*\.js$/, 'function countActiveRunsForSession(requesterSessionKey)');
  const abortName = selectFile(/^abort-.*\.js$/, 'function stopSubagentsForRequester(params) {');
  const processName = selectFile(/^bash-process-registry-.*\.js$/, 'function markBackgrounded(session) {');
  for (const name of [replyName, runnerName, toolsName, registryName, abortName, processName,
    selectFile(/^task-registry-delivery-runtime-.*\.js$/, 'export { sendMessage }'),
    selectFile(/^transcript\.runtime-.*\.js$/, 'appendAssistantMessageToSessionTranscript'),
    selectFile(/^transcript-events-.*\.js$/, 'function emitSessionTranscriptUpdate(')]) {
    fs.copyFileSync(path.join(native, 'dist', name), path.join(dist, name));
  }
  const asset = fs.readdirSync(path.join(native, 'dist/control-ui/assets')).find(name => /^index-.*\.js$/.test(name));
  fs.copyFileSync(path.join(native, 'dist/control-ui/assets', asset), path.join(dist, 'control-ui/assets', asset));
  fs.copyFileSync(path.join(native, 'dist/control-ui/index.html'), path.join(dist, 'control-ui/index.html'));
  copyLocales(path.join(pkg,'scripts'));
  for (const name of ['arm-resource-notices.cjs', 'resource-choice-ui.js']) fs.copyFileSync(path.join(root, 'scripts/openclaw-runtime', name), path.join(pkg, 'scripts', name));
  const runnerBefore = fs.readFileSync(path.join(dist, runnerName), 'utf8');
  execFileSync('bash', [path.join(root, 'scripts/patch-openclaw-arm-subagent-policy.sh'), pkg]);
  const patch = path.join(root, 'scripts/patch-openclaw-resource-notices.sh');
  execFileSync('bash', [patch, pkg]);
  const changed = [replyName, runnerName, processName, 'control-ui/index.html', 'control-ui/assets/' + asset, 'control-ui/resource-choice-ui.js'];
  const once = changed.map(name => fs.readFileSync(path.join(dist, name), 'utf8'));
  execFileSync('bash', [patch, pkg]);
  assert.deepEqual(changed.map(name => fs.readFileSync(path.join(dist, name), 'utf8')), once);
  const lockRegion = source => source.slice(source.indexOf('//#region src/agents/embedded-agent-runner/run/attempt.session-lock.ts'), source.indexOf('//#region src/agents/embedded-agent-runner/google-prompt-cache.ts'));
  assert.equal(lockRegion(once[1]), lockRegion(runnerBefore), 'native concurrent-write protection must remain byte-for-byte unchanged');
  assert.match(once[1], /A100_RESOURCE_SESSION_WRITER/);
  const releaseBegin = once[1].indexOf('releaseForPrompt: async () => {');
  const releaseEnd = once[1].indexOf('\n\t\t\t\t\t\t\treacquireAfterPrompt:', releaseBegin);
  assert.ok(releaseBegin >= 0 && releaseEnd > releaseBegin);
  const bindingEvents = [];
  const bindingScope = { sessionLockController: {
    releaseForPrompt: async () => bindingEvents.push('released'),
    withSessionWriteLock: (operation, options) => { bindingEvents.push(options?.publishOwnedWrite ? 'owned-write' : 'write'); return operation(); },
  }, ownedTranscriptWriteContext: { sessionFile: '/native/session', sessionKey: 'session' }, stopA100ResourceSessionWriter: undefined,
    withOwnedSessionTranscriptWrites: (owner, operation) => owner.withSessionWriteLock(operation, { publishOwnedWrite: true }),
    a100ResourceNotices: { bindSessionWriter: bind => { bindingEvents.push('bound'); bind(() => bindingEvents.push('notice'), operation => operation()); return () => {}; } },
  };
  vm.createContext(bindingScope);
  vm.runInContext('this.binding = ({' + once[1].slice(releaseBegin, releaseEnd) + '});', bindingScope);
  await bindingScope.binding.releaseForPrompt();
  await bindingScope.binding.releaseForPrompt();
  assert.deepEqual(bindingEvents, ['released', 'bound', 'owned-write', 'notice', 'released'], 'bind once, after native user persistence and lock release');
  assert.ok(once[1].indexOf('await stopA100ResourceSessionWriter?.();') < once[1].indexOf('const cleanupSessionLock = await sessionLockController.acquireForCleanup'));
  assert.ok(once[1].lastIndexOf('await stopA100ResourceSessionWriter?.();') < once[1].indexOf('await releaseRetainedSessionLock?.();'));
  assert.match(once[3], /resource-choice-ui\.js\?v=[a-f0-9]+"><\/script>/);
  assert.doesNotMatch(once[3], /assets\/index-[^"?]+\.js\?/, 'main entry must share the same URL as lazy chunk imports');
  assert.match(once[2], /a100ResourceNotices\.trackProcess\(session\)/);
  assert.match(once[2], /a100ResourceNotices\.finishProcess\(session\)/);
  assert.match(once[2], /a100ResourceNotices\.finishProcess\(id\)/);
  const formatter = fs.readFileSync(path.join(root, 'a100-web/assets/a100-i18n.js'), 'utf8') + '\n' + fs.readFileSync(path.join(root, 'scripts/openclaw-runtime/resource-choice-ui.js'), 'utf8');
  const control = once[4];
  const view = { location: { href: 'http://localhost/chat?lang=en', search: '?lang=en' }, URL, URLSearchParams, atob, Uint8Array, TextDecoder,
    document: { readyState: 'loading', addEventListener() {}, querySelector: () => null },
    uf: e => e.content ?? e.text, vf: e => e.content ?? e.text, w: text => text.toLowerCase(), Vd: text => text, dl: text => text, tf: text => text, of: text => text, c_: e => e };
  vm.createContext(view); vm.runInContext(formatter, view);
  const live = { globalThis: { A100ResourceUI: { receiveLiveMessage: (app, event) => { app.seen = event; return true; } } }, HL: () => true, UL: () => true };
  vm.createContext(live);
  vm.runInContext(control.slice(control.indexOf('function aR('), control.indexOf('function oR(')), live);
  const liveApp = { chatRunId: 'still-running', chatStream: 'unfinished reply' }, liveEvent = { sessionKey: 'agent:main:main', message: { role: 'assistant', content: 'notice' } };
  live.aR(liveApp, liveEvent);
  assert.equal(liveApp.seen, liveEvent); assert.equal(liveApp.chatRunId, 'still-running'); assert.equal(liveApp.chatStream, 'unfinished reply');
  vm.runInContext(control.slice(control.indexOf('const A100_UPGRADE_POLICY_REPLY_ZH='), control.indexOf('function d_(e)')), view);
  vm.runInContext(control.slice(control.indexOf('function pf(e,t){'), control.indexOf('function hf(e){')), view);
  vm.runInContext(control.slice(control.indexOf('function qh(e,t){'), control.indexOf('function Jh(e,t,n){')), view);
  const historic = 'Historical warning\n[A100_RESOURCE:' + Buffer.from(JSON.stringify({ kind: 'choice', levels: ['disk-warning'], memoryPercent: null, availableMB: null, diskPercent: 91, token: 'a'.repeat(32), lang: 'zh' })).toString('base64url') + ']';
  for (const raw of [historic, 'warning [A100_RESOURCE:invalid]', 'warning [A100_RESOURCE:eyJ']) {
    assert.doesNotMatch(view.mf({ role: 'assistant', content: raw }), /A100_RESOURCE/);
    assert.doesNotMatch(view.u_({ role: 'assistant', content: raw }).content, /A100_RESOURCE/);
    assert.equal(view.mf({ role: 'user', content: raw }), raw);
    assert.doesNotMatch(view.pf(raw, 'assistant'), /A100_RESOURCE/);
    assert.equal(view.pf(raw, 'user'), raw);
  }
  assert.equal(view.u_({ role: 'assistant', content: historic }).a100ResourceNotice.token, 'a'.repeat(32));
  for (const search of ['', '?lang=en', '?lang=zh']) {
    view.location.search = search;
    view.location.href = 'http://localhost/chat' + search;
    assert.doesNotMatch(view.u_({ content: historic }).content, /A100_RESOURCE/);
    assert.equal(view.u_({ content: historic }).a100ResourceNotice.token, 'a'.repeat(32));
    assert.doesNotMatch(view.mf({ content: historic }), /A100_RESOURCE/);
    assert.doesNotMatch(view.qh(historic, () => false), /A100_RESOURCE/);
    assert.equal(view.qh('[A100_RESOURCE:eyJ', () => false), null);
  }
  for (const guard of ['A100_CHAT_UPDATES_DISABLED_BEFORE_AGENT_RUN', 'A100_MANAGED_WEIXIN_REMOVAL_DISABLED', 'A100_BLOCKED_ASSISTANT_REPLY_PERSISTED', 'A100_SHARED_EXECUTION_RUN']) {
    assert.equal(once[1].includes(guard), runnerBefore.includes(guard), guard);
  }
  const wrappers = once[0].slice(once[0].indexOf('async function getReplyFromConfig('), once[0].indexOf('async function a100GetReplyWithoutResourceAdmission('))
    + once[1].slice(once[1].indexOf('async function runEmbeddedAttempt('), once[1].indexOf('async function a100RunEmbeddedAttemptWithResourceMonitor('));
  const fixture = setup(); fixture.disk(90); let nativeCalls = 0;
  let prepared = 0, persisted = 0;
  const sandbox = { process: { env: {} }, resolveGetReplyConfig: ({ configOverride }) => configOverride, getRuntimeConfig: () => ({}),
    finalizeInboundContext: value => value, resolveSessionAgentId: () => 'main', initSessionState: () => { prepared++; },
    a100Tasks: { attempt: (params, run) => run(params) }, a100ResourceNotices: fixture.instance, a100RequestDiagnostics: { model: (_params, run) => run() },
    resolveAttemptStreamAuthProfileId: () => undefined, a100GetReplyWithoutResourceAdmission: async (input, opts, cfg) => {
    nativeCalls++; assert.equal(input.Body, 'original task'); assert.equal(opts.test, true); assert.equal(cfg.original, true); return 'original reply';
  }, a100RunEmbeddedAttemptWithResourceMonitor: params => params.originalResult };
  vm.createContext(sandbox); vm.runInContext(wrappers, sandbox);
  const choice = data(await sandbox.getReplyFromConfig(ctx('original task'), { test: true, userTurnTranscriptRecorder: { persistFallback: () => { persisted++; } } }, { original: true }));
  assert.equal(nativeCalls, 0); assert.equal(prepared, 1);
  assert.equal(persisted, 1, 'pre-task resource admission must retain original user history');
  assert.equal(await sandbox.getReplyFromConfig(select(choice.token), { test: true }, { original: true }), 'original reply');
  assert.equal(nativeCalls, 1);
  assert.equal(await sandbox.runEmbeddedAttempt({ sessionKey: 'agent:main:subagent:child', originalResult: 'native-child' }), 'native-child');
  const toolsSource = fs.readFileSync(path.join(dist, toolsName), 'utf8');
  const helpers = toolsSource.slice(toolsSource.indexOf('/** A100_ARM_SUBAGENT_RESOURCE_POLICY'), toolsSource.indexOf('async function spawnSubagentDirect(params, ctx)'));
  const oldPolicy = JSON.parse(fs.readFileSync(path.join(root, 'config/arm-subagent-policy.json')));
  let availableKB = 600000, perParent = 0, global = 0, diskReads = 0;
  const admission = { process: { arch: 'arm64', env: { A100_SUBAGENT_POLICY_PATH: '/policy' } }, queueMicrotask, setInterval, clearInterval,
    countActiveRunsForSession: () => perParent, countActiveRunsGlobal: () => global,
    require: name => name === '../scripts/arm-resource-notices.cjs' ? { isEnabled: () => true } : {
      readFileSync: file => file === '/policy' ? JSON.stringify(oldPolicy) : `MemTotal: 4096000 kB\nMemAvailable: ${availableKB} kB\n`,
      statfsSync: () => { diskReads++; return { blocks: 1000, bfree: 100, bavail: 100 }; },
    },
  };
  vm.createContext(admission); vm.runInContext(helpers, admission);
  assert.match(admission.a100ArmRejectReason(oldPolicy), /not started because memory pressure/);
  availableKB = 1024000;
  assert.equal(admission.a100ArmRejectReason(oldPolicy), null);
  assert.equal(admission.a100ArmCanStart('parent', oldPolicy), false, '75% still queues a child after main-task consent');
  availableKB = 2000000;
  assert.equal(admission.a100ArmCanStart('parent', oldPolicy), true);
  perParent = 1; assert.equal(admission.a100ArmCanStart('parent', oldPolicy), false);
  perParent = 0; global = 2; assert.equal(admission.a100ArmCanStart('parent', oldPolicy), false);
  admission.a100ArmWarnIfDiskHigh(oldPolicy, () => assert.fail('duplicate disk notice'));
  assert.equal(diskReads, 0, 'the shared disk monitor replaces only the obsolete duplicate warning');
  assert.equal(admission.a100ReadArmSubagentPolicy().queueTimeoutSeconds, 600);
  assert.equal(admission.a100ReadArmSubagentPolicy().runTimeoutSeconds, 1200);
});


test('same-level resource notices back off through 30m, 1h, 3h, 12h and 24h without running tasks again', async () => {
 const t=setup();t.memory(78);let calls=0;
 await t.instance.runReply({ctx:ctx('task',{Provider:'telegram'})},()=>t.instance.monitorRun({},async()=>{
  calls++;await t.poll();assert.equal(t.messages.length,1);
  for(const seconds of [1800,3600,10800,43200,86400,86400]){
   const before=t.messages.length;t.advance(seconds*1000-1);await t.poll();assert.equal(t.messages.length,before);
   t.advance(1);await t.poll();assert.equal(t.messages.length,before+1);
  }
 }));assert.equal(calls,1);
});

test('recovery must be observed for three minutes; brief dips, unknown samples and sampling gaps do not reset cooldown',async()=>{
 const t=setup();t.memory(78);
 await t.instance.runReply({ctx:ctx('task',{Provider:'telegram'})},()=>t.instance.monitorRun({},async()=>{
  await t.poll();assert.equal(t.messages.length,1);
  t.memory(60);for(let i=0;i<3;i++){t.advance(30000);await t.poll();}
  t.memory(78);t.advance(30000);await t.poll();assert.equal(t.messages.length,1);
  t.memory(60);t.advance(30000);await t.poll();t.advance(240000);await t.poll();
  t.memory(78);t.advance(30000);await t.poll();assert.equal(t.messages.length,1,'unobserved gap is not stable recovery');
  t.memory(60);for(let i=0;i<7;i++){t.advance(30000);await t.poll();}
  t.memory(78);t.advance(30000);await t.poll();assert.equal(t.messages.length,2,'stable recovery resets first alert');
  t.advance(1800000-1);await t.poll();assert.equal(t.messages.length,2);t.advance(1);await t.poll();assert.equal(t.messages.length,3);
 }));
});

test('severity fluctuation cannot reset the alert interval, but new resource alerts remain immediate',async()=>{
 const t=setup();t.memory(78);
 await t.instance.runReply({ctx:ctx('task',{Provider:'telegram'})},()=>t.instance.monitorRun({},async()=>{
  await t.poll();assert.equal(t.messages.length,1);
  t.memory(90);t.advance(30000);await t.poll();assert.equal(t.messages.length,2);
  t.memory(78);t.advance(30000);await t.poll();t.memory(90);t.advance(30000);await t.poll();assert.equal(t.messages.length,2);
  t.disk(90);t.advance(30000);await t.poll();assert.equal(t.messages.length,3);
 }));
});

test('unknown readings interrupt stable recovery without changing another resource cooldown',async()=>{
 const t=setup();t.memory(78);
 await t.instance.runReply({ctx:ctx('task',{Provider:'telegram'})},()=>t.instance.monitorRun({},async()=>{
  await t.poll();assert.equal(t.messages.length,1);
  t.disk(90);t.advance(30000);await t.poll();assert.equal(t.messages.length,2);
  t.memory(60);for(let i=0;i<4;i++){t.advance(30000);await t.poll();}
  t.unknownMemory(true);t.advance(30000);await t.poll();
  t.unknownMemory(false);for(let i=0;i<3;i++){t.advance(30000);await t.poll();}
  t.memory(78);t.advance(30000);await t.poll();assert.equal(t.messages.length,2);
  t.memory(60);for(let i=0;i<7;i++){t.advance(30000);await t.poll();}
  t.memory(78);t.advance(30000);await t.poll();assert.equal(t.messages.length,3);
  // Existing copy includes every currently high resource. Three messages
  // means disk did not independently emit another alert during memory recovery.
  assert.ok(t.messages[2].content.includes('Memory usage'));
 }));
});

test('cooldown spans consecutive tasks in one scope, never suppresses a new peer or authorizes a new task',async()=>{
 const t=setup();t.memory(78);
 const task=fields=>t.instance.runReply({ctx:ctx('task',{Provider:'telegram',...fields})},()=>t.instance.monitorRun({},()=>t.poll()));
 await task();assert.equal(t.messages.length,1);
 t.advance(30000);await task();assert.equal(t.messages.length,1);
 await task({SenderId:'other-user'});assert.equal(t.messages.length,2);
 t.disk(90);
 const choice=await t.instance.runReply({ctx:ctx('new task',{Provider:'telegram'})},()=>assert.fail('cooldown authorized new work'));
 assert.match(choice.text,/The task has not started/);
});

test('history fallback never starts delivery cooldown; channel retries retain one identity', async()=>{
 const t=setup();t.memory(78);let sends=0;const ids=[];
 t.instance.configure({notify:async value=>{sends++;ids.push(value.idempotencyKey);return false;},mirror:async value=>{t.mirrored.push(value);return {ok:true};}});
 await t.instance.runReply({ctx:ctx('task',{Provider:'feishu'})},()=>t.instance.monitorRun({},async()=>{
  await t.poll();assert.equal(sends,1);assert.equal(t.mirrored.length,1);
  t.advance(60000);await t.poll();assert.equal(sends,2);
  t.advance(60000);await t.poll();assert.equal(sends,3);
  t.advance(60000);await t.poll();assert.equal(sends,3);
  assert.equal(new Set(ids).size,1);
 }));
});
