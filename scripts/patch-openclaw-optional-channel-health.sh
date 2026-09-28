#!/usr/bin/env bash
set -euo pipefail

# OpenClaw 2026.06.08 treats an enabled but not-yet-linked optional account as
# unhealthy. That makes /readyz fail and causes the channel health monitor to
# restart the account forever. Keep this narrowly scoped to the explicit
# unlinked state; disconnected or stale linked accounts still use native
# recovery behavior.
ROOT_DIR="${1:-}"
if [[ -z "$ROOT_DIR" || ! -d "$ROOT_DIR/dist" ]]; then
  echo "usage: $0 <openclaw-package-root>" >&2
  exit 2
fi

policy_file="$(find "$ROOT_DIR/dist" -maxdepth 1 -type f -name 'channel-health-policy-*.js' -print -quit)"
readiness_file="$(rg -l --max-count 1 'function shouldIgnoreReadinessFailure' "$ROOT_DIR/dist" --glob '*.js' | head -n 1 || true)"
if [[ -z "$policy_file" || -z "$readiness_file" ]]; then
  echo "OpenClaw channel health files were not found under $ROOT_DIR" >&2
  exit 1
fi

if ! rg -q 'linked !== true && \(snapshot.statusState === "not-linked"' "$policy_file"; then
  POLICY_FILE="$policy_file" node <<'NODE'
const fs = require('fs');
const file = process.env.POLICY_FILE;
let source = fs.readFileSync(file, 'utf8');
const marker = 'function isManagedAccount(snapshot) {\n\treturn snapshot.enabled !== false && snapshot.configured !== false;\n}\n';
const addition = `${marker}function isUnlinkedAccount(snapshot) {\n\treturn snapshot.enabled !== false && snapshot.configured !== false && snapshot.linked !== true && (snapshot.statusState === "not-linked" || snapshot.lastError === "not linked");\n}\n`;
if (!source.includes('function isUnlinkedAccount(snapshot) {')) {
  if (!source.includes(marker)) throw new Error(`unexpected OpenClaw health policy format: ${file}`);
  source = source.replace(marker, addition);
} else {
  source = source.replace('snapshot.linked === false && (snapshot.statusState === "not-linked"', 'snapshot.linked !== true && (snapshot.statusState === "not-linked"');
}
if (!source.includes('if (isUnlinkedAccount(snapshot))')) {
  const needle = 'function evaluateChannelHealth(snapshot, policy) {\n\tif (!isManagedAccount(snapshot)) return {';
  const replacement = 'function evaluateChannelHealth(snapshot, policy) {\n\tif (isUnlinkedAccount(snapshot)) return {\n\t\thealthy: true,\n\t\treason: "unlinked"\n\t};\n\tif (!isManagedAccount(snapshot)) return {';
  if (!source.includes(needle)) throw new Error(`unexpected OpenClaw health evaluator format: ${file}`);
  source = source.replace(needle, replacement);
}
fs.writeFileSync(file, source);
NODE
fi

if ! rg -q 'health\.reason === "unlinked"' "$readiness_file"; then
  READINESS_FILE="$readiness_file" node <<'NODE'
const fs = require('fs');
const file = process.env.READINESS_FILE;
let source = fs.readFileSync(file, 'utf8');
const needle = 'if (health.reason === "unmanaged" || health.reason === "stale-socket") return true;';
const replacement = 'if (health.reason === "unmanaged" || health.reason === "stale-socket" || health.reason === "unlinked") return true;';
if (!source.includes(needle)) throw new Error(`unexpected OpenClaw readiness format: ${file}`);
source = source.replace(needle, replacement);
fs.writeFileSync(file, source);
NODE
fi

echo "patched optional unlinked channel health: $ROOT_DIR"
