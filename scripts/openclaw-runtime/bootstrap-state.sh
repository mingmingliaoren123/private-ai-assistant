#!/usr/bin/env bash
set -euo pipefail

STATE_DIR="${OPENCLAW_STATE_DIR:-${OPENCLAW_HOME:-$HOME/.openclaw}}"
CONFIG_PATH="${OPENCLAW_CONFIG_PATH:-$STATE_DIR/openclaw.json}"
mkdir -p "$STATE_DIR"
# Task records survive runtime replacement but remain private to the service user.
A100_TASK_RECORD_DIR="${A100_CHANNEL_TASKS_PATH:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/.upgrade/state/channel-tasks/tasks.json}"
A100_TASK_RECORD_DIR="$(dirname "$A100_TASK_RECORD_DIR")"
if [[ ! -d "$A100_TASK_RECORD_DIR" ]]; then
  mkdir -p "$A100_TASK_RECORD_DIR"
  chmod 0700 "$A100_TASK_RECORD_DIR"
fi

# The WhatsApp bundled extension, including its compatibility entry, is
# materialized during release construction. Startup must never write below
# OPENCLAW_REPO: runtime replacement relies on that tree remaining immutable.

if [[ ! -f "$CONFIG_PATH" ]]; then
  umask 077
  cat >"$CONFIG_PATH" <<'JSON'
{
  "gateway": {"mode": "local", "port": 18789, "bind": "loopback", "auth": {"mode": "none"}},
  "agents": {"defaults": {"workspace": "~/.openclaw/workspace"}, "list": [{"id": "main", "identity": {"name": "AI Assistant"}}, {"id": "mail_reader", "workspace": "~/.openclaw/workspace-mail-reader", "name": "mail_reader", "identity": {"name": "Mail Reader", "emoji": "mail"}}]},
  "tools": {"profile": "coding"},
	"session": {"dmScope": "per-account-channel-peer"},
  "channels": {},
  "plugins": {},
  "update": {"checkOnStart": false, "auto": {"enabled": false}}
}
JSON
fi

node - "$CONFIG_PATH" "$STATE_DIR" "$(dirname "${BASH_SOURCE[0]}")/arm-execution-policy.cjs" <<'NODE'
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
// Keep inbound direct-message context isolated by channel account and sender.
// The same main Agent remains available to every channel, but a WeChat DM can
// never inherit a Feishu DM transcript (or another account's transcript).
c.session=c.session && typeof c.session==='object' && !Array.isArray(c.session) ? c.session : {};
c.session.dmScope='per-account-channel-peer';
// Align A100 fresh deployments with OpenClaw's local onboarding default while
// preserving an operator's explicit profile choice.
c.tools ??= {};
if (c.tools.profile == null) c.tools.profile='coding';
// Keep ARM loop protection; context size now follows each model.
const armExecutionPolicy=require(path.resolve(process.argv[4]));
armExecutionPolicy.applyLoopDetection(c);
const stateDir=path.resolve(process.argv[3]);
// Retire the old 131072 appliance cap once. A later operator choice of that
// same value must survive restarts. Never remove per-model/per-agent limits.
const contextDefaultsMarker=path.join(stateDir,'.a100-model-context-defaults-v1');
const retireContextDefault=process.arch==='arm64' && !fs.existsSync(contextDefaultsMarker);
if (retireContextDefault) armExecutionPolicy.removeLegacyContextCap(c);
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
// Allow long foreground tasks on both architectures. Keep explicit operator
// settings and the independent provider/tool/subagent timeouts unchanged.
c.agents.defaults.timeoutSeconds ??= 7200;
// Leave room for the next tool/model turn and check growth during long tasks.
// Use native compaction/recovery; keep a higher reserve and all other settings.
c.agents.defaults.compaction ??= {};
const compaction=c.agents.defaults.compaction;
if (compaction.reserveTokensFloor == null || (typeof compaction.reserveTokensFloor==='number' && compaction.reserveTokensFloor<35000)) {
  compaction.reserveTokensFloor=35000;
}
compaction.midTurnPrecheck ??= {};
compaction.midTurnPrecheck.enabled=true;
// Bound an individual web fetch independently of the Agent's run budget.
// Preserve explicit timeouts, disabled fetch and existing search credentials.
c.tools ??= {};
c.tools.web ??= {};
c.tools.web.fetch ??= {};
c.tools.web.fetch.timeoutSeconds ??= 60;
// ARM resource policy is kept in one generated configuration object so limits
// can be changed without touching Agent/channel code.
c.agents.defaults.subagents ??= {};
const armPolicyPath=process.env.A100_SUBAGENT_POLICY_PATH;
let armPolicyRaw={};
try { if (armPolicyPath) armPolicyRaw=JSON.parse(fs.readFileSync(armPolicyPath,'utf8')); } catch (_) {}
const {policy:armPolicy,invalidFields:armPolicyInvalid}=require(path.resolve(process.argv[4])).normalizeSubagentPolicy(armPolicyRaw);
if (process.arch==='arm64' && armPolicyInvalid.length) console.warn('[A100 ARM policy] Invalid fields use defaults: '+armPolicyInvalid.join(', '));
if (process.arch==='arm64' && armPolicy && armPolicy.enabled!==false) {
  if (Number.isInteger(armPolicy.perAgentMaxChildren) && armPolicy.perAgentMaxChildren>0) c.agents.defaults.subagents.maxChildrenPerAgent=armPolicy.perAgentMaxChildren;
  if (Number.isInteger(armPolicy.maxSpawnDepth) && armPolicy.maxSpawnDepth>=0) c.agents.defaults.subagents.maxSpawnDepth=armPolicy.maxSpawnDepth;
  if (Number.isInteger(armPolicy.runTimeoutSeconds) && armPolicy.runTimeoutSeconds>0) c.agents.defaults.subagents.runTimeoutSeconds=armPolicy.runTimeoutSeconds;
}
const configuredWorkspace=c.agents.defaults.workspace;
if (typeof configuredWorkspace==='string' && path.isAbsolute(configuredWorkspace) && !fs.existsSync(configuredWorkspace)) delete c.agents.defaults.workspace;
if (typeof c.agents.defaults.workspace!=='string' || !c.agents.defaults.workspace.trim()) c.agents.defaults.workspace='~/.openclaw/workspace';
if (!Array.isArray(c.agents.list)) {
  const entries=c.agents.entries && typeof c.agents.entries==='object' ? c.agents.entries : {};
  c.agents.list=Object.entries(entries).map(([id,value])=>({id,...(value && typeof value==='object'?value:{})}));
}
if (!c.agents.list.some(a=>a && a.id==='main')) c.agents.list.unshift({id:'main',identity:{name:'AI Assistant'}});
if (!c.agents.list.some(a=>a && a.id==='mail_reader')) c.agents.list.push({id:'mail_reader',workspace:'~/.openclaw/workspace-mail-reader',name:'mail_reader',identity:{name:'Mail Reader',emoji:'mail'}});
for (const agent of c.agents.list) {
  if (agent && agent.id==='main') {
    const identity=agent.identity && typeof agent.identity==='object' && !Array.isArray(agent.identity) ? agent.identity : {};
    if (typeof identity.name!=='string' || !identity.name.trim() || identity.name==='A100 助手' || identity.name==='A100 Assistant') identity.name='AI Assistant';
    agent.identity=identity;
  }
  if (agent && agent.id==='mail_reader') {
    // The mail adapter is a managed native plugin, not a bundle MCP tool.
    // Keep it available under the restrictive coding baseline.
    const tools=agent.tools && typeof agent.tools==='object' && !Array.isArray(agent.tools) ? agent.tools : {};
    const alsoAllow=Array.isArray(tools.alsoAllow) ? tools.alsoAllow.filter(value=>typeof value==='string' && value.trim()) : [];
    if (!alsoAllow.includes('a100_mail')) alsoAllow.push('a100_mail');
    delete tools.profile;
    delete tools.allow;
    agent.tools={...tools,alsoAllow};
  }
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
if (retireContextDefault) fs.writeFileSync(contextDefaultsMarker,'1\n',{mode:0o600});
NODE
chmod 600 "$CONFIG_PATH"

# The manifest is A100-managed only for the mail_reader instruction. Refresh
# that single field when a full runtime package updates the mail tool contract,
# while preserving other Agents and any fields they own.
MANIFEST_PATH="${OPENCLAW_AGENT_MANIFEST:-$STATE_DIR/agents.manifest.json}"
if [[ -f "$MANIFEST_PATH" ]]; then
  node - "$MANIFEST_PATH" <<'NODE'
const fs=require('fs'), path=process.argv[2];
const instruction='You are the OpenClaw mail_reader Agent with normal OpenClaw capabilities plus the A100 mailbox adapter. Use a100_mail for registered accounts when appropriate. When the request permits internet search, use configured web_search or web_fetch tools for current public information, identify source URLs in the response, and explain clearly if the tool is unavailable. Search sent mail with mailbox=sent and query=ALL; retain mailbox=sent when reading a sent result. Always create an email draft first, even when the initial request says to send. Show the complete sender, To, Cc, subject, body and attachment names for review, then stop and wait. Only the user clicking Confirm send in A100 Email Agent may send the reviewed draft. Do not call send_confirmed or bypass confirmation with SMTP, shell commands, or another tool. If details change, create a new draft for confirmation. Never request or expose passwords or authorization codes in chat.';
const document=JSON.parse(fs.readFileSync(path,'utf8'));
if (!Array.isArray(document.agents)) process.exit(0);
const agent=document.agents.find(value=>value && typeof value==='object' && value.id==='mail_reader');
if (!agent || agent.instructions===instruction) process.exit(0);
agent.instructions=instruction;
const temporary=`${path}.a100-mail-reader.tmp`;
fs.writeFileSync(temporary,JSON.stringify(document,null,2)+'\n',{mode:0o600});
fs.renameSync(temporary,path);
NODE
fi

# Give the default Agent a deterministic product identity. OpenClaw creates an
# empty IDENTITY.md template for a fresh profile; replace only that blank
# template (or a missing file), and preserve any identity the user customized.
OPENCLAW_HOME="${OPENCLAW_HOME:-$HOME}"
MAIN_WORKSPACE="$OPENCLAW_HOME/.openclaw/workspace"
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
const legacyDefaults=[`# IDENTITY.md - A100 助手

- **Name:** A100 助手
- **Nature:** A100 应用的默认 AI 助手
- **Role:** 通过 OpenClaw 为用户提供聊天、通道和工具能力

自我介绍或说明身份时，统一使用“A100 助手”，不要使用内部 Profile、目录或技术代号作为产品名称。
`,`# IDENTITY.md - A100 Assistant

- **Name:** A100 Assistant
- **Nature:** A100 应用的默认 AI 助手
- **Role:** 通过 OpenClaw 为用户提供聊天、通道和工具能力

自我介绍或说明身份时，统一使用“A100 Assistant”，不要使用内部 Profile、目录或技术代号作为产品名称。
`];
process.exit(blank || legacyDefaults.includes(text) ? 0 : 1);
NODE
then
  write_main_identity=1
fi
if [[ "$write_main_identity" == 1 ]]; then
  umask 077
  cat >"$MAIN_IDENTITY" <<'EOF'
# IDENTITY.md - AI Assistant

- **Name:** AI Assistant
- **Nature:** AI Assistant 应用的默认 AI 助手
- **Role:** 通过 OpenClaw 为用户提供聊天、通道和工具能力

自我介绍或说明身份时，统一使用“AI Assistant”，不要使用内部 Profile、目录或技术代号作为产品名称。
EOF
fi

if [[ -n "${OPENCLAW_REPO:-}" ]]; then
  STA100_ROOT="$(cd "$(dirname "$OPENCLAW_REPO")" && pwd)"
  changed=0
  registry_fingerprint=""

  # The QR bridge reads the immutable packaged Weixin plugin, while Gateway
  # loads the writable profile copy below STATE_DIR.  A manifest plus a copied
  # fingerprint file is not sufficient evidence that an interrupted copy left
  # the runtime complete.  Verify the complete file tree for this one QR
  # channel before reusing it.  This runs only during Gateway initialization.
  plugin_tree_fingerprint() (
    cd "$1"
    find . -type f ! -name '.sta100-package-fingerprint' -print0 \
      | LC_ALL=C sort -z \
      | xargs -0 sha256sum \
      | sha256sum \
      | awk '{print $1}'
  )

  for plugin_id in feishu openclaw-weixin wecom-openclaw-plugin a100-mail; do
    source_dir="$STA100_ROOT/preinstalled-channel-plugins/$plugin_id"
    target_dir="$STATE_DIR/extensions/$plugin_id"
    [[ -f "$source_dir/openclaw.plugin.json" ]] || continue
    source_fingerprint="$(cat "$source_dir/.sta100-package-fingerprint" 2>/dev/null || true)"
    registry_fingerprint="${registry_fingerprint}${plugin_id}:${source_fingerprint};"
    target_fingerprint="$(cat "$target_dir/.sta100-package-fingerprint" 2>/dev/null || true)"
    runtime_complete=0
    if [[ "$plugin_id" == "openclaw-weixin" && -n "$source_fingerprint" && "$source_fingerprint" == "$target_fingerprint" && -f "$target_dir/openclaw.plugin.json" && -f "$target_dir/dist/index.js" && -d "$target_dir/node_modules" ]]; then
      target_tree_fingerprint="$(plugin_tree_fingerprint "$target_dir" 2>/dev/null || true)"
      [[ "$target_tree_fingerprint" == "$source_fingerprint" ]] && runtime_complete=1
    fi
    reuse_plugin=1
    if [[ "$plugin_id" == "openclaw-weixin" && "$runtime_complete" != 1 ]]; then
      reuse_plugin=0
    fi
    if [[ -n "$source_fingerprint" && "$source_fingerprint" == "$target_fingerprint" && -f "$target_dir/openclaw.plugin.json" && "$reuse_plugin" == 1 ]]; then
      continue
    fi
    mkdir -p "$STATE_DIR/extensions"
    temp_dir="$STATE_DIR/extensions/.${plugin_id}.sta100-new.$$"
    rm -rf "$temp_dir"
    mkdir -p "$temp_dir"
    cp -a "$source_dir/." "$temp_dir/"
    if [[ "$plugin_id" == "openclaw-weixin" ]]; then
      copied_tree_fingerprint="$(plugin_tree_fingerprint "$temp_dir" 2>/dev/null || true)"
      if [[ -z "$source_fingerprint" || "$copied_tree_fingerprint" != "$source_fingerprint" || ! -f "$temp_dir/openclaw.plugin.json" || ! -f "$temp_dir/dist/index.js" || ! -d "$temp_dir/node_modules" ]]; then
        rm -rf "$temp_dir"
        echo "OpenClaw Weixin runtime plugin copy failed integrity verification" >&2
        exit 1
      fi
    fi
    rm -rf "$target_dir"
    mv "$temp_dir" "$target_dir"
    chmod -R u+rwX "$target_dir"
    changed=1
  done
  feishu_registration="unchanged"
  feishu_registration_ok=1
  if ! feishu_registration="$(node "$(dirname "${BASH_SOURCE[0]}")/register-feishu-install.mjs" "$OPENCLAW_REPO" "$STATE_DIR" "$CONFIG_PATH")"; then
    feishu_registration_ok=0
  fi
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
  if [[ "$feishu_registration" == "updated" ]]; then
    # The native install-record writer already refreshed this exact registry.
    printf '%s' "$registry_fingerprint" > "$marker"
  elif [[ "$changed" == 1 || "$registry_fingerprint" != "$registered" ]]; then
    if "$OPENCLAW_REPO/bin/openclaw" --profile "${OPENCLAW_PROFILE:-a100}" plugins registry --refresh >/dev/null; then
      if [[ "$feishu_registration_ok" == 1 ]]; then
        printf '%s' "$registry_fingerprint" > "$marker"
      fi
    else
      echo "warning: OpenClaw channel registry refresh will be retried on next start" >&2
    fi
  fi
fi
