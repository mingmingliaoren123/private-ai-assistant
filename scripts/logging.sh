#!/usr/bin/env bash
# Source after ROOT and LOG_DIR have been resolved by the release launcher.
a100_log_path() {
  local name="$1"
  if [[ -x "$ROOT/bin/a100-log" ]]; then
    if ! "$ROOT/bin/a100-log" path --dir "$LOG_DIR" --name "$name"; then
      # A logging problem must not prevent the application from starting.
      printf '%s\n' /dev/stderr
    fi
  else
    # Compatibility for source-only launchers and older development fixtures.
    printf '%s/%s.log\n' "$LOG_DIR" "$name"
  fi
}

a100_log_write() {
  local name="$1"
  local level="$2"
  shift 2
  local path
  path="$(a100_log_path "$name")"
  printf '%s [%s] %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$level" "$*" >>"$path"
}

a100_log_redirect() {
  local name="$1"
  if [[ -x "$ROOT/bin/a100-log" ]]; then
    exec > >(exec "$ROOT/bin/a100-log" stream --dir "$LOG_DIR" --name "$name") 2>&1
  else
    exec >>"$LOG_DIR/$name.log" 2>&1
  fi
}
