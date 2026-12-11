import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';

// Locale plumbing only. Run after channel/task and resource patches on the
// release copy. The native routes, permissions and session keys are unchanged.
const root=path.resolve(process.argv[2]??'.'),dist=path.join(root,'dist');
if(process.argv.length!==3)throw Error('Usage: patch-openclaw-french.mjs <package-root>');
if(JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8')).version!=='2026.6.8')throw Error('Unsupported OpenClaw locale version');
const edits=new Map();
const assets=path.join(dist,'control-ui/assets');
function unique(dir,pattern,anchor){const matches=fs.readdirSync(dir).filter(n=>pattern.test(n)).map(n=>path.join(dir,n)).filter(p=>fs.readFileSync(p,'utf8').includes(anchor));if(matches.length!==1)throw Error('Unexpected locale target: '+anchor);return matches[0];}
function replace(s,from,to){if(s.split(from).length!==2)throw Error('Unexpected locale anchor: '+from);return s.replace(from,to);}
function edit(file,marker,update){let s=fs.readFileSync(file,'utf8');if(!s.includes(marker))s='// '+marker+'\n'+update(s);edits.set(file,s);}
const ui=unique(path.join(dist,'control-ui/assets'),/^index-.*\.js$/,'function a100LocalizeUpgradePolicyText(text)');
edit(ui,'A100_FRENCH_UI_LOCALE',s=>{
  s=replace(s,'function WF(e){','function WF(e){/* A100_FRENCH_ENTRY */if(new URLSearchParams(window.location.search).get("lang")==="fr"){e.settings={...e.settings,locale:"fr"};g.setLocale("fr");}');
  s=replace(s,'locale:navigator.language','locale:document.querySelector("openclaw-app")?.settings?.locale||navigator.language');
  const begin='function a100LocalizeUpgradePolicyText(text){\n';
  s=replace(s,begin,begin+'\tconst a100Locale=globalThis.A100I18n?.normalize(document.querySelector("openclaw-app")?.settings?.locale||new URLSearchParams(globalThis.location?.search??"").get("lang"));\n\tif(a100Locale==="fr"&&(text===A100_UPGRADE_POLICY_REPLY_ZH||text===A100_UPGRADE_POLICY_REPLY_EN))return globalThis.A100I18n.translate(A100_UPGRADE_POLICY_REPLY_EN,"fr");\n');
  s=replace(s,'if(language!=="en"&&language!=="zh")return message;','if(language!=="en"&&language!=="zh"&&language!=="fr")return message;');
  return s;
});
// All A100 entry languages use the native locale setter and settings writer.
// No URL language means a direct visit keeps OpenClaw's own saved preference.
{
 const marker='A100_DASHBOARD_ENTRY_LOCALE';
 let s=edits.get(ui);
 if(!s.includes(marker)){
  const previous='function WF(e){/* A100_FRENCH_ENTRY */if(new URLSearchParams(window.location.search).get("lang")==="fr"){e.settings={...e.settings,locale:"fr"};g.setLocale("fr");}';
  const entry=`function a100ApplyDashboardEntryLocale(e){
 const language=new URLSearchParams(window.location.search).get("lang")?.trim().toLowerCase();
 const locales={en:"en",zh:"zh-CN",fr:"fr"};
 if(!Object.hasOwn(locales,language))return;
 const locale=locales[language];
 zF(e,{...e.settings,locale});
 g.setLocale(locale);
}
function WF(e){a100ApplyDashboardEntryLocale(e);`;
  s='// '+marker+'\n'+replace(s,previous,entry);
  edits.set(ui,s);
 }
}
// A pending load of the previous locale must not overwrite a newer selection,
// including a switch back to a locale that is already loaded.
const localeRuntime=unique(assets,/^string-coerce-.*\.js$/,'async setLocale(e){');
edit(localeRuntime,'A100_LOCALE_LAST_SELECTION',s=>{
 s=replace(s,'async setLocale(e){','async setLocale(e){const a100Request=this.a100LocaleRequest=(this.a100LocaleRequest??0)+1;if(this.locale===e&&this.translations[e]){this.persistLocale(e);return;}');
 return replace(s,'this.locale=e,this.persistLocale(e),this.notify()',
  'if(a100Request!==this.a100LocaleRequest)return;this.locale=e,this.persistLocale(e),this.notify()');
});
const chat=unique(dist,/^chat-.*\.js$/,'A100_WEB_TASK_ADMISSION');
edit(chat,'A100_FRENCH_TASK_LOCALE',s=>{
  s=replace(s,'const taskCtx = {A100WebTask:true,','const taskCtx = {A100TaskLanguage:client?.connect?.locale,A100WebTask:true,');
  s=replace(s,'const prepared=a100Tasks.input({SessionKey:sessionKey});if(prepared.Transcript)', 'const prepared=a100Tasks.input({SessionKey:sessionKey});if(prepared.A100TaskLanguage)ctx.A100TaskLanguage=prepared.A100TaskLanguage;if(prepared.Transcript)');
  return s;
});
const selection=unique(dist,/^selection-.*\.js$/,'function a100UpgradeBlockMessageForPrompt(prompt)');
edit(selection,'A100_FRENCH_POLICY_MESSAGES',s=>{
  s='import a100Locale from "../scripts/a100-i18n.cjs";\n'+s;
  s=replace(s,'function a100UpgradeBlockMessageForPrompt(prompt) {','function a100UpgradeBlockMessageForPrompt(prompt) {\n if(a100Locale.detect(prompt,params.A100TaskLanguage)==="fr")return a100Locale.translate(a100UpgradeBlockMessageEnglish,"fr");');
  s=replace(s,'function a100BlocksChatRuntimeUpgrade(prompt) {','function a100BlocksChatRuntimeUpgrade(prompt) {\n if(a100FrenchRuntimeUpgradeRequest(prompt))return true;');
  return s;
});
const failure=unique(dist,/^reply-usage-state-.*\.js$/,'async function runAgentTurnWithFallback(params) {');
edit(failure,'A100_FRENCH_NATIVE_FAILURES',s=>{
  s='import a100FailureLocale from "../scripts/a100-i18n.cjs";\n'+s;
  const helper=`function a100FrenchFailurePayload(payload,ctx) {
    if(payload?.isError===true&&typeof payload.text==="string") {
      const locale=a100FailureLocale.detect(ctx?.RawBody??ctx?.BodyForAgent??ctx?.Body,ctx?.A100TaskLanguage);
      payload.text=a100FailureLocale.nativeFailure(payload.text,locale);
    }
    return payload;
  }
`;
  s=replace(s,'async function runAgentTurnWithFallback(params) {',helper+`async function runAgentTurnWithFallback(params) {
    const result=await a100OriginalRunAgentTurnWithFallback(params);
    if(params.isHeartbeat)return result;
    if(result?.kind==="final")a100FrenchFailurePayload(result.payload,params.sessionCtx);
    if(Array.isArray(result?.runResult?.payloads))for(const payload of result.runResult.payloads)a100FrenchFailurePayload(payload,params.sessionCtx);
    return result;
  }
async function a100OriginalRunAgentTurnWithFallback(params) {`);
  s=replace(s,'function buildKnownAgentRunFailureReplyPayload(params) {',`function buildKnownAgentRunFailureReplyPayload(params) {
    const payload=a100OriginalKnownAgentRunFailureReplyPayload(params);
    return params.isHeartbeat?payload:a100FrenchFailurePayload(payload,params.sessionCtx);
  }
function a100OriginalKnownAgentRunFailureReplyPayload(params) {`);
  return s;
});
// Upstream caches /assets/ by URL. Our patches keep upstream filenames, so
// version every local JS dependency and the HTML entry as one module graph.
// Only our own query suffix is stripped when computing a repeatable digest.
const stripVersion=s=>s.replace(/(\.js)\?a100-ui=[a-f0-9]+/g,'$1');
const jsFiles=fs.readdirSync(assets).filter(name=>name.endsWith('.js')).sort().map(name=>path.join(assets,name));
const graph=jsFiles.map(file=>[file,stripVersion(edits.get(file)??fs.readFileSync(file,'utf8'))]);
const digest=createHash('sha256');
for(const [file,source]of graph)digest.update(path.basename(file)+'\0'+source+'\0');
const version=digest.digest('hex').slice(0,16);
for(const [file,source]of graph){
 const versioned=source.replace(/(["'`])(\.\/[^"'`\s?]+\.js)\1/g,(_,quote,url)=>quote+url+'?a100-ui='+version+quote);
 if(versioned!==fs.readFileSync(file,'utf8'))edits.set(file,versioned);
}
const htmlFile=path.join(dist,'control-ui/index.html');
const html=stripVersion(fs.readFileSync(htmlFile,'utf8')).replace(/(\b(?:src|href)=["'])(\.\/assets\/[^"'?]+\.js)(["'])/g,'$1$2?a100-ui='+version+'$3');
// Validate all output before replacing anything; rename breaks cache hardlinks.
const temporary=[];
try{
 for(const [file,source]of edits){const tmp=file+'.a100-fr-'+process.pid+'.js';fs.writeFileSync(tmp,source);temporary.push([file,tmp]);execFileSync(process.execPath,['--check',tmp],{stdio:'pipe'});}
 const htmlTmp=htmlFile+'.a100-fr-'+process.pid;fs.writeFileSync(htmlTmp,html);temporary.push([htmlFile,htmlTmp]);
 for(const [file,tmp]of temporary)fs.renameSync(tmp,file);
}finally{for(const [,tmp]of temporary)fs.rmSync(tmp,{force:true});}
console.log('A100 French locale plumbing patched: '+root);
