import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';

const source = fs.readFileSync(new URL('../a100-web/assets/app.js', import.meta.url), 'utf8');
const save = source.slice(source.indexOf('async function saveChannelAccount(channel)'), source.indexOf('\nfunction renderChannelAccountSaveStatus('));

for (const lang of ['zh', 'en']) {
  for (const ready of [false, true]) {
    test(`WeCom ${lang}: ${ready ? 'ready' : 'pending'} save survives a failing status refresh`, async () => {
      const feedback = [], notifications = [], loading = [];
      const sandbox = {
        blockChannelOperation: () => false, isChannelActionLoading: () => false,
        formText: id => ({ channelAccount: 'default', channelToken: 'fixture-bot', channelSecret: 'fixture-secret' })[id],
        text: (zh, en) => lang === 'zh' ? zh : en,
        setChannelActionLoading() {}, clearChannelActionLoading() {},
        setChannelSaveButtonLoading: (_, value) => loading.push(value),
        apiFetch: async () => ({ updated: true, ready, connecting: !ready }),
        loadOpenClawChannels: async () => {},
        refreshChannelStatus: async () => { throw new Error('Gateway temporarily restarting'); },
        renderChannelAccountSaveStatus: (...args) => feedback.push(args),
        toast: (...args) => notifications.push(args),
        channelLocalizedMessage: (_, zh, en) => lang === 'zh' ? zh : en,
      };
      vm.createContext(sandbox);
      vm.runInContext(save, sandbox);
      await sandbox.saveChannelAccount('wecom');
      assert.equal(feedback.length, 2);
      assert.equal(feedback[0][0], 'pending');
      assert.match(feedback[0][1], /正在验证|Validating/);
      const result = feedback[1];
      assert.equal(result[0], ready ? 'success' : 'pending');
      assert.match(result[1], ready ? /绑定成功|binding successful/ : /连接待确认|connection pending/);
      assert.ok(!notifications.some(item => /配置失败|configuration failed/.test(item[0])));
      if (!ready) assert.ok(!result.join(' ').includes('ready to send'));
      assert.deepEqual(loading, [true, false]);
    });
  }
}
