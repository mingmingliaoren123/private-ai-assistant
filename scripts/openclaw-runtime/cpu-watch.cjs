#!/usr/bin/env node
'use strict';

// A deliberately local-only CPU watcher. It reads /proc/stat and a small
// state file, and prints a fixed notification only when one is due. It never
// starts OpenClaw, invokes a model, sends a network request, or runs a shell
// command. This makes it safe to use as an OpenClaw command cron job.
const fs = require('node:fs');
const path = require('node:path');

const DEFAULTS = Object.freeze({
  thresholdPercent: 85,
  normalIntervalSeconds: 180,
  highIntervalSeconds: 60,
  alertIntervalsSeconds: [1800, 3600, 10800, 43200, 86400],
});

function finitePositive(value) {
  return Number.isFinite(value) && value > 0;
}

function positiveSeconds(value) {
  return finitePositive(value) ? Math.max(1, Math.floor(value)) : null;
}

function readConfig(configPath) {
  let raw;
  try { raw = JSON.parse(fs.readFileSync(configPath, 'utf8')); } catch { return { ...DEFAULTS }; }
  const out = { ...DEFAULTS };
  if (typeof raw?.stateFile === 'string' && raw.stateFile && !path.isAbsolute(raw.stateFile)) out.stateFile = raw.stateFile;
  if (raw?.enabled === false) out.enabled = false;
  if (Number.isFinite(raw?.thresholdPercent) && raw.thresholdPercent > 0 && raw.thresholdPercent < 100) out.thresholdPercent = raw.thresholdPercent;
  const normalInterval = positiveSeconds(raw?.normalIntervalSeconds);
  const highInterval = positiveSeconds(raw?.highIntervalSeconds);
  if (normalInterval !== null) out.normalIntervalSeconds = normalInterval;
  if (highInterval !== null) out.highIntervalSeconds = highInterval;
  if (Array.isArray(raw?.alertIntervalsSeconds) && raw.alertIntervalsSeconds.length && raw.alertIntervalsSeconds.every(value => positiveSeconds(value) !== null)) {
    out.alertIntervalsSeconds = raw.alertIntervalsSeconds.map(value => positiveSeconds(value));
  }
  return out;
}

function readCpuTotals(procStatPath = '/proc/stat') {
  const line = fs.readFileSync(procStatPath, 'utf8').split('\n').find(x => /^cpu\s/.test(x));
  if (!line) throw new Error('CPU statistics are unavailable');
  const values = line.trim().split(/\s+/).slice(1).map(Number);
  if (values.length < 4 || values.some(value => !Number.isFinite(value) || value < 0)) throw new Error('CPU statistics are invalid');
  const idle = values[3] + (values[4] || 0);
  const total = values.reduce((sum, value) => sum + value, 0);
  return { total, idle };
}

function cpuPercent(previous, current) {
  if (!previous || current.total <= previous.total) return null;
  const totalDelta = current.total - previous.total;
  const idleDelta = Math.max(0, current.idle - previous.idle);
  return Math.max(0, Math.min(100, (1 - idleDelta / totalDelta) * 100));
}

function defaultState() {
  return { schemaVersion: 1, mode: 'normal', nextSampleAt: 0, previousCpu: null,
    lastSampleAt: null, lastCpuPercent: null, alertStage: 0, nextAlertAt: null,
    lastAlertAt: null, lastRecoveryAt: null };
}

function normalizeState(value) {
  const base = defaultState();
  if (!value || typeof value !== 'object' || Array.isArray(value) || value.schemaVersion !== 1) return base;
  const state = { ...base, ...value };
  if (state.mode !== 'normal' && state.mode !== 'high') state.mode = 'normal';
  for (const key of ['nextSampleAt', 'alertStage']) {
    if (!Number.isFinite(state[key]) || state[key] < 0) state[key] = base[key];
  }
  if (!Number.isFinite(state.alertStage)) state.alertStage = 0;
  state.alertStage = Math.floor(Math.max(0, state.alertStage));
  if (state.nextAlertAt !== null && (!Number.isFinite(state.nextAlertAt) || state.nextAlertAt < 0)) state.nextAlertAt = null;
  return state;
}

function readState(statePath) {
  try {
    const value = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    return normalizeState(value);
  } catch { return defaultState(); }
}

function writeState(statePath, state) {
  fs.mkdirSync(path.dirname(statePath), { recursive: true, mode: 0o700 });
  const temp = `${statePath}.tmp-${process.pid}`;
  fs.writeFileSync(temp, `${JSON.stringify(state)}\n`, { mode: 0o600 });
  fs.renameSync(temp, statePath);
}

function lockPath(statePath) { return `${statePath}.lock`; }
function acquireLock(statePath) {
  try {
    const fd = fs.openSync(lockPath(statePath), 'wx', 0o600);
    return () => { try { fs.closeSync(fd); } catch {} try { fs.unlinkSync(lockPath(statePath)); } catch {} };
  } catch {
    // A hard-killed watcher must not disable monitoring forever. A lock older
    // than five minutes is stale because one invocation only reads /proc and
    // performs one atomic state write.
    try {
      const age = Date.now() - fs.statSync(lockPath(statePath)).mtimeMs;
      if (age > 5 * 60 * 1000) {
        fs.unlinkSync(lockPath(statePath));
        const fd = fs.openSync(lockPath(statePath), 'wx', 0o600);
        return () => { try { fs.closeSync(fd); } catch {} try { fs.unlinkSync(lockPath(statePath)); } catch {} };
      }
    } catch {}
    return null;
  }
}

function notification(language, high, recovered) {
  if (recovered) return language === 'zh'
    ? '✅ CPU 资源已恢复正常，监测已恢复为常规频率。'
    : '✅ CPU resources have returned to normal; monitoring is back to the normal interval.';
  if (!high) return '';
  return language === 'zh'
    ? '⚠️ CPU 使用率持续偏高，设备可能变慢。请减少并发任务并检查占用较高的进程。'
    : '⚠️ CPU usage is high and the device may slow down. Reduce concurrent tasks and check high-usage processes.';
}

function run({ now = Date.now(), configPath, statePath, procStatPath = '/proc/stat', language = 'zh' } = {}) {
  const config = readConfig(configPath);
  if (config.enabled === false) return { output: '', sampled: false, state: null };
  const state = readState(statePath);
  if (state.nextSampleAt > now) return { output: '', sampled: false, state };
  const current = readCpuTotals(procStatPath);
  const percent = cpuPercent(state.previousCpu, current);
  state.previousCpu = current;
  state.lastSampleAt = new Date(now).toISOString();
  state.nextSampleAt = now + (state.mode === 'high' ? config.highIntervalSeconds : config.normalIntervalSeconds) * 1000;
  if (percent === null) {
    state.lastCpuPercent = null;
    writeState(statePath, state);
    return { output: '', sampled: true, state };
  }
  const wasHigh = state.mode === 'high';
  const high = percent >= config.thresholdPercent;
  state.lastCpuPercent = Number(percent.toFixed(2));
  state.mode = high ? 'high' : 'normal';
  // The interval is determined by the result of this sample. A first high
  // sample therefore schedules the next sample in one minute; a normal sample
  // immediately restores the three-minute interval.
  state.nextSampleAt = now + (high ? config.highIntervalSeconds : config.normalIntervalSeconds) * 1000;
  let output = '';
  if (!high) {
    if (wasHigh) {
      output = notification(language, false, true);
      state.lastRecoveryAt = new Date(now).toISOString();
    }
    state.alertStage = 0;
    state.nextAlertAt = null;
  } else if (!wasHigh) {
    output = notification(language, true, false);
    state.alertStage = 0;
    state.lastAlertAt = new Date(now).toISOString();
    state.nextAlertAt = now + config.alertIntervalsSeconds[0] * 1000;
  } else if (state.nextAlertAt !== null && now >= state.nextAlertAt) {
    output = notification(language, true, false);
    state.lastAlertAt = new Date(now).toISOString();
    const index = Math.min(state.alertStage + 1, config.alertIntervalsSeconds.length - 1);
    state.alertStage = index;
    state.nextAlertAt = now + config.alertIntervalsSeconds[index] * 1000;
  }
  writeState(statePath, state);
  return { output, sampled: true, state };
}

function main() {
  const root = process.env.A100_RUNTIME_ROOT || (path.basename(__dirname) === 'openclaw-runtime'
    ? path.resolve(__dirname, '../..')
    : path.resolve(__dirname, '..'));
  const configPath = process.env.A100_CPU_WATCH_CONFIG || path.join(root, 'runtime/cpu-watch.json');
  const configured = readConfig(configPath);
  const requestedStatePath = process.env.A100_CPU_WATCH_STATE || path.resolve(root, configured.stateFile || 'data/cpu-watch/state.json');
  const rootResolved = path.resolve(root);
  const statePath = path.resolve(requestedStatePath);
  if (statePath !== rootResolved && !statePath.startsWith(`${rootResolved}${path.sep}`)) process.exit(0);
  // Create the private state directory before taking the single-instance lock;
  // a fresh deployment has no data directory yet.
  fs.mkdirSync(path.dirname(statePath), { recursive: true, mode: 0o700 });
  const release = acquireLock(statePath);
  if (!release) process.exit(0); // another minute tick owns the sample
  try {
    const result = run({ configPath, statePath, language: process.env.A100_LANG === 'en' ? 'en' : 'zh' });
    if (result.output) process.stdout.write(`${result.output}\n`);
  } catch {
    // A monitoring failure must not become an OpenClaw Cron failure or invoke
    // a model-level failover notification.
    process.exitCode = 0;
  } finally { release(); }
}

if (require.main === module) main();
module.exports = { DEFAULTS, readConfig, readCpuTotals, cpuPercent, defaultState, readState, writeState, run, notification };
