// Linux recovery helper. Select only this release's OpenClaw processes and
// their children; never select the A100 web process or an unrelated Gateway.
import fs from 'node:fs';
import path from 'node:path';

const [mode, rawRoot, portText] = process.argv.slice(2);
const root = fs.realpathSync(rawRoot);
if (!['stop', 'check-port', 'manifest', 'verify-code'].includes(mode)) throw new Error('Invalid recovery process action');
if (mode === 'manifest') {
  const files = fs.readFileSync(path.join(root, 'recovery/runtime-files.list'), 'utf8').split('\0').filter(Boolean);
  const entries = files.map(file => {
    const stat = fs.lstatSync(path.join(root, file));
    return {file, link: stat.isSymbolicLink() ? fs.readlinkSync(path.join(root, file)) : null, executable: stat.mode & 0o111};
  });
  fs.writeFileSync(path.join(root, 'recovery/runtime-layout.json'), JSON.stringify(entries));
  process.exit(0);
}
if (mode === 'verify-code') {
  const entries = JSON.parse(fs.readFileSync(portText || path.join(root, 'recovery/runtime-layout.json'), 'utf8'));
  for (const entry of entries) {
    if (!entry.file || entry.file.startsWith('/') || entry.file.split('/').includes('..')) throw new Error('Unsafe runtime manifest');
    const file = path.join(root, entry.file);
    const stat = fs.lstatSync(file);
    if (entry.link !== null ? !stat.isSymbolicLink() || fs.readlinkSync(file) !== entry.link : !stat.isFile()) throw new Error(`Runtime file type mismatch: ${entry.file}`);
    if ((stat.mode & 0o111) !== entry.executable) throw new Error(`Runtime executable mode mismatch: ${entry.file}`);
  }
  process.exit(0);
}
if (mode === 'check-port') {
  const net = await import('node:net');
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(Number(portText), '127.0.0.1', resolve);
  });
  await new Promise(resolve => server.close(resolve));
  process.exit(0);
}

const self = process.pid;
const proc = () => {
  const result = new Map();
  for (const entry of fs.readdirSync('/proc')) {
    if (!/^\d+$/.test(entry)) continue;
    const pid = Number(entry);
    try {
      const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
      const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
      if (fields[0] === 'Z') continue;
      const args = fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0').filter(Boolean);
      let env = [];
      let cwd = '';
      try { env = fs.readFileSync(`/proc/${pid}/environ`, 'utf8').split('\0'); } catch {}
      try { cwd = fs.realpathSync(`/proc/${pid}/cwd`); } catch {}
      result.set(pid, {pid, parent: Number(fields[1]), start: fields[19], args, env, cwd});
    } catch { /* Process exited while scanning. */ }
  }
  return result;
};

const table = proc();
const ancestors = new Set([self]);
let ancestor = table.get(self)?.parent;
while (ancestor && !ancestors.has(ancestor)) {
  ancestors.add(ancestor);
  ancestor = table.get(ancestor)?.parent;
}
const owned = p => {
  if (ancestors.has(p.pid)) return false;
  if (p.args.some(a => a === path.join(root, 'bin', 'sta100-web'))) return false;
  // Only executable/script arguments identify a runtime. Viewing a runtime
  // file with an editor, cat or tail must not make that process a target.
  const executable = path.basename(p.args[0] || '');
  const commands = /^(?:node(?:js)?|(?:ba|da|z)?sh|python(?:[\d.]*)?)$/.test(executable) ? p.args : p.args.slice(0, 1);
  return commands.some(a => a.startsWith(`${root}/openclaw/`) || a.startsWith(`${root}/data/openclaw-state/tmp/`) || a === `${root}/.run/openclaw-gateway-supervisor.sh`) ||
    (p.args.some(a => /^openclaw(?:-gateway)?$/.test(a)) &&
      (p.cwd === root || p.cwd.startsWith(`${root}/openclaw/`) || p.env.includes(`OPENCLAW_STATE_DIR=${root}/data/openclaw-state`)));
};
const selected = new Map([...table].filter(([, p]) => owned(p)));
// Include helpers and children even if their command does not mention OpenClaw.
for (let changed = true; changed;) {
  changed = false;
  for (const [pid, p] of table) {
    if (!ancestors.has(pid) && !selected.has(pid) && selected.has(p.parent)) {
      selected.set(pid, p);
      changed = true;
    }
  }
}
const alive = p => {
  try {
    const stat = fs.readFileSync(`/proc/${p.pid}/stat`, 'utf8');
    const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
    return fields[0] !== 'Z' && fields[19] === p.start;
  } catch { return false; }
};
const signal = (p, sig) => {
  if (!alive(p)) return;
  try { process.kill(p.pid, sig); } catch (e) { if (e.code !== 'ESRCH') throw e; }
};
for (const p of selected.values()) signal(p, 'SIGTERM');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
for (let attempts = 0; attempts < 40 && [...selected.values()].some(alive); attempts++) await delay(250);
for (const p of selected.values()) signal(p, 'SIGKILL');
for (let attempts = 0; attempts < 20 && [...selected.values()].some(alive); attempts++) await delay(250);
if ([...selected.values()].some(alive) || [...proc().values()].some(owned)) {
  throw new Error('OpenClaw processes remain; state was not reset');
}
