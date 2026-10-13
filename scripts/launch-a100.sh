#!/usr/bin/env bash
set -euo pipefail

# Location-independent desktop launcher. The release may be installed under
# /opt, a user's home directory, or an arbitrary extracted folder.
ROOT="${A100_RUNTIME_ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
STA100="${A100_RUNTIME_LAUNCHER:-$ROOT/scripts/sta100.sh}"
PORT="${STA100_PORT:-18080}"

# When the launcher is installed directly from the source checkout during
# development, use the current x86 release runtime if one is present. A
# packaged release always has its own scripts/sta100.sh beside this file.
if [[ ! -x "$STA100" ]]; then
  for candidate in "$ROOT"/release/*/scripts/sta100.sh; do
    if [[ -x "$candidate" ]]; then
      ROOT="${candidate%/scripts/sta100.sh}"
      STA100="$candidate"
      break
    fi
  done
fi

export STA100_OPEN_BROWSER=0
LOG_DIR="$ROOT/logs"
LOG_FILE="$LOG_DIR/desktop-launch.log"
mkdir -p "$LOG_DIR"
if [[ -f "$ROOT/scripts/logging.sh" ]]; then
  source "$ROOT/scripts/logging.sh"
  a100_log_redirect desktop-launch
else
  exec >>"$LOG_FILE" 2>&1
fi

printf '%s desktop launch requested\n' "$(date -Iseconds)"
"$STA100" start >/dev/null

# Gateway migrations can take a while after a host reboot. Keep the browser
# closed until the A100 UI itself is reachable; the UI can report Gateway
# startup progress without making the user guess whether launch worked.
web_ready=false
for _ in $(seq 1 90); do
  if command -v curl >/dev/null 2>&1 &&
     curl -fsS --max-time 1 "http://127.0.0.1:${PORT}/api/health" >/dev/null 2>&1; then
    web_ready=true
    break
  fi
  sleep 1
done

if [[ "$web_ready" != true ]]; then
  echo "A100 Private AI Assistant web service did not become ready at http://127.0.0.1:${PORT}/ within 90 seconds"
  exit 1
fi

URL="http://127.0.0.1:${PORT}/"

launch_browser() {
  local browser="$1"
  shift
  echo "opening $URL with $browser"
  # Browser output is not an A100 log; do not let its long-lived processes
  # keep the desktop launcher's logging pipe alive after launch completes.
  setsid "$browser" "$@" "$URL" < /dev/null > /dev/null 2>&1 &
}

if [[ -n "${STA100_BROWSER:-}" ]]; then
  read -r -a browser_override <<<"$STA100_BROWSER"
  if [[ ${#browser_override[@]} -gt 0 ]] && command -v "${browser_override[0]}" >/dev/null 2>&1; then
    launch_browser "${browser_override[0]}" "${browser_override[@]:1}"
    exit 0
  fi
  echo "STA100_BROWSER is unavailable: ${browser_override[0]:-empty}; continuing with the platform default"
fi

case "$(uname -m)" in
  aarch64|arm64)
    for browser in chromium chromium-browser; do
      if command -v "$browser" >/dev/null 2>&1; then
        launch_browser "$browser"
        exit 0
      fi
    done
    for browser in xdg-open gio; do
      if command -v "$browser" >/dev/null 2>&1; then
        if [[ "$browser" == gio ]]; then
          launch_browser "$browser" open
        else
          launch_browser "$browser"
        fi
        exit 0
      fi
    done
    echo "no ARM browser found; install Chromium or configure a system default browser, then open $URL manually"
    ;;
  x86_64|amd64)
    for browser in google-chrome google-chrome-stable chromium chromium-browser; do
      if command -v "$browser" >/dev/null 2>&1; then
        launch_browser "$browser"
        exit 0
      fi
    done
    echo "no supported x86_64 browser found; install Google Chrome or Chromium, then open $URL manually"
    ;;
  *)
    for browser in xdg-open gio; do
      if command -v "$browser" >/dev/null 2>&1; then
        if [[ "$browser" == gio ]]; then launch_browser "$browser" open; else launch_browser "$browser"; fi
        exit 0
      fi
    done
    echo "no system default browser interface found; open $URL manually"
    ;;
esac
exit 1
