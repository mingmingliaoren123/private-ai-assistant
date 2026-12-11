import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);
const {createResourceNotices} = require('./openclaw-runtime/arm-resource-notices.cjs');
const {createTaskManager} = require('./openclaw-runtime/channel-task-manager.cjs');
const policy = JSON.parse(fs.readFileSync(new URL('../config/arm-resource-notices.json', import.meta.url)));
const uiSource = fs.readFileSync(new URL('../a100-web/assets/a100-i18n.js', import.meta.url), 'utf8') + '\n' + fs.readFileSync(new URL('./openclaw-runtime/resource-choice-ui.js', import.meta.url), 'utf8');
const channels = ['webchat', 'openclaw-weixin', 'feishu', 'telegram', 'whatsapp', 'wecom'];
const metadata = reply => JSON.parse(Buffer.from(/\[A100_RESOURCE:([^\]]+)\]/.exec(reply.text)[1], 'base64url'));
const turn = () => new Promise(setImmediate);
function setup({channel = 'webchat', lang = 'zh', taskManager, arch = 'arm64'} = {}) {
  let memory = 60, disk = 50, unknown = false, calls = 0, sequence = 0;
  const mirrors = [], notices = [];
  const resource = createResourceNotices({arch, policyPath:'/policy', taskManager,
    readFile:p => p === '/policy' ? JSON.stringify(policy) : unknown ? '' : `MemTotal: 4096000 kB\nMemAvailable: ${Math.round(4096000 * (1-memory/100))} kB\n`,
    statfs:() => ({blocks:10000,bfree:10000-disk*100,bavail:10000-disk*100}),
    setTimer:() => ({}),clearTimer() {},log() {},
  });
  resource.configure({mirror:async p => mirrors.push(p),notify:async p => notices.push(p)});
  const original = lang === 'zh' ? '分析原始附件' : 'Analyze the original attachment';
  const ctx = text => ({SessionKey:'agent:main:test',Provider:channel,SenderId:'user',From:'peer',AccountId:'default',Body:text,RawBody:text,MessageSid:String(++sequence),CommandAuthorized:true,
    ...(channel === 'webchat' ? {A100WebTask:true,A100WebAgent:'main',A100TaskNotify:() => {}} : {})});
  const run = async (text = original, work) => {
    const input = ctx(text);
    const execute = () => resource.runReply({ctx:input}, effective => {calls++;assert.equal(effective.Body,original);return work ? work(effective) : 'executed';});
    return taskManager ? taskManager.run(input,{},execute) : execute();
  };
  const data = reply => metadata(channel === 'webchat' ? reply : mirrors.at(-1));
  return {resource,ctx,run,data,original,mirrors,notices,get calls(){return calls;},memory:v => memory=v,disk:v => disk=v,unknown:v => unknown=v};
}

test('95% memory or data partition blocks all chat surfaces, with bilingual copy and no consent option', async () => {
  for (const channel of channels) for (const lang of ['zh','en']) for (const group of ['memory','disk']) {
    const s = setup({channel,lang});s[group](95);
    const first = await s.run();const data = s.data(first);
    assert.equal(data.kind,'blocked');assert.equal(s.calls,0);
    assert.match(first.text,/95%/);assert.doesNotMatch(first.text,/\n- (?:继续执行|Continue):|\n- 继续执行：/);
    if(lang === 'en')assert.doesNotMatch(first.text,/[\u3400-\u9fff]/);
    if(channel !== 'webchat')assert.doesNotMatch(first.text,/A100_RESOURCE/);
    const ui = {location:{href:'http://localhost/?lang='+lang},URL,atob,Uint8Array,TextDecoder,Date,
      document:{readyState:'loading',addEventListener(){},querySelector:()=>null}};
    vm.createContext(ui);vm.runInContext(uiSource,ui);
    assert.equal(ui.A100ResourceUI.describe(data),first.text.replace(/\n\[A100_RESOURCE:[^\]]+\]$/,''));
    for(const action of ['继续执行','Continue',`A100_RESOURCE ${data.token} CONTINUE`,'先清理','重新检测']) {
      assert.equal(s.data(await s.run(action)).kind,'blocked');assert.equal(s.calls,0);
    }
    s.memory(60);s.disk(50);
    assert.equal(s.data(await s.run('继续执行')).kind,'blocked','cleanup still requires explicit recheck');
    assert.equal(await s.run('重新检测'),'executed');assert.equal(s.calls,1);
    await s.run('重新检测');assert.equal(s.calls,1,'repeated choices cannot execute twice');
  }
});

test('old consent is rejected if usage rises; recheck below 95% restores the existing 85% rules', async () => {
  for(const group of ['memory','disk']) {
    const s=setup();s[group](90);
    const first=s.data(await s.run());assert.equal(first.kind,'choice');
    s[group](100);
    assert.equal(s.data(await s.run(`A100_RESOURCE ${first.token} CONTINUE`)).kind,'blocked');
    s[group](90);
    assert.equal(s.data(await s.run('继续执行')).kind,'blocked');
    const checked=s.data(await s.run('重新检测'));
    assert.equal(checked.kind,'choice');assert.equal(checked.token,first.token);assert.equal(s.calls,0);
    assert.equal(await s.run('继续执行'),'executed');assert.equal(s.calls,1);
    assert.equal(s.data(await s.run()).kind,'choice','consent never applies to the next task');
  }
});

test('unknown readings cannot unlock a hard-blocked task', async () => {
  const s=setup();s.disk(95);await s.run();s.disk(50);s.unknown(true);
  assert.equal(s.data(await s.run('重新检测')).kind,'blocked');assert.equal(s.calls,0);
  assert.equal(s.data(await s.run('Continue')).kind,'blocked');
  s.unknown(false);assert.equal(await s.run('重新检测'),'executed');
});

test('both resources must recover; explicit recheck retains the original text and attachments', async () => {
  const s=setup();s.memory(95);s.disk(95);
  const attachments=[{type:'image',data:'original-image'}];
  const original={...s.ctx(s.original),MediaPaths:['/test/original.pdf']};
  const first=metadata(await s.resource.runReply({ctx:original,opts:{images:attachments}},()=>assert.fail()));
  s.disk(84);
  assert.equal(s.data(await s.run('重新检测')).kind,'blocked');
  s.memory(84);
  let calls=0;
  const execute=(effective,opts)=>{calls++;assert.equal(effective.Body,s.original);assert.deepEqual(effective.MediaPaths,original.MediaPaths);assert.equal(opts.images,attachments);return 'done';};
  const input=s.ctx(`A100_RESOURCE ${first.token} RECHECK`);
  const results=await Promise.all([s.resource.runReply({ctx:input},execute),s.resource.runReply({ctx:input},execute)]);
  assert.equal(results[0],'done');assert.equal(calls,1);
});

test('unrecognized choices at the hard limit still require a later explicit recheck', async () => {
  const s=setup();s.disk(90);await s.run();s.disk(95);
  assert.equal(s.data(await s.run('A100_RESOURCE invalid')).kind,'blocked');
  s.disk(50);
  assert.equal(s.data(await s.run('继续执行')).kind,'blocked');assert.equal(s.calls,0);
  assert.equal(await s.run('重新检测'),'executed');
});

test('original warning thresholds, ARM scope, and management commands stay unchanged', async () => {
  const s=setup();s.memory(75);assert.equal(await s.run(),'executed');
  s.memory(84);assert.equal(await s.run(),'executed');
  s.memory(85);assert.equal(s.data(await s.run()).kind,'choice');
  s.memory(94);assert.equal(await s.run('继续执行'),'executed');
  s.memory(60);s.disk(94);assert.equal(s.data(await s.run()).kind,'choice');
  assert.equal(await s.run('继续执行'),'executed');
  s.disk(100);
  for(const command of ['/status','/stop','/new']) {
    let ran=false;await s.resource.runReply({ctx:s.ctx(command)},()=>{ran=true;});assert.equal(ran,true);
  }
  const x86=setup({arch:'x64'});x86.memory(99);x86.disk(100);assert.equal(await x86.run(),'executed');
});

test('running task continues; a queued task reaching execution at 95% waits for its own recheck', async t => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'a100-hard-resource-'));
  const manager=createTaskManager({file:path.join(dir,'tasks.json'),setTimer:()=>({}),clearTimer(){},log(){}});
  t.after(()=>{manager.shutdown();fs.rmSync(dir,{recursive:true,force:true});});
  const s=setup({taskManager:manager});
  let release;const held=new Promise(r=>release=r);
  const first=s.run(s.original,()=>held);await turn();
  const queued=s.run(s.original);await turn();
  assert.deepEqual(manager.snapshot().tasks.map(t=>t.state),['running','queued']);
  s.disk(95);assert.equal(s.calls,1,'already running task is not aborted');
  release('done');await first;await queued;
  assert.deepEqual(manager.snapshot().tasks.map(t=>t.state),['completed','waiting_resource']);
  await s.run('继续执行');assert.equal(s.calls,1);
  s.disk(50);assert.equal(await s.run('重新检测'),'executed');
  assert.equal(s.calls,2);assert.deepEqual(manager.snapshot().tasks.map(t=>t.state),['completed','completed']);
});

test('task lists share the hard-limit state in every channel and both languages', async t => {
  for(const channel of channels)for(const lang of ['zh','en']){
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'a100-hard-list-'));
    const manager=createTaskManager({file:path.join(dir,'tasks.json'),setTimer:()=>({}),clearTimer(){},log(){}});
    t.after(()=>{manager.shutdown();fs.rmSync(dir,{recursive:true,force:true});});
    const s=setup({channel,lang,taskManager:manager}),lists=[];
    manager.configure({notify:async p=>{lists.push(p.content);return true;}});
    const list=async()=>{
      const input=s.ctx(lang==='zh'?'查看任务':'tasks');
      if(channel==='webchat')input.A100TaskNotify=text=>{lists.push(text);return true;};
      await manager.run(input,{},()=>assert.fail('task list must not call model'));
      return lists.at(-1);
    };
    s.disk(95);await s.run();
    assert.equal(manager.snapshot().tasks[0].resourceHardBlocked,true);
    let text=await list();assert.doesNotMatch(text,/“继续执行”|“continue execution”/);
    assert.match(text,lang==='zh'?/先清理.*重新检测/:/clean up first.*recheck/);
    s.disk(90);await s.run('Continue');
    assert.doesNotMatch(await list(),/“继续执行”|“continue execution”/);
    await s.run('Recheck');
    assert.equal(manager.snapshot().tasks[0].resourceHardBlocked,false);
    text=await list();assert.match(text,lang==='zh'?/“继续执行”/:/“continue execution”/);
    s.disk(50);await s.run('Recheck');assert.equal(s.calls,1);
    assert.equal(manager.snapshot().tasks[0].resourceHardBlocked,undefined);
  }
});
