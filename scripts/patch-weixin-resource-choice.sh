#!/usr/bin/env bash
set -euo pipefail
ROOT="${1:?usage: patch-weixin-resource-choice.sh <weixin-plugin-root>}"
node - "$ROOT" <<'NODE'
const fs = require('node:fs'), path = require('node:path');
const root = path.resolve(process.argv[2]);
if (JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version !== '2.4.3') throw Error('unsupported WeChat resource-choice version');
const file = path.join(root, 'dist/src/messaging/process-message.js');
const before = '    const ctx = weixinMessageToMsgContext(full, deps.accountId, mediaOpts);';
const after = before + '\n    // A100_RESOURCE_REPLY_TEXT: actual sender text, excluding quoted history.\n    ctx.A100ResourceReplyText = textBody;';
let source = fs.readFileSync(file, 'utf8');
if (!source.includes('const textBody = extractTextBody(full.item_list);') || source.split(before).length !== 2) throw Error('unexpected WeChat resource-choice insertion point');
if (!source.includes('// A100_RESOURCE_REPLY_TEXT:')) source = source.replace(before, after);
if (!source.includes(after)) throw Error('incomplete WeChat resource-choice patch');
// Rename breaks hardlinks to the build cache; never modify cached plugins.
fs.writeFileSync(file + '.a100-resource-tmp', source);
fs.renameSync(file + '.a100-resource-tmp', file);
require('node:child_process').execFileSync(process.execPath, ['--check', file]);
NODE
