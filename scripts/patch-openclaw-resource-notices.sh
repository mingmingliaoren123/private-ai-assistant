#!/usr/bin/env bash
set -euo pipefail
ROOT="${1:?usage: patch-openclaw-resource-notices.sh <openclaw-package-root>}"
node - "$ROOT" <<'NODE'
const fs = require('node:fs'), path = require('node:path');
const root = path.resolve(process.argv[2]), dist = path.join(root, 'dist');
if (JSON.parse(fs.readFileSync(path.join(root, 'package.json'))).version !== '2026.6.8') throw Error('unsupported OpenClaw resource-notice version');
for (const name of ['arm-resource-notices.cjs', 'resource-choice-ui.js', 'a100-i18n.js']) if (!fs.existsSync(path.join(root, 'scripts', name))) throw Error('missing resource notice runtime: ' + name);
const names = fs.readdirSync(dist);
function find(pattern, anchor) {
  const found = names.filter(name => pattern.test(name)).map(name => path.join(dist, name)).filter(file => fs.readFileSync(file, 'utf8').includes(anchor));
  if (found.length !== 1) throw Error('unexpected resource notice insertion point: ' + anchor);
  return found[0];
}
const delivery = find(/^task-registry-delivery-runtime-.*\.js$/, 'export { sendMessage }');
const transcript = find(/^transcript\.runtime-.*\.js$/, 'appendAssistantMessageToSessionTranscript');
const transcriptEvents = find(/^transcript-events-.*\.js$/, 'function emitSessionTranscriptUpdate(');
const header = 'import a100ResourceNotices from "../scripts/arm-resource-notices.cjs";\n' +
  `a100ResourceNotices.configure({notify:async params=>{const {sendMessage}=await import("./${path.basename(delivery)}");return sendMessage({...params,bestEffort:false,queuePolicy:"best_effort"});},\n` +
  `mirror:async params=>{const {appendAssistantMessageToSessionTranscript}=await import("./${path.basename(transcript)}");return appendAssistantMessageToSessionTranscript(params);}});\n`;
const edits = [];
for (const [pattern, anchor, wrapper] of [
  [/^get-reply-.*\.js$/, 'async function getReplyFromConfig(ctx, opts, configOverride) {',
    'async function getReplyFromConfig(ctx, opts, configOverride) {\n\t// A100_RESOURCE_ADMISSION\n\treturn a100ResourceNotices.runReply({ctx,opts,prepareHeldTurn:async()=>{\n\t\tconst cfg=resolveGetReplyConfig({getRuntimeConfig,isFastTestEnv:process.env.OPENCLAW_TEST_FAST === "1",configOverride});\n\t\tconst prepared=finalizeInboundContext({...ctx});\n\t\tconst agentId=resolveSessionAgentId({sessionKey:prepared.SessionKey,config:cfg,agentId:prepared.AgentId});\n\t\tconst state=await initSessionState({ctx:prepared,cfg,agentId,commandAuthorized:prepared.CommandAuthorized});\n\t\tawait opts?.userTurnTranscriptRecorder?.persistFallback?.();\n\t\treturn {...state,agentId};\n\t}}, (nextCtx,nextOpts)=>a100GetReplyWithoutResourceAdmission(nextCtx,nextOpts,configOverride));\n}\nasync function a100GetReplyWithoutResourceAdmission(ctx, opts, configOverride) {'],
  [/^selection-.*\.js$/, 'async function runEmbeddedAttempt(params) {',
    'async function runEmbeddedAttempt(params) {\n\t// A100_RESOURCE_ACTIVE_MONITOR\n\treturn a100ResourceNotices.monitorRun(params, ()=>a100RunEmbeddedAttemptWithResourceMonitor(params));\n}\nasync function a100RunEmbeddedAttemptWithResourceMonitor(params) {'],
]) {
  const file = find(pattern, anchor);
  let source = fs.readFileSync(file, 'utf8');
  source = source.replace('return sendMessage({...params,bestEffort:true,queuePolicy:"best_effort"});', 'return sendMessage({...params,bestEffort:false,queuePolicy:"best_effort"});');
  const marker = wrapper.includes('A100_RESOURCE_ADMISSION') ? 'A100_RESOURCE_ADMISSION' : 'A100_RESOURCE_ACTIVE_MONITOR';
  if (!source.includes(marker)) {
    if (source.split(anchor).length !== 2) throw Error('ambiguous resource insertion: ' + file);
    source = header + source.replace(anchor, wrapper);
  } else if (marker === 'A100_RESOURCE_ADMISSION' && !source.includes('return {...state,agentId};')) {
    const end = source.indexOf('async function a100GetReplyWithoutResourceAdmission(ctx, opts, configOverride) {');
    const begin = source.indexOf(anchor);
    if (begin < 0 || end < begin) throw Error('invalid resource admission wrapper');
    source = source.slice(0, begin) + wrapper + source.slice(end + 'async function a100GetReplyWithoutResourceAdmission(ctx, opts, configOverride) {'.length);
  }
  if (!source.includes(marker) || !source.includes('import a100ResourceNotices')) throw Error('resource patch incomplete: ' + file);
  if (marker === 'A100_RESOURCE_ACTIVE_MONITOR' && !source.includes('A100_RESOURCE_SESSION_WRITER')) {
    // Keep the vendor lock/fence implementation intact. Start monitoring only
    // after the attempt has a native transcript owner, and stop before cleanup.
    const insert = (before, after) => {
      if (source.split(before).length !== 2) throw Error('unexpected resource session writer anchor: ' + before);
      source = source.replace(before, after);
    };
    insert('\tlet releaseRetainedSessionLock;', '\tlet stopA100ResourceSessionWriter;\n\tlet releaseRetainedSessionLock;');
    // The native prompt has persisted its user turn before releasing the lock
    // for the model request. Preserve user-before-notice ordering as well.
    const bindAnchor = '\t\t\t\t\t\t\treleaseForPrompt: () => sessionLockController.releaseForPrompt(),';
    insert(bindAnchor, '\t\t\t\t\t\t\treleaseForPrompt: async () => {\n\t\t\t\t\t\t\t\tawait sessionLockController.releaseForPrompt();\n\t\t\t\t\t\t\t\t// A100_RESOURCE_SESSION_WRITER\n\t\t\t\t\t\t\t\tstopA100ResourceSessionWriter ??= a100ResourceNotices.bindSessionWriter((operation, guardWrite) => withOwnedSessionTranscriptWrites({...ownedTranscriptWriteContext, withSessionWriteLock:(write, options)=>guardWrite(()=>sessionLockController.withSessionWriteLock(write, options))}, operation));\n\t\t\t\t\t\t\t},');
    const cleanupAnchor = '\t\t\tlet cleanupError;';
    insert(cleanupAnchor, '\t\t\tawait stopA100ResourceSessionWriter?.();\n' + cleanupAnchor);
    const releaseAnchor = '\t\t\tawait releaseRetainedSessionLock?.();';
    insert(releaseAnchor, '\t\t\tawait stopA100ResourceSessionWriter?.();\n' + releaseAnchor);
  }
  edits.push([file, source]);
}
// Keep advisory monitoring alive for registered background commands, without
// changing command execution, queueing, timeouts or channel ingress.
const registry = find(/^bash-process-registry-.*\.js$/, 'function markBackgrounded(session) {');
let registrySource = fs.readFileSync(registry, 'utf8');
if (!registrySource.includes('A100_RESOURCE_BACKGROUND_PROCESS')) {
  for (const [before, after] of [
    ['function markBackgrounded(session) {\n', 'function markBackgrounded(session) {\n\t// A100_RESOURCE_BACKGROUND_PROCESS\n\ta100ResourceNotices.trackProcess(session);\n'],
    ['function markExited(session, exitCode, exitSignal, status, exitReason) {\n', 'function markExited(session, exitCode, exitSignal, status, exitReason) {\n\ta100ResourceNotices.finishProcess(session);\n'],
    ['function deleteSession(id) {\n', 'function deleteSession(id) {\n\ta100ResourceNotices.finishProcess(id);\n'],
  ]) {
    if (registrySource.split(before).length !== 2) throw Error('unexpected resource process registry boundary');
    registrySource = registrySource.replace(before, after);
  }
  registrySource = header + `a100ResourceNotices.configure({emit:async p=>{const {t:emit}=await import("./${path.basename(transcriptEvents)}");emit({sessionKey:p.sessionKey,agentId:p.agentId,message:{role:"assistant",content:[{type:"text",text:p.text}],idempotencyKey:p.idempotencyKey},messageId:p.idempotencyKey});return true;}});\n` + registrySource;
}
edits.push([registry, registrySource]);
const index = path.join(dist, 'control-ui/index.html');
let html = fs.readFileSync(index, 'utf8');
if (!html.includes('resource-choice-ui.js')) html = html.replace('</head>', '  <script src="./resource-choice-ui.js" defer></script>\n  </head>');
if (!html.includes('resource-choice-ui.js')) throw Error('missing resource choice UI insertion');
const resourceUI = fs.readFileSync(path.join(root, 'scripts/resource-choice-ui.js'), 'utf8');
const hash = source => require('node:crypto').createHash('sha256').update(source).digest('hex').slice(0, 16);
// Load the tiny formatter before the module can render history, and invalidate
// cached copies whenever its content changes.
html = html.replace(/<script src="\.\/resource-choice-ui\.js(?:\?[^"\s]*)?"(?: defer)?><\/script>/,
  `<script src="./resource-choice-ui.js?v=${hash(resourceUI)}"></script>`);
edits.push([path.join(dist, 'control-ui/resource-choice-ui.js'), resourceUI]);
const localeUI = fs.readFileSync(path.join(root, 'scripts/a100-i18n.js'), 'utf8');
html = html.replace(/<script src="\.\/a100-i18n\.js(?:\?[^"\s]*)?"(?: defer)?><\/script>\s*/g, '');
html = html.replace('<script src="./resource-choice-ui.js', `<script src="./a100-i18n.js?v=${hash(localeUI)}"></script>\n  <script src="./resource-choice-ui.js`);
edits.push([path.join(dist, 'control-ui/a100-i18n.js'), localeUI]);

const assets = path.join(dist, 'control-ui/assets');
const uiFiles = fs.readdirSync(assets).filter(name => /^index-.*\.js$/.test(name)).map(name => path.join(assets, name)).filter(file => fs.readFileSync(file, 'utf8').includes('function a100LocalizeUpgradePolicyText(text)'));
if (uiFiles.length !== 1) throw Error('missing pinned Control UI text renderer');
const ui = uiFiles[0];
let uiSource = fs.readFileSync(ui, 'utf8');
if (!uiSource.includes('A100_RESOURCE_LIVE_MESSAGE')) {
  const before = 'function aR(e,t){';
  if (uiSource.split(before).length !== 2) throw Error('unexpected Control UI live message handler');
  uiSource = uiSource.replace(before, before + '/* A100_RESOURCE_LIVE_MESSAGE */if(HL(e,t?.sessionKey?.trim(),t?.agentId)&&UL(e,t?.sessionKey?.trim(),t?.agentId)&&globalThis.A100ResourceUI?.receiveLiveMessage(e,t))return;');
}
if (!uiSource.includes('A100_RESOURCE_MESSAGE_METADATA')) {
  // A prior normalizer may also localize text. Capture resource metadata
  // first, otherwise the visible translation removes the machine marker.
  uiSource = uiSource.replace('/* A100_RESOURCE_CHOICE_RENDERER */\nfunction u_(e){return c_(globalThis.A100ResourceUI?.localizeMessage(a100LocalizeUpgradePolicyReply(e))??a100LocalizeUpgradePolicyReply(e),', 'function u_(e){return c_(a100LocalizeUpgradePolicyReply(e),');
  const before = 'function a100LocalizeUpgradePolicyReply(message){\n';
  const after = before + '\t// A100_RESOURCE_MESSAGE_METADATA\n\tif(globalThis.A100ResourceUI)message=globalThis.A100ResourceUI.localizeMessage(message);\n';
  const textBefore = 'function a100LocalizeUpgradePolicyText(text){\n';
  if (!uiSource.includes(before) || !uiSource.includes(textBefore)) throw Error('unexpected Control UI resource renderer');
  uiSource = uiSource.replace(before, after);
  if (!uiSource.includes('if(globalThis.A100ResourceUI?.decode(text))')) uiSource = uiSource.replace(textBefore, textBefore + '\tif(globalThis.A100ResourceUI?.decode(text))return globalThis.A100ResourceUI.localizeText(text);\n');
}
// History and streamed messages also use the shared visible-text extractor;
// they do not all pass through the final-message normalizer above.
if (!uiSource.includes('A100_RESOURCE_VISIBLE_TEXT')) {
  const before = 'function mf(e){';
  if (uiSource.split(before).length !== 2) throw Error('unexpected Control UI visible-text extractor');
  uiSource = uiSource.replace(before, before + '/* A100_RESOURCE_VISIBLE_TEXT */e=globalThis.A100ResourceUI?.localizeMessage(e)??e;');
}
// Malformed metadata must be removed too, while user text remains untouched
// because the resource message normalizer only accepts assistant messages.
uiSource = uiSource.replace('if(globalThis.A100ResourceUI?.decode(text))', 'if(typeof text==="string"&&text.includes("[A100_RESOURCE:")&&globalThis.A100ResourceUI)');
// Native assistant events may omit role before normalization. Explicit user
// messages are still rejected by the formatter. Apply to history and events.
uiSource = uiSource.replaceAll('A100ResourceUI.localizeMessage(message)', 'A100ResourceUI.localizeMessage(message,{assistant:true})')
  .replaceAll('A100ResourceUI?.localizeMessage(e)??e', 'A100ResourceUI?.localizeMessage(e,{assistant:true})??e');
// Streaming text bypasses both final-message and history normalization. Format
// only the visible projection, retaining the raw buffer for subsequent deltas.
if (!uiSource.includes('A100_RESOURCE_STREAM_TEXT')) {
  const before = 'function qh(e,t){';
  if (uiSource.split(before).length !== 2) throw Error('unexpected Control UI stream-text extractor');
  uiSource = uiSource.replace(before, before + '/* A100_RESOURCE_STREAM_TEXT */e=globalThis.A100ResourceUI?.visibleStream(e)??e;');
}
// Final text rendering is also used outside the message/stream adapters.
// Filter only assistant output, preserving user input and the raw metadata.
if (!uiSource.includes('A100_RESOURCE_FINAL_TEXT')) {
  const before = 'function pf(e,t){';
  if (uiSource.split(before).length !== 2) throw Error('unexpected Control UI final-text renderer');
  uiSource = uiSource.replace(before, before + '/* A100_RESOURCE_FINAL_TEXT */if(t===`assistant`)e=globalThis.A100ResourceUI?.visibleStream(e)??e;');
}
// Keep the main module URL stable: lazy chunks import that same URL. Adding
// a query here would evaluate a second copy when those chunks load. The
// Gateway already serves Control UI assets with Cache-Control: no-cache.
edits.push([index, html]);
edits.push([ui, uiSource]);
// All insertion points are validated before changing any vendor file. Rename
// breaks build-cache hardlinks and never alters the cached package in place.
for (const [file, source] of edits) { fs.writeFileSync(file + '.a100-resource-tmp', source); fs.renameSync(file + '.a100-resource-tmp', file); }
const cp = require('node:child_process');
for (const [file] of edits) if (file.endsWith('.js')) cp.execFileSync(process.execPath, ['--check', file]);
console.log('A100 resource notices and choices patched: ' + root);
NODE
