import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';

const source = fs.readFileSync(new URL('../a100-web/assets/app.js', import.meta.url), 'utf8');
const lockSource = source.slice(source.indexOf('function modelModalBusy()'), source.indexOf('\nfunction renderModelConfigurationForm()'));

function createLock() {
  const sandbox = {
    state: { modelModalOperation: '', modelModalOperationToken: 0, modelTestLoading: false },
    refreshModelConfigurationModal() {},
  };
  vm.createContext(sandbox);
  vm.runInContext(lockSource, sandbox);
  return sandbox;
}

test('model modal operations are mutually exclusive and release cleanly', () => {
  const sandbox = createLock();
  const testingToken = sandbox.beginModelModalOperation('testing');
  assert.equal(typeof testingToken, 'number');
  assert.equal(sandbox.state.modelModalOperation, 'testing');
  assert.equal(sandbox.beginModelModalOperation('saving'), false);
  sandbox.endModelModalOperation(testingToken);
  assert.equal(sandbox.state.modelModalOperation, '');
  const savingToken = sandbox.beginModelModalOperation('saving');
  assert.equal(typeof savingToken, 'number');
  assert.notEqual(savingToken, testingToken);
});

test('a stale completion cannot release a newer model operation', () => {
  const sandbox = createLock();
  const firstToken = sandbox.beginModelModalOperation('validating');
  sandbox.endModelModalOperation(firstToken);
  const secondToken = sandbox.beginModelModalOperation('testing');
  sandbox.endModelModalOperation(firstToken);
  assert.equal(sandbox.state.modelModalOperation, 'testing');
  sandbox.endModelModalOperation(secondToken);
  assert.equal(sandbox.state.modelModalOperation, '');
});

test('all three model modal action buttons are disabled while the modal is busy', () => {
  const footer = source.slice(source.indexOf("data-action=\"validate-model-config\""), source.indexOf('\n  applyIcons();', source.indexOf('function refreshModelConfigurationModal')));
  assert.equal((footer.match(/modelModalBusy\(\)(?: \|\| modelProviderUsesExternalAuth\(state.modelProviderSelection\))?\?'disabled':''/g) || []).length, 6);
});
