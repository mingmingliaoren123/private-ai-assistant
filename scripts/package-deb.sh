#!/usr/bin/env bash
set -euo pipefail

# Build an installable ARM64 Debian package from the current repository.
# Node.js is intentionally not bundled; the generated package declares the
# supported Node.js runtime as a Debian dependency.

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VERSION="${A100_VERSION:-1.0.0}"
ARCH="${A100_DEB_ARCH:-arm64}"
PKG_NAME="a100-private-ai-assistant"
OUT_DIR="${A100_DEB_OUT_DIR:-$ROOT/release}"
WORK_DIR="${A100_DEB_WORK_DIR:-$(mktemp -d "$ROOT/.tmp/deb.XXXXXX")}"
STAGE="$WORK_DIR/root"
DEB_PATH="$OUT_DIR/${PKG_NAME}_${VERSION}_${ARCH}.deb"

cleanup() {
  if [[ "${A100_DEB_KEEP_WORK:-0}" != "1" ]]; then
    rm -rf "$WORK_DIR"
  else
    echo "kept build workspace: $WORK_DIR"
  fi
}
trap cleanup EXIT

require_path() { [[ -e "$1" ]] || { echo "missing required path: $1" >&2; exit 1; }; }

mkdir -p "$STAGE/opt/$PKG_NAME" "$STAGE/var/lib/$PKG_NAME" "$STAGE/usr/share/applications" "$STAGE/usr/share/icons/hicolor/128x128/apps" "$OUT_DIR"

echo "building latest repository code..."
ARM_NODE_MODULES="${OPENCLAW_NODE_MODULES_DIR:-$ROOT/.deps/openclaw/linux-arm64}"
if [[ ! -d "$ARM_NODE_MODULES" && -d "$ROOT/openclaw/node_modules" ]]; then
  ARM_NODE_MODULES="$ROOT/openclaw/node_modules"
fi
STA100_DEPLOY_START=0 STA100_OPEN_BROWSER=0 GOOS=linux GOARCH=arm64 \
  A100_VERSION="$VERSION" \
  OPENCLAW_NODE_MODULES_DIR="$ARM_NODE_MODULES" \
  RELEASE_DIR="$WORK_DIR/release" \
  "$ROOT/scripts/deploy-local-release.sh" >/dev/null

RELEASE="$WORK_DIR/release"
require_path "$RELEASE/bin/sta100-web"
require_path "$RELEASE/openclaw/package.json"
require_path "$RELEASE/openclaw/dist"
require_path "$RELEASE/apps/claws-mail"
OPENCLAW_NODE_MODULES_DIR="$RELEASE/openclaw/node_modules" \
  "$ROOT/scripts/verify-architecture.sh" arm64 "$RELEASE" >/dev/null

echo "staging OpenClaw production files..."
STAGE_OPENCLAW="$STAGE/opt/$PKG_NAME/openclaw"
mkdir -p "$STAGE_OPENCLAW"
rsync -a --delete \
  --exclude '.git' --exclude 'node_modules' --exclude 'test' --exclude 'qa' \
  --exclude 'docs' --exclude '.github' --exclude '.vscode' \
  "$RELEASE/openclaw/" "$STAGE_OPENCLAW/"
# OpenClaw creates a fresh agent workspace from these files. They are runtime
# assets (not optional documentation): without them a new chat fails with
# "Missing workspace template: AGENTS.md". Keep only the template directory.
require_path "$RELEASE/openclaw/docs/reference/templates/AGENTS.md"
mkdir -p "$STAGE_OPENCLAW/docs/reference/templates"
cp -a "$RELEASE/openclaw/docs/reference/templates/." "$STAGE_OPENCLAW/docs/reference/templates/"
if [[ -d "$RELEASE/openclaw/node_modules" ]]; then
  # Hard-link the already validated dependency tree instead of making another
  # multi-gigabyte copy. dpkg will archive the staged files normally.
  cp -al "$RELEASE/openclaw/node_modules" "$STAGE_OPENCLAW/node_modules"
else
  echo "missing validated OpenClaw node_modules in release" >&2
  exit 1
fi
cp -a "$RELEASE/bin" "$STAGE/opt/$PKG_NAME/"
cp -a "$RELEASE/assets" "$STAGE/opt/$PKG_NAME/"
cp -a "$RELEASE/runtime" "$STAGE/opt/$PKG_NAME/"
cp -a "$RELEASE/scripts" "$STAGE/opt/$PKG_NAME/"
# Provider plugins are built as offline archives at the release root. Keep
# them beside the portable state directory so model setup never needs npm or
# network access on the ARM target.
if [[ -d "$RELEASE/offline-provider-plugins" ]]; then
  cp -a "$RELEASE/offline-provider-plugins" "$STAGE/opt/$PKG_NAME/"
else
  echo "missing offline provider plugin archives in release" >&2
  exit 1
fi
# Weixin and WeCom are complete offline profile extensions. Keep their
# dependency trees outside OpenClaw's compiled bundled-extension directory;
# bootstrap-state.sh installs them into data/openclaw-state/extensions before
# every cold Gateway start.
require_path "$RELEASE/preinstalled-channel-plugins/openclaw-weixin/node_modules"
require_path "$RELEASE/preinstalled-channel-plugins/wecom-openclaw-plugin/node_modules"
cp -al "$RELEASE/preinstalled-channel-plugins" "$STAGE/opt/$PKG_NAME/"
install -m 0755 "$ROOT/scripts/launch-a100.sh" "$STAGE/opt/$PKG_NAME/scripts/launch-a100.sh"
cp -a "$RELEASE/apps" "$STAGE/opt/$PKG_NAME/"
install -m 0755 "$RELEASE/scripts/sta100.sh" "$STAGE/opt/$PKG_NAME/scripts/sta100.sh"
cp "$ROOT/logo.jpeg" "$STAGE/opt/$PKG_NAME/assets/logo.jpeg"

cat > "$STAGE/usr/share/applications/a100-private-ai-assistant.desktop" <<EOF
[Desktop Entry]
Name=A100 Private AI Assistant
Comment=Local AI assistant and OpenClaw manager
Exec=/opt/$PKG_NAME/scripts/launch-a100.sh
Icon=a100-private-ai-assistant
Terminal=false
Type=Application
Categories=Office;Network;
EOF
cp "$ROOT/logo.jpeg" "$STAGE/usr/share/icons/hicolor/128x128/apps/a100-private-ai-assistant.jpeg"

mkdir -p "$STAGE/DEBIAN"
cat > "$STAGE/DEBIAN/control" <<EOF
Package: $PKG_NAME
Version: $VERSION
Section: net
Priority: optional
Architecture: $ARCH
Maintainer: A100
Depends: nodejs (>= 22.22.3)
Description: A100 Private AI Assistant
 Local A100 configuration UI with bundled OpenClaw and Claws Mail.
 Node.js is provided by the target system and is not bundled.
EOF
# Do not list the state directory as a dpkg conffile.  conffiles must contain
# regular files; declaring a directory makes dpkg try to hash it during
# configure and fails with "cannot compute MD5 hash ... Is a directory".
cat > "$STAGE/DEBIAN/postinst" <<'EOF'
#!/bin/sh
set -e

APP_ROOT=/opt/a100-private-ai-assistant
SERVICE_STATE_DIR=/var/lib/a100-private-ai-assistant
SERVICE_USER_FILE="$SERVICE_STATE_DIR/service-user"

# dpkg runs maintainer scripts as root, while the gateway must own the same
# portable state used by the desktop-launched configuration UI. Prefer an
# explicit user, then sudo/loginctl information, and finally a normal account.
is_human_user() {
  candidate="$1"
  [ -n "$candidate" ] || return 1
  [ "$candidate" != root ] || return 1
  entry=$(getent passwd "$candidate" 2>/dev/null || true)
  [ -n "$entry" ] || return 1
  uid=$(printf '%s' "$entry" | awk -F: '{print $3}')
  shell=$(printf '%s' "$entry" | awk -F: '{print $7}')
  [ "${uid:-0}" -ge 1000 ] 2>/dev/null || return 1
  [ "$shell" != /usr/sbin/nologin ] && [ "$shell" != /bin/false ]
}

active_desktop_user() {
  command -v loginctl >/dev/null 2>&1 || return 1
  for session in $(loginctl list-sessions --no-legend 2>/dev/null | awk '{print $1}'); do
    [ "$(loginctl show-session "$session" -p Active --value 2>/dev/null || true)" = yes ] || continue
    session_type=$(loginctl show-session "$session" -p Type --value 2>/dev/null || true)
    [ "$session_type" = x11 ] || [ "$session_type" = wayland ] || continue
    candidate=$(loginctl show-session "$session" -p Name --value 2>/dev/null || true)
    if is_human_user "$candidate"; then
      printf '%s\n' "$candidate"
      return 0
    fi
  done
  return 1
}

service_user="${STA100_SERVICE_USER:-}"
if ! is_human_user "$service_user"; then service_user="${SUDO_USER:-}"; fi
if ! is_human_user "$service_user" && [ -r "$SERVICE_USER_FILE" ]; then
  service_user=$(sed -n '1p' "$SERVICE_USER_FILE" 2>/dev/null || true)
fi
if ! is_human_user "$service_user"; then
  service_user=$(active_desktop_user || true)
fi
if ! is_human_user "$service_user" && command -v systemctl >/dev/null 2>&1; then
  service_user=$(systemctl show sta100-openclaw-gateway.service -p User --value 2>/dev/null || true)
fi
if ! is_human_user "$service_user"; then
  service_user=$(getent passwd 2>/dev/null | awk -F: '$3 >= 1000 && $7 != "/usr/sbin/nologin" && $7 != "/bin/false" {print $1; exit}')
fi

install -d -m 0755 "$SERVICE_STATE_DIR"
install -d -m 0755 "$APP_ROOT/data" "$APP_ROOT/logs" "$APP_ROOT/.run"
install -d -m 0700 "$APP_ROOT/data/claws-mail" "$APP_ROOT/data/claws-mail/home"
if is_human_user "$service_user"; then
  service_home=$(getent passwd "$service_user" | awk -F: '{print $6}')
  printf '%s\n' "$service_user" >"$SERVICE_USER_FILE"
  chmod 0644 "$SERVICE_USER_FILE"
  chown -R "$service_user":"$(id -gn "$service_user")" "$APP_ROOT/data" "$APP_ROOT/logs" "$APP_ROOT/.run"
  # Register both the application-menu entry and a visible desktop shortcut.
  # A headless/SSH install may not have a GUI session; that is non-fatal.
  if [ -d "$service_home" ] && command -v runuser >/dev/null 2>&1; then
    runuser -u "$service_user" -- env HOME="$service_home" "$APP_ROOT/scripts/install-desktop-entry.sh" \
      || echo "warning: desktop shortcut could not be registered for $service_user" >&2
  fi
else
  service_user=root
  echo "warning: no desktop user was detected; gateway will run as root. Re-run install-autostart with STA100_SERVICE_USER=<user> after logging in." >&2
fi

# Only the OpenClaw gateway starts at boot. sta100-web remains on-demand.
# Do not leave dpkg half-configured in a chroot where systemd is unavailable.
if command -v systemctl >/dev/null 2>&1 && systemctl show-environment >/dev/null 2>&1; then
  STA100_SERVICE_USER="$service_user" "$APP_ROOT/scripts/sta100.sh" install-autostart \
    || echo "warning: OpenClaw autostart was not enabled; run sudo STA100_SERVICE_USER=$service_user $APP_ROOT/scripts/sta100.sh install-autostart" >&2
else
  echo "warning: systemd is unavailable; run $APP_ROOT/scripts/sta100.sh install-autostart after booting Ubuntu." >&2
fi
exit 0
EOF
chmod 0755 "$STAGE/DEBIAN/postinst"

rm -f "$DEB_PATH"
dpkg-deb --build "$STAGE" "$DEB_PATH" >/dev/null
dpkg-deb --info "$DEB_PATH" >/dev/null
echo "$DEB_PATH"
