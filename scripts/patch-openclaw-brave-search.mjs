import fs from 'node:fs';
import path from 'node:path';

// Complete the bundled provider registration only. HTTP, credentials and
// search semantics stay in the pinned OpenClaw implementation.
const args = process.argv.slice(2);
const checkOnly = args[1] === '--check';
if (!args[0] || args.length > 2 || (args[1] && !checkOnly)) {
  throw new Error('Usage: patch-openclaw-brave-search.mjs <package-root> [--check]');
}
const root = path.resolve(args[0]);
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
if (pkg.version !== '2026.6.8') throw new Error('Unsupported OpenClaw version for Brave registration');
const dist = path.join(root, 'dist');
function chunk(pattern, symbol) {
  const matches = fs.readdirSync(dist).filter(name => pattern.test(name) && fs.readFileSync(path.join(dist, name), 'utf8').includes(symbol));
  if (matches.length !== 1) throw new Error(`Expected one bundled module for ${symbol}`);
  return matches[0];
}
const entryChunk = chunk(/^plugin-entry-[\w-]+\.js$/, 'definePluginEntry as t');
const providerChunk = chunk(/^brave-web-search-provider-[\w-]+\.js$/, 'createBraveWebSearchProvider as t');
// Check both the lazy runtime entry and its relative imports/re-exports before
// creating registration files. This catches incomplete release copies on
// either architecture without executing the runtime or loading native addons.
const checkRelativeModules = (name) => {
  const file = path.join(dist, name);
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) throw new Error(`Missing Brave module: ${name}`);
  const source = fs.readFileSync(file, 'utf8');
  const imports = /(?:\bfrom\s*|\bimport\s*(?:\(\s*)?)["'](\.[^"']+)["']/g;
  for (const [, specifier] of source.matchAll(imports)) {
    const target = path.resolve(path.dirname(file), specifier);
    if (!target.startsWith(dist + path.sep) || !fs.existsSync(target) || !fs.statSync(target).isFile()) {
      throw new Error(`Missing Brave module dependency: ${specifier} in ${name}`);
    }
  }
};
checkRelativeModules(entryChunk);
checkRelativeModules(providerChunk);
checkRelativeModules('brave-web-search-provider.runtime.js');
const runtimeEntry = fs.readFileSync(path.join(dist, 'brave-web-search-provider.runtime.js'), 'utf8');
const runtimeTargets = [...runtimeEntry.matchAll(/\bfrom\s*["']\.\/([^"']+)["']/g)].map(match => match[1]);
for (const name of runtimeTargets) checkRelativeModules(name);
if (![runtimeEntry, ...runtimeTargets.map(name => fs.readFileSync(path.join(dist, name), 'utf8'))]
  .some(source => /\bexport\b[^;]*\bexecuteBraveSearch\b/s.test(source))) {
  throw new Error('Missing Brave runtime executor export');
}
const directory = path.join(dist, 'extensions', 'brave');
const files = {
  'package.json': JSON.stringify({name:'@openclaw/brave-plugin', version:pkg.version, private:true, type:'module', openclaw:{extensions:['./index.js']}}, null, 2)+'\n',
  'openclaw.plugin.json': JSON.stringify({
    id:'brave', activation:{onStartup:false},
    setup:{providers:[{id:'brave',envVars:['BRAVE_API_KEY']}]},
    contracts:{webSearchProviders:['brave']},
    configContracts:{compatibilityRuntimePaths:['tools.web.search.apiKey']},
    uiHints:{'webSearch.apiKey':{label:'Brave Search API Key',sensitive:true}},
    configSchema:{type:'object',additionalProperties:false,properties:{webSearch:{type:'object',additionalProperties:false,properties:{apiKey:{type:['string','object']}}}}}
  },null,2)+'\n',
  'index.js': `// A100: register the existing OpenClaw 2026.6.8 Brave implementation.\nimport { t as definePluginEntry } from "../../${entryChunk}";\nimport { t as createBraveWebSearchProvider } from "../../${providerChunk}";\nexport default definePluginEntry({\n  id: "brave", name: "Brave Search", description: "Bundled Brave web search provider",\n  register(api) { api.registerWebSearchProvider(createBraveWebSearchProvider()); }\n});\n`
};
// Fail on a different existing plugin instead of silently replacing it.
for (const [name, content] of Object.entries(files)) {
  const file = path.join(directory, name);
  if (checkOnly && !fs.existsSync(file)) throw new Error(`Missing Brave registration: ${name}`);
  if (fs.existsSync(file) && fs.readFileSync(file,'utf8') !== content) throw new Error(`Unexpected existing Brave file: ${name}`);
}
if (!checkOnly) {
  fs.mkdirSync(directory,{recursive:true});
  for (const [name,content] of Object.entries(files)) if (!fs.existsSync(path.join(directory,name))) fs.writeFileSync(path.join(directory,name),content);
}
console.log('Brave Search registration verified');
