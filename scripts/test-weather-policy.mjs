import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {test} from 'node:test';
const root=path.resolve(import.meta.dirname,'..');
for(const arch of ['amd64','arm64'])test(`${arch}: pinned native web_fetch consumes timeout and respects disabled fetch`,async()=>{
 const dist=path.join(root,'.deps/openclaw/package-linux-'+arch,'dist');
 const source=fs.readdirSync(dist).filter(n=>/^openclaw-tools-.*\.js$/.test(n)).map(n=>fs.readFileSync(path.join(dist,n),'utf8')).find(s=>s.includes('function createWebFetchTool('));
 assert.ok(source);
 const start=source.indexOf('function createWebFetchTool('),end=source.indexOf('\n//#endregion',start);
 let requests=0;
 const create=vm.runInNewContext(source.slice(start,end)+'\ncreateWebFetchTool;',{
  resolveFetchConfig:c=>c?.tools?.web?.fetch,
  resolveFetchEnabled:({fetch})=>fetch?.enabled!==false,
  WebFetchSchema:{},resolveWebFetchToolRuntimeContext:({config})=>({config}),
  normalizeOptionalLowercaseString:()=>undefined,
  resolveFetchReadabilityEnabled:()=>true,DEFAULT_FETCH_USER_AGENT:'fixture',
  resolveFetchMaxResponseBytes:()=>2000000,
  readStringParam:(args,key)=>args[key],sanitizeWebFetchUrl:x=>x,
  readPositiveIntegerParam:(args,key)=>args[key],resolveFetchMaxCharsCap:()=>20000,
  scheduleToolProgress:()=>()=>{},WEB_FETCH_PROGRESS_TEXT:'fetch',WEB_FETCH_PROGRESS_THRESHOLD_MS:1000,
  resolveMaxChars:(value,fallback)=>value??fallback,DEFAULT_FETCH_MAX_CHARS:10000,
  resolveMaxRedirects:(value,fallback)=>value??fallback,DEFAULT_FETCH_MAX_REDIRECTS:3,
  resolveTimeoutSeconds:(value,fallback)=>Math.max(1,Math.floor(value??fallback)),
  resolveCacheTtlMs:()=>900000,resolveFetchUseTrustedEnvProxy:()=>false,
  runWebFetch:async params=>{requests++;return params;},jsonResult:x=>x,
 });
 for(const timeoutSeconds of [60,45]){
  const tool=create({config:{tools:{web:{fetch:{timeoutSeconds},search:{enabled:false}}}}});
  const result=await tool.execute('test',{url:'https://weather.example/test',extractMode:'text'});
  assert.equal(result.timeoutSeconds,timeoutSeconds);
  assert.equal(result.url,'https://weather.example/test');
 }
 assert.equal(create({config:{tools:{web:{fetch:{enabled:false,timeoutSeconds:60}}}}}),null);
 assert.equal(requests,2);
});
test('packaged weather guidance matches the pinned native skill with only curl timeouts changed',()=>{
 const skill=fs.readFileSync(path.join(root,'scripts/openclaw-runtime/weather.SKILL.md'),'utf8');
 for(const arch of ['amd64','arm64']){
  const native=fs.readFileSync(path.join(root,'.deps/openclaw/package-linux-'+arch,'skills/weather/SKILL.md'),'utf8');
  assert.ok(native.includes('--max-time 20'));
  assert.equal(skill,native.replaceAll('--max-time 20','--max-time 60'),arch);
 }
 const deploy=fs.readFileSync(path.join(root,'scripts/deploy-local-release.sh'),'utf8');
 assert.match(deploy,/install -m 0644 "\$ROOT\/scripts\/openclaw-runtime\/weather.SKILL.md" "\$RELEASE_DIR\/openclaw\/skills\/weather\/SKILL.md"/);
});
