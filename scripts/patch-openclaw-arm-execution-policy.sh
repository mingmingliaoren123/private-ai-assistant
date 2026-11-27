#!/usr/bin/env bash
set -euo pipefail

# Add ARM efficiency guidance at the shared native prompt renderer. Keep
# command execution, tool permissions and the subagent admission code intact.
ROOT="${1:-}"
[[ -n "$ROOT" && -d "$ROOT/dist" ]] || { echo "usage: $0 <openclaw-package-root>" >&2; exit 2; }
node - "$ROOT" <<'NODE'
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(process.argv[2]);
if (JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version !== '2026.6.8') {
  throw new Error('unsupported OpenClaw version for ARM execution policy');
}
if (!fs.existsSync(path.join(root, 'scripts/arm-execution-policy.cjs'))) throw new Error('missing ARM execution policy helper');
const candidates = fs.readdirSync(path.join(root, 'dist'))
  .filter(name => /^system-prompt-config-[A-Za-z0-9_-]+\.js$/.test(name))
  .map(name => path.join(root, 'dist', name))
  .filter(file => fs.readFileSync(file, 'utf8').includes('function buildAgentSystemPrompt(params) {'));
if (candidates.length !== 1) throw new Error(`expected one shared prompt renderer, found ${candidates.length}`);
const file = candidates[0];
let source = fs.readFileSync(file, 'utf8');
const marker = 'A100_ARM_EXECUTION_EFFICIENCY';
const policyImport = 'import a100ArmExecutionPolicy from "../scripts/arm-execution-policy.cjs";\n';
const insertion = '\t// ' + marker + '\n\tlines.push(...a100ArmExecutionPolicy.buildPromptLines());\n';
const anchor = '\tif (extraSystemPrompt) {\n';
if (!source.includes(marker)) {
  if (source.split(anchor).length !== 2) throw new Error('unexpected shared prompt insertion point');
  source = policyImport + source.replace(anchor, insertion + anchor);
}
if (!source.includes(policyImport) || !source.includes(insertion)) throw new Error('incomplete ARM execution policy patch');
fs.writeFileSync(file, source);

// A confirmed running process may legitimately be quiet for many long polls.
// Exclude only that result from no-progress evidence; retain native handling
// for errors, finished/missing sessions and rapid zero-timeout polling.
const loopCandidates = fs.readdirSync(path.join(root, 'dist'))
  .filter(name => /^tool-loop-detection-[A-Za-z0-9_-]+\.js$/.test(name))
  .map(name => path.join(root, 'dist', name))
  .filter(file => fs.readFileSync(file, 'utf8').includes('function hashToolOutcome(toolName, params, result, error) {'));
if (loopCandidates.length !== 1) throw new Error(`expected one native loop detector, found ${loopCandidates.length}`);
const loopFile = loopCandidates[0];
let loopSource = fs.readFileSync(loopFile, 'utf8');
const loopMarker = 'A100_ARM_ACTIVE_PROCESS_WAIT';
const loopAnchor = '\tif (isLoopVetoResult(details)) return { resultHash: void 0 };\n';
const loopInsertion = '\t// ' + loopMarker + '\n\tif (a100ArmExecutionPolicy.isActiveProcessWait(toolName, params, result)) return { resultHash: void 0 };\n';
if (!loopSource.includes(loopMarker)) {
  if (loopSource.split(loopAnchor).length !== 2) throw new Error('unexpected native loop outcome insertion point');
  loopSource = policyImport + loopSource.replace(loopAnchor, loopAnchor + loopInsertion);
}
if (!loopSource.includes(policyImport) || !loopSource.includes(loopInsertion)) throw new Error('incomplete ARM active process wait guard');
fs.writeFileSync(loopFile, loopSource);
NODE
echo "ARM execution efficiency policy patched: $ROOT"
