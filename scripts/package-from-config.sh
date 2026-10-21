#!/usr/bin/env bash
set -euo pipefail

# Build release artifacts from one declarative configuration file. Existing
# package scripts remain the artifact builders; this wrapper gives each
# artifact an isolated source tree so their independent version values never
# modify the caller's working tree.

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CONFIG="$ROOT/config/release-package.json"
CHECK_ONLY=0

usage() {
  cat >&2 <<'EOF'
Usage: package-from-config.sh [--config <file>] [--check]

Builds the Debian package and optional offline upgrade ZIP defined in the JSON
configuration. --check validates configuration, profile, trusted key identity,
private-key correspondence and output paths without building artifacts.
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --config)
      [[ $# -ge 2 ]] || { usage; exit 2; }
      CONFIG="$2"
      shift 2
      ;;
    --check)
      CHECK_ONLY=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "unknown option: $1" >&2
      usage
      exit 2
      ;;
  esac
done

command -v node >/dev/null || { echo "node is required" >&2; exit 1; }
GO_TOOLCHAIN_BIN="${A100_GO_TOOLCHAIN_BIN:-$ROOT/.tools/go-1.25.1/bin}"
if [[ -x "$GO_TOOLCHAIN_BIN/go" ]]; then
  export PATH="$GO_TOOLCHAIN_BIN:$PATH"
fi
go version >/dev/null 2>&1 || { echo "a Go toolchain is required" >&2; exit 1; }
mkdir -p "$ROOT/.tmp"

[[ -f "$CONFIG" ]] || { echo "release configuration does not exist: $CONFIG" >&2; exit 2; }
CONFIG="$(realpath -e "$CONFIG")"

PLAN="$(mktemp "$ROOT/.tmp/package-from-config-plan.XXXXXX.json")"
cleanup_plan() { rm -f "$PLAN"; }
trap cleanup_plan EXIT

# Keep JSON parsing, path containment and signing-key checks out of shell. The
# resulting plan contains only normalized values; no configuration value is
# ever evaluated as shell source.
node - "$ROOT" "$CONFIG" "$PLAN" <<'NODE'
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const [rootArg, configPath, planPath] = process.argv.slice(2);
const root = fs.realpathSync(rootArg);
const fail = message => { throw new Error(message); };
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const semver = value => typeof value === 'string' && /^[0-9]+\.[0-9]+\.[0-9]+(?:[-.][0-9A-Za-z.-]+)?$/.test(value);
const profileId = value => typeof value === 'string' && /^[a-z0-9][a-z0-9._-]*$/.test(value);
const keyId = value => typeof value === 'string' && /^[A-Za-z0-9._-]+$/.test(value);
const within = (base, candidate) => candidate === base || candidate.startsWith(base + path.sep);
const compareVersion = (left, right) => {
  const a = left.split(/[.-]/).slice(0, 3).map(Number);
  const b = right.split(/[.-]/).slice(0, 3).map(Number);
  for (let i = 0; i < 3; i += 1) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
};
const releaseSequenceFor = version => {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!match) fail(`release sequence requires a stable major.minor.patch version: ${version}`);
  const parts = match.slice(1).map(Number);
  if (parts.some(value => !Number.isSafeInteger(value) || value > 999)) {
    fail(`release version components must be <= 999: ${version}`);
  }
  const sequence = parts[0] * 1000000 + parts[1] * 1000 + parts[2];
  if (!Number.isSafeInteger(sequence) || sequence < 1) fail(`release version produces an invalid sequence: ${version}`);
  return sequence;
};
const pluginId = value => typeof value === 'string' && /^[a-z][a-z0-9-]{0,63}$/.test(value);
const selectedPluginUpdates = upgrade => {
  const legacy = upgrade.managedAgentPlugins;
  const configured = upgrade.pluginUpdates;
  if (legacy !== undefined && configured !== undefined) fail('offlineUpgrade.managedAgentPlugins and offlineUpgrade.pluginUpdates cannot be used together');
  if (configured !== undefined) {
    if (!isObject(configured) || Object.entries(configured).some(([id, enabled]) => !pluginId(id) || typeof enabled !== 'boolean')) {
      fail('offlineUpgrade.pluginUpdates must map plugin IDs to boolean values');
    }
    return Object.entries(configured).filter(([, enabled]) => enabled).map(([id]) => id).sort();
  }
  if (legacy !== undefined && (!Array.isArray(legacy) || legacy.some(value => !pluginId(value)))) fail('offlineUpgrade.managedAgentPlugins must be an array of plugin IDs');
  return [...new Set(legacy || [])];
};

let config;
try { config = JSON.parse(fs.readFileSync(configPath, 'utf8')); } catch (error) { fail(`read release configuration: ${error.message}`); }
if (!isObject(config) || config.formatVersion !== 1) fail('release configuration formatVersion must be 1');
if (typeof config.cleanPreviousOutputs !== 'boolean') fail('cleanPreviousOutputs must be a boolean');
if (typeof config.outputDir !== 'string' || config.outputDir.length === 0 || path.isAbsolute(config.outputDir)) fail('outputDir must be a non-empty relative path');
const outputDir = path.resolve(root, config.outputDir);
if (!within(root, outputDir)) fail('outputDir must remain inside the project root');
const releaseRoot = path.join(root, 'release');
if (!within(releaseRoot, outputDir)) fail('outputDir must remain inside the project release directory');
if (!fs.existsSync(releaseRoot) || !fs.statSync(releaseRoot).isDirectory() || fs.lstatSync(releaseRoot).isSymbolicLink()) {
  fail('project release directory must be an existing non-symlink directory');
}
const releaseRootReal = fs.realpathSync(releaseRoot);
if (!within(root, releaseRootReal)) fail('project release directory resolves outside the project root');
let existingOutputAncestor = outputDir;
while (!fs.existsSync(existingOutputAncestor)) {
  const next = path.dirname(existingOutputAncestor);
  if (next === existingOutputAncestor) fail('cannot resolve output directory');
  existingOutputAncestor = next;
}
if (!within(releaseRootReal, fs.realpathSync(existingOutputAncestor))) fail('outputDir resolves outside the project release directory');

const profilesPath = path.join(root, 'config', 'customer-profiles.json');
const trustedKeysPath = path.join(root, 'config', 'upgrade-trusted-keys.json');
let profiles, trusted;
try { profiles = JSON.parse(fs.readFileSync(profilesPath, 'utf8')); } catch (error) { fail(`read customer profiles: ${error.message}`); }
try { trusted = JSON.parse(fs.readFileSync(trustedKeysPath, 'utf8')); } catch (error) { fail(`read trusted upgrade keys: ${error.message}`); }

if (!isObject(config.deb) || typeof config.deb.enabled !== 'boolean') fail('deb.enabled must be a boolean');
if (!isObject(config.offlineUpgrade) || typeof config.offlineUpgrade.enabled !== 'boolean') fail('offlineUpgrade.enabled must be a boolean');
if (config.factoryReset !== undefined && (!isObject(config.factoryReset) || typeof config.factoryReset.enabled !== 'boolean')) fail('factoryReset.enabled must be a boolean');
if (!config.deb.enabled && !config.offlineUpgrade.enabled && !config.factoryReset?.enabled) fail('at least one artifact must be enabled');

let deb = null;
if (config.deb.enabled) {
  if (!semver(config.deb.version)) fail('deb.version must be a semantic version');
  if (!['arm64', 'amd64'].includes(config.deb.architecture)) fail('deb.architecture must be arm64 or amd64');
  if (!profileId(config.deb.customerProfile) || !isObject(profiles[config.deb.customerProfile])) fail('deb.customerProfile is not defined in config/customer-profiles.json');
  const packageName = config.deb.customerProfile === 'anfu' ? 'a100-private-ai-assistant' : `a100-private-ai-assistant-${config.deb.customerProfile}`;
  deb = {
    enabled: true,
    version: config.deb.version,
    architecture: config.deb.architecture,
    customerProfile: config.deb.customerProfile,
    filename: `${packageName}_${config.deb.version}_${config.deb.architecture}.deb`
  };
}

let offlineUpgrade = null;
if (config.offlineUpgrade.enabled) {
  const upgrade = config.offlineUpgrade;
  if (!semver(upgrade.version)) fail('offlineUpgrade.version must be a semantic version');
  const releaseSequence = releaseSequenceFor(upgrade.version);
  if (Object.prototype.hasOwnProperty.call(upgrade, 'releaseSequence')) fail('offlineUpgrade.releaseSequence is derived from offlineUpgrade.version; remove the field');
  if (upgrade.policy !== 'preserve') fail('offlineUpgrade.policy must be preserve');
	const managedAgentPlugins = selectedPluginUpdates(upgrade);
  if (!keyId(upgrade.signingKeyId)) fail('offlineUpgrade.signingKeyId is invalid');
  if (typeof upgrade.signingKeyPath !== 'string' || !path.isAbsolute(upgrade.signingKeyPath)) fail('offlineUpgrade.signingKeyPath must be an absolute path');
  if (!deb) fail('offlineUpgrade requires an enabled deb artifact so architecture and customer profile are explicit');
  if (compareVersion(upgrade.version, deb.version) <= 0) fail('offlineUpgrade.version must be later than deb.version');
  if (!fs.existsSync(upgrade.signingKeyPath) || !fs.statSync(upgrade.signingKeyPath).isFile()) fail(`offlineUpgrade signing key is not readable: ${upgrade.signingKeyPath}`);
  fs.accessSync(upgrade.signingKeyPath, fs.constants.R_OK);
  const trustedKey = Array.isArray(trusted.keys) ? trusted.keys.find(entry => entry && entry.id === upgrade.signingKeyId) : null;
  if (!trustedKey || typeof trustedKey.publicKey !== 'string') fail(`offlineUpgrade.signingKeyId is not trusted: ${upgrade.signingKeyId}`);
  let actualPublicKey;
  try {
    const privateKey = crypto.createPrivateKey(fs.readFileSync(upgrade.signingKeyPath));
    if (privateKey.asymmetricKeyType !== 'ed25519') fail('offlineUpgrade signing key must be Ed25519');
    const spki = crypto.createPublicKey(privateKey).export({ format: 'der', type: 'spki' });
    actualPublicKey = spki.subarray(-32).toString('base64');
  } catch (error) { fail(`read Ed25519 private key: ${error.message}`); }
  if (actualPublicKey !== trustedKey.publicKey) fail(`offlineUpgrade signing key does not match trusted key ID ${upgrade.signingKeyId}`);
  offlineUpgrade = {
    enabled: true,
    version: upgrade.version,
    releaseSequence,
    signingKeyId: upgrade.signingKeyId,
    signingKeyPath: path.resolve(upgrade.signingKeyPath),
    managedAgentPlugins,
    filename: `a100-private-ai-assistant-${upgrade.version}-${deb.customerProfile}-linux-${deb.architecture}-upgrade-${releaseSequence}.zip`
  };
}

let factoryReset = null;
if (config.factoryReset?.enabled) {
  const reset = config.factoryReset;
  if (!semver(reset.version)) fail('factoryReset.version must be a semantic version');
  const releaseSequence = releaseSequenceFor(reset.version);
  if (Object.prototype.hasOwnProperty.call(reset, 'releaseSequence')) fail('factoryReset.releaseSequence is derived from factoryReset.version; remove the field');
  if (!keyId(reset.signingKeyId)) fail('factoryReset.signingKeyId is invalid');
  if (typeof reset.signingKeyPath !== 'string' || !path.isAbsolute(reset.signingKeyPath)) fail('factoryReset.signingKeyPath must be an absolute path');
  if (!deb) fail('factoryReset requires an enabled deb artifact so architecture and customer profile are explicit');
  // Factory reset replaces the managed runtime and clears state. It may
  // therefore reinstall the same application version as the full Deb, while
  // still refusing to construct a package that downgrades application code.
  if (compareVersion(reset.version, deb.version) < 0) fail('factoryReset.version must not be older than deb.version');
  if (!fs.existsSync(reset.signingKeyPath) || !fs.statSync(reset.signingKeyPath).isFile()) fail(`factoryReset signing key is not readable: ${reset.signingKeyPath}`);
  fs.accessSync(reset.signingKeyPath, fs.constants.R_OK);
  const trustedKey = Array.isArray(trusted.keys) ? trusted.keys.find(entry => entry && entry.id === reset.signingKeyId) : null;
  if (!trustedKey || typeof trustedKey.publicKey !== 'string') fail(`factoryReset.signingKeyId is not trusted: ${reset.signingKeyId}`);
  let actualPublicKey;
  try {
    const privateKey = crypto.createPrivateKey(fs.readFileSync(reset.signingKeyPath));
    if (privateKey.asymmetricKeyType !== 'ed25519') fail('factoryReset signing key must be Ed25519');
    const spki = crypto.createPublicKey(privateKey).export({ format: 'der', type: 'spki' });
    actualPublicKey = spki.subarray(-32).toString('base64');
  } catch (error) { fail(`read factoryReset Ed25519 private key: ${error.message}`); }
  if (actualPublicKey !== trustedKey.publicKey) fail(`factoryReset signing key does not match trusted key ID ${reset.signingKeyId}`);
  factoryReset = {
    enabled: true,
    version: reset.version,
    releaseSequence,
    signingKeyId: reset.signingKeyId,
    signingKeyPath: path.resolve(reset.signingKeyPath),
    filename: `a100-private-ai-assistant-${reset.version}-${deb.customerProfile}-linux-${deb.architecture}-factory-reset-${releaseSequence}.zip`
  };
}

const outputPath = filename => {
  const candidate = path.resolve(outputDir, filename);
  if (path.dirname(candidate) !== outputDir || !within(root, candidate)) fail(`unsafe artifact output path: ${filename}`);
  return candidate;
};
const plan = {
  outputDir,
	cleanPreviousOutputs: config.cleanPreviousOutputs,
	deb: deb && { ...deb, output: outputPath(deb.filename) },
	offlineUpgrade: offlineUpgrade && { ...offlineUpgrade, output: outputPath(offlineUpgrade.filename) },
	factoryReset: factoryReset && { ...factoryReset, output: outputPath(factoryReset.filename) }
};
fs.writeFileSync(planPath, JSON.stringify(plan) + '\n', { mode: 0o600 });
NODE

plan_value() {
  node - "$PLAN" "$1" <<'NODE'
const fs = require('fs');
const [file, query] = process.argv.slice(2);
const value = query.split('.').reduce((current, key) => current == null ? undefined : current[key], JSON.parse(fs.readFileSync(file, 'utf8')));
if (value === undefined || value === null) process.exit(3);
process.stdout.write(String(value));
NODE
}

OUTPUT_DIR="$(plan_value outputDir)"
BUILD_DEB=0
BUILD_UPGRADE=0
BUILD_FACTORY_RESET=0
if plan_value deb.enabled >/dev/null 2>&1; then BUILD_DEB=1; fi
if plan_value offlineUpgrade.enabled >/dev/null 2>&1; then BUILD_UPGRADE=1; fi
if plan_value factoryReset.enabled >/dev/null 2>&1; then BUILD_FACTORY_RESET=1; fi

echo "release configuration validated: $CONFIG"
echo "output directory: $OUTPUT_DIR"
[[ "$BUILD_DEB" == 1 ]] && echo "Deb target: $(plan_value deb.output)"
[[ "$BUILD_UPGRADE" == 1 ]] && echo "offline upgrade target: $(plan_value offlineUpgrade.output)"
[[ "$BUILD_FACTORY_RESET" == 1 ]] && echo "factory-reset target: $(plan_value factoryReset.output)"
if [[ "$CHECK_ONLY" == 1 ]]; then
  echo "check completed; no artifact was built or removed"
  exit 0
fi

validate_publish_target() {
  local destination="$1"
  if [[ -e "$destination" || -L "$destination" ]]; then
    [[ -f "$destination" && ! -L "$destination" ]] || {
      echo "refusing to replace a non-regular artifact target: $destination" >&2
      exit 1
    }
    if [[ "$(plan_value cleanPreviousOutputs)" != "true" ]]; then
      echo "refusing to overwrite existing artifact while cleanPreviousOutputs=false: $destination" >&2
      exit 1
    fi
  fi
}

[[ "$BUILD_DEB" == 1 ]] && validate_publish_target "$(plan_value deb.output)"
[[ "$BUILD_UPGRADE" == 1 ]] && validate_publish_target "$(plan_value offlineUpgrade.output)"
[[ "$BUILD_FACTORY_RESET" == 1 ]] && validate_publish_target "$(plan_value factoryReset.output)"

command -v rsync >/dev/null || { echo "rsync is required" >&2; exit 1; }
command -v dpkg-deb >/dev/null || { echo "dpkg-deb is required" >&2; exit 1; }

WORK="$(mktemp -d "$ROOT/.tmp/package-from-config.XXXXXX")"
cleanup_work() { rm -rf "$WORK"; }
trap 'cleanup_work; cleanup_plan' EXIT
SOURCE="$WORK/source"
BUILD_OUTPUT="$WORK/output"
UPGRADE_RELEASE="$WORK/upgrade-release"
FACTORY_RELEASE="$WORK/factory-release"
mkdir -p "$SOURCE" "$BUILD_OUTPUT"

# link-dest makes the temporary source cheap while source/version is explicitly
# copied below before it is changed. Build scripts only write their release
# directory, never the linked source files.
rsync -a --delete --link-dest="$ROOT" \
  --exclude='.git' --exclude='.tmp' --exclude='release' --exclude='.deps' \
  "$ROOT/" "$SOURCE/"
rm -f "$SOURCE/version"
cp "$ROOT/version" "$SOURCE/version"
mkdir -p "$SOURCE/.tmp"

ARCH="$(plan_value deb.architecture)"
PROFILE="$(plan_value deb.customerProfile)"
NODE_MODULES="$ROOT/.deps/openclaw/linux-$ARCH"
if [[ ! -d "$NODE_MODULES" ]]; then
  echo "missing prepared OpenClaw dependencies: $NODE_MODULES" >&2
  exit 1
fi
HIMALAYA_CACHE="$ROOT/.deps/himalaya/linux-$ARCH"
if [[ ! -x "$HIMALAYA_CACHE/himalaya" ]]; then
  echo "missing prepared Himalaya binary: $HIMALAYA_CACHE/himalaya" >&2
  exit 1
fi

if [[ "$BUILD_DEB" == 1 ]]; then
  DEB_VERSION="$(plan_value deb.version)"
  printf '%s\n' "$DEB_VERSION" > "$SOURCE/version"
  A100_DEB_ARCH="$ARCH" \
    A100_CUSTOMER_PROFILE="$PROFILE" \
    A100_DEB_OUT_DIR="$BUILD_OUTPUT" \
    A100_DEB_WORK_DIR="$WORK/deb-work" \
    OPENCLAW_NODE_MODULES_DIR="$NODE_MODULES" \
    HIMALAYA_CACHE_DIR="$HIMALAYA_CACHE" \
    "$SOURCE/scripts/package-deb.sh"
  DEB_ARTIFACT="$BUILD_OUTPUT/$(plan_value deb.filename)"
  [[ -f "$DEB_ARTIFACT" ]] || { echo "Deb artifact missing after build: $DEB_ARTIFACT" >&2; exit 1; }
fi

if [[ "$BUILD_UPGRADE" == 1 ]]; then
  UPGRADE_VERSION="$(plan_value offlineUpgrade.version)"
  printf '%s\n' "$UPGRADE_VERSION" > "$SOURCE/version"
  A100_CUSTOMER_PROFILE="$PROFILE" STA100_DEPLOY_START=0 STA100_OPEN_BROWSER=0 A100_SKIP_RECOVERY_ARCHIVE=1 \
    GOOS=linux GOARCH="$ARCH" RELEASE_DIR="$UPGRADE_RELEASE" \
    OPENCLAW_NODE_MODULES_DIR="$NODE_MODULES" \
    HIMALAYA_CACHE_DIR="$HIMALAYA_CACHE" \
    "$SOURCE/scripts/deploy-local-release.sh" >/dev/null
  upgrade_plugin_args=()
  while IFS= read -r plugin_id; do
    [[ -n "$plugin_id" ]] && upgrade_plugin_args+=(--managed-agent-plugin "$plugin_id")
  done < <(node - "$PLAN" <<'NODE'
const fs=require('fs');
for (const id of JSON.parse(fs.readFileSync(process.argv[2], 'utf8')).offlineUpgrade.managedAgentPlugins || []) console.log(id);
NODE
)
  "$SOURCE/scripts/package-offline-upgrade.sh" \
    --arch "$ARCH" \
    --profile "$PROFILE" \
    --release-sequence "$(plan_value offlineUpgrade.releaseSequence)" \
    --signing-key "$(plan_value offlineUpgrade.signingKeyPath)" \
    --key-id "$(plan_value offlineUpgrade.signingKeyId)" \
    --binary "$UPGRADE_RELEASE/bin/a100-web" \
    --plugin-source-root "$UPGRADE_RELEASE/preinstalled-channel-plugins" \
    "${upgrade_plugin_args[@]}" \
    --output-dir "$BUILD_OUTPUT"
  UPGRADE_ARTIFACT="$BUILD_OUTPUT/$(plan_value offlineUpgrade.filename)"
  [[ -f "$UPGRADE_ARTIFACT" ]] || { echo "offline upgrade artifact missing after build: $UPGRADE_ARTIFACT" >&2; exit 1; }

  # Verify the completed ZIP with the same helper implementation that is
  # shipped by the Deb. This native verifier only reads the archive, so it can
  # validate an ARM package on an x86 build host as well.
  VERIFY_ROOT="$WORK/verify-root"
  mkdir -p "$VERIFY_ROOT/runtime" "$VERIFY_ROOT/data/openclaw-state/extensions/a100-mail"
  install -m 0644 "$SOURCE/config/upgrade-trusted-keys.json" "$VERIFY_ROOT/runtime/upgrade-trusted-keys.json"
  install -m 0644 "$SOURCE/config/managed-agent-plugins.json" "$VERIFY_ROOT/runtime/managed-agent-plugins.json"
  install -m 0644 "$SOURCE/openclaw-plugins/a100-mail/package.json" "$VERIFY_ROOT/data/openclaw-state/extensions/a100-mail/package.json"
  (cd "$SOURCE/sta100-web" && go build -trimpath -o "$WORK/a100-upgrade-verify" ./cmd/a100-upgrade-helper)
  "$WORK/a100-upgrade-verify" verify --package "$UPGRADE_ARTIFACT" --root "$VERIFY_ROOT" > "$WORK/verification.json"
  node - "$WORK/verification.json" "$UPGRADE_VERSION" "$ARCH" "$PROFILE" "$(plan_value offlineUpgrade.releaseSequence)" <<'NODE'
const fs = require('fs');
const [file, version, architecture, customerProfile, releaseSequence] = process.argv.slice(2);
const verification = JSON.parse(fs.readFileSync(file, 'utf8'));
const manifest = verification.manifest || {};
if (manifest.appVersion !== version || manifest.architecture !== architecture ||
    manifest.customerProfile !== customerProfile || manifest.releaseSequence !== Number(releaseSequence)) {
  throw new Error('verified offline upgrade manifest does not match the release configuration');
}
NODE
fi

if [[ "$BUILD_FACTORY_RESET" == 1 ]]; then
  FACTORY_VERSION="$(plan_value factoryReset.version)"
  printf '%s\n' "$FACTORY_VERSION" > "$SOURCE/version"
  A100_CUSTOMER_PROFILE="$PROFILE" STA100_DEPLOY_START=0 STA100_OPEN_BROWSER=0 A100_SKIP_RECOVERY_ARCHIVE=1 \
    GOOS=linux GOARCH="$ARCH" RELEASE_DIR="$FACTORY_RELEASE" \
    OPENCLAW_NODE_MODULES_DIR="$NODE_MODULES" \
    HIMALAYA_CACHE_DIR="$HIMALAYA_CACHE" \
    "$SOURCE/scripts/deploy-local-release.sh" >/dev/null
  "$SOURCE/scripts/package-factory-reset.sh" \
    --arch "$ARCH" \
    --profile "$PROFILE" \
    --release-sequence "$(plan_value factoryReset.releaseSequence)" \
    --signing-key "$(plan_value factoryReset.signingKeyPath)" \
    --key-id "$(plan_value factoryReset.signingKeyId)" \
    --release-dir "$FACTORY_RELEASE" \
    --output-dir "$BUILD_OUTPUT"
  FACTORY_ARTIFACT="$BUILD_OUTPUT/$(plan_value factoryReset.filename)"
  [[ -f "$FACTORY_ARTIFACT" ]] || { echo "factory-reset artifact missing after build: $FACTORY_ARTIFACT" >&2; exit 1; }
  VERIFY_ROOT="$WORK/factory-verify-root"
  mkdir -p "$VERIFY_ROOT/runtime"
  install -m 0644 "$SOURCE/config/upgrade-trusted-keys.json" "$VERIFY_ROOT/runtime/upgrade-trusted-keys.json"
  (cd "$SOURCE/sta100-web" && go build -trimpath -o "$WORK/a100-upgrade-verify" ./cmd/a100-upgrade-helper)
  "$WORK/a100-upgrade-verify" verify --package "$FACTORY_ARTIFACT" --root "$VERIFY_ROOT" > "$WORK/factory-verification.json"
fi

mkdir -p "$OUTPUT_DIR"
publish_artifact() {
  local source="$1" destination="$2"
  # A rename targets exactly one calculated filename. With cleanup disabled,
  # an existing artifact is preserved and the build stops. With it enabled,
  # mv -f atomically replaces only that same file; release/ is never scanned
  # or recursively cleaned.
  validate_publish_target "$destination"
  mv -f "$source" "$destination"
  sha256sum "$destination"
}

if [[ "$BUILD_DEB" == 1 ]]; then publish_artifact "$DEB_ARTIFACT" "$(plan_value deb.output)"; fi
if [[ "$BUILD_UPGRADE" == 1 ]]; then publish_artifact "$UPGRADE_ARTIFACT" "$(plan_value offlineUpgrade.output)"; fi
if [[ "$BUILD_FACTORY_RESET" == 1 ]]; then publish_artifact "$FACTORY_ARTIFACT" "$(plan_value factoryReset.output)"; fi
echo "release packaging completed"
