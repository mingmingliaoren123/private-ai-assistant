'use strict';
// Resolve with native OpenClaw helpers. Pins contain identifiers, never keys.
function createTaskConfigAdapter({loadSession,resolveModel}) {
  const agentId=ctx=>ctx.A100WebAgent??ctx.AgentId??/^agent:([^:]+):/.exec(ctx.SessionKey??'')?.[1]??'main';
  const override=entry=>JSON.stringify([entry?.providerOverride??'',entry?.modelOverride??'']);
  function executionScope(ctx) {
    const id=agentId(ctx),row=loadSession(ctx.SessionKey,{agentId:id});
    // Native canonicalization handles aliases/global sessions. Use the store,
    // not the current sessionId, so first creation and /new keep the same lane.
    return JSON.stringify([row.storePath??id,row.canonicalKey??ctx.SessionKey]);
  }
  function capture(ctx,cfg){
    const id=agentId(ctx),row=loadSession(ctx.SessionKey,{agentId:id}),ref=resolveModel(cfg,row.entry,id);
    const channel=ctx.A100WebTask?'':ctx.OriginatingChannel??ctx.Provider??ctx.Surface;
    return {id,ref,sessionId:row.entry?.sessionId,override:override(row.entry),channel,account:ctx.AccountId,
      hadChannel:Boolean(cfg.channels?.[channel]),hadAccount:Boolean(cfg.channels?.[channel]?.accounts?.[ctx.AccountId]),
      hadProvider:Boolean(cfg.models?.providers?.[ref.provider]),hadModel:Boolean(cfg.models?.providers?.[ref.provider]?.models?.some(m=>m.id===ref.model))};
  }
  function unavailable(cn,en){throw Object.assign(Error(en),{a100TaskReason:cn,a100TaskReasonEn:en});}
  function revalidate(ctx,_old,pin){
    if(!pin)return _old;
    const row=loadSession(ctx.SessionKey,{agentId:pin.id}),cfg=row.cfg;
    if(pin.sessionId&&row.entry?.sessionId!==pin.sessionId)
      unavailable('原会话已重置，请在当前会话重新提交任务。','The original conversation was reset. Resubmit the task in the current conversation.');
    const channel=cfg.channels?.[pin.channel];
    if(pin.hadChannel&&(!channel||channel.enabled===false)||pin.hadAccount&&(!channel?.accounts?.[pin.account]||channel.accounts[pin.account].enabled===false))
      unavailable('原通道账号已关闭或删除，请确认后重新提交。','The original channel account was disabled or removed. Check it and resubmit.');
    if(Array.isArray(cfg.agents?.list)&&!cfg.agents.list.some(a=>a.id===pin.id))
      unavailable('原智能体已删除，请重新提交。','The original agent was removed. Resubmit the task.');
    const provider=cfg.models?.providers?.[pin.ref.provider];
    if(pin.hadProvider&&!provider||pin.hadModel&&!provider?.models?.some(m=>m.id===pin.ref.model))
      unavailable('原模型已删除，请重新选择模型后提交。','The original model was removed. Select a model and resubmit.');
    if(override(row.entry)!==pin.override)
      unavailable('排队期间会话模型已改变，请重新提交。','The session model changed while queued. Resubmit the task.');
    // Keep the original task model when the default changes; use current keys.
    const ref=pin.ref.provider+'/'+pin.ref.model;
    const list=cfg.agents?.list??[];
    const selected=list.find(a=>a.id===pin.id)?.model??cfg.agents?.defaults?.model;
    const fallbacks=Array.isArray(selected?.fallbacks)?[...selected.fallbacks]:[];
    return {...cfg,agents:{...cfg.agents,list:list.some(a=>a.id===pin.id)?list.map(a=>a.id===pin.id?{...a,model:{primary:ref,fallbacks}}:a):[...list,{id:pin.id,model:{primary:ref,fallbacks}}]}};
  }
  return {capture,revalidate,executionScope};
}
function canNotifyChannel(ctx,cfg) {
  const channel=cfg.channels?.[ctx.OriginatingChannel??ctx.Provider??ctx.Surface];
  if(!channel||channel.enabled===false)return false;
  if(channel.accounts&&ctx.AccountId){const account=channel.accounts[ctx.AccountId];return Boolean(account&&account.enabled!==false);}
  return true;
}
module.exports={createTaskConfigAdapter,canNotifyChannel};
