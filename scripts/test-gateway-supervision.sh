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
    /cat > "\$RELEASE_DIR\/scripts\/sta100\.sh"/ { found=1 }
  ' "$SOURCE_ROOT/scripts/deploy-local-release.sh" > "$root/scripts/sta100.sh"
  chmod +x "$root/scripts/sta100.sh"

  cat > "$root/bin/systemctl" <<'EOF'
#!/usr/bin/env bash
case "$*" in
  *"InvocationID"*)
    if [[ -f "${GATEWAY_STARTED}.generation" ]]; then printf 'restart-%s\n' "$(cat "${GATEWAY_STARTED}.generation")";
    else printf '%s\n' "${GATEWAY_UNIT_INVOCATION_ID:-}"; fi ;;
  *"LoadState"*)
    [[ "${SYSTEMD_MODE:-missing}" == "missing" ]] && printf '%s\n' not-found || printf '%s\n' loaded
    ;;
  *"ActiveState"*)
    [[ -e "${GATEWAY_STARTED:?}" ]] && { printf '%s\n' active; exit 0; }
    case "${SYSTEMD_MODE:-missing}" in
      activating) printf '%s\n' activating ;;
      active) printf '%s\n' active ;;
      failed) printf '%s\n' failed ;;
      *) printf '%s\n' inactive ;;
    esac
    ;;
  *"MainPID"*)
    if [[ -f "${GATEWAY_STARTED}.mainpid" ]]; then cat "${GATEWAY_STARTED}.mainpid";
    else printf '%s\n' "${GATEWAY_MAIN_PID:-0}"; fi ;;
  *" restart "*)
    [[ "${SYSTEMD_RESTART_DENIED:-0}" == 1 ]] && exit 1
    [[ "${SYSTEMD_RESTART_NOOP:-0}" == 1 ]] && exit 0
    printf '%s\n' 2 > "${GATEWAY_STARTED}.generation"
    printf '%s\n' 456 > "${GATEWAY_STARTED}.mainpid"
    : > "${GATEWAY_STARTED}"
    ;;
  *" start "*|start\ *)
    printf '%s\n' start >> "${SYSTEMD_CALLS:?}"
    [[ "${SYSTEMD_MODE:-missing}" == "failed" || "${SYSTEMD_START_DENIED:-0}" == 1 ]] && exit 1
    : > "${GATEWAY_STARTED:?}"
    ;;
  is-active*)
    [[ "$*" == *"sta100-web.service"* ]] && exit 1
    [[ "${SYSTEMD_MODE:-missing}" == "active" ]]
    ;;
  *) exit 0 ;;
esac
EOF
  cat > "$root/bin/sudo" <<'EOF'
#!/usr/bin/env bash
printf '%s\n' "$*" >> "${GATEWAY_STARTED}.sudo"
[[ "$*" == '-n -- /usr/bin/systemctl --no-ask-password restart a100-openclaw-gateway.service' ]] || exit 2
[[ "${SYSTEMD_SUDO_DENIED:-1}" == 0 ]] || exit 1
shift 3
SYSTEMD_RESTART_DENIED=0 systemctl "$@"
EOF
cat > "$root/bin/curl" <<'EOF'
#!/usr/bin/env bash
if [[ "$*" == *"/readyz"* && "${GATEWAY_READYZ_FAIL:-0}" == 1 ]]; then
  exit 1
fi
count=0
[[ -f "${CURL_COUNT:?}" ]] && count="$(cat "$CURL_COUNT")"
count=$((count + 1))
printf '%s' "$count" > "$CURL_COUNT"
if [[ "${SYSTEMD_MODE:-missing}" == "activating" && "$count" -ge 2 ]]; then
  exit 0
fi
[[ -f "${GATEWAY_STARTED:?}" ]] || exit 1
if [[ "${GATEWAY_PROBE_BLOCKED_UNTIL_RESTART:-0}" == 1 && ! -f "${GATEWAY_STARTED}.generation" ]]; then exit 1; fi
if [[ "$*" == *"/startupz"* ]]; then
  generation=1
  [[ -f "${GATEWAY_STARTED}.generation" ]] && generation="$(cat "${GATEWAY_STARTED}.generation")"
  printf '{"ready":true,"instanceId":"%s:%s"}\n' "${GATEWAY_PROBE_PID:-123}" "$generation"
fi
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
  cat > "$root/bin/a100-web" <<'EOF'
#!/usr/bin/env bash
sleep 10
EOF
  chmod +x "$root/bin/systemctl" "$root/bin/sudo" "$root/bin/curl" "$root/openclaw/bin/openclaw" "$root/openclaw/scripts/bootstrap-state.sh"
  chmod +x "$root/bin/a100-web"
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
  INVOCATION_ID="${TEST_PROCESS_INVOCATION_ID:-}" \
  GATEWAY_UNIT_INVOCATION_ID="${TEST_GATEWAY_UNIT_INVOCATION_ID:-}" \
  GATEWAY_MAIN_PID="${TEST_GATEWAY_MAIN_PID:-0}" \
  GATEWAY_PROBE_PID="${TEST_GATEWAY_PROBE_PID:-123}" \
  SYSTEMD_RESTART_DENIED="${TEST_SYSTEMD_RESTART_DENIED:-0}" \
  SYSTEMD_SUDO_DENIED="${TEST_SYSTEMD_SUDO_DENIED:-1}" \
  SYSTEMD_RESTART_NOOP="${TEST_SYSTEMD_RESTART_NOOP:-0}" \
  GATEWAY_PROBE_BLOCKED_UNTIL_RESTART="${TEST_GATEWAY_PROBE_BLOCKED_UNTIL_RESTART:-0}" \
  SYSTEMD_START_DENIED="${TEST_SYSTEMD_START_DENIED:-0}" \
  GATEWAY_READYZ_FAIL="${TEST_GATEWAY_READYZ_FAIL:-0}" \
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
run_launcher "$developer_root" missing upgrade-preflight-gateway
run_launcher "$developer_root" missing stop >/dev/null

failed_preflight_root="$(make_case failed-preflight)"
if run_launcher "$failed_preflight_root" failed upgrade-preflight-gateway; then
  fail "failed managed Gateway passed offline-upgrade preflight"
fi

# A channel can make /readyz fail even though the owned Gateway has completed
# startup. Upgrades must not use aggregate channel health as a lifecycle gate.
channel_degraded_root="$(make_case channel-degraded-preflight)"
cat > "$channel_degraded_root/openclaw/owned-gateway" <<'EOF'
#!/usr/bin/env bash
sleep 60 &
wait
EOF
chmod +x "$channel_degraded_root/openclaw/owned-gateway"
"$channel_degraded_root/openclaw/owned-gateway" gateway --port 18789 &
channel_degraded_pid=$!
: > "$channel_degraded_root/gateway.started"
TEST_GATEWAY_MAIN_PID="$channel_degraded_pid" TEST_GATEWAY_READYZ_FAIL=1 \
  run_launcher "$channel_degraded_root" active upgrade-preflight-gateway
kill "$channel_degraded_pid" 2>/dev/null || true
wait "$channel_degraded_pid" 2>/dev/null || true

# A rejected WeCom credential can keep /readyz unhealthy while the owned
# Gateway has already completed startup. Its credential-reload command must
# not wait for aggregate channel health.
wecom_degraded_root="$(make_case wecom-degraded-restart)"
: > "$wecom_degraded_root/gateway.started"
TEST_GATEWAY_READYZ_FAIL=1 run_launcher "$wecom_degraded_root" active restart-gateway-for-wecom-config

normal_degraded_root="$(make_case normal-degraded-restart)"
: > "$normal_degraded_root/gateway.started"
TEST_GATEWAY_READYZ_FAIL=1 run_launcher "$normal_degraded_root" active restart-gateway

# Settings uses a separate full restart. It works when the old Gateway cannot
# answer a single startup request and never falls back to in-process signals.
full_root="$(make_case settings-full-restart)"
: > "$full_root/gateway.started"
TEST_GATEWAY_MAIN_PID=123 TEST_GATEWAY_READYZ_FAIL=1 TEST_GATEWAY_PROBE_BLOCKED_UNTIL_RESTART=1 \
  run_launcher "$full_root" active restart-gateway-full
[[ "$(cat "$full_root/gateway.started.mainpid")" == 456 ]] || fail "settings restart did not replace the process"

if [[ "$EUID" -ne 0 ]]; then
  full_sudo_root="$(make_case settings-full-sudo-restart)"
  : > "$full_sudo_root/gateway.started"
  TEST_GATEWAY_MAIN_PID=123 TEST_SYSTEMD_RESTART_DENIED=1 TEST_SYSTEMD_SUDO_DENIED=0 \
    run_launcher "$full_sudo_root" active restart-gateway-full
  [[ -s "$full_sudo_root/gateway.started.sudo" ]] || fail "full restart did not request its fixed sudo permission"
fi

full_denied_root="$(make_case settings-full-restart-denied)"
: > "$full_denied_root/gateway.started"
if TEST_GATEWAY_MAIN_PID=123 TEST_SYSTEMD_RESTART_DENIED=1 \
  run_launcher "$full_denied_root" active restart-gateway-full > "$full_denied_root/error.log" 2>&1; then
  fail "full restart ignored a permission denial"
fi
grep -q 'A100_GATEWAY_FULL_RESTART_DENIED' "$full_denied_root/error.log" || fail "missing full restart permission error"
[[ ! -e "$full_denied_root/gateway.started.generation" ]] || fail "denied full restart fell back to a signal restart"

full_noop_root="$(make_case settings-full-restart-noop)"
: > "$full_noop_root/gateway.started"
if TEST_GATEWAY_MAIN_PID=123 TEST_SYSTEMD_RESTART_NOOP=1 \
  run_launcher "$full_noop_root" active restart-gateway-full > "$full_noop_root/error.log" 2>&1; then
  fail "unchanged process was reported as a successful full restart"
fi
grep -q 'did not create a new service process' "$full_noop_root/error.log" || fail "missing full restart identity error"

full_upgrade_root="$(make_case settings-full-restart-during-upgrade)"
mkdir -p "$full_upgrade_root/.upgrade/state"
printf '%s' '{"phase":"applying","id":"test-upgrade"}' > "$full_upgrade_root/.upgrade/state/public-status.json"
if run_launcher "$full_upgrade_root" active restart-gateway-full > "$full_upgrade_root/error.log" 2>&1; then
  fail "settings full restart bypassed the active upgrade guard"
fi
[[ ! -e "$full_upgrade_root/gateway.started.generation" ]] || fail "full restart changed the service during upgrade"

full_restore_root="$(make_case settings-full-restart-during-restore)"
mkdir -p "$full_restore_root/.run"
printf '%s' "$$" > "$full_restore_root/.run/openclaw-restore.active"
if run_launcher "$full_restore_root" active restart-gateway-full > "$full_restore_root/error.log" 2>&1; then
  fail "settings full restart bypassed the active restore guard"
fi
[[ ! -e "$full_restore_root/gateway.started.generation" ]] || fail "full restart changed the service during restore"

failed_factory_preflight_root="$(make_case failed-factory-preflight)"
OPENCLAW_GATEWAY_PORT=28991 run_launcher "$failed_factory_preflight_root" failed upgrade-preflight-factory-reset-gateway

foreign_factory_port_root="$(make_case foreign-factory-port)"
cat > "$foreign_factory_port_root/bin/ss" <<'EOF'
#!/usr/bin/env bash
printf '%s\n' 'LISTEN 0 1 127.0.0.1:28991 0.0.0.0:*'
EOF
chmod +x "$foreign_factory_port_root/bin/ss"
if OPENCLAW_GATEWAY_PORT=28991 run_launcher "$foreign_factory_port_root" failed upgrade-preflight-factory-reset-gateway; then
  fail "factory-reset preflight accepted a foreign Gateway port listener"
fi

residual_gateway_root="$(make_case residual-gateway)"
cat > "$residual_gateway_root/openclaw/owned-gateway" <<'EOF'
#!/usr/bin/env bash
sleep 60 &
wait
EOF
chmod +x "$residual_gateway_root/openclaw/owned-gateway"
"$residual_gateway_root/openclaw/owned-gateway" gateway --port 28991 &
residual_gateway_pid=$!
OPENCLAW_GATEWAY_PORT=28991 run_launcher "$residual_gateway_root" inactive upgrade-stop-gateway
if kill -0 "$residual_gateway_pid" 2>/dev/null; then
  fail "managed upgrade stop left an A100-owned residual Gateway process"
fi

managed_desktop_root="$(make_case managed-desktop)"
managed_lock="$managed_desktop_root/data/openclaw-state/tmp/openclaw-1000/gateway.state.lock"
printf '%s\n' '{"pid":999999}' > "$managed_lock"
run_launcher "$managed_desktop_root" active start
[[ ! -e "$managed_desktop_root/openclaw.calls" ]] || fail "managed desktop start ran OpenClaw initialization or a second Gateway"
[[ -e "$managed_lock" ]] || fail "managed desktop start modified Gateway recovery state"
run_launcher "$managed_desktop_root" active stop >/dev/null

# If the desktop user cannot ask systemd to restart the managed Gateway,
# request OpenClaw's in-process SIGUSR1 restart. A clean SIGTERM returns 0 and
# does not satisfy the managed unit's Restart=on-failure policy.
managed_restart_root="$(make_case managed-restart-fallback)"
cat > "$managed_restart_root/openclaw/mock-gateway-process" <<'EOF'
#!/usr/bin/env bash
trap 'printf "%s\\n" sigusr1 > "$GATEWAY_SIGNAL_MARKER"; printf 2 > "$GATEWAY_GENERATION_MARKER"' USR1
while :; do sleep 1; done
EOF
chmod +x "$managed_restart_root/openclaw/mock-gateway-process"
OPENCLAW_STATE_DIR="$managed_restart_root/data/openclaw-state" OPENCLAW_CONFIG_PATH="$managed_restart_root/data/openclaw-state/openclaw.json" \
  GATEWAY_GENERATION_MARKER="$managed_restart_root/gateway.started.generation" GATEWAY_SIGNAL_MARKER="$managed_restart_root/signal.marker" "$managed_restart_root/openclaw/mock-gateway-process" &
managed_gateway_pid=$!
sleep 0.1
: > "$managed_restart_root/gateway.started"
TEST_SYSTEMD_RESTART_DENIED=1 TEST_GATEWAY_MAIN_PID="$managed_gateway_pid" TEST_GATEWAY_PROBE_PID="$managed_gateway_pid" \
  GATEWAY_SIGNAL_MARKER="$managed_restart_root/signal.marker" \
  run_launcher "$managed_restart_root" active restart-gateway
for _ in $(seq 1 30); do
  [[ -s "$managed_restart_root/signal.marker" ]] && break
  sleep 0.1
done
[[ "$(cat "$managed_restart_root/signal.marker" 2>/dev/null || true)" == sigusr1 ]] || fail "managed restart fallback did not send SIGUSR1"
kill "$managed_gateway_pid" 2>/dev/null || true
wait "$managed_gateway_pid" 2>/dev/null || true

# A compile-cache wrapper stays alive as MainPID but does not forward USR1.
# The fallback must signal its verified Gateway child, never the wrapper.
wrapped_root="$(make_case managed-wrapped-restart)"
cp "$managed_restart_root/openclaw/mock-gateway-process" "$wrapped_root/openclaw/mock-gateway-process"
cat > "$wrapped_root/openclaw/wrapper" <<'EOF'
#!/usr/bin/env bash
trap 'printf wrong-target > "$GATEWAY_WRAPPER_MARKER"' USR1
"$(dirname "$0")/mock-gateway-process" &
child=$!
trap 'kill "$child" 2>/dev/null || true; exit' TERM
printf '%s' "$child" > "$GATEWAY_CHILD_PID_FILE"
while :; do wait "$child" || true; done
EOF
chmod +x "$wrapped_root/openclaw/wrapper"
OPENCLAW_STATE_DIR="$wrapped_root/data/openclaw-state" OPENCLAW_CONFIG_PATH="$wrapped_root/data/openclaw-state/openclaw.json" \
  GATEWAY_GENERATION_MARKER="$wrapped_root/gateway.started.generation" GATEWAY_SIGNAL_MARKER="$wrapped_root/signal.marker" \
  GATEWAY_WRAPPER_MARKER="$wrapped_root/wrapper.marker" GATEWAY_CHILD_PID_FILE="$wrapped_root/child.pid" \
  "$wrapped_root/openclaw/wrapper" &
wrapper_pid=$!
for _ in $(seq 1 30); do [[ -s "$wrapped_root/child.pid" ]] && break; sleep 0.1; done
child_pid="$(cat "$wrapped_root/child.pid")"
sleep 0.1
: > "$wrapped_root/gateway.started"
TEST_SYSTEMD_RESTART_DENIED=1 TEST_GATEWAY_MAIN_PID="$wrapper_pid" TEST_GATEWAY_PROBE_PID="$child_pid" \
  run_launcher "$wrapped_root" active restart-gateway
[[ -s "$wrapped_root/signal.marker" ]] || fail "Gateway child did not receive restart signal"
[[ ! -e "$wrapped_root/wrapper.marker" ]] || fail "restart signal was sent to the compile-cache wrapper"

# The same validated path is used for WeCom credential rollback/reload.
printf 1 > "$wrapped_root/gateway.started.generation"
TEST_SYSTEMD_RESTART_DENIED=1 TEST_GATEWAY_MAIN_PID="$wrapper_pid" TEST_GATEWAY_PROBE_PID="$child_pid" \
  TEST_GATEWAY_READYZ_FAIL=1 run_launcher "$wrapped_root" active restart-gateway-for-wecom-config

# A reported PID outside the service tree, or a Gateway with another state
# directory, must be rejected without sending a signal.
sleep 60 &
foreign_pid=$!
if TEST_SYSTEMD_RESTART_DENIED=1 TEST_GATEWAY_MAIN_PID="$wrapper_pid" TEST_GATEWAY_PROBE_PID="$foreign_pid" \
  run_launcher "$wrapped_root" active restart-gateway > "$wrapped_root/reject.log" 2>&1; then
  fail "foreign probe process was accepted as this installation's Gateway"
fi
grep -q 'cannot verify the current Gateway process' "$wrapped_root/reject.log" || fail "missing ownership failure reason"
kill -0 "$foreign_pid" || fail "unrelated process was terminated"
kill "$foreign_pid" "$wrapper_pid" 2>/dev/null || true
wait "$foreign_pid" 2>/dev/null || true
wait "$wrapper_pid" 2>/dev/null || true

# An exited probe PID must fail before a signal is sent, not guess MainPID.
if TEST_SYSTEMD_RESTART_DENIED=1 TEST_GATEWAY_MAIN_PID="$$" \
  run_launcher "$managed_restart_root" active restart-gateway > "$managed_restart_root/reject.log" 2>&1; then
  fail "exited or unrelated Gateway probe PID was accepted"
fi

stopped_restart_root="$(make_case stopped-restart-fallback)"
if TEST_SYSTEMD_RESTART_DENIED=1 TEST_SYSTEMD_START_DENIED=1 run_launcher "$stopped_restart_root" inactive restart-gateway >/dev/null 2>&1; then
  fail "stopped managed Gateway reported restart success without permission to start"
fi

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
  exec -a "$recovery_root/bin/a100-web" sleep 10
) &
web_pid=$!
run_launcher "$recovery_root" inactive recover
kill "$web_pid" 2>/dev/null || true
wait "$web_pid" 2>/dev/null || true
[[ ! -e "$lock_dir/gateway.state.lock" && ! -e "$lock_dir/gateway.state.lock.sqlite" ]] || fail "dead Gateway locks were not recovered"

upgrade_init_root="$(make_case upgrade-initialize)"
mkdir -p "$upgrade_init_root/.upgrade/state"
cat > "$upgrade_init_root/.upgrade/state/public-status.json" <<'EOF'
{"id":"0123456789abcdef01234567","phase":"restarting"}
EOF
printf '%s %s\n' 0123456789abcdef01234567 "$$" > "$upgrade_init_root/.upgrade/state/gateway-start-transaction"
run_launcher "$upgrade_init_root" inactive initialize
[[ "$(grep -c '^finish$' "$upgrade_init_root/bootstrap.calls" 2>/dev/null || true)" == "1" ]] || fail "systemd initialization did not accept the active Helper transaction marker"
rm -f "$upgrade_init_root/.upgrade/state/gateway-start-transaction"
if run_launcher "$upgrade_init_root" inactive initialize >/dev/null 2>&1; then
  fail "systemd initialization bypassed an active upgrade without the Helper transaction marker"
fi

systemd_recovery_root="$(make_case systemd-recovery-fence)"
mkdir -p "$systemd_recovery_root/.upgrade/state"
cat > "$systemd_recovery_root/.upgrade/state/public-status.json" <<'EOF'
{"id":"0123456789abcdef01234567","phase":"replacing"}
EOF
cat > "$systemd_recovery_root/bin/a100-upgrade-helper" <<'EOF'
#!/usr/bin/env bash
printf '%s\n' "$*" >> "${HELPER_CALLS:?}"
exit 0
EOF
chmod +x "$systemd_recovery_root/bin/a100-upgrade-helper"
if TEST_PROCESS_INVOCATION_ID=systemd-fixture TEST_GATEWAY_UNIT_INVOCATION_ID=systemd-fixture HELPER_CALLS="$systemd_recovery_root/helper.calls" run_launcher "$systemd_recovery_root" inactive initialize >/dev/null 2>&1; then
  fail "Gateway ExecStartPre attempted to continue through an interrupted upgrade"
fi
[[ ! -e "$systemd_recovery_root/helper.calls" ]] || fail "Gateway ExecStartPre recursively invoked full upgrade recovery"
TEST_PROCESS_INVOCATION_ID=desktop-scope TEST_GATEWAY_UNIT_INVOCATION_ID=gateway-scope HELPER_CALLS="$systemd_recovery_root/helper.calls" run_launcher "$systemd_recovery_root" inactive initialize
grep -q '^recover .*--launcher .*sta100.sh$' "$systemd_recovery_root/helper.calls" || fail "desktop launcher did not recover the interrupted upgrade outside systemd"

grep -q '^RestartSec=10s$' "$SOURCE_ROOT/scripts/deploy-local-release.sh" || fail "Gateway restart delay changed"
grep -q '^StartLimitIntervalSec=0$' "$SOURCE_ROOT/scripts/deploy-local-release.sh" || fail "systemd start limiting is still enabled"
grep -q '^KillMode=control-group$' "$SOURCE_ROOT/scripts/deploy-local-release.sh" || fail "Gateway process-group cleanup is missing"
grep -q '^TimeoutStartSec=300s$' "$SOURCE_ROOT/scripts/deploy-local-release.sh" || fail "Gateway initialization timeout is too short for ARM"
grep -q 'ExecStartPre=-\$RUNTIME_LAUNCHER recover' "$SOURCE_ROOT/scripts/deploy-local-release.sh" || fail "systemd does not use the stable runtime recovery entry"
grep -q 'ExecStartPre=\$RUNTIME_LAUNCHER initialize' "$SOURCE_ROOT/scripts/deploy-local-release.sh" || fail "systemd does not use the stable OpenClaw initialization entry"
grep -q 'RUNTIME_LAUNCHER=/usr/libexec/a100-private-ai-assistant/a100-runtime-launcher' "$SOURCE_ROOT/scripts/deploy-local-release.sh" || fail "Deb Gateway does not use the stable runtime launcher"
grep -q '^Environment=A100_SUBAGENT_POLICY_PATH=\$ROOT/runtime/arm-subagent-policy.json$' "$SOURCE_ROOT/scripts/deploy-local-release.sh" || fail "Gateway subagent policy does not use the runtime root"
if awk '
  found && $0 == "EOF" { exit }
  found { print }
  /cat > "\$RELEASE_DIR\/scripts\/sta100\.sh"/ { found=1 }
' "$SOURCE_ROOT/scripts/deploy-local-release.sh" | grep -q '\$RELEASE_DIR'; then
  fail "generated runtime launcher references build-only RELEASE_DIR"
fi
if grep -q 'ExecStartPre=.*\$ROOT/scripts/sta100.sh' "$SOURCE_ROOT/scripts/deploy-local-release.sh"; then
  fail "Gateway recovery still depends on the replaceable runtime launcher"
fi
grep -q "printf 'openclaw-gateway-%s.service' \"\$OPENCLAW_PROFILE\"" "$SOURCE_ROOT/scripts/deploy-local-release.sh" || fail "native OpenClaw profile unit is not scoped"
grep -q 'systemctl --user disable --now "\$unit"' "$SOURCE_ROOT/scripts/deploy-local-release.sh" || fail "native OpenClaw user Gateway is not disabled"
grep -q 'disable_native_openclaw_user_gateway "\${A100_UPGRADE_WEB_USER:-}"' "$SOURCE_ROOT/scripts/deploy-local-release.sh" || fail "upgrade does not isolate the native user Gateway"
grep -q 'verify_gateway_ownership_for_upgrade' "$SOURCE_ROOT/scripts/deploy-local-release.sh" || fail "Gateway ownership is not verified after upgrade restart"
grep -q 'wait_for_openclaw_gateway_started 30' "$SOURCE_ROOT/scripts/deploy-local-release.sh" || fail "upgrade preflight still requires aggregate channel readiness"
grep -q 'restart-gateway-for-wecom-config' "$SOURCE_ROOT/scripts/deploy-local-release.sh" || fail "WeCom credential changes do not have an isolated Gateway restart"
grep -q 'verify_gateway_ownership_for_factory_reset' "$SOURCE_ROOT/scripts/deploy-local-release.sh" || fail "factory-reset Gateway preflight is not isolated from ordinary upgrades"
grep -q 'gateway_upgrade_diagnostics' "$SOURCE_ROOT/scripts/deploy-local-release.sh" || fail "Gateway upgrade failure diagnostics are missing"
grep -q 'gateway-start-transaction' "$SOURCE_ROOT/scripts/deploy-local-release.sh" || fail "Gateway ExecStartPre transaction handoff is missing"
grep -q 'runuser -u "$A100_UPGRADE_WEB_USER" -- mkdir -p "$@"' "$SOURCE_ROOT/scripts/deploy-local-release.sh" || fail "factory reset does not create mutable runtime directories as the installation user"
grep -q 'A100_UPGRADE_FACTORY_RESET_START:-0' "$SOURCE_ROOT/scripts/deploy-local-release.sh" || fail "factory-reset Web startup mode is not isolated"
grep -q 'web_args=(--upgrade-start --factory-reset-start -addr "$STA100_ADDR")' "$SOURCE_ROOT/scripts/deploy-local-release.sh" || fail "factory-reset Web startup does not initialize empty application state"
if awk '
  found && $0 == "EOF" { exit }
  found { print }
  /cat > "\$RELEASE_DIR\/scripts\/sta100\.sh"/ { found=1 }
' "$SOURCE_ROOT/scripts/deploy-local-release.sh" | grep -q 'doctor --fix'; then
  fail "managed startup still runs full OpenClaw Doctor"
fi

echo "test-gateway-supervision: ok"
