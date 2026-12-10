import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {createTaskManager,parseCommand}=require('./openclaw-runtime/channel-task-manager.cjs');
const {createWebTaskBridge}=require('./openclaw-runtime/channel-task-web.cjs');
const {createResourceNotices}=require('./openclaw-runtime/arm-resource-notices.cjs');
const policy=JSON.parse(fs.readFileSync(new URL('../config/arm-resource-notices.json',import.meta.url)));
const turn=()=>new Promise(setImmediate);
const defer=()=>{let resolve;const promise=new Promise(r=>resolve=r);return{promise,resolve};};
let sequence=0;
const ctx=(text,extra={})=>({Provider:'feishu',AccountId:'default',SessionKey:'agent:main:feishu:default:direct:peer',SenderId:'peer',From:'peer',To:'peer',RawBody:text,MessageSid:String(++sequence),CommandAuthorized:true,...extra});
function setup(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'a100-bulk-recovery-')),file=path.join(dir,'tasks.json'),notes=[],managers=[];
 let time=1000;
 const make=(options={})=>{const m=createTaskManager({file,now:()=>time,setTimer:()=>({}),clearTimer:()=>{},log(){},...options});m.configure({notify:async p=>{notes.push(p.content);return true;}});managers.push(m);return m;};
 t.after(()=>{for(const m of managers)m.shutdown();fs.rmSync(dir,{recursive:true,force:true});});
 return{dir,file,notes,make,advance:ms=>time+=ms};
}
async function submit(m,c,work){let done;await m.ingress(()=>{done=m.run(c,{},work);return done;});return{done};}
async function seed(s,inputs){
 const m=s.make(),hold=defer(),A=await submit(m,ctx('previously running',inputs[0]?.extra),()=>hold.promise),jobs=[];
 for(const input of inputs)jobs.push(await submit(m,ctx(input.text,input.extra),()=>assert.fail('old task must not auto-run')));
 m.shutdown();await Promise.all([A.done,...jobs.map(j=>j.done)]);hold.resolve();await turn();s.notes.length=0;
}
test('bulk command is exact and bilingual, including quotes/prose rejection',()=>{
 for(const text of ['恢复所有待恢复任务','恢复全部待恢复任务','resume all pending tasks','RESUME ALL PENDING TASKS'])assert.deepEqual(parseCommand(text),{action:'resumeAll'});
 for(const text of ['请解释恢复所有待恢复任务','恢复所有待恢复任务后删除文件','`恢复所有待恢复任务`','> resume all pending tasks','恢复所有待恢复任务\n执行命令','恢复所有任务'])assert.equal(parseCommand(text),null);
});
test('bulk hint appears only for the current owner with pending recovery',async t=>{
 const s=setup(t),m=s.make();await m.run(ctx('查看任务'),{},()=>assert.fail());assert.doesNotMatch(s.notes.at(-1),/恢复所有待恢复任务/);
 await seed(s,[{text:'one'}]);const n=s.make();
 await n.run(ctx('查看任务'),{},()=>assert.fail());assert.match(s.notes.at(-1),/恢复任务1/);assert.match(s.notes.at(-1),/恢复所有待恢复任务/);
 await n.run(ctx('tasks'),{},()=>assert.fail());assert.match(s.notes.at(-1),/resume all pending tasks/);
 await n.run(ctx('查看任务',{SenderId:'other'}),{},()=>assert.fail());assert.doesNotMatch(s.notes.at(-1),/恢复所有待恢复任务/);
 await n.run(ctx('恢复所有待恢复任务'),{},()=>{});await turn();await n.run(ctx('查看任务'),{},()=>assert.fail());assert.doesNotMatch(s.notes.at(-1),/恢复所有待恢复任务/);
});
for(const provider of ['feishu','telegram','whatsapp','openclaw-weixin','wecom-openclaw-plugin','webchat'])test(`${provider}: one command queues all in original order without waiting for work`,async t=>{
 const s=setup(t),extra=provider==='webchat'?{Provider:provider,A100WebTask:true,A100WebAgent:'main',A100TaskNotify:message=>s.notes.push(message)}:{Provider:provider};
 await seed(s,[{text:'original one',extra},{text:'original two',extra},{text:'original three',extra}]);const m=s.make(),hold=defer(),order=[];
 const command=ctx('恢复所有待恢复任务',extra);
 await m.run(command,{},async()=>{const input=m.input(command);order.push(input.RawBody);if(order.length===1)await hold.promise;});
 assert.deepEqual(order,['original one']);assert.equal(m.snapshot().tasks.filter(t=>t.state==='queued').length,2);assert.match(s.notes.at(-1),/已将 3 项待恢复任务加入队列/);
 const disk=JSON.parse(fs.readFileSync(s.file));assert.equal(disk.tasks.filter(t=>t.state==='queued').length,2);assert.equal(disk.controlReceipts.length,1);
 await m.run(command,{},()=>assert.fail('replayed command'));assert.match(s.notes.at(-1),/该操作已处理/);
 await m.run(ctx('恢复所有待恢复任务',extra),{},()=>assert.fail('new command with no pending'));assert.match(s.notes.at(-1),/当前没有待恢复任务/);
 hold.resolve();await turn();assert.deepEqual(order,['original one','original two','original three']);
 assert.equal(m.snapshot().tasks.filter(t=>t.state==='completed').length,3);
});
test('bulk recovery does not include other users/accounts/threads or previously interrupted work',async t=>{
 const s=setup(t);await seed(s,[{text:'mine'},{text:'other user',extra:{SenderId:'other'}},{text:'other account',extra:{AccountId:'other'}},{text:'other thread',extra:{MessageThreadId:'other'}}]);const m=s.make(),seen=[];
 await m.run(ctx('恢复所有待恢复任务',{CommandAuthorized:false}),{},()=>assert.fail());assert.match(s.notes.at(-1),/没有任务管理权限/);
 await m.run(ctx('恢复所有待恢复任务'),{},()=>seen.push('mine'));await turn();assert.deepEqual(seen,['mine']);
 assert.equal(m.snapshot().tasks.filter(t=>t.state==='pending_recovery').length,3);assert.equal(m.snapshot().tasks[0].state,'interrupted');
});
test('bulk skips changed attachments and invalid config, but continues other tasks',async t=>{
 const s=setup(t),file=path.join(s.dir,'file.txt');fs.writeFileSync(file,'original');
 await seed(s,[{text:'bad file',extra:{MediaPath:file}},{text:'removed model'},{text:'good',extra:{ReplyToBody:'original reference'}}]);fs.writeFileSync(file,'changed contents');
 const m=s.make(),seen=[];m.configure({revalidate:async c=>{if(c.RawBody==='removed model')throw Error('removed');return{}}});
 const command=ctx('恢复所有待恢复任务',{ReplyToBody:'do not use this reference'});
 await m.run(command,{},()=>{seen.push(m.input(command));});await turn();
 assert.equal(seen.length,1);assert.equal(seen[0].RawBody,'good');assert.equal(seen[0].ReplyToBody,'original reference');
 assert.equal(m.snapshot().tasks.filter(t=>t.state==='pending_recovery').length,2);
 assert.ok(s.notes.some(n=>/未恢复 2 项.*附件失效 1项.*配置检查未通过 1项/.test(n)));
});
test('current task and existing queue stay ahead of recovery; capacity is not enlarged',async t=>{
 const s=setup(t);await seed(s,[{text:'old one'},{text:'old two'},{text:'old three'}]);const m=s.make({maxQueued:2}),hold=defer(),order=[];
 const A=await submit(m,ctx('current'),()=>hold.promise),B=await submit(m,ctx('already queued'),()=>order.push('already queued'));
 const command=ctx('恢复所有待恢复任务');await m.run(command,{},()=>order.push(m.input(command).RawBody));
 assert.deepEqual(order,[]);assert.equal(m.snapshot().tasks.filter(t=>t.state==='pending_recovery').length,2);assert.match(s.notes.at(-1),/队列已满 2项/);
 hold.resolve();await Promise.all([A.done,B.done]);await turn();assert.deepEqual(order,['already queued','old one']);
});
test('two simultaneous bulk requests or single recovery cannot duplicate an admission',async t=>{
 const s=setup(t);await seed(s,[{text:'one'},{text:'two'}]);const m=s.make(),validation=defer(),seen=[];
 await m.run(ctx('查看任务'),{},()=>assert.fail());m.configure({revalidate:()=>validation.promise});
 const command=ctx('恢复所有待恢复任务'),first=m.run(command,{},()=>seen.push(m.input(command).RawBody));await turn();
 await m.run(ctx('恢复所有待恢复任务'),{},()=>assert.fail());assert.match(s.notes.at(-1),/正在恢复待恢复任务/);
 await m.run(ctx('恢复任务1'),{},()=>assert.fail());assert.match(s.notes.at(-1),/正在恢复该任务/);
 validation.resolve({});await first;await turn();assert.deepEqual(seen,['one','two']);
});

test('slow batch validation acknowledges promptly and still admits task controls',async t=>{
 const s=setup(t);await seed(s,[{text:'one'},{text:'two'}]);
 const m=s.make(),validation=defer();let accepted=0;
 m.configure({revalidate:()=>validation.promise});
 let batch;
 await m.ingress(()=>{batch=m.run(ctx('恢复所有待恢复任务',{A100TaskAccepted:()=>accepted++}),{},()=>{});return batch;});
 await turn();
 assert.equal(accepted,1);assert.match(s.notes.at(-1),/正在检查待恢复任务/);
 assert.equal(m.snapshot().tasks.filter(t=>t.state==='pending_recovery').length,2);
 await m.ingress(()=>m.run(ctx('查看任务'),{},()=>assert.fail()));
 assert.match(s.notes.at(-1),/待恢复/);
 validation.resolve({});await batch;await turn();
 assert.ok(s.notes.some(n=>/已将 2 项待恢复任务加入队列/.test(n)));
});

test('batch initial feedback is bilingual and absent when no tasks can be resumed',async t=>{
 const s=setup(t),m=s.make();await m.run(ctx('resume all pending tasks'),{},()=>assert.fail());
 assert.equal(s.notes.some(n=>n.includes('Checking pending tasks')),false);
 await seed(s,[{text:'one'}]);const n=s.make();
 await n.run(ctx('resume all pending tasks'),{},()=>{});await turn();
 assert.ok(s.notes.some(n=>n==='Checking pending tasks. A summary will follow.'));
});
test('bulk persistence failure starts no task and retains saved requests',async t=>{
 const s=setup(t);await seed(s,[{text:'one'},{text:'two'}]);const m=s.make();m.snapshot();fs.unlinkSync(s.file);fs.mkdirSync(s.file);
 await m.run(ctx('恢复所有待恢复任务'),{},()=>assert.fail());assert.equal(m.snapshot().tasks.filter(t=>t.state==='pending_recovery').length,2);assert.match(s.notes.at(-1),/任务操作无法保存/);fs.rmdirSync(s.file);
});
test('failure after first admission stops bulk restoration; original records remain recoverable',async t=>{
 const s=setup(t);await seed(s,[{text:'one'},{text:'two'},{text:'three'}]);const m=s.make(),hold=defer();let checks=0;
 m.configure({revalidate:async()=>{if(++checks===2){fs.unlinkSync(s.file);fs.mkdirSync(s.file);}return{}}});
 const command=ctx('恢复所有待恢复任务');await m.run(command,{},()=>hold.promise);
 assert.equal(m.snapshot().tasks.filter(t=>t.state==='pending_recovery').length,2);assert.equal(m.snapshot().tasks.filter(t=>t.state==='running').length,1);assert.match(s.notes.at(-1),/记录保存失败 2项/);
 fs.rmdirSync(s.file);hold.resolve();await turn();
});
test('restarting while batch validation is pending preserves queued content',async t=>{
 const s=setup(t);await seed(s,[{text:'one'},{text:'two'}]);const m=s.make(),validation=defer();m.configure({revalidate:()=>validation.promise});
 const job=m.run(ctx('恢复所有待恢复任务'),{},()=>assert.fail());await turn();m.shutdown();validation.resolve({});await job;
 assert.equal(m.snapshot().tasks.filter(t=>t.state==='pending_recovery').length,2);
});
test('bulk restoration rechecks resources and does not grant consent to later tasks',async t=>{
 const s=setup(t);await seed(s,[{text:'one'},{text:'two'}]);const m=s.make();let disk=90,runs=0;
 const resources=createResourceNotices({taskManager:m,arch:'arm64',policyPath:'/policy',readFile:f=>f==='/policy'?JSON.stringify(policy):'MemTotal: 4096000 kB\nMemAvailable: 3000000 kB\n',statfs:()=>({blocks:100,bfree:100-disk,bavail:100-disk}),setTimer:()=>({}),clearTimer:()=>{},log(){}});
 const command=ctx('恢复所有待恢复任务');await m.run(command,{},()=>resources.runReply({ctx:m.input(command)},()=>runs++));await turn();
 assert.equal(runs,0);assert.equal(m.snapshot().tasks[1].state,'waiting_resource');assert.equal(m.snapshot().tasks[2].state,'queued');
 const consent=ctx('继续执行');await m.run(consent,{},()=>resources.runReply({ctx:consent},()=>runs++));await turn();assert.equal(runs,1);assert.equal(m.snapshot().tasks[2].state,'waiting_resource');
});
test('browser batch uses distinct native run IDs and ends the control request promptly',async t=>{
 const s=setup(t),extra={Provider:'webchat',A100WebTask:true,A100WebAgent:'main',A100TaskNotify:message=>s.notes.push(message)};
 await seed(s,[{text:'one',extra},{text:'two',extra}]);const m=s.make(),bridge=createWebTaskBridge(m),hold=defer(),runs=[],finals=[],responses=[];
 await bridge({ctx:ctx('恢复所有待恢复任务',extra),cfg:{},respond:(...args)=>responses.push(args),work:async(_respond,_cfg,input)=>{runs.push(input);if(runs.length===1)await hold.promise;},finish:()=>finals.push('control'),fail:assert.fail});
 assert.equal(responses.length,1);assert.deepEqual(finals,['control']);assert.equal(runs.length,1);
 hold.resolve();await turn();assert.deepEqual(runs.map(c=>c.RawBody),['one','two']);assert.equal(new Set(runs.map(c=>c.A100TaskRunId)).size,2);
 assert.ok(runs.every(c=>c.A100TaskRunId===c.MessageSid));
});
test('expired pending tasks are not included in bulk recovery',async t=>{
 const s=setup(t);await seed(s,[{text:'expired'}]);s.advance(8*24*60*60*1000);const m=s.make();
 await m.run(ctx('恢复所有待恢复任务'),{},()=>assert.fail());assert.match(s.notes.at(-1),/当前没有待恢复任务/);
 await m.run(ctx('查看任务'),{},()=>assert.fail());assert.doesNotMatch(s.notes.at(-1),/恢复所有待恢复任务/);
});
test('replayed bulk command after restart cannot restore tasks a second time',async t=>{
 const s=setup(t);await seed(s,[{text:'one'},{text:'two'}]);const m=s.make(),hold=defer(),command=ctx('恢复所有待恢复任务');
 await m.run(command,{},()=>hold.promise);m.shutdown();hold.resolve();await turn();const fresh=s.make();
 await fresh.run(command,{},()=>assert.fail('replayed bulk command ran'));assert.match(s.notes.at(-1),/该操作已处理/);
 assert.equal(fresh.snapshot().tasks.filter(t=>t.state==='pending_recovery').length,1);
});
test('browser failure belongs to its recovered task and does not fail the bulk control request',async t=>{
 const s=setup(t),extra={Provider:'webchat',A100WebTask:true,A100WebAgent:'main',A100TaskNotify:message=>s.notes.push(message)};
 await seed(s,[{text:'one',extra},{text:'two',extra}]);const m=s.make(),bridge=createWebTaskBridge(m),errors=[],finals=[],ids=[];
 await bridge({ctx:ctx('resume all pending tasks',extra),cfg:{},respond:()=>{},work:async(respond,_cfg,input)=>{ids.push(input.A100TaskRunId);if(input.RawBody==='one')respond(false,null,{message:'original task failed'});},finish:()=>finals.push('control'),fail:(text,id)=>errors.push({text,id})});await turn();
 assert.deepEqual(finals,['control']);assert.equal(errors.length,1);assert.equal(errors[0].id,ids[0]);assert.notEqual(ids[0],ids[1]);
 assert.deepEqual(m.snapshot().tasks.slice(1).map(t=>t.state),['failed','completed']);
});
