#!/usr/bin/env bash
set -euo pipefail

# Install OpenClaw's platform-specific dependency tree without changing the
# shared source checkout. The source tree may currently contain dependencies
# copied from an ARM target, so every target gets an explicit destination.
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TARGET="${1:-amd64}"
case "$TARGET" in
  amd64|x64) CPU="x64"; TARGET="amd64" ;;
  arm64|aarch64) CPU="arm64"; TARGET="arm64" ;;
  *) echo "usage: $0 {amd64|arm64}" >&2; exit 2 ;;
esac

OPENCLAW_DIR="$ROOT/openclaw"
DEST="$ROOT/.deps/openclaw/linux-$TARGET"
command -v pnpm >/dev/null 2>&1 || { echo "pnpm is required" >&2; exit 1; }
[[ -f "$OPENCLAW_DIR/pnpm-lock.yaml" ]] || { echo "missing OpenClaw lockfile" >&2; exit 1; }
mkdir -p "$ROOT/.deps/openclaw"
if [[ -e "$DEST" && ! -d "$DEST" ]]; then
  echo "dependency destination is not a directory: $DEST" >&2
  exit 1
fi

STAGE="$(mktemp -d "$ROOT/.tmp.openclaw-$TARGET.XXXXXX")"
cleanup() { rm -rf "$STAGE"; }
trap cleanup EXIT

# Install in a complete temporary source copy. A modules-dir install in this
# workspace creates links back to the checkout, which would break after the
# release directory is moved to another machine.
echo "staging OpenClaw sources for linux-$TARGET dependency installation"
if command -v rsync >/dev/null 2>&1; then
  rsync -a --exclude '.git' --exclude 'node_modules' --exclude 'linux-amd64' --exclude 'linux-arm64' \
    --exclude '.artifacts' --exclude 'downloads' --exclude 'runtime' --exclude 'backups' \
    "$OPENCLAW_DIR/" "$STAGE/openclaw/"
else
  echo "rsync is required to prepare isolated OpenClaw dependencies" >&2
  exit 1
fi

echo "installing OpenClaw dependencies for linux-$TARGET"
(cd "$STAGE/openclaw" && pnpm install --frozen-lockfile --filter openclaw... --config.node-linker=hoisted \
  --os=linux --cpu="$CPU" --ignore-scripts --fetch-timeout=300000)

# The Matrix crypto package downloads a prebuilt addon from GitHub in its
# postinstall hook without a usable timeout. It can stall provisioning for an
# indefinite period. Seed the matching host addon from the imported runtime
# when available; Matrix itself remains optional until that addon is present.
if [[ "$TARGET" == "amd64" ]]; then
  matrix_dir="$STAGE/openclaw/node_modules/@matrix-org/matrix-sdk-crypto-nodejs"
  matrix_name="matrix-sdk-crypto.linux-x64-gnu.node"
  matrix_source="$OPENCLAW_DIR/node_modules/@matrix-org/matrix-sdk-crypto-nodejs/$matrix_name"
  if [[ -d "$matrix_dir" && ! -f "$matrix_dir/$matrix_name" && -f "$matrix_source" ]]; then
    cp "$matrix_source" "$matrix_dir/$matrix_name"
    printf '%s' "$(node -p "require('$matrix_dir/package.json').version")" > "$matrix_dir/$matrix_name.version"
    echo "seeded Matrix x86_64 crypto addon from the imported runtime"
  fi
fi

case "$TARGET" in
  amd64) required="$STAGE/openclaw/node_modules/@esbuild/linux-x64/bin/esbuild" ;;
  arm64) required="$STAGE/openclaw/node_modules/@esbuild/linux-arm64/bin/esbuild" ;;
esac
[[ -x "$required" ]] || { echo "missing expected target binary: $required" >&2; exit 1; }
if [[ -d "$DEST" ]]; then
  backup="$DEST.incomplete-$(date +%Y%m%d-%H%M%S)"
  mv "$DEST" "$backup"
  echo "preserved previous dependency directory: $backup"
fi
mv "$STAGE/openclaw/node_modules" "$DEST"
[[ -d "$DEST" ]] || { echo "dependency installation did not create $DEST" >&2; exit 1; }
echo "$DEST"
