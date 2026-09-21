#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEPS="$ROOT/.deps/openclaw/linux-arm64"
RELEASE_DIR="${RELEASE_DIR:-$ROOT/release/sta100-release-arm64}"

if [[ ! -d "$DEPS" && -d "$ROOT/openclaw/node_modules" ]]; then
  DEPS="$ROOT/openclaw/node_modules"
elif [[ ! -d "$DEPS" ]]; then
  "$ROOT/scripts/prepare-openclaw-deps.sh" arm64
fi
GOOS=linux GOARCH=arm64 CGO_ENABLED=0 \
  OPENCLAW_NODE_MODULES_DIR="$DEPS" \
  STA100_OPEN_BROWSER=0 STA100_DEPLOY_START=0 \
  RELEASE_DIR="$RELEASE_DIR" \
  "$ROOT/scripts/deploy-local-release.sh"
OPENCLAW_NODE_MODULES_DIR="$RELEASE_DIR/openclaw/node_modules" \
  "$ROOT/scripts/verify-architecture.sh" arm64 "$RELEASE_DIR"
echo "ARM64 release: $RELEASE_DIR"
