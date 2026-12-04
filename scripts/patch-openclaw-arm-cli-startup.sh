#!/usr/bin/env bash
set -euo pipefail

# Avoid ARM-only cold-start work for the read-only `agents list` command. The
# legacy migration preflight remains enabled whenever genuine legacy inputs
# exist; a modern stateDir/agents directory by itself is not a legacy input.
ROOT="${1:-}"
[[ -n "$ROOT" && -d "$ROOT/dist" ]] || { echo "usage: $0 <openclaw-package-root>" >&2; exit 2; }
ROOT="$(cd "$ROOT" && pwd)"
VERSION="$(node -p "require('$ROOT/package.json').version" 2>/dev/null || true)"
[[ "$VERSION" == "2026.6.8" ]] || {
  echo "refusing to patch unsupported OpenClaw version: ${VERSION:-unknown}" >&2
  exit 1
}

node - "$ROOT" <<'NODE'
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(process.argv[2]);
const dist = path.join(root, 'dist');
const files = (pattern) => fs.readdirSync(dist, {withFileTypes:true})
  .filter((entry) => entry.isFile() && pattern.test(entry.name))
  .map((entry) => path.join(dist, entry.name));
const guards = files(/^config-guard-[A-Za-z0-9_-]+\.js$/)
  .filter((file) => fs.readFileSync(file, 'utf8').includes('function hasLegacyStateMigrationInputs()'));
if (guards.length !== 1) throw new Error(`expected one OpenClaw config guard, found ${guards.length}`);

const file = guards[0];
let source = fs.readFileSync(file, 'utf8');
const marker = 'A100_ARM_AGENT_LIST_LEGACY_MIGRATION_GATE';
if (!source.includes(marker)) {
  const legacyAgentsDir = '\t\tpath.join(stateDir, "agents"),\n';
  if ((source.match(/path\.join\(stateDir, "agents"\)/g) || []).length !== 1 || !source.includes(legacyAgentsDir)) {
    throw new Error(`unexpected OpenClaw legacy state detector shape: ${file}`);
  }
  source = source.replace(legacyAgentsDir, '');

  const functionPattern = /function shouldRunStateMigrationOnlyWithLegacyInputs\(commandPath\) \{\n[\s\S]*?\n\}/;
  const found = source.match(functionPattern);
  if (!found || !found[0].includes('commandName === "agent"')) {
    throw new Error(`unexpected OpenClaw migration preflight gate: ${file}`);
  }
  const replacement = `function shouldRunStateMigrationOnlyWithLegacyInputs(commandPath) {
\tconst commandName = commandPath[0];
\tconst subcommandName = commandPath[1];
\t// ${marker}: only pay the migration-preflight cost if actual legacy state is present.
\tconst isReadOnlyAgentsList = commandName === "agents" && subcommandName === "list";
\treturn commandName === "agent" || commandName === "status" || commandName === "tasks" && (subcommandName === void 0 || ALLOWED_INVALID_TASK_SUBCOMMANDS.has(subcommandName)) || isReadOnlyAgentsList;
}`;
  source = source.replace(functionPattern, replacement);

  const deferredPreflightPattern = /if \(!preflightSnapshot && !didRunDoctorConfigFlow && shouldConsiderStateMigration && requiresLegacyStateInput && snapshot\.valid && snapshotHasConfiguredSessionStore\(snapshot\)\) \{/g;
  const deferredMatches = source.match(deferredPreflightPattern) || [];
  if (deferredMatches.length !== 1) throw new Error(`unexpected OpenClaw deferred migration preflight count: ${deferredMatches.length}`);
  source = source.replace(deferredPreflightPattern, 'if (!preflightSnapshot && !didRunDoctorConfigFlow && shouldConsiderStateMigration && requiresLegacyStateInput && !(commandPath[0] === "agents" && commandPath[1] === "list") && snapshot.valid && snapshotHasConfiguredSessionStore(snapshot)) {');
  fs.writeFileSync(file, source);
}

const patched = fs.readFileSync(file, 'utf8');
const gate = patched.match(/function shouldRunStateMigrationOnlyWithLegacyInputs\(commandPath\) \{\n[\s\S]*?\n\}/)?.[0] || '';
const detector = patched.match(/function hasLegacyStateMigrationInputs\(\) \{\n[\s\S]*?\n\}/)?.[0] || '';
if (!gate.includes(marker) || !gate.includes('commandName === "agents" && subcommandName === "list"') || gate.includes('return false;')) {
  throw new Error(`ARM agents-list migration gate is incomplete: ${file}`);
}
if (!patched.includes('requiresLegacyStateInput && !(commandPath[0] === "agents" && commandPath[1] === "list")')) {
  throw new Error(`ARM agents-list deferred preflight bypass is incomplete: ${file}`);
}
if (detector.includes('path.join(stateDir, "agents")')) {
  throw new Error(`modern agents state directory is still treated as legacy input: ${file}`);
}
NODE

CHECK_FILE="$(node -e 'const fs=require("node:fs"),p=require("node:path"),d=process.argv[1];const a=fs.readdirSync(d).filter(n=>/^config-guard-[A-Za-z0-9_-]+\.js$/.test(n));if(a.length!==1)process.exit(2);process.stdout.write(p.join(d,a[0]))' "$ROOT/dist")"
[[ -n "$CHECK_FILE" && -f "$CHECK_FILE" ]] || { echo "OpenClaw config guard is missing" >&2; exit 1; }
node --check "$CHECK_FILE" </dev/null
echo "ARM read-only agents-list startup path patched: $ROOT"
