'use strict';

// M4 is opt-in by exact model/provider identity. All other transports keep
// OpenClaw's pinned behavior, including legacy MiniMax thinking workarounds.
const levels = new Set(['low', 'medium', 'high', 'xhigh', 'max']);
function isModel(model) {
  return model?.api === 'anthropic-messages' &&
    ['minimax', 'minimax-portal'].includes(model.provider) && model.id === 'MiniMax-M4';
}
function effort(level) {
  return levels.has(level) ? level : 'max';
}
function prepare(model, base, options) {
  const originalOnPayload = base.onPayload;
  const baseUrl = model.baseUrl?.replace(/\/$/, '');
  return {
    model: baseUrl === 'https://api.minimaxi.com/anthropic'
      ? { ...model, baseUrl: 'https://api.minimax.cn/anthropic' } : model,
    options: {
      ...base,
      thinkingEnabled: true,
      onPayload: async (payload, requestModel) => {
        const replacement = await originalOnPayload?.(payload, requestModel);
        const result = replacement ?? payload;
        result.thinking = { type: 'adaptive' };
        result.output_config = { ...result.output_config, effort: effort(options?.reasoning) };
        // M4 only supports automatic tool selection. Normal tool execution and
        // tool-result replay continue through the native Anthropic transport.
        if (result.tool_choice?.type === 'none') {
          delete result.tools;
          delete result.tool_choice;
        } else if (result.tool_choice) result.tool_choice = { type: 'auto' };
        return result;
      }
    }
  };
}
module.exports = { isModel, effort, prepare };
