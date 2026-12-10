import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';

const source = fs.readFileSync(new URL('../a100-web/assets/app.js', import.meta.url), 'utf8');
function functionSource(name) {
  const match = new RegExp(`^(?:async )?function ${name}\\(`, 'm').exec(source);
  assert.ok(match, `missing ${name}`);
  const tail = source.slice(match.index + match[0].length);
  const next = /\n(?:async )?function /.exec(tail);
  return source.slice(match.index, next ? match.index + match[0].length + next.index : undefined);
}
function sandbox(lang = 'en') {
  const context = {
    state: { lang, modelProviderSelection: 'openai', modelDraftKey: '', modelDraftMode: 'create' },
    text: (zh, en) => context.state.lang === 'en' ? en : zh,
    localizeEnglishValue: value => value,
    escapeHTML: value => value, escapeAttr: value => value, icon: () => '',
    draftModelKey: () => context.state.modelDraftKey,
    modelProvider: key => (key || '').split('/')[0],
    modelProviders: () => ['anthropic', 'deepseek', 'google', 'minimax', 'openai'], providerStatusesByKey: () => new Map(),
    modelsForProvider: () => [], modelEndpointModeFor: () => 'auto',
    providerDisplayName: value => value, providerHasConfiguredModel: () => false,
    renderOpenAIOAuthPanel: () => '',
  };
  vm.createContext(context);
  for (const name of ['shortModelTestMessage', 'localizedModelTestMessage', 'localizedOpenAIBackendError', 'modelProviderUsesExternalAuth', 'modelExternalAuthHint', 'modelFormProviders', 'renderModelConfigurationForm']) {
    vm.runInContext(functionSource(name), context);
  }
  return context;
}

test('model application errors have complete English translations and preserve Chinese', () => {
  const context = sandbox();
  const errors = [
    '模型 ID 格式无效', '模型与 API Key 提供商不一致，请重新选择',
    '当前模型提供商尚未接入真实调用探测，不能标记为可用', '模型接入区域配置失败',
    '模型提供商返回了无效的模型响应，请检查服务入口或代理',
    '模型提供商未返回有效的模型调用结果，请检查模型和服务入口',
    'MiniMax M4 测试未收到完整正文，可能已耗尽测试输出预算，请稍后重试',
    '该提供商需要在 OpenClaw 中完成专用认证和模型配置，当前窗口不支持直接添加或测试；已有配置不受影响',
    '读取模型测试配置失败', '创建模型测试配置失败',
    '模型提供商账户余额或额度不足，请充值或更换有额度的凭据',
    'Anthropic 账户余额不足，请前往 Anthropic 控制台的 Plans & Billing 充值后重试',
    'OpenAI API 余额不足，请前往 OpenAI 平台的 Billing 页面充值后重试',
    '模型提供商当前触发限流，请稍后重试或检查账户并发限制',
    '模型提供商鉴权失败，请检查 API Key 及国内/国际接入区域是否匹配',
    '所选模型在当前接入区域已不可用，请选择其他模型后重试',
    'OpenAI OAuth 认证失败，请重新登录 ChatGPT/Codex',
    'API 入口检测超时，请检查网络后重试',
    'API Key 未通过所选入口的验证，请检查 Key 及所属中国站或国际站',
    '服务商限制当前网络出口地区，请检查网络出口及账号支持地区',
    '无法连接 API 服务入口，请检查网络、DNS 或代理',
    'API 入口验证失败，请检查 Key 权限、额度或服务状态',
  ];
  for (const error of errors) {
    assert.doesNotMatch(context.localizedModelTestMessage(error), /[\u3400-\u9fff]/, error);
    context.state.lang = 'zh';
    assert.equal(context.localizedModelTestMessage(error), error);
    context.state.lang = 'en';
  }
  const detail = 'A long provider diagnostic with the important cause at the end: permission denied';
  assert.equal(context.localizedModelTestMessage(detail), detail);
});

test('new MiniMax drafts default to Auto instead of inheriting the saved region', () => {
  const context = sandbox();
  context.state.modelProviderSelection = 'minimax';
  context.modelEndpointModeFor = () => 'domestic';
  assert.match(context.renderModelConfigurationForm(), /value="auto" selected/);
  context.state.modelDraftEndpointMode = 'international';
  context.state.modelDraftEndpointProvider = 'minimax';
  assert.match(context.renderModelConfigurationForm(), /value="international" selected/);
  context.state.modelDraftMode = 'edit';
  context.state.modelDraftEndpointMode = '';
  assert.match(context.renderModelConfigurationForm(), /value="domestic" selected/);
});

test('only MiniMax shows an API endpoint selector and explains the key issuer, in both languages', () => {
  for (const lang of ['en','zh']) {
    const context=sandbox(lang);
    for (const provider of ['openai','google','anthropic','deepseek','minimax']) {
      context.state.modelProviderSelection=provider;
      const html=context.renderModelConfigurationForm();
      if(provider==='minimax') {
        assert.match(html,/id="modelEndpointMode"/);
        assert.ok(html.includes(lang==='en'?'Auto-detect (recommended)':'自动检测（推荐）'));
        assert.ok(html.includes(lang==='en'?'not the device location':'与设备所在地无关'));
      } else {
        assert.doesNotMatch(html,/id="modelEndpointMode"/);
        assert.ok(html.includes(lang==='en'?'Official API endpoint':'官方 API 入口'));
      }
      if(lang==='en')assert.doesNotMatch(html,/[\u3400-\u9fff]/);
    }
  }
});

test('create dialog exposes only the five approved providers without filtering the native catalog', () => {
  const context = sandbox();
  context.state.openClawModels = {
    providers: ['openai', 'moonshot', 'minimax', 'google', 'deepseek', 'anthropic', 'github-copilot'].map(provider => ({provider})),
    catalogModels: [{key:'moonshot/kimi-existing',name:'Kimi'}, {key:'openai/gpt-test',name:'GPT'}],
    configuredModels: [{key:'moonshot/kimi-existing',name:'Kimi',lastTestStatus:'passed'}],
    defaultModel: 'moonshot/kimi-existing',
  };
  for (const name of ['getModelCatalog', 'getConfiguredModelList', 'modelProviders']) vm.runInContext(functionSource(name), context);
  const before = JSON.stringify(context.state.openClawModels);
  assert.deepEqual(Array.from(context.modelFormProviders()), ['anthropic','deepseek','google','minimax','openai']);
  assert.ok(context.modelProviders().includes('moonshot'));
  assert.equal(context.getConfiguredModelList()[0].key,'moonshot/kimi-existing');
  assert.equal(JSON.stringify(context.state.openClawModels),before);
  for (const lang of ['en','zh']) {
    context.state.lang=lang;
    const html=context.renderModelConfigurationForm();
    const options=html.match(/id="modelProviderSelect"[^>]*>([\s\S]*?)<\/select>/)[1];
    assert.equal((options.match(/<option /g)||[]).length,5);
    assert.doesNotMatch(options,/moonshot|github-copilot/);
  }
});

test('hidden remembered provider is reset in create mode and retained only for its existing edit', () => {
  const context=sandbox();
  context.modelProviders=()=>['anthropic','openai','moonshot'];
  context.state.modelProviderSelection='moonshot';
  const html=context.renderModelConfigurationForm();
  assert.equal(context.state.modelProviderSelection,'anthropic');
  assert.match(html,/<option value="anthropic" selected>/);
  assert.doesNotMatch(html,/<option value="moonshot"/);
  context.state.modelDraftMode='edit';
  context.state.modelDraftOriginalKey='moonshot/kimi';
  context.state.modelProviderSelection='moonshot';
  assert.match(context.renderModelConfigurationForm(),/<option value="moonshot" selected>/);
  // Keep existing edits available even if the provider is no longer in catalog.
  context.modelProviders=()=>['openai'];
  assert.deepEqual(Array.from(context.modelFormProviders()),['openai','moonshot']);
  context.state.modelDraftMode='create';
  assert.deepEqual(Array.from(context.modelFormProviders()),['openai']);
});

test('model dialog labels and OAuth instructions match the selected language', () => {
  for (const lang of ['zh', 'en']) {
    const context = sandbox(lang);
    const html = context.renderModelConfigurationForm();
    assert.ok(html.includes(lang === 'zh' ? '>提供商 ' : '>Provider '));
    assert.ok(html.includes(lang === 'zh' ? '点击下方' : 'below'));
    if (lang === 'en') assert.doesNotMatch(html, /[\u3400-\u9fff]/);
    context.modelProviders = () => [];
    assert.ok(context.renderModelConfigurationForm().includes(lang === 'zh' ? '暂无提供商' : 'No provider'));
  }
});

test('Terra selection explains account access in both languages without changing existing models', () => {
  for (const lang of ['zh', 'en']) {
    const context = sandbox(lang);
    context.state.modelDraftKey = 'openai/gpt-6.1-terra';
    context.modelsForProvider = () => [{key:'openai/gpt-6.1-terra',name:'GPT-6.1 Terra'}, {key:'openai/gpt-5.5',name:'GPT-5.5'}];
    const html = context.renderModelConfigurationForm();
    assert.match(html, /value="openai\/gpt-6.1-terra" selected/);
    assert.ok(html.includes(lang === 'zh' ? '当前账号的模型权限' : 'your account’s model access'));
    if (lang === 'en') assert.doesNotMatch(html, /[\u3400-\u9fff]/);
    context.state.modelDraftKey = 'openai/gpt-5.5';
    assert.doesNotMatch(context.renderModelConfigurationForm(), /当前账号的模型权限|your account’s model access/);
  }
});

test('providers requiring external authentication show instructions and prevent credential entry', () => {
  const context = sandbox();
  for (const provider of ['claude-cli', 'github-copilot']) {
    context.state.modelDraftMode = 'edit';
    context.state.modelDraftOriginalKey = `${provider}/existing-model`;
    context.state.modelProviderSelection = provider;
    assert.ok(context.renderModelConfigurationForm().includes('dedicated authentication'));
    assert.match(context.renderModelConfigurationForm(), /id="modelAPIKey"[^>]*disabled/);
  }
  assert.equal(context.modelProviderUsesExternalAuth('openai'), false);
});

test('refreshing a model dialog preserves its selected region and unsaved API key', () => {
  const context = sandbox();
  const inputs = {
    modelAPIKey: { value: 'test-unsaved-key' },
    modelProviderSelect: { value: 'minimax' },
    modelEndpointMode: { value: 'international' },
  };
  context.document = { getElementById: id => inputs[id] };
  for (const name of ['clearModelDraftAPIKey', 'preserveModelDraftAPIKey', 'restoreModelDraftAPIKey']) vm.runInContext(functionSource(name), context);
  context.preserveModelDraftAPIKey();
  inputs.modelAPIKey.value = '';
  context.restoreModelDraftAPIKey();
  assert.equal(inputs.modelAPIKey.value, 'test-unsaved-key');
  context.state.modelProviderSelection = 'minimax';
  assert.match(context.renderModelConfigurationForm(), /value="international" selected/);
  context.clearModelDraftAPIKey();
  assert.equal(context.state.modelDraftAPIKey, '');
  assert.equal(context.state.modelDraftEndpointMode, '');
});

test('retrying clears stale feedback immediately, preserves the draft, and shows only the latest result', () => {
  const progress = {
    en: { testing: 'Running a real model test.', validating: 'Validating and saving model configuration.', saving: 'Saving model configuration…' },
    zh: { testing: '正在发起真实模型测试', validating: '正在验证并保存模型配置', saving: '正在保存模型配置' },
  };
  for (const lang of ['en', 'zh']) {
    for (const operation of ['testing', 'validating', 'saving']) {
      const context = sandbox(lang);
      Object.assign(context.state, { modelModalOperation: '', modelModalOperationToken: 0, modelTestLoading: false, modelDraftKey: 'openai/test-model' });
      context.modelsForProvider = () => [{ key: 'openai/test-model', name: 'Test model' }];
      const inputs = {
        modalBackdrop: { hidden: false },
        modalFooter: { innerHTML: '' },
        modelVersionSelect: { value: 'openai/test-model' },
        modelProviderSelect: { value: 'openai' },
        modelAPIKey: { value: 'unsaved-test-credential' },
        modelEndpointMode: { value: 'international' },
      };
      let html = '';
      inputs.modalBody = {
        get innerHTML() { return html; },
        set innerHTML(value) {
          html = value;
          // Rebuilding the form replaces its password field with an empty one.
          inputs.modelAPIKey.value = '';
        },
      };
      context.document = { getElementById: id => inputs[id] };
      context.applyIcons = () => {};
      for (const name of ['modelModalBusy', 'preserveModelDraftAPIKey', 'restoreModelDraftAPIKey', 'refreshModelConfigurationModal', 'beginModelModalOperation', 'endModelModalOperation']) {
        vm.runInContext(functionSource(name), context);
      }
      context.state.modelTestResult = { ok: false, message: 'previous-attempt-failed' };
      context.refreshModelConfigurationModal();
      assert.match(html, /previous-attempt-failed/);

      const token = context.beginModelModalOperation(operation);
      assert.equal(context.state.modelTestResult, null);
      assert.doesNotMatch(html, /previous-attempt-failed|model-test-summary full warning/);
      assert.ok(html.includes(progress[lang][operation]));
      assert.match(html, /value="openai\/test-model" selected/);
      assert.doesNotMatch(html, /id="modelEndpointMode"/);
      assert.equal(context.state.modelDraftEndpointMode, 'international');
      assert.equal(inputs.modelAPIKey.value, 'unsaved-test-credential');
      assert.equal((inputs.modalFooter.innerHTML.match(/ disabled/g) || []).length, 3);
      if (lang === 'en') assert.doesNotMatch(html, /[\u3400-\u9fff]/);

      const latestFailure = { ok: false, message: 'current-attempt-failed' };
      context.state.modelTestResult = latestFailure;
      assert.equal(context.beginModelModalOperation('saving'), false);
      assert.equal(context.state.modelTestResult, latestFailure, 'a blocked click must not erase the active result');
      context.endModelModalOperation(token);
      assert.match(html, /current-attempt-failed/);
      assert.doesNotMatch(html, /previous-attempt-failed/);

      const retryToken = context.beginModelModalOperation(operation);
      assert.doesNotMatch(html, /current-attempt-failed/);
      context.state.modelTestResult = { ok: true, message: 'latest-attempt-passed' };
      context.endModelModalOperation(retryToken);
      assert.match(html, /latest-attempt-passed/);
      assert.match(html, /model-test-summary full success/);
      assert.equal(inputs.modelAPIKey.value, 'unsaved-test-credential');
    }
  }
});

test('Validate & Save uses the MiniMax region which actually passed testing', async () => {
  const context = sandbox();
  context.blockModelOperation = () => false;
  context.currentModelConfiguration = () => ({ provider: 'minimax', model: 'minimax/MiniMax-M3', endpointMode: 'auto' });
  context.validateModelConfiguration = () => true;
  context.beginModelModalOperation = () => 1;
  context.endModelModalOperation = () => {};
  context.testModelConnection = async () => ({ ok: true, endpointMode: 'international' });
  let saved;
  context.saveModelConfiguration = async (_button, options) => { saved = options.configuration; };
  vm.runInContext(functionSource('validateCurrentModelConfiguration'), context);
  await context.validateCurrentModelConfiguration({});
  assert.equal(saved.endpointMode, 'international');
  assert.equal(saved.preserveTestResult, true);
  context.testModelConnection = async () => ({ ok: false });
  saved = undefined;
  await context.validateCurrentModelConfiguration({});
  assert.equal(saved, undefined, 'failed test must never save');
});

test('Google Gemini form uses native-provider guidance and bilingual failure messages', () => {
  const messages = [
    '当前网络出口地区不支持 Google Gemini API，请检查网络出口是否位于受支持地区',
    'Google Gemini API Key 无效，请检查并更新 Key',
    'Google Gemini API 未启用，请在 Key 所属项目中启用 Generative Language API',
    'Google Gemini 配额不足或请求受限，请检查项目配额、计费状态，或稍后重试',
    'Google Gemini 拒绝访问，请检查 API Key 的项目权限和使用限制',
    '所选 Gemini 模型不存在或不支持文本生成，请选择其他模型后重试',
    'Google Gemini 未返回文本，请重试或选择其他文本模型',
    'Google Gemini 调用失败，请检查 Key、项目权限和模型状态',
  ];
  for (const lang of ['en', 'zh']) {
    const context = sandbox(lang);
    context.state.modelProviderSelection = 'google';
    context.modelProviders = () => ['google'];
    const html = context.renderModelConfigurationForm();
    assert.doesNotMatch(html, /discover-google-models|googleCatalogNotice|获取可用模型|Fetch available models/);
    assert.match(html, /Google AI Studio/);
    assert.doesNotMatch(html, /Sign in with ChatGPT/);
    if (lang === 'en') assert.doesNotMatch(html, /[\u3400-\u9fff]/);
    for (const message of messages) {
      if (lang === 'en') assert.doesNotMatch(context.localizedModelTestMessage(message), /[\u3400-\u9fff]/);
      else assert.equal(context.localizedModelTestMessage(message), message);
    }
  }
});

