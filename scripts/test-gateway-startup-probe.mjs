import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {spawnSync} from 'node:child_process';
import {test} from 'node:test';

const root = path.resolve(import.meta.dirname, '..');
function patched(t, arch) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'a100-startup-'));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  const sourceDir = path.join(root, '.deps/openclaw', `package-linux-${arch}`, 'dist');
  const name = fs.readdirSync(sourceDir).find(name => name.startsWith('server.impl-'));
  fs.mkdirSync(path.join(dir, 'dist'));
  fs.copyFileSync(path.join(sourceDir, name), path.join(dir, 'dist', name));
  for (let i=0;i<2;i++) {
    const run = spawnSync('python3', [path.join(root, 'scripts/patch-openclaw-startup-probe.py'), dir], {encoding:'utf8'});
    assert.equal(run.status, 0, run.stderr);
  }
  const source = fs.readFileSync(path.join(dir, 'dist', name), 'utf8');
  assert.equal(source.match(/getReadiness.startup =/g)?.length, 1);
  return source;
}
for (const arch of ['amd64','arm64']) test(`${arch}: native startup endpoint is independent of channel health and changes generation`, async t => {
  const source = patched(t, arch);
  const paths = source.slice(source.indexOf('const GATEWAY_PROBE_STATUS_BY_PATH ='), source.indexOf('const pluginGatewayAuthBypassPathsCache'));
  const handler = source.slice(source.indexOf('async function handleGatewayProbeRequest('), source.indexOf('\nfunction writeUpgradeAuthFailure'));
  const assignment = source.slice(source.indexOf('getReadiness.startup ='), source.indexOf('\n\tlog.info("starting HTTP server..."'));
  let pending = true;
  let channelReads = 0;
  const context = {getReadiness:() => {channelReads++; return {ready:false, failing:['wecom']};}, isGatewayStartupPending:()=>pending, process:{pid:42},serverStartedAt:100,canRevealReadinessDetails:async()=>true};
  vm.createContext(context);
  vm.runInContext(paths+handler+assignment, context);
  async function request(route) {
    let body;
    const response={setHeader(){},end(value){body=JSON.parse(value);}};
    assert.equal(await context.handleGatewayProbeRequest({method:'GET'}, response, route, {},[],false,context.getReadiness),true);
    return {status:response.statusCode,body};
  }
  assert.equal((await request('/startupz')).status,503);
  pending=false;
  const started=await request('/startupz');
  assert.equal(started.status,200);
  assert.equal(started.body.ready,true);
  assert.equal(started.body.instanceId,'42:100');
  assert.equal(channelReads,0);
  assert.equal((await request('/readyz')).status,503);
  assert.equal(channelReads,1);
  context.serverStartedAt=101;
  assert.equal((await request('/startupz')).body.instanceId,'42:101');
  context.canRevealReadinessDetails=async()=>false;
  assert.deepEqual((await request('/startupz')).body,{ready:true});
});

test('launcher rejects old generation and HTML responses and accepts a new ready generation', () => {
  const source = fs.readFileSync(path.join(root, 'scripts/deploy-local-release.sh'),'utf8');
  const start=source.indexOf('wait_for_openclaw_gateway_started() {');
  const end=source.indexOf('\ngateway_upgrade_diagnostics()',start);
  const code=`set -euo pipefail
${source.slice(start,end)}
openclaw_gateway_service_managed() { return 1; }
sleep() { :; }
openclaw_gateway_startup_snapshot() { printf '%s' "$SNAPSHOT"; }
SNAPSHOT='<html>ok</html>'
if wait_for_openclaw_gateway_started 2 '1:10'; then exit 10; fi
SNAPSHOT='{"ready":true,"instanceId":"1:10"}'
if wait_for_openclaw_gateway_started 2 '1:10'; then exit 11; fi
SNAPSHOT='{"ready":false,"instanceId":"1:11"}'
if wait_for_openclaw_gateway_started 2 '1:10'; then exit 12; fi
SNAPSHOT='{"ready":true,"instanceId":"1:11"}'
wait_for_openclaw_gateway_started 2 '1:10'
`;
  const result=spawnSync('bash',['-c',code],{encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
});

test('restart target rejects stale identity, foreign process, changed service and exited PID',()=>{
  const source=fs.readFileSync(path.join(root,'scripts/deploy-local-release.sh'),'utf8');
  const helper=source.slice(source.indexOf('managed_gateway_restart_pid() {'),source.indexOf('\nrestart_openclaw_gateway_with_probe()'));
  const code=`set -euo pipefail
${helper}
sleep 60 & owned=$!
env OPENCLAW_STATE_DIR=/different-installation sleep 60 & foreign=$!
env OPENCLAW_CONFIG_PATH=/different-config sleep 60 & wrong_config=$!
trap 'kill "$owned" "$foreign" "$wrong_config" 2>/dev/null || true; wait 2>/dev/null || true' EXIT
sleep 0.1
main=$$
fixture_probe_instance="$owned:100"
GATEWAY_SERVICE_NAME=a100-openclaw-gateway.service
systemd_main_pid() { printf '%s' "$main"; }
openclaw_gateway_instance_id() { printf '%s' "$fixture_probe_instance"; }
[[ "$(managed_gateway_restart_pid "$fixture_probe_instance" "$$")" == "$owned" ]]
if managed_gateway_restart_pid "$foreign:100" "$$"; then exit 10; fi
if managed_gateway_restart_pid "$wrong_config:100" "$$"; then exit 11; fi
if managed_gateway_restart_pid "$owned:100" "$foreign"; then exit 12; fi
if managed_gateway_restart_pid "0:100" "$$"; then exit 13; fi
fixture_probe_instance="$owned:101"
if managed_gateway_restart_pid "$owned:100" "$$"; then exit 14; fi
fixture_probe_instance="$owned:100"
main="$foreign"
if managed_gateway_restart_pid "$fixture_probe_instance" "$$"; then exit 15; fi
main=$$
kill "$owned"; wait "$owned" || true
if managed_gateway_restart_pid "$fixture_probe_instance" "$$"; then exit 16; fi
`;
  const result=spawnSync('bash',['-c',code],{encoding:'utf8',env:{...process.env,OPENCLAW_STATE_DIR:'/test/restart-state',OPENCLAW_CONFIG_PATH:'/test/restart-state/openclaw.json'}});
  assert.equal(result.status,0,`exit=${result.status} ${result.stderr}`);
});

test('unchanged ready instance fails restart with a specific diagnostic',()=>{
  const source=fs.readFileSync(path.join(root,'scripts/deploy-local-release.sh'),'utf8');
  const restart=source.slice(source.indexOf('restart_openclaw_gateway_with_probe() {'),source.indexOf('\nrestart_openclaw_gateway()'));
  const result=spawnSync('bash',['-c',`set -euo pipefail
${restart}
GATEWAY_SERVICE_NAME=a100-openclaw-gateway.service
openclaw_gateway_service_managed() { return 0; }
openclaw_gateway_instance_id() { printf '123:100'; }
systemd_main_pid() { printf '123'; }
systemctl() { return 0; }
wait_probe() { return 1; }
openclaw_gateway_startup_snapshot() { printf '%s' '{"ready":true,"instanceId":"123:100"}'; }
restart_openclaw_gateway_with_probe wait_probe started
`],{encoding:'utf8'});
  assert.equal(result.status,1);
  assert.match(result.stderr,/A100_GATEWAY_RESTART_NOT_APPLIED:/);
});

for (const compileCache of [false, true]) test(`real isolated Gateway restart targets the serving process (compile cache: ${compileCache})`, {skip:!process.env.A100_TEST_REAL_STARTUP,timeout:120000}, async t=>{
  const {spawn}=await import('node:child_process');
  const net=await import('node:net');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'a100-real-startup-'));
  let child;
  t.after(()=>{if(child?.pid)try{process.kill(-child.pid,'SIGKILL');}catch{};fs.rmSync(dir,{recursive:true,force:true});});
  const pkg=path.join(dir,'openclaw');
  const copy=spawnSync('cp',['-al',path.join(root,'.deps/openclaw/package-linux-amd64'),pkg]);
  assert.equal(copy.status,0);
  // Cached package entrypoint resolves its node_modules from the prepared release.
  const dependencies=path.join(root,'.deps/openclaw/linux-amd64');
  if(!fs.existsSync(path.join(pkg,'node_modules')))fs.symlinkSync(dependencies,path.join(pkg,'node_modules'));
  const patch=spawnSync('python3',[path.join(root,'scripts/patch-openclaw-startup-probe.py'),pkg],{encoding:'utf8'});
  assert.equal(patch.status,0,patch.stderr);
  const socket=net.createServer();await new Promise(r=>socket.listen(0,'127.0.0.1',r));const port=socket.address().port;await new Promise(r=>socket.close(r));
  const config=path.join(dir,'openclaw.json');
  fs.writeFileSync(config,JSON.stringify({gateway:{mode:'local',bind:'loopback',port,auth:{mode:'token',token:'a100-isolated-test-token'}},commands:{restart:true},agents:{defaults:{workspace:path.join(dir,'workspace'),heartbeat:{every:'0m'}}}}));
  let log='';
  const env={...process.env,HOME:dir,OPENCLAW_STATE_DIR:path.join(dir,'state'),OPENCLAW_CONFIG_PATH:config,OPENCLAW_SKIP_CHANNELS:'1',OPENCLAW_SKIP_PROVIDERS:'1',OPENCLAW_NO_RESPAWN:'1',OPENCLAW_LOG_DIR:path.join(dir,'logs')};
  if (compileCache) {
    delete env.NODE_DISABLE_COMPILE_CACHE;
    delete env.OPENCLAW_PACKAGED_COMPILE_CACHE_RESPAWNED;
    env.NODE_COMPILE_CACHE=path.join(dir,'compile-cache');
  } else env.NODE_DISABLE_COMPILE_CACHE='1';
  child=spawn(process.execPath,[path.join(pkg,'openclaw.mjs'),'gateway','--port',String(port),'--allow-unconfigured'],{detached:true,env,stdio:['ignore','pipe','pipe']});
  child.stdout.on('data',b=>log+=b);child.stderr.on('data',b=>log+=b);
  async function wait(previous=''){
    const end=Date.now()+50000;
    while(Date.now()<end){
      if(child.exitCode!==null)throw Error(log.slice(-3000));
      try{const response=await fetch(`http://127.0.0.1:${port}/startupz`,{signal:AbortSignal.timeout(1000)});const body=await response.json();if(response.ok&&body.ready&&body.instanceId&&body.instanceId!==previous)return body;}catch{}
      await new Promise(r=>setTimeout(r,200));
    }
    throw Error('Gateway startup timeout: '+log.slice(-3000));
  }
  async function rpc() {
    return await new Promise((resolve,reject)=>{
      const ws=new WebSocket(`ws://127.0.0.1:${port}`);
      const timer=setTimeout(()=>{ws.close();reject(Error('RPC timeout'));},5000);
      ws.onerror=()=>{clearTimeout(timer);reject(Error('RPC connection failed'));};
      ws.onmessage=event=>{
        const frame=JSON.parse(event.data);
        if(frame.event==='connect.challenge') ws.send(JSON.stringify({type:'req',id:'connect',method:'connect',params:{minProtocol:4,maxProtocol:4,client:{id:'gateway-client',displayName:'A100 Test',version:'1.0.0',platform:'linux',mode:'backend'},role:'operator',scopes:['operator.admin'],auth:{token:'a100-isolated-test-token'}}}));
        if(frame.id==='connect') {
          if(!frame.ok){clearTimeout(timer);ws.close();reject(Error(JSON.stringify(frame.error)));return;}
          ws.send(JSON.stringify({type:'req',id:'read',method:'config.get',params:{}}));
        }
        if(frame.id==='read'){clearTimeout(timer);ws.close();frame.ok?resolve(frame.payload):reject(Error(JSON.stringify(frame.error)));}
      };
    });
  }
  const first=await wait();
  assert.ok(await rpc());
  const actualPid=Number(first.instanceId.split(':')[0]);
  if(compileCache) assert.notEqual(actualPid,child.pid,'compile cache must reproduce the systemd wrapper/child split');
  else assert.equal(actualPid,child.pid);
  // Exercise the production target validation, including actual /proc parent,
  // cgroup, state/config identity and instance checks before sending USR1.
  const launcher=fs.readFileSync(path.join(root,'scripts/deploy-local-release.sh'),'utf8');
  const helper=launcher.slice(launcher.indexOf('managed_gateway_restart_pid() {'),launcher.indexOf('\nrestart_openclaw_gateway_with_probe()'));
  const request=spawnSync('bash',['-c',`set -euo pipefail
${helper}
systemd_main_pid() { printf '%s' "$EXPECTED_MAIN_PID"; }
openclaw_gateway_instance_id() { curl --noproxy '*' -fsS "http://127.0.0.1:$TEST_PORT/startupz" | sed -n 's/.*"instanceId":"\\([0-9:]*\\)".*/\\1/p'; }
pid="$(managed_gateway_restart_pid "$EXPECTED_INSTANCE" "$EXPECTED_MAIN_PID")"
printf '%s' "$pid"
kill -USR1 "$pid"
`],{encoding:'utf8',env:{...env,EXPECTED_MAIN_PID:String(child.pid),EXPECTED_INSTANCE:first.instanceId,TEST_PORT:String(port),GATEWAY_SERVICE_NAME:'a100-openclaw-gateway.service'}});
  assert.equal(request.status,0,request.stderr);
  assert.equal(request.stdout,String(actualPid));
  const second=await wait(first.instanceId);
  assert.notEqual(second.instanceId,first.instanceId);
  assert.ok(await rpc());
});
