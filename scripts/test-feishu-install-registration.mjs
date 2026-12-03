import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtime = path.join(root, 'release/sta100-dev-amd64/openclaw');
const feishu = path.join(root, '.deps/openclaw/channel-plugins/linux-amd64/feishu');
const helper = path.join(root, 'scripts/openclaw-runtime/register-feishu-install.mjs');
const bootstrap = path.join(root, 'scripts/openclaw-runtime/bootstrap-state.sh');

// Run against the actual pinned runtime, in disposable state and separate
// processes. No account credentials, network requests, or live Gateway needed.
const worker = `
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
const dist = process.env.TEST_RUNTIME + '/dist/';
const load = name => import(pathToFileURL(dist + name).href);
const { n: loadRecords } = await load('installed-plugin-index-record-reader-fA-EQXn-.js');
const config = JSON.parse(fs.readFileSync(process.env.OPENCLAW_CONFIG_PATH));
const mode = process.env.TEST_MODE;
if (mode === 'records') {
  console.log(JSON.stringify(loadRecords()));
} else if (mode === 'seed') {
  const { s: writeRecords } = await load('installed-plugin-index-records-BexO5-Vu.js');
  await writeRecords(JSON.parse(process.env.TEST_RECORDS), { config, env: process.env });
} else {
  const { t: manifests } = await load('manifest-registry-CVq3IOV2.js');
  const manifest = manifests({config, env:process.env}).plugins.find(p => p.id === 'feishu');
  assert.ok(manifest, 'Feishu manifest must be discovered: ' + JSON.stringify(manifests({config, env:process.env}).diagnostics));
  const { t: createRegistry } = await load('registry-B8gzOJBq.js');
  const { createApi } = createRegistry({
    runtime: { state: {} }, activateGlobalSideEffects:false,
    logger:{info(){},warn(){},error(){},debug(){}},
  });
  const api = createApi({...manifest, status:'loaded', enabled:true}, {config});
  if (mode === 'untrusted') {
    assert.equal(Boolean(manifest.trustedOfficialInstall), false);
    assert.throws(() => api.runtime.state.openSyncKeyedStore({namespace:'dedup.test'}), /trusted plugins/);
  } else {
    assert.equal(manifest.trustedOfficialInstall, true);
    const source = fs.readFileSync(process.env.TEST_FEISHU + '/dist/monitor.account-BhoLA1Y0.js', 'utf8');
    const start = source.indexOf('const DEDUP_TTL_MS =');
    const end = source.indexOf('//#endregion', start);
    assert.ok(start >= 0 && end > start);
    const dedup = new Function('getFeishuRuntime','createHash',
      source.slice(start,end) + '\\nreturn {record:tryRecordMessagePersistent, has:hasRecordedMessagePersistent};')(() => api.runtime,createHash);
    const logs=[];
    const check=(id,ns) => dedup.record(id, ns, text => logs.push(text));
    if(mode === 'write') {
      assert.equal(await check('message-1','account-a'), true);
      assert.equal(await check('message-1','account-a'), false);
    } else if (mode === 'probe') {
      assert.equal(await dedup.has('message-1','account-a',text => logs.push(text)),true);
    } else {
      assert.equal(await check('message-1','account-a'), false, 'persisted duplicate after restart');
      assert.equal(await check('message-1','account-b'), true, 'accounts remain isolated');
      assert.equal(await check('message-2','account-a'), true, 'new messages still run');
    }
    assert.deepEqual(logs, [], 'must not fall back to memory');
    const unknown = createApi({id:'unknown-external',origin:'config',rootDir:'/custom'}, {config});
    assert.throws(() => unknown.runtime.state.openSyncKeyedStore({namespace:'dedup.test'}), /trusted plugins/);
  }
}
`;

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'a100-feishu-registration-'));
  t.after(() => fs.rmSync(dir, {recursive:true,force:true}));
  const repo = path.join(dir, 'openclaw');
  const state = path.join(dir, 'data/openclaw-state');
  const plugin = path.join(state, 'extensions/feishu');
  fs.mkdirSync(plugin, {recursive:true});
  fs.mkdirSync(path.join(repo, 'bin'), {recursive:true});
  fs.symlinkSync(path.join(runtime, 'dist'), path.join(repo, 'dist'));
  for (const file of ['package.json','openclaw.plugin.json']) fs.copyFileSync(path.join(feishu,file),path.join(plugin,file));
  fs.mkdirSync(path.join(plugin,'dist'), {recursive:true});
  for (const file of ['index.js','setup-entry.js']) {
    if (fs.existsSync(path.join(feishu,'dist',file))) fs.copyFileSync(path.join(feishu,'dist',file),path.join(plugin,'dist',file));
  }
  fs.writeFileSync(path.join(plugin, '.sta100-package-fingerprint'), 'test');
  const packaged = path.join(dir, 'preinstalled-channel-plugins/feishu');
  fs.mkdirSync(path.dirname(packaged), {recursive:true});
  fs.cpSync(plugin, packaged, {recursive:true});
  const configPath = path.join(state, 'openclaw.json');
  const config = {
    plugins:{load:{paths:[plugin]},entries:{feishu:{enabled:false},telegram:{enabled:false}}},
    channels:{feishu:{enabled:false}},agents:{list:[{id:'main'}]},
  };
  fs.writeFileSync(configPath,JSON.stringify(config));
  fs.writeFileSync(path.join(repo,'bin/openclaw'),'#!/bin/sh\necho refresh >> "$TEST_REFRESH_LOG"\n', {mode:0o755});
  const env = {...process.env, OPENCLAW_STATE_DIR:state, OPENCLAW_CONFIG_PATH:configPath,
    OPENCLAW_REPO:repo, OPENCLAW_HOME:path.join(dir,'home'), OPENCLAW_AGENT_MANIFEST:path.join(state,'agents.manifest.json'),
    TEST_RUNTIME:runtime,TEST_FEISHU:feishu,TEST_REFRESH_LOG:path.join(dir,'refresh.log')};
  const run = (mode, extra={}) => execFileSync(process.execPath,['--input-type=module','-e',worker],{env:{...env,TEST_MODE:mode,...extra},encoding:'utf8'}).trim();
  const register = () => execFileSync(process.execPath,[helper,repo,state,configPath],{env,encoding:'utf8'}).trim();
  return {dir,repo,state,plugin,configPath,config,env,run,register};
}

test('native registration fixes real Feishu persistent dedup across processes and preserves other state', t => {
  const f=fixture(t);
  f.run('untrusted');
  const other={source:'path',installPath:'/custom/unrelated',version:'1.0.0'};
  f.run('seed',{TEST_RECORDS:JSON.stringify({unrelated:other})});
  const before=fs.readFileSync(f.configPath,'utf8');
  assert.equal(f.register(),'updated');
  let records=JSON.parse(f.run('records'));
  assert.deepEqual(records.unrelated,other);
  assert.equal(records.feishu.installPath,f.plugin);
  assert.equal(records.feishu.resolvedName,'@openclaw/feishu');
  assert.equal(fs.readFileSync(f.configPath,'utf8'),before);
  f.run('write');
  f.run('read');
  assert.equal(f.register(),'unchanged');

  // A retained database may contain an old release path/version. Repair only
  // the managed Feishu record and retain already-persisted message dedup.
  records.feishu.installPath='/old-release/extensions/feishu';
  records.feishu.version='old';
  records.feishu.integrity='obsolete-package-integrity';
  f.run('seed',{TEST_RECORDS:JSON.stringify(records)});
  assert.equal(f.register(),'updated');
  records=JSON.parse(f.run('records'));
  assert.equal(records.feishu.installPath,f.plugin);
  assert.equal(records.feishu.integrity,undefined);
  assert.deepEqual(records.unrelated,other);
  f.run('probe');

  // Exercise the real bootstrap, including its marker/refresh behavior.
  execFileSync('bash',[bootstrap],{env:f.env});
  const refreshed=fs.existsSync(f.env.TEST_REFRESH_LOG) ? fs.readFileSync(f.env.TEST_REFRESH_LOG,'utf8') : '';
  const stored=JSON.parse(f.run('records'));
  execFileSync('bash',[bootstrap],{env:f.env});
  assert.deepEqual(JSON.parse(f.run('records')),stored);
  assert.equal(fs.existsSync(f.env.TEST_REFRESH_LOG) ? fs.readFileSync(f.env.TEST_REFRESH_LOG,'utf8') : '',refreshed);
  const config=JSON.parse(fs.readFileSync(f.configPath));
  assert.equal(config.plugins.entries.feishu.enabled,false);
  assert.equal(config.channels.feishu.enabled,false);
  assert.equal(config.plugins.entries.telegram.enabled,false);
  f.run('probe');
});

test('fresh bootstrap registers once; absent Feishu is skipped', t => {
  const f=fixture(t);
  fs.unlinkSync(f.configPath);
  execFileSync('bash',[bootstrap],{env:f.env});
  assert.equal(JSON.parse(f.run('records')).feishu.source,'npm');
  assert.equal(fs.existsSync(f.env.TEST_REFRESH_LOG),false,'native registration already refreshed registry');
  assert.equal(f.register(),'unchanged');
  fs.rmSync(f.plugin,{recursive:true,force:true});
  assert.equal(f.register(),'unchanged');
});

test('registration failure does not prevent bootstrap; retry repairs the record', t => {
  const f=fixture(t);
  const pkg=path.join(f.plugin,'package.json');
  const original=fs.readFileSync(pkg);
  fs.writeFileSync(pkg,'invalid json');
  const result=execFileSync('bash',[bootstrap],{env:f.env,encoding:'utf8',stdio:['ignore','pipe','pipe']});
  assert.equal(typeof result,'string');
  assert.equal(JSON.parse(f.run('records')).feishu,undefined);
  fs.writeFileSync(pkg,original);
  execFileSync('bash',[bootstrap],{env:f.env});
  assert.equal(JSON.parse(f.run('records')).feishu.source,'npm');
});

test('ARM and X86 pinned native registration contracts agree; helper is packaged', () => {
  for (const name of ['installed-plugin-index-record-reader-fA-EQXn-.js','installed-plugin-index-records-BexO5-Vu.js','manifest-registry-CVq3IOV2.js','registry-B8gzOJBq.js']) {
    assert.deepEqual(fs.readFileSync(path.join(root,'.deps/openclaw/package-linux-amd64/dist',name)),fs.readFileSync(path.join(root,'.deps/openclaw/package-linux-arm64/dist',name)));
  }
  assert.match(fs.readFileSync(path.join(root,'scripts/deploy-local-release.sh'),'utf8'), /install -m 0644 .*register-feishu-install\.mjs.*openclaw\/scripts\/register-feishu-install\.mjs/);
});
