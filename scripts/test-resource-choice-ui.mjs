import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
const require = createRequire(import.meta.url);
const { chromium } = require('../.deps/openclaw/linux-amd64/playwright-core');
const { createResourceNotices } = require('./openclaw-runtime/arm-resource-notices.cjs');
const policy = JSON.parse(fs.readFileSync(new URL('../config/arm-resource-notices.json', import.meta.url)));

test('95% hard limit removes Continue, rejects old consent, and recheck restores the normal dialog without losing drafts', async () => {
  const browser = await chromium.launch({ executablePath: process.env.A100_TEST_CHROME || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  try {
    for (const lang of ['zh', 'en']) {
      let disk = 90, calls = 0;
      const original = lang === 'zh' ? '分析原始报告' : 'Analyze the original report';
      const resource = createResourceNotices({arch:'arm64',policyPath:'/policy',log(){},
        readFile:p => p === '/policy' ? JSON.stringify(policy) : 'MemTotal: 4096000 kB\nMemAvailable: 3000000 kB\n',
        statfs:() => ({blocks:10000,bfree:(100-disk)*100,bavail:(100-disk)*100})});
      const ctx = text => ({SessionKey:'agent:main:hard-limit',Provider:'webchat',SenderId:'test',From:'browser',Body:text,RawBody:text});
      const work = effective => {calls++;assert.equal(effective.Body,original);return {text:'finished'};};
      const first = await resource.runReply({ctx:ctx(original)},work);
      const page = await browser.newPage();
      const errors=[];page.on('pageerror',e=>errors.push(e.message));
      await page.setContent('<openclaw-app><div id="render"></div></openclaw-app>');
      await page.exposeFunction('hardLimitChoice',command => resource.runReply({ctx:ctx(command)},work));
      await page.evaluate(({first,lang}) => {
        const app=document.querySelector('openclaw-app');
        Object.assign(app,{tab:'chat',connected:true,sessionKey:'agent:main:hard-limit',settings:{locale:lang},chatMessage:'draft',chatAttachments:[{id:'draft-file'}],chatMessages:[{role:'assistant',content:first.text}]});
        app.handleSendChat=async(command,options)=>{
          if(!options.restoreDraft)throw Error('draft not preserved');
          const reply=await window.hardLimitChoice(command);
          app.chatMessages.push({role:'user',content:command},A100ResourceUI.localizeMessage({role:'assistant',content:reply.text}));
          document.getElementById('render').textContent=A100ResourceUI.localizeText(reply.text);
        };
      },{first,lang});
      await page.addScriptTag({path:new URL('../a100-web/assets/a100-i18n.js',import.meta.url).pathname});
      await page.addScriptTag({path:new URL('./openclaw-runtime/resource-choice-ui.js',import.meta.url).pathname});
      const dialog=page.locator('dialog.a100-resource-dialog');
      await dialog.waitFor({state:'visible'});
      disk=95;
      await dialog.locator('[data-resource-action="CONTINUE"]').click();
      await page.waitForFunction(()=>document.querySelector('dialog')?.a100Choice.kind==='blocked');
      assert.equal(calls,0);
      assert.deepEqual(await dialog.locator('[data-resource-action]').evaluateAll(nodes=>nodes.map(n=>n.dataset.resourceAction)),['DEFER','RECHECK']);
      const text=await dialog.textContent();
      assert.match(text,/95%/);assert.doesNotMatch(text,/A100_RESOURCE|eyJraW5k/);
      if(lang==='en')assert.doesNotMatch(text,/[\u3400-\u9fff]/);
      await dialog.locator('[data-resource-action="RECHECK"]').click();
      const review=page.getByRole('button',{name:lang==='zh'?'查看待执行任务的资源选择':'Review resource choice for held task',exact:true});
      await review.waitFor();assert.equal(calls,0);
      disk=90;
      await review.click();await dialog.locator('[data-resource-action="RECHECK"]').click();
      // The original choice phase was already acknowledged before pressure
      // rose. Preserve its existing manual-reopen behavior on returning to it.
      await review.waitFor();await review.click();
      await page.waitForFunction(()=>document.querySelector('dialog')?.a100Choice.kind==='choice');
      assert.equal(calls,0,'falling below 95% must not bypass the original severe-resource rule');
      assert.equal(await dialog.locator('[data-resource-action]').count(),3);
      await dialog.locator('[data-resource-action="CONTINUE"]').click();
      await page.waitForFunction(()=>document.getElementById('render').textContent==='finished');
      assert.equal(calls,1);
      assert.deepEqual(await page.evaluate(()=>{const app=document.querySelector('openclaw-app');return [app.chatMessage,app.chatAttachments];}),['draft',[{id:'draft-file'}]]);
      assert.deepEqual(errors,[]);
      await page.close();
    }
  } finally {await browser.close();}
});

test('running notices render immediately without changing the model stream, run, drafts or choice behavior', async () => {
  const browser = await chromium.launch({ executablePath: process.env.A100_TEST_CHROME || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  try {
    for (const lang of ['en', 'zh']) {
      const page = await browser.newPage();
      await page.goto('about:blank');
      await page.setContent('<openclaw-app><div id="chat"></div></openclaw-app>');
      await page.evaluate(lang => {
        const app = document.querySelector('openclaw-app');
        Object.assign(app, { tab: 'chat', connected: true, settings: { locale: lang }, sessionKey: 'test',
          chatRunId: 'running-task', chatStream: 'unfinished model answer', chatMessage: 'draft', chatAttachments: [{ id: 'file' }],
          chatMessages: [{ role: 'user', content: 'original task' }], requestUpdate() {
            document.getElementById('chat').textContent = this.chatMessages.at(-1).content;
          } });
      }, lang);
      await page.addScriptTag({path:new URL('../a100-web/assets/a100-i18n.js',import.meta.url).pathname});
      await page.addScriptTag({ path: new URL('./openclaw-runtime/resource-choice-ui.js', import.meta.url).pathname });
      const result = await page.evaluate(lang => {
        const app = document.querySelector('openclaw-app');
        const data = { kind: 'notice', levels: ['disk-warning'], diskPercent: 86, memoryPercent: 60, availableMB: 2000, diskWarningPercent: 85, lang, token: null };
        const encode = value => '[A100_RESOURCE:' + btoa(JSON.stringify(value)).replace(/=+$/, '') + ']';
        const event = { messageId: 'notice-id', message: { role: 'assistant', content: encode(data) } };
        const first = A100ResourceUI.receiveLiveMessage(app, event);
        A100ResourceUI.receiveLiveMessage(app, event);
        const other = A100ResourceUI.receiveLiveMessage(app, { message: { role: 'assistant', content: 'normal reply' } });
        const choice = A100ResourceUI.receiveLiveMessage(app, { message: { role: 'assistant', content: encode({ ...data, kind: 'choice' }) } });
        return { first, other, choice, text: document.getElementById('chat').textContent, count: app.chatMessages.length,
          run: app.chatRunId, stream: app.chatStream, draft: app.chatMessage, attachments: app.chatAttachments };
      }, lang);
      assert.equal(result.first, true); assert.equal(result.other, false); assert.equal(result.choice, false);
      assert.equal(result.count, 2); assert.match(result.text, /86%/);
      assert.match(result.text, lang === 'zh' ? /当前任务继续执行/ : /current task will continue/);
      assert.doesNotMatch(result.text, /A100_RESOURCE|eyJ/);
      if (lang === 'en') assert.doesNotMatch(result.text, /[\u3400-\u9fff]/);
      assert.equal(result.run, 'running-task'); assert.equal(result.stream, 'unfinished model answer'); assert.equal(result.draft, 'draft');
      assert.deepEqual(result.attachments, [{ id: 'file' }]); assert.equal(await page.locator('dialog').count(), 0);
      await page.close();
    }
  } finally { await browser.close(); }
});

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
      await page.addScriptTag({path:new URL('../a100-web/assets/a100-i18n.js',import.meta.url).pathname});
      await page.addScriptTag({ path: new URL('./openclaw-runtime/resource-choice-ui.js', import.meta.url).pathname });
      const dialog = page.locator('dialog.a100-resource-dialog');
      await dialog.waitFor({ state: 'visible' });
      await page.waitForFunction(() => document.querySelector('dialog [data-resource-action]')?.disabled);
      assert.match(await dialog.locator('[role="alert"]').textContent(), lang === 'zh' ? /已过期/ : /expired/);
      assert.equal(await dialog.locator('[data-resource-action]:disabled').count(), 3);
      assert.equal(await page.evaluate(() => window.sent), 0);
      await page.keyboard.press('Escape');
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
    for (const lang of ['en', 'zh']) for (const action of ['continue', 'defer', 'recheck']) {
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
      await page.addScriptTag({path:new URL('../a100-web/assets/a100-i18n.js',import.meta.url).pathname});
      await page.addScriptTag({ path: new URL('./openclaw-runtime/resource-choice-ui.js', import.meta.url).pathname });
      const dialog = page.locator('dialog.a100-resource-dialog');
      await dialog.waitFor({ state: 'visible' });
      const expectedLabels = lang === 'zh' ? ['继续执行', '先清理', '重新检测'] : ['Continue', 'Clean up first', 'Recheck'];
      assert.deepEqual(await dialog.getByRole('button').allTextContents(), expectedLabels);
      assert.deepEqual(await dialog.locator('[data-resource-action]').evaluateAll(buttons => buttons.map(button => button.dataset.resourceAction)), ['CONTINUE', 'DEFER', 'RECHECK']);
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
        await dialog.getByRole('button', { name: lang === 'zh' ? '继续执行' : 'Continue', exact: true }).click();
        await page.waitForFunction(() => document.getElementById('render').textContent.includes('A100_RESOURCE:') === false && document.getElementById('render').textContent.length > 0);
      } else if (action === 'defer') {
        await dialog.getByRole('button', { name: lang === 'zh' ? '先清理' : 'Clean up first', exact: true }).click();
        await page.waitForFunction(() => document.querySelector('dialog')?.a100Choice.kind === 'deferred');
        assert.deepEqual(await dialog.getByRole('button').allTextContents(), expectedLabels);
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
        await page.locator('dialog').getByRole('button', { name: lang === 'zh' ? '重新检测' : 'Recheck', exact: true }).click();
        await page.waitForFunction(() => document.getElementById('render').textContent.includes('A100_RESOURCE:') === false);
      } else {
        await dialog.getByRole('button', { name: lang === 'zh' ? '重新检测' : 'Recheck', exact: true }).click();
        await page.getByRole('button', { name: lang === 'zh' ? '查看待执行任务的资源选择' : 'Review resource choice for held task', exact: true }).waitFor();
        assert.equal(calls, 0, 'recheck must not start the task while resources remain constrained');
        disk = 50;
        await page.getByRole('button', { name: lang === 'zh' ? '查看待执行任务的资源选择' : 'Review resource choice for held task', exact: true }).click();
        await dialog.getByRole('button', { name: lang === 'zh' ? '重新检测' : 'Recheck', exact: true }).click();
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

test('same held task stays dismissed across measurement changes and page reload; a new task still opens',async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  for(const lang of ['zh','en']){
   const page=await browser.newPage();
   await page.route('http://resource-repeat.test/**',r=>r.fulfill({contentType:'text/html',body:'<openclaw-app><div id="render"></div></openclaw-app>'}));
   const seed=async token=>page.evaluate(({token,lang})=>{
    Object.assign(document.querySelector('openclaw-app'),{tab:'chat',connected:true,sessionKey:'session',settings:{locale:lang},chatMessages:[{role:'assistant',a100ResourceNotice:{kind:'choice',lang,token,expiresAt:Date.now()+600000,levels:['disk-warning'],diskPercent:90}}]});
   },{token,lang});
   await page.goto('http://resource-repeat.test/');await seed('a'.repeat(32));
   await page.addScriptTag({path:new URL('../a100-web/assets/a100-i18n.js',import.meta.url).pathname});
      await page.addScriptTag({path:new URL('./openclaw-runtime/resource-choice-ui.js',import.meta.url).pathname});
   await page.locator('dialog').waitFor();
   await page.keyboard.press('Escape');
   await page.evaluate(()=>{const app=document.querySelector('openclaw-app');app.chatMessages[0].a100ResourceNotice.diskPercent=94;document.getElementById('render').textContent='update';});
   await page.waitForTimeout(60);assert.equal(await page.locator('dialog').count(),0);
   await page.reload();await seed('a'.repeat(32));
   await page.addScriptTag({path:new URL('../a100-web/assets/a100-i18n.js',import.meta.url).pathname});
      await page.addScriptTag({path:new URL('./openclaw-runtime/resource-choice-ui.js',import.meta.url).pathname});
   await page.waitForFunction(()=>document.querySelector('button')?.textContent.includes('resource choice')||document.querySelector('button')?.textContent.includes('资源选择'));
   assert.equal(await page.locator('dialog').count(),0);
   await page.getByRole('button',{name:lang==='zh'?'查看待执行任务的资源选择':'Review resource choice for held task',exact:true}).click();
   await page.locator('dialog').waitFor();
   await page.evaluate(()=>{window.sameDialog=document.querySelector('dialog');const app=document.querySelector('openclaw-app');app.chatMessages[0].a100ResourceNotice.diskPercent=96;document.getElementById('render').textContent='new reading';});
   await page.waitForFunction(()=>document.querySelector('dialog')?.textContent.includes('96%'));
   assert.equal(await page.evaluate(()=>window.sameDialog===document.querySelector('dialog')),true);
   await page.keyboard.press('Escape');
   await seed('b'.repeat(32));await page.evaluate(()=>document.getElementById('render').textContent='new task');await page.locator('dialog').waitFor();
   await page.close();
  }
 }finally{await browser.close();}
});
