import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
const require = createRequire(import.meta.url);
const { chromium } = require('../.deps/openclaw/linux-amd64/playwright-core');
const source = fs.readFileSync(new URL('../a100-web/assets/app.js', import.meta.url), 'utf8');
function extract(name) {
  const match = new RegExp(`^(?:async )?function ${name}\\(`, 'm').exec(source);
  assert.ok(match, name);
  const rest = source.slice(match.index + match[0].length);
  const end = /\n(?:async )?function /.exec(rest);
  return source.slice(match.index, end ? match.index + match[0].length + end.index : undefined);
}

test('Google dialog keeps native model testing without catalog discovery in Chromium', async () => {
  const browser = await chromium.launch({executablePath:process.env.A100_TEST_CHROME || '/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
  try {
    for (const lang of ['en','zh']) {
      const page = await browser.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.setContent('<div id="modalBackdrop"><div id="modalBody"></div><div id="modalFooter"></div></div>');
      await page.addScriptTag({content:`
        var state = {lang:${JSON.stringify(lang)}, modelProviderSelection:'google',modelDraftMode:'create',modelDraftKey:'',modelModalOperation:'',modelModalOperationToken:0};
        var requests = 0;
        function text(zh,en){return state.lang === 'en'?en:zh;}
        function escapeHTML(s){return String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');}
        var escapeAttr=escapeHTML;
        function icon(){return '';}
        function applyIcons(){}
        function localizeEnglishValue(s){return s;}
        function getModelCatalog(){return [{key:'google/gemini-2.5-flash',name:'Gemini 2.5 Flash'},{key:'google/gemini-2.5-pro',name:'Gemini 2.5 Pro'}];}
        function configuredModelKeySet(){return new Set();}
        function configuredModelKeys(){return [];}
        function getConfiguredModelList(){return [];}
        function modelProvider(key){return key.split('/')[0];}
        function modelProviders(){return ['google','openai'];}
        function renderOpenAIOAuthPanel(){return '';}
        function apiFetch(){requests++; throw new Error('Unexpected catalog request');}
        ${['providerDisplayName','providerStatusesByKey','providerHasConfiguredModel','modelFormProviders','modelsForProvider','modelEndpointModeFor','draftModelKey','modelModalBusy','clearModelDraftAPIKey','preserveModelDraftAPIKey','restoreModelDraftAPIKey','beginModelModalOperation','endModelModalOperation','shortModelTestMessage','localizedModelTestMessage','localizedOpenAIBackendError','modelProviderUsesExternalAuth','modelExternalAuthHint','renderModelConfigurationForm','refreshModelConfigurationModal'].map(extract).join('\n')}
        document.getElementById('modalBody').innerHTML=renderModelConfigurationForm();
      `});
      const key = page.locator('#modelAPIKey');
      assert.equal(await page.locator('#modelEndpointMode').count(),0);
      await key.fill('test-google-key');
      assert.equal(await page.locator('[data-action="discover-google-models"]').count(),0);
      assert.equal(await page.locator('#modelVersionSelect option').count(),3);
      assert.equal(await page.evaluate(()=>requests),0);
      const originalInput = await key.elementHandle();
      await key.fill('replacement-test-key');
      assert.equal(await page.evaluate(old=>old===document.getElementById('modelAPIKey'),originalInput),true);
      await page.evaluate(()=>{window.operationToken=beginModelModalOperation('testing');});
      assert.equal(await key.inputValue(),'replacement-test-key');
      assert.equal(await key.isDisabled(),true);
      assert.equal(await page.locator('[data-action="save-model-config"]').isDisabled(),true);
      assert.equal(await page.locator('[data-action="validate-model-config"]').isDisabled(),true);
      assert.equal(await page.evaluate(()=>beginModelModalOperation('saving')),false);
      await page.evaluate(()=>{state.modelTestResult={ok:false,message:'所选 Gemini 模型不存在或不支持文本生成，请选择其他模型后重试'};endModelModalOperation(window.operationToken);});
      const body = await page.locator('#modalBody').innerText();
      assert.ok(body.includes(lang==='en'?'Choose another model':'选择其他模型'));
      assert.doesNotMatch(body,/获取可用模型|Fetch available models/);
      if(lang==='en')assert.doesNotMatch(body,/[\u3400-\u9fff]/);
      assert.equal(await key.inputValue(),'replacement-test-key');
      assert.equal(await page.evaluate(()=>requests),0);
      assert.deepEqual(errors,[]);
      await page.close();
    }
  } finally {await browser.close();}
});
