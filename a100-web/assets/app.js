// Expose a language only after its interface translations are available.
// Native names stay recognizable regardless of the current UI language.
const supportedLanguages = Object.freeze({
  en: { name: 'English', htmlLang: 'en' },
  zh: { name: '中文', htmlLang: 'zh-CN' },
  fr: { name: 'Français', htmlLang: 'fr' },
});

const state = {
  page: 'model',
  branding: { profile: 'anfu', logoAsset: 'assets/anfu-icon.png', supportEmail: 'support@avwainfo.com', supportWebsite: 'https://www.avwainfo.com' },
  lang: Object.hasOwn(supportedLanguages, localStorage.getItem('a100-lang')) ? localStorage.getItem('a100-lang') : 'en',
  theme: localStorage.getItem('a100-theme') || 'light',
  refreshActions: new Set(),
  telegramPairingRefreshError: '',
  channelQRRefreshError: '',
  settingsTab: 'model',
  modelConfigured: false,
  openClawStatus: null,
  webSearch: null,
  webSearchPromise: null,
  webSearchError: '',
  webSearchDraft: null,
  webSearchBusy: '',
  longMemory: null, longMemoryPromise: null, longMemoryError: null, longMemoryDraft: null, longMemoryBusy: false, longMemoryTimer: null,
  memoryPluginStatus: null,
  memoryPluginLoading: false,
  openClawStatusLoading: false,
  openClawRestart: { phase: 'idle', message: '' },
  openClawRestoreLoading: false,
	openClawOperationState: null,
	openClawOperationStateLoading: false,
	openClawOperationMonitor: null,
  openClawGatePromptState: '',
  openClawModels: null,
  openClawModelsLoading: false,
  openClawModelsPromise: null,
  openClawProviders: null,
  openClawProvidersLoading: false,
  openClawProvidersPromise: null,
  openClawProvidersError: '',
  openClawChannels: null,
  openClawChannelsLoading: false,
  openClawChannelsError: '',
  channelActionLoading: {},
  channelQR: null,
  channelQRPollTimer: null,
  channelQRStartedAt: 0,
  weixinQRCancelPromise: null,
  weixinQRStartPromise: null,
  whatsappQRCancelPromise: null,
  whatsappQRStartPromise: null,
  telegramPairingPollTimer: null,
  telegramPairingPollDeadline: 0,
  telegramPairingPollAccount: '',
  telegramPairingPollInFlight: false,
  telegramPairingPollGeneration: 0,
  modalContext: null,
  modalDismissOnBackdrop: true,
  modelProviderSelection: '',
  modelDraftMode: 'create',
  modelDraftFamilyKey: '',
  modelDraftKey: '',
  modelDraftOriginalKey: '',
  modelDraftAPIKey: '',
  modelDraftAPIKeyProvider: '',
  channelSearch: '',
  channelSkillRoutes: [],
  channelSkillDefinitions: [],
  channelSkillSessions: [],
  channelSkillLoading: false,
  channelSkillError: '',
  openClawSkills: null,
  openClawMemory: null,
  emailSettings: null,
  emailSettingsLoading: false,
  emailSettingsError: '',
  emailDiagnostics: null,
  emailDiagnosticsLoading: false,
  mailboxDeepLinkHandled: false,
  mailApp: null,
  mailAppLoading: false,
  mailAppError: '',
  mailAccounts: [],
  mailProviders: [],
  applicationDetail: '',
  modelTestResult: null,
  modelSyncMonitorToken: 0,
  modelTestLoading: false,
  modelModalOperation: '',
  modelModalOperationToken: 0,
  openAIOAuth: null,
  openAIOAuthPollTimer: null,
  openAIOAuthStartInFlight: false,
  testingModelKey: '',
  openClawAgents: null,
  agentChats: {},
  agentChatHistoryLoading: {},
  agentChatHistoryLoaded: {},
  agentChatAtBottom: {},
  agentModelSelections: {},
  agentChatPending: {},
  agentChatControllers: {},
  activeAgentChatID: '',
  chatAttachmentsByAgent: {},
  mailAccountDraft: null,
  mailCredentialDraft: {password: '', authorizationCode: ''},
  mailAccountActionPending: false,
  mailAccountTestingID: '',
  mailAgentSetupDraft: null,
  mailAgentChatDraft: '',
  mailPendingDrafts: [],
  mailDraftActions: new Set(),
  mailDraftsRequest: 0,
  selectedUpgradeFile: null,
  pendingUpgrade: null,
  upgradeImportPending: false,
  upgradeStatusUpdatedAt: '',
  upgradeStatusObservedAt: 0,
  upgradeStatusStaleNotified: false,
  upgradeInstallPending: false,
  upgradeStatusPollToken: 0,
  upgradeResumeChecked: false,
  systemHealth: null,
  systemHealthLoading: false,
  lastAgentBackup: null,
};

const authState = {
  username: 'admin',
  mode: 'login',
  message: '',
  authenticated: false,
  masterPassword: '',
};

const chatProgressSteps = [
  ['agent-knowledge-context','Agent 知识库'],
  ['attachments','附件处理'],
  ['target-agent','当前智能体'],
];
const chatProgressTimers = {};

const pageMeta = {
  settings: { zh: '设置', en: 'Settings', eyebrow: { zh: 'AI Assistant / 系统管理', en: 'AI Assistant / System' }, emoji: '⚙️' },
  model: { zh: '模型', en: 'LLM', eyebrow: { zh: 'AI Assistant / 系统管理', en: 'AI Assistant / System' }, emoji: '🧠' },
  channels: { zh: '通道', en: 'Channel', eyebrow: { zh: 'AI Assistant / 系统管理', en: 'AI Assistant / System' }, emoji: '💬' },
  apps: { zh: '应用', en: 'Application', eyebrow: { zh: 'AI Assistant / 应用', en: 'AI Assistant / Apps' }, emoji: '🧩' },
  email: { zh: '邮箱配置', en: 'Email Setup', eyebrow: { zh: 'AI Assistant / 系统管理', en: 'AI Assistant / System' }, emoji: '✉️' },
  backup: { zh: '智能体备份', en: 'Agent Backup', eyebrow: { zh: 'AI Assistant / 系统管理', en: 'AI Assistant / System' }, emoji: '🗄️' },
  system: { zh: '系统', en: 'System', eyebrow: { zh: 'AI Assistant / 系统管理', en: 'AI Assistant / System' }, emoji: '🖥️' },
  upgrade: { zh: '升级', en: 'Upgrade', eyebrow: { zh: 'AI Assistant / 系统管理', en: 'AI Assistant / System' }, emoji: '⬆️' },
};

const translations = {
  fr: {
    productSubtitle: 'Assistant IA', navSettings: 'Paramètres', serverOnline: 'Service en ligne', serverRegion: 'Nœud européen', localAccount: 'Compte local',
  },
  zh: {
    productSubtitle: 'AI Assistant', navSettings: '设置', serverOnline: '服务在线', serverRegion: '欧洲节点', localAccount: '本机账户',
  },
  en: {
    productSubtitle: 'AI Assistant', navSettings: 'Settings', serverOnline: 'Service online', serverRegion: 'Europe node', localAccount: 'Local account',
  },
};

function icon(name) { return `<i data-lucide="${name}"></i>`; }
function refreshButton(action, label, { busy = false, disabled = false, id = '' } = {}) {
  const accessibleLabel = escapeAttr(label);
  const pending = Boolean(busy || state.refreshActions.has(action));
  return `<button type="button" class="icon-button" data-action="${escapeAttr(action)}"${id ? ` id="${escapeAttr(id)}"` : ''} title="${accessibleLabel}" aria-label="${accessibleLabel}" aria-busy="${pending}"${disabled || pending ? ' disabled' : ''}>${icon(pending ? 'loader-circle' : 'refresh-cw')}</button>`;
}
function syncRefreshButtons(action, pending) {
  document.querySelectorAll(`[data-action="${CSS.escape(action)}"]`).forEach(button => {
    if (pending) {
      button.dataset.refreshWasDisabled = button.disabled ? 'true' : 'false';
      button.disabled = true;
      button.setAttribute('aria-busy', 'true');
      button.innerHTML = icon('loader-circle');
      return;
    }
    button.disabled = button.dataset.refreshWasDisabled === 'true';
    delete button.dataset.refreshWasDisabled;
    button.setAttribute('aria-busy', 'false');
    button.innerHTML = icon('refresh-cw');
  });
  applyIcons();
}
async function runRefreshAction(action, handler) {
  if (state.refreshActions.has(action)) return;
  state.refreshActions.add(action);
  syncRefreshButtons(action, true);
  try {
    await handler();
    const error = refreshActionError(action);
    if (error) {
      toast(text('刷新失败', 'Refresh failed'), localizeRefreshError(error), 'warning');
    } else {
      toast(text('刷新成功', 'Refresh successful'), text('最新信息已更新。', 'The latest information has been updated.'), 'success');
    }
  } catch (error) {
    toast(text('刷新失败', 'Refresh failed'), localizeRefreshError(error?.message || error), 'warning');
  } finally {
    state.refreshActions.delete(action);
    syncRefreshButtons(action, false);
  }
}
function refreshActionError(action) {
  const errors = {
    'refresh-openclaw-models': state.openClawModels?.error,
    'refresh-openclaw-channels': state.openClawChannelsError,
    'refresh-mail-app': state.mailAppError || state.emailDiagnostics?.warning,
    'refresh-mailboxes': state.emailDiagnostics?.warning,
    'refresh-email-settings': state.emailSettingsError,
    'refresh-openclaw-system': state.systemHealth?.error || state.openClawStatus?.error,
    'refresh-telegram-pairing': state.telegramPairingRefreshError,
    'refresh-channel-qr': state.channelQRRefreshError,
  };
  return errors[action] || '';
}
function localizeRefreshError(error) {
  const message = String(error || '').trim();
  if (!message) return text('未能获取最新信息。', 'Could not retrieve the latest information.');
  return state.lang !== 'zh' ? localizeEnglishValue(message) : message;
}
function escapeAttr(value) { return String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function escapeHTML(value) { return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
function safeExternalURL(value) { try { const url = new URL(String(value || '')); return ['http:','https:'].includes(url.protocol) ? url.href : ''; } catch { return ''; } }
function authMessage(message='') {
  authState.message = message;
  const node = document.getElementById('authMessage');
  if (node) node.textContent = message;
}
function clearToasts() {
  const region = document.getElementById('toastRegion');
  if (region) region.replaceChildren();
}
function renderAuthScreen() {
  const screen = document.getElementById('authScreen');
  if (!screen) return;
  const logoAsset = String(state.branding?.logoAsset || 'assets/anfu-icon.png');
  const loginView = authState.mode === 'login';
  const masterView = authState.mode === 'master';
  const resetView = authState.mode === 'reset';
  const body = loginView ? `<form class="auth-form" id="loginForm"><div class="form-field"><label for="loginUsername">登录用户名</label><input class="input" id="loginUsername" value="${escapeAttr(authState.username)}" readonly></div><div class="form-field"><label for="loginPassword">密码</label><input class="input" id="loginPassword" type="password" autocomplete="current-password" autofocus required></div><div id="authMessage" class="auth-message">${escapeHTML(authState.message)}</div><button class="button primary" type="submit">${icon('log-in')}登录</button><div class="auth-actions"><span class="secondary-text">本机账户</span><button class="auth-link" type="button" id="forgotPassword">忘记密码？</button></div></form>`
    : masterView ? `<form class="auth-form" id="masterForm"><div class="auth-back"><button class="auth-link" type="button" id="backToLogin">${icon('arrow-left')}返回登录</button></div><div class="form-field"><label for="masterPassword">万能密码</label><input class="input" id="masterPassword" type="password" autocomplete="off" autofocus required></div><div id="authMessage" class="auth-message">${escapeHTML(authState.message)}</div><button class="button primary" type="submit">${icon('shield-check')}验证并重置</button><p class="auth-note">仅用于设备维护。验证通过后可重新设置当前本机账户的用户名和密码。</p></form>`
    : `<form class="auth-form" id="resetForm"><div class="auth-back"><button class="auth-link" type="button" id="backToMaster">${icon('arrow-left')}返回上一步</button></div><div class="form-field"><label for="resetUsername">新用户名</label><input class="input" id="resetUsername" value="${escapeAttr(authState.username)}" autocomplete="username" required></div><div class="form-field"><label for="resetPassword">新密码</label><input class="input" id="resetPassword" type="password" autocomplete="new-password" minlength="4" required></div><div class="form-field"><label for="resetPasswordConfirm">确认新密码</label><input class="input" id="resetPasswordConfirm" type="password" autocomplete="new-password" minlength="4" required></div><div id="authMessage" class="auth-message">${escapeHTML(authState.message)}</div><button class="button primary" type="submit">${icon('key-round')}保存并进入工作台</button></form>`;
  screen.innerHTML = `<section class="auth-card"><header class="auth-head"><div class="auth-brand"><span class="auth-brand-icon"><img data-brand-logo src="${escapeAttr(logoAsset)}" alt="AI Assistant"></span><div><strong>AI Assistant</strong></div></div><h1 id="authTitle">${loginView ? '登录工作台' : resetView ? '重置本机账户' : '账户恢复'}</h1><p>${loginView ? `请输入 ${escapeHTML(authState.username)} 的密码继续使用。` : resetView ? '请设置新的用户名和登录密码。' : '请输入设备维护万能密码进入重置流程。'}</p></header><div class="auth-body">${body}</div></section>`;
  applyEnglishUI(screen);
  applyIcons();
  document.getElementById('loginForm')?.addEventListener('submit', event => { event.preventDefault(); void loginUser(); });
  document.getElementById('masterForm')?.addEventListener('submit', event => { event.preventDefault(); void verifyMasterPassword(); });
  document.getElementById('resetForm')?.addEventListener('submit', event => { event.preventDefault(); void resetCredentials(); });
  document.getElementById('forgotPassword')?.addEventListener('click', () => { authState.mode='master'; authState.masterPassword=''; authMessage(''); renderAuthScreen(); });
  document.getElementById('backToLogin')?.addEventListener('click', () => { authState.mode='login'; authState.masterPassword=''; authMessage(''); renderAuthScreen(); });
  document.getElementById('backToMaster')?.addEventListener('click', () => { authState.mode='master'; authState.masterPassword=''; authMessage(''); renderAuthScreen(); });
}
function updateSidebarIdentity() {
  const username = authState.username || 'admin';
  const name = document.getElementById('sidebarUsername');
  const avatar = document.getElementById('sidebarAvatar');
  if (name) name.textContent = username;
  if (avatar) avatar.textContent = username.slice(0, 2).toUpperCase();
}
async function showAuthenticatedApp() {
  authState.authenticated = true;
  document.getElementById('authScreen').hidden = true;
  document.getElementById('appShell').hidden = false;
  updateSidebarIdentity();
  applyTranslations();
  setPage(state.page);
	// The global entry must become available even when the initial route is an
	// optional module instead of the model page.
	void loadOpenClawModels(true);
	void restoreOfflineUpgradeModal();
}
async function logoutUser() {
  try { await apiFetch('/api/v1/auth/logout', { method: 'POST', body: '{}' }); } catch { /* session may already be expired */ }
  closeModal(); closeDrawer();
  authState.authenticated = false;
  authState.mode = 'login';
  authState.masterPassword = '';
  clearToasts();
  authMessage('');
  document.getElementById('appShell').hidden = true;
  document.getElementById('authScreen').hidden = false;
  renderAuthScreen();
}
async function loginUser() {
  const password = document.getElementById('loginPassword')?.value || '';
  try {
    const result = await apiFetch('/api/v1/auth/login', { method: 'POST', body: JSON.stringify({ username: authState.username, password }) });
    authState.username = result.username || authState.username;
    authMessage('');
    await showAuthenticatedApp();
  } catch (error) {
    authMessage(error.message || '用户名或密码不正确。');
    document.getElementById('loginPassword')?.focus();
  }
}
async function verifyMasterPassword() {
  const password = document.getElementById('masterPassword')?.value || '';
  try {
    await apiFetch('/api/v1/auth/verify-master', { method: 'POST', body: JSON.stringify({ masterPassword: password }) });
    authState.masterPassword = password;
    authState.mode = 'reset'; authMessage(''); renderAuthScreen();
  } catch (error) {
    authMessage(error.message || '万能密码不正确，无法进入重置流程。');
  }
}
async function resetCredentials() {
  const username = document.getElementById('resetUsername')?.value.trim() || '';
  const password = document.getElementById('resetPassword')?.value || '';
  const confirmation = document.getElementById('resetPasswordConfirm')?.value || '';
  if (!username) { authMessage('用户名不能为空。'); return; }
  if (password.length < 4) { authMessage('新密码至少需要 4 个字符。'); return; }
  if (password !== confirmation) { authMessage('两次输入的新密码不一致。'); return; }
  try {
    const result = await apiFetch('/api/v1/auth/reset', { method: 'POST', body: JSON.stringify({ masterPassword: authState.masterPassword, username, password }) });
    authState.username = result.username || username; authState.masterPassword = ''; authState.mode='login'; authMessage('');
    await showAuthenticatedApp();
    toast('账户已重置', `当前用户名已更新为 ${authState.username}。`, 'success');
  } catch (error) {
    authState.masterPassword = '';
    authState.mode = 'master';
    authMessage(error.message || '账户重置失败，请重新验证万能密码。');
    renderAuthScreen();
  }
}
function openAccountSettings() {
  openModal({ title: '账户与密码', eyebrow: '设置 / 本机账户', body: `<div class="form-grid"><div class="form-field full"><label>当前用户名</label><input class="input" value="${escapeAttr(authState.username)}" readonly></div>${inputField('当前密码','',true,false,'password','accountCurrentPassword')}${inputField('新用户名',authState.username,true,false,'text','accountNewUsername')}${inputField('新密码（留空则不修改）','',false,false,'password','accountNewPassword')}${inputField('确认新密码','',false,false,'password','accountNewPasswordConfirm')}<div class="auth-note form-field full"><span>${icon('shield-check')} 修改账户需要验证当前密码；忘记当前密码时请退出后使用登录页的万能密码重置流程。</span></div></div>`, footer: `${formFooter('保存账户','save-account-settings')}` });
}
async function saveAccountSettings() {
  const current = document.getElementById('accountCurrentPassword')?.value || '';
  const username = document.getElementById('accountNewUsername')?.value.trim() || '';
  const password = document.getElementById('accountNewPassword')?.value || '';
  const confirmation = document.getElementById('accountNewPasswordConfirm')?.value || '';
  if (!username) { toast('保存失败','用户名不能为空。','warning'); return; }
  if (password && password.length < 4) { toast('保存失败','新密码至少需要 4 个字符。','warning'); return; }
  if (password !== confirmation) { toast('保存失败','两次输入的新密码不一致。','warning'); return; }
  try {
    const result = await apiFetch('/api/v1/auth/account', { method: 'PATCH', body: JSON.stringify({ currentPassword: current, username, password: password || current }) });
    authState.username = result.username || username;
    updateSidebarIdentity(); closeModal(); renderPage(); toast('账户已更新', '下次登录将显示新的用户名。', 'success');
  } catch (error) {
    toast('保存失败', error.message || '账户保存失败。', 'warning');
  }
}
async function initAuth() {
  // A100-Private AI Assistant runs as a trusted local appliance; no login screen.
  authState.authenticated = true;
  authState.username = 'admin';
  await showAuthenticatedApp();
}
function badge(status) {
  const map = {
    Active: ['green', '活跃', 'Active'], Prospect: ['blue', '潜在', 'Prospect'], Customer: ['green', '客户', 'Customer'],
    Draft: ['neutral', '草稿', 'Draft'], Delivered: ['blue', '已发送', 'Delivered'], Accepted: ['green', '已接受', 'Accepted'],
    Rejected: ['red', '已拒绝', 'Rejected'], Confirmed: ['green', '已确认', 'Confirmed'], Production: ['amber', '生产中', 'Production'],
    Shipped: ['blue', '已发运', 'Shipped'], Completed: ['green', '已完成', 'Completed'], Review: ['amber', '待复核', 'Review'],
    Indexed: ['green', '已索引', 'Indexed'], '已启用': ['green', '已启用', 'Active'], '已停用': ['neutral', '已停用', 'Inactive'],
    '执行中': ['blue', '执行中', 'Running'], '执行成功': ['green', '执行成功', 'Succeeded'], '执行失败': ['red', '执行失败', 'Failed'],
    '等待首次运行': ['amber', '等待首次运行', 'Waiting'], '未同步': ['red', '未同步', 'Unsynced'],
  };
  const [cls, zh, en] = map[status] || ['neutral', status, status];
  const label = text(zh,en);
  return `<span class="badge ${cls}">${label}</span>`;
}

function applyIcons() {
  if (window.lucide) window.lucide.createIcons({ attrs: { 'aria-hidden': 'true' } });
}

function detectEmojiRendering() {
  const canvas = document.createElement('canvas');
  canvas.width = 36;
  canvas.height = 36;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return false;
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.font = '28px "STA100 Emoji", "Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
  context.textBaseline = 'top';
  context.fillText('📊', 2, 2);
  const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
  let painted = 0;
  let colored = 0;
  for (let index = 0; index < data.length; index += 4) {
    const alpha = data[index + 3];
    if (alpha < 16) continue;
    painted++;
    const r = data[index];
    const g = data[index + 1];
    const b = data[index + 2];
    if (Math.max(r, g, b) - Math.min(r, g, b) > 20) colored++;
  }
  return painted > 20 && colored > 8;
}

function applyEmojiRenderingMode() {
  const supportsEmoji = detectEmojiRendering();
  document.body.classList.toggle('emoji-fallback', !supportsEmoji);
}

function applyTranslations() {
  document.documentElement.lang = supportedLanguages[state.lang]?.htmlLang || 'en';
  document.querySelectorAll('[data-lang]').forEach(button => {
    button.classList.toggle('active', button.dataset.lang === state.lang);
  });
  const languageSelect = document.querySelector('[data-lang-select]');
  if (languageSelect) {
    languageSelect.value = state.lang;
    for (const option of languageSelect.options) {
      const language = supportedLanguages[option.value];
      if (language) option.textContent = language.name;
    }
    languageSelect.closest('label')?.setAttribute('aria-label', text('语言', 'Language'));
  }
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const value = translations[state.lang][el.dataset.i18n];
    if (value) el.textContent = value;
  });
  syncNavigationLabels();
  syncPageHeading();
  syncThemeToggle();
  const disclaimer = document.getElementById('appGlobalDisclaimer');
  if (disclaimer) {
    disclaimer.innerHTML = `${icon('triangle-alert')}<span>${text('当前应用内容由 AI 生成，请仔细甄别。', 'Some content in this application is AI-generated. Please review it carefully.')}</span>`;
    applyIcons();
  }
}

function applyTheme() {
  state.theme = 'light';
  localStorage.setItem('a100-theme', 'light');
  document.documentElement.setAttribute('data-theme', 'light');
  syncThemeToggle();
}

function syncThemeToggle() {
  const button = document.getElementById('themeToggle');
  if (!button) return;
  const label = document.getElementById('themeToggleLabel');
  const iconSlot = document.getElementById('themeToggleIcon');
  const isDark = state.theme === 'dark';
  if (label) label.textContent = isDark ? text('浅色模式', 'Light') : text('深色模式', 'Dark');
  if (iconSlot) iconSlot.innerHTML = isDark ? icon('sun') : icon('moon');
  button.setAttribute('title', isDark ? text('切换到浅色模式', 'Switch to light mode') : text('切换到深色模式', 'Switch to dark mode'));
  button.setAttribute('aria-label', isDark ? text('切换到浅色模式', 'Switch to light mode') : text('切换到深色模式', 'Switch to dark mode'));
}

function toggleTheme() {
  state.theme = state.theme === 'dark' ? 'light' : 'dark';
  localStorage.setItem('a100-theme', state.theme);
  applyTheme();
}

function text(zh, en) {
  if (state.lang === 'fr') return A100I18n.translate(en || zh, 'fr');
  const shortZh = { '模型设置': '模型', '通道绑定': '通道', '应用管理': '应用', '系统信息': '系统' };
  const shortEn = { 'LLM Settings': 'LLM', 'Channel Binding': 'Channel', 'Application Management': 'Application', 'System Info': 'System' };
  if (state.lang === 'en') return shortEn[en] || en || shortZh[zh] || zh;
  return shortZh[zh] || zh;
}

// A number of legacy views predate the text(zh, en) helper and still contain
// literal Chinese labels. Keep one small compatibility dictionary so those
// views do not leak Chinese when the operator switches to English. Dynamic
// business values are left intact; only known UI phrases are replaced.
const englishUITranslations = [
  ['模型设置', 'LLM'], ['通道绑定', 'Channel'], ['应用管理', 'Application'], ['系统信息', 'System'],
  ['登录用户名', 'Username'], ['密码', 'Password'], ['登录', 'Sign in'], ['本机账户', 'Local account'], ['忘记密码？', 'Forgot password?'],
  ['返回登录', 'Back to sign in'], ['万能密码', 'Master password'], ['验证并重置', 'Verify and reset'], ['新用户名', 'New username'], ['新密码', 'New password'],
  ['确认新密码', 'Confirm new password'], ['返回上一步', 'Back'], ['保存并进入工作台', 'Save and open workspace'], ['登录工作台', 'Workspace sign in'],
  ['重置本机账户', 'Reset local account'], ['账户恢复', 'Account recovery'], ['账户与密码', 'Account and password'], ['当前用户名', 'Current username'],
  ['当前密码', 'Current password'], ['新密码（留空则不修改）', 'New password (leave blank to keep)'], ['保存账户', 'Save account'], ['账户已重置', 'Account reset'],
  ['账户已更新', 'Account updated'], ['用户名不能为空。', 'Username is required.'], ['新密码至少需要 4 个字符。', 'The new password must be at least 4 characters.'],
  ['两次输入的新密码不一致。', 'The passwords do not match.'], ['用户名或密码不正确。', 'The username or password is incorrect.'],
  ['万能密码不正确，无法进入重置流程。', 'The master password is incorrect.'], ['账户重置失败，请重新验证万能密码。', 'Account reset failed. Verify the master password and try again.'],
  ['保存失败', 'Save failed'], ['下次登录将显示新的用户名。', 'The new username will be used at the next sign-in.'],
  ['浅色模式', 'Light mode'], ['深色模式', 'Dark mode'], ['切换到浅色模式', 'Switch to light mode'], ['切换到深色模式', 'Switch to dark mode'],
  ['刷新完成', 'Refresh complete'], ['刷新失败', 'Refresh failed'], ['业务数据读取失败', 'Failed to load business data'], ['页面已从本地业务数据库重新读取。', 'The page was reloaded from the local business database.'],
  ['正在读取', 'Loading'], ['暂无记录', 'No records yet'], ['暂无时间', 'No time'], ['未设置', 'Not set'], ['未填写', 'Not provided'], ['未知', 'Unknown'],
  ['查看', 'View'], ['编辑', 'Edit'], ['删除', 'Delete'], ['更多', 'More'], ['预览', 'Preview'], ['下载', 'Download'], ['重试', 'Retry'], ['关闭', 'Close'],
  ['取消', 'Cancel'], ['保存', 'Save'], ['应用', 'Apply'], ['刷新', 'Refresh'], ['新增', 'Add'], ['创建', 'Create'], ['导出', 'Export'], ['导入', 'Import'],
  ['搜索', 'Search'], ['重置筛选', 'Reset filters'], ['全部状态', 'All statuses'], ['全部类型', 'All types'], ['操作', 'Actions'], ['状态', 'Status'], ['来源', 'Source'],
  ['更新时间', 'Updated'], ['最近更新', 'Recently updated'], ['公司名称', 'Company name'], ['名称', 'Name'], ['备注', 'Notes'], ['电话', 'Phone'], ['联系人', 'Contact'], ['邮件', 'Email'],
  ['邮箱', 'Email'], ['网站', 'Website'], ['国家', 'Country'], ['城市', 'City'], ['客户', 'Customer'], ['客户类型', 'Customer type'], ['负责人', 'Owner'], ['订单数', 'Orders'],
  ['累计金额', 'Total value'], ['评级', 'Rating'], ['产品', 'Product'], ['规格', 'Specification'], ['报价', 'Quote'], ['文件名', 'File name'], ['文件', 'File'], ['大小', 'Size'],
  ['模板', 'Template'], ['版本', 'Version'], ['类型', 'Type'], ['金额', 'Amount'], ['数量', 'Quantity'], ['日期', 'Date'], ['交付日期', 'Delivery date'], ['订单编号', 'Order ID'],
  ['订单', 'Order'], ['来源报价', 'Source quote'], ['产品编码', 'Product code'], ['产品名称', 'Product name'], ['类别', 'Category'], ['销售价', 'Sale price'], ['库存', 'Stock'],
  ['供应商', 'Supplier'], ['公司', 'Company'], ['电话', 'Phone'], ['联系人', 'Contact'], ['文件总数', 'Total files'], ['已建立索引', 'Indexed'], ['待处理/确认', 'Pending/review'], ['本地占用', 'Local storage'],
  ['数据分类', 'Data categories'], ['最近文件', 'Recent files'], ['标签管理', 'Manage tags'], ['单据编号', 'Document ID'], ['关联订单', 'Related order'], ['使用模板', 'Template used'], ['最近更新', 'Recently updated'],
  ['行业新闻', 'Industry news'], ['新闻设置', 'News settings'], ['推荐设置', 'Recommendation settings'], ['为你推荐', 'Recommended for you'], ['同步刷新', 'Sync refresh'], ['同步中', 'Syncing'], ['更多', 'More'], ['收起', 'Collapse'],
  ['暂无有效推荐。', 'No valid recommendations.'], ['暂无有效行业新闻。', 'No valid industry news.'], ['请调整搜索或状态筛选。', 'Adjust the search or status filter.'], ['请调整搜索条件。', 'Adjust the search criteria.'],
  ['通道', 'Channel'], ['通道绑定', 'Channel binding'], ['账号', 'Account'], ['账户', 'Account'], ['已绑定账号', 'Bound accounts'], ['绑定方式', 'Binding method'], ['扫码授权', 'QR authorization'],
  ['账号配置', 'Account setup'], ['账号标识', 'Account ID'], ['默认账号为 default。', 'The default account is default.'], ['配置', 'Configure'], ['扫码绑定', 'Scan to bind'], ['登录绑定', 'Login binding'],
  ['重新绑定', 'Rebind'], ['测试连接', 'Test connection'], ['启用', 'Enable'], ['停用', 'Disable'], ['已启用', 'Enabled'], ['已停用', 'Disabled'], ['内置', 'Bundled'], ['未启用', 'Disabled'],
  ['已安装', 'Installed'], ['未安装', 'Not installed'], ['安装', 'Install'], ['卸载', 'Uninstall'], ['安装中', 'Installing'], ['卸载中', 'Uninstalling'], ['处理中', 'Working'], ['绑定中', 'Binding'],
  ['正在处理，请稍候。', 'Processing, please wait.'], ['通道已启用', 'Channel enabled'], ['通道已停用', 'Channel disabled'], ['通道安装完成', 'Channel installed'], ['通道安装失败', 'Channel install failed'],
  ['通道配置已保存', 'Channel configuration saved'], ['通道配置失败', 'Channel configuration failed'], ['绑定已删除', 'Binding deleted'], ['删除绑定失败', 'Failed to delete binding'], ['已连接', 'Connected'], ['已配置', 'Configured'],
  ['可绑定', 'Bindable'], ['绑定异常', 'Binding error'], ['通道异常', 'Channel error'], ['运行中', 'Running'], ['未配置', 'Not configured'], ['状态查询失败', 'Status query failed'],
  ['通道账号已配置，并已确认与服务建立连接。', 'The channel account is configured and connected to the service.'], ['通道账号已写入 OpenClaw，但当前尚未确认连接。', 'The channel account was written to OpenClaw but is not confirmed as connected yet.'],
  ['通道包已存在，但 OpenClaw 配置中尚未启用。', 'The channel package exists but is not enabled in OpenClaw.'], ['通道已启用但尚未绑定账号。', 'The channel is enabled but no account is bound yet.'],
  ['通道定制化 Skill', 'Channel skills'], ['配置通道入站授权，并管理 OpenClaw 实际 Skill。', 'Configure inbound channel authorization and manage OpenClaw skills.'], ['新增路由', 'New route'],
  ['尚未配置入站路由。', 'No inbound routes configured.'], ['暂无通道 Skill 会话。', 'No channel skill sessions.'], ['发送人', 'Senders'], ['会话', 'Chats'], ['默认 Agent', 'Default agent'],
  ['允许的发送人', 'Allowed senders'], ['允许的会话', 'Allowed chats'], ['启用该路由', 'Enable this route'], ['编辑通道 Skill 路由', 'Edit channel skill route'], ['新增通道 Skill 路由', 'New channel skill route'],
  ['通道绑定 / 入站授权', 'Channel binding / inbound authorization'], ['路由信息不完整', 'Incomplete route'], ['Skill 路由已保存', 'Skill route saved'], ['Skill 路由保存失败', 'Failed to save skill route'],
  ['路由已启用', 'Route enabled'], ['路由已停用', 'Route disabled'], ['路由状态更新失败', 'Failed to update route status'], ['路由已删除', 'Route deleted'], ['路由删除失败', 'Failed to delete route'],
  ['定时任务', 'Scheduled tasks'], ['调度器已启用', 'Scheduler enabled'], ['调度器已停用', 'Scheduler disabled'], ['调度器状态未知', 'Scheduler status unknown'], ['任务调度', 'Schedule'], ['最近执行', 'Last run'], ['下次调度', 'Next run'],
  ['立即执行', 'Run now'], ['运行记录', 'Run history'], ['开启', 'Enable'], ['关闭', 'Disable'], ['共', 'Total '], ['个任务', ' tasks'], ['个内置任务', ' built-in tasks'], ['个已开启', ' enabled'],
  ['正在读取 OpenClaw 定时任务', 'Loading OpenClaw scheduled tasks'], ['正在复核调度器、内置任务和运行状态。', 'Checking the scheduler, built-in tasks and runtime status.'], ['未读取到定时任务。', 'No scheduled tasks found.'],
  ['模型设置', 'LLM settings'], ['通道绑定', 'Channel binding'], ['邮箱配置', 'Email setup'], ['系统信息', 'System info'], ['版本升级', 'Upgrade'], ['智能体备份', 'Agent backup'], ['正在读取 OpenClaw 通道目录', 'Loading OpenClaw channel catalog'],
  ['正在读取 OpenClaw 模型目录', 'Loading OpenClaw model catalog'], ['通道读取失败', 'Channel load failed'], ['请重试；如果仍失败，请检查 OpenClaw CLI 和服务状态。', 'Retry; if it still fails, check the OpenClaw CLI and service status.'],
  ['暂无可用通道', 'No channels available'], ['正在生成二维码...', 'Generating QR code...'], ['二维码', 'QR code'], ['自动生成', 'Auto-generated'], ['二维码只在本次绑定会话内有效。', 'The QR code is only valid for this binding session.'],
  ['等待微信扫码确认', 'Waiting for WeChat scan confirmation'], ['请使用微信扫描二维码确认登录', 'Scan the QR code with WeChat to confirm login'], ['微信已绑定，OpenClaw 配置已更新', 'WeChat is bound and the OpenClaw configuration was updated'], ['微信登录失败', 'WeChat login failed'],
  ['请使用微信扫描并确认登录', 'Scan with WeChat and confirm login'], ['请使用飞书移动端扫描', 'Use the Feishu mobile app to scan'], ['自动检查中', 'Auto-checking'], ['有效期至', 'Expires at'], ['区域', 'Region'],
  ['飞书已绑定，OpenClaw 配置和网关已更新', 'Feishu is bound and the OpenClaw configuration and gateway were updated'],
  ['OpenClaw 通道插件已安装并启用。现在可以继续配置绑定。', 'The OpenClaw channel plugin was installed and enabled. You can configure a binding now.'],
  ['OpenClaw 通道状态已更新。', 'The OpenClaw channel state was updated.'],
  ['通道插件当前未安装', 'The channel plugin is not installed'],
  ['内置通道不能删除，已停用并通过 OpenClaw 目录复核', 'Bundled channels cannot be removed; the channel was disabled and verified in the OpenClaw catalog'],
  ['通道插件已卸载并通过 OpenClaw 目录复核', 'The channel plugin was removed and verified in the OpenClaw catalog'],
  ['邮箱连接已保存。', 'Mailbox connection saved.'], ['尚未配置邮箱。', 'No mailbox is configured.'], ['SMTP 连通性测试成功', 'SMTP connectivity test passed'], ['SMTP 连通性测试失败', 'SMTP connectivity test failed'], ['测试 IMAP 登录', 'Test IMAP login'], ['发送邮件', 'Send email'],
  ['需要处理', 'Action required'], ['正在恢复', 'Reconnecting'],
  ['登录已失效，请重新绑定该通道。', 'Login has expired. Relink this channel.'],
  ['通道认证失败，请检查并更新账号凭据。', 'Channel authentication failed. Check and update the account credentials.'],
  ['账号被其他实例占用，请停止其他实例后重新连接。', 'Another instance is using this account. Stop that instance, then reconnect.'],
  ['连接暂时中断，正在自动恢复。', 'The connection was interrupted and will recover automatically.'],
  ['邮件已被 SMTP 服务接收，等待服务商投递', 'The message was accepted by the SMTP service and is awaiting provider delivery.'],
  ['邮箱凭据无法解密，请重新授权邮箱', 'Mailbox credentials could not be decrypted. Authorize the mailbox again.'], ['邮箱凭据密钥不存在，请重新授权邮箱', 'The mailbox credential key is missing. Authorize the mailbox again.'],
  ['邮箱凭据密钥格式无效，请重新授权邮箱', 'The mailbox credential key is invalid. Authorize the mailbox again.'], ['该邮箱尚未完成 OpenClaw 安全授权', 'This mailbox has not completed secure OpenClaw authorization.'],
  ['邮箱智能体账号不存在，请先配置账号', 'The Email Agent account was not found. Configure it first.'], ['邮箱智能体账号已不存在', 'The Email Agent account no longer exists.'],
  ['请填写收件和发件授权码；如果两者相同，可选择共用授权码', 'Enter incoming and outgoing credentials, or choose to share one credential.'], ['邮箱地址格式无效', 'The email address is invalid.'],
  ['邮箱地址不能为空', 'The email address is required.'], ['邮箱用户名不能为空', 'The username is required.'], ['用户名不能为空', 'The username is required.'], ['邮箱账号名称不能超过 99 个字符', 'The account label must not exceed 99 characters.'], ['邮箱地址长度不能超过 254 个字符', 'The email address must not exceed 254 characters.'], ['邮箱用户名不能超过 254 个字符', 'The mailbox username must not exceed 254 characters.'], ['IMAP 主机名不能超过 253 个字符', 'The IMAP hostname must not exceed 253 characters.'], ['SMTP 主机名不能超过 253 个字符', 'The SMTP hostname must not exceed 253 characters.'], ['IMAP 主机不能为空', 'The IMAP host is required.'], ['SMTP 主机不能为空', 'The SMTP host is required.'], ['邮箱地址格式无效', 'The email address is invalid.'], ['IMAP 端口无效', 'The IMAP port is invalid.'], ['SMTP 端口无效', 'The SMTP port is invalid.'], ['IMAP 安全方式仅支持 TLS、STARTTLS 或无加密', 'IMAP security must be TLS, STARTTLS, or None.'], ['SMTP 安全方式仅支持 TLS、STARTTLS 或无加密', 'SMTP security must be TLS, STARTTLS, or None.'], ['请完整填写 IMAP 和 SMTP 服务器及账号', 'Complete the IMAP and SMTP server and account fields.'], ['邮箱服务器端口无效', 'The mail server port is invalid.'],
  ['邮箱账号标识无效', 'The mailbox identifier is invalid.'], ['OpenClaw 邮箱授权不存在', 'The OpenClaw mailbox authorization does not exist.'], ['不支持的邮箱凭据文件版本', 'The mailbox credential file version is not supported.'],
  ['邮箱授权已验证，但加密保存失败', 'Authorization succeeded, but encrypted storage failed'], ['邮箱凭据文件格式无效', 'The mailbox credential file is invalid'],
  ['邮箱连接验证成功，但验证状态加密保存失败', 'Mailbox verification succeeded, but the verified state could not be stored securely'],
  ['IMAP 收件连接验证成功', 'IMAP receiving verification succeeded'], ['SMTP 发件鉴权验证成功', 'SMTP authentication succeeded'], ['授权码或密码不正确', 'The authorization code or password is incorrect'],
  ['服务器触发了安全风控，请在邮箱服务商页面完成安全验证或更换允许的网络后重试', 'The provider blocked the login for security. Complete provider verification or retry from an allowed network.'],
  ['授权码或密码不正确，请重新输入服务商生成的授权码', 'The credential is incorrect. Enter a new authorization code from your mail provider.'], ['服务尚未在邮箱服务商中启用', 'The service is not enabled by the mail provider.'],
  ['连接超时，请检查网络、DNS 和服务器地址', 'Connection timed out. Check the network, DNS, and server address.'], ['服务器不可达，请检查网络、DNS、主机和端口', 'The server is unreachable. Check the network, DNS, host, and port.'],
  ['模型 API Key 或模型权限真实调用验证失败', 'Real API key or model-permission validation failed'], ['验证失败', 'verification failed'], ['邮箱凭据内容格式无效', 'The mailbox credential payload is invalid.'], ['邮箱凭据随机数格式无效', 'The mailbox credential nonce is invalid.'], ['邮箱凭据密文格式无效', 'The mailbox credential ciphertext is invalid.'],
  ['模型配置已删除', 'Model configuration deleted'], ['模型配置删除失败', 'Model configuration deletion failed'], ['账户保存失败。', 'Account save failed.'],
  ['配置已保存。连通性和模型权限请点击“测试连通性”单独验证。', 'Configuration saved. Test connectivity separately to verify connectivity and model permissions.'],
  ['配置已保存。连通性和模型权限请点击"测试连通性"单独验证。', 'Configuration saved. Test connectivity separately to verify connectivity and model permissions.'],
  ['保存 SMTP', 'Save SMTP'], ['模型真实调用通过', 'Real model call passed'], ['模型真实调用未通过', 'Real model call failed'], ['测试通过', 'Tested'], ['测试失败', 'Failed'], ['未测试', 'Untested'], ['默认', 'Default'], ['设为默认', 'Set default'],
  ['验证并保存', 'Validate & Save'], ['保存设置', 'Save settings'], ['保存中', 'Saving'], ['发送中', 'Sending'], ['测试中', 'Testing'], ['检测中', 'Testing'], ['正常', 'OK'], ['异常', 'Error'],
  ['已暂停', 'Paused'], ['数据已更新', 'Data updated'], ['正在整理', 'Processing'], ['待人工复核', 'Needs review'], ['更新失败', 'Update failed'], ['等待首次执行', 'Waiting for first run'], ['格式待复核', 'Format needs review'],
  ['今日待办', 'Today\'s tasks'], ['今日会议', 'Today\'s meetings'], ['今日处理文档', 'Documents processed today'], ['进行中订单', 'Orders in progress'], ['今日对话', 'Conversations today'], ['行业资讯', 'Industry news'],
  ['今日业务摘要', 'Today\'s business summary'], ['行业信息和业务进展，按你的关注条件持续更新', 'Industry intelligence and business progress updated for your watchlist'], ['订阅已开启', 'Subscription enabled'], ['订阅已暂停', 'Subscription paused'], ['不会自动更新', 'No automatic updates'], ['自动更新状态', 'Automatic update status'],
  ['展示规则', 'Display rules'], ['媒体来源表暂未加载', 'Media source list is not loaded'], ['自定义来源', 'Custom sources'], ['关注国家', 'Countries of interest'], ['关注主题', 'Topics of interest'], ['获取频率', 'Fetch frequency'], ['每次获取数量', 'Items per fetch'], ['每次展示数量', 'Items to display'],
  ['智能体 Token 测试统计', 'Agent token test statistics'], ['累计 Token', 'Total tokens'], ['输入 Token', 'Input tokens'], ['输出 Token', 'Output tokens'], ['最近一次请求', 'Latest request'], ['清空测试统计', 'Clear test statistics'], ['暂无 Token 统计', 'No token statistics'],
  ['智能体数据备份', 'Agent backup'], ['立即备份', 'Back up now'], ['版本升级', 'Upgrade'], ['离线升级', 'Offline upgrade'], ['当前版本', 'Current version'], ['运行正常', 'Running'], ['升级保护', 'Upgrade protection'], ['导入离线升级包', 'Import offline package'],
  ['记忆管理', 'Memory management'], ['默认记忆', 'Built-in memory'], ['插件记忆', 'Plugin memory'], ['待配置', 'Review'], ['安装记忆插件', 'Install memory plugin'], ['Skill 技能', 'Skills'], ['读取列表', 'Refresh'], ['安装 Skill', 'Install skill'],
];

function localizeEnglishValue(value) {
  if (state.lang === 'fr') return A100I18n.message(value, 'fr');
  if (state.lang === 'zh' || !value) return value;
  let output = String(value);
  for (const [zh, en] of englishUITranslations) {
    // Short labels are translated only when the whole node is the label. This
    // prevents a customer's Chinese name or a product value from being
    // rewritten merely because it contains a common word such as "客户".
    if (zh.length <= 3) {
      if (output.trim() === zh) output = output.replace(zh, en);
      continue;
    }
    output = output.split(zh).join(en);
  }
  return output;
}

function applyEnglishUI(root) {
  if (state.lang === 'zh' || !root) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    const parent = node.parentElement;
    if (!parent || ['SCRIPT', 'STYLE', 'TEXTAREA'].includes(parent.tagName)) continue;
    if (state.lang === 'fr' && parent.closest('code,pre,.chat-messages,.memory-file-path,[data-user-content],[data-lang-select],option[data-user-value]')) continue;
    const semantic = parent.closest('label,button,th,h1,h2,h3,h4,h5,p,small,.badge,.setting-copy,.page-intro,.panel-head,.section-head');
    node.nodeValue = semantic ? localizeEnglishValue(node.nodeValue).replace(/共\s*(\d+)\s*条/g, state.lang==='fr'?'Total : $1':'Total $1') : localizeEnglishValue(node.nodeValue);
  }
  root.querySelectorAll?.('[placeholder], [title], [aria-label], [alt]').forEach(element => {
    for (const attribute of ['placeholder', 'title', 'aria-label', 'alt']) {
      if (element.hasAttribute(attribute)) element.setAttribute(attribute, localizeEnglishValue(element.getAttribute(attribute)));
    }
  });
}

function displayLocale() { return state.lang === 'fr' ? 'fr-FR' : state.lang === 'zh' ? 'zh-CN' : 'en-US'; }

function pageLabel(page) {
  const meta = pageMeta[page] || pageMeta.model;
  return state.lang === 'fr' ? A100I18n.translate(meta.en || page, 'fr') : meta[state.lang] || meta.zh || page;
}

function pageEyebrow(page) {
  const meta = pageMeta[page] || pageMeta.model;
  return state.lang === 'fr' ? A100I18n.translate(meta.eyebrow?.en || '', 'fr') : meta.eyebrow?.[state.lang] || meta.eyebrow?.zh || '';
}

function pageEmoji(page) {
  return (pageMeta[page] || pageMeta.model).emoji || '';
}

function syncNavigationLabels() {
  document.querySelectorAll('.nav-item[data-page]').forEach(item => {
    const page = item.dataset.page;
    const label = item.querySelector('span:last-child');
    const emoji = item.querySelector('.nav-emoji');
    if (label) label.textContent = pageLabel(page);
    if (emoji) emoji.textContent = pageEmoji(page);
  });
}

function syncSetupProgress() {
  // Configuration progress is intentionally not displayed in this appliance UI.
}

function syncPageHeading() {
  const pageTitle = document.getElementById('pageTitle');
  const pageEyebrowNode = document.getElementById('pageEyebrow');
  if (pageTitle) pageTitle.textContent = `${pageEmoji(state.page)} ${pageLabel(state.page)}`.trim();
  if (pageEyebrowNode) pageEyebrowNode.textContent = pageEyebrow(state.page);
}

function isSettingsPage(tab) {
  return state.page === tab || (state.page === 'settings' && state.settingsTab === tab);
}

function openClawModuleUsable(module='') {
  // OpenClaw's native UI remains useful for initial configuration, even before
  // A100 has recorded a successful default-model probe.
  return true;
}

function renderOpenClawEntry(module='', variant='small') {
  // The appliance has one global OpenClaw entry in the top bar. Module cards
  // remain configuration surfaces and must not duplicate that navigation.
  if (module) return '';
  if (!openClawModuleUsable(module)) return '';
  const label = text('进入 OpenClaw', 'Open OpenClaw');
  return `<button class="button primary ${variant}" data-action="open-openclaw">${icon('external-link')}${label}</button>`;
}

function syncOpenClawTopbarEntry() {
  const target = document.getElementById('openClawTopbarEntry');
  if (!target) return;
  target.innerHTML = renderOpenClawEntry('', 'topbar-openclaw');
  applyIcons();
}

function currentOpenClawDashboardURL() {
  const status = state.openClawStatus || {};
  const healthOpenClaw = state.systemHealth?.openclaw || {};
  const port = Number(status.port || healthOpenClaw.port || 18789);
  const explicit = String(status.dashboardUrl || healthOpenClaw.dashboardUrl || '').trim();
  if (explicit) return explicit;
  const host = location.hostname || '127.0.0.1';
  return `${location.protocol || 'http:'}//${host}:${Number.isFinite(port) && port > 0 ? port : 18789}/`;
}

function openClawDashboardLanguageURL(value, language) {
  const safeURL = safeExternalURL(value);
  if (!safeURL) return '';
  const url = new URL(safeURL);
  if (Object.hasOwn(supportedLanguages, language)) url.searchParams.set('lang', language);
  return url.href;
}

async function openOpenClawDashboard() {
  // Open a user-initiated blank tab first, then navigate it to the canonical
  // dashboard returned by the backend. This avoids popup blocking while making
  // every entry point use exactly the same URL/token source.
  const language = state.lang;
  const popup = window.open('about:blank', '_blank');
  if (popup) {
    try { popup.opener = null; } catch { /* best effort */ }
  }
  let url = '';
  try {
    const dashboard = await apiFetch(`/api/v1/openclaw/dashboard?lang=${encodeURIComponent(language)}`);
    if (dashboard?.modelConfigurationRequired) {
	  if (popup) popup.close();
	  setPage('model');
      toast(
        text('尚未配置模型', 'No model configured'),
		text('当前 OpenClaw 尚未配置模型，请先配置模型后再进入。', 'OpenClaw has no configured model. Configure a model before opening it.'),
        'info',
      );
	  return;
    }
    url = safeExternalURL(dashboard?.browserUrl || dashboard?.url || dashboard?.httpUrl || '');
  } catch (error) {
	if (error.code === 'OPENCLAW_STARTING' || error.code === 'OPENCLAW_RESTARTING' || error.code === 'OPENCLAW_CONTROL_UNAVAILABLE' || error.code === 'OPENCLAW_FAILED') {
	  if (popup) popup.close();
	  const restarting = error.code === 'OPENCLAW_RESTARTING';
	  toast(
	    error.code === 'OPENCLAW_FAILED' ? text('OpenClaw 启动失败', 'OpenClaw failed to start') : error.code === 'OPENCLAW_CONTROL_UNAVAILABLE' ? text('Gateway 控制连接未恢复', 'Gateway control connection is unavailable') : restarting ? text('OpenClaw 正在重启', 'OpenClaw is restarting') : text('OpenClaw 正在启动', 'OpenClaw is starting'),
	    error.message,
	    'warning',
	  );
	  monitorOpenClawOperationState();
	  return;
	}
    toast(text('OpenClaw 入口令牌获取失败', 'OpenClaw dashboard token failed'), text('将尝试打开本地控制台地址。', 'Trying the local dashboard URL instead.'), 'warning');
  }
  if (!url) {
    await loadOpenClawStatus(true).catch(() => null);
    url = safeExternalURL(currentOpenClawDashboardURL());
  }
  url = openClawDashboardLanguageURL(url, language);
  if (popup && url) {
    try { popup.location.replace(url); } catch { popup.location.href = url; }
  } else if (url) {
    window.open(url, '_blank', 'noopener');
  } else if (popup) {
    popup.close();
    toast(text('OpenClaw 暂不可用', 'OpenClaw is unavailable'), text('请先启动 OpenClaw Gateway 后重试。', 'Start the OpenClaw Gateway and try again.'), 'warning');
  }
}

async function apiFetch(path, options = {}) {
  const headers = { Accept: 'application/json', 'Accept-Language': state.lang, ...(options.headers || {}) };
  if (options.body && !(options.body instanceof FormData)) headers['Content-Type'] = 'application/json';
  if (options.method && options.method !== 'GET') headers['X-STA100-Request'] = '1';
  const response = await fetch(path, { ...options, headers });
  let data = null;
  try { data = await response.json(); } catch { data = null; }
  if (!response.ok) {
    let message = data?.error?.message || `请求失败 (${response.status})`;
    if (state.lang !== 'zh') {
      const translations = {
        '管理员授权已取消；升级未开始，可以重新确认安装': 'Administrator authorization was cancelled. The upgrade did not start; you can confirm again.',
        '升级授权工具不可用；请检查完整 Deb 安装和 sudo 配置': 'The upgrade authorization tool is unavailable. Check the full Deb installation and sudo configuration.',
        '当前安装用户未获得离线升级权限；请重新安装完整 Deb 后重试': 'The current installation user is not authorized for offline upgrades. Reinstall the full Deb package and try again.',
        '升级服务启动失败；请检查 A100 Web 日志中的错误码和失败阶段': 'The upgrade helper failed to start. Check the error code and stage in the A100 Web log.',
        '升级服务无权访问 .upgrade/state；请检查安装目录权限及管理员授权': 'The upgrade helper cannot access .upgrade/state. Check installation permissions and administrator authorization.',
        '升级状态无法写入；请检查磁盘空间及 .upgrade/state 权限': 'Cannot write upgrade state. Check disk space and .upgrade/state permissions.',
        '安装身份记录缺失或无效；升级未开始，请重新安装支持离线升级的完整 Deb': 'The installation identity is missing or invalid. Reinstall a full Deb that supports offline upgrades.',
        '已有升级事务正在执行或需要恢复；请查看升级状态和日志，不要重复安装': 'An upgrade is active or needs recovery. Check its status and log before starting another upgrade.',
        '无法确认当前 A100 Web 进程归属；升级未开始，请检查 Web 日志': 'Cannot verify ownership of the running A100 Web process. The upgrade did not start; check the Web log.',
        '升级服务无法读取导入的包；请检查 .upgrade/incoming 权限后重新导入': 'The helper cannot read the imported package. Check .upgrade/incoming permissions and import it again.',
        '独立升级任务无法启动；请检查 .upgrade/state/upgrade-helper.log': 'Cannot start the independent upgrade worker. Check .upgrade/state/upgrade-helper.log.',
		'离线升级包校验失败：升级包大小无效': 'Offline upgrade package validation failed: package size is invalid.',
		'离线升级包校验失败：升级包格式不受支持': 'Offline upgrade package validation failed: unsupported package format.',
		'离线升级包校验失败：升级包签名校验失败': 'Offline upgrade package validation failed: signature verification failed.',
		'离线升级包校验失败：升级包架构与当前设备不匹配': 'Offline upgrade package validation failed: package architecture does not match this device.',
		'离线升级包校验失败：升级包客户配置与当前安装不匹配': 'Offline upgrade package validation failed: customer profile does not match this installation.',
		'离线升级包校验失败：升级包与当前本地工具协议不兼容': 'Offline upgrade package validation failed: incompatible local tool protocol.',
		'离线升级包校验失败：升级包摘要校验失败': 'Offline upgrade package validation failed: checksum verification failed.',
		'离线升级包校验失败：升级包内容无效': 'Offline upgrade package validation failed: invalid package contents.',
		'离线升级包校验失败：升级包校验失败，请确认选择的是完整且匹配当前设备的离线升级包': 'Offline upgrade package validation failed. Confirm that the selected offline package is complete and matches this device.',
        '未安装 sudo 或升级组件；请重新安装完整 Deb': 'sudo or an upgrade component is missing. Reinstall the full Deb package.',
        'OpenClaw 还原失败，请检查管理员授权、磁盘空间及 logs/openclaw-restore.log；不会使用旧配置恢复': 'OpenClaw restore failed. Check administrator authorization, disk space, and logs/openclaw-restore.log. Old configuration is never restored.',
        'OpenClaw 调用失败，请检查 Gateway、模型配置或账户额度': 'OpenClaw request failed. Check the Gateway, model configuration, or account quota.',
		'OpenClaw 正在启动，请等待启动完成后再操作': 'OpenClaw is starting. Wait for startup to complete before continuing.',
		'OpenClaw 正在重启，请等待重启完成后再操作': 'OpenClaw is restarting. Wait for the restart to complete before continuing.',
		'OpenClaw 启动失败，请在系统页面查看状态或重启': 'OpenClaw failed to start. Check its state or restart it from the System page.',
		'已有 OpenClaw 操作正在处理，请等待完成后重试': 'Another OpenClaw operation is in progress. Wait for it to finish and try again.',
        'API Key 格式无效': 'Invalid API key format.',
        '模型 ID 格式无效': 'Invalid model ID format.',
        '所选模型不在 OpenClaw 可用模型列表中': 'The selected model is not in the OpenClaw model catalog.',
        '模型提供商 ID 格式无效': 'Invalid model provider ID format.',
        '模型与 API Key 提供商不一致': 'The selected model and provider do not match.',
        'OpenClaw 操作超时': 'The OpenClaw operation timed out.',
        '未找到 OpenClaw CLI': 'The OpenClaw CLI was not found.',
        'OpenClaw 返回了无法解析的信息': 'OpenClaw returned an unreadable response.',
        '本次来源或联网白名单格式无效': 'The allowed sources or domain allowlist are invalid.',
        '模型配置删除失败': 'Model configuration deletion failed.',
      };
      const upgradeMessagesByCode = {
        API_NOT_FOUND: 'The offline upgrade endpoint is unavailable.',
        UPGRADE_IN_PROGRESS: 'The system is upgrading. Wait until the upgrade finishes before performing other actions.',
        UPGRADE_STATE_INVALID: 'The upgrade state is invalid. Run the upgrade recovery command before trying again.',
        UPGRADE_VERSION_DRIFT: 'The on-disk program, running program, or installation record versions do not match. Restart A100 or complete Deb installation recovery before upgrading.',
        UPGRADE_PENDING_IMPORT: 'A verified upgrade package is already waiting. Install or cancel it before importing another package.',
        UPGRADE_IMPORT_SPACE_INSUFFICIENT: 'Insufficient disk space to import the upgrade package safely.',
        UPGRADE_PACKAGE_REQUIRED: 'Choose a valid .zip offline upgrade package.',
        UPGRADE_PACKAGE_TYPE_INVALID: 'The offline upgrade package must be a .zip file.',
        UPGRADE_PACKAGE_TOO_LARGE: 'The offline upgrade package exceeds the allowed size.',
        UPGRADE_IMPORT_WRITE_FAILED: 'Cannot write the upgrade package. Check disk space and directory permissions.',
        UPGRADE_PACKAGE_REJECTED: 'Offline upgrade package validation failed. Confirm that the selected package is complete and matches this device.',
        UPGRADE_CUSTOMER_MISMATCH: 'The upgrade package and the installed application are from different manufacturers. Select a package from the same manufacturer. The current application and configuration were not changed.',
        UPGRADE_UPLOAD_INVALID: 'The upgrade package identifier is invalid.',
        UPGRADE_TRANSACTION_ACTIVE: 'This upgrade package has entered installation and cannot be cancelled.',
        UPGRADE_PACKAGE_NOT_FOUND: 'The verified upgrade package was not found. Import it again.',
        UPGRADE_HELPER_START_TIMEOUT: 'Administrator authorization or upgrade service startup timed out. The upgrade did not start; check the upgrade log and try again.',
        UPGRADE_HELPER_START_FAILED: 'The upgrade helper could not start. Check the error code and failed stage in the A100 Web log.',
        UPGRADE_WEB_IDENTITY_INVALID: 'Cannot verify ownership of the running A100 Web process. The upgrade did not start; check the A100 Web log.',
        UPGRADE_INSTALLATION_INVALID: 'The installation identity is missing or invalid. Reinstall a full Deb package that supports offline upgrades.',
        UPGRADE_PACKAGE_UNAVAILABLE: 'The upgrade helper cannot read the imported package. Check .upgrade/incoming permissions and import it again.',
        UPGRADE_STATE_PERMISSION_DENIED: 'The upgrade helper cannot access .upgrade/state. Check installation permissions and administrator authorization.',
        UPGRADE_STATE_WRITE_FAILED: 'Cannot write upgrade state. Check disk space and .upgrade/state permissions.',
        UPGRADE_TRANSACTION_CONFLICT: 'An upgrade is active or needs recovery. Check its status and log before starting another upgrade.',
        UPGRADE_WORKER_START_FAILED: 'Cannot start the independent upgrade worker. Check .upgrade/state/upgrade-helper.log.',
        UPGRADE_AUTH_EXECUTABLE_MISSING: 'sudo or an upgrade component is missing. Reinstall the full Deb package.',
        UPGRADE_SUDO_NOT_AUTHORIZED: 'The installation user is not authorized for offline upgrades. Reinstall the full Deb package and try again.',
        UPGRADE_AUTH_CANCELLED: 'Administrator authorization was cancelled. The upgrade did not start; you can confirm again.',
        UPGRADE_AUTH_UNAVAILABLE: 'The upgrade authorization tool is unavailable. Check the full Deb installation and sudo configuration.',
		UPGRADE_UNAVAILABLE: 'Offline upgrade service is unavailable. Check the A100 installation and upgrade log.',
		MODEL_TOKEN_PLAN_LIMIT: 'Token Plan usage limit reached. Upgrade your Token Plan or purchase credits to continue. (2056)',
        MAIL_USER_CONFIRMATION_REQUIRED: 'The email has not been sent. Review the draft in Email Agent and click Confirm send.',
        MAIL_CONFIRMATION_INVALID: 'The draft has expired or is invalid. Create a new draft.',
        MAIL_CONFIRMATION_MISMATCH: 'The sending account has changed. Create a new draft.',
        MAIL_SEND_IN_PROGRESS: 'The email is being sent. Do not submit it again.',
        MAIL_SEND_UNCERTAIN: 'Delivery could not be confirmed. Check sent mail and recipient delivery before creating a new draft. The email will not be resent automatically.',
        MAIL_ACCOUNT_DISABLED: 'The mail account is disabled.',
        MAIL_ACCOUNT_NOT_FOUND: 'The mail account no longer exists.',
        MAIL_ACCOUNT_BUSY: 'The mail account is being changed. Try again later.',
        MAIL_SECRET_REQUIRED: 'Save the mail credentials in the secure account dialog first.',
        MAIL_ATTACHMENT_CHANGED: 'An attachment has changed or is unavailable. Upload it again and create a new draft.',
		MODEL_QUOTA_EXHAUSTED: 'The provider account has insufficient balance or quota. Top up or use another credential.',
        INVALID_MODEL: 'Invalid model ID format.',
        MODEL_UNAVAILABLE: 'The selected model is not in the OpenClaw model catalog.',
        INVALID_PROVIDER: 'Invalid model provider ID format.',
        INVALID_API_KEY: 'Invalid API key format.',
        INVALID_SOURCE_POLICY: 'The allowed sources or domain allowlist are invalid.',
        MODEL_PROVIDER_MISMATCH: 'The selected model and provider do not match.',
        OPENCLAW_RESTART_UNCONFIRMED: 'The Gateway restart could not be confirmed. Check service permissions and Gateway logs.',
        OPENCLAW_FULL_RESTART_DENIED: 'Could not fully restart the OpenClaw service. Check service restart permissions and Gateway logs.',
        OPENCLAW_TIMEOUT: 'The OpenClaw operation timed out.',
        OPENCLAW_UNAVAILABLE: 'The OpenClaw CLI was not found.',
        OPENCLAW_INVALID_RESPONSE: 'OpenClaw returned an unreadable response.',
        OPENCLAW_COMMAND_FAILED: 'OpenClaw request failed. Check the Gateway, model configuration, or account quota.',
      };
      message = translations[message] || upgradeMessagesByCode[data?.error?.code] || (path === '/api/v1/settings/model' || path === '/api/v1/settings/model/test' ? localizedModelTestMessage(localizedOpenAIBackendErrorBase(message)) : localizedOpenAIBackendErrorBase(message)) || localizeEnglishValue(message);
    }
    if (state.lang === 'fr') message = A100I18n.error(data?.error?.code, message, 'fr');
	const error = new Error(message);
	error.code = data?.error?.code || '';
	error.status = response.status;
	error.details = data?.error || null;
	throw error;
  }
  return data;
}

async function initBranding() {
  try {
    const response = await fetch('/api/branding', { headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const branding = await response.json();
    state.branding = {
      ...state.branding,
      ...(branding && typeof branding === 'object' ? branding : {}),
    };
    applyBranding();
    if (!document.getElementById('appShell')?.hidden && state.page === 'system') renderPage();
  } catch (error) {
    console.warn('branding load failed', error);
  }
}

function applyBranding() {
  const logoAsset = String(state.branding?.logoAsset || 'assets/anfu-icon.png');
  document.querySelectorAll('[data-brand-logo]').forEach(image => {
    image.src = logoAsset;
  });
  const favicon = document.getElementById('brandFavicon');
  if (favicon) {
    favicon.href = logoAsset;
    favicon.type = /\.png$/i.test(logoAsset) ? 'image/png' : 'image/jpeg';
  }
}

async function backupAgents() {
  try { const result=await apiFetch('/api/v1/agent-backups',{method:'POST',body:'{}'}); state.lastAgentBackup=result; if(isSettingsPage('backup'))renderPage(); toast('智能体备份完成',`${result.path} · ${formatBytes(result.bytes)}`); }
  catch(error) { toast('智能体备份失败',error.message,'warning'); }
}

async function loadOpenClawStatus(force = false) {
  if (state.openClawStatusLoading || (state.openClawStatus && !force)) return state.openClawStatus;
  state.openClawStatusLoading = true;
  if (isSettingsPage('system') || isSettingsPage('model')) renderPage();
  try {
    state.openClawStatus = await apiFetch('/api/v1/openclaw/status');
  } catch (error) {
    state.openClawStatus = { available: false, error: error.message };
  } finally {
    state.openClawStatusLoading = false;
    if (isSettingsPage('system') || isSettingsPage('model')) renderPage();
  }
  return state.openClawStatus;
}

function gatewayRestartFailureMessage(result) {
  if (result?.errorCode === 'full_restart_denied') return text('无法完整重启 OpenClaw 服务，请检查服务权限和 Gateway 日志；未改用进程内重启。', 'Could not fully restart the OpenClaw service. Check service permissions and Gateway logs; no in-process restart was attempted.');
  if (result?.errorCode === 'restart_not_applied') return text('本次重启尚未生效，原 OpenClaw 实例仍在运行。请检查服务权限和 Gateway 日志。', 'The restart has not taken effect. The previous OpenClaw instance is still running. Check service permissions and Gateway logs.');
  if (result?.errorCode === 'rpc_unavailable') return text('Gateway 已启动，但控制连接未恢复，请检查 Gateway 日志。', 'The Gateway started, but its control connection did not recover. Check the Gateway logs.');
  if (result?.errorCode === 'gateway_failed') return text('Gateway 启动失败或已停止，请检查 Gateway 日志。', 'The Gateway failed to start or has stopped. Check the Gateway logs.');
  if (result?.errorCode === 'timeout') return text('等待重启结果超时，请重新查询 Gateway 状态。', 'Waiting for the restart result timed out. Check the Gateway status again.');
  return text('未能完成 Gateway 重启，请检查服务权限和 Gateway 日志。', 'The Gateway restart could not be completed. Check service permissions and Gateway logs.');
}

function reconcileOpenClawRestart(operationState) {
  const active = operationState?.operation;
  if (active?.kind === 'gateway-restart' && (!state.openClawRestart || state.openClawRestart.phase === 'idle')) {
    state.openClawRestart = {phase: 'restarting', operationID: active.id, message: text('正在重启 OpenClaw，请等待网关恢复。', 'Restarting OpenClaw. Waiting for the gateway to recover.')};
  }
  const pending = state.openClawRestart;
  if (!pending || !['restarting', 'uncertain'].includes(pending.phase)) return;
  if (active?.id === pending.operationID && Date.now() - Date.parse(active.startedAt) > 310000) {
    pending.phase = 'uncertain';
    pending.message = text('重启结果暂时无法确认，请查看 Gateway 状态后再操作。', 'The restart result could not be confirmed. Check the Gateway status before another operation.');
  }
  if (!pending.operationID && active?.kind === 'gateway-restart' && active.id !== pending.previousOperationID) pending.operationID = active.id;
  if (active?.id === pending.operationID && active.phase === 'verifying' && operationState.gateway?.ready) {
    pending.message = text('Gateway 已恢复，正在完成本次操作。', 'The Gateway has recovered. Finishing this operation.');
  }
  const result = operationState?.lastOperation;
  if (!pending.operationID || result?.id !== pending.operationID) return;
  if (!['completed', 'failed'].includes(result.phase)) return;
  pending.phase = result.phase;
  pending.message = result.phase === 'completed'
    ? text('重启完成，OpenClaw 网关已恢复。', 'Restart completed. The OpenClaw gateway recovered.')
    : gatewayRestartFailureMessage(result);
}

async function loadOpenClawOperationState(force = false) {
  if (state.openClawOperationStateLoading) return state.openClawOperationState;
  const stateKey = value => JSON.stringify([value?.gateway?.state, value?.gateway?.ready, value?.operation?.id, value?.operation?.phase, value?.lastOperation?.id, value?.lastOperation?.phase, value?.error]);
  const previousKey = stateKey(state.openClawOperationState);
  state.openClawOperationStateLoading = true;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    state.openClawOperationState = await apiFetch('/api/v1/openclaw/operation-state', {signal: controller.signal});
    reconcileOpenClawRestart(state.openClawOperationState);
  } catch (error) {
    // A failed query is not evidence that the Gateway has started restarting.
    state.openClawOperationState = {
      ...state.openClawOperationState,
      gateway: { state: 'unknown', ready: false },
      error: text('无法确认 Gateway 状态，请重新查询；这不代表重启成功或失败。', 'Gateway status could not be confirmed. Check again; this does not confirm restart success or failure.'),
    };
    reconcileOpenClawRestart(state.openClawOperationState);
  } finally {
    clearTimeout(timer);
    state.openClawOperationStateLoading = false;
    syncOpenClawGatePrompt();
    if (previousKey !== stateKey(state.openClawOperationState) && (state.page === 'settings' || isSettingsPage('channels') || isSettingsPage('model') || isSettingsPage('system'))) renderPage();
  }
  const gatewayState = String(state.openClawOperationState?.gateway?.state || '');
  if (state.openClawRestoreLoading || state.openClawRestart?.phase === 'restarting' || state.openClawOperationState?.operation || Object.keys(state.channelActionLoading || {}).length > 0 || ['starting', 'restarting', 'degraded', 'failed', 'unknown'].includes(gatewayState)) {
    monitorOpenClawOperationState();
  } else {
    stopOpenClawOperationMonitor();
  }
  return state.openClawOperationState;
}

function monitorOpenClawOperationState() {
	if (state.openClawOperationMonitor) return;
	state.openClawOperationMonitor = window.setInterval(() => {
		void loadOpenClawOperationState(true);
	}, 3500);
}

function stopOpenClawOperationMonitor() {
	if (!state.openClawOperationMonitor) return;
	window.clearInterval(state.openClawOperationMonitor);
	state.openClawOperationMonitor = null;
}

function openClawCapabilityBlockReason(capability) {
  const operationState = state.openClawOperationState || {};
  const gatewayState = String(operationState.gateway?.state || '').toLowerCase();
  const operation = operationState.operation;
  const modelSyncing = String(state.openClawModels?.gatewaySyncState || '').toLowerCase() === 'syncing';
  const dependent = new Set(['chat', 'model-write', 'channel-write', 'mail-chat', 'mail-config-write', 'dashboard']);
	if (gatewayState === 'unknown' && dependent.has(capability)) return { title: text('Gateway 状态未确认', 'Gateway status unconfirmed'), message: text('暂时无法确认 Gateway 状态，请稍后重试。', 'Gateway status could not be confirmed. Try again shortly.') };
	if (['starting', 'restarting', 'degraded', 'failed'].includes(gatewayState) && dependent.has(capability)) {
		return {
			title: gatewayState === 'failed' ? text('OpenClaw 启动失败', 'OpenClaw failed to start') : gatewayState === 'degraded' ? text('Gateway 控制连接未恢复', 'Gateway control connection is unavailable') : gatewayState === 'restarting' ? text('OpenClaw 正在重启', 'OpenClaw is restarting') : text('OpenClaw 正在启动', 'OpenClaw is starting'),
			message: gatewayState === 'failed' || gatewayState === 'degraded'
				? text('本地功能仍可使用；请重启 OpenClaw 后再执行此操作。', 'Local features remain available. Restart OpenClaw before trying this action again.')
        : text('当前操作依赖 Gateway，请等待它恢复后再试。', 'This action depends on the Gateway. Wait for it to recover and try again.'),
    };
  }
  if (modelSyncing && ['chat', 'model-write', 'channel-write', 'mail-chat'].includes(capability)) {
    return {
      title: text('OpenClaw 正在同步模型', 'OpenClaw is applying the model configuration'),
      message: text('模型配置尚未应用完成，当前操作会在同步结束后可用。', 'The model configuration is still being applied. This action will be available after synchronization completes.'),
    };
  }
  if ((operation?.kind === 'restore-initial' && dependent.has(capability)) || (operation?.kind === 'gateway-restart' && (gatewayState !== 'ready' || ['model-write', 'channel-write', 'mail-config-write'].includes(capability)))) {
    return {
      title: text('OpenClaw 正在处理操作', 'OpenClaw operation in progress'),
      message: text('已有操作尚未结束，请等待完成后再修改配置。', 'An operation is still in progress. Wait before changing configuration.'),
    };
  }
  if (operation && capability === 'model-write' && operation.kind !== 'model-config') {
    return {
      title: text('OpenClaw 正在处理操作', 'OpenClaw operation in progress'),
      message: text('已有 OpenClaw 操作正在处理，请完成后再修改模型。', 'Another OpenClaw operation is in progress. Wait for it to finish before changing models.'),
    };
  }
  if (operation && capability === 'channel-write' && operation.kind !== 'channel-config') {
    return {
      title: text('OpenClaw 正在处理操作', 'OpenClaw operation in progress'),
      message: text('已有 OpenClaw 操作正在处理，请完成后再修改通道。', 'Another OpenClaw operation is in progress. Wait for it to finish before changing channels.'),
    };
  }
  return null;
}

function blockOpenClawCapability(capability) {
  const reason = openClawCapabilityBlockReason(capability);
  if (!reason) return false;
  toast(reason.title, reason.message, 'warning');
  return true;
}

function openClawRestartButtonState() {
  const operation = state.openClawOperationState?.operation;
  const busy = state.openClawRestart?.phase === 'restarting' || operation?.kind === 'gateway-restart';
  const spinning = busy && state.openClawRestart?.phase !== 'uncertain';
  const ready = state.openClawOperationState?.gateway?.ready === true;
  return {
    busy,
    spinning,
    disabled: busy || Boolean(operation && operation.kind !== 'gateway-restart'),
    label: busy
      ? spinning ? ready ? text('处理中', 'Processing') : text('重启中', 'Restarting') : text('等待结果', 'Awaiting result')
      : text('重启 OpenClaw', 'Restart OpenClaw'),
  };
}

function syncOpenClawGatePrompt() {
  const backdrop = document.getElementById('gatewayBlockBackdrop');
  const banner = document.getElementById('openClawStatusBanner');
  if (!backdrop && !banner) return;
  const gatewayState = String(state.openClawOperationState?.gateway?.state || '').toLowerCase();
  const modelSyncing = String(state.openClawModels?.gatewaySyncState || '').toLowerCase() === 'syncing';
  const manualRestarting = state.openClawRestart?.phase === 'restarting' && gatewayState !== 'ready';
  const unknown = gatewayState === 'unknown' || (gatewayState !== 'ready' && state.openClawRestart?.phase === 'uncertain');
	const failed = gatewayState === 'failed';
	const degraded = gatewayState === 'degraded';
	const restarting = !failed && (gatewayState === 'restarting' || manualRestarting) && state.openClawRestart?.phase !== 'uncertain';
	const starting = !failed && !degraded && !restarting && gatewayState === 'starting';
	const gatewayBlocked = starting || restarting || degraded || failed || unknown;
	const shouldShow = gatewayBlocked || modelSyncing;
	const gateState = unknown ? 'unknown' : failed ? 'failed' : degraded ? 'degraded' : restarting ? 'restarting' : starting ? 'starting' : modelSyncing ? 'model-syncing' : '';
  const previous = state.openClawGatePromptState;
  state.openClawGatePromptState = shouldShow ? gateState : '';
  const syncing = modelSyncing && !gatewayBlocked;
  // Keep the legacy backdrop permanently closed. Runtime failures are
  // reported without trapping the user on a page; individual actions use
  // capability guards before they submit a request.
  if (backdrop) backdrop.hidden = true;
  if (!banner) return;
  banner.hidden = !shouldShow;
  banner.dataset.state = gateState;
  const copy = document.getElementById('openClawStatusCopy');
  const iconSlot = document.getElementById('openClawStatusIcon');
  const action = document.getElementById('openClawStatusAction');
  if (!shouldShow) return;
  if (copy) copy.textContent = unknown
    ? text('暂时无法确认 Gateway 状态，请稍后重新查询。', 'Gateway status could not be confirmed. Check again shortly.')
    : syncing
    ? text('OpenClaw 正在应用模型配置；模型写入和依赖新配置的聊天暂时暂停。', 'OpenClaw is applying the model configuration; model writes and chats that depend on it are temporarily paused.')
		: failed
			? text('OpenClaw 未运行，本地功能仍可使用。请重启后再使用模型、通道和聊天。', 'OpenClaw is not running. Local features remain available. Restart it to use models, channels, and chat.')
			: degraded
				? text('OpenClaw 已启动，但 Gateway 控制连接未恢复。本地功能仍可使用，可尝试重启 OpenClaw。', 'OpenClaw has started, but its Gateway control connection has not recovered. Local features remain available. Try restarting OpenClaw.')
			: restarting
        ? text('OpenClaw 正在重启；本地功能仍可使用，相关 AI 操作会在恢复后自动可用。', 'OpenClaw is restarting; local features remain available and dependent AI actions will return when it recovers.')
        : text('OpenClaw 正在启动；本地功能仍可使用，相关 AI 操作会在恢复后自动可用。', 'OpenClaw is starting; local features remain available and dependent AI actions will return when it recovers.');
	if (iconSlot) iconSlot.innerHTML = icon(failed || degraded || unknown ? 'triangle-alert' : syncing ? 'settings-2' : 'loader-circle');
	if (action) {
    const restart = openClawRestartButtonState();
    action.hidden = !(failed || degraded || unknown || restart.busy);
    action.disabled = restart.disabled;
    action.classList.toggle('is-loading', restart.spinning);
    action.innerHTML = `${icon(restart.spinning ? 'loader-circle' : 'rotate-cw')}${restart.label}`;
  }
  if (previous !== gateState || shouldShow) applyIcons();
}

async function loadOpenClawModels(force = false) {
  if (state.openClawModelsPromise) return state.openClawModelsPromise;
  if (state.openClawModelsLoading || (state.openClawModels && !force)) return state.openClawModels;
  state.openClawModelsLoading = true;
  if (isSettingsPage('model') || state.page === 'apps') renderPage();
  state.openClawModelsPromise = (async () => {
    try {
      state.openClawModels = await apiFetch('/api/v1/settings/model');
      state.modelConfigured = isCurrentDefaultModelUsable();
    } catch (error) {
      state.openClawModels = { configured: false, models: [], providers: [], error: error.message };
      state.modelConfigured = false;
    } finally {
      state.openClawModelsLoading = false;
      state.openClawModelsPromise = null;
      // The Applications page displays the default-model capability of Email
      // Agent. Re-render it when the asynchronous model check completes so a
      // browser refresh cannot leave its initial placeholder on screen.
      if (isSettingsPage('model') || isSettingsPage('channels') || state.page === 'apps') renderPage();
      syncOpenClawTopbarEntry();
      syncOpenClawGatePrompt();
    }
    return state.openClawModels;
  })();
  return state.openClawModelsPromise;
}

function monitorModelGatewaySync(syncState) {
  if (syncState !== 'syncing') return;
  const token = ++state.modelSyncMonitorToken;
  const startedAt = Date.now();
  syncOpenClawGatePrompt();
  void (async () => {
    let delay = 2000;
    while (token === state.modelSyncMonitorToken && Date.now() - startedAt < 3 * 60 * 1000) {
      await new Promise(resolve => window.setTimeout(resolve, delay));
      if (token !== state.modelSyncMonitorToken) return;
      const models = await loadOpenClawModels(true);
      await loadOpenClawOperationState(true).catch(() => null);
      const current = models?.gatewaySyncState || '';
      if (current === 'ready') {
        toast(text('OpenClaw 模型同步完成', 'OpenClaw model sync complete'), text('Gateway 已应用最新模型配置。', 'The Gateway has applied the latest model configuration.'), 'success');
        return;
      }
      if (current === 'failed') {
        toast(text('OpenClaw 模型同步失败', 'OpenClaw model sync failed'), models?.gatewaySyncError || text('Gateway 未能应用最新模型配置。', 'The Gateway could not apply the latest model configuration.'), 'warning');
        return;
      }
      delay = Math.min(Math.round(delay * 1.5), 10000);
    }
  })();
}

async function loadOpenClawProviders(force = false) {
  if (state.openClawProvidersPromise) return state.openClawProvidersPromise;
  if (state.openClawProvidersLoading && !force) return state.openClawProviders;
  state.openClawProvidersLoading = true;
  state.openClawProvidersPromise = (async () => {
    try {
      const data = await apiFetch('/api/v1/openclaw/providers');
      state.openClawProviders = data;
      state.openClawProvidersError = '';
    } catch (error) {
      state.openClawProviders = null;
      state.openClawProvidersError = error.message || '';
    } finally {
      state.openClawProvidersLoading = false;
      state.openClawProvidersPromise = null;
    }
    return state.openClawProviders;
  })();
  return state.openClawProvidersPromise;
}

async function loadOpenClawChannels(force = false) {
  if (state.openClawChannelsLoading || (state.openClawChannels && !force)) return state.openClawChannels;
  state.openClawChannelsLoading = true;
  state.openClawChannelsError = '';
  if (isSettingsPage('channels')) renderPage();
  try {
    const data = await apiFetch('/api/v1/openclaw/channels');
    state.openClawChannels = data.channels || [];
    // The catalog is configuration-only. Read the live WeCom status so a
    // server-side duplicate-connection rejection is visible to the operator.
    if (state.openClawChannels.some(item => item.id === 'wecom' && item.configured)) {
      try { await refreshChannelStatus('wecom'); } catch (_) {}
    }
  } catch (error) {
    state.openClawChannels = [];
    state.openClawChannelsError = error.message || '未知错误';
    if (isSettingsPage('channels') && !state.refreshActions.has('refresh-openclaw-channels')) toast(text('OpenClaw 通道读取失败', 'OpenClaw channels failed to load'), error.message, 'warning');
  } finally {
    state.openClawChannelsLoading = false;
    if (isSettingsPage('channels')) renderPage();
  }
  return state.openClawChannels;
}

async function refreshChannelStatus(channel) {
  const data = await apiFetch(`/api/v1/openclaw/channels/${encodeURIComponent(channel)}/status`);
  const normalized = data || {};
  state.openClawChannels = (state.openClawChannels || []).map(item => item.id === channel ? (() => {
    const liveAccounts = Array.isArray(normalized.accounts) ? normalized.accounts.map(account => {
      if (typeof account === 'string') return account;
      return account?.accountId || account?.id || account?.account || account?.name || account?.username || '';
    }).filter(Boolean) : [];
    // Gateway status often exposes only the active/default account. Keep the
    // configured account IDs from the catalog and merge live status into it.
    const accounts = [...new Set([...(Array.isArray(item.accounts) ? item.accounts : []), ...liveAccounts])];
    return {
      ...item,
      configured: normalized.configured ?? item.configured,
      enabled: normalized.enabled ?? item.enabled,
      running: normalized.running ?? item.running,
      connected: normalized.connected ?? item.connected,
      accountCount: accounts.length || item.accountCount,
      accounts,
      lastError: normalized.lastError ?? item.lastError,
      status: normalized.label || item.status,
    };
  })() : item);
  if (isSettingsPage('channels')) renderPage();
  return normalized;
}

async function loadChannelSkillData(force = false) {
  if (state.channelSkillLoading) return;
  state.channelSkillError = '';
  state.channelSkillDefinitions = [];
  state.channelSkillRoutes = [];
  state.channelSkillSessions = [];
}

async function loadEmailSettings(force = false) {
  if (state.emailSettingsLoading || (state.emailSettings && !force)) return state.emailSettings;
  state.emailSettingsLoading = true;
  state.emailSettingsError = '';
  if (isSettingsPage('email')) renderPage();
  try {
    state.emailSettings = await apiFetch('/api/v1/email');
  } catch (error) {
    state.emailSettings = null;
    state.emailSettingsError = error.message || text('邮件设置读取失败', 'Failed to load email settings');
  } finally {
    state.emailSettingsLoading = false;
    if (isSettingsPage('email')) renderPage();
  }
  void loadEmailDiagnostics(force);
  return state.emailSettings;
}

async function loadEmailDiagnostics(force = false) {
  if (state.emailDiagnosticsLoading || (state.emailDiagnostics && !force)) return state.emailDiagnostics;
  state.emailDiagnosticsLoading = true;
  try {
    state.emailDiagnostics = await apiFetch('/api/v1/email/diagnostics');
  } catch (error) {
    state.emailDiagnostics = { warning: error.message || text('诊断信息读取失败', 'Failed to load diagnostics') };
  } finally {
    state.emailDiagnosticsLoading = false;
    if (isSettingsPage('email') || state.page === 'apps') renderPage();
    maybeOpenMailboxDeepLink();
  }
  return state.emailDiagnostics;
}

async function loadSystemHealth(force = false) {
  if (state.systemHealthLoading || (state.systemHealth && !force)) return state.systemHealth;
  state.systemHealthLoading = true;
  if (isSettingsPage('system') || isSettingsPage('upgrade')) renderPage();
  try {
    state.systemHealth = await apiFetch('/api/v1/system/health');
  } catch (error) {
    state.systemHealth = { status: 'error', error: error.message };
  } finally {
    state.systemHealthLoading = false;
    if (isSettingsPage('system') || isSettingsPage('upgrade')) renderPage();
  }
  return state.systemHealth;
}

async function loadMemoryPluginStatus(force = false) {
  if (state.memoryPluginLoading || (state.memoryPluginStatus && !force)) return state.memoryPluginStatus;
  state.memoryPluginLoading = true;
  try {
    state.memoryPluginStatus = await apiFetch('/api/v1/openclaw/memory-core');
  } catch (error) {
    state.memoryPluginStatus = { installed: false, enabled: false, error: error.message };
  } finally {
    state.memoryPluginLoading = false;
    if (state.page === 'settings') renderPage();
  }
  return state.memoryPluginStatus;
}

function loadPageOpenClawData() {
  if (['model', 'channels', 'email'].includes(state.page)) void loadOpenClawOperationState();
  const settingsPages = ['settings','model','channels','email','backup','system','upgrade','apps'];
  if (!settingsPages.includes(state.page)) return;
  const activeTab = state.page === 'settings' ? state.settingsTab : state.page;
  if (activeTab === 'model') void loadOpenClawModels();
  if (activeTab === 'model') void loadOpenClawProviders();
  if (['model', 'channels', 'email'].includes(activeTab)) void loadOpenClawOperationState();
  if (activeTab === 'channels') {
    void loadOpenClawModels();
    void loadOpenClawChannels();
	void loadOpenClawOperationState();
  }
  if (activeTab === 'system') {
    void loadOpenClawStatus();
	void loadOpenClawOperationState();
    void loadSystemHealth();
  }
  if (state.page === 'settings') {
    void loadWebSearchSettings();
    void loadLongMemory();
    void loadOpenClawStatus();
    void loadOpenClawOperationState();
    void loadMemoryPluginStatus();
  }
  if (activeTab === 'upgrade') void loadSystemHealth();
  if (activeTab === 'email') void loadEmailSettings();
  if (state.page === 'apps') {
    void loadOpenClawModels();
    void loadMailApp();
    void loadEmailDiagnostics();
  }
}

function setPage(page) {
  if (!Object.hasOwn(pageMeta, page)) return;
  state.page = page;
  syncPageHeading();
  document.querySelectorAll('.nav-item').forEach(item => item.classList.toggle('active', item.dataset.page === page));
  document.getElementById('sidebar').classList.remove('open');
  renderPage();
  syncOpenClawGatePrompt();
  loadPageOpenClawData();
  history.replaceState(null, '', `#${page}`);
  document.getElementById('pageRoot').focus({ preventScroll: true });
}

function renderPage() {
  if (['model','channels','email','backup','system','upgrade'].includes(state.page)) state.settingsTab = state.page;
  const renderers = { settings: renderSettings,
    model: () => renderSettingsContent('model'), channels: () => renderSettingsContent('channels'), apps: renderAppsPage, email: () => renderSettingsContent('email'), backup: () => renderSettingsContent('backup'), system: () => renderSettingsContent('system'), upgrade: () => renderSettingsContent('upgrade') };
  document.getElementById('pageRoot').innerHTML = renderers[state.page]();
  normalizeModuleHeading();
  applyIcons();
  applyEnglishUI(document.getElementById('pageRoot'));
  syncSetupProgress();
  syncOpenClawTopbarEntry();
  syncOpenClawGatePrompt();
  wirePageSpecific();
}

function normalizeModuleHeading() {
  const modules = {
    model: { zh: '模型设置', en: 'LLM Settings' },
    channels: { zh: '通道绑定', en: 'Channel Binding' },
    apps: { zh: '应用', en: 'Application' },
    settings: { zh: '设置', en: 'Settings' },
    system: { zh: '系统信息', en: 'System Info' },
    upgrade: { zh: '升级', en: 'Upgrade' },
    email: { zh: '邮箱智能体', en: 'Email Agent' },
    backup: { zh: '智能体数据备份', en: 'Agent Backup' },
  };
  const module = modules[state.page];
  if (!module) return;
  const heading = document.querySelector('#pageRoot > .panel > .panel-head h2, #pageRoot > .panel > .panel-head h3');
  if (!heading) return;
  heading.classList.add('module-title');
  heading.replaceChildren(document.createTextNode(text(module.zh, module.en)));
}

function upsertRecord(records, record) {
  const index = records.findIndex(item => item.id === record.id);
  if (index >= 0) records.splice(index, 1, record);
  else records.unshift(record);
}

function removeRecord(records, id) {
  const index = records.findIndex(item => item.id === id);
  if (index >= 0) records.splice(index, 1);
}

function emailAddressList(id) {
  return formText(id).split(/[;,，\s]+/).map(item => item.trim()).filter(Boolean);
}

function channelActionKey(channel, action) {
  return `${String(channel || '').toLowerCase()}::${String(action || '').toLowerCase()}`;
}

function isChannelActionLoading(channel, action) {
  return Boolean(state.channelActionLoading[channelActionKey(channel, action)]);
}

function channelActionLoadingDetail(channel, action) {
  return state.channelActionLoading[channelActionKey(channel, action)]?.detail || '';
}

function setChannelActionLoading(channel, action, detail = '') {
  const key = channelActionKey(channel, action);
  state.channelActionLoading = { ...state.channelActionLoading, [key]: { channel, action, detail, startedAt: Date.now() } };
	monitorOpenClawOperationState();
	void loadOpenClawOperationState(true);
  renderPage();
}

function clearChannelActionLoading(channel, action) {
  const key = channelActionKey(channel, action);
  if (!state.channelActionLoading[key]) return;
  const next = { ...state.channelActionLoading };
  delete next[key];
  state.channelActionLoading = next;
	void loadOpenClawOperationState(true);
  renderPage();
}

function offlineUpgradeModal() {
  openModal({
    title: text('导入离线升级包', 'Import offline upgrade package'),
    eyebrow: text('版本升级 / 管理员操作', 'Upgrade / Administrator action'),
    dismissOnBackdrop:false,
    body: `<input id="upgradeFileInput" type="file" accept=".zip" hidden><div class="upload-zone"><div><span class="upload-icon">${icon('package-open')}</span><h3>${text('选择 A100 Private AI Assistant 离线升级包', 'Choose an A100 Private AI Assistant offline upgrade package')}</h3><p>${text('仅支持 .zip；导入后校验版本、架构、签名、完整性和兼容性。校验通过后仍需确认才会安装。', 'Only .zip files are supported. Version, architecture, signature, integrity and compatibility are verified before a separate installation confirmation.')}</p><button class="button primary" data-action="choose-upgrade-package">${icon('file-up')}${text('选择 .zip 升级包', 'Choose .zip package')}</button></div></div><div class="model-warning" style="margin-top:14px"><span>${icon('shield-check')} ${text('普通升级仅替换包中声明的 A100 Web 或受管智能体插件，不覆盖用户配置和数据。恢复出厂包会明确显示清空范围，需再次确认。', 'A normal upgrade replaces only the declared A100 Web program or managed Agent plugins and preserves user data. A factory-reset package explicitly shows its data-clearing scope and requires another confirmation.')}</span></div>`,
    footer: `<button class="button" data-action="close-modal">${text('取消', 'Cancel')}</button>`
  });
  document.getElementById('upgradeFileInput').addEventListener('change', e => verifyUpgradePackage(e.target.files[0]));
  void showPendingOfflineUpgrade();
}

function upgradeImportStatusHTML(code, message, loading=false, warning=false) {
  const statusCode=String(code||'').trim();
  return `<div class="model-warning${warning?' error':''}" style="margin-top:14px" role="status" aria-live="polite"><span>${icon(loading?'loader-circle':warning?'triangle-alert':'check-circle-2')} <strong>${text('状态码','Status code')}：${escapeHTML(statusCode)}</strong><br>${escapeHTML(message||'')}</span></div>`;
}

async function showPendingOfflineUpgrade() {
  try {
    const status=await apiFetch('/api/v1/system/upgrade/status');
    const pending=status.pendingImport;
    if(!pending?.uploadId || state.selectedUpgradeFile || !document.getElementById('upgradeFileInput'))return;
    state.pendingUpgrade={uploadId:pending.uploadId,factoryReset:pending.action==='factory-reset'};
    const body=document.getElementById('modalBody');
    const footer=document.getElementById('modalFooter');
    if(!body||!footer)return;
    const isFactoryReset=pending.action==='factory-reset';
    body.innerHTML=`${upgradeImportStatusHTML('UPGRADE_VERIFIED',text('已有升级包已完成后端校验，等待确认安装。','An upgrade package has passed backend validation and is waiting for installation confirmation.'))}${isFactoryReset?factoryResetConfirmationHTML():`<div class="empty-state"><div>${icon('package-check')}</div><div><h3>${text('已有待安装升级包', 'An upgrade package is waiting')}</h3><p>${text('该包已通过校验。可确认安装，或取消导入以释放本地空间后选择其它升级包。', 'This package has been verified. Confirm installation, or cancel the import to free local space before choosing another package.')}</p></div></div>`}`;
    footer.innerHTML=`<button class="button" data-action="cancel-imported-upgrade">${text('取消导入', 'Cancel import')}</button><button id="confirmOfflineUpgradeButton" class="button primary" data-action="confirm-offline-upgrade"${isFactoryReset?' disabled':''}>${icon('shield-check')}${text(isFactoryReset?'确认恢复出厂':'确认安装', isFactoryReset?'Confirm factory reset':'Confirm install')}</button>`;
    if(isFactoryReset)bindFactoryResetConfirmation();
    applyIcons();
  } catch (_) {
    // The normal import form remains usable when the optional status read is unavailable.
  }
}

function verifyUpgradePackage(file) {
  if (!file || state.upgradeImportPending) return;
  const body = document.getElementById('modalBody');
  const footer = document.getElementById('modalFooter');
  const valid = file.name.toLowerCase().endsWith('.zip');
  state.selectedUpgradeFile=valid?file:null;
  body.innerHTML = `<div class="upgrade-file"><span class="upload-icon">${icon(valid ? 'file-check-2' : 'file-warning')}</span><div><strong data-user-content>${escapeHTML(file.name)}</strong><small>${formatBytes(file.size)} · ${text('本机文件', 'Local file')}</small></div></div><div class="upgrade-checks"><div>${icon(valid?'check-circle-2':'circle-x')}<span>${text('文件扩展名', 'File extension')}</span><strong>${valid?text('通过本地检查','Local check passed'):text('失败','Failed')}</strong></div><div>${icon('cpu')}<span>${text('目标架构', 'Target architecture')}</span><strong>${text('等待后端解析','Waiting for backend')}</strong></div><div>${icon('shield-check')}<span>${text('签名与完整性', 'Signature and integrity')}</span><strong>${text('等待后端校验','Waiting for backend')}</strong></div><div>${icon('hard-drive')}<span>${text('磁盘空间', 'Disk space')}</span><strong>${text('安装前校验','Checked before install')}</strong></div></div>`;
  footer.innerHTML = `<button class="button" data-action="close-modal">${text('取消', 'Cancel')}</button>${valid ? `<button id="importUpgradePackageButton" class="button primary" data-action="import-upgrade-package">${icon('shield-check')}${text('提交后端校验', 'Submit for backend validation')}</button>` : ''}`;
  applyIcons();
}

async function importOfflineUpgrade() {
  if(!state.selectedUpgradeFile||state.upgradeImportPending)return;
  state.upgradeImportPending=true;
  state.modalDismissOnBackdrop=false;
  const selectedFile=state.selectedUpgradeFile;
  const form=new FormData();form.append('file',state.selectedUpgradeFile);
  const bodyBefore=document.getElementById('modalBody');
  const footerBefore=document.getElementById('modalFooter');
  if(bodyBefore)bodyBefore.innerHTML=`<div class="upgrade-file"><span class="upload-icon">${icon('file-up')}</span><div><strong>${escapeHTML(selectedFile.name)}</strong><small>${formatBytes(selectedFile.size)} · ${text('正在上传并校验','Uploading and validating')}</small></div></div>${upgradeImportStatusHTML('UPGRADE_VERIFYING',text('后端正在校验包版本、架构、签名、完整性和兼容性，请勿重复提交。','The backend is validating package version, architecture, signature, integrity, and compatibility. Do not submit again.'),true)}`;
  if(footerBefore)footerBefore.innerHTML=`<button class="button" disabled>${text('校验中','Validating')}</button><button id="importUpgradePackageButton" class="button primary" disabled>${icon('loader-circle')}${text('后端校验中','Backend validation in progress')}</button>`;
  applyIcons();
  try {
    const result=await apiFetch('/api/v1/system/upgrade/import',{method:'POST',body:form});
    state.pendingUpgrade=result;
    const manifest=result.verification?.manifest||{};
    const factoryReset=manifest.openclawPolicy?.action==='factory-reset';
    state.pendingUpgrade={...result,factoryReset};
    const managedPlugins=Array.isArray(manifest.managedAgentPlugins)?manifest.managedAgentPlugins:[];
    const managedPluginNames=managedPlugins.map(plugin=>String(plugin?.id||'').trim()).filter(Boolean);
    const upgradesPlugins=managedPluginNames.length>0;
    const scope=factoryReset
      ? text('A100 与 OpenClaw', 'A100 and OpenClaw')
      : upgradesPlugins
      ? text(`A100 Web、智能体插件（${managedPluginNames.join(', ')}）`, `A100 Web and Agent plugin(s) (${managedPluginNames.join(', ')})`)
      : text('A100 Web', 'A100 Web');
    const impact=upgradesPlugins
      ? text('用户配置、邮箱账户、通道和聊天记录会保留。', 'User configuration, mail accounts, channels, and chat history will be preserved.')
      : text('用户配置和数据会保留。', 'User configuration and data will be preserved.');
    const body=document.getElementById('modalBody');
    const footer=document.getElementById('modalFooter');
    if(!body||!footer){state.upgradeImportPending=false;state.modalDismissOnBackdrop=false;return;}
    body.innerHTML=`<div class="upgrade-checks"><div>${icon('package-check')}<span>${text('包版本', 'Package version')}</span><strong>${escapeHTML(manifest.appVersion||'')}</strong></div><div>${icon('shield-check')}<span>${text('签名校验', 'Signature')}</span><strong>${text('校验通过', 'Verified')}</strong></div><div>${icon('boxes')}<span>${text('升级内容', 'Upgrade contents')}</span><strong>${escapeHTML(scope)}</strong></div></div>${factoryReset?factoryResetConfirmationHTML():`<div class="model-warning" style="margin-top:14px"><span>${icon('info')} ${escapeHTML(impact)}</span></div>`}`;
    footer.innerHTML=`<button class="button" data-action="cancel-imported-upgrade">${text('取消导入', 'Cancel import')}</button><button id="confirmOfflineUpgradeButton" class="button primary" data-action="confirm-offline-upgrade"${factoryReset?' disabled':''}>${icon('shield-check')}${text(factoryReset?'确认恢复出厂':'确认安装', factoryReset?'Confirm factory reset':'Confirm install')}</button>`;
    if(factoryReset)bindFactoryResetConfirmation();
    applyIcons();
  } catch(error){
    state.upgradeImportPending=false;
    state.modalDismissOnBackdrop=false;
    verifyUpgradePackage(selectedFile);
    const retryBody=document.getElementById('modalBody');
    if(retryBody)retryBody.insertAdjacentHTML('beforeend',upgradeImportStatusHTML(error.code||'UPGRADE_IMPORT_FAILED',localizeEnglishValue(error.message),false,true));
    applyIcons();
    toast(text('升级包无法导入', 'Upgrade package cannot be imported'), localizeEnglishValue(error.message), 'warning');
    return;
  }
  state.upgradeImportPending=false;
  state.modalDismissOnBackdrop=false;
}

function factoryResetConfirmationHTML() {
  return `<div class="model-warning" style="margin-top:14px"><span>${icon('triangle-alert')} ${text('将恢复 A100 和 OpenClaw 初始状态，并清除模型、通道、邮箱账户、聊天记录和应用数据。请输入 RESET 确认。', 'A100 and OpenClaw will return to their initial state. Models, channels, mail accounts, chat history, and application data will be cleared. Type RESET to confirm.')}</span></div><div style="margin-top:12px"><input id="factoryResetConfirmation" class="input" autocomplete="off" placeholder="RESET" aria-label="Factory reset confirmation"></div>`;
}

function bindFactoryResetConfirmation() {
  const input=document.getElementById('factoryResetConfirmation');
  const button=document.getElementById('confirmOfflineUpgradeButton');
  if(!input||!button)return;
  input.addEventListener('input',()=>{button.disabled=input.value.trim().toUpperCase()!=='RESET';});
}

const offlineUpgradeResumeStorageKey='a100-offline-upgrade-resume-v1';

function readOfflineUpgradeResume() {
  try {
    const value=JSON.parse(localStorage.getItem(offlineUpgradeResumeStorageKey)||'null');
    const uploadId=String(value?.uploadId||'').trim();
    if(!/^[a-f0-9]{16,64}$/i.test(uploadId))return null;
    return {uploadId,factoryReset:Boolean(value.factoryReset),reloadPending:Boolean(value.reloadPending),startedAt:String(value.startedAt||'')};
  } catch (_) {
    return null;
  }
}

function writeOfflineUpgradeResume(value) {
  try {
    localStorage.setItem(offlineUpgradeResumeStorageKey,JSON.stringify({
      uploadId:String(value?.uploadId||''),
      factoryReset:Boolean(value?.factoryReset),
      reloadPending:Boolean(value?.reloadPending),
      startedAt:String(value?.startedAt||new Date().toISOString()),
    }));
  } catch (_) { /* Backend status polling still completes when storage is unavailable. */ }
}

function clearOfflineUpgradeResume(uploadId='') {
  try {
    const current=readOfflineUpgradeResume();
    if(!uploadId||!current||current.uploadId===uploadId)localStorage.removeItem(offlineUpgradeResumeStorageKey);
  } catch (_) { /* Nothing else depends on browser persistence. */ }
}

function openOfflineUpgradeProgress(message='') {
  state.upgradeInstallPending=true;
  openModal({
    title:text('正在升级','Upgrading'),
    eyebrow:text('版本升级 / 请勿关闭','Upgrade / Keep this window open'),
    dismissOnBackdrop:false,
    context:{kind:'offline-upgrade-progress'},
    body:`<div class="empty-state"><div>${icon('loader-circle')}</div><div><h3>${text('正在升级','Upgrading')}</h3><p id="upgradeProgressMessage">${escapeHTML(message||text('正在读取升级状态。','Loading upgrade status.'))}</p></div></div>`,
    footer:'',
  });
}

function startOfflineUpgradeStatusPolling(reloadOnTerminal=true) {
  const token=++state.upgradeStatusPollToken;
  void pollOfflineUpgradeStatus(token,reloadOnTerminal);
}

async function restoreOfflineUpgradeModal() {
  if(state.upgradeResumeChecked)return;
  state.upgradeResumeChecked=true;
  const saved=readOfflineUpgradeResume();
  try {
    const status=await apiFetch('/api/v1/system/upgrade/status');
    const phase=String(status?.phase||'idle');
    const active=!['idle','committed','rolled_back','failed'].includes(phase);
    const statusID=String(status?.id||'').trim();
    if(active&&statusID) {
      const transaction=saved?.uploadId===statusID?saved:{uploadId:statusID,factoryReset:false,reloadPending:false,startedAt:new Date().toISOString()};
      state.pendingUpgrade={uploadId:statusID,factoryReset:transaction.factoryReset};
      writeOfflineUpgradeResume(transaction);
      state.upgradeStatusUpdatedAt='';
      state.upgradeStatusObservedAt=Date.now();
      state.upgradeStatusStaleNotified=false;
      openOfflineUpgradeProgress(offlineUpgradeStatusText(status.message,status.errorCode)||text('升级仍在进行，请勿重复提交。','Upgrade is still running. Do not submit it again.'));
      startOfflineUpgradeStatusPolling(!transaction.reloadPending);
      return;
    }
    if(saved&&statusID===saved.uploadId&&['committed','rolled_back','failed'].includes(phase)) {
      clearOfflineUpgradeResume(saved.uploadId);
      state.upgradeInstallPending=false;
      state.pendingUpgrade=null;
      const successful=phase==='committed';
      const title=successful?text('升级完成','Upgrade complete'):text('升级未完成','Upgrade did not complete');
      const detail=offlineUpgradeStatusText(status.message,status.errorCode)||title;
      openModal({
        title,
        eyebrow:text('版本升级 / 最终结果','Upgrade / Final result'),
        dismissOnBackdrop:false,
        body:`<div class="empty-state"><div>${icon(successful?'check-circle-2':'triangle-alert')}</div><div><h3>${escapeHTML(title)}</h3><p>${escapeHTML(detail)}</p></div></div>`,
        footer:`<button class="button" data-action="close-modal">${text('关闭','Close')}</button>`,
      });
      toast(title,detail,successful?'success':'warning');
      return;
    }
    if(saved)clearOfflineUpgradeResume(saved.uploadId);
  } catch (_) {
    // A newly restarted Web process may need a moment before its API is ready.
    if(saved) {
      state.upgradeResumeChecked=false;
      window.setTimeout(()=>void restoreOfflineUpgradeModal(),1000);
    }
  }
}

async function cancelImportedOfflineUpgrade() {
  const uploadId=state.pendingUpgrade?.uploadId;
  if(!uploadId){closeModal();return;}
  try {
    await apiFetch(`/api/v1/system/upgrade/import/${encodeURIComponent(uploadId)}`,{method:'DELETE'});
    state.pendingUpgrade=null;
    state.selectedUpgradeFile=null;
    closeModal();
    toast(text('升级包已取消导入','Upgrade package import cancelled'),text('已释放导入升级包占用的本地空间。','Local space used by the imported upgrade package has been released.'),'success');
  } catch(error) {
    toast(text('无法取消升级包','Could not cancel upgrade package'),localizeEnglishValue(error.message),'warning');
  }
}

async function confirmOfflineUpgrade() {
  const uploadId=state.pendingUpgrade?.uploadId;
  if(!uploadId)return;
  if(state.pendingUpgrade?.factoryReset && document.getElementById('factoryResetConfirmation')?.value.trim().toUpperCase()!=='RESET')return;
	writeOfflineUpgradeResume({uploadId,factoryReset:Boolean(state.pendingUpgrade?.factoryReset),reloadPending:false,startedAt:new Date().toISOString()});
	openOfflineUpgradeProgress(text('正在提交升级任务。','Submitting upgrade task.'));
	state.upgradeStatusUpdatedAt='';
	state.upgradeStatusObservedAt=Date.now();
	state.upgradeStatusStaleNotified=false;
  try {
    await apiFetch('/api/v1/system/upgrade/install',{method:'POST',body:JSON.stringify({uploadId})});
    startOfflineUpgradeStatusPolling(true);
  } catch(error) {
    // The detached worker may stop Web before its acceptance response arrives.
    // A lost connection cannot prove that the upgrade did not start.
    if(!error.status) {
      startOfflineUpgradeStatusPolling(true);
      return;
    }
    clearOfflineUpgradeResume(uploadId);
    state.upgradeInstallPending=false;
    state.modalDismissOnBackdrop=true;
    showOfflineUpgradeResult(text('升级未启动', 'Upgrade did not start'),error.message,false);
    toast(text('升级未启动', 'Upgrade did not start'),localizeEnglishValue(error.message),'warning');
  }
}

function offlineUpgradeStatusText(...args) {
  const value=offlineUpgradeStatusTextBase(...args);
  return state.lang==='fr'?A100I18n.message(value,'fr'):value;
}
function offlineUpgradeStatusTextBase(value, errorCode='') {
  const message=String(value||'');
  if(state.lang === 'zh')return message;
  // Failure codes are the stable contract between the root-owned Helper and
  // the browser. Prefer them to the Chinese diagnostic message so wording
  // changes in the Helper cannot leak Chinese into the English interface.
  const failures={
    UPGRADE_GATEWAY_RESTORE_FAILED:'Upgrade failed. A100 Web recovered, but OpenClaw Gateway did not recover. Check the upgrade log.',
    UPGRADE_OLD_WEB_RESTART_FAILED:'Upgrade failed. The original program was preserved, but A100 Web did not recover. Check the upgrade log.',
    UPGRADE_ROLLBACK_FAILED:'Upgrade failed. Rollback or service recovery did not complete. Check the upgrade log and run the recovery command.',
    UPGRADE_VALIDATION_FAILED:'Upgrade validation failed. The current version was not replaced.',
    UPGRADE_PREPARE_FAILED:'Upgrade preparation failed. The current version was not replaced.',
    UPGRADE_REPLACE_FAILED:'Upgrade replacement failed. Recovery is in progress or the original version was restored.',
    UPGRADE_RESTART_FAILED:'Upgrade restart failed. Recovery is in progress or the original version was restored.',
    UPGRADE_INSTALL_FAILED:'Upgrade failed. The current version was not replaced.',
    UPGRADE_ROLLED_BACK:'Upgrade failed. The original version was restored.',
    UPGRADE_CLEANUP_FAILED:'Upgrade completed, but temporary upgrade files could not be removed. Check the upgrade log.',
  };
  const translations={
    '升级包与当前应用所属厂家不一致，请选择同一厂家的升级包。当前程序和配置未更改。':'The upgrade package and the installed application are from different manufacturers. Select a package from the same manufacturer. The current application and configuration were not changed.',
    '管理员授权已确认，正在启动升级任务':'Administrator authorization confirmed. Starting the upgrade task.',
    '管理员授权已确认，正在校验升级包':'Administrator authorization confirmed. Validating the upgrade package.',
	'管理员授权已确认，正在校验恢复出厂升级包':'Administrator authorization confirmed. Validating the factory-reset package.',
    '升级包校验通过，正在准备暂存':'Package verified. Preparing the staged program.',
    '新版本已完成只读验收，正在等待服务排空':'New version validated. Waiting for active requests to finish.',
    '正在检查 OpenClaw Gateway 服务所有权':'Checking OpenClaw Gateway service ownership.',
    '正在停止 A100 Web 服务；OpenClaw Gateway 保持运行':'Stopping A100 Web. OpenClaw Gateway remains running.',
	'正在停止 A100 Web 和 OpenClaw Gateway，准备更新受管智能体插件':'Stopping A100 Web and OpenClaw Gateway. Preparing the managed Agent plugin update.',
	'正在停止 A100 Web 和 OpenClaw Gateway，准备恢复出厂':'Stopping A100 Web and OpenClaw Gateway. Preparing the factory reset.',
    '正在原子替换 A100 Web 程序':'Replacing the A100 Web program.',
	'正在原子替换 A100 Web 和受管智能体插件':'Replacing the A100 Web program and managed Agent plugins.',
	'正在启动 OpenClaw Gateway 并验证受管智能体插件':'Starting OpenClaw Gateway and validating managed Agent plugins.',
	'正在启动新版本 A100 Web 服务':'Starting the new A100 Web service.',
	'新版本服务已启动，正在确认运行稳定性':'The new service has started. Confirming stability.',
	'恢复出厂包校验通过，正在完成新运行时只读验收':'Factory-reset package verified. Completing read-only runtime validation.',
	'新运行时已完成只读验收，正在等待服务排空':'New runtime validated. Waiting for active requests to finish.',
	'正在替换 A100、OpenClaw 和受管插件，并清空应用数据':'Replacing A100, OpenClaw, and managed plugins, then clearing application data.',
	'正在创建并校验恢复出厂后的数据目录':'Creating and validating the factory-reset data directories.',
	'正在初始化恢复出厂后的 OpenClaw Gateway':'Initializing the factory-reset OpenClaw Gateway.',
	'正在启动恢复出厂后的 A100 Web 服务':'Starting the factory-reset A100 Web service.',
	'恢复出厂升级未通过验收，正在恢复原版本和原数据':'Factory-reset validation failed. Restoring the original runtime and data.',
	'恢复出厂升级完成，新版本服务运行正常':'Factory-reset upgrade complete. The new service is healthy.',
	'恢复出厂升级失败，已恢复原版本和原数据':'Factory-reset upgrade failed. The original runtime and data have been restored.',
	'恢复出厂升级失败，A100 Web 已恢复；OpenClaw Gateway 未恢复，请检查升级日志':'Factory-reset upgrade failed. A100 Web recovered, but OpenClaw Gateway did not recover. Check the upgrade log.',
	'恢复出厂升级失败，OpenClaw Gateway 已恢复；A100 Web 未恢复，请检查升级日志':'Factory-reset upgrade failed. OpenClaw Gateway recovered, but A100 Web did not recover. Check the upgrade log.',
	'恢复出厂升级在替换前中断，已保留原版本和原数据':'Factory-reset upgrade was interrupted before replacement. The original runtime and data were preserved.',
    '升级未通过验收，正在恢复原版本和 Web 服务':'Upgrade validation failed. Restoring the original version and Web service.',
    '升级完成，新版本服务运行正常':'Upgrade complete. The new service is healthy.',
    '升级失败，已恢复原版本':'Upgrade failed. The original version has been restored.',
	'升级失败，A100 Web 已恢复；OpenClaw Gateway 未恢复，请检查升级日志':'Upgrade failed. A100 Web recovered, but OpenClaw Gateway did not recover. Check the upgrade log.',
    '升级在替换前中断，已保留原版本':'Upgrade interrupted before replacement. The original version has been preserved.',
    '升级失败，未替换当前版本':'Upgrade failed. The current version was not replaced.',
    '升级失败，原程序已保留但服务恢复失败，请检查升级日志':'Upgrade failed. The original program was preserved, but service recovery failed. Check the upgrade log.',
    '升级失败，原程序已保留但服务未就绪，请检查升级日志':'Upgrade failed. The original program was preserved, but the service is not ready. Check the upgrade log.',
    '升级失败，回滚或旧服务恢复未完成，请检查升级日志并执行恢复命令':'Upgrade failed. Rollback or service recovery is incomplete. Check the upgrade log and run the recovery command.',
  };
  return translations[message]||failures[errorCode]||localizeEnglishValue(message);
}

function showOfflineUpgradeResult(title,message,successful) {
  state.modalDismissOnBackdrop=false;
  const body=document.getElementById('modalBody');
  const footer=document.getElementById('modalFooter');
  if(body)body.innerHTML=`<div class="empty-state"><div>${icon(successful?'check-circle-2':'triangle-alert')}</div><div><h3>${escapeHTML(title)}</h3><p>${escapeHTML(message)}</p></div></div>`;
  if(footer)footer.innerHTML=`<button class="button" data-action="close-modal">${text('关闭', 'Close')}</button>`;
  applyIcons();
}

async function pollOfflineUpgradeStatus(token=state.upgradeStatusPollToken,reloadOnTerminal=true) {
  if(token!==state.upgradeStatusPollToken)return;
  const message=document.getElementById('upgradeProgressMessage');
  try {
    const status=await apiFetch('/api/v1/system/upgrade/status');
	const expectedID=state.pendingUpgrade?.uploadId;
	if(expectedID && status.id && status.id!==expectedID) {
		if(message)message.textContent=text('尚未读取到本次升级事务，正在等待确认；请勿重复提交。','Waiting for this upgrade transaction to be confirmed. Do not submit it again.');
		if(state.upgradeStatusObservedAt && Date.now()-state.upgradeStatusObservedAt>120000 && message) {
			message.textContent=text('超过 2 分钟未读取到本次升级事务，请检查升级日志确认是否已受理。','This upgrade transaction has not been found for over 2 minutes. Check the upgrade log to confirm whether it was accepted.');
		}
		window.setTimeout(()=>void pollOfflineUpgradeStatus(token,reloadOnTerminal),1000);
		return;
	}
	if(status.phase==='idle') {
		clearOfflineUpgradeResume(state.pendingUpgrade?.uploadId);
		state.upgradeInstallPending=false;
		state.modalDismissOnBackdrop=true;
		state.pendingUpgrade=null;
		const detail=text('未读取到已受理的升级事务；升级未开始，请查看升级日志后重新确认。','No accepted upgrade transaction was found. The upgrade did not start; check the upgrade log before confirming again.');
		showOfflineUpgradeResult(text('升级未启动','Upgrade did not start'),detail,false);
		toast(text('升级未启动','Upgrade did not start'),detail,'warning');
		return;
	}
	if(status.updatedAt && status.updatedAt!==state.upgradeStatusUpdatedAt) {
		state.upgradeStatusUpdatedAt=status.updatedAt;
		state.upgradeStatusObservedAt=Date.now();
		state.upgradeStatusStaleNotified=false;
	}
	    let detail=offlineUpgradeStatusText(status.message,status.errorCode)||text('正在升级，请勿关闭应用。','Upgrade in progress. Do not close the application.');
	    if(status.recoverySuggested)detail=text('升级状态长时间未更新。关闭并重新启动 A100 后系统会自动恢复或回滚；请勿重复导入。','Upgrade status has not changed for a long time. Restart A100 to automatically recover or roll back; do not import another package.');
	    if(status.cleanupWarning)detail+=` ${text('升级已完成，但临时升级文件尚待清理。','The upgrade completed, but temporary upgrade files still need cleanup.')}`;
    if(message)message.textContent=`${Number(status.progress)||0}% · ${detail}`;
    if(['committed','rolled_back','failed'].includes(status.phase)) {
      const successful=status.phase==='committed';
      const title=successful?text('升级完成','Upgrade complete'):text('升级未完成','Upgrade did not complete');
      const completedID=String(status.id||state.pendingUpgrade?.uploadId||'');
      if(reloadOnTerminal) {
        const saved=readOfflineUpgradeResume();
        writeOfflineUpgradeResume({...(saved||{}),uploadId:completedID,factoryReset:Boolean(saved?.factoryReset),reloadPending:true});
        if(message)message.textContent=successful?text('升级完成，正在重新载入新版本界面。','Upgrade complete. Reloading the new interface.'):text('升级已结束，正在重新载入界面以显示最终结果。','Upgrade finished. Reloading the interface to show the final result.');
        window.setTimeout(()=>window.location.reload(),500);
        return;
      }
      clearOfflineUpgradeResume(completedID);
      state.upgradeInstallPending=false;
      state.modalDismissOnBackdrop=true;
      state.pendingUpgrade=null;
      showOfflineUpgradeResult(title,detail,successful);
      toast(title,detail,successful?'success':'warning');
      return;
    }
	if(state.upgradeStatusObservedAt && Date.now()-state.upgradeStatusObservedAt>120000) {
		state.upgradeStatusStaleNotified=true;
		if(message)message.textContent=text('升级进度超过 2 分钟未更新。系统仍会继续恢复或回滚，请查看升级日志。','Upgrade progress has not changed for over 2 minutes. The system will continue recovery or rollback; check the upgrade log.');
	}
  } catch (_) {
    if(!state.upgradeStatusStaleNotified && state.upgradeStatusObservedAt && Date.now()-state.upgradeStatusObservedAt>120000) {
      state.upgradeStatusStaleNotified=true;
      if(message)message.textContent=text('升级状态超过 2 分钟不可读取。系统仍会继续恢复或回滚，请查看升级日志。','Upgrade status has been unavailable for over 2 minutes. The system will continue recovery or rollback; check the upgrade log.');
    } else if(message) {
      message.textContent=text('A100 Web 正在切换版本，等待服务恢复。','A100 Web is switching versions. Waiting for service recovery.');
    }
  }
  window.setTimeout(()=>void pollOfflineUpgradeStatus(token,reloadOnTerminal),1000);
}

async function showUpgradeHistory() {
  try {
    const result=await apiFetch('/api/v1/system/upgrade/history');
    const items=Array.isArray(result.items)?result.items.map(item=>{
      if(!item||typeof item!=='object')return item;
      return {...item,message:offlineUpgradeStatusText(item.message,item.errorCode)};
    }):[];
    openModal({title:text('升级记录','Upgrade history'),eyebrow:text('版本升级 / 审计日志','Upgrade / Audit log'),body:items.length?`<pre>${escapeHTML(JSON.stringify(items,null,2))}</pre>`:`<div class="empty-state">${icon('history')}<div><h3>${text('暂无升级记录','No upgrade history')}</h3><p>${text('尚未执行过后端离线升级。','No offline backend upgrade has been performed yet.')}</p></div></div>`,footer:`<button class="button" data-action="close-modal">${text('关闭','Close')}</button>`});
  }
  catch(error){toast(text('升级记录读取失败','Failed to load upgrade history'),localizeEnglishValue(error.message),'warning');}
}

function renderSettings() {
  const restart = openClawRestartButtonState();
  const status = state.openClawStatus;
  const restartState = state.openClawRestart || { phase: 'idle', message: '' };
  return `<section class="panel settings-controls-panel">
    <header class="panel-head"><div><h2>${icon('settings-2')}${text('设置','Settings')}</h2><p>${text('管理 OpenClaw 运行操作。','Manage OpenClaw runtime operations.')}</p></div></header>
    ${renderWebSearchRow()}
    ${renderLongMemoryRow()}
    <div class="setting-row"><span class="setting-icon">${icon('bot')}</span><div class="setting-copy"><strong>OpenClaw</strong><span>${state.openClawStatusLoading?text('正在读取状态','Loading status'):status?.available?text('运行中','Running'):escapeHTML(status?.error||text('状态未知','Status unknown'))}</span><small class="setting-inline-help">${text('重启会短暂中断聊天与通道连接。','Restart briefly interrupts chat and channel connections.')}</small>${restartState.phase!=='idle'?`<small class="setting-inline-help restart-status ${escapeAttr(restartState.phase)}">${escapeHTML(restartState.message)}</small>`:''}</div><button class="button small warning ${restart.spinning?'is-loading':''}" data-action="restart-openclaw" ${restart.disabled?'disabled':''}>${icon(restart.spinning?'loader-circle':'rotate-cw')}${restart.label}</button></div>
  </section>`;
}

function renderSettingsContent(tab) {
  if (tab) state.settingsTab = tab;
  const backup = () => `<section class="panel"><header class="panel-head"><div><h3>${text('智能体数据备份', 'Agent Backup')}</h3><p>${text('备份智能体初始化配置、技能、会话和用户操作记录。', 'Back up agent bootstrap configuration, skills, sessions and operation records.')}</p></div></header><div class="setting-row"><span class="setting-icon">${icon('folder-cog')}</span><div class="setting-copy"><strong>${text('备份目录', 'Backup location')}</strong><span>${text('当前由设备后端写入本地备份区。', 'The backend writes backups to the local appliance backup area.')}</span></div><button class="button small" data-action="choose-backup">${text('目录说明', 'Details')}</button></div><div class="setting-row"><span class="setting-icon">${icon('archive')}</span><div class="setting-copy"><strong>${text('本次会话最近备份', 'Latest backup in this session')}</strong><span>${state.lastAgentBackup?`${escapeHTML(state.lastAgentBackup.path)} · ${formatBytes(state.lastAgentBackup.bytes)}`:text('尚未执行备份', 'No backup has been created yet')}</span></div><button class="button primary small" data-action="agent-backup">${text('立即备份', 'Back up now')}</button></div></section>`;
  const upgrade = () => {
    const health = state.systemHealth;
    const version = health?.build?.version || text('读取中', 'Loading');
    const architecture = health?.runtime?.archLabel || text('读取中', 'Loading');
    return `<section class="panel"><header class="panel-head"><div><h3>${text('升级', 'Upgrade')}</h3><p>${text('支持手动导入离线升级包，不启用在线热升级。', 'Supports manual offline upgrade packages; online hot upgrades are disabled.')}</p></div><span class="badge neutral">${text('离线升级', 'Offline')}</span></header><div class="setting-row"><span class="setting-icon">${icon('package-check')}</span><div class="setting-copy"><strong>${text('当前版本', 'Current version')}</strong><span>${escapeHTML(version)} · ${escapeHTML(architecture)}</span></div><span class="setting-value">${text('运行正常', 'Running')}</span></div><div class="setting-row"><span class="setting-icon">${icon('upload')}</span><div class="setting-copy"><strong>${text('导入离线升级包', 'Import offline package')}</strong><span>${text('选择本机 .zip 包，校验通过并确认后安装。', 'Choose a local .zip package, verify it, then confirm installation.')}</span></div><button class="button primary small" data-action="offline-upgrade">${icon('upload')}${text('选择升级包', 'Choose package')}</button></div></section>`;
  };
  switch (state.settingsTab) {
    case 'channels': return renderChannelSettings();
    case 'email': return renderEmailSettings();
    case 'system': return renderSystemSettings();
    case 'settings': return renderSettings();
    case 'upgrade': return upgrade();
    case 'backup': return backup();
    case 'model':
    default: return renderModelSettings();
  }
}

function renderChannelSettings() {
  const channels = state.openClawChannels || [];
  if (state.openClawChannelsLoading && !channels.length) return `<section class="panel"><div class="empty-state">${icon('loader-circle')}<div><h3>${text('正在读取 OpenClaw 通道目录', 'Loading OpenClaw channel catalog')}</h3><p>${text('读取当前固定版本支持的聊天通道和账号状态。', 'Reading supported chat channels and account status from the pinned OpenClaw version.')}</p></div></div></section>`;
  if (state.openClawChannelsError && !channels.length) return `<section class="panel"><header class="panel-head"><div><h3>💬 ${text('通道绑定', 'Channel Binding')}</h3><p>${text('OpenClaw 通道目录未能加载。', 'OpenClaw channel catalog could not be loaded.')}</p></div>${refreshButton('refresh-openclaw-channels', text('重试读取通道', 'Retry channels'))}</header><div class="model-warning error"><span>${icon('triangle-alert')} ${text('通道读取失败', 'Channel load failed')}：${escapeHTML(state.openClawChannelsError)}</span></div><div class="empty-state"><p>${text('请重试；如果仍失败，请检查 OpenClaw CLI 和服务状态。', 'Retry; if it still fails, check OpenClaw CLI and service status.')}</p></div></section>`;
  const { visibleChannels } = channelSearchResults();
  return `<section class="panel"><header class="panel-head"><div><h3>💬 ${text('通道绑定', 'Channel Binding')}</h3></div><div class="inline-actions">${refreshButton('refresh-openclaw-channels',text('刷新通道','Refresh channels'))}</div></header><div class="model-warning model-warning-inline"><span>${icon('info')}</span><span>${text('若需要更多的通道绑定，请进入 OpenClaw 界面进行通道下载和绑定。', 'For additional channels, open the OpenClaw interface to download and bind them.')}</span></div><div class="settings-filter-row"><label class="field-search">${icon('search')}<input id="channelSearch" value="${escapeAttr(state.channelSearch)}" placeholder="${text('搜索通道', 'Search channels')}"></label><span id="channelSearchResultCount" class="result-count">${channelSearchResultCount(visibleChannels.length, channels.length)}</span></div><div id="channelSearchResults" class="settings-subsection">${renderChannelSearchRows(visibleChannels)}</div></section>`;
}

function channelSearchResults() {
  const channels = state.openClawChannels || [];
  const query = normalizeSearch(state.channelSearch);
  const orderedChannels = [...channels].sort(compareChannelDisplayOrder);
  return { channels, visibleChannels: query ? orderedChannels.filter(channel=>channelSearchText(channel).includes(query)) : orderedChannels };
}

function channelSearchResultCount(visibleCount, totalCount) {
  return text(`当前显示 ${visibleCount}/${totalCount} 个通道`, `Showing ${visibleCount}/${totalCount} channels`);
}

function renderChannelSearchRows(channels) {
  return channels.map(renderChannelSettingRow).join('') || `<div class="empty-state"><p>${text('暂无可用通道', 'No channels available')}</p></div>`;
}

function refreshChannelSearchResults() {
  const { channels, visibleChannels } = channelSearchResults();
  const count = document.getElementById('channelSearchResultCount');
  const rows = document.getElementById('channelSearchResults');
  if (!count || !rows) return;
  count.textContent = channelSearchResultCount(visibleChannels.length, channels.length);
  rows.innerHTML = renderChannelSearchRows(visibleChannels);
  applyIcons();
}

function renderEmailSettings() {
  const diag = state.emailDiagnostics || {};
  return `<section class="panel email-panel"><header class="panel-head"><div><h3>${icon('mail')}${text('邮箱智能体','Email Agent')}</h3><p>${text(`已配置 ${diag.mailAccounts || 0} 个账号；凭据请通过邮箱智能体的独立安全弹窗保存。`,` ${diag.mailAccounts || 0} account(s) configured; save credentials through the Email Agent secure dialog.`)}</p>${!state.modelConfigured?`<small class="model-inline-hint">${text('请先配置并测试可用模型，再打开邮箱智能体。','Configure and test an available model before opening Email Agent.')}</small>`:''}</div><button class="button primary small" data-action="open-mail-agent">${icon('message-circle')}${text('打开邮箱智能体','Open Email Agent')}</button></header></section>`;
}

function maybeOpenMailboxDeepLink() {
  if (state.mailboxDeepLinkHandled || state.emailDiagnosticsLoading) return;
  const params = new URLSearchParams(location.search);
  if (params.get('authorize') !== '1' || !params.get('mailbox')) return;
  state.mailboxDeepLinkHandled = true;
  const url = new URL(location.href);
  url.searchParams.delete('authorize');
  url.searchParams.delete('mailbox');
  history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  toast(text('邮箱账号来源已更新', 'Mailbox source updated'), text('请在邮箱智能体聊天中确认账号并完成配置。', 'Confirm the Email Agent account and complete setup in chat.'), 'info');
}

async function loadMailApp() {
  if (state.mailAppLoading) return;
  state.mailAppLoading = true; state.mailAppError = '';
  if (state.page === 'apps') renderPage();
  try {
    const [app, accountData, providerData] = await Promise.all([
      apiFetch('/api/v1/apps/mail'),
      apiFetch('/api/v1/mail-agent/accounts'),
      apiFetch('/api/v1/mail-agent/providers'),
    ]);
    state.mailApp = app;
    state.mailAccounts = accountData.accounts || [];
    state.mailProviders = providerData.providers || [];
  }
  catch (e) { state.mailAppError = e.message || 'Failed to load application status'; }
  finally { state.mailAppLoading = false; if (state.page === 'apps') renderPage(); }
}
function renderAppsPage() {
  const a = state.mailApp || {};
  // `openClawModels` is populated asynchronously after a browser refresh.
  // Until that check is complete, this is unknown rather than "not configured".
  const modelStatusLoading = state.openClawModelsLoading || !state.openClawModels;
  const status = state.mailAppLoading ? text('正在读取状态','Loading status') : state.mailAppError || (modelStatusLoading ? text('正在检查模型状态','Checking model status') : state.modelConfigured ? text('可用','Ready') : text('请先配置模型','Model required'));
  const refreshing=Boolean(state.mailAppLoading);
  return `<section class="panel application-list-panel"><header class="panel-head"><div><h2>${text('应用','Application')}</h2><p>${text('使用 A100 内置智能体处理本地邮箱。','Use the built-in A100 agent to work with local mail accounts.')}</p></div>${refreshButton('refresh-mail-app',refreshing?text('刷新中','Refreshing'):text('刷新','Refresh'),{busy:refreshing,disabled:refreshing})}</header>
  <article class="app-card setting-row"><span class="setting-icon application-icon">${icon('mail')}</span><div class="setting-copy"><div class="application-title-line"><strong>${text('邮箱智能体','Email Agent')}</strong><span class="badge ${modelStatusLoading ? 'blue' : state.modelConfigured ? 'green' : 'amber'}">${escapeHTML(status)}</span></div><span>${text('通过邮箱智能体查看、搜索、总结和发送多账号邮件。','Use Email Agent to read, search, summarize, and send mail across accounts.')}</span><small>${text(`已配置 ${state.mailAccounts.length} 个邮箱账号`,`${state.mailAccounts.length} mail account(s) configured`)}</small><small id="mailAgentModelHint" class="model-inline-hint" ${state.modelConfigured?'hidden':''}>${text('请先配置并测试可用模型，然后即可使用邮箱智能体。','Configure and test an available model before using Email Agent.')}</small></div><div class="inline-actions application-list-actions"><button class="button" data-action="manage-mail-accounts">${icon('settings-2')}${text('邮箱账号','Mail accounts')}</button><button class="button primary" data-action="open-mail-agent">${icon('message-circle')}${text('打开邮箱智能体','Open Email Agent')}</button></div></article></section>`;
}

function openMailAgent() { if(!state.modelConfigured){const hint=document.getElementById('mailAgentModelHint');if(hint)hint.hidden=false;toast(text('请先配置模型','Configure a model first'),text('邮箱智能体需要可用模型；邮箱账号仍可管理。','Email Agent needs an available model. Mail accounts can still be managed.'),'warning');return}state.activeAgentChatID='mail_reader';openModal({title:text('邮箱智能体','Email Agent'),eyebrow:'',wide:true,dismissOnBackdrop:false,context:{kind:'mail-agent',token:`mail-agent-${Date.now()}-${Math.random().toString(16).slice(2)}`},body:renderMailAgentChatBody(),footer:`<div class="ai-disclaimer">${icon('triangle-alert')}<span>${text('当前应用内容由 AI 生成，请仔细甄别。','Some content in this application is AI-generated. Please review it carefully.')}</span></div>`});wireMailAgentChat();void loadMailAgentHistory();void loadMailDrafts();void loadOpenClawOperationState();if(!state.openClawModels&&!state.openClawModelsLoading)void loadOpenClawModels(true).then(refreshMailAgentChat)}

function renderMailAccountRows() {
  if (!state.mailAccounts.length) return `<div class="empty-state compact-empty"><p>${text('尚未配置邮箱账号。可在邮箱智能体聊天中用自然语言开始配置。','No mail account configured. Start setup in the Email Agent chat.')}</p></div>`;
  const statusLabel=value=>({ready:text('可用','Ready'),secret_required:text('需要安全凭据','Secure credential required'),disabled:text('已停用','Disabled')}[value]||value);
  return state.mailAccounts.map(account => {const testing=state.mailAccountTestingID===account.id;return `<div class="setting-row mailbox-account-row"><span class="setting-icon">${icon(account.hasSecret ? 'mail-check' : 'mail-warning')}</span><div class="setting-copy"><strong data-user-content>${escapeHTML(account.label || account.address)}</strong><span>${escapeHTML(account.address)} · ${escapeHTML(account.provider || 'generic')} · ${escapeHTML(account.imapHost)}:${account.imapPort}</span><span>${escapeHTML(statusLabel(account.status || (account.hasSecret ? 'ready' : 'secret_required')))}</span></div><div class="inline-actions"><button class="button small" data-action="edit-mail-account" data-id="${escapeAttr(account.id)}" ${testing?'disabled':''}>${icon('pencil')}${text('编辑','Edit')}</button><button class="button small" data-action="test-mail-account" data-id="${escapeAttr(account.id)}" ${account.hasSecret&&!testing?'':'disabled'}>${icon(testing?'loader-circle':'plug-zap')}${testing?text('测试中','Testing'):text('测试','Test')}</button><button class="icon-button" title="${text('删除账号','Delete account')}" aria-label="${text('删除账号','Delete account')}" data-action="delete-mail-account" data-id="${escapeAttr(account.id)}" ${testing?'disabled':''}>${icon('trash-2')}</button></div></div>`}).join('');
}

function mailProviderLabel(provider) {
  const label=state.lang==='zh'?(provider.name||provider.nameEn):(provider.nameEn||provider.name);
  return state.lang==='fr'?A100I18n.translate(label,'fr'):label;
}

function openMailAccountsModal() {
  openModal({title:text('邮箱智能体账号','Email Agent accounts'),eyebrow:text('邮箱智能体 / 账号','EMAIL AGENT / ACCOUNTS'),wide:true,dismissOnBackdrop:false,body:`<div class="mailbox-security-note">${icon('shield-check')}<div><strong>${text('凭据独立保护','Credentials are isolated')}</strong><p>${text('密码和授权码只进入独立安全存储，不会写入聊天记录、模型上下文或日志。','Passwords and authorization codes use isolated secure storage and never enter chat history, model context, or logs.')}</p></div></div><div class="section-head"><h3>${text('邮箱账号','Mail accounts')}</h3><button class="button primary small" data-action="new-mail-account">${icon('plus')} ${text('新增账号','New account')}</button></div><div class="mail-account-list">${renderMailAccountRows()}</div>`,footer:`<button class="button" data-action="close-modal">${text('关闭','Close')}</button>`});
}

function mailAuthUsesAuthorizationCode(method) {
  const normalized = String(method || '').toLowerCase();
  return normalized === 'authorization-code' || normalized === 'app-password';
}

function renderMailCredentialField(method, draft = {}) {
  const authorizationCode = mailAuthUsesAuthorizationCode(method);
  return `<div id="mailCredentialField">${authorizationCode
    ? secretInputField(text('授权码','Authorization code'),'mailCredentialCode',draft.authorizationCode||'')
    : secretInputField(text('密码','Password'),'mailCredentialPassword',draft.password||'')}</div>`;
}

function refreshMailCredentialField() {
  const method = document.getElementById('mailAuthMethod')?.value || 'password';
  const passwordInput = document.getElementById('mailCredentialPassword');
  const codeInput = document.getElementById('mailCredentialCode');
  if (passwordInput) state.mailCredentialDraft.password = passwordInput.value || '';
  if (codeInput) state.mailCredentialDraft.authorizationCode = codeInput.value || '';
  const target = document.getElementById('mailCredentialField');
  if (target) target.outerHTML = renderMailCredentialField(method, state.mailCredentialDraft);
  applyIcons();
}

async function prepareMailAccountChange(id, action){
  const account=state.mailAccounts.find(item=>item.id===id);if(!account)return;
  try{
    const activity=await apiFetch(`/api/v1/mail-agent/accounts/${encodeURIComponent(id)}/activity`);
    if(activity.active){toast(text('账号仍在使用','Account is in use'),text('该账号存在正在运行的邮件任务。请等待任务完成后再编辑或删除。','A mail task is running for this account. Wait for it to finish before editing or deleting.'),'warning');return}
    const label=account.label||account.address;
    const prompt=action==='delete'?text(`确认删除邮箱账号“${label}”？请确认没有需要保留的邮件任务。`,`Delete “${label}”? Confirm there are no mail tasks that need to be preserved.`):text(`确认编辑邮箱账号“${label}”？请确认没有正在运行或依赖该账号配置的任务。`,`Edit “${label}”? Confirm no task is running or depends on this account configuration.`);
    if(!window.confirm(prompt))return;
    if(action==='edit')openMailAccountForm(account);
    else {await apiFetch(`/api/v1/mail-agent/accounts/${encodeURIComponent(id)}`,{method:'DELETE'});await loadMailApp();openMailAccountsModal();toast(text('账号已删除','Account deleted'),text('邮箱账号及其安全凭据已从本机移除。','The mail account and its secure credential were removed from this device.'),'success')}
  }catch(e){toast(action==='delete'?text('删除失败','Delete failed'):text('无法编辑账号','Unable to edit account'),localizedMailAccountError(e),'warning')}
}

function openMailAccountForm(account = {}, options = {}) {
  if (!options.preserveDraft) {
    state.mailAccountDraft = {...account};
    state.mailCredentialDraft = {password: '', authorizationCode: ''};
  } else {
    account = state.mailAccountDraft || account;
  }
  const providers=state.mailProviders.length?state.mailProviders:[{id:'custom',name:text('自定义邮箱','Custom mail')}];
  const editing=Boolean(account.id), providerLabel=mailProviderLabel;
  const draftCredentialReady = Boolean(state.mailCredentialDraft.password || state.mailCredentialDraft.authorizationCode);
  const existingCredential = Boolean(account.hasSecret);
  const draft=state.mailCredentialDraft||{};
  const credentialNote=existingCredential&&!draftCredentialReady
    ? text('已有凭据已安全保存，不显示原文；凭据留空表示保持不变。','A saved credential is never shown; leave the credential blank to keep it.')
    : text('请填写所选认证方式对应的凭据；凭据不会写入聊天记录、模型上下文或日志。','Enter the credential for the selected authentication method. It never enters chat history, model context, or logs.');
  const authMethod=account.authMethod==='authorization-code'||account.authMethod==='app-password'?'authorization-code':'password';
  const body=`<div class="mail-account-form"><div id="mailAccountTestError" class="mail-account-test-error" role="status" hidden></div><input id="mailAccountId" value="${escapeAttr(account.id || '')}" hidden><section class="mail-account-section"><h3>${text('基础信息','Basic information')}</h3><div class="mail-account-grid mail-account-basic-grid">${inputField(text('账号名称','Account label'),account.label||'',true,false,'text','mailLabel')}${emailInputField(text('邮箱地址','Email address'),account.address||'',true,'mailAddress')}${inputField(text('用户名','Username'),account.username||account.address||'',true,false,'text','mailUsername')}${selectField(text('服务商','Provider'),providers.map(v=>({value:v.id,label:providerLabel(v)})),false,'mailProvider',account.provider||'custom')}</div></section><section class="mail-account-section"><h3>${text('接收邮件（IMAP）','Incoming mail (IMAP)')}</h3><div class="mail-account-grid mail-account-endpoint-grid">${inputField(text('IMAP 主机','IMAP host'),account.imapHost||'',true,false,'text','mailIMAPHost')}${portInputField(text('端口','Port'),String(account.imapPort||993),true,'mailIMAPPort')}${selectField(text('安全方式','Security'),[{value:'tls',label:'TLS'},{value:'starttls',label:'STARTTLS'},{value:'none',label:text('无加密','None')}],false,'mailIMAPSecurity',account.imapSecurity||'tls')}</div></section><section class="mail-account-section"><h3>${text('发送邮件（SMTP）','Outgoing mail (SMTP)')}</h3><div class="mail-account-grid mail-account-endpoint-grid">${inputField(text('SMTP 主机','SMTP host'),account.smtpHost||'',true,false,'text','mailSMTPHost')}${portInputField(text('端口','Port'),String(account.smtpPort||465),true,'mailSMTPPort')}${selectField(text('安全方式','Security'),[{value:'tls',label:'TLS'},{value:'starttls',label:'STARTTLS'},{value:'none',label:text('无加密','None')}],false,'mailSMTPSecurity',account.smtpSecurity||'tls')}</div></section><section class="mail-account-section"><div class="mail-account-section-head"><h3>${text('认证','Authentication')}</h3><p class="mail-account-credential-note">${icon('info')}<span>${credentialNote}</span></p></div><div class="mail-account-grid mail-account-auth-grid">${selectField(text('认证方式','Authentication method'),[{value:'password',label:text('密码','Password')},{value:'authorization-code',label:text('授权码','Authorization code')}],false,'mailAuthMethod',authMethod)}${renderMailCredentialField(authMethod,draft)}</div></section></div>`;
  openModal({title:editing?text('编辑邮箱账号','Edit mail account'):text('新增邮箱账号','New mail account'),eyebrow:text('邮箱智能体 / 账号','MAIL AGENT / ACCOUNT'),wide:true,dismissOnBackdrop:false,body,footer:`<button class="button" data-action="close-modal">${text('取消','Cancel')}</button><button class="button" data-action="save-mail-account-anyway">${icon('save')} ${text('保存账号','Save account')}</button><button class="button primary" data-action="test-save-mail-account">${icon('plug-zap')} ${text('测试并保存','Test and save')}</button>`});
  for (const [id, limit] of Object.entries({mailLabel:99,mailAddress:254,mailUsername:254,mailIMAPHost:253,mailSMTPHost:253})) document.getElementById(id)?.setAttribute('maxlength',String(limit));
  bindPortInput('mailIMAPPort');
  bindPortInput('mailSMTPPort');
  document.getElementById('mailAuthMethod')?.addEventListener('change',refreshMailCredentialField);
  document.getElementById('mailProvider')?.addEventListener('change',event=>{const p=providers.find(x=>x.id===event.target.value);if(!p)return;const set=(id,v)=>{const e=document.getElementById(id);if(e&&v!==undefined&&v!=='')e.value=v};set('mailIMAPHost',p.imapHost);set('mailIMAPPort',p.imapPort);set('mailIMAPSecurity',p.imapSecurity);set('mailSMTPHost',p.smtpHost);set('mailSMTPPort',p.smtpPort);set('mailSMTPSecurity',p.smtpSecurity);if(['password','authorization-code'].includes(p.auth)){set('mailAuthMethod',p.auth);refreshMailCredentialField()}});
}

function mailAccountFormPayload(){const value=id=>document.getElementById(id)?.value?.trim()||'';const authMethod=value('mailAuthMethod')||'password';const passwordInput=document.getElementById('mailCredentialPassword');const codeInput=document.getElementById('mailCredentialCode');if(passwordInput)state.mailCredentialDraft.password=passwordInput.value||'';if(codeInput)state.mailCredentialDraft.authorizationCode=codeInput.value||'';const credentials=state.mailCredentialDraft||{},useCode=mailAuthUsesAuthorizationCode(authMethod),imapPortText=value('mailIMAPPort'),smtpPortText=value('mailSMTPPort'),payload={id:value('mailAccountId')||`mail-${Date.now()}`,label:value('mailLabel'),address:value('mailAddress'),username:value('mailUsername'),provider:value('mailProvider'),protocol:'imap',imapHost:value('mailIMAPHost'),imapPort:Number(imapPortText),imapSecurity:value('mailIMAPSecurity'),smtpHost:value('mailSMTPHost'),smtpPort:Number(smtpPortText),smtpSecurity:value('mailSMTPSecurity'),authMethod,mailbox:'INBOX',enabled:true,password:useCode?'':credentials.password||'',authorizationCode:useCode?credentials.authorizationCode||'':''};Object.defineProperties(payload,{__imapPortText:{value:imapPortText,enumerable:false},__smtpPortText:{value:smtpPortText,enumerable:false}});return payload}
function clearMailAccountFormError() {
  document.querySelectorAll('.mail-account-form .input-invalid').forEach(element => {
    element.classList.remove('input-invalid');
    element.removeAttribute('aria-invalid');
  });
  const box=document.getElementById('mailAccountTestError');
  if (box) { box.hidden=true; box.textContent=''; }
}

function showMailAccountFormError(message, field='') {
  clearMailAccountFormError();
  const displayMessage=localizedMailAccountFormMessage(message);
  const input=field ? document.getElementById(field) : null;
  if (input) {
    input.classList.add('input-invalid');
    input.setAttribute('aria-invalid','true');
  }
  const box=document.getElementById('mailAccountTestError');
  if (box) {
    box.hidden=false;
    box.textContent=displayMessage;
    box.scrollIntoView({block:'nearest',behavior:'smooth'});
  }
  if (input) input.focus();
}

// Form errors can be generated after the modal has opened, so they bypass
// applyEnglishUI. Keep the final display boundary language-safe even when a
// new backend diagnostic has not yet been added to the compatibility catalog.
function localizedMailAccountFormMessage(...args) {
  const value=localizedMailAccountFormMessageBase(...args);
  return state.lang==='fr'?A100I18n.message(value,'fr'):value;
}
function localizedMailAccountFormMessageBase(message) {
  const raw=String(message || '').trim();
  if (state.lang === 'zh' || !raw) return raw;
  const translated=localizeEnglishValue(raw);
  return /[\u3400-\u9fff]/.test(translated)
    ? 'The mail account operation failed. Check the entered details and try again.'
    : translated;
}

function validateMailAccountForm(payload) {
  const validEmail=/^[^@\s]+@[^@\s]+\.[^@\s]+$/;
  const validHost=value=>value.length>0&&!/[\s/@]/.test(value);
  const validPort=value=>Number.isInteger(value)&&value>=1&&value<=65535;
  const validPortText=value=>/^[0-9]{1,5}$/.test(String(value||''));
  const security=value=>['tls','starttls','none'].includes(value);
  const characters=value=>Array.from(value||'').length;
  if (!payload.label) return {field:'mailLabel',message:text('邮箱账号名称不能为空。请填写便于识别的名称。','An account label is required. Enter a name that helps identify this mailbox.')};
  if (characters(payload.label)>99) return {field:'mailLabel',message:text('邮箱账号名称不能超过 99 个字符。','The account label must not exceed 99 characters.')};
  if (characters(payload.address)>254) return {field:'mailAddress',message:text('邮箱地址不能超过 254 个字符。','The email address must not exceed 254 characters.')};
  if (!validEmail.test(payload.address)) return {field:'mailAddress',message:text('邮箱地址格式无效，请填写完整地址，例如 name@example.com。','The email address is invalid. Enter a complete address, for example name@example.com.')};
  if (!payload.username) return {field:'mailUsername',message:text('用户名不能为空。通常与邮箱地址相同；请按邮箱服务商要求填写。','Username is required. It is usually the email address; follow your provider requirements.')};
  if (characters(payload.username)>254) return {field:'mailUsername',message:text('邮箱用户名不能超过 254 个字符。','The mailbox username must not exceed 254 characters.')};
  if (characters(payload.imapHost)>253) return {field:'mailIMAPHost',message:text('IMAP 主机名不能超过 253 个字符。','The IMAP hostname must not exceed 253 characters.')};
  if (!validHost(payload.imapHost)) return {field:'mailIMAPHost',message:text('IMAP 主机无效。请填写服务器域名或 IP 地址，不要包含协议、端口或路径。','IMAP host is invalid. Enter a server hostname or IP address without protocol, port, or path.')};
  if (!validPortText(payload.__imapPortText) || !validPort(payload.imapPort)) return {field:'mailIMAPPort',message:text('IMAP 端口无效。请输入 1 到 65535 的整数。','IMAP port is invalid. Enter an integer from 1 to 65535.')};
  if (!security(payload.imapSecurity)) return {field:'mailIMAPSecurity',message:text('IMAP 安全方式无效。请选择 TLS、STARTTLS 或无加密。','IMAP security is invalid. Choose TLS, STARTTLS, or None.')};
  if (characters(payload.smtpHost)>253) return {field:'mailSMTPHost',message:text('SMTP 主机名不能超过 253 个字符。','The SMTP hostname must not exceed 253 characters.')};
  if (!validHost(payload.smtpHost)) return {field:'mailSMTPHost',message:text('SMTP 主机无效。请填写服务器域名或 IP 地址，不要包含协议、端口或路径。','SMTP host is invalid. Enter a server hostname or IP address without protocol, port, or path.')};
  if (!validPortText(payload.__smtpPortText) || !validPort(payload.smtpPort)) return {field:'mailSMTPPort',message:text('SMTP 端口无效。请输入 1 到 65535 的整数。','SMTP port is invalid. Enter an integer from 1 to 65535.')};
  if (!security(payload.smtpSecurity)) return {field:'mailSMTPSecurity',message:text('SMTP 安全方式无效。请选择 TLS、STARTTLS 或无加密。','SMTP security is invalid. Choose TLS, STARTTLS, or None.')};
  return null;
}

function mailAccountErrorField(error) {
  const fields={label:'mailLabel',address:'mailAddress',username:'mailUsername',imapHost:'mailIMAPHost',imapPort:'mailIMAPPort',imapSecurity:'mailIMAPSecurity',smtpHost:'mailSMTPHost',smtpPort:'mailSMTPPort',smtpSecurity:'mailSMTPSecurity',protocol:'mailAuthMethod',backend:'mailProvider'};
  return fields[error?.details?.field] || '';
}

function localizedMailConnectionError(value) {
  const detail=String(value?.message || value || '');
  const lower=detail.toLowerCase();
  const component=/smtp/i.test(detail)?text('SMTP','SMTP'):text('IMAP','IMAP');
  if (lower.includes('no such host') || lower.includes('server misbehaving')) return text(`${component} 服务器地址无法解析。请检查主机名和 DNS 配置。`, `The ${component} server address could not be resolved. Check the hostname and DNS configuration.`);
  if (lower.includes('timeout') || lower.includes('deadline exceeded')) return text(`${component} 连接超时。请检查网络、防火墙、主机和端口。`, `The ${component} connection timed out. Check the network, firewall, host, and port.`);
  if (lower.includes('connection refused') || lower.includes('network is unreachable') || lower.includes('no route to host')) return text(`${component} 服务器不可达。请检查主机、端口、网络和防火墙。`, `The ${component} server is unreachable. Check the host, port, network, and firewall.`);
  if (lower.includes('tls') || lower.includes('handshake') || lower.includes('starttls')) return text(`${component} 加密连接失败。请确认端口与 TLS/STARTTLS 安全方式匹配。`, `The ${component} encrypted connection failed. Confirm that the port matches the TLS or STARTTLS setting.`);
  if (lower.includes('login') || lower.includes('auth') || lower.includes('authentication') || lower.includes('unsafe login') || lower.includes('认证') || lower.includes('登录')) return text(`${component} 登录认证失败。请检查用户名、密码或授权码，并确认邮箱服务已启用 IMAP/SMTP。`, `${component} authentication failed. Check the username, password or authorization code, and confirm IMAP/SMTP is enabled.`);
  return text(`${component} 连接测试失败。请检查主机、端口、安全方式和凭据。`, `${component} connection test failed. Check the host, port, security setting, and credential.`);
}

function localizedMailAccountError(error) {
  const code=String(error?.code || error?.details?.code || '');
  const raw=String(error?.message || error || '');
  if (!raw) return text('邮箱账号操作失败，请检查填写内容后重试。','The mail account operation failed. Check the entered details and try again.');
  if (code === 'MAIL_CONNECTION_FAILED') return localizedMailConnectionError(raw);
  if (code === 'MAIL_ACCOUNT_INVALID') {
    const field=String(error?.details?.field || error?.details?.details?.field || '');
    const fieldMessages={
      label: text('邮箱账号名称无效，请检查名称长度。','The account label is invalid. Check its length.'),
      address: text('邮箱地址无效，请填写完整的邮箱地址。','The email address is invalid. Enter a complete email address.'),
      username: text('邮箱用户名无效，请检查用户名内容。','The mailbox username is invalid. Check the username.'),
      imapHost: text('IMAP 主机无效，请填写服务器域名或 IP 地址。','The IMAP host is invalid. Enter a server hostname or IP address.'),
      smtpHost: text('SMTP 主机无效，请填写服务器域名或 IP 地址。','The SMTP host is invalid. Enter a server hostname or IP address.'),
      imapPort: text('IMAP 端口无效，请填写 1 到 65535 的整数。','The IMAP port is invalid. Enter an integer from 1 to 65535.'),
      smtpPort: text('SMTP 端口无效，请填写 1 到 65535 的整数。','The SMTP port is invalid. Enter an integer from 1 to 65535.'),
      imapSecurity: text('IMAP 安全方式无效，请选择 TLS、STARTTLS 或无加密。','The IMAP security setting is invalid. Choose TLS, STARTTLS, or None.'),
      smtpSecurity: text('SMTP 安全方式无效，请选择 TLS、STARTTLS 或无加密。','The SMTP security setting is invalid. Choose TLS, STARTTLS, or None.'),
      protocol: text('邮箱智能体目前只支持 IMAP 收件。','Email Agent currently supports IMAP receiving only.'),
      backend: text('邮箱后端配置无效，请使用支持的邮箱后端。','The mailbox backend is invalid. Choose a supported backend.'),
    };
    if (fieldMessages[field]) return fieldMessages[field];
  }
  const messages={
    MAIL_AGENT_UNAVAILABLE: text('邮箱智能体不可用，请检查服务状态。','Email Agent is unavailable. Check the service status.'),
    MAIL_AGENT_ENDPOINT_NOT_FOUND: text('邮箱智能体接口不存在。','The Email Agent endpoint was not found.'),
    MAIL_ACCOUNT_ID_REQUIRED: text('邮箱账号标识不能为空。','The mailbox identifier is required.'),
    MAIL_SECRET_REQUIRED: text('请输入密码或授权码。','Enter a password or authorization code.'),
    MAIL_SECRET_TOO_LARGE: text('邮箱安全凭据长度无效。','The mailbox credential length is invalid.'),
    MAIL_ACCOUNT_NOT_FOUND: text('邮箱账号不存在。','The mailbox account was not found.'),
    MAIL_ACCOUNT_BUSY: text('该邮箱账号仍有邮件任务正在运行，请等待任务完成后重试。','A mail task is still running for this account. Wait for it to finish and try again.'),
    MAIL_SECRET_STORE_FAILED: text('邮箱安全凭据保存失败，请重试。','The mailbox credential could not be saved. Try again.'),
    MAIL_ACCOUNT_ENDPOINT_NOT_FOUND: text('邮箱账号接口不存在。','The mailbox account endpoint was not found.'),
  };
  if (messages[code]) return messages[code];
  return localizedMailAccountFormMessage(raw);
}

function mailAccountAPIpayload(payload){const apiPayload={...payload};delete apiPayload.__imapPortText;delete apiPayload.__smtpPortText;return apiPayload}
async function persistMailAccountPayload(payload){await apiFetch(`/api/v1/mail-agent/accounts/${encodeURIComponent(payload.id)}`,{method:'PUT',body:JSON.stringify(mailAccountAPIpayload(payload))});state.mailAccountDraft=null;state.mailAgentSetupDraft=null;state.mailCredentialDraft={password:'',authorizationCode:''};closeModal();await loadMailApp();toast(text('账号已保存','Account saved'),text(payload.password||payload.authorizationCode?'账号和凭据已安全保存。':'账号已保存；使用前需补充密码或授权码。',payload.password||payload.authorizationCode?'The account and credential were saved securely.':'Account saved; add a password or authorization code before using it.'),'success')}
async function saveMailAccount(){const payload=mailAccountFormPayload(),validation=validateMailAccountForm(payload);if(validation){showMailAccountFormError(validation.message,validation.field);return}try{await persistMailAccountPayload(payload)}catch(e){const message=localizedMailAccountError(e);showMailAccountFormError(message,mailAccountErrorField(e));toast(text('账号保存失败','Account save failed'),message,'warning')}}
async function testAndSaveMailAccount(){
  if(state.mailAccountActionPending)return;
  const payload=mailAccountFormPayload();
  const validation=validateMailAccountForm(payload);
  if(validation){showMailAccountFormError(validation.message,validation.field);return;}
  setMailAccountActionPending(true, 'test');
  try {
    const result=await apiFetch(`/api/v1/mail-agent/accounts/${encodeURIComponent(payload.id)}/test-save`,{method:'POST',body:JSON.stringify(mailAccountAPIpayload(payload))});
    await loadMailApp();
    if(result?.tested && result.testPassed===false){
      showMailAccountFormError(text(`账号和凭据已保存，但连接测试未通过：${localizedMailConnectionError(result.testError)} 可修正信息后再次测试。`,`The account and credential were saved, but the connection test did not pass: ${localizedMailConnectionError(result.testError)} Correct the settings and test again.`));
      toast(text('账号已保存，连接测试未通过','Account saved, connection test failed'),localizedMailConnectionError(result.testError),'warning');
      return;
    }
    state.mailAccountDraft=null;
    state.mailAgentSetupDraft=null;
    state.mailCredentialDraft={password:'',authorizationCode:''};
    closeModal();
    toast(text('连接测试成功','Connection test passed'),text('IMAP 和 SMTP 已验证，邮箱账号已保存。','IMAP and SMTP were verified and the account was saved.'),'success');
  } catch(e) {
    showMailAccountFormError(localizedMailAccountError(e),mailAccountErrorField(e));
    toast(text('连接测试失败','Connection test failed'),text('账号尚未保存；可修正信息后重试，或选择“不测试，仍保存”。','The account was not saved. Correct the details and retry, or choose “Save without test”.'),'warning');
  } finally {
    setMailAccountActionPending(false);
  }
}
function setMailAccountActionPending(pending, action='test') {
  state.mailAccountActionPending = Boolean(pending);
  const testButton=document.querySelector('[data-action="test-save-mail-account"]');
  const saveButton=document.querySelector('[data-action="save-mail-account-anyway"]');
  if(testButton){testButton.disabled=pending;testButton.setAttribute('aria-busy',pending?'true':'false');testButton.innerHTML=pending&&action==='test'?`${icon('loader-circle')}${text('测试中','Testing')}`:`${icon('plug-zap')}${text('测试并保存','Test and save')}`;}
  if(saveButton){saveButton.disabled=pending;saveButton.setAttribute('aria-busy',pending?'true':'false');saveButton.innerHTML=pending&&action==='save'?`${icon('loader-circle')}${text('保存中','Saving')}`:`${icon('save')} ${text('保存账号','Save account')}`;}
  applyIcons();
}
async function saveMailAccountAnyway(){
  if(state.mailAccountActionPending)return;
  if(!window.confirm(text('连接测试尚未通过或未执行。仍要保存邮箱账号吗？没有填写新凭据时，已有凭据会保留；新账号需要在使用前补充凭据。','The connection has not passed a test. Save this account anyway? Existing credentials are retained if left blank; a new account needs credentials before use.')))return;
  const payload=mailAccountFormPayload(),validation=validateMailAccountForm(payload);if(validation){showMailAccountFormError(validation.message,validation.field);return;}setMailAccountActionPending(true,'save');
  try{await persistMailAccountPayload(payload)}catch(e){toast(text('账号保存失败','Account save failed'),localizedMailAccountError(e),'warning')}finally{setMailAccountActionPending(false)}
}
async function testMailAccount(id, button) {
  if (state.mailAccountTestingID) return;
  state.mailAccountTestingID = id;
  if (button) { button.disabled = true; button.setAttribute('aria-busy','true'); button.innerHTML = `${icon('loader-circle')}${text('测试中','Testing')}`; applyIcons(); }
  try {
    toast(text('正在测试邮箱连接','Testing mail connection'),text('正在验证 IMAP 和 SMTP。','Validating IMAP and SMTP.'),'info');
    await apiFetch(`/api/v1/mail-agent/accounts/${encodeURIComponent(id)}/test`,{method:'POST',body:'{}'});
    toast(text('邮箱连接正常','Mail connection is ready'),text('IMAP 和 SMTP 均已通过验证。','IMAP and SMTP both passed.'),'success');
  } catch(e) {
    toast(text('邮箱连接失败','Mail connection failed'),localizedMailAccountError(e),'warning');
  } finally {
    state.mailAccountTestingID = '';
    if (button && document.body.contains(button)) {
      button.disabled = false;
      button.removeAttribute('aria-busy');
      button.innerHTML = `${icon('plug-zap')}${text('测试','Test')}`;
      applyIcons();
    }
  }
}
function openSMTPSettings() {
  const settings = state.emailSettings || {};
  openModal({
    title: text('SMTP 发件配置', 'SMTP sending configuration'),
    eyebrow: text('邮箱配置 / SMTP', 'Email / SMTP'),
    wide: true,
    body: `<div class="form-grid">
      ${inputField(text('SMTP 主机','SMTP host'), settings.host || '', true, false, 'text', 'smtpHost')}
      ${portInputField(text('端口','Port'), String(settings.port || 587), true, 'smtpPort')}
      ${selectField(text('加密方式','Security'), [{value:'starttls',label:'STARTTLS (587)'},{value:'tls',label:'TLS / SSL (465)'},{value:'none',label:text('无加密（不推荐）','None (not recommended)')}], true, 'smtpSecurity', settings.security || 'starttls')}
      ${inputField(text('SMTP 账号','SMTP username'), settings.username || '', false, false, 'text', 'smtpUsername')}
      ${inputField(text('授权码 / 密码','Authorization code / password'), settings.configured ? text('留空保持原密码','Leave blank to keep current password') : '', true, false, 'password', 'smtpPassword')}
      ${inputField(text('发件人邮箱','From email'), settings.fromEmail || '', true, false, 'email', 'smtpFromEmail')}
      ${inputField(text('发件人显示名称','From display name'), settings.fromName || 'AI Assistant', false, false, 'text', 'smtpFromName')}
      ${inputField(text('用途标签','Purpose tag'), settings.purpose || 'primary-sender', false, false, 'text', 'smtpPurpose')}
      <div class="form-field full"><label>${text('测试收件人（可选）','Test recipient (optional)')}</label><input class="input" id="smtpTestTo" type="email" placeholder="someone@example.com" value="${escapeAttr(settings.fromEmail || '')}"><small>${text('保存后可点击邮箱页面的"发送连通性测试"按钮，邮件会发到此地址或发件人邮箱。','After saving you can click "Send connectivity test" on the email page; the message goes to this address or the configured From email.')}</small></div>
    </div>`,
    footer: `<button class="button ghost" data-action="close-modal">${text('取消','Cancel')}</button><button class="button primary" data-action="save-smtp-settings">${icon('save')}${text('保存 SMTP','Save SMTP')}</button>`,
  });
  bindPortInput('smtpPort');
}

async function saveSMTPSettings(button) {
  const portText = formText('smtpPort') || '587';
  const payload = {
    host: formText('smtpHost'),
    port: Number(portText),
    security: formText('smtpSecurity') || 'starttls',
    username: formText('smtpUsername'),
    password: document.getElementById('smtpPassword')?.value || '',
    fromEmail: formText('smtpFromEmail'),
    fromName: formText('smtpFromName') || 'AI Assistant',
    purpose: formText('smtpPurpose') || 'primary-sender',
  };
  if (!payload.host || !payload.fromEmail) {
    toast(text('请填写主机和发件邮箱', 'Host and From email are required'), '', 'warning');
    return;
  }
  if (!/^[0-9]{1,5}$/.test(portText) || payload.port < 1 || payload.port > 65535) {
    toast(text('端口无效', 'Invalid port'), text('端口必须是 1 到 65535 的整数。', 'Port must be an integer from 1 to 65535.'), 'warning');
    return;
  }
  const settings = state.emailSettings || {};
  const isFirstSave = !settings.configured;
  if (isFirstSave && !payload.password) {
    toast(text('首次保存需要填写授权码或密码', 'An authorization code or password is required for the first save'), '', 'warning');
    return;
  }
  if (button) { button.disabled = true; button.innerHTML = `${icon('loader-circle')}${text('保存中','Saving')}`; applyIcons(); }
  try {
    await apiFetch('/api/v1/email', { method: 'PATCH', body: JSON.stringify(payload) });
    await loadEmailSettings(true);
    closeModal();
    renderPage();
    toast(text('SMTP 已保存', 'SMTP saved'), text('连通性测试按钮已可用。', 'Connectivity test is now available.'), 'success');
  } catch (error) {
    if (button) { button.disabled = false; button.innerHTML = `${icon('save')}${text('保存 SMTP','Save SMTP')}`; applyIcons(); }
    toast(text('SMTP 保存失败', 'SMTP save failed'), error.message, 'warning');
  }
}

async function testEmailSettings(button) {
  // formText returns '' when no such input is on the page (the SMTP modal is
  // closed). emailAddressList returns an array. Normalize to a string before
  // splitting, and fall back to an empty payload — the backend uses the
  // configured From email as the default recipient.
  const raw = formText('smtpTestTo') || emailAddressList('emailComposeTo').join(',');
  const recipients = raw.split(/[;,，\s]+/).map(v => v.trim()).filter(Boolean);
  button.disabled = true;
  const original = button.innerHTML;
  button.innerHTML = `${icon('loader-circle')}${text('发送中','Sending')}`;
  applyIcons();
  try {
    const payload = recipients.length ? { to: recipients } : {};
    const result = await apiFetch('/api/v1/email/test', { method: 'POST', body: JSON.stringify(payload) });
    toast(text('SMTP 连通性测试成功', 'SMTP connectivity test passed'), result.message || text('已通过 SMTP 投递一封测试邮件。', 'A test email was delivered via SMTP.'), 'success');
  } catch (error) {
    toast(text('SMTP 连通性测试失败', 'SMTP connectivity test failed'), error.message || text('请检查 SMTP 配置或网络连通性。', 'Check SMTP configuration or network connectivity.'), 'warning');
  } finally {
    button.disabled = false;
    button.innerHTML = original;
    applyIcons();
  }
}

function localizedChannelName(channel) {
  const [zh, en] = localizedChannelNames(channel);
  return text(zh, en);
}

function localizedChannelNames(channel) {
  const id = String(channel?.id || channel || '').toLowerCase();
  const names = {
    'openclaw-weixin': ['微信', 'WeChat'],
    feishu: ['飞书 / Lark', 'Feishu / Lark'],
    wecom: ['企业微信', 'WeCom'],
    yuanbao: ['元宝', 'Yuanbao'],
    telegram: ['Telegram', 'Telegram'],
    discord: ['Discord', 'Discord'],
    whatsapp: ['WhatsApp', 'WhatsApp'],
  };
  const pair = names[id];
  return pair || [channel?.name || id];
}

function channelSkillAgentNames() {
  const seen = new Set();
  return (state.channelSkillDefinitions || []).filter(skill => {
    if (!skill.agentId || seen.has(skill.agentId)) return false;
    seen.add(skill.agentId);
    return true;
  });
}

function channelSkillRouteForm(route = {}) {
  const agents = channelSkillAgentNames();
  const channelsOptions = (state.openClawChannels || []).map(channel => ({value: channel.id, label: `${localizedChannelName(channel)} (${channel.id})`}));
  const agentOptions = agents.map(skill => ({value: skill.agentId, label: `${skill.agentId}（${skill.name}）`}));
  openModal({title: route.id ? text('编辑通道 Skill 路由', 'Edit channel skill route') : text('新增通道 Skill 路由', 'New channel skill route'), eyebrow: text('通道绑定 / 入站授权', 'Channel binding / inbound authorization'), body: `<div class="form-grid">${selectField(text('通道', 'Channel'), channelsOptions.length ? channelsOptions : [{value:'feishu',label:`${text('飞书','Feishu')} (feishu)`}], false, 'channelSkillChannel', route.channel || 'feishu')}${inputField(text('账号', 'Account'), route.account || 'default', true, false, 'text', 'channelSkillAccount')}${selectField(text('默认 Agent', 'Default agent'), agentOptions, false, 'channelSkillAgent', route.agentId || agents[0]?.agentId || '')}<div class="form-field full"><label for="channelSkillSenders">${text('允许的发送人', 'Allowed senders')}</label><textarea class="textarea" id="channelSkillSenders" rows="3" placeholder="${text('每行一个 sender ID；全部允许填写 *', 'One sender ID per line; use * to allow all')}">${escapeHTML((route.allowedSenders || []).join('\n'))}</textarea></div><div class="form-field full"><label for="channelSkillChats">${text('允许的会话', 'Allowed chats')}</label><textarea class="textarea" id="channelSkillChats" rows="3" placeholder="${text('每行一个 conversation/chat ID；全部允许填写 *', 'One conversation/chat ID per line; use * to allow all')}">${escapeHTML((route.allowedChats || []).join('\n'))}</textarea></div><div class="form-field full"><label class="toggle-field"><input id="channelSkillEnabled" type="checkbox" ${route.id ? (route.enabled ? 'checked' : '') : 'checked'}><span>${text('启用该路由', 'Enable this route')}</span></label><small>${text('通道账号、发送人或会话必须与入站消息一致，才会进入 Skill 流程。', 'The channel account, sender or chat must match the inbound message before it enters the skill flow.')}</small></div></div>`, footer: `<button class="button ghost" data-action="close-modal">${text('取消', 'Cancel')}</button><button class="button primary" data-action="save-channel-skill-route" data-id="${escapeAttr(route.id || '')}">${icon('save')}${text('保存路由', 'Save route')}</button>`});
}

function channelSkillLines(id) {
  return formText(id).split(/\r?\n|[,，]/).map(value => value.trim()).filter(Boolean);
}

async function saveChannelSkillRoute(id = '') {
  const route = {id, channel: formText('channelSkillChannel'), account: formText('channelSkillAccount'), agentId: formText('channelSkillAgent'), allowedSenders: channelSkillLines('channelSkillSenders'), allowedChats: channelSkillLines('channelSkillChats'), enabled: Boolean(document.getElementById('channelSkillEnabled')?.checked)};
  if (!route.account || (!route.allowedSenders.length && !route.allowedChats.length)) { toast(text('路由信息不完整', 'Incomplete route'), text('请填写账号，并至少配置一个允许的发送人或会话。', 'Enter an account and at least one allowed sender or chat.'), 'warning'); return; }
  try { const data = await apiFetch('/api/v1/channel-skill/routes', {method:'PUT', body:JSON.stringify(route)}); upsertRecord(state.channelSkillRoutes, data.item); closeModal(); renderPage(); toast(text('Skill 路由已保存', 'Skill route saved'), text('入站授权规则已写入本机配置。', 'The inbound authorization rule was written to local configuration.'), 'success'); }
  catch (error) { toast(text('Skill 路由保存失败', 'Failed to save skill route'), error.message, 'warning'); }
}

async function toggleChannelSkillRoute(id, enabled) {
  const route = state.channelSkillRoutes.find(item => item.id === id); if (!route) return;
  try { const data = await apiFetch('/api/v1/channel-skill/routes', {method:'PUT', body:JSON.stringify({...route, enabled: !enabled})}); upsertRecord(state.channelSkillRoutes, data.item); renderPage(); toast(data.item.enabled ? '路由已启用' : '路由已停用', '后续入站消息会按新授权规则处理。', 'success'); }
  catch (error) { toast(text('路由状态更新失败', 'Failed to update route status'), error.message, 'warning'); }
}

async function deleteChannelSkillRoute(id) {
  if (!window.confirm(text('确定删除这条通道 Skill 路由吗？删除后该账号将不再接收定制化 Skill 指令。', 'Delete this channel skill route? The account will stop receiving custom skill commands.'))) return;
  try { await apiFetch(`/api/v1/channel-skill/routes/${encodeURIComponent(id)}`, {method:'DELETE'}); removeRecord(state.channelSkillRoutes, id); renderPage(); toast(text('路由已删除', 'Route deleted'), text('通道入站授权已撤销。', 'Inbound channel authorization was revoked.'), 'success'); }
  catch (error) { toast(text('路由删除失败', 'Failed to delete route'), error.message, 'warning'); }
}

function channelSearchText(channel) {
  return normalizeSearch([channel?.name,...localizedChannelNames(channel)].filter(Boolean).join(' '));
}

function compareChannelDisplayOrder(left, right) {
  const order = new Map([
    ['feishu', 0],
    ['openclaw-weixin', 1],
    ['wecom', 2],
    ['telegram', 3],
    ['whatsapp', 4],
  ]);
  const leftID = String(left?.id || '').toLowerCase();
  const rightID = String(right?.id || '').toLowerCase();
  const leftOrder = order.has(leftID) ? order.get(leftID) : Number.MAX_SAFE_INTEGER;
  const rightOrder = order.has(rightID) ? order.get(rightID) : Number.MAX_SAFE_INTEGER;
  return leftOrder - rightOrder || localizedChannelName(left).localeCompare(localizedChannelName(right), displayLocale());
}

function channelOperationBlockReason(channel, options = {}) {
  const requireEnabled = options.requireEnabled !== false;
	const operationState = state.openClawOperationState;
	const gatewayState = String(operationState?.gateway?.state || '').toLowerCase();
	if (operationState?.operation) {
		return {
			title: text('OpenClaw 正在处理操作', 'OpenClaw operation in progress'),
			message: operationState.operation.kind === 'gateway-restart'
				? text('OpenClaw 操作尚未结束，请等待完成后再修改通道。', 'An OpenClaw operation is still in progress. Wait before changing channels.')
				: text('已有 OpenClaw 操作正在处理，请等待完成后再试。', 'Another OpenClaw operation is in progress. Wait for it to finish and try again.'),
		};
	}
	if (gatewayState === 'unknown') return {title: text('Gateway 状态未确认', 'Gateway status unconfirmed'), message: text('暂时无法确认 Gateway 状态，请稍后重试。', 'Gateway status could not be confirmed. Try again shortly.')};
	if (gatewayState && gatewayState !== 'ready') {
		return {
			title: gatewayState === 'failed' ? text('OpenClaw 启动失败', 'OpenClaw failed to start') : text('OpenClaw 正在启动', 'OpenClaw is starting'),
		message: gatewayState === 'failed'
			? text('请在系统页面查看状态或重启 OpenClaw，恢复后再操作通道。', 'Check the System page or restart OpenClaw, then use channels after it recovers.')
			: text('请等待 OpenClaw 完成启动，页面会自动恢复通道操作。', 'Wait for OpenClaw to finish starting. Channel actions will become available automatically.'),
		};
	}
  if (state.openClawModelsLoading && !state.openClawModels) {
    return {
      title: text('正在读取模型配置', 'Loading model configuration'),
      message: text('请等待模型配置读取完成后再操作通道。', 'Wait for the model configuration to finish loading before using channels.'),
    };
  }
  if (!testedConfiguredModelKeys().length) {
    return {
      title: text('请先配置模型', 'Configure a model first'),
      message: text('请先在模型页面添加模型并完成连通性测试，测试通过后才能使用通道功能。', 'Add a model on the LLM page and pass the connectivity test before using channel features.'),
    };
  }
  const info = (state.openClawChannels || []).find(item => item.id === channel);
  if (requireEnabled && info && !info.enabled) {
    return {
      title: text('通道尚未启用', 'Channel is disabled'),
      message: text('请先启用该通道，再进行扫码绑定或账号配置。', 'Enable this channel before QR binding or account configuration.'),
    };
  }
  return null;
}

function blockChannelOperation(channel, options = {}) {
  const reason = channelOperationBlockReason(channel, options);
  if (!reason) return false;
  toast(reason.title, reason.message, 'warning');
  return true;
}

function isChannelNoiseError(value) {
  const text = String(value || '').trim().toLowerCase();
  if (!text) return true;
  return text === 'not configured' || text === 'not configure' || text === 'not connected' || text.includes('not configured') || text.includes('not configure') || text.includes('not connected');
}

function renderChannelSettingRow(channel) {
  const installed = Boolean(channel.installed);
  const bundled = String(channel.origin || '') === 'bundled';
  const available = installed || bundled;
  const accountCount = Number(channel.accountCount||0);
  const installing = isChannelActionLoading(channel.id, 'install');
  const uninstalling = isChannelActionLoading(channel.id, 'uninstall');
  const binding = isChannelActionLoading(channel.id, 'bind');
  const toggling = isChannelActionLoading(channel.id, 'toggle');
	const busy = installing || uninstalling || binding || toggling;
	const globalBusy = Boolean(state.openClawOperationState?.operation) || Object.keys(state.channelActionLoading || {}).length > 0;
  const gatewayBlocked = Boolean(state.openClawOperationState?.gateway?.state && state.openClawOperationState.gateway.state !== 'ready');
	const controlsDisabled = busy || globalBusy || gatewayBlocked;
  const bindingBlock = channelOperationBlockReason(channel.id);
  const startBlock = channelOperationBlockReason(channel.id, { requireEnabled: false });
  const blockedAttrs = reason => reason ? `class="button primary small is-action-blocked" aria-disabled="true" title="${escapeAttr(reason.message)}"` : 'class="button primary small"';
  const installState = bundled
    ? (channel.enabled ? text('内置 · 已启用', 'Bundled · Enabled') : text('内置 · 未启用', 'Bundled · Disabled'))
    : (installed ? (channel.enabled ? text('已安装 · 已启用','Installed · Enabled') : text('已安装 · 未启用','Installed · Disabled')) : text('未安装','Not installed'));
  const lifecycleButton = channel.canUninstall
		? `<button class="button danger small" data-action="uninstall-channel" data-channel="${escapeAttr(channel.id)}" ${controlsDisabled?'disabled':''}>${uninstalling?`${icon('loader-circle')}${text('卸载中','Uninstalling')}`:`${icon('package-minus')}${text('卸载','Uninstall')}`}</button>`
		: (bundled ? `<button class="button small ${channel.enabled ? 'danger' : `primary${startBlock ? ' is-action-blocked' : ''}`}" data-action="toggle-channel-enabled" data-channel="${escapeAttr(channel.id)}" ${startBlock ? `disabled aria-disabled="true" title="${escapeAttr(startBlock.message)}"` : ''} ${controlsDisabled?'disabled':''}>${toggling?`${icon('loader-circle')}${text('处理中','Working')}`:`${icon(channel.enabled ? 'power-off' : 'power')}${channel.enabled ? text('停用','Disable') : text('启用','Enable')}`}</button>` : (!installed && channel.canInstall ? `<button class="button primary small${startBlock ? ' is-action-blocked' : ''}" data-action="install-channel" data-channel="${escapeAttr(channel.id)}" ${startBlock ? `aria-disabled="true" title="${escapeAttr(startBlock.message)}"` : ''} ${controlsDisabled?'disabled':''}>${installing?`${icon('loader-circle')}${text('安装中','Installing')}`:`${icon('package-plus')}${text('安装','Install')}`}</button>` : ''));
  const bindingMode = channel.id === 'openclaw-weixin' ? 'qr' : channel.bindingMode;
  const bindingButton = available
		? `<button ${blockedAttrs(bindingBlock)} data-action="open-channel-binding" data-channel="${escapeAttr(channel.id)}" ${controlsDisabled?'disabled':''}>${icon(binding?'loader-circle':bindingMode==='qr'?'qrcode':bindingMode==='login'?'log-in':'link')}${binding?text('绑定中','Binding'):bindingMode==='qr'?text('扫码绑定','QR binding'):bindingMode==='login'?text('登录绑定','Login to bind'):text('配置','Configure')}</button>`
    : '';
  const busyAction = installing ? 'install' : uninstalling ? 'uninstall' : binding ? 'bind' : toggling ? 'toggle' : '';
  const accountNames = Array.isArray(channel.accounts) && channel.accounts.length
    ? ` · ${text('账户','Accounts')}: ${channel.accounts.map(account => `<span class="channel-account-chip" data-user-content>${escapeHTML(account)}</span>`).join(' ')}`
    : '';
  const weComConflict = channel.id === 'wecom' && channel.lastError && !isChannelNoiseError(channel.lastError)
    ? `<div class="channel-inline-status error">${icon('triangle-alert')}<span>${escapeHTML(channelLocalizedMessage(channel.lastError))}</span></div>`
    : '';
  return `<div class="setting-row channel-setting-row ${busy ? 'is-loading' : ''}"><span class="setting-icon">${icon('message-circle')}</span><div class="setting-copy"><strong>${escapeHTML(localizedChannelName(channel))} <small class="secondary-text">${escapeHTML(channel.id)}</small></strong><span>${escapeHTML(state.lang==='fr'?A100I18n.translate(channel.description||text('OpenClaw 聊天通道','OpenClaw chat channel'),'fr'):(channel.description||text('OpenClaw 聊天通道','OpenClaw chat channel')))} · ${escapeHTML(installState)} · ${text('已绑定账号','Bound accounts')} ${accountCount}${accountNames}</span>${weComConflict}${busy?`<div class="channel-install-progress"><div class="progress"><span></span></div><small>${escapeHTML(channelActionLoadingDetail(channel.id, busyAction) || text('正在处理，请稍候。','Processing, please wait.'))}</small></div>`:''}</div><div class="inline-actions compact-actions">${lifecycleButton}${bindingButton}</div></div>`;
}

function renderModelSettings() {
  const data = state.openClawModels;
  const configuredModelList = getConfiguredModelList();
  const current = currentDefaultModelKey();
  const testedCount = configuredModelList.filter(model=>model.lastTestStatus==='passed').length;
  const defaultReady = isCurrentDefaultModelUsable();
  const heroStatus = defaultReady
    ? text(`默认模型已通过真实测试：${current}`, `Default model verified: ${current}`)
    : current
      ? text(`当前默认模型 ${current} 尚未通过真实测试。`, `Current default model ${current} has not passed the real test yet.`)
      : text('尚未选择可用默认模型。第一个真实测试通过的模型会自动成为默认模型。', 'No usable default model yet. The first model that passes a real test becomes the default automatically.');
  const gatewaySync = data?.gatewaySyncState === 'syncing'
    ? `<span class="badge warning">${icon('loader-circle')}${text('正在同步到 OpenClaw', 'Syncing to OpenClaw')}</span>`
    : data?.gatewaySyncState === 'failed'
      ? `<span class="badge danger" title="${escapeAttr(data?.gatewaySyncError||'')}">${icon('triangle-alert')}${text('OpenClaw 同步失败', 'OpenClaw sync failed')}</span>`
      : data?.gatewaySyncState === 'ready'
        ? `<span class="badge success">${icon('check')}${text('OpenClaw 已同步', 'OpenClaw synced')}</span>` : '';
  return `<section class="panel model-config-panel"><header class="panel-head"><div><h3>🤖 ${text('模型设置', 'LLM Settings')}</h3><p>${text('直接对齐 OpenClaw 原生模型配置：提供商、API Key/Token、接入区域、验证、测试和默认模型切换。', 'Aligned with OpenClaw native model setup: provider, API key/token, region, validate, test and default switching.')}</p>${gatewaySync}</div><div class="inline-actions">${refreshButton('refresh-openclaw-models',text('刷新配置状态','Refresh model status'))}</div></header>
    ${data?.error ? `<div class="model-warning"><span>${icon('triangle-alert')} ${escapeHTML(data.error)}</span>${refreshButton('refresh-openclaw-models',text('重试','Retry'))}</div>` : ''}
    <div class="model-config-body">
      <div class="model-warning model-warning-inline"><span>${icon(defaultReady?'check-circle-2':'info')}</span><span>${escapeHTML(heroStatus)}</span></div>
      <div class="model-native-actions">
        <button class="button primary" data-action="model-draft-new">${icon('plus')}${text('添加 OpenClaw 模型', 'Add LLM Model')}</button>
      </div>
      <div class="model-list-shell">
        <div class="model-list-head"><strong>${text('OpenClaw 模型配置', 'OpenClaw model configurations')}</strong><span>${text(`${configuredModelList.length} 个已保存 · ${testedCount} 个测试通过`, `${configuredModelList.length} saved · ${testedCount} tested`)}</span></div>
        <div class="model-status-list model-status-list-wide">${configuredModelList.map(model=>renderConfiguredModelRow(model,current)).join('')||`<div class="empty-state compact-empty"><p>${text('当前还没有已配置模型。', 'No configured models yet.')}</p></div>`}</div>
      </div>
    </div>
  </section>`;
}

function normalizeSearch(value) { return String(value||'').trim().toLowerCase(); }

function modelProvider(modelID) { return String(modelID||'').split('/')[0] || ''; }
function getModelCatalog() { return state.openClawModels?.catalogModels||state.openClawModels?.models||[]; }
function getConfiguredModelList() { return state.openClawModels?.configuredModels||[]; }
function configuredModelKeySet() { return new Set(getConfiguredModelList().map(model=>model.key)); }
function configuredModelKeys() { return getConfiguredModelList().map(model=>model.key).filter(Boolean); }
function currentDefaultModelKey() { return state.openClawModels?.resolvedDefault || state.openClawModels?.defaultModel || ''; }
function configuredModelEntry(modelKey) { return getConfiguredModelList().find(model=>model.key===modelKey) || null; }
function testedConfiguredModelKeys() { return getConfiguredModelList().filter(model=>model.lastTestStatus==='passed').map(model=>model.key); }
function providerDisplayName(provider='') {
  const key = String(provider || '').trim();
  const names = {
    anthropic: 'Anthropic', byteplus: 'BytePlus', 'byteplus-plan': 'BytePlus Plan', cohere: 'Cohere',
    deepseek: 'DeepSeek', meta: 'Meta', minimax: 'MiniMax', mistral: 'Mistral', moonshot: 'Moonshot',
    openai: 'OpenAI', google: 'Google Gemini',
    novita: 'Novita', nvidia: 'NVIDIA', 'ollama-cloud': 'Ollama Cloud', together: 'Together AI',
    volcengine: 'Volcengine', 'volcengine-plan': 'Volcengine Plan', xiaomi: 'Xiaomi',
    cerebras: 'Cerebras', chutes: 'Chutes', deepinfra: 'DeepInfra', fireworks: 'Fireworks AI',
    gmi: 'GMI Cloud', groq: 'Groq', kilocode: 'Kilo Gateway',
    qianfan: text('百度千帆', 'Baidu Qianfan'), 'qwen-oauth': 'Qwen OAuth',
    stepfun: text('阶跃星辰', 'StepFun'), 'stepfun-plan': 'StepFun Plan',
    'tencent-tokenhub': 'Tencent TokenHub', venice: 'Venice AI', zai: text('智谱 Z.AI', 'Z.AI'),
  };
  return names[key] || key || 'OpenClaw';
}

function providerStatusesByKey() {
  const map = new Map();
  (state.openClawModels?.providers || []).forEach(provider => map.set(provider.provider, provider));
  return map;
}
function providerHasConfiguredModel(provider) {
  return configuredModelKeys().some(key => modelProvider(key) === String(provider || '').trim());
}
function modelProviders() {
  const providers = new Set();
  const apiProviders = state.openClawProviders?.providers || state.openClawModels?.providers || [];
  apiProviders.forEach(provider => {
    const value = String(provider.provider || '').trim();
    if (value) providers.add(value);
  });
  if (!providers.size) {
    getModelCatalog().forEach(model => {
      const provider = modelProvider(model.key);
      if (provider) providers.add(provider);
    });
  }
  return [...providers].sort((a,b)=>providerDisplayName(a).localeCompare(providerDisplayName(b),'en'));
}
function modelFormProviders() {
  // Presentation only: keep the native catalog, saved credentials and model
  // operations intact. Add providers here as their integration is validated.
  const enabled = new Set(['anthropic', 'deepseek', 'google', 'minimax', 'openai']);
  const editingProvider = state.modelDraftMode === 'edit'
    ? modelProvider(state.modelDraftOriginalKey || state.modelDraftKey) : '';
  const providers = modelProviders().filter(provider => enabled.has(provider) || provider === editingProvider);
  // An existing model remains editable even if absent from the native catalog.
  if (editingProvider && !providers.includes(editingProvider)) providers.push(editingProvider);
  return providers;
}
function modelsForProvider(provider='', includeConfigured=true) {
  const selected = String(provider || '').trim();
  const configured = configuredModelKeySet();
  return getModelCatalog()
    .filter(model => modelProvider(model.key) === selected)
    .filter(model => includeConfigured || !configured.has(model.key) || model.key === state.modelDraftOriginalKey)
    .sort((a,b)=>(a.name || a.key).localeCompare(b.name || b.key, 'en'));
}
function isCurrentDefaultModelUsable() {
  const defaultModel = currentDefaultModelKey();
  if (!defaultModel) return false;
  const entry = configuredModelEntry(defaultModel);
  return Boolean(entry && entry.lastTestStatus === 'passed');
}
function normalizeAgentMessageModel(model='') {
  const selected = String(model || '').trim();
  const defaultModel = currentDefaultModelKey();
  return selected && selected !== defaultModel ? selected : '';
}
function agentSelectedModel(agentID) {
  return normalizeAgentMessageModel(state.agentModelSelections?.[agentID] || '');
}

function chatModelOptions(defaultModel='') {
  const seen = new Set();
  // Prefer the explicitly selected OpenClaw models.  Some gateway builds do
  // not echo the selection in `configuredModels` after a restart, while the
  // model records (and their persisted test state) are still available.
  const source = (state.openClawModels?.configuredModels?.length
    ? state.openClawModels.configuredModels
    : (state.openClawModels?.models || []));
  return source
    .filter(model=>model.key && (model.lastTestStatus==='passed' || model.key===defaultModel))
    .filter(model=>{
      if (seen.has(model.key)) return false;
      seen.add(model.key);
      return true;
    });
}
function providerEndpointSummary(provider) {
  const providerKey = String(provider || '').toLowerCase();
  const defaults = {
    deepseek: text('官方入口 api.deepseek.com', 'Official endpoint api.deepseek.com'),
    mistral: text('官方入口 api.mistral.ai', 'Official endpoint api.mistral.ai'),
    moonshot: (state.openClawModels?.providerBaseUrls?.moonshot || '').includes('api.moonshot.cn')
      ? text('官方入口 api.moonshot.cn', 'Official endpoint api.moonshot.cn')
      : text('官方入口 api.moonshot.ai', 'Official endpoint api.moonshot.ai'),
    novita: text('官方入口 api.novita.ai', 'Official endpoint api.novita.ai'),
    nvidia: text('官方入口 integrate.api.nvidia.com', 'Official endpoint integrate.api.nvidia.com'),
    together: text('官方入口 api.together.xyz', 'Official endpoint api.together.xyz'),
    anthropic: text('官方入口 api.anthropic.com', 'Official endpoint api.anthropic.com'),
    cohere: text('官方入口 api.cohere.com', 'Official endpoint api.cohere.com'),
    volcengine: text('火山方舟国内入口', 'Volcengine China endpoint'),
    'volcengine-plan': text('火山方舟国内入口', 'Volcengine China endpoint'),
    byteplus: text('BytePlus 国际入口', 'BytePlus international endpoint'),
    'byteplus-plan': text('BytePlus 国际入口', 'BytePlus international endpoint'),
    openai: text('官方 OpenAI API 入口', 'Official OpenAI API endpoint'),
    google: text('官方 Gemini API 入口 generativelanguage.googleapis.com', 'Official Gemini API endpoint generativelanguage.googleapis.com'),
  };
  if (providerKey !== 'minimax') return defaults[providerKey] || text('OpenClaw 默认入口', 'OpenClaw default endpoint');
  const url = state.openClawModels?.providerBaseUrls?.[providerKey] || '';
  if (url.includes('minimaxi.com')) return text('中国站 api.minimaxi.com', 'China site api.minimaxi.com');
  if (url.includes('minimax.io')) return text('国际站 api.minimax.io', 'International endpoint api.minimax.io');
  return url ? text('自定义 API 入口', 'Custom API endpoint') : text('API 入口待检测', 'API endpoint not yet detected');
}
function modelEndpointModeFor(provider) {
  const providerKey = String(provider || '').toLowerCase();
  const url = state.openClawModels?.providerBaseUrls?.[providerKey] || '';
  if (url.includes('minimaxi.com')) return 'domestic';
  if (url.includes('minimax.io')) return 'international';
  return 'auto';
}
function findModelByKey(key) {
  const models = [...getModelCatalog(), ...getConfiguredModelList()];
  return models.find(model=>model.key===key) || null;
}
function draftModelKey() {
  const catalog = getModelCatalog();
  if (!catalog.length) return state.modelDraftKey || '';
  const configured = configuredModelKeySet();
  const key = state.modelDraftKey;
  if (state.modelDraftMode === 'edit' && key && configured.has(key)) return key;
  if (state.modelDraftMode !== 'edit' && key && catalog.some(model=>model.key===key) && !configured.has(key)) return key;
  if (state.modelDraftMode !== 'edit') {
    state.modelDraftKey = '';
    return '';
  }
  state.modelDraftKey = '';
  return '';
}
function defaultModelForKeys(keys, preferred='') {
  keys = [...new Set((keys||[]).filter(Boolean))];
  if (!keys.length) return '';
  const current = currentDefaultModelKey();
  const tested = new Set(testedConfiguredModelKeys());
  if (current && keys.includes(current) && tested.has(current)) return current;
  if (preferred && keys.includes(preferred) && state.modelTestResult?.ok) return preferred;
  const passed = getConfiguredModelList().find(model=>keys.includes(model.key)&&model.lastTestStatus==='passed');
  return passed?.key || '';
}
function modelSeriesLabel(model) {
  const name = String(model?.name||'').trim();
  const key = String(model?.key||'').trim();
  const provider = key.split('/')[0] || '';
  const text = `${name} ${key}`.toLowerCase();
  const known = [
    ['minimax','MiniMax'],['deepseek','DeepSeek'],['claude','Claude'],['kimi','Kimi'],
    ['moonshot','Kimi'],['glm','GLM'],['doubao','Doubao'],['gemini','Gemini'],
    ['mistral','Mistral'],['codestral','Mistral'],['devstral','Mistral'],['magistral','Mistral'],
    ['llama','Llama'],['gpt','GPT'],['codex','Codex'],['nemotron','Nemotron'],
    ['xiaomi','Xiaomi'],['mimo','Xiaomi'],['ark','Ark'],['command','Command'],['seed','Seed'],
  ];
  const match = known.find(([token])=>text.includes(token));
  if (match) return match[1];
  const firstWord = name.split(/\s+/)[0] || provider || '模型';
  return firstWord.replace(/[-_]?v?\d[\w.:/-]*$/i,'').replace(/[-_]+$/,'') || firstWord;
}
function modelSeriesKey(model) {
  return normalizeSearch(modelSeriesLabel(model));
}
function renderConfiguredModelRow(model,current) {
  const statusText = modelStatusText(model.lastTestStatus);
  const active = state.modelDraftMode === 'edit' && state.modelDraftKey === model.key;
  const testing = state.modelTestLoading && state.testingModelKey === model.key;
  const endpoint = providerEndpointSummary(modelProvider(model.key));
  const passed = model.lastTestStatus === 'passed';
  const defaultBadge = model.key===current ? `<span class="badge blue">${text('默认', 'Default')}</span>` : '';
  const healthBadge = testing
    ? `<span class="badge amber">${text('检测中', 'Testing')}</span>`
    : passed
      ? `<span class="badge green">${text('测试通过', 'Tested')}</span>`
      : model.lastTestStatus==='failed'
        ? `<span class="badge red">${text('测试失败', 'Failed')}</span>`
        : `<span class="badge neutral">${text('未测试', 'Untested')}</span>`;
  const statusLine = testing
    ? text('正在验证真实模型调用并同步到 OpenClaw...', 'Testing the model and synchronizing it with OpenClaw...')
    : `${escapeHTML(statusText)} · ${escapeHTML(providerDisplayName(modelProvider(model.key)))} · ${escapeHTML(endpoint)}${model.lastTestAt?` · ${escapeHTML(formatLocalizedDateTime(model.lastTestAt))}`:''}${model.lastTestMessage?` · ${escapeHTML(shortModelTestMessage(model.lastTestMessage))}`:''}`;
  const operationBusy = Boolean(state.openClawOperationState?.operation) || ['starting', 'restarting', 'failed'].includes(String(state.openClawOperationState?.gateway?.state || '').toLowerCase());
  const defaultDisabled = model.key===current || state.modelTestLoading || operationBusy || !passed;
  const defaultTitle = passed ? text('设为 OpenClaw 默认模型', 'Set as OpenClaw default model') : text('必须先测试通过才能设为默认', 'Must pass a real test before becoming default');
  return `<div class="setting-row configured-model-row ${active?'is-editing':''} ${testing?'is-testing':''}"><span class="setting-icon">${icon(testing?'loader-circle':passed?'badge-check':'bot')}</span><div class="setting-copy"><strong data-user-content>${escapeHTML(model.name)} <small class="secondary-text">${escapeHTML(model.key)}</small></strong><span>${statusLine}</span></div>${defaultBadge}${healthBadge}<div class="inline-actions compact-actions"><button class="button small" data-action="test-configured-model" data-model="${escapeAttr(model.key)}" title="${text('使用已保存 OpenClaw 配置测试', 'Test with saved OpenClaw credentials')}" ${state.modelTestLoading||operationBusy?'disabled':''}>${icon(testing?'loader-circle':'play')}${testing?text('测试中','Testing'):text('测试','Test')}</button><button class="button small" title="${escapeAttr(defaultTitle)}" data-action="select-default-model" data-model="${escapeAttr(model.key)}" ${defaultDisabled?'disabled':''}>${text('设为默认','Set default')}</button><button class="button danger small" data-action="delete-model-config" data-model="${escapeAttr(model.key)}" ${state.modelTestLoading||operationBusy?'disabled':''}>${icon('trash-2')}${text('删除','Delete')}</button></div></div>`;
}

function modelStatusText(status) {
  if (status === 'passed') return text('正常', 'OK');
  if (status === 'failed') return text('异常', 'Failed');
  return text('未测试', 'Untested');
}

function shortModelTestMessage(...args) {
  const value=shortModelTestMessageBase(...args);
  return state.lang==='fr'?A100I18n.message(value,'fr'):value;
}
function shortModelTestMessageBase(message) {
  const value = String(message || '').trim();
  if (!value) return '';
  if (state.lang !== 'zh') {
    const map = [
      ["当前网络出口地区不支持 Google Gemini API，请检查网络出口是否位于受支持地区", "Google Gemini API is not available from the current network region. Check that the network exits in a supported region."],
      ["Google Gemini API Key 无效，请检查并更新 Key", "The Google Gemini API key is invalid. Check and update the key."],
      ["Google Gemini API 未启用，请在 Key 所属项目中启用 Generative Language API", "Google Gemini API is not enabled. Enable the Generative Language API in the project that owns the key."],
      ["Google Gemini 配额不足或请求受限，请检查项目配额、计费状态，或稍后重试", "Google Gemini quota is exhausted or requests are limited. Check project quotas and billing, or try again later."],
      ["Google Gemini 拒绝访问，请检查 API Key 的项目权限和使用限制", "Google Gemini denied access. Check the API key project permissions and restrictions."],
      ["所选 Gemini 模型不存在或不支持文本生成，请选择其他模型后重试", "The selected Gemini model does not exist or does not support text generation. Choose another model and try again."],
      ["Google Gemini 未返回文本，请重试或选择其他文本模型", "Google Gemini returned no text. Try again or choose another text model."],
      ["Google Gemini 调用失败，请检查 Key、项目权限和模型状态", "Google Gemini request failed. Check the key, project permissions, and model status."],
      ['模型 ID 格式无效', 'Invalid model ID format.'],
      ['模型与 API Key 提供商不一致', 'The selected model and credential provider do not match. Choose a matching model.'],
      ['当前模型提供商尚未接入真实调用探测，不能标记为可用', 'Real-call testing is not supported for this provider. It cannot be marked as available.'],
      ['模型接入区域配置失败', 'Could not resolve the model access region.'],
      ['API 入口检测超时，请检查网络后重试', 'API endpoint detection timed out. Check the network and try again.'],
      ['API Key 未通过所选入口的验证，请检查 Key 及所属中国站或国际站', 'The API key was not accepted by the tested endpoint. Check the key and whether it belongs to the China or International site.'],
      ['服务商限制当前网络出口地区，请检查网络出口及账号支持地区', 'The provider restricts the current network region. Check the network exit and the regions supported by your account.'],
      ['无法连接 API 服务入口，请检查网络、DNS 或代理', 'Cannot connect to the API endpoint. Check the network, DNS or proxy.'],
      ['API 入口验证失败，请检查 Key 权限、额度或服务状态', 'API endpoint validation failed. Check key permissions, quota or service status.'],
      ['该提供商需要在 OpenClaw 中完成专用认证和模型配置，当前窗口不支持直接添加或测试；已有配置不受影响', 'This provider requires dedicated authentication and model setup in OpenClaw. Direct addition and testing are unavailable in this dialog; existing configurations are unaffected.'],
      ['模型提供商返回了无效的模型响应，请检查服务入口或代理', 'The provider returned an invalid model response. Check the endpoint or proxy.'],
      ['MiniMax M4 测试未收到完整正文，可能已耗尽测试输出预算，请稍后重试', 'MiniMax M4 returned no complete text response and may have exhausted the test output budget. Try again later.'],
      ['模型提供商未返回有效的模型调用结果，请检查模型和服务入口', 'The provider returned no valid model result. Check the model and endpoint.'],
      ['读取模型测试配置失败', 'Could not read the model test configuration.'],
      ['创建模型测试配置失败', 'Could not create the temporary model test configuration.'],
      ['真实模型调用验证通过；尚未保存模型配置', 'Real model call passed'],
      ['真实模型调用验证通过', 'Real model call passed'],
      ['API Key 已写入 OpenClaw，并完成真实模型调用验证', 'API key saved to OpenClaw and a real model test passed'],
      ['模型 API Key 或模型权限真实调用验证失败', 'Real API key or model-permission validation failed'],
      ['OpenAI/Codex OAuth 凭据验证失败', 'OpenAI/Codex OAuth credential validation failed'],
      ['首次配置该提供商需要输入 API Key 或 Token', 'Enter an API key or token before first-time setup for this provider.'],
      ['openai/chat-latest 仅支持 OpenAI API Key，不能使用 ChatGPT/Codex OAuth', 'openai/chat-latest supports an OpenAI API key only, not ChatGPT/Codex OAuth.'],
      ['模型验证未通过', 'Model validation failed'],
      ['模型已通过真实调用测试，但写入 OpenClaw 默认模型失败', 'Real test passed, but writing the OpenClaw default model failed'],
      ['模型真实调用已通过，但 OpenClaw 模型同步未完成', 'The real model test passed, but OpenClaw model synchronization did not complete'],
      ['模型配置已写入 OpenClaw，但网关重启未完成', 'The model configuration was written to OpenClaw, but the Gateway restart did not complete'],
      ['API Key 写入 OpenClaw 失败', 'Failed to write the API key to OpenClaw'],
      ['模型接入区域写入 OpenClaw 失败', 'Failed to write the access region to OpenClaw'],
      ['公开来源能力写入 OpenClaw 失败', 'Failed to write public-source capability to OpenClaw'],
      ['模型提供商鉴权失败，请重新检查并更新 API Key', 'Model provider authentication failed. Check and update the API key.'],
      ['模型提供商鉴权失败，请检查 API Key 及国内/国际接入区域是否匹配', 'Model provider authentication failed. Check the API key and whether it matches the selected China or International region.'],
      ['所选模型在当前接入区域已不可用，请选择其他模型后重试', 'The selected model is no longer available in this access region. Select another model and try again.'],
      ['该模型提供商没有可用 API Key，请先输入 API Key 后再测试', 'No API key is available for this provider. Enter an API key and try again.'],
      ['模型提供商账户余额或额度不足，请充值或更换有额度的凭据', 'The provider account has insufficient balance or quota. Top up or use another credential.'],
      ['Anthropic 账户余额不足，请前往 Anthropic 控制台的 Plans & Billing 充值后重试', 'Your Anthropic account has insufficient credit. Add credits under Plans & Billing in the Anthropic Console, then try again.'],
      ['OpenAI API 余额不足，请前往 OpenAI 平台的 Billing 页面充值后重试', 'Your OpenAI API credit balance is exhausted. Add credits on the OpenAI Platform Billing page, then try again.'],
      ['模型提供商当前触发限流，请稍后重试或检查账户并发限制', 'The model provider is rate-limiting requests. Try again later or check the account concurrency limit.'],
      ['无法连接模型提供商，请检查设备网络、DNS 和联网策略', 'Could not connect to the model provider. Check the network, DNS, and access policy.'],
      ['真实模型调用超时，请检查网络、提供商服务或模型响应状态', 'Real model call timed out. Check the network, provider service, or model response status.'],
      ['当前凭据无权使用所选模型，或模型 ID 已失效', 'This credential cannot use the selected model, or the model ID is no longer valid.'],
      ['OpenAI OAuth 认证失败，请重新登录 ChatGPT/Codex', 'OpenAI OAuth authentication failed. Sign in with ChatGPT/Codex again.'],
      ['OpenAI OAuth 探测未返回可用结果', 'OpenAI OAuth validation returned no usable probe result.'],
      ['OpenAI OAuth 探测结果无法解析', 'OpenAI OAuth validation returned an unreadable probe result.'],
    ];
    for (const [zh, en] of map) {
      if (value.includes(zh)) return en;
    }
    if (value.startsWith('验证 OpenClaw ') && value.includes('OAuth 凭据失败')) return 'OpenClaw could not validate the saved model credentials. Check sign-in and network access.';
    if (value.startsWith('probe unsupported provider ')) return 'Real-call testing is not supported for this provider.';
    return localizedOpenAIBackendError(localizeEnglishValue(value));
  }
  return value;
}

function localizedModelTestMessage(message) {
  const value = String(message || '').trim();
  if (!value) return '';
  if (state.lang !== 'zh') return shortModelTestMessage(value);
  return value;
}

function localizedOpenAIOAuthMessage(...args) {
  const value=localizedOpenAIOAuthMessageBase(...args);
  return state.lang==='fr'?A100I18n.message(value,'fr'):value;
}
function localizedOpenAIOAuthMessageBase(message) {
  const value = String(message || '').trim();
  if (!value || state.lang === 'zh') return value;
  const exact = {
    '正在创建 ChatGPT/Codex 设备码登录': 'Starting ChatGPT/Codex device-code sign-in',
    '请在浏览器中打开链接并输入设备码完成登录': 'Open the link in a browser and enter the device code to finish signing in.',
    'ChatGPT/Codex OAuth 登录已确认': 'ChatGPT/Codex OAuth sign-in confirmed.',
    'ChatGPT/Codex 登录未完成或未被 OpenClaw 确认': 'ChatGPT/Codex sign-in did not finish or was not confirmed by OpenClaw.',
    '当前网络出口地区不受 OpenAI OAuth 支持，请切换至 OpenAI 支持地区的网络或配置代理后重试': 'OpenAI OAuth is not supported from the current network region. Switch to a network in a supported region or configure a proxy, then try again.',
    '设备码已过期，请重新登录': 'The device code expired. Start sign-in again.',
    '登录已取消': 'Sign-in cancelled.',
    '已被新的登录操作替换': 'Replaced by a newer sign-in request.',
  };
  return exact[value] || value;
}

function localizedOpenAIBackendError(...args) {
  const value=localizedOpenAIBackendErrorBase(...args);
  return state.lang==='fr'&&value?A100I18n.error('',value,'fr'):value;
}
function localizedOpenAIBackendErrorBase(message) {
  const value = String(message || '').trim();
  if (state.lang === 'zh') return value;
  if (value === '当前系统缺少设备码登录所需的 script 工具') return 'This system is missing the script utility required for device-code sign-in.';
  if (value === '创建 OpenAI 登录会话失败') return 'Could not create the OpenAI sign-in session.';
  if (value.startsWith('启动 ChatGPT/Codex 设备码登录失败')) return 'Could not start ChatGPT/Codex device-code sign-in.';
  if (value.startsWith('OpenAI OAuth 探测未返回可用结果')) return 'OpenAI OAuth validation returned no usable probe result.';
  if (value.startsWith('OpenAI OAuth 探测结果无法解析')) return 'OpenAI OAuth validation returned an unreadable probe result.';
  if (value.startsWith('OpenAI OAuth 认证失败')) return 'OpenAI OAuth authentication failed. Sign in with ChatGPT/Codex again.';
  if (value.startsWith('OpenClaw 模型配置已更新，但 OpenAI API Key 凭据保存失败')) return 'OpenClaw model configuration was updated, but saving the OpenAI API key credentials failed.';
  if (value.startsWith('OpenClaw 模型配置已更新，但 OpenAI API Key 凭据清理失败')) return 'OpenClaw model configuration was updated, but removing the OpenAI API key credentials failed.';
  if (value === 'openai/chat-latest 仅支持 OpenAI API Key，不能使用 ChatGPT/Codex OAuth') return 'openai/chat-latest supports an OpenAI API key only, not ChatGPT/Codex OAuth.';
  return value;
}

function channelLocalizedMessage(...args) {
  if(state.lang==='fr'&&typeof args[0]==='string'){
    const translated=A100I18n.channelMessage(args[0].trim(),'fr');
    if(translated!==args[0].trim())return translated;
  }
  const value=channelLocalizedMessageBase(...args);
  return state.lang==='fr'?A100I18n.channelMessage(value,'fr'):value;
}
function channelLocalizedMessageBase(message, fallbackZh = '', fallbackEn = '') {
  const value = String(message || '').trim();
  if (!value) return text(fallbackZh, fallbackEn);
  if (state.lang === 'zh') {
    const chineseMappings = [
      ['Auth failure attempts exhausted (5 attempts). Please check botId/secret configuration.', '企业微信认证失败：Bot ID 或 Secret 无效，请从企业微信管理后台重新复制后重试。'],
      ['invalid bot_id or secret', '企业微信认证失败：Bot ID 或 Secret 无效，请从企业微信管理后台重新复制后重试。'],
      ['Authentication failed', '企业微信认证失败：Bot ID 或 Secret 无效，请从企业微信管理后台重新复制后重试。'],
      ['WhatsApp QR is ready. Open WhatsApp > Linked Devices and scan it.', 'WhatsApp 二维码已生成，请在 WhatsApp 的“已关联设备”中扫描。'],
      ['The WhatsApp QR was refreshed. Scan the newest code in WhatsApp > Linked Devices.', 'WhatsApp 二维码已刷新，请扫描最新二维码。'],
      ['WhatsApp scan confirmed. Writing account routing and restarting OpenClaw...', 'WhatsApp 扫码已确认，正在写入账号路由并重启 OpenClaw...'],
      ['WhatsApp scan confirmed. Writing account routing and starting the account connection...', 'WhatsApp 扫码已确认，正在写入账号路由并启动账号连接...'],
      ['WhatsApp scan confirmed. Authorization is retained while waiting for the OpenClaw Gateway, then account setup will continue automatically.', 'WhatsApp 扫码已确认，授权信息已保留；正在等待 OpenClaw Gateway，恢复后将自动完成账号配置。'],
      ['WhatsApp authorization is present. Account setup will continue automatically.', '已检测到 WhatsApp 授权，正在自动完成账号配置。'],
      ['WhatsApp pairing was confirmed on the phone. Credentials are being saved and the account connection will continue automatically; do not scan again.', '手机已确认关联 WhatsApp，正在保存凭据并自动建立账号连接，请勿再次扫码。'],
      ['WhatsApp is already linked and the existing connection is retained.', 'WhatsApp 已绑定，当前连接保持不变。'],
      ['WhatsApp is linked and the OpenClaw account connection is ready.', 'WhatsApp 已绑定，OpenClaw 账号连接已就绪。'],
      ['WhatsApp recovered the existing linked session', 'WhatsApp 已恢复现有绑定会话'],
      ['Scan this QR in WhatsApp → Linked Devices.', '请在 WhatsApp 的“已关联设备”中扫描此二维码。'],
      ['WhatsApp auth state is still stabilizing. Retry login in a moment.', 'WhatsApp 授权状态仍在同步，请稍后重试。'],
      ['WhatsApp account is not linked; start a new account binding instead', '该 WhatsApp 账号尚未绑定，请改用“绑定新账号”。'],
      ['WhatsApp relink could not log out the existing account:', 'WhatsApp 重新绑定前无法退出现有账号：'],
      ['WhatsApp relink could not clear the existing account credentials', 'WhatsApp 重新绑定前无法安全清理现有账号凭据。'],
      ['WhatsApp login session does not exist or has expired', 'WhatsApp 登录会话不存在或已过期。'],
      ['WhatsApp did not return a scannable QR code.', 'WhatsApp 未返回可扫描的二维码。'],
      ['WhatsApp login was replaced by a newer request.', '本次 WhatsApp 登录已被新的请求替换。'],
      ['WhatsApp QR update ended without an active QR.', 'WhatsApp 二维码会话已结束，当前没有有效二维码。'],
      ['No active WhatsApp login in progress.', '当前没有正在进行的 WhatsApp 登录。'],
      ['Failed to capture the active WhatsApp QR. Ask me to generate a new one.', '无法获取有效的 WhatsApp 二维码，请重新生成。'],
      ['Failed to render the WhatsApp QR:', 'WhatsApp 二维码渲染失败：'],
      ['Failed to start WhatsApp login:', 'WhatsApp 登录启动失败：'],
      ['Failed to get QR:', 'WhatsApp 二维码获取失败：'],
      ['Timed out waiting for WhatsApp QR', '等待 WhatsApp 二维码超时'],
      ['WhatsApp login failed:', 'WhatsApp 登录失败：'],
      ['WhatsApp authorization and configuration were saved, but the account did not become ready before the timeout. Check the Gateway and channel logs, then retry.', 'WhatsApp 授权和配置已保存，但账号未能在限定时间内就绪。请检查 Gateway 和通道日志后重试。'],
      ['invalid WhatsApp account id', 'WhatsApp 账号标识格式无效。'],
      ['decode OpenClaw WhatsApp logout response:', '无法解析 OpenClaw WhatsApp 退出响应：'],
      ['prepare WhatsApp plugin runtime:', 'WhatsApp 插件运行环境准备失败：'],
      ['start WhatsApp QR bridge:', 'WhatsApp 二维码 Bridge 启动失败：'],
      ['WhatsApp QR API is unavailable in this OpenClaw installation', '当前 OpenClaw 安装中缺少 WhatsApp 二维码接口'],
      ['WhatsApp QR bridge is closed', 'WhatsApp 二维码 Bridge 已关闭'],
      ['WhatsApp QR bridge response timed out', 'WhatsApp 二维码 Bridge 响应超时'],
      ['WhatsApp QR bridge stopped unexpectedly', 'WhatsApp 二维码 Bridge 意外停止'],
      ['decode framed WhatsApp QR bridge response:', 'WhatsApp 二维码 Bridge 响应解析失败：'],
      ['This WhatsApp login was replaced by a newer binding session.', '本次 WhatsApp 登录已被新的绑定会话替换。'],
      ['The WhatsApp binding session was closed before the QR code was scanned.', 'WhatsApp 二维码尚未扫码，本次绑定会话已关闭。'],
      ['WhatsApp reported a linked account, but its credentials were not saved', 'WhatsApp 已报告账号关联成功，但授权凭据未能保存'],
      ['another WhatsApp binding session is already in progress; finish or close it before starting another account', '已有一个 WhatsApp 绑定会话正在进行，请完成或关闭当前会话后再绑定其他账号。'],
      ['a WhatsApp binding is already being finalized; wait for it to finish before rebinding an account', 'WhatsApp 绑定正在完成账号配置和连接，请等待完成后再重新绑定。'],
      ['WhatsApp account is already linked as ', '该 WhatsApp 账号已绑定为 '],
      ['; use rebind existing account instead of adding it again', '；请使用“重新绑定已有账号”，不要重复添加。'],
      ['Login ended without a connection.', 'WhatsApp 登录已结束，但未建立连接。'],
      ['WhatsApp reported the session is logged out. Cleared cached web session; please scan a new QR.', 'WhatsApp 报告当前会话已退出，缓存会话已清理，请重新扫描二维码。'],
      ['Authorization and configuration are complete. The channel account is connecting. On slower devices or networks this can take longer; success will appear automatically when it is ready.', '授权和配置已完成，通道账号正在连接。设备性能或网络较慢时可能需要更长时间，连接就绪后会自动提示。'],
      ['The WhatsApp QR expired. Generate a new code and scan it promptly.', 'WhatsApp 二维码已过期，请重新生成后尽快扫描。'],
      ['Still waiting for the QR scan. Let me know when you’ve scanned it.', '正在等待 WhatsApp 扫码确认。'],
      ['QR already active. Scan it in WhatsApp → Linked Devices.', '二维码仍有效，请在 WhatsApp 的“已关联设备”中扫描。'],
    ];
    let translated = value;
    for (const [en, zh] of chineseMappings) translated = translated.split(en).join(zh);
    return translated;
  }
  const mappings = [
    ['读取 OpenClaw 插件目录失败', 'Failed to read the OpenClaw plugin catalog'],
    ['停用 OpenClaw 内置通道插件失败', 'Failed to disable the bundled OpenClaw channel plugin'],
    ['卸载 OpenClaw 通道插件失败', 'Failed to uninstall the OpenClaw channel plugin'],
    ['卸载命令完成，但无法复核 OpenClaw 插件目录', 'Uninstall completed, but the OpenClaw plugin catalog could not be verified'],
    ['卸载命令完成，但 OpenClaw 插件目录仍显示该通道已安装', 'Uninstall completed, but the OpenClaw plugin catalog still reports this channel as installed'],
    ['复核 OpenClaw 插件目录失败', 'Failed to verify the OpenClaw plugin catalog'],
    ['未在 OpenClaw 插件目录中找到通道', 'The channel was not found in the OpenClaw plugin catalog'],
    ['已安装但未启用，OpenClaw 返回状态为', 'is installed but not enabled; OpenClaw reported status'],
    ['通道插件已经安装并启用', 'The channel plugin is already installed and enabled'],
    ['通道插件已启用并通过 OpenClaw 目录复核', 'The channel plugin was enabled and verified in the OpenClaw catalog'],
    ['通道插件已安装、启用并通过 OpenClaw 目录复核', 'The channel plugin was installed, enabled, and verified in the OpenClaw catalog'],
    ['OpenClaw 通道插件已安装并启用。现在可以继续配置绑定。', 'The OpenClaw channel plugin was installed and enabled. You can configure a binding now.'],
    ['通道插件当前未安装', 'The channel plugin is not installed'],
    ['通道插件已卸载并通过 OpenClaw 目录复核', 'The channel plugin was removed and verified in the OpenClaw catalog'],
    ['OpenClaw 通道状态已更新。', 'The OpenClaw channel state was updated.'],
    ['请使用飞书移动端扫描二维码并确认授权。', 'Use the Feishu mobile app to scan the QR code and confirm authorization.'],
    ['请使用飞书移动端扫描二维码并确认授权', 'Use the Feishu mobile app to scan the QR code and confirm authorization'],
    ['Use the Feishu mobile app to scan二维码并确认授权。', 'Use the Feishu mobile app to scan the QR code and confirm authorization.'],
    ['Use the Feishu mobile app to scan二维码并确认授权', 'Use the Feishu mobile app to scan the QR code and confirm authorization'],
    ['等待飞书扫码确认', 'Waiting for Feishu scan confirmation'],
    ['飞书授权已确认，正在写入 OpenClaw 配置', 'Feishu authorization confirmed. Writing the OpenClaw configuration'],
	['飞书授权已确认，正在等待 OpenClaw 网关就绪后继续', 'Feishu authorization is confirmed. Waiting for the OpenClaw Gateway before continuing automatically'],
    ['飞书配置已写入，正在启动账号连接', 'The Feishu configuration was written. Starting the account connection'],
    ['OpenClaw 正在等待飞书账号连接就绪', 'OpenClaw is waiting for the Feishu account connection to become ready'],
    ['飞书配置已写入，正在重启 OpenClaw 网关', 'Feishu configuration was written. Restarting the OpenClaw gateway'],
    ['OpenClaw 网关已重启，正在等待飞书账号连接就绪', 'The OpenClaw gateway restarted. Waiting for the Feishu account connection to become ready'],
    ['授权、配置和网关重启已完成，通道账号正在连接。设备性能或网络较慢时可能需要更长时间，连接就绪后会自动提示。', 'Authorization, configuration, and gateway restart are complete. The channel account is connecting. On slower devices or networks this can take longer; success will appear automatically when it is ready.'],
    ['授权和配置已完成，通道账号正在连接。设备性能或网络较慢时可能需要更长时间，连接就绪后会自动提示。', 'Authorization and configuration are complete. The channel account is connecting. On slower devices or networks this can take longer; success will appear automatically when it is ready.'],
    ['通道账号正在连接，连接就绪后会自动提示', 'The channel account is connecting; success will appear automatically when it is ready'],
    ['等待微信扫码确认', 'Waiting for WeChat scan confirmation'],
    ['微信扫码已确认，正在重启 OpenClaw 网关并等待通道就绪', 'WeChat scan confirmed. Restarting the OpenClaw gateway and waiting for the channel to become ready'],
    ['OpenClaw 网关已重启，正在等待微信账号连接就绪', 'The OpenClaw gateway restarted. Waiting for the WeChat account connection to become ready'],
    ['网关已启动，但通道账号尚未就绪', 'The gateway started, but the channel account is not ready yet'],
    ['请使用微信扫描二维码确认登录', 'Scan the QR code with WeChat to confirm login'],
    ['微信扫码已确认，正在等待 OpenClaw 网关并启动账号连接', 'WeChat scan confirmed. The Gateway is recovering; the account connection will continue automatically once it is ready.'],
    ['微信扫码已确认，正在验证微信登录', 'WeChat scan confirmed. Verifying the WeChat login.'],
    ['微信扫码已确认，正在后台启动账号连接', 'WeChat scan confirmed. Starting the account connection in the background.'],
    ['微信已绑定，OpenClaw 配置已更新', 'WeChat is bound and the OpenClaw configuration was updated'],
    ['微信已绑定，OpenClaw 配置和网关已更新', 'WeChat is bound and the OpenClaw configuration and gateway were updated'],
    ['微信已绑定，OpenClaw 账号连接已就绪', 'WeChat is bound and the OpenClaw account connection is ready'],
    ['二维码已更新，请扫描最新二维码', 'The QR code has been updated. Please scan the latest code.'],
    ['该微信绑定会话已被新的绑定操作替换', 'This WeChat binding session was replaced by a newer binding request.'],
    ['准备微信 Agent 路由失败:', 'Failed to prepare the WeChat Agent routing:'],
    ['微信插件正在首次加载，请稍候后重试；若持续未完成，请检查 Gateway 和微信插件日志', 'The WeChat plugin is loading for the first time. Please retry shortly; if it does not complete, check the Gateway and WeChat plugin logs.'],
    ['微信插件正在初始化，Gateway 控制连接尚未恢复:', 'The WeChat plugin is initializing; the Gateway control connection has not recovered:'],
    ['微信插件正在初始化:', 'The WeChat plugin is initializing:'],
    ['微信通道 Gateway 注册状态无法确认:', 'The WeChat channel Gateway registration could not be confirmed:'],
    ['微信通道插件加载失败：Gateway 重启后仍未注册 openclaw-weixin；请检查 OpenClaw 插件加载日志:', 'The WeChat channel plugin did not register as openclaw-weixin after the Gateway restart. Check the OpenClaw plugin logs:'],
    ['等待微信通道注册超时:', 'Timed out waiting for WeChat channel registration:'],
    ['微信插件二维码接口不可用:', 'The WeChat plugin QR-code interface is unavailable:'],
    ['启动微信二维码服务失败:', 'Failed to start the WeChat QR-code service:'],
    ['生成微信二维码超时，请检查设备资源和网络后重试', 'Timed out generating the WeChat QR code. Check device resources and network, then retry.'],
    ['微信插件未返回可扫描二维码', 'The WeChat plugin did not return a scannable QR code.'],
    ['准备微信插件运行依赖失败:', 'Failed to prepare WeChat plugin runtime dependencies:'],
    ['微信二维码服务意外退出', 'The WeChat QR-code service stopped unexpectedly.'],
    ['解析微信二维码服务响应失败:', 'Failed to parse the WeChat QR-code service response:'],
    ['微信二维码生成失败：Failed to start login: TypeError: fetch failed', 'Unable to reach the WeChat QR login service. Check the device network, DNS, or proxy settings and try again.'],
    ['微信二维码生成失败：', ''],
    ['微信二维码服务连接失败，请检查设备网络、DNS 或代理设置后重试', 'Unable to reach the WeChat QR login service. Check the device network, DNS, or proxy settings and try again.'],
    ['微信扫码已确认，正在验证微信登录', 'WeChat scan confirmed. Verifying the WeChat login.'],
    ['正在等待微信扫码授权结果', 'Waiting for the WeChat QR authorization result.'],
    ['当前微信账号已绑定，本次未完成重新授权，原有绑定保持不变', 'This WeChat account is already bound. No new authorization was completed, and the existing binding remains unchanged.'],
    ['本次微信二维码已连续失效，绑定会话已停止。请重新生成二维码，并扫描最新二维码；如持续出现，请检查网络和系统时间。', 'This WeChat QR session expired repeatedly and was stopped. Generate a new QR code and scan the latest one. If it happens again, check the network and system time.'],
    ['二维码多次失效，连接流程已停止。请稍后再试。', 'The QR code expired repeatedly and this login session was stopped. Please try again later.'],
    ['多次输入错误，连接流程已停止。请稍后再试。', 'The verification code was entered incorrectly too many times, so this login session was stopped. Please try again later.'],
    ['登录流程异常，请重试。', 'The login flow encountered an error. Please try again.'],
    ['登录未完成，请重新扫码。', 'The login was not completed. Please scan the QR code again.'],
    ['微信登录失败：登录已完成但未读取到微信账号，请重试。', 'WeChat login completed, but no WeChat account was found. Please try again.'],
    ['微信登录失败：', 'WeChat login failed: '],
    ['微信登录失败：OpenClaw 网关重启失败', 'WeChat login failed: OpenClaw gateway restart failed'],
    ['微信登录失败：exit status 1', 'WeChat login failed: the login process exited before authorization completed. Check the network/DNS connection and try again.'],
    ['微信登录失败', 'WeChat login failed'],
    ['微信通道已停用，本次绑定收尾已取消', 'The WeChat channel was disabled, so this binding finalization was cancelled.'],
    ['微信通道已停用或绑定会话已取消', 'The WeChat channel was disabled or the binding session was cancelled.'],
    ['微信授权和配置已保存，但账号在等待时限内未连接就绪，请检查 Gateway 和通道日志后重试', 'WeChat authorization and configuration were saved, but the account did not become ready within the wait limit. Check the Gateway and channel logs, then retry.'],
    ['微信授权和配置已保存，但账号连接未就绪，请检查 Gateway 和通道日志后重试:', 'WeChat authorization and configuration were saved, but the account connection is not ready. Check the Gateway and channel logs, then retry:'],
    ['微信账号已连接，正在同步 OpenClaw Agent 路由', 'The WeChat account is connected. Synchronizing the OpenClaw Agent routing.'],
    ['微信登录会话不存在或已失效', 'The WeChat login session does not exist or has expired.'],
    ['微信绑定会话已取消', 'The WeChat binding session was cancelled.'],
    ['微信通道已停用，本次绑定会话已取消', 'The WeChat channel was disabled, so this binding session was cancelled.'],
    ['飞书已绑定，OpenClaw 配置和网关已更新', 'Feishu is bound and the OpenClaw configuration and gateway were updated'],
    ['飞书已绑定，OpenClaw 账号连接已就绪', 'Feishu is bound and the OpenClaw account connection is ready'],
    ['当前仅支持飞书扫码绑定', 'Only Feishu QR-code binding is supported.'],
    ['WhatsApp 已绑定，OpenClaw 账号连接已就绪', 'WhatsApp is bound and the OpenClaw account connection is ready'],
    ['WhatsApp 二维码服务不可用，请检查 OpenClaw WhatsApp 插件和安装包', 'The WhatsApp QR service is unavailable. Check the OpenClaw WhatsApp plugin and package.'],
    ['WhatsApp 二维码服务未返回具体错误', 'The WhatsApp QR service returned no error details'],
    ['WhatsApp 二维码生成失败：', 'Failed to generate the WhatsApp QR code: '],
    ['通道账号连接已就绪。', 'The channel account connection is ready.'],
    ['通道账号连接已就绪', 'The channel account connection is ready.'],
    ['飞书二维码会话不存在或已失效', 'The Feishu QR session does not exist or has expired'],
    ['飞书二维码生成失败', 'Failed to generate the Feishu QR code'],
    ['飞书扫码环境检查失败', 'Feishu QR environment check failed'],
    ['飞书未返回 device_code 或二维码地址', 'Feishu did not return a device code or QR URL'],
    ['飞书返回无效 JSON', 'Feishu returned invalid JSON'],
    ['当前飞书环境不支持 client_secret 扫码注册', 'The current Feishu environment does not support client_secret QR-code registration.'],
    ['二维码已过期，请重新生成', 'The QR code expired. Generate a new one.'],
    ['用户拒绝了飞书授权', 'The user denied Feishu authorization'],
    ['暂时无法连接飞书授权服务，将自动重试', 'Unable to reach the Feishu authorization service. Retrying automatically'],
    ['已识别为 Lark，正在切换授权区域', 'Lark was detected. Switching authorization region'],
    ['授权服务要求降低轮询频率，正在继续等待', 'The authorization service requested a slower polling interval. Waiting'],
    ['飞书授权失败', 'Feishu authorization failed'],
    ['飞书认证失败，请检查应用凭据后重新绑定', 'Feishu authentication failed. Check the app credentials and bind again.'],
    ['飞书授权已确认，正在等待 OpenClaw 网关就绪后继续', 'Feishu authorization is confirmed. Waiting for the OpenClaw Gateway before continuing automatically'],
    ['授权和配置已保存，正在确认飞书连接…', 'Authorization and settings saved. Checking the Feishu connection…'],
    ['授权和配置已保存，但尚未确认飞书连接。请稍后刷新通道状态。', 'Authorization and settings saved, but the Feishu connection is not yet confirmed. Refresh the channel status shortly.'],
    ['授权成功，但写入 OpenClaw 配置或启动通道账号失败:', 'Authorization succeeded, but writing the OpenClaw configuration or starting the channel account failed:'],
    ['飞书授权和配置已保存，但账号在等待时限内未连接就绪，请检查 Gateway 和通道日志后重试', 'Feishu authorization and configuration were saved, but the account did not become ready within the wait limit. Check the Gateway and channel logs, then retry.'],
    ['通道账号就绪校验缺少通道或账号标识', 'The channel-account readiness check is missing a channel or account identifier.'],
    ['网关已启动，但通道账号尚未就绪（最后状态：', 'The Gateway started, but the channel account is not ready yet (last status: '],
    ['网关已启动，但通道账号尚未就绪:', 'The Gateway started, but the channel account is not ready yet:'],
    ['微信通道插件未在已就绪的 Gateway 中加载（连续确认 3 次）:', 'The WeChat channel plugin was not loaded in the ready Gateway after 3 consecutive checks:'],
    ['飞书请求失败', 'Feishu request failed'],
    ['无法连接 WhatsApp 服务，请确认系统代理或 VPN 已开启，并确保 A100/OpenClaw 进程可访问 web.whatsapp.com 和 mmg.whatsapp.net。技术信息：', 'Cannot reach WhatsApp. Make sure the system proxy or VPN is enabled and available to the A100/OpenClaw processes. Technical details: '],
    ['请使用飞书移动端扫描并确认授权。', 'Use the Feishu mobile app to scan and confirm authorization.'],
    ['请使用飞书移动端扫描', 'Use the Feishu mobile app to scan'],
    ['请使用 Lark 扫码确认。', 'Use the Lark app to scan and confirm.'],
    ['请重新生成二维码。', 'Please generate a new QR code.'],
    ['通道绑定成功', 'Channel bound successfully'],
    ['已写入 OpenClaw 并完成网关重启。', 'was written to OpenClaw and the gateway was restarted.'],
    ['通道绑定未完成', 'Channel binding incomplete'],
    ['通道绑定失败', 'Channel binding failed'],
    ['企业微信 Bot 已被另一实例连接，当前连接已被服务端断开。请停止其它设备、旧部署或测试环境中使用同一 Bot ID 的企业微信通道；仅保留一个实例后，再重启当前 OpenClaw Gateway。', 'This WeCom Bot is connected by another instance, so the server closed the current connection. Stop any other device, previous deployment, or test environment using the same Bot ID. Keep only one instance, then restart the current OpenClaw Gateway.'],
    ['企业微信认证失败：Bot ID 或 Secret 无效，请从企业微信管理后台重新复制后重试', 'WeCom authentication failed: the Bot ID or Secret is invalid. Copy both again from the WeCom Admin Console and retry.'],
    ['企业微信配置已保存，连接尚未确认；请稍后查看通道状态，无需重复保存。', 'WeCom configuration was saved, but the connection is not confirmed yet. Check the channel status shortly; do not save it again.'],
    ['读取企业微信原配置失败:', 'Failed to read the existing WeCom configuration:'],
    ['刷新企业微信插件注册表失败:', 'Failed to refresh the WeCom plugin registry:'],
    ['恢复保存前企业微信配置失败:', 'Failed to restore the previous WeCom configuration:'],
    ['已恢复保存前配置，但 Gateway 恢复失败:', 'The previous configuration was restored, but the Gateway failed to recover:'],
    ['无法连接 Telegram 服务，请检查设备网络、代理或 VPN；A100 已启用 IPv4 优先并会自动重试。', 'Telegram API is unreachable. Check the device network, proxy, or VPN. A100 enabled IPv4-first routing and will retry automatically.'],
    ['Telegram Bot Token 无效，请从 BotFather 重新复制 Token 后更新。', 'The Telegram Bot Token is invalid. Copy it again from BotFather and update it.'],
    ['Telegram Bot 正被其他实例占用，请停止其他运行中的 Bot 实例后重新连接。', 'The Telegram bot is already used by another instance. Stop the other instance and reconnect.'],
    ['Telegram 通道正在恢复，暂时无法接收消息；请点击“重新连接”，不要重复保存 Token。', 'The Telegram channel is recovering and cannot receive messages yet. Click “Reconnect”; do not save the token again.'],
    ['Telegram API 请求失败或超时，请检查网络、代理或 VPN 后点击“重新连接”。', 'The Telegram API request failed or timed out. Check the network, proxy, or VPN, then click “Reconnect”.'],
    ['配置已保存，但 Telegram 尚未确认连接。请检查网络或代理后稍后重试。', 'The configuration is saved, but Telegram has not confirmed the connection. Check the network or proxy and retry later.'],
  ];
  let translated = value;
  for (const [zh, en] of mappings) translated = translated.split(zh).join(en);
  return localizeEnglishValue(translated);
}

function formatLocalizedDateTime(value) {
  if (!value) return '';
  let date = new Date(value);
  if (Number.isNaN(date.getTime())) date = new Date(String(value).replace(' ', 'T'));
  if (Number.isNaN(date.getTime())) return String(value);
  const locale = displayLocale();
  return date.toLocaleString(locale, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatLocalizedTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  const locale = displayLocale();
  return date.toLocaleTimeString(locale, {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function applyModelTestResultToState(result) {
  const modelKey = result?.model;
  if (!modelKey || !state.openClawModels) return;
  const status = result.ok || result.generationOK ? 'passed' : 'failed';
  const message = result.message || (result.ok ? text('真实模型调用验证通过', 'Real model call passed') : text('模型验证未通过', 'Model validation failed'));
  const testedAt = result.testedAt || new Date().toISOString();
  for (const listName of ['models','catalogModels','configuredModels']) {
    const list = state.openClawModels[listName];
    if (!Array.isArray(list)) continue;
    list.forEach(model=>{
      if (model.key === modelKey) {
        model.lastTestStatus = status;
        model.lastTestMessage = message;
        model.lastTestAt = testedAt;
      }
    });
  }
  state.modelConfigured = isCurrentDefaultModelUsable();
}

function modelModalBusy() {
  const oauthState = String(state.openAIOAuth?.state || '').toLowerCase();
  return Boolean(state.modelModalOperation) || Boolean(state.modelTestLoading) || oauthState === 'starting' || oauthState === 'waiting';
}

// Keep an unsaved credential only for the lifetime of this model dialog.
// Modal refreshes rebuild the password input while a test is running.
function clearModelDraftAPIKey() {
  state.modelDraftAPIKey = '';
  state.modelDraftAPIKeyProvider = '';
  state.modelDraftEndpointMode = '';
  state.modelDraftEndpointProvider = '';
}

function preserveModelDraftAPIKey() {
  const input = document.getElementById('modelAPIKey');
  if (!input) return;
  state.modelDraftAPIKey = input.value;
  state.modelDraftAPIKeyProvider = document.getElementById('modelProviderSelect')?.value || state.modelProviderSelection || '';
  const endpoint = document.getElementById('modelEndpointMode');
  if (endpoint) {
    state.modelDraftEndpointMode = endpoint.value;
    state.modelDraftEndpointProvider = state.modelDraftAPIKeyProvider;
  }
}

function restoreModelDraftAPIKey() {
  const input = document.getElementById('modelAPIKey');
  const provider = document.getElementById('modelProviderSelect')?.value || state.modelProviderSelection || '';
  if (!input || !state.modelDraftAPIKey || state.modelDraftAPIKeyProvider !== provider) return;
  input.value = state.modelDraftAPIKey;
}

function beginModelModalOperation(operation) {
  if (modelModalBusy()) return false;
  // Clear the previous attempt before rebuilding the dialog for this request.
  state.modelTestResult = null;
  state.modelModalOperation = operation;
  const token = ++state.modelModalOperationToken;
  refreshModelConfigurationModal();
  return token;
}

function endModelModalOperation(token) {
  if (token && token !== state.modelModalOperationToken) return;
  state.modelModalOperation = '';
  refreshModelConfigurationModal();
}

function openAIOAuthIsPending(session = state.openAIOAuth) {
  return ['starting','waiting'].includes(String(session?.state || '').toLowerCase());
}

function stopOpenAIOAuthPoll() {
  if (state.openAIOAuthPollTimer) clearTimeout(state.openAIOAuthPollTimer);
  state.openAIOAuthPollTimer = null;
}

function scheduleOpenAIOAuthPoll() {
  stopOpenAIOAuthPoll();
  if (!openAIOAuthIsPending()) return;
  state.openAIOAuthPollTimer = setTimeout(() => void refreshOpenAIOAuthStatus(), 2000);
}

async function refreshOpenAIOAuthStatus() {
  try {
    state.openAIOAuth = await apiFetch('/api/v1/openclaw/openai/oauth');
    if (!openAIOAuthIsPending()) {
      stopOpenAIOAuthPoll();
      if (String(state.openAIOAuth?.state || '') === 'succeeded') {
        await Promise.all([loadOpenClawModels(true), loadOpenClawProviders(true)]);
      }
    }
    if (!document.getElementById('modalBackdrop')?.hidden && document.getElementById('modelVersionSelect')) refreshModelConfigurationModal();
  } catch {
    // A failed status refresh must not cancel a login already owned by
    // OpenClaw. The next short poll will reconcile it.
  } finally {
    scheduleOpenAIOAuthPoll();
  }
}

async function startOpenAIOAuth() {
  if (state.openAIOAuthStartInFlight || modelModalBusy() || (document.getElementById('modelProviderSelect')?.value || state.modelProviderSelection) !== 'openai') return;
  state.openAIOAuthStartInFlight = true;
  // Lock synchronously. A second click before the POST response previously
  // created a second OAuth session.
  state.openAIOAuth = {state:'starting'};
  refreshModelConfigurationModal();
  try {
    state.openAIOAuth = await apiFetch('/api/v1/openclaw/openai/oauth/start', {method:'POST', body:'{}'});
    refreshModelConfigurationModal();
    scheduleOpenAIOAuthPoll();
  } catch (error) {
    state.openAIOAuth = {state:'idle'};
    toast(text('无法开始 ChatGPT/Codex 登录', 'Cannot start ChatGPT/Codex sign-in'), error.message, 'warning');
  } finally {
    state.openAIOAuthStartInFlight = false;
  }
}

async function cancelOpenAIOAuth() {
  try {
    state.openAIOAuth = await apiFetch('/api/v1/openclaw/openai/oauth/cancel', {method:'POST', body:'{}'});
    stopOpenAIOAuthPoll();
    refreshModelConfigurationModal();
  } catch (error) {
    toast(text('无法取消登录', 'Cannot cancel sign-in'), error.message, 'warning');
  }
}

async function copyOpenAIOAuth(value, label) {
  if (!value) return;
  try {
    await navigator.clipboard.writeText(value);
    toast(text('已复制', 'Copied'), label, 'success');
  } catch {
    toast(text('复制失败', 'Copy failed'), value, 'warning');
  }
}

function renderOpenAIOAuthPanel(selectedProvider) {
  if (selectedProvider !== 'openai') return '';
  const session = state.openAIOAuth || {};
  const phase = String(session.state || 'idle').toLowerCase();
  if (phase === 'waiting') {
    const expires = session.expiresAt ? new Date(session.expiresAt).toLocaleTimeString(displayLocale()) : '';
    const instruction = text('OpenAI 登录页面已自动打开。请按页面提示登录，并输入下方设备码；跳转至“选择账号”属于正常流程。授权完成后，本页面会自动确认，无需手动返回或刷新。', 'The OpenAI sign-in page opened automatically. Follow the page to sign in and enter the device code below; redirecting to account selection is expected. This page confirms completion automatically; no manual return or refresh is needed.');
    return `<div class="model-auth-hint full model-oauth-panel"><span>${icon('loader-circle')}</span><div><strong>${text('正在等待 ChatGPT/Codex 授权', 'Waiting for ChatGPT/Codex authorization')}</strong><p>${instruction}</p><code>${escapeHTML(session.userCode || '')}</code><small>${expires ? text(`设备码将于 ${expires} 过期。`, `The device code expires at ${expires}.`) : ''}</small><div class="model-oauth-actions"><a class="button small" href="${escapeAttr(session.verificationUrl || 'https://auth.openai.com/codex/device')}" target="_blank" rel="noopener noreferrer">${icon('external-link')}${text('未自动打开？打开登录页面','Did not open? Open sign-in page')}</a><button class="button small" data-action="copy-openai-oauth" data-value="${escapeAttr(session.userCode || '')}" data-label="${escapeAttr(text('设备码','Device code'))}">${icon('copy')}${text('复制设备码','Copy code')}</button><button class="button small" data-action="cancel-openai-oauth">${text('取消登录','Cancel sign-in')}</button></div></div></div>`;
  }
  if (phase === 'starting') return `<div class="model-auth-hint full model-oauth-panel"><span>${icon('loader-circle')}</span><span>${text('正在创建 ChatGPT/Codex 设备码登录…', 'Starting ChatGPT/Codex device-code sign-in…')}</span></div>`;
  if (phase === 'succeeded') return `<div class="model-auth-hint full model-oauth-panel success"><span>${icon('badge-check')}</span><span>${text('ChatGPT/Codex OAuth 已连接。请选择模型后测试或保存；不会自动更改默认模型。', 'ChatGPT/Codex OAuth is connected. Select a model to test or save; the default model is unchanged.')}</span></div>`;
  const message = phase === 'failed' || phase === 'expired' || phase === 'cancelled' ? escapeHTML(localizedOpenAIOAuthMessage(session.message) || text('上一次登录未完成，可重新开始。', 'The previous sign-in did not finish. You can start again.')) : text('可使用 ChatGPT/Codex 订阅登录；OAuth Token 只由 OpenClaw 保存在本机。', 'Use a ChatGPT/Codex subscription to sign in; the OAuth token stays only in OpenClaw’s local credential store.');
  return `<div class="model-auth-hint full model-oauth-panel ${phase === 'failed' || phase === 'expired' ? 'warning' : ''}"><span>${icon('key-round')}</span><div><span>${message}</span><div class="model-oauth-actions"><button class="button small" data-action="start-openai-oauth">${icon('log-in')}${text('使用 ChatGPT/Codex 登录', 'Sign in with ChatGPT/Codex')}</button></div></div></div>`;
}

function renderModelConfigurationForm() {
  const editing = state.modelDraftMode === 'edit';
  const selectedKey = draftModelKey();
  const providers = modelFormProviders();
  const preferredProvider = state.modelProviderSelection || modelProvider(selectedKey);
  const selectedProvider = providers.includes(preferredProvider) ? preferredProvider : (providers[0] || '');
  state.modelProviderSelection = selectedProvider;
  const providerStatus = providerStatusesByKey().get(selectedProvider) || {};
  const providerModels = modelsForProvider(selectedProvider, editing);
  const modelValue = selectedKey && providerModels.some(model=>model.key===selectedKey) ? selectedKey : '';
  if (!modelValue && state.modelDraftKey) state.modelDraftKey = '';
  const endpointMode = state.modelDraftEndpointProvider === selectedProvider && state.modelDraftEndpointMode
    ? state.modelDraftEndpointMode : (!editing && selectedProvider === 'minimax' ? 'auto' : modelEndpointModeFor(selectedProvider));
  const externalAuth = modelProviderUsesExternalAuth(selectedProvider);
  const operation = state.modelModalOperation || (state.modelTestLoading ? 'testing' : '');
  const test = operation ? null : state.modelTestResult;
  const testText = operation === 'saving'
    ? text('正在保存模型配置…', 'Saving model configuration…')
    : operation === 'validating'
    ? text('正在验证并保存模型配置。', 'Validating and saving model configuration.')
    : operation === 'testing'
    ? text('正在发起真实模型测试。', 'Running a real model test.')
    : test ? `${test.ok?text('正常','OK'):text('异常','Failed')}：${escapeHTML(localizedModelTestMessage(test.message)||text('验证完成','Validation complete'))} · ${Number(test.durationMs||0).toLocaleString(displayLocale())} ms`
    : text('测试会发起真实调用；仅测试通过的模型可设为默认。', 'Test makes a real call; only a passing model can be set as default.');
  const providerOptions = providers.map(provider => {
    const status = providerStatusesByKey().get(provider) || {};
    // A credential alone is not an A100 model configuration. Do not surface
    // orphaned OpenClaw profiles left after a model was deleted.
    const suffix = status.configured && providerHasConfiguredModel(provider) ? text(' · 已有凭据', ' · credential saved') : '';
    return `<option value="${escapeAttr(provider)}" ${provider===selectedProvider?'selected':''}>${escapeHTML(providerDisplayName(provider))}${suffix}</option>`;
  }).join('');
  const modelOptions = providerModels.map(model => `<option data-user-value value="${escapeAttr(model.key)}" ${model.key===modelValue?'selected':''}>${escapeHTML(model.name || model.key)} · ${escapeHTML(model.key)}</option>`).join('');
  const credentialHint = modelValue === 'openai/gpt-6.1-terra'
    ? text('建议先使用 OpenAI API Key 测试。ChatGPT/Codex OAuth 是否可用取决于当前账号的模型权限，请测试通过后再设为默认。', 'Test with an OpenAI API key first. ChatGPT/Codex OAuth availability depends on your account’s model access. Test successfully before setting this model as default.')
    : externalAuth
    ? modelExternalAuthHint()
    : selectedProvider === 'google'
    ? text('使用 Google AI Studio / Gemini API Key；已有凭据可留空复用。', 'Use a Google AI Studio / Gemini API key; leave blank to reuse a saved credential.')
    : selectedProvider === 'qwen-oauth'
    ? text('使用 portal.qwen.ai 的 Portal Token，不是百炼 API Key。已有凭据可留空复用。', 'Use the Portal Token from portal.qwen.ai, not a DashScope API key. Leave blank to reuse a saved credential.')
    : selectedProvider !== 'openai' && providerStatus.apiKeyConfigured && providerHasConfiguredModel(selectedProvider)
    ? text('该提供商已有 OpenClaw 凭据。留空则继续使用已保存凭据；输入新值会覆盖当前提供商的默认凭据。', 'This provider already has an OpenClaw credential. Leave blank to reuse it; enter a new value to replace the provider default credential.')
    : selectedProvider === 'openai' && providerStatus.credentialTypes?.oauth > 0
      ? text('检测到 ChatGPT/Codex OAuth 凭据。留空按 OpenClaw 的认证顺序测试所选模型；输入 API Key 则仅测试该 Key。可使用下方按钮重新登录。', 'ChatGPT/Codex OAuth credentials detected. Leave blank to test the selected model using OpenClaw’s authentication order, or enter an API key to test that key. Use the button below to sign in again.')
      : selectedProvider === 'openai' && providerStatus.apiKeyConfigured && providerHasConfiguredModel(selectedProvider)
        ? text('已保存 OpenAI API Key。留空可复用，或输入新 Key 进行测试；也可点击下方按钮使用 ChatGPT/Codex 登录。', 'An OpenAI API key is saved. Leave blank to reuse it or enter a new key to test. You can also sign in with ChatGPT/Codex below.')
      : selectedProvider === 'openai'
        ? text('支持 OpenAI API Key 和 ChatGPT/Codex OAuth。可直接填写 API Key，或点击下方“使用 ChatGPT/Codex 登录”。', 'OpenAI API keys and ChatGPT/Codex OAuth are supported. Enter an API key or click “Sign in with ChatGPT/Codex” below.')
        : text('请输入该提供商的 API Key 或 Token。保存和测试均不会回显明文。', 'Enter the provider API key or token. Saved credentials are never returned in plaintext.');
  const openAIAuthHint = renderOpenAIOAuthPanel(selectedProvider);
  return `<div class="form-grid model-modal-form">
    <div class="form-field"><label for="modelProviderSelect">${text('提供商', 'Provider')} <span class="required">*</span></label><select class="select" id="modelProviderSelect" ${selectedProvider==='google' && operation?'disabled':''}>${providerOptions || `<option value="">${text('暂无提供商', 'No provider')}</option>`}</select><small>${text('OpenClaw 原生提供商。', 'Native OpenClaw provider.')}</small></div>
    <div class="form-field"><label for="modelVersionSelect">${text('模型', 'Model')} <span class="required">*</span></label><select class="select" id="modelVersionSelect" ${selectedProvider && !(selectedProvider==='google' && operation)?'':'disabled'}><option value="">${text('请选择模型', 'Select a model')}</option>${modelOptions}</select><small>${text('模型 ID 会同步到 OpenClaw 模型列表和可用模型白名单。', 'The model ID is synchronized with the OpenClaw model catalog and allowlist.')}</small></div>
    <div class="form-field full"><label${selectedProvider==='minimax'?' for="modelEndpointMode"':''}>${text('API 服务入口', 'API endpoint')}</label>${selectedProvider==='minimax'?`<select class="select" id="modelEndpointMode" ${operation?'disabled':''}><option value="auto" ${endpointMode==='auto'?'selected':''}>${text('自动检测（推荐）', 'Auto-detect (recommended)')}</option><option value="domestic" ${endpointMode==='domestic'?'selected':''}>${text('中国站', 'China site')}</option><option value="international" ${endpointMode==='international'?'selected':''}>${text('国际站', 'International site')}</option></select><small>${text('按 Key 所属平台选择，与设备所在地无关。', 'Choose by the platform that issued the key, not the device location.')}${test?.ok&&['domestic','international'].includes(test.endpointMode)?` ${text('已验证：','Verified: ')}${test.endpointMode==='domestic'?text('中国站','China site'):text('国际站','International site')}`:''}</small>`:`<span>${text('官方 API 入口', 'Official API endpoint')}</span>`}</div>
    <div class="form-field full"><label for="modelAPIKey">${text('API 密钥 / 令牌', 'API Key / Token')}</label><div class="credential-field"><input class="input" id="modelAPIKey" type="password" autocomplete="new-password" ${externalAuth || (selectedProvider==='google' && operation)?'disabled':''} placeholder="${editing?text('留空则使用已保存 Token', 'Leave blank to reuse the saved token'):text('请输入 API Key 或 Token', 'Enter API key or token')}"><button class="icon-button" type="button" data-action="toggle-api-key-input" title="${text('当前已隐藏，点击显示原文', 'Hidden. Show plaintext')}" aria-label="${text('当前已隐藏，点击显示原文', 'Hidden. Show plaintext')}">${icon('eye-off')}</button></div><small>${credentialHint}</small></div>
    ${openAIAuthHint}
    <div class="model-test-summary full ${test?.ok?'success':test?'warning':''}">${icon(operation?'loader-circle':test?.ok?'badge-check':test?'triangle-alert':'info')}<span>${testText}</span><small class="model-modal-hint">${selectedProvider==='minimax'&&endpointMode==='auto'?text('保存时先检测入口；验证并保存会在成功后关闭。','Save detects the endpoint first; Validate & Save closes after success.'):text('测试：真实调用，不保存。保存：仅保存。验证并保存：测试通过后保存并关闭。', 'Test: real call, no save. Save: save only. Validate & Save: save and close after a passing test.')}</small></div>
  </div>`;
}

function openModelConfigurationForm(mode='create', model='') {
  clearModelDraftAPIKey();
  state.modelDraftMode = mode === 'edit' ? 'edit' : 'create';
  state.modelDraftOriginalKey = state.modelDraftMode === 'edit' ? model : '';
  state.modelDraftKey = state.modelDraftMode === 'edit' ? model : '';
  const providers = modelFormProviders();
  const preferredProvider = state.modelDraftMode === 'edit' ? modelProvider(model) : state.modelProviderSelection;
  state.modelProviderSelection = providers.includes(preferredProvider) ? preferredProvider : (providers[0] || '');
  const selected = state.modelDraftMode === 'edit' ? (findModelByKey(state.modelDraftKey) || null) : null;
  state.modelDraftFamilyKey = selected ? modelSeriesKey(selected) : '';
  state.modelTestResult = null;
  state.modelModalOperation = '';
  state.modelModalOperationToken += 1;
  const title = state.modelDraftMode === 'edit' ? text('编辑 OpenClaw 模型', 'Edit LLM Model') : text('添加 OpenClaw 模型', 'Add LLM Model');
  openModal({
    title,
    eyebrow:text('OPENCLAW 6.8 / 模型','OPENCLAW 6.8 / MODELS'),
    wide:true,
    dismissOnBackdrop:false,
    body:renderModelConfigurationForm(),
    footer:`<button class="button" data-action="close-modal">${text('取消','Cancel')}</button><button class="button primary" data-action="validate-model-config" ${modelModalBusy() || modelProviderUsesExternalAuth(state.modelProviderSelection)?'disabled':''}>${icon(state.modelModalOperation==='validating'?'loader-circle':'shield-check')}${state.modelModalOperation==='validating'?text('验证中','Validating'):text('验证并保存','Validate & Save')}</button><button class="button" data-action="test-model-config" ${modelModalBusy() || modelProviderUsesExternalAuth(state.modelProviderSelection)?'disabled':''}>${icon(state.modelModalOperation==='testing'?'loader-circle':'play')}${state.modelModalOperation==='testing'?text('测试中','Testing'):text('测试','Test')}</button><button class="button" data-action="save-model-config" ${modelModalBusy() || modelProviderUsesExternalAuth(state.modelProviderSelection)?'disabled':''}>${icon(state.modelModalOperation==='saving'?'loader-circle':'save')}${state.modelModalOperation==='saving'?text('保存中','Saving'):text('保存','Save')}</button>`
  });
}

async function openModelConfigurationFormWithProviders(mode='create', model='') {
  await Promise.allSettled([loadOpenClawProviders(true), loadOpenClawModels(true)]);
  await refreshOpenAIOAuthStatus();
  openModelConfigurationForm(mode, model);
}

function refreshModelConfigurationModal() {
  if (document.getElementById('modalBackdrop')?.hidden) return;
  const body = document.getElementById('modalBody');
  const footer = document.getElementById('modalFooter');
  if (!body || !footer || !document.getElementById('modelVersionSelect')) return;
  preserveModelDraftAPIKey();
  body.innerHTML = renderModelConfigurationForm();
  restoreModelDraftAPIKey();
  footer.innerHTML = `<button class="button" data-action="close-modal">${text('取消','Cancel')}</button><button class="button primary" data-action="validate-model-config" ${modelModalBusy() || modelProviderUsesExternalAuth(state.modelProviderSelection)?'disabled':''}>${icon(state.modelModalOperation==='validating'?'loader-circle':'shield-check')}${state.modelModalOperation==='validating'?text('验证中','Validating'):text('验证并保存','Validate & Save')}</button><button class="button" data-action="test-model-config" ${modelModalBusy() || modelProviderUsesExternalAuth(state.modelProviderSelection)?'disabled':''}>${icon(state.modelModalOperation==='testing'?'loader-circle':'play')}${state.modelModalOperation==='testing'?text('测试中','Testing'):text('测试','Test')}</button><button class="button" data-action="save-model-config" ${modelModalBusy() || modelProviderUsesExternalAuth(state.modelProviderSelection)?'disabled':''}>${icon(state.modelModalOperation==='saving'?'loader-circle':'save')}${state.modelModalOperation==='saving'?text('保存中','Saving'):text('保存','Save')}</button>`;
  applyIcons();
}
function updateModelSelection() {
  const previousModel = state.modelDraftKey;
  const modelSelect = document.getElementById('modelVersionSelect');
  if (modelSelect) state.modelDraftKey = modelSelect.value;
  const selected = findModelByKey(state.modelDraftKey);
  if (selected) state.modelDraftFamilyKey = modelSeriesKey(selected);
  const endpoint = document.getElementById('modelEndpointMode');
  if (endpoint) endpoint.value = modelEndpointModeFor(modelProvider(state.modelDraftKey));
  state.modelTestResult=null;
  if (previousModel === 'openai/gpt-6.1-terra' || state.modelDraftKey === 'openai/gpt-6.1-terra') refreshModelConfigurationModal();
}

function updateModelFamilySelection() {
  const provider = document.getElementById('modelProviderSelect')?.value || '';
  if (provider !== state.modelProviderSelection) clearModelDraftAPIKey();
  state.modelProviderSelection = provider;
  state.modelDraftKey = '';
  state.modelTestResult = null;
  refreshModelConfigurationModal();
}

function blockModelOperation() {
  const operationState = state.openClawOperationState;
  const operation = operationState?.operation;
  const gatewayState = String(operationState?.gateway?.state || '').toLowerCase();
  const modelSyncing = String(state.openClawModels?.gatewaySyncState || '').toLowerCase() === 'syncing';
  if (operation) {
    toast(text('OpenClaw 正在处理操作', 'OpenClaw operation in progress'), operation.kind === 'gateway-restart'
      ? text('OpenClaw 正在重启，请等待网关恢复后再操作模型。', 'OpenClaw is restarting. Wait for the gateway to recover before using models.')
      : text('已有 OpenClaw 操作正在处理，请等待完成后再操作模型。', 'Another OpenClaw operation is in progress. Wait for it to finish before using models.'), 'warning');
    return true;
  }
  if (gatewayState && gatewayState !== 'ready') {
    toast(gatewayState === 'failed' ? text('OpenClaw 启动失败', 'OpenClaw failed to start') : text('OpenClaw 正在启动', 'OpenClaw is starting'), text('请等待 Gateway 就绪后再操作模型。', 'Wait for the Gateway to become ready before using models.'), 'warning');
    return true;
  }
  if (modelSyncing) {
    toast(text('OpenClaw 正在同步模型', 'OpenClaw is syncing models'), text('模型配置尚未应用完成，请等待同步结束后再操作。', 'The model configuration is still being applied. Wait for synchronization to finish before continuing.'), 'warning');
    return true;
  }
  return false;
}

async function selectDefaultModel(model) {
	if (blockModelOperation()) return;
  try {
    const entry = configuredModelEntry(model);
    if (!entry || entry.lastTestStatus !== 'passed') {
      toast(text('默认模型未更新', 'Default model not updated'), text('默认模型必须先通过真实连通性测试。', 'Default model must pass a real connectivity test first.'), 'warning');
      return;
    }
    if (!window.confirm(text(`确认将 ${entry.name || model} 设为默认模型？\n默认模型会被未单独选择模型的智能体、概览功能和定时任务使用，请确认它已经真实测试通过。`, `Set ${entry.name || model} as the default model?\nIt will be used by agents, overview widgets and scheduled jobs that do not choose a specific model.`))) return;
    const selectedModels = new Set(configuredModelKeys());
    if (!selectedModels.has(model)) selectedModels.add(model);
    await apiFetch('/api/v1/settings/model', { method: 'PATCH', body: JSON.stringify({ model: '', defaultModel: model, selectedModels:[...selectedModels], apiKey: '' }) });
    await loadOpenClawModels(true);
    toast(text('默认模型已更新', 'Default model updated'), model, 'success');
  } catch (error) {
    toast(text('默认模型设置失败', 'Default model update failed'), error.message, 'warning');
  }
}

function suggestedChannelAccount(channel, info) {
  const configured = new Set((Array.isArray(info?.accounts) ? info.accounts : []).map(value => String(value).trim()).filter(Boolean));
  if (!['feishu', 'telegram', 'whatsapp'].includes(channel) || !configured.size) return 'default';
  let index = configured.size + 1;
  let account = `${channel}-${index}`;
  while (configured.has(account)) account = `${channel}-${++index}`;
  return account;
}

function openChannelBinding(channel, options = {}) {
  if (blockChannelOperation(channel)) return;
  const info = (state.openClawChannels||[]).find(item=>item.id===channel);
  const installed = info ? (Boolean(info.installed) || String(info.origin || '') === 'bundled') : true;
  const mode = info?.bindingMode || (channel === 'feishu' ? 'qr' : 'config');
  const isWeixin = channel === 'openclaw-weixin';
  const isWhatsApp = channel === 'whatsapp';
  const isTelegram = channel === 'telegram';
  // WeChat's OpenClaw login is an interactive QR flow.  Some catalog
  // responses label it as "login", but the UI must render the QR panel and
  // start polling the async session just like Feishu.
  const isQR = isWeixin || isWhatsApp || (mode === 'qr' && channel === 'feishu');
  const isLogin = mode === 'login' && !isWeixin && !isWhatsApp;
  const alreadyBound = isWhatsApp ? Number(info?.accountCount || 0) > 0 : Number(info?.accountCount || 0) > 0 || Boolean(info?.configured);
  const configuredAccounts = [...new Set((Array.isArray(info?.accounts) ? info.accounts : []).map(value => String(value).trim()).filter(Boolean))];
  const suggestedAccount = suggestedChannelAccount(channel, info);
  const account = isTelegram && configuredAccounts.length ? configuredAccounts[0] : suggestedAccount;
  const structured = channel === 'a2a' || channel === 'reef';
  const credentialFields = channel === 'a2a'
    ? `<div class="form-field full"><label for="channelAdvertisedUrl">${text('公开地址', 'Advertised URL')}</label><input class="input" id="channelAdvertisedUrl" type="url" placeholder="https://your-gateway.example/a2a"><small>${text('公开在 A2A agent card 中的网关地址','Public gateway URL included in the A2A agent card')}</small></div><div class="form-field"><label for="channelPeer">${text('对端标识', 'Peer ID')}</label><input class="input" id="channelPeer" placeholder="partner-agent"></div><div class="form-field"><label for="channelPeerToken">${text('入站 Bearer 令牌', 'Inbound Bearer Token')}</label><input class="input" id="channelPeerToken" type="password" autocomplete="off"></div><div class="form-field"><label for="channelPeerUrl">${text('对端地址', 'Peer URL')}</label><input class="input" id="channelPeerUrl" type="url" placeholder="https://peer.example/a2a"></div><div class="form-field"><label for="channelPeerOutboundToken">${text('出站 Bearer 令牌', 'Outbound Bearer Token')}</label><input class="input" id="channelPeerOutboundToken" type="password" autocomplete="off"><small>${text('可选；用于调用该 peer','Optional; used for outbound peer calls')}</small></div>`
    : channel === 'reef'
      ? `<div class="form-field"><label for="channelRelayUrl">${text('中继地址', 'Relay URL')}</label><input class="input" id="channelRelayUrl" value="https://reefwire.ai" type="url"></div><div class="form-field"><label for="channelHandle">${text('用户标识', 'Handle')}</label><input class="input" id="channelHandle" placeholder="myclaw"></div><div class="form-field"><label for="channelEmail">${text('邮箱', 'Email')}</label><input class="input" id="channelEmail" type="email"></div><div class="form-field"><label for="channelRequestPolicy">${text('好友申请策略', 'Friend request policy')}</label><select class="select" id="channelRequestPolicy"><option value="code-only">${text('仅凭邀请码','code-only')}</option><option value="friends-of-friends">${text('好友的好友','friends-of-friends')}</option><option value="open">${text('开放','open')}</option></select></div><div class="form-field"><label for="channelGuardProvider">${text('审核提供商', 'Guard provider')}</label><select class="select" id="channelGuardProvider"><option value="openai">openai</option><option value="anthropic">anthropic</option></select></div><div class="form-field"><label for="channelGuardModel">${text('审核模型', 'Guard model')}</label><input class="input" id="channelGuardModel" value="gpt-5.6-terra"></div><div class="form-field"><label for="channelGuardEnv">${text('审核 API 密钥环境变量', 'Guard API key env')}</label><input class="input" id="channelGuardEnv" value="REEF_GUARD_OPENAI_KEY" placeholder="REEF_GUARD_OPENAI_KEY"></div><div class="form-field"><label for="channelGuardPolicy">${text('策略版本', 'Policy version')}</label><input class="input" id="channelGuardPolicy" value="reef-v1"></div><div class="form-field"><label for="channelGuardTimeout">${text('审核超时（毫秒）', 'Guard timeout (ms)')}</label><input class="input" id="channelGuardTimeout" type="number" value="30000" min="100" max="120000"></div>`
      : channel === 'telegram'
        ? `<div class="form-field full"><label for="channelToken">${text('Telegram 机器人令牌', 'Telegram Bot Token')}</label><div class="mailbox-password-input"><input class="input" id="channelToken" type="password" autocomplete="off" placeholder="${configuredAccounts.length?text('更新 Token 时填写','Enter only to update the token'):'123456:ABC...'}"><button type="button" class="mailbox-password-toggle" data-action="toggle-channel-secret" data-target="channelToken" title="${text('当前已隐藏，点击显示原文','Hidden. Show plaintext')}" aria-label="${text('当前已隐藏，点击显示原文','Hidden. Show plaintext')}">${icon('eye-off')}</button></div><small id="telegramTokenHint">${configuredAccounts.length?text('当前账号已保存。只有更换 Bot Token 时才需要重新填写；私聊配对不需要重复输入 Token。','This account is already saved. Enter a Bot Token only when replacing it; direct-message pairing does not require the token again.'):text('从 BotFather 获取。保存后系统会连接 Bot，并继续等待首次私聊配对。','Get this from BotFather. After saving, the app connects the bot and continues waiting for the first direct-message pairing.')}</small></div>`
        : `<div class="form-field${channel==='wecom'?' full':''}"><label for="channelToken">${channel==='wecom'?text('机器人 ID','Bot ID'):text('令牌','Token')}</label><div class="mailbox-password-input"><input class="input" id="channelToken" type="password" autocomplete="off"><button type="button" class="mailbox-password-toggle" data-action="toggle-channel-secret" data-target="channelToken" title="${text('当前已隐藏，点击显示原文','Hidden. Show plaintext')}" aria-label="${text('当前已隐藏，点击显示原文','Hidden. Show plaintext')}">${icon('eye-off')}</button></div></div><div class="form-field${channel==='wecom'?' full':''}"><label for="channelSecret">${text('密钥', 'Secret')}</label><div class="mailbox-password-input"><input class="input" id="channelSecret" type="password" autocomplete="off"><button type="button" class="mailbox-password-toggle" data-action="toggle-channel-secret" data-target="channelSecret" title="${text('当前已隐藏，点击显示原文','Hidden. Show plaintext')}" aria-label="${text('当前已隐藏，点击显示原文','Hidden. Show plaintext')}">${icon('eye-off')}</button></div></div>`;
  stopChannelQRPoll();
  state.channelQR = null;
  state.channelQRStartedAt = 0;
  openModal({
    title:isWeixin
      ? text('微信扫码绑定', 'WeChat QR binding')
      : isTelegram
        ? text('Telegram 配置与私聊配对','Telegram setup and direct-message pairing')
        : text(`${localizedChannelName(info||{id:channel})} 通道绑定`,`${localizedChannelName(info||{id:channel})} channel binding`),
    eyebrow:`OpenClaw / ${text('通道','Channel')}`,
    body:`<div class="channel-binding-layout">
      ${!installed?`<div class="model-warning"><span>${icon('triangle-alert')} ${text('当前通道包尚未安装，请先返回列表安装。','This channel package is not installed. Return to the list and install it first.')}</span></div>`:''}
      ${channel==='wecom' && info?.lastError && !isChannelNoiseError(info.lastError)?`<div class="channel-inline-status error">${icon('triangle-alert')}<span>${escapeHTML(channelLocalizedMessage(info.lastError))}</span></div>`:''}
      <section class="channel-binding-instructions"><div class="channel-section-title"><strong>${isTelegram?text('配置流程','Setup flow'):text('绑定方式','Binding method')}</strong><span>${isTelegram?text('账号 → 连接 → 配对','Account → Connection → Pairing'):isQR?text('扫码授权','QR authorization'):isLogin?text('OpenClaw 登录','OpenClaw login'):text('账号配置','Account setup')}</span></div><p>${isQR ? (isWeixin ? text('请使用微信扫描下方二维码并确认登录。登录完成后，系统会自动写入 OpenClaw、启动账号连接并复核就绪状态。','Scan the QR code with WeChat and confirm login. After approval, the system writes to OpenClaw, starts the account connection, and verifies readiness.') : isWhatsApp ? text('请在 WhatsApp 的“已关联设备”中扫描下方二维码。手机确认关联后无需再次扫码，系统会自动保存凭据并建立连接。','Open WhatsApp > Linked Devices and scan the QR code below. After confirming on the phone, do not scan again; credentials and the account connection will be completed automatically.') : text('请使用飞书移动端扫描下方二维码并确认授权。授权完成后，系统会自动写入 OpenClaw、启动账号连接并复核就绪状态。','Scan the QR code with the Feishu mobile app and confirm authorization. After approval, the system writes to OpenClaw, starts the account connection, and verifies readiness.')) : isLogin ? text('点击登录后，系统会调用 OpenClaw 的通道登录流程；如果 OpenClaw 返回二维码、网页登录或终端提示，请按返回提示完成。','After you click login, the system will call the OpenClaw channel login flow. If OpenClaw returns a QR code, web login, or terminal prompt, follow the returned instructions.') : channel === 'telegram' ? text('先保存 Bot Token 并确认连接，再向机器人发送一条私聊消息，最后在本弹窗批准配对。弹窗会保持打开并自动检查请求。','Save the Bot Token and confirm the connection, then send the bot a direct message and approve the pairing in this dialog. The dialog stays open and checks automatically.') : channel === 'wecom' ? text('一个企业微信账户只能绑定一个 OpenClaw，一个 OpenClaw 同时只能绑定一个企业微信账户。','A WeCom account can be bound to only one OpenClaw instance, and an OpenClaw instance can have only one WeCom account bound at a time.') : text('填写该通道所需的账号凭据，系统会调用 OpenClaw channels add 写入配置。','Fill in the credentials required by this channel. The system will call OpenClaw channels add to write the configuration.')} </p>${alreadyBound?`<div class="model-warning channel-existing-warning"><span class="channel-warning-icon">${icon('info')}</span><span class="channel-warning-copy">${isWhatsApp?text('当前已有 WhatsApp 账号。为避免重复连接，打开弹窗不会自动生成二维码；请明确选择“绑定新账号”或“重新绑定已有账号”。','WhatsApp accounts are already linked. To avoid duplicate connections, opening this dialog does not generate a QR automatically; explicitly choose “Bind new account” or “Rebind”.'):isTelegram?text('已进入现有 Telegram 账号的连接和私聊配对管理。只有明确点击“添加新账号”时才会创建新的账号标识。','You are managing an existing Telegram account and its direct-message pairing. A new account ID is created only after you explicitly click “Add account”.'):text('当前通道已有绑定账号；重新绑定会按 OpenClaw 通道规则覆盖或新增账号，建议先确认是否需要更换账号。','This channel already has bound accounts. Rebinding may overwrite or add accounts according to OpenClaw channel rules, so confirm before proceeding.')}</span></div>`:''}</section>
      <div class="form-grid channel-binding-fields">
        ${isTelegram?`<div class="form-field full"><label for="channelAccount">${text('1. Telegram 账号','1. Telegram account')}</label><div class="channel-rebind-control" id="telegramAccountControl"></div><small id="telegramAccountHint"></small></div>`:`<div class="form-field${channel==='wecom'?' full':''}"><label for="channelAccount">${isWhatsApp && alreadyBound ? text('新账号标识','New account ID') : text('账号','Account')}</label><input class="input" id="channelAccount" value="${escapeAttr(account)}" placeholder="${text('OpenClaw 账号标识','OpenClaw account ID')}"></div>`}
        ${isWhatsApp&&configuredAccounts.length?`<div class="form-field"><label for="whatsappRebindAccount">${text('重新绑定已有账号','Rebind an existing account')}</label><div class="channel-rebind-control"><select class="select" id="whatsappRebindAccount">${configuredAccounts.map(id=>`<option value="${escapeAttr(id)}">${escapeHTML(id)}</option>`).join('')}</select><button type="button" class="button danger" data-action="rebind-whatsapp-account">${icon('refresh-cw')}${text('重新绑定','Rebind')}</button></div></div>`:''}
        ${isQR&&!isWeixin&&!isWhatsApp?`<div class="form-field"><label for="channelDomain">${text('接入区域','Region')}</label><select class="select" id="channelDomain"><option value="feishu">${text('飞书（中国大陆）','Feishu (Mainland China)')}</option><option value="lark">${text('Lark（国际版）','Lark (International)')}</option></select><small>${text('按账号所在区域选择。','Choose according to the account region.')}</small></div>`:''}
        ${!isQR&&!isLogin?credentialFields:''}
      </div>
      ${channel==='wecom'?`<div id="channelAccountSaveStatus" class="channel-account-save-status" role="status" aria-live="polite" hidden></div>`:''}
      ${isQR?`<section class="channel-qr-section"><div class="channel-section-title"><strong>${text('二维码','QR code')}</strong><span>${(isWhatsApp||isWeixin)&&alreadyBound?text('等待选择','Waiting for action'):text('自动生成','Auto-generated')}</span></div><div class="channel-qr-panel" id="channelQRPanel"><div class="channel-qr-empty">${icon('qrcode')}<strong>${(isWhatsApp||isWeixin)&&alreadyBound?text('请选择绑定操作','Choose a binding action'):isWeixin?text('正在准备微信插件和二维码，请稍候...','Preparing the WeChat plugin and QR code. Please wait...'):text('正在生成二维码...','Generating QR code...')}</strong><span>${isWhatsApp&&alreadyBound?text('绑定不同手机号请点击“绑定新账号”；更换已有账号请点击对应的“重新绑定”。','Choose “Bind new account” for a different phone number, or use “Rebind” to replace an existing account.'):isWeixin&&alreadyBound?text('当前微信连接保持不变；只有点击“重新绑定”才会生成新二维码。','The current WeChat connection remains unchanged. A new QR code is generated only after you click “Rebind”.'):isWeixin?text('首次加载可能需要一分钟，完成后会直接显示二维码。','The first load can take up to one minute. The QR code will appear automatically.'):isWhatsApp?text('请在 WhatsApp 的“已关联设备”中扫描。二维码会自动刷新。','Scan it from WhatsApp Linked Devices. The code refreshes automatically.') : text('二维码只在本次绑定会话内有效。','The QR code is only valid for this binding session.')}</span></div></div></section>`:''}
      ${isLogin?`<section class="channel-qr-section"><div class="channel-section-title"><strong>${text('登录绑定','Login binding')}</strong><span>${alreadyBound?text('可重新绑定','Can rebind'):text('等待操作','Waiting')}</span></div><div class="channel-qr-panel" id="channelLoginPanel"><div class="channel-qr-empty">${icon('log-in')}<strong>${alreadyBound?text('当前已有绑定账号','Binding already exists'):text('点击下方登录绑定','Click login binding below')}</strong><span>${alreadyBound?text('如需更换账号，点击重新绑定后按 OpenClaw 返回提示操作。','To change the account, click rebind and follow the OpenClaw prompt.'):text('未绑定账号时不会先报错，点击登录绑定后再读取 OpenClaw 返回的扫码或网页登录提示。','No error appears before binding. Click login binding, then follow the QR or web prompt returned by OpenClaw.')}</span></div></div></section>`:''}
      ${channel==='telegram'?`<section class="channel-status-section"><div class="channel-section-title"><strong>${text('2. 连接状态','2. Connection status')}</strong><span id="telegramConnectionLabel">${info?.connected?text('已连接','Connected'):info?.configured?text('已配置','Configured'):text('等待保存','Waiting to save')}</span><button type="button" class="button small" id="telegramReconnect" data-action="reconnect-telegram" ${configuredAccounts.length?'':'disabled'}>${icon('refresh-cw')}${text('重新连接','Reconnect')}</button></div><div id="telegramConnectionPanel" class="channel-inline-status">${info?.connected?`${icon('check-circle-2')}<span>${text('Telegram Bot 已连接，可以继续完成私聊配对。','The Telegram bot is connected. Continue with direct-message pairing.')}</span>`:`${icon('info')}<span>${text('保存后会自动等待并复核 long polling 连接。','After saving, the long-polling connection is checked automatically.')}</span>`}</div></section><section class="channel-status-section"><div class="channel-section-title"><strong>${text('3. 私聊配对','3. Direct-message pairing')}</strong>${refreshButton("refresh-telegram-pairing",text("立即检查","Check now"),{id:"telegramPairingRefresh"})}</div><p class="channel-section-note">${text('连接成功后，请在 Telegram 中打开 Bot 并发送 /start（或任意私聊消息）。系统会自动发现 8 位配对请求；确认用户后点击批准。','After the connection succeeds, open the bot in Telegram and send /start (or any direct message). The app will detect the 8-character pairing request; verify the user and approve it.')}</p><label class="channel-pairing-account"><span>${text('配对账号','Pairing account')}</span><select class="select" id="telegramPairingAccount"></select></label><div id="telegramPairingPanel" class="telegram-pairing-panel"><span class="secondary-text">${configuredAccounts.length?text('正在等待私聊配对请求...','Waiting for a direct-message pairing request...'):text('请先保存 Bot Token。','Save the Bot Token first.')}</span></div></section>`:''}
    </div>`,
    footer:`<button class="button" data-action="close-modal">${text('关闭','Close')}</button>${isWhatsApp&&alreadyBound?`<button class="button primary" ${installed?'':'disabled'} data-action="start-whatsapp-new-binding">${icon('plus')}${text('绑定新账号','Bind new account')}</button>`:isWeixin&&alreadyBound?`<button class="button primary" ${installed?'':'disabled'} data-action="start-weixin-rebinding">${icon('refresh-cw')}${text('重新绑定','Rebind')}</button>`:isLogin?`<button class="button primary" ${installed?'':'disabled'} data-action="login-channel" data-channel="${escapeAttr(channel)}">${icon(alreadyBound?'refresh-cw':'log-in')}${alreadyBound?text('重新绑定','Rebind'):text('登录绑定','Login binding')}</button>`:!isQR?`<button class="button primary" ${installed?'':'disabled'} data-action="save-channel-account" data-channel="${escapeAttr(channel)}">${icon('save')}${isTelegram?(configuredAccounts.length?text('更新 Bot Token','Update Bot Token'):text('保存并继续配对','Save and continue pairing')):text('保存配置','Save configuration')}</button>`:''}`,
    dismissOnBackdrop: false,
    context: isQR
      ? { kind: 'channel-qr', channel, token: `${channel}-${Date.now()}-${Math.random().toString(16).slice(2)}` }
      : channel === 'telegram'
        ? { kind: 'channel-account', channel, token: `${channel}-${Date.now()}-${Math.random().toString(16).slice(2)}`, accounts: configuredAccounts, suggestedAccount }
        : null,
  });
  if (isTelegram) {
    renderTelegramAccountControl(configuredAccounts.length ? 'existing' : 'new', account);
    syncTelegramPairingAccounts(account);
  }
  if (isQR && installed && !((isWhatsApp || isWeixin) && alreadyBound)) {
    const start = () => saveChannelBinding(channel, {silent: Boolean(options.silent), feedback: Boolean(options.feedback)});
    if (options.silent) return start();
    setTimeout(()=>void start(), 0);
  }
  if (isTelegram && installed && configuredAccounts.length) setTimeout(()=>startTelegramPairingPoll(account), 0);
}

function stopChannelQRPoll() {
  if (state.channelQRPollTimer) {
    clearTimeout(state.channelQRPollTimer);
    state.channelQRPollTimer = null;
  }
}

function renderChannelQRPanel(data) {
  const target=document.getElementById('channelQRPanel');
  if (!target) return;
  if (!data) {
    target.innerHTML=`<div class="channel-qr-empty">${icon('qrcode')}<strong>${text('尚未生成二维码', 'QR code not generated yet')}</strong><span>${text('二维码只在本次绑定会话内有效。', 'The QR code is only valid for this binding session.')}</span></div>`;
    applyIcons();
    return;
  }
  const isWeixin = data.channel === 'openclaw-weixin';
  const isWhatsApp = data.channel === 'whatsapp';
  const connecting = data.status === 'connecting' || data.status === 'finalizing' || Boolean(data.finalizing);
  const inProgress = data.status === 'pending' || connecting;
  const pairingConfirmed = isWhatsApp && inProgress && Boolean(data.pairingConfirmed);
  const alreadyLinked = isWhatsApp && data.status === 'success' && !data.qrDataUrl && !data.qrUrl;
  const terminal = inProgress
    ? `<div class="channel-qr-progress"><div class="progress"><span></span></div><span>${escapeHTML(channelLocalizedMessage(data.message, connecting ? '通道账号正在连接，连接就绪后会自动提示' : isWeixin ? '等待微信扫码确认' : isWhatsApp ? '等待 WhatsApp 扫码确认' : '等待飞书扫码确认', connecting ? 'The channel account is connecting; success will appear automatically when it is ready' : isWeixin ? 'Waiting for WeChat scan confirmation' : isWhatsApp ? 'Waiting for WhatsApp scan confirmation' : 'Waiting for Feishu scan confirmation'))} · ${text('自动检查中', 'Auto-checking')}</span></div>`
    : `<div class="channel-qr-result ${data.status==='success'?'success':'error'}">${icon(data.status==='success'?'check-circle-2':'triangle-alert')}<span>${escapeHTML(channelLocalizedMessage(data.message, '绑定流程已结束', 'Binding flow finished'))}</span>${data.status==='expired'?refreshButton('refresh-channel-qr',text('刷新二维码','Refresh QR code')):''}</div>`;
  const visual = pairingConfirmed
    ? `<div class="channel-qr-empty">${icon('loader-circle')}<strong>${text('手机已确认关联','Pairing confirmed on the phone')}</strong><span>${text('正在保存凭据并建立连接，请勿再次扫码。','Saving credentials and establishing the connection. Do not scan again.')}</span></div>`
    : alreadyLinked
    ? `<div class="channel-qr-empty">${icon('check-circle-2')}<strong>${text('WhatsApp 已绑定', 'WhatsApp is linked')}</strong></div>`
    : data.qrDataUrl
      ? `<img class="channel-qr-image" src="${escapeAttr(data.qrDataUrl)}" alt="${text(isWeixin?'微信扫码二维码':isWhatsApp?'WhatsApp 扫码二维码':'飞书扫码二维码', isWeixin?'WeChat QR code':isWhatsApp?'WhatsApp QR code':'Feishu QR code')}">`
      : `<div class="channel-qr-fallback">${icon('link')}<span>${text('当前环境未生成图片二维码，请打开授权地址扫码：', 'No image QR was generated in this environment. Open the authorization URL and scan it:')}</span>${data.qrUrl?`<a href="${escapeAttr(data.qrUrl)}" target="_blank" rel="noopener">${escapeHTML(data.qrUrl)}</a>`:''}</div>`;
  const heading = alreadyLinked
    ? text('当前连接保持不变', 'The existing connection is retained')
    : pairingConfirmed
      ? text('正在完成 WhatsApp 设备关联', 'Completing WhatsApp device pairing')
      : connecting
      ? text('正在验证通道账号连接', 'Verifying the channel account connection')
      : text(isWeixin?'请使用微信扫描并确认登录':isWhatsApp?'请在 WhatsApp 的“已关联设备”中扫描':'请使用飞书移动端扫描', isWeixin?'Scan with WeChat and confirm login':isWhatsApp?'Scan from WhatsApp Linked Devices':'Use the Feishu mobile app to scan');
  target.innerHTML=`<div class="channel-qr-content">${visual}<div class="channel-qr-meta"><strong>${heading}</strong><span>${text('账号', 'Account')}: ${escapeHTML(data.account||'default')}${data.domain?` · ${text('区域','Region')}: ${escapeHTML(data.domain)}`:''}</span>${data.status==='pending'?`<small>${text('有效期至', 'Expires at')} ${escapeHTML(formatLocalizedDateTime(data.expiresAt))}</small>`:''}${terminal}</div></div>`;
  applyIcons();
}

function channelQRModalActive(channel, token) {
  return !document.getElementById('modalBackdrop').hidden
    && state.modalContext?.kind === 'channel-qr'
    && state.modalContext.channel === channel
    && state.modalContext.token === token;
}

function setWeixinRebindButtonLoading(loading) {
  const button = document.querySelector('[data-action="start-weixin-rebinding"]');
  if (!button) return;
  button.disabled = Boolean(loading);
  button.setAttribute('aria-busy', loading ? 'true' : 'false');
  button.innerHTML = loading
    ? `${icon('loader-circle')}${text('正在重新绑定','Rebinding')}`
    : `${icon('refresh-cw')}${text('重新绑定','Rebind')}`;
  applyIcons();
}

// WhatsApp QR creation is asynchronous. Keep the two explicit account
// actions mutually exclusive while the initial request is in flight, while
// leaving the normal QR scan and expiry behaviour unchanged afterwards.
function setWhatsAppBindingButtonLoading(loading, action = '') {
  const buttons = [
    ['start-whatsapp-new-binding', '新账号绑定中', 'Binding new account'],
    ['rebind-whatsapp-account', '正在重新绑定', 'Rebinding'],
  ];
  for (const [name, zh, en] of buttons) {
    const button = document.querySelector(`[data-action="${name}"]`);
    if (!button) continue;
    const active = Boolean(loading) && name === action;
    button.disabled = Boolean(loading);
    button.setAttribute('aria-busy', active ? 'true' : 'false');
    if (active) button.innerHTML = `${icon('loader-circle')}${text(zh, en)}`;
    else if (name === 'start-whatsapp-new-binding') button.innerHTML = `${icon('plus')}${text('绑定新账号','Bind new account')}`;
    else button.innerHTML = `${icon('refresh-cw')}${text('重新绑定','Rebind')}`;
  }
  applyIcons();
}

async function pollChannelQRCode(channel, sessionID, modalToken) {
  if (!channelQRModalActive(channel, modalToken)) return;
  try {
    const endpoint = channel === 'openclaw-weixin' || channel === 'whatsapp'
      ? `/api/v1/openclaw/channels/${encodeURIComponent(channel)}/login/${encodeURIComponent(sessionID)}/status`
      : `/api/v1/openclaw/channels/${encodeURIComponent(channel)}/qr/${encodeURIComponent(sessionID)}/status`;
    const data=await apiFetch(endpoint);
    if (!channelQRModalActive(channel, modalToken)) return;
    // A response from an older QR session must not overwrite a newer rebind
    // request in the same dialog.
    if (String(data?.sessionId || '') !== String(sessionID)) return;
    state.channelQR=data;
    renderChannelQRPanel(data);
    if (data.status==='pending' || data.status==='connecting' || data.status==='finalizing') {
      // Weixin and WhatsApp complete their handshakes asynchronously. Poll
      // their lightweight session endpoints at 1s so the UI does not add a
      // visible delay after the server has already confirmed the scan.
      const minimumInterval = channel === 'openclaw-weixin' || channel === 'whatsapp' ? 1 : 3;
      state.channelQRPollTimer=setTimeout(()=>void pollChannelQRCode(channel,sessionID,modalToken),Math.max(Number(data.interval||5),minimumInterval)*1000);
      return;
    }
    if (data.status==='success') {
      toast(text('通道绑定成功','Channel bound successfully'),channelLocalizedMessage(data.message, '通道账号连接已就绪。', 'The channel account connection is ready.'),'success');
      // Refresh the catalog first, then apply the live status last. Running
      // both requests in parallel let the slower catalog response overwrite
      // a real connected/running result on constrained hosts.
      await loadOpenClawChannels(true).catch(()=>null);
      await refreshChannelStatus(channel).catch(()=>null);
    } else {
      toast(text('通道绑定未完成','Channel binding incomplete'),channelLocalizedMessage(data.message, '请重新生成二维码。', 'Please generate a new QR code.'),'warning');
    }
  } catch(error) {
    if (!channelQRModalActive(channel, modalToken)) return;
    state.channelQR = { ...(state.channelQR || {}), channel, status: 'error', message: error.message };
    const target=document.getElementById('channelQRPanel');
    if(target)target.innerHTML=`<div class="channel-qr-result error">${icon('triangle-alert')}<span>${text('轮询绑定状态失败：','Failed to poll binding status:')}${escapeHTML(channelLocalizedMessage(error.message))}</span></div>`;
    applyIcons();
    toast(text('通道绑定状态读取失败','Failed to read channel binding status'),channelLocalizedMessage(error.message),'warning');
  }
}

async function saveChannelBinding(channel, options = {}) {
  if (blockChannelOperation(channel)) return;
  const silent = Boolean(options.silent);
  const feedback = Boolean(options.feedback);
	const isWeixin = channel === 'openclaw-weixin';
	const isWhatsApp = channel === 'whatsapp';
	let weixinRebindButtonLoading = false;
	let whatsAppBindingButtonLoading = false;
  if (feedback) state.channelQRRefreshError = '';
  const modalToken = state.modalContext?.kind === 'channel-qr' && state.modalContext.channel === channel
    ? state.modalContext.token
    : '';
  if (!channelQRModalActive(channel, modalToken)) return;
  stopChannelQRPoll();
  try {
    if (isWeixin && state.weixinQRStartPromise) return;
		if (isWeixin) {
			setWeixinRebindButtonLoading(true);
			weixinRebindButtonLoading = true;
		}
		if (isWhatsApp) {
			setWhatsAppBindingButtonLoading(true, options.force ? 'rebind-whatsapp-account' : 'start-whatsapp-new-binding');
			whatsAppBindingButtonLoading = true;
		}
    if (isWeixin && state.weixinQRCancelPromise) await state.weixinQRCancelPromise;
    if (isWhatsApp && state.whatsappQRStartPromise) await state.whatsappQRStartPromise.catch(()=>null);
    if (isWhatsApp && state.whatsappQRCancelPromise) await state.whatsappQRCancelPromise;
    const endpoint = isWeixin || isWhatsApp
      ? `/api/v1/openclaw/channels/${encodeURIComponent(channel)}/login`
      : `/api/v1/openclaw/channels/${encodeURIComponent(channel)}/qr/start`;
    const payload = { account: String(options.account || formText('channelAccount') || 'default').trim() };
    if (isWhatsApp) payload.force = Boolean(options.force);
    // WeChat's login endpoint has a strict schema and does not accept the
    // Feishu-only region/domain field.
    if (!isWeixin && !isWhatsApp) payload.domain = document.getElementById('channelDomain')?.value || 'feishu';
    const request = apiFetch(endpoint,{method:'POST',body:JSON.stringify(payload)});
    if (isWeixin) state.weixinQRStartPromise = request;
    if (isWhatsApp) state.whatsappQRStartPromise = request;
    let data;
    try {
      data = await request;
    } finally {
      if (isWeixin && state.weixinQRStartPromise === request) state.weixinQRStartPromise = null;
      if (isWhatsApp && state.whatsappQRStartPromise === request) state.whatsappQRStartPromise = null;
    }
    if (!channelQRModalActive(channel, modalToken)) {
      if (isWeixin) await cancelPendingChannelQR('openclaw-weixin', data);
      if (isWhatsApp) await cancelPendingWhatsAppQR(data);
      return;
    }
    state.channelQRStartedAt = Date.now();
    state.channelQR=data;
    renderChannelQRPanel(data);
    if (data.status === 'success') {
      if (!silent) toast(text('通道已绑定','Channel already bound'),channelLocalizedMessage(data.message, '当前通道连接保持不变。', 'The existing channel connection is retained.'),'success');
      await loadOpenClawChannels(true).catch(()=>null);
      await refreshChannelStatus(channel).catch(()=>null);
      return;
    }
    if (!silent) toast(text('二维码已生成','QR code generated'), isWeixin
      ? text('请使用微信扫描并确认登录。','Scan with WeChat and confirm the login.')
      : isWhatsApp ? text('请在 WhatsApp 的“已关联设备”中扫描。','Scan it from WhatsApp Linked Devices.')
      : text('请使用飞书移动端扫描并确认授权。','Use the Feishu mobile app to scan and confirm authorization.'));
    const minimumInterval = channel === 'openclaw-weixin' || channel === 'whatsapp' ? 1 : 3;
    state.channelQRPollTimer=setTimeout(()=>void pollChannelQRCode(channel,data.sessionId,modalToken),Math.max(Number(data.interval||5),minimumInterval)*1000);
  } catch(error) {
    if (!channelQRModalActive(channel, modalToken)) return;
    if (feedback) state.channelQRRefreshError = error.message || text('二维码生成失败。', 'Failed to generate QR code.');
    state.channelQR = { channel, status: 'error', message: error.message };
    if (!silent) toast(text('通道绑定失败','Channel binding failed'),channelLocalizedMessage(error.message),'warning');
    const target=document.getElementById('channelQRPanel');
    if(target)target.innerHTML=`<div class="channel-qr-result error">${icon('triangle-alert')}<span>${text('二维码生成失败：','QR generation failed:')}${escapeHTML(channelLocalizedMessage(error.message))}</span></div>`;
    applyIcons();
	} finally {
		if (weixinRebindButtonLoading) setWeixinRebindButtonLoading(false);
		if (whatsAppBindingButtonLoading) setWhatsAppBindingButtonLoading(false);
  }
}

async function rebindWhatsAppAccount() {
  if (blockChannelOperation('whatsapp')) return;
  const account = formText('whatsappRebindAccount');
  if (!account) {
    toast(text('请选择账号','Select an account'),text('请选择需要重新绑定的 WhatsApp 账号。','Select the WhatsApp account to rebind.'),'warning');
    return;
  }
  const confirmed = window.confirm(text(
    `确认重新绑定 WhatsApp 账号 ${account}？\n当前连接会先退出，现有凭据会被清理，随后需要扫描新的二维码。其他 WhatsApp 账号不受影响。`,
    `Rebind WhatsApp account ${account}?\nThe current connection will be logged out and its credentials cleared before a new QR code is generated. Other WhatsApp accounts are not affected.`,
  ));
  if (!confirmed) return;
  const accountInput = document.getElementById('channelAccount');
  if (accountInput) accountInput.value = account;
  state.channelQR = {
    channel: 'whatsapp', account, status: 'pending',
    message: text('正在安全退出现有账号并准备新的二维码。','Safely logging out the existing account and preparing a new QR code.'),
  };
  renderChannelQRPanel(state.channelQR);
  await saveChannelBinding('whatsapp', { account, force: true });
}

function nextTelegramAccountID(accounts=[]) {
  const configured = new Set(accounts.map(value=>String(value||'').trim()).filter(Boolean));
  if (!configured.size) return 'default';
  let index = configured.size + 1;
  let account = `telegram-${index}`;
  while (configured.has(account)) account = `telegram-${++index}`;
  return account;
}

function renderTelegramAccountControl(mode='existing', selected='') {
  if (!telegramAccountModalActive()) return;
  const context = state.modalContext;
  const accounts = [...new Set((context.accounts||[]).map(value=>String(value||'').trim()).filter(Boolean))];
  const control = document.getElementById('telegramAccountControl');
  const hint = document.getElementById('telegramAccountHint');
  if (!control || !hint) return;
  const existing = mode === 'existing' && accounts.length;
  context.telegramAccountMode = existing ? 'existing' : 'new';
  if (existing) {
    const active = accounts.includes(selected) ? selected : accounts[0];
    control.innerHTML = `<select class="select" id="channelAccount">${accounts.map(id=>`<option value="${escapeAttr(id)}" ${id===active?'selected':''}>${escapeHTML(id)}</option>`).join('')}</select><button type="button" class="button" data-action="start-telegram-new-account">${icon('plus')}${text('添加新账号','Add account')}</button>`;
    hint.textContent = text('默认管理已保存账号；私聊配对不需要再次输入 Bot Token。','Existing accounts are managed by default; direct-message pairing does not require the Bot Token again.');
  } else {
    const account = selected || nextTelegramAccountID(accounts);
    control.innerHTML = `<input class="input" id="channelAccount" value="${escapeAttr(account)}" placeholder="${text('OpenClaw 账号标识','OpenClaw account ID')}">${accounts.length?`<button type="button" class="button" data-action="cancel-telegram-new-account">${icon('arrow-left')}${text('返回已有账号','Back to accounts')}</button>`:''}`;
    hint.textContent = text('填写新账号标识和 Bot Token，保存后继续完成连接与私聊配对。','Enter a new account ID and Bot Token, then continue through connection and direct-message pairing.');
  }
  const tokenInput = document.getElementById('channelToken');
  if (tokenInput) tokenInput.placeholder = existing ? text('更新 Token 时填写','Enter only to update the token') : '123456:ABC...';
  const tokenHint = document.getElementById('telegramTokenHint');
  if (tokenHint) tokenHint.textContent = existing
    ? text('当前账号已保存。只有更换 Bot Token 时才需要重新填写；私聊配对不需要重复输入 Token。','This account is already saved. Enter a Bot Token only when replacing it; direct-message pairing does not require the token again.')
    : text('从 BotFather 获取。保存后系统会连接 Bot，并继续等待首次私聊配对。','Get this from BotFather. After saving, the app connects the bot and continues waiting for the first direct-message pairing.');
  const saveButton = document.querySelector('#modalFooter [data-action="save-channel-account"][data-channel="telegram"]');
  if (saveButton && saveButton.getAttribute('aria-busy') !== 'true') saveButton.innerHTML = `${icon('save')}${existing?text('更新 Bot Token','Update Bot Token'):text('保存并继续配对','Save and continue pairing')}`;
  applyIcons();
}

function syncTelegramPairingAccounts(selected='') {
  if (!telegramAccountModalActive()) return;
  const select = document.getElementById('telegramPairingAccount');
  if (!select) return;
  const accounts = [...new Set((state.modalContext.accounts||[]).map(value=>String(value||'').trim()).filter(Boolean))];
  const active = accounts.includes(selected) ? selected : accounts[0] || selected || 'default';
  select.innerHTML = (accounts.length?accounts:[active]).map(id=>`<option value="${escapeAttr(id)}" ${id===active?'selected':''}>${escapeHTML(id)}</option>`).join('');
  select.disabled = accounts.length === 0;
  const refreshButton = document.getElementById('telegramPairingRefresh');
  if (refreshButton) refreshButton.disabled = accounts.length === 0;
}

function startTelegramNewAccount() {
  if (!telegramAccountModalActive() || telegramPairingApprovalPending()) return;
  stopTelegramPairingPoll();
  const account = nextTelegramAccountID(state.modalContext.accounts||[]);
  state.modalContext.suggestedAccount = account;
  renderTelegramAccountControl('new', account);
  const tokenInput = document.getElementById('channelToken');
  if (tokenInput) { tokenInput.value = ''; tokenInput.placeholder = '123456:ABC...'; tokenInput.focus(); }
  const pairingAccount = document.getElementById('telegramPairingAccount');
  if (pairingAccount) pairingAccount.disabled = true;
  const refreshButton = document.getElementById('telegramPairingRefresh');
  if (refreshButton) refreshButton.disabled = true;
  const panel = document.getElementById('telegramPairingPanel');
  if (panel) panel.innerHTML = `<div class="channel-inline-status">${icon('info')}<span>${text('请先保存新账号的 Bot Token，连接成功后再完成私聊配对。','Save the new account Bot Token first, then complete direct-message pairing after it connects.')}</span></div>`;
  applyIcons();
}

function cancelTelegramNewAccount() {
  if (!telegramAccountModalActive() || telegramPairingApprovalPending()) return;
  const account = state.modalContext.accounts?.[0] || 'default';
  renderTelegramAccountControl('existing', account);
  syncTelegramPairingAccounts(account);
  startTelegramPairingPoll(account);
}

function registerTelegramAccount(account) {
  if (!telegramAccountModalActive()) return;
  const accounts = [...new Set([...(state.modalContext.accounts||[]), account].map(value=>String(value||'').trim()).filter(Boolean))];
  state.modalContext.accounts = accounts;
  state.modalContext.suggestedAccount = nextTelegramAccountID(accounts);
  renderTelegramAccountControl('existing', account);
  syncTelegramPairingAccounts(account);
}

async function saveChannelAccount(channel) {
  if (channel === 'telegram' && telegramPairingApprovalPending()) return;
  if (blockChannelOperation(channel)) return;
  const telegram = channel === 'telegram';
  if (isChannelActionLoading(channel, 'save')) return;
  const token = formText('channelToken');
  if (telegram && !token) {
    const managingExisting = state.modalContext?.telegramAccountMode === 'existing';
    toast(managingExisting?text('无需重复保存','No update needed'):text('请输入 Bot Token','Enter the Bot Token'),managingExisting?text('当前账号已保存。直接在下方完成私聊配对；只有更换 Token 时才需要点击更新。','This account is already saved. Complete direct-message pairing below; update only when replacing the token.'):text('保存 Telegram 配置前需要填写 BotFather 提供的 Token。','Enter the token provided by BotFather before saving Telegram configuration.'),'warning');
    document.getElementById('channelToken')?.focus();
    return;
  }
  if (channel === 'wecom' && (!token || !formText('channelSecret'))) {
    toast(text('配置不完整','Incomplete configuration'), text('企业微信需要填写 Bot ID 和 Secret。','WeCom requires both Bot ID and Secret.'), 'warning');
    document.getElementById(!token ? 'channelToken' : 'channelSecret')?.focus();
    return;
  }
  setChannelActionLoading(channel, 'save', text('正在保存并检查通道连接','Saving and checking the channel connection'));
  setChannelSaveButtonLoading(channel, true);
  if (channel === 'wecom') {
    renderChannelAccountSaveStatus(
      'pending',
      text('正在验证企业微信连接', 'Validating WeCom connection'),
      text('正在保存配置并等待企业微信完成认证，请勿关闭此窗口。', 'Saving the configuration and waiting for WeCom authentication. Do not close this window.'),
    );
  }
  try {
    const body = { account: formText('channelAccount') || 'default' };
    if (channel === 'a2a') {
      const peer = formText('channelPeer');
      const token = formText('channelPeerToken');
      if (!peer || !token) { toast(text('配置不完整','Incomplete configuration'), text('A2A 需要 Peer ID 和 Inbound Token。','A2A requires a peer ID and inbound token.'), 'warning'); return; }
      const peerConfig = { token };
      const peerUrl = formText('channelPeerUrl'), outboundToken = formText('channelPeerOutboundToken'), advertisedUrl = formText('channelAdvertisedUrl');
      if (peerUrl) peerConfig.url = peerUrl;
      if (outboundToken) peerConfig.outboundToken = outboundToken;
      body.config = { enabled: true, peers: { [peer]: peerConfig } };
      if (advertisedUrl) body.config.advertisedUrl = advertisedUrl;
    } else if (channel === 'reef') {
      const handle = formText('channelHandle'), email = formText('channelEmail');
      if (!handle || !email) { toast(text('配置不完整','Incomplete configuration'), text('Reef 需要 Handle 和 Email。','Reef requires a handle and email.'), 'warning'); return; }
      body.config = { enabled: true, relayUrl: formText('channelRelayUrl') || 'https://reefwire.ai', handle, email, requestPolicy: formText('channelRequestPolicy') || 'code-only', guard: { provider: formText('channelGuardProvider') || 'openai', pinnedModel: formText('channelGuardModel') || 'gpt-5.6-terra', apiKeyEnv: formText('channelGuardEnv') || 'REEF_GUARD_OPENAI_KEY', policyVersion: formText('channelGuardPolicy') || 'reef-v1', timeoutMs: Number(formText('channelGuardTimeout') || 30000) } };
    } else {
      body.token = token;
      if (channel !== 'telegram') body.secret = formText('channelSecret');
    }
    const data = await apiFetch(`/api/v1/openclaw/channels/${encodeURIComponent(channel)}`, {method:'POST', body:JSON.stringify({
      ...body,
    })});
    if (telegram) {
      const tokenInput = document.getElementById('channelToken');
      if (tokenInput) tokenInput.value = '';
      registerTelegramAccount(body.account);
      renderTelegramConnectionState('connecting', text('配置已保存，正在等待 Telegram long polling 连接。','Configuration saved. Waiting for the Telegram long-polling connection.'));
    }
    await loadOpenClawChannels(true);
    if (telegram) {
      let status = {};
      try { status = await refreshChannelStatus(channel); } catch (_) {}
      if (data.ready || status.connected || status.running) {
        renderTelegramConnectionState('connected', text('Telegram Bot 已连接。','The Telegram bot is connected.'));
      } else {
        renderTelegramConnectionState('pending', text('配置已保存，Telegram 正在后台连接。无需重复保存 Token；连接异常时可点击“重新连接”。','Configuration saved. Telegram is connecting in the background. Do not save the token again; use “Reconnect” if it reports an error.'));
        startTelegramPairingPoll(body.account);
        toast(text('Telegram 配置已保存','Telegram configuration saved'),text('正在后台连接。连接成功后，请向 Bot 发送 /start，本弹窗会自动检查配对请求。','Connecting in the background. Once connected, send /start to the bot; this dialog will check for the pairing request automatically.'),'success');
        return;
      }
    } else if (channel === 'wecom') {
      // The save response is authoritative. A status refresh during Gateway
      // startup must not turn persisted configuration into a failed save.
      try { await refreshChannelStatus(channel); } catch (_) {}
    } else {
      await refreshChannelStatus(channel);
    }
    if (channel === 'wecom') {
      if (data.connectionConflict) {
        renderChannelAccountSaveStatus(
          'error',
          text('企业微信连接被占用', 'WeCom connection is already in use'),
          channelLocalizedMessage(data.message),
        );
        toast(text('企业微信连接被占用', 'WeCom connection is already in use'), channelLocalizedMessage(data.message), 'warning');
        return;
      }
      if (!data.ready) {
        renderChannelAccountSaveStatus(
          'pending',
          text('企业微信配置已保存，连接待确认', 'WeCom configuration saved; connection pending'),
          text('OpenClaw 尚未确认账号连接。配置已保留，无需重复保存；请稍后查看通道状态，若仍未连接，请检查网络和 Bot ID、Secret。', 'OpenClaw has not confirmed the account connection. Configuration is retained; do not save it again. Check channel status shortly. If it remains disconnected, check the network, Bot ID and Secret.'),
        );
        toast(text('企业微信配置已保存', 'WeCom configuration saved'), text('连接尚未确认，请稍后查看通道状态。', 'Connection is not yet confirmed. Check channel status shortly.'), 'warning');
        return;
      }
      renderChannelAccountSaveStatus(
        'success',
        text('企业微信绑定成功', 'WeCom binding successful'),
        text('通道已连接，可以开始收发消息。', 'The channel is connected and ready to send and receive messages.'),
      );
    }
    if (telegram) startTelegramPairingPoll(body.account);
    toast(text('通道配置已保存','Channel configuration saved'), telegram ? text('Telegram Bot 已连接。请向 Bot 发送私聊消息，本弹窗会自动检查配对请求。','The Telegram bot is connected. Send it a direct message; this dialog will detect the pairing request automatically.') : channel === 'wecom' ? text('企业微信通道已连接，可以开始收发消息。', 'The WeCom channel is connected and ready to send and receive messages.') : channelLocalizedMessage(data.message, 'OpenClaw 通道配置已更新。', 'OpenClaw channel configuration was updated.'), 'success');
  } catch(error) {
    if (telegram) renderTelegramConnectionState('error', channelLocalizedMessage(error.message));
    if (channel === 'wecom') renderChannelAccountSaveStatus('error', text('企业微信绑定失败', 'WeCom binding failed'), channelLocalizedMessage(error.message));
    toast(text('通道配置失败','Channel configuration failed'), channelLocalizedMessage(error.message), 'warning');
  } finally {
    if (channel === 'wecom') await loadOpenClawChannels(true).catch(()=>null);
    clearChannelActionLoading(channel, 'save');
    setChannelSaveButtonLoading(channel, false);
  }
}

function renderChannelAccountSaveStatus(status, title, message) {
  const panel = document.getElementById('channelAccountSaveStatus');
  if (!panel) return;
  panel.hidden = false;
  panel.className = `channel-account-save-status ${status}`;
  const statusIcon = status === 'success' ? 'check-circle-2' : status === 'pending' ? 'loader-circle' : 'triangle-alert';
  panel.innerHTML = `${icon(statusIcon)}<span><strong>${escapeHTML(title)}</strong><small>${escapeHTML(message)}</small></span>`;
  applyIcons();
  panel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function telegramAccountModalActive() {
  return state.modalContext?.kind === 'channel-account'
    && state.modalContext.channel === 'telegram'
    && !document.getElementById('modalBackdrop')?.hidden;
}

function telegramPairingApprovalPending() {
  return isChannelActionLoading('telegram', 'pairing-approve');
}

function setChannelSaveButtonLoading(channel, pending) {
  const button = document.querySelector(`#modalFooter [data-action="save-channel-account"][data-channel="${channel}"]`);
  if (!button) return;
  const lockingWeComDialog = channel === 'wecom' && pending;
  document.querySelectorAll('#modal [data-action="close-modal"]').forEach(close => {
    close.disabled = lockingWeComDialog;
    close.setAttribute('aria-disabled', lockingWeComDialog ? 'true' : 'false');
  });
  button.disabled = pending;
  button.setAttribute('aria-busy', pending ? 'true' : 'false');
  button.innerHTML = pending
    ? `${icon('loader-circle')}${text('保存并连接中','Saving and connecting')}`
    : `${icon('save')}${channel==='telegram'?(state.modalContext?.telegramAccountMode==='existing'?text('更新 Bot Token','Update Bot Token'):text('保存并继续配对','Save and continue pairing')):text('保存配置','Save configuration')}`;
  applyIcons();
}

function renderTelegramConnectionState(status, message) {
  if (!telegramAccountModalActive()) return;
  const panel = document.getElementById('telegramConnectionPanel');
  const label = document.getElementById('telegramConnectionLabel');
  if (!panel || !label) return;
  const connected = status === 'connected';
  const failed = status === 'error';
  label.textContent = connected ? text('已连接','Connected') : failed ? text('连接异常','Connection error') : text('连接中','Connecting');
  panel.className = `channel-inline-status ${connected?'success':failed?'error':'pending'}`;
  panel.innerHTML = `${icon(connected?'check-circle-2':failed?'triangle-alert':'loader-circle')}<span>${escapeHTML(channelLocalizedMessage(message))}</span>`;
  const reconnect = document.getElementById('telegramReconnect');
  if (reconnect) {
    reconnect.disabled = failed === false || isChannelActionLoading('telegram', 'reconnect');
    reconnect.setAttribute('aria-busy', isChannelActionLoading('telegram', 'reconnect') ? 'true' : 'false');
    reconnect.innerHTML = isChannelActionLoading('telegram', 'reconnect')
      ? `${icon('loader-circle')}${text('连接中','Connecting')}`
      : `${icon('refresh-cw')}${text('重新连接','Reconnect')}`;
  }
  applyIcons();
}

async function reconnectTelegram() {
  if (!telegramAccountModalActive() || telegramPairingApprovalPending() || isChannelActionLoading('telegram', 'reconnect')) return;
  const account = formText('telegramPairingAccount') || formText('channelAccount') || 'default';
  setChannelActionLoading('telegram', 'reconnect', text('正在重新连接 Telegram', 'Reconnecting Telegram'));
  renderTelegramConnectionState('connecting', text('正在重新连接 Telegram Bot，请稍候。', 'Reconnecting the Telegram bot. Please wait.'));
  try {
    const data = await apiFetch('/api/v1/openclaw/channels/telegram/reconnect', {method:'POST', body:JSON.stringify({account})});
    const status = await refreshChannelStatus('telegram').catch(()=>({}));
    if (data.ready || status.connected || status.running) {
      renderTelegramConnectionState('connected', text('Telegram Bot 已连接。请向 Bot 发送 /start。', 'Telegram bot connected. Send /start to the bot.'));
      startTelegramPairingPoll(account);
      toast(text('Telegram 已重新连接','Telegram reconnected'), text('现在可以在 Telegram 中向 Bot 发送 /start 完成私聊配对。','Send /start to the bot in Telegram to complete direct-message pairing.'), 'success');
    } else {
      renderTelegramConnectionState('pending', channelLocalizedMessage(status.lastError || data.message, '配置已保存，但 Telegram 尚未确认连接。请检查网络或代理后稍后重试。', 'The configuration is saved, but Telegram has not confirmed the connection. Check the network or proxy and retry later.'));
      startTelegramPairingPoll(account);
    }
  } catch (error) {
    renderTelegramConnectionState('error', channelLocalizedMessage(error.message));
    toast(text('Telegram 重连失败','Telegram reconnect failed'), channelLocalizedMessage(error.message), 'warning');
  } finally {
    clearChannelActionLoading('telegram', 'reconnect');
    const reconnect = document.getElementById('telegramReconnect');
    if (reconnect) {
      reconnect.disabled = false;
      reconnect.setAttribute('aria-busy', 'false');
      reconnect.innerHTML = `${icon('refresh-cw')}${text('重新连接','Reconnect')}`;
      applyIcons();
    }
  }
}

function renderTelegramPairingRequests(requests=[], options={}) {
  const panel = document.getElementById('telegramPairingPanel');
  if (!panel || !telegramAccountModalActive()) return;
  const approved = Array.isArray(options.approved) ? options.approved : [];
  const requestOptions = requests.map(request=>`<option value="${escapeAttr(request.code||'')}">${escapeHTML(request.id||text('未知用户','Unknown user'))}</option>`).join('');
  const summary = requests.length
    ? `${icon('info')}<span>${text(`发现 ${requests.length} 个待批准请求，可直接选择或输入配对码。`,`Found ${requests.length} pending request(s). Select or enter a pairing code.`)}</span>`
    : approved.length
      ? `${icon('check-circle-2')}<span>${text(`已有 ${approved.length} 个用户完成私聊配对。新用户私聊后会继续显示待批准请求。`,`There are ${approved.length} approved direct-message user(s). New requests will appear after another user messages the bot.`)}</span>`
    : options.watching
      ? `${icon('loader-circle')}<span>${text('正在自动等待私聊配对请求。请向 Bot 发送一条私聊消息，无需关闭弹窗。','Waiting automatically for a direct-message pairing request. Send the bot a direct message and keep this dialog open.')}</span>`
    : `${icon('send')}<span>${text('Telegram Bot 已连接。请打开 Bot 发送 /start（或任意私聊消息），几秒后点击“立即检查”获取 8 位配对码。','Telegram bot is connected. Open the bot and send /start (or any direct message), then click “Check now” after a few seconds to receive the 8-character pairing code.')}</span>`;
  const approvedList = approved.length ? `<div class="telegram-approved-list"><span>${text('已批准用户','Approved users')}</span>${approved.map(sender=>`<span class="badge neutral">${escapeHTML(sender)}</span>`).join('')}</div>` : '';
  panel.innerHTML = `<div class="channel-inline-status ${approved.length&&!requests.length?'success':''}">${summary}</div>${approvedList}<div class="telegram-pairing-control"><input class="input" id="telegramPairingCode" list="telegramPairingCodes" maxlength="8" autocomplete="off" value="${escapeAttr(requests[0]?.code||'')}" placeholder="${text('8 位配对码','8-character pairing code')}" aria-label="${text('待批准配对码','Pending pairing code')}"><datalist id="telegramPairingCodes">${requestOptions}</datalist><button type="button" class="button primary" data-action="approve-telegram-pairing">${icon('shield-check')}${text('批准配对','Approve pairing')}</button></div>`;
  applyIcons();
}

function renderTelegramPairingUnavailable(message) {
  const panel = document.getElementById('telegramPairingPanel');
  if (!panel || !telegramAccountModalActive()) return;
  const reconnect = document.getElementById('telegramReconnect');
  panel.innerHTML = `<div class="channel-inline-status error">${icon('triangle-alert')}<span>${escapeHTML(channelLocalizedMessage(message, 'Telegram Bot 当前未连接，无法接收 /start。请检查网络、代理或 Gateway 状态，然后点击“重新连接”。', 'The Telegram bot is not connected and cannot receive /start. Check the network, proxy, or Gateway, then click “Reconnect”.'))}</span></div>`;
  if (reconnect) reconnect.disabled = false;
  applyIcons();
}

async function refreshTelegramPairing(options={}) {
  if (telegramPairingApprovalPending()) return null;
  const silent = Boolean(options.silent);
  const feedback = Boolean(options.feedback);
  if (feedback) state.telegramPairingRefreshError = '';
  if (!telegramAccountModalActive() || state.telegramPairingPollInFlight || (!silent && isChannelActionLoading('telegram', 'pairing-list'))) {
    if (feedback) state.telegramPairingRefreshError = text('无法读取 Telegram 配对状态。', 'Unable to read Telegram pairing status.');
    return null;
  }
  if (state.modalContext.telegramAccountMode === 'new' && !state.modalContext.accounts?.includes(formText('channelAccount'))) {
    if (feedback) state.telegramPairingRefreshError = text('请先保存账号。', 'Save the account first.');
    if (!silent) toast(text('请先保存账号','Save the account first'),text('新 Telegram 账号保存并连接后才能检查私聊配对请求。','Save and connect the new Telegram account before checking direct-message pairing requests.'),'warning');
    return null;
  }
  const account = String(options.account || formText('telegramPairingAccount') || formText('channelAccount') || 'default').trim();
  const generation = state.telegramPairingPollGeneration;
  if (!silent) setChannelActionLoading('telegram', 'pairing-list', text('正在读取 Telegram 配对请求','Loading Telegram pairing requests'));
  state.telegramPairingPollInFlight = true;
  const panel = document.getElementById('telegramPairingPanel');
  if (!silent && panel) { panel.innerHTML = `<div class="channel-inline-status pending">${icon('loader-circle')}<span>${text('正在读取待批准请求...','Loading pending requests...')}</span></div>`; applyIcons(); }
  try {
    const data = await apiFetch(`/api/v1/openclaw/channels/telegram/pairing?account=${encodeURIComponent(account)}`);
    if (telegramPairingApprovalPending() || generation !== state.telegramPairingPollGeneration) return null;
    const requests = Array.isArray(data.requests) ? data.requests : [];
    if (options.generation && options.generation !== state.telegramPairingPollGeneration) return null;
    const status = data.status || {};
    if (data.status && !status.connected && !status.running) {
      if (feedback) state.telegramPairingRefreshError = status.lastError || status.message || text('Telegram Bot 尚未连接。', 'The Telegram bot is not connected.');
      renderTelegramPairingUnavailable(status.lastError || status.message);
      return null;
    }
    renderTelegramPairingRequests(requests, {approved: Array.isArray(data.approved)?data.approved:[], watching: Boolean(state.telegramPairingPollDeadline && Date.now() < state.telegramPairingPollDeadline)});
    return requests;
  } catch (error) {
    if (telegramPairingApprovalPending() || generation !== state.telegramPairingPollGeneration) return null;
    if (feedback) state.telegramPairingRefreshError = error.message || text('读取 Telegram 配对状态失败。', 'Failed to read Telegram pairing status.');
    if (!silent && panel && telegramAccountModalActive()) panel.innerHTML = `<div class="channel-inline-status error">${icon('triangle-alert')}<span>${escapeHTML(channelLocalizedMessage(error.message))}</span></div>`;
    applyIcons();
    return null;
  } finally {
    state.telegramPairingPollInFlight = false;
    if (!silent) clearChannelActionLoading('telegram', 'pairing-list');
  }
}

function stopTelegramPairingPoll() {
  if (state.telegramPairingPollTimer) clearTimeout(state.telegramPairingPollTimer);
  state.telegramPairingPollTimer = null;
  state.telegramPairingPollDeadline = 0;
  state.telegramPairingPollAccount = '';
  state.telegramPairingPollGeneration += 1;
}

function startTelegramPairingPoll(account) {
  if (!telegramAccountModalActive() || telegramPairingApprovalPending()) return;
  stopTelegramPairingPoll();
  account = String(account||'default').trim() || 'default';
  state.telegramPairingPollAccount = account;
  state.telegramPairingPollDeadline = Date.now() + 3 * 60 * 1000;
  const generation = state.telegramPairingPollGeneration;
  const poll = async () => {
    if (!telegramAccountModalActive() || generation !== state.telegramPairingPollGeneration || state.telegramPairingPollAccount !== account) return;
    if (Date.now() >= state.telegramPairingPollDeadline) {
      stopTelegramPairingPoll();
      renderTelegramPairingRequests([]);
      return;
    }
    const requests = await refreshTelegramPairing({silent:true, account, generation});
    if (generation !== state.telegramPairingPollGeneration || state.telegramPairingPollAccount !== account) return;
    if (Array.isArray(requests) && requests.length) {
      stopTelegramPairingPoll();
      renderTelegramPairingRequests(requests);
      return;
    }
    const delay = requests === null ? 15000 : 8000;
    state.telegramPairingPollTimer = setTimeout(poll, delay);
  };
  renderTelegramPairingRequests([], {watching:true});
  void poll();
}

function renderTelegramPairingSuccess(account) {
  const panel = document.getElementById('telegramPairingPanel');
  if (!panel || !telegramAccountModalActive()) return;
  panel.innerHTML = `<div class="channel-inline-status success">${icon('check-circle-2')}<span>${text(`账号 ${account} 的私聊配对已成功，现在可以通过 Telegram 使用 OpenClaw。`,`Direct-message pairing for ${account} succeeded. OpenClaw can now be used through Telegram.`)}</span></div>`;
  applyIcons();
}

async function approveTelegramPairing() {
  if (!telegramAccountModalActive() || telegramPairingApprovalPending()
    || isChannelActionLoading('telegram', 'save') || isChannelActionLoading('telegram', 'reconnect')) return;
  const account = formText('telegramPairingAccount') || formText('channelAccount') || 'default';
  const code = formText('telegramPairingCode').toUpperCase();
  if (!/^[A-HJ-NP-Z2-9]{8}$/.test(code)) {
    toast(text('配对码无效','Invalid pairing code'),text('请选择 OpenClaw 返回的 8 位配对码。','Select the 8-character pairing code returned by OpenClaw.'),'warning');
    return;
  }
  // Freeze this dialog until approval finishes. Preserve disabled states so
  // controls which were unavailable before approval stay unavailable afterward.
  stopTelegramPairingPoll();
  setChannelActionLoading('telegram', 'pairing-approve', text('正在批准 Telegram 私聊配对','Approving Telegram direct-message pairing'));
  const controls = [...document.querySelectorAll('#modal button, #modal input, #modal select, #modal textarea')]
    .map(control => ({ control, disabled: control.disabled }));
  controls.forEach(({control}) => { control.disabled = true; });
  const button = document.querySelector('[data-action="approve-telegram-pairing"]');
  const buttonHTML = button?.innerHTML;
  if (button) { button.disabled = true; button.innerHTML = `${icon('loader-circle')}${text('批准中','Approving')}`; applyIcons(); }
  try {
    await apiFetch('/api/v1/openclaw/channels/telegram/pairing/approve', {method:'POST', body:JSON.stringify({account, code})});
    stopTelegramPairingPoll();
    renderTelegramPairingSuccess(account);
    toast(text('Telegram 配对已批准','Telegram pairing approved'),text('该用户现在可以通过机器人接收回复。','The user can now receive replies from the bot.'),'success');
  } catch (error) {
    toast(text('Telegram 配对失败','Telegram pairing failed'),channelLocalizedMessage(error.message),'warning');
  } finally {
    clearChannelActionLoading('telegram', 'pairing-approve');
    controls.forEach(({control, disabled}) => { if (control.isConnected) control.disabled = disabled; });
    if (button?.isConnected) button.innerHTML = buttonHTML;
  }
}

async function loginChannel(channel) {
  if (blockChannelOperation(channel)) return;
  if (isChannelActionLoading(channel, 'bind')) return;
  setChannelActionLoading(channel, 'bind', text('正在调用 OpenClaw 通道登录流程','Calling the OpenClaw channel login flow'));
  const panel=document.getElementById('channelLoginPanel');
  if(panel){panel.innerHTML=`<div class="channel-qr-empty">${icon('loader-circle')}<strong>${text('正在请求 OpenClaw 登录绑定','Requesting OpenClaw login binding')}</strong><span>${text('如果该通道需要扫码或网页确认，成功返回后会在这里展示提示。','If the channel needs QR or web confirmation, the prompt will appear here after success.')}</span></div>`;applyIcons();}
  try {
    const data = await apiFetch(`/api/v1/openclaw/channels/${encodeURIComponent(channel)}/login`, {method:'POST', body:JSON.stringify({account:formText('channelAccount')||'default'})});
    if(panel)panel.innerHTML=renderChannelLoginResult(data);
    toast(text('通道登录请求已提交', 'Channel login request submitted'), channelLocalizedMessage(data.message, '请按 OpenClaw 返回的提示完成登录。', 'Follow the OpenClaw prompt to complete login.'), 'success');
    await loadOpenClawChannels(true);
    await refreshChannelStatus(channel);
  } catch(error) {
    if(panel){panel.innerHTML=`<div class="channel-qr-result error">${icon('triangle-alert')}<span>${escapeHTML(error.message)}</span></div>`;applyIcons();}
    toast(text('通道登录失败', 'Channel login failed'), channelLocalizedMessage(error.message), 'warning');
  } finally {
    clearChannelActionLoading(channel, 'bind');
  }
}

function renderChannelLoginResult(data={}) {
  const rawOutput = String(data.output || data.message || text('OpenClaw 已接收登录请求，请按通道要求完成授权。', 'OpenClaw received the login request; complete authorization as required by the channel.')).trim();
  const output = localizedChannelOutput(rawOutput, data.channel);
  const url = output.match(/https?:\/\/[^\s)）]+/)?.[0] || '';
  return `<div class="channel-qr-content"><div class="channel-qr-meta"><strong>${text('OpenClaw 登录提示', 'OpenClaw login prompt')}</strong><span>${text('账号', 'Account')}: ${escapeHTML(data.account||'default')}</span>${url?`<a class="button small" href="${escapeAttr(url)}" target="_blank" rel="noopener">${icon('external-link')}${text('打开授权地址', 'Open authorization URL')}</a>`:''}</div><pre class="channel-login-output">${escapeHTML(output)}</pre></div>`;
}

function localizedChannelOutput(...args) {
  if(state.lang==='fr'&&typeof args[0]==='string'){
    const translated=A100I18n.channelMessage(args[0].trim(),'fr');
    if(translated!==args[0].trim())return translated;
  }
  const value=localizedChannelOutputBase(...args);
  return state.lang==='fr'?value.split(/(\n+)/).map(line=>A100I18n.channelMessage(line,'fr')).join(''):value;
}
function localizedChannelOutputBase(value, channel = '') {
  const raw = String(value || '').trim();
  if (state.lang === 'zh' || !raw) return raw;
  // Keep URLs, QR blocks and diagnostics intact while translating the
  // human-facing lines emitted by OpenClaw's WeChat/Feishu login flows.
  const mappings = [
    ['正在启动...', 'Starting...'],
    ['用手机微信扫描以下二维码，以继续连接：', 'Scan the QR code below with WeChat to continue:'],
    ['若二维码未能显示或无法使用，你可以访问以下链接以继续：', 'If the QR code is not displayed or cannot be used, open the following link to continue:'],
    ['正在等待操作...', 'Waiting for confirmation...'],
    ['微信登录失败', 'WeChat login failed'],
    ['微信已绑定，OpenClaw 配置已更新', 'WeChat is bound and the OpenClaw configuration was updated'],
    ['微信已绑定，OpenClaw 账号连接已就绪', 'WeChat is bound and the OpenClaw account connection is ready'],
    ['飞书已绑定，OpenClaw 配置和网关已更新', 'Feishu is bound and the OpenClaw configuration and gateway were updated'],
    ['飞书已绑定，OpenClaw 账号连接已就绪', 'Feishu is bound and the OpenClaw account connection is ready'],
    ['请使用飞书移动端扫描二维码并确认授权', 'Use the Feishu mobile app to scan the QR code and confirm authorization'],
    ['Use the Feishu mobile app to scan二维码并确认授权。', 'Use the Feishu mobile app to scan the QR code and confirm authorization.'],
    ['Use the Feishu mobile app to scan二维码并确认授权', 'Use the Feishu mobile app to scan the QR code and confirm authorization'],
    ['等待飞书扫码确认', 'Waiting for Feishu scan confirmation'],
    ['飞书授权已确认，正在写入 OpenClaw 配置', 'Feishu authorization confirmed. Writing the OpenClaw configuration'],
    ['飞书配置已写入，正在重启 OpenClaw 网关', 'Feishu configuration was written. Restarting the OpenClaw gateway'],
    ['飞书配置已写入，正在启动账号连接', 'The Feishu configuration was written. Starting the account connection'],
    ['OpenClaw 正在等待飞书账号连接就绪', 'OpenClaw is waiting for the Feishu account connection to become ready'],
    ['OpenClaw 网关已重启，正在等待飞书账号连接就绪', 'The OpenClaw gateway restarted. Waiting for the Feishu account connection to become ready'],
    ['二维码已过期，请重新生成', 'The QR code expired. Generate a new one.'],
    ['请使用微信扫描二维码确认登录', 'Scan the QR code with WeChat to confirm login'],
    ['请使用微信扫描下方二维码并确认登录。', 'Scan the QR code below with WeChat and confirm login.'],
    ['二维码已过期，请重新生成', 'The QR code expired. Generate a new one.'],
  ];
  let translated = raw;
  for (const [zh, en] of mappings) translated = translated.split(zh).join(en);
  return translated.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();
}

function installChannel(channel) {
  if (blockChannelOperation(channel, { requireEnabled: false })) return;
  if (isChannelActionLoading(channel, 'install')) return;
  const info = (state.openClawChannels||[]).find(item=>item.id===channel);
  const packageSpec = info?.installSpec || '';
  if (packageSpec && String(info?.origin || '') !== 'bundled') {
    openModal({
      title: text(`安装 ${localizedChannelName(info||{id:channel})} 通道`,`Install ${localizedChannelName(info||{id:channel})} channel`),
      eyebrow: `OpenClaw / ${channel}`,
      body: `<div class="form-field"><label>${text('OpenClaw 6.8 官方安装包','Official OpenClaw 6.8 package')}</label><div class="input readonly-field">${escapeHTML(packageSpec)}</div><small>${text('安装包由随包 OpenClaw 官方目录固定提供。安装完成后会自动复核目标通道、插件 ID 和启用状态。','The package is pinned to the bundled OpenClaw catalog. The target channel, plugin ID and enabled state are verified after installation.')}</small></div>`,
      footer: `<button class="button" data-action="close-modal">${text('取消','Cancel')}</button><button class="button primary" data-action="confirm-channel-install" data-channel="${escapeAttr(channel)}">${icon('package-plus')}${text('安装并复核','Install and verify')}</button>`,
    });
    return;
  }
  openModal({
    title: text(`启用 ${localizedChannelName(info||{id:channel})} 通道`,`Enable ${localizedChannelName(info||{id:channel})} channel`),
    eyebrow: `OpenClaw / ${channel}`,
      body: `<p>${text('这是随包 OpenClaw 6.8 的内置通道。A100 只会调用 OpenClaw 启用或停用并复核，不会安装其他插件。','This channel is bundled with OpenClaw 6.8. A100 will only ask OpenClaw to enable or disable and verify it; no plugin is installed.')}</p>`,
    footer: `<button class="button" data-action="close-modal">${text('取消','Cancel')}</button><button class="button primary" data-action="confirm-channel-install" data-channel="${escapeAttr(channel)}">${icon('power')}${text('启用并复核','Enable and verify')}</button>`,
  });
}

async function executeChannelInstall(channel, packageSpec, triggerButton) {
  if (blockChannelOperation(channel, { requireEnabled: false })) return;
  if (isChannelActionLoading(channel, 'install')) return;
  setChannelActionLoading(channel, 'install', text('正在安装并复核 OpenClaw 通道插件','Installing and verifying the OpenClaw channel plugin'));
  if (triggerButton) {
    triggerButton.disabled = true;
    triggerButton.innerHTML = `${icon('loader-circle')}${text('安装中','Installing')}`;
    applyIcons();
  }
  try {
    const data = await apiFetch(`/api/v1/openclaw/channels/${encodeURIComponent(channel)}/install`, {method:'POST', body:JSON.stringify({packageSpec})});
    // Reflect the verified install response immediately. A subsequent catalog
    // read may take longer while OpenClaw reloads extensions, so users still
    // get a usable "configure/bind" action as soon as installation succeeds.
    const installedAt = new Date().toISOString();
    state.openClawChannels = (state.openClawChannels || []).map(item => item.id === channel ? {
      ...item,
      installed: true,
      enabled: data.enabled !== false,
      origin: data.origin || item.origin || 'installed',
      pluginId: data.pluginId || item.pluginId,
      status: data.status === 'loaded' || data.enabled !== false ? 'installed' : (data.status || 'installed'),
      installVerifiedAt: installedAt,
    } : item);
    toast(text('通道安装完成','Channel installed'), channelLocalizedMessage(data.message, 'OpenClaw 通道插件已安装并启用。现在可以继续配置绑定。','The OpenClaw channel plugin was installed and enabled. You can configure it now.'), 'success');
    clearChannelActionLoading(channel, 'install');
    closeModal();
    renderPage();
    // Update from OpenClaw in the background. Keep the verified result visible
    // if the CLI catalog is temporarily slower than plugin activation.
    void loadOpenClawChannels(true).then(items => {
      const refreshed = (items || []).find(item => item.id === channel);
      if (refreshed?.installed) renderPage();
    });
  } catch(error) {
    toast(text('通道安装失败','Channel install failed'), error.message, 'warning');
    if (triggerButton) {
      triggerButton.disabled = false;
      triggerButton.innerHTML = `${icon('package-plus')}${text('安装并复核', 'Install and verify')}`;
      applyIcons();
    }
  } finally {
    clearChannelActionLoading(channel, 'install');
  }
}

async function uninstallChannel(channel) {
  const info = (state.openClawChannels||[]).find(item=>item.id===channel);
  const bundled = String(info?.origin || '') === 'bundled';
  if (!window.confirm(text(`确定${bundled ? '停用' : '卸载'} ${localizedChannelName(info||{id:channel})} 通道吗？内置通道会停用，外部通道会从 OpenClaw 插件目录卸载。`, `${bundled ? 'Disable' : 'Uninstall'} the ${localizedChannelName(info||{id:channel})} channel? Bundled channels will be disabled; external plugins will be removed from OpenClaw.`))) return;
  if (isChannelActionLoading(channel, 'uninstall')) return;
  setChannelActionLoading(channel, 'uninstall', text('正在卸载并复核 OpenClaw 通道插件', 'Uninstalling and verifying the OpenClaw channel plugin'));
  try {
    const data = await apiFetch(`/api/v1/openclaw/channels/${encodeURIComponent(channel)}/uninstall`, {method:'POST', body:'{}'});
    toast(text('通道处理完成','Channel updated'), channelLocalizedMessage(data.message, 'OpenClaw 通道状态已更新。','The OpenClaw channel state was updated.'), 'success');
    clearChannelActionLoading(channel, 'uninstall');
    await loadOpenClawChannels(true);
  } catch(error) {
    toast(text('通道卸载失败','Channel uninstall failed'), channelLocalizedMessage(error.message), 'warning');
  } finally {
    clearChannelActionLoading(channel, 'uninstall');
  }
}

async function toggleChannelEnabled(channel) {
  const info = (state.openClawChannels||[]).find(item=>item.id===channel);
  const enabled = !Boolean(info?.enabled);
  // Both transitions change the managed channel lifecycle. Keep this runtime
  // guard aligned with the disabled control in case an old page is clicked.
  if (blockChannelOperation(channel, { requireEnabled: false })) return;
  if (isChannelActionLoading(channel, 'toggle')) return;
  setChannelActionLoading(channel, 'toggle', enabled ? text('正在启用 OpenClaw 内置通道','Enabling bundled OpenClaw channel') : text('正在停用 OpenClaw 内置通道','Disabling bundled OpenClaw channel'));
  try {
    const path = `/api/v1/openclaw/channels/${encodeURIComponent(channel)}/enabled`;
    const request = () => apiFetch(path, {method:'POST', body:JSON.stringify({enabled})});
    try {
      await request();
    } catch (error) {
      // Gateway restarts and slow ARM startup can briefly return a transient
      // readiness/operation error. Retry once after the Gateway has settled;
      // the mutation is idempotent.
	      if (!['OPENCLAW_STARTING', 'OPENCLAW_RESTARTING', 'OPENCLAW_TIMEOUT', 'OPENCLAW_COMMAND_FAILED', 'CHANNEL_OPERATION_BUSY'].includes(error.code)) throw error;
      await new Promise(resolve => window.setTimeout(resolve, 3000));
      await request();
    }
    state.openClawChannels = (state.openClawChannels || []).map(item => item.id === channel ? {
      ...item,
      enabled,
      installed: true,
      status: enabled ? 'bundled' : 'disabled',
      origin: item.origin || 'bundled',
      running: enabled,
    } : item);
    renderPage();
    toast(enabled ? text('通道已启用', 'Channel enabled') : text('通道已停用', 'Channel disabled'), text('OpenClaw 内置通道状态已更新。', 'The bundled OpenClaw channel state was updated.'), 'success');
    await loadOpenClawChannels(true);
  } catch(error) {
    toast(enabled ? text('启用失败', 'Enable failed') : text('停用失败', 'Disable failed'), error.message, 'warning');
  } finally {
    clearChannelActionLoading(channel, 'toggle');
  }
}

async function deleteChannelBinding(channel, account) {
  const info = (state.openClawChannels||[]).find(item=>item.id===channel);
  const targetAccount = String(account || info?.account || 'default').trim();
  if (!window.confirm(text(`确定删除 ${info?.name || channel} 的账号 ${targetAccount} 吗？`, `Delete account ${targetAccount} for ${info?.name || channel}?`))) return;
  try {
    await apiFetch(`/api/v1/openclaw/channels/${encodeURIComponent(channel)}/accounts/${encodeURIComponent(targetAccount)}`, { method: 'DELETE' });
    await loadOpenClawChannels(true);
    renderPage();
    toast(text('绑定已删除', 'Binding deleted'), targetAccount, 'success');
  } catch (error) {
    toast(text('删除绑定失败', 'Failed to delete binding'), error.message, 'warning');
  }
}

function renderSystemSettings() {
  const health = state.systemHealth;
  const rows = [
    [text('运行环境', 'Runtime'),health?.runtime?`${health.runtime.os} / ${health.runtime.archLabel || String(health.runtime.arch || '').replace(/64$/i, '').toUpperCase()}`:text('正在读取', 'Loading'),'cpu',Boolean(health?.runtime)],
  ];
  const renderedRows = rows.map(([name,value,iconName,ok])=>{
    return `<div class="setting-row"><span class="setting-icon">${icon(iconName)}</span><div class="setting-copy"><strong>${name}</strong><span>${escapeHTML(value)}</span></div>${badge(ok?'Active':'Review')}</div>`;
  }).join('');
  const website = String(state.branding?.supportWebsite || '').trim();
  const email = String(state.branding?.supportEmail || '').trim();
  const copyTitle = text('复制', 'Copy');
  const hoverHint = text('悬浮后可复制', 'Hover to copy');
  const websiteRow = website ? `<div class="support-contact" title="${escapeAttr(hoverHint)}"><span>${text('网站','Website')}：</span><a href="${escapeAttr(website)}" target="_blank" rel="noopener">${escapeHTML(website)}</a><button class="table-icon support-copy" data-action="copy-support-contact" data-value="${escapeAttr(website)}" data-label="${text('网站','Website')}" title="${escapeAttr(copyTitle)}" aria-label="${escapeAttr(copyTitle)}">${icon('copy')}</button></div>` : '';
  const emailRow = email ? `<div class="support-contact" title="${escapeAttr(hoverHint)}"><span>${text('邮箱','Email')}：</span><span>${escapeHTML(email)}</span><button class="table-icon support-copy" data-action="copy-support-contact" data-value="${escapeAttr(email)}" data-label="${text('邮箱','Email')}" title="${escapeAttr(copyTitle)}" aria-label="${escapeAttr(copyTitle)}">${icon('copy')}</button></div>` : '';
  const contactRows = `${websiteRow}${emailRow}`;
  return `<section class="panel"><header class="panel-head"><div><h3>⚙️ ${text('系统信息', 'System Info')}</h3><p>${text('查看运行环境信息。', 'View runtime information.')}</p></div>${refreshButton('refresh-openclaw-system',text('刷新','Refresh'))}</header>${renderedRows}<div class="setting-row"><span class="setting-icon">${icon('phone')}</span><div class="setting-copy"><strong>${text('联系我们','Contact us')}</strong>${contactRows}</div></div></section>`;
}

function wirePageSpecific() {
  document.getElementById('channelSearch')?.addEventListener('input', e => { state.channelSearch=e.target.value; refreshChannelSearchResults(); });
}

function openModal({ title, eyebrow='AI Assistant', body, footer='', wide=false, context=null, dismissOnBackdrop=true }) {
  if (!document.getElementById('drawerBackdrop').hidden) closeDrawer();
  state.modalContext = context;
  state.modalDismissOnBackdrop = dismissOnBackdrop;
  document.getElementById('modalTitle').textContent = title;
  document.getElementById('modalEyebrow').textContent = eyebrow;
  document.getElementById('modalBody').innerHTML = body;
  document.getElementById('modalFooter').innerHTML = footer;
  document.getElementById('modal').classList.toggle('wide', wide);
  document.getElementById('modalBackdrop').hidden = false;
  syncOverlayScroll();
  applyIcons();
  applyEnglishUI(document.getElementById('modal'));
}

function syncOverlayScroll() {
  const modalOpen = !document.getElementById('modalBackdrop').hidden;
  const drawerOpen = !document.getElementById('drawerBackdrop').hidden;
  document.body.style.overflow = modalOpen || drawerOpen ? 'hidden' : '';
}
function channelQRCloseWarning() {
  if (state.modalContext?.kind !== 'channel-qr') return '';
  if (!state.channelQR?.sessionId) return '';
  const status = String(state.channelQR?.status || '').toLowerCase();
  if (status === 'success' || status === 'error' || status === 'expired') return '';
  if (status === 'connecting' || status === 'finalizing' || Boolean(state.channelQR?.finalizing)) {
    if (state.modalContext.channel === 'openclaw-weixin') {
      return text(
        '微信扫码授权已确认，OpenClaw 正在完成配置和账号连接。现在关闭会取消本次后台收尾，确定关闭吗？',
        'WeChat authorization is confirmed and OpenClaw is completing configuration and account connection. Closing now cancels this background finalization. Close anyway?',
      );
    }
    return text(
      '扫码授权已确认，OpenClaw 正在完成配置和账号连接。建议等待绑定成功后再关闭；现在关闭将无法看到最终结果，但不会中断后台处理。确定关闭吗？',
      'The QR authorization is confirmed and OpenClaw is completing configuration and account connection. We recommend waiting for binding to succeed. Closing now hides the final result but does not interrupt background processing. Close anyway?',
    );
  }
  return text(
    '当前通道尚未绑定成功。现在关闭可能导致本次二维码失效，之后可能需要重新生成并扫码。确定关闭吗？',
    'This channel has not been bound successfully. Closing now may invalidate this QR code, and you may need to generate and scan a new one. Close anyway?',
  );
}

function requestCloseModal() {
  if (!confirmMemoryDiscard()) return false;
  if (state.modalContext?.kind === 'web-search' && state.webSearchBusy) return false;
  if (['long-memory','memory-editor','memory-files'].includes(state.modalContext?.kind) && memoryBusy()) return false;
  if (telegramAccountModalActive() && telegramPairingApprovalPending()) return false;
  if (state.upgradeImportPending) return false;
  if(state.upgradeInstallPending)return false;
  if (state.modalContext?.kind === 'channel-account' && state.modalContext.channel === 'wecom' && isChannelActionLoading('wecom', 'save')) {
    toast(
      text('企业微信验证进行中', 'WeCom validation in progress'),
      text('正在保存配置并验证企业微信连接，请等待完成后再关闭窗口。', 'The WeCom configuration is being saved and validated. Wait for it to finish before closing this window.'),
      'warning',
    );
    return false;
  }
  const warning = channelQRCloseWarning();
  if (warning && !window.confirm(warning)) return false;
  closeModal();
  return true;
}

function cancelPendingWhatsAppQR(session) {
  if (!session?.sessionId || session.status !== 'pending' || session.finalizing) return Promise.resolve();
  const request = apiFetch(`/api/v1/openclaw/channels/whatsapp/login/${encodeURIComponent(session.sessionId)}/cancel`, {
    method: 'POST', body: '{}',
  }).catch(() => null);
  const tracked = request.finally(() => {
    if (state.whatsappQRCancelPromise === tracked) state.whatsappQRCancelPromise = null;
  });
  state.whatsappQRCancelPromise = tracked;
  return tracked;
}

function cancelPendingChannelQR(channel, session) {
  const status = String(session?.status || '').toLowerCase();
  if (channel !== 'openclaw-weixin' || !session?.sessionId || !['pending', 'connecting', 'finalizing'].includes(status)) return Promise.resolve();
  const request = apiFetch(`/api/v1/openclaw/channels/${encodeURIComponent(channel)}/login/${encodeURIComponent(session.sessionId)}/cancel`, {
    method: 'POST', body: '{}',
  }).catch(() => null);
  const tracked = request.finally(() => {
    if (state.weixinQRCancelPromise === tracked) state.weixinQRCancelPromise = null;
  });
  state.weixinQRCancelPromise = tracked;
  return tracked;
}

function closeModal() {
  if (state.modalContext?.kind === 'web-search') state.webSearchDraft = null;
  if (['long-memory','memory-editor','memory-files'].includes(state.modalContext?.kind)){state.longMemoryDraft=null;state.memoryEdit=null;state.memoryOverview=null;state.memoryFiles=null;}
  const closedQRChannel = state.modalContext?.kind === 'channel-qr' ? state.modalContext.channel : '';
  const closedTelegramAccount = state.modalContext?.kind === 'channel-account' && state.modalContext.channel === 'telegram';
  const pendingWeixinQR = closedQRChannel === 'openclaw-weixin' ? { ...(state.channelQR || {}) } : null;
  const pendingWhatsAppQR = closedQRChannel === 'whatsapp' ? { ...(state.channelQR || {}) } : null;
  stopChannelQRPoll();
  if (closedTelegramAccount) stopTelegramPairingPoll();
  state.modalContext = null;
  state.modalDismissOnBackdrop = true;
  state.channelQR = null;
  state.channelQRStartedAt = 0;
  state.activeAgentChatID='';
  state.mailAgentSetupDraft=null;
  clearModelDraftAPIKey();
  document.getElementById('modalBackdrop').hidden = true;
  syncOverlayScroll();
  cancelPendingChannelQR('openclaw-weixin', pendingWeixinQR);
  cancelPendingWhatsAppQR(pendingWhatsAppQR);
  if (closedQRChannel) void loadOpenClawChannels(true).catch(()=>null);
}
function closeDrawer() { document.getElementById('drawerBackdrop').hidden = true; syncOverlayScroll(); }

function formFooter(primary='保存', action='save-form') { return `<button class="button ghost" data-action="close-modal">取消</button><button class="button primary" data-action="${action}">${icon('check')}${primary}</button>`; }
function inputField(label, value='', required=false, full=false, type='text', id='') { return `<div class="form-field ${full?'full':''}"><label>${label}${required?' <span class="required">*</span>':''}</label><input class="input" ${id?`id="${id}"`:''} type="${type}" value="${escapeAttr(value)}"></div>`; }
function emailInputField(label, value='', required=false, id='') { return `<div class="form-field"><label for="${escapeAttr(id)}">${label}${required?' <span class="required">*</span>':''}</label><input class="input" id="${escapeAttr(id)}" type="text" inputmode="email" autocomplete="email" spellcheck="false" value="${escapeAttr(value)}"></div>`; }
function portInputField(label, value='', required=false, id='') { return `<div class="form-field"><label for="${escapeAttr(id)}">${label}${required?' <span class="required">*</span>':''}</label><input class="input" id="${escapeAttr(id)}" type="text" inputmode="numeric" pattern="[0-9]{1,5}" maxlength="5" autocomplete="off" spellcheck="false" value="${escapeAttr(value)}"></div>`; }
function bindPortInput(id) {
  const input=document.getElementById(id);
  if (!input) return;
  input.addEventListener('beforeinput', event => {
    if (event.inputType?.startsWith('delete') || event.inputType?.startsWith('history')) return;
    if (event.data && !/^[0-9]+$/.test(event.data)) event.preventDefault();
  });
  input.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key.length === 1 && !/[0-9]/.test(event.key)) event.preventDefault();
  });
  input.addEventListener('paste', event => {
    const value=event.clipboardData?.getData('text') || '';
    if (!/^[0-9]+$/.test(value)) event.preventDefault();
  });
  input.addEventListener('input', () => {
    const normalized=input.value.replace(/[^0-9]/g,'').slice(0,5);
    if (input.value !== normalized) input.value=normalized;
  });
}
function secretInputField(label, id, value='') { return `<div class="form-field"><label>${label}</label><div class="mailbox-password-input"><input class="input" id="${escapeAttr(id)}" type="password" autocomplete="new-password" value="${escapeAttr(value)}"><button type="button" class="mailbox-password-toggle" data-action="toggle-mail-secret" data-target="${escapeAttr(id)}" title="${text('当前已隐藏，点击显示原文','Hidden. Show plaintext')}" aria-label="${text('当前已隐藏，点击显示原文','Hidden. Show plaintext')}">${icon('eye-off')}</button></div></div>`; }
function toggleSecretVisibility(button, target) {
  const input=document.getElementById(target);
  if (!input) return;
  input.type=input.type==='password'?'text':'password';
  const hidden=input.type==='password';
  button.innerHTML=icon(hidden?'eye-off':'eye');
  button.title=hidden?text('当前已隐藏，点击显示原文','Hidden. Show plaintext'):text('当前已显示，点击隐藏原文','Visible. Hide plaintext');
  button.setAttribute('aria-label',button.title);
  applyIcons();
}
function selectField(label, options, full=false, id='', selected='') {
  return `<div class="form-field ${full?'full':''}"><label>${label}</label><select class="select" ${id?`id="${id}"`:''}>${options.map(option => {
    const value = typeof option === 'object' ? option.value : option;
    const text = typeof option === 'object' ? option.label : option;
    return `<option value="${escapeAttr(value)}" ${String(value)===String(selected)?'selected':''}>${escapeHTML(text)}</option>`;
  }).join('')}</select></div>`;
}
function formText(id) { return document.getElementById(id)?.value.trim() || ''; }
function formatBytes(value) {
  const bytes=Number(value||0);
  if(bytes<1024)return `${bytes} B`;
  if(bytes<1024*1024)return `${(bytes/1024).toFixed(1)} KB`;
  if(bytes<1024*1024*1024)return `${(bytes/1024/1024).toFixed(1)} MB`;
  return `${(bytes/1024/1024/1024).toFixed(1)} GB`;
}

function formatAttachmentSize(size=0) {
  const value = Number(size || 0);
  if (!value) return '';
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value/1024).toFixed(1)} KB`;
  return `${(value/1024/1024).toFixed(1)} MB`;
}

function isImageAttachment(attachment={}) {
  return String(attachment.mime || '').startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp)$/i.test(String(attachment.name || ''));
}

function renderMessageAttachments(message={}) {
  const attachments = Array.isArray(message.attachments) ? message.attachments : [];
  if (!attachments.length) return '';
  const rawStatus = message.attachmentStatus || '已随消息提交';
  const status = state.lang==='fr'?A100I18n.translate(rawStatus,'fr'):rawStatus;
  return `<div class="message-attachments">${attachments.map(attachment=>{
    const meta = [attachment.mime, formatAttachmentSize(attachment.size)].filter(Boolean).join(' · ');
    if (isImageAttachment(attachment) && attachment.previewUrl) {
      return `<figure class="message-attachment image-attachment"><img src="${escapeAttr(attachment.previewUrl)}" alt="${escapeAttr(attachment.name || text('图片附件','Image attachment'))}"><figcaption><strong data-user-content>${escapeHTML(attachment.name || text('图片附件','Image attachment'))}</strong>${meta?`<small>${escapeHTML(meta)}</small>`:''}</figcaption></figure>`;
    }
    return `<div class="message-attachment file-attachment">${icon('paperclip')}<span><strong data-user-content>${escapeHTML(attachment.name || text('附件','Attachment'))}</strong>${meta?`<small>${escapeHTML(meta)}</small>`:''}</span></div>`;
  }).join('')}<div class="attachment-status">${icon(message.attachmentStatus==='发送失败'?'triangle-alert':'check-circle-2')}${escapeHTML(status)}</div></div>`;
}

function renderMailDrafts() {
  return state.mailPendingDrafts.map(draft => {
    const busy = draft.sending || state.mailDraftActions.has(draft.id);
    const expired = Date.parse(draft.expiresAt) <= Date.now();
    const field = (label, value) => `<div><strong>${label}</strong><span>${escapeHTML(value || text('无','None'))}</span></div>`;
    return `<section class="mail-draft-card" data-mail-draft="${escapeAttr(draft.id)}"><h3>${text('邮件草稿 · 尚未发送','Email draft · Not sent')}</h3><div class="mail-draft-fields">${field(text('发件人','From'),draft.from)}${field(text('收件人','To'),(draft.to||[]).join(', '))}${field(text('抄送','Cc'),(draft.cc||[]).join(', '))}${field(text('主题','Subject'),draft.subject)}</div><div class="mail-draft-body" data-user-content>${escapeHTML(draft.body||'')}</div><div class="mail-draft-fields">${field(text('附件','Attachments'),(draft.attachments||[]).map(a=>a.name).join(', '))}</div><p>${expired?text('草稿已过期，请重新起草。','This draft has expired. Create a new draft.'):text('请核对草稿。只有点击“确认发送”后才会发送；如需修改，请在聊天中说明并重新起草。','Review the draft. It will be sent only after you click Confirm send. To change it, describe your changes in chat and create a new draft.')}</p><div class="inline-actions"><button class="button primary" data-action="confirm-mail-draft" data-id="${escapeAttr(draft.id)}"${busy||expired||state.agentChatPending.mail_reader?' disabled':''}>${busy?text('处理中…','Processing…'):text('确认发送','Confirm send')}</button><button class="button" data-action="cancel-mail-draft" data-id="${escapeAttr(draft.id)}"${busy?' disabled':''}>${text('暂不发送','Do not send')}</button></div></section>`;
  }).join('');
}
async function loadMailDrafts() {
  const request = ++state.mailDraftsRequest;
  try {
    const result = await apiFetch('/api/v1/mail-agent/drafts');
    if (request !== state.mailDraftsRequest) return;
    state.mailPendingDrafts = result.drafts || [];
    refreshMailAgentChat();
  } catch (error) {
    if (request === state.mailDraftsRequest && state.modalContext?.kind === 'mail-agent') {
      toast(text('草稿读取失败','Unable to load drafts'),error.message,'warning');
    }
  }
}
async function actOnMailDraft(id, send) {
  if (!id || state.mailDraftActions.has(id)) return;
  const draft = state.mailPendingDrafts.find(item=>item.id===id);
  if (!draft || draft.sending || (send && state.agentChatPending.mail_reader)) return;
  state.mailDraftActions.add(id);
  refreshMailAgentChat();
  try {
    const result = await apiFetch(`/api/v1/mail-agent/drafts/${encodeURIComponent(id)}${send?'/send':''}`,send?{method:'POST',body:JSON.stringify({confirmed:true})}:{method:'DELETE'});
    if (send && result.sent !== true) {
      throw new Error(text('发送结果尚未确认，请先核实收件情况，避免重复发送。','The send result is not confirmed. Check whether the email was received before sending again.'));
    }
    // Discard pending reads taken before the mutation and remove all revisions
    // acknowledged by the server, while retaining unrelated pending emails.
    ++state.mailDraftsRequest;
    const removed = new Set([id, ...(result.removedDraftIds || [])]);
    state.mailPendingDrafts = state.mailPendingDrafts.filter(item=>!removed.has(item.id));
    const sentNote = text('发件服务器已接收。实际送达以收件方收信情况为准，请勿重复发送。','Accepted by the outgoing mail server. Delivery to the recipient is not yet confirmed. Please do not resend.');
    if (send && result.sent) {
      const history = state.agentChats.mail_reader || (state.agentChats.mail_reader=[]);
      const sentMessage = [text('✅ 邮件已发送','✅ Email sent'),`${text('收件人：','To: ')}${(draft.to || []).join(', ')}`,`${text('主题：','Subject: ')}${draft.subject || ''}`,sentNote].join('\n');
      history.push({role:'agent',text:sentMessage,time:formatLocalizedTime(new Date().toISOString())});
    }
    toast(send?text('邮件已发送','Email sent'):text('已取消发送','Send cancelled'),send?sentNote:text('草稿已移除，没有发送邮件。','The draft was removed. No email was sent.'),'success');
  } catch (error) {
    toast(send?text('发送未完成','Send did not complete'):text('取消失败','Unable to cancel'),error.message,'warning');
  } finally {
    state.mailDraftActions.delete(id);
    await loadMailDrafts();
    refreshMailAgentChat();
  }
}

function renderMailMessage(message) { const user=message.role==='user'; return `<div class="message-row ${user?'user':''}"><div class="message ${user?'user':message.error?'error':''}">${escapeHTML(message.text||'').replace(/\n/g,'<br>')}${renderMessageAttachments(message)}<time>${escapeHTML(message.time||'')}</time></div></div>`; }
function renderMailAgentChatBody() {
  const id='mail_reader', messages=state.agentChats[id]||[], busy=Boolean(state.agentChatPending[id]), historyLoading=Boolean(state.agentChatHistoryLoading[id]), selected=agentSelectedModel(id), defaultModel=currentDefaultModelKey();
  const interactionsDisabled=historyLoading ? ' disabled' : '';
  const attachments=(state.chatAttachmentsByAgent?.[id]||[]).map((attachment,index)=>`<span class="composer-attachment-item">${isImageAttachment(attachment)&&attachment.previewUrl?`<img src="${escapeAttr(attachment.previewUrl)}" alt="${escapeAttr(attachment.name||text('图片附件','Image attachment'))}">`:icon('paperclip')}<strong data-user-content>${escapeHTML(attachment.name||text('附件','Attachment'))}</strong><small>${escapeHTML(state.lang==='fr'?A100I18n.translate(attachment.status||text('待发送','Ready to send'),'fr'):(attachment.status||text('待发送','Ready to send')))}</small><button class="table-icon" data-action="remove-mail-chat-attachment" data-index="${index}" title="${text('移除附件','Remove attachment')}">${icon('x')}</button></span>`).join('');
  const options=chatModelOptions(defaultModel).map(m=>`<option value="${escapeAttr(m.key)}" ${selected===m.key?'selected':''}>${escapeHTML(m.name)} · ${escapeHTML(m.key)}</option>`).join('');
  const hint=state.openClawModelsLoading?`<div class="chat-model-loading"><span class="secondary-text">${text('正在读取 OpenClaw 已配置模型...','Loading configured OpenClaw models...')}</span></div>`:(!isCurrentDefaultModelUsable()&&!options?`<div class="chat-model-loading"><span class="secondary-text">${text('暂无可用模型，请先到模型设置配置并测试。','No model is available. Configure and test one in Model settings first.')}</span></div>`:'');
  const quick=[text('查看未读邮件','View unread mail'),text('搜索并总结邮件','Search and summarize mail'),text('起草邮件','Draft an email')].map(v=>`<button ${(busy||historyLoading)?'disabled':''} data-action="mail-chat-quick" data-prompt="${escapeAttr(v)}">${escapeHTML(v)}</button>`).join('');
  const status=historyLoading
    ? text('正在读取历史消息…','Loading message history…')
    : busy ? text('正在处理邮件请求…','Processing mail request…') : '';
  return `<section class="chat-main mail-agent-chat"><header class="chat-head"><span class="mail-agent-session-label">${text('当前会话','Current session')}</span></header><div class="chat-messages" id="mailChatMessages"><div class="message-row"><div class="message">${text('已连接邮箱智能体，可以开始处理邮件。','Email Agent is connected and ready to process mail.')}<time>${text('当前会话','Current session')}</time></div></div>${historyLoading?`<div class="chat-history-loading">${icon('loader-circle')}${text('正在读取历史消息…','Loading message history…')}</div>`:''}${messages.map(renderMailMessage).join('')}${renderMailDrafts()}</div><div class="chat-status" aria-live="polite">${status}</div><div class="chat-composer"><div id="mailChatAttachmentList" class="chat-attachments composer-attachments">${attachments}</div><div class="chat-compose-tools"><div class="chat-attachment-tools"><button class="icon-button" data-action="choose-mail-chat-image" title="${text('上传图片','Upload image')}" aria-label="${text('上传图片','Upload image')}"${interactionsDisabled}>${icon('image-up')}</button><button class="icon-button" data-action="choose-mail-chat-file" title="${text('上传文件','Upload file')}" aria-label="${text('上传文件','Upload file')}"${interactionsDisabled}>${icon('file-up')}</button></div><span class="chat-compose-spacer"></span><label class="chat-model-picker"><span>${text('模型','Model')}</span><select class="select" id="mailChatModelSelect"${interactionsDisabled}><option value="">${text('使用默认模型','Use default model')}${defaultModel?`（${escapeHTML(defaultModel)}）`:''}</option>${options}</select></label><input id="mailChatImageInput" type="file" accept="image/*" hidden><input id="mailChatFileInput" type="file" hidden></div>${hint}<div class="chat-input-row"><textarea class="textarea" id="mailChatInput" maxlength="32768" rows="2"${interactionsDisabled} placeholder="${text('向邮箱智能体发送消息，开始使用相关功能','Message Email Agent to get started')}">${escapeHTML(state.mailAgentChatDraft||'')}</textarea><button class="icon-button chat-send ${busy?'chat-stop':''}" data-action="${busy?'stop-mail-chat':'send-mail-chat'}" title="${busy?text('停止当前请求','Stop request'):text('发送消息','Send message')}" aria-label="${busy?text('停止当前请求','Stop request'):text('发送消息','Send message')}"${historyLoading&&!busy?' disabled':''}>${icon(busy?'square':'send')}</button></div><div class="chat-quick-prompts inline">${quick}</div></div></section>`;
}
function latestMailAgentUserMessage(){const history=state.agentChats.mail_reader||[];for(let index=history.length-1;index>=0;index--){const message=history[index];if(message?.role==='user'&&String(message.text||'').trim())return message.text}return ''}
function wireMailAgentChat(){const input=document.getElementById('mailChatInput');input?.addEventListener('input',()=>{state.mailAgentChatDraft=input.value});input?.addEventListener('keydown',e=>{if(e.key==='ArrowUp'&&!e.shiftKey&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!input.value&&input.selectionStart===0&&input.selectionEnd===0){const previous=latestMailAgentUserMessage();if(previous){e.preventDefault();state.mailAgentChatDraft=previous;input.value=previous;input.setSelectionRange(previous.length,previous.length)}return}if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();void sendMailAgentMessage()}});input?.addEventListener('paste',e=>{const items=[...(e.clipboardData?.items||[])];const imageItem=items.find(item=>item.kind==='file'&&item.type.startsWith('image/'));const image=imageItem?.getAsFile()||[...(e.clipboardData?.files||[])].find(file=>file.type.startsWith('image/'));if(image){e.preventDefault();void uploadMailChatAttachment(image)}});document.getElementById('mailChatModelSelect')?.addEventListener('change',e=>{const v=normalizeAgentMessageModel(e.target.value);if(v)state.agentModelSelections.mail_reader=v;else delete state.agentModelSelections.mail_reader});document.getElementById('mailChatImageInput')?.addEventListener('change',e=>void uploadMailChatAttachment(e.target.files?.[0]));document.getElementById('mailChatFileInput')?.addEventListener('change',e=>void uploadMailChatAttachment(e.target.files?.[0]));input?.focus();const box=document.getElementById('mailChatMessages');if(box)box.scrollTop=box.scrollHeight}
async function uploadMailChatAttachment(file){if(!file)return;if(file.size>25*1024*1024){toast(text('附件过大','Attachment too large'),text('单个附件不能超过 25 MB。','Each attachment must be 25 MB or smaller.'),'warning');return}const form=new FormData();form.append('file',file);try{const data=await apiFetch('/api/v1/assistant/attachments',{method:'POST',body:form}),attachment=data.attachment||{};attachment.localId=`att-${Date.now()}-${Math.random().toString(16).slice(2)}`;attachment.previewUrl=file.type.startsWith('image/')?URL.createObjectURL(file):'';attachment.status=text('已上传到 A100，待随消息发送','Uploaded to A100, ready to send');if(!state.chatAttachmentsByAgent.mail_reader)state.chatAttachmentsByAgent.mail_reader=[];state.chatAttachmentsByAgent.mail_reader.push(attachment);refreshMailAgentChat()}catch(error){toast(text('附件上传失败','Attachment upload failed'),error.message,'warning')}}
function refreshMailAgentChat(){const modalContext=state.modalContext;if(document.getElementById('modalBackdrop')?.hidden||modalContext?.kind!=='mail-agent')return;const input=document.getElementById('mailChatInput');if(input)state.mailAgentChatDraft=input.value;const body=document.getElementById('modalBody');if(!body)return;body.innerHTML=renderMailAgentChatBody();applyIcons();wireMailAgentChat()}
async function loadMailAgentHistory(){
  const id='mail_reader';
  if(state.agentChatHistoryLoaded[id]||state.agentChatHistoryLoading[id])return;
  state.agentChatHistoryLoading[id]=true;
  refreshMailAgentChat();
  try{
    const d=await apiFetch('/api/v1/mail-agent/history');
    const persisted=(d.messages||[]).map(m=>({role:m.role==='user'?'user':'agent',text:m.text||'',time:formatLocalizedTime(m.createdAt||new Date().toISOString())}));
    // Sending is disabled while history is read. Retain any locally queued
    // message as a final safeguard if a request was already in flight.
    const current=state.agentChats[id]||[];
    const localPending=current.filter(message=>message?.mailRequestID);
    state.agentChats[id]=persisted.concat(localPending);
  }catch(error){
    toast(text('历史消息读取失败','Unable to load message history'),error.message,'warning');
  }finally{
    state.agentChatHistoryLoading[id]=false;
    state.agentChatHistoryLoaded[id]=true;
    refreshMailAgentChat();
  }
}
// Keep the current non-secret account draft attached to follow-up setup
// messages. The backend merges it with newly recognized fields and returns
// the updated draft for the same account.
function redactMailAgentCredentialMessage(value){return String(value||'').replace(/((?:密码|授权码|password|passcode|authorization\s+code|mot\s+de\s+passe|code\s+d[’']autorisation)\s*(?:是|为|[:：=])\s*)[^\s,，。；;]+/gi,(_,prefix)=>prefix+(state.lang==='fr'?text('[已隐藏]','[Hidden]'):'[已隐藏]'))}
async function sendMailAgentMessage(provided=''){
  const input=document.getElementById('mailChatInput'),id='mail_reader';
  if(state.agentChatPending[id])return;
  if(state.agentChatHistoryLoading[id]){
    toast(text('正在读取历史消息','Loading message history'),text('历史消息读取完成后即可发送。','You can send a message once history loading is complete.'),'warning');
    return;
  }
  const message=String(provided||input?.value||'').trim();
  if(!message){toast(text('请输入消息','Enter a message'),text('消息不能为空。','Message cannot be empty.'),'warning');return}
  if(!state.modelConfigured){toast(text('请先配置模型','Configure a model first'),text('邮箱智能体需要先在模型设置中配置并测试可用模型。','Configure and test an available model in Model settings first.'),'warning');return}
  if(blockOpenClawCapability('mail-chat')){input?.focus();return}
  const safeMessage=redactMailAgentCredentialMessage(message),credentialRedacted=safeMessage!==message;
  const attachments=state.chatAttachmentsByAgent[id]||[],payloadAttachments=payloadChatAttachments(attachments),displayAttachments=cloneChatAttachments(attachments),history=state.agentChats[id]||(state.agentChats[id]=[]);
  state.chatAttachmentsByAgent[id]=[];
  const requestID=`mail-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const userMessage={role:'user',text:safeMessage,attachments:displayAttachments,attachmentStatus:displayAttachments.length?text('正在提交给 OpenClaw','Submitting to OpenClaw'):'',time:formatLocalizedTime(new Date().toISOString()),mailRequestID:requestID};
  history.push(userMessage);
  if(input&&!provided){input.value='';state.mailAgentChatDraft=''}
  const c=new AbortController();state.agentChatControllers[id]=c;state.agentChatPending[id]=true;refreshMailAgentChat();
  try{
    const model=normalizeAgentMessageModel(agentSelectedModel(id));
    // Email Agent always permits the already configured web-query capability.
    // The UI no longer exposes this as a per-message setting.
    const body={message:safeMessage,attachments:payloadAttachments,sessionKey:'a100-mail-reader',lang:state.lang,internetSearch:true};
    if(state.mailAgentSetupDraft?.id)body.accountDraft={...state.mailAgentSetupDraft};
    if(model)body.model=model;
    const result=await apiFetch('/api/v1/mail-agent/chat',{method:'POST',signal:c.signal,body:JSON.stringify(body)});
    const current=state.agentChats[id]||(state.agentChats[id]=[]);
    const visibleUser=current.find(item=>item?.mailRequestID===requestID);
    if(visibleUser)visibleUser.attachmentStatus=displayAttachments.length?text('已随消息提交给 OpenClaw','Attachments submitted to OpenClaw'):'';
    else current.push(userMessage);
    current.push({role:'agent',text:result.text||text('OpenClaw 未返回文本内容。','OpenClaw returned no text.'),time:formatLocalizedTime(new Date().toISOString())});
    if(result.accountSetup?.account){state.mailAgentSetupDraft={...result.accountSetup.account};setTimeout(()=>openMailAccountForm(result.accountSetup.account),0)}
    if(credentialRedacted){current.push({role:'agent',text:text('检测到聊天中包含密码或授权码，内容已隐藏。请在邮箱账号配置框的安全凭据区域填写，不要在聊天中发送。','A password or authorization code was detected and hidden. Enter it in the secure credential area of the mail account form instead of sending it in chat.'),time:formatLocalizedTime(new Date().toISOString())})}
  }catch(e){
    const current=state.agentChats[id]||(state.agentChats[id]=[]);
    const visibleUser=current.find(item=>item?.mailRequestID===requestID);
    if(visibleUser&&displayAttachments.length)visibleUser.attachmentStatus=text('发送失败','Failed');
    else if(!visibleUser)current.push(userMessage);
    const providerCapacityError=e?.code==='MODEL_TOKEN_PLAN_LIMIT'||e?.code==='MODEL_QUOTA_EXHAUSTED';
    current.push({role:'agent',text:providerCapacityError?e.message:`${text('调用失败','Request failed')}: ${e.message}`,error:true,time:formatLocalizedTime(new Date().toISOString())});
  }finally{
    const visibleUser=(state.agentChats[id]||[]).find(item=>item?.mailRequestID===requestID);
    if(visibleUser)delete visibleUser.mailRequestID;
    state.agentChatPending[id]=false;
    if(state.agentChatControllers[id]===c)delete state.agentChatControllers[id];
    await loadMailDrafts();
    refreshMailAgentChat();
  }
}
function removeMailChatAttachment(index){const list=state.chatAttachmentsByAgent.mail_reader||[],[attachment]=list.splice(Number(index),1);if(attachment?.previewUrl)URL.revokeObjectURL(attachment.previewUrl);refreshMailAgentChat()}
function stopMailAgentMessage(){state.agentChatControllers.mail_reader?.abort()}

function cloneChatAttachments(attachments=[]) {
  return attachments.map(attachment=>({
    name: attachment.name,
    path: attachment.path,
    mime: attachment.mime,
    size: attachment.size,
    previewUrl: attachment.previewUrl || '',
    localId: attachment.localId || '',
  }));
}

function payloadChatAttachments(attachments=[]) {
  return attachments.map(attachment=>({
    name: attachment.name,
    path: attachment.path,
    mime: attachment.mime,
    size: attachment.size,
  }));
}

function currentModelConfiguration() {
  const model = document.getElementById('modelVersionSelect')?.value || state.modelDraftKey || '';
  const provider = document.getElementById('modelProviderSelect')?.value || state.modelProviderSelection || modelProvider(model);
  const apiKey = document.getElementById('modelAPIKey')?.value.trim() || '';
  const endpointMode = document.getElementById('modelEndpointMode')?.value || modelEndpointModeFor(provider);
  const baseModels = state.modelDraftMode === 'edit'
    ? configuredModelKeys().filter(key => key && key !== state.modelDraftOriginalKey)
    : configuredModelKeys();
  const selectedModels = model ? [...new Set([...baseModels, model])] : baseModels;
  // A normal save only records model configuration. The first model becomes
  // the default exclusively after its real connectivity test succeeds. Once
  // there is a default, adding another model must not replace it implicitly.
  // Renaming/editing the current default keeps that explicit user selection.
  const existingDefault = currentDefaultModelKey();
  const defaultModel = existingDefault && selectedModels.includes(existingDefault)
    ? existingDefault
    : (state.modelDraftMode === 'edit' && state.modelDraftOriginalKey === existingDefault ? model : '');
  return { model, provider, defaultModel, apiKey, endpointMode, selectedModels };
}

function modelProviderUsesExternalAuth(provider) {
  return provider === 'claude-cli' || provider === 'github-copilot';
}
function modelExternalAuthHint() {
  return text('该提供商需要在 OpenClaw 中完成专用认证和模型配置，当前窗口不支持直接添加或测试；已有配置不受影响', 'This provider requires dedicated authentication and model setup in OpenClaw. Direct addition and testing are unavailable in this dialog; existing configurations are unaffected.');
}

function validateModelConfiguration({model, provider, apiKey}, requireCredential = false) {
  if (modelProviderUsesExternalAuth(provider)) {
    toast(text('需要专用认证', 'Dedicated authentication required'), modelExternalAuthHint(), 'warning');
    return false;
  }
  if (!provider) {
    toast(text('无法保存', 'Cannot save'), text('请选择提供商。', 'Choose a provider.'), 'warning');
    return false;
  }
  if (!model) {
    toast(text('无法保存', 'Cannot save'), text('请选择模型。', 'Choose a model.'), 'warning');
    return false;
  }
  if (modelProvider(model) !== provider) {
    toast(text('无法保存', 'Cannot save'), text('模型与提供商不一致。', 'Model and provider do not match.'), 'warning');
    return false;
  }
  const providerStatus = providerStatusesByKey().get(provider) || {};
  const oauthConfigured = Number(providerStatus.credentialTypes?.oauth || 0) > 0;
  if (requireCredential && !apiKey && !oauthConfigured && !(providerStatus.apiKeyConfigured && providerHasConfiguredModel(provider))) {
    toast(text('缺少 API Key / Token', 'Missing API key / token'), text('首次配置该提供商需要输入 API Key 或 Token。', 'The first setup for this provider requires an API key or token.'), 'warning');
    return false;
  }
  if (provider === 'openai' && model === 'openai/chat-latest' && !apiKey && oauthConfigured && !providerStatus.apiKeyConfigured) {
    toast(text('该模型需要 API Key', 'This model requires an API key'), text('openai/chat-latest 仅支持 OpenAI API Key，不能使用 ChatGPT/Codex OAuth。', 'openai/chat-latest supports an OpenAI API key only, not ChatGPT/Codex OAuth.'), 'warning');
    return false;
  }
  return true;
}

async function saveModelConfiguration(button, options = {}) {
	if (blockModelOperation()) return;
  const configuration = options.configuration || currentModelConfiguration();
  if (!validateModelConfiguration(configuration, options.validationOnly || state.modelDraftMode !== 'edit')) return;
  if (options.operationLocked) {
    if (!modelModalBusy()) return;
  } else {
    const operationToken = beginModelModalOperation('saving');
    if (!operationToken) return;
    options = {...options, operationToken};
  }
  const originalHTML = button.innerHTML;
  button.disabled = true;
  button.innerHTML = `${icon('loader-circle')}${options.validationOnly ? text('验证中','Validating') : text('保存中','Saving')}`;
  applyIcons();
  try {
    const saved = await apiFetch('/api/v1/settings/model', { method: 'PATCH', body: JSON.stringify(configuration) });
    state.modelTestResult=null;
    if (options.keepModalOpen) {
      state.modelDraftMode='edit';
      state.modelDraftOriginalKey=configuration.model;
      state.modelDraftKey=configuration.model;
      state.modelProviderSelection=configuration.provider;
      refreshModelConfigurationModal();
    } else {
      state.modelDraftMode='create';
      state.modelDraftFamilyKey='';
      state.modelDraftKey='';
      state.modelDraftOriginalKey='';
      closeModal();
      renderPage();
    }
    const activationWarning = String(saved.activationWarning || '').trim();
    monitorModelGatewaySync(saved.gatewaySyncState);
    toast(
      activationWarning
        ? text('模型已保存，OpenClaw 同步未完成', 'Model saved; OpenClaw synchronization is incomplete')
        : options.validationOnly ? text('OpenClaw 模型配置验证已保存', 'OpenClaw model configuration validated') : text('OpenClaw 模型配置已保存', 'OpenClaw model configuration saved'),
      activationWarning
        ? (state.lang !== 'zh' ? shortModelTestMessage(activationWarning) : activationWarning)
        : options.validationOnly
          ? text('模型已通过真实调用测试并保存。', 'The model passed a real-call test and was saved.')
          : text('配置已保存。连通性和模型权限请点击“测试”单独验证。', 'Configuration saved. Click “Test” to verify connectivity and model permissions.'),
      activationWarning ? 'warning' : 'success',
    );
    void Promise.all([
      loadOpenClawModels(true),
      loadOpenClawStatus(true).catch(() => null),
      loadSystemHealth(true).catch(() => null),
    ]).then(() => {
      if (isSettingsPage('model')) renderPage();
    }).catch(() => {});
  } catch (error) {
    button.disabled = false;
    button.innerHTML = originalHTML || `${icon('save')}${text('保存','Save')}`;
    applyIcons();
    toast(state.modelDraftMode === 'edit' ? text('模型配置更新失败', 'Model update failed') : text('模型配置保存失败', 'Model save failed'), error.message, 'warning');
  } finally {
    if (!options.operationLocked) endModelModalOperation(options.operationToken);
  }
}

async function testCurrentModelConfiguration(button) {
	if (blockModelOperation()) return;
  const configuration = currentModelConfiguration();
  if (!validateModelConfiguration(configuration, true)) return;
  const operationToken = beginModelModalOperation('testing');
  if (!operationToken) return;
  try {
    await testModelConnection(configuration, button);
  } finally {
    endModelModalOperation(operationToken);
  }
}

async function validateCurrentModelConfiguration(button) {
	if (blockModelOperation()) return;
  const configuration = currentModelConfiguration();
  if (!validateModelConfiguration(configuration, true)) return;
  const operationToken = beginModelModalOperation('validating');
  if (!operationToken) return;
  try {
    const result = await testModelConnection(configuration, button);
    if (result?.ok) await saveModelConfiguration(button, { configuration: {...configuration, endpointMode:result.endpointMode || configuration.endpointMode, preserveTestResult:true}, operationLocked:true });
  } finally {
    endModelModalOperation(operationToken);
  }
}

function startNewModelConfiguration() {
  if (blockModelOperation()) return;
  void openModelConfigurationFormWithProviders('create', '');
}

function editModelConfiguration(model) {
  if (blockModelOperation()) return;
  void openModelConfigurationFormWithProviders('edit', model);
}

async function deleteModelConfiguration(model) {
	if (blockModelOperation()) return;
  const modelInfo = findModelByKey(model);
  if (!window.confirm(text(`确认删除模型配置：${modelInfo?.name||model}？\n该操作只会从当前应用/OpenClaw 默认模型列表移除，不会回传或展示已保存 API Key。`, `Delete model configuration: ${modelInfo?.name||model}?\nThis only removes it from the current app/OpenClaw default model list. Saved API keys are not exposed or sent back.`))) return;
  const selectedModels = configuredModelKeys().filter(key=>key!==model);
  const defaultModel = defaultModelForKeys(selectedModels);
  // Credentials are shared by all models from the same provider. Clear them
  // only when this deletion removes the provider's final configured model.
  const deletedProvider = modelProvider(model);
  const providerStillUsed = selectedModels.some(key => modelProvider(key) === deletedProvider);
  try {
    await apiFetch('/api/v1/settings/model', { method:'PATCH', body: JSON.stringify({ model:'', defaultModel, provider:deletedProvider, apiKey:'', selectedModels, clearProviderCredentials: !providerStillUsed }) });
    if (state.modelDraftKey===model) {
      state.modelDraftMode='create';
      state.modelDraftFamilyKey='';
      state.modelDraftKey='';
      state.modelDraftOriginalKey='';
    }
    state.modelTestResult=null;
    await Promise.all([
      loadOpenClawModels(true),
      loadOpenClawStatus(true).catch(() => null),
      loadSystemHealth(true).catch(() => null),
    ]);
    renderPage();
    toast(text('模型配置已删除', 'Model configuration deleted'), modelInfo?.name||model, 'success');
  } catch(error) {
    toast(text('模型配置删除失败', 'Model configuration deletion failed'), error.message, 'warning');
  }
}

async function testConfiguredModel(model) {
	if (blockModelOperation()) return;
  const selectedModels = configuredModelKeys();
  const defaultModel = defaultModelForKeys(selectedModels, model);
  await testModelConnection({ model, defaultModel, apiKey:'', endpointMode:modelEndpointModeFor(modelProvider(model)), selectedModels });
}

async function testModelConnection(configuration={}, triggerButton=null) {
  if (state.modelTestLoading) return;
  state.modelTestLoading = true;
  state.testingModelKey = configuration.model || '';
  state.modelTestResult = null;
  if (triggerButton) {
    triggerButton.disabled = true;
    triggerButton.innerHTML = `${icon('loader-circle')}${text('测试中','Testing')}`;
    applyIcons();
  }
  renderPage();
  try {
    const result=await apiFetch('/api/v1/settings/model/test',{method:'POST',body:JSON.stringify(configuration)});
    state.modelTestResult=result;
    if (result.ok && configuration.provider === 'minimax' && ['domestic', 'international'].includes(result.endpointMode)) {
      const endpoint = document.getElementById('modelEndpointMode');
      if (endpoint && draftModelKey() === configuration.model) {
        endpoint.value = result.endpointMode;
        state.modelDraftEndpointMode = result.endpointMode;
        state.modelDraftEndpointProvider = 'minimax';
      }
    }
    monitorModelGatewaySync(result.gatewaySyncState);
    applyModelTestResultToState(result);
    const resultMessage = result.message || text('模型验证完成', 'Model validation completed');
    const title = result.defaultModelError
      ? text('测试通过，但自动设为默认失败', 'Test passed, but setting the default failed')
      : result.defaultModelSet
        ? text('模型测试通过并已设为默认', 'Model test passed and is now the default')
        : result.ok ? text('模型真实调用通过', 'Real model call passed') : text('模型真实调用未通过', 'Real model call failed');
    const message = result.defaultModelError
      ? (state.lang !== 'zh' ? text(`测试已通过，但默认模型未能更新：${localizedModelTestMessage(result.defaultModelError)}`, `Test passed, but the default model was not changed: ${localizedModelTestMessage(result.defaultModelError)}`) : `测试已通过，但默认模型未能更新：${result.defaultModelError}`)
      : result.defaultModelSet
        ? text('这是首个已保存且测试通过的模型，已自动设为默认模型。', 'This is the first saved model to pass testing, so it was set as the default.')
        : state.lang !== 'zh' ? shortModelTestMessage(resultMessage) : resultMessage;
    toast(title, message, result.defaultModelError ? 'warning' : result.ok ? 'success' : 'warning');
    return result;
  } catch(error) {
    state.modelTestResult={ok:false,message:error.message,testedAt:new Date().toISOString(),durationMs:0,model:configuration.model||state.openClawModels?.resolvedDefault||state.openClawModels?.defaultModel||''};
    applyModelTestResultToState(state.modelTestResult);
    toast(text('模型验证请求失败', 'Model validation request failed'),error.message,'warning');
    return null;
  } finally {
    state.modelTestLoading=false;
    state.testingModelKey='';
    await Promise.all([
      loadOpenClawModels(true),
      loadOpenClawStatus(true).catch(() => null),
      loadSystemHealth(true).catch(() => null),
    ]);
    applyModelTestResultToState(state.modelTestResult);
    if (triggerButton?.isConnected) {
      triggerButton.disabled = false;
      triggerButton.innerHTML = `${icon('play')}${text('测试','Test')}`;
      applyIcons();
    }
    if(isSettingsPage('model')){
      if (document.getElementById('modalBackdrop') && !document.getElementById('modalBackdrop').hidden) refreshModelConfigurationModal();
      else renderPage();
    }
  }
}

function toast(title, message, type='success') {
  // Toasts are created outside the page tree, so applyEnglishUI cannot
  // translate legacy literal messages after they are inserted. Route both
  // title and message through the same compatibility dictionary used by the
  // rest of the interface.
  if (state.lang !== 'zh') {
    title = localizeEnglishValue(title);
    message = localizeEnglishValue(message);
  }
  const node=document.createElement('div');
  node.className=`toast ${type}`;
  node.innerHTML=`${icon(type==='warning'?'triangle-alert':'circle-check')}<div><strong>${escapeHTML(title)}</strong><span>${escapeHTML(message)}</span></div>`;
  document.getElementById('toastRegion').appendChild(node);
  applyIcons();
  setTimeout(()=>node.remove(),7000);
}

async function copySupportContact(value, label) {
  const content = String(value || '').trim();
  if (!content) return;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(content);
    } else {
      const field = document.createElement('textarea');
      field.value = content;
      field.setAttribute('readonly', '');
      field.style.position = 'fixed';
      field.style.opacity = '0';
      document.body.appendChild(field);
      field.select();
      if (!document.execCommand('copy')) throw new Error('copy command was rejected');
      field.remove();
    }
    toast(text('已复制', 'Copied'), `${label || text('联系信息', 'Contact information')}: ${content}`, 'success');
  } catch (error) {
    toast(text('复制失败', 'Copy failed'), error.message || text('浏览器未允许复制到剪贴板。', 'The browser did not allow clipboard access.'), 'warning');
  }
}

async function restartOpenClaw() {
  if (state.openClawRestart?.phase === 'restarting') return;
  const sharedOperation = state.openClawOperationState?.operation;
  if (sharedOperation) {
    monitorOpenClawOperationState();
    toast(text('OpenClaw 正在处理操作', 'OpenClaw operation in progress'), text('已有操作正在处理，请等待完成。', 'An operation is in progress. Wait for it to finish.'), 'warning');
    return;
  }
  if (!window.confirm(text('确定要重启 OpenClaw 吗？', 'Restart OpenClaw?'))) return;
  const pending = {
    phase: 'restarting', operationID: '',
    previousOperationID: state.openClawOperationState?.lastOperation?.id || '',
    message: text('正在重启 OpenClaw，请等待网关恢复。', 'Restarting OpenClaw. Waiting for the gateway to recover.'),
  };
  state.openClawRestart = pending;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 310000);
  monitorOpenClawOperationState();
  renderPage();
  try {
    const result = await apiFetch('/api/v1/openclaw/restart', { method: 'POST', signal: controller.signal });
    if (state.openClawRestart !== pending) return;
    if (!result.restarted || result.operation?.phase !== 'completed' || (pending.operationID && result.operation.id !== pending.operationID)) throw new Error(text('重启结果未确认，请重新查询状态。', 'Restart result is unconfirmed. Check the status again.'));
    pending.operationID = result.operation.id;
    pending.phase = 'completed';
    pending.message = text('重启完成，OpenClaw 网关已恢复。', 'Restart completed. The OpenClaw gateway recovered.');
    toast(text('OpenClaw 重启完成', 'OpenClaw restart completed'), text('网关已恢复，可以继续使用。', 'The gateway recovered and is ready to use.'), 'success');
  } catch (error) {
    if (state.openClawRestart !== pending) return;
    await loadOpenClawOperationState(true);
    if (!['completed', 'failed'].includes(pending.phase)) {
      pending.phase = error.status ? 'failed' : 'uncertain';
      pending.message = error.status
        ? `${text('重启失败：', 'Restart failed: ')}${error.message}`
        : text('重启结果暂时无法确认，请查看 Gateway 状态后再操作。', 'The restart result could not be confirmed. Check the Gateway status before another operation.');
      toast(text('OpenClaw 重启结果', 'OpenClaw restart result'), pending.message, 'warning');
    }
  } finally {
    clearTimeout(timer);
    renderPage();
    syncOpenClawGatePrompt();
    void loadOpenClawOperationState(true);
    void loadOpenClawStatus(true);
  }
}

async function restoreOpenClawConfiguration() {
  if (state.openClawRestoreLoading) return;
  const accepted = window.confirm(text(
    '确定还原 OpenClaw 吗？将永久清除其模型、通道、会话、认证、记忆和运行状态，不使用旧配置。程序异常时使用随包代码修复；A100 邮箱账户和应用数据保留。聊天和通道连接会中断，完成后需重新配置模型及绑定通道。安装到系统目录时可能需要管理员授权。',
    'Restore OpenClaw? Its models, channels, sessions, credentials, memories, and runtime state will be permanently cleared, without reusing old configuration. Damaged runtime files are repaired from the package. A100 mailbox accounts and application data remain. Chat and channel connections will be interrupted; configure models and link channels again afterwards. A system installation may require administrator authorization.'
  ));
  if (!accepted) return;
  state.openClawRestoreLoading = true;
  state.openClawRestart = { phase: 'restarting', message: text('正在还原 OpenClaw，请等待；ARM 设备可能需要更长时间。', 'Restoring OpenClaw. Please wait; ARM devices may need more time.') };
  renderPage();
  monitorOpenClawOperationState();
  try {
    await apiFetch('/api/v1/openclaw/restore-initial', { method: 'POST', body: '{}' });
    state.openClawRestart = { phase: 'idle', message: '' };
    state.memoryPluginStatus = null;
    state.openClawModels = null;
    state.openClawChannels = null;
    state.openClawAgents = null;
    state.openClawMemory = null;
    state.openClawSkills = null;
    state.agentChats = {};
    state.agentChatHistoryLoaded = {};
    state.agentChatAtBottom = {};
    state.agentModelSelections = {};
    state.modelSyncMonitorToken++;
    state.modelConfigured = false;
    await loadOpenClawStatus(true);
    await loadOpenClawOperationState();
    await Promise.all([loadOpenClawModels(true), loadMemoryPluginStatus(true)]);
    toast(text('OpenClaw 已还原', 'OpenClaw restored'), text('已使用全新状态启动，请重新配置模型和绑定通道。', 'Started with fresh state. Configure models and link channels again.'), 'success');
  } catch (error) {
    state.openClawRestart = { phase: 'failed', message: error.message };
    toast(text('还原失败', 'Restore failed'), error.message, 'warning');
  } finally {
    state.openClawRestoreLoading = false;
    if (state.page === 'settings') renderPage();
  }
}

async function toggleMemoryPlugin(enabled) {
  if (state.memoryPluginLoading) return;
  state.memoryPluginLoading = true;
  renderPage();
  try {
    state.memoryPluginStatus = await apiFetch('/api/v1/openclaw/memory-core', { method: 'POST', body: JSON.stringify({ enabled }) });
    toast(text('OpenClaw 记忆已更新', 'OpenClaw memory updated'), enabled ? text('记忆已启用。', 'Memory enabled.') : text('记忆已停用。', 'Memory disabled.'), 'success');
  } catch (error) {
    toast(text('记忆插件更新失败', 'Memory plugin update failed'), error.message, 'warning');
    state.memoryPluginLoading = false;
    await loadMemoryPluginStatus(true);
  } finally {
    state.memoryPluginLoading = false;
    if (state.page === 'settings') renderPage();
  }
}

function switchLanguage(language) {
  if (!Object.hasOwn(supportedLanguages, language) || language === state.lang) return;
  if (state.modalContext?.kind === 'web-search') captureWebSearchDraft();
  if (state.modalContext?.kind === 'long-memory') captureMemoryDraft();
  captureMemoryEditor();
  state.lang = language;
  localStorage.setItem('a100-lang', language);
  applyTranslations();
  renderPage();
  if (state.modalContext?.kind === 'web-search') renderWebSearchModal();
  if (state.modalContext?.kind === 'long-memory') renderLongMemoryModal();
  if (state.modalContext?.kind === 'memory-editor') renderMemoryEditor();
  if (state.modalContext?.kind === 'memory-files') renderMemoryFiles();
  toast(text('语言已切换', 'Language switched'), state.lang==='fr'?'L’interface est maintenant en français.':text('当前界面为中文。', 'Interface is now English.'));
}

document.addEventListener('change', e => {
  if (e.target.matches('[data-lang-select]')) { switchLanguage(e.target.value); return; }
  // Delegate retained controls so newly opened/re-rendered dialogs work too.
  if (e.target.id === 'modelProviderSelect' || e.target.id === 'modelFamilySelect') { updateModelFamilySelection(); return; }
  if (e.target.id === 'modelVersionSelect') { updateModelSelection(); return; }
  if (e.target.id === 'channelAccount' && telegramAccountModalActive() && state.modalContext?.telegramAccountMode==='existing') {
    syncTelegramPairingAccounts(e.target.value);
    startTelegramPairingPoll(e.target.value);
    return;
  }
  if (e.target.id === 'telegramPairingAccount' && telegramAccountModalActive()) {
    startTelegramPairingPoll(e.target.value);
  }
});

document.addEventListener('click', e => {
  if (telegramAccountModalActive() && telegramPairingApprovalPending() && e.target.closest('#modal')) return;
  const pageTarget=e.target.closest('[data-page]');
  if(pageTarget && (pageTarget.classList.contains('nav-item') || pageTarget.closest('.main-nav') || pageTarget.matches('[data-command-page]'))){setPage(pageTarget.dataset.page);return;}
  const lang=e.target.closest('[data-lang]');
  if(lang){switchLanguage(lang.dataset.lang);return;}
  const st=e.target.closest('[data-settings-tab]'); if(st){state.settingsTab=st.dataset.settingsTab;renderPage();loadPageOpenClawData();return;}
  const el=e.target.closest('[data-action]');
  if(!el)return;
  const action=el.dataset.action;
  const actions={
    'open-openclaw':()=>void openOpenClawDashboard(),
    'toggle-theme':toggleTheme,
    'close-modal':requestCloseModal,'close-drawer':closeDrawer,
    'open-sidebar':()=>document.getElementById('sidebar').classList.add('open'),
    'close-sidebar':()=>document.getElementById('sidebar').classList.remove('open'),
    'lock':logoutUser,
    'open-smtp-settings':()=>openSMTPSettings(),'save-smtp-settings':()=>void saveSMTPSettings(el),'refresh-email-settings':()=>loadEmailSettings(true),'test-email-settings':()=>void testEmailSettings(el),
    'refresh-mail-app':()=>Promise.all([loadMailApp(),loadEmailDiagnostics(true)]),'open-mail-agent':()=>openMailAgent(),'manage-mail-accounts':()=>openMailAccountsModal(),'new-mail-account':()=>openMailAccountForm(),'edit-mail-account':()=>void prepareMailAccountChange(el.dataset.id,'edit'),'toggle-mail-secret':()=>toggleSecretVisibility(el,el.dataset.target),'toggle-channel-secret':()=>toggleSecretVisibility(el,el.dataset.target),'save-mail-account':()=>void saveMailAccount(),'test-save-mail-account':()=>void testAndSaveMailAccount(),'save-mail-account-anyway':()=>void saveMailAccountAnyway(),'test-mail-account':()=>void testMailAccount(el.dataset.id,el),'delete-mail-account':()=>void prepareMailAccountChange(el.dataset.id,'delete'),'open-app-detail':()=>{state.applicationDetail=el.dataset.app||'';renderPage();},'back-app-list':()=>{state.applicationDetail='';renderPage();},
    'refresh-mailboxes':()=>loadEmailDiagnostics(true),
    'agent-backup':()=>void backupAgents(),
    'account-settings':openAccountSettings,
    'model-draft-new':startNewModelConfiguration,
    'edit-model-config':()=>editModelConfiguration(el.dataset.model),
    'delete-model-config':()=>void deleteModelConfiguration(el.dataset.model),
    'test-configured-model':()=>void testConfiguredModel(el.dataset.model),
    'save-model-config':()=>saveModelConfiguration(el),
    'validate-model-config':()=>void validateCurrentModelConfiguration(el),
    'test-model-config':()=>void testCurrentModelConfiguration(el),
    'start-openai-oauth':()=>void startOpenAIOAuth(),
    'cancel-openai-oauth':()=>void cancelOpenAIOAuth(),
    'copy-openai-oauth':()=>void copyOpenAIOAuth(el.dataset.value || '', el.dataset.label || ''),
    'select-default-model':()=>void selectDefaultModel(el.dataset.model),
    'save-account-settings':()=>void saveAccountSettings(),
    'toggle-api-key-input':()=>toggleSecretVisibility(el,'modelAPIKey'),
    'refresh-openclaw-models':async()=>{await Promise.all([loadOpenClawModels(true), loadOpenClawStatus(true).catch(()=>null)]);},
    'refresh-openclaw-channels':async()=>{await loadOpenClawChannels(true);},
    'refresh-channel-skill':async()=>{await loadChannelSkillData(true);},
    'new-channel-skill-route':()=>channelSkillRouteForm(),
    'edit-channel-skill-route':()=>channelSkillRouteForm(state.channelSkillRoutes.find(item=>item.id===el.dataset.id)),
    'save-channel-skill-route':()=>void saveChannelSkillRoute(el.dataset.id),
    'toggle-channel-skill-route':()=>void toggleChannelSkillRoute(el.dataset.id,el.dataset.enabled==='true'),
    'delete-channel-skill-route':()=>void deleteChannelSkillRoute(el.dataset.id),
    'refresh-openclaw-system':async()=>{await Promise.all([loadOpenClawStatus(true),loadSystemHealth(true)]);},
    'open-long-memory':()=>void openLongMemory(),
    'memory-settings-tab':()=>returnMemorySettings(),
    'memory-save':()=>void saveLongMemory(),
    'memory-rebuild':()=>void saveLongMemory(false,true),
    'memory-check-status':()=>void recheckMemoryStatus(),
    'memory-retry-submit':()=>void saveLongMemory(false,false,true),
    'memory-confirm-disable':()=>void saveLongMemory(true),
    'memory-cancel-disable':()=>{state.longMemoryDraft.confirming=false;renderLongMemoryModal();},
    'memory-open-files':()=>void openMemoryFiles(),
    'memory-review-files':()=>void openMemoryFiles(),
    'memory-edit-file':()=>void editMemoryFile(el.dataset.path),
    'memory-new-file':()=>void editMemoryFile('MEMORY.md'),
    'memory-new-custom-file':()=>{if(memoryFilesLocked())return;state.memoryEdit={agentId:state.memoryFiles.agent,path:'memory/my-notes.md',content:'',revision:'missing',originalPath:'memory/my-notes.md',originalContent:''};renderMemoryEditor();},
    'memory-write-file':()=>void saveMemoryFile(),
    'memory-delete-file':()=>void saveMemoryFile(true),
    'open-web-search':()=>void openWebSearchSettings(),
    'save-web-search':()=>void saveWebSearchSettings(),
    'confirm-disable-web-search':()=>void saveWebSearchSettings(true),
    'cancel-disable-web-search':()=>{state.webSearchDraft.confirming=false;renderWebSearchModal();},
    'reload-web-search':()=>void reloadWebSearchDraft(),
    'restart-openclaw':()=>void restartOpenClaw(),
    'restore-openclaw':()=>void restoreOpenClawConfiguration(),
    'toggle-memory-plugin':()=>void toggleMemoryPlugin(Boolean(el.checked)),
    'copy-support-contact':()=>void copySupportContact(el.dataset.value, el.dataset.label),
    'refresh-channel-qr':()=>{const channel=state.channelQR?.channel||'feishu'; closeModal(); return openChannelBinding(channel,{silent:true,feedback:true});},
    'open-channel-binding':()=>openChannelBinding(el.dataset.channel),
	    'save-channel-binding':()=>void saveChannelBinding(el.dataset.channel),
	    'rebind-whatsapp-account':()=>void rebindWhatsAppAccount(),
	    'start-weixin-rebinding':()=>void saveChannelBinding('openclaw-weixin'),
	    'start-whatsapp-new-binding':()=>void saveChannelBinding('whatsapp'),
	    'save-channel-account':()=>void saveChannelAccount(el.dataset.channel),
	    'start-telegram-new-account':()=>startTelegramNewAccount(),
	    'cancel-telegram-new-account':()=>cancelTelegramNewAccount(),
    'refresh-telegram-pairing':()=>refreshTelegramPairing({silent:true,feedback:true}),
	    'reconnect-telegram':()=>void reconnectTelegram(),
	    'approve-telegram-pairing':()=>void approveTelegramPairing(),
	    'login-channel':()=>void loginChannel(el.dataset.channel),
	    'install-channel':()=>installChannel(el.dataset.channel),
    'confirm-channel-install':()=>{const info=(state.openClawChannels||[]).find(item=>item.id===el.dataset.channel); void executeChannelInstall(el.dataset.channel,info?.installSpec||'',el);},
	    'uninstall-channel':()=>void uninstallChannel(el.dataset.channel),
	    'toggle-channel-enabled':()=>void toggleChannelEnabled(el.dataset.channel),
    'delete-channel-binding':()=>void deleteChannelBinding(el.dataset.channel, el.dataset.account),'choose-backup':()=>toast('备份目录待部署确认','浏览器不能直接授权后端写入任意外置路径；需确定盒子挂载点和目录白名单。','warning'),
    'offline-upgrade':offlineUpgradeModal,'choose-upgrade-package':()=>document.getElementById('upgradeFileInput')?.click(),'import-upgrade-package':()=>void importOfflineUpgrade(),'cancel-imported-upgrade':()=>void cancelImportedOfflineUpgrade(),'confirm-offline-upgrade':()=>void confirmOfflineUpgrade(),
    'upgrade-history':()=>void showUpgradeHistory(),
    'send-mail-chat':()=>void sendMailAgentMessage(),
    'confirm-mail-draft':()=>void actOnMailDraft(el.dataset.id, true),
    'cancel-mail-draft':()=>void actOnMailDraft(el.dataset.id, false),
    'stop-mail-chat':()=>stopMailAgentMessage(),
    'mail-chat-quick':()=>void sendMailAgentMessage(el.dataset.prompt||''),
    'choose-mail-chat-image':()=>document.getElementById('mailChatImageInput')?.click(),
    'choose-mail-chat-file':()=>document.getElementById('mailChatFileInput')?.click(),
    'remove-mail-chat-attachment':()=>removeMailChatAttachment(el.dataset.index),
  };
  const handler = actions[action];
  if (!handler) return;
  if (action === 'refresh' || action.startsWith('refresh-')) {
    void runRefreshAction(action, handler);
    return;
  }
  handler();
});

// Keep primary navigation responsive even when another component stops
// propagation on a delegated click event.
document.querySelectorAll('.main-nav .nav-item[data-page]').forEach(item => {
  item.addEventListener('click', () => setPage(item.dataset.page));
});

document.getElementById('modalBackdrop').addEventListener('click',e=>{if(state.modalDismissOnBackdrop){if(e.target===e.currentTarget)requestCloseModal();}});
document.getElementById('drawerBackdrop').addEventListener('click',e=>{if(e.target===e.currentTarget)closeDrawer();});
window.addEventListener('hashchange',()=>{
  const page=location.hash.slice(1);
  if(Object.hasOwn(pageMeta,page)&&page!==state.page)setPage(page);
});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){
    if (!document.getElementById('modalBackdrop').hidden) {
      requestCloseModal();
      return;
    }
    closeDrawer();document.getElementById('sidebar').classList.remove('open');
  }
});

const initialPage=location.hash.slice(1);
if(Object.hasOwn(pageMeta, initialPage))state.page=initialPage;
applyTheme();
applyTranslations();
applyEmojiRenderingMode();
void initBranding();
void initAuth();
