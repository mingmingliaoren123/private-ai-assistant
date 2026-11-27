import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
const require = createRequire(import.meta.url);
const { chromium } = require('../.deps/openclaw/linux-amd64/playwright-core');
const { createResourceNotices } = require('./openclaw-runtime/arm-resource-notices.cjs');
const policy = JSON.parse(fs.readFileSync(new URL('../config/arm-resource-notices.json', import.meta.url)));

test('resource choice expires without DOM activity, cannot execute, and history stays quiet', async () => {
  const browser = await chromium.launch({ executablePath: process.env.A100_TEST_CHROME || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  try {
    const page = await browser.newPage();
    for (const lang of ['en', 'zh']) {
      await page.goto('about:blank');
      await page.setContent('<openclaw-app><div id="chat"></div></openclaw-app>');
      await page.evaluate(lang => {
        window.sent = 0;
        Object.assign(document.querySelector('openclaw-app'), { tab: 'chat', connected: true, settings: { locale: lang }, sessionKey: 'test',
          chatMessages: [{ role: 'assistant', a100ResourceNotice: { kind: 'choice', lang, token: 'a'.repeat(32), expiresAt: Date.now() + 700, levels: ['disk-warning'], diskPercent: 90 } }],
          handleSendChat: async () => { window.sent++; } });
      }, lang);
      await page.addScriptTag({ path: new URL('./openclaw-runtime/resource-choice-ui.js', import.meta.url).pathname });
      const dialog = page.locator('dialog.a100-resource-dialog');
      await dialog.waitFor({ state: 'visible' });
      await page.waitForFunction(() => document.querySelector('dialog [data-resource-action]')?.disabled);
      assert.match(await dialog.locator('[role="alert"]').textContent(), lang === 'zh' ? /已过期/ : /expired/);
      assert.equal(await dialog.locator('[data-resource-action]:disabled').count(), 2);
      assert.equal(await page.evaluate(() => window.sent), 0);
      await dialog.getByRole('button', { name: lang === 'zh' ? '稍后处理' : 'Decide later', exact: true }).click();
      await page.evaluate(() => {
        document.querySelector('openclaw-app').tab = 'settings';
        document.getElementById('chat').textContent = 'settings';
      });
      await page.waitForFunction(() => !document.querySelector('dialog'));
      await page.evaluate(() => {
        document.querySelector('openclaw-app').tab = 'chat';
        document.getElementById('chat').textContent = 'chat';
      });
      await page.waitForTimeout(50);
      assert.equal(await page.locator('dialog').count(), 0, 'expired history must not open a new dialog');
    }
  } finally { await browser.close(); }
});

test('Chromium resource choices preserve drafts, respect language, defer without executing, and resume original tasks once', async () => {
  const browser = await chromium.launch({ executablePath: process.env.A100_TEST_CHROME || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  try {
    for (const lang of ['en', 'zh']) for (const action of ['continue', 'defer']) {
      let disk = 90, calls = 0;
      const errors = [], sends = [];
      const resource = createResourceNotices({ arch: 'arm64', policyPath: '/policy',
        readFile: file => file === '/policy' ? JSON.stringify({ ...policy, maximumTaskBytes: 1000 }) : 'MemTotal: 4096000 kB\nMemAvailable: 3000000 kB\n',
        statfs: () => ({ blocks: 10000, bfree: (100 - disk) * 100, bavail: (100 - disk) * 100 }) });
      const originalText = lang === 'zh' ? '分析这份销售报告' : 'Analyze this sales report';
      const input = text => ({ SessionKey: 'agent:main:main', Provider: 'webchat', SenderId: 'test-user', From: 'browser', Body: text, RawBody: text });
      const run = received => { calls++; assert.equal(received.Body, originalText); return { text: lang === 'zh' ? '原任务已执行' : 'Original task executed' }; };
      const first = await resource.runReply({ ctx: input(originalText) }, run);
      const page = await browser.newPage();
      page.on('pageerror', error => errors.push(error.message));
      await page.route('http://a100-resource.test/**', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body><openclaw-app><div id="render"></div></openclaw-app></body></html>' }));
      await page.goto('http://a100-resource.test/chat?lang=' + lang);
      await page.exposeFunction('submitResourceChoice', async command => { sends.push(command); return resource.runReply({ ctx: input(command) }, run); });
      await page.evaluate(({ first, lang, originalText }) => {
        const app = document.querySelector('openclaw-app');
        Object.assign(app, { tab: 'chat', connected: true, sessionKey: 'agent:main:main', settings: { locale: lang }, chatMessage: 'draft must survive', chatAttachments: [{ id: 'draft-attachment' }],
          chatMessages: [{ role: 'user', content: originalText }, { role: 'assistant', content: first.text }] });
        app.handleSendChat = async (command, options) => {
          if (!options.restoreDraft) throw Error('missing draft preservation');
          const reply = await window.submitResourceChoice(command);
          app.chatMessages.push({ role: 'user', content: command }, window.A100ResourceUI.localizeMessage({ role: 'assistant', content: reply.text }));
          document.getElementById('render').textContent = reply.text;
        };
      }, { first, lang, originalText });
      await page.addScriptTag({ path: new URL('./openclaw-runtime/resource-choice-ui.js', import.meta.url).pathname });
      const dialog = page.locator('dialog.a100-resource-dialog');
      await dialog.waitFor({ state: 'visible' });
      const text = await dialog.textContent();
      assert.ok(text.includes(lang === 'zh' ? '设备资源提醒' : 'Device resource warning'));
      assert.match(text, /90%/, 'resource dialog should expose the current measurement');
      assert.match(text, /75|85/, 'resource dialog should expose configured thresholds');
      if (lang === 'en') assert.doesNotMatch(text, /[\u3400-\u9fff]/);
      const visible = await page.evaluate(text => {
        const node = document.createElement('p'); document.body.append(node);
        const slices = [];
        for (let end = 1; end <= text.length; end++) {
          node.textContent = window.A100ResourceUI.visibleStream(text.slice(0, end));
          slices.push(node.textContent);
        }
        const raw = { content: text };
        const projected = window.A100ResourceUI.localizeMessage(raw, { assistant: true });
        node.textContent = projected.content;
        const result = { slices, final: node.textContent, raw: raw.content, metadata: projected.a100ResourceNotice?.kind };
        node.remove(); return result;
      }, first.text);
      assert.ok(visible.slices.every(value => !/A100_RESOURCE|eyJraW5k/.test(value)));
      assert.doesNotMatch(visible.final, /A100_RESOURCE|eyJraW5k/);
      assert.equal(visible.raw, first.text, 'raw metadata must survive rendering');
      assert.equal(visible.metadata, 'choice');
      assert.equal(calls, 0);
      if (action === 'continue') {
        await dialog.getByRole('button', { name: lang === 'zh' ? '了解风险，继续执行' : 'Continue, accepting the risk', exact: true }).click();
        await page.waitForFunction(() => document.getElementById('render').textContent.includes('A100_RESOURCE:') === false && document.getElementById('render').textContent.length > 0);
      } else {
        await dialog.getByRole('button', { name: lang === 'zh' ? '暂不执行，先清理' : 'Not now; clean up first', exact: true }).click();
        await page.waitForFunction(() => document.querySelector('dialog')?.textContent.includes('Recheck and run') || document.querySelector('dialog')?.textContent.includes('重新检测并执行'));
        assert.equal(calls, 0);
        const rejected = await resource.runReply({ ctx: input('replacement'), opts: { images: ['x'.repeat(1100)] } }, run);
        await page.evaluate(reply => {
          const app = document.querySelector('openclaw-app');
          app.chatMessages.push({ role: 'user', content: 'replacement' }, window.A100ResourceUI.localizeMessage({ role: 'assistant', content: reply.text }));
          document.getElementById('render').textContent = reply.text;
        }, rejected);
        await page.waitForFunction(() => /未替换此前任务|previous task is retained/.test(document.querySelector('dialog')?.textContent ?? ''));
        assert.equal(calls, 0, 'oversized replacement must not run or discard the original task');
        disk = 50;
        await page.locator('dialog').getByRole('button', { name: lang === 'zh' ? '重新检测并执行' : 'Recheck and run', exact: true }).click();
        await page.waitForFunction(() => document.getElementById('render').textContent.includes('A100_RESOURCE:') === false);
      }
      assert.equal(calls, 1);
      assert.equal(sends.length, action === 'continue' ? 1 : 2);
      assert.equal(await page.evaluate(() => document.querySelector('openclaw-app').chatMessage), 'draft must survive');
      assert.equal(await page.evaluate(() => document.querySelector('openclaw-app').chatAttachments[0].id), 'draft-attachment');
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally { await browser.close(); }
});
