import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {createFeishuHarness as harness} from './test-support/feishu-reply-harness.mjs';
import { after, test } from 'node:test';
import { patchFeishuReplyDisplay } from './patch-feishu-reply-display.mjs';

const root = path.resolve(import.meta.dirname, '..');
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'a100-feishu-display-'));
after(() => fs.rmSync(temporary, { recursive: true, force: true }));
const dispatcherSource = source => {
  const start = source.indexOf('function createFeishuReplyDispatcher(params) {');
  const end = source.indexOf('\n//#endregion', start);
  assert.ok(start >= 0 && end > start);
  return source.slice(start, end);
};


for (const arch of ['amd64', 'arm64']) {
  const sourceRoot = path.join(root, '.deps/openclaw/channel-plugins/linux-' + arch, 'feishu');
  const target = path.join(temporary, arch);
  fs.mkdirSync(path.join(target, 'dist'), { recursive: true });
  fs.copyFileSync(path.join(sourceRoot, 'package.json'), path.join(target, 'package.json'));
  const name = fs.readdirSync(path.join(sourceRoot, 'dist')).find(name => /^monitor\.account-.*\.js$/.test(name));
  const native = fs.readFileSync(path.join(sourceRoot, 'dist', name), 'utf8');
  fs.writeFileSync(path.join(target, 'dist', name), native);
  const file = patchFeishuReplyDisplay(target);
  const patched = fs.readFileSync(file, 'utf8');

  test(`${arch}: pinned bug reproduced; patch is idempotent and confined to reply display`, async () => {
    const h = harness(native);
    await h.start(); await h.deliver({ text: '正常答案' });
    await h.deliver({ text: '⚠️ command failed', isError: true }); await h.idle();
    assert.equal(h.visible().at(-1).text, '⚠️ command failed');
    patchFeishuReplyDisplay(target);
    assert.equal(fs.readFileSync(file, 'utf8'), patched);
    assert.equal(native.replace(dispatcherSource(native), ''), patched.replace(dispatcherSource(patched), '')
      .replace('\t\tthis.a100FinalTextDelivered = Boolean(text.trim()) && this.state.sentText === text;\n', ''));
    assert.match(fs.readFileSync(path.join(root, 'scripts/deploy-local-release.sh'), 'utf8'), /patch-feishu-reply-display\.mjs.*preinstalled_channel_dir\/feishu/);
  });

  for (const [language, answer, warning] of [
    ['Chinese', '分析完成：主要结果如下。', '⚠️ 部分命令执行失败。'],
    ['English', 'Analysis complete: the result is ready.', '⚠️ Some commands failed.'],
  ]) test(`${arch}: ${language} answer stays in original card and warning is separate; duplicates remain filtered`, async () => {
    const h = harness(patched);
    await h.start(); await h.deliver({ text: answer });
    await h.deliver({ text: warning, isError: true });
    await h.deliver({ text: answer });
    await h.deliver({ text: warning, isError: true }); await h.idle();
    assert.deepEqual(h.visible().map(({ type, text }) => ({ type, text })), [
      { type: 'close', text: answer }, { type: 'card', text: warning },
    ]);
    assert.equal(h.sessions.length, 1);
    assert.equal(h.getVisibleReplyState().visibleReplySent, true);
    assert.equal(await h.ensureNoVisibleReplyFallback('test'), false);
  });

  test(`${arch}: warning after idle does not hit the closed-stream duplicate guard`, async () => {
    const h = harness(patched);
    await h.start(); await h.deliver({ text: 'answer' }); await h.idle();
    await h.deliver({ text: 'warning', isError: true }); await h.idle();
    assert.deepEqual(h.visible().map(e => e.text), ['answer', 'warning']);
  });

  test(`${arch}: error-only closes empty preview without hiding real errors`, async () => {
    const h = harness(patched);
    await h.start(); await h.deliver({ text: 'Only failure / 只有失败', isError: true }); await h.idle();
    assert.equal(h.events.filter(e => e.type === 'discard').length, 1);
    assert.deepEqual(h.visible().map(e => e.text), ['Only failure / 只有失败']);
    assert.equal(await h.ensureNoVisibleReplyFallback('test'), false);
  });

  test(`${arch}: partial answer survives subsequent failure, without duplicate answer`, async () => {
    const h = harness(patched);
    await h.start(); h.replyOptions.onPartialReply({ text: '已取得部分结果 / Partial result' });
    await h.deliver({ text: '⚠️ 请求失败 / Request failed', isError: true }); await h.idle();
    assert.deepEqual(h.visible().map(e => e.text), ['已取得部分结果 / Partial result', '⚠️ 请求失败 / Request failed']);
  });

  test(`${arch}: intermediate tool errors do not close the active answer or suppress its final reply`, async () => {
    const h = harness(patched);
    await h.start(); h.replyOptions.onPartialReply({ text: 'partial answer' });
    await h.deliver({ text: 'tool failed', isError: true }, 'tool');
    assert.equal(h.events.some(e => e.type === 'close'), false);
    await h.deliver({ text: 'complete answer' }); await h.idle();
    assert.deepEqual(h.visible().map(e => e.text), ['tool failed', 'complete answer']);
  });

  test(`${arch}: long answer retains native chunking and warning is separate`, async () => {
    const h = harness(patched, { limit: 20 });
    const answer = '结果Answer-'.repeat(10), warning = '⚠️ Failed';
    await h.start(); h.replyOptions.onPartialReply({ text: answer.slice(0, 10) });
    await h.deliver({ text: answer }); await h.deliver({ text: warning, isError: true }); await h.idle();
    const visible = h.visible();
    assert.ok(visible.length > 2);
    assert.equal(visible.slice(0, -1).map(e => e.text).join(''), answer);
    assert.equal(visible.at(-1).text, warning);
    assert.equal(visible.some(e => e.type === 'close'), false);
    assert.ok(visible.every(e => e.text.length <= 20));
  });

  test(`${arch}: long warning uses native chunking without touching original card`, async () => {
    const h = harness(patched, { limit: 20 });
    const warning = '⚠️ 失败 Failure '.repeat(10);
    await h.start(); await h.deliver({ text: 'answer' });
    await h.deliver({ text: warning, isError: true }); await h.idle();
    assert.equal(h.visible()[0].text, 'answer');
    assert.equal(h.visible().slice(1).map(e => e.text).join(''), warning);
  });

  test(`${arch}: raw, nonstreaming and streaming-start fallback each send answer and warning once`, async () => {
    for (const options of [{ config: { renderMode: 'raw' } }, { config: { streaming: false } }, { failStart: true }]) {
      const h = harness(patched, options);
      await h.start(); await h.deliver({ text: 'answer' });
      await h.deliver({ text: 'failure', isError: true }); await h.idle();
      assert.deepEqual(h.visible().map(e => e.text), ['answer', 'failure']);
    }
  });

  test(`${arch}: successful normal, block-streaming and reasoning replies match native behavior`, async () => {
    for (const options of [{}, { config: { blockStreaming: true } }, { config: { renderMode: 'raw' } },
      { config: { streaming: false } }, { params: { allowReasoningPreview: true } }]) {
      const histories = [];
      for (const source of [native, patched]) {
        const h = harness(source, options);
        await h.start();
        h.replyOptions.onPartialReply?.({ text: 'answer' });
        h.replyOptions.onReasoningStream?.({ text: 'reasoning' });
        await h.deliver({ text: 'answer' }, 'block');
        await h.deliver({ text: 'final answer', mediaUrl: '/tmp/result.pdf' });
        await h.idle();
        histories.push(h.events);
      }
      assert.deepEqual(histories[1], histories[0]);
    }
  });

  test(`${arch}: attachments, thread targets and voice fallback retain native routes`, async () => {
    const h = harness(patched);
    await h.start(); await h.deliver({ text: 'answer', mediaUrl: '/tmp/result.pdf' });
    await h.deliver({ text: 'failure', isError: true, mediaUrl: '/tmp/error.txt' }); await h.idle();
    assert.deepEqual(h.visible().map(e => e.text), ['answer', 'failure']);
    assert.deepEqual(h.events.filter(e => e.type === 'media').map(e => e.mediaUrl), ['/tmp/result.pdf', '/tmp/error.txt']);
    for (const event of h.events.filter(e => ['start', 'card', 'media'].includes(e.type))) {
      assert.equal(event.replyToMessageId, 'msg-child'); assert.equal(event.replyInThread, true);
      if (event.type === 'card') assert.equal(event.allowTopLevelReplyFallback, true);
    }
    const voice = harness(patched, { degradeVoice: true });
    await voice.start();
    await voice.deliver({ text: 'voice transcript', mediaUrl: '/tmp/voice.wav', audioAsVoice: true }); await voice.idle();
    assert.deepEqual(voice.visible().map(e => e.text), ['voice transcript']);
    assert.equal(voice.events.filter(e => e.type === 'media')[0].audioAsVoice, true);
  });

  test(`${arch}: no-text errors retain attachments and skip-reply addressing`, async () => {
    const h = harness(patched, { params: { skipReplyToInMessages: true } });
    await h.start(); await h.deliver({ text: 'answer' });
    await h.deliver({ isError: true, mediaUrl: '/tmp/diagnostics.txt' }); await h.idle();
    assert.deepEqual(h.visible().map(e => e.text), ['answer']);
    assert.equal(h.events.find(e => e.type === 'media').replyToMessageId, undefined);
  });

  test(`${arch}: media send failures retain native propagation and voice-text fallback`, async () => {
    const h = harness(patched, { failSend: type => type === 'media' });
    await h.start();
    await assert.rejects(h.deliver({ text: 'answer', mediaUrl: '/tmp/result.pdf' }), /mock send failure/);
    await h.pipeline.onError(new Error('mock send failure'), { kind: 'final' });
    assert.deepEqual(h.visible().map(e => e.text), ['answer']);
    for (const source of [native, patched]) {
      const voice = harness(source, { failSend: type => type === 'media' });
      await voice.start();
      await voice.deliver({ text: 'voice transcript', mediaUrl: '/tmp/voice.wav', audioAsVoice: true });
      await voice.idle();
      assert.deepEqual(voice.visible().map(e => e.text), ['voice transcript\n/tmp/voice.wav']);
    }
  });

  test(`${arch}: intentional silence still avoids the no-visible-reply fallback`, async () => {
    const h = harness(patched);
    await h.start(); h.pipeline.onSkip({ text: 'NO_REPLY' }, { kind: 'final', reason: 'silent' });
    await h.idle(); assert.equal(await h.ensureNoVisibleReplyFallback('test'), false);
    assert.equal(h.visible().length, 0);
    assert.equal(h.getVisibleReplyState().skippedFinalReason, 'silent');
  });

  test(`${arch}: send failures propagate to native handling and do not mark warning delivered`, async () => {
    let fail = true;
    const h = harness(patched, { failSend: (type, params) => fail && params.text === 'failure' });
    await h.start(); await h.deliver({ text: 'answer' });
    await assert.rejects(h.deliver({ text: 'failure', isError: true }), /mock send failure/);
    await h.pipeline.onError(new Error('mock send failure'), { kind: 'final' });
    assert.deepEqual(h.visible().map(e => e.text), ['answer']);
    fail = false; await h.deliver({ text: 'failure', isError: true }); await h.idle();
    assert.deepEqual(h.visible().map(e => e.text), ['answer', 'failure']);
    assert.ok(h.logs.some(line => line.includes('mock send failure')));
  });

  test(`${arch}: stream close failures remain recorded while the independent warning is still sent`, async () => {
    const h = harness(patched, { failClose: true });
    await h.start(); await h.deliver({ text: 'answer' });
    await h.deliver({ text: 'failure', isError: true });
    await h.idle();
    assert.deepEqual(h.visible().map(e=>e.text), ['failure']);
    assert.ok(h.receipts.some(r=>r.payload.text==='answer'&&r.outcome==='failed'));
    assert.ok(h.logs.some(line => line.includes('mock close failure')));
  });

  test(`${arch}: native close returning partial visibility does not mark the final answer delivered`, async () => {
    const h = harness(patched, {closeVisible:false});
    await h.start();await h.deliver({text:'complete answer'});await h.idle();
    assert.ok(h.receipts.some(r=>r.payload.text==='complete answer'&&r.outcome==='failed'));
  });

  test(`${arch}: actual streaming close distinguishes final text acceptance from old partial visibility`, async () => {
    const start=patched.indexOf('\tasync close(finalText, options) {');
    const end=patched.indexOf('\n\tasync discard()',start);
    assert.ok(start>=0&&end>start);
    const close=vm.runInNewContext('(class { '+patched.slice(start,end)+' }).prototype.close',{
      mergeStreamingText:(a,b)=>b??a,resolveApiBase:()=> 'https://example.invalid',
      getToken:async()=> 'test',getFeishuUserAgent:()=> 'test',resolveAllowedHostnames:()=>[],truncateSummary:x=>x,
      fetchWithSsrFGuard:async()=>({release:async()=>{}}),
    });
    for(const accepted of [false,true]){
      const state={cardId:'card',sentText:'partial',currentText:'partial',sequence:0};
      const session={state,closed:false,queue:Promise.resolve(),creds:{},clearFlushTimer(){},
        updateCardContent:async()=>accepted,replaceCardContent:async()=>accepted};
      assert.equal(await close.call(session,'complete final answer'),true,'old partial remains visible');
      assert.equal(session.a100FinalTextDelivered,accepted);
    }
  });
}

test('unsupported release and drifted source fail before changing files', () => {
  const target = path.join(temporary, 'drift');
  fs.mkdirSync(path.join(target, 'dist'), { recursive: true });
  const file = path.join(target, 'dist/monitor.account-test.js');
  const source = 'function createFeishuReplyDispatcher(params) {}\n//#endregion';
  fs.writeFileSync(file, source);
  fs.writeFileSync(path.join(target, 'package.json'), JSON.stringify({ version: '2026.6.8' }));
  assert.throws(() => patchFeishuReplyDisplay(target), /Unexpected Feishu reply display anchor/);
  assert.equal(fs.readFileSync(file, 'utf8'), source);
  fs.writeFileSync(path.join(target, 'package.json'), JSON.stringify({ version: 'next' }));
  assert.throws(() => patchFeishuReplyDisplay(target), /Unsupported Feishu version/);
  assert.equal(fs.readFileSync(file, 'utf8'), source);
});
