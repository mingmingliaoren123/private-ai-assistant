#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const profilesPath = path.join(root, 'config', 'customer-profiles.json');
const profileID = String(process.argv[2] || 'anfu').trim().toLowerCase();
const mode = String(process.argv[3] || '--branding').trim();

const profiles = JSON.parse(fs.readFileSync(profilesPath, 'utf8'));
const profile = profiles[profileID];
if (!profile || typeof profile !== 'object') {
  console.error(`unknown customer profile: ${profileID}`);
  console.error(`available profiles: ${Object.keys(profiles).join(', ')}`);
  process.exit(2);
}

if (mode === '--branding') {
  process.stdout.write(`${JSON.stringify({
    profile: profileID,
    logoAsset: profile.logoAsset,
    supportEmail: profile.supportEmail,
    supportWebsite: profile.supportWebsite || ''
  }, null, 2)}\n`);
  process.exit(0);
}

if (mode === '--json') {
  process.stdout.write(`${JSON.stringify(profile, null, 2)}\n`);
  process.exit(0);
}

console.error(`unsupported mode: ${mode}`);
process.exit(2);
