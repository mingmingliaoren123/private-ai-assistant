import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';

const source = fs.readFileSync(new URL('../a100-web/assets/app.js', import.meta.url), 'utf8');
const chinese = '升级包与当前应用所属厂家不一致，请选择同一厂家的升级包。当前程序和配置未更改。';
const english = 'The upgrade package and the installed application are from different manufacturers. Select a package from the same manufacturer. The current application and configuration were not changed.';

function createContext(lang) {
  const context = vm.createContext({
    state: { lang },
    FormData: class FormData {},
    localizeEnglishValue: value => value,
    fetch: async () => ({
      ok: false,
      status: 400,
      json: async () => ({ error: { code: 'UPGRADE_CUSTOMER_MISMATCH', message: chinese } }),
    }),
  });
  vm.runInContext(source.slice(source.indexOf('async function apiFetch('), source.indexOf('\nasync function initBranding(')), context);
  vm.runInContext(source.slice(source.indexOf('function offlineUpgradeStatusText('), source.indexOf('\nfunction showOfflineUpgradeResult(')), context);
  return context;
}

for (const [lang, expected] of [['zh', chinese], ['en', english]]) {
  test(`manufacturer rejection is clear and localized: ${lang}`, async () => {
    const context = createContext(lang);
    await assert.rejects(context.apiFetch('/api/v1/upgrade/import'), error => {
      assert.equal(error.message, expected);
      assert.equal(error.code, 'UPGRADE_CUSTOMER_MISMATCH');
      assert.doesNotMatch(error.message, /anfu|huafu|dingtu|安富华|华富|鼎图/i);
      return true;
    });
    assert.equal(context.offlineUpgradeStatusText(chinese, 'UPGRADE_VALIDATION_FAILED'), expected);
  });
}

test('other validation failures retain their existing fallback', () => {
  const context = createContext('en');
  assert.equal(context.offlineUpgradeStatusText('unknown detail', 'UPGRADE_VALIDATION_FAILED'),
    'Upgrade validation failed. The current version was not replaced.');
});
