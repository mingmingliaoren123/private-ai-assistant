import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// OpenClaw 2026.6.8 keeps install provenance in its native plugin index,
// not plugins.entries or a custom "trusted" flag. Only register our existing
// packaged Feishu copy; never install/download or widen the runtime policy.
export async function registerFeishuInstall({ repo, stateDir, configPath }) {
  const installPath = path.resolve(stateDir, 'extensions/feishu');
  const packagedManifest = path.resolve(repo, '../preinstalled-channel-plugins/feishu/openclaw.plugin.json');
  if (!fs.existsSync(packagedManifest)) return false;
  if (!fs.existsSync(path.join(installPath, 'openclaw.plugin.json'))) return false;
  const pkg = JSON.parse(fs.readFileSync(path.join(installPath, 'package.json'), 'utf8'));
  const manifest = JSON.parse(fs.readFileSync(path.join(installPath, 'openclaw.plugin.json'), 'utf8'));
  if (pkg.name !== '@openclaw/feishu' || manifest.id !== 'feishu' || !pkg.version) return false;

  const env = { ...process.env, OPENCLAW_STATE_DIR: path.resolve(stateDir), OPENCLAW_CONFIG_PATH: configPath };
  const moduleUrl = name => pathToFileURL(path.join(repo, 'dist', name)).href;
  const { n: loadRecords } = await import(moduleUrl('installed-plugin-index-record-reader-fA-EQXn-.js'));
  const records = loadRecords({ env, stateDir });
  const old = records.feishu;
  const spec = `${pkg.name}@${pkg.version}`;
  const fields = {
    source: 'npm', spec, installPath, version: pkg.version,
    resolvedName: pkg.name, resolvedVersion: pkg.version, resolvedSpec: spec,
  };
  if (old && Object.entries(fields).every(([key, value]) => old[key] === value)) return false;

  // This native operation both persists the record and refreshes the registry.
  // Keep every other plugin's provenance and all channel configuration intact.
  const { s: writeRecords } = await import(moduleUrl('installed-plugin-index-records-BexO5-Vu.js'));
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  await writeRecords({
    ...records,
    feishu: { ...fields, installedAt: old?.installedAt ?? new Date().toISOString() },
  }, { env, stateDir, config });
  return true;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const changed = await registerFeishuInstall({
      repo: process.argv[2], stateDir: process.argv[3], configPath: process.argv[4],
    });
    process.stdout.write(changed ? 'updated' : 'unchanged');
  } catch {
    // Do not expose configuration/credentials or turn this repair into a new
    // Gateway startup failure. Bootstrap retries registration on the next start.
    console.error('warning: Feishu install registration failed; will retry on next startup');
    process.exitCode = 1;
  }
}
