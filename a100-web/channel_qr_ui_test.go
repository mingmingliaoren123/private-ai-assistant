package main

import (
	"os"
	"strings"
	"testing"
)

func TestWeComDuplicateConnectionIsVisibleInChannelUI(t *testing.T) {
	raw, err := os.ReadFile("assets/app.js")
	if err != nil {
		t.Fatalf("read frontend source: %v", err)
	}
	source := string(raw)
	for _, check := range []string{
		"await refreshChannelStatus('wecom')",
		"const weComConflict = channel.id === 'wecom' && channel.lastError",
		"channel==='wecom' && info?.lastError && !isChannelNoiseError(info.lastError)",
	} {
		if !strings.Contains(source, check) {
			t.Errorf("WeCom duplicate connection UI is missing %q", check)
		}
	}
}

func TestGatewayControlUnavailableIsShownAsAStableError(t *testing.T) {
	raw, err := os.ReadFile("assets/app.js")
	if err != nil {
		t.Fatalf("read frontend source: %v", err)
	}
	source := string(raw)
	for _, check := range []string{
		"gatewayState === 'degraded'",
		"Gateway 控制连接未恢复",
		"OPENCLAW_CONTROL_UNAVAILABLE",
	} {
		if !strings.Contains(source, check) {
			t.Errorf("frontend Gateway control-plane state is missing %q", check)
		}
	}
}

func TestChannelQRModalCloseGuardCoversUserClosePaths(t *testing.T) {
	source, err := os.ReadFile("assets/app.js")
	if err != nil {
		t.Fatalf("read frontend source: %v", err)
	}
	js := string(source)
	checks := []string{
		"function requestCloseModal()",
		"'close-modal':requestCloseModal",
		"if(e.target===e.currentTarget)requestCloseModal()",
		"if (!document.getElementById('modalBackdrop').hidden)",
		"requestCloseModal();\n      return;",
		"Boolean(state.channelQR?.finalizing)",
		"state.modalContext?.kind === 'channel-qr'",
	}
	for _, check := range checks {
		if !strings.Contains(js, check) {
			t.Errorf("frontend QR close protection is missing %q", check)
		}
	}
}

func TestChannelQRRequestsIgnoreResponsesAfterModalCloses(t *testing.T) {
	source, err := os.ReadFile("assets/app.js")
	if err != nil {
		t.Fatalf("read frontend source: %v", err)
	}
	js := string(source)
	if got := strings.Count(js, "if (!channelQRModalActive(channel, modalToken)) return;"); got < 4 {
		t.Fatalf("frontend has %d stale QR response guards, want at least 4", got)
	}
	if !strings.Contains(js, "void loadOpenClawChannels(true).catch(()=>null)") {
		t.Fatal("closing a QR modal must refresh the channel account state")
	}
}

func TestWhatsAppAlreadyLinkedDoesNotStartQRPolling(t *testing.T) {
	source, err := os.ReadFile("assets/app.js")
	if err != nil {
		t.Fatalf("read frontend source: %v", err)
	}
	js := string(source)
	checks := []string{
		"const alreadyLinked = isWhatsApp && data.status === 'success' && !data.qrDataUrl && !data.qrUrl;",
		"const pairingConfirmed = isWhatsApp && inProgress && Boolean(data.pairingConfirmed);",
		"text('WhatsApp 已绑定', 'WhatsApp is linked')",
		"if (data.status === 'success') {",
		"text('通道已绑定','Channel already bound')",
	}
	for _, check := range checks {
		if !strings.Contains(js, check) {
			t.Errorf("frontend already-linked handling is missing %q", check)
		}
	}
}

func TestWhatsAppMultiAccountAndRelinkUI(t *testing.T) {
	source, err := os.ReadFile("assets/app.js")
	if err != nil {
		t.Fatalf("read frontend source: %v", err)
	}
	js := string(source)
	checks := []string{
		"text('新账号标识','New account ID')",
		"id=\"whatsappRebindAccount\"",
		"data-action=\"rebind-whatsapp-account\"",
		"async function rebindWhatsAppAccount()",
		"if (isWhatsApp) payload.force = Boolean(options.force);",
		"await saveChannelBinding('whatsapp', { account, force: true });",
		"其他 WhatsApp 账号不受影响。",
		`data-action="start-whatsapp-new-binding"`,
		`'start-whatsapp-new-binding':()=>void saveChannelBinding('whatsapp')`,
		"function setWhatsAppBindingButtonLoading(loading, action = '')",
		"'新账号绑定中', 'Binding new account'",
		"'正在重新绑定', 'Rebinding'",
		"setWhatsAppBindingButtonLoading(true, options.force ? 'rebind-whatsapp-account' : 'start-whatsapp-new-binding')",
		"if (whatsAppBindingButtonLoading) setWhatsAppBindingButtonLoading(false);",
		"if (isQR && installed && !((isWhatsApp || isWeixin) && alreadyBound))",
		"opening this dialog does not generate a QR automatically",
		"const pairingConfirmed = isWhatsApp && inProgress && Boolean(data.pairingConfirmed);",
		"正在保存凭据并建立连接，请勿再次扫码。",
	}
	for _, check := range checks {
		if !strings.Contains(js, check) {
			t.Errorf("frontend WhatsApp multi-account handling is missing %q", check)
		}
	}
	if strings.Contains(js, "检测到已有${localizedChannelName(info||{id:channel})}") || strings.Contains(js, "重新绑定会先退出所选账号并清理其现有凭据") {
		t.Fatal("WhatsApp account field helper notices should not be rendered in the binding modal")
	}
}

func TestBoundWeixinRequiresExplicitRebindAndPendingCloseCancelsSession(t *testing.T) {
	raw, err := os.ReadFile("assets/app.js")
	if err != nil {
		t.Fatalf("read frontend source: %v", err)
	}
	source := string(raw)
	checks := []string{
		`data-action="start-weixin-rebinding"`,
		`'start-weixin-rebinding':()=>void saveChannelBinding('openclaw-weixin')`,
		"if (isQR && installed && !((isWhatsApp || isWeixin) && alreadyBound))",
		"function cancelPendingChannelQR(channel, session)",
		"cancelPendingChannelQR('openclaw-weixin', pendingWeixinQR)",
		"if (!state.channelQR?.sessionId) return '';",
		"if (String(data?.sessionId || '') !== String(sessionID)) return;",
		"Waiting for the WeChat QR authorization result.",
		"No new authorization was completed, and the existing binding remains unchanged.",
		"This WeChat QR session expired repeatedly and was stopped.",
		"The verification code was entered incorrectly too many times, so this login session was stopped.",
		"Unable to reach the WeChat QR login service. Check the device network, DNS, or proxy settings and try again.",
		"function setWeixinRebindButtonLoading(loading)",
		"text('正在重新绑定','Rebinding')",
		"button.setAttribute('aria-busy', loading ? 'true' : 'false')",
	}
	for _, check := range checks {
		if !strings.Contains(source, check) {
			t.Errorf("Weixin session lifecycle UI is missing %q", check)
		}
	}
}

func TestChannelBindingHeaderAndTelegramTokenVisibility(t *testing.T) {
	raw, err := os.ReadFile("assets/app.js")
	if err != nil {
		t.Fatalf("read frontend source: %v", err)
	}
	source := string(raw)
	removed := []string{
		"每个通道集中显示配置、安装/卸载、启用/停用、扫码绑定和实时状态。",
		"Each channel shows configuration, install/uninstall, enable/disable, QR binding and live status in one place.",
	}
	for _, value := range removed {
		if strings.Contains(source, value) {
			t.Errorf("removed channel-page description is still present: %q", value)
		}
	}
	checks := []string{
		`data-action="toggle-channel-secret"`,
		`data-target="channelToken"`,
		`data-target="channelSecret"`,
		`channel==='wecom'?text('机器人 ID','Bot ID'):text('令牌','Token')`,
		`class="form-field${channel==='wecom'?' full':''}"><label for="channelToken"`,
		`class="form-field${channel==='wecom'?' full':''}"><label for="channelSecret"`,
		`class="form-field${channel==='wecom'?' full':''}"><label for="channelAccount"`,
		`企业微信需要填写 Bot ID 和 Secret。`,
		`'toggle-channel-secret':()=>`,
		`class="model-warning channel-existing-warning"`,
		`class="channel-warning-icon"`,
		`class="channel-warning-copy"`,
		`id="channelAccountSaveStatus"`,
		`text('企业微信绑定成功', 'WeCom binding successful')`,
		`function renderChannelAccountSaveStatus(status, title, message)`,
		`state.whatsappQRCancelPromise`,
		`state.whatsappQRStartPromise`,
		`/login/${encodeURIComponent(session.sessionId)}/cancel`,
	}
	for _, check := range checks {
		if !strings.Contains(source, check) {
			t.Errorf("channel credential/session UI is missing %q", check)
		}
	}
}

func TestChannelToggleIsDisabledAndGuardedUntilAModelIsReady(t *testing.T) {
	raw, err := os.ReadFile("assets/app.js")
	if err != nil {
		t.Fatalf("read frontend source: %v", err)
	}
	source := string(raw)
	checks := []string{
		"if (blockChannelOperation(channel, { requireEnabled: false })) return;",
		"${startBlock ? `disabled aria-disabled=\"true\" title=\"${escapeAttr(startBlock.message)}\"` : ''}",
	}
	for _, check := range checks {
		if !strings.Contains(source, check) {
			t.Errorf("channel lifecycle model guard is missing %q", check)
		}
	}
}

func TestCredentialVisibilityButtonsMatchTheCurrentState(t *testing.T) {
	raw, err := os.ReadFile("assets/app.js")
	if err != nil {
		t.Fatalf("read frontend source: %v", err)
	}
	source := string(raw)
	checks := []string{
		`id="modelAPIKey" type="password"`,
		`id="channelToken" type="password"`,
		`type="password" autocomplete="new-password"`,
		`${icon('eye-off')}</button>`,
		`button.innerHTML=icon(hidden?'eye-off':'eye')`,
		`当前已隐藏，点击显示原文`,
		`当前已显示，点击隐藏原文`,
		`'toggle-mail-secret':()=>toggleSecretVisibility(el,el.dataset.target)`,
		`'toggle-channel-secret':()=>toggleSecretVisibility(el,el.dataset.target)`,
		`'toggle-api-key-input':()=>toggleSecretVisibility(el,'modelAPIKey')`,
	}
	for _, check := range checks {
		if !strings.Contains(source, check) {
			t.Errorf("credential visibility behavior is missing %q", check)
		}
	}
	if strings.Contains(source, `icon(input.type==='password'?'eye':'eye-off')`) {
		t.Fatal("credential visibility icon still uses the reversed state mapping")
	}
}

func TestModelTestRefreshKeepsOnlyTheCurrentDialogCredential(t *testing.T) {
	raw, err := os.ReadFile("assets/app.js")
	if err != nil {
		t.Fatalf("read frontend source: %v", err)
	}
	source := string(raw)
	checks := []string{
		"modelDraftAPIKey: ''",
		"function preserveModelDraftAPIKey()",
		"function restoreModelDraftAPIKey()",
		"preserveModelDraftAPIKey();\n  body.innerHTML = renderModelConfigurationForm();\n  restoreModelDraftAPIKey();",
		"if (provider !== state.modelProviderSelection) clearModelDraftAPIKey();",
		"state.mailAgentSetupDraft=null;\n  clearModelDraftAPIKey();",
	}
	for _, check := range checks {
		if !strings.Contains(source, check) {
			t.Errorf("model credential refresh protection is missing %q", check)
		}
	}
}

func TestChannelBindingFeedbackStylesKeepIconAndCopyAligned(t *testing.T) {
	raw, err := os.ReadFile("assets/styles.css")
	if err != nil {
		t.Fatalf("read frontend styles: %v", err)
	}
	styles := string(raw)
	for _, check := range []string{
		`.channel-existing-warning {`,
		`.channel-existing-warning .channel-warning-icon {`,
		`.channel-existing-warning .channel-warning-copy {`,
		`.channel-account-save-status.success {`,
		`.channel-account-save-status[hidden] { display: none; }`,
	} {
		if !strings.Contains(styles, check) {
			t.Errorf("channel binding feedback style is missing %q", check)
		}
	}
}

func TestSettingsHideRestoreAndMemoryControls(t *testing.T) {
	raw, err := os.ReadFile("assets/app.js")
	if err != nil {
		t.Fatalf("read frontend source: %v", err)
	}
	settings := string(raw)
	start := strings.Index(settings, "function renderSettings()")
	end := strings.Index(settings[start:], "function renderSettingsContent(")
	if start < 0 || end < 0 {
		t.Fatal("settings renderer not found")
	}
	settings = settings[start : start+end]
	for _, removed := range []string{`data-action="restore-openclaw"`, `data-action="toggle-memory-plugin"`, "OpenClaw 还原", "OpenClaw 记忆"} {
		if strings.Contains(settings, removed) {
			t.Errorf("hidden settings control is still rendered: %q", removed)
		}
	}
}

func TestWhatsAppBindingMessagesAreLocalized(t *testing.T) {
	source, err := os.ReadFile("assets/app.js")
	if err != nil {
		t.Fatalf("read frontend source: %v", err)
	}
	js := string(source)
	checks := []string{
		"['Scan this QR in WhatsApp → Linked Devices.', '请在 WhatsApp 的“已关联设备”中扫描此二维码。']",
		"['Failed to start WhatsApp login:', 'WhatsApp 登录启动失败：']",
		"['WhatsApp 二维码生成失败：', 'Failed to generate the WhatsApp QR code: ']",
		"toast(text('通道绑定失败','Channel binding failed'),channelLocalizedMessage(error.message),'warning')",
		"toast(text('通道绑定状态读取失败','Failed to read channel binding status'),channelLocalizedMessage(error.message),'warning')",
	}
	for _, check := range checks {
		if !strings.Contains(js, check) {
			t.Errorf("frontend WhatsApp localization is missing %q", check)
		}
	}
}

func TestWeixinAccountReadFailureIsLocalizedForEnglishUI(t *testing.T) {
	source, err := os.ReadFile("assets/app.js")
	if err != nil {
		t.Fatalf("read frontend source: %v", err)
	}
	check := "['微信登录失败：登录已完成但未读取到微信账号，请重试。', 'WeChat login completed, but no WeChat account was found. Please try again.']"
	if !strings.Contains(string(source), check) {
		t.Errorf("frontend Weixin account-read failure localization is missing %q", check)
	}
}

func TestWeixinPluginInitializationFailureIsLocalizedForEnglishUI(t *testing.T) {
	source, err := os.ReadFile("assets/app.js")
	if err != nil {
		t.Fatalf("read frontend source: %v", err)
	}
	check := "['微信插件正在首次加载，请稍候后重试；若持续未完成，请检查 Gateway 和微信插件日志', 'The WeChat plugin is loading for the first time. Please retry shortly; if it does not complete, check the Gateway and WeChat plugin logs.']"
	if !strings.Contains(string(source), check) {
		t.Errorf("frontend Weixin plugin-initialization localization is missing %q", check)
	}
}

func TestChannelQRCodeStatusMessagesAreLocalizedForEnglishUI(t *testing.T) {
	source, err := os.ReadFile("assets/app.js")
	if err != nil {
		t.Fatalf("read frontend source: %v", err)
	}
	js := string(source)
	checks := []string{
		"['二维码已更新，请扫描最新二维码', 'The QR code has been updated. Please scan the latest code.']",
		"['微信通道 Gateway 注册状态无法确认:', 'The WeChat channel Gateway registration could not be confirmed:']",
		"['微信插件二维码接口不可用:', 'The WeChat plugin QR-code interface is unavailable:']",
		"['微信绑定会话已取消', 'The WeChat binding session was cancelled.']",
		"['授权成功，但写入 OpenClaw 配置或启动通道账号失败:', 'Authorization succeeded, but writing the OpenClaw configuration or starting the channel account failed:']",
		"['飞书认证失败，请检查应用凭据后重新绑定', 'Feishu authentication failed. Check the app credentials and bind again.']",
		"['授权和配置已保存，正在确认飞书连接…', 'Authorization and settings saved. Checking the Feishu connection…']",
		"['授权和配置已保存，但尚未确认飞书连接。请稍后刷新通道状态。', 'Authorization and settings saved, but the Feishu connection is not yet confirmed. Refresh the channel status shortly.']",
		"['飞书授权和配置已保存，但账号在等待时限内未连接就绪，请检查 Gateway 和通道日志后重试', 'Feishu authorization and configuration were saved, but the account did not become ready within the wait limit. Check the Gateway and channel logs, then retry.']",
	}
	for _, check := range checks {
		if !strings.Contains(js, check) {
			t.Errorf("frontend channel QR localization is missing %q", check)
		}
	}
}

func TestProviderQuotaErrorsAreLocalizedForEnglishUI(t *testing.T) {
	source, err := os.ReadFile("assets/app.js")
	if err != nil {
		t.Fatalf("read frontend source: %v", err)
	}
	js := string(source)
	for _, check := range []string{
		"MODEL_TOKEN_PLAN_LIMIT: 'Token Plan usage limit reached. Upgrade your Token Plan or purchase credits to continue. (2056)'",
		"MODEL_QUOTA_EXHAUSTED: 'The provider account has insufficient balance or quota. Top up or use another credential.'",
		"const providerCapacityError=e?.code==='MODEL_TOKEN_PLAN_LIMIT'||e?.code==='MODEL_QUOTA_EXHAUSTED';",
		"text:providerCapacityError?e.message:`${text('调用失败','Request failed')}: ${e.message}`",
	} {
		if !strings.Contains(js, check) {
			t.Errorf("frontend provider quota localization is missing %q", check)
		}
	}
}

func TestModelRateLimitMessageIsLocalizedForEnglishUI(t *testing.T) {
	source, err := os.ReadFile("assets/app.js")
	if err != nil {
		t.Fatalf("read frontend source: %v", err)
	}
	check := "['模型提供商当前触发限流，请稍后重试或检查账户并发限制', 'The model provider is rate-limiting requests. Try again later or check the account concurrency limit.']"
	if !strings.Contains(string(source), check) {
		t.Errorf("frontend model rate-limit localization is missing %q", check)
	}
}

func TestWeComChannelMessagesAreLocalizedForEnglishUI(t *testing.T) {
	source, err := os.ReadFile("assets/app.js")
	if err != nil {
		t.Fatalf("read frontend source: %v", err)
	}
	js := string(source)
	checks := []string{
		"channel === 'wecom' ? text('企业微信通道已连接，可以开始收发消息。', 'The WeCom channel is connected and ready to send and receive messages.')",
		"['通道账号连接已就绪', 'The channel account connection is ready.']",
		"['企业微信 Bot 已被另一实例连接，当前连接已被服务端断开。请停止其它设备、旧部署或测试环境中使用同一 Bot ID 的企业微信通道；仅保留一个实例后，再重启当前 OpenClaw Gateway。', 'This WeCom Bot is connected by another instance",
		"['企业微信认证失败：Bot ID 或 Secret 无效，请从企业微信管理后台重新复制后重试', 'WeCom authentication failed:",
		"['企业微信配置已保存，连接尚未确认；请稍后查看通道状态，无需重复保存。', 'WeCom configuration was saved",
		"['读取企业微信原配置失败:', 'Failed to read the existing WeCom configuration:']",
		"['刷新企业微信插件注册表失败:', 'Failed to refresh the WeCom plugin registry:']",
		"['恢复保存前企业微信配置失败:', 'Failed to restore the previous WeCom configuration:']",
		"['已恢复保存前配置，但 Gateway 恢复失败:', 'The previous configuration was restored, but the Gateway failed to recover:']",
	}
	for _, check := range checks {
		if !strings.Contains(js, check) {
			t.Errorf("frontend WeCom localization is missing %q", check)
		}
	}
}

func TestWeComSaveKeepsBindingDialogOpenUntilAuthenticationFinishes(t *testing.T) {
	raw, err := os.ReadFile("assets/app.js")
	if err != nil {
		t.Fatalf("read frontend source: %v", err)
	}
	js := string(raw)
	checks := []string{
		"const lockingWeComDialog = channel === 'wecom' && pending;",
		"document.querySelectorAll('#modal [data-action=\"close-modal\"]')",
		"state.modalContext?.kind === 'channel-account' && state.modalContext.channel === 'wecom' && isChannelActionLoading('wecom', 'save')",
		"正在保存配置并等待企业微信完成认证，请勿关闭此窗口。",
		"if (channel === 'wecom') await loadOpenClawChannels(true).catch(()=>null);",
		"Auth failure attempts exhausted (5 attempts). Please check botId/secret configuration.",
	}
	for _, check := range checks {
		if !strings.Contains(js, check) {
			t.Errorf("WeCom save protection is missing %q", check)
		}
	}
}

func TestChannelSearchFiltersOnlyLocalizedChannelNamesWithoutReplacingInput(t *testing.T) {
	raw, err := os.ReadFile("assets/app.js")
	if err != nil {
		t.Fatalf("read frontend source: %v", err)
	}
	js := string(raw)
	checks := []string{
		"function localizedChannelNames(channel)",
		"return normalizeSearch([channel?.name,...localizedChannelNames(channel)].filter(Boolean).join(' '));",
		"function refreshChannelSearchResults()",
		"id=\"channelSearchResults\"",
		"state.channelSearch=e.target.value; refreshChannelSearchResults();",
	}
	for _, check := range checks {
		if !strings.Contains(js, check) {
			t.Errorf("channel search behavior is missing %q", check)
		}
	}
	if strings.Contains(js, "[channel.id,channel.name,channel.description,channel.origin,channel.status]") {
		t.Fatal("channel search must not match IDs, descriptions, origins, or statuses")
	}
	if strings.Contains(js, "state.channelSearch=e.target.value; renderPage()") {
		t.Fatal("channel search input must not replace itself while the user is typing")
	}
}

func TestWeComBindingDialogStatesOneToOneBinding(t *testing.T) {
	raw, err := os.ReadFile("assets/app.js")
	if err != nil {
		t.Fatalf("read frontend source: %v", err)
	}
	js := string(raw)
	if !strings.Contains(js, "channel === 'wecom' ? text('一个企业微信账户只能绑定一个 OpenClaw，一个 OpenClaw 同时只能绑定一个企业微信账户。'") {
		t.Fatal("WeCom binding dialog must state the one-to-one binding constraint")
	}
}
