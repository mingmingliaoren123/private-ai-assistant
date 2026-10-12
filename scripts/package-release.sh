#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$ROOT/scripts/version.sh"
VERSION="$(a100_project_version "$ROOT")"
RELEASE_DIR="${RELEASE_DIR:-$ROOT/release/sta100-release}"
ARCHIVE_NAME="${ARCHIVE_NAME:-a100-private-ai-assistant-${VERSION}-linux-arm64-$(date +%Y%m%d-%H%M%S).tar.gz}"
ARCHIVE_PATH="${ARCHIVE_PATH:-$ROOT/release/$ARCHIVE_NAME}"
REBUILD_RELEASE="${STA100_PACKAGE_REBUILD_RELEASE:-1}"

require_file() {
  [[ -e "$1" ]] || { echo "missing required path: $1" >&2; exit 1; }
}

if [[ "$REBUILD_RELEASE" == "1" ]]; then
  ARM_NODE_MODULES="${OPENCLAW_NODE_MODULES_DIR:-$ROOT/.deps/openclaw/linux-arm64}"
  [[ -d "$ARM_NODE_MODULES" ]] || "$ROOT/scripts/prepare-openclaw-deps.sh" arm64
  STA100_DEPLOY_START=0 STA100_OPEN_BROWSER=0 GOOS=linux GOARCH=arm64 \
    OPENCLAW_NODE_MODULES_DIR="$ARM_NODE_MODULES" \
    RELEASE_DIR="$RELEASE_DIR" "$ROOT/scripts/deploy-local-release.sh"
fi

require_file "$RELEASE_DIR/bin/sta100-web"
require_file "$RELEASE_DIR/bin/himalaya"
require_file "$RELEASE_DIR/openclaw/bin/openclaw"
require_file "$RELEASE_DIR/scripts/sta100.sh"
OPENCLAW_NODE_MODULES_DIR="$RELEASE_DIR/openclaw/node_modules" \
  "$ROOT/scripts/verify-architecture.sh" arm64 "$RELEASE_DIR" >/dev/null

mkdir -p "$(dirname "$ARCHIVE_PATH")"
rm -f "$ARCHIVE_PATH"

RELEASE_PARENT="$(cd "$RELEASE_DIR/.." && pwd)"
RELEASE_NAME="$(basename "$RELEASE_DIR")"

tar -C "$RELEASE_PARENT" \
  --exclude="$RELEASE_NAME/data/*" \
  --exclude="$RELEASE_NAME/logs/*" \
  --exclude="$RELEASE_NAME/.run/*" \
  --exclude="$RELEASE_NAME/openclaw/downloads" \
  --exclude="$RELEASE_NAME/openclaw/runtime" \
  --exclude="$RELEASE_NAME/openclaw/backups" \
  --exclude="$RELEASE_NAME/openclaw/.git" \
  --exclude="$RELEASE_NAME/openclaw/.artifacts" \
  --transform "s|^$RELEASE_NAME|a100-private-ai-assistant|" \
  -czf "$ARCHIVE_PATH" \
  "$RELEASE_NAME/bin" \
  "$RELEASE_NAME/assets" \
  "$RELEASE_NAME/apps" \
  "$RELEASE_NAME/runtime" \
  "$RELEASE_NAME/preinstalled-channel-plugins" \
  "$RELEASE_NAME/openclaw" \
  "$RELEASE_NAME/scripts" \
  "$RELEASE_NAME/README-DEPLOY.md"

echo "$ARCHIVE_PATH"
