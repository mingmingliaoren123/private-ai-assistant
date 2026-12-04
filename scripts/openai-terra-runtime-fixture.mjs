// Run by TestOpenAITerraPinnedRuntime against the unchanged bundled runtime.
// No credentials or external API calls are used.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const [root, configPath] = process.argv.slice(2);
assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'package.json'))).version, '2026.6.8');
const dist = path.join(root, 'dist');
async function load(prefix) {
  const files = fs.readdirSync(dist).filter(name => name.startsWith(prefix) && name.endsWith('.js') && (prefix !== 'openai-responses-' || !name.startsWith('openai-responses-shared-')));
  assert.equal(files.length, 1, `expected one runtime module: ${prefix}`);
  return import(pathToFileURL(path.join(dist, files[0])).href);
}
const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
const {t: schema} = await load('zod-schema-');
const parsed = schema.safeParse(config);
assert.equal(parsed.success, true, JSON.stringify(parsed.error?.issues));
const agentDir = path.join(path.dirname(configPath), 'agent');
fs.mkdirSync(agentDir);
fs.writeFileSync(path.join(agentDir, 'models.json'), JSON.stringify({providers: config.models.providers}));
const discovery = await load('agent-model-discovery-Dj');
const registry = discovery.discoverModels(discovery.discoverAuthStorage(agentDir, {skipCredentials:true}), agentDir, {config});
assert.equal(registry.getError(), undefined);
const model = registry.find('openai', 'gpt-6.1-terra');
assert.ok(model, 'new model must be resolvable by the unchanged OpenClaw registry');
assert.equal(model.api, 'openai-responses');
assert.equal(model.contextWindow, 1050000);
assert.equal(model.maxTokens, 128000);
assert.deepEqual(model.input, ['text','image']);
assert.equal(model.thinkingLevelMap.minimal, 'low');
const {streamSimpleOpenAIResponses: stream} = await load('openai-responses-');
const {a: reasoningEffort} = await load('openai-responses-shared-');

function sse(events) {
  return new Response(events.map(event => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join(''), {
    status:200, headers:{'Content-Type':'text/event-stream'},
  });
}
const textItem = {type:'message',id:'msg_fixture',role:'assistant',content:[{type:'output_text',text:'OK',annotations:[]}]};
const toolItem = {type:'function_call',id:'fc_fixture',call_id:'call_fixture',name:'lookup_weather',arguments:'{"city":"Shanghai"}'};
const originalFetch = globalThis.fetch;
const requests=[];
globalThis.fetch = async (url, options) => {
  assert.ok(String(url).startsWith('https://api.openai.com/v1/responses'));
  requests.push(JSON.parse(options.body));
  const tool = requests.length === 2;
  const item = tool ? toolItem : textItem;
  return sse([
    {type:'response.created',response:{id:'resp_fixture'}},
    {type:'response.output_item.added',item:tool ? {...item,arguments:''} : {...item,content:[]}},
    ...(tool ? [
      {type:'response.function_call_arguments.delta',delta:item.arguments},
    ] : [
      {type:'response.content_part.added',part:{type:'output_text',text:'',annotations:[]}},
      {type:'response.output_text.delta',delta:'OK'},
    ]),
    {type:'response.output_item.done',item},
    {type:'response.completed',response:{id:'resp_fixture',status:'completed',output:[item],usage:{input_tokens:5,output_tokens:2,total_tokens:7}}},
  ]);
};
try {
  const context={messages:[{role:'user',content:'hello',timestamp:Date.now()}]};
  const options={apiKey:'test-placeholder',maxTokens:32,maxRetries:0};
  const reply=await stream(model,context,{...options,reasoning:'minimal'}).result();
  assert.equal(reply.stopReason,'stop',reply.errorMessage);
  assert.equal(reply.content[0].text,'OK');
  assert.equal(requests[0].reasoning.effort,'low');
  const tools=[{name:'lookup_weather',description:'Read the weather',parameters:{type:'object',properties:{city:{type:'string'}},required:['city']}}];
  const called=await stream(model,{...context,tools},{...options,reasoning:'high'}).result();
  assert.equal(called.stopReason,'toolUse',called.errorMessage);
  assert.deepEqual(called.content[0].arguments,{city:'Shanghai'});
  const final=await stream(model,{messages:[...context.messages,called,{role:'toolResult',toolCallId:called.content[0].id,toolName:'lookup_weather',content:[{type:'text',text:'Sunny'}],isError:false,timestamp:Date.now()}]},options).result();
  assert.equal(final.stopReason,'stop',final.errorMessage);
  assert.equal(final.content[0].text,'OK');
  assert.ok(requests[2].input.some(item=>item.type==='function_call_output' && item.output==='Sunny'));
  for(const request of requests) {
    assert.equal(request.model,'gpt-6.1-terra');
    assert.equal(request.max_output_tokens,32);
    assert.equal(request.stream,true);
  }
  assert.equal(reasoningEffort(model,'max'),'xhigh');
} finally {
  globalThis.fetch=originalFetch;
}
console.log('OpenClaw 2026.6.8: schema, custom-model resolution, reasoning, streamed reply and tool-result round trip passed.');
