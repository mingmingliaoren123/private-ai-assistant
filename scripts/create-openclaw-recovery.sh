#!/usr/bin/env bash
set -euo pipefail
release_root="$(realpath -e "${1:?release directory required}")"
process_helper="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/openclaw-runtime/recovery-processes.mjs"
[[ -f "$release_root/openclaw/openclaw.mjs" && -d "$release_root/openclaw/node_modules" ]] || exit 1
mkdir -p "$release_root/recovery"
# Build from an explicit file list so templates are included and all other
# docs, tests and mutable workspaces are excluded without a second full copy.
targets=(openclaw)
[[ ! -d "$release_root/preinstalled-channel-plugins" ]] || targets+=(preinstalled-channel-plugins)
(
  cd "$release_root"
  find "${targets[@]}" \
    \( -path openclaw/workspace -o -path openclaw/.git -o -path openclaw/test -o -path openclaw/qa \) -prune -o \
    \( -path 'openclaw/docs/*' ! -path openclaw/docs/reference ! -path openclaw/docs/reference/templates ! -path 'openclaw/docs/reference/templates/*' \) -prune -o \
    ! -type d -print0 > recovery/runtime-files.list
  tar --null --files-from=recovery/runtime-files.list -cf - | gzip -1 > recovery/openclaw-runtime.tar.gz.tmp
  mv recovery/openclaw-runtime.tar.gz.tmp recovery/openclaw-runtime.tar.gz
  find "${targets[@]}" \
    \( -path openclaw/workspace -o -path openclaw/.git -o -path openclaw/test -o -path openclaw/qa \) -prune -o \
    \( -path 'openclaw/docs/*' ! -path openclaw/docs/reference ! -path openclaw/docs/reference/templates ! -path 'openclaw/docs/reference/templates/*' \) -prune -o \
    -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum > recovery/runtime.sha256
  node "$process_helper" manifest "$release_root"
  du -sb "${targets[@]}" | awk '{sum+=$1} END {print sum}' > recovery/expanded-bytes
  cd recovery
  sha256sum openclaw-runtime.tar.gz runtime.sha256 runtime-layout.json expanded-bytes > archives.sha256
)
