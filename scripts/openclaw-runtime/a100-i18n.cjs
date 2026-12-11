'use strict';
// One display-only catalogue for the browser and Gateway. Never translates
// protocol fields, executes requests, or changes model/permission settings.
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./locales/fr.json'),require('./locales/aliases.json'),require('./locales/errors.json'));
  else root.A100I18n=factory(root.A100LocaleData.fr,root.A100LocaleData.aliases,root.A100LocaleData.errors);
})(typeof globalThis==='object'?globalThis:this,function(fr,aliases,errors){
  const own=(object,key)=>Object.prototype.hasOwnProperty.call(object,key);
  const normalize=value=>/^(fr)(?:[-_]|$)/i.test(String(value??''))?'fr':/^zh(?:[-_]|$)/i.test(String(value??''))?'zh':/^en(?:[-_]|$)/i.test(String(value??''))?'en':undefined;
  const escape=value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  function compile(catalog){
    const rows=[];
    for(const [key,target]of Object.entries(catalog)){
      if(!/\{\d+\}/.test(key)||key.replace(/\{\d+\}/g,'').trim().length<8)continue;
      const slots=[];let last=0,pattern='';
      for(const match of key.matchAll(/\{(\d+)\}/g)){pattern+=escape(key.slice(last,match.index))+'([\\s\\S]*?)';slots.push(match[1]);last=match.index+match[0].length;}
      rows.push({key,target,slots,regex:new RegExp('^'+pattern+escape(key.slice(last))+'$')});
    }
    return rows.sort((a,b)=>b.key.replace(/\{\d+\}/g,'').length-a.key.replace(/\{\d+\}/g,'').length);
  }
  const templates=compile(fr),aliasTemplates=compile(aliases);
  const localized=new Set(Object.values(fr).filter(value=>! /\{\d+\}/.test(value)));
  const localizedTemplates=compile(Object.fromEntries(Object.values(fr).filter(value=>/\{\d+\}/.test(value)).map(value=>[value,value])));
  function matchTemplate(value,rows){
    for(const row of rows){const match=row.regex.exec(value);if(match){const args={};row.slots.forEach((slot,index)=>{args[slot]=match[index+1];});return row.target.replace(/\{(\d+)\}/g,(_,id)=>args[id]??'');}}
  }
  function lookup(value){
    const en=own(aliases,value)?aliases[value]:(/[\u3400-\u9fff]/.test(value)?matchTemplate(value,aliasTemplates)??value:value);
    if(own(fr,en))return fr[en];
    return matchTemplate(en,templates);
  }
  function translate(value,locale='fr'){
    if(normalize(locale)!=='fr'||typeof value!=='string'||!value||localized.has(value.trim()))return value;
    const direct=lookup(value);if(direct!==undefined)return direct;
    const trim=value.trim(),known=trim!==value?lookup(trim):undefined;
    if(known!==undefined)return value.slice(0,value.indexOf(trim))+known+value.slice(value.indexOf(trim)+trim.length);
    return value;
  }
  function format(key,args=[],locale='fr'){
    const pattern=normalize(locale)==='fr'?(fr[key]??key):key;
    return pattern.replace(/\{(\d+)\}/g,(_,id)=>String(args[id]??''));
  }
  function message(value,locale){
    if(normalize(locale)!=='fr'||typeof value!=='string')return value;
    const direct=translate(value,locale);if(direct!==value)return direct;
    return value.split(/(\n+)/).map(line=>{
      const match=/^([✅⚠️\s]*)([\s\S]*)$/.exec(line);
      return match?match[1]+translate(match[2],locale):line;
    }).join('');
  }
  const channelPrefixes=Object.keys(fr).filter(key=>/^(?:WhatsApp|WeChat|The WeChat|The Gateway|Failed to|Authorization succeeded|Cannot reach WhatsApp|decode |prepare WhatsApp|start WhatsApp)/.test(key)&&/:$/.test(key));
  const channelPrefixCandidates=[...channelPrefixes.map(key=>[key,key]),...Object.entries(aliases).filter(([,key])=>channelPrefixes.includes(key))].sort((a,b)=>b[0].length-a[0].length);
  // Only channel system text uses prefix matching. Diagnostics and account
  // values after a recognized prefix are kept verbatim, not substring-translated.
  function channelMessage(value,locale){
    if(normalize(locale)!=='fr'||typeof value!=='string')return value;
    const status=/^(?:网关已启动，但通道账号尚未就绪[（(]最后状态[：:]\s*|The [Gg]ateway started, but the channel account is not ready yet \(last status:\s*)(.*?)[）)]$/.exec(value);
    if(status)return format('The Gateway started, but the channel account is not ready yet (last status: {0})',[translate(status[1],locale)],locale);
    const direct=message(value,locale);if(direct!==value)return direct;
    for(const [prefix,key]of channelPrefixCandidates){
      if(value.startsWith(prefix))return fr[key]+value.slice(prefix.length);
    }
    return value;
  }
  // This is called only on native failure payloads after their lifecycle and
  // suppression metadata have been decided. Normal model text is never passed.
  function nativeFailure(value,locale){
    if(normalize(locale)!=='fr'||typeof value!=='string')return value;
    const direct=translate(value,locale);if(direct!==value)return direct;
    const compactionKeys=[
      '⚠️ Auto-compaction could not recover this turn. I kept this conversation mapped to the current session. Please try again, use /compact, or use /new to start a fresh session.',
      "⚠️ Context limit exceeded during compaction. I've reset our conversation to start fresh - please try again.",
      "⚠️ Context limit exceeded. I've reset our conversation to start fresh - please try again.",
    ];
    for(const key of compactionKeys)if(value.startsWith(key+'\n\n'))return translate(key,locale)+value.slice(key.length).split(/(\n+)/).map(line=>translate(line,locale)).join('');
    const prefix='⚠️ Agent failed before reply:';
    if(value.startsWith(prefix+' '))return translate(prefix,locale)+value.slice(prefix.length).replace(/\nLogs: openclaw logs --follow(?=\n|$)/g,'\n'+translate('Logs: openclaw logs --follow',locale));
    return value;
  }
  function detect(text,explicit,fallback){
    const selected=normalize(explicit);if(selected)return selected;
    text=String(text??'');if(/[\u3400-\u9fff]/.test(text))return 'zh';
    // Only strong French signals; unaccented/short text inherits its own
    // conversation preference. No service-wide mutable language is used.
    if(/(?:^|[^\p{L}])(?:bonjour|bonsoir|merci|veuillez|pourquoi|comment|aujourd'hui|demain|reprendre|arrêter|tâches|mémoire|rechercher|résumez|résumer|analysez|vérifiez|vérifier|supprime[rz]?|retire[rz]?|ajoute[rz]?|quel|quelle|quels|quelles)(?=$|[^\p{L}])/iu.test(text)
      ||(/[àâçéèêîôùûœ]/i.test(text)&&/\b(?:le|la|les|des|du|un|une|pour|avec|est|dans|sur|mes)\b/i.test(text)))return 'fr';
    if(/\b(?:hello|hi|please|what|when|where|why|how|show|summarize|tasks?|stop|cancel|resume)\b/i.test(text))return 'en';
    return normalize(fallback)??'en';
  }
  function redact(value){
    return String(value??'').replace(/https?:\/\/[^\s<>"']+/gi,raw=>{
      try{const url=new URL(raw);url.username='';url.password='';url.search='';url.hash='';return url.toString();}catch{return '[URL]';}
    }).replace(/(bearer\s+)[^\s,;]+/gi,'$1[redacted]')
      .replace(/((?:api[_ -]?key|access[_ -]?token|refresh[_ -]?token|secret|password|authorization|credential|密钥|密码)\s*["']?\s*[:=]\s*["']?)[^\s,"';}]+/gi,'$1[redacted]')
      .replace(/\b(?:sk-[a-zA-Z0-9_-]{8,}|AIza[a-zA-Z0-9_-]{20,}|eyJ[a-zA-Z0-9_.-]{20,})\b/g,'[redacted]')
      .replace(/[a-zA-Z0-9+/_=-]{48,}/g,'[redacted]').slice(0,1000);
  }
  function error(code,value,locale){
    if(normalize(locale)!=='fr')return value;
    if(typeof value==='string'&&(localized.has(value.trim())||matchTemplate(value,localizedTemplates)!==undefined))return value;
    const known=message(value,locale);if(known!==value)return known;
    if(code&&own(errors,code)){const translated=translate(errors[code],locale);if(translated!==errors[code]||own(fr,errors[code]))return translated;}
    const raw=String(value??'');
    // Preserve our own formatted fallback on subsequent presentation passes.
    // Only recognize generated summaries, never arbitrary diagnostic text.
    const summary=raw.split('\nDétails techniques : ')[0];
    if(summary!==raw&&[
      'Le délai de la requête a expiré. Vérifiez le réseau et l’état du service, puis réessayez.',
      'Le quota ou la limite de requêtes est atteint. Vérifiez votre compte et réessayez plus tard.',
      'Échec de l’authentification. Vérifiez les identifiants et le point d’accès sélectionné.',
      'Accès refusé. Vérifiez les permissions du compte ou du service.',
      'Impossible de joindre le service. Vérifiez le réseau, le DNS et le proxy.',
      'L’opération n’a pas abouti. Vérifiez l’état du service avant de réessayer.'
    ].includes(summary))return summary+'\nDétails techniques : '+redact(raw.slice(summary.length+'\nDétails techniques : '.length));
    const diagnostic=summary=>summary+(raw?'\nDétails techniques : '+redact(raw):'');
    if(/timeout|timed out|超时/i.test(raw))return diagnostic('Le délai de la requête a expiré. Vérifiez le réseau et l’état du service, puis réessayez.');
    if(/quota|rate.?limit|balance|额度|限流|余额|\b429\b/i.test(raw))return diagnostic('Le quota ou la limite de requêtes est atteint. Vérifiez votre compte et réessayez plus tard.');
    if(/auth|api.?key|unauthorized|鉴权|密钥|\b401\b/i.test(raw))return diagnostic('Échec de l’authentification. Vérifiez les identifiants et le point d’accès sélectionné.');
    if(/permission|forbidden|权限|\b403\b/i.test(raw))return diagnostic('Accès refusé. Vérifiez les permissions du compte ou du service.');
    if(/network|fetch failed|ECONN|ENOTFOUND|DNS|网络|连接/i.test(raw))return diagnostic('Impossible de joindre le service. Vérifiez le réseau, le DNS et le proxy.');
    return 'L’opération n’a pas abouti. Vérifiez l’état du service avant de réessayer.'+(raw?'\nDétails techniques : '+redact(raw):'');
  }
  const commandText=value=>typeof value==='string'&&value.length<=8192&&!/[\r\n`]/.test(value)
    ?value.trim().normalize('NFC').toLocaleLowerCase('fr').replace(/[’]/g,"'").replace(/\s+/g,' '):'';
  function taskCommand(value){
    const text=commandText(value);
    const exact={'voir les tâches':'list','liste des tâches':'list','historique des tâches':'history',
      'arrêter la tâche en cours':'stop','arrêter la tâche actuelle':'stop',
      'reprendre toutes les tâches en attente':'resumeAll'};
    if(own(exact,text))return {action:exact[text]};
    const page=/^historique des tâches ([1-9]\d{0,3})$/.exec(text);
    if(page)return {action:'history',page:Number(page[1])};
    const supplement=/^compléter la tâche en cours\s*:\s*(\S.*)$/.exec(text);
    if(supplement)return {action:'supplement',text:String(value).slice(String(value).indexOf(':')+1).trim()};
    const match=/^(voir la tâche|reprendre la tâche|continuer la tâche|annuler la tâche|arrêter la tâche|prioriser la tâche|supprimer l'enregistrement de la tâche) #?([1-9]\d{0,8})$/.exec(text);
    if(!match)return null;
    const actions={'voir la tâche':'detail','reprendre la tâche':'resume','continuer la tâche':'continueHelp','annuler la tâche':'cancel','arrêter la tâche':'stop','prioriser la tâche':'priority',"supprimer l'enregistrement de la tâche":'delete'};
    return {action:actions[match[1]],number:Number(match[2])};
  }
  function resourceAction(value){
    const text=commandText(value).replace(/^[-•]\s*/,'').replace(/[.!]+$/,'');
    const actions={'continuer':'CONTINUE','libérer des ressources d\'abord':'DEFER','vérifier à nouveau':'RECHECK',
      'continuer : accepter le risque et exécuter la tâche d\'origine':'CONTINUE',
      'libérer des ressources d\'abord : ne pas exécuter la tâche. libérez vous-même des ressources, puis réessayez':'DEFER',
      'vérifier à nouveau : vérifier après nettoyage ; exécuter uniquement lorsque les ressources sont rétablies':'RECHECK'};
    return own(actions,text)?actions[text]:undefined;
  }
  return {normalize,translate,format,message,channelMessage,nativeFailure,detect,error,redact,taskCommand,resourceAction};
});
