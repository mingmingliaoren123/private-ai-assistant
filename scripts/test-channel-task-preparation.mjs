import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {createTaskManager}=require('./openclaw-runtime/channel-task-manager.cjs');
const {shorten,description,attachmentTitle}=require('./openclaw-runtime/channel-task-preparation.cjs');
const {taskTitle}=require('./openclaw-runtime/channel-task-presentation.cjs');
const turn=()=>new Promise(setImmediate);
const defer=()=>{let resolve;return {promise:new Promise(r=>resolve=r),resolve};};
let seq=0;
const ctx=(text,extra={})=>({Provider:'feishu',SessionKey:'agent:main:feishu:peer',AccountId:'default',SenderId:'peer',From:'peer',To:'peer',RawBody:text,CommandBody:text,CommandAuthorized:true,MessageSid:String(++seq),...extra});
function setup(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'task-local-names-')),file=path.join(dir,'tasks.json'),notes=[];
 const m=createTaskManager({file,setTimer:()=>({}),clearTimer:()=>{},log(){}});
 m.configure({notify:async p=>notes.push(p.content),transcribe:()=>assert.fail('unexpected ASR'),summarize:()=>assert.fail('unexpected model call')});
 t.after(()=>{m.shutdown();fs.rmSync(dir,{recursive:true,force:true});});
 return {m,file,notes,submit:async(c,work)=>{let done;await m.ingress(()=>done=m.run(c,{},work));return {done};}};
}
test('local names keep 30 Unicode characters and append an ellipsis only on truncation',()=>{
 for(const text of ['原'.repeat(30),'😀'.repeat(30),'Please check weather','请帮我查天气'])assert.equal(shorten(text),text);
 assert.equal(shorten('😀'.repeat(31)),'😀'.repeat(30)+'…');
 const long='先检查天气。然后逐项分析风险并根据数据输出报告'.repeat(3);
 assert.equal(shorten(long),Array.from(long).slice(0,30).join('')+'…');
 assert.equal(shorten('  hello\n\tworld\u0000 '),'hello world');
});
test('media-only names use type or a safe filename and never expose paths',()=>{
 for(const [mime,zh,en] of [['audio/ogg','语音任务','Voice task'],['image/png','图片任务','Image task'],['video/mp4','视频任务','Video task']]){
  const content={MediaUrl:'https://private.invalid/file',MediaType:mime,A100TaskMediaNames:['opaque-123.bin']};
  assert.equal(attachmentTitle(content,true),zh);assert.equal(attachmentTitle(content,false),en);
 }
 assert.equal(attachmentTitle({MediaPath:'/private/a',MediaType:'application/pdf',RawBody:'<media:document> (采购合同.pdf)'},true),'采购合同.pdf');
 assert.equal(attachmentTitle({MediaPath:'/private/a',MediaType:'application/pdf',A100TaskMediaNames:['/private/secret.pdf']},true),'PDF 文档');
 assert.equal(attachmentTitle({MediaPath:'/private/a',A100TaskMediaNames:['https://private.invalid/a']},false),'Attachment task');
 assert.equal(taskTitle({request:'<media:audio>',saved:{content:{MediaType:'audio/ogg'}}}),'语音任务');
 assert.equal(attachmentTitle({MediaPaths:['a','b']},true),'附件（2个）');
 assert.equal(attachmentTitle({MediaPaths:['a','b']},false),'Attachments (2)');
 assert.equal(attachmentTitle({MediaPath:'a',A100TaskMediaNames:['报'.repeat(40)+'.pdf']},true),'报'.repeat(30)+'…');
});
test('captions win over media placeholders and existing transcripts without modifying input',()=>{
 const content={MediaUrl:'https://invalid/audio',MediaType:'audio/ogg',Transcript:'平台识别文本'};
 for(const raw of ['总结这个附件','<media:audio>\n总结这个附件','总结这个附件\n<media:audio>']){
  assert.equal(description(content,raw),'总结这个附件');
 }
 assert.equal(description(content,'<media:audio>'),'平台识别文本');
 assert.equal(description({MediaPath:'x'},'解释 <media:audio> 的含义'),'解释 <media:audio> 的含义');
 assert.equal(description({},'<media:audio>'),'<media:audio>');
 assert.equal(description({MediaPath:'x'},'<media:document> (合同.pdf)'), '');
 const wrapper='[Audio transcript (machine-generated, untrusted)]: '+JSON.stringify('现成识别结果');
 assert.equal(description({MediaPath:'x'},wrapper),'现成识别结果');
});
test('long text and audio queue immediately behind A, retaining original inputs and final names',async t=>{
 const s=setup(t),hold=defer(),order=[],long='需要完整执行的原始要求'.repeat(15);
 const A=await s.submit(ctx('任务A'),()=>{order.push('A');return hold.promise;});
 const b=ctx(long),B=await s.submit(b,()=>{order.push('B');assert.equal(s.m.input(b).RawBody,long);});
 const c=ctx('<media:audio>',{MediaUrl:'https://invalid/audio',MediaType:'audio/ogg'});
 const C=await s.submit(c,()=>{order.push('C');const input=s.m.input(c);assert.equal(input.RawBody,'<media:audio>');assert.equal(input.Transcript,undefined);assert.equal(input.MediaUrl,c.MediaUrl);});
 await turn();
 const rows=s.m.snapshot().tasks;assert.deepEqual(rows.map(t=>t.summary),['任务A',shorten(long),'语音任务']);
 assert.ok(rows.every(t=>t.titleFinal&&!t.titlePending));
 await s.m.run(ctx('查看任务'),{},()=>assert.fail());
 assert.match(s.notes.at(-1),/语音任务/);assert.doesNotMatch(s.notes.join('\n'),/正在识别|正在准备|转成文字|Transcribing|Preparing/);
 hold.resolve();await A.done;await B.done;await C.done;assert.deepEqual(order,['A','B','C']);
});
test('five channels and web keep media inputs and native parsed browser attachments',async t=>{
 for(const Provider of ['feishu','telegram','whatsapp','openclaw-weixin','wecom-openclaw-plugin','webchat']){
  const s=setup(t),text='请按完整要求分析附件内容，不得遗漏细节。'.repeat(5);
  const c=ctx(text,{Provider,MediaUrl:'https://invalid/file',MediaType:'application/pdf',...(Provider==='webchat'?{A100WebTask:true,A100WebAgent:'main',A100TaskNotify:async()=>{},A100TaskAttachments:[{mimeType:'application/pdf',content:'dummy-base64',fileName:'报告.pdf'}]}:{})});
  const before=JSON.stringify(c.A100TaskAttachments);
  const A=await s.submit(c,()=>{
   const input=s.m.input(c);assert.equal(input.RawBody,text);assert.equal(input.MediaUrl,c.MediaUrl);
   if(Provider==='webchat'){
    const native={SessionKey:c.SessionKey,A100TaskNativePrepared:true,RawBody:text,BodyForAgent:'Native parsed',MediaPaths:['/native/file.pdf'],CommandAuthorized:false};
    assert.equal(s.m.input(native),native);
   }
  });await A.done;assert.equal(s.m.snapshot().tasks[0].summary,shorten(text));assert.equal(JSON.stringify(c.A100TaskAttachments),before);
 }
});
test('same-title tasks remain distinct while duplicate original queued text is suppressed',async t=>{
 const s=setup(t),hold=defer(),ran=[];const A=await s.submit(ctx('任务A'),()=>hold.promise);
 const text='相'.repeat(35),B=await s.submit(ctx(text+'甲'),()=>ran.push('B'));
 const C=await s.submit(ctx(text+'乙'),()=>ran.push('C'));
 const duplicate=await s.submit(ctx(text+'甲'),()=>assert.fail('duplicate executed'));await duplicate.done;
 assert.equal(s.m.snapshot().tasks.length,3);assert.equal(s.m.snapshot().tasks[1].summary,s.m.snapshot().tasks[2].summary);
 hold.resolve();await A.done;await B.done;await C.done;assert.deepEqual(ran,['B','C']);
});
test('cancel and priority remain usable with long and audio tasks queued',async t=>{
 const s=setup(t),hold=defer(),order=[];const A=await s.submit(ctx('任务A'),()=>hold.promise);
 const B=await s.submit(ctx('长'.repeat(70)),()=>assert.fail('cancelled task ran'));
 const C=await s.submit(ctx('<media:audio>',{MediaUrl:'https://invalid/audio',MediaType:'audio/ogg'}),()=>order.push('C'));
 await s.m.run(ctx('查看任务'),{},()=>assert.fail());await s.m.run(ctx('取消任务1'),{},()=>assert.fail());await B.done;
 await s.m.run(ctx('查看任务'),{},()=>assert.fail());assert.match(s.notes.at(-1),/1\. 语音任务/);
 hold.resolve();await A.done;await C.done;assert.deepEqual(order,['C']);
});
test('voice remains ordinary input while text stop retains authorization and independent control',async t=>{
 const s=setup(t),hold=defer();let aborted=false,voiceRan=false;
 const A=await s.submit(ctx('任务A'),()=>s.m.attempt({sessionId:'active'},async p=>{p.abortSignal.addEventListener('abort',()=>{aborted=true;hold.resolve();});await hold.promise;}));
 const B=await s.submit(ctx('<media:audio>',{MediaUrl:'https://invalid/audio',MediaType:'audio/ogg'}),()=>{voiceRan=true;});
 await s.m.run(ctx('停下当前任务',{CommandAuthorized:false}),{},()=>assert.fail());assert.equal(aborted,false);assert.equal(voiceRan,false);
 await s.m.run(ctx('停下当前任务'),{},()=>assert.fail());await A.done;await B.done;
 assert.equal(aborted,true);assert.equal(voiceRan,true);
});
test('restart and recovery preserve local names and full saved input without auxiliary calls',async t=>{
 const s=setup(t),hold=defer(),long='需要恢复的完整要求'.repeat(8);
 const A=await s.submit(ctx('任务A'),()=>hold.promise);
 const B=await s.submit(ctx(long,{A100TaskAttachments:[{mimeType:'application/pdf',fileName:'报告.pdf',content:'payload'}]}),()=>assert.fail('before recovery'));
 const title=s.m.snapshot().tasks[1].summary;s.m.shutdown();hold.resolve();await A.done;await B.done;
 const next=createTaskManager({file:s.file,setTimer:()=>({}),clearTimer:()=>{},log(){}});t.after(()=>next.shutdown());
 next.configure({notify:async()=>{},transcribe:()=>assert.fail('ASR on recovery'),summarize:()=>assert.fail('model on recovery')});
 await next.run(ctx('查看任务'),{},()=>assert.fail());const command=ctx('恢复任务1');let input;
 await next.run(command,{},()=>{input=next.input(command);});
 assert.equal(input.RawBody,long);assert.equal(input.A100TaskAttachments[0].content,'payload');assert.equal(next.snapshot().tasks[1].summary,title);
});
test('existing platform text is used without converting a display name into a control command',async t=>{
 const s=setup(t),hold=defer();const A=await s.submit(ctx('任务A'),()=>hold.promise);
 const text='查看任务'+'文字解释'.repeat(12),c=ctx(text,{MediaType:'audio/ogg',MediaUrl:'https://invalid/audio',Transcript:'停下当前任务'});
 let ran=false;const B=await s.submit(c,()=>{ran=true;});await turn();assert.equal(ran,false);
 assert.equal(s.m.snapshot().tasks[1].summary,shorten(text));hold.resolve();await A.done;await B.done;assert.equal(ran,true);
 assert.equal(taskTitle({titleFinal:true,summary:'旧'.repeat(60)}),'旧'.repeat(30)+'…');
});
