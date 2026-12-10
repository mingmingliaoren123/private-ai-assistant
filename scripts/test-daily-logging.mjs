#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'a100-log-test-'));
const live = new Set();
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(predicate, label) {
  const deadline = Date.now() + 5000;
  while (!predicate()) {
    assert.ok(Date.now() < deadline, `timeout: ${label}`);
    await delay(20);
  }
}
function content(file) {
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
}
function put(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}
function extract(source, name) {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `missing ${name}`);
  return source.slice(start, source.indexOf('\n}', start) + 2);
}
function alive(pid) {
  try {
    const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
    return stat.slice(stat.lastIndexOf(')') + 2).charAt(0) !== 'Z';
  } catch { return false; }
}

try {
  const root = path.join(work, 'runtime');
  fs.mkdirSync(path.join(root, 'bin'), { recursive: true });
  fs.mkdirSync(path.join(root, 'scripts'));
  for (const name of ['logging.sh', 'run-with-logs.sh']) {
    fs.copyFileSync(path.join(repo, 'scripts', name), path.join(root, 'scripts', name));
    fs.chmodSync(path.join(root, 'scripts', name), 0o755);
  }
  const go = path.join(repo, '.tools/go/bin/go');
  execFileSync(go, ['build', '-o', path.join(root, 'bin/a100-log'), './cmd/a100-log'], { cwd: path.join(repo, 'a100-web'), env: { ...process.env, CGO_ENABLED: '0' } });
  const wrapper = path.join(root, 'scripts/run-with-logs.sh');
  const log = path.join(root, 'logs/a100-web.log');
  const first = spawn(wrapper, ['a100-web', 'bash', '-c', 'printf "first\\n"; exit 17'], { stdio: 'ignore' });
  const result = await new Promise(resolve => first.once('exit', (code, signal) => resolve({ code, signal })));
  assert.deepEqual(result, { code: 17, signal: null }, 'wrapper must preserve exit status');
  await until(() => content(log).includes('first\n'), 'EOF drains final output');
  assert.match(content(log), /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} \[INFO\] first$/m, 'managed output must include a second-precision timestamp and level');
  assert.ok(fs.readdirSync(path.join(root, 'logs/a100-web')).some(name => /^a100-web-\d{4}-\d{2}-\d{2}\.log$/.test(name)), 'service log must be stored in its own directory');

  const pidFile = path.join(root, 'app.pid');
  const child = spawn(wrapper, ['a100-web', 'bash', '-c', 'trap \'printf "shutdown-tail\\n"; exit 0\' TERM; printf "%s" "$$" > "$1"; printf "ready\\n"; while :; do sleep 0.05; done', 'app', pidFile], { detached: true, stdio: 'ignore' });
  live.add(child.pid);
  const exited = new Promise(resolve => child.once('exit', (code, signal) => resolve({ code, signal })));
  await until(() => content(log).includes('ready\n') && fs.existsSync(pidFile), 'application ready');
  assert.equal(Number(content(pidFile)), child.pid, 'exec must preserve main PID');
  const children = execFileSync('ps', ['-o', 'pid=,args=', '--ppid', String(child.pid)], { encoding: 'utf8' });
  const sinkLine = children.split('\n').find(line => line.includes(`${root}/bin/a100-log stream`));
  assert.ok(sinkLine, 'logging helper must remain a child of the application: ' + children);
  const sinkPid = Number(sinkLine.trim().split(/\s+/)[0]);
  process.kill(-child.pid, 'SIGTERM');
  assert.deepEqual(await exited, { code: 0, signal: null }, 'application handles TERM normally');
  await until(() => content(log).includes('shutdown-tail\n') && !alive(sinkPid), 'TERM preserves tail and releases logger');
  live.delete(child.pid);

  // A malformed/unwritable dated destination must not block business logic.
  const failedRoot = path.join(work, 'failed-runtime');
  fs.cpSync(path.join(root, 'bin'), path.join(failedRoot, 'bin'), { recursive: true });
  fs.cpSync(path.join(root, 'scripts'), path.join(failedRoot, 'scripts'), { recursive: true });
  put(path.join(failedRoot, 'logs'), 'not a directory');
  const failed = spawn(path.join(failedRoot, 'scripts/run-with-logs.sh'), ['a100-web', 'bash', '-c', 'printf "business still ran\\n"; exit 23'], { stdio: ['ignore', 'ignore', 'pipe'] });
  let fallback = '';
  const drained = new Promise(resolve => failed.once('close', code => resolve(code)));
  failed.stderr.on('data', data => { fallback += data; });
  assert.equal(await drained, 23);
  assert.ok(fallback.includes('business still ran'), 'failed logging must drain application output');

  // Verify the release helper is a static executable for each target.
  for (const [arch, machine] of [['amd64', 62], ['arm64', 183]]) {
    const binary = path.join(work, `a100-log-${arch}`);
    execFileSync(go, ['build', '-trimpath', '-ldflags=-s -w', '-o', binary, './cmd/a100-log'], { cwd: path.join(repo, 'a100-web'), env: { ...process.env, CGO_ENABLED: '0', GOOS: 'linux', GOARCH: arch } });
    assert.equal(fs.readFileSync(binary).readUInt16LE(18), machine, `${arch}: wrong ELF architecture`);
  }

  // Actual initialization preserves logging levels/redaction and existing
  // models/channels while selecting the managed rolling filename.
  const state = path.join(root, 'data/openclaw-state');
  fs.mkdirSync(path.join(state, 'extensions'), { recursive: true });
  const config = path.join(state, 'openclaw.json');
  const existing = { logging: { level: 'warn', consoleLevel: 'error', redactSensitive: 'tools', file: '/tmp/old.log' }, models: { mode: 'merge', providers: {} }, channels: { telegram: { enabled: false } } };
  put(config, JSON.stringify(existing));
  const mockCLI = path.join(root, 'openclaw/bin/openclaw');
  put(mockCLI, '#!/bin/sh\nexit 0\n');
  fs.chmodSync(mockCLI, 0o755);
  const initEnv = { ...process.env, OPENCLAW_REPO: path.join(root, 'openclaw'), OPENCLAW_STATE_DIR: state, OPENCLAW_CONFIG_PATH: config, OPENCLAW_PROFILE: 'a100' };
  execFileSync('bash', [path.join(repo, 'scripts/openclaw-runtime/bootstrap-state.sh')], { env: initEnv });
  const initialized = JSON.parse(content(config));
  assert.match(initialized.logging.file, new RegExp('^' + path.join(root, 'logs/openclaw/openclaw-') + '\\d{4}-\\d{2}-\\d{2}\\.log$'));
  for (const key of ['level', 'consoleLevel', 'redactSensitive']) assert.equal(initialized.logging[key], existing.logging[key]);
  assert.deepEqual(initialized.models, existing.models);
  assert.equal(initialized.channels.telegram.enabled, false);
	assert.equal(initialized.session.dmScope, 'per-account-channel-peer');
  // Direct Node channel bridges inherit the same retention scope from web.
  const launcher = content(path.join(repo, 'scripts/deploy-local-release.sh'));
  assert.ok(launcher.includes('export A100_OPENCLAW_LOG_DIR="$LOG_DIR/openclaw"'));
  put(path.join(root, 'scripts/sta100.sh'), '#!/bin/sh\nexit 0\n');
  fs.chmodSync(path.join(root, 'scripts/sta100.sh'), 0o755);
  const variables = { ROOT: root, service_user: os.userInfo().username, service_group: execFileSync('id', ['-gn'], { encoding: 'utf8' }).trim(), NODE_COMPILE_CACHE: path.join(root, 'data/cache') };
  const expand = template => template.replace(/\$\{OPENCLAW_GATEWAY_PORT\}/g, '18789').replace(/\$\{STA100_ADDR##\*:\}/g, '18080').replace(/\$(ROOT|service_user|service_group|NODE_COMPILE_CACHE)\b/g, (_, key) => variables[key]);
  const units = [
    ['a100-openclaw-gateway.service', /cat > "\$tmp_gateway" <<SERVICE\n([\s\S]*?)\nSERVICE/],
    ['a100-log-cleanup.service', /cat > "\$tmp_log_service" <<SERVICE\n([\s\S]*?)\nSERVICE/],
    ['a100-log-cleanup.timer', /cat > "\$tmp_log_timer" <<'TIMER'\n([\s\S]*?)\nTIMER/],
  ].map(([name, pattern]) => {
    const match = launcher.match(pattern);
    assert.ok(match, `missing unit ${name}`);
    const unit = path.join(work, name);
    put(unit, expand(match[1]) + '\n');
    return unit;
  });
  execFileSync('systemd-analyze', ['verify', ...units], { stdio: 'pipe' });
  assert.match(content(units[2]), /^Unit=a100-log-cleanup\.service$/m, 'timer must target the renamed service');
  assert.match(launcher, /^SERVICE_NAME="a100-web\.service"$/m);
  assert.match(launcher, /systemctl enable --now a100-log-cleanup\.timer/);
  assert.match(launcher, /systemctl disable --now "\$SERVICE_NAME"/, 'Web remains on-demand');
  assert.doesNotMatch(launcher, /systemctl enable(?: --now)? (?:a100-web\.service|"\$SERVICE_NAME")/, 'must not enable Web at boot');
  assert.match(launcher, /scripts\/sta100\.sh/, 'upgrade launcher path must remain stable');
  for (const name of ['sta100-web.service', 'sta100-log-cleanup.service', 'sta100-log-cleanup.timer']) {
    assert.ok(!launcher.includes(name), `obsolete A100 unit reference: ${name}`);
  }

  const packageSource = content(path.join(repo, 'scripts/package-deb.sh'));
  const postinst = packageSource.match(/cat > "\$STAGE\/DEBIAN\/postinst" <<'EOF'\n([\s\S]*?)\nEOF/);
  assert.ok(postinst, 'Deb postinst is missing');
  execFileSync('sh', ['-n'], { input: postinst[1] });
  assert.match(postinst[1], /\*'"status":"ok"'\*'"service":"a100-web"'\*\)/,
    'Deb restart acceptance must use the existing health contract');
  assert.doesNotMatch(postinst[1], /expected_version=.*dpkg-query/,
    'Deb restart acceptance must not require a health version field that the API does not expose');
  const postrm = packageSource.match(/cat > "\$STAGE\/DEBIAN\/postrm" <<'EOF'\n([\s\S]*?)\nEOF/);
  assert.ok(postrm);
  execFileSync('sh', ['-n'], { input: postrm[1] });
  assert.match(postrm[1], /remove\|purge\)/, 'uninstall only, not upgrade');
  assert.match(postrm[1], /disable --now a100-log-cleanup\.timer/);
  assert.match(postrm[1], /rm -f \/etc\/systemd\/system\/a100-log-cleanup\.service \/etc\/systemd\/system\/a100-log-cleanup\.timer/);
  assert.ok(!postrm[1].includes('sta100-log-cleanup'));

  // Exercise the actual cached OpenClaw logger for both target architectures,
  // without patching a cache or any deployed runtime.
  for (const arch of ['amd64', 'arm64']) {
    const packageRoot = path.join(work, arch);
    const cached = path.join(repo, `.deps/openclaw/package-linux-${arch}/dist`);
    const logger = fs.readdirSync(cached).find(name => /^logger-.*\.js$/.test(name) && content(path.join(cached, name)).includes('function pruneOldRollingLogs(dir)'));
    assert.ok(logger, `${arch}: native logger unavailable`);
    const original = content(path.join(cached, logger));
    const originalCopy = path.join(work, `${arch}-original.js`);
    put(originalCopy, original);
    fs.mkdirSync(path.join(packageRoot, 'dist'), { recursive: true });
    const target = path.join(packageRoot, 'dist', logger);
    fs.linkSync(originalCopy, target);
    execFileSync('bash', [path.join(repo, 'scripts/patch-openclaw-log-retention.sh'), packageRoot]);
    const patched = content(target);
    assert.match(patched, /A100_MANAGED_LOG_FILE_CAP/);
    assert.equal(content(originalCopy), original, 'hard-linked original must not be modified');
    execFileSync('bash', [path.join(repo, 'scripts/patch-openclaw-log-retention.sh'), packageRoot]);
    assert.equal(content(target), patched, 'patch must be idempotent');
    execFileSync(process.execPath, ['--check', target]);
    const managed = path.join(packageRoot, 'logs/openclaw');
    const other = path.join(packageRoot, 'other');
    fs.mkdirSync(managed, { recursive: true });
    fs.mkdirSync(other);
    const fixed = new Date('2026-10-10T12:00:00');
    class Clock extends Date {
      constructor(...args) { super(...(args.length ? args : [fixed.getTime()])); }
      static now() { return fixed.getTime(); }
    }
    const context = vm.createContext({ fs, path, Date: Clock, process: { env: { A100_OPENCLAW_LOG_DIR: managed } }, LOG_PREFIX: 'openclaw', LOG_SUFFIX: '.log', MAX_LOG_AGE_MS: 1440 * 60 * 1000 });
    vm.runInContext(extract(patched, 'formatLocalDate') + '\n' + extract(patched, 'pruneOldRollingLogs'), context);
    const keep = ['openclaw-2026-09-11.log', 'openclaw-2026-10-10.log', 'openclaw-2026-10-11.log', 'openclaw-2026-02-30.log', 'private-2026-01-01.log'];
    const remove = ['openclaw-2026-09-10.log', 'openclaw-2026-09-10.3.log'];
    for (const name of [...keep, ...remove]) put(path.join(managed, name), 'log');
    const ancient = new Date('2000-01-01T00:00:00');
    fs.utimesSync(path.join(managed, keep[0]), ancient, ancient);
    const protectedFile = path.join(packageRoot, 'protected');
    put(protectedFile, 'protected');
    const link = path.join(managed, 'openclaw-2026-01-01.log');
    fs.symlinkSync(protectedFile, link);
    context.pruneOldRollingLogs(managed);
    for (const name of keep) assert.ok(fs.existsSync(path.join(managed, name)), `must retain ${name}`);
    for (const name of remove) assert.ok(!fs.existsSync(path.join(managed, name)), `must expire ${name}`);
    assert.ok(fs.lstatSync(link).isSymbolicLink());
    assert.equal(content(protectedFile), 'protected');
    // Non-A100 directory keeps upstream behavior.
    const external = path.join(other, 'openclaw-2026-10-09.log');
    put(external, 'external');
    fs.utimesSync(external, ancient, ancient);
    context.pruneOldRollingLogs(other);
    assert.ok(!fs.existsSync(external), 'unmanaged logger behavior changed');
    // Exercise the pinned transport with its actual managed-cap expression.
    for (const [destination,limit,expected] of [[managed,100*1024*1024,true],[managed,1024*1024,true],[other,100*1024*1024,false]]) {
      let transport,rotations=0;
      const invoke=vm.runInNewContext(extract(patched,'buildLogger')+'\nbuildLogger',{
        Logger:class{attachTransport(fn){transport=fn;}},loggingState:{},isRollingPath:()=>false,
        resolveActiveLogFile:file=>file,fs,path,process:{env:{A100_OPENCLAW_LOG_DIR:managed},stderr:{write(){}}},Buffer,
        getCurrentLogFileBytes:()=>16*1024*1024,rotateLogFile:()=>{rotations++;return true;},appendLogLine:()=>true,
        levelToMinLevel:()=>3,formatTimestamp:()=>'',buildTraceFileLogFields:()=>({}),buildStructuredFileLogFields:()=>({}),
        withResolvedLogMetaHostname:()=>'',redactLogRecordForTransport:x=>x,redactSensitiveText:x=>x,attachDiagnosticEventTransport(){}
      });
      invoke({file:path.join(destination,'openclaw-2026-10-10.log'),level:'info',maxFileBytes:limit});
      transport({date:fixed});assert.equal(rotations,Number(expected),`${arch}: managed cap or custom smaller limit changed`);
    }
  }
  console.log('test-daily-logging: PASS (PID, exit status, TERM drain, failure fallback, native amd64/arm64 retention)');
} finally {
  for (const pid of live) {
    try { process.kill(-pid, 'SIGKILL'); } catch {}
  }
  fs.rmSync(work, { recursive: true, force: true });
}
