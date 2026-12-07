'use strict';

// Audited dependencies of skills shipped with OpenClaw 2026.6.8 and A100's
// channel plugins. Unmapped skills retain native visibility. Do not
// infer dependencies from descriptions, prefixes, or arbitrary shell text.
const requirements = Object.freeze({
  'browser-automation': 'browser',
  canvas: 'canvas',
  discord: 'message',
  slack: 'slack',
  'feishu-doc': 'feishu_doc',
  'feishu-drive': 'feishu_drive',
  'feishu-perm': 'feishu_perm',
  'feishu-wiki': 'feishu_wiki',
  ...Object.fromEntries([
    'wecom-preflight',
    'wecom-contact-lookup',
    'wecom-doc-manager',
    'wecom-edit-todo',
    'wecom-get-todo-detail',
    'wecom-get-todo-list',
    'wecom-meeting-create',
    'wecom-meeting-manage',
    'wecom-meeting-query',
    'wecom-msg',
    'wecom-schedule',
    'wecom-smartsheet-data',
    'wecom-smartsheet-schema',
  ].map(name => [name, 'wecom_mcp'])),
});

function filterSkillsPrompt(prompt, toolNames) {
  if (typeof prompt !== 'string' || !prompt || toolNames == null
    || typeof toolNames === 'string' || typeof toolNames[Symbol.iterator] !== 'function') return prompt;
  const available = new Set(Array.from(toolNames, name => typeof name === 'string' ? name.trim().toLowerCase() : '').filter(Boolean));
  const container = /<available_skills>([\s\S]*?)<\/available_skills>/i.exec(prompt);
  if (!container) return prompt;
  let removed = false;
  const filtered = container[1].replace(/<skill>[\s\S]*?<\/skill>/gi, block => {
    const name = /<name>\s*([^<]+?)\s*<\/name>/i.exec(block)?.[1]?.trim().toLowerCase();
    const tool = Object.hasOwn(requirements, name) ? requirements[name] : undefined;
    if (!tool || available.has(tool)) return block;
    removed = true;
    return '';
  });
  if (!removed) return prompt;
  // Avoid advertising an empty skill catalog, including its native preamble.
  if (!filtered.trim()) return '';
  return prompt.slice(0, container.index) + '<available_skills>' + filtered
    + '</available_skills>' + prompt.slice(container.index + container[0].length);
}

module.exports = { filterSkillsPrompt, requirements };
