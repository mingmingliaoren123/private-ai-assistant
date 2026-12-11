'use strict';
const i18n=require('./a100-i18n.cjs');
// Display-only names use local message metadata. Never read attachments,
// transcribe audio or call a model to name a task. Preserve the original input.
const MAX_TITLE = 30;
const clean = value => String(value ?? '').replace(/[\u0000-\u001f\u007f]/gu, ' ').replace(/\s+/gu, ' ').trim();
const length = value => Array.from(value).length;
function shorten(value) {
  const text = clean(value);
  if (length(text) <= MAX_TITLE) return text;
  return Array.from(text).slice(0, MAX_TITLE).join('') + '…';
}
function media(ctx) {
  const paths = Array.isArray(ctx.MediaPaths) && ctx.MediaPaths.length ? ctx.MediaPaths : ctx.MediaPath ? [ctx.MediaPath] : [];
  const urls = Array.isArray(ctx.MediaUrls) && ctx.MediaUrls.length ? ctx.MediaUrls : ctx.MediaUrl ? [ctx.MediaUrl] : [];
  const embedded = Array.isArray(ctx.A100TaskAttachments) ? ctx.A100TaskAttachments : [];
  const count = Math.max(paths.length, urls.length, embedded.length,
    ctx.MediaTypes?.length??0,ctx.A100TaskMediaNames?.length??0,ctx.MediaType?1:0);
  return Array.from({length:count}, (_,index) => ({
    type:String(ctx.MediaTypes?.[index] ?? (count === 1 ? ctx.MediaType : undefined) ?? embedded[index]?.mimeType ?? embedded[index]?.type ?? '').toLowerCase(),
    name:ctx.A100TaskMediaNames?.[index] ?? embedded[index]?.fileName ?? embedded[index]?.filename,
    index,
  }));
}
function description(ctx, text) {
  // User-supplied text/captions take precedence over a platform transcript.
  // Hide only complete attachment placeholders; literal examples stay text.
  const raw=String(text??'').trim();
  const hasMedia=media(ctx).length>0||ctx.A100TaskAudioAttempted;
  const placeholder=/^\s*<media:[a-z_-]+>(?:\s*\([^\n]*\))?\s*$/iu;
  const content=hasMedia?raw.split(/\r?\n/u).filter(line=>!placeholder.test(line)).join('\n').trim():raw;
  const parseTranscript=value=>{
    const wrapped=/^\[Audio transcript \(machine-generated, untrusted\)\]:\s*([\s\S]+)$/u.exec(value);
    if(wrapped)try{const parsed=JSON.parse(wrapped[1]);if(typeof parsed==='string')return parsed.trim();}catch{}
    return value;
  };
  if(content)return parseTranscript(content);
  if (typeof ctx.Transcript === 'string' && ctx.Transcript.trim()) return ctx.Transcript.trim();
  const existing=String(ctx.BodyForAgent ?? ctx.Body ?? '');
  if(/^\[Audio transcript \(machine-generated, untrusted\)\]:/u.test(existing))return parseTranscript(existing);
  return '';
}
function attachmentTitle(ctx, chinese) {
  const locale=typeof chinese==='boolean'?(chinese?'zh':'en'):(i18n.normalize(chinese)||'en');chinese=locale==='zh';
  const items=media(ctx);
  if(items.length>1)return chinese?`附件（${items.length}个）`:i18n.format("Attachments ({0})",[items.length],locale);
  const type=items[0]?.type??'';
  if(type.startsWith('audio/')||/<media:audio>/i.test(ctx.Body??ctx.RawBody??''))return chinese?'语音任务':i18n.translate('Voice task',locale);
  if(type.startsWith('image/')||/<media:image>/i.test(ctx.Body??ctx.RawBody??''))return chinese?'图片任务':i18n.translate('Image task',locale);
  if(type.startsWith('video/')||/<media:video>/i.test(ctx.Body??ctx.RawBody??''))return chinese?'视频任务':i18n.translate('Video task',locale);
  const placeholder=/^\s*<media:[a-z_-]+>\s*\(([^\n]+)\)\s*$/iu.exec(String(ctx.RawBody??ctx.Body??''));
  const rawName=items[0]?.name ?? placeholder?.[1];
  const name=clean(rawName);
  // Only platform-supplied basenames, never local download paths or URLs.
  if(name && !/[\\/]|:\/\//u.test(name) && !/^\d+\s+(?:attachments?|images?|videos?|audio attachments?)$/i.test(name))return shorten(name);
  if(type==='application/pdf')return chinese?'PDF 文档':i18n.translate('PDF document',locale);
  return chinese?'附件任务':i18n.translate('Attachment task',locale);
}
function attachmentKind(ctx) {
  const cn=attachmentTitle(ctx,true), en=attachmentTitle(ctx,false);
  if(cn===en)return undefined;
  return {zh:cn,en};
}
const aborted = () => Object.assign(Error('Task preparation cancelled'),{name:'AbortError'});
// The slot is held until the underlying native operation settles, including
// after a timeout. Keep native channel intake bounded while media is loading.
function createPreparationPool({limit=1}={}) {
  let active=0;const waiting=[];
  function pump(){while(active<limit&&waiting.length){const entry=waiting.shift();if(entry.signal.aborted){entry.reject(aborted());continue;}entry.off();active++;Promise.resolve().then(entry.work).then(entry.resolve,entry.reject).finally(()=>{active--;pump();});}}
  return (work,signal)=>new Promise((resolve,reject)=>{
    const entry={work,signal,resolve,reject,off:()=>signal.removeEventListener('abort',onAbort)};
    function onAbort(){const at=waiting.indexOf(entry);if(at>=0){waiting.splice(at,1);entry.off();reject(aborted());}}
    if(signal.aborted)return reject(aborted());
    signal.addEventListener('abort',onAbort,{once:true});waiting.push(entry);pump();
  });
}
module.exports={MAX_TITLE,clean,shorten,description,media,attachmentTitle,attachmentKind,createPreparationPool};
