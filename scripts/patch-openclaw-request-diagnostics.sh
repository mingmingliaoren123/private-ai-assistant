#!/usr/bin/env bash
set -euo pipefail
ROOT="${1:?usage: patch-openclaw-request-diagnostics.sh <openclaw-package-root>}"
node - "$ROOT" <<'NODE'
const fs = require('node:fs'), path = require('node:path');
const root = path.resolve(process.argv[2]), dist = path.join(root, 'dist');
if (JSON.parse(fs.readFileSync(path.join(root, 'package.json'))).version !== '2026.6.8') throw Error('unsupported diagnostic version');
if (!fs.existsSync(path.join(root, 'scripts/request-diagnostics.cjs'))) throw Error('missing request diagnostic runtime');
const names = fs.readdirSync(dist), edits = [];
function patch(pattern, anchor, replacement, marker) {
  const files = names.filter(name => pattern.test(name)).map(name => path.join(dist, name))
    .filter(file => fs.readFileSync(file, 'utf8').includes(marker) || fs.readFileSync(file, 'utf8').includes(anchor));
  if (files.length !== 1) throw Error('unexpected diagnostic insertion point: ' + marker);
  const file = files[0]; let source = fs.readFileSync(file, 'utf8');
  if (!source.includes(marker)) {
    if (source.split(anchor).length !== 2) throw Error('ambiguous diagnostic insertion point: ' + marker);
    source = 'import a100RequestDiagnostics from "../scripts/request-diagnostics.cjs";\n' + source.replace(anchor, replacement);
  }
  edits.push([file, source]);
}
patch(/^selection-.*\.js$/,
  'return a100ResourceNotices.monitorRun(params, ()=>a100RunEmbeddedAttemptWithResourceMonitor(params));',
  '// A100_REQUEST_MODEL_DIAGNOSTICS\n\treturn a100RequestDiagnostics.model({...params,authProfileId:resolveAttemptStreamAuthProfileId(params)},()=>a100ResourceNotices.monitorRun(params, ()=>a100RunEmbeddedAttemptWithResourceMonitor(params)));',
  'A100_REQUEST_MODEL_DIAGNOSTICS');
patch(/^agent-tools.before-tool-call-.*\.js$/,
  'effectiveParams => execute(toolCallId, effectiveParams, signal, onUpdate)',
  'effectiveParams => a100RequestDiagnostics.tool({toolName:normalizedToolName,ctx},()=>execute(toolCallId, effectiveParams, signal, onUpdate)) /* A100_REQUEST_TOOL_DIAGNOSTICS */',
  'A100_REQUEST_TOOL_DIAGNOSTICS');
for (const [file, source] of edits) {
  fs.writeFileSync(file + '.a100-diagnostics-tmp', source, { mode: fs.statSync(file).mode });
  fs.renameSync(file + '.a100-diagnostics-tmp', file);
}
for (const [file] of edits) require('node:child_process').execFileSync(process.execPath, ['--check', file]);
console.log('A100 passive request diagnostics patched: ' + root);
NODE
