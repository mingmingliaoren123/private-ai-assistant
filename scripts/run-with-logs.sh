#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOG_DIR="$ROOT/logs"
name="${1:?log name is required}"
shift
source "$ROOT/scripts/logging.sh"
mkdir -p "$LOG_DIR" || printf '%s\n' 'A100 log directory unavailable; using stderr' >&2
a100_log_redirect "$name"
# Keep the application PID, exit status, signals and systemd ownership intact.
exec "$@"
