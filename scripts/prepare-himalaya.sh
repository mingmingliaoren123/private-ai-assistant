#!/usr/bin/env bash
set -euo pipefail

# Prepare the optional, private Himalaya CLI used by the OpenClaw Himalaya
# skill. This script is intentionally build-time only: the runtime launcher
# merely adds $ROOT/bin to PATH and never executes this command.
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TARGET="${1:-${GOARCH:-arm64}}"
case "$TARGET" in
  amd64|x86_64|x64) TARGET=amd64; ASSET_ARCH=x86_64; EXPECTED='683a2ab8e1534f01e6bda3a69e204d564c31fbfbe20511fc7bc60b67f2e85884' ;;
  arm64|aarch64) TARGET=arm64; ASSET_ARCH=aarch64; EXPECTED='c41adab4bc220ba816cdbf865a5df8dc3b358b39ec58b4be0ed2f64e46b1d182' ;;
  *) echo "usage: $0 {amd64|arm64}" >&2; exit 2 ;;
esac

VERSION="${HIMALAYA_VERSION:-2.1.0}"
[[ "$VERSION" == 2.1.0 ]] || {
  echo "unsupported Himalaya version: $VERSION (only the pinned release is supported)" >&2
  exit 1
}
CACHE_DIR="${HIMALAYA_CACHE_DIR:-$ROOT/.deps/himalaya/linux-$TARGET}"
DEST="${HIMALAYA_DEST:-$CACHE_DIR/himalaya}"
mkdir -p "$(dirname "$DEST")"

verify_binary() {
  [[ -x "$DEST" ]] || return 1
  if [[ -n "${HIMALAYA_BINARY_SHA256:-}" ]]; then
    [[ "$(sha256sum "$DEST" | awk '{print $1}')" == "$HIMALAYA_BINARY_SHA256" ]] || return 1
  fi
  local info
  info="$(file -b "$DEST")"
  case "$TARGET" in
    arm64) grep -Eq 'ARM aarch64' <<<"$info" || return 1 ;;
    amd64) grep -Eq 'x86-64' <<<"$info" || return 1 ;;
  esac
  # Cross-architecture release builds cannot execute the target binary on the
  # build host. The archive checksum, ELF machine check and embedded version
  # marker provide the same validation in that case.
  local host_arch
  host_arch="$(uname -m)"
  case "$TARGET:$host_arch" in
    amd64:x86_64|amd64:amd64|arm64:aarch64|arm64:arm64)
      "$DEST" --version 2>/dev/null | grep -q "himalaya v$VERSION" || return 1 ;;
    *)
      strings "$DEST" 2>/dev/null | grep -F "v$VERSION" >/dev/null || return 1 ;;
  esac
  return 0
}

# The amd64 cache predates this script and has the same pinned release. Accept
# it only after the exact checksum, architecture and version checks pass.
if [[ -z "${HIMALAYA_BINARY_SHA256:-}" ]]; then
  case "$TARGET" in
    amd64) HIMALAYA_BINARY_SHA256=7bc31ca0ea596218d97f1b2637e14c6653b1ebf9741711ac0f8a675384d67472 ;;
    # Official v2.1.0 aarch64 binary cached from the release archive.
    arm64) HIMALAYA_BINARY_SHA256=a1e52d70ea0f8f64cabe06d8a3f0a3f481af1001fb419610202703cb2327a9bc ;;
  esac
fi
export HIMALAYA_BINARY_SHA256
if [[ -x "$DEST" ]] && verify_binary; then
  echo "$DEST"
  exit 0
fi

command -v curl >/dev/null 2>&1 || { echo "curl is required to download Himalaya $VERSION" >&2; exit 1; }
command -v tar >/dev/null 2>&1 || { echo "tar is required to unpack Himalaya" >&2; exit 1; }
TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/a100-himalaya.XXXXXX")"
trap 'rm -rf "$TMP_DIR"' EXIT
ARCHIVE="$TMP_DIR/himalaya.tgz"
URL="https://github.com/pimalaya/himalaya/releases/download/v$VERSION/himalaya.$ASSET_ARCH-linux.tgz"
echo "downloading pinned Himalaya $VERSION for linux-$TARGET" >&2
curl --fail --location --retry 3 --connect-timeout 10 --max-time 180 -sS "$URL" -o "$ARCHIVE"
actual_archive="$(sha256sum "$ARCHIVE" | awk '{print $1}')"
case "$TARGET" in
  amd64) expected_archive=683a2ab8e1534f01e6bda3a69e204d564c31fbfbe20511fc7bc60b67f2e85884 ;;
  arm64) expected_archive=c41adab4bc220ba816cdbf865a5df8dc3b358b39ec58b4be0ed2f64e46b1d182 ;;
esac
[[ "$actual_archive" == "$expected_archive" ]] || {
  echo "Himalaya archive checksum mismatch: $actual_archive" >&2
  exit 1
}
tar -xzf "$ARCHIVE" -C "$TMP_DIR"
[[ -f "$TMP_DIR/himalaya" ]] || { echo "Himalaya archive has no binary" >&2; exit 1; }
install -m 0755 "$TMP_DIR/himalaya" "$DEST"
if ! verify_binary; then
  echo "Himalaya binary verification failed for linux-$TARGET" >&2
  exit 1
fi
HIMALAYA_BINARY_SHA256="$(sha256sum "$DEST" | awk '{print $1}')"
export HIMALAYA_BINARY_SHA256
printf '%s\n' "$VERSION" > "$(dirname "$DEST")/.version"
echo "$DEST"
