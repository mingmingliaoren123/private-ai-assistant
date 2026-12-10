import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { test } from 'node:test';
import adapter from './openclaw-runtime/minimax-m4.cjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const patch = path.join(root, 'scripts/patch-openclaw-minimax-m4.mjs');
const baseModel = { id: 'MiniMax-M4', api: 'anthropic-messages', provider: 'minimax', reasoning: true,
  input: ['text', 'image'], contextWindow: 1000000, maxTokens: 131072,
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } };

function chunk(dir, pattern, symbol) {
  const files = fs.readdirSync(path.join(dir, 'dist')).filter(name => pattern.test(name) && fs.readFileSync(path.join(dir, 'dist', name), 'utf8').includes(symbol));
  assert.equal(files.length, 1, symbol);
  return path.join(dir, 'dist', files[0]);
}
function prepare(t, arch) {
  const source = path.join(root, '.deps/openclaw/package-linux-' + arch);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'a100-m4-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.copyFileSync(path.join(source, 'package.json'), path.join(dir, 'package.json'));
  execFileSync('cp', ['-al', path.join(source, 'dist'), path.join(dir, 'dist')]);
  fs.symlinkSync(path.join(root, '.deps/openclaw/linux-amd64'), path.join(dir, 'node_modules'));
  return { dir, source };
}
function apply(dir) { execFileSync(process.execPath, [patch, dir], { stdio: 'pipe' }); }
function sse(tool = false) {
  const events = [
    { type: 'message_start', message: { id: 'msg_test', type: 'message', role: 'assistant', model: 'MiniMax-M4', content: [], usage: { input_tokens: 10, output_tokens: 0 } } },
    { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'Need to check.' } },
    { type: 'content_block_stop', index: 0 },
    { type: 'content_block_start', index: 1, content_block: tool ? { type: 'tool_use', id: 'tool_1', name: 'lookup', input: {} } : { type: 'text', text: '' } },
    { type: 'content_block_delta', index: 1, delta: tool ? { type: 'input_json_delta', partial_json: '{"city":"Shenzhen"}' } : { type: 'text_delta', text: 'OK' } },
    { type: 'content_block_stop', index: 1 },
    { type: 'message_delta', delta: { stop_reason: tool ? 'tool_use' : 'end_turn', stop_sequence: null }, usage: { output_tokens: 20 } },
    { type: 'message_stop' }
  ];
  return events.map(event => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join('');
}

for (const arch of ['amd64', 'arm64']) test(`${arch}: pinned native M4 model, stream, tools and regression coverage`, async t => {
  const { dir, source } = prepare(t, arch);
  const originalFile = chunk(source, /^anthropic-.*\.js$/, 'const streamSimpleAnthropic =');
  const original = fs.readFileSync(originalFile, 'utf8');
  apply(dir);
  const files = [
    chunk(dir, /^anthropic-.*\.js$/, 'const streamSimpleAnthropic ='),
    chunk(dir, /^proxy-.*\.js$/, 'function createMinimaxThinkingDisabledWrapper'),
    chunk(dir, /^thinking-.*\.js$/, 'function resolveMinimaxThinkingProfile'),
    chunk(dir, /^provider-models-.*\.js$/, 'const MINIMAX_TEXT_MODEL_CATALOG'),
    chunk(dir, /^sanitize-unicode-.*\.js$/, 'function getSupportedThinkingLevels'),
  ];
  const once = files.map(f => fs.readFileSync(f, 'utf8'));
  apply(dir);
  assert.deepEqual(files.map(f => fs.readFileSync(f, 'utf8')), once, 'patch idempotence');
  assert.equal(fs.readFileSync(originalFile, 'utf8'), original, 'hardlinked cache must not change');
  for (const f of files) execFileSync(process.execPath, ['--check', f]);
  const { streamSimpleAnthropic } = await import(pathToFileURL(files[0]));
  const { o: wrap } = await import(pathToFileURL(files[1]));
  const { t: profile } = await import(pathToFileURL(files[2]));
  const catalog = await import(pathToFileURL(files[3]));
  const clampModule = await import(pathToFileURL(files[4]));
  assert.equal(profile('MiniMax-M4').defaultLevel, 'max');
  assert.deepEqual(profile('MiniMax-M4').levels.map(x => x.id), ['low', 'medium', 'high', 'xhigh', 'max']);
  assert.equal(profile('MiniMax-M3').defaultLevel, 'adaptive');
  assert.equal(profile('MiniMax-M2.7').defaultLevel, 'off');
  assert.equal(catalog.t, 'MiniMax-M3', 'do not switch existing default model');
  assert.equal(catalog.r['MiniMax-M4'].contextWindow, 1000000);
  const { v: cost } = await import(pathToFileURL(chunk(dir, /^model-definitions-.*\.js$/, 'function resolveMinimaxApiCost(modelId)')));
  assert.deepEqual(cost('MiniMax-M4'), { input: 0.8, output: 3.1, cacheRead: 0.05, cacheWrite: 0 });
  assert.equal(cost('MiniMax-M3').input, 0.6);
  assert.equal(clampModule.u(baseModel, 'max'), 'max');
  assert.equal(clampModule.u(baseModel, 'xhigh'), 'xhigh');

  // Verify the actual default resolver, not just the provider profile helper.
  const resolver = await import(pathToFileURL(chunk(dir, /^thinking-.*\.js$/, 'function resolveThinkingDefaultForModel(params)')));
  assert.equal(resolver.s({ provider: 'minimax', model: 'MiniMax-M4' }), 'max');

  const requests = [];
  let mode = 'text';
  const server = http.createServer(async (req, res) => {
    let body = ''; for await (const data of req) body += data;
    requests.push({ path: req.url, headers: req.headers, payload: JSON.parse(body) });
    if (mode === 'hold') { req.on('close', () => res.end()); return; }
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.end(sse(mode === 'tool'));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const model = { ...baseModel, baseUrl: `http://127.0.0.1:${server.address().port}/anthropic` };
  const options = { apiKey: 'local-test-key', maxRetries: 0, timeoutMs: 2000 };
  const context = { messages: [{ role: 'user', content: 'hello', timestamp: Date.now() }] };
  for (const level of [undefined, 'low', 'medium', 'high', 'xhigh', 'max']) {
    const result = await wrap(streamSimpleAnthropic, level)(model, context, options).result();
    assert.equal(result.stopReason, 'stop', result.errorMessage);
    assert.equal(result.content.find(b => b.type === 'text')?.text, 'OK');
    const last = requests.at(-1);
    assert.equal(last.path, '/anthropic/v1/messages');
    assert.equal(last.headers['x-api-key'], 'local-test-key');
    assert.equal(last.payload.output_config.effort, level ?? 'max');
    assert.deepEqual(last.payload.thinking, { type: 'adaptive' });
    assert.equal(last.payload.max_tokens, 131072);
  }
  // Replay actual unsigned native thinking + tool result, and preserve images.
  mode = 'tool';
  const tools = [{ name: 'lookup', description: 'Lookup weather', parameters: { type: 'object', properties: { city: { type: 'string' } } } }];
  const first = await wrap(streamSimpleAnthropic)(model, { ...context, tools }, options).result();
  assert.equal(first.stopReason, 'toolUse', first.errorMessage);
  assert.equal(first.content.find(b => b.type === 'toolCall')?.arguments.city, 'Shenzhen');
  mode = 'text';
  const messages = [...context.messages, first, { role: 'toolResult', toolCallId: 'tool_1', toolName: 'lookup', content: [{ type: 'text', text: 'Sunny' }], isError: false, timestamp: Date.now() },
    { role: 'user', content: [{ type: 'image', mimeType: 'image/png', data: 'iVBORw0KGgo=' }, { type: 'text', text: 'check' }], timestamp: Date.now() }];
  let hookCalls = 0;
  const final = await wrap(streamSimpleAnthropic)(model, { messages, tools }, { ...options, maxTokens: 4096,
    onPayload: async payload => { hookCalls++; return { ...payload, thinking: { type: 'disabled' }, tool_choice: { type: 'any' } }; }
  }).result();
  assert.equal(final.stopReason, 'stop', final.errorMessage);
  assert.equal(hookCalls, 1);
  const finalPayload = requests.at(-1).payload;
  assert.equal(finalPayload.max_tokens, 4096);
  assert.equal(finalPayload.tool_choice.type, 'auto');
  const assistant = finalPayload.messages.find(x => x.role === 'assistant');
  assert.equal(assistant.content[0].type, 'thinking');
  assert.equal(assistant.content[0].thinking, 'Need to check.');
  assert.ok(assistant.content.some(b => b.type === 'tool_use'));
  assert.ok(finalPayload.messages.some(x => Array.isArray(x.content) && x.content.some(b => b.type === 'tool_result')));
  assert.ok(finalPayload.messages.some(x => Array.isArray(x.content) && x.content.some(b => b.type === 'image')));
  await wrap(streamSimpleAnthropic)(model, { ...context, tools }, { ...options,
    onPayload: payload => { payload.tool_choice = { type: 'none' }; }
  }).result();
  assert.equal(requests.at(-1).payload.tools, undefined, 'disallowing tools must not enable automatic tool calls');
  assert.equal(requests.at(-1).payload.tool_choice, undefined);

  // Legacy wrappers/payloads must stay byte-for-byte compatible in behavior.
  for (const id of ['MiniMax-M3', 'MiniMax-M2.7', 'MiniMax-M2.7-highspeed']) {
    const result = await wrap(streamSimpleAnthropic)({ ...model, id }, context, { ...options, maxTokens: 32 }).result();
    assert.equal(result.stopReason, 'stop', result.errorMessage);
    const payload = requests.at(-1).payload;
    assert.equal(payload.max_tokens, 32);
    assert.equal(payload.output_config, undefined);
    assert.equal(payload.thinking?.type, id === 'MiniMax-M3' ? undefined : 'disabled');
  }
  const anthropic = await wrap(streamSimpleAnthropic)({ ...model, id: 'claude-test', provider: 'anthropic' }, context, options).result();
  assert.equal(anthropic.stopReason, 'stop');
  assert.equal(requests.at(-1).payload.thinking.type, 'disabled');

  // Confirm only M4's old official CN hostname maps to the new official host.
  let mapped;
  const stopped = await wrap(streamSimpleAnthropic)({ ...baseModel, baseUrl: 'https://api.minimaxi.com/anthropic' }, context,
    { ...options, onPayload: (_payload, actualModel) => { mapped = actualModel.baseUrl; throw new Error('stop before network'); } }).result();
  assert.equal(mapped, 'https://api.minimax.cn/anthropic');
  assert.match(stopped.errorMessage, /stop before network/);
  mode = 'hold';
  const controller = new AbortController();
  const run = wrap(streamSimpleAnthropic)(model, context, { ...options, signal: controller.signal });
  setTimeout(() => controller.abort(), 30);
  const cancelled = await run.result();
  assert.ok(['aborted', 'error'].includes(cancelled.stopReason), cancelled.stopReason);
});

test('M4 patch rejects incompatible versions and damaged anchors without partial edits', t => {
  const { dir } = prepare(t, 'amd64');
  const manifest = path.join(dir, 'package.json');
  const original = fs.readFileSync(manifest, 'utf8');
  fs.writeFileSync(manifest, JSON.stringify({ version: '2026.6.9' }));
  assert.throws(() => apply(dir), /Unsupported OpenClaw version/);
  fs.writeFileSync(manifest, original);
  const file = chunk(dir, /^anthropic-.*\.js$/, 'const streamSimpleAnthropic =');
  fs.unlinkSync(file); fs.writeFileSync(file, 'const streamSimpleAnthropic = null;');
  const catalog = chunk(dir, /^provider-models-.*\.js$/, 'const MINIMAX_TEXT_MODEL_CATALOG');
  const before = fs.readFileSync(catalog, 'utf8');
  assert.throws(() => apply(dir), /Unexpected MiniMax M4 anchor/);
  assert.equal(fs.readFileSync(catalog, 'utf8'), before);
});

test('M4 identity guard leaves other models and custom gateways untouched', () => {
  for (const other of [{ ...baseModel, id: 'MiniMax-M3' }, { ...baseModel, provider: 'anthropic' }, { ...baseModel, api: 'openai-completions' }]) assert.equal(adapter.isModel(other), false);
  for (const baseUrl of ['https://api.minimax.io/anthropic', 'https://gateway.example/anthropic']) {
    const model = { ...baseModel, baseUrl };
    assert.equal(adapter.prepare(model, {}, {}).model, model);
  }
  const deploy = fs.readFileSync(path.join(root, 'scripts/deploy-local-release.sh'), 'utf8');
  assert.ok(deploy.indexOf('copy_tree_fast "$package_source" "$RELEASE_DIR/openclaw"') < deploy.indexOf('node "$ROOT/scripts/patch-openclaw-minimax-m4.mjs" "$RELEASE_DIR/openclaw"'));
});
