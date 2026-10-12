#!/usr/bin/env node
// Standalone, read-only collector. Requires the same Node.js >=22.19 as A100.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const sensitiveKey = /secret|token|password|passwd|api.?key|authorization|cookie|credential|private.?key|bot.?id/i;
const selectedEnvironment = ['OPENCLAW_STATE_DIR', 'OPENCLAW_CONFIG_PATH', 'OPENCLAW_HOME', 'OPENCLAW_PROFILE', 'OPENCLAW_GATEWAY_PORT', 'TMPDIR', 'TMP', 'TEMP'];
const statusKeys = ['accountId', 'id', 'enabled', 'configured', 'running', 'connected', 'authenticated', 'lastStartAt', 'lastStopAt', 'lastInboundAt', 'lastOutboundAt', 'lastError', 'restartPending', 'reconnectAttempts', 'lifecycle', 'statusState', 'state'];
const hash = value => crypto.createHash('sha256').update(String(value)).digest('hex');
const read = file => { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } };
const json = file => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
const pick = (object, keys) => Object.fromEntries(keys.filter(key => object?.[key] !== undefined).map(key => [key, object[key]]));

export function createRedactor() {
  const values = new Set();
  function learn(value, key = '') {
    if (sensitiveKey.test(key) && typeof value === 'string' && value) values.add(value);
    if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) learn(v, k);
  }
  function text(value) {
    let result = String(value);
    for (const secret of [...values].sort((a, b) => b.length - a.length)) result = result.split(secret).join('[REDACTED]');
    result = result.replace(/\b(?:sk-[\w-]{8,}|aib[\w-]{12,})\b/g, '[REDACTED]');
    result = result.replace(/(Bearer\s+)[^\s"',}]+/gi, '$1[REDACTED]');
    result = result.replace(/((?:["']?(?:[\w-]*(?:secret|token|password|passwd|api[_-]?key|authorization|cookie|botId)[\w-]*)["']?)\s*[:=]\s*)(?:"[^"\n]*"|'[^'\n]*'|[^\s,;}]+)/gi, '$1[REDACTED]');
    result = result.replace(/(https?:\/\/)[^\s/@]+:[^\s/@]+@/gi, '$1[REDACTED]@');
    result = result.replace(/\b[^\s@]+@[^\s@]+\.[a-z]{2,}\b/gi, '[EMAIL REDACTED]');
    return result;
  }
  function clean(value, key = '') {
    if (sensitiveKey.test(key) && typeof value !== 'boolean' && value !== null) return '[REDACTED]';
    if (typeof value === 'string') return text(value);
    if (Array.isArray(value)) return value.map(item => clean(item));
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, clean(v, k)]));
    return value;
  }
  return { learn, text, clean };
}

function processInfo(pid) {
  const stat = read(`/proc/${pid}/stat`);
  const fields = stat.slice(stat.lastIndexOf(')') + 2).trim().split(/\s+/);
  const argv = read(`/proc/${pid}/cmdline`).split('\0').filter(Boolean);
  const env = Object.fromEntries(read(`/proc/${pid}/environ`).split('\0').filter(Boolean).map(entry => {
    const pos = entry.indexOf('='); return [entry.slice(0, pos), entry.slice(pos + 1)];
  }));
  let uid;
  try { uid = fs.statSync(`/proc/${pid}`).uid; } catch {}
  return { pid: Number(pid), ppid: Number(fields[1]), startTime: fields[19] || '', uid, argv, env };
}

function processes() {
  let entries = [];
  try { entries = fs.readdirSync('/proc'); } catch { return []; }
  return entries.filter(entry => /^\d+$/.test(entry)).map(pid => {
    const cmdline = read(`/proc/${pid}/cmdline`);
    return /openclaw\.mjs|openclaw-gateway|sta100-web/.test(cmdline) ? processInfo(pid) : null;
  }).filter(Boolean);
}

// Retain the previous rules for comparison with an older installed binary.
export function legacyA100Identity(stateDir, probe = processInfo) {
  const tmp = path.join(stateDir, 'tmp');
  let dirs = [];
  try { dirs = fs.readdirSync(tmp).filter(name => name.startsWith('openclaw-')).sort(); } catch {}
  for (const dir of dirs) {
    const lock = json(path.join(tmp, dir, 'gateway.state.lock'));
    if (!lock || !(lock.pid > 0) || !(lock.port > 0) || !probe(lock.pid).startTime) continue;
    return { identity: lock.ownerId || `${lock.pid}:${lock.createdAt || ''}`, source: 'gateway.state.lock' };
  }
  const pidFile = path.join(path.dirname(path.dirname(stateDir)), '.run', 'openclaw-gateway.pid');
  const pid = Number(read(pidFile).trim());
  if (pid > 0) {
    const children = read(`/proc/${pid}/task/${pid}/children`).trim().split(/\s+/);
    for (const child of children) {
      const info = probe(child);
      if (info.startTime && info.argv.join(' ').includes('openclaw.mjs')) return { identity: `${child}:${info.startTime}`, source: 'portable supervisor PID' };
    }
  }
  return { identity: '', source: 'not identified by current A100 rules', pidFile, pidFileExists: fs.existsSync(pidFile) };
}

export function currentA100Identity(stateDir, probe = processInfo, options = {}) {
  const configPath = path.resolve(options.configPath || path.join(stateDir, 'openclaw.json'));
  const uid = options.uid ?? process.getuid();
  const bases = options.tmpDirs || [os.tmpdir(), '/tmp', path.join(stateDir, 'tmp')];
  for (const base of new Set(bases)) {
    const file = path.join(base, `openclaw-${uid}`, `gateway.${hash(configPath).slice(0, 8)}.lock`);
    const lock = json(file);
    if (!lock || !(lock.pid > 0) || lock.configPath !== configPath) continue;
    const info = probe(lock.pid);
    if (info.startTime && String(lock.startTime) === info.startTime) {
      return { identity: `${lock.pid}:${info.startTime}`, source: 'native OpenClaw lock', file };
    }
  }
  return legacyA100Identity(stateDir, probe);
}

export function configSummary(config) {
  const wecom = config?.channels?.wecom;
  function account(value) {
    return {
      enabled: value?.enabled ?? 'unset', connectionMode: value?.connectionMode ?? 'websocket (default)',
      botIdPresent: Boolean(value?.botId?.trim()), secretPresent: Boolean(value?.secret?.trim()),
      botFingerprint: value?.botId ? hash(value.botId.trim()).slice(0, 12) : '',
    };
  }
  return {
    readable: Boolean(config), wecomExists: Boolean(wecom), wecomEmpty: Boolean(wecom && Object.keys(wecom).length === 0),
    defaultAccount: account(wecom), accounts: Object.fromEntries(Object.entries(wecom?.accounts || {}).map(([id, value]) => [id, account(value)])),
    plugin: pick(config?.plugins?.entries?.['wecom-openclaw-plugin'], ['enabled']),
    wecomBindings: (config?.bindings || []).filter(value => value?.match?.channel === 'wecom').map(value => ({ agentId: value.agentId, match: pick(value.match, ['channel', 'accountId']) })),
    bindingCount: (config?.bindings || []).length,
  };
}

export function diagnosticLogLines(raw, redact) {
  return raw.split('\n').filter(line => /wecom|企业微信|config\.patch|gateway.*(?:restart|starting|ready|lock|error)|config change requires|context deadline|timeout|超时|恢复保存前|unknown channel|invalid channels\.start/i.test(line))
    .filter(line => !/payload\s*[:=]|"(?:content|text|body|messages)"\s*:|inbound.*(?:text|body)|received.*message\s*[:=]/i.test(line))
    .map(line => redact.text(line).slice(0, 1800)).slice(-250);
}

function tail(file, limit = 128 * 1024) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const size = fs.fstatSync(fd).size;
    const start = Math.max(0, size - limit);
    const buffer = Buffer.alloc(Math.min(size, limit));
    fs.readSync(fd, buffer, 0, buffer.length, start);
    const value = buffer.toString('utf8');
    return start ? value.slice(value.indexOf('\n') + 1) : value;
  } catch { return ''; } finally { if (fd !== undefined) fs.closeSync(fd); }
}

function command(program, args, timeout = 5000) {
  const result = spawnSync(program, args, { encoding: 'utf8', timeout, maxBuffer: 512 * 1024, env: { ...process.env, LC_ALL: 'C' } });
  return { exitCode: result.status, error: result.error?.code, output: `${result.stdout || ''}${result.stderr || ''}`.trim() };
}

function nativeLocks(stateDir, configPath, procs) {
  const bases = new Set([os.tmpdir(), '/tmp', path.join(stateDir, 'tmp')]);
  for (const proc of procs) if (proc.env.TMPDIR) bases.add(proc.env.TMPDIR);
  const found = [];
  for (const base of bases) {
    let dirs = [];
    try { dirs = fs.readdirSync(base).filter(name => /^openclaw(?:-\d+)?$/.test(name)); } catch {}
    for (const dir of dirs.slice(0, 12)) {
      const folder = path.join(base, dir);
      let files = [];
      try { files = fs.readdirSync(folder).filter(name => /^gateway.*\.lock$/.test(name)); } catch {}
      for (const name of files.slice(0, 12)) {
        const file = path.join(folder, name);
        const lock = json(file);
        const info = processInfo(lock?.pid || 0);
        found.push({ file, readable: Boolean(lock), ...pick(lock, ['pid', 'createdAt', 'configPath', 'startTime', 'port']),
          matchesConfigPath: lock?.configPath === configPath, pidAlive: Boolean(info.startTime),
          processStartMatches: lock?.startTime !== undefined ? String(lock.startTime) === info.startTime : null });
      }
    }
  }
  return found;
}

// Only the native read-only channels.status RPC; no probes, starts or MCP.
export function gatewayStatus(config, timeoutMs = 5000) {
  return new Promise(resolve => {
    if (typeof WebSocket !== 'function') { resolve({ error: 'Node.js built-in WebSocket unavailable; use Node.js >=22.19' }); return; }
    const port = Number(config?.gateway?.port || 18789);
    if (!Number.isInteger(port) || port < 1 || port > 65535) { resolve({ error: 'invalid Gateway port' }); return; }
    const started = Date.now();
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    let settled = false;
    const finish = result => {
      if (settled) return;
      settled = true; clearTimeout(timer);
      ws.close(); resolve({ ...result, elapsedMs: Date.now() - started });
    };
    const timer = setTimeout(() => finish({ error: 'RPC deadline exceeded (5s diagnostic limit)' }), timeoutMs);
    ws.addEventListener('error', () => finish({ error: 'Gateway WebSocket connection error' }));
    ws.addEventListener('close', event => finish({ error: `Gateway WebSocket closed (${event.code})` }));
    ws.addEventListener('message', event => {
      let frame;
      try { frame = JSON.parse(String(event.data)); } catch { finish({ error: 'invalid RPC JSON frame' }); return; }
      if (frame.type === 'event' && frame.event === 'connect.challenge') {
        ws.send(JSON.stringify({ type: 'req', id: 'diagnostic-connect', method: 'connect', params: {
          minProtocol: 4, maxProtocol: 4, client: { id: 'gateway-client', displayName: 'A100 read-only WeCom diagnostic', version: '1.0.0', platform: 'linux', mode: 'backend' },
          role: 'operator', scopes: ['operator.admin'], caps: [], commands: [],
          ...(config?.gateway?.auth?.mode?.toLowerCase() === 'token' && config.gateway.auth.token?.trim() ? { auth: { token: config.gateway.auth.token.trim() } } : {}),
        } }));
      } else if (frame.type === 'res' && frame.id === 'diagnostic-connect') {
        if (!frame.ok) { finish({ error: frame.error || 'RPC authentication rejected' }); return; }
        ws.send(JSON.stringify({ type: 'req', id: 'diagnostic-status', method: 'channels.status', params: { channel: 'wecom', probe: false, timeoutMs: 3000 } }));
      } else if (frame.type === 'res' && frame.id === 'diagnostic-status') {
        if (!frame.ok) { finish({ error: frame.error || 'channels.status rejected' }); return; }
        finish({ channel: pick(frame.payload?.channels?.wecom, [...statusKeys, 'defaultAccountId']),
          accounts: (frame.payload?.channelAccounts?.wecom || []).map(value => pick(value, statusKeys)) });
      }
    });
  });
}

function logFiles(root, stateDir) {
  const files = new Set();
  for (const dir of [path.join(root, 'logs'), path.join(root, 'logs', 'openclaw'), path.join(stateDir, 'tmp')]) {
    try {
      const entries = fs.readdirSync(dir).filter(name => /(?:openclaw|sta100-web).*\.(?:log|jsonl)$/.test(name));
      const ordered = entries.map(name => {
        const file = path.join(dir, name); try { return { file, time: fs.statSync(file).mtimeMs }; } catch { return null; }
      }).filter(Boolean).sort((a, b) => b.time - a.time);
      for (const value of ordered.slice(0, 4)) files.add(value.file);
    } catch {}
  }
  return [...files];
}

function parseArgs(args) {
  const options = { root: '/opt/a100-private-ai-assistant', duration: 420, interval: 10, webPort: 18080 };
  for (let i = 0; i < args.length; i++) {
    const key = args[i];
    if (key === '--help') return { help: true };
    const keys = { '--root': 'root', '--duration': 'duration', '--interval': 'interval', '--web-port': 'webPort', '--output': 'output' };
    if (!keys[key] || !args[i + 1] || args[i + 1].startsWith('--')) throw new Error(`参数无效：${key}`);
    options[keys[key]] = args[++i];
  }
  for (const key of ['duration', 'interval', 'webPort']) options[key] = Number(options[key]);
  if (!Number.isInteger(options.duration) || options.duration < 0 || options.duration > 1800) throw new Error('--duration 范围为 0–1800 秒');
  if (!Number.isInteger(options.interval) || options.interval < 5 || options.interval > 60) throw new Error('--interval 范围为 5–60 秒');
  if (!Number.isInteger(options.webPort) || options.webPort < 1 || options.webPort > 65535) throw new Error('--web-port 无效');
  options.root = path.resolve(options.root);
  return options;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log('用法：node diagnose-wecom.mjs [--root /opt/a100-private-ai-assistant] [--duration 420] [--interval 10] [--web-port 18080] [--output 结果文件]\n只读采集；运行后在 A100 界面进行一次企业微信绑定。Ctrl+C 可提前结束并保留结果。'); return;
  }
  if (!fs.existsSync(path.join(options.root, 'openclaw'))) throw new Error(`未找到部署目录：${options.root}，请通过 --root 指定实际目录`);
  process.umask(0o077);
  const startedAt = new Date();
  const output = path.resolve(options.output || `wecom-diagnostic-${startedAt.toISOString().replace(/[:.]/g, '-')}.txt`);
  const fd = fs.openSync(output, 'wx', 0o600);
  const redact = createRedactor();
  const write = (title, data) => fs.writeSync(fd, `\n=== ${title} ===\n${JSON.stringify(redact.clean(data), null, 2)}\n`);
  let stopped = false;
  let wake;
  const stop = () => { stopped = true; wake?.(); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
  console.log(`只读采集已开始，时长 ${options.duration} 秒，每 ${options.interval} 秒采样。\n现在请在 A100 中进行一次企业微信绑定；成功后可发送一条简单测试消息。\n结果文件：${output}\n不修改配置、不重启、不调用 MCP、不创建企业微信连接。`);
  const seenLines = new Set();
  const seenFiles = new Set();
  function captureLogs(root, stateDir) {
    for (const file of logFiles(root, stateDir)) {
      seenFiles.add(file);
      const fresh = diagnosticLogLines(tail(file), redact).filter(line => {
        const key = hash(line); if (seenLines.has(key)) return false; seenLines.add(key); return true;
      });
      if (fresh.length) write(`日志摘录 ${file}`, fresh);
    }
  }
  const initialProcs = processes();
  // Prefer the environment of the actual Gateway in the requested deployment.
  const gateway = initialProcs.find(proc => proc.argv.includes('gateway') && proc.argv.join(' ').includes(path.join(options.root, 'openclaw')));
  const stateDir = gateway?.env.OPENCLAW_STATE_DIR || path.join(options.root, 'data', 'openclaw-state');
  const configPath = gateway?.env.OPENCLAW_CONFIG_PATH || path.join(stateDir, 'openclaw.json');
  redact.learn(json(configPath));
  write('采集说明', { collectorVersion: 1, startedAt: startedAt.toISOString(), root: options.root, stateDir, configPath,
    durationSeconds: options.duration, intervalSeconds: options.interval, readOnly: true, node: process.version,
    note: '诊断只做本机 channels.status(probe=false) 和 operation-state 查询；不验证用户凭据。5秒诊断超时不等于应用300秒绑定超时。身份模拟对应当前项目源码，需结合已部署二进制版本判断。' });
  write('系统资源', { arch: os.arch(), kernel: os.release(), cpus: os.cpus().length, totalMemory: os.totalmem(), freeMemory: os.freemem(),
    loadavg: os.loadavg(), memory: read('/proc/meminfo').split('\n').filter(line => /^(MemTotal|MemAvailable|SwapTotal|SwapFree):/.test(line)),
    memoryPressure: read('/proc/pressure/memory'),
    disk: command('df', ['-h', options.root]), package: command('dpkg-query', ['-W', '-f=${Package} ${Version} ${Architecture}\n', 'a100-private-ai-assistant']) });
  write('安装版本', { openclaw: pick(json(path.join(options.root, 'openclaw', 'package.json')), ['name', 'version']),
    webBinary: { checksum: command('sha256sum', [path.join(options.root, 'bin', 'sta100-web')]),
      modifiedAt: (() => { try { return fs.statSync(path.join(options.root, 'bin', 'sta100-web')).mtime.toISOString(); } catch { return null; } })() },
    plugins: ['preinstalled-channel-plugins', path.join('data', 'openclaw-state', 'extensions')].map(folder => ({
      folder, package: pick(json(path.join(options.root, folder, 'wecom-openclaw-plugin', 'package.json')), ['name', 'version']),
      hasNodeModules: fs.existsSync(path.join(options.root, folder, 'wecom-openclaw-plugin', 'node_modules')),
    })) });
  write('systemd 启动信息', command('systemctl', ['show', 'sta100-openclaw-gateway.service', '--no-pager',
    '-p', 'LoadState', '-p', 'ActiveState', '-p', 'SubState', '-p', 'MainPID', '-p', 'User', '-p', 'FragmentPath', '-p', 'NRestarts', '-p', 'ExecMainStartTimestamp']));
  const journal = (since, label) => {
    const result = command('journalctl', ['-u', 'sta100-openclaw-gateway.service', '--since', since, '-n', '800', '--no-pager', '-o', 'short-iso'], 7000);
    write(label, { exitCode: result.exitCode, error: result.error, lines: diagnosticLogLines(result.output, redact),
      accessIssue: /permission|No journal|not seeing messages|not found/i.test(result.output) });
  };
  journal('15 minutes ago', '开始前15分钟 systemd 日志摘录');
  let sample = 0;
  const endAt = Date.now() + options.duration * 1000;
  try {
    do {
      const sampleAt = Date.now();
      const config = json(configPath);
      redact.learn(config);
      const procs = processes();
      for (const proc of procs) redact.learn(proc.env);
      const evidence = { sample: sample++, time: new Date().toISOString(), config: configSummary(config),
        configFile: (() => { try { const stat = fs.statSync(configPath); return { mtime: stat.mtime.toISOString(), bytes: stat.size }; } catch (error) { return { error: error.code }; } })(),
    currentA100Identity: currentA100Identity(stateDir, processInfo, { configPath, uid: gateway?.uid ?? process.getuid(),
      tmpDirs: [os.tmpdir(), '/tmp', path.join(stateDir, 'tmp'), gateway?.env.TMPDIR || os.tmpdir()] }),
    legacyA100Identity: legacyA100Identity(stateDir), nativeLocks: nativeLocks(stateDir, configPath, procs),
        processes: procs.map(proc => ({ pid: proc.pid, ppid: proc.ppid, startTime: proc.startTime,
          executable: proc.argv[0], command: proc.argv.filter(arg => /openclaw\.mjs|openclaw-gateway|sta100-web|gateway-supervisor/.test(arg)),
          environment: pick(proc.env, selectedEnvironment),
          proxyConfigured: Object.fromEntries(['HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'http_proxy', 'https_proxy', 'all_proxy'].map(key => [key, Boolean(proc.env[key])])),
          memory: read(`/proc/${proc.pid}/status`).split('\n').filter(line => /^(VmRSS|VmSwap|Threads):/.test(line)) })),
        resources: { freeMemory: os.freemem(), loadavg: os.loadavg() },
      };
      evidence.gatewayRPC = await gatewayStatus(config);
      try {
        const response = await fetch(`http://127.0.0.1:${options.webPort}/api/v1/openclaw/operation-state`, { signal: AbortSignal.timeout(3500), redirect: 'error' });
        evidence.a100Operation = { httpStatus: response.status, data: await response.json() };
      } catch (error) { evidence.a100Operation = { error: error.message }; }
      write('时间线采样', evidence);
      captureLogs(options.root, stateDir);
      fs.fsyncSync(fd);
      console.log(`[${evidence.time}] 采样 ${sample}；A100实例识别：${evidence.currentA100Identity.identity ? '有' : '空'}；RPC：${evidence.gatewayRPC.error ? '未确认' : '成功'}`);
      if (stopped || Date.now() >= endAt) break;
      const waitMs = Math.min(endAt - Date.now(), Math.max(0, options.interval * 1000 - (Date.now() - sampleAt)));
      await new Promise(resolve => { const timer = setTimeout(() => { wake = undefined; resolve(); }, waitMs); wake = () => { clearTimeout(timer); wake = undefined; resolve(); }; });
    } while (!stopped);
    journal(startedAt.toISOString(), '本次采集期间 systemd 日志摘录');
    write('采集结束', { endedAt: new Date().toISOString(), interrupted: stopped, samples: sample, logFiles: [...seenFiles],
      note: '未采集原始配置、凭据、聊天内容或进程完整环境；日志限量且过滤，日志缺失不能直接证明事件未发生。请将此文件发回分析。' });
  } finally {
    fs.closeSync(fd); process.off('SIGINT', stop); process.off('SIGTERM', stop);
  }
  console.log(`采集完成：${output}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(error => { console.error(`采集失败：${error.code || error.message}`); process.exitCode = 1; });
}
