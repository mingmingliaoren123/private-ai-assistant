#!/usr/bin/env bash
set -euo pipefail

# Prepare the production-only dependency tree for the pinned OpenClaw npm
# release. The source checkout is deliberately not used as a pnpm workspace:
# that was the source of the multi-gigabyte contaminated dependency trees.
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TARGET="${1:-amd64}"
case "$TARGET" in
  amd64|x64) CPU="x64"; TARGET="amd64" ;;
  arm64|aarch64) CPU="arm64"; TARGET="arm64" ;;
  *) echo "usage: $0 {amd64|arm64}" >&2; exit 2 ;;
esac

VERSION="${OPENCLAW_VERSION:-2026.6.8}"
DEST="$ROOT/.deps/openclaw/linux-$TARGET"
PACKAGE_DEST="$ROOT/.deps/openclaw/package-linux-$TARGET"
command -v npm >/dev/null 2>&1 || { echo "npm is required" >&2; exit 1; }
mkdir -p "$ROOT/.deps/openclaw"

STAGE="$(mktemp -d "$ROOT/.tmp.openclaw-$TARGET.XXXXXX")"
cleanup() { rm -rf "$STAGE"; }
trap cleanup EXIT

echo "installing production OpenClaw $VERSION dependencies for linux-$TARGET"
npm install --prefix "$STAGE" "openclaw@$VERSION" --omit=dev --ignore-scripts \
  --os=linux --cpu="$CPU" --no-audit --no-fund --package-lock=false

PACKAGE="$STAGE/node_modules/openclaw"
[[ -f "$PACKAGE/openclaw.mjs" ]] || { echo "OpenClaw package was not installed" >&2; exit 1; }
[[ "$(node -p "require('$PACKAGE/package.json').version")" == "$VERSION" ]] || {
  echo "unexpected OpenClaw version in production install" >&2
  exit 1
}
[[ -d "$PACKAGE/node_modules" ]] || { echo "missing nested production dependencies" >&2; exit 1; }

rm -rf "$DEST"
mv "$PACKAGE/node_modules" "$DEST"
rm -rf "$PACKAGE_DEST"
mkdir -p "$PACKAGE_DEST"
cp -a "$PACKAGE/." "$PACKAGE_DEST/"
rm -rf "$PACKAGE_DEST/node_modules"

# Keep optional enabled-but-unlinked channels from making the bundled Gateway
# permanently unready or triggering a health-monitor restart loop.
"$ROOT/scripts/patch-openclaw-optional-channel-health.sh" "$PACKAGE_DEST"
"$ROOT/scripts/patch-openclaw-token-plan-limit.sh" "$PACKAGE_DEST"
node "$ROOT/scripts/patch-openclaw-brave-search.mjs" "$PACKAGE_DEST"
if [[ "$TARGET" == arm64 ]]; then
  "$ROOT/scripts/patch-openclaw-arm-cli-startup.sh" "$PACKAGE_DEST"
  "$ROOT/scripts/patch-openclaw-openai-oauth-browser.sh" "$PACKAGE_DEST"
fi

# npm packages may carry every desktop/CPU prebuild inside one package even
# when npm was given --os/--cpu. Remove only unambiguously foreign prebuilds;
# JavaScript, WASM, and the selected Linux target remain untouched.
prune_foreign_prebuilds() {
  local tree="$1"
  if [[ "$TARGET" == amd64 ]]; then
    rm -rf \
      "$tree/@lydell/node-pty-linux-arm64" \
      "$tree/@lydell/node-pty-darwin-arm64" \
      "$tree/@lydell/node-pty-darwin-x64" \
      "$tree/@lydell/node-pty-win32-arm64" \
      "$tree/@lydell/node-pty-win32-x64" \
      "$tree/sqlite-vec-linux-arm64" "$tree/sqlite-vec-darwin-arm64" \
      "$tree/sqlite-vec-darwin-x64" "$tree/sqlite-vec-windows-x64" \
      "$tree/tree-sitter-bash/prebuilds/linux-arm64" \
      "$tree/tree-sitter-bash/prebuilds/darwin-arm64" \
      "$tree/tree-sitter-bash/prebuilds/darwin-x64" \
      "$tree/tree-sitter-bash/prebuilds/win32-arm64" \
      "$tree/tree-sitter-bash/prebuilds/win32-x64" \
      "$tree/@earendil-works/pi-tui/native/darwin" \
      "$tree/@earendil-works/pi-tui/native/win32"
  else
    rm -rf \
      "$tree/@lydell/node-pty-linux-x64" \
      "$tree/@lydell/node-pty-darwin-arm64" \
      "$tree/@lydell/node-pty-darwin-x64" \
      "$tree/@lydell/node-pty-win32-arm64" \
      "$tree/@lydell/node-pty-win32-x64" \
      "$tree/sqlite-vec-linux-x64" "$tree/sqlite-vec-darwin-arm64" \
      "$tree/sqlite-vec-darwin-x64" "$tree/sqlite-vec-windows-x64" \
      "$tree/tree-sitter-bash/prebuilds/linux-x64" \
      "$tree/tree-sitter-bash/prebuilds/darwin-arm64" \
      "$tree/tree-sitter-bash/prebuilds/darwin-x64" \
      "$tree/tree-sitter-bash/prebuilds/win32-arm64" \
      "$tree/tree-sitter-bash/prebuilds/win32-x64" \
      "$tree/@earendil-works/pi-tui/native/darwin" \
      "$tree/@earendil-works/pi-tui/native/win32"
  fi
}
prune_foreign_prebuilds "$DEST"
[[ -d "$DEST" ]] || { echo "dependency installation did not create $DEST" >&2; exit 1; }
ln -sfn . "$DEST/node_modules"
printf '%s\n' "$VERSION" > "$DEST/.openclaw-version"
du -sh "$DEST" >&2
echo "$DEST"
