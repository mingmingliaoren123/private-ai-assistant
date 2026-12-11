'use strict';
const i18n=require('./a100-i18n.cjs');
const fs = require('node:fs');
// Only message content is replayed. Authorization, routing, callbacks and
// configuration always come from the new authenticated recovery request.
const REFERENCE = ['ReplyToBody','ReplyToSender','ReplyToId','ReplyToIdFull','ReplyToIsQuote','ForwardedFrom'];
const CONTENT = ['Body','BodyForAgent','BodyForCommands','CommandBody','RawBody','A100TaskText','A100ResourceReplyText',
  'MediaPath','MediaPaths','MediaUrl','MediaUrls','MediaType','MediaTypes','A100TaskAttachments',
  'Transcript','MediaTranscribedIndexes','A100TaskAudioAttempted','A100TaskMediaNames',...REFERENCE];
const ROUTE = ['Provider','Surface','OriginatingChannel','OriginatingTo','To','From','AccountId','SenderId',
  'SessionKey','MessageThreadId','ThreadId','AgentId','A100WebTask','A100WebAgent','A100TaskLanguage'];
function pick(ctx,keys) {
  const result={};
  for(const key of keys)if(ctx[key]!==undefined)result[key]=structuredClone(ctx[key]);
  return result;
}
function snapshot(ctx,text) {
  const content=pick(ctx,CONTENT),route=pick(ctx,ROUTE);
  route.A100TaskLanguage??=i18n.detect(text);
  // Consistent fallbacks also support channels that only supply RawBody.
  content.RawBody??=text;content.Body??=text;
  const paths=[...new Set([content.MediaPath,...(Array.isArray(content.MediaPaths)?content.MediaPaths:[])].filter(p=>typeof p==='string'&&p))];
  const files=paths.map(file=>{
    try {const s=fs.statSync(file);return {file,size:s.size,mtimeMs:s.mtimeMs,valid:s.isFile()};}
    catch{return {file,valid:false};}
  });
  return {content,route,files};
}
function validate(saved) {
  if(!saved?.content||!saved?.route)return 'missing';
  for(const expected of saved.files??[]){
    try {const s=fs.statSync(expected.file);if(!expected.valid||!s.isFile()||s.size!==expected.size||s.mtimeMs!==expected.mtimeMs)return 'attachment';}
    catch{return 'attachment';}
  }
  return null;
}
function input(ctx,saved) {
  if(!saved)return ctx;
  const fresh={...ctx};
  for(const field of CONTENT)delete fresh[field];
  return {...fresh,...structuredClone(saved.content)};
}
function sameReference(a,b) {return JSON.stringify(pick(a??{},REFERENCE))===JSON.stringify(pick(b??{},REFERENCE));}
module.exports={snapshot,validate,input,sameReference};
