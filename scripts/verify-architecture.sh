#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TARGET="${1:-arm64}"
RELEASE_DIR="${2:-$ROOT/release/sta100-release}"
case "$TARGET" in
  arm64|aarch64) pattern='ARM aarch64' ;;
  amd64|x64) pattern='x86-64' ;;
  *) echo "usage: $0 {amd64|arm64} [release-dir]" >&2; exit 2 ;;
esac

command -v file >/dev/null 2>&1 || { echo "file command is required" >&2; exit 1; }
check_file() {
  local path="$1"
  [[ -f "$path" ]] || { echo "missing artifact: $path" >&2; exit 1; }
  local info
  info="$(file -b "$path")"
  grep -Eq "$pattern" <<<"$info" || { echo "architecture mismatch: $path ($info)" >&2; exit 1; }
  echo "ok: $path ($info)"
}

check_no_portable_link_placeholders() {
  local tree="$1"
  [[ -d "$tree" ]] || return 0
  while IFS= read -r -d '' path; do
    if grep -a -q '^IntxLNK' "$path" 2>/dev/null; then
      echo "unrepaired portable symlink placeholder: $path" >&2
      return 1
    fi
  done < <(find "$tree" -type f -size -128c -print0)
}

check_file "$RELEASE_DIR/bin/sta100-web"
[[ -x "$RELEASE_DIR/bin/sta100-mail" ]] || { echo "missing artifact: $RELEASE_DIR/bin/sta100-mail" >&2; exit 1; }
check_no_portable_link_placeholders "$RELEASE_DIR/openclaw/node_modules"
check_no_portable_link_placeholders "$RELEASE_DIR/apps/claws-mail"
for channel_plugin in feishu; do
  manifest="$RELEASE_DIR/openclaw/extensions/$channel_plugin/openclaw.plugin.json"
  [[ -f "$manifest" ]] || { echo "missing bundled channel plugin: $manifest" >&2; exit 1; }
done
for channel_plugin in openclaw-weixin wecom-openclaw-plugin; do
  manifest="$RELEASE_DIR/preinstalled-channel-plugins/$channel_plugin/openclaw.plugin.json"
  [[ -f "$manifest" ]] || { echo "missing preinstalled channel plugin: $manifest" >&2; exit 1; }
done
for dependency in \
  "$RELEASE_DIR/preinstalled-channel-plugins/openclaw-weixin/node_modules/qrcode-terminal/package.json" \
  "$RELEASE_DIR/preinstalled-channel-plugins/wecom-openclaw-plugin/node_modules/@wecom/aibot-node-sdk/package.json"; do
  [[ -f "$dependency" ]] || { echo "missing bundled channel dependency: $dependency" >&2; exit 1; }
done
check_no_portable_link_placeholders "$RELEASE_DIR/preinstalled-channel-plugins/openclaw-weixin/node_modules"
check_no_portable_link_placeholders "$RELEASE_DIR/preinstalled-channel-plugins/wecom-openclaw-plugin/node_modules"
if [[ -f "$RELEASE_DIR/apps/claws-mail/3.17.5/usr/bin/claws-mail" ]]; then
  check_file "$RELEASE_DIR/apps/claws-mail/3.17.5/usr/bin/claws-mail"
fi

modules="${OPENCLAW_NODE_MODULES_DIR:-$RELEASE_DIR/openclaw/node_modules}"
[[ -d "$modules" ]] || { echo "missing OpenClaw node_modules: $modules" >&2; exit 1; }
case "$TARGET" in
  arm64)
    for path in \
      "$modules/@esbuild/linux-arm64/bin/esbuild" \
      "$modules/@img/sharp-linux-arm64/lib/sharp-linux-arm64-0.35.4.node" \
      "$modules/onnxruntime-node/bin/napi-v3/linux/arm64/onnxruntime_binding.node" \
      "$modules/node-pty/prebuilds/linux-arm64/pty.node"; do
      check_file "$path"
    done
    ;;
  amd64)
    for path in \
      "$modules/@esbuild/linux-x64/bin/esbuild" \
      "$modules/@img/sharp-linux-x64/lib/sharp-linux-x64-0.35.4.node" \
      "$modules/onnxruntime-node/bin/napi-v3/linux/x64/onnxruntime_binding.node" \
      "$modules/node-pty/prebuilds/linux-x64/pty.node"; do
      check_file "$path"
    done
    ;;
esac
echo "architecture verification passed for linux-$TARGET"
