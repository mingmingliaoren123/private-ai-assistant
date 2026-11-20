#!/usr/bin/env bash
set -euo pipefail

# OpenClaw's external-channel failure path falls back to a generic message
# unless it recognizes the upstream error as billing related.  The provider's
# Token Plan exhaustion response (code 2056) is a distinct, stable signal, so
# preserve it as a user-actionable reply without broadening any generic quota
# or rate-limit matching.
ROOT="${1:-}"
[[ -n "$ROOT" && -d "$ROOT/dist" ]] || {
  echo "usage: $0 <openclaw-package-root>" >&2
  exit 2
}
ROOT="$(cd "$ROOT" && pwd)"
VERSION="$(node -p "require('$ROOT/package.json').version" 2>/dev/null || true)"
[[ "$VERSION" == "2026.6.8" ]] || {
  echo "refusing to patch unsupported OpenClaw version: ${VERSION:-unknown}" >&2
  exit 1
}

node - "$ROOT" <<'NODE'
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(process.argv[2]);
const dist = path.join(root, 'dist');
const candidates = (pattern, requiredText) => fs.readdirSync(dist, {withFileTypes: true})
  .filter((entry) => entry.isFile() && pattern.test(entry.name))
  .map((entry) => path.join(dist, entry.name))
  .filter((file) => fs.readFileSync(file, 'utf8').includes(requiredText));
const writeAtomically = (file, source) => {
  const temporary = `${file}.a100-token-plan-${process.pid}`;
  try {
    fs.writeFileSync(temporary, source, {mode: fs.statSync(file).mode});
    fs.renameSync(temporary, file);
  } finally {
    fs.rmSync(temporary, {force: true});
  }
};

const sanitizerCandidates = candidates(/^sanitize-user-facing-text-[A-Za-z0-9_-]+\.js$/, 'function isBillingErrorMessage(raw)');
if (sanitizerCandidates.length !== 1) {
  throw new Error(`expected one OpenClaw user-facing error classifier, found ${sanitizerCandidates.length}`);
}
const sanitizerPath = sanitizerCandidates[0];
let sanitizer = fs.readFileSync(sanitizerPath, 'utf8');
const classifierMarker = 'A100_TOKEN_PLAN_LIMIT_2056_CLASSIFIER';
if (!sanitizer.includes(classifierMarker)) {
  const billingNeedle = 'function isBillingErrorMessage(raw) {\n\tconst value = normalizeLowercaseStringOrEmpty(raw);\n\tif (!value) return false;\n';
  if (!sanitizer.includes(billingNeedle)) {
    throw new Error(`unexpected OpenClaw billing classifier shape: ${sanitizerPath}`);
  }
  const replacement = `function isA100TokenPlanUsageLimitError(raw) {
\tconst value = normalizeLowercaseStringOrEmpty(raw);
\t// ${classifierMarker}: require both independent provider signals to avoid
\t// classifying unrelated plan or numeric errors as an exhausted Token Plan.
\treturn value.includes("token plan") && /(?:\\bcode\\s*[:=]?\\s*|\\()2056\\b/i.test(value);
}
function formatA100TokenPlanUsageLimitMessage(raw) {
\treturn /[\\u3400-\\u9fff]/u.test(String(raw ?? "")) ? "⚠️ 已达到 Token Plan 用量上限：请升级 Token Plan 套餐或购买积分补充用量。 (2056)" : "⚠️ Token Plan usage limit reached. Upgrade your Token Plan or purchase credits to continue. (2056)";
}
${billingNeedle}\tif (isA100TokenPlanUsageLimitError(value)) return true;
`;
  sanitizer = sanitizer.replace(billingNeedle, replacement);
  const exportNeedle = 'isBillingErrorMessage as m, formatBillingErrorMessage as n,';
  if (!sanitizer.includes(exportNeedle)) {
    throw new Error(`unexpected OpenClaw error-classifier exports: ${sanitizerPath}`);
  }
  sanitizer = sanitizer.replace(
    exportNeedle,
    'isBillingErrorMessage as m, formatBillingErrorMessage as n, isA100TokenPlanUsageLimitError as z, formatA100TokenPlanUsageLimitMessage as A,'
  );
  writeAtomically(sanitizerPath, sanitizer);
}
sanitizer = fs.readFileSync(sanitizerPath, 'utf8');
if (!sanitizer.includes(classifierMarker) || !sanitizer.includes('value.includes("token plan") && /(?:\\bcode\\s*[:=]?\\s*|\\()2056\\b/i.test(value)')) {
  throw new Error(`Token Plan classifier patch is incomplete: ${sanitizerPath}`);
}
if (!sanitizer.includes('isA100TokenPlanUsageLimitError as z, formatA100TokenPlanUsageLimitMessage as A,')) {
  throw new Error(`Token Plan classifier exports are incomplete: ${sanitizerPath}`);
}

const replyCandidates = candidates(/^reply-usage-state-[A-Za-z0-9_-]+\.js$/, 'const userVisibleFallbackText = resolveExternalRunFailureTextForConversation({');
if (replyCandidates.length !== 1) {
  throw new Error(`expected one OpenClaw external reply failure module, found ${replyCandidates.length}`);
}
const replyPath = replyCandidates[0];
let reply = fs.readFileSync(replyPath, 'utf8');
const replyMarker = 'A100_TOKEN_PLAN_LIMIT_2056_EXTERNAL_REPLY';
if (!reply.includes(replyMarker)) {
  const importNeedle = 'm as isBillingErrorMessage, t as BILLING_ERROR_USER_MESSAGE }';
  if (!reply.includes(importNeedle)) {
    throw new Error(`unexpected OpenClaw external reply imports: ${replyPath}`);
  }
  reply = reply.replace(
    importNeedle,
    'm as isBillingErrorMessage, t as BILLING_ERROR_USER_MESSAGE, z as isA100TokenPlanUsageLimitError, A as formatA100TokenPlanUsageLimitMessage }'
  );
  const fallbackNeedle = 'text: isBilling ? BILLING_ERROR_USER_MESSAGE : isRateLimit && !isOverloadedErrorMessage(message) ? buildRateLimitCooldownMessage(err) : rateLimitOrOverloadedCopy ? rateLimitOrOverloadedCopy : isContextOverflow ? "⚠️ Context overflow — prompt too large for this model. Try a shorter message or a larger-context model." : shouldSurfaceToControlUi ? `⚠️ Agent failed before reply: ${trimmedMessage}.\\nLogs: openclaw logs --follow` : externalRunFailureReply?.text ?? genericFallbackText,';
  if (!reply.includes(fallbackNeedle)) {
    throw new Error(`unexpected OpenClaw external reply fallback shape: ${replyPath}`);
  }
  reply = reply.replace(
    fallbackNeedle,
    `// ${replyMarker}
\t\t\ttext: isBilling ? isA100TokenPlanUsageLimitError(message) ? formatA100TokenPlanUsageLimitMessage(message) : BILLING_ERROR_USER_MESSAGE : isRateLimit && !isOverloadedErrorMessage(message) ? buildRateLimitCooldownMessage(err) : rateLimitOrOverloadedCopy ? rateLimitOrOverloadedCopy : isContextOverflow ? "⚠️ Context overflow — prompt too large for this model. Try a shorter message or a larger-context model." : shouldSurfaceToControlUi ? \`⚠️ Agent failed before reply: \${trimmedMessage}.\\nLogs: openclaw logs --follow\` : externalRunFailureReply?.text ?? genericFallbackText,`
  );
  writeAtomically(replyPath, reply);
}
reply = fs.readFileSync(replyPath, 'utf8');
if (!reply.includes(replyMarker) || !reply.includes('isA100TokenPlanUsageLimitError(message) ? formatA100TokenPlanUsageLimitMessage(message) : BILLING_ERROR_USER_MESSAGE')) {
  throw new Error(`Token Plan external reply patch is incomplete: ${replyPath}`);
}

for (const file of [sanitizerPath, replyPath]) {
  const result = require('node:child_process').spawnSync(process.execPath, ['--check', file], {encoding: 'utf8'});
  if (result.status !== 0) throw new Error(`patched OpenClaw syntax check failed: ${file}\n${result.stderr || result.stdout}`);
}
console.log(`patched Token Plan limit handling: ${root}`);
NODE
