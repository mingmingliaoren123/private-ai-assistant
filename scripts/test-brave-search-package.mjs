import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';

const root = fileURLToPath(new URL('../', import.meta.url));
const script = path.join(root, 'scripts/patch-openclaw-brave-search.mjs');
const run = (dir, ...args) => execFileSync(process.execPath, [script, dir, ...args], {stdio:'pipe'});
function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'a100-brave-package-'));
  fs.mkdirSync(path.join(dir, 'dist'), {recursive:true});
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({version:'2026.6.8'}));
  const modules = {
    'plugin-entry-test.js': 'export { definePluginEntry as t };',
    'brave-web-search-provider-test.js': 'const load = () => import("./brave-web-search-provider.runtime.js"); export { createBraveWebSearchProvider as t };',
    'brave-web-search-provider.runtime.js': 'export * from "./brave-runtime-test.js";',
    'brave-runtime-test.js': 'import {fetch} from "./http-test.js"; export function executeBraveSearch() {}',
    'http-test.js': 'export const fetch = () => {};'
  };
  for (const [name,text] of Object.entries(modules)) fs.writeFileSync(path.join(dir,'dist',name),text);
  return dir;
}
test('Brave packaging is idempotent, read-only verification detects missing registration', () => {
  const dir=fixture();
  try {
    assert.throws(()=>run(dir,'--check'));
    assert.equal(fs.existsSync(path.join(dir,'dist/extensions/brave')),false);
    run(dir);
    const entry=path.join(dir,'dist/extensions/brave/index.js');
    const before=fs.statSync(entry).mtimeMs;
    run(dir);run(dir,'--check');
    assert.equal(fs.statSync(entry).mtimeMs,before);
    fs.unlinkSync(entry);
    assert.throws(()=>run(dir,'--check'));
    assert.equal(fs.existsSync(entry),false);
  } finally {fs.rmSync(dir,{recursive:true,force:true});}
});
test('Brave packaging rejects incomplete runtime, incompatible version and conflicting plugin without overwriting', () => {
  const dir=fixture();
  try {
    fs.unlinkSync(path.join(dir,'dist/http-test.js'));
    assert.throws(()=>run(dir));
    assert.equal(fs.existsSync(path.join(dir,'dist/extensions/brave')),false);
    fs.writeFileSync(path.join(dir,'dist/http-test.js'),'export const fetch=()=>{};');
    const runtime=path.join(dir,'dist/brave-runtime-test.js');
    const originalRuntime=fs.readFileSync(runtime,'utf8');
    fs.writeFileSync(runtime,'');
    assert.throws(()=>run(dir));
    fs.writeFileSync(runtime,originalRuntime);
    run(dir);
    const manifest=path.join(dir,'dist/extensions/brave/openclaw.plugin.json');
    fs.writeFileSync(manifest,'{"id":"different"}');
    assert.throws(()=>run(dir));
    assert.equal(fs.readFileSync(manifest,'utf8'),'{"id":"different"}');
    fs.writeFileSync(path.join(dir,'package.json'),'{"version":"2027.1.0"}');
    assert.throws(()=>run(dir));
  } finally {fs.rmSync(dir,{recursive:true,force:true});}
});
test('prepared ARM64 and X86 packages contain matching Brave modules', () => {
  const packages=['amd64','arm64'].map(arch=>path.join(root,`.deps/openclaw/package-linux-${arch}`));
  if (!packages.every(dir=>fs.existsSync(dir))) return;
  for (const dir of packages) run(dir,'--check');
  const relativeFiles=['extensions/brave/index.js','extensions/brave/openclaw.plugin.json','brave-web-search-provider.runtime.js'];
  for (const relative of relativeFiles) assert.deepEqual(...packages.map(dir=>fs.readFileSync(path.join(dir,'dist',relative))));
});
