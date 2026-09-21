#!/usr/bin/env bash
set -euo pipefail

SOURCE_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

fail() {
  echo "test-gateway-supervision: $*" >&2
  exit 1
}

make_case() {
  local name="$1"
  local root="$WORK/$name"
  mkdir -p "$root/scripts" "$root/bin" "$root/openclaw/bin" "$root/openclaw/dist" "$root/data/openclaw-state/tmp/openclaw-1000"
  awk '
    found && $0 == "EOF" { exit }
    found { print }
    /cat > "\$RELEASE_DIR\/scripts\/sta100.sh" <<'"'"'EOF'"'"'/ { found=1 }
  ' "$SOURCE_ROOT/scripts/deploy-local-release.sh" > "$root/scripts/sta100.sh"
  chmod +x "$root/scripts/sta100.sh"

  cat > "$root/bin/systemctl" <<'EOF'
#!/usr/bin/env bash
case "$*" in
  *"LoadState"*)
    [[ "${SYSTEMD_MODE:-missing}" == "missing" ]] && printf '%s\n' not-found || printf '%s\n' loaded
    ;;
  *"ActiveState"*)
    case "${SYSTEMD_MODE:-missing}" in
      activating) printf '%s\n' activating ;;
      active) printf '%s\n' active ;;
      failed) printf '%s\n' failed ;;
      *) printf '%s\n' inactive ;;
    esac
    ;;
  *"MainPID"*) printf '%s\n' 0 ;;
  *" start "*|start\ *)
    printf '%s\n' start >> "${SYSTEMD_CALLS:?}"
    [[ "${SYSTEMD_MODE:-missing}" == "failed" ]] && exit 1
    : > "${GATEWAY_STARTED:?}"
    ;;
  is-active*)
    [[ "$*" == *"sta100-web.service"* ]] && exit 1
    [[ "${SYSTEMD_MODE:-missing}" == "active" ]]
    ;;
  *) exit 0 ;;
esac
EOF
  cat > "$root/bin/curl" <<'EOF'
#!/usr/bin/env bash
count=0
[[ -f "${CURL_COUNT:?}" ]] && count="$(cat "$CURL_COUNT")"
count=$((count + 1))
printf '%s' "$count" > "$CURL_COUNT"
if [[ "${SYSTEMD_MODE:-missing}" == "activating" && "$count" -ge 2 ]]; then
  exit 0
fi
[[ -f "${GATEWAY_STARTED:?}" ]]
EOF
  cat > "$root/openclaw/bin/openclaw" <<'EOF'
#!/usr/bin/env bash
printf '%s\n' "$*" >> "${OPENCLAW_CALLS:?}"
: > "${GATEWAY_STARTED:?}"
sleep 10
EOF
  mkdir -p "$root/openclaw/scripts"
  cat > "$root/openclaw/scripts/bootstrap-state.sh" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
printf '%s\n' start >> "${BOOTSTRAP_CALLS:?}"
if ! mkdir "${BOOTSTRAP_ACTIVE:?}" 2>/dev/null; then
  printf '%s\n' overlap >> "${BOOTSTRAP_CALLS:?}"
  exit 1
fi
sleep "${BOOTSTRAP_SLEEP_SECONDS:-0}"
rmdir "$BOOTSTRAP_ACTIVE"
printf '%s\n' finish >> "$BOOTSTRAP_CALLS"
EOF
  cat > "$root/openclaw/package.json" <<'EOF'
{"name":"openclaw","version":"test"}
EOF
  printf '%s\n' 'export const schema = 1;' > "$root/openclaw/dist/openclaw-state-db-contract-test.js"
  cat > "$root/bin/sta100-web" <<'EOF'
#!/usr/bin/env bash
sleep 10
EOF
  chmod +x "$root/bin/systemctl" "$root/bin/curl" "$root/openclaw/bin/openclaw" "$root/openclaw/scripts/bootstrap-state.sh"
  chmod +x "$root/bin/sta100-web"
  printf '%s' "$root"
}

run_launcher() {
  local root="$1" mode="$2" command="$3"
  SYSTEMD_MODE="$mode" \
  SYSTEMD_CALLS="$root/systemd.calls" \
  OPENCLAW_CALLS="$root/openclaw.calls" \
  GATEWAY_STARTED="$root/gateway.started" \
  CURL_COUNT="$root/curl.count" \
  BOOTSTRAP_CALLS="$root/bootstrap.calls" \
  BOOTSTRAP_ACTIVE="$root/bootstrap.active" \
  BOOTSTRAP_SLEEP_SECONDS="${TEST_BOOTSTRAP_SLEEP_SECONDS:-0}" \
  PATH="$root/bin:$PATH" \
  "$root/scripts/sta100.sh" "$command"
}

inactive_root="$(make_case systemd-inactive)"
run_launcher "$inactive_root" inactive start-gateway
[[ -s "$inactive_root/systemd.calls" ]] || fail "loaded inactive unit did not receive a systemd start request"
[[ ! -e "$inactive_root/openclaw.calls" ]] || fail "loaded inactive unit raced systemd with a direct Gateway process"

activating_root="$(make_case systemd-activating)"
run_launcher "$activating_root" activating start-gateway
[[ ! -e "$activating_root/systemd.calls" ]] || fail "activating unit received a duplicate start request"
[[ ! -e "$activating_root/openclaw.calls" ]] || fail "activating unit raced systemd with a direct Gateway process"

failed_root="$(make_case systemd-failed)"
if run_launcher "$failed_root" failed start-gateway; then
  fail "failed managed unit unexpectedly reported a successful start"
fi
[[ ! -e "$failed_root/openclaw.calls" ]] || fail "failed managed unit fell back to a direct Gateway process"

developer_root="$(make_case developer-fallback)"
run_launcher "$developer_root" missing start-gateway
[[ -s "$developer_root/openclaw.calls" ]] || fail "development install without a systemd unit did not use the direct launcher"
run_launcher "$developer_root" missing stop >/dev/null

managed_desktop_root="$(make_case managed-desktop)"
managed_lock="$managed_desktop_root/data/openclaw-state/tmp/openclaw-1000/gateway.state.lock"
printf '%s\n' '{"pid":999999}' > "$managed_lock"
run_launcher "$managed_desktop_root" active start
[[ ! -e "$managed_desktop_root/openclaw.calls" ]] || fail "managed desktop start ran OpenClaw initialization or a second Gateway"
[[ -e "$managed_lock" ]] || fail "managed desktop start modified Gateway recovery state"
run_launcher "$managed_desktop_root" active stop >/dev/null

concurrent_initializer_root="$(make_case initializer-lock)"
TEST_BOOTSTRAP_SLEEP_SECONDS=1 run_launcher "$concurrent_initializer_root" missing initialize &
initializer_pid_one=$!
TEST_BOOTSTRAP_SLEEP_SECONDS=1 run_launcher "$concurrent_initializer_root" missing initialize &
initializer_pid_two=$!
wait "$initializer_pid_one"
wait "$initializer_pid_two"
bootstrap_starts="$(grep -c '^start$' "$concurrent_initializer_root/bootstrap.calls" 2>/dev/null || true)"
bootstrap_finishes="$(grep -c '^finish$' "$concurrent_initializer_root/bootstrap.calls" 2>/dev/null || true)"
[[ "$bootstrap_starts" == "2" && "$bootstrap_finishes" == "2" ]] || fail "OpenClaw static initialization did not complete twice"
[[ "$(grep -c '^overlap$' "$concurrent_initializer_root/bootstrap.calls" 2>/dev/null || true)" == "0" ]] || fail "OpenClaw initialization lock allowed concurrent writers"
[[ ! -e "$concurrent_initializer_root/openclaw.calls" ]] || fail "OpenClaw static initialization unexpectedly invoked the CLI"

recovery_root="$(make_case stale-lock)"
lock_dir="$recovery_root/data/openclaw-state/tmp/openclaw-1000"
printf '%s\n' '{"pid":999999,"createdAt":"2026-09-18T00:00:00Z","port":18789}' > "$lock_dir/gateway.state.lock"
: > "$lock_dir/gateway.state.lock.sqlite"
(
  exec -a "$recovery_root/bin/sta100-web" sleep 10
) &
web_pid=$!
run_launcher "$recovery_root" inactive recover
kill "$web_pid" 2>/dev/null || true
wait "$web_pid" 2>/dev/null || true
[[ ! -e "$lock_dir/gateway.state.lock" && ! -e "$lock_dir/gateway.state.lock.sqlite" ]] || fail "dead Gateway locks were not recovered"

grep -q '^RestartSec=10s$' "$SOURCE_ROOT/scripts/deploy-local-release.sh" || fail "Gateway restart delay changed"
grep -q '^StartLimitIntervalSec=0$' "$SOURCE_ROOT/scripts/deploy-local-release.sh" || fail "systemd start limiting is still enabled"
grep -q '^KillMode=control-group$' "$SOURCE_ROOT/scripts/deploy-local-release.sh" || fail "Gateway process-group cleanup is missing"
grep -q '^TimeoutStartSec=300s$' "$SOURCE_ROOT/scripts/deploy-local-release.sh" || fail "Gateway initialization timeout is too short for ARM"
grep -q 'ExecStartPre=\$ROOT/scripts/sta100.sh initialize' "$SOURCE_ROOT/scripts/deploy-local-release.sh" || fail "systemd does not own OpenClaw initialization"
if awk '
  found && $0 == "EOF" { exit }
  found { print }
  /cat > "\$RELEASE_DIR\/scripts\/sta100.sh" <<'"'"'EOF'"'"'/ { found=1 }
' "$SOURCE_ROOT/scripts/deploy-local-release.sh" | grep -q 'doctor --fix'; then
  fail "managed startup still runs full OpenClaw Doctor"
fi

echo "test-gateway-supervision: ok"
