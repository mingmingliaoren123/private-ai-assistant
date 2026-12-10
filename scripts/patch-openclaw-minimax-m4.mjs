import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Patch the release copy, never the shared dependency cache. Validate every
// anchor before writing; rename breaks any hardlinks created by fast copying.
const root = path.resolve(process.argv[2] || '.');
if (process.argv.length !== 3) throw new Error('Usage: patch-openclaw-minimax-m4.mjs <package-root>');
if (JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version !== '2026.6.8') {
  throw new Error('Unsupported OpenClaw version for MiniMax M4');
}
const dist = path.join(root, 'dist');
const marker = '// A100 MiniMax M4 v1\n';
const edits = new Map();
function edit(pattern, symbol, transform) {
  const matches = fs.readdirSync(dist).filter(name => pattern.test(name) && fs.readFileSync(path.join(dist, name), 'utf8').includes(symbol));
  if (matches.length !== 1) throw new Error(`Expected one MiniMax M4 target: ${symbol}`);
  const file = path.join(dist, matches[0]);
  const source = fs.readFileSync(file, 'utf8');
  if (!source.startsWith(marker)) edits.set(file, marker + transform(source));
}
function replace(source, from, to) {
  if (source.split(from).length !== 2) throw new Error(`Unexpected MiniMax M4 anchor: ${from}`);
  return source.replace(from, to);
}
const helperImport = 'import a100MiniMaxM4 from "../scripts/minimax-m4.cjs";\n';
edit(/^provider-models-.*\.js$/, 'const MINIMAX_TEXT_MODEL_CATALOG', source => {
  source = replace(source, 'const MINIMAX_TEXT_MODEL_ORDER = [', 'const MINIMAX_TEXT_MODEL_ORDER = [\n\t"MiniMax-M4",');
  source = replace(source, 'const MINIMAX_TEXT_MODEL_CATALOG = {', 'const MINIMAX_TEXT_MODEL_CATALOG = {\n\t"MiniMax-M4": { name: "MiniMax M4", reasoning: true, input: ["text", "image"], contextWindow: 1e6 },');
  return replace(source, '["minimax-m3", "minimax-m2.7"]', '["minimax-m4", "minimax-m3", "minimax-m2.7"]');
});
edit(/^thinking-.*\.js$/, 'function resolveMinimaxThinkingProfile(modelId)', source => replace(source,
  'function resolveMinimaxThinkingProfile(modelId) {',
  'function resolveMinimaxThinkingProfile(modelId) {\n\tif (modelId === "MiniMax-M4") return { levels: ["low", "medium", "high", "xhigh", "max"].map(id => ({ id })), defaultLevel: "max" };'));
edit(/^model-definitions-.*\.js$/, 'function resolveMinimaxApiCost(modelId)', source => replace(source,
  'function resolveMinimaxApiCost(modelId) {',
  'function resolveMinimaxApiCost(modelId) {\n\tif (modelId === "MiniMax-M4") return { input: 0.8, output: 3.1, cacheRead: 0.05, cacheWrite: 0 };'));
edit(/^sanitize-unicode-.*\.js$/, 'function getSupportedThinkingLevels(model)', source => helperImport + replace(source,
  'function getSupportedThinkingLevels(model) {',
  'function getSupportedThinkingLevels(model) {\n\tif (a100MiniMaxM4.isModel(model)) return ["low", "medium", "high", "xhigh", "max"];'));
edit(/^proxy-.*\.js$/, 'function createMinimaxThinkingDisabledWrapper', source => helperImport + replace(source,
  '\t\tconst requiresThinking = isMinimaxModelRequiringThinking(model);',
  '\t\tif (a100MiniMaxM4.isModel(model)) return underlying(model, context, { ...options, reasoning: a100MiniMaxM4.effort(thinkingLevel) });\n\t\tconst requiresThinking = isMinimaxModelRequiringThinking(model);'));
edit(/^anthropic-.*\.js$/, 'const streamSimpleAnthropic =', source => {
  source = replace(source, '\tconst base = buildBaseOptions(model, options, apiKey);',
    '\tconst base = buildBaseOptions(model, options, apiKey);\n\tif (a100MiniMaxM4.isModel(model)) {\n\t\tconst request = a100MiniMaxM4.prepare(model, base, options);\n\t\treturn streamAnthropic(request.model, context, request.options);\n\t}');
  source = replace(source, '\t\t\t\tif (!thinkingSignature) blocks.push({',
    '\t\t\t\tif (!thinkingSignature && a100MiniMaxM4.isModel(model)) blocks.push({ type: "thinking", thinking: block.thinking });\n\t\t\t\telse if (!thinkingSignature) blocks.push({');
  return helperImport + source;
});
edits.set(path.join(root, 'scripts/minimax-m4.cjs'), fs.readFileSync(fileURLToPath(new URL('./openclaw-runtime/minimax-m4.cjs', import.meta.url)), 'utf8'));
for (const [file, content] of edits) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.a100-m4-${process.pid}`;
  try {
    fs.writeFileSync(temporary, content);
    fs.renameSync(temporary, file);
  } finally {
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
  }
}
console.log('MiniMax M4 adaptation verified');
