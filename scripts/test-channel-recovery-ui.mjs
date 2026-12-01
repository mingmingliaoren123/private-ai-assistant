import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {test} from 'node:test';
const source=fs.readFileSync(new URL('../a100-web/assets/app.js',import.meta.url),'utf8');
const render=source.slice(source.indexOf('function renderChannelSettingRow('),source.indexOf('\nfunction renderModelSettings('));
for(const lang of ['zh','en']){
 test(`channel list preserves original controls and errors without recovery UI: ${lang}`,()=>{
  const sandbox={state:{openClawOperationState:{gateway:{state:'ready'}},channelActionLoading:{}},text:(zh,en)=>lang==='zh'?zh:en,
   isChannelActionLoading:()=>false,channelOperationBlockReason:()=>null,
   icon:x=>`[${x}]`,escapeHTML:String,escapeAttr:String,localizedChannelName:c=>c.id,channelActionLoadingDetail:()=>'',channelLocalizedMessage:String,isChannelNoiseError:()=>false};
  vm.createContext(sandbox);vm.runInContext(render,sandbox);
  for(const id of ['openclaw-weixin','whatsapp','feishu','wecom','telegram']){
   for(const recoveryState of ['', 'cooldown','reconnecting','blocked']){
    const html=sandbox.renderChannelSettingRow({id,origin:'bundled',installed:true,enabled:true,accounts:['existing'],accountCount:1,recoveryState,recoveryReason:'relink'});
    assert.doesNotMatch(html,/reconnect-channel|连接暂时中断|connection was interrupted|Login has expired|登录已失效/);
    assert.match(html,/data-action="open-channel-binding"/);
    assert.match(html,/data-action="toggle-channel-enabled"/);
    assert.match(html,/existing/);
   }
  }
  const message=lang==='zh'?'企业微信认证失败':'WeCom authentication failed';
  const html=sandbox.renderChannelSettingRow({id:'wecom',origin:'bundled',installed:true,enabled:true,lastError:message,recoveryState:'blocked',recoveryReason:'credentials'});
  assert.ok(html.includes(message));
  sandbox.isChannelActionLoading=(channel,action)=>action==='bind';
  const pending=sandbox.renderChannelSettingRow({id:'openclaw-weixin',origin:'bundled',installed:true,enabled:true});
  assert.match(pending,/data-action="open-channel-binding"[^>]*disabled/);
 });
}
test('channel list avoids a new status request while retaining WeCom diagnostics and binding instructions',()=>{
 const load=source.slice(source.indexOf('async function loadOpenClawChannels('),source.indexOf('\nasync function refreshChannelStatus('));
 assert.doesNotMatch(load,/channels\/runtime-state/);
 assert.match(load,/refreshChannelStatus\('wecom'\)/);
 assert.ok(source.includes('当前通道已有绑定账号；重新绑定会按 OpenClaw 通道规则覆盖或新增账号'));
 assert.ok(source.includes('This channel already has bound accounts. Rebinding may overwrite or add accounts'));
 assert.ok(source.includes('登录完成后，系统会自动写入 OpenClaw、启动账号连接并复核就绪状态。'));
});
test('original Telegram account reconnect route remains reachable',()=>{
 const backend=fs.readFileSync(new URL('../a100-web/main.go',import.meta.url),'utf8');
 const begin=backend.indexOf('func (s *openClawService) channelHandler(');
 const route=backend.indexOf('if len(parts) == 2 && parts[0] == "telegram" && parts[1] == "reconnect"',begin);
 assert.ok(route>begin);
 assert.doesNotMatch(backend.slice(begin,route),/parts\[1\] == "reconnect"/);
 assert.ok(backend.includes('s.service.ReconnectTelegram(ctx, request.Account)'));
 assert.ok(source.includes("apiFetch('/api/v1/openclaw/channels/telegram/reconnect'"));
 assert.ok(source.includes('data-action="reconnect-telegram"'));
});

test('plugin fingerprints are calculated after all compatibility files are prepared',()=>{
 const deploy=fs.readFileSync(new URL('./deploy-local-release.sh',import.meta.url),'utf8');
 const compatibility=deploy.indexOf('export { hasAnyWhatsAppAuth }');
 const fingerprints=deploy.indexOf('for channel_dir in openclaw-weixin whatsapp feishu wecom-openclaw-plugin; do');
 const bundledCopy=deploy.indexOf('copy_tree_fast "$preinstalled_channel_dir/whatsapp"');
 assert.ok(compatibility>=0 && fingerprints>compatibility && bundledCopy>fingerprints);
});
