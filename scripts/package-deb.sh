#!/usr/bin/env bash
set -euo pipefail

# Build an installable Debian package from the current repository.
# Node.js is intentionally not bundled; the generated package declares the
# supported Node.js runtime as a Debian dependency.

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$ROOT/scripts/version.sh"
VERSION="$(a100_project_version "$ROOT")"
ARCH="${A100_DEB_ARCH:-arm64}"
CUSTOMER_PROFILE="${A100_CUSTOMER_PROFILE:-anfu}"
case "$ARCH" in
  arm64) TARGET_GOARCH="arm64" ;;
  amd64) TARGET_GOARCH="amd64" ;;
  *) echo "unsupported Debian architecture: $ARCH (use arm64 or amd64)" >&2; exit 2 ;;
esac
PKG_NAME="a100-private-ai-assistant"
DEB_FILE_NAME="$PKG_NAME"
if [[ "$CUSTOMER_PROFILE" != "anfu" ]]; then
  [[ "$CUSTOMER_PROFILE" =~ ^[a-z0-9][a-z0-9._-]*$ ]] || { echo "invalid customer profile for Debian filename: $CUSTOMER_PROFILE" >&2; exit 2; }
  DEB_FILE_NAME="${PKG_NAME}-${CUSTOMER_PROFILE}"
fi
OUT_DIR="${A100_DEB_OUT_DIR:-$ROOT/release}"
WORK_DIR="${A100_DEB_WORK_DIR:-$(mktemp -d "$ROOT/.tmp/deb.XXXXXX")}"
STAGE="$WORK_DIR/root"
DEB_PATH="$OUT_DIR/${DEB_FILE_NAME}_${VERSION}_${ARCH}.deb"

cleanup() {
  if [[ "${A100_DEB_KEEP_WORK:-0}" != "1" ]]; then
    rm -rf "$WORK_DIR"
  else
    echo "kept build workspace: $WORK_DIR"
  fi
}
trap cleanup EXIT

require_path() { [[ -e "$1" ]] || { echo "missing required path: $1" >&2; exit 1; }; }

mkdir -p "$STAGE/opt/$PKG_NAME" "$STAGE/usr/libexec/$PKG_NAME" "$STAGE/usr/share/$PKG_NAME" "$STAGE/usr/share/applications" "$STAGE/usr/share/icons/hicolor/256x256/apps" "$STAGE/etc/sudoers.d" "$OUT_DIR"

echo "building latest repository code..."
TARGET_NODE_MODULES="${OPENCLAW_NODE_MODULES_DIR:-$ROOT/.deps/openclaw/linux-$TARGET_GOARCH}"
[[ -d "$TARGET_NODE_MODULES" ]] || "$ROOT/scripts/prepare-openclaw-deps.sh" "$TARGET_GOARCH"
STA100_DEPLOY_START=0 STA100_OPEN_BROWSER=0 A100_SKIP_RECOVERY_ARCHIVE=1 GOOS=linux GOARCH="$TARGET_GOARCH" \
  OPENCLAW_NODE_MODULES_DIR="$TARGET_NODE_MODULES" \
  RELEASE_DIR="$WORK_DIR/release" \
  "$ROOT/scripts/deploy-local-release.sh" >/dev/null

RELEASE="$WORK_DIR/release"
require_path "$RELEASE/bin/a100-web"
require_path "$RELEASE/bin/a100-log"
require_path "$RELEASE/bin/a100-upgrade-helper"
require_path "$RELEASE/bin/a100-upgrade-authorize"
require_path "$RELEASE/bin/himalaya"
require_path "$RELEASE/openclaw/package.json"
require_path "$RELEASE/openclaw/dist"
OPENCLAW_NODE_MODULES_DIR="$RELEASE/openclaw/node_modules" \
  "$ROOT/scripts/verify-architecture.sh" "$TARGET_GOARCH" "$RELEASE" >/dev/null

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
install -m 0755 "$RELEASE/bin/a100-upgrade-helper" "$STAGE/usr/libexec/$PKG_NAME/a100-upgrade-helper"
install -m 0755 "$RELEASE/bin/a100-upgrade-authorize" "$STAGE/usr/libexec/$PKG_NAME/a100-upgrade-authorize"
install -m 0755 "$RELEASE/scripts/sta100.sh" "$STAGE/usr/libexec/$PKG_NAME/a100-runtime-launcher"
install -m 0600 "$RELEASE/.upgrade/state/installation.json" "$STAGE/usr/share/$PKG_NAME/installation-seed.json"
# The runtime copy must not become an alternate Helper on Deb installations.
# Offline packages never update /usr/libexec; it remains the recovery anchor.
rm -f "$STAGE/opt/$PKG_NAME/bin/a100-upgrade-helper" "$STAGE/opt/$PKG_NAME/bin/a100-upgrade-authorize"
rm -rf "$STAGE/opt/$PKG_NAME/.upgrade"
cp -a "$RELEASE/assets" "$STAGE/opt/$PKG_NAME/"
cp -a "$RELEASE/runtime" "$STAGE/opt/$PKG_NAME/"
cp -a "$RELEASE/scripts" "$STAGE/opt/$PKG_NAME/"
# Selected channels are complete offline profile extensions. Their dependency
# trees are kept once in the release; bootstrap-state.sh copies them into the
# writable OpenClaw state directory on first boot.
require_path "$RELEASE/preinstalled-channel-plugins/openclaw-weixin/node_modules"
require_path "$RELEASE/preinstalled-channel-plugins/wecom-openclaw-plugin/node_modules"
require_path "$RELEASE/preinstalled-channel-plugins/feishu/node_modules"
require_path "$RELEASE/preinstalled-channel-plugins/whatsapp/node_modules"
cp -al "$RELEASE/preinstalled-channel-plugins" "$STAGE/opt/$PKG_NAME/"
# The production OpenClaw tree intentionally excludes nested node_modules.
# Reuse the complete preinstalled WhatsApp dependency tree through relative
# links, including the openclaw/plugin-sdk resolution needed by the QR bridge.
# Both links are created at package time so the service user never writes /opt.
STAGE_WHATSAPP="$STAGE_OPENCLAW/dist/extensions/whatsapp"
STAGE_WHATSAPP_PREINSTALLED="$STAGE/opt/$PKG_NAME/preinstalled-channel-plugins/whatsapp"
require_path "$STAGE_WHATSAPP/openclaw.plugin.json"
rm -rf "$STAGE_WHATSAPP/node_modules"
ln -s ../../../../preinstalled-channel-plugins/whatsapp/node_modules "$STAGE_WHATSAPP/node_modules"
rm -rf "$STAGE_WHATSAPP_PREINSTALLED/node_modules/openclaw"
ln -s ../../../openclaw "$STAGE_WHATSAPP_PREINSTALLED/node_modules/openclaw"
[[ "$(realpath -e "$STAGE_WHATSAPP/node_modules/openclaw")" == "$(realpath -e "$STAGE_OPENCLAW")" ]] || {
  echo "invalid staged WhatsApp OpenClaw module resolution" >&2
  exit 1
}
install -m 0755 "$ROOT/scripts/launch-a100.sh" "$STAGE/opt/$PKG_NAME/scripts/launch-a100.sh"
cp -a "$RELEASE/apps" "$STAGE/opt/$PKG_NAME/"
install -m 0755 "$RELEASE/scripts/sta100.sh" "$STAGE/opt/$PKG_NAME/scripts/sta100.sh"
# OpenClaw recovery archives are intentionally not shipped. Runtime upgrades
# use the signed offline-upgrade transaction and preserve user state.
rm -rf "$STAGE/opt/$PKG_NAME/recovery"
# Branding assets are selected by deploy-local-release.sh from the customer
# profile. Keep these fallbacks only for older releases that lack them.
if [[ ! -f "$STAGE/opt/$PKG_NAME/assets/branding.json" ]]; then
  cp "$ROOT/logo.jpeg" "$STAGE/opt/$PKG_NAME/assets/logo.jpeg"
fi
if [[ ! -f "$STAGE/opt/$PKG_NAME/assets/a100-private-ai-assistant-icon.png" ]]; then
  cp "$ROOT/a100-private-ai-assistant-icon.png" "$STAGE/opt/$PKG_NAME/assets/a100-private-ai-assistant-icon.png"
fi

cat > "$STAGE/usr/share/applications/a100-private-ai-assistant.desktop" <<EOF
[Desktop Entry]
Name=AI Assistant
Comment=Local AI assistant and OpenClaw manager
Exec=env A100_RUNTIME_ROOT=/opt/$PKG_NAME A100_RUNTIME_LAUNCHER=/usr/libexec/$PKG_NAME/a100-runtime-launcher A100_UPGRADE_HELPER=/usr/libexec/$PKG_NAME/a100-upgrade-helper /opt/$PKG_NAME/scripts/launch-a100.sh
Icon=a100-private-ai-assistant
Terminal=false
Type=Application
Categories=Office;
EOF
if [[ -f "$RELEASE/assets/a100-private-ai-assistant-icon.png" ]]; then
  cp "$RELEASE/assets/a100-private-ai-assistant-icon.png" "$STAGE/usr/share/icons/hicolor/256x256/apps/a100-private-ai-assistant.png"
else
  cp "$ROOT/a100-private-ai-assistant-icon.png" "$STAGE/usr/share/icons/hicolor/256x256/apps/a100-private-ai-assistant.png"
fi

mkdir -p "$STAGE/DEBIAN"
cat > "$STAGE/DEBIAN/control" <<EOF
Package: $PKG_NAME
Version: $VERSION
Section: net
Priority: optional
Architecture: $ARCH
Maintainer: A100
Depends: nodejs (>= 22.22.3), sudo, util-linux, curl
Description: A100 Private AI Assistant
 Local A100 configuration UI with bundled OpenClaw and Mail Agent.
 Node.js is provided by the target system and is not bundled.
EOF
# Do not list the state directory as a dpkg conffile.  conffiles must contain
# regular files; declaring a directory makes dpkg try to hash it during
# configure and fails with "cannot compute MD5 hash ... Is a directory".
cat > "$STAGE/DEBIAN/preinst" <<'EOF'
#!/bin/sh
set -e

APP_ROOT=/opt/a100-private-ai-assistant
STATE_DIR="$APP_ROOT/.upgrade/state"
RESTART_MARKER=/run/a100-private-ai-assistant/deb-web-restart-request

# dpkg unpacks /opt before postinst runs. Do not allow it to replace the
# program while an offline Helper owns a non-terminal transaction.
for status_file in "$STATE_DIR/public-status.json" "$STATE_DIR/current.json"; do
  [ -r "$status_file" ] || continue
  phase=$(sed -n 's/.*"phase"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$status_file" | head -n1)
  case "$phase" in
    ''|committed|rolled_back|failed) ;;
    *)
      echo "A100 offline upgrade transaction is active (phase: $phase); complete recovery before installing this Deb." >&2
      exit 1
      ;;
  esac
done

mkdir -p "$(dirname "$RESTART_MARKER")"
rm -f "$RESTART_MARKER"
stopped=0
for proc in /proc/[0-9]*; do
  [ -e "$proc/exe" ] || continue
  target=$(readlink "$proc/exe" 2>/dev/null || true)
  case "$target" in
    "$APP_ROOT/bin/a100-web"|"$APP_ROOT/bin/a100-web (deleted)")
      pid=${proc#/proc/}
      kill -TERM "$pid" 2>/dev/null || true
      stopped=1
      ;;
  esac
done

if [ "$stopped" = 1 ]; then
  for attempt in $(seq 1 30); do
    alive=0
    for proc in /proc/[0-9]*; do
      [ -e "$proc/exe" ] || continue
      target=$(readlink "$proc/exe" 2>/dev/null || true)
      case "$target" in
        "$APP_ROOT/bin/a100-web"|"$APP_ROOT/bin/a100-web (deleted)") alive=1 ;;
      esac
    done
    [ "$alive" = 0 ] && break
    sleep 1
  done
  if [ "$alive" != 0 ]; then
    echo "A100 Web did not stop before Deb unpack; installation aborted without replacing application files." >&2
    exit 1
  fi
  : >"$RESTART_MARKER"
fi
EOF
chmod 0755 "$STAGE/DEBIAN/preinst"

cat > "$STAGE/DEBIAN/postinst" <<'EOF'
#!/bin/sh
set -e

APP_ROOT=/opt/a100-private-ai-assistant
UPGRADE_ROOT="$APP_ROOT/.upgrade"
UPGRADE_STATE_DIR="$UPGRADE_ROOT/state"
UPGRADE_INCOMING_DIR="$UPGRADE_ROOT/incoming"
SERVICE_USER_FILE="$UPGRADE_STATE_DIR/service-user"
SUDOERS_FILE=/etc/sudoers.d/a100-private-ai-assistant-offline-upgrade
UPGRADE_AUTHORIZER=/usr/libexec/a100-private-ai-assistant/a100-upgrade-authorize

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

is_safe_sudo_user() {
  case "$1" in
    ''|*[!A-Za-z0-9_.-]*) return 1 ;;
    *) return 0 ;;
  esac
}

configure_upgrade_sudo() {
  rm -f "$SUDOERS_FILE"
  if ! is_human_user "$service_user" || ! is_safe_sudo_user "$service_user"; then
    return 0
  fi
  temporary=$(mktemp "${SUDOERS_FILE}.tmp.XXXXXX")
  printf '%s ALL=(root) NOPASSWD: %s *\n' "$service_user" "$UPGRADE_AUTHORIZER" >"$temporary"
  chmod 0440 "$temporary"
  visudo -cf "$temporary" >/dev/null
  mv -f "$temporary" "$SUDOERS_FILE"
  chmod 0440 "$SUDOERS_FILE"
}

write_deb_release_record() {
  [ -x "$APP_ROOT/bin/a100-web" ] || return 0
  command -v sha256sum >/dev/null 2>&1 || return 0
  deb_version=$(dpkg-query -W -f='${Version}' a100-private-ai-assistant 2>/dev/null || true)
  web_sha=$(sha256sum "$APP_ROOT/bin/a100-web" | awk '{print $1}')
  [ -n "$deb_version" ] && [ -n "$web_sha" ] || return 0
  temporary=$(mktemp "$UPGRADE_STATE_DIR/deb-release.json.tmp.XXXXXX")
  printf '{"debVersion":"%s","binarySha256":"%s","recordedAt":"%s"}\n' "$deb_version" "$web_sha" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" >"$temporary"
  chmod 0644 "$temporary"
  mv -f "$temporary" "$UPGRADE_STATE_DIR/deb-release.json"
  # A full Deb installation explicitly establishes a new binary baseline.
  # Do not leave an older offline-release digest claiming ownership of the
  # program that dpkg has just replaced.
  rm -f "$UPGRADE_STATE_DIR/installed-release.json" "$UPGRADE_STATE_DIR/installed-release-public.json"
}

restart_web_after_deb_install() {
  restart_marker=/run/a100-private-ai-assistant/deb-web-restart-request
  [ -f "$restart_marker" ] || return 0
  if ! is_human_user "$service_user" || [ -z "${service_home:-}" ] || ! command -v runuser >/dev/null 2>&1; then
    echo "warning: A100 Web was stopped for Deb installation but could not be restarted for the installation user." >&2
    return 0
  fi
  if ! runuser -u "$service_user" -- env HOME="$service_home" STA100_OPEN_BROWSER=0 "$APP_ROOT/scripts/sta100.sh" start; then
    echo "warning: A100 Web was stopped for Deb installation and did not restart; launch A100 again after checking its log." >&2
    return 1
  fi
  for attempt in $(seq 1 30); do
    health=$(curl -fsS --max-time 2 http://127.0.0.1:18080/api/health 2>/dev/null || true)
    case "$health" in
      *'"status":"ok"'*'"service":"a100-web"'*)
        rm -f "$restart_marker"
        return 0
        ;;
    esac
    sleep 1
  done
  echo "warning: A100 Web restarted after Deb installation but did not report the installed version; inspect the A100 Web log before using offline upgrade." >&2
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
  service_user=$(systemctl show a100-openclaw-gateway.service -p User --value 2>/dev/null || true)
fi
if ! is_human_user "$service_user"; then
  service_user=$(getent passwd 2>/dev/null | awk -F: '$3 >= 1000 && $7 != "/usr/sbin/nologin" && $7 != "/bin/false" {print $1; exit}')
fi

configure_upgrade_sudo

install -d -m 0755 "$APP_ROOT/data" "$APP_ROOT/logs" "$APP_ROOT/.run"
# The control directories remain root-owned, but the installation user's
# primary group can inspect transaction state and fixed diagnostic logs.
if is_human_user "$service_user"; then
  service_group="$(id -gn "$service_user")"
else
  service_group=root
fi
# The Helper remains the only writer (root), while the installation user can
# inspect state and fixed diagnostic logs without sudo. The setgid bit keeps
# files created by the root Helper in the installation user's group.
install -d -o root -g "$service_group" -m 2750 "$UPGRADE_ROOT" "$UPGRADE_STATE_DIR"
chmod 2750 "$UPGRADE_ROOT" "$UPGRADE_STATE_DIR"
# Unprivileged local task ledger is separate from privileged upgrade records.
install -d -o "$service_user" -g "$service_group" -m 0700 "$UPGRADE_STATE_DIR/channel-tasks"
if [ ! -f "$UPGRADE_STATE_DIR/installation.json" ]; then
  install -o root -g "$service_group" -m 0640 /usr/share/a100-private-ai-assistant/installation-seed.json "$UPGRADE_STATE_DIR/installation.json"
fi
for state_file in installation.json current.json installed-release.json upgrade-helper.log upgrade.lock service-user; do
  state_path="$UPGRADE_STATE_DIR/$state_file"
  [ -e "$state_path" ] || continue
  chown root:"$service_group" "$state_path"
  chmod 0640 "$state_path"
done
write_deb_release_record
if is_human_user "$service_user"; then
  service_home=$(getent passwd "$service_user" | awk -F: '{print $6}')
  printf '%s\n' "$service_user" >"$SERVICE_USER_FILE"
  chown root:"$service_group" "$SERVICE_USER_FILE"
  chmod 0640 "$SERVICE_USER_FILE"
  chown -R "$service_user":"$(id -gn "$service_user")" "$APP_ROOT/data" "$APP_ROOT/logs" "$APP_ROOT/.run"
  install -d -m 0700 -o "$service_user" -g "$(id -gn "$service_user")" "$UPGRADE_INCOMING_DIR"
  # Register both the application-menu entry and a visible desktop shortcut.
  # A headless/SSH install may not have a GUI session; that is non-fatal.
  if [ -d "$service_home" ] && command -v runuser >/dev/null 2>&1; then
    runuser -u "$service_user" -- env HOME="$service_home" "$APP_ROOT/scripts/install-desktop-entry.sh" \
      || echo "warning: desktop shortcut could not be registered for $service_user" >&2
  fi
else
  service_user=root
  install -d -m 0700 "$UPGRADE_INCOMING_DIR"
  echo "warning: no desktop user was detected; gateway will run as root. Re-run install-autostart with STA100_SERVICE_USER=<user> after logging in." >&2
fi

# Only the OpenClaw gateway starts at boot. a100-web remains on-demand.
# Do not leave dpkg half-configured in a chroot where systemd is unavailable.
if command -v systemctl >/dev/null 2>&1 && systemctl show-environment >/dev/null 2>&1; then
  A100_RUNTIME_ROOT="$APP_ROOT" A100_UPGRADE_HELPER="/usr/libexec/a100-private-ai-assistant/a100-upgrade-helper" STA100_SERVICE_USER="$service_user" /usr/libexec/a100-private-ai-assistant/a100-runtime-launcher install-autostart \
    || echo "warning: OpenClaw autostart was not enabled; run sudo STA100_SERVICE_USER=$service_user /usr/libexec/a100-private-ai-assistant/a100-runtime-launcher install-autostart" >&2
else
  echo "warning: systemd is unavailable; run $APP_ROOT/scripts/sta100.sh install-autostart after booting Ubuntu." >&2
fi
restart_web_after_deb_install
exit 0
EOF
chmod 0755 "$STAGE/DEBIAN/postinst"

# Remove only the log timer added by this package. Retain application data
# and logs, and leave the existing Gateway uninstall behavior unchanged.
cat > "$STAGE/DEBIAN/postrm" <<'EOF'
#!/bin/sh
set -e
case "${1:-}" in
  remove|purge)

    rm -f /etc/sudoers.d/a100-private-ai-assistant-offline-upgrade
    rm -f /etc/sudoers.d/a100-private-ai-assistant-gateway-restart
    if command -v systemctl >/dev/null 2>&1; then
      systemctl disable --now a100-log-cleanup.timer 2>/dev/null || true
    fi
    rm -f /etc/systemd/system/a100-log-cleanup.service /etc/systemd/system/a100-log-cleanup.timer
    if command -v systemctl >/dev/null 2>&1; then
      systemctl daemon-reload 2>/dev/null || true
    fi
    ;;
esac
exit 0
EOF
chmod 0755 "$STAGE/DEBIAN/postrm"

rm -f "$DEB_PATH"
dpkg-deb --build --root-owner-group "$STAGE" "$DEB_PATH" >/dev/null
dpkg-deb --info "$DEB_PATH" >/dev/null
echo "$DEB_PATH"
