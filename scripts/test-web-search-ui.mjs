async function revealSearchKey(page){await page.locator('#webSearchProvider').waitFor();const d=page.locator('[data-settings-detail="search-key"]');if(await d.count()&&!await d.evaluate(el=>el.open))await d.locator('summary').click();}
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {test} from 'node:test';
const require=createRequire(import.meta.url);
const {chromium}=require('../.deps/openclaw/linux-amd64/playwright-core');
const root=new URL('../a100-web/',import.meta.url);

test('search settings isolate secrets, confirm disable, preserve drafts and localize failures',async()=>{
 const browser=await chromium.launch({executablePath:process.env.A100_TEST_CHROME||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try {for(const lang of ['en','zh']) {
  const page=await browser.newPage();const errors=[],writes=[];let tests=0,failSave=false,testTransportFailure=false,testSuccess=false,duckChallenge=false;const events=[];
  let settings={enabled:true,mode:'pinned',provider:'minimax',region:'cn',revision:'one',configured:{minimax:true,gemini:false},available:{minimax:true,gemini:true,brave:true,'parallel-free':true,duckduckgo:true},test:{status:'success',provider:'minimax'}};
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(lang=>localStorage.setItem('a100-lang',lang),lang);
  await page.route('http://a100.test/**',async route=>{
   const req=route.request(),url=new URL(req.url()),p=url.pathname;
   if(p.startsWith('/api/')) {
    let data={};
    if(p==='/api/v1/openclaw/web-search') {
     if(req.method()==='PUT') {
      const body=req.postDataJSON();writes.push(body);events.push('save');
      if(failSave){await route.fulfill({status:409,json:{error:{code:'SEARCH_CONFIG_CONFLICT',message:'conflict'}}});return;}
      if(body.enabled)settings={...settings,enabled:body.enabled,mode:body.mode,provider:body.provider,region:body.region};
      else settings.enabled=false;
      settings.revision+='x';settings.test={status:'untested'};
      if(body.apiKey)settings.configured[body.provider]=true;
      if(body.useModelCredentials) {settings.configured[body.provider]=true;settings.initialModel={...settings.initialModel,eligible:false,reusable:false};}
     }
     data=settings;
    } else if(p==='/api/v1/openclaw/web-search/test') {
     tests++;events.push('test');assert.equal(req.postDataJSON().revision,settings.revision);assert.equal(await page.locator('[data-action="save-web-search"]').isDisabled(),true);assert.equal(await page.locator('#modalFooter [data-action="close-modal"]').isDisabled(),true);assert.equal(await page.locator('#webSearchCheckStatus [data-tone]').getAttribute('data-tone'),'info');await new Promise(r=>setTimeout(r,80));if(testTransportFailure){await route.fulfill({status:503,json:{error:{code:'SEARCH_TEST_TIMEOUT',message:'timeout'}}});return;}if(testSuccess){data={status:'success',provider:settings.provider};}else if(settings.mode==='native'){data={status:'configured',code:'SEARCH_NATIVE_CONFIGURED',provider:'openai'};}else data={status:'failed',code:duckChallenge&&settings.provider==='duckduckgo'?'SEARCH_DUCKDUCKGO_CHALLENGE':['parallel-free','duckduckgo'].includes(settings.provider)?'SEARCH_FREE_TEST_FAILED':'SEARCH_TEST_FAILED'};
    } else if(p==='/api/v1/openclaw/operation-state')data={gateway:{state:'ready',ready:true}};
    else if(p==='/api/v1/openclaw/status')data={available:true};
    else if(p==='/api/v1/settings/model')data={configured:true,configuredModels:[],catalogModels:[]};
    await route.fulfill({json:data});return;
   }
   const file=new URL(p==='/'?'index.html':p.slice(1),root);
   if(!fs.existsSync(file)){await route.fulfill({status:404,body:''});return;}
   await route.fulfill({body:fs.readFileSync(file),contentType:{'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png'}[path.extname(file.pathname)]||'application/octet-stream'});
  });
  await page.goto('http://a100.test/#settings');
  await page.waitForFunction(()=>!document.getElementById('appShell').hidden&&state.webSearch?.revision);
  const order=await page.locator('.setting-row strong').allTextContents();
  assert.ok(order.indexOf(lang==='en'?'Web search':'网页搜索')<order.indexOf('OpenClaw'));
  await page.locator('[data-action="open-web-search"]').click();
  await revealSearchKey(page);await page.locator('#webSearchKey').waitFor();
  assert.match(await page.locator('#modalBody').innerText(),lang==='en'?/Specific web pages can still be read when disabled/:/关闭后仍可读取指定网页/);
  assert.equal(await page.locator('#webSearchKey').inputValue(),'');
  assert.equal(await page.locator('#webSearchProvider option[value="duckduckgo"]').count(),0);
  assert.equal(await page.locator('#webSearchProvider option[value="__auto"]').count(),0);
  assert.equal(await page.locator('#webSearchMode').count(),0);assert.equal(await page.locator('#webSearchProvider').count(),1);
  assert.equal(await page.locator('#webSearchCheckStatus [data-tone]').getAttribute('data-tone'),'success');
  await page.setViewportSize({width:390,height:780});
  assert.equal(await page.locator('#modal').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
  assert.equal(await page.locator('.web-search-layout').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
  await page.setViewportSize({width:1280,height:900});
  await page.locator('#modalBackdrop').click({position:{x:2,y:2}});
  assert.equal(await page.evaluate(()=>state.modalContext?.kind),'web-search','outside click must retain search settings');
  assert.equal(await page.locator('#webSearchKey').isVisible(),true);
  assert.equal(await page.locator('#webSearchProvider option[value="brave"]').isDisabled(),false);
  await page.locator('[data-action="save-web-search"]').click();
  await page.waitForFunction(()=>!state.webSearchBusy);
  assert.equal(tests,1);assert.equal(writes.length,1);assert.deepEqual(events,['save','test']);
  assert.equal(await page.locator('[data-action="test-web-search"]').count(),0);
  assert.match(await page.locator('[data-action="save-web-search"]').innerText(),lang==='en'?/Save and test/:/保存并测试/);
  assert.match(await page.locator('#modalBody').innerText(),lang==='en'?/Settings saved/:/配置已保存/);
  assert.match(await page.locator('#modalBody').innerText(),lang==='en'?/API key, permissions, quota/:/API Key、权限、额度/);
  assert.equal(await page.locator('#webSearchCheckStatus [data-tone]').getAttribute('data-tone'),'error');
  await revealSearchKey(page);await page.locator('#webSearchKey').fill('private-unsaved-key');
  assert.equal(await page.locator('#webSearchCheckStatus [data-tone]').getAttribute('data-tone'),'info');
  assert.match(await page.locator('#webSearchCheckStatus').innerText(),lang==='en'?/Unsaved changes/:/尚未保存/);
  await page.locator('#webSearchRegion').selectOption('global');
  assert.equal(await page.locator('#webSearchKey').inputValue(),'private-unsaved-key');
  assert.equal(await page.locator('[data-action="save-web-search"]').isDisabled(),false);
  await page.locator('#webSearchEnabled').uncheck();
  await page.locator('[data-action="save-web-search"]').click();
  assert.equal(writes.length,1,'confirmation must not write');
  assert.equal(tests,1,'disable confirmation must not test');
  assert.match(await page.locator('#modalBody').innerText(),lang==='en'?/other online tools is unaffected/:/其他联网工具不受/);
  await page.locator('[data-action="cancel-disable-web-search"]').click();
  await page.locator('#webSearchEnabled').check();
  assert.equal(await page.locator('#webSearchKey').inputValue(),'private-unsaved-key');
  await page.locator('#webSearchEnabled').uncheck();
  await page.locator('[data-action="save-web-search"]').click();
  await page.locator('[data-action="confirm-disable-web-search"]').click();
  await page.waitForFunction(()=>!state.webSearchBusy);
  assert.equal(writes.length,2);assert.equal(writes[1].apiKey,'');assert.equal(writes[1].confirmDisable,true);assert.equal(tests,1,'disabled search must not test');
  assert.equal(await page.locator('#webSearchEnabled').isChecked(),false);
  await page.locator('#webSearchEnabled').check();
  await page.locator('#webSearchProvider').selectOption('gemini');
  assert.equal(await page.locator('#webSearchKey').inputValue(),'');
  await page.locator('#webSearchKey').fill('another-private-key');
  failSave=true;const testsBeforeFailedSave=tests;
  await page.locator('[data-action="save-web-search"]').click();
  await page.waitForFunction(()=>!state.webSearchBusy);
  assert.equal(await page.locator('#webSearchKey').inputValue(),'another-private-key');
  assert.equal(tests,testsBeforeFailedSave,'failed save must not test');
  assert.match(await page.locator('[role="alert"]').innerText(),lang==='en'?/Reload/:/重新读取/);
  await page.evaluate(()=>switchLanguage(state.lang==='en'?'zh':'en'));
  assert.equal(await page.locator('#webSearchKey').inputValue(),'another-private-key');
  if(lang==='zh')assert.doesNotMatch(await page.locator('#modal').innerText(),/[\u3400-\u9fff]/);
  await page.locator('[data-action="close-modal"]').first().click();
  assert.equal(await page.evaluate(()=>state.webSearchDraft),null);
  failSave=false;
  settings={enabled:false,mode:'auto',provider:'',region:'global',revision:'initial',configured:{},available:{brave:true,gemini:true,minimax:true,'parallel-free':true,duckduckgo:true},test:{status:'untested'},modelCredentials:{minimax:{reusable:true,provider:'minimax',region:'cn',revision:'model-one'},gemini:{reusable:true,provider:'google',region:'global',revision:'google-one'}}};
  await page.locator('[data-action="open-web-search"]').click();
  await page.waitForFunction(()=>state.webSearchDraft?.revision==='initial');
  await page.locator('#webSearchEnabled').check();
  assert.equal(await page.locator('#webSearchProvider').inputValue(),'');
  const unselectedWrites=writes.length;
  await page.locator('[data-action="save-web-search"]').click();
  assert.equal(writes.length,unselectedWrites,'a search service must be explicitly selected');
  assert.match(await page.locator('#webSearchCheckStatus').innerText(),await page.evaluate(()=>state.lang)==='en'?/Select a search service/:/请选择搜索服务/);
  await page.locator('#webSearchProvider').selectOption('minimax');
  assert.equal(await page.locator('#webSearchProvider').inputValue(),'minimax');
  await revealSearchKey(page);assert.equal(await page.locator('#webSearchReuseModel').isChecked(),true);
  assert.equal(await page.locator('#webSearchKey').count(),0);
  assert.equal(await page.locator('#webSearchRegion').inputValue(),'cn');
  await page.locator('#webSearchProvider').selectOption('brave');
  assert.equal(await page.locator('#webSearchReuseModel').count(),0);
  assert.equal(await page.locator('#webSearchKey').inputValue(),'');
  await page.locator('#webSearchProvider').selectOption('minimax');
  await page.locator('#webSearchReuseModel').check();
  await page.locator('[data-action="save-web-search"]').click();
  await page.waitForFunction(()=>!state.webSearchBusy);
  assert.equal(writes.at(-1).useModelCredentials,true);
  assert.equal(writes.at(-1).apiKey,'');
  assert.equal(writes.at(-1).modelRevision,'model-one');
  assert.equal(await page.locator('#webSearchReuseModel').isChecked(),false,'saved search credentials must be retained by default');
  await revealSearchKey(page);assert.equal(await page.locator('#webSearchKey').inputValue(),'');
  // Reuse is available after the first save, and each service gets its own
  // credential source without carrying an unsaved key to another provider.
  await page.locator('#webSearchReuseModel').check();
  assert.equal(await page.locator('#webSearchKey').count(),0);
  await page.locator('#webSearchCustomKey').check();
  await page.locator('#webSearchRegion').selectOption('global');
  await page.locator('#webSearchReuseModel').check();
  assert.equal(await page.locator('#webSearchRegion').inputValue(),'cn');
  await page.locator('#webSearchCustomKey').check();
  assert.equal(await page.locator('#webSearchRegion').inputValue(),'global','switching back to a manual key must restore its region');
  await page.locator('#webSearchKey').fill('private-replacement-search-key');
  await page.locator('[data-action="save-web-search"]').click();
  await page.waitForFunction(()=>!state.webSearchBusy);
  assert.equal(writes.at(-1).useModelCredentials,false);
  assert.equal(writes.at(-1).apiKey,'private-replacement-search-key');
  await page.locator('#webSearchProvider').selectOption('gemini');
  await revealSearchKey(page);
  assert.equal(await page.locator('#webSearchReuseModel').isChecked(),true);
  await page.locator('[data-action="save-web-search"]').click();
  await page.waitForFunction(()=>!state.webSearchBusy);
  assert.equal(writes.at(-1).modelRevision,'google-one');
  assert.equal(writes.at(-1).provider,'gemini');
  assert.equal(writes.at(-1).useModelCredentials,true);
  assert.equal(writes.at(-1).apiKey,'');
  await page.locator('#webSearchProvider').selectOption('minimax');
  await revealSearchKey(page);
  for(const provider of ['parallel-free']) {
   await page.locator('#webSearchKey').fill('must-not-leak-to-free-provider');
   await page.locator('#webSearchProvider').selectOption(provider);
   assert.equal(await page.locator('#webSearchKey').count(),0);
   assert.equal(await page.locator('#webSearchReuseModel').count(),0);
   const activeLang=await page.evaluate(()=>state.lang);
   assert.match(await page.locator('#modalBody').innerText(),activeLang==='en'?/no key required/:/无需密钥/);
   await page.locator('[data-action="save-web-search"]').click();
   await page.waitForFunction(()=>!state.webSearchBusy);
   assert.equal(writes.at(-1).provider,provider);
   assert.equal(writes.at(-1).apiKey,'');
   assert.equal(writes.at(-1).useModelCredentials,false);
   assert.equal(await page.locator('#webSearchKey').count(),0);
   assert.match(await page.locator('#modalBody').innerText(),activeLang==='en'?/Free search is temporarily unavailable/:/免费搜索暂不可用/);
   await page.locator('[data-action="save-web-search"]').click();
   await page.waitForFunction(()=>!state.webSearchBusy);
   assert.match(await page.locator('#modalBody').innerText(),activeLang==='en'?/Free search is temporarily unavailable/:/免费搜索暂不可用/);
   if(activeLang==='en')assert.doesNotMatch(await page.locator('#modal').innerText(),/[\u3400-\u9fff]/);
   await page.locator('#webSearchProvider').selectOption('minimax');
   await revealSearchKey(page);assert.equal(await page.locator('#webSearchKey').inputValue(),'');
  }
  // A previously saved hidden provider must not silently change on open.
  settings={...settings,provider:'duckduckgo',mode:'pinned',test:{status:'failed',code:'SEARCH_DUCKDUCKGO_CHALLENGE'}};
  await page.evaluate(()=>reloadWebSearchDraft());
  const hiddenProvider=page.locator('#webSearchProvider option[value="duckduckgo"]');
  assert.equal(await hiddenProvider.evaluate(el=>el.hidden&&el.disabled),true);
  assert.equal(await page.locator('#webSearchProvider').inputValue(),'duckduckgo');
  const hiddenWrites=writes.length,hiddenTests=tests;
  for(const displayLang of ['en','zh']) {
   await page.evaluate(lang=>switchLanguage(lang),displayLang);
   assert.equal(await page.locator('#webSearchProvider option[value="duckduckgo"]').evaluate(el=>el.hidden&&el.disabled),true);
   assert.equal(await page.locator('#webSearchProvider').inputValue(),'duckduckgo');
  }
  assert.equal(writes.length,hiddenWrites);assert.equal(tests,hiddenTests);
  await page.locator('#webSearchProvider').selectOption('parallel-free');
  assert.equal(await page.locator('#webSearchProvider option[value="duckduckgo"]').count(),0);
  const currentLang=await page.evaluate(()=>state.lang);
  settings.available.openai=true;
  settings.native={model:'openai/gpt-5.5',authMode:'api_key',compatible:true};
  await page.evaluate(()=>reloadWebSearchDraft());
  assert.equal(await page.locator('#webSearchProvider option[value="__native"]').evaluate(el=>el.disabled),false);
  await page.locator('#webSearchProvider').selectOption('__native');
  assert.match(await page.locator('#modalBody').innerText(),currentLang==='en'?/Current default model: gpt-5.5/:/当前默认模型：gpt-5.5/);
  assert.equal(await page.locator('#webSearchKey').count(),0);
  await page.locator('[data-settings-detail="search-native"] > summary').click();assert.match(await page.locator('#modalBody').innerText(),/API Key/);
  await page.locator('[data-action="save-web-search"]').click();
  await page.waitForFunction(()=>!state.webSearchBusy);
  assert.equal(writes.at(-1).mode,'native');assert.equal(writes.at(-1).provider,'openai');assert.equal(writes.at(-1).apiKey,'');
  assert.match(await page.locator('[data-action="save-web-search"]').innerText(),currentLang==='en'?/Save and check/:/保存并检查/);
  await page.locator('[data-action="save-web-search"]').click();
  await page.waitForFunction(()=>!state.webSearchBusy);
  assert.match(await page.locator('#modalBody').innerText(),currentLang==='en'?/not yet verified/:/尚未验证/);
  assert.equal(await page.locator('#webSearchCheckStatus [data-tone]').getAttribute('data-tone'),'warning');
  settings.native={model:'openai/gpt-5.5',authMode:'oauth',compatible:true};
  await page.evaluate(()=>reloadWebSearchDraft());
  await page.locator('[data-settings-detail="search-native"] > summary').click();assert.match(await page.locator('#modalBody').innerText(),/ChatGPT\/Codex/);
  const beforeWrites=writes.length,beforeTests=tests;
  // Stored native search remains visible after a model switch, but cannot be
  // newly selected. Opening/re-rendering does not change stored configuration.
  for(const model of ['minimax/MiniMax-M2.7','deepseek/deepseek-chat','']) {
   settings.native={model,authMode:'unconfigured',compatible:false,code:'SEARCH_NATIVE_MODEL_REQUIRED'};
   for(const displayLang of ['zh','en']) {
    await page.evaluate(lang=>switchLanguage(lang),displayLang);
    await page.evaluate(()=>reloadWebSearchDraft());
    assert.equal(await page.locator('#webSearchProvider').inputValue(),'__native');
    const nativeOption=page.locator('#webSearchProvider option[value="__native"]');
    assert.equal(await nativeOption.evaluate(el=>el.disabled),true,JSON.stringify(await page.evaluate(()=>({native:state.webSearch.native,draft:state.webSearchDraft,html:document.querySelector('#webSearchProvider').outerHTML}))));
    assert.match(await nativeOption.innerText(),displayLang==='en'?/Requires an OpenAI default model/:/需 OpenAI 默认模型/);
    const body=await page.locator('#modalBody').innerText();
    assert.match(body,displayLang==='en'?/Current default model:/:/当前默认模型：/);
    if(model)assert.ok(body.includes(model.split('/').slice(1).join('/')));
    assert.doesNotMatch(body,/Not confirmed|尚未确认|Uses the current OpenAI model|使用当前 OpenAI 模型/);
    assert.equal(await page.locator('[data-settings-detail="search-native"]').count(),0);
    assert.doesNotMatch(body,/Configuration check passed|配置检查通过/);
    await page.locator('[data-action="save-web-search"]').click();
    assert.equal(writes.length,beforeWrites);assert.equal(tests,beforeTests);
    const status=await page.locator('#webSearchCheckStatus').innerText();
    assert.match(status,displayLang==='en'?(model?/current default model is/:/No default model is configured/):(model?/当前默认模型为/:/尚未配置默认模型/));
    if(displayLang==='en')assert.doesNotMatch(body,/[\u3400-\u9fff]/);
   }
  }
  settings.native={model:'openai/gpt-5.5',authMode:'unconfigured',compatible:false,code:'SEARCH_NATIVE_ROUTE_UNSUPPORTED'};
  await page.evaluate(()=>reloadWebSearchDraft());
  assert.equal(await page.locator('#webSearchProvider option[value="__native"]').evaluate(el=>el.disabled),true);
  assert.match(await page.locator('#webSearchCheckStatus').innerText(),/endpoint or protocol does not support/);
  assert.equal(await page.locator('[data-settings-detail="search-native"]').count(),0);
  await page.evaluate(lang=>switchLanguage(lang),currentLang);
  await page.locator('#webSearchProvider').selectOption('parallel-free');
  await page.locator('[data-action="save-web-search"]').click();
  await page.waitForFunction(()=>!state.webSearchBusy);
  assert.equal(writes.at(-1).provider,'parallel-free');
  testTransportFailure=true;
  const callsBeforeRetry=writes.length;
  await page.locator('[data-action="save-web-search"]').click();
  await page.waitForFunction(()=>!state.webSearchBusy);
  assert.equal(writes.length,callsBeforeRetry+1);
  assert.equal(await page.locator('#webSearchProvider').inputValue(),'parallel-free');
  assert.match(await page.locator('[role="alert"]').innerText(),currentLang==='en'?/Settings saved/:/配置已保存/);
  testTransportFailure=false;testSuccess=true;
  await page.locator('[data-action="save-web-search"]').click();
  await page.waitForFunction(()=>!state.webSearchBusy);
  assert.match(await page.locator('#modalBody').innerText(),currentLang==='en'?/Test passed/:/测试通过/);
  assert.equal(await page.locator('#webSearchCheckStatus [data-tone]').getAttribute('data-tone'),'success');
  if(process.env.A100_SEARCH_LAYOUT_SCREENSHOTS) {
   await page.evaluate(()=>document.getElementById('toastRegion')?.replaceChildren());
   await page.screenshot({path:`/tmp/a100-search-layout-${currentLang}.png`});
   await page.setViewportSize({width:390,height:780});
   assert.equal(await page.locator('#modal').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
   await page.screenshot({path:`/tmp/a100-search-layout-${currentLang}-mobile.png`});
  }
  assert.deepEqual(errors,[]);await page.close();
 }} finally {await browser.close();}
});
