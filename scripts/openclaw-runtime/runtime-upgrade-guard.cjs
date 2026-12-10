'use strict';
const a100UpgradeGuardFS = require('node:fs');
const path = require('node:path');

function a100BlocksRuntimeUpgradeCommand(command) {
 const normalized = String(command ?? '').toLowerCase();
 // Ordinary, explicit workspace file operations are not runtime upgrades.
 // Keep compound commands, substitutions, unknown targets and sensitive files
 // on the existing protection path; do not exempt the complete data directory.
 function ordinaryWorkspaceFiles() {
  const input = String(command ?? '');
  if (/[;&|<>`$*?\n\r]/.test(input)) return false;
  const tokens = input.match(/"[^"\n]*"|'[^'\n]*'|[^\s"']+/g) || [];
  if (tokens.join(' ').replace(/\s+/g,' ').trim() !== input.replace(/\s+/g,' ').trim()) return false;
  const args = tokens.map(x => /^['"]/.test(x) ? x.slice(1,-1) : x);
  if (args[0] === 'sudo') args.shift();
  const operation = args.shift();
  if (!['cp','mv','rm','tee'].includes(operation)) return false;
  const safeFlags = new Set(['--', '-f', '-v', '--force', '--verbose', '-n', '--no-clobber']);
  if (args.some(x => x.startsWith('-') && !safeFlags.has(x))) return false;
  const files = args.filter(x => !x.startsWith('-'));
  if (!files.length) return false;
  const runtimeFiles = files.filter(x => /openclaw|a100/i.test(x));
  if (!runtimeFiles.length) return false;
  return runtimeFiles.every(file => {
   const resolved = path.resolve(file);
   const match = resolved.match(/^(.*\/data\/openclaw-home\/\.openclaw\/workspace)\/(.+)$/);
   if (!match || /(^|\/)(?:\.|[^/]*(?:credential|secret|auth|token|cookie|session)[^/]*)/i.test(match[2])) return false;
   // Reject symlink escapes, including when the final destination is new.
   try {
    const base = a100UpgradeGuardFS.realpathSync(match[1]);
    let ancestor = resolved;
    while (!a100UpgradeGuardFS.existsSync(ancestor) && ancestor !== match[1]) ancestor = path.dirname(ancestor);
    const actual = a100UpgradeGuardFS.realpathSync(ancestor);
    if (ancestor === resolved) { const st = a100UpgradeGuardFS.statSync(resolved); if (!st.isFile() || st.nlink > 1) return false; }
    if (actual !== base && !actual.startsWith(base + path.sep)) return false;
   } catch { return false; }
   return true;
  });
 }
 if (ordinaryWorkspaceFiles()) return false;
 const hasRuntimeTarget = /(?:openclaw|a100(?:-private-ai-assistant|-upgrade-(?:helper|authorize))?|\/opt\/a100-private-ai-assistant(?:\/|\b)|\/usr\/libexec\/a100-private-ai-assistant(?:\/|\b)|factory-reset|package-(?:offline-upgrade|factory-reset))/i.test(normalized);
 const hasMutation = /(?:^|[\s;&|])(sudo\s+)?(?:apt(?:-get)?|aptitude|dpkg|npm|pnpm|yarn|bun|snap)\s+(?:[^;&|\n]*\s+)?(?:install|update|upgrade|full-upgrade|dist-upgrade|remove|purge|reinstall|downgrade|add|global)(?:\s|$)/i.test(normalized) || /(?:^|[\s;&|])(?:curl|wget)\b[^\n;&|]*(?:openclaw|a100|upgrade|update)[^\n;&|]*(?:\||&&)\s*(?:sudo\s+)?(?:sh|bash|zsh|dash)\b/i.test(normalized) || /(?:^|[\s;&|])(?:git\s+(?:pull|fetch|checkout|reset)|(?:cp|mv|rm|install|tar|unzip|tee|dd)\b)/i.test(normalized);
 // Parse command position for direct upgrades. Paths and quoted prose are
 // operands, so a .upgrade directory or `echo "openclaw update"` is not a command.
 function directCommands(source, depth = 0) {
  if (depth > 8) return [];
  const commands=[], nested=[]; let words=[], word='', quote='', active=false, redirectTarget=false;
  const flushWord=()=>{if(active){if(!redirectTarget)words.push(word);word='';active=false;redirectTarget=false;}};
  const flushCommand=()=>{flushWord();if(words.length)commands.push(words);words=[];};
  for(let i=0;i<source.length;i++){
   const ch=source[i];
   if(ch==='\\'&&quote!=="'"){active=true;word+=source[++i]??'';continue;}
   if(quote!=="'"&&(ch==='`'||ch==='$'&&source[i+1]==='(')){
    const tick=ch==='`';let j=i+(tick?1:2),start=j,level=1,innerQuote='',escaped=false;
    for(;j<source.length;j++){
     const c=source[j];if(escaped){escaped=false;continue;}
     if(c==='\\'&&innerQuote!=="'"){escaped=true;continue;}
     if(tick){if(c==='`')break;continue;}
     if(c===innerQuote){innerQuote='';continue;}
     if(!innerQuote&&(c==='"'||c==="'")){innerQuote=c;continue;}
     if(!innerQuote&&c==='(')level++;
     if(!innerQuote&&c===')'&&--level===0)break;
    }
    nested.push(...directCommands(source.slice(start,j),depth+1));word+='substitution';active=true;i=j;continue;
   }
   if(quote){if(ch===quote)quote='';else word+=ch;active=true;continue;}
   if(ch==='"'||ch==="'"){quote=ch;active=true;continue;}
   // Redirections can touch the verb or action (openclaw update>/tmp/log).
   // Ignore their operands while still inspecting command substitutions.
   if(ch==='<'||ch==='>'||ch==='&'&&source[i+1]==='>'){
    if(active&&/^\d+$/.test(word)){word='';active=false;}else flushWord();
    if(ch==='&')i++;
    while(/[<>&|]/.test(source[i+1]??'')&&source[i+1])i++;
    redirectTarget=true;continue;
   }
   if(ch==='#'&&!active){while(i<source.length&&source[i]!=='\n')i++;flushCommand();continue;}
   if(/[;&|()\n\r]/.test(ch)){flushCommand();continue;}
   if(/\s/.test(ch)){flushWord();continue;}
   word+=ch;active=true;
  }
  flushCommand();return [...commands,...nested];
 }
 function directArgv(argv, depth=0){
  if(depth>8)return false;
  const args=[...argv];
  while(['if','then','elif','else','while','until','do','!','{','}'].includes(args[0])||/^[A-Za-z_][A-Za-z0-9_]*=/.test(args[0]??''))args.shift();
  const name=path.basename(args.shift()??'');
  if(name==='find'){
   return args.some((arg,i)=>['-exec','-execdir','-ok','-okdir'].includes(arg)&&directArgv(args.slice(i+1),depth+1));
  }
  if(name==='xargs'){
   while(args[0]?.startsWith('-')){const flag=args.shift();if(['-I','-n','-P','-L','-d','-E','-s','--max-args','--max-procs','--replace','--delimiter'].includes(flag))args.shift();}
   return directArgv(args,depth+1);
  }
  const wrappers={sudo:['-u','-g','--user','--group','-h','--host','-p','--prompt','-D','--chdir'],env:['-u','--unset','-C','--chdir'],command:[],nohup:[],timeout:['-s','--signal','-k','--kill-after'],nice:['-n','--adjustment'],stdbuf:['-o','-e','-i'],exec:['-a'],setsid:[],doas:['-u'],runuser:['-u','--user','-g','--group','-s','--shell']};
  if(['sh','bash','dash','zsh','ksh','su','runuser'].includes(name)){
   const i=args.findIndex(x=>/^-[a-z]*c[a-z]*$/i.test(x)||x==='--command'||x==='--session-command');
   if(i>=0)return directCommands(args[i+1]??'',depth+1).some(x=>directArgv(x,depth+1));
  }
  if(Object.hasOwn(wrappers,name)){
   if(name==='command'&&args.some(x=>/^-[p]*[vV]/.test(x)))return false;
   while(args.length&&(args[0].startsWith('-')||/^[A-Za-z_][A-Za-z0-9_]*=/.test(args[0]))){
    const flag=args.shift();if(flag==='--')break;
    if(name==='env'&&(flag==='-S'||flag==='--split-string'||flag.startsWith('--split-string='))){
     const value=flag.includes('=')?flag.slice(flag.indexOf('=')+1):args.shift();
     return directCommands(value??'',depth+1).some(x=>directArgv([...x,...args],depth+1));
    }
    if(wrappers[name].includes(flag))args.shift();
   }
   if(name==='timeout'&&/^\d+(?:\.\d+)?[smhd]?$/.test(args[0]??''))args.shift();
   return directArgv(args,depth+1);
  }
  if(['node','nodejs','sh','bash','dash','zsh','ksh'].includes(name)){
   while(args[0]?.startsWith('-')){const flag=args.shift();if(['-r','--require','--import','--loader'].includes(flag))args.shift();}
   return directArgv(args,depth+1);
  }
  if(/^a100-upgrade-(?:helper|authorize)$/.test(name))return true;
  return /openclaw|a100/i.test(name)&&args.some(x=>/^(?:self-?update|update|upgrade|factory-reset)$/i.test(x));
 }
 const directUpgrade = directCommands(String(command??'')).some(args=>directArgv(args));
 const systemWideUpgrade = /(?:^|[\s;&|])(?:sudo\s+)?(?:apt(?:-get)?|aptitude)\s+(?:[^;&|\n]*\s+)?(?:upgrade|full-upgrade|dist-upgrade)\b/i.test(normalized);
 const writesRuntime = /(?:^|[^<])>{1,2}\s*['"]?[^\s;&|]*(?:openclaw|a100|\.upgrade)/i.test(normalized);
 return directUpgrade || systemWideUpgrade || hasRuntimeTarget && hasMutation || writesRuntime;
}


module.exports = {a100BlocksRuntimeUpgradeCommand};
