import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'a100-token-plan-limit-'));
try {
  const packageRoot = path.join(temp, 'openclaw');
  const dist = path.join(packageRoot, 'dist');
  fs.mkdirSync(dist, {recursive: true});
  fs.writeFileSync(path.join(packageRoot, 'package.json'), JSON.stringify({name: 'openclaw', version: '2026.6.8'}));
  const sanitizerPath = path.join(dist, 'sanitize-user-facing-text-test.js');
  fs.writeFileSync(sanitizerPath, `function normalizeLowercaseStringOrEmpty(raw) { return String(raw ?? '').toLowerCase(); }
function isBillingErrorMessage(raw) {
\tconst value = normalizeLowercaseStringOrEmpty(raw);
\tif (!value) return false;
\tif (matchesErrorPatterns(value, ERROR_PATTERNS.billing)) return true;
\treturn false;
}
function formatBillingErrorMessage() { return 'billing'; }
export { isBillingErrorMessage as m, formatBillingErrorMessage as n, BILLING_ERROR_USER_MESSAGE as t };
`);
  const replyPath = path.join(dist, 'reply-usage-state-test.js');
  fs.writeFileSync(replyPath, `import { m as isBillingErrorMessage, t as BILLING_ERROR_USER_MESSAGE } from "./sanitize-user-facing-text-test.js";
function example(message, isBilling, isRateLimit, rateLimitOrOverloadedCopy, isContextOverflow, shouldSurfaceToControlUi, trimmedMessage, externalRunFailureReply, genericFallbackText, err) {
\tconst userVisibleFallbackText = resolveExternalRunFailureTextForConversation({
\t\ttext: isBilling ? BILLING_ERROR_USER_MESSAGE : isRateLimit && !isOverloadedErrorMessage(message) ? buildRateLimitCooldownMessage(err) : rateLimitOrOverloadedCopy ? rateLimitOrOverloadedCopy : isContextOverflow ? "⚠️ Context overflow — prompt too large for this model. Try a shorter message or a larger-context model." : shouldSurfaceToControlUi ? \`⚠️ Agent failed before reply: \${trimmedMessage}.\\nLogs: openclaw logs --follow\` : externalRunFailureReply?.text ?? genericFallbackText,
\t\tsessionCtx: params.sessionCtx
\t});
return userVisibleFallbackText;
}
`);

  const script = path.join(root, 'scripts/patch-openclaw-token-plan-limit.sh');
  execFileSync('bash', [script, packageRoot], {stdio: 'inherit'});
  const onceSanitizer = fs.readFileSync(sanitizerPath, 'utf8');
  const onceReply = fs.readFileSync(replyPath, 'utf8');
  assert.match(onceSanitizer, /A100_TOKEN_PLAN_LIMIT_2056_CLASSIFIER/);
  assert.match(onceSanitizer, /value\.includes\("token plan"\) && .*2056/);
  assert.match(onceSanitizer, /isA100TokenPlanUsageLimitError as z/);
  assert.match(onceSanitizer, /Token Plan usage limit reached/);
  const classifierStart = onceSanitizer.indexOf('function isA100TokenPlanUsageLimitError(raw)');
  const billingStart = onceSanitizer.indexOf('function isBillingErrorMessage(raw)', classifierStart);
  assert.ok(classifierStart >= 0 && billingStart > classifierStart, 'Token Plan classifier must precede billing classification');
  const classifier = new Function(`function normalizeLowercaseStringOrEmpty(raw) { return String(raw ?? '').toLowerCase(); }\n${onceSanitizer.slice(classifierStart, billingStart)}\nreturn {isA100TokenPlanUsageLimitError, formatA100TokenPlanUsageLimitMessage};`)();
  assert.equal(classifier.isA100TokenPlanUsageLimitError('Token Plan usage limit reached (2056)'), true);
  assert.equal(classifier.isA100TokenPlanUsageLimitError('Token Plan usage limit reached (2057)'), false);
  assert.equal(classifier.isA100TokenPlanUsageLimitError('server failure (2056)'), false);
  assert.match(classifier.formatA100TokenPlanUsageLimitMessage('Token Plan usage limit reached (2056)'), /Token Plan usage limit reached/);
  assert.match(classifier.formatA100TokenPlanUsageLimitMessage('已达到 Token Plan 用量上限 (2056)'), /已达到 Token Plan 用量上限/);
  assert.match(onceReply, /A100_TOKEN_PLAN_LIMIT_2056_EXTERNAL_REPLY/);
  assert.match(onceReply, /isA100TokenPlanUsageLimitError\(message\) \? formatA100TokenPlanUsageLimitMessage\(message\) : BILLING_ERROR_USER_MESSAGE/);
  execFileSync('bash', [script, packageRoot], {stdio: 'inherit'});
  assert.equal(fs.readFileSync(sanitizerPath, 'utf8'), onceSanitizer, 'classifier patch must be idempotent');
  assert.equal(fs.readFileSync(replyPath, 'utf8'), onceReply, 'reply patch must be idempotent');

  const unsupportedRoot = path.join(temp, 'unsupported');
  fs.mkdirSync(path.join(unsupportedRoot, 'dist'), {recursive: true});
  fs.writeFileSync(path.join(unsupportedRoot, 'package.json'), JSON.stringify({name: 'openclaw', version: '2027.1.0'}));
  assert.throws(() => execFileSync('bash', [script, unsupportedRoot], {stdio: 'pipe'}));
} finally {
  fs.rmSync(temp, {recursive: true, force: true});
}
