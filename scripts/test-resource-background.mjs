import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { createResourceNotices } from './openclaw-runtime/arm-resource-notices.cjs';

const policy = JSON.parse(fs.readFileSync(new URL('../config/arm-resource-notices.json', import.meta.url)));
const tick = () => new Promise(setImmediate);
function fixture(channel = 'webchat') {
  let time = 0, memory = 60, disk = 50;
  const timers = new Set(), mirrors = [], sends = [], events = [], visible = [];
  const r = createResourceNotices({ arch: 'arm64', policyPath: '/policy', now: () => time,
    readFile: file => file === '/policy' ? JSON.stringify(policy) : `MemTotal: 4096000 kB\nMemAvailable: ${Math.round(4096000 * (1 - memory / 100))} kB\n`,
    statfs: () => ({ blocks: 10000, bfree: (100 - disk) * 100, bavail: (100 - disk) * 100 }),
    setTimer: fn => { timers.add(fn); return fn; }, clearTimer: fn => timers.delete(fn), log: () => {},
  });
  r.configure({ mirror: async value => { mirrors.push(value); return { ok: true }; },
    notify: async value => { sends.push(value); return { ok: true }; }, emit: async value => { events.push(value); return true; } });
  const ctx = { SessionKey: 'agent:main:task', Provider: channel, From: 'peer', SenderId: 'user', AccountId: 'account', MessageThreadId: 'thread', Body: '分析报告' };
  const run = (body, bind = true) => r.runReply({ ctx, opts: { onBlockReply: value => visible.push(value) } }, () =>
    r.monitorRun({ sessionKey: ctx.SessionKey, sessionId: 'session', agentId: 'main', config: { test: true } }, () => {
      if (bind) r.bindSessionWriter((op, guard) => guard(op));
      return body();
    }));
  return { r, timers, mirrors, sends, events, visible, ctx, run,
    setMemory(value) { memory = value; }, setDisk(value) { disk = value; },
    async poll(ms = 31000) { time += ms; for (const fn of [...timers]) fn(); await tick(); },
  };
}

test('running tasks receive advisory notices at 86%, continue normally, and next tasks still need independent consent', async () => {
  for (const channel of ['webchat', 'openclaw-weixin', 'feishu', 'wecom-openclaw-plugin', 'whatsapp', 'telegram']) {
    const f = fixture(channel); let operations = 0;
    await f.run(async () => {
      operations++; f.setMemory(86); await f.poll(); operations++;
      const text = (channel === 'webchat' ? f.visible[0].text : f.sends[0].content);
      assert.match(text, /86%/); assert.match(text, /当前任务继续执行/);
      assert.doesNotMatch(text, /继续执行：|先清理：|重新检测：/);
      f.setDisk(86); await f.poll(); operations++;
    });
    assert.equal(operations, 3); assert.equal(f.timers.size, 0);
    const choice = await f.r.runReply({ ctx: f.ctx }, () => assert.fail('next task bypassed resource confirmation'));
    assert.match(choice.text, /继续执行：/);
  }
});

test('95% warns without interrupting running tasks but hard-blocks the next task', async () => {
  for(const channel of ['webchat','openclaw-weixin','feishu','wecom-openclaw-plugin','whatsapp','telegram']) {
    const f=fixture(channel);let finished=false;
    await f.run(async()=>{
      f.setMemory(95);f.setDisk(95);await f.poll();
      const text=channel==='webchat'?f.visible[0].text:f.sends[0].content;
      assert.match(text,/95%/);assert.match(text,/当前任务继续执行/);
      assert.doesNotMatch(text,/先清理：|重新检测：/);
      finished=true;
    });
    assert.equal(finished,true);
    const next=await f.r.runReply({ctx:f.ctx},()=>assert.fail('hard-limited task ran'));
    assert.match(next.text,/资源强制限制/);assert.doesNotMatch(next.text,/继续执行：/);
    assert.equal(f.timers.size,0);
  }
});

test('a background command keeps the shared sample timer alive after its model ends and removes it on exit', async () => {
  for (const channel of ['webchat', 'openclaw-weixin', 'feishu', 'wecom-openclaw-plugin', 'whatsapp', 'telegram']) {
    const f = fixture(channel);
    await f.run(async () => { f.r.trackProcess({ id: 'one' }); f.r.trackProcess({ id: 'two' }); f.r.trackProcess({ id: 'one' }); });
    assert.equal(f.timers.size, 1);
    f.setDisk(86); await f.poll();
    assert.equal(channel === 'webchat' ? f.events.length : f.sends.length, 1);
    const event = channel === 'webchat' ? f.events[0] : f.sends[0];
    assert.equal(event.sessionKey ?? event.requesterSessionKey, f.ctx.SessionKey);
    assert.match(event.text ?? event.content, /当前任务继续执行/);
    if (channel !== 'webchat') { assert.equal(event.accountId, 'account'); assert.equal(event.threadId, 'thread'); assert.doesNotMatch(event.content, /A100_RESOURCE/); }
    f.r.finishProcess('one'); assert.equal(f.timers.size, 1);
    f.r.finishProcess({ id: 'two' }); assert.equal(f.timers.size, 0);
    await f.poll(); assert.equal(channel === 'webchat' ? f.events.length : f.sends.length, 1);
  }
});

test('background notices never write through an initializing or disposed transcript owner', async () => {
  const f = fixture();
  await f.run(async () => f.r.trackProcess({ id: 'background' }));
  await f.run(async () => {
    f.setMemory(86); await f.poll(); assert.equal(f.mirrors.length, 0); assert.equal(f.events.length, 1);
  }, false);
  assert.equal(f.timers.size, 1);
  f.r.finishProcess('background'); assert.equal(f.timers.size, 0);
});

test('a new active owner handles background transcript writes and same-scope foreground/background warnings do not duplicate', async () => {
  const f = fixture(); let writes = 0;
  await f.run(async () => f.r.trackProcess({ id: 'background' }));
  await f.run(async () => {
    const stop = f.r.bindSessionWriter((op, guard) => guard(() => { writes++; return op(); }));
    f.setMemory(86); await f.poll();
    assert.equal(f.visible.length, 1); assert.equal(f.events.length, 0); assert.equal(f.mirrors.length, 1);
    assert.equal(typeof stop, 'function'); assert.ok(writes > 0);
  }, false);
  f.r.finishProcess('background'); assert.equal(f.timers.size, 0);
});
