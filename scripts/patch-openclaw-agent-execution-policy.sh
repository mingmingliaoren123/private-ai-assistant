#!/usr/bin/env bash
set -euo pipefail

# Keep the pinned vendor changes at narrow shared seams. The implementation
# and all adjustable parameters live outside vendor bundles.
ROOT="${1:?usage: patch-openclaw-agent-execution-policy.sh <openclaw-package-root>}"
node - "$ROOT" <<'NODE'
const fs = require('node:fs'), path = require('node:path');
const root = path.resolve(process.argv[2]);
if (JSON.parse(fs.readFileSync(path.join(root, 'package.json'))).version !== '2026.6.8') throw new Error('unsupported OpenClaw execution policy version');
if (!fs.existsSync(path.join(root, 'scripts/agent-execution-policy.cjs'))) throw new Error('missing A100 execution policy runtime');
const dist = path.join(root, 'dist');
const names = fs.readdirSync(dist);
function find(pattern, anchor) {
  const files = names.filter(n => pattern.test(n)).map(n => path.join(dist, n)).filter(p => fs.readFileSync(p, 'utf8').includes(anchor));
  if (files.length !== 1) throw new Error(`expected one module for ${anchor}; got ${files.length}`);
  return files[0];
}
const importLine = 'import a100AgentExecutionPolicy from "../scripts/agent-execution-policy.cjs";\n';
const edits = [];
function patch(file, marker, anchor, replacement, imports = '', preparations = []) {
  let s = fs.readFileSync(file, 'utf8');
  if (!s.includes(marker)) {
    if (s.split(anchor).length !== 2) throw new Error(`unexpected execution policy insertion point: ${file}`);
    s = s.replace(anchor, replacement);
    for (const [before, after] of preparations) {
      if (s.split(before).length !== 2) throw new Error(`unexpected native preparation point: ${file}`);
      s = s.replace(before, after);
    }
    if (!s.includes(importLine)) s = importLine + s;
    s = imports + s;
  }
  if (!s.includes(marker) || !s.includes(importLine)) throw new Error(`incomplete execution policy: ${file}`);
  edits.push([file, s]);
}
const registry = find(/^bash-process-registry-.*\.js$/, 'function getSession(id)');
const analysis = find(/^exec-approvals-analysis-.*\.js$/, 'function analyzeShellCommand(');
const shell = find(/^shell-wrapper-resolution-.*\.js$/, 'function splitShellArgs(');
const delivery = find(/^task-registry-delivery-runtime-.*\.js$/, 'export { sendMessage }');
const tools = find(/^agent-tools.before-tool-call-.*\.js$/, 'function wrapToolWithBeforeToolCallHook(');
const marker = 'A100_SHARED_TASK_EXECUTION_POLICY';
const execute = '\t\t\t\tconst result = await execute(toolCallId, executeParams, signal, onUpdate);';
patch(tools, marker, execute,
  '\t\t\t\t// ' + marker + '\n\t\t\t\tconst result = await a100AgentExecutionPolicy.runTool({toolName: normalizedToolName, params: executeParams, ctx, signal}, effectiveParams => execute(toolCallId, effectiveParams, signal, onUpdate));',
  `import { s as a100GetTrackedProcess } from "./${path.basename(registry)}";\nimport { n as a100AnalyzeCommand } from "./${path.basename(analysis)}";\nimport { k as a100SplitShellArgs } from "./${path.basename(shell)}";\n` +
  'a100AgentExecutionPolicy.configure({gateway:(...args)=>callGatewayTool(...args),getProcess:a100GetTrackedProcess, analyzeCommand:command=>a100AnalyzeCommand({command}), splitArgs:a100SplitShellArgs,\n' +
  `notify:async params=>{const {sendMessage}=await import("./${path.basename(delivery)}");return sendMessage({...params,bestEffort:true,queuePolicy:"best_effort"});}});\n`,
  [['\t\t\texecuteParams = tool.finalizeBeforeToolCallParams?.(executeParams, preparedParams) ?? executeParams;',
    '\t\t\texecuteParams = a100AgentExecutionPolicy.prepareParams(toolName, executeParams);\n\t\t\texecuteParams = tool.finalizeBeforeToolCallParams?.(executeParams, preparedParams) ?? executeParams;']]);
// Refresh already-patched release copies as well as clean dependency copies.
const toolEdit = edits.find(([file]) => file === tools);
toolEdit[1] = toolEdit[1].replace('a100AgentExecutionPolicy.configure({getProcess:', 'a100AgentExecutionPolicy.configure({gateway:(...args)=>callGatewayTool(...args),getProcess:')
  .replace('params: executeParams, ctx}, effectiveParams', 'params: executeParams, ctx, signal}, effectiveParams');
if (!toolEdit[1].includes('gateway:(...args)=>callGatewayTool(...args)') || !toolEdit[1].includes('params: executeParams, ctx, signal}')) throw new Error('missing package approval integration');
const prompt = find(/^system-prompt-config-.*\.js$/, 'function buildAgentSystemPrompt(params) {');
const promptAnchor = '\tif (extraSystemPrompt) {\n';
patch(prompt, 'A100_SHARED_EXECUTION_PROMPT', promptAnchor,
  '\t// A100_SHARED_EXECUTION_PROMPT\n\tlines.push(...a100AgentExecutionPolicy.buildPromptLines());\n' + promptAnchor);
const runner = find(/^selection-.*\.js$/, 'async function runEmbeddedAttempt(params) {');
const runAnchor = 'async function runEmbeddedAttempt(params) {\n';
patch(runner, 'A100_SHARED_EXECUTION_RUN', runAnchor,
  runAnchor + '\t// A100_SHARED_EXECUTION_RUN\n\ta100AgentExecutionPolicy.registerRun(params, params.prompt);\n');
const runnerFinishAnchor = '\t} finally {\n\t\tremoveExternalAbortSignalListener?.();';
const runnerEditIndex = edits.findIndex(([file]) => file === runner);
let runnerSource = runnerEditIndex >= 0 ? edits[runnerEditIndex][1] : fs.readFileSync(runner, 'utf8');
if (!runnerSource.includes('A100_SHARED_EXECUTION_FINISH')) {
  if (runnerSource.split(runnerFinishAnchor).length !== 2) throw new Error(`unexpected run finalizer insertion point: ${runner}`);
  runnerSource = runnerSource.replace(runnerFinishAnchor,
    '\t} finally {\n\t\t// A100_SHARED_EXECUTION_FINISH\n\t\ta100AgentExecutionPolicy.finishRun(params);\n\t\tremoveExternalAbortSignalListener?.();');
}
if (!runnerSource.includes('A100_SHARED_EXECUTION_FINISH') || !runnerSource.includes('a100AgentExecutionPolicy.finishRun(params);')) throw new Error(`incomplete execution policy finalizer: ${runner}`);
if (runnerEditIndex >= 0) edits[runnerEditIndex][1] = runnerSource;
else edits.push([runner, runnerSource]);
const subagent = find(/^openclaw-tools-.*\.js$/, 'async function spawnSubagentDirect(params, ctx) {');
const childAnchor = '\tconst childSessionKey = `agent:${targetAgentId}:subagent:${crypto.randomUUID()}`;\n';
patch(subagent, 'A100_SHARED_EXECUTION_CHILD', childAnchor,
  childAnchor + '\t// A100_SHARED_EXECUTION_CHILD\n\ta100AgentExecutionPolicy.bindChild(childSessionKey);\n');
// Validate all insertion points before modifying any module. Rename breaks
// hard links, so dependency caches cannot be changed through release copies.
for (const [file, source] of edits) {
  const tmp = file + '.a100-policy-tmp';
  fs.writeFileSync(tmp, source, {mode:fs.statSync(file).mode});
  fs.renameSync(tmp, file);
}
for (const [file] of edits) require('node:child_process').execFileSync(process.execPath, ['--check',file]);
console.log('A100 shared Agent execution policy patched: ' + root);
NODE
