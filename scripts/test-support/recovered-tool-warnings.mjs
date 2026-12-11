import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {createFeishuHarness} from './feishu-reply-harness.mjs';
const {createTaskManager}=createRequire(import.meta.url)('../openclaw-runtime/channel-task-manager.cjs');
const strip=s=>s.replace(/^import .*;\n/gm,'').replace(/^export \{.*\};?$/gm,'');
const quiet={debug(){},info(){},warn(){},error(){}};
const turn=()=>new Promise(setImmediate);
function sourceAt(dist,pattern,anchor){return fs.readFileSync(path.join(dist,fs.readdirSync(dist).find(n=>pattern.test(n)&&fs.readFileSync(path.join(dist,n),'utf8').includes(anchor))),'utf8');}

// Exercise the pinned payload builder, dispatcher and A100 task state together.
// All transports are local fakes; no model requests or platform messages.
export async function verifyRecoveredToolWarnings({pkg,plugins,tmp}) {
 const dist=path.join(pkg,'dist'),metadata=new WeakMap();
 const get=p=>metadata.get(p),set=(p,m)=>{metadata.set(p,{...get(p),...m});return p;};
 const copy=(p,next)=>{if(get(p))set(next,get(p));return next;};
 const text=a=>a?.content?.filter(b=>b.type==='text').map(b=>b.text).join('')??'';
 const directives=s=>({text:s,mediaUrls:[]});
 let managed=true;
 const builder=vm.runInNewContext(strip(sourceAt(dist,/^payloads-.*\.js$/,'function buildEmbeddedRunPayloads(params) {'))+'\nbuildEmbeddedRunPayloads',{
  a100Tasks:{hasActiveTask:()=>managed},
  normalizeOptionalString:s=>typeof s==='string'?s.trim()||undefined:undefined,normalizeOptionalLowercaseString:s=>typeof s==='string'?s.trim().toLowerCase():undefined,
  normalizeTextForComparison:s=>s.trim().toLowerCase(),extractAssistantTextForPhase:text,extractAssistantVisibleText:text,extractAssistantThinking:()=>'',
  setReplyPayloadMetadata:set,markReplyPayloadForSourceSuppressionDelivery:p=>p,isCronSessionKey:()=>false,isLikelyMutatingToolName:()=>true,
  hasReplyPayloadContent:p=>Boolean(p.text||p.mediaUrl||p.mediaUrls?.length),isSilentReplyPayloadText:(s,t)=>s===t,
  parseReplyDirectives:directives,parseInlineDirectives:directives,formatToolAggregate:()=> 'tool',
  formatUserFacingAssistantErrorText:()=> 'actual run error',formatAssistantErrorText:()=> 'actual run error',
  getApiErrorPayloadFingerprint:()=>null,formatRawAssistantErrorForUi:s=>s,isRawApiErrorPayload:()=>false,BILLING_ERROR_USER_MESSAGE:'billing'
 });
 function payloads({mutating=true,readOnly=true,stop='stop',answer=true,timedOut=false,middlewareError=false}={}){
  const assistant={stopReason:stop,content:answer?[{type:'text',text:'complete answer'}]:[]};
  return builder({assistantTexts:answer?['complete answer']:[],currentAssistant:assistant,lastAssistant:assistant,toolMetas:[],
   lastToolError:{toolName:'exec',error:'failed',mutatingAction:mutating,a100ReadOnlyTool:readOnly,timedOut,middlewareError},verboseLevel:'full',config:{}});
 }
 const recovered=payloads(),warning=recovered.find(p=>p.isError);
 assert.ok(get(warning)?.a100RecoveredToolWarning);
 const answerMetadata=get(recovered.find(p=>!p.isError));
 assert.equal(answerMetadata.a100RecoveredToolAnswer,get(warning).a100RecoveredToolWarning);
 assert.equal(get(warning).nonTerminalToolErrorWarning,true);
 managed=false;
 const nativeWarning=payloads().find(p=>p.isError);
 assert.ok(nativeWarning);assert.equal(get(nativeWarning)?.nonTerminalToolErrorWarning,undefined);
 assert.equal(get(nativeWarning)?.a100RecoveredToolWarning,undefined);managed=true;
 for(const opts of [{readOnly:false},{stop:'error'},{stop:'aborted'},{stop:'length'},{answer:false},{timedOut:true},{middlewareError:true}]){
  assert.ok(payloads(opts).filter(p=>p.isError).every(p=>!get(p)?.a100RecoveredToolWarning),JSON.stringify(opts));
 }
 const dispatchSource=sourceAt(dist,/^dispatch-.*\.js$/,'async function withReplyDispatcher(');
 const lifecycleSource=dispatchSource.slice(dispatchSource.indexOf('async function settleReplyDispatcher('),dispatchSource.indexOf('//#endregion',dispatchSource.indexOf('async function withReplyDispatcher(')));
 const lifecycle=[];
 const withDispatcher=vm.runInNewContext(lifecycleSource+'\nwithReplyDispatcher',{
  a100Tasks:{observeResult:r=>{assert.equal(r.isError,true);lifecycle.push('failed');}}
 });
 await assert.rejects(withDispatcher({run:async()=>{throw Error('run failed');},dispatcher:{
  markComplete:()=>lifecycle.push('complete'),waitForIdle:async()=>lifecycle.push('drain')},onSettled:()=>lifecycle.push('settled')}),/run failed/);
 assert.deepEqual(lifecycle,['failed','complete','drain','settled']);
 const mutation=vm.runInNewContext(strip(sourceAt(dist,/^tool-mutation-.*\.js$/,'function isMutatingToolCall('))+'\nisMutatingToolCall',{
  normalizeLowercaseStringOrEmpty:s=>typeof s==='string'?s.trim().toLowerCase():'',normalizeOptionalLowercaseString:s=>typeof s==='string'?s.trim().toLowerCase():undefined,
  asOptionalObjectRecord:v=>v&&typeof v==='object'?v:undefined
 });
 for(const command of ['echo x > target','rm target','python3 -c "print(1)"','grep x log | uniq'])assert.equal(mutation('exec',{command}),true);
 const classifier=createTaskManager({file:path.join(tmp,'warning-classifier.json'),log(){}});
 for(const command of ['grep x log | uniq','rg "blockStreaming=[a-z]*" log | uniq','cat log | head -n 50','ls -l /tmp','cat log']){
  assert.equal(classifier.isReadOnlyToolCall('exec',{command},mutation),true,command);
 }
 for(const command of ['cat log | rm file','cat log | uniq > file','cat log | uniq file output','rg --pre=evil x log | uniq',
  'cat log; rm file','python3 -c "print(1)"','cat $(evil) | uniq','cat log || rm file','cat log |','cat log | bash',
  'cat log | tee file','cat log | uniq && rm file','cat log | uniq -c /tmp/output']){
  assert.equal(classifier.isReadOnlyToolCall('exec',{command},mutation),false,command);
 }
 const selection=sourceAt(dist,/^selection-.*\.js$/,'function buildToolCallSummary(');
 const summarySource=selection.slice(selection.indexOf('function buildToolCallSummary('),selection.indexOf('function buildToolItemId('));
 const summarize=vm.runInNewContext(summarySource+'\nbuildToolCallSummary',{
  a100Tasks:classifier,a100NativeMutation:mutation,buildToolMutationState:(name,args)=>({mutatingAction:mutation(name,args)})
 });
 assert.equal(summarize('exec',{command:'cat log | uniq'}).a100ReadOnlyTool,true);
 assert.equal(summarize('exec',{command:'cat log | uniq'}).mutatingAction,true,'native mutation classification unchanged');
 assert.equal(summarize('exec',{command:'rm file'}).a100ReadOnlyTool,false);
 assert.match(selection,/a100ReadOnlyTool: callSummary\?\.a100ReadOnlyTool/);
 classifier.shutdown();

 const dispatcherSource=strip(sourceAt(dist,/^reply-dispatcher.types-.*\.js$/,'function createReplyDispatcher('));
 const make=(m,name='createReplyDispatcher')=>vm.runInNewContext(dispatcherSource+'\n'+name,{
  a100Tasks:m,sleep:async()=>{},createSubsystemLogger:()=>quiet,getReplyPayloadMetadata:get,copyReplyPayloadMetadata:copy,
  SILENT_REPLY_TOKEN:'NO_REPLY',isSilentReplyText:s=>s==='NO_REPLY',generateSecureInt:()=>0,
  normalizeReplyPayload:p=>p.text==='NO_REPLY'?null:copy(p,{...p}),registerDispatcher:()=>({unregister(){}})
 });
 let sequence=0;
 const context=(provider,lang)=>({Provider:provider,AccountId:'default',SenderId:'peer',From:'peer',To:'peer',SessionKey:'agent:main:'+provider,
  RawBody:'review',CommandAuthorized:true,MessageSid:String(++sequence),A100TaskLanguage:lang,
  ...(provider==='webchat'?{A100WebTask:true,A100WebAgent:'main',A100TaskNotify:()=>{}}:{})});
 const configure=m=>m.configure({notify:async()=>true,isNonTerminalWarning:p=>get(p)?.nonTerminalToolErrorWarning===true,warningTurn:p=>get(p)?.a100RecoveredToolWarning,answerTurn:p=>get(p)?.a100RecoveredToolAnswer});
 const answer=p=>set(p,answerMetadata);
 for(const provider of ['openclaw-weixin','feishu','telegram','whatsapp','wecom','webchat'])for(const lang of ['zh','en','fr']){
  for(const mode of ['answer-first','warning-first','no-answer','partial','failed-send','cancelled-send','run-failure','stopped','attachment','long-answer','fatal-warning','slow-answer','other-turn','partial-send-failure']){
   const m=createTaskManager({file:path.join(tmp,`warnings-${provider}-${lang}-${mode}.json`),setTimer:()=>({}),clearTimer(){},log(){}});configure(m);
   const delivered=[],errors=[];let release,releaseStop;const gate=new Promise(r=>release=r),stopGate=new Promise(r=>releaseStop=r);
   try{
    const work=m.run(context(provider,lang),{},async()=>{
     const d=make(m)({deliver:async p=>{
      if(mode==='slow-answer'&&!p.isError)await gate;
      if(mode==='failed-send'&&!p.isError)throw Error('transport');
      if(mode==='partial-send-failure'&&p.text==='part 2')throw Error('transport');
      delivered.push(p);
     },onError:e=>errors.push(e)});
     if(mode==='cancelled-send')d.appendBeforeDeliver(p=>p.isError?p:null);
     const localizedWarning=copy(warning,{...warning,text:{zh:'⚠️ 查询日志失败',en:'⚠️ Log query failed',fr:'⚠️ Échec de la recherche dans les journaux'}[lang]});
     const w=mode==='fatal-warning'?{text:'actual write failed',isError:true}:localizedWarning;
     await m.nativeRun({},async()=>({payloads:[w]}));
     m.observeResult(w,'final');
     if(mode==='warning-first'||mode==='no-answer')d.sendFinalReply(w);
     if(mode==='partial')d.sendBlockReply({text:'partial'});
     else if(mode!=='no-answer'){
      if(mode==='other-turn')d.sendFinalReply({text:'previous answer'});
      else if(mode==='attachment')d.sendFinalReply(answer({mediaUrl:'/tmp/result.pdf'}));
      else if(['long-answer','partial-send-failure'].includes(mode))for(const text of ['part 1','part 2','part 3'])d.sendFinalReply(answer({text}));
      else d.sendFinalReply(answer({text:'answer'}));
     }
     if(!['warning-first','no-answer'].includes(mode))d.sendFinalReply(w);
     if(mode==='run-failure')m.observeResult({isError:true});
     if(mode==='stopped')await stopGate;
     d.markComplete();await d.waitForIdle();
     assert.equal(d.getFailedCounts().final,['failed-send','partial-send-failure'].includes(mode)?1:0);
    });
    if(mode==='slow-answer'){await turn();assert.equal(delivered.length,0);release();}
    if(mode==='stopped'){await turn();await m.run({...context(provider,lang),RawBody:'stop current task'}, {},()=>assert.fail());releaseStop();}
    await work;
    const hidden=['answer-first','warning-first','attachment','long-answer','slow-answer'].includes(mode);
    assert.equal(delivered.filter(p=>p.isError).length,hidden?0:1,`${provider}/${lang}/${mode}`);
    if(hidden){assert.equal(m.snapshot().tasks[0].state,'completed');assert.equal(m.snapshot().tasks[0].partialFailure,true);}
    if(mode==='run-failure'||mode==='fatal-warning')assert.equal(m.snapshot().tasks[0].state,'failed');
   }finally{release();releaseStop();m.shutdown();}
  }
 }
 // No active A100 task (cron, unmanaged callers): native delivery stays intact.
 {
  const m=createTaskManager({file:path.join(tmp,'unmanaged-warning.json'),setTimer:()=>({}),clearTimer(){},log(){}});configure(m);
  const delivered=[];const d=make(m)({deliver:async p=>delivered.push(p)});d.sendFinalReply(warning);d.sendFinalReply({text:'answer'});d.markComplete();await d.waitForIdle();
  assert.equal(delivered.length,2);m.shutdown();
 }
 // Feishu only confirms the final card on close, not when preview text exists.
 const feishuSource=sourceAt(path.join(plugins,'feishu/dist'),/^monitor.account-.*\.js$/,'function createFeishuReplyDispatcher(');
 for(const mode of ['success','failed-close','slow-close']){
  const m=createTaskManager({file:path.join(tmp,'feishu-warning-'+mode+'.json'),setTimer:()=>({}),clearTimer(){},log(){}});configure(m);
  let release;const wait=new Promise(r=>release=r);
  const h=createFeishuHarness(feishuSource,{tasks:m,createDispatcher:make(m,'createReplyDispatcherWithTyping'),closeWait:mode==='slow-close'?wait:undefined,failClose:mode==='failed-close'});
  try{
   const run=m.run(context('feishu','zh'),{},async()=>{await h.start();m.observeResult(warning,'final');h.dispatcher.sendFinalReply(warning);h.dispatcher.sendFinalReply(answer({text:'answer'}));h.dispatcher.markComplete();await h.dispatcher.waitForIdle();});
   if(mode==='slow-close'){await turn();assert.ok(!h.visible().some(e=>e.text===warning.text));release();}
   await run;
   assert.equal(h.visible().filter(e=>e.text===warning.text).length,mode==='failed-close'?1:0,mode);
  }finally{release();m.shutdown();}
 }
}
