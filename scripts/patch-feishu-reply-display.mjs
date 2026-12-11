import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

function addDeferredWarningSettlement(source) {
  if (source.includes('// A100_FEISHU_WARNING_SETTLEMENT')) return source;
  const anchor = '\tconst { dispatcher, replyOptions, markDispatchIdle } = core.channel.reply.createReplyDispatcherWithTyping({';
  if (source.split(anchor).length !== 2) throw new Error('Unexpected Feishu warning settlement boundary');
  return source.replace(anchor, anchor + '\n\t\t// A100_FEISHU_WARNING_SETTLEMENT\n\t\ta100BeforeDeferredToolWarnings: () => queueIdleSideEffects(),');
}

// Only change presentation of error replies in the pinned Feishu dispatcher.
// Keep native chunking, deduplication, media, threading and error handling.
export function patchFeishuReplyDisplay(root) {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  if (pkg.version !== '2026.6.8') throw new Error('Unsupported Feishu version for reply display patch');
  const dist = path.join(root, 'dist');
  const files = fs.readdirSync(dist).filter(name => /^monitor\.account-.*\.js$/.test(name))
    .map(name => path.join(dist, name))
    .filter(file => fs.readFileSync(file, 'utf8').includes('function createFeishuReplyDispatcher(params) {'));
  if (files.length !== 1) throw new Error('Expected one Feishu reply dispatcher');
  const file = files[0];
  const source = fs.readFileSync(file, 'utf8');
  const marker = '// A100_FEISHU_SEPARATE_ERROR_REPLY_V1';
  const settledMarker = '// A100_FEISHU_SETTLED_REPLY_V2';
  if (source.includes(settledMarker)) {
    const updated = addDeferredWarningSettlement(source);
    if (updated !== source) {
      const temporary = file + '.a100-reply-tmp.mjs';
      try { fs.writeFileSync(temporary, updated); execFileSync(process.execPath, ['--check', temporary]); fs.renameSync(temporary, file); }
      finally { fs.rmSync(temporary, { force: true }); }
    }
    return file;
  }
  const start = source.indexOf('function createFeishuReplyDispatcher(params) {');
  const end = source.indexOf('\n//#endregion', start);
  if (end < 0) throw new Error('Missing Feishu reply dispatcher boundary');
  let body = source.slice(start, end);
  const replace = (from, to) => {
    if (body.split(from).length !== 2) throw new Error(`Unexpected Feishu reply display anchor: ${from}`);
    body = body.replace(from, to);
  };
  if (!source.includes(marker)) {
    replace('\t\t\tconst finalTextExceedsStreamingLimit =', `\t\t\t${marker}
\t\t\tconst isErrorReply = payload.isError === true;
\t\t\tif (isErrorReply && info?.kind === "final" && (hasText || hasMedia) && (streaming || streamingStartPromise)) {
\t\t\t\t// Preserve any answer already shown, then deliver the error separately.
\t\t\t\t// An empty typing/status preview is not a user-facing answer.
\t\t\t\tif (streamText.trim() || reasoningText.trim()) await closeStreaming();
\t\t\t\telse await discardStreamingPreview();
\t\t\t}
\t\t\tconst finalTextExceedsStreamingLimit =`);
  replace('const useStreamingCard = hasText && streamingEnabled &&', 'const useStreamingCard = hasText && streamingEnabled && !isErrorReply &&');
  replace('const finalTextWouldUseStreamingCard = info?.kind === "final" && hasText && streamingEnabled;',
    'const finalTextWouldUseStreamingCard = info?.kind === "final" && hasText && streamingEnabled && !isErrorReply;');
  replace('const shouldStreamText = info?.kind === "block" || info?.kind === "final";',
    'const shouldStreamText = !isErrorReply && (info?.kind === "block" || info?.kind === "final");');
  }
  replace('let streamText = "";', `let streamText = "";
\t${settledMarker}
\tlet a100StreamFinal = null;`);
  replace('const contentVisible = await streaming.close(text, { note: finalNote });', `const contentVisible = await streaming.close(text, { note: finalNote });
\t\t\t\tif (a100StreamFinal) a100Tasks.observeReplyDelivery(a100StreamFinal, "final",
\t\t\t\t\t(streaming.a100FinalTextDelivered ?? contentVisible) ? "sent" : "failed");`);
  replace('\t\t} finally {\n\t\t\tresetStreamingState();\n\t\t}\n\t};\n\tconst discardStreamingPreview', `\t\t} catch (error) {
\t\t\tif (a100StreamFinal) a100Tasks.observeReplyDelivery(a100StreamFinal, "final", "failed");
\t\t\tthrow error;
\t\t} finally {
\t\t\ta100StreamFinal = null;
\t\t\tresetStreamingState();
\t\t}
\t};
\tconst discardStreamingPreview`);
  replace('if (streamText.trim() || reasoningText.trim()) await closeStreaming();\n\t\t\t\telse await discardStreamingPreview();', `try {
\t\t\t\t\tawait idleSideEffectsPromise;
\t\t\t\t\tif (streamText.trim() || reasoningText.trim()) await closeStreaming();
\t\t\t\t\telse await discardStreamingPreview();
\t\t\t\t} catch (error) {
\t\t\t\t\tparams.runtime.error?.("feishu: reply card cleanup failed; sending the error separately: " + String(error));
\t\t\t\t}`);
  replace('idleSideEffectsPromise = nextIdleSideEffects.catch(() => {});\n\t\treturn nextIdleSideEffects;', `idleSideEffectsPromise = nextIdleSideEffects.catch(error => {
\t\t\tparams.runtime.error?.("feishu: reply card cleanup failed: " + String(error));
\t\t});
\t\treturn idleSideEffectsPromise;`);
  replace('if (!shouldDeliverText && !hasMedia) return;', 'if (!shouldDeliverText && !hasMedia) return { a100DeliverySkipped: true };');
  replace('streamText = text;\n\t\t\t\t\t\tsnapshotBaseText', 'a100StreamFinal = payload;\n\t\t\t\t\t\tstreamText = text;\n\t\t\t\t\t\tsnapshotBaseText');
  replace('if (hasMedia) await sendMediaReplies(payload);\n\t\t\t\t\treturn;', `if (hasMedia) {
\t\t\t\t\t\tawait sendMediaReplies(payload);
\t\t\t\t\t\ta100Tasks.observeReplyDelivery({ ...payload, text: "" }, info?.kind, "sent");
\t\t\t\t\t}
\t\t\t\t\treturn { a100DeliveryDeferred: true };`);
  replace('\t\t\tmarkVisibleReplySent();\n\t\t}\n\t\tif (paramsLocal.infoKind', `\t\t\tmarkVisibleReplySent();
\t\t\ta100Tasks.observeReplyDelivery(paramsLocal.payload ?? { text: paramsLocal.text }, paramsLocal.infoKind, "sent");
\t\t}
\t\tif (paramsLocal.infoKind`);
  const mediaStart = body.indexOf('const sendMediaReplies =');
  const mediaEnd = body.indexOf('const ensureNoVisibleReplyFallback', mediaStart);
  body = body.slice(0, mediaStart) + body.slice(mediaStart, mediaEnd).replaceAll('await sendChunkedTextReply({', 'await sendChunkedTextReply({ payload,') + body.slice(mediaEnd);
  // Only the main text sends carry the incoming error/answer classification.
  const deliverStart = body.indexOf('deliver: async (payload, info) => {');
  const deliverEnd = body.indexOf('\n\t\tonError:', deliverStart);
  const deliverBody = body.slice(deliverStart, deliverEnd);
  if (deliverBody.split('await sendChunkedTextReply({').length !== 3) throw new Error('Unexpected Feishu text send branches');
  body = body.slice(0, deliverStart) + deliverBody.replaceAll('await sendChunkedTextReply({', 'await sendChunkedTextReply({ payload,') + body.slice(deliverEnd);
  replace('\treturn {\n\t\tdispatcher,', `\t// Native waitForIdle does not await asynchronous onIdle hooks.
\tconst a100NativeWaitForIdle = dispatcher.waitForIdle?.bind(dispatcher);
\tif (a100NativeWaitForIdle) dispatcher.waitForIdle = async () => {
\t\tawait a100NativeWaitForIdle();
\t\tawait a100Tasks.delivery(() => idleSideEffectsPromise);
\t};
\treturn {
\t\tdispatcher,`);
  let updated = addDeferredWarningSettlement(source.slice(0, start) + body + source.slice(end));
  const closeAnchor = '\t\tconst finalState = this.state;';
  if (updated.split(closeAnchor).length !== 2) throw new Error('Unexpected Feishu stream close boundary');
  updated = updated.replace(closeAnchor, '\t\tthis.a100FinalTextDelivered = Boolean(text.trim()) && this.state.sentText === text;\n' + closeAnchor);
  const temporary = file + '.a100-reply-tmp.mjs';
  try {
    fs.writeFileSync(temporary, updated);
    execFileSync(process.execPath, ['--check', temporary]);
    // Replace instead of truncating: release trees can share hardlinks.
    fs.renameSync(temporary, file);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
  return file;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  if (process.argv.length !== 3) throw new Error('Usage: patch-feishu-reply-display.mjs <feishu-root>');
  patchFeishuReplyDisplay(path.resolve(process.argv[2]));
}
