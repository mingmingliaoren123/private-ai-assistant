#!/usr/bin/env bash
set -euo pipefail

# Make the bundled WeCom plugin expose a real authentication signal through
# OpenClaw's standard per-account `connected` status field.  The plugin's
# `running` state only means its WebSocket task has started; it must not be
# used as evidence that WeCom has accepted the Bot ID and Secret.
PLUGIN_ROOT="${1:-}"
if [[ -z "$PLUGIN_ROOT" || ! -d "$PLUGIN_ROOT/dist/src" ]]; then
  echo "usage: $0 <wecom-plugin-root>" >&2
  exit 2
fi

monitor_file="$PLUGIN_ROOT/dist/src/monitor.js"
channel_file="$PLUGIN_ROOT/dist/src/channel.js"
if [[ ! -f "$monitor_file" || ! -f "$channel_file" ]]; then
  echo "WeCom plugin runtime files were not found under $PLUGIN_ROOT" >&2
  exit 1
fi

MONITOR_FILE="$monitor_file" CHANNEL_FILE="$channel_file" node <<'NODE'
const fs = require('fs');

const monitorFile = process.env.MONITOR_FILE;
let monitor = fs.readFileSync(monitorFile, 'utf8');

function replaceOnce(source, before, after, label) {
  if (source.includes(after)) return source;
  if (!source.includes(before)) throw new Error(`unexpected WeCom ${label} format: ${monitorFile}`);
  return source.replace(before, after);
}

monitor = replaceOnce(
  monitor,
  `        wsClient.on("authenticated", () => {\n            runtime.log?.(\`[\${account.accountId}] Authentication successful\`);\n            setWeComWebSocket(account.accountId, wsClient);\n        });`,
  `        wsClient.on("authenticated", () => {\n            runtime.log?.(\`[\${account.accountId}] Authentication successful\`);\n            setWeComWebSocket(account.accountId, wsClient);\n            // A WebSocket transport can be open before WeCom accepts the Bot\n            // credentials. Publish connected only after the SDK's authenticated\n            // event so A100 never reports a false binding success.\n            setStatus?.({\n                accountId: account.accountId,\n                connected: true,\n                lastConnectedAt: Date.now(),\n                lastError: null,\n            });\n        });`,
  'authenticated handler',
);

monitor = replaceOnce(
  monitor,
  `        wsClient.on("disconnected", (reason) => {\n            runtime.log?.(\`[\${account.accountId}] WebSocket disconnected: \${reason}\`);\n        });`,
  `        wsClient.on("disconnected", (reason) => {\n            runtime.log?.(\`[\${account.accountId}] WebSocket disconnected: \${reason}\`);\n            setStatus?.({ accountId: account.accountId, connected: false });\n        });`,
  'disconnected handler',
);

monitor = replaceOnce(
  monitor,
  `            setStatus?.({\n                accountId: account.accountId,\n                running: false,\n                lastError: errorMsg,`,
  `            setStatus?.({\n                accountId: account.accountId,\n                running: false,\n                connected: false,\n                lastError: errorMsg,`,
  'first failure status',
);

// There are two failure handlers (duplicate login and exhausted auth).  The
// replacement above changes the first occurrence; patch any remaining exact
// status object while staying idempotent.
const remainingFailure = `            setStatus?.({\n                accountId: account.accountId,\n                running: false,\n                lastError: errorMsg,`;
const patchedFailure = `            setStatus?.({\n                accountId: account.accountId,\n                running: false,\n                connected: false,\n                lastError: errorMsg,`;
while (monitor.includes(remainingFailure)) monitor = monitor.replace(remainingFailure, patchedFailure);

fs.writeFileSync(monitorFile, monitor);

const channelFile = process.env.CHANNEL_FILE;
let channel = fs.readFileSync(channelFile, 'utf8');
const snapshotBefore = `                configured,\n                running: runtime?.running ?? false,\n                lastStartAt: runtime?.lastStartAt ?? null,`;
const snapshotAfter = `                configured,\n                running: runtime?.running ?? false,\n                // \`connected\` is set only after WeCom's authenticated event.\n                connected: runtime?.connected ?? false,\n                lastConnectedAt: runtime?.lastConnectedAt ?? null,\n                lastStartAt: runtime?.lastStartAt ?? null,`;
if (!channel.includes(snapshotAfter)) {
  if (!channel.includes(snapshotBefore)) throw new Error(`unexpected WeCom account snapshot format: ${channelFile}`);
  channel = channel.replace(snapshotBefore, snapshotAfter);
}
fs.writeFileSync(channelFile, channel);
NODE

echo "patched WeCom authenticated status: $PLUGIN_ROOT"
