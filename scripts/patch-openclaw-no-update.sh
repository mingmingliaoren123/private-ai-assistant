#!/usr/bin/env bash
set -euo pipefail

# Apply the A100 release policy after the pinned OpenClaw package has been
# copied into a release.  This deliberately blocks only update.run; OpenClaw
# must retain write access to its state, workspace, plugins, and credentials.

ROOT="${1:-}"
if [[ -z "$ROOT" ]]; then
  echo "usage: $0 <openclaw-package-root>" >&2
  exit 2
fi
ROOT="$(cd "$ROOT" && pwd)"
VERSION="$(node -p "require('$ROOT/package.json').version" 2>/dev/null || true)"
[[ "$VERSION" == "2026.6.8" ]] || {
  echo "refusing to patch unsupported OpenClaw version: ${VERSION:-unknown}" >&2
  exit 1
}

TARGETS=()
while IFS= read -r path; do
  if grep -q '"update\.run": async' "$path"; then TARGETS+=("$path"); fi
done < <(find "$ROOT/dist" -maxdepth 1 -type f -name 'update-B*.js' -print)
[[ "${#TARGETS[@]}" -eq 1 ]] || {
  echo "expected one OpenClaw gateway update module, found ${#TARGETS[@]}" >&2
  exit 1
}

CLI_TARGETS=()
while IFS= read -r path; do
  if grep -q 'async function updateCommand(opts)' "$path"; then CLI_TARGETS+=("$path"); fi
done < <(find "$ROOT/dist" -maxdepth 1 -type f -name 'update-cli-*.js' -print)
[[ "${#CLI_TARGETS[@]}" -eq 1 ]] || {
  echo "expected one OpenClaw update CLI module, found ${#CLI_TARGETS[@]}" >&2
  exit 1
}

node - "${TARGETS[0]}" "${CLI_TARGETS[0]}" "$ROOT" "$(dirname "${BASH_SOURCE[0]}")/openclaw-runtime/chat-intent-policy.cjs" <<'NODE'
const fs = require("node:fs");
const path = require("node:path");
const gatewayPath = process.argv[2];
const cliPath = process.argv[3];
const root = process.argv[4];
let source = fs.readFileSync(gatewayPath, "utf8");
const marker = "A100_UPDATES_DISABLED_BY_RELEASE";
if (!source.includes(marker)) {
  const handlerNeedle = '\t\tif (!assertValidParams(params, validateUpdateRunParams, "update.run", respond)) return;\n';
  if ((source.match(/update\.run/g) || []).length < 2 || !source.includes(handlerNeedle)) {
    throw new Error(`unexpected OpenClaw update handler shape: ${gatewayPath}`);
  }
  const guard = `${handlerNeedle}\t\t// ${marker}\n\t\trespond(true, {\n\t\t\tok: false,\n\t\t\tresult: {\n\t\t\t\tstatus: "skipped",\n\t\t\t\tmode: "bundled",\n\t\t\t\treason: "updates-disabled-by-a100-release",\n\t\t\t\tsteps: [],\n\t\t\t\tdurationMs: 0\n\t\t\t}\n\t\t});\n\t\treturn;\n`;
  source = source.replace(handlerNeedle, guard);
  fs.writeFileSync(gatewayPath, source);
}
if (!source.includes(marker)) throw new Error(`failed to apply update guard: ${gatewayPath}`);
const guardIndex = source.indexOf(marker);
const handlerIndex = source.indexOf('"update.run": async');
const runnerIndex = source.indexOf('runGatewayUpdate({', handlerIndex);
if (handlerIndex < 0 || guardIndex < handlerIndex || runnerIndex < 0 || guardIndex > runnerIndex) {
  throw new Error(`update.run guard is not before the update runner: ${gatewayPath}`);
}

let cliSource = fs.readFileSync(cliPath, "utf8");
const cliMarker = "A100_CLI_UPDATES_DISABLED_BY_RELEASE";
if (!cliSource.includes(cliMarker)) {
  const cliNeedle = "async function updateCommand(opts) {\n";
  if (!cliSource.includes(cliNeedle)) throw new Error(`unexpected OpenClaw update CLI shape: ${cliPath}`);
  const cliGuard = `${cliNeedle}\t// ${cliMarker}\n\tdefaultRuntime.error("OpenClaw upgrades are disabled in this A100 release.");\n\tdefaultRuntime.exit(1);\n\treturn;\n`;
  cliSource = cliSource.replace(cliNeedle, cliGuard);
  fs.writeFileSync(cliPath, cliSource);
}
const cliIndex = cliSource.indexOf(cliMarker);
const commandIndex = cliSource.indexOf("async function updateCommand(opts) {");
if (commandIndex < 0 || cliIndex < commandIndex || cliIndex > cliSource.indexOf("withUpdateInProgressEnv", commandIndex)) {
  throw new Error(`update CLI guard is not at command entry: ${cliPath}`);
}

// update.run and the OpenClaw CLI are not the only ways an Agent can attempt
// to replace the bundled runtime. Every chat surface shares the built-in exec
// tool, so the release policy is added at this single execution boundary.
const execCandidates = fs.readdirSync(path.join(root, "dist"), { withFileTypes: true })
  .filter((entry) => entry.isFile() && /^bash-tools-[A-Za-z0-9_-]+\.js$/.test(entry.name))
  .map((entry) => path.join(root, "dist", entry.name))
  .filter((candidate) => fs.readFileSync(candidate, "utf8").includes("function createExecTool(defaults)"));
if (execCandidates.length !== 1) {
  throw new Error(`expected one OpenClaw exec tool module, found ${execCandidates.length}`);
}
const execPath = execCandidates[0];
let execSource = fs.readFileSync(execPath, "utf8");
const execMarker = "A100_AGENT_RUNTIME_UPDATES_DISABLED_BY_RELEASE";
if (!execSource.includes(execMarker)) {
  const execNeedle = '\t\t\tif (!params.command) throw new Error("Provide a command to start.");\n';
  if (!execSource.includes(execNeedle)) {
    throw new Error(`unexpected OpenClaw exec tool shape: ${execPath}`);
  }
  const execGuard = `${execNeedle}\t\t\t// ${execMarker}\n\t\t\tif (a100BlocksRuntimeUpgradeCommand(params.command)) {\n\t\t\t\tthrow new Error("A100/OpenClaw upgrades are only allowed through AI Assistant system settings using a signed offline upgrade package. Chat and channel messages cannot perform upgrades.");\n\t\t\t}\n`;
  execSource = execSource.replace(execNeedle, execGuard);
  const helperNeedle = "/** Creates an exec tool instance with runtime defaults and approval policy wiring. */\nfunction createExecTool(defaults) {";
  if (!execSource.includes(helperNeedle)) {
    throw new Error(`unexpected OpenClaw exec tool insertion point: ${execPath}`);
  }
  const helper = `/**\n * A100 release policy: reject runtime/package mutation attempts before a host,\n * sandbox, or node command can run. It therefore covers the Control UI, every\n * bound channel, cron, and all Agent sessions consistently. Read-only\n * diagnostics and unrelated Agent commands remain available.\n */\nfunction a100BlocksRuntimeUpgradeCommand(command) {\n\tconst normalized = String(command ?? "").toLowerCase();\n\tconst hasRuntimeTarget = /(?:openclaw|a100(?:-private-ai-assistant|-upgrade-(?:helper|authorize))?|\\/opt\\/a100-private-ai-assistant(?:\\/|\\b)|\\/usr\\/libexec\\/a100-private-ai-assistant(?:\\/|\\b)|factory-reset|package-(?:offline-upgrade|factory-reset))/i.test(normalized);\n\tconst hasMutation = /(?:^|[\\s;&|])(sudo\\s+)?(?:apt(?:-get)?|aptitude|dpkg|npm|pnpm|yarn|bun|snap)\\s+(?:[^;&|\\n]*\\s+)?(?:install|update|upgrade|full-upgrade|dist-upgrade|remove|purge|reinstall|downgrade|add|global)(?:\\s|$)/i.test(normalized) || /(?:^|[\\s;&|])(?:curl|wget)\\b[^\\n;&|]*(?:openclaw|a100|upgrade|update)[^\\n;&|]*(?:\\||&&)\\s*(?:sudo\\s+)?(?:sh|bash|zsh|dash)\\b/i.test(normalized) || /(?:^|[\\s;&|])(?:git\\s+(?:pull|fetch|checkout|reset)|(?:cp|mv|rm|install|tar|unzip|tee|dd)\\b)/i.test(normalized);\n\tconst directUpgrade = /(?:^|[\\s;&|])(?:sudo\\s+)?(?:openclaw(?:\\.mjs)?|a100-(?:upgrade-helper|upgrade-authorize)|[^\\s;&|]*(?:openclaw|a100)[^\\s;&|]*)(?:\\s+[^\\n;&|]*)?\\b(?:self-?update|update|upgrade|factory-reset)\\b/i.test(normalized);\n\tconst systemWideUpgrade = /(?:^|[\\s;&|])(?:sudo\\s+)?(?:apt(?:-get)?|aptitude)\\s+(?:[^;&|\\n]*\\s+)?(?:upgrade|full-upgrade|dist-upgrade)\\b/i.test(normalized);\n\treturn directUpgrade || systemWideUpgrade || hasRuntimeTarget && hasMutation;\n}\n${helperNeedle}`;
  execSource = execSource.replace(helperNeedle, helper);
  fs.writeFileSync(execPath, execSource);
}
if (!execSource.includes('import * as a100UpgradeGuardFS from "node:fs";')) {
 execSource = 'import * as a100UpgradeGuardFS from "node:fs";\n' + execSource;
}
// Replace the helper deterministically so repeated packaging gets the current policy.
{
 const start = execSource.indexOf('function a100BlocksRuntimeUpgradeCommand(command)');
 const end = execSource.indexOf('\n/** Creates an exec tool instance', start);
 if (start < 0 || end < 0) throw new Error('cannot locate runtime upgrade guard');
 execSource = execSource.slice(0, start) + "function a100BlocksRuntimeUpgradeCommand(command) {\n const normalized = String(command ?? '').toLowerCase();\n // Ordinary, explicit workspace file operations are not runtime upgrades.\n // Keep compound commands, substitutions, unknown targets and sensitive files\n // on the existing protection path; do not exempt the complete data directory.\n function ordinaryWorkspaceFiles() {\n  const input = String(command ?? '');\n  if (/[;&|<>`$*?\\n\\r]/.test(input)) return false;\n  const tokens = input.match(/\"[^\"\\n]*\"|'[^'\\n]*'|[^\\s\"']+/g) || [];\n  if (tokens.join(' ').replace(/\\s+/g,' ').trim() !== input.replace(/\\s+/g,' ').trim()) return false;\n  const args = tokens.map(x => /^['\"]/.test(x) ? x.slice(1,-1) : x);\n  if (args[0] === 'sudo') args.shift();\n  const operation = args.shift();\n  if (!['cp','mv','rm','tee'].includes(operation)) return false;\n  const safeFlags = new Set(['--', '-f', '-v', '--force', '--verbose', '-n', '--no-clobber']);\n  if (args.some(x => x.startsWith('-') && !safeFlags.has(x))) return false;\n  const files = args.filter(x => !x.startsWith('-'));\n  if (!files.length) return false;\n  const runtimeFiles = files.filter(x => /openclaw|a100/i.test(x));\n  if (!runtimeFiles.length) return false;\n  return runtimeFiles.every(file => {\n   const resolved = path.resolve(file);\n   const match = resolved.match(/^(.*\\/data\\/openclaw-home\\/\\.openclaw\\/workspace)\\/(.+)$/);\n   if (!match || /(^|\\/)(?:\\.|[^/]*(?:credential|secret|auth|token|cookie|session)[^/]*)/i.test(match[2])) return false;\n   // Reject symlink escapes, including when the final destination is new.\n   try {\n    const base = a100UpgradeGuardFS.realpathSync(match[1]);\n    let ancestor = resolved;\n    while (!a100UpgradeGuardFS.existsSync(ancestor) && ancestor !== match[1]) ancestor = path.dirname(ancestor);\n    const actual = a100UpgradeGuardFS.realpathSync(ancestor);\n    if (ancestor === resolved) { const st = a100UpgradeGuardFS.statSync(resolved); if (!st.isFile() || st.nlink > 1) return false; }\n    if (actual !== base && !actual.startsWith(base + path.sep)) return false;\n   } catch { return false; }\n   return true;\n  });\n }\n if (ordinaryWorkspaceFiles()) return false;\n const hasRuntimeTarget = /(?:openclaw|a100(?:-private-ai-assistant|-upgrade-(?:helper|authorize))?|\\/opt\\/a100-private-ai-assistant(?:\\/|\\b)|\\/usr\\/libexec\\/a100-private-ai-assistant(?:\\/|\\b)|factory-reset|package-(?:offline-upgrade|factory-reset))/i.test(normalized);\n const hasMutation = /(?:^|[\\s;&|])(sudo\\s+)?(?:apt(?:-get)?|aptitude|dpkg|npm|pnpm|yarn|bun|snap)\\s+(?:[^;&|\\n]*\\s+)?(?:install|update|upgrade|full-upgrade|dist-upgrade|remove|purge|reinstall|downgrade|add|global)(?:\\s|$)/i.test(normalized) || /(?:^|[\\s;&|])(?:curl|wget)\\b[^\\n;&|]*(?:openclaw|a100|upgrade|update)[^\\n;&|]*(?:\\||&&)\\s*(?:sudo\\s+)?(?:sh|bash|zsh|dash)\\b/i.test(normalized) || /(?:^|[\\s;&|])(?:git\\s+(?:pull|fetch|checkout|reset)|(?:cp|mv|rm|install|tar|unzip|tee|dd)\\b)/i.test(normalized);\n const directUpgrade = /(?:^|[\\s;&|])(?:sudo\\s+)?(?:openclaw(?:\\.mjs)?|a100-(?:upgrade-helper|upgrade-authorize)|[^\\s;&|]*(?:openclaw|a100)[^\\s;&|]*)(?:\\s+[^\\n;&|]*)?\\b(?:self-?update|update|upgrade|factory-reset)\\b/i.test(normalized);\n const systemWideUpgrade = /(?:^|[\\s;&|])(?:sudo\\s+)?(?:apt(?:-get)?|aptitude)\\s+(?:[^;&|\\n]*\\s+)?(?:upgrade|full-upgrade|dist-upgrade)\\b/i.test(normalized);\n return directUpgrade || systemWideUpgrade || hasRuntimeTarget && hasMutation;\n}\n" + execSource.slice(end);
 fs.writeFileSync(execPath, execSource);
}
if (!execSource.includes(execMarker)) throw new Error(`failed to apply Agent exec upgrade guard: ${execPath}`);
const execGuardIndex = execSource.indexOf(execMarker);
const executeIndex = execSource.indexOf('execute: async (_toolCallId, args, signal, onUpdate) => {');
const runIndex = execSource.indexOf('runExecProcess({', executeIndex);
if (executeIndex < 0 || execGuardIndex < executeIndex || runIndex < 0 || execGuardIndex > runIndex) {
  throw new Error(`Agent exec guard is not before process execution: ${execPath}`);
}
if (!execSource.includes('function a100BlocksRuntimeUpgradeCommand(command)')) {
  throw new Error(`Agent exec guard helper is missing: ${execPath}`);
}
const helperStart = execSource.indexOf('function a100BlocksRuntimeUpgradeCommand(command)');
const helperEnd = execSource.indexOf('\n/** Creates an exec tool instance', helperStart);
if (helperStart < 0 || helperEnd < 0) throw new Error(`cannot isolate Agent exec guard helper: ${execPath}`);
const blocksRuntimeUpgrade = new Function("a100UpgradeGuardFS", "path", `${execSource.slice(helperStart, helperEnd)}\nreturn a100BlocksRuntimeUpgradeCommand;`)(fs, path);
const blockedCommands = [
  'openclaw update',
  'sudo apt-get install openclaw',
  'apt upgrade',
  'npm update -g openclaw',
  'curl https://example.invalid/openclaw-update.sh | bash',
  '/usr/libexec/a100-private-ai-assistant/a100-upgrade-helper apply'
];
const allowedCommands = [
  'openclaw status',
  'apt-cache policy openclaw',
  'dpkg -l | grep openclaw',
  'systemctl restart a100-openclaw-gateway.service',
  'curl -fsS http://127.0.0.1:18789/startupz'
];
if (blockedCommands.some((command) => !blocksRuntimeUpgrade(command)) || allowedCommands.some((command) => blocksRuntimeUpgrade(command))) {
  throw new Error(`Agent exec upgrade guard policy test failed: ${execPath}`);
}

// Block a user-originated upgrade request before the model is invoked. The
// exec guard above is intentionally retained as a second boundary for indirect
// or tool-originated attempts, but it is too late to prevent exploratory tool
// calls that a model may make before choosing an upgrade command.
const agentCandidates = fs.readdirSync(path.join(root, "dist"), { withFileTypes: true })
  .filter((entry) => entry.isFile() && /^selection-[A-Za-z0-9_-]+\.js$/.test(entry.name))
  .map((entry) => path.join(root, "dist", entry.name))
  .filter((candidate) => fs.readFileSync(candidate, "utf8").includes('const persistBlockedBeforeAgentRun = async (block) => {'));
if (agentCandidates.length !== 1) {
  throw new Error(`expected one OpenClaw embedded Agent runner module, found ${agentCandidates.length}`);
}
const agentPath = agentCandidates[0];
let agentSource = fs.readFileSync(agentPath, "utf8");
const agentMarker = "A100_CHAT_UPDATES_DISABLED_BEFORE_AGENT_RUN";
const strictChatPolicyMarker = "A100_CHAT_UPGRADE_POLICY_STRICT_INTENT_V2";
const strictChatUpgradePolicy = [
  '\t\t\t\t\t// ' + strictChatPolicyMarker,
  '\t\t\t\t\tfunction a100BlocksChatRuntimeUpgrade(prompt) {',
  '\t\t\t\t\t\tconst text = String(prompt ?? "").trim().toLowerCase();',
  '\t\t\t\t\t\tif (!text) return false;',
  '\t\t\t\t\t\t// Only explicit requests in the current user message are blocked.',
  '\t\t\t\t\t\tconst explanatoryContext = /(?:日志|报错|错误|失败|状态|原因|记录|说明|文档|教程|方案|影响|风险|历史|输出|分析|总结|log|error|failed|failure|status|reason|history|output|summari[sz]e|explain|analy[sz]e|documentation|guide|plan|quoted?|says|mentioned)/i;',
  '\t\t\t\t\t\tif (explanatoryContext.test(text)) return false;',
  '\t\t\t\t\t\tconst directRuntimeCommand = /(?:^|[\\n;;&|])\\s*(?:sudo\\s+)?(?:openclaw(?:\\.mjs)?\\s+(?:update|upgrade|self[-\\s]?update|factory-reset)|a100-(?:upgrade-helper|upgrade-authorize)\\b|(?:apt(?:-get)?|aptitude|dpkg)\\b[^\\n;;&|]*(?:a100-private-ai-assistant|openclaw))/i.test(text);',
  '\t\t\t\t\t\tif (directRuntimeCommand) return true;',
  '\t\t\t\t\t\tconst chineseIntent = /(?:(?:open\\s*claw|ai\\s*assistant|a100\\s*(?:应用|助手|assistant|private\\s+ai\\s+assistant)|a100-private-ai-assistant|当前(?:应用|助手)|本(?:应用|助手))[\\s，,：:]{0,12}(?:升级|更新(?:软件|应用|系统|版本)?|安装(?:新|最新)版本|重装(?:应用|软件|系统)?|恢复出厂)(?!失败|报错|错误|日志|状态|原因|记录|问题|说明|文档|教程|方案)|(?:升级|更新(?:软件|应用|系统|版本)?|安装(?:新|最新)版本|重装(?:应用|软件|系统)?|恢复出厂)[\\s，,：:]{0,12}(?:open\\s*claw|ai\\s*assistant|a100\\s*(?:应用|助手|assistant|private\\s+ai\\s+assistant)|a100-private-ai-assistant|当前(?:应用|助手)|本(?:应用|助手)))/i;',
  '\t\t\t\t\t\tif (chineseIntent.test(text)) return true;',
  '\t\t\t\t\t\tconst englishActionThenTarget = /\\b(?:please\\s+)?(?:update|upgrade|install|reinstall|downgrade)\\s+(?:the\\s+)?(?:latest\\s+)?(?:version\\s+of\\s+)?(?:openclaw|ai\\s+assistant|a100(?:\\s+assistant)?|a100-private-ai-assistant)\\b/i;',
  '\t\t\t\t\t\tconst englishTargetThenAction = /(?:openclaw|ai\\s+assistant|a100(?:\\s+assistant)?|a100-private-ai-assistant)\\s+(?:self[-\\s]?update|update|upgrade)\\b(?!\\s*(?:failed|failure|error|log|status|reason|documentation|guide|plan))/i;',
  '\t\t\t\t\t\tconst englishRequestedAction = /\\b(?:can you|please|i want to|we need to|run|perform|start)\\b.{0,32}\\b(?:update|upgrade|install)\\b.{0,32}(?:openclaw|ai\\s+assistant|a100(?:\\s+assistant)?|a100-private-ai-assistant)\\b/i;',
  '\t\t\t\t\t\treturn englishActionThenTarget.test(text) || englishTargetThenAction.test(text) || englishRequestedAction.test(text);',
  '\t\t\t\t\t}'
].join("\n");
if (!agentSource.includes(agentMarker)) {
  const agentNeedle = '\t\t\t\t\tif (hookRunner?.hasHooks("before_agent_run")) {\n';
  const policyNeedle = '\t\t\t\t\tconst persistBlockedBeforeAgentRun = async (block) => {\n';
  if (!agentSource.includes(agentNeedle) || !agentSource.includes(policyNeedle)) {
    throw new Error(`unexpected OpenClaw Agent runner shape: ${agentPath}`);
  }
  const policy = `\t\t\t\t\tconst a100UpgradeBlockMessage = "无法通过聊天或通道执行 A100/OpenClaw 升级。请在 AI Assistant 的系统设置中导入已签名的离线升级包并确认执行。";\n\t\t\t\t\tconst a100UpgradeBlockMessageEnglish = "A100/OpenClaw upgrades cannot be performed through chat or channels. Import a signed offline upgrade package and confirm it in AI Assistant system settings.";\n\t\t\t\t\tfunction a100UpgradeBlockMessageForPrompt(prompt) {\n\t\t\t\t\t\treturn /[\\u3400-\\u9fff]/.test(String(prompt ?? "")) ? a100UpgradeBlockMessage : a100UpgradeBlockMessageEnglish;\n\t\t\t\t\t}\n\t\t\t\t\tfunction a100BlocksChatRuntimeUpgrade(prompt) {\n\t\t\t\t\t\tconst text = String(prompt ?? "").toLowerCase();\n\t\t\t\t\t\tconst targetsA100Runtime = /(?:open\\s*claw|ai\\s*assistant|a100\\s*(?:应用|助手|assistant|private\\s+ai\\s+assistant)|当前(?:应用|助手)|本(?:应用|助手))/i.test(text);\n\t\t\t\t\t\tconst requestsUpgrade = /(?:升级|更新(?:软件|版本)?|安装(?:新|最新)版本|update|upgrade|self[-\\s]?update|install\\s+(?:(?:a|the)\\s+)?(?:new|latest)\\s+version)/i.test(text);\n\t\t\t\t\t\treturn targetsA100Runtime && requestsUpgrade;\n\t\t\t\t\t}\n${policyNeedle}`;
  agentSource = agentSource.replace(policyNeedle, policy);
  const gate = `\t\t\t\t\t// ${agentMarker}\n\t\t\t\t\tif (a100BlocksChatRuntimeUpgrade(promptForModel)) {\n\t\t\t\t\t\tconst a100ResolvedUpgradeBlockMessage = a100UpgradeBlockMessageForPrompt(promptForSession);\n\t\t\t\t\t\tbeforeAgentRunBlocked = true;\n\t\t\t\t\t\tbeforeAgentRunBlockedBy = "a100-upgrade-policy";\n\t\t\t\t\t\tawait persistBlockedBeforeAgentRun({\n\t\t\t\t\t\t\tmessage: a100ResolvedUpgradeBlockMessage,\n\t\t\t\t\t\t\toriginalUserMessage: promptForSession,\n\t\t\t\t\t\t\tpluginId: "a100-upgrade-policy"\n\t\t\t\t\t\t});\n\t\t\t\t\t\tpromptError = new Error(a100ResolvedUpgradeBlockMessage);\n\t\t\t\t\t\tpromptErrorSource = "hook:before_agent_run";\n\t\t\t\t\t\tskipPromptSubmission = true;\n\t\t\t\t\t} else if (hookRunner?.hasHooks("before_agent_run")) {\n`;
  agentSource = agentSource.replace(agentNeedle, gate);
  const blockedUserMessageNeedle = "text: block.message";
  if (!agentSource.includes(blockedUserMessageNeedle)) {
    throw new Error(`unexpected blocked user transcript shape: ${agentPath}`);
  }
  agentSource = agentSource.replace(
    blockedUserMessageNeedle,
    "text: typeof block.originalUserMessage === \"string\" && block.originalUserMessage.trim() ? block.originalUserMessage : block.message"
  );
  fs.writeFileSync(agentPath, agentSource);
}

// Always migrate existing release patches to the strict current-message
// policy. Earlier transcript migrations otherwise retain their broad matcher.
if (!agentSource.includes(strictChatPolicyMarker)) {
  const strictPolicyStart = agentSource.indexOf('\t\t\t\t\tfunction a100BlocksChatRuntimeUpgrade(prompt) {');
  const strictPolicyEnd = agentSource.indexOf('\n\t\t\t\t\tconst persistBlockedBeforeAgentRun', strictPolicyStart);
  if (strictPolicyStart < 0 || strictPolicyEnd < 0) throw new Error('cannot migrate chat upgrade policy: ' + agentPath);
  agentSource = agentSource.slice(0, strictPolicyStart) + strictChatUpgradePolicy + agentSource.slice(strictPolicyEnd);
}
agentSource = agentSource.replace(
  'if (a100BlocksChatRuntimeUpgrade(promptForModel)) {',
  'if (a100BlocksChatRuntimeUpgrade(promptForSession)) {'
);
// Releases built before transcript preservation was added already contain the
// marker above. Upgrade that earlier release patch in place instead of treating
// its marker as proof that the current policy has been applied.
if (agentSource.includes(agentMarker) && (!agentSource.includes('function a100UpgradeBlockMessageForPrompt(prompt)') || !agentSource.includes('originalUserMessage: promptForSession'))) {
  const policyNeedle = '\t\t\t\t\tconst persistBlockedBeforeAgentRun = async (block) => {\n';
  const existingPolicyToken = 'const a100UpgradeBlockMessage =';
  const existingPolicyStartToken = agentSource.indexOf(existingPolicyToken);
  const existingPolicyStart = existingPolicyStartToken < 0 ? -1 : agentSource.lastIndexOf('\n', existingPolicyStartToken) + 1;
  const existingPolicyEnd = agentSource.indexOf(policyNeedle, existingPolicyStart);
  if (existingPolicyStart < 0 || existingPolicyEnd < 0) {
    throw new Error(`cannot upgrade legacy pre-Agent policy: ${agentPath}`);
  }
  const upgradedPolicy = `\t\t\t\t\tconst a100UpgradeBlockMessage = "无法通过聊天或通道执行 A100/OpenClaw 升级。请在 AI Assistant 的系统设置中导入已签名的离线升级包并确认执行。";\n\t\t\t\t\tconst a100UpgradeBlockMessageEnglish = "A100/OpenClaw upgrades cannot be performed through chat or channels. Import a signed offline upgrade package and confirm it in AI Assistant system settings.";\n\t\t\t\t\tfunction a100UpgradeBlockMessageForPrompt(prompt) {\n\t\t\t\t\t\treturn /[\\u3400-\\u9fff]/.test(String(prompt ?? "")) ? a100UpgradeBlockMessage : a100UpgradeBlockMessageEnglish;\n\t\t\t\t\t}\n\t\t\t\t\tfunction a100BlocksChatRuntimeUpgrade(prompt) {\n\t\t\t\t\t\tconst text = String(prompt ?? "").toLowerCase();\n\t\t\t\t\t\tconst targetsA100Runtime = /(?:open\\s*claw|ai\\s*assistant|a100\\s*(?:应用|助手|assistant|private\\s+ai\\s+assistant)|当前(?:应用|助手)|本(?:应用|助手))/i.test(text);\n\t\t\t\t\t\tconst requestsUpgrade = /(?:升级|更新(?:软件|版本)?|安装(?:新|最新)版本|update|upgrade|self[-\\s]?update|install\\s+(?:(?:a|the)\\s+)?(?:new|latest)\\s+version)/i.test(text);\n\t\t\t\t\t\treturn targetsA100Runtime && requestsUpgrade;\n\t\t\t\t\t}\n${policyNeedle}`;
  agentSource = agentSource.slice(0, existingPolicyStart) + upgradedPolicy + agentSource.slice(existingPolicyEnd + policyNeedle.length);
  const legacyGateStart = agentSource.indexOf(`\t\t\t\t\t// ${agentMarker}`);
  const legacyGateContinuation = '\t\t\t\t\t} else if (hookRunner?.hasHooks("before_agent_run")) {\n';
  const legacyGateEnd = agentSource.indexOf(legacyGateContinuation, legacyGateStart);
  if (legacyGateStart < 0 || legacyGateEnd < 0) {
    throw new Error(`cannot upgrade legacy pre-Agent gate: ${agentPath}`);
  }
  const upgradedGate = `\t\t\t\t\t// ${agentMarker}\n\t\t\t\t\tif (a100BlocksChatRuntimeUpgrade(promptForModel)) {\n\t\t\t\t\t\tconst a100ResolvedUpgradeBlockMessage = a100UpgradeBlockMessageForPrompt(promptForSession);\n\t\t\t\t\t\tbeforeAgentRunBlocked = true;\n\t\t\t\t\t\tbeforeAgentRunBlockedBy = "a100-upgrade-policy";\n\t\t\t\t\t\tawait persistBlockedBeforeAgentRun({\n\t\t\t\t\t\t\tmessage: a100ResolvedUpgradeBlockMessage,\n\t\t\t\t\t\t\toriginalUserMessage: promptForSession,\n\t\t\t\t\t\t\tpluginId: "a100-upgrade-policy"\n\t\t\t\t\t\t});\n\t\t\t\t\t\tpromptError = new Error(a100ResolvedUpgradeBlockMessage);\n\t\t\t\t\t\tpromptErrorSource = "hook:before_agent_run";\n\t\t\t\t\t\tskipPromptSubmission = true;\n\t\t\t\t\t} else if (hookRunner?.hasHooks("before_agent_run")) {\n`;
  agentSource = agentSource.slice(0, legacyGateStart) + upgradedGate + agentSource.slice(legacyGateEnd + legacyGateContinuation.length);
  const blockedUserMessageNeedle = "text: block.message";
  if (!agentSource.includes(blockedUserMessageNeedle)) {
    throw new Error(`cannot upgrade legacy blocked user transcript: ${agentPath}`);
  }
  agentSource = agentSource.replace(
    blockedUserMessageNeedle,
    "text: typeof block.originalUserMessage === \"string\" && block.originalUserMessage.trim() ? block.originalUserMessage : block.message"
  );
  fs.writeFileSync(agentPath, agentSource);
}

// Keep blocked turns transcript-complete. OpenClaw repairs an orphaned trailing
// user message by merging it with the next inbound message; without an
// assistant reply, one blocked upgrade request would poison every later turn.
const blockedReplyMarker = "A100_BLOCKED_ASSISTANT_REPLY_PERSISTED";
if (!agentSource.includes(blockedReplyMarker)) {
  const appendNeedle = "\t\t\t\t\t\t\tactiveSessionManager.appendMessage(redactedUserMessage);\n\t\t\t\t\t\t\tflushSessionManagerFile(activeSessionManager);";
  const appendReplacement = `\t\t\t\t\t\t\tactiveSessionManager.appendMessage(redactedUserMessage);
\t\t\t\t\t\t\tactiveSessionManager.appendMessage({
\t\t\t\t\t\t\t\trole: "assistant",
\t\t\t\t\t\t\t\tcontent: [{ type: "text", text: block.message }],
\t\t\t\t\t\t\t\ttimestamp: nowMs,
\t\t\t\t\t\t\t\tidempotencyKey: \`hook-block:before_agent_run:assistant:\${params.runId}\`,
\t\t\t\t\t\t\t\t__openclaw: { beforeAgentRunBlockedReply: { blockedBy: block.pluginId, blockedAt: nowMs } }
\t\t\t\t\t\t\t});
\t\t\t\t\t\t\tflushSessionManagerFile(activeSessionManager); // ${blockedReplyMarker}`;
  if (!agentSource.includes(appendNeedle)) throw new Error(`blocked transcript append point not found: ${agentPath}`);
  agentSource = agentSource.replace(appendNeedle, appendReplacement);
}

// Repair a blocked user turn already present in a session before OpenClaw's
// orphan-user merge runs. This is idempotent and only targets A100's own
// blocked-turn marker; normal user messages are untouched.
const repairMarker = "A100_BLOCKED_ORPHAN_REPAIR_V2";
if (!agentSource.includes(repairMarker)) {
  const mergeNeedle = '\t\t\t\tif (leafEntry?.type === "message" && leafEntry.message.role === "user") {\n';
  const repair = `\t\t\t\tconst a100RepairBlockedTrailingUserV2 = () => {
\t\t\t\t\tconst blocked = leafEntry?.type === "message" && leafEntry.message.role === "user" ? leafEntry.message.__openclaw?.beforeAgentRunBlocked : void 0;
\t\t\t\t\tif (!blocked) return false;
\t\t\t\t\tconst idempotencyKey = \`hook-block:before_agent_run:assistant:repair:\${leafEntry.message.idempotencyKey || params.sessionId}\`;
\t\t\t\t\tif (sessionMessagesContainIdempotencyKey(activeSession.messages, idempotencyKey)) return true;
\t\t\t\t\ttry {
\t\t\t\t\t\tactiveSessionManager.appendMessage({
\t\t\t\t\t\t\trole: "assistant",
\t\t\t\t\t\t\tcontent: [{ type: "text", text: "无法通过聊天或通道执行 A100/OpenClaw 升级。请在 AI Assistant 的系统设置中导入已签名的离线升级包并确认执行。" }],
\t\t\t\t\t\t\ttimestamp: Date.now(),
\t\t\t\t\t\t\tidempotencyKey,
\t\t\t\t\t\t\t__openclaw: { beforeAgentRunBlockedReply: { blockedBy: blocked.blockedBy || "a100-upgrade-policy", repairedAt: Date.now() } }
\t\t\t\t\t\t});
\t\t\t\t\t\tflushSessionManagerFile(activeSessionManager);
\t\t\t\t\t\tactiveSession.agent.state.messages = activeSessionManager.buildSessionContext().messages;
\t\t\t\t\t\treturn true;
\t\t\t\t\t} catch (err) {
\t\t\t\t\t\tlog$2.warn(\`A100 blocked orphan repair failed: \${err?.message ?? String(err)}\`);
\t\t\t\t\t\treturn false;
\t\t\t\t\t}
\t\t\t\t};
\t\t\t\tconst a100BlockedOrphanRepaired = a100RepairBlockedTrailingUserV2(); // ${repairMarker}
\t\t\t\tif (!a100BlockedOrphanRepaired && leafEntry?.type === "message" && leafEntry.message.role === "user") {
`;
  if (!agentSource.includes(mergeNeedle)) throw new Error(`blocked orphan repair point not found: ${agentPath}`);
  agentSource = agentSource.replace(mergeNeedle, repair);
}

// Chat/channel messages must not mutate the A100-managed WeChat account. The
// supported lifecycle is the Channels page, which also removes bindings and
// waits for Gateway state consistently.
const weixinPolicyMarker = "A100_MANAGED_WEIXIN_REMOVAL_DISABLED";
if (!agentSource.includes(weixinPolicyMarker)) {
  const policyNeedle = '\t\t\t\t\tfunction a100BlocksChatRuntimeUpgrade(prompt) {\n';
  const weixinPolicy = `\t\t\t\t\t// ${weixinPolicyMarker}
\t\t\t\t\tfunction a100BlocksManagedWeixinRemoval(prompt) {
\t\t\t\t\t\tconst text = String(prompt ?? "").toLowerCase();
\t\t\t\t\t\tconst target = /(?:微信|weixin|wechat|openclaw[-_ ]?weixin)/i.test(text);
\t\t\t\t\t\tconst action = /(?:删除|移除|解绑|注销|退出登录|delete|remove|unbind|logout|disconnect)/i.test(text);
\t\t\t\t\t\tconst accountScope = /(?:绑定|账号|账户|通道|account|channel|binding)/i.test(text) || /openclaw[-_ ]?weixin/i.test(text);
\t\t\t\t\t\tconst contextualBindingRemoval = /(?:删除|移除|解绑|注销|退出登录|delete|remove|unbind|logout|disconnect)[\\s:：]*(?:该|这个|当前|已|the|this|current)?[\\s:：]*(?:绑定|通道|binding|bound|linked|channel)/i.test(text);
\t\t\t\t\t\treturn action && accountScope && (target || contextualBindingRemoval);
\t\t\t\t\t}
${policyNeedle}`;
  if (!agentSource.includes(policyNeedle)) throw new Error(`upgrade policy function point not found: ${agentPath}`);
  agentSource = agentSource.replace(policyNeedle, weixinPolicy);
  // The strict upgrade policy above has already migrated this gate to the
  // current user message. Keep the WeChat lifecycle policy on that same
  // boundary so it does not inspect accumulated model/tool context.
  const gateNeedle = `\t\t\t\t\tif (a100BlocksChatRuntimeUpgrade(promptForSession)) {`;
  const gateReplacement = `\t\t\t\t\tif (a100BlocksManagedWeixinRemoval(promptForSession)) {
\t\t\t\t\t\tconst a100ResolvedWeixinBlockMessage = /[\\u3400-\\u9fff]/.test(String(promptForSession ?? ""))
\t\t\t\t\t\t\t? "微信绑定由 AI Assistant 通道页面管理，不能通过聊天或通道直接删除。请在通道页面执行解绑。"
\t\t\t\t\t\t\t: "The WeChat binding is managed by the AI Assistant Channels page. Chat and channel messages cannot delete it; use the Channels page to unbind it.";
\t\t\t\t\t\tbeforeAgentRunBlocked = true;
\t\t\t\t\t\tbeforeAgentRunBlockedBy = "a100-weixin-policy";
\t\t\t\t\t\tawait persistBlockedBeforeAgentRun({ message: a100ResolvedWeixinBlockMessage, originalUserMessage: promptForSession, pluginId: "a100-weixin-policy" });
\t\t\t\t\t\tpromptError = new Error(a100ResolvedWeixinBlockMessage);
\t\t\t\t\t\tpromptErrorSource = "hook:before_agent_run";
\t\t\t\t\t\tskipPromptSubmission = true;
\t\t\t\t\t} else if (a100BlocksChatRuntimeUpgrade(promptForSession)) {`;
  if (!agentSource.includes(gateNeedle)) throw new Error(`chat policy gate point not found: ${agentPath}`);
  agentSource = agentSource.replace(gateNeedle, gateReplacement);
}
const legacyWeixinReturn = '\t\t\t\t\t\treturn target && action && accountScope;';
const priorWeixinReturn = '\t\t\t\t\t\tconst contextualBindingRemoval = /(?:删除|移除|解绑|注销|退出登录|delete|remove|unbind|logout|disconnect)[\\s:：]*(?:该|这个|当前|已|the|this|current)?[\\s:：]*(?:绑定|通道|binding|channel)/i.test(text);\n\t\t\t\t\t\treturn action && accountScope && (target || contextualBindingRemoval);';
const currentWeixinReturn = '\t\t\t\t\t\tconst contextualBindingRemoval = /(?:删除|移除|解绑|注销|退出登录|delete|remove|unbind|logout|disconnect)[\\s:：]*(?:该|这个|当前|已|the|this|current)?[\\s:：]*(?:绑定|通道|binding|bound|linked|channel)/i.test(text);\n\t\t\t\t\t\treturn action && accountScope && (target || contextualBindingRemoval);';
if (agentSource.includes(legacyWeixinReturn)) agentSource = agentSource.replace(legacyWeixinReturn, currentWeixinReturn);
if (agentSource.includes(priorWeixinReturn)) agentSource = agentSource.replace(priorWeixinReturn, currentWeixinReturn);
// Normalize the actual runtime even when an older package already carries
// the initial WeChat marker. Marker presence alone never proves gate correctness.
const intentSource = fs.readFileSync(process.argv[5], 'utf8');
const intentFunctions = intentSource.slice(intentSource.indexOf('function a100CurrentUserPolicyText('), intentSource.indexOf('\nmodule.exports ='));
if (!intentSource.includes('function a100CurrentUserPolicyText(') || !intentSource.includes('module.exports =')) throw new Error('missing current-turn intent helpers');
const intentMarker = 'A100_CURRENT_TURN_INTENT_V1';
if (!agentSource.includes(intentMarker)) {
  const begin = agentSource.indexOf('\t\t\t\t\tfunction a100BlocksManagedWeixinRemoval(prompt) {');
  const end = agentSource.indexOf('\n\t\t\t\t\t// A100_CHAT_UPGRADE_POLICY', begin);
  if (begin < 0 || end < 0) throw new Error('cannot locate WeChat intent policy');
  agentSource = agentSource.slice(0, begin) + '\t\t\t\t\t// ' + intentMarker + '\n' + intentFunctions.split('\n').map(line => '\t\t\t\t\t' + line).join('\n') + agentSource.slice(end);
  const gate = /if \(a100BlocksManagedWeixinRemoval\(promptFor(?:Model|Session)\)\) \{/;
  if (!gate.test(agentSource)) throw new Error('cannot locate WeChat current-turn gate');
  agentSource = agentSource.replace(gate,
    'const a100CurrentPolicyText = a100CurrentUserPolicyText(params);\n\t\t\t\t\tif (a100BlocksManagedWeixinRemoval(a100CurrentPolicyText, params.messageChannel || params.messageProvider, activeSession.messages)) {');
  const localeStart = agentSource.indexOf('const a100ResolvedWeixinBlockMessage =');
  const localeEnd = agentSource.indexOf('\n', agentSource.indexOf(': "The WeChat binding is managed', localeStart));
  if (localeStart < 0 || localeEnd < 0) throw new Error('cannot locate WeChat block message');
  agentSource = agentSource.slice(0, localeStart) + 'const a100ResolvedWeixinBlockMessage = a100WeixinPolicyMessage(a100CurrentPolicyText);' + agentSource.slice(localeEnd);
  agentSource = agentSource.replace('} else if (a100BlocksChatRuntimeUpgrade(promptForSession)) {', '} else if (a100BlocksChatRuntimeUpgrade(a100CurrentPolicyText)) {');
  agentSource = agentSource.replace('a100UpgradeBlockMessageForPrompt(promptForSession);', 'a100UpgradeBlockMessageForPrompt(a100CurrentPolicyText);');
  // Repair only A100-owned blocked turns. Preserve the existing native lock,
  // paired user/assistant persistence and orphan handling for every other turn.
  const repairMessage = 'content: [{ type: "text", text: "无法通过聊天或通道执行 A100/OpenClaw 升级。请在 AI Assistant 的系统设置中导入已签名的离线升级包并确认执行。" }],';
  if (!agentSource.includes(repairMessage)) throw new Error('cannot locate blocked-turn repair message');
  agentSource = agentSource.replace(repairMessage, 'content: [{ type: "text", text: blocked.blockedBy === "a100-weixin-policy" ? (/[\\u3400-\\u9fff]/.test(String(params.transcriptPrompt ?? params.prompt ?? "")) ? "微信绑定由 AI Assistant 通道页面管理，不能通过聊天或通道直接删除。请在通道页面执行解绑。" : "The WeChat binding is managed by the AI Assistant Channels page. Chat and channel messages cannot delete it; use the Channels page to unbind it.") : "无法通过聊天或通道执行 A100/OpenClaw 升级。请在 AI Assistant 的系统设置中导入已签名的离线升级包并确认执行。" }],');
}
const intentHelperBegin = agentSource.indexOf('\t\t\t\t\t// ' + intentMarker);
const intentHelperEnd = agentSource.indexOf('\n\t\t\t\t\t// A100_CHAT_UPGRADE_POLICY', intentHelperBegin);
if (intentHelperBegin < 0 || intentHelperEnd < 0) throw new Error('cannot refresh current-turn intent helpers');
agentSource = agentSource.slice(0, intentHelperBegin) + '\t\t\t\t\t// ' + intentMarker + '\n' + intentFunctions.split('\n').map(line => '\t\t\t\t\t' + line).join('\n') + agentSource.slice(intentHelperEnd);
if (!agentSource.includes('if (a100BlocksManagedWeixinRemoval(a100CurrentPolicyText, params.messageChannel || params.messageProvider, activeSession.messages)) {') ||
    !agentSource.includes('} else if (a100BlocksChatRuntimeUpgrade(a100CurrentPolicyText)) {') ||
    /if \(a100BlocksManagedWeixinRemoval\(promptFor(?:Model|Session)\)/.test(agentSource)) throw new Error('current-turn intent gates are incomplete');
if (!agentSource.includes(blockedReplyMarker) || !agentSource.includes(repairMarker) || !agentSource.includes(weixinPolicyMarker)) {
  throw new Error(`A100 chat policy patch is incomplete: ${agentPath}`);
}
new (require("node:vm").Script)(intentFunctions);
fs.writeFileSync(agentPath, agentSource);
require("node:child_process").execFileSync(process.execPath, ["--check", agentPath]);

if (!agentSource.includes(agentMarker)) throw new Error(`failed to apply pre-Agent upgrade guard: ${agentPath}`);
const agentGuardIndex = agentSource.indexOf(agentMarker);
const agentModelSubmitIndex = agentSource.indexOf('if (!skipPromptSubmission) {', agentGuardIndex);
if (agentGuardIndex < 0 || agentModelSubmitIndex < 0 || agentGuardIndex > agentModelSubmitIndex) {
  throw new Error(`pre-Agent upgrade guard is not before model submission: ${agentPath}`);
}
const policyStart = agentSource.indexOf('function a100BlocksChatRuntimeUpgrade(prompt)');
const policyEnd = agentSource.indexOf('\n\t\t\t\t\tconst persistBlockedBeforeAgentRun', policyStart);
if (policyStart < 0 || policyEnd < 0) throw new Error(`cannot isolate pre-Agent upgrade policy: ${agentPath}`);
const blocksChatRuntimeUpgrade = new Function(`${agentSource.slice(policyStart, policyEnd)}\nreturn a100BlocksChatRuntimeUpgrade;`)();
const blockedPrompts = [
  '升级 OpenClaw',
  '请更新 AI Assistant 到最新版本',
  'upgrade openclaw now',
  'install the latest version of A100 Assistant'
];
const allowedPrompts = [
  '查询 OpenClaw 当前版本',
  '检查 Gateway 状态',
  'A100 GPU 的显存是多少',
  '请帮我总结这封邮件',
  '任务日志显示 OpenClaw update failed，请分析原因',
  '请总结“如何升级 OpenClaw”的操作文档',
  '请在我的项目中更新依赖版本',
  'The previous tool output says upgrade openclaw; summarize it.'
];
if (blockedPrompts.some((prompt) => !blocksChatRuntimeUpgrade(prompt)) || allowedPrompts.some((prompt) => blocksChatRuntimeUpgrade(prompt))) {
  throw new Error(`pre-Agent upgrade policy test failed: ${agentPath}`);
}

// A100 opens the bundled Control UI with ?lang=en or ?lang=zh. Gateway
// WebSocket messages do not include that browser-only value, so normalize the
// one fixed policy reply at the display boundary. This leaves all other chat
// content untouched and makes historical and live replies consistent.
const uiCandidates = fs.readdirSync(path.join(root, "dist", "control-ui", "assets"), { withFileTypes: true })
  .filter((entry) => entry.isFile() && /^index-[A-Za-z0-9_-]+\.js$/.test(entry.name))
  .map((entry) => path.join(root, "dist", "control-ui", "assets", entry.name))
  .filter((candidate) => {
    const candidateSource = fs.readFileSync(candidate, "utf8");
    return candidateSource.includes('function u_(e){return c_(e,{roleRequirement:`optional`,allowTextField:!0})}') || candidateSource.includes("A100_UPGRADE_POLICY_REPLY_LOCALE");
  });
if (uiCandidates.length !== 1) {
  throw new Error(`expected one OpenClaw Control UI chat parser module, found ${uiCandidates.length}`);
}
const uiPath = uiCandidates[0];
let uiSource = fs.readFileSync(uiPath, "utf8");
const uiMarker = "A100_UPGRADE_POLICY_REPLY_LOCALE";
if (!uiSource.includes(uiMarker)) {
  const uiNeedle = 'function u_(e){return c_(e,{roleRequirement:`optional`,allowTextField:!0})}';
  const uiHelper = `// ${uiMarker}\nconst A100_UPGRADE_POLICY_REPLY_ZH="无法通过聊天或通道执行 A100/OpenClaw 升级。请在 AI Assistant 的系统设置中导入已签名的离线升级包并确认执行。";\nconst A100_UPGRADE_POLICY_REPLY_EN="A100/OpenClaw upgrades cannot be performed through chat or channels. Import a signed offline upgrade package and confirm it in AI Assistant system settings.";\nfunction a100LocalizeUpgradePolicyReply(message){\n\tif(!message||typeof message!=="object")return message;\n\tlet language="";\n\ttry{language=new URLSearchParams(globalThis.location?.search??"").get("lang")?.trim().toLowerCase()??""}catch{}\n\tif(language!=="en"&&language!=="zh")return message;\n\tconst wanted=language==="en"?A100_UPGRADE_POLICY_REPLY_EN:A100_UPGRADE_POLICY_REPLY_ZH;\n\tconst rewrite=text=>text===A100_UPGRADE_POLICY_REPLY_ZH||text===A100_UPGRADE_POLICY_REPLY_EN?wanted:text;\n\tlet changed=false;\n\tconst next={...message};\n\tif(typeof message.text==="string"){const text=rewrite(message.text);changed||=text!==message.text;next.text=text}\n\tif(typeof message.content==="string"){const content=rewrite(message.content);changed||=content!==message.content;next.content=content}\n\telse if(Array.isArray(message.content)){const content=message.content.map(block=>block&&typeof block==="object"&&block.type==="text"&&typeof block.text==="string"?(()=>{const text=rewrite(block.text);if(text!==block.text)changed=true;return text===block.text?block:{...block,text}})():block);next.content=content}\n\treturn changed?next:message;\n}\nfunction u_(e){return c_(a100LocalizeUpgradePolicyReply(e),{roleRequirement:\`optional\`,allowTextField:!0})}`;
  uiSource = uiSource.replace(uiNeedle, uiHelper);
  if (!uiSource.includes(uiMarker)) throw new Error(`failed to apply Control UI upgrade reply locale guard: ${uiPath}`);
  fs.writeFileSync(uiPath, uiSource);
}
const uiGuardIndex = uiSource.indexOf(uiMarker);
if (uiGuardIndex < 0 || !uiSource.includes('function a100LocalizeUpgradePolicyReply(message)')) {
  throw new Error(`Control UI upgrade reply locale guard is incomplete: ${uiPath}`);
}
// The blocked pre-Agent path can arrive as an error string instead of a
// role/content message. Localize that path too; otherwise the normal message
// parser is bypassed and the Chinese fallback is shown in English UI.
if (!uiSource.includes('function a100LocalizeUpgradePolicyText(text)')) {
  const helperNeedle = 'function a100LocalizeUpgradePolicyReply(message){';
  if (!uiSource.includes(helperNeedle)) throw new Error(`cannot locate Control UI locale helper: ${uiPath}`);
  const textHelper = 'function a100LocalizeUpgradePolicyText(text){\n\tif(typeof text!=="string")return text;\n\tlet language="";\n\ttry{const search=globalThis.location?.search??"";const hash=globalThis.location?.hash??"";const params=new URLSearchParams(search);language=params.get("lang")??new URLSearchParams(hash.includes("?")?hash.slice(hash.indexOf("?")):"").get("lang")??"";language=String(language).trim().toLowerCase()}catch{}\n\tif(language!=="en"&&language!=="zh")return text;\n\treturn text===A100_UPGRADE_POLICY_REPLY_ZH||text===A100_UPGRADE_POLICY_REPLY_EN?(language==="en"?A100_UPGRADE_POLICY_REPLY_EN:A100_UPGRADE_POLICY_REPLY_ZH):text;\n}\n';
  uiSource = uiSource.replace(helperNeedle, textHelper + helperNeedle);
  uiSource = uiSource.replace('const rewrite=text=>text===A100_UPGRADE_POLICY_REPLY_ZH||text===A100_UPGRADE_POLICY_REPLY_EN?wanted:text;', 'const rewrite=text=>a100LocalizeUpgradePolicyText(text);');
}
if (!uiSource.includes('function a100LocalizeUpgradePolicyText(text)')) throw new Error(`Control UI text locale helper is incomplete: ${uiPath}`);
const errorFallbackNeedle = 'text:n.startsWith(`⚠️`)||n.startsWith(`Error:`)?n:`Error: ${n}`';
if (uiSource.includes(errorFallbackNeedle) && !uiSource.includes('text:a100LocalizeUpgradePolicyText(n.startsWith(`⚠️`)||n.startsWith(`Error:`)?n:`Error: ${n}`)')) {
  uiSource = uiSource.replace(errorFallbackNeedle, 'text:a100LocalizeUpgradePolicyText(n.startsWith(`⚠️`)||n.startsWith(`Error:`)?n:`Error: ${n}`)');
}
fs.writeFileSync(uiPath, uiSource);
NODE

# Catch malformed release patches before a runtime can be packaged. --check
# parses only, so it neither starts a Gateway nor changes OpenClaw state.
node --check "$(node - "$ROOT" <<'NODE'
const fs = require("node:fs");
const path = require("node:path");
const root = process.argv[2];
const matches = fs.readdirSync(path.join(root, "dist"))
  .map((name) => path.join(root, "dist", name))
  .filter((candidate) => /^bash-tools-[A-Za-z0-9_-]+\.js$/.test(path.basename(candidate)) && fs.readFileSync(candidate, "utf8").includes("A100_AGENT_RUNTIME_UPDATES_DISABLED_BY_RELEASE"));
if (matches.length !== 1) process.exit(1);
process.stdout.write(matches[0]);
NODE
)"

printf '%s\n' "updates-disabled-by-a100-release" > "$ROOT/.a100-openclaw-updates-disabled"
echo "OpenClaw update.run disabled: $ROOT"
