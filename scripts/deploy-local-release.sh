#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$ROOT/scripts/version.sh"
PROJECT_VERSION="$(a100_project_version "$ROOT")"
RELEASE_DIR="${RELEASE_DIR:-$ROOT/release/sta100-release}"
GOOS="${GOOS:-linux}"
GOARCH="${GOARCH:-arm64}"
CUSTOMER_PROFILE="${A100_CUSTOMER_PROFILE:-anfu}"
UPGRADE_LAUNCHER_INTERFACE=1

A100_WEB_DIR="$ROOT/a100-web"
ORCH_DIR="$ROOT/openclaw-orchestrator"
# Platform-specific OpenClaw dependencies are kept outside the shared source
# tree. Set this to a prepared node_modules directory for the target platform.
# When unset, a prepared `.deps/openclaw/linux-$GOARCH` tree is preferred;
# falling back to the source checkout keeps ARM/offline deployments compatible.
OPENCLAW_NODE_MODULES_DIR="${OPENCLAW_NODE_MODULES_DIR:-}"

CHANNEL_PLUGIN_SPECS=(
  "feishu|@openclaw/feishu@2026.6.8"
  "openclaw-weixin|@tencent-weixin/openclaw-weixin@2.4.3"
  "wecom-openclaw-plugin|@wecom/wecom-openclaw-plugin@2026.5.7"
  "whatsapp|@openclaw/whatsapp@2026.6.8"
)

if [[ -x "$ROOT/.tools/go/bin/go" ]]; then
  export PATH="$ROOT/.tools/go/bin:$PATH"
elif [[ -x "$ROOT/.tools/go-1.25.1/bin/go" ]]; then
  export PATH="$ROOT/.tools/go-1.25.1/bin:$PATH"
elif [[ -x "$ROOT/.tools/go-1.25.0/bin/go" ]]; then
  export PATH="$ROOT/.tools/go-1.25.0/bin:$PATH"
fi

require_file() {
  [[ -e "$1" ]] || { echo "missing required path: $1" >&2; exit 1; }
}

customer_profile_field() {
  local field="$1"
  node - "$ROOT/config/customer-profiles.json" "$CUSTOMER_PROFILE" "$field" <<'NODE'
const fs = require('fs');
const [file, id, field] = process.argv.slice(2);
const profiles = JSON.parse(fs.readFileSync(file, 'utf8'));
const profile = profiles[id];
if (!profile || typeof profile[field] !== 'string') process.exit(2);
process.stdout.write(profile[field]);
NODE
}

validate_customer_profile() {
  [[ -f "$ROOT/config/customer-profiles.json" ]] || { echo "missing customer profile catalog" >&2; exit 1; }
  local logo_source desktop_source
  logo_source="$(customer_profile_field logoSource)" || {
    echo "unknown customer profile: $CUSTOMER_PROFILE" >&2
    exit 2
  }
  desktop_source="$(customer_profile_field desktopIconSource)"
  require_file "$ROOT/$logo_source"
  require_file "$ROOT/$desktop_source"
}

# Immutable release dependencies can share inodes with the project cache. This
# keeps a clean deployment logically independent while avoiding hundreds of MB
# of repeated local copies. Fall back to a normal copy across filesystems.
copy_tree_fast() {
  local source="$1"
  local target="$2"
  rm -rf "$target"
  mkdir -p "$(dirname "$target")"
  if cp -al "$source" "$target" 2>/dev/null; then
    return 0
  fi
  rm -rf "$target"
  cp -a "$source" "$target"
}

channel_plugin_cache_key() {
  local spec="$1"
  printf '%s\n' "sta100-channel-cache-v1|linux|$GOARCH|$spec" | sha256sum | awk '{print $1}'
}

# Preserve only immutable package files before a default deployment removes the
# release tree. Runtime state lives under data/ and is never copied here.
prime_channel_plugin_cache() {
  local cache_root="$ROOT/.deps/openclaw/channel-plugins/linux-$GOARCH"
	local entry channel_dir channel_spec expected_version actual_version key key_file
	local source cache_dir
  mkdir -p "$cache_root"
  for entry in "${CHANNEL_PLUGIN_SPECS[@]}"; do
    IFS='|' read -r channel_dir channel_spec <<<"$entry"
    key="$(channel_plugin_cache_key "$channel_spec")"
    key_file="$cache_root/$channel_dir.cache-key"
    cache_dir="$cache_root/$channel_dir"
	if [[ -f "$key_file" && "$(<"$key_file")" == "$key" && -d "$cache_dir/node_modules" ]]; then
		continue
	fi
	source="$RELEASE_DIR/preinstalled-channel-plugins/$channel_dir"
	[[ -f "$source/package.json" && -d "$source/node_modules" ]] || continue
    expected_version="${channel_spec##*@}"
    actual_version="$(node -e 'const fs=require("fs"); console.log(JSON.parse(fs.readFileSync(process.argv[1],"utf8")).version||"")' "$source/package.json")"
    [[ "$actual_version" == "$expected_version" ]] || continue
	copy_tree_fast "$source" "$cache_dir"
	printf '%s\n' "$key" > "$key_file"
  done
}

repair_intx_links() {
  local tree="$1"
  [[ -d "$tree" ]] || return 0
  command -v iconv >/dev/null 2>&1 || {
    echo "iconv is required to repair portable symlink placeholders in $tree" >&2
    return 1
  }
  while IFS= read -r -d '' path; do
    grep -a -q '^IntxLNK' "$path" 2>/dev/null || continue
    local target
    target="$(tail -c +9 "$path" | iconv -f UTF-16LE -t UTF-8 2>/dev/null | tr -d '\000\r\n')" || true
    if [[ -z "$target" || "$target" == /* ]]; then
      echo "invalid portable symlink placeholder: $path" >&2
      return 1
    fi
    rm -f "$path"
    ln -s "$target" "$path"
  done < <(find "$tree" -type f -size -128c -print0)
}

write_release_launcher() {
  mkdir -p "$RELEASE_DIR/scripts"
  cat > "$RELEASE_DIR/scripts/sta100.sh" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail

ROOT="${A100_RUNTIME_ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
CMD="${1:-start}"
if [[ "$CMD" == restore-openclaw ]]; then exec "$ROOT/scripts/restore-openclaw.sh"; fi
LOG_DIR="$ROOT/logs"
if [[ -f "$ROOT/scripts/logging.sh" ]]; then
  source "$ROOT/scripts/logging.sh"
else
  a100_log_path() { printf '%s/%s.log\n' "$LOG_DIR" "$1"; }
  a100_log_write() { printf '%s [%s] %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$2" "$3" >>"$(a100_log_path "$1")"; }
fi
DATA_DIR="$ROOT/data"
RUN_DIR="$ROOT/.run"
ASSET_DIR="$ROOT/assets"
EMOJI_FONT="$ASSET_DIR/NotoColorEmoji.ttf"
OPENCLAW_HOME="${OPENCLAW_HOME:-$DATA_DIR/openclaw-home}"
OPENCLAW_STATE_DIR="${OPENCLAW_STATE_DIR:-$DATA_DIR/openclaw-state}"
OPENCLAW_CONFIG_PATH="${OPENCLAW_CONFIG_PATH:-$OPENCLAW_STATE_DIR/openclaw.json}"
OPENCLAW_AGENT_MANIFEST="${OPENCLAW_AGENT_MANIFEST:-$OPENCLAW_STATE_DIR/agents.manifest.json}"
OPENCLAW_PROFILE="${OPENCLAW_PROFILE:-a100}"
OPENCLAW_GATEWAY_PORT="${OPENCLAW_GATEWAY_PORT:-18789}"
OPENCLAW_BIN="${OPENCLAW_BIN:-$ROOT/openclaw/bin/openclaw}"
STA100_ADDR="${STA100_ADDR:-127.0.0.1:18080}"
STA100_DB_PATH="${STA100_DB_PATH:-$DATA_DIR/sta100.db}"
STA100_MAIL_TOOL_URL="${STA100_MAIL_TOOL_URL:-http://127.0.0.1:${STA100_ADDR##*:}/api/v1/mail-agent/tool}"
XDG_CACHE_HOME="${XDG_CACHE_HOME:-$DATA_DIR/cache}"
STA100_ASSET_DIR="${STA100_ASSET_DIR:-$ROOT/assets}"
STA100_BRANDING_FILE="${STA100_BRANDING_FILE:-$ROOT/assets/branding.json}"
UPGRADE_ROOT="$ROOT/.upgrade"
UPGRADE_STATE_DIR="$UPGRADE_ROOT/state"
# All supported deployments use the same application-local control path.
# Do not accept an arbitrary environment path: the Web and Helper must use
# exactly the same private state and public progress file.
A100_UPGRADE_STATE_DIR="$UPGRADE_STATE_DIR"
UPGRADE_HELPER="${A100_UPGRADE_HELPER:-$ROOT/bin/a100-upgrade-helper}"
if [[ ! -x "$UPGRADE_HELPER" && -x /usr/libexec/a100-private-ai-assistant/a100-upgrade-helper ]]; then
  UPGRADE_HELPER=/usr/libexec/a100-private-ai-assistant/a100-upgrade-helper
fi
UPGRADE_AUTHORIZER="${A100_UPGRADE_AUTHORIZER:-$ROOT/bin/a100-upgrade-authorize}"
if [[ ! -x "$UPGRADE_AUTHORIZER" && -x /usr/libexec/a100-private-ai-assistant/a100-upgrade-authorize ]]; then
  UPGRADE_AUTHORIZER=/usr/libexec/a100-private-ai-assistant/a100-upgrade-authorize
fi
RUNTIME_LAUNCHER="${A100_RUNTIME_LAUNCHER:-$ROOT/scripts/sta100.sh}"
if [[ "$ROOT" == /opt/a100-private-ai-assistant && -x /usr/libexec/a100-private-ai-assistant/a100-runtime-launcher ]]; then
  RUNTIME_LAUNCHER=/usr/libexec/a100-private-ai-assistant/a100-runtime-launcher
fi
STA100_UPGRADE_HELPER="$UPGRADE_HELPER"
# Make local helper commands shipped under $ROOT/bin available to the gateway
# and the desktop-started web process.
export PATH="$ROOT/bin:$PATH"
PID_FILE="$RUN_DIR/a100-web.pid"
GATEWAY_PID_FILE="$RUN_DIR/openclaw-gateway.pid"
GATEWAY_SUPERVISOR_SCRIPT="$RUN_DIR/openclaw-gateway-supervisor.sh"
GATEWAY_SUPERVISOR_STOP_FILE="$RUN_DIR/openclaw-gateway-supervisor.stop"
BIN="$ROOT/bin/a100-web"
SERVICE_NAME="a100-web.service"
GATEWAY_SERVICE_NAME="a100-openclaw-gateway.service"
SYSTEMD_DIR="/etc/systemd/system"
SERVICE_USER_FILE="$UPGRADE_STATE_DIR/service-user"
OPENCLAW_INIT_LOCK="$RUN_DIR/openclaw-init.lock"
OPENCLAW_INIT_LOG="$LOG_DIR/openclaw-init.log"
CRON_MARKER="# STA100_AUTOSTART"

running_in_gateway_systemd_invocation() {
  [[ -n "${INVOCATION_ID:-}" ]] || return 1
  local gateway_invocation
  gateway_invocation="$(systemctl show -p InvocationID --value "$GATEWAY_SERVICE_NAME" 2>/dev/null || true)"
  [[ -n "$gateway_invocation" && "$INVOCATION_ID" == "$gateway_invocation" ]]
}

# Do not let desktop clicks, systemd restarts or a manually issued start
# race an upgrade helper which has already stopped the Web process. The
# helper provides its transaction ID only when it is restoring the service.
UPGRADE_STATUS_FILE="$UPGRADE_STATE_DIR/public-status.json"
GATEWAY_START_TRANSACTION_FILE="$UPGRADE_STATE_DIR/gateway-start-transaction"
if [[ -f "$UPGRADE_STATUS_FILE" ]]; then
  upgrade_phase="$(sed -n 's/.*"phase"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$UPGRADE_STATUS_FILE" | head -n1)"
  upgrade_id="$(sed -n 's/.*"id"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$UPGRADE_STATUS_FILE" | head -n1)"
  case "$upgrade_phase" in
    ""|committed|rolled_back|failed) ;;
    *)
      case "$CMD" in
        start|start-gateway|start-gateway-background|restart|restart-gateway|restart-gateway-full|initialize)
          authorized_upgrade_transaction="${A100_UPGRADE_HELPER_TRANSACTION:-}"
          if [[ "$CMD" == initialize && -r "$GATEWAY_START_TRANSACTION_FILE" ]]; then
            read -r marker_transaction marker_helper_pid < "$GATEWAY_START_TRANSACTION_FILE" || true
            marker_owner="$(stat -c '%u' "$GATEWAY_START_TRANSACTION_FILE" 2>/dev/null || true)"
            state_owner="$(stat -c '%u' "$UPGRADE_STATE_DIR" 2>/dev/null || true)"
            if [[ "$marker_transaction" == "$upgrade_id" && "$marker_helper_pid" =~ ^[0-9]+$ && -d "/proc/$marker_helper_pid" && -n "$marker_owner" && "$marker_owner" == "$state_owner" ]]; then
              authorized_upgrade_transaction="$marker_transaction"
            fi
          fi
          if [[ "$authorized_upgrade_transaction" != "$upgrade_id" ]]; then
            # A Gateway unit must not synchronously recover an interrupted
            # transaction from its own ExecStartPre: recovery may need to
            # start this same unit. Stop this activation cleanly and let the
            # stable desktop launcher recover outside the systemd job.
            if [[ "$CMD" == initialize ]] && running_in_gateway_systemd_invocation; then
              echo "A100 offline upgrade requires recovery before Gateway startup." >&2
              exit 1
            fi
            # A killed Helper releases its flock but leaves a non-terminal
            # transaction behind. Let the stable Helper decide whether it can
            # recover; an active Helper still owns the lock and remains the
            # sole writer of the transaction.
            if A100_UPGRADE_RECOVERY_ATTEMPT="$upgrade_id" "$0" upgrade-recover; then
              :
            else
              echo "A100 Private AI Assistant upgrade is active or requires recovery; please check upgrade status." >&2
              exit 1
            fi
          fi
          ;;
      esac
      ;;
  esac
fi

# Do not allow another desktop start/restart to revive the old Gateway during
# a user-requested recovery. A dead marker is harmless and removed on demand.
if [[ "$CMD" != restore-openclaw && -f "$RUN_DIR/openclaw-restore.active" ]]; then
  restore_owner="$(cat "$RUN_DIR/openclaw-restore.active" 2>/dev/null || true)"
  if [[ "$restore_owner" =~ ^[0-9]+$ && -d "/proc/$restore_owner" ]]; then
    case "$CMD" in
      start|start-gateway|start-gateway-background|restart|restart-gateway|restart-gateway-full|initialize)
        [[ "${A100_RESTORE_OWNER_PID:-}" == "$restore_owner" ]] || { echo 'OpenClaw recovery is in progress; please wait' >&2; exit 1; } ;;
    esac
  else
    rm -f "$RUN_DIR/openclaw-restore.active"
  fi
fi

# The privileged upgrade Helper starts the system Gateway as root, while the
# service itself runs as the installation user. During factory reset the data
# tree is intentionally empty, so let that user create every missing mutable
# directory. Existing preserve-upgrade directories are left untouched.
mkdir_mutable_runtime_dirs() {
  if [[ "$CMD" == upgrade-start-gateway && "$EUID" -eq 0 && -n "${A100_UPGRADE_WEB_USER:-}" ]] &&
    id "$A100_UPGRADE_WEB_USER" >/dev/null 2>&1 && command -v runuser >/dev/null 2>&1; then
    runuser -u "$A100_UPGRADE_WEB_USER" -- mkdir -p "$@"
  else
    mkdir -p "$@"
  fi
}

mkdir_mutable_runtime_dirs "$RUN_DIR" "$LOG_DIR" "$DATA_DIR" "$OPENCLAW_HOME" "$OPENCLAW_STATE_DIR"
mkdir -p "$ROOT/openclaw/workspace"

export OPENCLAW_BIN OPENCLAW_HOME OPENCLAW_STATE_DIR OPENCLAW_CONFIG_PATH OPENCLAW_AGENT_MANIFEST OPENCLAW_PROFILE OPENCLAW_GATEWAY_PORT XDG_CACHE_HOME STA100_ASSET_DIR STA100_BRANDING_FILE
export STA100_DB_PATH STA100_MAIL_TOOL_URL STA100_UPGRADE_HELPER A100_UPGRADE_STATE_DIR
export OPENCLAW_NO_RESPAWN="${OPENCLAW_NO_RESPAWN:-1}"
export OPENCLAW_NO_AUTO_UPDATE=1
export A100_OPENCLAW_LOG_DIR="$LOG_DIR/openclaw"
if [[ -z "${NODE_COMPILE_CACHE:-}" ]]; then
  cache_seed="$(cat "$ROOT/openclaw/package.json" "$ROOT/openclaw/pnpm-lock.yaml" 2>/dev/null; node --version 2>/dev/null || true)"
  cache_fingerprint="$(printf '%s' "$cache_seed" | sha256sum | cut -c1-16)"
  NODE_COMPILE_CACHE="$DATA_DIR/openclaw-compile-cache/$cache_fingerprint"
fi
export NODE_COMPILE_CACHE
mkdir_mutable_runtime_dirs "$NODE_COMPILE_CACHE" "$XDG_CACHE_HOME"
mkdir -p "$ROOT/openclaw/workspace"
if [[ ! -s "$ROOT/openclaw/workspace/AGENTS.md" ]]; then
  printf '%s\n' '# AI Assistant Workspace' '' 'This workspace is managed by OpenClaw.' > "$ROOT/openclaw/workspace/AGENTS.md"
fi

gateway_url() {
  printf 'ws://127.0.0.1:%s' "$OPENCLAW_GATEWAY_PORT"
}

sta100_web_port() {
  local port="${STA100_ADDR##*:}"
  if [[ "$port" =~ ^[0-9]+$ ]]; then
    printf '%s' "$port"
  else
    printf '18080'
  fi
}

systemd_active() {
  command -v systemctl >/dev/null 2>&1 || return 1
  systemctl is-active --quiet "$1" 2>/dev/null
}

systemd_unit_loaded() {
  command -v systemctl >/dev/null 2>&1 || return 1
  [[ "$(systemctl show -p LoadState --value "$1" 2>/dev/null || true)" == "loaded" ]]
}

gateway_process_is_system_managed() {
  local pid="$1"
  [[ "$pid" == "$(systemd_main_pid "$GATEWAY_SERVICE_NAME")" ]] && return 0
  [[ -r "/proc/$pid/cgroup" ]] && grep -Fq "$GATEWAY_SERVICE_NAME" "/proc/$pid/cgroup"
}

a100_gateway_pids() {
  local process_path pid command_line
  for process_path in /proc/[0-9]*; do
    pid="${process_path##*/}"
    [[ -r "$process_path/cmdline" ]] || continue
    command_line="$(tr '\0' ' ' < "$process_path/cmdline" 2>/dev/null || true)"
    [[ " $command_line " == *" $ROOT/openclaw/"* ]] || continue
    [[ " $command_line " == *" gateway "* ]] || continue
    if [[ " $command_line " != *" --port $OPENCLAW_GATEWAY_PORT "* && " $command_line " != *" --port=$OPENCLAW_GATEWAY_PORT "* ]]; then
      continue
    fi
    printf '%s\n' "$pid"
  done
}

gateway_port_is_bound() {
  command -v ss >/dev/null 2>&1 || return 1
  ss -H -ltn "sport = :$OPENCLAW_GATEWAY_PORT" 2>/dev/null | grep -q .
}

wait_for_gateway_port_release() {
  local attempts="${1:-20}"
  for _ in $(seq 1 "$attempts"); do
    [[ -z "$(a100_gateway_pids)" ]] && ! gateway_port_is_bound && return 0
    sleep 1
  done
  return 1
}

stop_residual_a100_gateway_processes() {
  local pids pid
  pids="$(a100_gateway_pids)"
  [[ -n "$pids" ]] || return 0
  for pid in $pids; do
    kill -TERM "$pid" 2>/dev/null || true
  done
  for _ in $(seq 1 10); do
    [[ -z "$(a100_gateway_pids)" ]] && return 0
    sleep 1
  done
  pids="$(a100_gateway_pids)"
  for pid in $pids; do
    kill -KILL "$pid" 2>/dev/null || true
  done
  for _ in $(seq 1 5); do
    [[ -z "$(a100_gateway_pids)" ]] && return 0
    sleep 1
  done
  return 1
}

verify_gateway_ownership_for_upgrade() {
  openclaw_gateway_service_managed || return 0
  local active_state pids pid
  active_state="$(systemctl show -p ActiveState --value "$GATEWAY_SERVICE_NAME" 2>/dev/null || true)"
  case "$active_state" in
    active|activating|reloading) ;;
    *)
      echo "A100 OpenClaw Gateway service is $active_state before upgrade; refusing to stop Web." >&2
      return 1
      ;;
  esac
  pids="$(a100_gateway_pids)"
  if [[ -z "$pids" ]]; then
    echo "A100 OpenClaw Gateway service has no matching Gateway process before upgrade" >&2
    return 1
  fi
  for pid in $pids; do
    if ! gateway_process_is_system_managed "$pid"; then
      echo "A100 Gateway process $pid is not controlled by $GATEWAY_SERVICE_NAME; refusing to stop Web." >&2
      return 1
    fi
  done
  # /readyz aggregates external channel health. A failed or exclusively-bound
  # channel must not prevent a signed local upgrade from safely stopping its
  # own Gateway. Upgrade safety is the started process and its ownership.
  wait_for_openclaw_gateway_started 30 || {
    echo "A100 OpenClaw Gateway did not finish starting before upgrade; refusing to stop Web." >&2
    return 1
  }
}

# Factory reset can repair a Gateway that is failed, stopped, or still loading.
# Do not weaken ordinary upgrade preflight: this narrower check only permits a
# non-ready Gateway when the port is either unused or belongs to this A100
# system unit. A foreign listener or user-scoped copy still blocks the reset.
verify_gateway_ownership_for_factory_reset() {
  openclaw_gateway_service_managed || return 0
  local pids pid
  pids="$(a100_gateway_pids)"
  for pid in $pids; do
    if ! gateway_process_is_system_managed "$pid"; then
      echo "A100 Gateway process $pid is not controlled by $GATEWAY_SERVICE_NAME; refusing factory reset." >&2
      return 1
    fi
  done
  if gateway_port_is_bound && [[ -z "$pids" ]]; then
    echo "Gateway port $OPENCLAW_GATEWAY_PORT is occupied by a process outside the A100 Gateway service; refusing factory reset." >&2
    return 1
  fi
  return 0
}

systemd_active_or_starting() {
  command -v systemctl >/dev/null 2>&1 || return 1
  case "$(systemctl show -p ActiveState --value "$1" 2>/dev/null || true)" in
    active|activating|reloading) return 0 ;;
  esac
  return 1
}

systemd_main_pid() {
  command -v systemctl >/dev/null 2>&1 || return 0
  systemctl show -p MainPID --value "$1" 2>/dev/null | awk '$1 != "0" {print $1; exit}'
}

openclaw_gateway_live() {
  command -v curl >/dev/null 2>&1 || return 1
  curl -fsS --max-time 2 "http://127.0.0.1:${OPENCLAW_GATEWAY_PORT}/healthz" >/dev/null 2>&1
}

openclaw_gateway_started() {
  local snapshot
  snapshot="$(openclaw_gateway_startup_snapshot)" || return 1
  [[ "$snapshot" =~ \"ready\"[[:space:]]*:[[:space:]]*true ]]
}

openclaw_gateway_startup_snapshot() {
  command -v curl >/dev/null 2>&1 || return 1
  curl -fsS --max-time 2 "http://127.0.0.1:${OPENCLAW_GATEWAY_PORT}/startupz" 2>/dev/null
}

openclaw_gateway_instance_id() {
  openclaw_gateway_startup_snapshot | sed -n 's/.*"instanceId"[[:space:]]*:[[:space:]]*"\([0-9][0-9]*:[0-9][0-9]*\)".*/\1/p'
}

openclaw_gateway_ready() {
  command -v curl >/dev/null 2>&1 || return 1
  curl -fsS --max-time 2 "http://127.0.0.1:${OPENCLAW_GATEWAY_PORT}/readyz" >/dev/null 2>&1
}

openclaw_gateway_service_running() {
  systemd_active_or_starting "$GATEWAY_SERVICE_NAME"
}

openclaw_gateway_service_managed() {
  systemd_unit_loaded "$GATEWAY_SERVICE_NAME"
}

# A100 owns the Gateway through the system unit above. OpenClaw itself can
# also install a per-user unit for the same profile; when both owners exist,
# they race for port 18789 and the later process exits with 78/CONFIG. Only
# touch the A100 profile's native unit and only when the user's systemd bus is
# available. Other OpenClaw profiles and user services remain untouched.
native_openclaw_gateway_unit() {
  printf 'openclaw-gateway-%s.service' "$OPENCLAW_PROFILE"
}

disable_native_openclaw_user_gateway() {
  local service_user="$1"
  [[ -n "$service_user" && "$service_user" != root ]] || return 0
  id "$service_user" >/dev/null 2>&1 || return 0

  local service_uid service_home runtime_dir bus_address unit
  service_uid="$(id -u "$service_user")"
  service_home="$(getent passwd "$service_user" | awk -F: 'NR==1 {print $6}')"
  runtime_dir="/run/user/$service_uid"
  bus_address="unix:path=$runtime_dir/bus"
  unit="$(native_openclaw_gateway_unit)"
  # A user unit can only be live when its user manager is reachable through
  # this bus. Treat an unavailable desktop session as no running user unit;
  # the subsequent port and process ownership checks remain authoritative.
  [[ -S "$runtime_dir/bus" ]] || return 0

  runuser -u "$service_user" -- env \
    HOME="$service_home" \
    XDG_RUNTIME_DIR="$runtime_dir" \
    DBUS_SESSION_BUS_ADDRESS="$bus_address" \
    systemctl --user disable --now "$unit" >/dev/null 2>&1 || true

  for _ in $(seq 1 10); do
    if ! runuser -u "$service_user" -- env \
      HOME="$service_home" \
      XDG_RUNTIME_DIR="$runtime_dir" \
      DBUS_SESSION_BUS_ADDRESS="$bus_address" \
      systemctl --user is-active --quiet "$unit" >/dev/null 2>&1; then
      return 0
    fi
    sleep 1
  done
  echo "native OpenClaw user Gateway $unit for $service_user remains active" >&2
  return 1
}

recover_interrupted_state() {
  local gateway_pids
  gateway_pids="$(pgrep -f "$ROOT/openclaw.*gateway" 2>/dev/null || true)"
  if [[ -n "$gateway_pids" ]]; then
    return 0
  fi
  local lock_dir="$OPENCLAW_STATE_DIR/tmp"
  [[ -d "$lock_dir" ]] || return 0

  # OpenClaw's JSON lock contains the owning PID. Be conservative when a
  # matching Gateway owner is still alive, but do not let the unrelated web
  # process preserve locks left behind by a dead Gateway.
  local lock_file lock_pid
  while IFS= read -r -d '' lock_file; do
    lock_pid="$(sed -n 's/.*"pid"[[:space:]]*:[[:space:]]*\([0-9][0-9]*\).*/\1/p' "$lock_file" 2>/dev/null | head -n1)"
    if [[ -n "$lock_pid" ]] && kill -0 "$lock_pid" 2>/dev/null && [[ -r "/proc/$lock_pid/cmdline" ]] &&
      tr '\0' ' ' < "/proc/$lock_pid/cmdline" | grep -Eq "$ROOT/openclaw/.*gateway|openclaw-gateway"; then
      return 0
    fi
  done < <(find "$lock_dir" -maxdepth 2 -type f \( -name 'gateway*.lock' -o -name 'gateway.state.lock' \) -print0 2>/dev/null)

  find "$lock_dir" -maxdepth 2 -type f \
    \( -name 'gateway*.lock' -o -name 'gateway*.lock.sqlite' \
       -o -name 'gateway*.lock.sqlite-journal' -o -name 'gateway*.lock.sqlite-wal' \
       -o -name 'gateway*.lock.sqlite-shm' \) -delete 2>/dev/null || true
}

openclaw_gateway_running() {
  openclaw_gateway_supervisor_running && return 0
  openclaw_gateway_started && return 0
  openclaw_gateway_service_running && return 0
  [[ -f "$GATEWAY_PID_FILE" ]] || return 1
  local pid
  pid="$(cat "$GATEWAY_PID_FILE" 2>/dev/null || true)"
  [[ -n "$pid" ]] || return 1
  kill -0 "$pid" 2>/dev/null || return 1
  [[ -r "/proc/$pid/cmdline" ]] && tr '\0' ' ' < "/proc/$pid/cmdline" | grep -Eq "openclaw-gateway|openclaw.mjs gateway|$ROOT/openclaw/bin/openclaw"
}

openclaw_gateway_supervisor_running() {
  [[ -f "$GATEWAY_PID_FILE" ]] || return 1
  local pid
  pid="$(cat "$GATEWAY_PID_FILE" 2>/dev/null || true)"
  [[ -n "$pid" ]] || return 1
  kill -0 "$pid" 2>/dev/null || return 1
  [[ -r "/proc/$pid/cmdline" ]] && tr '\0' ' ' < "/proc/$pid/cmdline" | grep -Fq "$GATEWAY_SUPERVISOR_SCRIPT"
}

openclaw_gateway_status_text() {
  if openclaw_gateway_ready; then
    local pid
    pid="$(systemd_main_pid "$GATEWAY_SERVICE_NAME")"
    if [[ -n "$pid" ]]; then
      echo "running: systemd pid $pid, ready"
    elif [[ -f "$GATEWAY_PID_FILE" ]]; then
      echo "running: pid $(cat "$GATEWAY_PID_FILE"), ready"
    else
      echo "running: ready"
    fi
    return 0
  fi
  if openclaw_gateway_started; then
    local pid
    pid="$(systemd_main_pid "$GATEWAY_SERVICE_NAME")"
    if [[ -n "$pid" ]]; then
      echo "running: systemd pid $pid, degraded"
    elif [[ -f "$GATEWAY_PID_FILE" ]]; then
      echo "running: pid $(cat "$GATEWAY_PID_FILE"), degraded"
    else
      echo "running: degraded"
    fi
    return 0
  fi
  if openclaw_gateway_live; then
    echo "starting: gateway core not ready"
    return 0
  fi
  if openclaw_gateway_service_running; then
    local pid
    pid="$(systemd_main_pid "$GATEWAY_SERVICE_NAME")"
    echo "starting: systemd${pid:+ pid $pid}, gateway not ready"
    return 0
  fi
  if [[ -f "$GATEWAY_PID_FILE" ]]; then
    local pid
    pid="$(cat "$GATEWAY_PID_FILE" 2>/dev/null || true)"
    if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then
      echo "starting: pid $pid, gateway not ready"
      return 0
    fi
  fi
  echo "not running"
  return 1
}

bootstrap_openclaw_state_unlocked() {
  OPENCLAW_INIT_LOG="$(a100_log_path openclaw-init)"
  a100_log_write openclaw-init INFO 'OpenClaw static initialization started' || echo 'A100 init log write failed' >&2
  if [[ -x "$ROOT/openclaw/scripts/bootstrap-state.sh" ]]; then
    if [[ -x "$ROOT/bin/a100-log" ]]; then
      OPENCLAW_REPO="$ROOT/openclaw" A100_SUBAGENT_POLICY_PATH="$ROOT/runtime/arm-subagent-policy.json" "$ROOT/scripts/run-with-logs.sh" openclaw-init "$ROOT/openclaw/scripts/bootstrap-state.sh"
    else
      OPENCLAW_REPO="$ROOT/openclaw" A100_SUBAGENT_POLICY_PATH="$ROOT/runtime/arm-subagent-policy.json" "$ROOT/openclaw/scripts/bootstrap-state.sh" >>"$OPENCLAW_INIT_LOG" 2>&1
    fi
  fi
  if [[ ! -f "$OPENCLAW_AGENT_MANIFEST" ]]; then
    cat > "$OPENCLAW_AGENT_MANIFEST" <<'JSON'
{
  "schema_version": 1,
  "workspace_root": ".",
  "agents": [
    {
      "id": "mail_reader",
      "name": "Mail Reader",
      "technical_name": "mail_reader",
      "emoji": "✉️",
      "workspace": "~/.openclaw/workspace-mail-reader",
      "role": "domain",
      "visibility": "business",
      "instructions": "You are the OpenClaw mail_reader Agent with normal OpenClaw capabilities plus the A100 mailbox adapter. Use a100_mail for registered accounts when appropriate. When the request permits internet search, use configured web_search or web_fetch tools for current public information, identify source URLs in the response, and explain clearly if the tool is unavailable. Search sent mail with mailbox=sent and query=ALL; retain mailbox=sent when reading a sent result. Ask for confirmation before sending mail. Never request or expose passwords or authorization codes in chat."
    }
  ]
}
JSON
  fi
  # Database initialization belongs to OpenClaw's node-host startup. Running
  # the full Doctor here enters global maintenance and can contend with its own
  # nested lifecycle coordinator. It also makes a desktop launch capable of
  # moving SQLite files. Keep this phase limited to static configuration and
  # packaged plugin preparation; the Gateway creates a pristine canonical
  # database under the same systemd start transaction.
  OPENCLAW_INIT_LOG="$(a100_log_path openclaw-init)"
  a100_log_write openclaw-init INFO 'OpenClaw static initialization completed' || echo 'A100 init log write failed' >&2
}

bootstrap_openclaw_state() {
  local lock_timeout="${STA100_INIT_LOCK_TIMEOUT_SECONDS:-300}"
  if command -v flock >/dev/null 2>&1; then
    local lock_status=0
    (
      if ! flock -w "$lock_timeout" 9; then
        echo "OpenClaw state initialization is already running; timed out after ${lock_timeout}s" >&2
        exit 1
      fi
      bootstrap_openclaw_state_unlocked
    ) 9>"$OPENCLAW_INIT_LOCK" || lock_status=$?
    return "$lock_status"
  fi

  # util-linux provides flock on supported Ubuntu installations. Keep a
  # conservative mkdir fallback for stripped-down development environments.
  local lock_dir="${OPENCLAW_INIT_LOCK}.d"
  if ! mkdir "$lock_dir" 2>/dev/null; then
    echo "OpenClaw state initialization is already running" >&2
    return 1
  fi
  local init_status=0
  bootstrap_openclaw_state_unlocked || init_status=$?
  rmdir "$lock_dir" 2>/dev/null || true
  return "$init_status"
}

start_openclaw_gateway() {
  if openclaw_gateway_running; then
    return 0
  fi
  if openclaw_gateway_service_managed; then
    # A loaded system service remains the sole process owner even while it is
    # failed or in systemd's auto-restart delay. Never race it with nohup.
    if systemctl --no-ask-password start "$GATEWAY_SERVICE_NAME" >/dev/null 2>&1; then
      return 0
    fi
    if openclaw_gateway_service_running; then
      return 0
    fi
    echo "OpenClaw Gateway is managed by systemd, but the service start request was rejected" >&2
    return 1
  fi
  bootstrap_openclaw_state
  rm -f "$GATEWAY_SUPERVISOR_STOP_FILE"
  cat > "$GATEWAY_SUPERVISOR_SCRIPT" <<'SUPERVISOR_EOF'
#!/usr/bin/env bash
set -u

trap 'exit 0' TERM INT HUP
while [[ ! -e "$GATEWAY_SUPERVISOR_STOP_FILE" ]]; do
  "$OPENCLAW_BIN" gateway --port "$OPENCLAW_GATEWAY_PORT"
  status=$?
  [[ -e "$GATEWAY_SUPERVISOR_STOP_FILE" ]] && exit 0
  printf 'WARNING: OpenClaw gateway exited with status %s; retrying in 5s\n' "$status"
  sleep 5
  done
SUPERVISOR_EOF
  chmod 700 "$GATEWAY_SUPERVISOR_SCRIPT"
  export GATEWAY_SUPERVISOR_STOP_FILE OPENCLAW_BIN OPENCLAW_GATEWAY_PORT LOG_DIR
  a100_log_write openclaw-gateway INFO 'OpenClaw Gateway start requested' || echo 'A100 gateway log write failed' >&2
  if [[ -x "$ROOT/bin/a100-log" ]]; then
    nohup setsid "$ROOT/scripts/run-with-logs.sh" openclaw-gateway "$GATEWAY_SUPERVISOR_SCRIPT" >/dev/null 2>&1 </dev/null &
  else
    nohup setsid "$GATEWAY_SUPERVISOR_SCRIPT" >>"$LOG_DIR/openclaw-gateway.log" 2>&1 </dev/null &
  fi
  echo $! > "$GATEWAY_PID_FILE"
  sleep 0.8
  if ! kill -0 "$(cat "$GATEWAY_PID_FILE")" 2>/dev/null; then
    echo "warning: OpenClaw gateway failed to start. Recent log:" >&2
    tail -40 "$LOG_DIR/openclaw-gateway.log" >&2 || true
    rm -f "$GATEWAY_PID_FILE"
    return 1
  fi
}

wait_for_openclaw_gateway() {
	local attempts="${1:-30}"
	for _ in $(seq 1 "$attempts"); do
		if openclaw_gateway_service_managed; then
			case "$(systemctl show -p ActiveState --value "$GATEWAY_SERVICE_NAME" 2>/dev/null || true)" in
				active|activating|reloading) ;;
				*) return 1 ;;
			esac
		fi
		openclaw_gateway_ready && return 0
    sleep 1
  done
  return 1
}

# Lifecycle checks intentionally use /startupz, not /readyz. The latter
# includes third-party channel health, while installation and upgrade only need
# to know that the owned Gateway has completed its local startup.
wait_for_openclaw_gateway_started() {
	local attempts="${1:-30}" previous_instance="${2:-}" snapshot instance
	for _ in $(seq 1 "$attempts"); do
		if openclaw_gateway_service_managed; then
			case "$(systemctl show -p ActiveState --value "$GATEWAY_SERVICE_NAME" 2>/dev/null || true)" in
				active|activating|reloading) ;;
				*) return 1 ;;
			esac
		fi
		snapshot="$(openclaw_gateway_startup_snapshot)" || snapshot=''
    instance="$(printf '%s' "$snapshot" | sed -n 's/.*"instanceId"[[:space:]]*:[[:space:]]*"\([0-9][0-9]*:[0-9][0-9]*\)".*/\1/p')"
    if [[ "$snapshot" =~ \"ready\"[[:space:]]*:[[:space:]]*true ]] && [[ -n "$instance" ]] && [[ -z "$previous_instance" || "$instance" != "$previous_instance" ]]; then
      return 0
    fi
    sleep 1
  done
  return 1
}

gateway_upgrade_diagnostics() {
	if openclaw_gateway_service_managed; then
		echo "A100 Gateway systemd state:" >&2
		systemctl show "$GATEWAY_SERVICE_NAME" \
			-p ActiveState -p SubState -p Result -p ExecMainStatus -p MainPID --no-pager >&2 2>/dev/null || true
	fi
	local pids pid command_line
	pids="$(a100_gateway_pids)"
	if [[ -n "$pids" ]]; then
		for pid in $pids; do
			command_line="$(tr '\0' ' ' < "/proc/$pid/cmdline" 2>/dev/null || true)"
			echo "A100 Gateway process pid=$pid system_managed=$(gateway_process_is_system_managed "$pid" && echo yes || echo no) command=$command_line" >&2
		done
	else
		echo "No A100 Gateway process matching this installation and port was found." >&2
	fi
	if gateway_port_is_bound; then
		echo "Gateway port $OPENCLAW_GATEWAY_PORT is currently occupied:" >&2
		ss -H -ltnp "sport = :$OPENCLAW_GATEWAY_PORT" >&2 2>/dev/null || true
	else
		echo "Gateway port $OPENCLAW_GATEWAY_PORT is not listening." >&2
	fi
}

web_running() {
  web_pid_file_running && return 0
  systemd_active "$SERVICE_NAME" && return 0
  web_http_ready && return 0
  return 1
}

web_pid_file_running() {
  [[ -f "$PID_FILE" ]] || return 1
  local pid
  pid="$(cat "$PID_FILE" 2>/dev/null || true)"
  [[ -n "$pid" ]] || return 1
  kill -0 "$pid" 2>/dev/null || return 1
  [[ -r "/proc/$pid/cmdline" ]] && tr '\0' ' ' < "/proc/$pid/cmdline" | grep -q "$BIN"
}

web_http_ready() {
  command -v curl >/dev/null 2>&1 || return 1
  curl -fsS --max-time 2 "http://127.0.0.1:$(sta100_web_port)/api/health" >/dev/null 2>&1
}

web_status_text() {
  if web_pid_file_running; then
    echo "running: pid $(cat "$PID_FILE")"
    return 0
  fi
  if systemd_active "$SERVICE_NAME"; then
    local pid
    pid="$(systemd_main_pid "$SERVICE_NAME")"
    if web_http_ready; then
      echo "running: systemd${pid:+ pid $pid}, healthy"
    else
      echo "starting: systemd${pid:+ pid $pid}, health not ready"
    fi
    return 0
  fi
  if web_http_ready; then
    echo "running: http healthy"
    return 0
  fi
  echo "not running"
  return 1
}

start() {
  cd "$ROOT"
  # A DEB-installed Gateway owns all OpenClaw initialization through systemd.
  # The desktop path must never repair locks or run Doctor while that service
  # is still completing a slow ARM cold start.
  if ! openclaw_gateway_service_managed; then
    recover_interrupted_state
  fi
  if web_running; then
    if [[ -f "$PID_FILE" ]]; then
      echo "a100-web already running: $(cat "$PID_FILE")"
    else
      echo "a100-web already running"
    fi
    if ! openclaw_gateway_running; then
      echo "starting OpenClaw gateway..."
      start_openclaw_gateway || echo "warning: OpenClaw gateway could not be started." >&2
    fi
    return 0
  fi
  if [[ -f "$PID_FILE" ]]; then
    rm -f "$PID_FILE"
  fi
  start_openclaw_gateway || echo "warning: OpenClaw gateway is unavailable; A100 Private AI Assistant will still start, but OpenClaw features may be unavailable." >&2
  # The configuration UI does not depend on the gateway being ready. Starting
  # it immediately keeps the desktop launcher responsive while OpenClaw loads
  # its bundled plugins in the background.
  a100_log_write a100-web INFO 'A100 web service start requested' || echo 'A100 web log write failed' >&2
  local web_args=(-addr "$STA100_ADDR")
  if [[ -n "${A100_UPGRADE_HELPER_TRANSACTION:-}" ]]; then
    web_args=(--upgrade-start -addr "$STA100_ADDR")
    if [[ "${A100_UPGRADE_FACTORY_RESET_START:-0}" == 1 ]]; then
      web_args=(--upgrade-start --factory-reset-start -addr "$STA100_ADDR")
    fi
  fi
  if [[ -x "$ROOT/bin/a100-log" ]]; then
    nohup setsid "$ROOT/scripts/run-with-logs.sh" a100-web "$BIN" "${web_args[@]}" >/dev/null 2>&1 </dev/null &
  else
    nohup setsid "$BIN" "${web_args[@]}" >>"$LOG_DIR/a100-web.log" 2>&1 </dev/null &
  fi
  echo $! > "$PID_FILE"
  sleep 0.5
  if ! kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
    echo "a100-web failed to start. Recent log:" >&2
    tail -40 "$LOG_DIR/a100-web.log" >&2 || true
    rm -f "$PID_FILE"
    exit 1
  fi
  echo "started: $(cat "$PID_FILE")"
  # Desktop convenience: open the local assistant in the user's browser.
  if [[ "${STA100_OPEN_BROWSER:-1}" == "1" ]]; then
    local url="http://127.0.0.1:${STA100_ADDR##*:}"
    if command -v xdg-open >/dev/null 2>&1; then
      (sleep 1; xdg-open "$url" >/dev/null 2>&1 || true) &
    elif command -v sensible-browser >/dev/null 2>&1; then
      (sleep 1; sensible-browser "$url" >/dev/null 2>&1 || true) &
    fi
  fi
}

stop_openclaw_gateway() {
  if openclaw_gateway_service_managed; then
    # sta100.sh stop controls the desktop web process. The DEB-installed
    # Gateway is an independent boot service and remains owned by systemd.
    rm -f "$GATEWAY_PID_FILE"
    return 0
  fi
  stop_direct_openclaw_gateway
}

stop_direct_openclaw_gateway() {
  touch "$GATEWAY_SUPERVISOR_STOP_FILE"
  if [[ -f "$GATEWAY_PID_FILE" ]]; then
    local pid
    pid="$(cat "$GATEWAY_PID_FILE" 2>/dev/null || true)"
    if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then
      # gateway is launched under setsid; stop its whole process group and
      # wait for the child server to release the port before a restart.
      kill -- "-$pid" 2>/dev/null || kill "$pid" 2>/dev/null || true
      for _ in $(seq 1 12); do
        kill -0 "$pid" 2>/dev/null || break
        sleep 1
      done
    fi
    rm -f "$GATEWAY_PID_FILE"
  fi
  # A copied/redeployed release can lose its PID file while its old portable
  # Gateway is still alive. Stop only processes whose command line points at
  # this release, otherwise restart-gateway would accept the old listener and
  # return without loading newly installed provider plugins.
  local owned_gateway_pids
  owned_gateway_pids="$(pgrep -f "$ROOT/openclaw/(openclaw\\.mjs|app/node_modules/openclaw/openclaw\\.mjs) gateway" 2>/dev/null || true)"
  local owned_pid
  for owned_pid in $owned_gateway_pids; do
    if kill -0 "$owned_pid" 2>/dev/null; then
      kill -- "-$owned_pid" 2>/dev/null || kill "$owned_pid" 2>/dev/null || true
      for _ in $(seq 1 12); do
        kill -0 "$owned_pid" 2>/dev/null || break
        sleep 1
      done
    fi
  done
  rm -f "$GATEWAY_SUPERVISOR_SCRIPT" "$GATEWAY_SUPERVISOR_STOP_FILE"
}

# Resolve only the process reported by our local startup probe. A packaged
# compile-cache launcher can remain systemd's MainPID while the Gateway runs
# in its child; SIGUSR1 sent to that wrapper never reaches the Gateway.
managed_gateway_restart_pid() {
  local instance="$1" main_pid="$2" pid ancestor parent depth
  [[ "$instance" =~ ^[1-9][0-9]{0,9}:[0-9]+$ ]] || return 1
  [[ "$main_pid" =~ ^[1-9][0-9]{0,9}$ ]] || return 1
  pid="${instance%%:*}"
  [[ "$pid" -gt 1 && "$main_pid" -gt 1 ]] || return 1
  kill -0 "$pid" 2>/dev/null && kill -0 "$main_pid" 2>/dev/null || return 1
  # Check both the installation identity and the live service process tree.
  # Do not search for or signal other Node processes on the machine.
  grep -Fzxq "OPENCLAW_STATE_DIR=$OPENCLAW_STATE_DIR" "/proc/$pid/environ" 2>/dev/null || return 1
  grep -Fzxq "OPENCLAW_CONFIG_PATH=$OPENCLAW_CONFIG_PATH" "/proc/$pid/environ" 2>/dev/null || return 1
  cmp -s "/proc/$pid/cgroup" "/proc/$main_pid/cgroup" || return 1
  ancestor="$pid"
  for ((depth=0; depth<64; depth++)); do
    [[ "$ancestor" == "$main_pid" ]] && break
    parent="$(awk '/^PPid:/ {print $2; exit}' "/proc/$ancestor/status" 2>/dev/null)" || return 1
    [[ "$parent" =~ ^[1-9][0-9]{0,9}$ && "$parent" -gt 1 && "$parent" != "$ancestor" ]] || return 1
    ancestor="$parent"
  done
  [[ "$ancestor" == "$main_pid" ]] || return 1
  # Recheck after /proc reads: a concurrent service restart must not make us
  # signal an obsolete instance or report that it was successfully restarted.
  [[ "$(systemd_main_pid "$GATEWAY_SERVICE_NAME")" == "$main_pid" ]] || return 1
  [[ "$(openclaw_gateway_instance_id)" == "$instance" ]] || return 1
  printf '%s\n' "$pid"
}

restart_openclaw_gateway_with_probe() {
  local probe="$1" success_label="$2" previous_instance
  previous_instance="$(openclaw_gateway_instance_id)" || previous_instance=''
  # OpenClaw's own `gateway restart` intentionally refuses portable state
  # directories. Restart through the release owner instead, keeping the web
  # process alive so a QR authorization request can receive its result.
  if openclaw_gateway_service_managed; then
    local pid restart_pid
    pid="$(systemd_main_pid "$GATEWAY_SERVICE_NAME")"
    # A root/operator invocation should ask systemd to restart immediately.
    # The desktop UI normally runs without administrative privileges, so use
    # --no-ask-password. If restart authorization is unavailable, request
    # OpenClaw's supported in-process restart instead of SIGTERM: a clean
    # SIGTERM exits with status 0 and Restart=on-failure deliberately will
    # not recreate the service. If the service is already stopped, try an
    # explicit start and report permission failures rather than masking them.
    if systemctl --no-ask-password restart "$GATEWAY_SERVICE_NAME" >/dev/null 2>&1; then
      :
    elif [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then
      if [[ -z "$previous_instance" ]]; then
        echo "A100 cannot confirm the current Gateway instance before in-process restart; retry when its startup probe responds" >&2
        return 1
      fi
      restart_pid="$(managed_gateway_restart_pid "$previous_instance" "$pid")" || {
        echo "A100 cannot verify the current Gateway process belongs to this installation and service; restart was not requested" >&2
        return 1
      }
      if ! kill -USR1 "$restart_pid" 2>/dev/null; then
        echo "A100 Private AI Assistant could not request an in-process Gateway restart" >&2
        return 1
      fi
    elif ! systemctl --no-ask-password start "$GATEWAY_SERVICE_NAME" >/dev/null 2>&1; then
      echo "A100 Private AI Assistant OpenClaw gateway is managed by systemd, but restart permission was denied" >&2
      return 1
    fi
  else
    stop_openclaw_gateway
    start_openclaw_gateway
  fi
  # A bundled gateway can take noticeably longer to reload its plugins on
  # constrained ARM hardware. Only local startup and a new generation complete
  # this lifecycle wait; callers verify RPC and account authentication separately.
	if ! "$probe" 180 "$previous_instance"; then
    local snapshot
    snapshot="$(openclaw_gateway_startup_snapshot)" || snapshot=''
    if [[ -n "$previous_instance" && "$snapshot" =~ \"ready\"[[:space:]]*:[[:space:]]*true ]] &&
      [[ "$(printf '%s' "$snapshot" | sed -n 's/.*"instanceId"[[:space:]]*:[[:space:]]*"\([0-9][0-9]*:[0-9][0-9]*\)".*/\1/p')" == "$previous_instance" ]]; then
      echo "A100_GATEWAY_RESTART_NOT_APPLIED: the previous Gateway instance is still running; restart has not taken effect" >&2
      return 1
    fi
    echo "A100 Private AI Assistant OpenClaw gateway did not become $success_label after restart" >&2
    return 1
  fi
}

restart_openclaw_gateway() {
  restart_openclaw_gateway_with_probe wait_for_openclaw_gateway_started started
}

# Explicit recovery from Settings must replace the process, including when its
# event loop cannot answer probes or handle signals. Configuration reloads keep
# using restart_openclaw_gateway; they must not inherit this stronger action.
restart_openclaw_gateway_full() {
  local previous_instance previous_pid previous_invocation current_pid current_invocation
  previous_instance="$(openclaw_gateway_instance_id)" || previous_instance=''
  if openclaw_gateway_service_managed; then
    previous_pid="$(systemd_main_pid "$GATEWAY_SERVICE_NAME")"
    previous_invocation="$(systemctl show -p InvocationID --value "$GATEWAY_SERVICE_NAME" 2>/dev/null || true)"
    if ! systemctl --no-ask-password restart "$GATEWAY_SERVICE_NAME"; then
      # Deb installation grants exactly this command, not arbitrary systemctl
      # arguments or root execution of the writable application scripts.
      if [[ "$EUID" -eq 0 ]] || ! command -v sudo >/dev/null 2>&1 ||
        ! sudo -n -- /usr/bin/systemctl --no-ask-password restart a100-openclaw-gateway.service; then
        echo "A100_GATEWAY_FULL_RESTART_DENIED: could not restart the Gateway system service; no in-process restart was attempted" >&2
        return 1
      fi
    fi
    current_pid="$(systemd_main_pid "$GATEWAY_SERVICE_NAME")"
    current_invocation="$(systemctl show -p InvocationID --value "$GATEWAY_SERVICE_NAME" 2>/dev/null || true)"
    if [[ ! "$current_pid" =~ ^[1-9][0-9]*$ || "$current_pid" == 1 ]] ||
      [[ -n "$previous_pid" && "$current_pid" == "$previous_pid" ]] ||
      [[ -n "$previous_invocation" && "$current_invocation" == "$previous_invocation" ]]; then
      echo "A100 Gateway full restart did not create a new service process" >&2
      return 1
    fi
  else
    previous_pid="$(cat "$GATEWAY_PID_FILE" 2>/dev/null || true)"
    stop_openclaw_gateway
    if { [[ "$previous_pid" =~ ^[1-9][0-9]*$ ]] && kill -0 "$previous_pid" 2>/dev/null; } || gateway_port_is_bound; then
      echo "A100 Gateway old process or listener did not stop; full restart was not confirmed" >&2
      return 1
    fi
    start_openclaw_gateway
  fi
  if ! wait_for_openclaw_gateway_started 180 "$previous_instance"; then
    echo "A100 Gateway did not finish startup after full process restart" >&2
    return 1
  fi
}

# Replacing WeCom credentials must discard a running connector that still owns
# the old WebSocket. Its external connection may be unhealthy, so only wait
# for the local Gateway lifecycle here; account authentication is verified by
# the Go service immediately afterwards.
restart_openclaw_gateway_for_wecom_config() {
  restart_openclaw_gateway_with_probe wait_for_openclaw_gateway_started started
}

# These commands are reserved for the root-owned upgrade Helper. Unlike the
# normal desktop stop command, they may control the systemd-owned Gateway, but
# only after the Helper has verified a signed managed-plugin transaction.
stop_openclaw_gateway_for_upgrade() {
  if openclaw_gateway_service_managed; then
    if ! systemctl --no-ask-password stop "$GATEWAY_SERVICE_NAME"; then
      echo "A100 OpenClaw Gateway system service did not stop" >&2
      return 1
    fi
    # Stop only a process whose command line is in this application root and
    # uses this Gateway port. This handles a detached process without touching
    # another application's listener.
    stop_residual_a100_gateway_processes || {
      echo "A100 OpenClaw Gateway residual process did not stop" >&2
      return 1
    }
    if ! wait_for_gateway_port_release 20; then
      echo "Gateway port $OPENCLAW_GATEWAY_PORT remains occupied after stopping A100 Gateway" >&2
      return 1
    fi
  else
    if [[ "$EUID" -eq 0 && -n "${A100_UPGRADE_WEB_USER:-}" && "${A100_UPGRADE_GATEWAY_AS_USER:-}" != 1 ]]; then
      exec runuser --preserve-environment -u "$A100_UPGRADE_WEB_USER" -- env A100_UPGRADE_GATEWAY_AS_USER=1 "$0" upgrade-stop-gateway
    fi
    stop_direct_openclaw_gateway
  fi
}

preflight_openclaw_gateway_for_upgrade() {
  disable_native_openclaw_user_gateway "${A100_UPGRADE_WEB_USER:-}" || return 1
  verify_gateway_ownership_for_upgrade
}

preflight_openclaw_gateway_for_factory_reset() {
  disable_native_openclaw_user_gateway "${A100_UPGRADE_WEB_USER:-}" || return 1
  verify_gateway_ownership_for_factory_reset
}

start_openclaw_gateway_for_upgrade() {
  if openclaw_gateway_service_managed; then
    # Repeat this immediately before the system service starts. A user-level
    # OpenClaw service can be activated after preflight while Web is stopped.
    disable_native_openclaw_user_gateway "${A100_UPGRADE_WEB_USER:-}" || return 1
    if gateway_port_is_bound; then
      echo "Gateway port $OPENCLAW_GATEWAY_PORT is occupied before starting A100 Gateway" >&2
      return 1
    fi
    local marker_created=false start_result=0
    if [[ "${A100_UPGRADE_HELPER_TRANSACTION:-}" =~ ^[a-f0-9]{24}$ ]]; then
      # systemd does not inherit the environment of `systemctl start`. Keep a
      # root-owned, short-lived identity so ExecStartPre can recognize the same
      # active Helper instead of recursively invoking upgrade recovery.
      printf '%s %s\n' "$A100_UPGRADE_HELPER_TRANSACTION" "$PPID" > "$GATEWAY_START_TRANSACTION_FILE"
      chmod 0644 "$GATEWAY_START_TRANSACTION_FILE"
      marker_created=true
    fi
    if ! systemctl --no-ask-password start "$GATEWAY_SERVICE_NAME"; then
      start_result=1
    fi
    if [[ "$start_result" -eq 0 ]] && ! wait_for_openclaw_gateway_started 180; then
      start_result=1
    fi
    if [[ "$start_result" -eq 0 ]] && ! verify_gateway_ownership_for_upgrade; then
      start_result=1
    fi
    if [[ "$marker_created" == true ]]; then
      rm -f "$GATEWAY_START_TRANSACTION_FILE"
    fi
    if [[ "$start_result" -ne 0 ]]; then
      echo "A100 OpenClaw Gateway did not finish starting after the managed plugin replacement" >&2
      gateway_upgrade_diagnostics
      return 1
    fi
    return 0
  else
    if [[ "$EUID" -eq 0 && -n "${A100_UPGRADE_WEB_USER:-}" && "${A100_UPGRADE_GATEWAY_AS_USER:-}" != 1 ]]; then
      exec runuser --preserve-environment -u "$A100_UPGRADE_WEB_USER" -- env A100_UPGRADE_GATEWAY_AS_USER=1 "$0" upgrade-start-gateway
    fi
    start_openclaw_gateway
  fi
  if ! wait_for_openclaw_gateway_started 180; then
    echo "A100 OpenClaw Gateway did not finish starting after the managed plugin replacement" >&2
    gateway_upgrade_diagnostics
    return 1
  fi
  # Require the listener to remain owned by the system unit after a managed
  # plugin replacement. Channel health is deliberately not part of upgrade
  # validation.
  if ! verify_gateway_ownership_for_upgrade; then
    gateway_upgrade_diagnostics
    return 1
  fi
}

stop() {
  if [[ -f "$PID_FILE" ]]; then
    local pid
    pid="$(cat "$PID_FILE" 2>/dev/null || true)"
    if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then
      kill "$pid" || true
    fi
    rm -f "$PID_FILE"
  fi
  # A previous launcher may have lost its PID file. Only match this release's
  # own binary, so an unrelated local HTTP service is never stopped.
  local owned_web_pids
  owned_web_pids="$(pgrep -f "^$BIN -addr " 2>/dev/null || true)"
  if [[ -n "$owned_web_pids" ]]; then
    kill $owned_web_pids 2>/dev/null || true
  fi
  stop_openclaw_gateway
  echo "stopped"
}

status() {
  local web_status gateway_status
  web_status="$(web_status_text)"
  gateway_status="$(openclaw_gateway_status_text)"
  echo "a100-web: $web_status"
  echo "openclaw-gateway: $gateway_status"
  [[ "$web_status" == running:* || "$web_status" == starting:* ]] && [[ "$gateway_status" == running:* || "$gateway_status" == starting:* ]]
}

logs() {
  case "${1:-a100-web}" in
    a100-web|openclaw-gateway|openclaw-init|desktop-launch|openclaw-restore) ;;
    *) echo "unknown A100 log name" >&2; return 1 ;;
  esac
  tail -n "${2:-80}" "$LOG_DIR/${1:-a100-web}.log"
}

install_autostart() {
  command -v systemctl >/dev/null 2>&1 || { echo "systemctl not found; Ubuntu systemd is required for autostart" >&2; return 1; }
  local service_user service_group tmp_gateway tmp_log_service tmp_log_timer
  service_user="${STA100_SERVICE_USER:-${SUDO_USER:-}}"
  if [[ -z "$service_user" && -r "$SERVICE_USER_FILE" ]]; then
    service_user="$(head -n1 "$SERVICE_USER_FILE" 2>/dev/null || true)"
  fi
  service_user="${service_user:-$(id -un)}"
  if ! id "$service_user" >/dev/null 2>&1; then
    echo "OpenClaw autostart user does not exist: $service_user" >&2
    return 1
  fi
  service_group="${STA100_SERVICE_GROUP:-$(id -gn "$service_user" 2>/dev/null || id -gn)}"
mkdir -p "$RUN_DIR" "$LOG_DIR" "$DATA_DIR" "$OPENCLAW_HOME" "$OPENCLAW_STATE_DIR"
mkdir -p "$ROOT/openclaw/workspace"
if [[ ! -s "$ROOT/openclaw/workspace/AGENTS.md" ]]; then
  printf '%s\n' '# AI Assistant Workspace' '' 'This workspace is managed by OpenClaw.' > "$ROOT/openclaw/workspace/AGENTS.md"
fi
  chmod +x "$BIN" "$OPENCLAW_BIN" "$ROOT/openclaw/scripts/bootstrap-state.sh" 2>/dev/null || true

  run_root() {
    if [[ "$(id -u)" -eq 0 ]]; then
      "$@"
    else
      sudo "$@"
    fi
  }

  run_root chown -R "$service_user:$service_group" "$RUN_DIR" "$LOG_DIR" "$DATA_DIR" 2>/dev/null || true
  run_root chmod 0755 "$ROOT" "$RUN_DIR" "$LOG_DIR" "$DATA_DIR" "$OPENCLAW_HOME" "$OPENCLAW_STATE_DIR" 2>/dev/null || true
  # The A100 system unit is the only owner for profile a100. Clean up only
  # OpenClaw's optional native user unit for this same profile; do not change
  # other profiles or services belonging to the installation user.
  disable_native_openclaw_user_gateway "$service_user" || {
    echo "A100 native OpenClaw user Gateway could not be stopped" >&2
    return 1
  }
  # Root owns the upgrade control plane. The desktop user's primary group has
  # read-only access for status and diagnostics, so ordinary troubleshooting
  # does not require sudo. setgid preserves that group for Helper-created
  # files.
  run_root install -d -o root -g "$service_group" -m 2750 "$UPGRADE_ROOT" "$UPGRADE_STATE_DIR"
  if [[ -f "$UPGRADE_STATE_DIR/installation.json" ]]; then
    run_root chown root:"$service_group" "$UPGRADE_STATE_DIR/installation.json"
    run_root chmod 0640 "$UPGRADE_STATE_DIR/installation.json"
  fi
  run_root sh -c 'printf "%s\n" "$1" >"$2"' sh "$service_user" "$SERVICE_USER_FILE"
  run_root chown root:"$service_group" "$SERVICE_USER_FILE"
  run_root chmod 0640 "$SERVICE_USER_FILE"
  if [[ -f "$EMOJI_FONT" ]]; then
    run_root install -d -m 0755 /usr/local/share/fonts/sta100 2>/dev/null || true
    run_root install -m 0644 "$EMOJI_FONT" /usr/local/share/fonts/sta100/NotoColorEmoji.ttf 2>/dev/null || true
    if command -v fc-cache >/dev/null 2>&1; then
      run_root fc-cache -f /usr/local/share/fonts/sta100 2>/dev/null || true
    fi
  fi

  tmp_gateway="$(mktemp)"
  tmp_log_service="$(mktemp)"
  tmp_log_timer="$(mktemp)"
  trap 'rm -f "$tmp_gateway" "$tmp_log_service" "$tmp_log_timer"' RETURN

  cat > "$tmp_gateway" <<SERVICE
[Unit]
Description=A100 Private AI Assistant bundled OpenClaw Gateway
After=network-online.target
Wants=network-online.target
StartLimitIntervalSec=0

[Service]
Type=simple
User=$service_user
Group=$service_group
WorkingDirectory=$ROOT
Environment=OPENCLAW_HOME=$ROOT/data/openclaw-home
Environment=OPENCLAW_STATE_DIR=$ROOT/data/openclaw-state
Environment=OPENCLAW_CONFIG_PATH=$ROOT/data/openclaw-state/openclaw.json
Environment=OPENCLAW_PROFILE=a100
Environment=OPENCLAW_GATEWAY_PORT=${OPENCLAW_GATEWAY_PORT}
Environment=OPENCLAW_REPO=$ROOT/openclaw
Environment=OPENCLAW_NO_AUTO_UPDATE=1
Environment=OPENCLAW_NO_RESPAWN=1
Environment=STA100_MAIL_TOOL_URL=http://127.0.0.1:${STA100_ADDR##*:}/api/v1/mail-agent/tool
Environment=A100_UPGRADE_STATE_DIR=$UPGRADE_STATE_DIR
Environment=A100_RUNTIME_ROOT=$ROOT
Environment=A100_RUNTIME_LAUNCHER=$RUNTIME_LAUNCHER
Environment=A100_UPGRADE_HELPER=$UPGRADE_HELPER
Environment=A100_UPGRADE_AUTHORIZER=$UPGRADE_AUTHORIZER
Environment=A100_SUBAGENT_POLICY_PATH=$ROOT/runtime/arm-subagent-policy.json
Environment=NODE_COMPILE_CACHE=$NODE_COMPILE_CACHE
Environment=PATH=$ROOT/bin:/usr/local/bin:/usr/bin:/bin
PassEnvironment=A100_RESTORE_OWNER_PID
ExecStartPre=-$RUNTIME_LAUNCHER recover
ExecStartPre=$RUNTIME_LAUNCHER initialize
ExecStart=$ROOT/scripts/run-with-logs.sh openclaw-gateway $ROOT/openclaw/bin/openclaw gateway --port ${OPENCLAW_GATEWAY_PORT}
Restart=on-failure
RestartPreventExitStatus=78
RestartSec=10s
TimeoutStartSec=300s
KillMode=control-group
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
SERVICE
  cat > "$tmp_log_service" <<SERVICE
[Unit]
Description=A100 expired log cleanup

[Service]
Type=oneshot
User=$service_user
Group=$service_group
ExecStart=$ROOT/bin/a100-log cleanup --dir $ROOT/logs
Nice=10
IOSchedulingClass=idle
SERVICE
  cat > "$tmp_log_timer" <<'TIMER'
[Unit]
Description=A100 daily log retention

[Timer]
OnCalendar=*-*-* 00:05:00
Persistent=true
RandomizedDelaySec=30
Unit=a100-log-cleanup.service

[Install]
WantedBy=timers.target
TIMER
	# Upgrade migration is different from the desktop `stop` command: remove
	# any old directly launched Gateway before systemd becomes the sole owner.
	run_root systemctl stop "$GATEWAY_SERVICE_NAME" 2>/dev/null || true
	stop_direct_openclaw_gateway || true
	stop || true
  run_root install -m 0644 "$tmp_gateway" "$SYSTEMD_DIR/$GATEWAY_SERVICE_NAME"
  install_gateway_restart_permission "$service_user"
  run_root install -m 0644 "$tmp_log_service" "$SYSTEMD_DIR/a100-log-cleanup.service"
  run_root install -m 0644 "$tmp_log_timer" "$SYSTEMD_DIR/a100-log-cleanup.timer"
  run_root systemctl disable --now "$SERVICE_NAME" 2>/dev/null || true
  run_root rm -f "$SYSTEMD_DIR/$SERVICE_NAME"
  run_root systemctl daemon-reload
  run_root systemctl enable "$GATEWAY_SERVICE_NAME"
  run_root systemctl enable --now a100-log-cleanup.timer
  run_root systemctl restart "$GATEWAY_SERVICE_NAME"
  echo "autostart installed for $GATEWAY_SERVICE_NAME only"
  echo "user: $service_user"
}

install_gateway_restart_permission() {
  local service_user="$1" temporary permission_file=/etc/sudoers.d/a100-private-ai-assistant-gateway-restart
  case "$service_user" in
    ''|*[!A-Za-z0-9_.-]*) echo 'Invalid Gateway restart authorization user' >&2; return 1 ;;
  esac
  if [[ "$service_user" == root ]]; then
    run_root rm -f "$permission_file"
    return
  fi
  temporary="$(mktemp)"
  printf '%s ALL=(root) NOPASSWD: /usr/bin/systemctl --no-ask-password restart a100-openclaw-gateway.service\n' "$service_user" > "$temporary"
  chmod 0600 "$temporary"
  if ! visudo -cf "$temporary" >/dev/null; then
    rm -f "$temporary"
    return 1
  fi
  if ! run_root install -o root -g root -m 0440 "$temporary" "$permission_file"; then
    rm -f "$temporary"
    return 1
  fi
  rm -f "$temporary"
}

uninstall_autostart() {
  if command -v systemctl >/dev/null 2>&1; then
    if [[ "$(id -u)" -eq 0 ]]; then
      systemctl disable --now "$GATEWAY_SERVICE_NAME" 2>/dev/null || true
      systemctl disable --now a100-log-cleanup.timer 2>/dev/null || true
      rm -f "$SYSTEMD_DIR/$SERVICE_NAME" "$SYSTEMD_DIR/$GATEWAY_SERVICE_NAME" "$SYSTEMD_DIR/a100-log-cleanup.service" "$SYSTEMD_DIR/a100-log-cleanup.timer"
      rm -f /etc/sudoers.d/a100-private-ai-assistant-gateway-restart
      systemctl daemon-reload 2>/dev/null || true
    else
      sudo systemctl disable --now "$GATEWAY_SERVICE_NAME" 2>/dev/null || true
      sudo systemctl disable --now a100-log-cleanup.timer 2>/dev/null || true
      sudo rm -f "$SYSTEMD_DIR/$SERVICE_NAME" "$SYSTEMD_DIR/$GATEWAY_SERVICE_NAME" "$SYSTEMD_DIR/a100-log-cleanup.service" "$SYSTEMD_DIR/a100-log-cleanup.timer"
      sudo rm -f /etc/sudoers.d/a100-private-ai-assistant-gateway-restart
      sudo systemctl daemon-reload 2>/dev/null || true
    fi
  fi
  if command -v crontab >/dev/null 2>&1; then
    crontab -l 2>/dev/null | grep -v "$CRON_MARKER" | crontab - 2>/dev/null || true
  fi
  echo "autostart uninstalled"
}

case "$CMD" in
  start) start ;;
  initialize) bootstrap_openclaw_state ;;
  start-gateway) start_openclaw_gateway; wait_for_openclaw_gateway 180 ;;
  start-gateway-background) start_openclaw_gateway ;;
  restart-gateway) restart_openclaw_gateway ;;
  restart-gateway-full) restart_openclaw_gateway_full ;;
  restart-gateway-for-wecom-config) restart_openclaw_gateway_for_wecom_config ;;
  upgrade-preflight-gateway) preflight_openclaw_gateway_for_upgrade ;;
  upgrade-preflight-factory-reset-gateway) preflight_openclaw_gateway_for_factory_reset ;;
  upgrade-stop-gateway) stop_openclaw_gateway_for_upgrade ;;
  upgrade-start-gateway) start_openclaw_gateway_for_upgrade ;;
  restore-openclaw) exec "$ROOT/scripts/restore-openclaw.sh" ;;
  recover) recover_interrupted_state ;;
  upgrade-recover)
    if [[ "$ROOT" == /opt/a100-private-ai-assistant && "$EUID" -ne 0 ]]; then
      exec sudo -n "$UPGRADE_AUTHORIZER" recover --root "$ROOT" --state-dir "$UPGRADE_STATE_DIR" --launcher "$0"
    fi
    exec "$UPGRADE_HELPER" recover --root "$ROOT" --state-dir "$UPGRADE_STATE_DIR" --launcher "$0"
    ;;
  stop) stop ;;
  restart) stop || true; start ;;
  status) status ;;
  logs) logs "${2:-a100-web}" "${3:-80}" ;;
  install-autostart) install_autostart ;;
  uninstall-autostart) uninstall_autostart ;;
  *) echo "usage: $0 {start|initialize|start-gateway|restart-gateway|restart-gateway-full|restart-gateway-for-wecom-config|upgrade-preflight-gateway|upgrade-preflight-factory-reset-gateway|upgrade-stop-gateway|upgrade-start-gateway|restore-openclaw|recover|upgrade-recover|stop|restart|status|logs [name] [lines]|install-autostart|uninstall-autostart}" ; exit 2 ;;
esac
EOF
  chmod +x "$RELEASE_DIR/scripts/sta100.sh"
  cat > "$RELEASE_DIR/scripts/launch-a100.sh" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PORT="${STA100_PORT:-18080}"
export STA100_OPEN_BROWSER=0
LOG_DIR="$ROOT/logs"
mkdir -p "$LOG_DIR"
if [[ -f "$ROOT/scripts/logging.sh" ]]; then
  source "$ROOT/scripts/logging.sh"
  a100_log_redirect desktop-launch
else
  exec >>"$LOG_DIR/desktop-launch.log" 2>&1
fi
printf '%s desktop launch requested\n' "$(date -Iseconds)"
"$ROOT/scripts/sta100.sh" start >/dev/null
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
  setsid "$browser" "$@" "$URL" < /dev/null &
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
    for browser in helium helium-browser; do
      if command -v "$browser" >/dev/null 2>&1; then launch_browser "$browser"; exit 0; fi
    done
    for browser in xdg-open gio; do
      if command -v "$browser" >/dev/null 2>&1; then
        if [[ "$browser" == gio ]]; then launch_browser "$browser" open; else launch_browser "$browser"; fi
        exit 0
      fi
    done
    echo "no ARM64 browser found; install Helium or configure a system default browser, then open $URL manually"
    ;;
  x86_64|amd64)
    for browser in google-chrome google-chrome-stable chromium chromium-browser; do
      if command -v "$browser" >/dev/null 2>&1; then launch_browser "$browser"; exit 0; fi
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
EOF
  # Keep the portable release launcher byte-for-byte aligned with the source
  # launcher used by the Debian package. The checked-in launcher is the single
  # authoritative implementation.
  require_file "$ROOT/scripts/launch-a100.sh"
  install -m 0755 "$ROOT/scripts/launch-a100.sh" "$RELEASE_DIR/scripts/launch-a100.sh"
}

write_release_readme() {
  cat > "$RELEASE_DIR/README-DEPLOY.md" <<'EOF'
# A100-Private AI Assistant Release Deploy

启动：

```bash
./scripts/sta100.sh start
```

安装 OpenClaw Gateway 为 Ubuntu 开机自启动服务（a100-web 不会开机启动）：

```bash
sudo ./scripts/sta100.sh install-autostart
```

常用命令：

```bash
./scripts/sta100.sh start
./scripts/sta100.sh stop
./scripts/sta100.sh restart
./scripts/sta100.sh status
./scripts/sta100.sh logs a100-web 120
./scripts/sta100.sh logs openclaw-gateway 120
sudo ./scripts/sta100.sh install-autostart
sudo ./scripts/sta100.sh uninstall-autostart
sudo systemctl status a100-openclaw-gateway.service
```

默认配置：

- Web 端口：`127.0.0.1:18080`（默认仅本机访问）
- OpenClaw Gateway：`127.0.0.1:18789`
- OpenClaw CLI：`./openclaw/bin/openclaw`
- OpenClaw 状态：`./data/openclaw-state`
- A100 SQLite：`./data/sta100.db`
- 运行数据：`./data`（仅保存在本机）

说明：

- 本部署目录只使用包内 OpenClaw，不依赖系统 `openclaw` 命令。
- 每次执行部署脚本默认都是全新部署，会清空发布目录中的旧模型、通道、邮箱、会话、缓存和日志配置；仅显式设置 `STA100_DEPLOY_CLEAN_STATE=0` 时才执行原地更新。
- 邮箱使用方式：Mail Agent 通过 OpenClaw 的 mail_reader Agent 和受控邮箱适配器工作。密码或授权码仅在独立安全弹窗中输入，不进入聊天上下文、日志或 RAG。
- 首次启动不会预置模型或 API Key，需要在设置中配置模型并测试通过。飞书、微信、企业微信通道插件已随包预装，默认停用，可在通道页面启用后完成绑定。
- 启动只初始化 OpenClaw 原生状态并拉起 Gateway；不会创建或同步 A100 自建 Agent。
- `install-autostart` 安装并启用 `a100-openclaw-gateway.service` 和每日清理日志的定时任务；`a100-web` 由桌面图标按需启动，避免后台占用端口和资源。
- systemd 服务会使用执行安装命令的用户运行应用，并自动修正 `data/`、`logs/`、`.run/` 目录权限；如需指定用户，可执行 `sudo STA100_SERVICE_USER=your_user ./scripts/sta100.sh install-autostart`。
- 部署包自带 emoji 字体；执行 `install-autostart` 时会尝试安装到 `/usr/local/share/fonts/sta100` 并刷新字体缓存。前端也带本地图标兜底，目标机缺少系统 emoji 字体时不会空白。
- 应用日志按本机日期保存到 `./logs/服务名-YYYY-MM-DD.log`；`服务名.log` 链接到当天日志，原查看命令继续可用。OpenClaw 内部日志位于 `./logs/openclaw/`。
- 日志只保留包含当天的最近 30 个日期；跨天自动切换，无需重启。运行时及每日 systemd 定时任务清理过期日志，停机错过任务会在开机后补执行；仅清理受管理的日志文件。
- systemd 的 `journalctl` 可查看服务启动和日志写入异常，其保留策略由操作系统管理，不修改其它服务的系统日志。
- 异常排查优先查看：`./scripts/sta100.sh logs a100-web 160`、`./scripts/sta100.sh logs openclaw-gateway 160`。
- 打包脚本会从当前部署目录生成归档，并排除 `data/`、`logs/`、`.run/` 测试数据。
EOF
}

copy_runtime() {
  mkdir -p "$RELEASE_DIR/bin" "$RELEASE_DIR/assets" "$RELEASE_DIR/apps" "$RELEASE_DIR/scripts" "$RELEASE_DIR/runtime" "$RELEASE_DIR/openclaw/bin" "$RELEASE_DIR/openclaw/scripts" "$RELEASE_DIR/data" "$RELEASE_DIR/logs" "$RELEASE_DIR/.run"
  mkdir -p "$RELEASE_DIR/.upgrade/state/channel-tasks"
  chmod 0700 "$RELEASE_DIR/.upgrade/state/channel-tasks"
  # Himalaya is an optional OpenClaw skill dependency. Keep it private to the
  # release and validate it during build; the launcher only exposes this bin
  # directory on PATH and never starts the CLI during Gateway initialization.
  local himalaya_source
  himalaya_source="$($ROOT/scripts/prepare-himalaya.sh "$GOARCH")"
  install -m 0755 "$himalaya_source" "$RELEASE_DIR/bin/himalaya"
  if [[ -d "$RELEASE_DIR/apps/snappymail" ]]; then mv "$RELEASE_DIR/apps/snappymail" "${TMPDIR:-/tmp}/sta100-snappymail-removed-$(date +%s)"; fi
  # Mail Agent has no desktop mail client. Remove stale client artifacts from
  # releases created by older builds.
  rm -rf "$RELEASE_DIR/knowledge"
  # Older release builds accidentally left a standalone OpenClaw workspace
  # (including its own .git directory). It is not part of the bundled runtime
  # and prevents rsync --delete from producing a clean release tree.
  rm -rf "$RELEASE_DIR/openclaw/workspace"
  if [[ -f "$A100_WEB_DIR/assets/NotoColorEmoji.ttf" ]]; then
    cp "$A100_WEB_DIR/assets/NotoColorEmoji.ttf" "$RELEASE_DIR/assets/NotoColorEmoji.ttf"
  fi
	local profile_logo_source profile_icon_source profile_logo_asset profile_json
	profile_logo_source="$(customer_profile_field logoSource)"
	profile_icon_source="$(customer_profile_field desktopIconSource)"
	profile_logo_asset="$(customer_profile_field logoAsset)"
	mkdir -p "$RELEASE_DIR/$(dirname "$profile_logo_asset")"
	cp "$ROOT/$profile_logo_source" "$RELEASE_DIR/$profile_logo_asset"
	cp "$ROOT/$profile_icon_source" "$RELEASE_DIR/assets/a100-private-ai-assistant-icon.png"
	profile_json="$(node "$ROOT/scripts/customer-profile.mjs" "$CUSTOMER_PROFILE" --branding)"
	printf '%s\n' "$profile_json" > "$RELEASE_DIR/assets/branding.json"
  # Mailbox operations use OpenClaw's native capability. Remove artifacts from
  # reused release directories that were created by the retired mail bridge.
  local package_source="$ROOT/.deps/openclaw/package-linux-$GOARCH"
  if [[ ! -d "$package_source" ]]; then
    "$ROOT/scripts/prepare-openclaw-deps.sh" "$GOARCH"
  fi
  require_file "$package_source/openclaw.mjs"
  node "$ROOT/scripts/patch-openclaw-brave-search.mjs" "$package_source"
  # Apply the health policy to cached OpenClaw packages as well as freshly
  # prepared dependencies, so an existing x86/ARM cache cannot bypass it.
  "$ROOT/scripts/patch-openclaw-optional-channel-health.sh" "$package_source"
  python3 "$ROOT/scripts/patch-openclaw-startup-probe.py" "$package_source"
  python3 "$ROOT/scripts/patch-channel-recovery.py" gateway "$package_source"
  "$ROOT/scripts/patch-openclaw-token-plan-limit.sh" "$package_source"
  if [[ "$GOARCH" == arm64 ]]; then
    "$ROOT/scripts/patch-openclaw-arm-cli-startup.sh" "$package_source"
    "$ROOT/scripts/patch-openclaw-openai-oauth-browser.sh" "$package_source"
  fi
  copy_tree_fast "$package_source" "$RELEASE_DIR/openclaw"
  node "$ROOT/scripts/patch-openclaw-brave-search.mjs" "$RELEASE_DIR/openclaw" --check
  mkdir -p "$RELEASE_DIR/openclaw/bin" "$RELEASE_DIR/openclaw/scripts"
  node "$ROOT/scripts/patch-openclaw-minimax-m4.mjs" "$RELEASE_DIR/openclaw"
  install -m 0755 "$ROOT/scripts/openclaw-runtime/openclaw" "$RELEASE_DIR/openclaw/bin/openclaw"
  install -m 0755 "$ROOT/scripts/openclaw-runtime/bootstrap-state.sh" "$RELEASE_DIR/openclaw/scripts/bootstrap-state.sh"
  install -m 0644 "$ROOT/scripts/openclaw-runtime/weather.SKILL.md" "$RELEASE_DIR/openclaw/skills/weather/SKILL.md"
  install -m 0644 "$ROOT/scripts/openclaw-runtime/register-feishu-install.mjs" "$RELEASE_DIR/openclaw/scripts/register-feishu-install.mjs"
  install -m 0644 "$ROOT/scripts/openclaw-runtime/arm-execution-policy.cjs" "$RELEASE_DIR/openclaw/scripts/arm-execution-policy.cjs"
  install -m 0644 "$ROOT/scripts/openclaw-runtime/agent-execution-policy.cjs" "$RELEASE_DIR/openclaw/scripts/agent-execution-policy.cjs"
  install -m 0644 "$ROOT/scripts/openclaw-runtime/skill-tool-visibility.cjs" "$RELEASE_DIR/openclaw/scripts/skill-tool-visibility.cjs"
  node "$ROOT/scripts/build-a100-locales.mjs" --check
  install -m 0644 "$ROOT/scripts/openclaw-runtime/a100-i18n.cjs" "$RELEASE_DIR/openclaw/scripts/a100-i18n.cjs"
  mkdir -p "$RELEASE_DIR/openclaw/scripts/locales"
  for locale_file in fr aliases errors; do
    install -m 0644 "$ROOT/scripts/openclaw-runtime/locales/$locale_file.json" "$RELEASE_DIR/openclaw/scripts/locales/$locale_file.json"
  done
  install -m 0644 "$ROOT/a100-web/assets/a100-i18n.js" "$RELEASE_DIR/openclaw/scripts/a100-i18n.js"
  install -m 0644 "$ROOT/scripts/openclaw-runtime/channel-task-manager.cjs" "$RELEASE_DIR/openclaw/scripts/channel-task-manager.cjs"
  install -m 0644 "$ROOT/scripts/openclaw-runtime/channel-receive-inbox.cjs" "$RELEASE_DIR/openclaw/scripts/channel-receive-inbox.cjs"
  install -m 0644 "$ROOT/scripts/openclaw-runtime/channel-task-web.cjs" "$RELEASE_DIR/openclaw/scripts/channel-task-web.cjs"
  install -m 0644 "$ROOT/scripts/openclaw-runtime/channel-task-config.cjs" "$RELEASE_DIR/openclaw/scripts/channel-task-config.cjs"
  install -m 0644 "$ROOT/scripts/openclaw-runtime/channel-task-recovery.cjs" "$RELEASE_DIR/openclaw/scripts/channel-task-recovery.cjs"
  install -m 0644 "$ROOT/scripts/openclaw-runtime/channel-task-presentation.cjs" "$RELEASE_DIR/openclaw/scripts/channel-task-presentation.cjs"
  install -m 0644 "$ROOT/scripts/openclaw-runtime/channel-task-preparation.cjs" "$RELEASE_DIR/openclaw/scripts/channel-task-preparation.cjs"
  rm -f "$RELEASE_DIR/openclaw/scripts/channel-task-preparation-runtime.cjs"
  install -m 0644 "$ROOT/scripts/openclaw-runtime/arm-resource-notices.cjs" "$RELEASE_DIR/openclaw/scripts/arm-resource-notices.cjs"
  install -m 0644 "$ROOT/scripts/openclaw-runtime/resource-choice-ui.js" "$RELEASE_DIR/openclaw/scripts/resource-choice-ui.js"
  install -m 0644 "$ROOT/scripts/openclaw-runtime/request-diagnostics.cjs" "$RELEASE_DIR/openclaw/scripts/request-diagnostics.cjs"
  install -m 0644 "$ROOT/scripts/openclaw-runtime/stability-diagnostics.cjs" "$RELEASE_DIR/openclaw/scripts/stability-diagnostics.cjs"
  install -m 0755 "$ROOT/scripts/openclaw-runtime/cpu-watch.cjs" "$RELEASE_DIR/openclaw/scripts/cpu-watch.cjs"
  install -m 0755 "$ROOT/scripts/logging.sh" "$RELEASE_DIR/scripts/logging.sh"
  install -m 0755 "$ROOT/scripts/run-with-logs.sh" "$RELEASE_DIR/scripts/run-with-logs.sh"
  install -m 0755 "$ROOT/scripts/collect-upgrade-diagnostics.sh" "$RELEASE_DIR/scripts/collect-upgrade-diagnostics.sh"
  install -m 0755 "$ROOT/scripts/openai-oauth-browser.sh" "$RELEASE_DIR/scripts/openai-oauth-browser.sh"
  install -m 0644 "$ROOT/config/upgrade-trusted-keys.json" "$RELEASE_DIR/runtime/upgrade-trusted-keys.json"
  install -m 0644 "$ROOT/config/managed-agent-plugins.json" "$RELEASE_DIR/runtime/managed-agent-plugins.json"
  install -m 0644 "$ROOT/config/arm-subagent-policy.json" "$RELEASE_DIR/runtime/arm-subagent-policy.json"
  install -m 0644 "$ROOT/config/arm-execution-policy.json" "$RELEASE_DIR/runtime/arm-execution-policy.json"
  install -m 0644 "$ROOT/config/agent-execution-policy.json" "$RELEASE_DIR/runtime/agent-execution-policy.json"
  install -m 0644 "$ROOT/config/arm-resource-notices.json" "$RELEASE_DIR/runtime/arm-resource-notices.json"
  install -m 0644 "$ROOT/config/cpu-watch.json" "$RELEASE_DIR/runtime/cpu-watch.json"
  local node_modules_source="${OPENCLAW_NODE_MODULES_DIR:-}"
  if [[ -z "$node_modules_source" ]]; then
    local prepared_node_modules="$ROOT/.deps/openclaw/linux-$GOARCH"
    if [[ -d "$prepared_node_modules" ]]; then
      node_modules_source="$prepared_node_modules"
    else
      "$ROOT/scripts/prepare-openclaw-deps.sh" "$GOARCH"
      node_modules_source="$prepared_node_modules"
    fi
  fi
  require_file "$node_modules_source"
  copy_tree_fast "$node_modules_source" "$RELEASE_DIR/openclaw/node_modules"
  repair_intx_links "$RELEASE_DIR/openclaw/node_modules"
  echo "using OpenClaw node_modules: $node_modules_source"
  # Keep the pinned OpenClaw package fully functional while making both the
  # shell update command and the Gateway update.run RPC explicit no-ops.
  # Apply this after copying the package so every fresh release gets the same
  # policy, including amd64 and arm64 builds.
  require_file "$ROOT/scripts/patch-openclaw-no-update.sh"
  "$ROOT/scripts/patch-openclaw-no-update.sh" "$RELEASE_DIR/openclaw"
  require_file "$ROOT/scripts/patch-openclaw-token-plan-limit.sh"
  "$ROOT/scripts/patch-openclaw-token-plan-limit.sh" "$RELEASE_DIR/openclaw"
  require_file "$ROOT/scripts/patch-openclaw-arm-subagent-policy.sh"
  "$ROOT/scripts/patch-openclaw-arm-subagent-policy.sh" "$RELEASE_DIR/openclaw"
  "$ROOT/scripts/patch-openclaw-log-retention.sh" "$RELEASE_DIR/openclaw"
  bash "$ROOT/scripts/patch-openclaw-agent-execution-policy.sh" "$RELEASE_DIR/openclaw"
  node "$ROOT/scripts/patch-openclaw-skill-visibility.mjs" "$RELEASE_DIR/openclaw"
  bash "$ROOT/scripts/patch-openclaw-resource-notices.sh" "$RELEASE_DIR/openclaw"
  bash "$ROOT/scripts/patch-openclaw-request-diagnostics.sh" "$RELEASE_DIR/openclaw"
  if [[ "$GOARCH" == arm64 ]]; then
    require_file "$ROOT/scripts/patch-openclaw-arm-execution-policy.sh"
    bash "$ROOT/scripts/patch-openclaw-arm-execution-policy.sh" "$RELEASE_DIR/openclaw"
    require_file "$ROOT/scripts/patch-openclaw-openai-oauth-browser.sh"
    "$ROOT/scripts/patch-openclaw-openai-oauth-browser.sh" "$RELEASE_DIR/openclaw"
  fi

  # Only the requested external channels are materialized in the release.
  # MiniMax, DeepSeek, and Telegram are compiled into OpenClaw 2026.6.8 under
  # dist/extensions. All other plugins remain available for on-demand install.
	local preinstalled_channel_dir="$RELEASE_DIR/preinstalled-channel-plugins"
	local channel_staging_dir="$RELEASE_DIR/.channel-plugin-staging"
	rm -rf "$RELEASE_DIR/offline-channel-plugins" "$preinstalled_channel_dir" "$channel_staging_dir"
	mkdir -p "$channel_staging_dir" "$preinstalled_channel_dir"
	if [[ -f "$ROOT/openclaw-plugins/a100-mail/openclaw.plugin.json" ]]; then
		copy_tree_fast "$ROOT/openclaw-plugins/a100-mail" "$preinstalled_channel_dir/a100-mail"
		(
			cd "$preinstalled_channel_dir/a100-mail"
			find . -type f ! -name '.sta100-package-fingerprint' -print0 | sort -z | xargs -0 sha256sum | sha256sum | awk '{print $1}' > .sta100-package-fingerprint
		)
	fi
	local channel_cache_root="$ROOT/.deps/openclaw/channel-plugins/linux-$GOARCH"
	local channel_entry channel_dir channel_spec channel_stage channel_archives channel_cache_key channel_cache_key_file
	local channel_cache_dir
  mkdir -p "$channel_cache_root"
	for channel_entry in "${CHANNEL_PLUGIN_SPECS[@]}"; do
    IFS='|' read -r channel_dir channel_spec <<<"$channel_entry"
    channel_cache_key="$(channel_plugin_cache_key "$channel_spec")"
    channel_cache_key_file="$channel_cache_root/$channel_dir.cache-key"
    channel_cache_dir="$channel_cache_root/$channel_dir"
	if [[ -f "$channel_cache_key_file" && "$(<"$channel_cache_key_file")" == "$channel_cache_key" && -d "$channel_cache_dir/node_modules" ]]; then
		copy_tree_fast "$channel_cache_dir" "$preinstalled_channel_dir/$channel_dir"
		echo "using cached channel plugin: $channel_dir"
      continue
    fi
    channel_stage="$channel_staging_dir/$channel_dir"
    rm -rf "$channel_stage"
    mkdir -p "$channel_stage" "$preinstalled_channel_dir/$channel_dir"
    npm pack "$channel_spec" --json --ignore-scripts --pack-destination "$channel_stage" >/dev/null
    channel_archives=()
    mapfile -t channel_archives < <(find "$channel_stage" -maxdepth 1 -type f -name '*.tgz' -print)
    if [[ ${#channel_archives[@]} -ne 1 ]]; then
      echo "expected one archive for bundled channel $channel_dir, found ${#channel_archives[@]}" >&2
      exit 1
    fi
	tar -xzf "${channel_archives[0]}" -C "$preinstalled_channel_dir/$channel_dir" --strip-components=1
    (
      cd "$preinstalled_channel_dir/$channel_dir"
      node -e 'const fs=require("fs"); const p="package.json"; const j=JSON.parse(fs.readFileSync(p,"utf8")); if (j.openclaw && Array.isArray(j.openclaw.runtimeExtensions) && j.openclaw.runtimeExtensions.length) j.openclaw.extensions=j.openclaw.runtimeExtensions; if (j.openclaw && j.openclaw.runtimeSetupEntry) j.openclaw.setupEntry=j.openclaw.runtimeSetupEntry; fs.writeFileSync(p, JSON.stringify(j,null,2)+"\n")'
      npm install --omit=dev --ignore-scripts --package-lock=false --no-audit --no-fund --legacy-peer-deps --os=linux --cpu="$(case "$GOARCH" in amd64) echo x64;; *) echo arm64;; esac)"
    )
    (
      cd "$preinstalled_channel_dir/$channel_dir"
      find . -type f ! -name '.sta100-package-fingerprint' -print0 \
        | sort -z \
        | xargs -0 sha256sum \
      | sha256sum \
      | awk '{print $1}' > .sta100-package-fingerprint
	)
	copy_tree_fast "$preinstalled_channel_dir/$channel_dir" "$channel_cache_dir"
	printf '%s\n' "$channel_cache_key" > "$channel_cache_key_file"
	done
	rm -rf "$channel_staging_dir"
  # Preserve WeChat's actual reply separately from its quoted display body.
  # Resource choices must never authorize work using a quoted old warning.
  require_file "$ROOT/scripts/patch-weixin-resource-choice.sh"
  bash "$ROOT/scripts/patch-weixin-resource-choice.sh" "$preinstalled_channel_dir/openclaw-weixin"
  (
    cd "$preinstalled_channel_dir/openclaw-weixin"
    rm -f .sta100-package-fingerprint
    find . -type f ! -name '.sta100-package-fingerprint' -print0 \
      | sort -z \
      | xargs -0 sha256sum \
      | sha256sum \
      | awk '{print $1}' > .sta100-package-fingerprint
  )
  # Keep the OpenClaw 2026.6.8 WhatsApp login alive on slow devices, use the
  # live WhatsApp Web protocol for pairing, and retain actionable failures.
  require_file "$ROOT/scripts/patch-openclaw-whatsapp-login-ttl.sh"
  "$ROOT/scripts/patch-openclaw-whatsapp-login-ttl.sh" "$preinstalled_channel_dir/whatsapp"

  # A running WeCom WebSocket task is not proof that WeCom accepted the
  # configured Bot ID and Secret. Publish the SDK authenticated event through
  # the standard account status so the Web UI can distinguish pending from a
  # real successful binding.
  require_file "$ROOT/scripts/patch-wecom-auth-status.sh"
  "$ROOT/scripts/patch-wecom-auth-status.sh" "$preinstalled_channel_dir/wecom-openclaw-plugin"
  python3 "$ROOT/scripts/patch-channel-recovery.py" weixin "$preinstalled_channel_dir/openclaw-weixin"
  python3 "$ROOT/scripts/patch-channel-recovery.py" whatsapp "$preinstalled_channel_dir/whatsapp"
  python3 "$ROOT/scripts/patch-channel-recovery.py" feishu "$preinstalled_channel_dir/feishu"
  python3 "$ROOT/scripts/patch-channel-recovery.py" wecom "$preinstalled_channel_dir/wecom-openclaw-plugin"
  node "$ROOT/scripts/patch-feishu-reply-display.mjs" "$preinstalled_channel_dir/feishu"
  # WhatsApp 2026.06.08 declares its persisted-auth probe relative to the
  # package root although the published module lives under dist/.
  if [[ -f "$preinstalled_channel_dir/whatsapp/dist/auth-presence.js" && ! -f "$preinstalled_channel_dir/whatsapp/auth-presence.js" ]]; then
    printf '%s\n' 'export { hasAnyWhatsAppAuth } from "./dist/auth-presence.js";' > "$preinstalled_channel_dir/whatsapp/auth-presence.js"
  fi
  node "$ROOT/scripts/patch-openclaw-channel-tasks.mjs" "$RELEASE_DIR/openclaw" "$preinstalled_channel_dir"
  node "$ROOT/scripts/patch-openclaw-french.mjs" "$RELEASE_DIR/openclaw"
  # Regenerate every patched channel fingerprint after all runtime changes so
  # bootstrap installs exactly the bundled source, including recovery fixes.
  for channel_dir in openclaw-weixin whatsapp feishu wecom-openclaw-plugin; do
    (
      cd "$preinstalled_channel_dir/$channel_dir"
      find . -type f ! -name '.sta100-package-fingerprint' -print0 \
        | sort -z \
        | xargs -0 sha256sum \
        | sha256sum \
        | awk '{print $1}' > .sta100-package-fingerprint
    )
  done
  # WhatsApp must be discovered by OpenClaw as a bundled extension. Materialize
  # the validated package in the immutable distribution tree during publish so
  # an installed package never needs the unprivileged Gateway user to create a
  # temporary directory below /opt at startup.
  require_file "$preinstalled_channel_dir/whatsapp/openclaw.plugin.json"
  mkdir -p "$RELEASE_DIR/openclaw/dist/extensions"
  copy_tree_fast "$preinstalled_channel_dir/whatsapp" "$RELEASE_DIR/openclaw/dist/extensions/whatsapp"
  # QR login imports openclaw/plugin-sdk from the bundled WhatsApp package.
  # Prepare that resolution while the release tree is still writable; an
  # installed DEB runs as an unprivileged user and must never mkdir below /opt.
  rm -rf "$RELEASE_DIR/openclaw/dist/extensions/whatsapp/node_modules/openclaw"
  ln -s ../../../.. "$RELEASE_DIR/openclaw/dist/extensions/whatsapp/node_modules/openclaw"
  rm -rf "$RELEASE_DIR/offline-provider-plugins"
  require_file "$RELEASE_DIR/openclaw/dist/extensions/minimax/openclaw.plugin.json"
  require_file "$RELEASE_DIR/openclaw/dist/extensions/deepseek/openclaw.plugin.json"
  require_file "$RELEASE_DIR/openclaw/dist/extensions/telegram/openclaw.plugin.json"
  require_file "$RELEASE_DIR/openclaw/dist/control-ui/index.html"
  # Ship the desktop installer with every release so an extracted ARM/x86
  # package can register its launcher without the source checkout.
  if [[ -f "$ROOT/scripts/install-desktop-entry.sh" ]]; then
    install -m 0755 "$ROOT/scripts/install-desktop-entry.sh" "$RELEASE_DIR/scripts/install-desktop-entry.sh"
  fi
  chmod +x "$RELEASE_DIR/openclaw/scripts/bootstrap-state.sh" 2>/dev/null || true
  write_release_launcher
  rm -rf "$RELEASE_DIR/recovery"
  rm -f "$RELEASE_DIR/scripts/restore-openclaw.sh" "$RELEASE_DIR/scripts/recovery-processes.mjs"
  write_release_readme
}

build_binaries() {
  mkdir -p "$RELEASE_DIR/bin"
  (cd "$A100_WEB_DIR" && CGO_ENABLED=0 GOOS="$GOOS" GOARCH="$GOARCH" go build -trimpath -ldflags="-s -w" -o "$RELEASE_DIR/bin/a100-log" ./cmd/a100-log)
  (cd "$A100_WEB_DIR" && CGO_ENABLED=0 GOOS="$GOOS" GOARCH="$GOARCH" go build -trimpath -ldflags="-s -w" -o "$RELEASE_DIR/bin/a100-upgrade-helper" ./cmd/a100-upgrade-helper)
  (cd "$A100_WEB_DIR" && CGO_ENABLED=0 GOOS="$GOOS" GOARCH="$GOARCH" go build -trimpath -ldflags="-s -w" -o "$RELEASE_DIR/bin/a100-upgrade-authorize" ./cmd/a100-upgrade-authorize)
  if [[ "${STA100_DEPLOY_SKIP_BUILD:-0}" == "1" ]]; then
    echo "skipping Go build (using existing binaries)"
    require_file "$A100_WEB_DIR/a100-web"
    if command -v file >/dev/null 2>&1; then
      local binary_info
      binary_info="$(file -b "$A100_WEB_DIR/a100-web")"
      case "$GOARCH" in
        arm64|aarch64) grep -Eq 'ARM aarch64' <<<"$binary_info" || { echo "existing a100-web is not ARM64: $binary_info" >&2; exit 1; } ;;
        amd64|x86_64) grep -Eq 'x86-64' <<<"$binary_info" || { echo "existing a100-web is not amd64: $binary_info" >&2; exit 1; } ;;
      esac
    fi
    cp "$A100_WEB_DIR/a100-web" "$RELEASE_DIR/bin/a100-web"
    chmod +x "$RELEASE_DIR/bin/a100-web"
    return 0
  fi
  echo "building a100-web..."
  mkdir -p "$RELEASE_DIR/bin"
  local build_version="$PROJECT_VERSION"
  local build_time="${A100_BUILD_TIME:-$(date -Iseconds)}"
  (cd "$A100_WEB_DIR" && CGO_ENABLED=0 GOOS="$GOOS" GOARCH="$GOARCH" go build -trimpath -ldflags="-s -w -X=main.appVersion=$build_version -X=main.appBuildTime=$build_time" -o "$RELEASE_DIR/bin/a100-web" .)
}

write_installation_identity() {
  local state_dir="$RELEASE_DIR/.upgrade/state"
  local incoming_dir="$RELEASE_DIR/.upgrade/incoming"
  mkdir -p "$state_dir"
  mkdir -p "$incoming_dir"
  chmod 0700 "$state_dir" "$incoming_dir"
  [[ -f "$state_dir/installation.json" ]] && return 0
  local installation_id
  installation_id="$(od -An -N16 -tx1 /dev/urandom | tr -d ' \n')"
  node - "$state_dir/installation.json" "$installation_id" "$CUSTOMER_PROFILE" "$GOARCH" "$UPGRADE_LAUNCHER_INTERFACE" <<'NODE'
const fs=require('fs');
const [file, installationId, customerProfile, architecture, launcherInterface]=process.argv.slice(2);
fs.writeFileSync(file, JSON.stringify({installationId,customerProfile,architecture,launcherInterface:Number(launcherInterface),createdAt:new Date().toISOString()})+'\n',{mode:0o600});
NODE
}

stop_existing() {
  if [[ "${STA100_DEPLOY_STOP:-1}" == "1" ]] && [[ -x "$RELEASE_DIR/scripts/sta100.sh" ]]; then
    "$RELEASE_DIR/scripts/sta100.sh" stop || true
  fi
}

reset_release_state() {
  case "$RELEASE_DIR" in
    ""|"/"|"$ROOT"|"$ROOT/"|"."|"..")
      echo "refusing to clean unsafe release directory: $RELEASE_DIR" >&2
      exit 1
      ;;
  esac
  # A deployment is a fresh installation by default. This prevents models,
  # channels, mailbox credentials, conversations and caches from a previous
  # local run leaking into a newly built release. Set
  # STA100_DEPLOY_CLEAN_STATE=0 only for an explicit in-place update.
  if [[ "${STA100_DEPLOY_CLEAN_STATE:-1}" == "1" ]]; then
    echo "wiping full release dir (fresh deployment): $RELEASE_DIR"
    rm -rf "$RELEASE_DIR"
    mkdir -p "$RELEASE_DIR"
    return 0
  fi
  # This branch is reached only for an explicit in-place update. Preserve
  # OpenClaw by default, while allowing a caller to reset just this component.
  if [[ "${STA100_DEPLOY_CLEAN_OPENCLAW:-0}" == "1" ]]; then
    echo "wiping OpenClaw state (STA100_DEPLOY_CLEAN_OPENCLAW=1)"
    rm -rf "$RELEASE_DIR/data/openclaw-state" "$RELEASE_DIR/data/openclaw-home"
    rm -rf "$RELEASE_DIR/openclaw/workspace" 2>/dev/null || true
  fi
  # Keep channel messages deterministic: the default Feishu account routes to
  # the native Assistant instead of failing when auxiliary agents exist.
  if [[ -f "$RELEASE_DIR/data/openclaw-state/openclaw.json" ]]; then
    python3 - "$RELEASE_DIR/data/openclaw-state/openclaw.json" <<'PY'
import json,sys
p=sys.argv[1]
try:
 d=json.load(open(p))
except Exception: raise SystemExit(0)
b=d.setdefault("bindings",[])
if not any(x.get("agentId")=="main" and x.get("match",{}).get("channel")=="feishu" and x.get("match",{}).get("accountId","default")=="default" for x in b if isinstance(x,dict)):
 b.append({"agentId":"main","match":{"channel":"feishu","accountId":"default"}})
open(p,"w").write(json.dumps(d,ensure_ascii=False,indent=2)+"\n")
PY
  fi
  # This branch is reached only for an explicit in-place update. A100 SQLite
  # holds email configuration, LLM keys, channel bindings and model test
  # states, so preserve it unless the caller separately requests a wipe.
  if [[ "${STA100_DEPLOY_CLEAN_A100:-0}" == "1" ]]; then
    echo "wiping A100 SQLite (STA100_DEPLOY_CLEAN_A100=1)"
    rm -f "$RELEASE_DIR/data/sta100.db"
  fi
}

start_deployed() {
  if [[ "${STA100_DEPLOY_START:-1}" == "1" ]]; then
    STA100_OPEN_BROWSER="${STA100_DEPLOY_OPEN_BROWSER:-0}" \
      "$RELEASE_DIR/scripts/sta100.sh" start
  fi
}

require_file "$A100_WEB_DIR/go.mod"
require_file "$ROOT/scripts/openclaw-runtime/openclaw"
validate_customer_profile

# Seed immutable channel packages before a fresh deployment removes the
# previous release tree. Only fixed package artifacts are retained; runtime
# state under data/ is never part of this cache.
prime_channel_plugin_cache
stop_existing
reset_release_state
copy_runtime
build_binaries
write_installation_identity
start_deployed

echo "deployed: $RELEASE_DIR"
