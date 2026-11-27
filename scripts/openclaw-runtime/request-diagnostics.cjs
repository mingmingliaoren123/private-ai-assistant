'use strict';

const { AsyncLocalStorage } = require('node:async_hooks');
const { createHash } = require('node:crypto');

// Passive diagnostics only: no requests, retries, credential changes or raw
// prompts/errors. Identifiers are hashed; only allowlisted fields are logged.
function createRequestDiagnostics({ log = line => console.warn(line), now = Date.now } = {}) {
  const context = new AsyncLocalStorage();
  const hash = value => typeof value === 'string' && value ? createHash('sha256').update(value).digest('hex').slice(0, 16) : undefined;
  const label = value => typeof value === 'string' && /^[a-zA-Z0-9_./:-]{1,100}$/.test(value) ? value : undefined;
  function endpoint(value) {
    // Custom gateway paths and query strings can contain credentials.
    try { const url = new URL(value); return url.protocol === 'https:' || url.protocol === 'http:' ? url.origin : undefined; } catch { return undefined; }
  }
  function failure(value) {
    const text = typeof value === 'string' ? value.slice(0, 8192) : String(value?.message ?? '').slice(0, 8192);
    const status = Number(value?.status ?? value?.statusCode ?? /(?:http_code|status(?:Code)?|HTTP)["'\s:=]*(\d{3})/i.exec(text)?.[1]);
    const auth = status === 401 || status === 403 || /invalid[_ ]api[_ ]key|unauthorized|authorized_error|authentication_error/i.test(text);
    const code = /\((\d{4,6})\)/.exec(text)?.[1];
    return { category: auth ? 'authentication' : /timeout|timed out/i.test(text) ? 'timeout' : 'request_failed',
      ...(status >= 400 && status <= 599 ? { httpStatus: status } : {}), ...(code ? { providerCode: code } : {}) };
  }
  function emit(fields) { try { log('[A100 request diagnostic] ' + JSON.stringify(fields)); } catch { /* diagnostics cannot affect work */ } }
  async function model(params, run) {
    let metadata;
    try {
      metadata = { run: hash(params.runId), session: hash(params.sessionKey ?? params.sessionId),
        channel: label(params.messageChannel ?? params.messageProvider), provider: label(params.provider),
        model: label(params.modelId), api: label(params.model?.api),
        endpoint: endpoint(params.model?.baseUrl),
        credentialSource: params.authProfileId ? 'profile' : params.resolvedApiKey ? 'resolved-runtime-key' : 'runtime-auth-storage',
        profile: hash(params.authProfileId), credential: hash(params.resolvedApiKey) };
    } catch { metadata = {}; }
    const started = now();
    return context.run(metadata, async () => {
      try {
        const result = await run();
        const error = result?.promptError ?? result?.lastAssistant?.errorMessage;
        emit({ ...metadata, kind: 'model', outcome: error ? 'failed' : result?.aborted ? 'aborted' : 'completed',
          durationMs: Math.max(0, now() - started), ...(error ? failure(error) : {}) });
        return result;
      } catch (error) {
        emit({ ...metadata, kind: 'model', outcome: 'failed', durationMs: Math.max(0, now() - started), ...failure(error) });
        throw error;
      }
    });
  }
  async function tool(params, run) {
    const started = now();
    const report = value => {
      try {
        const detail = value?.details;
        const text = typeof value === 'string' ? value : value instanceof Error ? value.message
          : (value?.content ?? []).filter(block => block?.type === 'text').map(block => block.text).join('\n');
        emit({ ...context.getStore(), kind: 'tool', outcome: 'failed',
          run: hash(params.ctx?.runId) ?? context.getStore()?.run,
          session: hash(params.ctx?.sessionKey) ?? context.getStore()?.session,
          tool: label(params.toolName), durationMs: Math.max(0, now() - started), ...failure(text || detail?.error || value) });
      } catch { /* Never interfere with error/result handling. */ }
    };
    try {
      const result = await run();
      // Tools can return failures as structured results rather than throwing.
      if (result?.isError || result?.details?.status === 'error' || result?.details?.status === 'failed'
        || typeof result?.details?.exitCode === 'number' && result.details.exitCode !== 0) report(result);
      return result;
    } catch (error) { report(error); throw error; }
  }
  return { model, tool };
}
module.exports = { ...createRequestDiagnostics(), createRequestDiagnostics };
