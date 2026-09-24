#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LAUNCHER="$ROOT/scripts/launch-a100.sh"
# When invoked from the source checkout, register the matching locally built
# release rather than a source-tree helper. This keeps the desktop entry tied
# to the exact portable runtime that contains sta100-web and OpenClaw.
if [[ ! -x "$ROOT/bin/sta100-web" ]]; then
  case "$(uname -m)" in
    x86_64|amd64) candidate="$ROOT/release/sta100-dev-amd64" ;;
    aarch64|arm64) candidate="$ROOT/release/sta100-release-arm64" ;;
    *) candidate="" ;;
  esac
  if [[ -n "$candidate" && -x "$candidate/scripts/launch-a100.sh" && -x "$candidate/bin/sta100-web" ]]; then
    ROOT="$candidate"
    LAUNCHER="$ROOT/scripts/launch-a100.sh"
  fi
fi
APP_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
ICON_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/icons/hicolor/256x256/apps"
DESKTOP="$APP_DIR/a100-private-ai-assistant.desktop"
ICON="$ICON_DIR/a100-private-ai-assistant.png"
DESKTOP_DIR="${XDG_DESKTOP_DIR:-}"
if [[ -z "$DESKTOP_DIR" ]] && command -v xdg-user-dir >/dev/null 2>&1; then
  DESKTOP_DIR="$(xdg-user-dir DESKTOP 2>/dev/null || true)"
fi
if [[ -z "$DESKTOP_DIR" || "$DESKTOP_DIR" == "$HOME" ]]; then
  for candidate in "$HOME/Desktop" "$HOME/桌面"; do
    if [[ -d "$candidate" ]]; then DESKTOP_DIR="$candidate"; break; fi
  done
fi
DESKTOP_DIR="${DESKTOP_DIR:-$HOME/Desktop}"
DESKTOP_LINK="$DESKTOP_DIR/AI Assistant.desktop"

mkdir -p "$APP_DIR" "$ICON_DIR"
cat > "$DESKTOP" <<EOF
[Desktop Entry]
Name=AI Assistant
Comment=A100 Private AI Assistant
Exec=$LAUNCHER
Icon=$ICON
Terminal=false
Type=Application
Categories=Office;Network;
StartupNotify=true
EOF
if [[ -f "$ROOT/assets/a100-private-ai-assistant-icon.png" ]]; then
	cp "$ROOT/assets/a100-private-ai-assistant-icon.png" "$ICON"
elif [[ -f "$ROOT/a100-private-ai-assistant-icon.png" ]]; then
	cp "$ROOT/a100-private-ai-assistant-icon.png" "$ICON"
elif [[ -f "$ROOT/logo.jpeg" ]]; then
	# Compatibility fallback for older source trees without the rounded icon.
	cp "$ROOT/logo.jpeg" "$ICON"
elif [[ -f "/home/soft/gitdir/private-ai-assistant/logo.jpeg" ]]; then
  # Compatibility for the current checkout layout requested by the operator.
  cp "/home/soft/gitdir/private-ai-assistant/logo.jpeg" "$ICON"
fi
chmod 0644 "$DESKTOP" "$ICON" 2>/dev/null || true
# A newly provisioned account may not have a Desktop directory yet. Create it
# so package installation reliably places a visible shortcut.
mkdir -p "$DESKTOP_DIR"
cp "$DESKTOP" "$DESKTOP_LINK"
chmod 0755 "$DESKTOP_LINK"
# XFCE/GNOME require the desktop file to be explicitly trusted before it
# becomes a clickable launcher on the user's desktop.
if command -v gio >/dev/null 2>&1; then
  gio set "$DESKTOP_LINK" metadata::trusted true 2>/dev/null || true
fi
echo "desktop shortcut installed: $DESKTOP_LINK"
command -v update-desktop-database >/dev/null 2>&1 && \
  update-desktop-database "$APP_DIR" >/dev/null 2>&1 || true
echo "desktop entry installed: $DESKTOP"
