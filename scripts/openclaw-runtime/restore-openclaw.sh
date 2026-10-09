#!/usr/bin/env bash
set -euo pipefail

# Fixed installation targets only. Never import old configuration.
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
[[ $# -eq 0 && "$ROOT" != / && -f "$ROOT/scripts/sta100.sh" ]] || { echo 'Invalid recovery installation' >&2; exit 1; }
if [[ "$ROOT" == /opt/a100-private-ai-assistant && $EUID -ne 0 ]]; then
  command -v pkexec >/dev/null || { echo 'Recovery requires administrator authorization; pkexec is unavailable' >&2; exit 1; }
  exec pkexec "$ROOT/scripts/restore-openclaw.sh"
fi
service=sta100-openclaw-gateway.service
managed=0
if command -v systemctl >/dev/null && [[ "$(systemctl show -p LoadState --value "$service" 2>/dev/null || true)" == loaded ]]; then
  service_command="$(systemctl show -p ExecStart --value "$service")"
  [[ "$service_command" == *"$ROOT/openclaw/bin/openclaw gateway"* ]] || { echo 'Gateway service belongs to another installation; recovery aborted' >&2; exit 1; }
  managed=1
fi
run_user="$(id -un)"
if [[ $EUID -eq 0 ]]; then
  [[ $managed -eq 1 ]] || { echo 'Administrator recovery requires the installed Gateway service' >&2; exit 1; }
  run_user="$(systemctl show -p User --value "$service")"
  run_user="${run_user:-root}"
  id "$run_user" >/dev/null
fi
as_user() {
  if [[ $EUID -eq 0 && "$run_user" != root ]]; then runuser -u "$run_user" -- "$@"; else "$@"; fi
}
for dir in data .run logs recovery; do
  [[ ! -L "$ROOT/$dir" ]] || { echo "Unsafe recovery directory: $dir" >&2; exit 1; }
done
RUN="$ROOT/.run"
as_user mkdir -p "$RUN" "$ROOT/logs"
if [[ $EUID -eq 0 ]]; then exec 9>/run/a100-openclaw-restore.lock; else exec 9>"$RUN/openclaw-restore.lock"; fi
flock -n 9 || { echo 'OpenClaw recovery is already running' >&2; exit 1; }
# Mutable files are written with the service user's permissions.
exec > >(as_user tee -a "$ROOT/logs/openclaw-restore.log") 2>&1
printf '%s OpenClaw recovery started\n' "$(date -Iseconds)"
(cd "$ROOT/recovery"; sha256sum --check --status archives.sha256) || { echo 'Packaged recovery archive is missing or damaged; reinstall this package' >&2; exit 1; }
port="${OPENCLAW_GATEWAY_PORT:-18789}"
[[ "$port" =~ ^[0-9]+$ && "$port" -gt 0 && "$port" -le 65535 ]] || exit 1
marker="$RUN/openclaw-restore.active"
printf '%s\n' "$$" | as_user tee "$marker" >/dev/null
cleanup() {
  as_user rm -f -- "$marker"
  if [[ $managed -eq 1 ]]; then systemctl unset-environment A100_RESTORE_OWNER_PID || true; fi
}
trap cleanup EXIT

stop_runtime() {
  if [[ $managed -eq 1 ]]; then
    systemctl --no-ask-password stop "$service" || return 1
    case "$(systemctl show -p ActiveState --value "$service")" in inactive|failed) ;; *) return 1 ;; esac
  fi
  as_user touch "$RUN/openclaw-gateway-supervisor.stop" || return 1
  node "$ROOT/scripts/recovery-processes.mjs" stop "$ROOT" || return 1
  node "$ROOT/scripts/recovery-processes.mjs" check-port "$ROOT" "$port" || return 1
}
stop_runtime || { echo 'Gateway processes or port remain occupied; existing state was left intact' >&2; exit 1; }

repaired=0
verify_code() {
  node "$ROOT/scripts/recovery-processes.mjs" verify-code "$1" "$ROOT/recovery/runtime-layout.json" &&
    (cd "$1"; sha256sum --check --status "$ROOT/recovery/runtime.sha256")
}
repair_code() {
  local staging required available damaged
  required="$(cat "$ROOT/recovery/expanded-bytes")"
  [[ "$required" =~ ^[0-9]+$ ]] || return 1
  available="$(df -B1 --output=avail "$ROOT" | tail -1 | tr -d ' ')"
  [[ "$available" -gt $((required + 67108864)) ]] || { echo 'Insufficient disk space for offline runtime repair' >&2; return 1; }
  staging="$(mktemp -d "$ROOT/.openclaw-repair.XXXXXX")" || return 1
  tar -xzf "$ROOT/recovery/openclaw-runtime.tar.gz" -C "$staging" --no-same-owner || { rm -rf -- "$staging"; return 1; }
  if ! verify_code "$staging"; then
    rm -rf -- "$staging"; echo 'Extracted OpenClaw code failed verification' >&2; return 1
  fi
  # Publish verified directories by rename, with code-only rollback on failure.
  for component in openclaw preinstalled-channel-plugins; do
    [[ -d "$staging/$component" ]] || continue
    damaged="$staging/damaged-$component"
    if [[ -e "$ROOT/$component" || -L "$ROOT/$component" ]]; then mv "$ROOT/$component" "$damaged" || return 1; fi
    if ! mv "$staging/$component" "$ROOT/$component"; then
      [[ ! -e "$damaged" ]] || mv "$damaged" "$ROOT/$component"
      rm -rf -- "$staging"; return 1
    fi
  done
  rm -rf -- "$staging"
  repaired=1
  echo 'Packaged OpenClaw runtime restored'
}
if [[ -L "$ROOT/openclaw" ]] || ! verify_code "$ROOT"; then repair_code || exit 1; fi

reset_state() {
  # Drain an initializer that started before the recovery marker was written.
  as_user flock -w 120 "$RUN/openclaw-init.lock" bash -eu -c '
    root="$1"
    rm -rf -- "$root/data/openclaw-state" "$root/data/openclaw-home" "$root/data/openclaw-compile-cache"
    rm -f -- "$root/.run/openclaw-gateway.pid" "$root/.run/openclaw-gateway-supervisor.sh" "$root/.run/openclaw-gateway-supervisor.stop"
    mkdir -p "$root/data/openclaw-state" "$root/data/openclaw-home"
    chmod 700 "$root/data/openclaw-state" "$root/data/openclaw-home"
  ' bash "$ROOT" || return 1
  rm -rf -- "$ROOT/openclaw/workspace" || return 1
  mkdir -p "$ROOT/openclaw/workspace" || return 1
  if [[ $EUID -eq 0 ]]; then chown "$run_user:$(id -gn "$run_user")" "$ROOT/openclaw/workspace"; fi
}
reset_state || { echo 'Unable to initialize fresh OpenClaw state' >&2; exit 1; }

start_fresh() {
  if [[ $managed -eq 1 ]]; then
    # Service ExecStartPre needs the recovery owner's marker exception.
    systemctl set-environment A100_RESTORE_OWNER_PID="$$" || return 1
    systemctl --no-ask-password --no-block start "$service" || return 1
  else
    env OPENCLAW_BIN="$ROOT/openclaw/bin/openclaw" OPENCLAW_HOME="$ROOT/data/openclaw-home" \
      OPENCLAW_STATE_DIR="$ROOT/data/openclaw-state" OPENCLAW_CONFIG_PATH="$ROOT/data/openclaw-state/openclaw.json" \
      OPENCLAW_AGENT_MANIFEST="$ROOT/data/openclaw-state/agents.manifest.json" \
      A100_RESTORE_OWNER_PID="$$" NODE_COMPILE_CACHE= OPENCLAW_GATEWAY_TOKEN= \
      "$ROOT/scripts/sta100.sh" start-gateway-background 9>&- || return 1
  fi
  local deadline=$((SECONDS + 300))
  while (( SECONDS < deadline )); do
    if [[ -s "$ROOT/data/openclaw-state/openclaw.json" ]] && curl -fsS --max-time 2 "http://127.0.0.1:$port/readyz" >/dev/null 2>&1; then
      if [[ $managed -eq 1 ]]; then systemctl unset-environment A100_RESTORE_OWNER_PID || return 1; fi
      return 0
    fi
    sleep 1
  done
  return 1
}
if ! start_fresh; then
  stop_runtime || { echo 'Failed startup could not be stopped safely' >&2; exit 1; }
  if [[ $repaired -eq 1 ]]; then echo 'Restored runtime could not become ready; inspect recovery and Gateway logs' >&2; exit 1; fi
  repair_code || exit 1
  reset_state || exit 1
  start_fresh || { stop_runtime || true; echo 'Offline repair did not become ready; old configuration was not restored' >&2; exit 1; }
fi
printf '%s Recovery completed (runtimeRepaired=%s); configure models and channels again\n' "$(date -Iseconds)" "$repaired"
