#!/usr/bin/env bash
set -euo pipefail

# The mailbox bridge is intentionally independent of OpenClaw's dependency
# tree. OpenClaw upgrades may remove imapflow or mailparser without affecting
# the bridge's public contract.
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SOURCE="$ROOT/runtime/sta100-mail-deps"
DEST="$ROOT/.deps/sta100-mail"

command -v npm >/dev/null 2>&1 || { echo "npm is required to prepare STA100 mail dependencies" >&2; exit 1; }
[[ -f "$SOURCE/package.json" && -f "$SOURCE/package-lock.json" ]] || {
  echo "missing STA100 mail dependency manifest or lockfile" >&2
  exit 1
}

STAGE="$(mktemp -d "$ROOT/.tmp.sta100-mail.XXXXXX")"
cleanup() { rm -rf "$STAGE"; }
trap cleanup EXIT
cp "$SOURCE/package.json" "$SOURCE/package-lock.json" "$STAGE/"
(cd "$STAGE" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund)

mkdir -p "$ROOT/.deps"
rm -rf "$DEST"
mkdir -p "$DEST"
mv "$STAGE/node_modules" "$DEST/node_modules"
echo "$DEST"
