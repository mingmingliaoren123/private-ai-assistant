import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {test} from 'node:test';
const require=createRequire(import.meta.url),{chromium}=require('../.deps/openclaw/linux-amd64/playwright-core');
const root=new URL('../a100-web/',import.meta.url);
// Read the real backend catalog: empty fixtures cannot catch untranslated
// provider labels or configuration defaults being changed by presentation.
const mailCatalogSource=fs.readFileSync(new URL('../a100-web/mail_agent.go',import.meta.url),'utf8').split('var mailProviderPresets = []mailProviderPreset{')[1].split('\n}')[0];
const mailCatalog=[...mailCatalogSource.matchAll(/\{ID: "([^"]+)", Name: "([^"]+)", NameEN: "([^"]+)"[^\n]+/g)].map(match=>({
 id:match[1],name:match[2],nameEn:match[3],
 imapHost:/IMAPHost: "([^"]+)"/.exec(match[0])?.[1],smtpHost:/SMTPHost: "([^"]+)"/.exec(match[0])?.[1],
 imapPort:993,smtpPort:465,imapSecurity:'tls',smtpSecurity:'tls',auth:/Auth: "([^"]+)"/.exec(match[0])?.[1],
}));
const channelCatalogSource=fs.readFileSync(new URL('../openclaw-orchestrator/orchestrator/channel_catalog.go',import.meta.url),'utf8');
const channelCatalog=[...channelCatalogSource.matchAll(/\{ID: "([^"]+)", Name: "([^"]+)"[^\n]+Description: "([^"]+)"/g)].map(match=>({id:match[1],name:match[2],description:match[3],installed:true,enabled:true,accountCount:0,bindingMode:'config'}));
const frenchCatalog=JSON.parse(fs.readFileSync(new URL('./openclaw-runtime/locales/fr.json',import.meta.url),'utf8'));

test('French pages, live errors, search and memory workflows preserve user values and language-switch drafts',async()=>{
 const browser=await chromium.launch({executablePath:process.env.A100_TEST_CHROME||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage({viewport:{width:1200,height:900}}),pageErrors=[],requests=[];
  page.on('pageerror',e=>pageErrors.push(e.message));
  await page.addInitScript(()=>localStorage.setItem('a100-lang','fr'));
  await page.route('http://french.test/**',async route=>{
   const req=route.request(),u=new URL(req.url()),p=u.pathname;
   if(p.startsWith('/api/')){
    requests.push({path:p,lang:req.headers()['accept-language'],method:req.method(),body:req.postData()});
    if(p==='/api/test-known'){await route.fulfill({status:409,json:{error:{code:'UPGRADE_IN_PROGRESS',message:'系统正在升级'}}});return;}
    if(p==='/api/test-unknown'){await route.fulfill({status:500,json:{error:{code:'FUTURE_ERROR',message:'unexpected <img src=x> secret=private-value'}}});return;}
    if(p==='/api/test-source'){await route.fulfill({status:400,json:{error:{code:'INVALID_SOURCE_POLICY',message:'本次来源或联网白名单格式无效'}}});return;}
    let data={};
    if(p==='/api/v1/settings/model')data={configured:true,defaultModel:'minimax/MiniMax-M4',configuredModels:[{key:'minimax/MiniMax-M4',name:'Save',lastTestStatus:'passed'}],catalogModels:[{key:'minimax/MiniMax-M4',name:'Save'}],providers:[{provider:'minimax'}]};
    else if(p==='/api/v1/openclaw/providers')data={providers:[{provider:'minimax'}]};
    else if(p==='/api/v1/openclaw/operation-state')data={gateway:{ready:true,state:'ready'}};
    else if(p==='/api/v1/openclaw/status')data={available:true,serviceStatus:'running',rpcOK:true};
    else if(p==='/api/v1/openclaw/channels')data={channels:channelCatalog};
    else if(p==='/api/v1/mail-agent/accounts')data={accounts:[{id:'test',label:'Save',address:'alice@example.com',imapHost:'imap.example.com',imapPort:993,hasSecret:true,status:'ready'}]};
    else if(p==='/api/v1/mail-agent/providers')data={providers:mailCatalog};
    else if(p.includes('long-memory/files'))data={files:[{path:'MEMORY.md',bytes:14}],content:'Save\n客户的重要原文',revision:'rev'};
    else if(p==='/api/v1/openclaw/long-memory')data={configured:true,enabled:true,status:'ready',currentStatus:'ready',provider:'none',revision:'r1',agents:['main'],available:{openai:true,gemini:true},credentials:[],job:{phase:'completed',completedAt:'2026-12-10T12:00:00+08:00'}};
    else if(p==='/api/v1/openclaw/web-search')data={enabled:true,provider:'minimax',mode:'independent',revision:'s1',available:{minimax:true,brave:true,gemini:true,'parallel-free':true,openai:true},configured:{minimax:true},credentials:[{provider:'minimax',label:'MiniMax',region:'china'}],test:{status:'untested'}};
    else if(p==='/api/v1/system/health')data={build:{version:'1.0.0'},runtime:{archLabel:'ARM'}};
    await route.fulfill({json:data});return;
   }
   const file=new URL(p==='/'?'index.html':p.slice(1),root);
   await route.fulfill(fs.existsSync(file)?{body:fs.readFileSync(file),contentType:{'.html':'text/html','.js':'text/javascript','.css':'text/css'}[path.extname(file.pathname)]||'application/octet-stream'}:{status:404,body:''});
  });
  await page.goto('http://french.test/');await page.waitForFunction(()=>state.modelConfigured&&!document.getElementById('appShell').hidden);
  assert.equal(await page.locator('html').getAttribute('lang'),'fr');
  assert.deepEqual(await page.locator('[data-lang-select] option').allTextContents(),['English','中文','Français']);
  for(const name of ['model','channels','apps','settings','system','upgrade','email','backup']){
   await page.evaluate(name=>setPage(name),name);await page.waitForTimeout(80);
   const visible=await page.locator('#pageRoot').innerText();
   assert.doesNotMatch(visible,/[\u3400-\u9fff]/,name+': '+visible);
   if(name==='channels'){
    assert.equal(channelCatalog.length,5);
    for(const channel of channelCatalog)assert.ok(visible.includes(frenchCatalog[channel.description]),channel.id+' description');
   }
  }
  await page.evaluate(()=>setPage('model'));
  assert.equal(await page.locator('.configured-model-row strong').first().innerText(),'Save minimax/MiniMax-M4');
  assert.equal(mailCatalog.length,19);
  await page.evaluate(catalog=>{state.mailProviders=catalog;openMailAccountForm();},mailCatalog);
  assert.equal(await page.locator('#modalEyebrow').innerText(),'AGENT DE MESSAGERIE / COMPTE');
  assert.equal(await page.locator('#mailProvider option[value="aliyun-enterprise"]').innerText(),'Messagerie d’entreprise Alibaba Cloud');
  assert.equal(await page.locator('#mailProvider option[value="international"]').innerText(),'Messagerie internationale (générique)');
  assert.equal(await page.locator('#mailProvider option[value="qq"]').innerText(),'Messagerie QQ');
  assert.equal(await page.locator('#mailProvider option[value="gmail"]').innerText(),'Gmail / Google Workspace');
  assert.equal(await page.locator('#mailProvider option[value="proton-bridge"]').innerText(),'Proton Mail Bridge');
  assert.doesNotMatch((await page.locator('#mailProvider option').allTextContents()).join('\n'),/Enterprise Mail|International Mail|Generic|NetEase .* Mail/);
  assert.deepEqual(await page.locator('#mailProvider option').evaluateAll(nodes=>nodes.map(n=>n.value)),mailCatalog.map(p=>p.id));
  await page.locator('#mailProvider').selectOption('qq');
  assert.equal(await page.locator('#mailIMAPHost').inputValue(),'imap.qq.com');
  assert.equal(await page.locator('#mailSMTPHost').inputValue(),'smtp.qq.com');
  assert.equal(await page.locator('#mailAuthMethod').inputValue(),'authorization-code');
  for(const [lang,expected]of [['en','QQ Mail'],['zh','QQ 邮箱'],['fr','Messagerie QQ']]){
    await page.evaluate(lang=>{state.lang=lang;closeModal();openMailAccountForm();},lang);
    assert.equal(await page.locator('#mailProvider option[value="qq"]').innerText(),expected);
  }
  await page.evaluate(()=>{closeModal();openMailAccountsModal();});
  assert.equal(await page.locator('#modalEyebrow').innerText(),'AGENT DE MESSAGERIE / COMPTES');
  await page.evaluate(()=>{closeModal();openModelConfigurationForm();});
  assert.equal(await page.locator('#modalEyebrow').innerText(),'OPENCLAW 6.8 / MODÈLES');
  assert.match(await page.locator('#modalBody').innerText(),/Clé API \/ jeton/);
  await page.evaluate(()=>{closeModal();openChannelBinding('wecom');});
  assert.match(await page.locator('#modalBody').innerText(),/Clé secrète/);
  assert.match(await page.locator('#modalBody').innerText(),/ID du robot/);
  await page.evaluate(()=>{closeModal();openChannelBinding('telegram');});
  assert.match(await page.locator('#modalBody').innerText(),/Jeton du robot Telegram/);
  await page.evaluate(()=>closeModal());
  const localizedMessages=await page.evaluate(()=>({
    qr:channelLocalizedMessage('WhatsApp QR is ready. Open WhatsApp > Linked Devices and scan it.'),
    replaced:channelLocalizedMessage('WhatsApp login was replaced by a newer request.'),
    failure:channelLocalizedMessage('授权成功，但写入 OpenClaw 配置或启动通道账号失败: read tcp 127.0.0.1:18789: connection reset by peer'),
    status:channelLocalizedMessage('网关已启动，但通道账号尚未就绪（最后状态：connecting）'),
    login:localizedChannelOutput('WhatsApp QR is ready. Open WhatsApp > Linked Devices and scan it.\nhttps://example.com/qr?token=example','whatsapp'),
    redacted:redactMailAgentCredentialMessage('mot de passe: EXAMPLE, nom: Alice'),
    historical:renderMailMessage({role:'user',text:'historical content [已隐藏]'}),
  }));
  assert.match(localizedMessages.qr,/Appareils connectés/);
  assert.match(localizedMessages.replaced,/demande plus récente/);
  assert.match(localizedMessages.failure,/L’autorisation a réussi/);
  assert.ok(localizedMessages.failure.endsWith('read tcp 127.0.0.1:18789: connection reset by peer'));
  assert.match(localizedMessages.status,/dernier état : connexion en cours/);
  assert.match(localizedMessages.login,/Appareils connectés/);
  assert.ok(localizedMessages.login.endsWith('https://example.com/qr?token=example'));
  assert.equal(localizedMessages.redacted,'mot de passe: [Masqué], nom: Alice');
  assert.match(localizedMessages.historical,/historical content \[已隐藏\]/,'historical user messages are not rewritten');
  for(const lang of ['zh','en']){
    const masked=await page.evaluate(lang=>{state.lang=lang;return redactMailAgentCredentialMessage('password: EXAMPLE');},lang);
    assert.equal(masked,'password: [已隐藏]','existing masking behavior remains unchanged in '+lang);
  }
  await page.evaluate(()=>{state.lang='fr';});
  const attachment=await page.evaluate(()=>renderMessageAttachments({attachments:[{name:'Save',mime:'application/pdf',size:12}],attachmentStatus:'已随消息提交'}));
  assert.match(attachment,/Pièces jointes envoyées avec le message/);assert.match(attachment,/>Save</);
  assert.doesNotMatch(attachment,/已随消息/);
  const composer=await page.evaluate(()=>{
    state.chatAttachmentsByAgent.mail_reader=[{name:'Save',status:'Uploaded to A100, ready to send'},{mime:'application/pdf'}];
    const html=renderMailAgentChatBody();
    state.chatAttachmentsByAgent.mail_reader=[];
    return html;
  });
  assert.match(composer,/<strong data-user-content>Save<\/strong>/);
  assert.match(composer,/Importé dans A100, prêt à envoyer/);
  assert.match(composer,/<strong data-user-content>Pièce jointe<\/strong>/);
  assert.doesNotMatch(composer,/Uploaded to A100|>attachment</);
  assert.match(await page.evaluate(()=>offlineUpgradeStatusText('升级包与当前应用所属厂家不一致，请选择同一厂家的升级包。当前程序和配置未更改。','UPGRADE_CUSTOMER_MISMATCH')),/fabricant/i);
  const known=await page.evaluate(async()=>{try{await apiFetch('/api/test-known')}catch(e){return {message:e.message,code:e.code,status:e.status};}});
  assert.match(known.message,/mise à niveau/);assert.equal(known.code,'UPGRADE_IN_PROGRESS');assert.equal(known.status,409);
  for(const [lang,want]of [['zh','本次来源或联网白名单格式无效'],['en','The allowed sources or domain allowlist are invalid.'],['fr','Les sources autorisées ou la liste des domaines autorisés sont invalides.']]){
    const result=await page.evaluate(async lang=>{state.lang=lang;try{await apiFetch('/api/test-source')}catch(e){return {message:e.message,code:e.code,status:e.status};}},lang);
    assert.deepEqual(result,{message:want,code:'INVALID_SOURCE_POLICY',status:400});
  }
  await page.evaluate(()=>{state.lang='fr';});
  const unknown=await page.evaluate(async()=>{try{await apiFetch('/api/test-unknown')}catch(e){return e.message;}});
  assert.equal((unknown.match(/Détails techniques/g)||[]).length,1);
  await page.evaluate(async()=>{try{await apiFetch('/api/test-unknown')}catch(e){toast('Erreur',e.message,'warning')}});
  assert.match(await page.locator('#toastRegion').innerText(),/Détails techniques/);
  assert.doesNotMatch(await page.locator('#toastRegion').innerText(),/private-value/);
  assert.equal(await page.locator('#toastRegion img').count(),0,'error details remain text');
  await page.evaluate(async()=>{await loadLongMemory(true);openLongMemory();});
  await page.waitForFunction(()=>!!document.getElementById('memoryCheckStatus'));
  let memoryText=await page.locator('#modal').innerText();assert.doesNotMatch(memoryText,/[\u3400-\u9fff]/);
  assert.match(memoryText,/mémoire/i);assert.match(memoryText,/souvenirs|mémoires/i);
  await page.evaluate(()=>{state.memoryEdit={path:'MEMORY.md',content:'Save\n客户的重要原文',revision:'existing'};renderMemoryEditor();});
  assert.equal(await page.locator('#memoryEditContent').inputValue(),'Save\n客户的重要原文');
  await page.locator('#memoryEditContent').fill('Texte utilisateur non modifié');
  await page.locator('[data-lang-select]').selectOption('en');await page.locator('[data-lang-select]').selectOption('fr');
  assert.equal(await page.locator('#memoryEditContent').inputValue(),'Texte utilisateur non modifié');
  await page.evaluate(()=>{closeModal();openWebSearchSettings();});await page.waitForFunction(()=>!!document.getElementById('webSearchProvider'));
  assert.doesNotMatch(await page.locator('#modal').innerText(),/[\u3400-\u9fff]/);
  assert.match(await page.locator('[data-action="save-web-search"]').innerText(),/Enregistrer/i);
  // Normal and fallback entries preserve routing/auth data and use the
  // language selected when the user clicked, even during a slow request.
  const entryChecks=await page.evaluate(async()=>{
    const originalFetch=apiFetch,originalOpen=window.open,originalStatus=loadOpenClawStatus;
    const rows=[];
    try{
      for(const language of ['en','zh','fr'])for(const fallback of [false,true]){
        state.lang=language;let navigated='',requested='';
        const popup={opener:null,location:{replace:url=>{navigated=url;}},close(){}};
        window.open=()=>popup;
        apiFetch=async url=>{
          requested=url;state.lang=language==='fr'?'zh':'fr';
          if(fallback)throw new Error('unavailable');
          return {browserUrl:'http://gateway.test/chat?session=agent%3Amain%3Amain&lang=old#token=test-token'};
        };
        loadOpenClawStatus=async()=>{state.openClawStatus={dashboardUrl:'http://gateway.test/?existing=1#token=test-token'};};
        await openOpenClawDashboard();rows.push({language,fallback,navigated,requested});
      }
    }finally{apiFetch=originalFetch;window.open=originalOpen;loadOpenClawStatus=originalStatus;state.lang='fr';}
    return rows;
  });
  for(const row of entryChecks){
    const url=new URL(row.navigated);
    assert.equal(url.searchParams.get('lang'),row.language);
    assert.equal(url.hash,'#token=test-token');
    assert.equal(row.requested,'/api/v1/openclaw/dashboard?lang='+row.language);
    if(row.fallback)assert.equal(url.searchParams.get('existing'),'1');
    else assert.equal(url.searchParams.get('session'),'agent:main:main');
  }
  // Inputs and unsupported credentials keep their original values; changing
  // display language must not save settings, change provider or call models.
  assert.ok(requests.filter(r=>r.path==='/api/test-known'||r.path==='/api/test-unknown').every(r=>r.lang==='fr'));
  assert.equal(requests.filter(r=>r.method==='POST'||r.method==='PUT'||r.method==='PATCH').length,0);
  for(const width of [1200,800,420]){
   await page.setViewportSize({width,height:900});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'page width '+width);
  }
  assert.deepEqual(pageErrors,[]);
 }finally{await browser.close();}
});
