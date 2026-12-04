// Embedded in A100 Web: preserve-only upgrades carry the worker with the binary.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
let request;
let resourceLimits;
function codeFor(error) {
  const s=String(error?.message||error).toLowerCase();
  if(/^MEMORY_[A-Z_]+$/.test(error?.message||''))return error.message;
  if(/file too large|maxbytes|file-too-large|file exceeds limit/.test(s)||error?.code==='too-large')return 'MEMORY_FILE_TOO_LARGE';
  if(/enospc|disk.*full/.test(s))return 'MEMORY_DISK_FULL';
  if(/eacces|eperm/.test(s))return 'MEMORY_PERMISSION';
  if(/429|quota|rate.limit|billing/.test(s))return 'MEMORY_QUOTA';
  if(/401|403|api.key|unauthoriz|permission.denied/.test(s))return 'MEMORY_AUTH';
  if(/404|model.*not.*found/.test(s))return 'MEMORY_MODEL';
  if(/invalid.*embedding|malformed/.test(s))return 'MEMORY_PROVIDER_RESPONSE';
  if(/timeout|aborted/.test(s))return 'MEMORY_TIMEOUT';
  if(/fetch failed|network|enotfound|econn/.test(s))return 'MEMORY_NETWORK';
  if(/conflict/.test(s))return 'MEMORY_CONFLICT';
  if(/unsafe|symlink|outside|relative.path|path.*escape|not-a-file|hardlink/.test(s))return 'MEMORY_PATH';
  return 'MEMORY_OPERATION_FAILED';
}
try {
  let input='';for await(const chunk of process.stdin){input+=chunk;if(input.length>4*1024*1024)throw Error('input too large');}
  request=JSON.parse(input);
  const root=path.resolve(request.runtime);
  if(JSON.parse(await fs.readFile(path.join(root,'package.json'),'utf8')).version!=='2026.6.8')throw Error('unsupported runtime');
  if(['probe','index'].includes(request.action)){
    const notices=createRequire(import.meta.url)(path.join(root,'scripts/arm-resource-notices.cjs'));
    if(notices.isEnabled()){
      const sample=notices.snapshot(true), levels=notices.levels(sample);
      if(sample.memory?.percent==null||sample.memory?.availableMB==null||sample.disk?.percent==null)throw Error('MEMORY_RESOURCE_UNKNOWN');
      if(levels.includes('memory-critical')||levels.includes('disk-warning')){
        // Details are presentation-only. Failure to read them must preserve the
        // resource rejection already decided by the existing admission policy.
        try{
          const policy=JSON.parse(await fs.readFile(process.env.A100_RESOURCE_NOTICES_PATH||path.resolve(root,'../runtime/arm-resource-notices.json'),'utf8'));
          resourceLimits=[];
          if(levels.includes('memory-critical')){
            if(sample.memory.percent>=policy.memoryCriticalPercent)resourceLimits.push({kind:'memory_percent',value:sample.memory.percent,threshold:policy.memoryCriticalPercent});
            if(sample.memory.availableBytes<policy.minimumAvailableBytes)resourceLimits.push({kind:'available_memory',value:sample.memory.availableBytes/1048576,threshold:policy.minimumAvailableBytes/1048576});
          }
          if(levels.includes('disk-warning'))resourceLimits.push({kind:'disk_percent',value:sample.disk.percent,threshold:policy.diskWarningPercent});
        }catch{ /* Keep the original safe error if details are unavailable. */ }
        throw Error('MEMORY_RESOURCE_LIMIT');
      }
    }
  }
  // File actions only need workspace resolution and the same native fs-safe
  // API. Avoid loading config, index and embedding dependencies on every read.
  // These module names/exports belong to the fixed, version-checked 2026.6.8
  // runtime and are identical in the ARM and X86 packages.
  const fileAction=['files','read','write','delete'].includes(request.action);
  const sdk=fileAction?await (async()=>{
    const [scope,safe]=await Promise.all([
      import(pathToFileURL(path.join(root,'dist/agent-scope-config-DNJywrQV.js'))),
      import(pathToFileURL(path.join(root,'dist/secure-temp-dir-XAWcZnE2.js'))),
    ]);
    return {resolveAgentWorkspaceDir:scope.o,root:safe.a};
  })():await import(pathToFileURL(path.join(root,'dist/plugin-sdk/memory-core-host-engine-foundation.js')));
  const rt=['index','probe','status'].includes(request.action)?await import(pathToFileURL(path.join(root,'dist/extensions/memory-core/runtime-api.js'))):null;
  const config=request.config;
  const ids=request.agents||[request.agentId];
  if(request.action==='plan'){
    const agents=ids.filter(id=>{
      const after=sdk.resolveMemorySearchConfig(config,id);if(!after)return false;
      const override=config.agents?.list?.find(a=>a.id===id)?.memorySearch;
      const independent=!String(override?.store?.path||'').replaceAll('\\','/').includes('/memory/a100-')&&override?.provider!=null&&override?.model!=null&&override?.store?.path!=null&&(override.provider==='none'||override?.remote?.apiKey!=null&&override?.remote?.baseUrl!=null);
      return !independent;
    });
    process.stdout.write('\nA100_MEMORY_RESULT:'+JSON.stringify({ok:true,result:{agents}})+'\n');process.exit(0);
  }
  if(request.action==='probe'){
    const seen=new Set();
    for(const agentId of ids){
      const m=sdk.resolveMemorySearchConfig(config,agentId);
      if(!m||m.provider==='none')continue;
      const identity=JSON.stringify([m.provider,m.model,m.remote]);if(seen.has(identity))continue;seen.add(identity);
      const result=await rt.createEmbeddingProvider({config,agentDir:sdk.resolveAgentDir(config,agentId),provider:m.provider,model:m.model,remote:m.remote,fallback:'none'});
      if(!result.provider)throw Error('embedding provider unavailable');
      try{const vectors=await result.provider.embedBatch(['A100 memory connection test']);if(vectors.length!==1||!vectors[0]?.length||vectors[0].some(v=>!Number.isFinite(v)))throw Error('invalid embedding response');}finally{await result.provider.close?.();}
    }
    process.stdout.write('\nA100_MEMORY_RESULT:'+JSON.stringify({ok:true,result:[]})+'\n');process.exit(0);
  }
  const result=[];
  for(const agentId of ids){
    const workspace=sdk.resolveAgentWorkspaceDir(config,agentId);
    if(['files','read','write','delete'].includes(request.action)){
      const name=request.path;
      if(request.action!=='files'&&!(name==='MEMORY.md'||/^memory\/[a-zA-Z0-9_\-\u0080-\uffff][a-zA-Z0-9_ .\-\u0080-\uffff]*\.md$/.test(name||'')))throw Error('unsafe relative path');
      if(request.action==='files'){
        const files=[],handle=await sdk.root(workspace);
        const add=(name,stat)=>{
          if(!stat.isFile&&!stat.isSymbolicLink)return;
          const unsafe=stat.isSymbolicLink||stat.nlink>1;
          files.push({path:name,bytes:stat.size,readOnly:unsafe||stat.size>262144,code:unsafe?'MEMORY_PATH':stat.size>262144?'MEMORY_FILE_TOO_LARGE':undefined});
        };
        try{add('MEMORY.md',await handle.stat('MEMORY.md'));}catch(e){if(e.code!=='not-found'&&e.code!=='ENOENT')throw e;}
        let entries=[];
        try{entries=await handle.list('memory',{withFileTypes:true});}catch(e){if(e.code!=='not-found'&&e.code!=='ENOENT')throw e;}
        const matches=entries.filter(e=>/^[a-zA-Z0-9_\-\u0080-\uffff][a-zA-Z0-9_ .\-\u0080-\uffff]*\.md$/.test(e.name));
        for(const entry of matches){if(files.length>=500)break;add('memory/'+entry.name,entry);}
        result.push({agentId,files,truncated:matches.length+(files.some(f=>f.path==='MEMORY.md')?1:0)>500});continue;
      }
      await fs.mkdir(workspace,{recursive:true,mode:0o700});
      const handle=await sdk.root(workspace);
      let current=null;
      try{current=(await handle.read(name,{maxBytes:262144})).buffer;}catch(e){if(e.code!=='not-found'&&e.code!=='ENOENT')throw e;}
      const revision=current===null?'missing':crypto.createHash('sha256').update(current).digest('hex');
      if(request.action==='read'){result.push({agentId,path:name,content:current?.toString('utf8')||'',revision});continue;}
      if(request.revision!==revision)throw Error('conflict');
      if(request.action==='delete')await handle.remove(name);
      else{if(Buffer.byteLength(request.content||'')>262144)throw Error('file too large');await handle.write(name,request.content,{encoding:'utf8',mode:0o600,mkdir:true});}
      result.push({agentId,path:name,saved:true});continue;
    }
    const manager=await rt.MemoryIndexManager.get({cfg:config,agentId,purpose:'cli'});
    if(!manager)continue;
    try{
      if(request.action==='index'){
        await manager.sync({force:true,reason:'cli'});
        if(manager.status().custom?.indexIdentity?.status!=='valid')throw Error('index not ready');
        // A real retrieval exercises the same native index, without a chat/model call.
        await manager.search('A100 memory verification',{maxResults:1,minScore:0});
      }
      const s=manager.status();
      result.push({agentId,files:s.files,chunks:s.chunks,identity:s.custom?.indexIdentity?.status||'missing',fts:!!s.fts?.available,provider:s.provider,model:s.model});
    }finally{await manager.close();}
  }
  process.stdout.write('\nA100_MEMORY_RESULT:'+JSON.stringify({ok:true,result})+'\n');
}catch(error){process.stdout.write('\nA100_MEMORY_RESULT:'+JSON.stringify({ok:false,code:codeFor(error),resourceLimits})+'\n');process.exitCode=1;}
