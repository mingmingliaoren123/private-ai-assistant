import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {test} from 'node:test';
const require=createRequire(import.meta.url);
const {chromium}=require('../.deps/openclaw/linux-amd64/playwright-core');
const root=new URL('../a100-web/',import.meta.url);
const models=['deepseek/chat','deepseek/reasoner'].map(key=>({key,name:key,lastTestStatus:'passed'}));
const catalogModels=[...models,...['anthropic/claude-test','openai/gpt-test','google/gemini-test','minimax/minimax-test'].map(key=>({key,name:key}))];
const providers=[...new Set(catalogModels.map(model=>model.key.split('/')[0]))].map(provider=>({provider}));

test('A100 current pages and dialogs survive business-page removal in both languages',async()=>{
 const browser=await chromium.launch({executablePath:process.env.A100_TEST_CHROME||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try {for(const lang of ['en','zh']){
  const page=await browser.newPage();const errors=[],requests=[];let draft=null,previousDraft=null,approvalRelease=null,approvalFails=false;
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(lang=>localStorage.setItem('a100-lang',lang),lang);
  await page.route('http://a100.test/**',async route=>{
   const request=route.request(),url=new URL(request.url()),p=url.pathname;requests.push({path:p,method:request.method(),body:request.postData()});
   if(p.startsWith('/api/')){
    let data={};
    if(p==='/api/v1/settings/model')data={configured:true,defaultModel:models[0].key,resolvedDefault:models[0].key,configuredModels:models,catalogModels,providers};
    else if(p==='/api/v1/openclaw/providers')data={providers};
    else if(p==='/api/v1/openclaw/operation-state')data={gateway:{state:'ready',ready:true}};
    else if(p==='/api/v1/openclaw/status')data={available:true,serviceStatus:'running',rpcOK:true};
    else if(p==='/api/v1/openclaw/channels')data={channels:['openclaw-weixin','feishu','wecom','whatsapp','telegram'].map(id=>({id,name:id,installed:true,enabled:true,accountCount:0,bindingMode:'config',...(id==='telegram'?{accountCount:2,accounts:['default','work'],configured:true,connected:true}:{})}))};
    else if(p==='/api/v1/openclaw/channels/telegram/pairing')data={requests:[],approved:[],status:{connected:true}};
    else if(p==='/api/v1/openclaw/channels/telegram/pairing/approve'){
      await new Promise(resolve=>{approvalRelease=resolve;});
      approvalRelease=null;
      await route.fulfill({status:approvalFails?500:200,json:approvalFails?{error:{message:'Approval failed'}}:{approved:true}});
      return;
    }
    else if(p==='/api/v1/mail-agent/accounts')data={accounts:[]};
    else if(p==='/api/v1/mail-agent/providers')data={providers:[]};
    else if(p==='/api/v1/mail-agent/history')data={messages:[]};
    else if(p==='/api/v1/mail-agent/chat'){
      const message=JSON.parse(request.postData()).message;
      if(message==='Draft an email'||message==='起草邮件')draft={id:'draft-fixture',from:'sender@example.com',to:['to@example.com'],cc:['cc@example.com'],subject:'Review this email',body:'Full body\n<not-html>\n'+('A'.repeat(600)),attachments:[{name:'report.txt'}],expiresAt:new Date(Date.now()+600000).toISOString()};
      if(message==='Revise the email'||message==='修改邮件'){
        previousDraft={...draft,id:'draft-previous'};
        draft={...draft,body:'Revised body'};
      }
      data={text:'Fixture reply'};
    }
    else if(p==='/api/v1/mail-agent/drafts')data={drafts:[previousDraft,draft].filter(Boolean)};
    else if(p==='/api/v1/mail-agent/drafts/draft-fixture/send'){
      assert.deepEqual(JSON.parse(request.postData()),{confirmed:true});
      await new Promise(resolve=>setTimeout(resolve,50));draft=null;previousDraft=null;data={sent:true,removedDraftIds:['draft-fixture','draft-previous']};
    }
    else if(p==='/api/v1/mail-agent/drafts/draft-fixture'&&request.method()==='DELETE'){draft=null;data={cancelled:true};}
    else if(p==='/api/v1/system/health')data={build:{version:'1.0.0'},runtime:{archLabel:'ARM'}};
    await route.fulfill({json:data});return;
   }
   const relative=p==='/'?'index.html':p.slice(1);
   const file=new URL(relative,root);
   if(!fs.existsSync(file)){await route.fulfill({status:404,body:''});return;}
   const type={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.ttf':'font/ttf'}[path.extname(file.pathname)]||'application/octet-stream';
   await route.fulfill({body:fs.readFileSync(file),contentType:type});
  });
  await page.goto('http://a100.test/#documents');
  await page.waitForFunction(()=>!document.getElementById('appShell').hidden&&state.modelConfigured);
  assert.equal(await page.evaluate(()=>state.page),'model');
  // Exercise the real language control instead of only preselecting storage.
  const switchedLang=lang==='en'?'zh':'en';
  await page.locator('[data-lang-select]').selectOption(switchedLang);
  assert.equal(await page.evaluate(()=>state.lang),switchedLang);
  assert.equal(await page.evaluate(()=>localStorage.getItem('a100-lang')),switchedLang);
  assert.equal(await page.locator('html').getAttribute('lang'),switchedLang==='en'?'en':'zh-CN');
  assert.equal(await page.locator('[data-action="model-draft-new"]').innerText(),switchedLang==='en'?'Add LLM Model':'添加 OpenClaw 模型');
  await page.locator('[data-lang-select]').selectOption(lang);
  assert.equal(await page.evaluate(()=>state.lang),lang);
  for(const name of ['model','channels','apps','settings','system','upgrade','email','backup']){
   await page.evaluate(name=>setPage(name),name);
   assert.ok((await page.locator('#pageRoot').innerText()).length>20,name);
  }
  for(const name of ['overview','agents','customers','quotes','orders','documents','products','suppliers','database','news','toString','__proto__']){
   await page.evaluate(name=>setPage(name),name);
   assert.equal(await page.evaluate(()=>state.page),'backup');
  }
  await page.evaluate(()=>setPage('model'));
  await page.locator('[data-action="model-draft-new"]').click();
  await page.locator('#modelAPIKey').waitFor();
  for(const provider of ['anthropic','openai','google','minimax','anthropic']){
   await page.locator('#modelProviderSelect').selectOption(provider);
   assert.equal(await page.evaluate(()=>state.modelProviderSelection),provider);
   const available=await page.locator('#modelVersionSelect option').evaluateAll(options=>options.map(option=>option.value).filter(Boolean));
   assert.ok(available.length>0,provider);
   assert.ok(available.every(key=>key.startsWith(provider+'/')),provider);
   await page.locator('#modelVersionSelect').selectOption(available[0]);
   assert.equal(await page.evaluate(()=>state.modelDraftKey),available[0]);
   // Model selection continues to work after the dialog's DOM is replaced.
   await page.evaluate(()=>refreshModelConfigurationModal());
   assert.equal(await page.locator('#modelVersionSelect').inputValue(),available[0]);
  }
  await page.locator('#modalFooter [data-action="close-modal"]').click();
  await page.evaluate(()=>setPage('channels'));
  await page.waitForFunction(()=>state.openClawChannels?.length===5&&!state.openClawChannelsLoading);
  await page.evaluate(()=>openChannelBinding('wecom'));
  await page.locator('#channelToken').waitFor();
  await page.evaluate(()=>closeModal());
  await page.evaluate(()=>openChannelBinding('telegram'));
  await page.locator('#channelAccount').selectOption('work');
  assert.equal(await page.locator('#telegramPairingAccount').inputValue(),'work');
  assert.equal(await page.evaluate(()=>state.telegramPairingPollAccount),'work');
  await page.locator('#telegramPairingAccount').selectOption('default');
  assert.equal(await page.evaluate(()=>state.telegramPairingPollAccount),'default');
  for(const fail of [true,false]){
   approvalFails=fail;
   await page.evaluate(()=>{
    stopTelegramPairingPoll();
    renderTelegramPairingRequests([{code:'ABCDEFGH',id:'fixture-user'}]);
    // A pre-existing disabled control must not become enabled after approval.
    document.getElementById('telegramReconnect').disabled=true;
   });
   await page.locator('[data-action="approve-telegram-pairing"]').click();
   await page.waitForFunction(()=>isChannelActionLoading('telegram','pairing-approve'));
   assert.ok(approvalRelease,'approval request must reach the server');
   assert.equal(await page.locator('#modal button:enabled, #modal input:enabled, #modal select:enabled, #modal textarea:enabled').count(),0);
   assert.match(await page.locator('[data-action="approve-telegram-pairing"]').innerText(),lang==='en'?/Approving/:/批准中/);
   const writesBefore=requests.filter(r=>r.method==='POST').length;
   await page.evaluate(async()=>{
    document.querySelector('[data-action="save-channel-account"]').dispatchEvent(new MouseEvent('click',{bubbles:true}));
    await Promise.all([saveChannelAccount('telegram'),reconnectTelegram(),approveTelegramPairing(),refreshTelegramPairing()]);
    startTelegramNewAccount();
   });
   assert.equal(requests.filter(r=>r.method==='POST').length,writesBefore);
   await page.keyboard.press('Escape');
   assert.equal(await page.locator('#modalBackdrop').isVisible(),true);
   approvalRelease();
   await page.waitForFunction(()=>!isChannelActionLoading('telegram','pairing-approve'));
   assert.equal(await page.locator('[data-action="save-channel-account"]').isEnabled(),true);
   assert.equal(await page.locator('#channelAccount').isEnabled(),true);
   assert.equal(await page.locator('#telegramReconnect').isDisabled(),true);
   if(fail){
    assert.equal(await page.locator('[data-action="approve-telegram-pairing"]').isEnabled(),true);
    assert.match(await page.locator('[data-action="approve-telegram-pairing"]').innerText(),lang==='en'?/Approve pairing/:/批准配对/);
    assert.equal(await page.locator('#telegramPairingCode').inputValue(),'ABCDEFGH');
   }else{
    assert.match(await page.locator('#telegramPairingPanel').innerText(),lang==='en'?/pairing for default succeeded/:/私聊配对已成功/);
   }
  }
  await page.evaluate(()=>closeModal());
  await page.evaluate(()=>setPage('apps'));
  await page.locator('[data-action="manage-mail-accounts"]').click();
  await page.locator('[data-action="new-mail-account"]').click();
  await page.locator('#mailAddress').waitFor();
  await page.evaluate(()=>closeModal());
  await page.locator('[data-action="open-mail-agent"]').click();
  await page.waitForFunction(()=>!state.agentChatHistoryLoading.mail_reader);
  await page.locator('#mailChatModelSelect').selectOption(models[1].key);
  await page.locator('#mailChatInput').fill('hello');
  await page.locator('[data-action="send-mail-chat"]').click();
  await page.waitForFunction(()=>!state.agentChatPending.mail_reader);
  assert.match(await page.locator('#mailChatMessages').innerText(),/Fixture reply/);
  const chat=requests.find(r=>r.path==='/api/v1/mail-agent/chat');
  assert.equal(JSON.parse(chat.body).model,models[1].key);
  assert.equal(JSON.parse(chat.body).internetSearch,true);
  assert.ok(!requests.some(r=>r.path==='/api/v1/settings/preferences'));
  await page.locator('#mailChatInput').fill('password: fixture-secret');
  await page.locator('[data-action="send-mail-chat"]').click();
  await page.waitForFunction(()=>!state.agentChatPending.mail_reader);
  assert.doesNotMatch(await page.locator('#mailChatMessages').innerText(),/fixture-secret/);
  assert.ok((await page.locator('#mailChatMessages').innerText()).includes(lang==='en'?'secure credential area':'安全凭据区域'));
  await page.evaluate(()=>closeModal());
  await page.locator('[data-action="open-mail-agent"]').click();
  const compose=page.getByRole('button',{name:lang==='en'?'Draft an email':'起草邮件',exact:true});
  await compose.click();
  const card=page.locator('.mail-draft-card');
  await card.waitFor();
  assert.match(await card.innerText(),/sender@example.com/);
  assert.match(await card.innerText(),/cc@example.com/);
  assert.match(await card.innerText(),/A{600}/);
  assert.equal(await card.locator('not-html').count(),0);
  if(lang==='en')assert.doesNotMatch(await card.innerText(),/[\u3400-\u9fff]/);
  assert.equal(requests.filter(r=>r.path.endsWith('/send')).length,0);
  await page.locator('[data-action="cancel-mail-draft"]').click();
  await card.waitFor({state:'detached'});
  assert.equal(requests.filter(r=>r.path.endsWith('/send')).length,0);
  await compose.click();
  await card.waitFor();
  // Closing and reopening only loads the pending draft; it must not send it.
  await page.evaluate(()=>closeModal());
  await page.locator('[data-action="open-mail-agent"]').click();
  await card.waitFor();
  assert.equal(requests.filter(r=>r.path.endsWith('/send')).length,0);
  await page.evaluate(message=>sendMailAgentMessage(message),lang==='en'?'Revise the email':'修改邮件');
  assert.equal(await card.count(),2);
  await page.evaluate(()=>{const button=document.querySelector('[data-action="confirm-mail-draft"][data-id="draft-fixture"]');button.click();button.click();});
  await page.waitForFunction(()=>document.querySelectorAll('.mail-draft-card').length===0);
  assert.equal(requests.filter(r=>r.path.endsWith('/send')).length,1);
  const sentText=await page.locator('#mailChatMessages .message').last().innerText();
  assert.match(sentText,lang==='en'?/✅ Email sent/:/✅ 邮件已发送/);
  assert.match(sentText,lang==='en'?/To: to@example.com/:/收件人：to@example.com/);
  assert.match(sentText,lang==='en'?/Subject: Review this email/:/主题：Review this email/);
  assert.match(sentText,lang==='en'?/Delivery to the recipient is not yet confirmed\. Please do not resend\./:/实际送达以收件方收信情况为准，请勿重复发送。/);
  if(lang==='en')assert.doesNotMatch(sentText,/[\u3400-\u9fff]/);
  await page.evaluate(()=>closeModal());
  await page.locator('[data-action="open-mail-agent"]').click();
  await page.evaluate(()=>loadMailDrafts());
  assert.equal(await card.count(),0);
  assert.equal(requests.filter(r=>r.path.endsWith('/send')).length,1);
  await page.evaluate(()=>closeModal());
  await page.evaluate(()=>setPage('upgrade'));
  await page.locator('[data-action="offline-upgrade"]').click();
  await page.locator('#upgradeFileInput').waitFor({state:'attached'});
  await page.evaluate(()=>closeModal());
  assert.deepEqual(errors,[]);
  assert.ok(!requests.some(r=>/\/(customers|orders|documents|news|tasks|templates|preferences)(\/|$)/.test(r.path)));
  await page.close();
 }}finally{await browser.close();}
});
