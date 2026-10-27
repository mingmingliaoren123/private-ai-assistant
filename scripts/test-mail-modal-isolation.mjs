import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';

const source = fs.readFileSync(new URL('../sta100-web/assets/app.js', import.meta.url), 'utf8');
const refresh = source.slice(source.indexOf('function refreshMailAgentChat()'), source.indexOf('\nasync function loadMailAgentHistory()'));

function runRefresh({ hidden = false, context = { kind: 'mail-agent' } } = {}) {
  const body = { innerHTML: 'wechat-qr-panel' };
  const input = { value: 'mail draft' };
  const sandbox = {
    state: { modalContext: context, mailAgentChatDraft: '' },
    document: { getElementById: id => ({ modalBackdrop: { hidden }, modalBody: body, mailChatInput: input }[id] || null) },
    renderMailAgentChatBody: () => 'mail-agent-chat',
    applyIcons() {},
    wireMailAgentChat() {},
  };
  vm.createContext(sandbox);
  vm.runInContext(refresh, sandbox);
  sandbox.refreshMailAgentChat();
  return { body, state: sandbox.state };
}

test('mail refresh updates only the active mail-agent modal', () => {
  const result = runRefresh();
  assert.equal(result.body.innerHTML, 'mail-agent-chat');
  assert.equal(result.state.mailAgentChatDraft, 'mail draft');
});

test('late mail refresh cannot overwrite an active channel QR modal', () => {
  const result = runRefresh({ context: { kind: 'channel-qr', channel: 'openclaw-weixin' } });
  assert.equal(result.body.innerHTML, 'wechat-qr-panel');
  assert.equal(result.state.mailAgentChatDraft, '');
});

test('late mail refresh cannot render after the modal is closed', () => {
  const result = runRefresh({ hidden: true, context: null });
  assert.equal(result.body.innerHTML, 'wechat-qr-panel');
  assert.equal(result.state.mailAgentChatDraft, '');
});
