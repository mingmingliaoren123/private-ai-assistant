import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';
import {test} from 'node:test';
import {accountRecovery,connectionMatchesAccount,abortableOperation} from './openclaw-runtime/channel-recovery.mjs';

const root=path.resolve(import.meta.dirname,'..');
for(const arch of ['amd64','arm64'])test(`${arch}: packaged Feishu binding reports actual connection without changing its lifecycle`,async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'a100-feishu-binding-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const gateway=path.join(dir,'gateway'),plugin=path.join(dir,'feishu');
 fs.mkdirSync(gateway);fs.mkdirSync(plugin);
 const original=path.join(root,'.deps/openclaw/package-linux-'+arch);
 const originalPlugin=path.join(root,'.deps/openclaw/channel-plugins/linux-'+arch,'feishu');
 fs.copyFileSync(path.join(original,'package.json'),path.join(gateway,'package.json'));
 fs.cpSync(path.join(original,'dist'),path.join(gateway,'dist'),{recursive:true});
 fs.cpSync(path.join(originalPlugin,'dist'),path.join(plugin,'dist'),{recursive:true});
 const sdk=path.join(plugin,'node_modules/@larksuiteoapi/node-sdk');fs.mkdirSync(sdk,{recursive:true});
 fs.copyFileSync(path.join(originalPlugin,'node_modules/@larksuiteoapi/node-sdk/package.json'),path.join(sdk,'package.json'));
 for(const variant of ['lib','es'])fs.cpSync(path.join(originalPlugin,'node_modules/@larksuiteoapi/node-sdk',variant),path.join(sdk,variant),{recursive:true});
 const patch=target=>execFileSync('python3',[path.join(root,'scripts/patch-channel-recovery.py'),target,target==='gateway'?gateway:plugin]);
 patch('gateway');patch('feishu');
 const find=(folder,prefix,anchor='')=>path.join(folder,fs.readdirSync(folder).find(file=>file.startsWith(prefix)&&file.endsWith('.js')&&fs.readFileSync(path.join(folder,file),'utf8').includes(anchor)));
 const monitor=find(path.join(plugin,'dist'),'monitor.account-');
 const status=find(path.join(gateway,'dist'),'channels-','const channelsHandlers =');
 const source=fs.readFileSync(monitor,'utf8'),statusSource=fs.readFileSync(status,'utf8');
 patch('gateway');patch('feishu');
 assert.equal(fs.readFileSync(monitor,'utf8'),source);assert.equal(fs.readFileSync(status,'utf8'),statusSource);
 assert.match(statusSource,/'a100ConnectionReady','a100ConnectionAppId','a100ConnectionDomain'/);
 assert.match(statusSource,/!connectionMatchesAccount\(channelId, accountId, account\)/);
 const begin=source.indexOf('async function monitorWebSocket('),end=source.indexOf('async function monitorWebhook(',begin);
 assert.ok(begin>=0&&end>begin);
 const controller=new AbortController(),clients=new Map(),reports=[];
 const accountId='binding-'+arch,record=accountRecovery('feishu',accountId,state=>reports.push(state));
 let callbacks,starts=0;
 const silence={log(){},error(){}};
 const deps={accountRecovery,abortableOperation,wsClients:clients,console:silence,
  createFeishuWSClient:async(_account,next)=>{callbacks=next;return {
   start:async()=>{starts++;},close(){},wsConfig:{updateWs(){}}
  };},
  cleanupFeishuWsClient:({accountId,wsClient})=>{wsClient?.close();clients.delete(accountId);},
  formatFeishuWsErrorForLog:String,
  waitForFeishuWsCycleEnd:({abortSignal,terminalError})=>Promise.race([terminalError,new Promise(resolve=>abortSignal.addEventListener('abort',()=>resolve('abort'),{once:true}))]),
  setTimeout,clearTimeout,Promise,Error
 };
 const run=vm.runInNewContext(source.slice(begin,end)+'\nmonitorWebSocket',deps);
 const account={appId:'binding-app',appSecret:'test-binding-secret',domain:'feishu'};
 const work=run({account,accountId,runtime:silence,abortSignal:controller.signal,eventDispatcher:{}});
 t.after(()=>controller.abort());
 await new Promise(setImmediate);
 assert.equal(starts,1);assert.equal(record.snapshot().a100ConnectionReady,false,'start() alone is not a successful connection');
 callbacks.onReady();await new Promise(setImmediate);
 assert.equal(record.snapshot().a100ConnectionReady,true);assert.equal(record.snapshot().a100ConnectionAppId,'binding-app');
 assert.equal(connectionMatchesAccount('feishu',accountId,{...account}),true);
 assert.equal(connectionMatchesAccount('feishu',accountId,{...account,appSecret:'replacement'}),false);
 assert.equal(JSON.stringify(record.snapshot()).includes(account.appSecret),false);
 controller.abort();await work;
 assert.equal(record.snapshot().a100ConnectionReady,false);
 callbacks.onReady();assert.equal(record.snapshot().a100ConnectionReady,false,'late ready cannot revive an aborted socket');
 assert.ok(reports.some(state=>state.a100ConnectionReady===true));assert.equal(starts,1);
});
