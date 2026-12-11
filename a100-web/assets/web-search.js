// Search settings own their draft and credential; model dialogs never share it.
function webSearchProviderName(id) {
  return ({brave:'Brave Search',gemini:'Gemini (Google Search)',minimax:'MiniMax Search','parallel-free':'Parallel Free',duckduckgo:'DuckDuckGo',openai:text('OpenAI 原生搜索','OpenAI native search')})[id] || id || text('未选择搜索服务','No search service selected');
}
function freeWebSearchProvider(id) {
  return id==='parallel-free'||id==='duckduckgo';
}
function webSearchDefaultModelName(settings=state.webSearch) {
  const model=settings?.native?.model||'';
  return model.includes('/')?model.slice(model.indexOf('/')+1):model;
}
function webSearchMessage(code) {
  if(code==='SEARCH_NATIVE_MODEL_REQUIRED') {
    const model=webSearchDefaultModelName();
    return model
      ? text(`当前默认模型为 ${model}，无法使用 OpenAI 原生搜索。请选择其他搜索服务。`,`The current default model is ${model} and cannot use OpenAI native search. Choose another search service.`)
      : text('尚未配置默认模型。使用 OpenAI 原生搜索需先设置兼容的 OpenAI 默认模型，或选择其他搜索服务。','No default model is configured. Set a compatible OpenAI default model to use OpenAI native search, or choose another search service.');
  }
  const messages = {
    SEARCH_NATIVE_ROUTE_UNSUPPORTED:['当前模型接入地址或协议不支持 OpenAI 原生搜索，请改用独立搜索提供商。','The current model endpoint or protocol does not support OpenAI native search. Choose an independent search provider.'],
    SEARCH_NATIVE_CONFIGURED:['配置检查通过；尚未验证网页搜索、账户权限或额度。请在聊天中提出需要联网的问题验证。','Configuration check passed; web search, account access and quota have not been verified. Test with a question requiring web search in chat.'],
    SEARCH_CONFIG_UNAVAILABLE:['无法读取搜索配置，请检查本地配置文件。','Cannot read search settings. Check the local configuration file.'],
    SEARCH_CONFIG_CONFLICT:['搜索配置已变更，请重新读取后再操作。','Search settings changed. Reload them before continuing.'],
    SEARCH_DISABLE_CONFIRM_REQUIRED:['请先确认关闭网页搜索的影响。','Confirm the impact before disabling web search.'],
    SEARCH_INVALID_CONFIG:['搜索配置无效，请检查提供商和接入区域。','Invalid search settings. Check the provider and region.'],
    SEARCH_INVALID_KEY:['API Key 格式无效，请检查后重试。','Invalid API key format. Check it and try again.'],
    SEARCH_MODEL_CREDENTIAL_UNAVAILABLE:['对应模型密钥无法复用，请重新读取配置，或输入其他 API Key。','The matching model key cannot be reused. Reload settings or enter another API key.'],
    SEARCH_PROVIDER_REQUIRED:['请选择搜索服务。','Select a search service.'],
    SEARCH_KEY_REQUIRED:['请选择已配置的模型密钥，或输入搜索 API Key。','Use a configured model key or enter a search API key.'],
    SEARCH_PROVIDER_UNAVAILABLE:['当前安装缺少该搜索提供商插件，请选择可用提供商。','This installation lacks the search provider plugin. Choose an available provider.'],
    SEARCH_PROVIDER_DISABLED:['搜索提供商插件被 OpenClaw 禁用，请先在 OpenClaw 中检查插件设置。','The search provider plugin is disabled by OpenClaw. Check its plugin settings first.'],
    SEARCH_SAVE_UNCONFIRMED:['未能确认保存结果，请重新读取配置后再操作，不要重复提交。','Could not confirm the save. Reload settings before trying again; do not resubmit blindly.'],
    SEARCH_DISABLED:['网页搜索已关闭。','Web search is disabled.'],
    SEARCH_TOOL_UNAVAILABLE:['搜索工具不可用或被工具权限限制，请检查 OpenClaw 插件和工具设置。','The search tool is unavailable or restricted. Check OpenClaw plugins and tool permissions.'],
    SEARCH_AUTH:['搜索服务鉴权或权限不足，请检查 API Key 和搜索权限。','Search authentication or access failed. Check the API key and search permissions.'],
    SEARCH_QUOTA:['搜索服务额度不足或触发限流，请检查账户或稍后重试。','Search quota or rate limit reached. Check your account or retry later.'],
    SEARCH_NETWORK:['无法连接搜索服务，请检查网络和代理设置。','Cannot connect to the search service. Check network and proxy settings.'],
    SEARCH_REGION:['搜索服务不支持当前接入地区，请检查服务的地区限制。','Search is unavailable in the current region. Check the service’s regional restrictions.'],
    SEARCH_PARAMETERS:['搜索服务未接受测试参数，请检查提供商适配和配置。','The search service rejected the test parameters. Check provider compatibility and settings.'],
    SEARCH_TEST_FAILED:['搜索测试失败，请检查搜索 API Key、权限、额度及网络连接。','Search test failed. Check the search API key, permissions, quota and network connection.'],
    SEARCH_FREE_TEST_FAILED:['免费搜索暂不可用，请检查网络或稍后重试。','Free search is temporarily unavailable. Check the network or try again later.'],
    SEARCH_DUCKDUCKGO_CHALLENGE:['DuckDuckGo 要求人机验证，当前无法自动搜索。请稍后重试，或选择其他搜索提供商。','DuckDuckGo requires human verification and cannot complete automated searches. Try again later or choose another search provider.'],
    SEARCH_TEST_TIMEOUT:['搜索测试超时，请检查网络连接后重试。','Search test timed out. Check the network connection and try again.'],
    SEARCH_PROVIDER_MISMATCH:['实际搜索提供商与指定配置不一致，请等待配置生效后重新测试。','The actual search provider differs from the selected provider. Wait for settings to apply and test again.'],
  };
  return messages[code] ? text(...messages[code]) : '';
}
function webSearchErrorMessage(error) {
  return webSearchMessage(error?.code) || (error?.name==='AbortError'
    ? text('请求超时，请重新读取配置确认当前状态。','Request timed out. Reload settings to confirm the current state.')
    : error?.message || text('操作失败，请重试。','Operation failed. Try again.'));
}
function webSearchTestText(result) {
  if(result?.status==='configured')return webSearchMessage(result.code);
  if (result?.status==='success') return text('测试成功','Test passed')+' · '+webSearchProviderName(result.provider);
  if (result?.status==='failed') return webSearchMessage(result.code) || webSearchMessage('SEARCH_TEST_FAILED');
  return text('尚未测试','Not tested');
}
async function webSearchRequest(path,options={}) {
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),options.method?95000:8000);
  try { return await apiFetch(path,{...options,signal:controller.signal}); }
  finally { clearTimeout(timer); }
}
async function loadWebSearchSettings(force=false) {
  if (state.webSearchPromise) return state.webSearchPromise;
  if (state.webSearch && !force) return state.webSearch;
  state.webSearchPromise=(async()=>{
    try {
      state.webSearch=await webSearchRequest('/api/v1/openclaw/web-search');
      state.webSearchError='';
      return state.webSearch;
    } catch(error) { state.webSearchError=error; return null; }
    finally {
      state.webSearchPromise=null;
      if(state.page==='settings')renderPage();
    }
  })();
  return state.webSearchPromise;
}
function renderWebSearchRow() {
  const settings=state.webSearch;
  const summary=state.webSearchError?webSearchErrorMessage(state.webSearchError):!settings?text('正在读取配置','Loading settings'):
    (settings.enabled?text('已启用','Enabled'):text('已关闭','Disabled'))+' · '+(settings.mode==='auto'?text('待配置搜索服务','Search service setup required'):webSearchProviderName(settings.provider));
  return `<div class="setting-row"><span class="setting-icon">${icon('search')}</span><div class="setting-copy"><strong>${text('网页搜索','Web search')}</strong><span>${escapeHTML(summary)}</span><small class="setting-inline-help">${text('聊天、通道和邮箱智能体共用；关闭后仍可读取指定网址及使用其他联网工具。','Shared by chat, channels and Email Agent. Reading specific URLs and other online tools remains available when disabled.')}</small></div><button class="button small" data-action="open-web-search" ${state.webSearchBusy?'disabled':''}>${icon('settings-2')}${text('配置','Configure')}</button></div>`;
}
function setWebSearchDraft(settings) {
  const provider=settings.mode==='pinned'?settings.provider:'';
  const credential=settings.modelCredentials?.[provider];
  const reuse=Boolean(credential?.reusable&&!settings.configured?.[provider]);
  state.webSearchView={};
  state.webSearchDraft={enabled:settings.enabled,mode:settings.mode==='native'?'native':'pinned',provider,region:reuse?credential.region:settings.region||'global',customRegion:settings.region||'global',apiKey:'',useModelCredentials:reuse,revision:settings.revision,error:null,confirming:false,saved:false};
}
async function openWebSearchSettings() {
  if (state.webSearchBusy) return;
  const settings=await loadWebSearchSettings(true);
  if(!settings) { toast(text('搜索配置读取失败','Could not load search settings'),webSearchErrorMessage(state.webSearchError),'warning');return; }
  setWebSearchDraft(settings);
  renderWebSearchModal();
}
function captureWebSearchDraft() {
  const draft=state.webSearchDraft;
  if(!draft || draft.confirming || state.modalContext?.kind!=='web-search')return;
  const enabled=document.getElementById('webSearchEnabled');
  if(!enabled)return;
  draft.enabled=enabled.checked;
  const selection=document.getElementById('webSearchProvider')?.value;
  if(selection==='__native')draft.mode='native';
  else if(selection!==undefined){draft.mode='pinned';draft.provider=selection;}
  draft.region=document.getElementById('webSearchRegion')?.value||draft.region;
  const reuse=document.getElementById('webSearchReuseModel');
  if(reuse)draft.useModelCredentials=reuse.checked;
  const key=document.getElementById('webSearchKey');
  if(key)draft.apiKey=key.value;
}
function webSearchDirty() {
  const d=state.webSearchDraft,s=state.webSearch;
  if(!d||!s)return true;
  if(d.enabled!==s.enabled)return true;
  if(!d.enabled)return false;
  if(d.mode!==s.mode)return true;
  return d.mode==='pinned'&&(d.useModelCredentials||d.provider!==s.provider||Boolean(d.apiKey.trim())||(d.provider==='minimax'&&d.region!==s.region));
}
function webSearchNativeDetails(settings) {
  const native=settings.native||{};
  const model=webSearchDefaultModelName(settings)||text('未配置','Not configured');
  const current=`<p class="settings-brief">${text('当前默认模型：','Current default model: ')}${escapeHTML(model)}</p>`;
  if(!native.compatible)return current;
  const auth=({api_key:'API Key',oauth:'ChatGPT/Codex',automatic:text('由 OpenClaw 选择已配置凭据','OpenClaw selects configured credentials'),runtime:text('由 Gateway 解析凭据','Credentials resolved by Gateway'),unconfigured:text('尚未确认','Not confirmed')})[native.authMode]||text('尚未确认','Not confirmed');
  return `${current}<p class="settings-brief">${text('使用当前 OpenAI 模型，无需另填密钥。','Uses the current OpenAI model; no extra key needed.')}</p><details class="settings-disclosure" data-settings-detail="search-native" ${state.webSearchView?.['search-native']?'open':''}><summary>${text('查看认证方式','Authentication method')}</summary><p>${escapeHTML(auth)}</p></details>`;
}
function webSearchSavedResultText(result,native=false) {
  if(result?.status==='failed')return (native?text('配置已保存，但检查失败：','Settings saved, but the configuration check failed: '):text('配置已保存，但搜索测试失败：','Settings saved, but the search test failed: '))+webSearchTestText(result);
  if(result?.status==='configured')return text('配置已保存。','Settings saved. ')+webSearchTestText(result);
  if(result?.status==='success')return text('配置已保存，','Settings saved. ')+webSearchTestText(result);
  return webSearchTestText(result);
}
function webSearchSaveLabel(d) {
  return !d.enabled?text('保存','Save'):d.mode==='native'?text('保存并检查','Save and check'):text('保存并测试','Save and test');
}
// Presentation only: saves and tests still use the existing request sequence.
function renderWebSearchStatus() {
  const d=state.webSearchDraft,s=state.webSearch;
  let tone='neutral',symbol='info',message='',detail='';
  if(state.webSearchBusy) {
    tone='info';symbol='loader-circle';
    message=state.webSearchBusy==='test'
      ? (d.mode==='native'?text('正在检查配置…','Checking configuration…'):text('正在测试搜索…','Testing search…'))
      : text('正在保存配置…','Saving settings…');
  } else if(d.error) {
    tone='error';symbol='circle-alert';
    message=webSearchErrorMessage(d.error);
    if(d.error.saved)detail=text('配置已保存。','Settings saved.');
  } else if(d.enabled&&d.mode==='pinned'&&!d.provider) {
    tone='info';message=webSearchMessage('SEARCH_PROVIDER_REQUIRED');
  } else if(webSearchDirty()) {
    tone='info';message=text('修改尚未保存','Unsaved changes');
  } else if(!s.enabled) {
    message=webSearchMessage('SEARCH_DISABLED');
  } else if(s.test?.status==='success') {
    tone='success';symbol='circle-check';message=text('测试通过','Test passed');
  } else if(s.test?.status==='configured') {
    tone='warning';symbol='triangle-alert';message=text('配置检查通过，实际搜索尚未验证','Configuration checked; search not yet verified');
  } else if(s.test?.status==='failed') {
    tone='error';symbol='circle-alert';message=webSearchTestText(s.test);if(d.saved)detail=d.mode==='native'?text('配置已保存。','Settings saved.'):text('配置已保存，测试未通过。','Settings saved; the search test did not pass.');
  } else {
    message=text('尚未测试','Not tested');
  }
  if(d.enabled&&d.mode==='native'&&s.native?.code&&!state.webSearchBusy){tone='error';symbol='circle-alert';message=webSearchMessage(s.native.code);}

  return `<div class="long-memory-status" data-tone="${tone}" role="${tone==='error'?'alert':'status'}" aria-live="polite"><span class="long-memory-status-icon ${state.webSearchBusy?'is-loading':''}" aria-hidden="true">${icon(symbol)}</span><div><strong>${escapeHTML(message)}</strong>${detail?`<p>${escapeHTML(detail)}</p>`:''}</div></div>${d.error&&['SEARCH_CONFIG_CONFLICT','SEARCH_SAVE_UNCONFIRMED'].includes(d.error.code)?`<div class="web-search-status-actions"><button class="button" data-action="reload-web-search" ${state.webSearchBusy?'disabled':''}>${text('重新读取配置','Reload settings')}</button></div>`:''}`;
}
function renderWebSearchModal() {
  const d=state.webSearchDraft,s=state.webSearch;
  if(!d||!s)return;
  const busy=Boolean(state.webSearchBusy),disabled=busy?'disabled':'';
  let body,footer;
  if(d.confirming) {
    body=`<div class="web-search-layout"><div class="long-memory-status" data-tone="warning"><span class="long-memory-status-icon" aria-hidden="true">${icon('triangle-alert')}</span><div><strong>${text('关闭后，聊天、通道和邮箱智能体将无法通过内置搜索获取最新网络信息；已有聊天记录和普通问答仍可使用。','After disabling, chat, channels and Email Agent cannot use built-in search for current web information. Existing chat history and ordinary questions remain available.')}</strong><p>${text('读取指定网页及其他联网工具不受此开关控制。已开始的搜索可能仍会完成。','Reading specific web pages and other online tools is unaffected. Searches already in progress may still finish.')}</p></div></div></div>`;
    footer=`<button class="button ghost" data-action="cancel-disable-web-search" ${disabled}>${text('取消','Cancel')}</button><button class="button warning ${busy?'is-loading':''}" data-action="confirm-disable-web-search" ${disabled}>${busy?icon('loader-circle'):''}${text('确认关闭','Disable web search')}</button>`;
  } else {
    const available=s.available||{};
    const supported=['parallel-free','gemini','minimax','brave'];
    if(d.provider&&d.provider!=='duckduckgo'&&!supported.includes(d.provider))supported.unshift(d.provider);
    const selected=d.mode==='native'?'__native':d.provider;
    const nativeSuffix=available.openai===false?text(' · 当前安装不可用',' · Unavailable')
      :!s.native?.compatible?(s.native?.code==='SEARCH_NATIVE_MODEL_REQUIRED'?text(' · 需 OpenAI 默认模型',' · Requires an OpenAI default model'):text(' · 当前配置不兼容',' · Incompatible with current settings')):'';
    // Preserve a saved selection without offering the hidden service in the menu.
    const existingHidden=selected==='duckduckgo'?`<option value="duckduckgo" selected hidden disabled>DuckDuckGo</option>`:'';
    const options=`<option value="" disabled ${!selected?'selected':''}>${text('请选择搜索服务','Select a search service')}</option>`+existingHidden+supported.map(id=>{
      const free=freeWebSearchProvider(id)?' · '+text('免费，无需密钥','Free, no key'):'';
      const suffix=available[id]===false?' · '+text('当前安装不可用','Unavailable'):!['brave','gemini','minimax','parallel-free','duckduckgo'].includes(id)?' · '+text('现有配置','Existing configuration'):'';
      return `<option value="${escapeAttr(id)}" ${selected===id?'selected':''} ${available[id]===false&&selected!==id?'disabled':''}>${escapeHTML(webSearchProviderName(id)+free+suffix)}</option>`;
    }).join('')+`<option value="__native" ${selected==='__native'?'selected':''} ${available.openai===false||!s.native?.compatible?'disabled':''}>${text('OpenAI 原生搜索','OpenAI native search')}${nativeSuffix}</option>`;
    const pinned=d.enabled&&d.mode==='pinned';
    const reusable=s.modelCredentials?.[d.provider]?.reusable;
    const reuse=reusable&&d.useModelCredentials;
    const managed=['brave','gemini','minimax'].includes(d.provider)&&available[d.provider]!==false;
    const savedKey=!!s.configured?.[d.provider];
    const keyInput=`<label class="form-field full"><span>${text('API 密钥','API Key')}</span><input id="webSearchKey" class="input" type="password" autocomplete="new-password" value="${escapeAttr(d.apiKey)}" placeholder="${escapeAttr(savedKey?text('留空保留现有密钥','Leave blank to keep current key'):text('输入 API Key','Enter API key'))}" ${disabled}></label>`;
    const credentials=managed?`${reuse?`<p class="settings-brief">${icon('key-round')}${text('使用已配置的模型密钥','Using the configured model key')}</p>`:savedKey&&!d.apiKey?`<p class="settings-brief">${icon('key-round')}${text('密钥已配置','Key configured')}</p>`:''}
      ${(reuse||savedKey)&&!d.apiKey?`<details class="settings-disclosure" data-settings-detail="search-key" ${state.webSearchView?.['search-key']?'open':''}><summary>${text('修改密钥','Change key')}</summary>`:''}
      ${reusable?`<label class="settings-check"><input id="webSearchReuseModel" name="webSearchCredentialSource" type="radio" ${reuse?'checked':''} ${disabled}>${text('使用已配置的模型密钥','Use configured model key')}</label><label class="settings-check"><input id="webSearchCustomKey" name="webSearchCredentialSource" type="radio" ${!reuse?'checked':''} ${disabled}>${text('输入其他 API Key','Enter another API key')}</label>`:''}
      ${reuse?'':keyInput}
      ${(reuse||savedKey)&&!d.apiKey?'</details>':''}`:'';
    const help=d.mode==='native'?text('只检查配置；请在聊天中验证实际搜索。','Checks configuration only; verify actual search in chat.')
      :freeWebSearchProvider(d.provider)?text('免费，无需密钥；服务可能限流或暂时不可用。','Free, no key required; service limits or temporary outages may occur.')
      :d.provider==='brave'?text('需要 Brave 搜索专用密钥，测试可能产生费用。','Requires a Brave Search key; testing may incur charges.')
      :d.provider==='minimax'?text('需要具有搜索权限的密钥，测试可能产生费用。','Requires a key with search access; testing may incur charges.')
      :text('可使用兼容的 Gemini 密钥，测试可能产生费用。','Accepts a compatible Gemini key; testing may incur charges.');
    body=`<div class="long-memory-layout web-search-layout">
      <label class="long-memory-toggle settings-check"><input id="webSearchEnabled" type="checkbox" ${d.enabled?'checked':''} ${disabled}>${text('启用联网搜索','Enable web search')}</label>
      <div class="form-grid">
        <label class="form-field full"><span>${text('搜索服务','Search service')}</span><select class="input" id="webSearchProvider" ${disabled} ${!d.enabled?'disabled':''}>${options}</select></label>
        ${pinned?credentials:d.enabled&&d.mode==='native'?webSearchNativeDetails(s):''}
        ${pinned&&d.provider==='minimax'?`<label class="form-field full"><span>${text('密钥接入区域','Key region')}</span><select class="input" id="webSearchRegion" ${disabled} ${reuse?'disabled':''}><option value="cn" ${d.region==='cn'?'selected':''}>${text('中国','China')}</option><option value="global" ${d.region==='global'?'selected':''}>${text('国际','International')}</option></select></label>`:''}
      </div>
      ${d.enabled&&(d.mode==='native'?s.native?.compatible:Boolean(d.provider))?`<p class="settings-brief">${escapeHTML(help)}</p>`:''}
      <div id="webSearchCheckStatus">${renderWebSearchStatus()}</div>
      <p class="settings-brief">${text('关闭后仍可读取指定网页。','Specific web pages can still be read when disabled.')}</p>
      <details class="settings-disclosure" data-settings-detail="search-help" ${state.webSearchView?.['search-help']?'open':''}><summary>${text('使用说明','Usage notes')}</summary>
        <p>${text('聊天、通道和邮箱智能体共用此设置；不限制其他联网工具。','Shared by chat, channels and Email Agent; other online tools remain available.')}</p>
        <p>${text('搜索配置独立保存；复用模型密钥时仅复制本次配置，后续修改模型不会覆盖。模型密钥是否具有搜索权限，以测试结果为准。','Search settings are saved independently. Reusing a model key copies it only when saving; later model changes do not overwrite it. The search test verifies whether the key has search access.')}</p>
        ${d.mode==='native'&&s.native?.compatible?`<p>${escapeHTML(webSearchMessage('SEARCH_NATIVE_CONFIGURED'))}</p>`:''}
      </details>
    </div>`;
    footer=`<button class="button ghost" data-action="close-modal" ${disabled}>${text('取消','Cancel')}</button><button class="button primary ${busy?'is-loading':''}" data-action="save-web-search" ${disabled}>${icon(busy?'loader-circle':'check')}${webSearchSaveLabel(d)}</button>`;
  }
  if(d.error&&d.confirming)body+=`<div class="model-warning error" role="alert">${escapeHTML((d.error.saved?(d.error.native?text('配置已保存，但检查失败：','Settings saved, but the configuration check failed: '):text('配置已保存，但搜索测试失败：','Settings saved, but the search test failed: ')):text('保存失败：','Save failed: '))+webSearchErrorMessage(d.error))}</div>${['SEARCH_CONFIG_CONFLICT','SEARCH_SAVE_UNCONFIRMED'].includes(d.error.code)?`<button class="button" data-action="reload-web-search" ${disabled}>${text('重新读取配置','Reload settings')}</button>`:''}`;
  openModal({title:d.confirming?text('关闭网页搜索？','Disable web search?'):text('网页搜索','Web search'),body,footer,context:{kind:'web-search'},dismissOnBackdrop:false});
}
async function reloadWebSearchDraft() {
  if(state.webSearchBusy)return;
  const result=await loadWebSearchSettings(true);
  if(result)setWebSearchDraft(result);
  else if(state.webSearchDraft)state.webSearchDraft.error=state.webSearchError;
  renderWebSearchModal();
}
async function saveWebSearchSettings(confirmDisable=false) {
  if(state.webSearchBusy||!state.webSearchDraft)return;
  captureWebSearchDraft();
  const d=state.webSearchDraft;
  d.error=null;
  if(d.enabled&&d.mode==='pinned'&&!d.provider){d.error={code:'SEARCH_PROVIDER_REQUIRED'};renderWebSearchModal();return;}
  if(d.enabled&&d.mode==='native'&&state.webSearch.native?.code){d.error={code:state.webSearch.native.code};renderWebSearchModal();return;}
  if(!d.enabled&&state.webSearch.enabled&&!confirmDisable) {d.confirming=true;renderWebSearchModal();return;}
  if(d.enabled&&d.mode==='pinned'&&!d.useModelCredentials&&!d.apiKey.trim()&&!state.webSearch.configured?.[d.provider]&&state.webSearch.available?.[d.provider]!==false&&['gemini','minimax','brave'].includes(d.provider)) {
    d.error={code:'SEARCH_KEY_REQUIRED'};renderWebSearchModal();return;
  }
  state.webSearchBusy='save';renderWebSearchModal();
  let saved=false,native=false;
  try {
    const result=await webSearchRequest('/api/v1/openclaw/web-search',{method:'PUT',body:JSON.stringify({enabled:d.enabled,mode:d.mode,provider:d.mode==='native'?'openai':d.provider,region:d.region,apiKey:d.enabled&&d.mode==='pinned'&&!freeWebSearchProvider(d.provider)?d.apiKey:'',revision:d.revision,confirmDisable,useModelCredentials:Boolean(d.enabled&&d.mode==='pinned'&&d.useModelCredentials),modelRevision:state.webSearch.modelCredentials?.[d.provider]?.revision||''})});
    state.webSearch=result;
    setWebSearchDraft(result);
    saved=true;native=result.mode==='native';
    state.webSearchDraft.saved=true;
    if(!result.enabled) {
      toast(text('搜索配置已保存','Search settings saved'),text('网页搜索已关闭。','Web search is disabled.'),'success');
      return;
    }
    // Hold the same UI lock across both requests. The test must use the
    // server-returned revision, not the draft revision or unsaved credentials.
    state.webSearch.test={status:'untested'};
    state.webSearchBusy='test';renderWebSearchModal();
    const tested=await webSearchRequest('/api/v1/openclaw/web-search/test',{method:'POST',body:JSON.stringify({revision:result.revision})});
    state.webSearch.test=tested;
    const ok=['success','configured'].includes(tested.status);
    toast(ok?(native?text('配置已保存并检查','Settings saved and checked'):text('配置已保存并测试成功','Settings saved and test passed')):text('配置已保存，但验证未通过','Settings saved, but verification failed'),webSearchSavedResultText(tested,native),ok?'success':'warning');
  } catch(error) {
    if(saved) {
      const code=error?.name==='AbortError'?'SEARCH_TEST_TIMEOUT':error?.code;
      state.webSearchDraft.error={code,message:error?.message,saved:true,native};
      // Never retain a previous successful test after a transport failure.
      state.webSearch.test={status:'untested'};
    } else d.error=error;
  }
  finally {state.webSearchBusy='';renderWebSearchModal();if(state.page==='settings')renderPage();}
}
document.addEventListener('change',event=>{
  if(state.modalContext?.kind!=='web-search'||state.webSearchBusy)return;
  if(!['webSearchEnabled','webSearchProvider','webSearchRegion','webSearchReuseModel','webSearchCustomKey'].includes(event.target.id))return;
  const previous=state.webSearchDraft.provider;
  const previousReuse=state.webSearchDraft.useModelCredentials,previousRegion=state.webSearchDraft.region;
  captureWebSearchDraft();
  const draft=state.webSearchDraft,credential=state.webSearch.modelCredentials?.[draft.provider];
  if(previous!==draft.provider||event.target.id==='webSearchProvider') {
    draft.apiKey='';
    draft.useModelCredentials=draft.mode==='pinned'&&Boolean(credential?.reusable&&!state.webSearch.configured?.[draft.provider]);
    draft.region=state.webSearch.region||'global';
    draft.customRegion=draft.region;
    state.webSearchView['search-key']=false;
  } else if(draft.useModelCredentials&&!previousReuse) {
    draft.customRegion=previousRegion;
  } else if(previousReuse&&!draft.useModelCredentials) {
    draft.region=draft.customRegion||'global';
  }
  if(draft.useModelCredentials) {draft.apiKey='';draft.region=credential.region;}
  state.webSearchDraft.error=null;
  state.webSearchDraft.saved=false;
  renderWebSearchModal();
});
document.addEventListener('input',event=>{
  if(event.target.id!=='webSearchKey'||state.modalContext?.kind!=='web-search'||state.webSearchBusy)return;
  captureWebSearchDraft();
  state.webSearchDraft.error=null;
  state.webSearchDraft.saved=false;
  const status=document.getElementById('webSearchCheckStatus');
  if(status){status.innerHTML=renderWebSearchStatus();applyIcons();}
});

// Remember disclosure state across a render or language change, never in configuration.
document.addEventListener('toggle',event=>{
 const id=event.target?.dataset?.settingsDetail;
 if(event.target.isConnected&&id?.startsWith('search-')&&state.modalContext?.kind==='web-search'){
  (state.webSearchView ||= {})[id]=event.target.open;
 }
},true);
