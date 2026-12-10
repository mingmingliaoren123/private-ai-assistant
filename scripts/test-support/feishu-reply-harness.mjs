import assert from 'node:assert/strict';
import vm from 'node:vm';

const dispatcherSource = source => {
  const start = source.indexOf('function createFeishuReplyDispatcher(params) {');
  const end = source.indexOf('\n//#endregion', start);
  assert.ok(start >= 0 && end > start);
  return source.slice(start, end);
};

// Execute the actual pinned dispatcher, mocking only platform/network APIs.
// No model request, real account or running Gateway is needed.
export function createFeishuHarness(source, options = {}) {
  const events = [], sessions = [], logs = [];
  const receipts = [];
  let pipeline;
  const account = { accountId: 'default', appId: 'test-app', appSecret: 'test-secret',
    config: { renderMode: 'card', ...options.config } };
  const send = async (type, params) => {
    if (options.failSend?.(type, params)) throw new Error('mock send failure');
    events.push({ type, ...params });
    return type === 'media' ? { voiceIntentDegradedToFile: options.degradeVoice } : {};
  };
  const chunks = text => {
    const limit = options.limit ?? 4000;
    return Array.from({ length: Math.ceil(text.length / limit) }, (_, i) => text.slice(i * limit, (i + 1) * limit));
  };
  const core = { channel: {
    text: {
      resolveTextChunkLimit: () => options.limit ?? 4000,
      resolveChunkMode: () => 'length', resolveMarkdownTableMode: () => 'code',
      convertMarkdownTables: text => text,
      chunkMarkdownTextWithMode: chunks, chunkTextWithMode: chunks,
    },
    reply: {
      resolveHumanDelayConfig: () => ({}),
      createReplyDispatcherWithTyping: opts => {
        pipeline = opts;
        if (options.createDispatcher) return options.createDispatcher(opts);
        return { dispatcher: opts, replyOptions: {}, markDispatchIdle: opts.onIdle };
      },
    },
  } };
  class StreamingSession {
    constructor() { this.active = false; this.text = ''; sessions.push(this); }
    async start(chatId, receiveIdType, params) {
      if (options.failStart) throw new Error('mock start failure');
      this.active = true; events.push({ type: 'start', chatId, ...params });
    }
    isActive() { return this.active; }
    async update(text) { this.text = text; events.push({ type: 'update', text }); }
    async close(text) {
      await options.closeWait;
      if (options.failClose) throw new Error('mock close failure');
      this.active = false; this.text = text; events.push({ type: 'close', text });
      this.a100FinalTextDelivered = options.closeVisible === false ? false : Boolean(text.trim());
      return Boolean(text.trim());
    }
    async discard() { this.active = false; this.discarded = true; events.push({ type: 'discard' }); }
  }
  const create = vm.runInNewContext(dispatcherSource(source) + '\ncreateFeishuReplyDispatcher', {
    a100Tasks: options.tasks ?? {delivery: work => work(), observeReplyDelivery: (payload,kind,outcome) => receipts.push({payload,kind,outcome})},
    getFeishuRuntime: () => core,
    resolveFeishuRuntimeAccount: () => account,
    createReplyPrefixContext: () => ({ prefixContext: {}, responsePrefix: '' }),
    createChannelMessageReplyPipeline: () => ({ typingCallbacks: {} }),
    FeishuStreamingSession: StreamingSession, createFeishuClient: () => ({}),
    resolveCardHeader: () => 'assistant', resolveCardNote: () => '',
    resolveReceiveIdType: () => 'chat_id',
    isStreamingStartBackedOff: () => false, streamingStartBackoffUntilByAccount: new Map(),
    rememberStreamingStartFailure() {}, STREAMING_START_FAILURE_BACKOFF_MS: 30000,
    resolveSendableOutboundReplyParts: payload => {
      const text = payload.text ?? '';
      const mediaUrls = payload.mediaUrls ?? (payload.mediaUrl ? [payload.mediaUrl] : []);
      return { text, hasText: Boolean(text.trim()), mediaUrls, hasMedia: mediaUrls.length > 0 };
    },
    shouldSuppressFeishuTextForVoiceMedia: ({ audioAsVoice }) => audioAsVoice === true,
    shouldUseCard: () => options.useCard ?? false,
    resolveTextChunksWithFallback: (text, parts) => parts.length ? parts : [text],
    sendStructuredCardFeishu: params => send('card', params),
    sendMessageFeishu: params => send('text', params),
    sendMediaFeishu: params => send('media', params),
    sendMediaWithLeadingCaption: async ({ mediaUrls, send: sendMedia, onError }) => {
      for (const mediaUrl of mediaUrls) {
        try { await sendMedia({ mediaUrl }); }
        catch (error) { if (onError) await onError({ mediaUrl, error }); else throw error; }
      }
    },
    formatMediaFallbackText: (text, url) => [text, url].filter(Boolean).join('\n'),
    formatReasoningMessage: text => text, stripReasoningTagsFromText: text => text,
    mergeStreamingText: (previous, next) => next,
    isChannelProgressDraftWorkToolName: () => true,
    formatChannelProgressDraftLineForEntry: () => 'Tool running',
    NO_VISIBLE_REPLY_FALLBACK_TEXT: 'No visible reply',
  });
  const result = create({ cfg: {}, agentId: 'main', accountId: 'default', chatId: 'oc_test',
    replyToMessageId: 'msg-child', rootId: 'msg-root', threadReply: true,
    runtime: { log: text => logs.push(text), error: text => logs.push(text) }, ...options.params });
  return { ...result, events, sessions, pipeline, logs, receipts,
    start: () => pipeline.onReplyStart(),
    deliver: (payload, kind = 'final') => pipeline.deliver(payload, { kind }),
    idle: () => pipeline.onIdle(),
    visible: () => events.filter(event => ['close', 'card', 'text'].includes(event.type) && event.text.trim()),
  };
}

