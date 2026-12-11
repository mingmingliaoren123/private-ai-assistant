import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {test} from 'node:test';
import {execFileSync} from 'node:child_process';
import policy from './openclaw-runtime/chat-intent-policy.cjs';
const root=path.resolve(import.meta.dirname,'..');
const channels=['webchat','openclaw-weixin','feishu','wecom','whatsapp','telegram'];
const blockedReply={role:'assistant',content:[{type:'text',text:policy.a100WeixinPolicyMessage('中文')}],__openclaw:{beforeAgentRunBlockedReply:{blockedBy:'a100-weixin-policy'}}};

test('current turn excludes envelopes, hooks, old requests and merged orphan text on every channel',()=>{
 for(const channel of channels) {
  const metadata=`Conversation info: {"channel":"${channel}","account":"wechat"}`;
  const body='彻底删除并清除firefox缓存文件。';
  const params={transcriptPrompt:body,prompt:metadata+'\n请删除微信绑定\n'+body,currentInboundContext:{text:metadata}};
  assert.equal(policy.a100CurrentUserPolicyText(params),body);
  assert.equal(policy.a100BlocksManagedWeixinRemoval(policy.a100CurrentUserPolicyText(params),channel,[blockedReply]),false);
  assert.equal(policy.a100CurrentUserPolicyText({transcriptPrompt:'',prompt:'请删除微信绑定'}),'');
  assert.equal(policy.a100CurrentUserPolicyText({prompt:metadata+'\n'+body,currentInboundContext:{text:metadata}}),body);
 }
});

test('normal tasks, quotations, questions and negation never inherit a prior block',()=>{
 for(const channel of channels)for(const prompt of [
  '你好','今天天气怎么样','彻底删除并清除firefox缓存文件。','删除微信缓存文件','请删除微信聊天记录',
  '清理微信账号缓存文件','删除微信账号缓存文件','删除微信绑定的账号缓存','不要删除微信绑定，只清理 Firefox 缓存。','没有要求你处理微信通道，只清理 Firefox。','我不是要删除微信账号，是清理缓存',
  policy.a100WeixinPolicyMessage('中文')+' -----没有要求你处理微信通道啊，只要求你彻底删除并清除firefox缓存文件。',
  '为什么提示不能删除微信绑定？','请解释“删除微信绑定”是什么意思',
  '> 请解绑微信账号\n我现在只想查询天气',
  'Remove Firefox and clear its cache.','Delete WeChat cache files','Delete WeChat messages','Delete WeChat account cache',
  "Do not delete the WeChat account. Clear Firefox cache.",'Why did you say remove WeChat binding?',
  policy.a100WeixinPolicyMessage('English')+' I only asked to remove Firefox.',
 ]) assert.equal(policy.a100BlocksManagedWeixinRemoval(prompt,channel,[blockedReply]),false,channel+': '+prompt);
});

test('explicit binding removal stays blocked; current-channel shorthand is WeChat-only',()=>{
 for(const channel of channels)for(const prompt of [
  '请删除微信绑定的账号','微信账号删除','帮我移除当前微信账户','请解绑微信','解除微信绑定','注销微信账号','退出登录微信账号',
  'Please remove the WeChat account','Delete WeChat','Unbind the account for WeChat',
  '不要清理浏览器，删除微信绑定','先查询天气，再删除微信账号',
 ]) assert.equal(policy.a100BlocksManagedWeixinRemoval(prompt,channel,[]),true,channel+': '+prompt);
 for(const channel of channels)for(const prompt of ['删除这个通道','请删除当前绑定','Remove this channel']) {
  assert.equal(policy.a100BlocksManagedWeixinRemoval(prompt,channel,[]),channel==='openclaw-weixin',channel+': '+prompt);
 }
});

const cleanupPrompts = [
 '清理系统缓存和临时文件','删除下载目录中的安装包','卸载 Firefox 并清理残留文件',
 '删除 Docker 镜像并清理日志','清理微信缓存','删除微信账号的所有缓存',
 '删除微信账号的全部历史日志','删除微信账号目录中的临时文件','删除微信绑定的账号目录下的旧文件',
 '取消微信通道告警','取消微信通道的所有告警','删除当前通道的日志文件','删除当前通道的所有日志',
 '删除飞书账号缓存','删除 Telegram 日志',
 'remove WeChat account local cache files','Delete the WeChat account directory temporary files',
 "Delete WeChat account's old logs",'Cancel WeChat channel alerts','Delete this channel local logs',
];
const protectedPrompts = [
 '删除微信绑定的账号','删除微信账号并清理缓存','清理日志，然后解绑微信账号',
 '删除微信账号的所有缓存，并且删除微信绑定的账号',
 '删除微信账号的授权文件','删除微信账号目录中的所有授权文件','删除微信授权文件',
 '删除微信账号的缓存和授权文件','删除微信账号的登录状态',
 'Delete WeChat account credentials','Delete WeChat auth files','Remove WeChat account local cache and credentials',
 'Delete WeChat account and clear its cache', 'Clear logs; unbind WeChat account',
];
test('data cleanup identifies the complete object; account and credential removal stays protected',()=>{
 for(const channel of channels) {
  for(const prompt of cleanupPrompts)assert.equal(policy.a100BlocksManagedWeixinRemoval(prompt,channel,[blockedReply]),false,channel+': '+prompt);
  for(const prompt of protectedPrompts)assert.equal(policy.a100BlocksManagedWeixinRemoval(prompt,channel,[]),true,channel+': '+prompt);
 }
});

test('continuation cannot authorize blocked removal, but later unrelated messages are independent',()=>{
 for(const channel of channels)for(const prompt of ['继续','继续执行','continue','do it','yes']) {
  assert.equal(policy.a100BlocksManagedWeixinRemoval(prompt,channel,[blockedReply]),true);
  assert.equal(policy.a100BlocksManagedWeixinRemoval(prompt,channel,[blockedReply,{role:'assistant',content:'天气晴朗'}]),false);
  assert.equal(policy.a100BlocksManagedWeixinRemoval(prompt,channel,[]),false);
 }
});

function extract(source,start,end){const a=source.indexOf(start);const b=source.indexOf(end,a);assert.ok(a>=0&&b>a,start);return source.slice(a,b);}
for(const arch of ['arm64','amd64'])test(`${arch} release patch migration, executable gates, transcript pairs and idempotence`,async t=>{
 const native=path.join(root,'.deps/openclaw/package-linux-'+arch);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'a100-intent-'+arch+'-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 fs.mkdirSync(path.join(dir,'dist/control-ui/assets'),{recursive:true});fs.copyFileSync(path.join(native,'package.json'),path.join(dir,'package.json'));
 const names=fs.readdirSync(path.join(native,'dist')).filter(n=>/^(?:selection-|bash-tools-|update-B|update-cli-).*\.js$/.test(n));
 for(const n of names)fs.copyFileSync(path.join(native,'dist',n),path.join(dir,'dist',n));
 for(const n of fs.readdirSync(path.join(native,'dist/control-ui/assets')).filter(n=>/^index-.*\.js$/.test(n)))fs.copyFileSync(path.join(native,'dist/control-ui/assets',n),path.join(dir,'dist/control-ui/assets',n));
 const selected=names.find(n=>n.startsWith('selection-')&&fs.readFileSync(path.join(dir,'dist',n),'utf8').includes('function a100BlocksManagedWeixinRemoval'));
 assert.ok(selected);
 const original=fs.readFileSync(path.join(dir,'dist',selected),'utf8');
 execFileSync('bash',[path.join(root,'scripts/patch-openclaw-no-update.sh'),dir],{stdio:'pipe'});
 const patched=fs.readFileSync(path.join(dir,'dist',selected),'utf8');
 const execName=names.find(n=>n.startsWith('bash-tools-')&&fs.readFileSync(path.join(dir,'dist',n),'utf8').includes('function a100BlocksRuntimeUpgradeCommand('));
 const execSource=fs.readFileSync(path.join(dir,'dist',execName),'utf8');
 const blocks=new Function('a100UpgradeGuardFS','path',extract(execSource,'function a100BlocksRuntimeUpgradeCommand(', '\n/** Creates an exec tool instance')+';return a100BlocksRuntimeUpgradeCommand;')(fs,path);
 const workspace=path.join(dir,'data/openclaw-home/.openclaw/workspace');fs.mkdirSync(path.join(workspace,'memory'),{recursive:true});
 const note=path.join(workspace,'memory/my-notes.md');fs.writeFileSync(note,'my memory');
 assert.equal(blocks('rm '+note),false);
 assert.equal(blocks('cp /tmp/note.md '+path.join(workspace,'memory/new-note.md')),false);
 assert.equal(blocks('rm '+path.join(workspace,'credentials.json')),true);
 assert.equal(blocks('rm '+workspace),true);
 assert.equal(blocks('cp '+note+' --target-directory=/opt/a100-private-ai-assistant/bin'),true);
 assert.equal(blocks('cp -t /opt/a100-private-ai-assistant/bin '+note),true);
 assert.equal(blocks('rm '+note+'; openclaw update'),true);
 fs.symlinkSync('/tmp',path.join(workspace,'escape'));
 assert.equal(blocks('rm '+path.join(workspace,'escape/a100-target')),true);
 const linked=path.join(workspace,'hardlink.md');fs.linkSync(note,linked);
 assert.equal(blocks('rm '+linked),true);
 for(const command of ['ls /opt/a100-private-ai-assistant/.upgrade/state/',
  'cat /opt/a100-private-ai-assistant/.upgrade/state/channel-tasks/tasks.json',
  'sudo head -n 20 /opt/a100-private-ai-assistant/.upgrade/state/channel-tasks/tasks.json',
  'find /opt/a100-private-ai-assistant/.upgrade/state -type f',
  'stat /opt/a100-private-ai-assistant/.upgrade/state/channel-tasks/tasks.json',
  'echo "openclaw update"'])assert.equal(blocks(command),false,command);
 for(const command of ['openclaw update' ,'sudo apt install openclaw','rm /opt/a100-private-ai-assistant/bin/a100-web'])assert.equal(blocks(command),true,command);

 assert.ok(patched.includes('A100_CURRENT_TURN_INTENT_V1'));
 assert.ok(!/if \(a100BlocksManagedWeixinRemoval\(promptFor/.test(patched));
 assert.ok(patched.includes('blocked.blockedBy === "a100-weixin-policy" ? ('));
 const repair=extract(patched,'const a100RepairBlockedTrailingUserV2 = () => {','\n\t\t\t\tconst a100BlockedOrphanRepaired');
 const repairMessages=[];
 const repairScope={leafEntry:{type:'message',message:{role:'user',__openclaw:{beforeAgentRunBlocked:{blockedBy:'a100-weixin-policy'}}}},params:{runId:'repair',sessionId:'repair',transcriptPrompt:'查询天气'},activeSession:{messages:[],agent:{state:{}}},activeSessionManager:{appendMessage:m=>repairMessages.push(m),buildSessionContext:()=>({messages:repairMessages})},sessionMessagesContainIdempotencyKey:()=>false,flushSessionManagerFile:()=>{},log$2:{warn:msg=>assert.fail(msg)}};
 assert.equal(vm.runInNewContext(repair+';a100RepairBlockedTrailingUserV2();',repairScope),true);
 assert.equal(repairMessages[0].content[0].text,policy.a100WeixinPolicyMessage('中文'));
 const context={};vm.createContext(context);
 vm.runInContext(extract(patched,'function a100CurrentUserPolicyText(', '\n\t\t\t\t\t// A100_CHAT_UPGRADE_POLICY')+'\nthis.policy={a100BlocksManagedWeixinRemoval,a100CurrentUserPolicyText,a100WeixinPolicyMessage};',context);
 for(const channel of channels) {
  assert.equal(context.policy.a100BlocksManagedWeixinRemoval('清理 Firefox 缓存',channel,[blockedReply]),false);
  assert.equal(context.policy.a100BlocksManagedWeixinRemoval('请删除微信账号',channel,[]),true);
  for(const prompt of cleanupPrompts)assert.equal(context.policy.a100BlocksManagedWeixinRemoval(prompt,channel,[blockedReply]),false,prompt);
  for(const prompt of protectedPrompts)assert.equal(context.policy.a100BlocksManagedWeixinRemoval(prompt,channel,[]),true,prompt);
 }
 const gates=extract(patched,'const a100CurrentPolicyText =','} else if (hookRunner?.hasHooks("before_agent_run")) {');
 const persistence=extract(patched,'const persistBlockedBeforeAgentRun = async (block) => {','\n\t\t\t\t\t// A100_CHAT_UPDATES_DISABLED_BEFORE_AGENT_RUN');
 const upgrade=extract(patched,'function a100BlocksChatRuntimeUpgrade(prompt)', '\n\t\t\t\t\tconst persistBlockedBeforeAgentRun');
 vm.runInContext(upgrade+'\nthis.blocksUpgrade=a100BlocksChatRuntimeUpgrade;',context);
 assert.equal(context.blocksUpgrade('升级 OpenClaw'),true);
 assert.equal(context.blocksUpgrade('任务日志显示 OpenClaw update failed，请分析原因'),false);
 for(const channel of channels) {
  const messages=[];const manager={appendMessage:m=>messages.push(m)};
  const params={runId:'one',sessionId:'test',messageChannel:channel,transcriptPrompt:'请删除微信账号'};
  const scope={...context.policy,a100BlocksChatRuntimeUpgrade:context.blocksUpgrade,a100UpgradeBlockMessageForPrompt:()=> 'upgrade blocked',params,activeSession:{messages,agent:{state:{}}},activeSessionManager:manager,promptForSession:'请删除微信账号',promptForModel:'metadata 删除微信账号',sessionMessagesContainIdempotencyKey:(list,key)=>list.some(m=>m.idempotencyKey===key),flushSessionManagerFile:()=>{},log$2:{warn:()=>{}}};
  const run=vm.runInNewContext(`(async()=>{let beforeAgentRunBlocked=false,beforeAgentRunBlockedBy,promptError,promptErrorSource,skipPromptSubmission=false;${persistence}\n${gates}} return {beforeAgentRunBlocked,skipPromptSubmission};})`,scope);
  // Invocations share the real persistence closure shape but use an in-memory session manager.
  scope.run=run;
  await t.test(channel,async()=>{
   let result=await run();assert.equal(result.beforeAgentRunBlocked,true);assert.equal(messages.length,2);assert.deepEqual(messages.map(m=>m.role),['user','assistant']);
   params.runId='two';params.transcriptPrompt='彻底删除并清除firefox缓存文件。';scope.promptForSession=params.transcriptPrompt;
   result=await run();assert.equal(result.beforeAgentRunBlocked,false);assert.equal(messages.length,2);
   for(const [i,prompt] of cleanupPrompts.entries()){params.runId='cleanup-'+i;params.transcriptPrompt=prompt;result=await run();assert.equal(result.beforeAgentRunBlocked,false,prompt);}
   params.runId='upgrade';params.transcriptPrompt='升级 OpenClaw';result=await run();assert.equal(result.beforeAgentRunBlocked,true);assert.equal(messages.at(-1).__openclaw.beforeAgentRunBlockedReply.blockedBy,'a100-upgrade-policy');
   params.runId='again';params.transcriptPrompt='请解绑微信账号';await run();
   params.runId='three';params.transcriptPrompt='继续';result=await run();assert.equal(result.beforeAgentRunBlocked,true);
  });
 }
 execFileSync('bash',[path.join(root,'scripts/patch-openclaw-no-update.sh'),dir],{stdio:'pipe'});
 assert.equal(fs.readFileSync(path.join(dir,'dist',selected),'utf8'),patched);
 // Native synchronization and prompt submission code outside the policy stay intact.
 for(const marker of ['installPromptSubmissionLockRelease','if (!skipPromptSubmission) {','flushSessionManagerFile(activeSessionManager); // A100_BLOCKED_ASSISTANT_REPLY_PERSISTED'])assert.equal(patched.includes(marker),original.includes(marker));
});

test('French safety instructions preserve precise removal, cleanup and quoting boundaries',()=>{
 for(const channel of channels){
  for(const prompt of ['Supprime le compte WeChat','Déconnectez WeChat','Dissocier la liaison WeChat'])assert.equal(policy.a100BlocksManagedWeixinRemoval(prompt,channel,[]),true,prompt);
  for(const prompt of ['Supprimer les fichiers de cache du compte WeChat','Pourquoi supprimer le compte WeChat','Ne supprimez pas le compte WeChat','Expliquez « Supprime le compte WeChat »'])assert.equal(policy.a100BlocksManagedWeixinRemoval(prompt,channel,[]),false,prompt);
 }
 const frReply={role:'assistant',content:policy.a100WeixinPolicyMessage('Supprime le compte WeChat')};
 assert.match(frReply.content,/liaison WeChat/);
 assert.equal(policy.a100BlocksManagedWeixinRemoval('continuer','feishu',[frReply]),true);
 assert.equal(policy.a100BlocksManagedWeixinRemoval('bonjour','feishu',[frReply]),false);
 for(const prompt of ['Mets à jour OpenClaw','Installe la nouvelle version de A100'])assert.equal(policy.a100FrenchRuntimeUpgradeRequest(prompt),true);
 for(const prompt of ['Comment mettre à jour OpenClaw ?','Mets à jour mon fichier MEMORY.md','« Mets à jour OpenClaw »'])assert.equal(policy.a100FrenchRuntimeUpgradeRequest(prompt),false);
});
