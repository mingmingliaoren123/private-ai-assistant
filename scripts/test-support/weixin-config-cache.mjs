import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
export async function verifyWeixinConfigCache({plugins}) {
 const file=path.join(plugins,'openclaw-weixin/dist/src/api/config-cache.js');
 const source=fs.readFileSync(file,'utf8').replace(/^import .*;\n/gm,'').replace('export class','class');
 let resolve,calls=0;
 const pending=new Promise(r=>resolve=r);
 const Manager=vm.runInNewContext(source+'\nWeixinConfigManager',{getConfig:()=>{calls++;return pending;},Date,Math,Map,Promise,setTimeout,clearTimeout});
 const manager=new Manager({},()=>{});
 const started=Date.now();const values=await Promise.all([manager.getForUser('p','ctx'),manager.getForUser('p','ctx')]);
 assert.equal(calls,1);assert.ok(Date.now()-started<1500);assert.equal(values[0].typingTicket,'');
 resolve({ret:0,typing_ticket:'ticket'});await new Promise(setImmediate);
 assert.equal(manager.getCached('p').typingTicket,'ticket');await manager.getForUser('p','ctx');assert.equal(calls,1);
}
