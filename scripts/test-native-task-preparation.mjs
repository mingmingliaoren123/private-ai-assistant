import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';

test('local naming makes no network, SDK, child process or attachment-read requests',()=>{
 const root=path.resolve(import.meta.dirname,'..');
 const output=execFileSync(process.execPath,['-e',String.raw`
const assert=require('node:assert/strict');
const fs=require('node:fs'),cp=require('node:child_process');
const naming=require('./scripts/openclaw-runtime/channel-task-preparation.cjs');
const {taskTitle}=require('./scripts/openclaw-runtime/channel-task-presentation.cjs');
const forbidden=()=>assert.fail('naming performed external I/O');
global.fetch=forbidden;
for(const name of ['exec','execSync','execFile','execFileSync','spawn','spawnSync'])cp[name]=forbidden;
for(const name of ['readFile','readFileSync','createReadStream','statSync','openSync'])fs[name]=forbidden;
for(const mime of ['audio/wav','image/png','video/mp4','application/pdf']){
 const content={MediaPath:'/does-not-exist',MediaType:mime,A100TaskAttachments:[{mimeType:mime,content:'invalid-base64'}]};
 const task={request:'<media:document>',saved:{content}};
 assert.ok(taskTitle(task));
 task.request='分析这个附件的完整要求'.repeat(100);assert.equal(taskTitle(task),Array.from(task.request).slice(0,30).join('')+'…');
}
assert.equal(naming.createTaskPreparer,undefined);
console.log('local-only names verified');
`],{cwd:root,encoding:'utf8'});
 assert.match(output,/local-only names verified/);
 const patch=fs.readFileSync(path.join(root,'scripts/patch-openclaw-channel-tasks.mjs'),'utf8');
 const deploy=fs.readFileSync(path.join(root,'scripts/deploy-local-release.sh'),'utf8');
 assert.doesNotMatch(deploy,/install .*channel-task-preparation-runtime/);
 assert.doesNotMatch(patch,/\+preparationHeader/);
});
