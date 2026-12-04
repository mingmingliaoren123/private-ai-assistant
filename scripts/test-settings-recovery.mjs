import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
import {test} from 'node:test';
function fixture(){
 const c={state:{lang:'zh',modalContext:{kind:'long-memory'}},crypto:webcrypto,document:{addEventListener(){},getElementById(){return null;}},AbortController,TextEncoder,clearTimeout(){},setTimeout(fn,delay){c.next={fn,delay};return 1;},text:(zh,en)=>c.state.lang==='en'?en:zh,icon:()=>'',escapeHTML:s=>s,escapeAttr:s=>s,toast(){},openModal(){}};
 vm.createContext(c);vm.runInContext(fs.readFileSync('a100-web/assets/long-memory.js','utf8'),c);
 c.state.longMemory={enabled:true,configured:true,provider:'none',model:'',baseUrl:'',revision:'old',status:'ready',currentStatus:'ready',job:{id:'old',phase:'completed'}};
 c.resetMemoryDraft(c.state.longMemory);c.captureMemoryDraft=()=>{};c.renderLongMemoryModal=()=>{};return c;
}
test('status interruption recovers, bounded retries stop, manual check resumes without writes',async()=>{
 const c=fixture();c.state.longMemory.job={id:'new',phase:'building'};let reads=0;
 c.loadLongMemory=async()=>{reads++;return null;};
 await c.pollMemoryStatus(0);assert.equal(c.state.longMemoryDraft.error,'MEMORY_STATUS_RETRYING');assert.equal(c.next.delay,4000);
 for(let i=1;i<=4;i++){c.next=null;await c.pollMemoryStatus(i);}
 assert.equal(reads,5);assert.equal(c.next,null);assert.equal(c.state.longMemoryDraft.error,'MEMORY_STATUS_PENDING');
 c.loadLongMemory=async()=>{c.state.longMemory={...c.state.longMemory,revision:'new',status:'ready',job:{id:'new',phase:'completed'}};return c.state.longMemory;};
 await c.recheckMemoryStatus();assert.equal(c.memoryJobRunning(),false);assert.equal(c.state.longMemoryDraft.error,'');assert.equal(c.state.longMemoryDraft.revision,'new');
});
test('lost acceptance response finds only matching submission, no duplicate saves',async()=>{
 const c=fixture();let writes=0;
 c.memoryRequest=async(_path,options)=>{writes++;const body=JSON.parse(options.body);c.accepted={...c.state.longMemory,status:'building',job:{id:'accepted',phase:'building',requestId:body.requestId}};throw new TypeError('fetch failed');};
 c.loadLongMemory=async()=>{c.state.longMemory=c.accepted;return c.accepted;};
 await c.saveLongMemory();assert.equal(writes,1);assert.equal(c.memorySubmissionPending(),false);assert.equal(c.memoryJobRunning(),true);assert.equal(c.state.longMemoryDraft.error,'');
 await c.saveLongMemory();assert.equal(writes,1);
});
test('uncertain submission stays blocked until correct job is observed',async()=>{
 const c=fixture();let writes=0;c.memoryRequest=async()=>{writes++;throw new TypeError('offline');};c.loadLongMemory=async()=>c.state.longMemory;
 await c.saveLongMemory();assert.equal(c.memorySubmissionPending(),true);assert.equal(c.state.longMemoryDraft.error,'MEMORY_STATUS_PENDING');await c.saveLongMemory();assert.equal(writes,1);
 const id=c.state.memorySubmission.requestId;c.state.longMemory.job={id:'mine',requestId:id,phase:'failed',code:'MEMORY_AUTH',configSaved:true,revision:'new-rev'};c.state.longMemory.revision='new-rev';
 await c.recheckMemoryStatus();assert.equal(c.memorySubmissionPending(),false);assert.equal(c.state.longMemoryDraft.revision,'new-rev');
});
test('rebuild never commits dirty form; terminal failure retains inputs and updates revision',async()=>{
 const c=fixture();let writes=0;c.memoryRequest=async()=>{writes++;};c.state.longMemoryDraft.apiKey='fixture-only';
 await c.saveLongMemory(false,true);assert.equal(writes,0);assert.equal(c.state.longMemoryDraft.error,'MEMORY_REBUILD_DIRTY');
 c.state.longMemory={...c.state.longMemory,revision:'updated',job:{phase:'failed',code:'MEMORY_STATE_WRITE',configSaved:true,revision:'updated'}};c.applyMemoryPoll(c.state.longMemory);
 assert.equal(c.state.longMemoryDraft.apiKey,'fixture-only');assert.equal(c.state.longMemoryDraft.revision,'updated');
});
test('all new statuses translate at render, previous working config is distinct',()=>{
 const c=fixture();c.state.longMemory.job={phase:'failed',code:'MEMORY_AUTH'};
 for(const code of ['MEMORY_AUTH','MEMORY_STATUS_PENDING','MEMORY_STATUS_RETRYING','MEMORY_REBUILD_DIRTY']){
  c.state.longMemoryDraft.error=code;c.state.lang='zh';assert.match(c.renderMemoryCheckStatus(c.state.longMemory,c.state.longMemoryDraft),/[\u3400-\u9fff]/);
  c.state.lang='en';assert.doesNotMatch(c.renderMemoryCheckStatus(c.state.longMemory,c.state.longMemoryDraft),/[\u3400-\u9fff]/);
 }
 c.state.longMemoryDraft.error='';assert.match(c.renderMemoryCheckStatus(c.state.longMemory,c.state.longMemoryDraft),/Memory retrieval check passed/);assert.match(c.renderMemoryCheckStatus(c.state.longMemory,c.state.longMemoryDraft),/last operation did not complete/);
});
test('search error classes have concise bilingual messages',()=>{
 const c=fixture();vm.runInContext(fs.readFileSync('a100-web/assets/web-search.js','utf8'),c);
 for(const code of ['SEARCH_AUTH','SEARCH_QUOTA','SEARCH_NETWORK','SEARCH_REGION','SEARCH_PARAMETERS']){
  c.state.lang='zh';assert.match(c.webSearchMessage(code),/[\u3400-\u9fff]/);c.state.lang='en';const s=c.webSearchMessage(code);assert.ok(s.length>10);assert.doesNotMatch(s,/[\u3400-\u9fff]/);
 }
});

test('a request not received offers only explicit retry of the exact original payload',async()=>{
 const c=fixture();const payloads=[];
 c.memoryRequest=async(_path,opts)=>{const body=JSON.parse(opts.body);payloads.push(body);if(payloads.length===1)throw new TypeError('offline');return {id:'accepted',phase:'building',requestId:body.requestId};};
 c.loadLongMemory=async()=>{c.state.longMemory.submissionState='not_received';return c.state.longMemory;};
 await c.saveLongMemory();assert.equal(payloads.length,1);assert.equal(c.memorySubmissionPending(),true);
 c.state.longMemoryDraft.model='must-not-be-submitted';await c.saveLongMemory(false,false,true);
 assert.equal(payloads.length,2);assert.deepEqual(payloads[0],payloads[1]);assert.equal(c.memorySubmissionPending(),false);assert.equal(c.memoryJobRunning(),true);
});

test('a genuine memory conflict never grants the stale form a fresh revision',()=>{
 const c=fixture();c.state.longMemory={...c.state.longMemory,revision:'external-change',job:{phase:'failed',code:'MEMORY_CONFLICT',revision:'old'}};
 c.applyMemoryPoll(c.state.longMemory);assert.equal(c.state.longMemoryDraft.revision,'old');
 c.state.longMemory.job.configSaved=true;c.state.longMemory.job.revision='saved-before-external-change';
 c.applyMemoryPoll(c.state.longMemory);assert.equal(c.state.longMemoryDraft.revision,'old');
});

test('disable confirmation ends before a submission enters status recovery',async()=>{
 const c=fixture();c.state.longMemoryDraft.enabled=false;c.state.longMemoryDraft.confirming=true;
 c.memoryRequest=async()=>{throw new TypeError('offline')};c.loadLongMemory=async()=>null;
 await c.saveLongMemory(true);assert.equal(c.state.longMemoryDraft.confirming,false);assert.equal(c.memorySubmissionPending(),true);assert.equal(c.state.longMemoryDraft.error,'MEMORY_STATUS_PENDING');
});

test('status recheck preserves unsaved memory credentials from an older completed job',async()=>{
 const c=fixture();c.state.longMemoryDraft.apiKey='unsaved-fixture-key';c.state.longMemoryError=new Error('temporary status error');
 c.loadLongMemory=async()=>c.state.longMemory;
 await c.recheckMemoryStatus();assert.equal(c.state.longMemoryDraft.apiKey,'unsaved-fixture-key');
 c.state.longMemory.status='awaiting_activation';let checks=0;
 c.memoryRequest=async(path,opts)=>{assert.equal(path,'/api/v1/openclaw/long-memory/check');assert.equal(opts.method,'POST');checks++;return {...c.state.longMemory,status:'ready'};};
 await c.recheckMemoryStatus();assert.equal(checks,1);assert.equal(c.state.longMemoryDraft.apiKey,'unsaved-fixture-key');
});

test('only the matching submitted memory job clears its draft once',()=>{
 const c=fixture();c.state.longMemoryDraft.apiKey='submitted-key';c.state.memorySubmittedRequestId='my-request';
 c.state.longMemory.job={id:'job',requestId:'my-request',phase:'completed'};c.applyMemoryPoll(c.state.longMemory);
 assert.equal(c.state.longMemoryDraft.apiKey,'');assert.equal(c.state.memorySubmittedRequestId,null);
 c.state.longMemoryDraft.apiKey='next-unsaved-key';c.applyMemoryPoll(c.state.longMemory);assert.equal(c.state.longMemoryDraft.apiKey,'next-unsaved-key');
});
