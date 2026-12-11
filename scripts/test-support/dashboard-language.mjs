import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';

const require=createRequire(import.meta.url);
const {chromium}=require('../../.deps/openclaw/linux-amd64/playwright-core');

// Serve the actual patched Control UI without a Gateway or model calls.
export async function verifyDashboardLanguage(uiRoot){
 const browser=await chromium.launch({executablePath:process.env.A100_TEST_CHROME||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const context=await browser.newContext({locale:'en-US'}),page=await context.newPage();
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route('http://dashboard.test/**',async route=>{
   const pathname=new URL(route.request().url()).pathname;
   const file=path.join(uiRoot,/^\/(?:chat|index\.html)?$/.test(pathname)?'index.html':pathname.slice(1));
   await route.fulfill(fs.existsSync(file)?{body:fs.readFileSync(file),contentType:{'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json'}[path.extname(file)]||'application/octet-stream'}:{status:404,body:''});
  });
  const version=/\?a100-ui=([a-f0-9]+)/.exec(fs.readFileSync(path.join(uiRoot,'index.html'),'utf8'))?.[1];
  assert.ok(version,'entry script has a content version');
  const runtime='/assets/'+fs.readdirSync(path.join(uiRoot,'assets')).find(name=>/^string-coerce-.*\.js$/.test(name))+'?a100-ui='+version;
  const ready=async locale=>{
   await page.waitForFunction(async({runtime,locale})=>{
    const host=document.querySelector('openclaw-app');
    return host?.settings?.locale===locale&&(await import(runtime)).a.getLocale()===locale;
   },{runtime,locale});
   assert.equal(await page.evaluate(()=>document.querySelector('openclaw-app').sessionKey),'agent:main:language-test');
  };
  for(const previous of ['en','zh-CN','fr']){
   for(const [language,locale]of [['en','en'],['zh','zh-CN'],['fr','fr']]){
    await page.goto('http://dashboard.test/chat?session=agent%3Amain%3Alanguage-test');
    await page.waitForFunction(()=>document.querySelector('openclaw-app')?.settings);
    await page.evaluate(async({previous,runtime})=>{
     const host=document.querySelector('openclaw-app');
     host.applySettings({...host.settings,locale:previous,chatShowThinking:false});
     await (await import(runtime)).a.setLocale(previous);
    },{previous,runtime});
    await page.goto('http://dashboard.test/chat?session=agent%3Amain%3Alanguage-test&lang='+language);
    await ready(locale);
    assert.equal(await page.evaluate(()=>document.querySelector('openclaw-app').settings.chatShowThinking),false);
    await page.reload();await ready(locale);
   }
  }
  // Changing language inside OpenClaw works; a bare URL keeps that preference.
  await page.evaluate(async runtime=>{
   const host=document.querySelector('openclaw-app');
   host.applySettings({...host.settings,locale:'en'});
   await (await import(runtime)).a.setLocale('en');
  },runtime);
  await ready('en');
  await page.goto('http://dashboard.test/chat?session=agent%3Amain%3Alanguage-test');await ready('en');
  await page.goto('http://dashboard.test/chat?session=agent%3Amain%3Alanguage-test&lang=fr');await ready('fr');
  assert.deepEqual(errors,[]);
  // Hold the previous language import until the requested one has rendered.
  // A transient pass before that old import completes is not sufficient.
  for(const [previous,target,wanted]of [['zh-CN','en','en'],['zh-CN','fr','fr'],['fr','zh','zh-CN'],['fr','en','en']]){
   const delayedContext=await browser.newContext({locale:'en-US',serviceWorkers:'block'});
   const delayed=await delayedContext.newPage();
   await delayed.addInitScript(previous=>{
    localStorage.setItem('openclaw.i18n.locale',previous);
    localStorage.setItem('openclaw.control.settings.v1',JSON.stringify({locale:previous}));
   },previous);
   let release,started;const gate=new Promise(resolve=>{release=resolve;}),waiting=new Promise(resolve=>{started=resolve;});
   await delayed.route('http://dashboard.test/**',async route=>{
    const pathname=new URL(route.request().url()).pathname;
    if(pathname.includes('/'+previous+'-')){started();await gate;}
    const file=path.join(uiRoot,/^\/(?:chat|index\.html)?$/.test(pathname)?'index.html':pathname.slice(1));
    await route.fulfill(fs.existsSync(file)?{body:fs.readFileSync(file),contentType:path.extname(file)==='.js'?'text/javascript':'text/html'}:{status:404,body:''});
   });
   try{
    await delayed.goto('http://dashboard.test/chat?session=agent%3Amain%3Alanguage-test&lang='+target,{waitUntil:'domcontentloaded'});
    await waiting;
    await delayed.waitForFunction(async({runtime,wanted})=>(await import(runtime)).a.getLocale()===wanted,{runtime,wanted});
    release();
    // Import resolves after the held module completes; its old setLocale
    // continuation must also have had an opportunity to run.
    await delayed.evaluate(async({previous,runtime})=>{
     const manager=(await import(runtime)).a;
     while(!manager.translations[previous])await new Promise(resolve=>setTimeout(resolve,10));
    },{previous,runtime});
    const actual=await delayed.evaluate(async runtime=>({active:(await import(runtime)).a.getLocale(),saved:localStorage.getItem('openclaw.i18n.locale'),settings:document.querySelector('openclaw-app').settings.locale}),runtime);
    assert.deepEqual(actual,{active:wanted,saved:wanted,settings:wanted},previous+' → '+target);
   }finally{release();await delayedContext.close();}
  }
  // Exercise the real cache-first Service Worker with stale same-name assets.
  const server=createServer((req,res)=>{
   const pathname=new URL(req.url,'http://localhost').pathname;
   if(pathname==='/seed'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>Cache seed</title>');return;}
   const file=path.join(uiRoot,/^\/(?:chat|index\.html)?$/.test(pathname)?'index.html':pathname.slice(1));
   if(!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return;}
   res.setHeader('Content-Type',{'.html':'text/html','.js':'text/javascript','.css':'text/css'}[path.extname(file)]||'application/octet-stream');
   res.end(fs.readFileSync(file));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const cachedContext=await browser.newContext(),cached=await cachedContext.newPage();
  const origin='http://127.0.0.1:'+server.address().port;
  try{
   await cached.goto(origin+'/seed');
   await cached.evaluate(async names=>{
    await navigator.serviceWorker.register('/sw.js');await navigator.serviceWorker.ready;
    if(!navigator.serviceWorker.controller)await new Promise(resolve=>navigator.serviceWorker.addEventListener('controllerchange',resolve,{once:true}));
    const cache=await caches.open('openclaw-control-test-old');
    for(const name of names)await cache.put('/assets/'+name,new Response('throw new Error("STALE_ASSET_USED");',{headers:{'Content-Type':'text/javascript'}}));
   },fs.readdirSync(path.join(uiRoot,'assets')).filter(name=>name.endsWith('.js')));
   const cachedErrors=[];cached.on('pageerror',error=>cachedErrors.push(error.message));
   await cached.goto(origin+'/chat?session=agent%3Amain%3Alanguage-test&lang=fr');
   await cached.waitForFunction(async runtime=>(await import(runtime)).a.getLocale()==='fr',runtime);
   assert.equal(await cached.evaluate(()=>document.querySelector('openclaw-app').settings.locale),'fr');
   assert.deepEqual(cachedErrors,[]);
  }finally{await cachedContext.close();await new Promise(resolve=>server.close(resolve));}
 }finally{await browser.close();}
}
