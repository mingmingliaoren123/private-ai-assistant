'use strict';

const fs = require('node:fs');
const path = require('node:path');

const subagentDefaults = Object.freeze({
  enabled: true, globalMaxConcurrent: 2, perAgentMaxChildren: 1, maxSpawnDepth: 1,
  runTimeoutSeconds: 1200, queueLimit: 3, queueTimeoutSeconds: 600,
  memoryPausePercent: 75, memoryRejectPercent: 85, minimumAvailableBytes: 314572800,
  diskWarningPercent: 85, notificationRetrySeconds: 30, notificationMaxAttempts: 3,
  notificationTimeoutSeconds: 2,
});

// Shared by bootstrap and live queue admission: invalid values never seed a
// different native limit from the one enforced by the queue.
function normalizeSubagentPolicy(raw) {
  const policy = { ...subagentDefaults }, invalidFields = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { policy, invalidFields: ['policy'] };
  for (const [key, fallback] of Object.entries(subagentDefaults)) {
    if (!Object.hasOwn(raw, key)) continue;
    const value = raw[key];
    const valid = typeof fallback === 'boolean' ? typeof value === 'boolean'
      : Number.isSafeInteger(value) && value >= (['queueLimit', 'maxSpawnDepth'].includes(key) ? 0 : 1)
        && (!key.endsWith('Percent') || value <= 100)
        && (!key.endsWith('Seconds') || value <= 2147483);
    if (valid) policy[key] = value;
    else invalidFields.push(key);
  }
  if (policy.memoryPausePercent >= policy.memoryRejectPercent) {
    policy.memoryPausePercent = subagentDefaults.memoryPausePercent;
    policy.memoryRejectPercent = subagentDefaults.memoryRejectPercent;
    invalidFields.push('memoryPausePercent/memoryRejectPercent');
  }
  return { policy, invalidFields };
}

// The packaged location is openclaw/scripts/, beside the bootstrap script.
// Cache a small local policy once per process; tool calls never fork a CLI.
function createArmExecutionPolicy({
  arch = process.arch,
  policyPath = process.env.A100_EXECUTION_POLICY_PATH || path.resolve(__dirname, '../../runtime/arm-execution-policy.json'),
} = {}) {
  let loaded = false;
  let policy;
  function readPolicy() {
    if (arch !== 'arm64') return undefined;
    if (!loaded) {
      loaded = true;
      try {
        const value = JSON.parse(fs.readFileSync(policyPath, 'utf8'));
        if (value?.formatVersion === 1 && value.enabled === true) policy = value;
      } catch {
        // A missing policy must not prevent Gateway initialization or replies.
      }
    }
    return policy;
  }

  function buildPromptLines() {
    const value = readPolicy();
    if (!value?.promptEnabled) return [];
    // ARM loop detection and resource admission are enforced in code. Keep a
    // short reminder only; the full eight-line guidance needlessly repeats on
    // every model request and increases context-token use.
    return [
      '## ARM execution efficiency',
      '- Reuse available results and first-class tools; combine bounded reads and keep mutations separate.',
      '- Reuse one background process and wait with process polling; do not restart healthy work or spawn unnecessary replacements.',
      ''
    ];
  }

  function applyLoopDetection(config) {
    const value = readPolicy()?.loopDetection;
    if (!value || typeof value.enabled !== 'boolean') return;
    const fields = ['historySize', 'warningThreshold', 'criticalThreshold', 'unknownToolThreshold', 'globalCircuitBreakerThreshold'];
    if (fields.some(field => !Number.isSafeInteger(value[field]) || value[field] <= 0)) return;
    if (!(value.warningThreshold < value.criticalThreshold && value.criticalThreshold < value.globalCircuitBreakerThreshold)) return;
    const detectors = value.detectors;
    if (!detectors || ['genericRepeat', 'knownPollNoProgress', 'pingPong'].some(field => typeof detectors[field] !== 'boolean')) return;
    config.tools ??= {};
    // Respect operator/per-agent choices. Only seed absent global settings;
    // OpenClaw continues to resolve per-agent overrides using its native code.
    if (config.tools.loopDetection != null) return;
    config.tools.loopDetection = {
      enabled: value.enabled,
      ...Object.fromEntries(fields.map(field => [field, value[field]])),
      detectors: {
        genericRepeat: detectors.genericRepeat,
        knownPollNoProgress: detectors.knownPollNoProgress,
        pingPong: detectors.pingPong,
      },
    };
  }

  function isActiveProcessWait(toolName, params, result) {
    if (readPolicy()?.preserveActiveProcessWaits !== true) return false;
    return toolName === 'process' && params?.action === 'poll'
      && typeof params.sessionId === 'string' && params.sessionId.trim().length > 0
      && Number.isFinite(params.timeout) && params.timeout >= 1000
      && result?.isError !== true && result?.details?.status === 'running';
  }

  return { buildPromptLines, applyLoopDetection, isActiveProcessWait };
}

module.exports = { ...createArmExecutionPolicy(), createArmExecutionPolicy, normalizeSubagentPolicy, subagentDefaults };
