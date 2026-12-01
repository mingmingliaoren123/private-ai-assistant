import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {spawn, spawnSync, execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {test} from 'node:test';

const root=path.resolve(import.meta.dirname,'..');
const source=fs.readFileSync(path.join(root,'scripts/deploy-local-release.sh'),'utf8');
function shellFunction(name) {
  const start=source.indexOf(`${name}() {`);
  assert.ok(start>=0,name);
  const end=source.indexOf('\n}\n',start)+3;
  return source.slice(start,end);
}

test('full restart sudo permission grants only the fixed Gateway restart command',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'a100-restart-permission-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const script=`set -euo pipefail
${shellFunction('install_gateway_restart_permission')}
run_root() {
  [[ "$*" == "install -o root -g root -m 0440 "*" /etc/sudoers.d/a100-private-ai-assistant-gateway-restart" ]] || exit 9
  install -m 0440 "\${@: -2:1}" "$TEST_RULE"
}
install_gateway_restart_permission User
`;
  const result=spawnSync('bash',['-c',script],{encoding:'utf8',env:{...process.env,TEST_RULE:path.join(dir,'rule')}});
  assert.equal(result.status,0,result.stderr);
  const policy=fs.readFileSync(path.join(dir,'rule'),'utf8');
  assert.equal(policy,'User ALL=(root) NOPASSWD: /usr/bin/systemctl --no-ask-password restart a100-openclaw-gateway.service\n');
  assert.doesNotMatch(policy,/\*|SETENV|a100-upgrade/);
  for(const user of ['invalid,user','user ALL=(ALL)','user\nroot','']) {
    const rejected=spawnSync('bash',['-c',`${shellFunction('install_gateway_restart_permission')}\nrun_root() { exit 9; }\ninstall_gateway_restart_permission "$TEST_USER"`],{env:{...process.env,TEST_USER:user}});
    assert.equal(rejected.status,1);
  }
});

test('Settings full restart and channel reload remain separate and both respect upgrade/recovery guards',()=>{
  assert.match(source,/restart-gateway-full\) restart_openclaw_gateway_full/);
  assert.match(source,/restart-gateway\) restart_openclaw_gateway ;;/);
  assert.match(source,/restart-gateway-for-wecom-config\) restart_openclaw_gateway_for_wecom_config/);
  const full=shellFunction('restart_openclaw_gateway_full');
  assert.doesNotMatch(full,/USR1|managed_gateway_restart_pid/);
  assert.match(full,/sudo -n -- \/usr\/bin\/systemctl --no-ask-password restart a100-openclaw-gateway\.service/);
  const guards=source.slice(source.indexOf('UPGRADE_STATUS_FILE='),source.indexOf('mkdir_mutable_runtime_dirs()'));
  assert.equal(guards.match(/restart-gateway\|restart-gateway-full\|initialize/g)?.length,2);
  assert.match(fs.readFileSync(path.join(root,'scripts/package-deb.sh'),'utf8'),/rm -f \/etc\/sudoers.d\/a100-private-ai-assistant-gateway-restart/);
});

test('real full restart replaces a frozen Gateway and restores startup and RPC with compile cache enabled',
  {skip:!process.env.A100_TEST_REAL_STARTUP,timeout:120000},async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'a100-full-restart-'));
  const processes=[];
  let controller;
  t.after(()=>{
    for(const child of processes)try{process.kill(-child.pid,'SIGKILL');}catch{}
    controller?.close();
    fs.rmSync(dir,{recursive:true,force:true});
  });
  const pkg=path.join(dir,'openclaw');
  assert.equal(spawnSync('cp',['-al',path.join(root,'.deps/openclaw/package-linux-amd64'),pkg]).status,0);
  if(!fs.existsSync(path.join(pkg,'node_modules')))fs.symlinkSync(path.join(root,'.deps/openclaw/linux-amd64'),path.join(pkg,'node_modules'));
  assert.equal(spawnSync('python3',[path.join(root,'scripts/patch-openclaw-startup-probe.py'),pkg]).status,0);
  const reservation=http.createServer();await new Promise(r=>reservation.listen(0,'127.0.0.1',r));
  const port=reservation.address().port;await new Promise(r=>reservation.close(r));
  const config=path.join(dir,'openclaw.json');
  fs.writeFileSync(config,JSON.stringify({gateway:{mode:'local',bind:'loopback',port,auth:{mode:'token',token:'isolated-full-restart-test-token'}},agents:{defaults:{workspace:path.join(dir,'workspace'),heartbeat:{every:'0m'}}}}));
  const env={...process.env,HOME:dir,OPENCLAW_STATE_DIR:path.join(dir,'state'),OPENCLAW_CONFIG_PATH:config,OPENCLAW_SKIP_CHANNELS:'1',OPENCLAW_SKIP_PROVIDERS:'1',OPENCLAW_NO_RESPAWN:'1',NODE_COMPILE_CACHE:path.join(dir,'cache'),OPENCLAW_LOG_DIR:path.join(dir,'logs')};
  delete env.NODE_DISABLE_COMPILE_CACHE;
  delete env.OPENCLAW_PACKAGED_COMPILE_CACHE_RESPAWNED;
  let current, invocation=0, log='';
  function startGateway(){
    current=spawn(process.execPath,[path.join(pkg,'openclaw.mjs'),'gateway','--port',String(port),'--allow-unconfigured'],{detached:true,env,stdio:['ignore','pipe','pipe']});
    processes.push(current);invocation++;
    current.stdout.on('data',data=>log+=data);current.stderr.on('data',data=>log+=data);
  }
  async function startup(){
    const deadline=Date.now()+45000;
    while(Date.now()<deadline){
      try{const response=await fetch(`http://127.0.0.1:${port}/startupz`,{signal:AbortSignal.timeout(1000)});const body=await response.json();if(response.ok&&body.ready)return body;}catch{}
      await new Promise(r=>setTimeout(r,200));
    }
    throw Error(log.slice(-3000));
  }
  controller=http.createServer(async(req,res)=>{
    try {
      let body='';for await(const chunk of req)body+=chunk;
      const args=JSON.parse(body);
      if(args.join(' ')==='--no-ask-password restart a100-openclaw-gateway.service') {
        const old=current;
        const exited=new Promise(r=>old.once('exit',r));
        process.kill(-old.pid,'SIGKILL');await exited;
        startGateway();res.end('');
      } else if(args.includes('MainPID'))res.end(String(current.pid));
      else if(args.includes('InvocationID'))res.end(String(invocation));
      else if(args.includes('ActiveState'))res.end('active');
      else {res.statusCode=400;res.end('unsupported mock systemctl operation');}
    }catch(error){res.statusCode=500;res.end(String(error));}
  });
  await new Promise(r=>controller.listen(0,'127.0.0.1',r));
  const bin=path.join(dir,'bin');fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin,'systemctl'),`#!${process.execPath}\nconst r=await fetch('http://127.0.0.1:${controller.address().port}',{method:'POST',body:JSON.stringify(process.argv.slice(2))});process.stdout.write(await r.text());process.exitCode=r.ok?0:1;\n`,{mode:0o755});
  startGateway();
  const first=await startup();
  const oldMain=current.pid;
  assert.notEqual(Number(first.instanceId.split(':')[0]),oldMain,'fixture must exercise a compile-cache wrapper');
  // Freeze the whole process group: neither startup probes nor USR1 can recover
  // it. Only the service manager's process replacement can complete this test.
  process.kill(-oldMain,'SIGSTOP');
  const functions=['systemd_main_pid','openclaw_gateway_startup_snapshot','openclaw_gateway_instance_id','wait_for_openclaw_gateway_started','restart_openclaw_gateway_full'].map(shellFunction).join('\n');
  await promisify(execFile)('bash',['-c',`set -euo pipefail
${functions}
openclaw_gateway_service_managed() { return 0; }
restart_openclaw_gateway_full
`],{timeout:60000,env:{...env,PATH:bin+':'+env.PATH,GATEWAY_SERVICE_NAME:'a100-openclaw-gateway.service',OPENCLAW_GATEWAY_PORT:String(port)}});
  const second=await startup();
  assert.notEqual(current.pid,oldMain);
  assert.notEqual(second.instanceId,first.instanceId);
  assert.notEqual(second.instanceId.split(':')[0],first.instanceId.split(':')[0]);
  await new Promise((resolve,reject)=>{
    const ws=new WebSocket(`ws://127.0.0.1:${port}`);
    const timer=setTimeout(()=>{ws.close();reject(Error('RPC timeout'));},5000);
    ws.onerror=()=>{clearTimeout(timer);reject(Error('RPC connection failed'));};
    ws.onmessage=event=>{
      const frame=JSON.parse(event.data);
      if(frame.event==='connect.challenge')ws.send(JSON.stringify({type:'req',id:'connect',method:'connect',params:{minProtocol:4,maxProtocol:4,client:{id:'gateway-client',displayName:'A100 Test',version:'1.0.0',platform:'linux',mode:'backend'},role:'operator',scopes:['operator.admin'],auth:{token:'isolated-full-restart-test-token'}}}));
      if(frame.id==='connect'&&frame.ok)ws.send(JSON.stringify({type:'req',id:'read',method:'config.get',params:{}}));
      if((frame.id==='connect'&&!frame.ok)||frame.id==='read'){clearTimeout(timer);ws.close();frame.ok?resolve():reject(Error(JSON.stringify(frame.error)));}
    };
  });
});
