'use strict';
// Native validation and execution remain in chat.send. A success acknowledgement
// is emitted only after durable admission (or acceptance of a local control).
function createWebTaskBridge(manager) {
  const pending = new Map();
  return async function submit({ctx,cfg,respond,work,finish,fail}) {
    const key = JSON.stringify([manager.identity(ctx)?.owner,ctx.MessageSid]);
    if (pending.has(key)) {
      const admission=await pending.get(key);
      if(admission.ok)respond(true,{runId:ctx.MessageSid,status:'in_flight'});
      else respond(false,admission.payload,admission.error);
      return;
    }
    let settleAdmission;
    pending.set(key,new Promise(resolve=>{settleAdmission=resolve;}));
    let started=false,responded=false,rejected=false;
    const accepted = () => {if(!responded){responded=true;settleAdmission({ok:true});respond(true,{runId:ctx.MessageSid,status:'started'});}};
    const reject = message => {rejected=true;if(!responded){responded=true;const payload={runId:ctx.MessageSid,status:'error',summary:message},error={code:'UNAVAILABLE',message};settleAdmission({ok:false,payload,error});respond(false,payload,error);}else fail(message);};
    try {
      await manager.run({...ctx,A100TaskAccepted:accepted,A100TaskRejected:reject},cfg,async currentConfig=>{
        const taskInput=manager.input(ctx);
        accepted();if(!taskInput.A100TaskRunId)started=true;
        return work((ok,payload,error)=>{if(!ok){manager.observeResult({isError:true});fail(error?.message||payload?.summary||'Chat request failed',taskInput.A100TaskRunId);}},currentConfig,taskInput);
      });
      if(!started&&!rejected){accepted();finish();}
    } catch(err){reject(String(err));}
    finally{pending.delete(key);}
  };
}
module.exports={createWebTaskBridge};
