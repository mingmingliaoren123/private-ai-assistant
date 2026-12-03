import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {test} from 'node:test';

const root=path.resolve('.deps/openclaw/package-linux-amd64/dist');
const runtime=path.resolve('release/sta100-dev-amd64/openclaw/dist');
const file=(prefix,dir=root)=>{
 const matches=fs.readdirSync(dir).filter(name=>name.startsWith(prefix)&&name.endsWith('.js'));
 assert.equal(matches.length,1,`Expected one ${prefix} module`);return path.join(dir,matches[0]);
};

test('ARM and X86 contain identical native OpenAI search implementation',()=>{
 for(const prefix of ['native-web-search-','codex-native-web-search-core-','codex-native-web-search.shared-']) {
  const src=file(prefix);
  assert.deepEqual(fs.readFileSync(src),fs.readFileSync(path.join('.deps/openclaw/package-linux-arm64/dist',path.basename(src))));
 }
 for(const arch of ['amd64','arm64']) {
  const dir=path.resolve(`.deps/openclaw/package-linux-${arch}/dist/extensions/openai`);
  assert.ok(fs.existsSync(path.join(dir,'openclaw.plugin.json')));
  assert.ok(fs.existsSync(path.join(dir,'native-web-search.js')));
 }
});

test('actual native API wrapper injects search only for compatible enabled OpenAI requests',async()=>{
 const {t:wrap}=await import(pathToFileURL(file('native-web-search-',runtime)));
 const model={provider:'openai',api:'openai-responses',baseUrl:'https://api.openai.com/v1',id:'gpt-5.5'};
 for(const scenario of [
  {name:'native mode',config:{tools:{web:{search:{enabled:true,openaiCodex:{enabled:true}}}}},active:true},
  {name:'disabled',config:{tools:{web:{search:{enabled:false,openaiCodex:{enabled:true}}}}},active:false},
  {name:'other search provider',config:{tools:{web:{search:{enabled:true,provider:'parallel-free',openaiCodex:{enabled:false}}}}},active:false},
  {name:'different model',config:{},model:{...model,provider:'deepseek'},active:false},
  {name:'proxy',config:{},model:{...model,baseUrl:'https://proxy.test/v1'},active:false},
  {name:'denied by tool policy',config:{},allowed:false,active:false},
 ]) {
  let calls=0;
  const payload={tools:[{type:'function',name:'web_search'},{type:'function',name:'read'}],reasoning:{effort:'minimal'}};
  const stream=(m,c,options)=>{calls++;options?.onPayload?.(payload);return 'test-stream'};
  assert.equal(wrap(stream,{config:scenario.config,nativeWebSearchAllowedByToolPolicy:scenario.allowed})(scenario.model||model,{},{}),'test-stream');
  assert.equal(calls,1);
  assert.equal(payload.tools.some(tool=>tool.type==='web_search'),scenario.active,scenario.name);
  assert.equal(payload.tools.some(tool=>tool.name==='read'),true,scenario.name);
  if(scenario.active)assert.equal(payload.tools.some(tool=>tool.type==='function'&&tool.name==='web_search'),false);
 }
});

test('actual Codex native selection honors enabled switch and non-Codex model fallback',async()=>{
 const {o:activate,a:patch}=await import(pathToFileURL(file('codex-native-web-search-core-',runtime)));
 const config={tools:{profile:'full',web:{search:{enabled:true,openaiCodex:{enabled:true}}}},auth:{profiles:{'openai:test':{provider:'openai',mode:'oauth'}}}};
 const base={config,modelProvider:'openai',modelApi:'openai-chatgpt-responses',modelId:'gpt-5.5',agentId:'main'};
 assert.equal(activate(base).state,'native_active');
 assert.equal(activate({...base,modelApi:'anthropic-messages',modelProvider:'anthropic'}).inactiveReason,'model_not_eligible');
 assert.equal(activate({...base,config:{...config,tools:{web:{search:{enabled:false,openaiCodex:{enabled:true}}}}}}).inactiveReason,'globally_disabled');
 const payload={tools:[{type:'function',name:'read'}]};
 assert.equal(patch({config,payload}).status,'injected');
 assert.equal(payload.tools.filter(tool=>tool.type==='web_search').length,1);
 assert.equal(patch({config,payload}).status,'native_tool_already_present');
});
