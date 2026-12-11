'use strict';
// Durable pre-admission messages. Never contains bot/model API credentials.
// Delivery cursors may advance only after this file has been fsynced. Task
// admission remains the authority for execution and message-id deduplication.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
function createReceiveInbox({accountId, file, now=Date.now, log=()=>{}, isCurrent=()=>true,maxEntries=128,maxBytes=16*1024*1024}={}) {
  file??=path.resolve(__dirname,'../../.upgrade/state/channel-receive',crypto.createHash('sha256').update(String(accountId)).digest('hex')+'.json');
  let rows;
  const running=new Set(),attempts=new Map();
  function load(){if(rows)return;try{rows=JSON.parse(fs.readFileSync(file,'utf8'));if(!Array.isArray(rows)||rows.some(r=>!r.id||!r.message))throw Error('Invalid receive inbox');}catch(e){if(e.code!=='ENOENT')throw e;rows=[];}}
  function write(next){
    const body=JSON.stringify(next);if(next.length>maxEntries||Buffer.byteLength(body)>maxBytes)throw Error('Receive inbox capacity exceeded');
    fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});const temp=file+'.'+crypto.randomBytes(8).toString('hex')+'.tmp';let fd;
    try{fd=fs.openSync(temp,'wx',0o600);fs.writeFileSync(fd,body);fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;fs.renameSync(temp,file);const dir=fs.openSync(path.dirname(file),'r');try{fs.fsyncSync(dir);}finally{fs.closeSync(dir);}rows=next;}
    finally{if(fd!==undefined)fs.closeSync(fd);try{fs.unlinkSync(temp);}catch{}}
  }
  function stage(messages){if(!isCurrent())throw Error('Obsolete receive monitor');load();const next=[...rows];for(const message of messages){const id=String(message.message_id??crypto.createHash('sha256').update(JSON.stringify(message)).digest('hex'));if(!next.some(r=>r.id===id))next.push({id,message,receivedAt:now()});}if(next.length!==rows.length)write(next);}
  function drain(dispatch){if(!isCurrent())return;load();for(const row of rows){if(running.has(row.id))continue;const attempt=attempts.get(row.id);if(attempt&&now()<attempt.nextAt)continue;
    running.add(row.id);
    Promise.resolve().then(()=>dispatch(row.message)).then(()=>{if(!isCurrent())return;write(rows.filter(r=>r.id!==row.id));attempts.delete(row.id);},error=>{if(error?.a100AdmissionRejected && isCurrent()){write(rows.filter(r=>r.id!==row.id));attempts.delete(row.id);return;}const count=(attempt?.count??0)+1;attempts.set(row.id,{count,nextAt:now()+Math.min(300000,1000*2**Math.min(count,9))});log('WeChat message admission deferred; retained for retry');})
      .catch(()=>log('WeChat receive inbox update failed; message retained')).finally(()=>running.delete(row.id));
  }}
  return {stage,drain,pending:()=>{load();return rows.length;}};
}
module.exports={createReceiveInbox};
