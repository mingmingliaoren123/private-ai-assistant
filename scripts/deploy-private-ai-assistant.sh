#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TARGET="${PRIVATE_AI_DEPLOY_DIR:-/home/User/gsx/develop/private-ai-assistant}"

mkdir -p "$(dirname "$TARGET")"
if [[ "$TARGET" != "$ROOT" ]]; then
  mkdir -p "$TARGET"
  rsync -a --delete --exclude '.git' --exclude 'release' "$ROOT/" "$TARGET/"
fi

export RELEASE_DIR="$TARGET/release/sta100-release"
export STA100_DEPLOY_START=1
export STA100_OPEN_BROWSER=1
"$TARGET/scripts/deploy-local-release.sh"

DESKTOP_DIR="${XDG_DESKTOP_DIR:-/home/User/Desktop}"
mkdir -p "$DESKTOP_DIR"
cat > "$DESKTOP_DIR/openclaw.sh" <<EOF
#!/usr/bin/env bash
set -euo pipefail
exec "$TARGET/release/sta100-release/scripts/sta100.sh" start
EOF
chmod +x "$DESKTOP_DIR/openclaw.sh"
echo "deployed to $TARGET"
echo "launcher: $DESKTOP_DIR/openclaw.sh"
