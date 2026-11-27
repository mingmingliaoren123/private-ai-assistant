import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { run } from './openclaw-runtime/cpu-watch.cjs';
import { readConfig } from './openclaw-runtime/cpu-watch.cjs';

function fixture(root, sequence) {
  const file = path.join(root, 'proc-stat');
  let index = 0;
  const write = () => fs.writeFileSync(file, `cpu ${sequence[Math.min(index++, sequence.length - 1)].join(' ')}\n`);
  write();
  return { file, next: write };
}
function setup(sequence) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'a100-cpu-watch-'));
  const proc = fixture(root, sequence);
  const configPath = path.join(root, 'config.json');
  const statePath = path.join(root, 'state.json');
  fs.writeFileSync(configPath, JSON.stringify({ formatVersion: 1, enabled: true, thresholdPercent: 85, normalIntervalSeconds: 180, highIntervalSeconds: 60, alertIntervalsSeconds: [1800, 3600, 10800, 43200, 86400] }));
  return { root, proc, configPath, statePath };
}

test('normal sampling is three minutes and does not emit a notice', () => {
  const s = setup([[100, 0, 0, 100], [200, 0, 0, 200]]);
  let r = run({ now: 0, configPath: s.configPath, statePath: s.statePath, procStatPath: s.proc.file });
  assert.equal(r.output, '');
  assert.equal(r.state.nextSampleAt, 180000);
  s.proc.next();
  r = run({ now: 180000, configPath: s.configPath, statePath: s.statePath, procStatPath: s.proc.file });
  assert.equal(r.output, '');
  assert.equal(r.state.mode, 'normal');
  assert.equal(r.state.nextSampleAt, 360000);
});

test('ticks before the next sample are no-ops', () => {
  const s = setup([[100, 0, 0, 100]]);
  const first = run({ now: 0, configPath: s.configPath, statePath: s.statePath, procStatPath: s.proc.file });
  assert.equal(first.sampled, true);
  const second = run({ now: 60000, configPath: s.configPath, statePath: s.statePath, procStatPath: s.proc.file });
  assert.equal(second.sampled, false);
  assert.equal(second.state.nextSampleAt, 180000);
});

test('invalid interval values cannot create a busy loop', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'a100-cpu-watch-config-'));
  const file = path.join(root, 'config.json');
  fs.writeFileSync(file, JSON.stringify({ normalIntervalSeconds: 0.1, highIntervalSeconds: -4, alertIntervalsSeconds: [0.2, 0] }));
  const config = readConfig(file);
  assert.ok(config.normalIntervalSeconds >= 1);
  assert.ok(config.highIntervalSeconds >= 1);
  assert.ok(config.alertIntervalsSeconds.every(value => value >= 1));
});

test('watcher has no model, network, or child-process dependency', () => {
  const source = fs.readFileSync(new URL('./openclaw-runtime/cpu-watch.cjs', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /(?:require\(['"](?:node:)?child_process|https?:|fetch\s*\(|spawn\s*\(|exec\s*\()/i);
});

test('first high sample switches to one minute and recovery restores three minutes', () => {
  // First interval: 95% busy. Second interval: 10% busy.
  const s = setup([[100, 0, 0, 100], [200, 0, 0, 105], [300, 0, 0, 285]]);
  run({ now: 0, configPath: s.configPath, statePath: s.statePath, procStatPath: s.proc.file });
  s.proc.next();
  let r = run({ now: 180000, configPath: s.configPath, statePath: s.statePath, procStatPath: s.proc.file });
  assert.match(r.output, /CPU/);
  assert.equal(r.state.mode, 'high');
  assert.equal(r.state.nextSampleAt, 240000);
  s.proc.next();
  r = run({ now: 240000, configPath: s.configPath, statePath: s.statePath, procStatPath: s.proc.file });
  assert.match(r.output, /CPU/);
  assert.equal(r.state.mode, 'normal');
  assert.equal(r.state.nextSampleAt, 420000);
  assert.equal(r.state.nextAlertAt, null);
});

test('high alert cadence is 30m, 1h, 3h, 12h, then 24h', () => {
  const s = setup([[100, 0, 0, 100], [200, 0, 0, 105], [300, 0, 0, 110], [400, 0, 0, 115], [500, 0, 0, 120], [600, 0, 0, 125], [700, 0, 0, 130]]);
  run({ now: 0, configPath: s.configPath, statePath: s.statePath, procStatPath: s.proc.file });
  s.proc.next();
  let r = run({ now: 180000, configPath: s.configPath, statePath: s.statePath, procStatPath: s.proc.file });
  assert.match(r.output, /CPU/);
  const times = [1980000, 5580000, 16380000, 59580000, 145980000];
  for (const now of times) {
    s.proc.next();
    r = run({ now, configPath: s.configPath, statePath: s.statePath, procStatPath: s.proc.file });
    assert.match(r.output, /CPU/);
  }
  assert.equal(r.state.alertStage, 4);
  assert.equal(r.state.nextAlertAt, 232380000); // the final stage repeats every 24 hours
});

test('invalid or missing CPU data is a controlled local error', () => {
  const s = setup([[100, 0, 0, 100]]);
  assert.throws(() => run({ now: 0, configPath: s.configPath, statePath: s.statePath, procStatPath: path.join(s.root, 'missing') }), /ENOENT/);
});
