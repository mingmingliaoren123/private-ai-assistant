import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {test} from 'node:test';
const require=createRequire(import.meta.url),{chromium}=require('../.deps/openclaw/linux-amd64/playwright-core');
const root=new URL('../a100-web/',import.meta.url);
test('memory sections, status tones, unsaved edits and responsive bilingual layout',async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage({viewport:{width:1100,height:850}}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('http://memory.test/**',async route=>{
   const u=new URL(route.request().url());
   if(u.pathname.startsWith('/api/')){
    const data=u.pathname==='/api/v1/openclaw/operation-state'?{gateway:{state:'ready',ready:true}}:u.pathname==='/api/v1/settings/model'?{configured:true,configuredModels:[],catalogModels:[]}:{};
    await route.fulfill({json:data});return;
   }
   const file=new URL(u.pathname==='/'?'index.html':u.pathname.slice(1),root);
   await route.fulfill(fs.existsSync(file)?{body:fs.readFileSync(file),contentType:{'.html':'text/html','.js':'text/javascript','.css':'text/css'}[path.extname(file.pathname)]||'application/octet-stream'}:{status:404,body:''});
  });
  await page.goto('http://memory.test/');await page.waitForFunction(()=>typeof renderLongMemoryModal==='function');
  for(const lang of ['zh','en']){
   await page.evaluate(lang=>{state.lang=lang;state.longMemory={enabled:true,configured:true,provider:'none',model:'',baseUrl:'',status:'ready',revision:'r1',agents:['main','mail_reader'],overrides:[],available:{openai:true,gemini:true},credentials:[],job:{phase:'completed',completedAt:'2026-12-02T15:30:12+08:00'}};resetMemoryDraft(state.longMemory);renderLongMemoryModal();},lang);
   assert.equal(await page.locator('.long-memory-section').count(),2);
   assert.equal(await page.locator('#modalFooter button').count(),1);
   assert.equal(await page.locator('#memorySettingsContent [data-action="memory-save"]').count(),1);
   assert.deepEqual(await page.locator('.long-memory-section h3').allTextContents(),lang==='zh'?['记忆设置','我的记忆']:['Memory settings','My memories']);
   assert.equal(await page.locator('#memoryCheckStatus .long-memory-status').getAttribute('data-tone'),'success');
   assert.equal(await page.locator('.long-memory-status time').count(),1);
   assert.equal(await page.locator('.long-memory-scope').count(),0);
   assert.match(await page.locator('[data-memory-content-review]').innerText(),lang==='zh'?/请在下方添加或检查记忆内容/:/Add or review your memories below/);
   await page.evaluate(()=>void openMemoryFiles());
  await page.waitForFunction(()=>!state.longMemoryBusy);
   await page.waitForFunction(()=>state.modalContext?.kind==='long-memory'&&!state.longMemoryBusy);
   assert.match(await page.locator('#modalBody').innerText(),lang==='zh'?/尚未保存记忆/:/No saved memories yet/);

   for(const [status,tone] of [['awaiting_activation','warning'],['failed','error'],['testing','info'],['disabled','neutral']]){
    await page.evaluate(status=>{state.longMemory.status=status;state.longMemory.job={phase:status==='testing'?'testing':'completed',code:'MEMORY_AUTH'};renderLongMemoryModal();},status);
    assert.equal(await page.locator('#memoryCheckStatus .long-memory-status').getAttribute('data-tone'),tone);
    assert.equal(await page.locator('[data-action="memory-save"]').isDisabled(),status==='testing');
    assert.equal(await page.locator('[data-memory-content-review]').count(),0);
   }
   await page.evaluate(()=>{state.longMemory.status='ready';state.longMemory.job={phase:'completed'};state.longMemory.overrides=['custom_agent'];renderLongMemoryModal();});
   if(!await page.locator('[data-settings-detail="memory-advanced"]').evaluate(el=>el.open))await page.locator('[data-settings-detail="memory-advanced"] > summary').click();assert.equal(await page.locator('.long-memory-agent').textContent(),'custom_agent');
   await page.locator('#memoryProvider').selectOption('openai');
   await page.locator('#memoryKey').fill('unsaved-fixture');
   assert.match(await page.locator('#memoryCheckStatus').textContent(),lang==='zh'?/当前修改尚未检测/:/Current changes have not been checked/);
   assert.equal(await page.locator('[data-memory-content-review]').count(),0);
   await page.locator('#memoryModel').fill('custom-embedding');
   assert.equal(await page.locator('#memoryKey').inputValue(),'unsaved-fixture');
   await page.locator('#memoryProvider').selectOption('none');
   await page.setViewportSize({width:390,height:780});
   assert.equal(await page.locator('.modal').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
   assert.equal(await page.locator('.long-memory-layout').first().evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
   if(lang==='en')assert.doesNotMatch(await page.locator('.modal').textContent(),/[\u3400-\u9fff]/);
   await page.setViewportSize({width:1100,height:850});
  }
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});
test('long-term memory: bilingual setup, drafts, asynchronous failure, disable, editor and backdrop',async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{for(const lang of ['en','zh']){
  const page=await browser.newPage();const errors=[],writes=[];let polls=0,job=false,memoryExists=true,readFailure=false,fileWrites=[];
  let settings={enabled:true,configured:false,provider:'',model:'',baseUrl:'',hasKey:false,revision:'first',status:'unconfigured',available:{openai:true,gemini:true,none:true},credentials:['openai'],agents:['main'],overrides:[]};
  page.on('pageerror',e=>errors.push(e.message));await page.addInitScript(lang=>localStorage.setItem('a100-lang',lang),lang);
  await page.route('http://memory.test/**',async route=>{
   const req=route.request(),u=new URL(req.url());if(u.pathname.startsWith('/api/')){
    let data={};
    if(u.pathname==='/api/v1/openclaw/long-memory'){
     if(req.method()==='PUT'){const body=req.postDataJSON();assert.deepEqual(Object.keys(body).sort(),["enabled","provider","model","baseUrl","apiKey","credentialProvider","revision","confirmDisable","rebuild","requestId"].sort());writes.push(body);job=true;polls=0;data={id:'job',phase:'testing'};}
     else {if(job&&++polls>1){job=false;settings={...settings,status:'failed',job:{id:'job',phase:'failed',code:'MEMORY_AUTH'}};}data=job?{...settings,status:'testing',job:{id:'job',phase:'testing'}}:settings;}
    }else if(u.pathname==='/api/v1/openclaw/long-memory/files'){
     if(req.method()==='GET'){if(readFailure&&u.searchParams.has('path')){await route.fulfill({status:500,json:{error:{code:'MEMORY_PERMISSION',message:'fixture'}}});return;}data=u.searchParams.has('path')?[{agentId:'main',path:'MEMORY.md',content:memoryExists?'User prefers brief replies.':'',revision:memoryExists?'v1':'missing'}]:[{files:memoryExists?[{path:'MEMORY.md',bytes:20}]:[]}];}
     else {assert.deepEqual(Object.keys(req.postDataJSON()).sort(),["agent","path","content","revision"].sort());fileWrites.push(req.postDataJSON());data=[{saved:true}];}
    }else if(u.pathname==='/api/v1/openclaw/web-search')data={enabled:false,mode:'auto',available:{},initialModel:{}};
    else if(u.pathname==='/api/v1/openclaw/operation-state')data={gateway:{state:'ready',ready:true}};
    else if(u.pathname==='/api/v1/openclaw/status')data={available:true};
    else if(u.pathname==='/api/v1/settings/model')data={configured:true,configuredModels:[],catalogModels:[]};
    await route.fulfill({json:data});return;
   }
   const file=new URL(u.pathname==='/'?'index.html':u.pathname.slice(1),root);if(!fs.existsSync(file)){await route.fulfill({status:404,body:''});return;}await route.fulfill({body:fs.readFileSync(file),contentType:{'.html':'text/html','.js':'text/javascript','.css':'text/css'}[path.extname(file.pathname)]||'application/octet-stream'});
  });
  await page.goto('http://memory.test/#settings');await page.waitForFunction(()=>state.longMemory?.revision);
  await page.locator('[data-action="open-long-memory"]').click();await page.locator('#memoryProvider').waitFor();
  assert.equal(await page.locator('#memoryCredential').inputValue(),'openai');assert.equal(await page.locator('#memoryKey').count(),0);
  await page.locator('#modalBackdrop').click({position:{x:2,y:2}});assert.equal(await page.locator('#memoryProvider').isVisible(),true);
  await page.locator('#memoryCredential').selectOption('');await page.locator('#memoryKey').fill('unsaved-secret');
  await page.evaluate(()=>switchLanguage(state.lang==='en'?'zh':'en'));assert.equal(await page.locator('#memoryKey').inputValue(),'unsaved-secret');
  await page.locator('[data-action="memory-save"]').click();await page.waitForFunction(()=>state.longMemory?.job?.phase==='testing');assert.equal(await page.locator('[data-action="memory-save"]').isDisabled(),true);
  await page.locator('#modalFooter [data-action="close-modal"]').click();await page.locator('[data-action="open-long-memory"]').click();
  await page.waitForFunction(()=>state.longMemory?.job?.phase==='failed');assert.equal(await page.locator('[data-action="memory-save"]').isDisabled(),false);
  assert.equal(writes.length,1);assert.equal(writes[0].apiKey,'unsaved-secret');
  await page.locator('#memoryEnabled').uncheck();await page.locator('[data-action="memory-save"]').click();assert.equal(writes.length,1);
  await page.locator('[data-action="memory-cancel-disable"]').click();await page.locator('#memoryEnabled').check();
  await page.locator('#memoryProvider').selectOption('openai');await page.locator('#memoryCredential').selectOption('');await page.locator('#memoryKey').fill('tab-draft');await page.locator('[data-action="memory-open-files"]').click();assert.equal(await page.locator('#memoryFileAgent').count(),0);assert.equal(await page.locator('#memoryKey').inputValue(),'tab-draft');await page.locator('[data-action="memory-open-files"]').click();await page.locator('[data-action="memory-edit-file"]').click();await page.locator('#memoryEditContent').waitFor();assert.equal(await page.locator('#memoryEditPath').inputValue(),'MEMORY.md');assert.equal(await page.locator('#memoryEditPath').isDisabled(),true);
  assert.equal(await page.locator('#memoryEditContent').inputValue(),'User prefers brief replies.');await page.locator('#memoryEditContent').fill('Changed preference.');let asked=false;page.once('dialog',async d=>{asked=true;await d.dismiss();});await page.locator('[data-action="memory-open-files"]').click();assert.equal(asked,true);assert.equal(await page.locator('#memoryEditContent').inputValue(),'Changed preference.');await page.locator('[data-action="memory-write-file"]').click();await page.locator('[data-action="memory-edit-file"]').waitFor();
  assert.equal(await page.locator('#memoryKey').inputValue(),'tab-draft');assert.equal(fileWrites.at(-1).path,'MEMORY.md');assert.equal(fileWrites.at(-1).revision,'v1');
  await page.locator('[data-action="memory-new-custom-file"]').click();assert.equal(await page.locator('#memoryEditPath').isEnabled(),true);assert.equal(await page.locator('#memoryEditPath').inputValue(),'memory/my-notes.md');await page.locator('[data-action="memory-open-files"]').click();
  memoryExists=false;await page.locator('[data-action="memory-open-files"]').click();await page.locator('[data-action="memory-new-file"]').click();await page.locator('#memoryEditContent').waitFor();assert.equal(await page.locator('#memoryEditPath').inputValue(),'MEMORY.md');assert.equal(await page.locator('#memoryEditPath').isEnabled(),true);assert.equal(await page.locator('#memoryEditContent').inputValue(),'');
  await page.locator('#memoryEditContent').fill('New memory');await page.locator('[data-action="memory-write-file"]').click();await page.locator('[data-action="memory-new-file"]').waitFor();assert.equal(fileWrites.at(-1).revision,'missing');assert.equal(await page.locator('#memoryKey').inputValue(),'tab-draft');assert.equal(fileWrites.at(-1).path,'MEMORY.md');
  readFailure=true;await page.locator('[data-action="memory-new-file"]').click();await page.waitForFunction(()=>!state.longMemoryBusy);assert.equal(await page.locator('#memoryEditContent').count(),0);assert.equal(fileWrites.length,2);
  assert.deepEqual(errors,[]);await page.close();
 }}finally{await browser.close();}
});

test('memory review: recovery controls, retained edits, read-only rows and live error translations',async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('http://memory-review.test/**',async route=>{
   const u=new URL(route.request().url());
   if(u.pathname.startsWith('/api/')){await route.fulfill({json:{}});return;}
   const file=new URL(u.pathname==='/'?'index.html':u.pathname.slice(1),root);
   await route.fulfill(fs.existsSync(file)?{body:fs.readFileSync(file),contentType:{'.html':'text/html','.js':'text/javascript','.css':'text/css'}[path.extname(file.pathname)]||'application/octet-stream'}:{status:404,body:''});
  });
  await page.goto('http://memory-review.test/');await page.waitForFunction(()=>typeof renderLongMemoryModal==='function');
  for(const lang of ['zh','en']){
   await page.evaluate(lang=>{state.lang=lang;state.longMemory={configured:true,enabled:true,status:'ready',currentStatus:'ready',provider:'none',model:'',baseUrl:'',revision:'r',available:{openai:true,gemini:true},agents:['main'],job:{phase:'failed',code:'MEMORY_AUTH'}};resetMemoryDraft(state.longMemory);renderLongMemoryModal();},lang);
   assert.match(await page.locator('#memoryCheckStatus').textContent(),lang==='en'?/Memory retrieval check passed/:/检索检测通过/);
   assert.match(await page.locator('#memoryCheckStatus').textContent(),lang==='en'?/last operation did not complete/:/最近一次操作未完成/);
   await page.locator('#memoryProvider').selectOption('openai');await page.locator('#memoryKey').fill('fixture-only');
   if(!await page.locator('[data-settings-detail="memory-advanced"]').evaluate(el=>el.open))await page.locator('[data-settings-detail="memory-advanced"] > summary').click();await page.locator('[data-action="memory-rebuild"]').click();
   assert.match(await page.locator('#memoryCheckStatus').textContent(),lang==='en'?/Save and check the changed settings/:/请先保存并检测/);
   assert.equal(await page.locator('#memoryKey').inputValue(),'fixture-only');
   await page.evaluate(()=>{state.memorySubmission={requestId:'0123456789abcdef',payload:{}};state.longMemory.submissionState='not_received';state.longMemoryDraft.error='MEMORY_STATUS_PENDING';renderLongMemoryModal();});
   assert.equal(await page.locator('[data-action="memory-save"]').isDisabled(),true);
   assert.equal(await page.locator('[data-action="memory-check-status"]').isEnabled(),true);
   assert.equal(await page.locator('[data-action="memory-retry-submit"]').isEnabled(),true);
   await page.evaluate(()=>{state.memorySubmission=null;state.memoryFiles={agent:'main',ids:['main'],truncated:true,files:[{path:'MEMORY.md'},{path:'memory/large.md',readOnly:true,code:'MEMORY_FILE_TOO_LARGE'}]};renderMemoryFiles();});
   assert.equal(await page.locator('[data-path="MEMORY.md"]').isEnabled(),true);
   assert.equal(await page.locator('[data-path="memory/large.md"]').isDisabled(),true);
   assert.match(await page.locator('#modalBody').textContent(),/500/);
   if(lang==='en')assert.doesNotMatch(await page.locator('#modalBody').textContent(),/[\u3400-\u9fff]/);
  }
  await page.evaluate(()=>{state.lang='zh';state.memoryEdit={path:'MEMORY.md',revision:'1',content:'retained',error:'MEMORY_PERMISSION'};renderMemoryEditor();switchLanguage('en');});
  assert.equal(await page.locator('#memoryEditContent').inputValue(),'retained');
  assert.doesNotMatch(await page.locator('#modalBody').textContent(),/[\u3400-\u9fff]/);
  const examples=page.locator('[data-settings-detail="memory-examples"]');
  assert.equal(await examples.evaluate(el=>el.open),false);
  await examples.locator('summary').click();
  assert.match(await examples.innerText(),/do not eat cilantro/);
  assert.match(await examples.innerText(),/Work background/);
  assert.match(await examples.innerText(),/Business conventions/);
  assert.match(await examples.innerText(),/Ongoing projects/);
  assert.match(await examples.innerText(),/not automatically saved/);
  await page.evaluate(()=>switchLanguage('zh'));
  assert.equal(await examples.evaluate(el=>el.open),true);
  assert.match(await examples.innerText(),/我喜欢清淡口味，不吃香菜/);
  assert.match(await examples.innerText(),/当前问题中的明确要求优先/);
  assert.equal(await page.locator('#memoryEditContent').inputValue(),'retained');
  assert.equal(await page.locator('#memoryEditPath').inputValue(),'MEMORY.md');
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});

test('memory overview: stable loading, retry, draft retention and safe plain-text editing in both languages',async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{for(const lang of ['zh','en']){
  const page=await browser.newPage({viewport:{width:1100,height:850}}),errors=[];
  let pending=null,requests=0;
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('http://memory-loading.test/**',async route=>{
   const u=new URL(route.request().url());
   if(u.pathname==='/api/v1/openclaw/long-memory/files'){requests++;pending=route;return;}
   if(u.pathname.startsWith('/api/')){await route.fulfill({json:{}});return;}
   const file=new URL(u.pathname==='/'?'index.html':u.pathname.slice(1),root);
   await route.fulfill(fs.existsSync(file)?{body:fs.readFileSync(file),contentType:{'.html':'text/html','.js':'text/javascript','.css':'text/css'}[path.extname(file.pathname)]||'application/octet-stream'}:{status:404,body:''});
  });
  const take=async()=>{await page.waitForFunction(()=>state.longMemoryBusy);for(let i=0;!pending&&i<200;i++)await new Promise(r=>setTimeout(r,10));assert.ok(pending);const r=pending;pending=null;return r;};
  await page.goto('http://memory-loading.test/');await page.waitForFunction(()=>typeof renderLongMemoryModal==='function');
  await page.evaluate(lang=>{state.lang=lang;state.longMemory={enabled:true,configured:true,provider:'openai',model:'text-embedding-3-small',baseUrl:'https://api.openai.com/v1',status:'ready',revision:'fixture',agents:['main','mail_reader'],available:{openai:true},job:{phase:'completed'}};resetMemoryDraft(state.longMemory);renderLongMemoryModal();},lang);
  await page.locator('#memoryKey').fill('retained-draft');
  const frame=()=>page.locator('#modal').evaluate(el=>{const r=el.getBoundingClientRect();return {top:r.top,height:r.height};});
  const initialFrame=await frame();
  await page.evaluate(()=>{window.originalSettings=document.getElementById('memoryKey');window.originalOverview=document.getElementById('memoryOverview');});
  await page.locator('#memoryFilesRefresh').click();
  let route=await take();
  assert.equal(await page.locator('#memoryFilesRefresh').getAttribute('aria-busy'),'true');
  assert.equal(await page.locator('#memoryFilesRefresh .lucide-loader-circle').count(),1);
  assert.equal(await page.locator('#memoryFilesRefresh .lucide-loader-circle').evaluate(el=>getComputedStyle(el).animationName),'loader-spin');
  assert.equal(await page.locator('#memoryFilesRefresh').innerText(),lang==='zh'?'刷新':'Refresh');
  assert.equal(await page.locator('#memoryFilesRefresh').isDisabled(),true);
  assert.deepEqual(await frame(),initialFrame);
  await page.locator('#memoryFilesStatus .long-memory-status').waitFor();
  assert.match(await page.locator('#memoryFilesStatus').innerText(),lang==='zh'?/正在读取记忆列表/:/Loading memories/);
  assert.doesNotMatch(await page.locator('#memoryFilesContent').innerText(),/尚未保存记忆|No saved memories yet/);
  assert.equal(await page.locator('#memoryFileAgent').isDisabled(),true);
  assert.equal(await page.locator('#memoryKey').isDisabled(),true);
  assert.equal(await page.locator('#modalFooter [data-action="close-modal"]').isDisabled(),true);
  await page.evaluate(()=>{void openMemoryFiles();void editMemoryFile('MEMORY.md');});
  assert.equal(requests,1);
  await route.fulfill({status:500,json:{error:{code:'MEMORY_PERMISSION',message:'fixture'}}});
  await page.waitForFunction(()=>!state.longMemoryBusy);
  assert.equal(await page.locator('#memoryFilesRefresh').getAttribute('aria-busy'),'false');
  assert.equal(await page.locator('#memoryFilesRefresh .lucide-refresh-cw').count(),1);
  assert.equal(await page.locator('#memoryFilesRefresh').isEnabled(),true);
  assert.deepEqual(await frame(),initialFrame);
  assert.equal(await page.evaluate(()=>window.originalOverview===document.getElementById('memoryOverview')&&window.originalSettings===document.getElementById('memoryKey')),true);
  assert.equal(await page.locator('#memoryKey').isEnabled(),true);
  assert.equal(await page.locator('#memoryFilesStatus .long-memory-status').getAttribute('data-tone'),'error');
  await page.evaluate(()=>switchLanguage(state.lang==='en'?'zh':'en'));
  await page.evaluate(()=>switchLanguage(state.lang==='en'?'zh':'en'));
  if(lang==='en')assert.doesNotMatch(await page.locator('#modalBody').innerText(),/[\u3400-\u9fff]/);
  assert.equal(await page.locator('#memoryKey').inputValue(),'retained-draft');
  await page.locator('[data-action="memory-open-files"]').click();
  route=await take();await route.fulfill({json:[{files:[{path:'MEMORY.md'}]}]});
  await page.waitForFunction(()=>!state.longMemoryBusy);
  assert.equal(await page.locator('#memoryFilesRefresh').getAttribute('aria-busy'),'false');
  assert.equal(await page.locator('#memoryFilesRefresh .lucide-refresh-cw').count(),1);
  await page.evaluate(()=>{window.memoryStableList=document.querySelector('.memory-file-list');window.originalOverview=document.getElementById('memoryOverview');document.getElementById('modalBody').scrollTop=100;window.originalScroll=document.getElementById('modalBody').scrollTop;});
  await page.evaluate(()=>void openMemoryFiles());route=await take();
  assert.equal(await page.locator('#memoryFilesStatus .long-memory-status').count(),0);
  assert.equal(await page.locator('[data-action="memory-edit-file"]').count(),1);
  assert.equal(await page.evaluate(()=>window.memoryStableList===document.querySelector('.memory-file-list')),true);
  await route.fulfill({json:[{files:[{path:'MEMORY.md'}]}]});await page.waitForFunction(()=>!state.longMemoryBusy);
  assert.equal(await page.evaluate(()=>window.originalScroll===document.getElementById('modalBody').scrollTop),true);
  await page.evaluate(()=>void editMemoryFile('MEMORY.md'));route=await take();
  await page.locator('#memoryFilesStatus .long-memory-status').waitFor();
  assert.match(await page.locator('#memoryFilesStatus').innerText(),lang==='zh'?/正在读取记忆内容/:/Loading memory content/);
  assert.equal(await page.locator('[data-action="memory-edit-file"]').isDisabled(),true);
  const content='# Preference\n<script>window.memoryInjected=true</script>\n我不吃香菜';
  await route.fulfill({json:[{agentId:'main',path:'MEMORY.md',revision:'fixture',content}]});
  await page.locator('#memoryEditContent').waitFor();
  assert.deepEqual(await frame(),initialFrame);
  assert.equal(await page.locator('#memoryEditContent').inputValue(),content);
  assert.equal(await page.evaluate(()=>window.memoryInjected),undefined);
  await page.locator('[data-action="memory-open-files"]').click();route=await take();
  await route.fulfill({json:[{files:[{path:'MEMORY.md'}]}]});await page.waitForFunction(()=>!state.longMemoryBusy);
  assert.equal(await page.locator('#memoryKey').inputValue(),'retained-draft');
  assert.equal(await page.evaluate(()=>window.originalOverview===document.getElementById('memoryOverview')&&window.originalScroll===document.getElementById('modalBody').scrollTop),true);
  // A background index job locks file actions, but the dialog remains closable.
  await page.evaluate(()=>{state.longMemory.job={phase:'building'};renderLongMemoryModal();void editMemoryFile('MEMORY.md');});
  assert.equal(requests,5);
  assert.equal(await page.locator('[data-action="memory-edit-file"]').isDisabled(),true);
  assert.equal(await page.locator('#modalFooter [data-action="close-modal"]').isEnabled(),true);
  // Disabling retrieval must not remove or disable file management.
  await page.evaluate(()=>{state.longMemory.job={phase:'completed'};state.longMemory.enabled=false;state.longMemoryDraft.enabled=false;renderLongMemoryModal();});
  assert.equal(await page.locator('#memoryProvider').isDisabled(),true);
  assert.equal(await page.locator('[data-action="memory-edit-file"]').isEnabled(),true);
  await page.locator('#memoryFileAgent').selectOption('mail_reader');route=await take();
  assert.equal(await page.locator('[data-action="memory-edit-file"]').count(),0);
  await route.fulfill({json:[{files:[]}]});await page.waitForFunction(()=>!state.longMemoryBusy);
  assert.match(await page.locator('#memoryFilesContent').innerText(),lang==='zh'?/尚未保存记忆/:/No saved memories yet/);
  await page.setViewportSize({width:390,height:600});
  assert.equal(await page.locator('#modal').evaluate(el=>{const r=el.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight+1&&el.scrollWidth<=el.clientWidth+1;}),true);
  assert.equal(await page.locator('#modalBody').evaluate(el=>el.scrollHeight>el.clientHeight&&getComputedStyle(el).overflowY==='auto'),true);
  await page.evaluate(()=>openModal({title:'Unrelated',body:'Fixture',context:{kind:'fixture'}}));
  assert.equal(await page.locator('.memory-dialog-content').count(),0);
  assert.ok((await frame()).height<initialFrame.height);
  assert.equal(requests,6);assert.deepEqual(errors,[]);await page.close();
 }}finally{await browser.close();}
});

test('memory resource failures show bilingual triggering values once without exposing unrelated data', async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('http://memory-resource.test/**',async route=>{
   const u=new URL(route.request().url());
   if(u.pathname.startsWith('/api/')){await route.fulfill({json:{}});return;}
   const file=new URL(u.pathname==='/'?'index.html':u.pathname.slice(1),root);
   await route.fulfill(fs.existsSync(file)?{body:fs.readFileSync(file),contentType:{'.html':'text/html','.js':'text/javascript','.css':'text/css'}[path.extname(file.pathname)]||'application/octet-stream'}:{status:404,body:''});
  });
  await page.goto('http://memory-resource.test/');
  await page.waitForFunction(()=>typeof memoryFailureText==='function');
  const cases=[
   {limits:[{kind:'memory_percent',value:86,threshold:85}],zh:/运行内存使用率 86%（限制阈值 ≥85%）/,en:/Memory usage: 86% \(limit: ≥85%\)/},
   {limits:[{kind:'available_memory',value:276.5,threshold:300}],zh:/可用运行内存 276.5 MiB（限制阈值 <300 MiB）/,en:/Available memory: 276.5 MiB \(limit: <300 MiB\)/},
   {limits:[{kind:'disk_percent',value:91,threshold:85}],zh:/数据分区使用率 91%（限制阈值 ≥85%）/,en:/Data partition usage: 91% \(limit: ≥85%\)/},
   {limits:[{kind:'memory_percent',value:92,threshold:90},{kind:'available_memory',value:200,threshold:400},{kind:'disk_percent',value:98,threshold:95}],zh:/92%.*90%.*200 MiB.*400 MiB.*98%.*95%/,en:/92%.*90%.*200 MiB.*400 MiB.*98%.*95%/},
   {limits:undefined,zh:/设备内存或磁盘空间不足/,en:/Device memory or disk space is low/},
  ];
  for(const item of cases){
   await page.evaluate(limits=>{
    state.lang='zh';state.longMemory={configured:true,enabled:true,status:'failed',currentStatus:'needs_check',provider:'none',revision:'r',available:{none:true},agents:['main'],job:{phase:'failed',code:'MEMORY_RESOURCE_LIMIT',resourceLimits:limits}};
    resetMemoryDraft(state.longMemory);renderLongMemoryModal();
   },item.limits);
   for(const lang of ['zh','en']){
    if(lang==='en')await page.evaluate(()=>switchLanguage('en'));
    const message=await page.locator('#memoryCheckStatus').innerText();
    assert.match(message,item[lang]);
    assert.equal((message.match(lang==='zh'?/原始记忆(?:文件)?保留/g:/Source memor(?:y files are preserved|ies remain)/g)||[]).length,1,message);
    assert.doesNotMatch(message,/MEMORY_RESOURCE_LIMIT|resourceLimits/);
    if(lang==='en')assert.doesNotMatch(message,/[\u3400-\u9fff]/);
   }
  }
  const summaries=await page.evaluate(()=>['MEMORY_AUTH','MEMORY_TIMEOUT','MEMORY_INTERRUPTED','MEMORY_OPERATION_FAILED'].map(code=>memoryStatusText({status:'failed',job:{code}})));
  for(const summary of summaries)assert.equal((summary.match(/(?:Source|Existing) memor(?:y files are preserved|ies remain)/g)||[]).length,1,summary);
  await page.evaluate(()=>{state.longMemory.status='ready';state.longMemory.currentStatus='ready';state.longMemory.job={phase:'failed',code:'MEMORY_RESOURCE_LIMIT',resourceLimits:[{kind:'disk_percent',value:91,threshold:85}]};renderLongMemoryModal();});
  assert.match(await page.locator('#memoryCheckStatus').innerText(),/Memory retrieval check passed.*last operation did not complete.*Data partition usage: 91%/s);
  assert.equal(await page.evaluate(()=>memoryResourceDetails([{kind:'disk_percent',value:10,threshold:85},{kind:'unknown',value:99,threshold:85},{kind:'available_memory',value:null,threshold:300}])),'');
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});

test('memory file guidance explains both file types, stays folded by default and preserves file actions',async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage(),errors=[],reads=[],writes=[];
  const notes='memory/project-<draft>.md';
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('http://memory-guidance.test/**',async route=>{
   const req=route.request(),u=new URL(req.url());
   if(u.pathname==='/api/v1/openclaw/long-memory/files'){
    if(req.method()!=='GET'){writes.push(req.postDataJSON());await route.fulfill({json:[{saved:true}]});return;}
    const path=u.searchParams.get('path');reads.push(path);
    await route.fulfill({json:path?[{agentId:'main',path,content:'Original note',revision:'original-version'}]:[{files:[{path:'MEMORY.md'},{path:notes},{path:'memory/readonly.md',readOnly:true,code:'MEMORY_PATH'}]}]});return;
   }
   if(u.pathname.startsWith('/api/')){await route.fulfill({json:{}});return;}
   const file=new URL(u.pathname==='/'?'index.html':u.pathname.slice(1),root);
   await route.fulfill(fs.existsSync(file)?{body:fs.readFileSync(file),contentType:{'.html':'text/html','.js':'text/javascript','.css':'text/css'}[path.extname(file.pathname)]||'application/octet-stream'}:{status:404,body:''});
  });
  await page.goto('http://memory-guidance.test/');await page.waitForFunction(()=>typeof renderMemoryFiles==='function');
  await page.evaluate(()=>{
   state.lang='zh';state.longMemory={enabled:true,configured:true,provider:'none',status:'ready',currentStatus:'ready',revision:'r',agents:['main'],available:{none:true},job:{phase:'completed'}};
   state.memoryView={};resetMemoryDraft(state.longMemory);renderLongMemoryModal();
  });
  await page.evaluate(()=>void openMemoryFiles());
  await page.waitForFunction(()=>!state.longMemoryBusy);
  const help=page.locator('[data-settings-detail="memory-file-help"]');
  assert.equal(await help.evaluate(el=>el.open),false);
  for(const lang of ['zh','en']){
   if(lang==='en')await page.evaluate(()=>switchLanguage('en'));
   assert.match(await page.locator('#memoryFilesSummary').innerText(),lang==='zh'?/长期偏好.*主要记忆.*分类笔记/:/lasting preferences.*Main memory.*topic notes/);
   const main=page.locator('.memory-file-row').filter({has:page.locator('[data-path="MEMORY.md"]')});
   const note=page.locator('.memory-file-row').filter({has:page.locator('[data-path="'+notes+'"]')});
   assert.equal(await main.locator('.memory-file-path').innerText(),'MEMORY.md');
   assert.equal(await note.locator('.memory-file-path').innerText(),notes);
   assert.equal(await note.locator('draft').count(),0);
   assert.match(await main.innerText(),lang==='zh'?/主要记忆.*个人偏好、工作背景和常用约定/s:/Main memory.*Preferences, background and recurring conventions/s);
   assert.match(await note.innerText(),lang==='zh'?/分类笔记.*按主题保存项目资料和记录/s:/Topic note.*Project details and records organized by topic/s);
   if(!await help.evaluate(el=>el.open))await help.locator('summary').click();
   assert.match(await help.innerText(),lang==='zh'?/MEMORY.md.*美元.*毫米.*memory\/德国展会.md.*不保证每次回答都会引用/s:/MEMORY.md.*memory\/germany-trade-show.md.*does not guarantee.*every reply/s);
   await page.evaluate(()=>{window.guidanceNode=document.querySelector('[data-settings-detail="memory-file-help"]');renderMemoryFiles();});
   assert.equal(await page.evaluate(()=>window.guidanceNode===document.querySelector('[data-settings-detail="memory-file-help"]')),true);
   assert.equal(await help.evaluate(el=>el.open),true);
   if(lang==='en')assert.doesNotMatch(await page.locator('#modalBody').innerText(),/[\u3400-\u9fff]/);
   await page.setViewportSize({width:390,height:600});
   assert.equal(await page.locator('.modal').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
   assert.equal(await page.locator('#memoryFilesContent').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
   await page.setViewportSize({width:1100,height:850});
  }
  assert.equal(writes.length,0,'viewing guidance must never write a note or setting');
  assert.equal(await page.locator('[data-path="memory/readonly.md"]').isDisabled(),true);
  await page.locator('[data-path="'+notes+'"]').click();
  await page.locator('#memoryEditContent').waitFor();
  assert.equal(reads.at(-1),notes);
  assert.equal(await page.locator('#memoryEditPath').inputValue(),notes);
  assert.equal(await page.locator('#memoryEditContent').inputValue(),'Original note');
  await page.locator('#memoryEditContent').fill('Updated note');
  await page.locator('[data-action="memory-write-file"]').click();
  await page.waitForFunction(()=>state.modalContext?.kind==='long-memory'&&!state.longMemoryBusy);
  assert.deepEqual(writes,[{agent:'main',path:notes,content:'Updated note',revision:'original-version'}]);
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});
