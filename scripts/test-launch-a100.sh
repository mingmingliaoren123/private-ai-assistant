#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SOURCE="$ROOT/scripts/launch-a100.sh"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

fail() { echo "test-launch-a100: $*" >&2; exit 1; }

run_case() {
  local name="$1" machine="$2" available="$3" expected="$4" override="${5:-}"
  local case_root bin calls
  case_root="$WORK/$name"
  bin="$case_root/bin"
  calls="$case_root/calls"
  mkdir -p "$case_root/scripts" "$case_root/logs" "$bin"
  cp "$SOURCE" "$case_root/scripts/launch-a100.sh"
  cat > "$case_root/scripts/sta100.sh" <<'EOF'
#!/usr/bin/env bash
exit 0
EOF
  cat > "$bin/uname" <<EOF
#!/usr/bin/env bash
printf '%s\\n' '$machine'
EOF
  cat > "$bin/curl" <<'EOF'
#!/usr/bin/env bash
exit 0
EOF
  cat > "$bin/setsid" <<EOF
#!/usr/bin/env bash
printf '%s\\n' "\$*" >> '$calls'
"\$@"
EOF
  chmod +x "$case_root/scripts/sta100.sh" "$bin/uname" "$bin/curl" "$bin/setsid"
  for utility in bash date dirname head mkdir seq sleep; do
    ln -s "$(command -v "$utility")" "$bin/$utility"
  done
  for command in $available; do
    cat > "$bin/$command" <<EOF
#!/usr/bin/env bash
exit 0
EOF
    chmod +x "$bin/$command"
  done
  PATH="$bin" STA100_BROWSER="$override" "$case_root/scripts/launch-a100.sh"
  /usr/bin/sleep 0.1
  [[ -f "$calls" ]] || fail "$name did not launch a browser"
  [[ "$(head -n1 "$calls")" == "$expected"* ]] || fail "$name launched $(head -n1 "$calls"), expected $expected"
}

run_case arm-chromium aarch64 'helium chromium xdg-open' 'chromium http://127.0.0.1:18080/'
run_case arm-default aarch64 'xdg-open' 'xdg-open http://127.0.0.1:18080/'
run_case arm-override aarch64 'chromium xdg-open custom-browser' 'custom-browser --private http://127.0.0.1:18080/' 'custom-browser --private'
run_case x86-chrome x86_64 'helium google-chrome xdg-open' 'google-chrome http://127.0.0.1:18080/'
echo 'test-launch-a100: ok'
