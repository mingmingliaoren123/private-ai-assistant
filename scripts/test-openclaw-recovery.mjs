// Isolated recovery integration tests. No installed service or user data is touched.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn, spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const source = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const helper = path.join(source, 'scripts/openclaw-runtime/recovery-processes.mjs');
const write = (root, file, data, mode = 0o600) => {
  fs.mkdirSync(path.dirname(path.join(root, file)), {recursive: true});
  fs.writeFileSync(path.join(root, file), data, {mode});
};
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'a100-recovery-test-'));
  t.after(() => {
    spawnSync('node', [helper, 'stop', root], {encoding:'utf8'});
    fs.rmSync(root, {recursive:true, force:true});
  });
  const script = fs.readFileSync(path.join(source, 'scripts/deploy-local-release.sh'), 'utf8').split("<<'EOF'\n")[1].split('\nEOF')[0];
  write(root, 'scripts/sta100.sh', script, 0o700);
  fs.copyFileSync(helper, path.join(root, 'scripts/recovery-processes.mjs'));
  fs.copyFileSync(path.join(source, 'scripts/openclaw-runtime/restore-openclaw.sh'), path.join(root, 'scripts/restore-openclaw.sh'));
  write(root, 'openclaw/openclaw.mjs', '// trusted runtime\n');
  write(root, 'openclaw/node_modules/dependency/index.js', 'export const intact = true;\n');
  write(root, 'openclaw/docs/reference/templates/AGENTS.md', 'Trusted template\n');
  write(root, 'preinstalled-channel-plugins/feishu/openclaw.plugin.json', '{"id":"feishu"}\n');
  fs.symlinkSync('index.js', path.join(root, 'openclaw/node_modules/dependency/link.js'));
  write(root, 'openclaw/package.json', '{"name":"openclaw","version":"test"}');
  write(root, 'openclaw/scripts/bootstrap-state.sh', '#!/bin/bash\nset -eu\nprintf \'{"fresh":true}\\n\' > "$OPENCLAW_CONFIG_PATH"\n', 0o700);
  write(root, 'openclaw/bin/openclaw', '#!/bin/bash\ntrap "exit 0" TERM\nwhile true; do sleep 1; done\n', 0o700);
  write(root, 'bin/systemctl', '#!/bin/bash\nprintf "not-found\\n"\n', 0o700);
  // Ready responses are deterministic: process cleanup itself uses real /proc.
  write(root, 'bin/curl', '#!/bin/bash\n[[ "$*" == *"/readyz"* ]]\n', 0o700);
  write(root, 'data/sta100.db', 'A100 database kept');
  write(root, 'data/mail-agent/secrets.json', '{"keep":"mail secret"}');
  for (const file of ['data/openclaw-state/openclaw.json', 'data/openclaw-state/credentials/old', 'data/openclaw-state/agents/main/sessions/old', 'data/openclaw-home/.openclaw/workspace/old', 'data/openclaw-compile-cache/old', 'openclaw/workspace/old']) write(root, file, 'old credentials and config');
  const env = {...process.env, PATH:`${root}/bin:${process.env.PATH}`, OPENCLAW_GATEWAY_PORT:'39871'};
  const result = spawnSync('bash', [path.join(source, 'scripts/create-openclaw-recovery.sh'), root], {encoding:'utf8', env});
  assert.equal(result.status, 0, result.stderr);
  return {root, env};
}
const restore = ({root, env}) => spawnSync('bash', [path.join(root, 'scripts/restore-openclaw.sh')], {env, encoding:'utf8', timeout:30000});

test('fresh reset clears only OpenClaw state and rejects concurrent initialization', async t => {
  const fixture = setup(t);
  const {root, env} = fixture;
  fs.mkdirSync(path.join(root, '.run'), {recursive:true});
  write(root, '.run/openclaw-restore.active', String(process.pid));
  const blocked = spawnSync('bash', [path.join(root, 'scripts/sta100.sh'), 'initialize'], {env, encoding:'utf8'});
  assert.notEqual(blocked.status, 0);
  assert.match(blocked.stderr, /recovery is in progress/);
  fs.unlinkSync(path.join(root, '.run/openclaw-restore.active'));
  const result = restore(fixture);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'data/openclaw-state/openclaw.json'))), {fresh:true});
  for (const file of ['data/openclaw-state/credentials/old', 'data/openclaw-state/agents/main/sessions/old', 'data/openclaw-home/.openclaw/workspace/old', 'data/openclaw-compile-cache/old', 'openclaw/workspace/old', '.run/openclaw-restore.active']) assert.equal(fs.existsSync(path.join(root, file)), false, file);
  assert.equal(fs.readFileSync(path.join(root, 'data/sta100.db'), 'utf8'), 'A100 database kept');
  assert.equal(fs.readFileSync(path.join(root, 'data/mail-agent/secrets.json'), 'utf8'), '{"keep":"mail secret"}');
});

for (const damage of ['missing runtime', 'content', 'executable permission', 'dependency link', 'template', 'offline channel']) {
  test(`repairs ${damage} from independent package copy`, t => {
    const fixture = setup(t);
    const {root} = fixture;
    if (damage === 'missing runtime') fs.rmSync(path.join(root, 'openclaw'), {recursive:true});
    if (damage === 'content') write(root, 'openclaw/openclaw.mjs', 'damaged');
    if (damage === 'executable permission') fs.chmodSync(path.join(root, 'openclaw/bin/openclaw'), 0o600);
    if (damage === 'dependency link') fs.unlinkSync(path.join(root, 'openclaw/node_modules/dependency/link.js'));
    if (damage === 'template') write(root, 'openclaw/docs/reference/templates/AGENTS.md', 'damaged');
    if (damage === 'offline channel') write(root, 'preinstalled-channel-plugins/feishu/openclaw.plugin.json', 'damaged');
    const result = restore(fixture);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stdout, /runtimeRepaired=1/);
    assert.equal(fs.readFileSync(path.join(root, 'openclaw/openclaw.mjs'), 'utf8'), '// trusted runtime\n');
    assert.equal(fs.readFileSync(path.join(root, 'openclaw/docs/reference/templates/AGENTS.md'), 'utf8'), 'Trusted template\n');
  });
}

test('damaged fallback archive fails without clearing state', t => {
  const fixture = setup(t);
  write(fixture.root, 'recovery/openclaw-runtime.tar.gz', 'damaged archive');
  const result = restore(fixture);
  assert.notEqual(result.status, 0);
  assert.equal(fs.readFileSync(path.join(fixture.root, 'data/openclaw-state/openclaw.json'), 'utf8'), 'old credentials and config');
});

test('managed service passes recovery ownership through initialization and clears it afterwards', t => {
  const fixture = setup(t);
  const {root} = fixture;
  write(root, 'bin/systemctl', `#!/bin/bash
set -eu
root=${JSON.stringify(root)}
printf '%s\\n' "$*" >> "$root/systemctl-calls"
case "$*" in
  'show -p LoadState --value sta100-openclaw-gateway.service') echo loaded ;;
  'show -p ExecStart --value sta100-openclaw-gateway.service') echo "$root/openclaw/bin/openclaw gateway" ;;
  'show -p ActiveState --value sta100-openclaw-gateway.service') echo inactive ;;
  'show -p User --value sta100-openclaw-gateway.service') id -un ;;
  set-environment*) printf '%s' "$2" | cut -d= -f2 > "$root/.run/test-systemd-owner" ;;
  unset-environment*) rm -f "$root/.run/test-systemd-owner" ;;
  *' start sta100-openclaw-gateway.service') env A100_RESTORE_OWNER_PID="$(<"$root/.run/test-systemd-owner")" bash "$root/scripts/sta100.sh" initialize ;;
esac
`, 0o700);
  const result = restore(fixture);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'data/openclaw-state/openclaw.json'))), {fresh:true});
  const calls = fs.readFileSync(path.join(root, 'systemctl-calls'), 'utf8');
  assert.match(calls, /--no-ask-password stop sta100-openclaw-gateway.service/);
  assert.match(calls, /set-environment A100_RESTORE_OWNER_PID=\d+/);
  assert.match(calls, /--no-ask-password --no-block start sta100-openclaw-gateway.service/);
  assert.equal(fs.existsSync(path.join(root, '.run/test-systemd-owner')), false);
});

test('foreign occupied port fails before deleting state', async t => {
  const fixture = setup(t);
  const net = await import('node:net');
  const server = net.createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  fixture.env.OPENCLAW_GATEWAY_PORT = String(server.address().port);
  const result = restore(fixture);
  assert.notEqual(result.status, 0);
  assert.equal(fs.readFileSync(path.join(fixture.root, 'data/openclaw-state/openclaw.json'), 'utf8'), 'old credentials and config');
});

test('failed pristine startup repairs code once and never restores old configuration', t => {
  const fixture = setup(t);
  const root = fixture.root;
  // A first invocation failure triggers code fallback without a 180s poll.
  write(root, 'scripts/sta100.sh', '#!/bin/bash\nset -eu\nroot="$(cd "$(dirname "$0")/.." && pwd)"\nif [[ ! -e "$root/.run/retry" ]]; then touch "$root/.run/retry"; exit 1; fi\nprintf \'{"freshRetry":true}\\n\' > "$root/data/openclaw-state/openclaw.json"\n', 0o700);
  const result = restore(fixture);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /runtimeRepaired=1/);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'data/openclaw-state/openclaw.json'))), {freshRetry:true});
});

test('process cleanup handles missing pid, TERM-resistant child and leaves other installations alive', async t => {
  const fixture = setup(t);
  const other = setup(t);
  const script = 'process.on("SIGTERM",()=>{}); setInterval(()=>{},1000);';
  write(fixture.root, 'data/openclaw-state/tmp/bridge.mjs', `import {spawn} from 'node:child_process'; import fs from 'node:fs'; const child = spawn(process.execPath, ['-e', ${JSON.stringify(script)}], {stdio:'ignore'}); fs.writeFileSync(${JSON.stringify(path.join(fixture.root, 'child.pid'))}, String(child.pid)); ${script}`);
  write(other.root, 'openclaw/other.mjs', script);
  write(fixture.root, 'openclaw/viewed.mjs', '// viewing this file is unrelated to the runtime');
  const bridge = spawn('node', [path.join(fixture.root, 'data/openclaw-state/tmp/bridge.mjs')], {stdio:'ignore'});
  const foreign = spawn('node', [path.join(other.root, 'openclaw/other.mjs')], {stdio:'ignore'});
  const viewer = spawn('tail', ['-f', path.join(fixture.root, 'openclaw/viewed.mjs')], {stdio:'ignore'});
  t.after(() => { bridge.kill('SIGKILL'); foreign.kill('SIGKILL'); viewer.kill('SIGKILL'); });
  await delay(250);
  const result = spawnSync('node', [helper, 'stop', fixture.root], {encoding:'utf8', timeout:20000});
  assert.equal(result.status, 0, result.stderr);
  await delay(100);
  assert.equal(bridge.signalCode, 'SIGKILL');
  const childPID = fs.readFileSync(path.join(fixture.root, 'child.pid'), 'utf8');
  if (fs.existsSync(`/proc/${childPID}/stat`)) assert.match(fs.readFileSync(`/proc/${childPID}/stat`, 'utf8'), /\) Z /);
  assert.equal(foreign.exitCode, null);
  assert.equal(foreign.signalCode, null);
  assert.equal(viewer.exitCode, null);
  assert.equal(viewer.signalCode, null);
});

test('real bundled OpenClaw initializes and becomes ready from empty state', {skip: !process.env.A100_RECOVERY_REAL_RUNTIME}, async t => {
  const fixture = setup(t);
  const runtimeSource = fs.realpathSync(process.env.A100_RECOVERY_REAL_RUNTIME);
  assert.notEqual(runtimeSource, fixture.root);
  for (const component of ['openclaw', 'preinstalled-channel-plugins']) {
    fs.rmSync(path.join(fixture.root, component), {recursive:true, force:true});
    fs.cpSync(path.join(runtimeSource, component), path.join(fixture.root, component), {recursive:true, filter: file => file !== path.join(runtimeSource, 'openclaw/workspace')});
  }
  fs.copyFileSync(path.join(source, 'scripts/openclaw-runtime/openclaw'), path.join(fixture.root, 'openclaw/bin/openclaw'));
  fs.copyFileSync(path.join(source, 'scripts/openclaw-runtime/bootstrap-state.sh'), path.join(fixture.root, 'openclaw/scripts/bootstrap-state.sh'));
  fs.unlinkSync(path.join(fixture.root, 'bin/curl'));
  const net = await import('node:net');
  const portProbe = net.createServer();
  await new Promise(resolve => portProbe.listen(0, '127.0.0.1', resolve));
  fixture.env.OPENCLAW_GATEWAY_PORT = String(portProbe.address().port);
  await new Promise(resolve => portProbe.close(resolve));
  const backup = spawnSync('bash', [path.join(source, 'scripts/create-openclaw-recovery.sh'), fixture.root], {env: fixture.env, encoding:'utf8', timeout:180000});
  assert.equal(backup.status, 0, backup.stderr);
  const result = spawnSync('bash', [path.join(fixture.root, 'scripts/restore-openclaw.sh')], {env:fixture.env, encoding:'utf8', timeout:180000});
  assert.equal(result.status, 0, result.stdout + result.stderr + '\n' + fs.readFileSync(path.join(fixture.root, 'logs/openclaw-gateway.log'), 'utf8').slice(-3000));
  const config = JSON.parse(fs.readFileSync(path.join(fixture.root, 'data/openclaw-state/openclaw.json')));
  assert.equal(Object.keys(config.models?.providers || {}).length, 0);
  assert.equal(Object.keys(config.channels || {}).length, 0);
  assert.equal(fs.existsSync(path.join(fixture.root, 'data/openclaw-state/credentials/old')), false);
});
