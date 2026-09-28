#!/usr/bin/env bash
set -euo pipefail

# Unified customer-aware packaging entry point. Existing package scripts remain
# the implementation for each archive type; this wrapper only selects the
# customer profile and forwards the normal packaging environment.
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PROFILE="${A100_CUSTOMER_PROFILE:-anfu}"
FORMAT="${A100_PACKAGE_FORMAT:-deb}"

usage() {
  cat >&2 <<'EOF'
Usage: package-profile.sh [--profile PROFILE] [--format deb|tar|zip] [script args...]

Profiles are defined in config/customer-profiles.json. The default profile is
anfu, preserving the existing A100/安富华 package behavior.
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --profile)
      [[ $# -ge 2 ]] || { usage; exit 2; }
      PROFILE="$2"
      shift 2
      ;;
    --format)
      [[ $# -ge 2 ]] || { usage; exit 2; }
      FORMAT="$2"
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      break
      ;;
  esac
done

case "$FORMAT" in
  deb) script="$ROOT/scripts/package-deb.sh" ;;
  tar|tar.gz|archive) script="$ROOT/scripts/package-release.sh" ;;
  zip) script="$ROOT/scripts/package-zip.sh" ;;
  *)
    echo "unsupported package format: $FORMAT (use deb, tar, or zip)" >&2
    exit 2
    ;;
esac

A100_CUSTOMER_PROFILE="$PROFILE" "$script" "$@"
