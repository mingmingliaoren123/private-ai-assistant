#!/usr/bin/env bash
set -euo pipefail

# This launcher is used only by A100's OpenAI device-code login process. Do
# not fall back to xdg-open: it would select the system default browser, which
# can be Firefox on ARM deployments.
[[ "$#" -eq 1 ]] || exit 2
url="$1"
case "$url" in
  https://auth.openai.com/*) ;;
  *) exit 2 ;;
esac

browser=""
for candidate in chromium chromium-browser; do
  if command -v "$candidate" >/dev/null 2>&1; then
    browser="$(command -v "$candidate")"
    break
  fi
done
[[ -n "$browser" ]] || exit 127

# Chromium forwards this request to its existing process when the A100 desktop
# page is already open with the same user profile. Redirect and detach so the
# OpenClaw device-code command is never held by the browser process.
nohup "$browser" --new-window "$url" >/dev/null 2>&1 &
