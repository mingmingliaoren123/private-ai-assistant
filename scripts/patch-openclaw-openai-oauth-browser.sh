#!/usr/bin/env bash
set -euo pipefail

# OpenClaw 2026.6.8 normally opens OAuth URLs through xdg-open.  A100 injects
# an absolute, OAuth-only launcher into the device-code command environment so
# ARM systems consistently use Chromium without changing the desktop default.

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
  if grep -q 'async function resolveBrowserOpenCommand()' "$path"; then TARGETS+=("$path"); fi
done < <(find "$ROOT/dist" -maxdepth 1 -type f -name 'browser-open-*.js' -print)
[[ "${#TARGETS[@]}" -eq 1 ]] || {
  echo "expected one OpenClaw browser-open module, found ${#TARGETS[@]}" >&2
  exit 1
}

node - "${TARGETS[0]}" <<'NODE'
const fs = require("node:fs");
const target = process.argv[2];
let source = fs.readFileSync(target, "utf8");
const marker = "A100_OPENAI_OAUTH_CHROMIUM_LAUNCHER";
if (!source.includes(marker)) {
  const needle = "async function resolveBrowserOpenCommand() {\n\tconst platform = process.platform;\n";
  if (!source.includes(needle)) {
    throw new Error(`unexpected OpenClaw browser-open module shape: ${target}`);
  }
  const replacement = `${needle}\t// ${marker}\n\t// This environment variable is supplied only to A100's OpenAI device-code\n\t// login child process. It is intentionally ignored for all normal OpenClaw\n\t// commands, channels, and dashboard links.\n\tconst a100OpenAIOAuthBrowser = process.env.A100_OPENAI_OAUTH_BROWSER;\n\tif (platform === "linux" && typeof a100OpenAIOAuthBrowser === "string" && path.isAbsolute(a100OpenAIOAuthBrowser)) return {\n\t\targv: [a100OpenAIOAuthBrowser],\n\t\tcommand: a100OpenAIOAuthBrowser\n\t};\n`;
  source = source.replace(needle, replacement);
  fs.writeFileSync(target, source);
}
if (!source.includes(marker)) throw new Error(`failed to apply OAuth browser launcher: ${target}`);
const markerIndex = source.indexOf(marker);
const commandIndex = source.indexOf('async function resolveBrowserOpenCommand()');
const xdgOpenIndex = source.indexOf('detectBinary("xdg-open")', commandIndex);
if (markerIndex < commandIndex || xdgOpenIndex < 0 || markerIndex > xdgOpenIndex) {
  throw new Error(`OAuth browser launcher is not before xdg-open: ${target}`);
}
NODE
