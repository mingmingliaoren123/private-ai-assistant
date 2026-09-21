#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEPS="$ROOT/.deps/openclaw/linux-amd64"
RELEASE_DIR="${RELEASE_DIR:-$ROOT/release/sta100-dev-amd64}"

if [[ ! -d "$DEPS" ]]; then
  "$ROOT/scripts/prepare-openclaw-deps.sh" amd64
fi
GOOS=linux GOARCH=amd64 CGO_ENABLED=0 \
  OPENCLAW_NODE_MODULES_DIR="$DEPS" \
  STA100_OPEN_BROWSER="${STA100_OPEN_BROWSER:-0}" \
  STA100_DEPLOY_START="${STA100_DEPLOY_START:-1}" \
  STA100_SKIP_CLAWS_MAIL=0 \
  RELEASE_DIR="$RELEASE_DIR" \
  "$ROOT/scripts/deploy-local-release.sh"
echo "x86 development release: $RELEASE_DIR"
