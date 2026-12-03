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

check_file "$RELEASE_DIR/bin/a100-web"
check_file "$RELEASE_DIR/bin/a100-log"
check_file "$RELEASE_DIR/bin/a100-upgrade-helper"
check_file "$RELEASE_DIR/bin/a100-upgrade-authorize"
check_file "$RELEASE_DIR/bin/himalaya"
host_arch="$(uname -m)"
case "$TARGET:$host_arch" in
  amd64:x86_64|amd64:amd64|arm64:aarch64|arm64:arm64)
    "$RELEASE_DIR/bin/himalaya" --version 2>/dev/null | grep -q '^himalaya v2\.1\.0 ' || {
      echo "unexpected Himalaya version: $RELEASE_DIR/bin/himalaya" >&2
      exit 1
    }
    ;;
  *)
    strings "$RELEASE_DIR/bin/himalaya" 2>/dev/null | grep -F 'v2.1.0' >/dev/null || {
      echo "unexpected Himalaya version marker: $RELEASE_DIR/bin/himalaya" >&2
      exit 1
    }
    ;;
esac
check_no_portable_link_placeholders "$RELEASE_DIR/openclaw/node_modules"
node "$ROOT/scripts/patch-openclaw-brave-search.mjs" "$RELEASE_DIR/openclaw" --check
for builtin_plugin in minimax deepseek telegram; do
  manifest="$RELEASE_DIR/openclaw/dist/extensions/$builtin_plugin/openclaw.plugin.json"
  [[ -f "$manifest" ]] || { echo "missing bundled OpenClaw plugin: $manifest" >&2; exit 1; }
done
for channel_plugin in feishu openclaw-weixin wecom-openclaw-plugin whatsapp; do
  manifest="$RELEASE_DIR/preinstalled-channel-plugins/$channel_plugin/openclaw.plugin.json"
  [[ -f "$manifest" ]] || { echo "missing preinstalled channel plugin: $manifest" >&2; exit 1; }
done
whatsapp_plugin="$RELEASE_DIR/openclaw/dist/extensions/whatsapp"
[[ -f "$whatsapp_plugin/node_modules/baileys/package.json" ]] || {
  echo "bundled WhatsApp dependencies are unavailable: $whatsapp_plugin/node_modules" >&2
  exit 1
}
[[ "$(realpath -e "$whatsapp_plugin/node_modules/openclaw" 2>/dev/null || true)" == "$(realpath -e "$RELEASE_DIR/openclaw")" ]] || {
  echo "bundled WhatsApp cannot resolve openclaw/plugin-sdk without modifying the installation" >&2
  exit 1
}
for dependency in \
  "$RELEASE_DIR/preinstalled-channel-plugins/openclaw-weixin/node_modules/qrcode-terminal/package.json" \
  "$RELEASE_DIR/preinstalled-channel-plugins/wecom-openclaw-plugin/node_modules/@wecom/aibot-node-sdk/package.json"; do
  [[ -f "$dependency" ]] || { echo "missing bundled channel dependency: $dependency" >&2; exit 1; }
done
check_no_portable_link_placeholders "$RELEASE_DIR/preinstalled-channel-plugins/openclaw-weixin/node_modules"
check_no_portable_link_placeholders "$RELEASE_DIR/preinstalled-channel-plugins/wecom-openclaw-plugin/node_modules"

modules="${OPENCLAW_NODE_MODULES_DIR:-$RELEASE_DIR/openclaw/node_modules}"
[[ -d "$modules" ]] || { echo "missing OpenClaw node_modules: $modules" >&2; exit 1; }
case "$TARGET" in
  arm64)
    for path in \
      "$modules/@lydell/node-pty/prebuilds/linux-arm64/pty.node" \
      "$modules/tree-sitter-bash/prebuilds/linux-arm64/tree-sitter-bash.node"; do
      if [[ -e "$path" ]]; then check_file "$path"; else echo "skip optional artifact: $path"; fi
    done
    ;;
  amd64)
    for path in \
      "$modules/@lydell/node-pty/prebuilds/linux-x64/pty.node" \
      "$modules/tree-sitter-bash/prebuilds/linux-x64/tree-sitter-bash.node"; do
      if [[ -e "$path" ]]; then check_file "$path"; else echo "skip optional artifact: $path"; fi
    done
    ;;
esac
echo "architecture verification passed for linux-$TARGET"
