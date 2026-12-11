import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {test} from 'node:test';
const require=createRequire(import.meta.url);
const i18n=require('./openclaw-runtime/a100-i18n.cjs');
const {createTaskManager,parseCommand}=require('./openclaw-runtime/channel-task-manager.cjs');
const {createTaskConfigAdapter}=require('./openclaw-runtime/channel-task-config.cjs');
const {createResourceNotices}=require('./openclaw-runtime/arm-resource-notices.cjs');
const ts=require('../.deps/openclaw/linux-amd64/typescript/lib/typescript.js');
const fr=require('./openclaw-runtime/locales/fr.json');
const errors=require('./openclaw-runtime/locales/errors.json');
const policy=require('../config/arm-resource-notices.json');
const wait=()=>new Promise(r=>setTimeout(r,20));

test('all bilingual page strings have French entries and interpolation slots are preserved',()=>{
 const stable=new Set(['A100 Web','SMTP','IMAP']);
 const value=n=>!n?undefined:ts.isStringLiteral(n)||ts.isNoSubstitutionTemplateLiteral(n)?n.text:ts.isTemplateExpression(n)?n.head.text+n.templateSpans.map((s,i)=>'{'+i+'}'+s.literal.text).join(''):undefined;
 for(const file of ['app.js','long-memory.js','web-search.js']){
  const ast=ts.createSourceFile(file,fs.readFileSync(new URL('../a100-web/assets/'+file,import.meta.url),'utf8'),ts.ScriptTarget.Latest,true);
  function check(n){if(!n)return;if(ts.isConditionalExpression(n)){check(n.whenTrue);check(n.whenFalse);return;}const en=value(n);if(en&&/[A-Za-z]/.test(en)&&!stable.has(en))assert.ok(Object.hasOwn(fr,en),file+': '+en);}
  function walk(n){if(ts.isCallExpression(n)&&n.expression.getText(ast)==='text')check(n.arguments[1]);ts.forEachChild(n,walk);}walk(ast);
 }
 for(const [en,target]of Object.entries(fr)){
  const slots=v=>[...new Set(v.match(/\{\d+\}/g)??[])].sort();
  assert.deepEqual(slots(target),slots(en),en);
 }
 for(const [code,en]of Object.entries(errors)){assert.ok(fr[en],code);assert.equal(i18n.error(code,en,'fr'),fr[en]);}
 assert.equal(i18n.translate('当前用户名已更新为 Alice。','fr'),'Le nom d’utilisateur actuel a été remplacé par Alice.');
 assert.equal(i18n.format('Attachments ({0})',[2],'fr'),'Pièces jointes (2)');
 for(const locale of ['en','zh'])assert.equal(i18n.translate('Save',locale),'Save');
});

test('fixed labels, mailbox provider descriptions and channel catalog cannot silently fall back to English',()=>{
 const protocolOrBrand=new Set(['AI Assistant','OpenClaw','TLS','STARTTLS','STARTTLS (587)','TLS / SSL (465)','openai','anthropic','DuckDuckGo']);
 for(const file of ['app.js','long-memory.js','web-search.js']){
  const source=fs.readFileSync(new URL('../a100-web/assets/'+file,import.meta.url),'utf8');
  const ast=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true);
  const check=value=>{value=value.trim();if(/[A-Za-z]{3}/.test(value)&&!protocolOrBrand.has(value))assert.ok(Object.hasOwn(fr,value),file+': '+value);};
  function walk(n){
   if(ts.isStringLiteralLike(n)||ts.isTemplateHead(n)||ts.isTemplateMiddle(n)||ts.isTemplateTail(n)){
    if(n.text.includes('<'))for(const match of n.text.matchAll(/>([^<>${}]+)</g))check(match[1]);
    if(n.parent&&ts.isPropertyAssignment(n.parent)&&['label','title','eyebrow','placeholder'].includes(n.parent.name?.text)&&!/^mail[A-Z]/.test(n.text))check(n.text);
   }
   ts.forEachChild(n,walk);
  }
  walk(ast);
 }
 const mail=fs.readFileSync(new URL('../a100-web/mail_agent.go',import.meta.url),'utf8').split('var mailProviderPresets = []mailProviderPreset{')[1].split('\n}')[0];
 const mailboxBrands=new Set(['Tencent Exmail','ChinaEmail','Gmail / Google Workspace','Outlook / Microsoft 365','Exchange','Yahoo Mail','iCloud Mail','Zoho Mail','Fastmail','Proton Mail Bridge']);
 for(const match of mail.matchAll(/NameEN: "([^"]+)"/g))if(!mailboxBrands.has(match[1]))assert.ok(fr[match[1]],match[1]);
 const channels=fs.readFileSync(new URL('../openclaw-orchestrator/orchestrator/channel_catalog.go',import.meta.url),'utf8');
 for(const match of channels.matchAll(/Description: "([^"]+)"/g))assert.ok(fr[match[1]],match[1]);
});

test('French errors preserve safe diagnostic details without credentials and user content is not implicitly translated',()=>{
 const message=i18n.error('NEW_VENDOR_ERROR','unknown <failure> api_key=private-value https://user:pass@example.com/api?key=private-value Authorization: Bearer abcdefghijk','fr');
 assert.match(message,/Détails techniques/);assert.doesNotMatch(message,/private-value|user:pass|abcdefghijk/);
 assert.match(message,/unknown <failure>/);
 assert.equal(i18n.translate('mon projet MEMORY.md','fr'),'mon projet MEMORY.md');
 assert.equal(i18n.error('UNKNOWN',fr['The mail account is disabled.'],'fr'),fr['The mail account is disabled.']);
 const precise=i18n.translate('The device code expires at 12:30.','fr');assert.equal(i18n.error('UNKNOWN',precise,'fr'),precise);
 assert.match(i18n.error('', 'timeout', 'fr'),/délai/);
 for(const raw of ['timeout','quota exceeded','unauthorized','permission denied','ECONNRESET','unknown failure','long diagnostic '.repeat(100)]){
  const formatted=i18n.error('',raw,'fr');
  assert.equal(i18n.error('',formatted,'fr'),formatted,'error localization is idempotent: '+raw);
  assert.equal((formatted.match(/Détails techniques/g)||[]).length,1);
 }
 assert.equal(i18n.error('INVALID_SOURCE_POLICY','本次来源或联网白名单格式无效','fr'),'Les sources autorisées ou la liste des domaines autorisés sont invalides.');
 assert.equal(i18n.detect('hi','fr'),'fr');assert.equal(i18n.detect('What is the time?',undefined,'fr'),'en');assert.equal(i18n.detect('Analyze Müller résumé'), 'en');assert.equal(i18n.detect('你好',undefined,'fr'),'zh');
});

test('channel system statuses and compound diagnostics translate only their fixed explanation',()=>{
 const src=fs.readFileSync(new URL('../a100-web/assets/app.js',import.meta.url),'utf8');
 const ast=ts.createSourceFile('app.js',src,ts.ScriptTarget.Latest,true);
 let checked=0;
 function walk(n){
  if(ts.isVariableDeclaration(n)&&n.name.getText(ast)==='chineseMappings'&&n.pos>src.indexOf('function channelLocalizedMessageBase')){
   for(const row of n.initializer.elements){const [en,zh]=row.elements;
    if(!en.text.includes('WhatsApp')&&!en.text.includes('QR'))continue;
    if(en.text==='WhatsApp account is already linked as '||en.text.startsWith('; use rebind'))continue;
    assert.notEqual(i18n.channelMessage(en.text,'fr'),en.text,en.text);
    assert.notEqual(i18n.channelMessage(zh.text,'fr'),zh.text,zh.text);checked++;
    for(const lang of ['zh','en'])assert.equal(i18n.channelMessage(en.text,lang),en.text);
   }
  }
  ts.forEachChild(n,walk);
 }
 walk(ast);assert.ok(checked>=40);
 const detail=' read tcp 127.0.0.1:18789: connection reset by peer';
 for(const prefix of ['授权成功，但写入 OpenClaw 配置或启动通道账号失败:','Authorization succeeded, but writing the OpenClaw configuration or starting the channel account failed:','微信插件正在初始化:','飞书二维码生成失败:']){
  const result=i18n.channelMessage(prefix+detail,'fr');assert.notEqual(result,prefix+detail);assert.ok(result.endsWith(detail));
 }
 assert.match(i18n.channelMessage('网关已启动，但通道账号尚未就绪（最后状态：connecting）','fr'),/dernier état : connexion en cours/);
 const account='customer-A';assert.match(i18n.channelMessage('WhatsApp account is already linked as '+account+'; use rebind existing account instead of adding it again','fr'),/customer-A/);
 assert.equal(i18n.channelMessage('Unknown plugin: Save: important data','fr'),'Unknown plugin: Save: important data');
});

test('only known native failures translate, keeping commands, technical details and untouched languages',()=>{
 const generic='⚠️ Something went wrong while processing your request. Please try again, or use /new to start a fresh session.';
 assert.match(i18n.nativeFailure(generic,'fr'),/Une erreur/);
 assert.match(i18n.nativeFailure(generic,'fr'),/\/new/);
 const compaction='⚠️ Auto-compaction could not recover this turn. I kept this conversation mapped to the current session. Please try again, use /compact, or use /new to start a fresh session.\n\nTo prevent this, increase your compaction buffer by setting `agents.defaults.compaction.reserveTokensFloor` to 35000 or higher in your config.';
 const result=i18n.nativeFailure(compaction,'fr');
 assert.match(result,/compression automatique/);assert.match(result,/\/compact/);assert.match(result,/\/new/);
 assert.match(result,/`agents.defaults.compaction.reserveTokensFloor`.*35000/);assert.doesNotMatch(result,/To prevent this/);
 const technical='session file changed while embedded prompt lock was released: /opt/test/session.jsonl';
 const error='⚠️ Agent failed before reply: '+technical+'.\nLogs: openclaw logs --follow';
 assert.ok(i18n.nativeFailure(error,'fr').includes(technical));assert.match(i18n.nativeFailure(error,'fr'),/Journaux : openclaw logs --follow/);
 for(const input of [generic,compaction,error])for(const locale of ['en','zh'])assert.equal(i18n.nativeFailure(input,locale),input);
 assert.equal(i18n.nativeFailure('An answer quoting: '+generic,'fr'),'An answer quoting: '+generic);
 assert.equal(i18n.nativeFailure('NO_REPLY','fr'),'NO_REPLY');
 assert.equal(i18n.nativeFailure('unknown provider diagnostic','fr'),'unknown provider diagnostic');
 const preflight='⚠️ Context is too large and auto-compaction could not recover this turn. Reason: request too large (413). Try again, use /compact, or use /new to start a fresh session.';
 assert.match(i18n.nativeFailure(preflight,'fr'),/Motif : request too large \(413\)/);
 assert.match(i18n.nativeFailure(preflight,'fr'),/\/compact/);
});

for(const kind of ['session','account','agent','model','override'])test('queued task revalidation reason is French: '+kind,async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'a100-fr-revalidate-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const notes=[];let release;const held=new Promise(r=>release=r);t.after(()=>release());
 const manager=createTaskManager({file:path.join(dir,'tasks.json'),log(){}});t.after(()=>manager.shutdown());
 const cfg={channels:{feishu:{enabled:true,accounts:{default:{enabled:true}}}},agents:{list:[{id:'main'}]},models:{providers:{minimax:{models:[{id:'M4'}]}}}};
 const row={cfg,entry:{sessionId:'original'},canonicalKey:'test',storePath:'test'};
 const adapter=createTaskConfigAdapter({loadSession:()=>row,resolveModel:()=>({provider:'minimax',model:'M4'})});
 manager.configure({...adapter,notify:async p=>{notes.push(p.content);return true;}});
 const ctx=n=>({Provider:'feishu',SessionKey:'agent:main:test',AccountId:'default',SenderId:'alice',From:'alice',To:'alice',CommandAuthorized:true,RawBody:'bonjour '+n,MessageSid:String(n),A100TaskLanguage:'fr'});
 const running=manager.run(ctx(1),cfg,()=>held);await wait();
 let calls=0;const queued=manager.run(ctx(2),cfg,()=>{calls++;return {counts:{final:1}};}).catch(()=>{});await wait();
 if(kind==='session')row.entry.sessionId='changed';
 if(kind==='account')cfg.channels.feishu.accounts.default.enabled=false;
 if(kind==='agent')cfg.agents.list=[];
 if(kind==='model')cfg.models.providers.minimax.models=[];
 if(kind==='override')row.entry.modelOverride='other';
 release({counts:{final:1}});await Promise.all([running,queued]);await wait();
 assert.equal(calls,0,'invalid queued work must never execute');
 const notice=notes.find(message=>message.includes('inachevée'));
 assert.ok(notice,notes.join('\n'));
 assert.doesNotMatch(notice,/The original|The session model|Resubmit/);
 assert.match(notice,/réinitialisée|désactivé|supprimé|changé/);
});

test('French task and resource commands use exact boundaries and existing action names',()=>{
 const samples={ 'Voir les tâches':{action:'list'},'Historique des tâches 2':{action:'history',page:2},'Arrêter la tâche en cours':{action:'stop'},'Reprendre toutes les tâches en attente':{action:'resumeAll'},'Voir la tâche 1':{action:'detail',number:1},'Reprendre la tâche 2':{action:'resume',number:2},'Continuer la tâche 2':{action:'continueHelp',number:2},'Annuler la tâche 1':{action:'cancel',number:1},'Prioriser la tâche 3':{action:'priority',number:3},'Supprimer l’enregistrement de la tâche 1':{action:'delete',number:1},'Compléter la tâche en cours : Garder Ce Texte':{action:'supplement',text:'Garder Ce Texte'}};
 for(const [text,result]of Object.entries(samples))assert.deepEqual(parseCommand(text),result,text);
 for(const text of ['« Voir les tâches »','> Voir les tâches','Expliquez « Arrêter la tâche en cours »','Voir les tâches\nPuis envoyer un e-mail','Annuler la tâche 0','Annuler la tâche 1 et envoyer','`Continuer`']){assert.equal(parseCommand(text),null,text);assert.equal(i18n.resourceAction(text),undefined,text);}
 for(const [key,action]of [['Continuer','CONTINUE'],['Libérer des ressources d’abord','DEFER'],['Vérifier à nouveau','RECHECK']])assert.equal(i18n.resourceAction(key),action);
});

for(const channel of ['feishu','openclaw-weixin','whatsapp','telegram','wecom','webchat'])test(channel+': French queue controls stay responsive, title unchanged and locale isolated',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'a100-fr-task-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const notes=[];const manager=createTaskManager({file:path.join(dir,'tasks.json'),log(){}});manager.configure({notify:async p=>notes.push(p.content)});t.after(()=>manager.shutdown());
 let id=0,release;const blocked=new Promise(r=>release=r);t.after(()=>release());
 const ctx=(text,other={})=>({Provider:channel,SessionKey:'agent:main:fr',AccountId:'default',SenderId:'alice',From:'alice',To:'alice',CommandAuthorized:true,RawBody:text,MessageSid:String(++id),...channel==='webchat'?{A100WebTask:true,A100WebAgent:'main',A100TaskNotify:text=>notes.push(text)}:{},...other});
 const original='bonjour : examiner MEMORY.md';
 const running=manager.run(ctx(original),{},async()=>blocked);await wait();
 let calls=0;const queued=manager.run(ctx('puis vérifier le rapport'),{},async()=>{calls++;});await wait();
 await manager.run(ctx('Voir les tâches'),{},()=>assert.fail('control reached model'));
 assert.ok(notes.some(v=>v.includes(original)));assert.ok(notes.some(v=>/En attente|tâche/i.test(v)));
 assert.equal(calls,0);
 const frCount=notes.length;
 await manager.run(ctx('tasks',{SenderId:'bob',From:'bob'}),{},()=>assert.fail('control reached model'));
 assert.ok(notes.slice(frCount).some(v=>/No pending tasks/.test(v)),'other sender retains English');
 const ledger=JSON.parse(fs.readFileSync(path.join(dir,'tasks.json')));assert.ok(ledger.tasks.every(row=>row.route.A100TaskLanguage==='fr'));
 release();await Promise.all([running,queued]);assert.equal(calls,1);
});

test('French resource prompts match the Control UI, retain hard limits and accept copied choices',async()=>{
 let disk=95,calls=0;
 const resource=createResourceNotices({arch:'arm64',policyPath:'/policy',log(){},readFile:p=>p==='/policy'?JSON.stringify(policy):'MemTotal: 4096000 kB\nMemAvailable: 500000 kB\n',statfs:()=>({blocks:10000,bfree:(100-disk)*100,bavail:(100-disk)*100})});
 const ctx=text=>({Provider:'webchat',SessionKey:'agent:main:fr',SenderId:'alice',A100TaskLanguage:'fr',RawBody:text});
 const work=()=>{calls++;return {text:'done'};};
 const reply=await resource.runReply({ctx:ctx('bonjour')},work);
 const metadata=JSON.parse(Buffer.from(/\[A100_RESOURCE:([^\]]+)\]/.exec(reply.text)[1],'base64url'));
 assert.equal(metadata.lang,'fr');assert.equal(metadata.kind,'blocked');assert.match(reply.text,/95%/);assert.doesNotMatch(reply.text,/available memory|Memory usage|Continue:/);
 await resource.runReply({ctx:ctx('Continuer')},work);assert.equal(calls,0);
 const sandbox={URL,atob,Uint8Array,TextDecoder,location:{href:'http://localhost/chat?lang=fr'},document:{readyState:'loading',addEventListener(){},querySelector(){return null;}}};vm.createContext(sandbox);
 vm.runInContext(fs.readFileSync(new URL('../a100-web/assets/a100-i18n.js',import.meta.url),'utf8'),sandbox);
 vm.runInContext(fs.readFileSync(new URL('./openclaw-runtime/resource-choice-ui.js',import.meta.url),'utf8'),sandbox);
 const visible=sandbox.A100ResourceUI.describe(metadata);
 assert.equal(visible,reply.text.replace(/\n\[A100_RESOURCE:[^\]]+\]$/,''));
 sandbox.document.querySelector=()=>({settings:{locale:'en'}});
 assert.match(sandbox.A100ResourceUI.describe(metadata),/Memory usage is/,'native language changes take precedence over the entry URL');
 for(const line of visible.split('\n').filter(v=>v.startsWith('- ')))assert.ok(i18n.resourceAction(line),line);
 disk=10;
 // Low memory still requires confirmation even after disk recovers.
 await resource.runReply({ctx:ctx('Vérifier à nouveau')},work);assert.equal(calls,0);
});
