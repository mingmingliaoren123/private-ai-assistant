#!/usr/bin/env bash
set -euo pipefail

# Build a deliberately separate factory-reset package. It is not an extension
# of the normal preserve package: its single signed payload is a restricted
# runtime archive and the Helper resets data only after all validation passes.

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$ROOT/scripts/version.sh"
VERSION="$(a100_project_version "$ROOT")"
ARCH=""
PROFILE=""
RELEASE_SEQUENCE=""
SIGNING_KEY=""
KEY_ID=""
RELEASE_DIR=""
OUTPUT_DIR="$ROOT/release"

usage() {
  cat >&2 <<'EOF'
Usage: package-factory-reset.sh --arch <arm64|amd64> --profile <id> [--release-sequence <n>]
       --signing-key <Ed25519 PEM> --key-id <id> --release-dir <built release> [--output-dir <dir>]

Creates a destructive factory-reset offline package. The package contains only
the signed runtime directories and never includes data, logs, .run or .upgrade.
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --arch) ARCH="${2:-}"; shift 2 ;;
    --profile) PROFILE="${2:-}"; shift 2 ;;
    --release-sequence) RELEASE_SEQUENCE="${2:-}"; shift 2 ;;
    --signing-key) SIGNING_KEY="${2:-}"; shift 2 ;;
    --key-id) KEY_ID="${2:-}"; shift 2 ;;
    --release-dir) RELEASE_DIR="${2:-}"; shift 2 ;;
    --output-dir) OUTPUT_DIR="${2:-}"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "unknown option: $1" >&2; usage; exit 2 ;;
  esac
done

[[ "$ARCH" == arm64 || "$ARCH" == amd64 ]] || { echo "--arch must be arm64 or amd64" >&2; exit 2; }
[[ "$PROFILE" =~ ^[a-z0-9][a-z0-9._-]*$ ]] || { echo "invalid --profile" >&2; exit 2; }
DERIVED_RELEASE_SEQUENCE="$(a100_release_sequence "$VERSION")" || exit 2
if [[ -n "$RELEASE_SEQUENCE" && "$RELEASE_SEQUENCE" != "$DERIVED_RELEASE_SEQUENCE" ]]; then
  echo "--release-sequence $RELEASE_SEQUENCE does not match version $VERSION (expected $DERIVED_RELEASE_SEQUENCE)" >&2
  exit 2
fi
RELEASE_SEQUENCE="$DERIVED_RELEASE_SEQUENCE"
[[ "$KEY_ID" =~ ^[A-Za-z0-9._-]+$ ]] || { echo "invalid --key-id" >&2; exit 2; }
[[ -r "$SIGNING_KEY" ]] || { echo "a readable Ed25519 --signing-key is required" >&2; exit 2; }
[[ -d "$RELEASE_DIR" && ! -L "$RELEASE_DIR" ]] || { echo "--release-dir must be a real release directory" >&2; exit 2; }
command -v tar >/dev/null || { echo "tar is required" >&2; exit 1; }
command -v zip >/dev/null || { echo "zip is required" >&2; exit 1; }
command -v openssl >/dev/null || { echo "openssl is required" >&2; exit 1; }
command -v node >/dev/null || { echo "node is required" >&2; exit 1; }

components=(bin assets apps openclaw preinstalled-channel-plugins runtime scripts)
for component in "${components[@]}"; do
  [[ -d "$RELEASE_DIR/$component" && ! -L "$RELEASE_DIR/$component" ]] || { echo "release runtime directory is missing or unsafe: $component" >&2; exit 1; }
done
for required in bin/a100-web openclaw/bin/openclaw scripts/sta100.sh runtime/upgrade-trusted-keys.json runtime/managed-agent-plugins.json runtime/arm-subagent-policy.json; do
  [[ -f "$RELEASE_DIR/$required" && ! -L "$RELEASE_DIR/$required" ]] || { echo "release runtime file is missing or unsafe: $required" >&2; exit 1; }
done
node "$ROOT/scripts/patch-openclaw-brave-search.mjs" "$RELEASE_DIR/openclaw" --check
if command -v file >/dev/null; then
  binary_info="$(file -b "$RELEASE_DIR/bin/a100-web")"
  case "$ARCH" in
    arm64) grep -Eq 'ARM aarch64' <<<"$binary_info" || { echo "release a100-web is not ARM64" >&2; exit 1; } ;;
    amd64) grep -Eq 'x86-64' <<<"$binary_info" || { echo "release a100-web is not AMD64" >&2; exit 1; } ;;
  esac
fi

mail_protocol="$(node - "$RELEASE_DIR/preinstalled-channel-plugins/a100-mail/package.json" <<'NODE'
const fs=require('fs');
const value=JSON.parse(fs.readFileSync(process.argv[2],'utf8'))?.a100?.mailToolProtocol;
if (!Number.isInteger(value) || value < 1) process.exit(2);
process.stdout.write(String(value));
NODE
)" || { echo "invalid a100-mail protocol metadata" >&2; exit 1; }

work="$(mktemp -d "$ROOT/.tmp/factory-reset.XXXXXX")"
cleanup() { rm -rf "$work"; }
trap cleanup EXIT
mkdir -p "$work/payload" "$OUTPUT_DIR"

# --hard-dereference avoids archive hard-link entries. Relative symlinks are
# retained and are revalidated by the privileged Helper before staging.
tar -C "$RELEASE_DIR" --hard-dereference -czf "$work/payload/factory-runtime.tar.gz" "${components[@]}"
archive_size="$(stat -c '%s' "$work/payload/factory-runtime.tar.gz")"
archive_sha="$(sha256sum "$work/payload/factory-runtime.tar.gz" | awk '{print $1}')"
# Include generous tar metadata headroom. This is an upper bound enforced by
# the Helper, not an estimate used to skip disk-space checks.
expanded_bytes="$(( $(du --apparent-size -sb "${components[@]/#/$RELEASE_DIR/}" | awk '{total += $1} END {print total}') + 64 * 1024 * 1024 ))"
printf '%s  %s\n' "$archive_sha" payload/factory-runtime.tar.gz > "$work/checksums.sha256"
checksums_sha="$(sha256sum "$work/checksums.sha256" | awk '{print $1}')"

node - "$work/manifest.json" "$VERSION" "$RELEASE_SEQUENCE" "$ARCH" "$PROFILE" "$KEY_ID" "$checksums_sha" "$archive_sha" "$archive_size" "$expanded_bytes" "$mail_protocol" <<'NODE'
const fs=require('fs');
const [target,appVersion,releaseSequence,architecture,customerProfile,signingKeyId,checksumsSha256,sha256,size,expandedBytes,localToolProtocol]=process.argv.slice(2);
const manifest={
  packageType:'a100-offline-upgrade', formatVersion:1, appVersion,
  releaseSequence:Number(releaseSequence), architecture, customerProfile,
  minimumUpgradeEngine:4, localToolProtocol:Number(localToolProtocol), signingKeyId, checksumsSha256,
  openclawPolicy:{action:'factory-reset',preserveState:false},
  stateMigrations:{planId:'factory-reset-v1'},
  database:{fromSchemas:[],targetSchema:1},
  factoryReset:{runtimeArchive:'payload/factory-runtime.tar.gz',expandedBytes:Number(expandedBytes),dataReset:true},
  payloads:[{path:'payload/factory-runtime.tar.gz',sha256,size:Number(size)}]
};
fs.writeFileSync(target,JSON.stringify(manifest)+'\n');
NODE

openssl pkeyutl -sign -rawin -inkey "$SIGNING_KEY" -in "$work/manifest.json" -out "$work/manifest.sig.raw"
base64 -w 0 "$work/manifest.sig.raw" > "$work/manifest.sig"
printf '\n' >> "$work/manifest.sig"
rm -f "$work/manifest.sig.raw"

output="$OUTPUT_DIR/a100-private-ai-assistant-${VERSION}-${PROFILE}-linux-${ARCH}-factory-reset.zip"
rm -f "$output"
(
  cd "$work"
  zip -q -X "$output" manifest.json manifest.sig checksums.sha256 payload/factory-runtime.tar.gz
)
echo "$output"
