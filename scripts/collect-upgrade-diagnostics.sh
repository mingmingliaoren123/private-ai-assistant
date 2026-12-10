#!/usr/bin/env bash
set -u

APP_ROOT="${A100_RUNTIME_ROOT:-/opt/a100-private-ai-assistant}"
STAMP="$(date '+%Y%m%d-%H%M%S')"
OUTPUT="${1:-/tmp/a100-upgrade-diagnostics-${STAMP}.txt}"
SERVICE="a100-openclaw-gateway.service"
UPGRADE_ROOT="$APP_ROOT/.upgrade"
STATE_DIR="$UPGRADE_ROOT/state"

umask 077
if ! : >"$OUTPUT"; then
  echo "cannot create diagnostic output: $OUTPUT" >&2
  exit 1
fi

if [[ "$(id -u)" -eq 0 ]]; then
  ROOT_COMMAND=()
elif sudo -n true >/dev/null 2>&1; then
  ROOT_COMMAND=(sudo -n)
else
  printf '%s\n' 'This collector needs non-interactive sudo to read the root-owned upgrade state.' >&2
  printf '%s\n' 'Run it with sudo, for example: sudo ./scripts/collect-upgrade-diagnostics.sh' >&2
  exit 1
fi

redact() {
  sed -E \
    -e 's/([Aa]uthorization:[[:space:]]*(Bearer|Basic)[[:space:]]+)[^[:space:]]+/\1<redacted>/g' \
    -e 's/("(apiKey|api_key|password|token|secret|authorizationCode|accessToken|refreshToken|credential)"[[:space:]]*:[[:space:]]*")[^"]*/\1<redacted>/g' \
    -e 's/((API_KEY|PASSWORD|TOKEN|SECRET|AUTHORIZATION_CODE)=)[^[:space:]]+/\1<redacted>/g' \
    -e 's/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/<email-redacted>/g'
}

section() {
  printf '\n===== %s =====\n' "$1" >>"$OUTPUT"
}

run() {
  local title="$1"
  shift
  section "$title"
  printf '$' >>"$OUTPUT"
  printf ' %q' "$@" >>"$OUTPUT"
  printf '\n' >>"$OUTPUT"
  "$@" 2>&1 | redact >>"$OUTPUT"
  local command_status="${PIPESTATUS[0]}"
  if [[ "$command_status" -ne 0 ]]; then
    printf '[command exited with status %s]\n' "$command_status" >>"$OUTPUT"
  fi
}

run_root() {
  local title="$1"
  shift
  run "$title" "${ROOT_COMMAND[@]}" "$@"
}

run_root_shell() {
  local title="$1"
  local command="$2"
  run_root "$title" bash -c "$command"
}

section "collector"
printf 'collectorVersion=1\nappRoot=%s\ncreatedAt=%s\ninvokingUser=%s\n' \
  "$APP_ROOT" "$(date --iso-8601=seconds)" "${SUDO_USER:-$(id -un)}" >>"$OUTPUT"

run "host" bash -c 'date --iso-8601=seconds; uname -a; printf "machine="; uname -m; printf "boot="; uptime -s 2>/dev/null || true'
run "disk and memory" bash -c "df -h '$APP_ROOT' /tmp 2>&1; free -h 2>&1 || true"
run_root "Deb package" dpkg-query -W '-f=${Package} ${Version} ${Architecture} ${Status}\n' a100-private-ai-assistant
run_root_shell "installed executable identity" "for f in '$APP_ROOT/bin/a100-web' /usr/libexec/a100-private-ai-assistant/a100-upgrade-helper /usr/libexec/a100-private-ai-assistant/a100-upgrade-authorize '$APP_ROOT/scripts/sta100.sh'; do if [[ -e \"\$f\" ]]; then stat -c '%a %U:%G %s %y %n' \"\$f\"; sha256sum \"\$f\"; file \"\$f\"; else echo \"missing: \$f\"; fi; done"
run_root_shell "release versions" "for f in '$APP_ROOT/version' '$STATE_DIR/deb-release.json' '$STATE_DIR/installed-release.json'; do echo ---\"\$f\"; [[ -f \"\$f\" ]] && cat \"\$f\" || echo missing; done"

run_root_shell "upgrade directory metadata" "stat -c '%a %U:%G %s %y %n' '$APP_ROOT' '$UPGRADE_ROOT' '$UPGRADE_ROOT/incoming' '$STATE_DIR' 2>&1; find '$UPGRADE_ROOT' -maxdepth 4 -printf '%M %u:%g %s %TY-%Tm-%TdT%TH:%TM:%TS %p -> %l\n' 2>&1 | sort"
run_root_shell "imported package identity" "find '$UPGRADE_ROOT/incoming' -maxdepth 1 -type f -name '*.zip' -print -exec sha256sum {} \; 2>&1"
run_root_shell "upgrade path traversal" "namei -l '$STATE_DIR/current.json' '$UPGRADE_ROOT/incoming' 2>&1"
run_root_shell "upgrade state" "for f in installation.json current.json public-status.json installed-release.json deb-release.json upgrade-history.json service-user; do echo ---\"$STATE_DIR/\$f\"; [[ -f '$STATE_DIR/'\"\$f\" ]] && cat '$STATE_DIR/'\"\$f\" || echo missing; done"
run_root_shell "import metadata" "find '$UPGRADE_ROOT/incoming' -maxdepth 1 -type f -name '*.json' -print -exec sh -c 'echo ---\"\$1\"; cat \"\$1\"' sh {} \; 2>&1"
run_root_shell "upgrade helper log" "tail -n 500 '$STATE_DIR/upgrade-helper.log' 2>&1"

run_root "Gateway unit file" systemctl cat "$SERVICE"
run_root "Gateway unit status" systemctl status "$SERVICE" --no-pager -l
run_root "Gateway unit properties" systemctl show "$SERVICE" -p LoadState -p ActiveState -p SubState -p Result -p ExecMainCode -p ExecMainStatus -p MainPID -p User -p Group -p FragmentPath -p ExecStart -p ExecStartPre -p Restart -p NRestarts -p InvocationID -p ExecMainStartTimestamp -p MemoryCurrent -p MemoryPeak
run_root_shell "Kernel memory failures (last 2 hours)" "journalctl -k --since '2 hours ago' --no-pager -o short-iso 2>&1 | grep -Ei 'out of memory|oom-kill|oom_reaper|killed process|memory cgroup out of memory' | tail -n 100 || true"
run_root "Gateway journal (last 2 hours)" journalctl -u "$SERVICE" --since "2 hours ago" --no-pager -o short-iso
run_root_shell "A100 Web journal (last 2 hours)" "journalctl -u a100-web.service --since '2 hours ago' --no-pager -o short-iso 2>&1 || true"

run_root_shell "A100 logs" "for f in '$APP_ROOT/logs/a100-web.log' '$APP_ROOT/logs/openclaw-init.log' '$APP_ROOT/logs/openclaw-gateway.log'; do echo ---\"\$f\"; tail -n 500 \"\$f\" 2>&1; done"
run_root_shell "OpenClaw internal error logs" "find '$APP_ROOT/logs/openclaw' -maxdepth 2 -type f -printf '%T@ %p\n' 2>/dev/null | sort -nr | head -n 8 | cut -d' ' -f2- | while IFS= read -r f; do echo ---\"\$f\"; tail -n 300 \"\$f\" | grep -Eai 'error|warn|fatal|failed|config|plugin|gateway|port|EADDR|permission|a100-mail' | tail -n 160; done"

run_root "listening ports" ss -ltnp
run_root_shell "A100 and OpenClaw processes" "ps -eo pid,ppid,user,group,lstart,state,args | grep -E '[a]100|[o]penclaw|node.*18789'"
run_root_shell "service process cgroups" "for pid in \$(systemctl show '$SERVICE' -p MainPID --value 2>/dev/null) \$(pgrep -f 'a100-web|openclaw.*gateway' 2>/dev/null); do [[ \"\$pid\" =~ ^[0-9]+$ ]] || continue; echo ---pid=\$pid; cat /proc/\$pid/cgroup 2>&1; tr '\0' ' ' </proc/\$pid/cmdline 2>/dev/null; echo; done"
run "health endpoints" bash -c 'for url in http://127.0.0.1:18080/api/health http://127.0.0.1:18789/; do echo ---$url; curl -sS -i --max-time 3 "$url" 2>&1 | head -n 30; done'

run_root_shell "managed mail plugin metadata" "for d in '$APP_ROOT/preinstalled-channel-plugins/a100-mail' '$APP_ROOT/data/openclaw-state/extensions/a100-mail'; do echo ---\"\$d\"; stat -c '%a %U:%G %s %y %n' \"\$d\" 2>&1; find \"\$d\" -maxdepth 2 -type f \( -name package.json -o -name openclaw.plugin.json -o -name .sta100-package-fingerprint \) -print -exec sh -c 'echo FILE=\"\$1\"; cat \"\$1\"' sh {} \; 2>&1; done"

SERVICE_USER="$(${ROOT_COMMAND[@]} cat "$STATE_DIR/service-user" 2>/dev/null | head -n 1 || true)"
if [[ -z "$SERVICE_USER" ]]; then
  SERVICE_USER="$(${ROOT_COMMAND[@]} systemctl show "$SERVICE" -p User --value 2>/dev/null | head -n 1 || true)"
fi
section "Gateway user access checks"
printf 'serviceUser=%s\n' "${SERVICE_USER:-unknown}" >>"$OUTPUT"
if [[ "$SERVICE_USER" =~ ^[a-zA-Z_][a-zA-Z0-9_.-]*$ ]] && getent passwd "$SERVICE_USER" >/dev/null; then
  SERVICE_UID="$(id -u "$SERVICE_USER")"
  SERVICE_HOME="$(getent passwd "$SERVICE_USER" | awk -F: 'NR==1 {print $6}')"
  for path in \
    "$APP_ROOT/preinstalled-channel-plugins/a100-mail" \
    "$APP_ROOT/data/openclaw-state/extensions/a100-mail" \
    "$APP_ROOT/data/openclaw-state/openclaw.json"; do
    for mode in r x; do
      if [[ "$mode" == x && ! -d "$path" ]]; then continue; fi
      if "${ROOT_COMMAND[@]}" runuser -u "$SERVICE_USER" -- test "-$mode" "$path"; then result=yes; else result=no; fi
      printf '%s access=%s path=%s\n' "$mode" "$result" "$path" >>"$OUTPUT"
    done
  done
  run_root_shell "read-only user Gateway unit check" "echo user=$SERVICE_USER uid=$SERVICE_UID home='$SERVICE_HOME'; find '$SERVICE_HOME/.config/systemd/user' -maxdepth 2 -type f -name '*openclaw*' -printf '%M %u:%g %s %p\n' 2>/dev/null || true; if [[ -S '/run/user/$SERVICE_UID/bus' ]]; then runuser -u '$SERVICE_USER' -- env HOME='$SERVICE_HOME' XDG_RUNTIME_DIR='/run/user/$SERVICE_UID' DBUS_SESSION_BUS_ADDRESS='unix:path=/run/user/$SERVICE_UID/bus' systemctl --user show openclaw-gateway-a100.service -p LoadState -p UnitFileState -p ActiveState -p SubState -p MainPID -p FragmentPath 2>&1; else echo 'user systemd bus is not available'; fi"
else
  printf 'service user is missing or invalid; access checks skipped\n' >>"$OUTPUT"
fi

run_root_shell "safe OpenClaw configuration summary" "python3 -c 'import json,sys; p=sys.argv[1]; d=json.load(open(p)); plugins=d.get(\"plugins\") or {}; entries=plugins.get(\"entries\") or {}; out={\"jsonValid\":True,\"gateway\":{k:(d.get(\"gateway\") or {}).get(k) for k in (\"mode\",\"port\")},\"pluginLoadPaths\":((plugins.get(\"load\") or {}).get(\"paths\") or []),\"pluginEnabled\":{k:(v or {}).get(\"enabled\") for k,v in entries.items()}}; print(json.dumps(out,ensure_ascii=False,indent=2))' '$APP_ROOT/data/openclaw-state/openclaw.json'"
run_root_shell "OpenClaw config and runtime permissions" "stat -c '%a %U:%G %s %y %n' '$APP_ROOT/data/openclaw-state' '$APP_ROOT/data/openclaw-state/openclaw.json' '$APP_ROOT/openclaw' '$APP_ROOT/openclaw/bin/openclaw' 2>&1; namei -l '$APP_ROOT/data/openclaw-state/openclaw.json' 2>&1"
run_root_shell "upgrade sudo policy" "grep -R -nE 'a100-private-ai-assistant|a100-upgrade' /etc/sudoers.d 2>/dev/null || true"

section "collector result"
printf 'Collection completed. This report is read-only and common credentials were redacted.\n' >>"$OUTPUT"

if [[ "$(id -u)" -eq 0 && -n "${SUDO_UID:-}" && -n "${SUDO_GID:-}" ]]; then
  chown "$SUDO_UID:$SUDO_GID" "$OUTPUT" 2>/dev/null || true
fi
chmod 0600 "$OUTPUT" 2>/dev/null || true
printf 'Diagnostic report: %s\n' "$OUTPUT"
