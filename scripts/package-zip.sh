#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$ROOT/scripts/version.sh"
VERSION="$(a100_project_version "$ROOT")"
RELEASE_DIR="${RELEASE_DIR:-$ROOT/release/sta100-release}"
ARCHIVE_PATH="${ARCHIVE_PATH:-$ROOT/release/a100-private-ai-assistant-${VERSION}-linux-arm64.zip}"
REBUILD_RELEASE="${STA100_PACKAGE_REBUILD_RELEASE:-0}"

if [[ "$REBUILD_RELEASE" == "1" ]]; then
  ARM_NODE_MODULES="${OPENCLAW_NODE_MODULES_DIR:-$ROOT/.deps/openclaw/linux-arm64}"
  [[ -d "$ARM_NODE_MODULES" ]] || "$ROOT/scripts/prepare-openclaw-deps.sh" arm64
  STA100_DEPLOY_START=0 STA100_OPEN_BROWSER=0 GOOS=linux GOARCH=arm64 \
    OPENCLAW_NODE_MODULES_DIR="$ARM_NODE_MODULES" \
    RELEASE_DIR="$RELEASE_DIR" \
    "$ROOT/scripts/deploy-local-release.sh"
fi

[[ -x "$RELEASE_DIR/bin/sta100-web" ]] || { echo "missing deployed release: $RELEASE_DIR" >&2; exit 1; }
[[ -x "$RELEASE_DIR/bin/himalaya" ]] || { echo "missing bundled Himalaya CLI: $RELEASE_DIR/bin/himalaya" >&2; exit 1; }
OPENCLAW_NODE_MODULES_DIR="$RELEASE_DIR/openclaw/node_modules" \
  "$ROOT/scripts/verify-architecture.sh" arm64 "$RELEASE_DIR" >/dev/null
[[ -x "$RELEASE_DIR/scripts/launch-a100.sh" ]] || install -m 0755 "$ROOT/scripts/launch-a100.sh" "$RELEASE_DIR/scripts/launch-a100.sh"
install -m 0755 "$ROOT/scripts/install-desktop-entry.sh" "$RELEASE_DIR/scripts/install-desktop-entry.sh"
mkdir -p "$(dirname "$ARCHIVE_PATH")"
rm -f "$ARCHIVE_PATH"

PARENT="$(dirname "$RELEASE_DIR")"
NAME="$(basename "$RELEASE_DIR")"
cd "$PARENT"
# Feed an explicit list to zip. This avoids recursive traversal/symlink
# expansion by zip -r while still including the complete bundled dependency
# tree.
find "$NAME/bin" "$NAME/assets" "$NAME/apps" "$NAME/runtime" "$NAME/scripts" \
  "$NAME/openclaw" "$NAME/preinstalled-channel-plugins" \
  -path "$NAME/openclaw/.git" -prune -o \
  -path "$NAME/openclaw/test" -prune -o \
  -path "$NAME/openclaw/qa" -prune -o \
  -path "$NAME/openclaw/.github" -prune -o \
  -path "$NAME/openclaw/.vscode" -prune -o \
  -path "$NAME/openclaw/downloads" -prune -o \
  -path "$NAME/openclaw/runtime" -prune -o \
  -path "$NAME/openclaw/backups" -prune -o \
  -path "$NAME/data" -prune -o \
  -path "$NAME/logs" -prune -o \
  -path "$NAME/.run" -prune -o \
  -path "$NAME/Mail" -prune -o \
  -print | zip -0 -y -q -@ "$ARCHIVE_PATH"
echo "$ARCHIVE_PATH"
