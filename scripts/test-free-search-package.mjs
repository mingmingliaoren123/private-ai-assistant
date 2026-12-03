import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';

const root = fileURLToPath(new URL('../', import.meta.url));
const pluginProviders = {parallel: ['parallel-free'], duckduckgo: ['duckduckgo']};

// Follow native ESM imports, including lazy runtime imports. No code execution,
// writes, architecture-specific binaries, model calls or external requests.
function moduleClosure(entry, seen = new Set()) {
  if (seen.has(entry)) return seen;
  assert.ok(fs.statSync(entry).isFile(), `Missing module: ${entry}`);
  seen.add(entry);
  const source = fs.readFileSync(entry, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const [, relative] of source.matchAll(/(?:^(?:import|export)[^\n]*?from\s*|^import\s*|\bimport\s*\(\s*)["'](\.[^"']+\.js)["']/gm)) {
    moduleClosure(path.resolve(path.dirname(entry), relative), seen);
  }
  return seen;
}

for (const arch of ['amd64', 'arm64']) {
  test(`${arch}: both key-free native search plugins and lazy dependencies are packaged`, () => {
    const pkg = path.join(root, `.deps/openclaw/package-linux-${arch}`);
    assert.equal(JSON.parse(fs.readFileSync(path.join(pkg, 'package.json'))).version, '2026.6.8');
    for (const [plugin, providers] of Object.entries(pluginProviders)) {
      const dir = path.join(pkg, 'dist/extensions', plugin);
      const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'openclaw.plugin.json')));
      assert.equal(manifest.id, plugin);
      for (const provider of providers) assert.ok(manifest.contracts.webSearchProviders.includes(provider));
      const graph = moduleClosure(path.join(dir, 'index.js'));
      assert.ok(graph.size > 5, 'Native lazy runtime dependency graph must be present');
      if (plugin === 'parallel') assert.ok([...graph].some(file => /parallel-free-web-search-provider\.runtime/.test(file)));
      else assert.ok([...graph].some(file => /ddg-client-/.test(file)));
    }
  });
}

test('ARM64 and X86 ship matching free search registration and provider code', () => {
  for (const plugin of Object.keys(pluginProviders)) {
    const dirs = ['amd64', 'arm64'].map(arch => path.join(root, `.deps/openclaw/package-linux-${arch}/dist`));
    for (const name of ['openclaw.plugin.json', 'index.js']) {
      assert.deepEqual(...dirs.map(dir => fs.readFileSync(path.join(dir, 'extensions', plugin, name))));
    }
    const entry = path.join(dirs[0], 'extensions', plugin, 'index.js');
    for (const file of moduleClosure(entry)) {
      const relative = path.relative(dirs[0], file);
      // Compare provider-specific code; shared modules are checked for presence above.
      if (/^(parallel|ddg)-/.test(path.basename(file))) assert.deepEqual(fs.readFileSync(file), fs.readFileSync(path.join(dirs[1], relative)), relative);
    }
  }
});
