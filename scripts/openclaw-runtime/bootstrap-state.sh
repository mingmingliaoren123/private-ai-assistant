#!/usr/bin/env bash
set -euo pipefail

STATE_DIR="${OPENCLAW_STATE_DIR:-${OPENCLAW_HOME:-$HOME/.openclaw}}"
CONFIG_PATH="${OPENCLAW_CONFIG_PATH:-$STATE_DIR/openclaw.json}"
mkdir -p "$STATE_DIR"

# WhatsApp needs OpenClaw's trusted bundled-plugin state APIs. Materialize the
# packaged channel under the OpenClaw distribution tree before the config is
# indexed, so it is discovered as origin=bundled instead of origin=config.
if [[ -n "${OPENCLAW_REPO:-}" ]]; then
  STA100_ROOT="$(cd "$(dirname "$OPENCLAW_REPO")" && pwd)"
  whatsapp_source="$STA100_ROOT/preinstalled-channel-plugins/whatsapp"
  whatsapp_target="$OPENCLAW_REPO/dist/extensions/whatsapp"
  if [[ -f "$whatsapp_source/openclaw.plugin.json" ]]; then
    source_fingerprint="$(cat "$whatsapp_source/.sta100-package-fingerprint" 2>/dev/null || true)"
    target_fingerprint="$(cat "$whatsapp_target/.sta100-package-fingerprint" 2>/dev/null || true)"
    if [[ ! -f "$whatsapp_target/openclaw.plugin.json" || "$source_fingerprint" != "$target_fingerprint" ]]; then
      temp_target="$OPENCLAW_REPO/dist/extensions/.whatsapp.sta100-new.$$"
      rm -rf "$temp_target"
      mkdir -p "$(dirname "$temp_target")"
      cp -a "$whatsapp_source/." "$temp_target/"
      rm -rf "$whatsapp_target"
      mv "$temp_target" "$whatsapp_target"
    fi
    # OpenClaw 2026.06.08 reads persistedAuthState relative to the package
    # root, while the published WhatsApp bundle keeps the implementation in
    # dist/. Provide the package-root compatibility entry without changing
    # the plugin implementation or any other channel.
    if [[ ! -f "$whatsapp_target/auth-presence.js" && -f "$whatsapp_target/dist/auth-presence.js" ]]; then
      printf '%s\n' 'export { hasAnyWhatsAppAuth } from "./dist/auth-presence.js";' > "$whatsapp_target/auth-presence.js"
    fi
  fi
fi

if [[ ! -f "$CONFIG_PATH" ]]; then
  umask 077
  cat >"$CONFIG_PATH" <<'JSON'
{
  "gateway": {"mode": "local", "port": 18789, "bind": "loopback", "auth": {"mode": "none"}},
  "agents": {"defaults": {}, "list": [{"id": "main", "identity": {"name": "A100 助手"}}, {"id": "mail_reader", "workspace": "~/.openclaw/workspace-mail-reader", "name": "mail_reader", "identity": {"name": "Mail Reader", "emoji": "mail"}}]},
  "channels": {},
  "plugins": {},
  "update": {"checkOnStart": false, "auto": {"enabled": false}}
}
JSON
fi

node - "$CONFIG_PATH" "$STATE_DIR" <<'NODE'
const fs=require('fs'), path=require('path'), p=process.argv[2];
const c=JSON.parse(fs.readFileSync(p,'utf8'));
c.gateway ??= {};
c.gateway.mode='local';
c.gateway.port ??= 18789;
c.gateway.bind ??='loopback';
c.gateway.auth ??={mode:'none'};
c.update ??= {};
c.update.checkOnStart=false;
c.update.auto={...(c.update.auto||{}), enabled:false};
const stateDir=path.resolve(process.argv[3]);
const openclawRepo=process.env.OPENCLAW_REPO;
const sta100Root=openclawRepo?path.resolve(path.dirname(openclawRepo)):'';
if (sta100Root) {
  c.logging ??= {};
  const now=new Date();
  const date=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
  c.logging.file=path.join(sta100Root,'logs','openclaw',`openclaw-${date}.log`);
}
const managedPluginIds=['feishu','openclaw-weixin','wecom-openclaw-plugin','whatsapp','a100-mail'];
c.plugins ??= {};
c.plugins.load ??= {};
c.plugins.entries ??= {};
c.plugins.entries['memory-core']={...(c.plugins.entries['memory-core']||{}),enabled:true};
if (!Object.prototype.hasOwnProperty.call(c.plugins.entries,'telegram')) {
  const legacyEnabled=typeof c.channels?.telegram?.enabled==='boolean' ? c.channels.telegram.enabled : true;
  c.plugins.entries.telegram={enabled:legacyEnabled};
}
if (sta100Root) {
  const available=managedPluginIds.filter(id=>fs.existsSync(path.join(sta100Root,'preinstalled-channel-plugins',id,'openclaw.plugin.json')));
  const targets=available.filter(id=>id!=='whatsapp').map(id=>path.join(stateDir,'extensions',id));
  const existing=Array.isArray(c.plugins.load.paths)?c.plugins.load.paths:[];
  c.plugins.load.paths=[
    ...existing.filter(item=>typeof item==='string' && !managedPluginIds.includes(path.basename(path.resolve(item)))),
    ...targets,
  ];
  for (const id of available) {
    const old=c.plugins.entries[id];
    const entry={...(old && typeof old==='object' && !Array.isArray(old)?old:{})};
    // Preserve an explicit user choice. Only an absent enabled field gets
    // the managed-plugin default so startup cannot re-enable a disabled channel.
    if (!Object.prototype.hasOwnProperty.call(entry,'enabled')) entry.enabled=true;
    c.plugins.entries[id]=entry;
  }

  // OpenClaw 6.8 does not activate the Weixin runtime from plugins.entries
  // alone. Migrate only an existing QR identity; a fresh installation stays
  // unconfigured until the operator starts a QR binding.
  try {
    const accountFile=path.join(stateDir,'openclaw-weixin','accounts.json');
    const stored=JSON.parse(fs.readFileSync(accountFile,'utf8'));
    const accounts=Array.isArray(stored) ? stored : (stored && typeof stored==='object' && stored.accounts && typeof stored.accounts==='object' ? Object.values(stored.accounts) : []);
    if (accounts.length>0 && available.includes('openclaw-weixin')) {
      c.channels ??= {};
      const old=c.channels['openclaw-weixin'];
      const weixin={...(old && typeof old==='object' && !Array.isArray(old)?old:{})};
      if (!Object.prototype.hasOwnProperty.call(weixin,'enabled')) weixin.enabled=true;
      c.channels['openclaw-weixin']=weixin;
      if (typeof c.channels['openclaw-weixin'].channelConfigUpdatedAt!=='string' || !c.channels['openclaw-weixin'].channelConfigUpdatedAt.trim()) {
        c.channels['openclaw-weixin'].channelConfigUpdatedAt=new Date().toISOString();
      }
    }
  } catch (_) {
    // Missing or incomplete QR state is not a configured account.
  }
}
c.agents ??= {};
c.agents.defaults ??= {};
const workspace=c.agents.defaults.workspace;
if (typeof workspace==='string' && path.isAbsolute(workspace) && !fs.existsSync(workspace)) delete c.agents.defaults.workspace;
if (!Array.isArray(c.agents.list)) {
  const entries=c.agents.entries && typeof c.agents.entries==='object' ? c.agents.entries : {};
  c.agents.list=Object.entries(entries).map(([id,value])=>({id,...(value && typeof value==='object'?value:{})}));
}
if (!c.agents.list.some(a=>a && a.id==='main')) c.agents.list.unshift({id:'main',identity:{name:'A100 助手'}});
if (!c.agents.list.some(a=>a && a.id==='mail_reader')) c.agents.list.push({id:'mail_reader',workspace:'~/.openclaw/workspace-mail-reader',name:'mail_reader',identity:{name:'Mail Reader',emoji:'mail'}});
for (const agent of c.agents.list) {
  if (agent && agent.id==='main') {
    const identity=agent.identity && typeof agent.identity==='object' && !Array.isArray(agent.identity) ? agent.identity : {};
    if (typeof identity.name!=='string' || !identity.name.trim()) identity.name='A100 助手';
    agent.identity=identity;
  }
  if (agent && agent.id==='mail_reader') delete agent.tools;
}
for (const agent of c.agents.list) if (agent && agent.id==='main') delete agent.model;
delete c.agents.entries;
delete c.agents.ownership;
delete c.agents.defaults.modelPolicy;
delete c.agents.defaults.systemAgent;
c.skills ??= {};
c.skills.entries ??= {};
c.skills.entries.himalaya={...(c.skills.entries.himalaya||{}),enabled:true};
c.bindings=Array.isArray(c.bindings)?c.bindings:[];
if (!c.bindings.some(x=>x && x.agentId==='main' && x.match && x.match.channel==='feishu' && (x.match.accountId||'default')==='default')) c.bindings.push({agentId:'main',match:{channel:'feishu',accountId:'default'}});
const wx=c.bindings.find(x=>x && x.match && x.match.channel==='openclaw-weixin' && x.match.accountId==='*');
if (wx) wx.agentId='main'; else c.bindings.push({agentId:'main',match:{channel:'openclaw-weixin',accountId:'*'}});
for (const agent of c.agents.list) if (agent && agent.default===true) delete agent.default;
if (c.meta && typeof c.meta==='object') delete c.meta.migrations;
if (c.ui && typeof c.ui==='object') delete c.ui.prefs;
fs.writeFileSync(p,JSON.stringify(c,null,2)+'\n');
NODE
chmod 600 "$CONFIG_PATH"

# Give the default Agent a deterministic product identity. OpenClaw creates an
# empty IDENTITY.md template for a fresh profile; replace only that blank
# template (or a missing file), and preserve any identity the user customized.
OPENCLAW_HOME="${OPENCLAW_HOME:-$HOME}"
OPENCLAW_PROFILE="${OPENCLAW_PROFILE:-sta100}"
MAIN_WORKSPACE="$OPENCLAW_HOME/.openclaw/workspace-$OPENCLAW_PROFILE"
MAIN_IDENTITY="$MAIN_WORKSPACE/IDENTITY.md"
mkdir -p "$MAIN_WORKSPACE"
write_main_identity=0
if [[ ! -f "$MAIN_IDENTITY" ]]; then
  write_main_identity=1
elif node - "$MAIN_IDENTITY" <<'NODE'
const fs=require('fs');
const text=fs.readFileSync(process.argv[2],'utf8');
const match=text.match(/^\s*-\s*\*\*Name:\*\*\s*(.*)$/mi);
if (!match) process.exit(1);
const value=match[1].trim();
const blank=!value || /^_?\(pick something you like\)_?$/i.test(value);
process.exit(blank ? 0 : 1);
NODE
then
  write_main_identity=1
fi
if [[ "$write_main_identity" == 1 ]]; then
  umask 077
  cat >"$MAIN_IDENTITY" <<'EOF'
# IDENTITY.md - A100 助手

- **Name:** A100 助手
- **Nature:** A100 应用的默认 AI 助手
- **Role:** 通过 OpenClaw 为用户提供聊天、通道和工具能力

自我介绍或说明身份时，统一使用“A100 助手”，不要使用内部 Profile、目录或技术代号作为产品名称。
EOF
fi

if [[ -n "${OPENCLAW_REPO:-}" ]]; then
  STA100_ROOT="$(cd "$(dirname "$OPENCLAW_REPO")" && pwd)"
  changed=0
  registry_fingerprint=""
  for plugin_id in feishu openclaw-weixin wecom-openclaw-plugin a100-mail; do
    source_dir="$STA100_ROOT/preinstalled-channel-plugins/$plugin_id"
    target_dir="$STATE_DIR/extensions/$plugin_id"
    [[ -f "$source_dir/openclaw.plugin.json" ]] || continue
    source_fingerprint="$(cat "$source_dir/.sta100-package-fingerprint" 2>/dev/null || true)"
    registry_fingerprint="${registry_fingerprint}${plugin_id}:${source_fingerprint};"
    target_fingerprint="$(cat "$target_dir/.sta100-package-fingerprint" 2>/dev/null || true)"
    if [[ -n "$source_fingerprint" && "$source_fingerprint" == "$target_fingerprint" && -f "$target_dir/openclaw.plugin.json" ]]; then
      continue
    fi
    mkdir -p "$STATE_DIR/extensions"
    temp_dir="$STATE_DIR/extensions/.${plugin_id}.sta100-new.$$"
    rm -rf "$temp_dir"
    mkdir -p "$temp_dir"
    cp -a "$source_dir/." "$temp_dir/"
    rm -rf "$target_dir"
    mv "$temp_dir" "$target_dir"
    chmod -R u+rwX "$target_dir"
    changed=1
  done
  policy_fingerprint="$(node - "$CONFIG_PATH" <<'NODE'
const fs=require('fs'),crypto=require('crypto'),p=process.argv[2];
const c=JSON.parse(fs.readFileSync(p,'utf8'));
const ids=['feishu','openclaw-weixin','wecom-openclaw-plugin','whatsapp','a100-mail','memory-core'];
const entries=c.plugins?.entries||{};
const policy={paths:c.plugins?.load?.paths||[],entries:Object.fromEntries(ids.map(id=>[id,entries[id]?.enabled]))};
process.stdout.write(crypto.createHash('sha256').update(JSON.stringify(policy)).digest('hex'));
NODE
)"
  registry_fingerprint="${registry_fingerprint}policy:${policy_fingerprint};"
  marker="$STATE_DIR/extensions/.sta100-preinstalled-registry"
  registered="$(cat "$marker" 2>/dev/null || true)"
  if [[ "$changed" == 1 || "$registry_fingerprint" != "$registered" ]]; then
    if "$OPENCLAW_REPO/bin/openclaw" --profile "${OPENCLAW_PROFILE:-sta100}" plugins registry --refresh >/dev/null; then
      printf '%s' "$registry_fingerprint" > "$marker"
    else
      echo "warning: OpenClaw channel registry refresh will be retried on next start" >&2
    fi
  fi
fi
