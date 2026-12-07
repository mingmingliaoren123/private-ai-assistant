import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = path.resolve(process.argv[2] || '.');
if (JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version !== '2026.6.8') {
  throw Error('unsupported OpenClaw version for skill visibility');
}
if (!fs.existsSync(path.join(root, 'scripts/skill-tool-visibility.cjs'))) throw Error('missing skill visibility helper');
const dist = path.join(root, 'dist');
const names = fs.readdirSync(dist);
const edits = new Map();
const importLine = 'import a100SkillToolVisibility from "../scripts/skill-tool-visibility.cjs";\n';
function locate(pattern, anchor) {
  const files = names.filter(name => pattern.test(name)).map(name => path.join(dist, name))
    .filter(file => fs.readFileSync(file, 'utf8').includes(anchor));
  if (files.length !== 1) throw Error(`expected one skill visibility target for ${anchor}; found ${files.length}`);
  return files[0];
}
function patch(file, marker, replacements) {
  let source = fs.readFileSync(file, 'utf8');
  if (!source.includes(marker)) {
    for (const [before, after] of replacements) {
      if (source.split(before).length !== 2) throw Error(`unexpected skill visibility insertion point: ${file}`);
      source = source.replace(before, after);
    }
    source = importLine + source;
  }
  if (!source.includes(importLine) || replacements.some(([, after]) => !source.includes(after))) {
    throw Error(`incomplete skill visibility patch: ${file}`);
  }
  edits.set(file, source);
}

// The shared renderer also serves native prompt previews and CLI callers.
// capabilityToolNames includes policy-approved tools callable via tool search.
patch(locate(/^system-prompt-config-.*\.js$/, 'function buildAgentSystemPrompt(params) {'),
  'A100_SKILL_TOOL_VISIBILITY_PROMPT', [[
    '\tconst skillsPrompt = params.skillsPrompt?.trim();',
    '\t// A100_SKILL_TOOL_VISIBILITY_PROMPT\n\tconst skillsPrompt = a100SkillToolVisibility.filterSkillsPrompt(params.skillsPrompt, availableTools)?.trim();',
  ]]);

// Filter this run's local projection, never the cached skill snapshot. The
// model prompt and native prompt report then describe the same skill catalog.
patch(locate(/^selection-.*\.js$/, 'async function runEmbeddedAttempt(params) {'),
  'A100_SKILL_TOOL_VISIBILITY_RUN', [
    ['\t\tconst skillsPrompt = resolveSkillsPromptForRun({', '\t\tlet skillsPrompt = resolveSkillsPromptForRun({'],
    ['\t\tconst capabilityToolNames = toolSearchRunPlan.capabilityToolNames;',
      '\t\tconst capabilityToolNames = toolSearchRunPlan.capabilityToolNames;\n\t\t// A100_SKILL_TOOL_VISIBILITY_RUN\n\t\tskillsPrompt = a100SkillToolVisibility.filterSkillsPrompt(skillsPrompt, capabilityToolNames);'],
  ]);

// The native Codex app-server harness has a separate prompt path. It already
// resolves dynamic tool permissions before constructing these instructions.
patch(locate(/^run-attempt-.*\.js$/, 'function renderCodexSkillsCollaborationInstructions(params) {'),
  'A100_SKILL_TOOL_VISIBILITY_CODEX', [
    ['\tconst skillsCollaborationInstructions = renderCodexSkillsCollaborationInstructions({\n\t\tattempt: params,\n\t\tskillsPrompt: params.skillsSnapshot?.prompt\n\t});',
      '\t// A100_SKILL_TOOL_VISIBILITY_CODEX\n\tconst visibleSkillsPrompt = a100SkillToolVisibility.filterSkillsPrompt(params.skillsSnapshot?.prompt, toolBridge.availableSpecs.map(tool => tool.name));\n\tconst skillsCollaborationInstructions = renderCodexSkillsCollaborationInstructions({\n\t\tattempt: params,\n\t\tskillsPrompt: visibleSkillsPrompt\n\t});'],
    ['\t\tskillsPrompt: skillsCollaborationInstructions ? params.skillsSnapshot?.prompt ?? "" : "",',
      '\t\tskillsPrompt: skillsCollaborationInstructions ? visibleSkillsPrompt ?? "" : "",'],
  ]);

// Validate every target before changing any. Rename breaks release/cache hard
// links; patching a packaged runtime must not change the dependency cache.
for (const [file, source] of edits) {
  const checked = spawnSync(process.execPath, ['--check', '--input-type=module'], { input: source, encoding: 'utf8' });
  if (checked.status !== 0) throw Error(`invalid patched module ${file}: ${checked.stderr}`);
}
for (const [file, source] of edits) {
  if (source === fs.readFileSync(file, 'utf8')) continue;
  const tmp = file + '.a100-skill-tmp';
  fs.writeFileSync(tmp, source, { mode: fs.statSync(file).mode });
  fs.renameSync(tmp, file);
}
console.log('A100 skill/tool visibility patched: ' + root);
