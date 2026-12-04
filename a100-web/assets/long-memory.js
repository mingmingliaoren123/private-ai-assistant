// Independent memory settings. Opening the page never starts an index or a model call.
function memoryResourceDetails(limits) {
 if(!Array.isArray(limits))return '';
 const parts=[];
 for(const limit of limits){
  if(!limit||!Number.isFinite(limit.value)||!Number.isFinite(limit.threshold)||limit.value<0||limit.threshold<=0)continue;
  const low=limit.kind==='available_memory';
  if(low?limit.value>=limit.threshold:limit.value<limit.threshold)continue;
  const value=Number(limit.value.toFixed(2)),threshold=Number(limit.threshold.toFixed(2));
  if(limit.kind==='memory_percent')parts.push(text(`运行内存使用率 ${value}%（限制阈值 ≥${threshold}%）。`,`Memory usage: ${value}% (limit: ≥${threshold}%).`));
  else if(low)parts.push(text(`可用运行内存 ${value} MiB（限制阈值 <${threshold} MiB）。`,`Available memory: ${value} MiB (limit: <${threshold} MiB).`));
  else if(limit.kind==='disk_percent')parts.push(text(`数据分区使用率 ${value}%（限制阈值 ≥${threshold}%）。`,`Data partition usage: ${value}% (limit: ≥${threshold}%).`));
 }
 return parts.join(' ');
}
function memoryMessage(code,resourceLimits) {
 if(code==='MEMORY_RESOURCE_LIMIT'){
  const details=memoryResourceDetails(resourceLimits);
  if(details)return details+' '+text('请清理后重试。原始记忆文件保留。','Free resources and retry. Source memory files are preserved.');
 }
 const m={MEMORY_NOT_SUBMITTED:['上次请求未被受理，可重新提交。','The previous request was not accepted. You can submit it again.'],MEMORY_STATUS_PENDING:['暂时无法确认操作结果，请重新检测。请勿重复提交。','The operation result is unconfirmed. Check again; do not resubmit.'],MEMORY_STATUS_RETRYING:['暂时无法读取进度，正在重新查询。','Progress is temporarily unavailable. Retrying the status check.'],MEMORY_REBUILD_DIRTY:['请先保存并检测修改后的配置，再重建索引。','Save and check the changed settings before rebuilding the index.'],MEMORY_CONFIRM_DISABLE:['请确认关闭长期记忆。','Confirm disabling long-term memory.'],MEMORY_BUSY:['另一项记忆操作正在进行，请完成后重试。','Another memory operation is in progress. Retry after it finishes.'],MEMORY_RESOURCE_LIMIT:['设备内存或磁盘空间不足，请清理后重试。原始记忆保留。','Device memory or disk space is low. Free resources and retry. Source memories remain.'],MEMORY_RESOURCE_UNKNOWN:['无法确认设备可用资源，请检查系统后重试。','Cannot determine available resources. Check the system and retry.'],MEMORY_FILE_TOO_LARGE:['记忆文件不能超过 256 KiB（按 UTF-8 字节计算）。','Memory files must not exceed 256 KiB of UTF-8 data.'],MEMORY_PERMISSION:['记忆目录不可读写，请检查权限。','Cannot access the memory directory. Check its permissions.'],MEMORY_DISK_FULL:['磁盘空间不足，请清理后重试。','Disk space is insufficient. Free space and retry.'],MEMORY_STATE_WRITE:['无法保存操作记录，请检查数据目录权限和剩余空间。','Could not save the operation record. Check data directory permissions and free space.'],MEMORY_SAVED_CHECK_PENDING:['配置已保存，Gateway 恢复后请重新检测。','Settings were saved. Check again after the Gateway recovers.'],MEMORY_AUTH:['记忆服务鉴权失败，请检查 API Key 和权限。','Memory service authentication failed. Check the API key and permissions.'],MEMORY_QUOTA:['记忆服务额度不足或触发限流，请检查账户后重试。','The memory service quota or rate limit was reached. Check your account and retry.'],MEMORY_TIMEOUT:['操作超时；原有记忆保留，可重新检测。','The operation timed out. Existing memories remain; you can check again.'],MEMORY_NETWORK:['无法连接记忆服务，请检查网络和服务地址。','Cannot connect to the memory service. Check the network and endpoint.'],MEMORY_CONFLICT:['配置或记忆内容已变化，请重新打开后再操作。','Settings or memory content changed. Reopen before trying again.'],MEMORY_KEY:['请输入记忆服务 API Key，或选择可用的已有凭据。','Enter a memory service API key or select available credentials.'],MEMORY_PROVIDER:['当前安装不支持该记忆服务。','This memory provider is unavailable in this installation.'],MEMORY_MODEL:['检索模型不可用，请检查模型名称。','The embedding model is unavailable. Check its name.'],MEMORY_ENDPOINT:['请填写有效的 HTTPS 服务地址。','Enter a valid HTTPS endpoint.'],MEMORY_CUSTOM_CONFIG:['当前使用独立智能体或自定义记忆配置，请在 OpenClaw 中管理。','This configuration uses per-agent or custom memory settings. Manage it in OpenClaw.'],MEMORY_PLUGIN_DISABLED:['所需插件已禁用，请先在 OpenClaw 中启用。','A required plugin is disabled. Enable it in OpenClaw first.'],MEMORY_GATEWAY:['Gateway 尚未就绪，请恢复后重新检测。','The Gateway is not ready. Check again after it recovers.'],MEMORY_SAVE_UNCONFIRMED:['保存结果暂时无法确认，请重新读取配置。','The save result is unconfirmed. Reload settings.'],MEMORY_INTERRUPTED:['上次操作被中断。原始记忆保留，请重新检测。','The previous operation was interrupted. Source memories remain. Check again.'],MEMORY_PATH:['只能管理当前智能体的普通记忆文件。','Only regular memory files in the selected agent workspace can be managed.'],MEMORY_AGENT:['该智能体已不存在，请重新打开。','This agent no longer exists. Reopen the dialog.'],MEMORY_PROVIDER_RESPONSE:['记忆服务返回异常，请检查模型、地址和服务权限。','The memory service returned an invalid response. Check the model, endpoint and permissions.'],MEMORY_OPERATION_FAILED:['操作未完成，原始记忆保留，请检查后重试。','The operation did not complete. Source memories remain. Check and retry.']};
 return m[code]?text(...m[code]):text('操作未完成，请重新打开后重试。','The operation did not complete. Reopen and retry.');
}
function memoryFailureText(job) {
 const message=memoryMessage(job?.code,job?.resourceLimits);
 // These messages already state preservation. Add the shared assurance only
 // for errors whose own text does not contain it, in either UI language.
 return ['MEMORY_RESOURCE_LIMIT','MEMORY_TIMEOUT','MEMORY_INTERRUPTED','MEMORY_OPERATION_FAILED'].includes(job?.code)
  ? message : message+' '+text('原始记忆文件保留。','Source memory files are preserved.');
}
function memoryStatusText(s){return ({unconfigured:text('尚未配置','Not configured'),needs_check:text('需要检测','Check required'),needs_rebuild:text('需要重建索引','Index rebuild required'),ready:text('检索检测通过','Memory retrieval check passed'),awaiting_activation:text('配置与索引已保存，Gateway 生效尚待确认，请重新检测。','Settings and index saved; Gateway activation is unconfirmed. Check again.'),disabled:text('已关闭','Disabled'),testing:text('正在检测连接','Checking connection'),building:text('正在建立索引','Building index'),saving:text('正在保存配置','Saving settings'),failed:memoryFailureText(s?.job),interrupted:memoryMessage('MEMORY_INTERRUPTED')})[s?.status]||text('状态未知','Unknown status');}
async function memoryRequest(path,options={}){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),options.method||path.includes('/files')?55000:15000);try{return await apiFetch(path,{...options,signal:controller.signal});}catch(e){if(e.name==='AbortError')throw Object.assign(new Error('MEMORY_TIMEOUT'),{code:'MEMORY_TIMEOUT'});throw e;}finally{clearTimeout(timer);}}
async function loadLongMemory(force=false){if(state.longMemoryPromise)return state.longMemoryPromise;if(state.longMemory&&!force)return state.longMemory;state.longMemoryPromise=(async()=>{try{state.longMemory=await memoryRequest('/api/v1/openclaw/long-memory'+(state.memorySubmission?'?requestId='+encodeURIComponent(state.memorySubmission.requestId):''));state.longMemoryError=null;return state.longMemory;}catch(e){state.longMemoryError=e;return null;}finally{state.longMemoryPromise=null;if(state.page==='settings')renderPage();}})();return state.longMemoryPromise;}
function renderLongMemoryRow(){const s=state.longMemory;return `<div class="setting-row"><span class="setting-icon">${icon('brain')}</span><div class="setting-copy"><strong>${text('长期记忆','Long-term memory')}</strong><span>${escapeHTML(s?memoryStatusText(s):text('正在读取配置','Loading settings'))}</span><small class="setting-inline-help">${text('保存偏好和重要信息，独立于聊天模型。','Remember preferences and important information independently of the chat model.')}</small></div><button class="button small" data-action="open-long-memory">${icon('settings-2')}${text('配置','Configure')}</button></div>`;}
function memoryBusy(){return !!state.longMemoryBusy;}
function memorySubmissionPending(){return !!state.memorySubmission;}
function memoryJobRunning(){return ['testing','building','saving'].includes(state.longMemory?.job?.phase);}
function resetMemoryDraft(s){let provider=s.provider||((s.credentials||[]).includes('openai')?'openai':(s.credentials||[]).includes('google')?'gemini':'none');state.longMemoryDraft={enabled:s.configured?s.enabled:true,provider,model:s.model||memoryDefaultModel(provider),baseUrl:s.baseUrl||memoryDefaultURL(provider),apiKey:'',credentialProvider:!s.configured?(provider==='gemini'?'google':provider):'',revision:s.revision,error:'',confirming:false};if(!(s.credentials||[]).includes(state.longMemoryDraft.credentialProvider))state.longMemoryDraft.credentialProvider='';}
function memoryDefaultModel(p){return p==='gemini'?'gemini-embedding-001':p==='openai'?'text-embedding-3-small':'';}
function memoryDefaultURL(p){return p==='gemini'?'https://generativelanguage.googleapis.com/v1beta':p==='openai'?'https://api.openai.com/v1':'';}
async function openLongMemory(){
 if(memoryBusy())return;
 const s=await loadLongMemory(true);
 if(!s){toast(text('读取失败','Could not load settings'),memoryMessage(state.longMemoryError?.code),'warning');return;}
 resetMemoryDraft(s);state.memoryView={};state.memoryFiles=null;
 if(!memoryJobRunning()&&!memorySubmissionPending())state.memorySubmittedRequestId=null;
 if(state.memorySubmission){reconcileMemorySubmission(s);if(memorySubmissionPending())state.longMemoryDraft.error='MEMORY_STATUS_PENDING';}
 renderLongMemoryModal();if(memoryJobRunning()||memorySubmissionPending())scheduleMemoryPoll();
}
function captureMemoryDraft(){const d=state.longMemoryDraft;if(!d||state.modalContext?.kind!=='long-memory'||d.confirming)return;for(const [key,id]of Object.entries({provider:'memoryProvider',model:'memoryModel',baseUrl:'memoryBaseURL',apiKey:'memoryKey',credentialProvider:'memoryCredential'})){const el=document.getElementById(id);if(el)d[key]=el.value;}const enabled=document.getElementById('memoryEnabled');if(enabled)d.enabled=enabled.checked;const advanced=document.querySelector('[data-settings-detail="memory-advanced"]');if(advanced)(state.memoryView ||= {})['memory-advanced']=advanced.open;}
function memoryDraftChanged(s,d){
 if(!s.configured)return false;
 return d.enabled!==s.enabled||d.provider!==s.provider||d.model!==(s.model||memoryDefaultModel(s.provider))||d.baseUrl!==(s.baseUrl||memoryDefaultURL(s.provider))||!!d.apiKey||!!d.credentialProvider;
}
function renderMemoryCheckStatus(s,d){
 const busy=memoryBusy()||memoryJobRunning()||memorySubmissionPending(),previous=memoryDraftChanged(s,d)&&!busy;
 const tone=d.error?(['MEMORY_STATUS_PENDING','MEMORY_STATUS_RETRYING'].includes(d.error)?'warning':'error'):s.status==='failed'?'error':s.currentStatus==='ready'&&['failed','interrupted'].includes(s.job?.phase)?'warning':busy?'info':previous?'warning':s.status==='ready'?'success':s.status==='disabled'?'neutral':'warning';
 const symbol=tone==='error'?'circle-alert':busy&&!d.error?'loader-circle':tone==='success'?'circle-check':tone==='warning'?'triangle-alert':'info';
 const message=(d.error?memoryMessage(d.error):'')||(memoryBusy()?text('正在处理，请稍候','Processing; please wait'):memoryStatusText(s));
 const time=s.status==='ready'&&s.job?.phase==='completed'&&s.job?.completedAt?new Date(s.job.completedAt):null;
 const review=tone==='success'&&s.enabled&&d.enabled?`<div class="memory-content-review" data-memory-content-review><p class="settings-brief">${text('请到“我的记忆”添加或检查内容，确保准确且属于你；内容为空时，无记忆可供检索。','Add or review content in “My memories” to ensure it is yours and accurate. Empty memories have nothing to retrieve.')}</p><button class="button ghost small" data-action="memory-review-files">${icon('file-text')}${text('查看我的记忆','View my memories')}</button></div>`:'';
 return `<div class="long-memory-status" data-tone="${tone}" role="${tone==='error'?'alert':'status'}" aria-live="polite"><span class="long-memory-status-icon" aria-hidden="true">${icon(symbol)}</span><div><strong>${escapeHTML(message)}</strong>${time&&!Number.isNaN(time.getTime())?`<time datetime="${escapeAttr(s.job.completedAt)}">${escapeHTML(time.toLocaleString(state.lang==='en'?'en-US':'zh-CN'))}</time>`:''}${s.job&&['failed','interrupted'].includes(s.job.phase)&&['ready','awaiting_activation'].includes(s.currentStatus)?`<p>${text('最近一次操作未完成：','The last operation did not complete: ')}${escapeHTML(memoryMessage(s.job.code,s.job.resourceLimits))}</p>`:''}${s.job?.configSaved&&s.job?.phase==='failed'?`<p>${text('配置已保存，请重新检测生效状态。','Settings were saved. Check again to confirm activation.')}</p>`:''}${previous?`<p>${text('当前修改尚未检测，以上为上次已保存配置的结果。','Current changes have not been checked. The result above applies to the previously saved settings.')}</p>`:''}</div></div>${review}${s.status==='awaiting_activation'||d.error&&['MEMORY_STATUS_PENDING','MEMORY_STATUS_RETRYING'].includes(d.error)||state.longMemoryError?`<button class="button ghost" data-action="memory-check-status" ${memoryBusy()?'disabled':''}>${icon('refresh-cw')}${text('重新检测','Check again')}</button>${state.memorySubmission&&s.submissionState==='not_received'?`<button class="button ghost" data-action="memory-retry-submit" ${memoryBusy()?'disabled':''}>${text('重试原提交','Retry original submission')}</button>`:''}`:''}`;
}
// Keep layout changes scoped to memory dialogs, including the editor.
function memorySettingsViewKey(){return JSON.stringify([state.lang,state.longMemory]);}
function memoryTabShell(){return document.getElementById('memoryTabShell');}
function activateMemoryTab(kind){
 const shell=memoryTabShell(),page=shell?.memoryPages?.[kind];if(!page)return false;
 const current=shell.memoryPages[shell.dataset.active];
 const focusTab=document.activeElement?.closest('.memory-tabs')===shell.querySelector('.memory-tabs');
 const slot=document.getElementById('memoryTabPage'),footer=document.getElementById('modalFooter');
 if(current!==page){
  if(current){current.scroll=slot.scrollTop;current.body.append(...slot.childNodes);current.footer.append(...footer.childNodes);}
  slot.append(...page.body.childNodes);footer.append(...page.footer.childNodes);
 }
 shell.dataset.active=kind;state.modalContext={kind};slot.scrollTop=page.scroll||0;
 const active=kind==='long-memory'?'memory-settings-tab':'memory-open-files';
 for(const button of shell.querySelectorAll('.memory-tabs button')){
  const selected=button.dataset.action===active;button.classList.toggle('active',selected);
  if(selected)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
  button.disabled=memoryBusy()||memoryJobRunning()||memorySubmissionPending();
 }
 if(focusTab)shell.querySelector(`[data-action="${active}"]`).focus({preventScroll:true});
 return true;
}
function openMemoryModal(options,preserve=false){
 const kind=options.context.kind;
 if(!['long-memory','memory-files'].includes(kind)||state.longMemoryDraft?.confirming){
  openModal({...options,body:`<div class="memory-dialog-content">${options.body}</div>`});return;
 }
 let shell=document.getElementById('modalBackdrop').hidden?null:memoryTabShell();
 if(!shell){
  openModal({...options,body:`<div class="memory-dialog-content" id="memoryTabShell">${memoryTabs(kind==='long-memory'?'settings':'files')}<div id="memoryTabPage"></div></div>`,footer:''});
  shell=memoryTabShell();shell.memoryPages={};
 }
 const previous=shell.memoryPages[kind];
 if(!preserve||!previous||previous.lang!==state.lang){
  const body=document.createElement('div'),footer=document.createElement('div');body.innerHTML=options.body;body.querySelector('.memory-tabs')?.remove();footer.innerHTML=options.footer;
  if(shell.dataset.active===kind){document.getElementById('memoryTabPage').replaceChildren();document.getElementById('modalFooter').replaceChildren();}
  shell.memoryPages[kind]={body,footer,lang:state.lang,scroll:previous?.scroll||0};
  if(shell.dataset.active===kind)delete shell.dataset.active;
 }
 activateMemoryTab(kind);
 document.getElementById('modalTitle').textContent=options.title;
 const tabs=shell.querySelector('.memory-tabs');tabs.setAttribute('aria-label',text('长期记忆页面','Long-term memory pages'));
 tabs.querySelector('[data-action="memory-settings-tab"]').textContent=text('记忆设置','Memory settings');
 tabs.querySelector('[data-action="memory-open-files"]').textContent=text('我的记忆','My memories');
 applyIcons();applyEnglishUI(document.getElementById('modal'));
 if(kind==='long-memory')shell.memorySettingsKey=memorySettingsViewKey();
}
function renderLongMemoryModal(){
 const s=state.longMemory,d=state.longMemoryDraft;if(!s||!d)return;
 const disabled=memoryBusy()||memoryJobRunning()||memorySubmissionPending()?'disabled':'';let body,footer;
 if(d.confirming){
  body=`<div class="long-memory-status" data-tone="warning"><span class="long-memory-status-icon" aria-hidden="true">${icon('triangle-alert')}</span><p>${text('关闭默认长期记忆检索，原始记忆和配置保留。单独启用记忆的智能体不受影响，普通聊天仍可使用。','Disables default memory retrieval. Source memories and settings remain. Agents with memory explicitly enabled and ordinary chat are unaffected.')}</p></div>`;
  footer=`<button class="button ghost" data-action="memory-cancel-disable">${text('取消','Cancel')}</button><button class="button warning" data-action="memory-confirm-disable">${text('确认关闭','Disable memory')}</button>`;
 }else{
  const remote=d.enabled&&d.provider!=='none',credentials=(s.credentials||[]).filter(p=>p===(d.provider==='gemini'?'google':d.provider));
  const keptKey=s.hasKey&&s.provider===d.provider;
  body=`${memoryTabs('settings',disabled)}<div class="long-memory-layout">
   <label class="settings-check"><input type="checkbox" id="memoryEnabled" ${d.enabled?'checked':''} ${disabled}>${text('启用长期记忆','Enable long-term memory')}</label>
   <div class="form-grid"><label class="form-field full"><span>${text('检索方式','Retrieval method')}</span><select id="memoryProvider" class="input" ${disabled} ${!d.enabled?'disabled':''}><option value="none" ${d.provider==='none'?'selected':''}>${text('本地关键词检索（免费）','Local keyword search (free)')}</option><option value="openai" ${d.provider==='openai'?'selected':''} ${!s.available?.openai?'disabled':''}>${text('OpenAI 语义检索','OpenAI semantic search')}</option><option value="gemini" ${d.provider==='gemini'?'selected':''} ${!s.available?.gemini?'disabled':''}>${text('Google Gemini 语义检索','Google Gemini semantic search')}</option></select></label>
   ${remote?`${keptKey?`<p class="settings-brief">${text('密钥已配置，留空保留。','Key configured; leave blank to keep it.')}</p>`:''}<label class="form-field full"><span>${text('凭据','Credentials')}</span><select class="input" id="memoryCredential" ${disabled}><option value="">${text('独立 API Key','Dedicated API key')}</option>${credentials.map(p=>`<option value="${p}" ${d.credentialProvider===p?'selected':''}>${text('使用已有模型密钥（本次保存时复制）','Use existing model key (copy on save)')}</option>`).join('')}</select></label>
   ${!d.credentialProvider?`<label class="form-field full"><span>API Key</span><input id="memoryKey" class="input" type="password" autocomplete="new-password" value="${escapeAttr(d.apiKey)}" placeholder="${escapeAttr(keptKey?text('留空保留现有密钥','Leave blank to keep current key'):text('输入 API Key','Enter API key'))}" ${disabled}></label>`:''}`:''}</div>
   ${d.enabled?`<p class="settings-brief">${remote?text('语义检索能匹配相近含义；会向服务发送记忆文本，可能产生费用。','Semantic search matches similar meanings. Memory text is sent to the service and may incur charges.'):text('在本机匹配关键词，无需密钥；相近含义的匹配能力有限。','Matches keywords locally without a key; similar meanings may not match.')}</p>`:''}
   <div id="memoryCheckStatus">${renderMemoryCheckStatus(s,d)}</div>
   <details class="settings-disclosure" data-settings-detail="memory-advanced" ${state.memoryView?.['memory-advanced']?'open':''}><summary>${text('高级设置','Advanced settings')}</summary><div class="long-memory-layout">
    ${remote?`<label class="form-field"><span>${text('检索模型','Embedding model')}</span><input id="memoryModel" class="input" value="${escapeAttr(d.model)}" ${disabled}></label><label class="form-field"><span>${text('服务地址','Endpoint')}</span><input id="memoryBaseURL" class="input" value="${escapeAttr(d.baseUrl)}" ${disabled}></label>`:''}
    ${s.configured&&s.enabled?`<div><button class="button ghost" data-action="memory-rebuild" ${disabled}>${icon('refresh-cw')}${text('重建索引','Rebuild index')}</button><p class="long-memory-help">${text('记忆查找异常时使用，正常使用无需操作。','Use if memory lookup has problems; unnecessary during normal use.')}</p></div>`:''}
    <p class="settings-brief">${text('检索配置独立于聊天模型；切换聊天模型不会覆盖。','Retrieval settings are independent of the chat model and remain when it changes.')}</p>
    ${s.overrides?.length?`<div class="long-memory-scope"><span>${text('使用独立配置的智能体','Agents with individual settings')}</span><p>${s.overrides.map(id=>`<span class="long-memory-agent">${escapeHTML(id)}</span>`).join(' ')}</p></div>`:''}
   </div></details>
   <p class="settings-brief">${text('仅检索已保存的内容，不会自动永久保存每条聊天。','Searches saved content; it does not automatically save every chat permanently.')}</p></div>`;
  footer=`<button class="button ghost" data-action="close-modal" ${memoryBusy()?'disabled':''}>${text('关闭','Close')}</button><button class="button primary ${(memoryBusy()||memoryJobRunning()||memorySubmissionPending())&&!['MEMORY_STATUS_PENDING','MEMORY_STATUS_RETRYING'].includes(d.error)?'is-loading':''}" data-action="memory-save" ${disabled}>${icon((memoryBusy()||memoryJobRunning()||memorySubmissionPending())&&!['MEMORY_STATUS_PENDING','MEMORY_STATUS_RETRYING'].includes(d.error)?'loader-circle':'check')}${d.enabled?text('保存并检测','Save and check'):text('保存','Save')}</button>`;
 }
 if(d.error&&d.confirming)body+=`<div class="model-warning error" role="alert">${escapeHTML(memoryMessage(d.error))}</div>`;
 openMemoryModal({title:text('长期记忆','Long-term memory'),body,footer,context:{kind:'long-memory'},dismissOnBackdrop:false});
}
document.addEventListener('input',event=>{
 if(state.modalContext?.kind!=='long-memory'||memoryBusy()||memoryJobRunning()||memorySubmissionPending()||!['memoryKey','memoryModel','memoryBaseURL'].includes(event.target.id))return;
 captureMemoryDraft();const target=document.getElementById('memoryCheckStatus');
 if(target){target.innerHTML=renderMemoryCheckStatus(state.longMemory,state.longMemoryDraft);applyIcons();}
});
// Only status requests retry. A submitted save is never automatically repeated.
function reconcileMemorySubmission(s){
 const pending=state.memorySubmission;if(!pending)return;
 if(s.submissionState==='rejected'){state.memorySubmission=null;if(state.longMemoryDraft)state.longMemoryDraft.error='MEMORY_NOT_SUBMITTED';return;}
 if(s.job?.requestId===pending.requestId){
  state.memorySubmission=null;
  if(state.longMemoryDraft)state.longMemoryDraft.error='';
 }
}
function applyMemoryPoll(s){
 reconcileMemorySubmission(s);
 const d=state.longMemoryDraft;
 if(d){
  if(['MEMORY_STATUS_PENDING','MEMORY_STATUS_RETRYING'].includes(d.error))d.error='';
  if(!memoryJobRunning()&&!memorySubmissionPending()&&d.error!=='MEMORY_NOT_SUBMITTED'){
   if(['completed','awaiting_activation'].includes(s.job?.phase)&&state.memorySubmittedRequestId&&s.job?.requestId===state.memorySubmittedRequestId){resetMemoryDraft(s);state.memorySubmittedRequestId=null;}
   else if(s.job?.configSaved&&s.job?.revision===s.revision)d.revision=s.revision;
   else if(['completed','awaiting_activation'].includes(s.job?.phase)&&!memoryDraftChanged(s,d)&&s.status==='ready')d.revision=s.revision;
  }
 }
}
async function saveLongMemory(confirmDisable=false,rebuild=false,retrySubmission=false){
 if(memoryBusy()||memoryJobRunning()||(memorySubmissionPending()&&!retrySubmission))return;
 if(!retrySubmission)captureMemoryDraft();const d=state.longMemoryDraft;d.error='';
 if(rebuild&&memoryDraftChanged(state.longMemory,d)){d.error='MEMORY_REBUILD_DIRTY';renderLongMemoryModal();return;}
 if(!d.enabled&&state.longMemory.enabled&&!confirmDisable){d.confirming=true;renderLongMemoryModal();return;}
 const requestId=retrySubmission?state.memorySubmission.requestId:Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
 const payload=retrySubmission?state.memorySubmission.payload:{enabled:d.enabled,provider:d.provider,model:d.model,baseUrl:d.baseUrl,apiKey:d.apiKey,credentialProvider:d.credentialProvider,revision:d.revision,confirmDisable,rebuild,requestId};
 state.memorySubmittedRequestId=requestId;
 state.memorySubmission={requestId,payload};d.confirming=false;state.longMemoryBusy=true;renderLongMemoryModal();
 try{
  const job=await memoryRequest('/api/v1/openclaw/long-memory',{method:'PUT',body:JSON.stringify(payload)});
  state.memorySubmission=null;state.longMemory.job=job;state.longMemory.status=job.phase;d.confirming=false;scheduleMemoryPoll();
 }catch(e){
  // Structured validation errors mean the request was rejected. Transport
  // errors may have lost an acceptance response; confirm using its request id.
  if(e.code&&e.code!=='MEMORY_TIMEOUT'&&e.code!=='MEMORY_SAVE_UNCONFIRMED'&&!(retrySubmission&&e.code==='MEMORY_BUSY')){
   state.memorySubmission=null;d.error=e.code;
  }else{
   d.error='MEMORY_STATUS_PENDING';
   const s=await loadLongMemory(true);if(s){reconcileMemorySubmission(s);if(s.job?.requestId===requestId)applyMemoryPoll(s);}
   if(memorySubmissionPending()||memoryJobRunning())scheduleMemoryPoll();
  }
 }finally{state.longMemoryBusy=false;renderLongMemoryModal();}
}
function scheduleMemoryPoll(failures=0){
 clearTimeout(state.longMemoryTimer);
 state.longMemoryTimer=setTimeout(()=>void pollMemoryStatus(failures),Math.min(2000*2**failures,15000));
}
async function pollMemoryStatus(failures=0){
 const before=state.longMemory?.job?.id;
 const s=await loadLongMemory(true);
 if(s)reconcileMemorySubmission(s);
 if(!s||memorySubmissionPending()&&s.job?.requestId!==state.memorySubmission.requestId){
  if(state.longMemoryDraft)state.longMemoryDraft.error=failures<4?'MEMORY_STATUS_RETRYING':'MEMORY_STATUS_PENDING';
  if(failures<4)scheduleMemoryPoll(failures+1);
 }else{
  applyMemoryPoll(s);
  if(memoryJobRunning())scheduleMemoryPoll();
  else if(before&&before===s.job?.id)toast(text('长期记忆','Long-term memory'),s.job?.phase==='failed'?memoryMessage(s.job.code,s.job.resourceLimits):memoryStatusText(s),s.job?.phase==='completed'?'success':'warning');
 }
 if(state.modalContext?.kind==='long-memory')renderLongMemoryModal();
}
async function recheckMemoryStatus(){
 if(memoryBusy())return;captureMemoryDraft();clearTimeout(state.longMemoryTimer);state.longMemoryBusy=true;
 try{
  if(!memoryJobRunning()&&!memorySubmissionPending()&&state.longMemory?.status==='awaiting_activation'){
   state.longMemory=await memoryRequest('/api/v1/openclaw/long-memory/check',{method:'POST'});
   state.longMemoryError=null;
   if(state.longMemoryDraft)state.longMemoryDraft.error='';
  }else await pollMemoryStatus(0);
 }catch(e){if(state.longMemoryDraft)state.longMemoryDraft.error=e.code||'MEMORY_OPERATION_FAILED';}
 finally{state.longMemoryBusy=false;if(state.modalContext?.kind==='long-memory')renderLongMemoryModal();}
}
function memoryTabs(active,disabled=''){return `<nav class="tabs memory-tabs" aria-label="${escapeAttr(text('长期记忆页面','Long-term memory pages'))}"><button type="button" class="${active==='settings'?'active':''}" data-action="memory-settings-tab" ${disabled} ${active==='settings'?'aria-current="page"':''}>${text('记忆设置','Memory settings')}</button><button type="button" class="${active==='files'?'active':''}" data-action="memory-open-files" ${disabled} ${active==='files'?'aria-current="page"':''}>${text('我的记忆','My memories')}</button></nav>`;}
function returnMemorySettings(){if(memoryBusy()||!confirmMemoryDiscard()||state.modalContext?.kind==='long-memory')return;state.memoryEdit=null;const shell=memoryTabShell();if(shell?.memorySettingsKey===memorySettingsViewKey()&&activateMemoryTab('long-memory'))return;renderLongMemoryModal();}
async function openMemoryFiles(agent){
 if(!agent&&state.modalContext?.kind==='memory-files'&&!state.memoryFiles?.error)return;
 if(memoryBusy()||memorySubmissionPending()||memoryJobRunning()||!confirmMemoryDiscard())return;
 captureMemoryDraft();
 const ids=[...new Set([...(state.longMemory.agents||[]),...(state.longMemory.overrides||[])])];
 agent=agent||state.memoryFiles?.agent||ids[0];
 const previous=state.memoryFiles?.agent===agent?state.memoryFiles:null;
 state.memoryEdit=null;state.memoryFiles={agent,ids,files:previous?.files||[],truncated:!!previous?.truncated,loaded:!!previous?.loaded,loading:true};
 state.longMemoryBusy=true;renderMemoryFiles();
 const pendingFiles=state.memoryFiles;
 const loadingTimer=setTimeout(()=>{if(state.memoryFiles===pendingFiles&&memoryBusy()){pendingFiles.showLoading=true;renderMemoryFiles();}},180);
 try{
  const rows=await memoryRequest('/api/v1/openclaw/long-memory/files?agent='+encodeURIComponent(agent));
  state.memoryFiles={agent,ids,files:rows[0]?.files||[],truncated:!!rows[0]?.truncated,loaded:true};
 }catch(e){state.memoryFiles.loading=false;state.memoryFiles.error=e.code||'MEMORY_OPERATION_FAILED';}
 finally{clearTimeout(loadingTimer);state.longMemoryBusy=false;renderMemoryFiles();}
}
function memoryFileUsageSummary(){return text('长期偏好放在主要记忆，项目和记录按主题保存为分类笔记。','Keep lasting preferences in Main memory, and organize project details and records in topic notes.');}
function renderMemoryFileHelp(){return `<details class="settings-disclosure" data-settings-detail="memory-file-help" ${state.memoryView?.['memory-file-help']?'open':''}><summary>${text('如何使用','How to use')}</summary>
 <p>${text('主要记忆示例：在 MEMORY.md 中记录“报价默认使用美元，尺寸使用毫米”。','Main memory example: record “Use US dollars for quotations and millimeters for dimensions” in MEMORY.md.')}</p>
 <p>${text('分类笔记示例：在 memory/德国展会.md 中记录展会计划和进展。','Topic note example: record trade show plans and progress in memory/germany-trade-show.md.')}</p>
 <p>${text('两类文件都可供当前智能体检索；保存后不保证每次回答都会引用。','Both file types can be retrieved by the current agent; saving them does not guarantee they will be used in every reply.')}</p></details>`;}
function renderMemoryFiles(){
 const f=state.memoryFiles,pending=f.loading||f.reading;
 const status=pending&&f.showLoading?`<div class="long-memory-status" data-tone="info" role="status" aria-live="polite"><span class="long-memory-status-icon is-loading">${icon('loader-circle')}</span><strong>${f.reading?text('正在读取记忆内容','Loading memory content'):text('正在读取记忆列表','Loading memories')}</strong></div>`:f.error?`<div class="long-memory-status" data-tone="error" role="alert">${escapeHTML(memoryMessage(f.error))}</div>`:'';
 const agent=f.ids.length>1?`<label class="form-field">${text('智能体','Agent')}<select id="memoryFileAgent" class="input">${f.ids.map(id=>`<option ${id===f.agent?'selected':''}>${escapeHTML(id)}</option>`).join('')}</select></label>`:'';
 const files=`${f.truncated?`<p role="status">${text('仅显示前 500 个记忆文件，其余文件仍保留并可由 OpenClaw 使用。','Showing the first 500 memory files. Other files remain available to OpenClaw.')}</p>`:''}<div class="memory-file-list">${f.files.length?f.files.map(v=>{
  const main=v.path==='MEMORY.md';
  return `<div class="memory-file-row"><button class="button ghost" data-action="memory-edit-file" data-path="${escapeAttr(v.path)}" ${v.readOnly?'data-memory-read-only="true" disabled':''}>${icon('file-text')}${main?text('主要记忆','Main memory'):text('分类笔记','Topic note')}</button><small class="memory-file-path">${escapeHTML(v.path)}</small><small class="memory-file-purpose">${main?text('个人偏好、工作背景和常用约定','Preferences, background and recurring conventions'):text('按主题保存项目资料和记录','Project details and records organized by topic')}</small>${v.readOnly?`<small>${escapeHTML(memoryMessage(v.code))}</small>`:''}</div>`;
 }).join(''):(!pending||f.loaded)&&!f.error?`<p>${text('尚未保存记忆','No saved memories yet')}</p>`:''}</div>`;
 const actions=f.error?`<button class="button ghost" data-action="memory-open-files">${icon('refresh-cw')}${text('重试','Retry')}</button>`:(!f.loading||f.loaded)?`<button class="button" data-action="${f.files.some(v=>v.path==='MEMORY.md')?'memory-new-custom-file':'memory-new-file'}">${icon('plus')}${text('新增记忆','Add memory')}</button>`:'';
 if(state.modalContext?.kind!=='memory-files'||!document.getElementById('memoryFilesStatus')){
  openMemoryModal({title:text('长期记忆','Long-term memory'),body:`${memoryTabs('files')}<div class="long-memory-layout"><div id="memoryFilesAgent"></div><p class="settings-brief" id="memoryFilesSummary">${memoryFileUsageSummary()}</p><div id="memoryFilesHelp"></div><div id="memoryFilesStatus"></div><div id="memoryFilesContent"></div><div id="memoryFilesActions"></div></div>`,footer:`<button class="button ghost" data-action="close-modal">${text('关闭','Close')}</button>`,context:{kind:'memory-files'},dismissOnBackdrop:false},true);
 }
 const help=document.getElementById('memoryFilesHelp');
 if(help.memoryLanguage!==state.lang){help.innerHTML=renderMemoryFileHelp();help.memoryLanguage=state.lang;}
 // Keep unchanged DOM (including focus and scroll) during asynchronous reads.
 for(const [id,html] of Object.entries({memoryFilesAgent:agent,memoryFilesStatus:status,memoryFilesContent:files,memoryFilesActions:actions})){
  const el=document.getElementById(id);
  if(el.memoryHTML!==html){el.innerHTML=html;el.memoryHTML=html;}
 }
 // Language changes also update the stable shell without replacing the list.
 const tabs=document.querySelector('.memory-tabs');
 for(const [action,label] of [['memory-settings-tab',text('记忆设置','Memory settings')],['memory-open-files',text('我的记忆','My memories')]])tabs.querySelector(`[data-action="${action}"]`).textContent=label;
 tabs.setAttribute('aria-label',text('长期记忆页面','Long-term memory pages'));
 document.getElementById('modalTitle').textContent=text('长期记忆','Long-term memory');
 document.getElementById('memoryFilesSummary').textContent=memoryFileUsageSummary();
 document.querySelector('#modalFooter [data-action="close-modal"]').textContent=text('关闭','Close');
 for(const el of document.querySelectorAll('#modalBody button,#modalBody select,#modalFooter button'))el.disabled=memoryBusy()||el.dataset.memoryReadOnly==='true';
 document.getElementById('memoryFilesContent').setAttribute('aria-busy',pending?'true':'false');
 applyIcons();applyEnglishUI(document.getElementById('modal'));
}
async function editMemoryFile(name){
 if(memoryBusy())return;
 state.longMemoryBusy=true;state.memoryFiles.reading=true;state.memoryFiles.showLoading=false;state.memoryFiles.error='';renderMemoryFiles();
 const loadingTimer=setTimeout(()=>{if(state.memoryFiles.reading){state.memoryFiles.showLoading=true;renderMemoryFiles();}},180);
 let loaded=false;
 try{
  const r=await memoryRequest('/api/v1/openclaw/long-memory/files?agent='+encodeURIComponent(state.memoryFiles.agent)+'&path='+encodeURIComponent(name));
  state.memoryEdit={...r[0],originalPath:r[0].path,originalContent:r[0].content};loaded=true;
 }catch(e){state.memoryFiles.error=e.code||'MEMORY_OPERATION_FAILED';}
 finally{clearTimeout(loadingTimer);state.longMemoryBusy=false;state.memoryFiles.reading=false;if(loaded)renderMemoryEditor();else renderMemoryFiles();}
}
function renderMemoryExamples(){
 const examples=[
  [text('个人偏好','Personal preferences'),text('我喜欢清淡口味，不吃香菜，旅行时偏好安静的住宿环境。','I prefer lightly seasoned food, do not eat cilantro, and prefer quiet accommodation when traveling.')],
  [text('工作背景','Work background'),text('我负责电动自行车出口业务，主要关注德国市场。','I manage electric bicycle exports, primarily focusing on the German market.')],
  [text('业务约定','Business conventions'),text('报价默认使用美元，尺寸默认使用毫米。','Use US dollars for quotations and millimeters for dimensions by default.')],
  [text('长期项目','Ongoing projects'),text('当前正在准备德国展会，目标客户为当地经销商。','I am preparing for a trade show in Germany, targeting local dealers.')],
 ];
 return `<details class="settings-disclosure" data-settings-detail="memory-examples" ${state.memoryView?.['memory-examples']?'open':''}><summary>${text('查看示例','View examples')}</summary>
  <p>${text('填写希望 AI 长期记住的信息，建议每条写一件事。不要填写密码、API Key 等敏感信息。','Enter information you want AI to remember over time, preferably one fact per item. Do not include passwords, API keys, or other sensitive information.')}</p>
  ${examples.map(([label,example])=>`<p><strong>${label}：</strong>${example}</p>`).join('')}
  <p>${text('修改已有偏好时，请直接更新原内容，避免同时保留互相矛盾的要求。保存后用于后续回答，当前问题中的明确要求优先。','When changing an existing preference, update the original entry to avoid conflicting instructions. Saved information is used in later answers; explicit instructions in the current request take precedence.')}</p>
  <p>${text('示例仅供参考，不会自动保存到你的记忆中。','Examples are for reference only and are not automatically saved to your memories.')}</p></details>`;
}
function renderMemoryEditor(){const d=state.memoryEdit,disabled=memoryBusy()?'disabled':'';openMemoryModal({title:text('编辑记忆','Edit memory'),body:`<div class="long-memory-layout"><label class="form-field"><span>${text('记忆内容','Memory content')}</span><textarea id="memoryEditContent" class="textarea" rows="10" placeholder="${escapeAttr(text('填写需要长期记住的偏好或重要信息。','Enter preferences or important information to remember.'))}" ${disabled}>${escapeHTML(d.content||'')}</textarea></label>${renderMemoryExamples()}<details class="settings-disclosure" data-settings-detail="memory-file" ${state.memoryView?.['memory-file']?'open':''}><summary>${text('文件名与位置','File name and location')}</summary><label class="form-field"><span>${text('记忆文件名','Memory file name')}</span><input id="memoryEditPath" class="input" value="${escapeAttr(d.path||'MEMORY.md')}" ${d.revision!=='missing'||memoryBusy()?'disabled':''}><small>${text('主要记忆使用 MEMORY.md，其他文件使用 memory/ 下的 .md 文件。','Use MEMORY.md for the main memory, or a .md file under memory/ for other notes.')}</small></label></details></div>${d.error?`<div class="long-memory-status" data-tone="error" role="alert">${escapeHTML(memoryMessage(d.error))}</div>`:''}`,footer:`<button class="button ghost" data-action="memory-open-files" ${disabled}>${text('返回','Back')}</button>${d.revision!=='missing'?`<button class="button warning" data-action="memory-delete-file" ${disabled}>${text('删除','Delete')}</button>`:''}<button class="button primary" data-action="memory-write-file" ${disabled}>${text('保存','Save')}</button>`,context:{kind:'memory-editor'},dismissOnBackdrop:false});}
async function saveMemoryFile(remove=false){if(memoryBusy())return;const d=state.memoryEdit;d.path=document.getElementById('memoryEditPath').value;d.content=document.getElementById('memoryEditContent').value;if(!remove&&new TextEncoder().encode(d.content).length>262144){d.error='MEMORY_FILE_TOO_LARGE';renderMemoryEditor();return;}if(remove&&!window.confirm(text('确定删除这份记忆？','Delete this memory file?')))return;state.longMemoryBusy=true;d.error='';renderMemoryEditor();let ok=false;try{await memoryRequest('/api/v1/openclaw/long-memory/files',{method:remove?'DELETE':'PUT',body:JSON.stringify({agent:state.memoryFiles.agent,path:d.path,content:remove?'':d.content,revision:d.revision})});ok=true;toast(text('记忆已更新','Memory updated'),text('后台按原有机制更新索引。','The index updates through the existing background mechanism.'),'success');}catch(e){d.error=e.code||'MEMORY_OPERATION_FAILED';}finally{state.longMemoryBusy=false;if(ok){state.memoryEdit=null;await openMemoryFiles();}else renderMemoryEditor();}}
document.addEventListener('change',event=>{if(event.target.id==='memoryFileAgent'){void openMemoryFiles(event.target.value);return;}if(state.modalContext?.kind!=='long-memory'||memoryBusy()||memoryJobRunning()||memorySubmissionPending())return;if(!['memoryEnabled','memoryProvider','memoryCredential'].includes(event.target.id))return;const previous=state.longMemoryDraft.provider;captureMemoryDraft();const d=state.longMemoryDraft;d.error='';if(previous!==d.provider){d.model=memoryDefaultModel(d.provider);d.baseUrl=memoryDefaultURL(d.provider);d.apiKey='';d.credentialProvider='';}renderLongMemoryModal();});

function captureMemoryEditor(){if(state.modalContext?.kind==='memory-editor'&&state.memoryEdit){for(const id of ['memory-examples','memory-file']){const el=document.querySelector(`[data-settings-detail="${id}"]`);if(el)(state.memoryView ||= {})[id]=el.open;}state.memoryEdit.content=document.getElementById('memoryEditContent')?.value||'';state.memoryEdit.path=document.getElementById('memoryEditPath')?.value||state.memoryEdit.path;}}

function confirmMemoryDiscard(){if(state.modalContext?.kind!=='memory-editor'||!state.memoryEdit)return true;captureMemoryEditor();const d=state.memoryEdit;if(d.content===(d.originalContent||'')&&d.path===(d.originalPath||'MEMORY.md'))return true;return window.confirm(text('记忆内容尚未保存，是否放弃修改？取消可继续编辑。','Discard unsaved memory changes? Cancel to continue editing.'));}

// Disclosure state belongs to this dialog only, never to saved configuration.
document.addEventListener('toggle',event=>{const id=event.target?.dataset?.settingsDetail;if(event.target.isConnected&&id?.startsWith('memory-')&&['long-memory','memory-editor','memory-files'].includes(state.modalContext?.kind))(state.memoryView ||= {})[id]=event.target.open;},true);
