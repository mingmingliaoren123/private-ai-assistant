#!/usr/bin/env bash
set -euo pipefail

# Build a signed, preserve-only offline upgrade package. The package contains
# the Web executable plus explicitly selected managed Agent plugins. User data,
# OpenClaw and all launcher assets stay on the target machine.

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$ROOT/scripts/version.sh"
VERSION="$(a100_project_version "$ROOT")"

ARCH=""
PROFILE="anfu"
ACTION="preserve"
RELEASE_SEQUENCE="${A100_RELEASE_SEQUENCE:-}"
SIGNING_KEY="${A100_UPGRADE_SIGNING_KEY:-}"
KEY_ID="${A100_UPGRADE_SIGNING_KEY_ID:-}"
BINARY=""
OUTPUT_DIR="${A100_UPGRADE_OUT_DIR:-$ROOT/release}"
PLUGIN_SOURCE_ROOT=""
MANAGED_AGENT_PLUGINS=()

usage() {
  cat <<'EOF'
Usage: package-offline-upgrade.sh --arch <arm64|amd64> [--release-sequence <n>] \
  --signing-key <ed25519-private-key.pem> --key-id <id> [options]

Options:
  --profile <id>       Customer profile (default: anfu)
  --binary <path>      Built a100-web binary; defaults to the matching release
  --output-dir <path>  Package output directory
  --managed-agent-plugin <id>
                       Include one registered Agent plugin (repeatable)
  --plugin-source-root <path>
                       Root containing preinstalled managed Agent plugins
  --openclaw-action <preserve>
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --arch) ARCH="$2"; shift 2 ;;
    --profile) PROFILE="$2"; shift 2 ;;
    --release-sequence) RELEASE_SEQUENCE="$2"; shift 2 ;;
    --signing-key) SIGNING_KEY="$2"; shift 2 ;;
    --key-id) KEY_ID="$2"; shift 2 ;;
    --binary) BINARY="$2"; shift 2 ;;
    --output-dir) OUTPUT_DIR="$2"; shift 2 ;;
    --managed-agent-plugin) MANAGED_AGENT_PLUGINS+=("$2"); shift 2 ;;
    --plugin-source-root) PLUGIN_SOURCE_ROOT="$2"; shift 2 ;;
    --openclaw-action) ACTION="$2"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "unknown option: $1" >&2; usage >&2; exit 2 ;;
  esac
done

[[ "$ARCH" == arm64 || "$ARCH" == amd64 ]] || { echo "--arch must be arm64 or amd64" >&2; exit 2; }
[[ "$ACTION" == preserve ]] || { echo "replace-runtime packages are intentionally blocked until their dedicated migration implementation is complete" >&2; exit 2; }
DERIVED_RELEASE_SEQUENCE="$(a100_release_sequence "$VERSION")" || exit 2
if [[ -n "$RELEASE_SEQUENCE" && "$RELEASE_SEQUENCE" != "$DERIVED_RELEASE_SEQUENCE" ]]; then
  echo "--release-sequence $RELEASE_SEQUENCE does not match version $VERSION (expected $DERIVED_RELEASE_SEQUENCE)" >&2
  exit 2
fi
RELEASE_SEQUENCE="$DERIVED_RELEASE_SEQUENCE"
[[ "$PROFILE" =~ ^[a-z0-9][a-z0-9._-]*$ ]] || { echo "invalid customer profile" >&2; exit 2; }
[[ -r "$SIGNING_KEY" ]] || { echo "a readable Ed25519 --signing-key is required" >&2; exit 2; }
[[ "$KEY_ID" =~ ^[A-Za-z0-9._-]+$ ]] || { echo "a non-empty --key-id is required" >&2; exit 2; }
if [[ ${#MANAGED_AGENT_PLUGINS[@]} -gt 0 && -z "$PLUGIN_SOURCE_ROOT" ]]; then
  echo "--plugin-source-root is required when packaging managed Agent plugins" >&2
  exit 2
fi
if [[ -n "$PLUGIN_SOURCE_ROOT" && ! -d "$PLUGIN_SOURCE_ROOT" ]]; then
  echo "plugin source root does not exist: $PLUGIN_SOURCE_ROOT" >&2
  exit 2
fi
command -v node >/dev/null || { echo "node is required to build manifest.json" >&2; exit 1; }
command -v zip >/dev/null || { echo "zip is required" >&2; exit 1; }
command -v openssl >/dev/null || { echo "openssl is required" >&2; exit 1; }
MAIL_TOOL_PROTOCOL="$(node - "$ROOT/openclaw-plugins/a100-mail/package.json" <<'NODE'
const fs=require('fs');
const value=JSON.parse(fs.readFileSync(process.argv[2],'utf8'))?.a100?.mailToolProtocol;
if (!Number.isInteger(value) || value < 1) process.exit(2);
process.stdout.write(String(value));
NODE
)" || { echo "a100-mail protocol version is invalid" >&2; exit 1; }

if [[ -z "$BINARY" ]]; then
  BINARY="$ROOT/release/sta100-${ARCH}/bin/a100-web"
  [[ -x "$BINARY" ]] || BINARY="$ROOT/release/sta100-release/bin/a100-web"
fi
[[ -f "$BINARY" && -x "$BINARY" ]] || { echo "missing executable a100-web binary: $BINARY" >&2; exit 1; }
if command -v file >/dev/null; then
  binary_info="$(file -b "$BINARY")"
  case "$ARCH" in
    arm64) grep -Eq 'ARM aarch64' <<<"$binary_info" || { echo "binary is not ARM64: $binary_info" >&2; exit 1; } ;;
    amd64) grep -Eq 'x86-64' <<<"$binary_info" || { echo "binary is not AMD64: $binary_info" >&2; exit 1; } ;;
  esac
fi

work="$(mktemp -d "$ROOT/.tmp/offline-upgrade.XXXXXX")"
cleanup() { rm -rf "$work"; }
trap cleanup EXIT
mkdir -p "$work/payload/app" "$OUTPUT_DIR"
install -m 0755 "$BINARY" "$work/payload/app/a100-web"
payload_size="$(stat -c '%s' "$work/payload/app/a100-web")"
payload_sha="$(sha256sum "$work/payload/app/a100-web" | awk '{print $1}')"
printf '%s  %s\n' "$payload_sha" "payload/app/a100-web" > "$work/checksums.sha256"

plugin_plan="$work/managed-agent-plugins.json"
node - "$ROOT/config/managed-agent-plugins.json" "$plugin_plan" "$PLUGIN_SOURCE_ROOT" "${MANAGED_AGENT_PLUGINS[@]}" <<'NODE'
const fs = require('fs');
const path = require('path');
const [registryPath, outputPath, sourceRoot, ...requested] = process.argv.slice(2);
const registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'));
if (registry.formatVersion !== 1 || !Array.isArray(registry.plugins)) throw new Error('invalid managed Agent plugin registry');
const ids = [...new Set(requested)];
const entries = new Map(registry.plugins.map(entry => [entry?.id, entry]));
const within = (base, candidate) => candidate === base || candidate.startsWith(base + path.sep);
const result = ids.map(id => {
  if (!/^[a-z][a-z0-9-]{0,63}$/.test(id)) throw new Error(`invalid managed Agent plugin ID: ${id}`);
  const entry = entries.get(id);
  if (!entry || entry.sourceDir !== `preinstalled-channel-plugins/${id}` || entry.runtimeDir !== `data/openclaw-state/extensions/${id}`) throw new Error(`managed Agent plugin is not registered: ${id}`);
  const source = path.resolve(sourceRoot, id);
  if (!within(path.resolve(sourceRoot), source) || !fs.existsSync(source) || !fs.statSync(source).isDirectory()) throw new Error(`missing managed Agent plugin source: ${id}`);
  const metadata = JSON.parse(fs.readFileSync(path.join(source, 'package.json'), 'utf8'));
  const plugin = JSON.parse(fs.readFileSync(path.join(source, 'openclaw.plugin.json'), 'utf8'));
  if (plugin.id !== id || typeof metadata.version !== 'string' || !metadata.version) throw new Error(`invalid managed Agent plugin metadata: ${id}`);
  if (entry.requiresLocalToolProtocol && (!Number.isInteger(metadata?.a100?.mailToolProtocol) || metadata.a100.mailToolProtocol < 1)) throw new Error(`managed Agent plugin has no local tool protocol: ${id}`);
  return {id, version: metadata.version, payloadPrefix: `payload/managed-agent-plugins/${id}`};
});
fs.writeFileSync(outputPath, JSON.stringify(result));
NODE

while IFS= read -r plugin_id; do
  [[ -n "$plugin_id" ]] || continue
  plugin_source="$PLUGIN_SOURCE_ROOT/$plugin_id"
  plugin_target="$work/payload/managed-agent-plugins/$plugin_id"
  [[ ! -L "$plugin_source" ]] || { echo "managed Agent plugin source must not be a symlink: $plugin_id" >&2; exit 1; }
  if find "$plugin_source" -type l -print -quit | grep -q .; then
    echo "managed Agent plugin must not contain symlinks: $plugin_id" >&2
    exit 1
  fi
  mkdir -p "$plugin_target"
  while IFS= read -r -d '' plugin_file; do
    relative="${plugin_file#"$plugin_source"/}"
    install -D -m 0644 "$plugin_file" "$plugin_target/$relative"
    digest="$(sha256sum "$plugin_target/$relative" | awk '{print $1}')"
    printf '%s  %s\n' "$digest" "payload/managed-agent-plugins/$plugin_id/$relative" >> "$work/checksums.sha256"
  done < <(find "$plugin_source" -type f -print0 | sort -z)
done < <(node - "$plugin_plan" <<'NODE'
const fs=require('fs');
for (const plugin of JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))) console.log(plugin.id);
NODE
)
checksums_sha="$(sha256sum "$work/checksums.sha256" | awk '{print $1}')"

node - "$work/manifest.json" "$VERSION" "$RELEASE_SEQUENCE" "$ARCH" "$PROFILE" "$KEY_ID" "$checksums_sha" "$payload_sha" "$payload_size" "$MAIL_TOOL_PROTOCOL" "$plugin_plan" "$work/checksums.sha256" <<'NODE'
const fs = require('fs');
const path=require('path');
const [target, appVersion, releaseSequence, architecture, customerProfile, signingKeyId, checksumsSha256, payloadSha256, payloadSize, localToolProtocol, pluginPlanPath, checksumsPath] = process.argv.slice(2);
const managedAgentPlugins=JSON.parse(fs.readFileSync(pluginPlanPath,'utf8'));
const minimumUpgradeEngine=managedAgentPlugins.length > 0 ? 3 : 2;
const payloads=fs.readFileSync(checksumsPath,'utf8').trim().split('\n').filter(Boolean).map(line=>{
  const [sha256, payloadPath]=line.trim().split(/\s+/);
  return {path:payloadPath,sha256,size:fs.statSync(path.join(path.dirname(checksumsPath),payloadPath)).size};
});
const manifest = {
  packageType: 'a100-offline-upgrade', formatVersion: 1, appVersion,
  releaseSequence: Number(releaseSequence), architecture, customerProfile,
  minimumUpgradeEngine, localToolProtocol: Number(localToolProtocol), signingKeyId, checksumsSha256,
  openclawPolicy: { action: 'preserve', preserveState: true },
  stateMigrations: { planId: 'none' },
  database: { fromSchemas: [1], targetSchema: 1 },
  managedAgentPlugins,
  payloads
};
fs.writeFileSync(target, JSON.stringify(manifest) + '\n');
NODE

# Ed25519 signs the exact manifest bytes; a verifier never reserializes JSON.
openssl pkeyutl -sign -rawin -inkey "$SIGNING_KEY" -in "$work/manifest.json" -out "$work/manifest.sig.raw"
base64 -w 0 "$work/manifest.sig.raw" > "$work/manifest.sig"
printf '\n' >> "$work/manifest.sig"
rm -f "$work/manifest.sig.raw"

output="$OUTPUT_DIR/a100-private-ai-assistant-${VERSION}-${PROFILE}-linux-${ARCH}-upgrade-${RELEASE_SEQUENCE}.zip"
rm -f "$output"
(
  cd "$work"
  mapfile -d '' payload_files < <(find payload -type f -print0 | sort -z)
  zip -q -X "$output" manifest.json manifest.sig checksums.sha256 "${payload_files[@]}"
)
echo "$output"
