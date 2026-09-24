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

node - "${TARGETS[0]}" "${CLI_TARGETS[0]}" <<'NODE'
const fs = require("node:fs");
const gatewayPath = process.argv[2];
const cliPath = process.argv[3];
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
NODE

printf '%s\n' "updates-disabled-by-a100-release" > "$ROOT/.a100-openclaw-updates-disabled"
echo "OpenClaw update.run disabled: $ROOT"
