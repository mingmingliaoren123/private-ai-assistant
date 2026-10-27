import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';

const source = fs.readFileSync(new URL('../sta100-web/assets/app.js', import.meta.url), 'utf8');
const sync = source.slice(source.indexOf('function syncOpenClawGatePrompt()'), source.indexOf('\nasync function loadOpenClawModels('));

function runPrompt({ gatewayState = '', manualRestarting = false, modelSyncing = false } = {}) {
  const backdrop = { hidden: false };
  const banner = { hidden: true, dataset: {} };
  const copy = { textContent: '' };
  const iconSlot = { innerHTML: '' };
  const action = { hidden: true, innerHTML: '' };
  const nodes = { gatewayBlockBackdrop: backdrop, openClawStatusBanner: banner, openClawStatusCopy: copy, openClawStatusIcon: iconSlot, openClawStatusAction: action };
  const sandbox = {
    state: {
      openClawOperationState: { gateway: { state: gatewayState } },
      openClawModels: { gatewaySyncState: modelSyncing ? 'syncing' : 'ready' },
      openClawRestart: { phase: manualRestarting ? 'restarting' : 'idle' },
      openClawGatePromptState: '',
    },
    document: { getElementById: id => nodes[id] || null },
    icon: name => `<i data-lucide="${name}"></i>`,
    text: zh => zh,
    applyIcons() {},
  };
  vm.createContext(sandbox);
  vm.runInContext(sync, sandbox);
  sandbox.syncOpenClawGatePrompt();
  return { backdrop, banner, copy, iconSlot, action };
}

test('automatic OpenClaw restart uses the shared spinning loader icon', () => {
  const result = runPrompt({ gatewayState: 'restarting' });
  assert.equal(result.banner.hidden, false);
  assert.equal(result.banner.dataset.state, 'restarting');
  assert.match(result.iconSlot.innerHTML, /loader-circle/);
});

test('manual OpenClaw restart immediately uses the same restart prompt and icon', () => {
  const result = runPrompt({ gatewayState: 'ready', manualRestarting: true });
  assert.equal(result.banner.hidden, false);
  assert.equal(result.banner.dataset.state, 'restarting');
  assert.match(result.iconSlot.innerHTML, /loader-circle/);
  assert.match(result.copy.textContent, /OpenClaw 正在重启/);
});

test('a failed gateway remains an error state even during a manual restart request', () => {
  const result = runPrompt({ gatewayState: 'failed', manualRestarting: true });
  assert.equal(result.banner.dataset.state, 'failed');
  assert.match(result.iconSlot.innerHTML, /triangle-alert/);
});
