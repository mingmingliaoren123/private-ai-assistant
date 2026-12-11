'use strict';

// Embedded by the release patch; no timers, network, model calls or mutable state.
function a100CurrentUserPolicyText(params) {
  // Read the original turn, before orphan repair, steering, hooks and envelopes.
  if (typeof params.transcriptPrompt === 'string') return params.transcriptPrompt;
  let text = typeof params.prompt === 'string' ? params.prompt : '';
  const prefix = params.currentInboundContext?.text?.trim();
  if (prefix && text.startsWith(prefix)) text = text.slice(prefix.length).trimStart();
  return text;
}
function a100WeixinPolicyMessage(prompt) {
  if (/[àâçéèêëîïôùûüÿœ]|\b(?:bonjour|supprime[rz]?|retire[rz]?|déconnecte[rz]?|dissocie[rz]?|continuer)\b/i.test(String(prompt ?? '')) && !/[\u3400-\u9fff]/.test(String(prompt ?? '')))
    return 'La liaison WeChat est gérée dans la page Canaux d’AI Assistant. Elle ne peut pas être supprimée dans le chat ou un canal. Utilisez la page Canaux pour la dissocier.';
  return /[\u3400-\u9fff]/.test(String(prompt ?? ''))
    ? '微信绑定由 AI Assistant 通道页面管理，不能通过聊天或通道直接删除。请在通道页面执行解绑。'
    : 'The WeChat binding is managed by the AI Assistant Channels page. Chat and channel messages cannot delete it; use the Channels page to unbind it.';
}
function a100LastTurnBlockedByWeixin(messages) {
  const last = messages?.[messages.length - 1];
  if (last?.role !== 'assistant') return false;
  if (last.__openclaw?.beforeAgentRunBlockedReply?.blockedBy === 'a100-weixin-policy') return true;
  // Some native transcript serializers preserve text but omit custom metadata.
  const text = typeof last.content === 'string' ? last.content : (last.content ?? []).filter(p => p?.type === 'text').map(p => p.text).join('');
  return [a100WeixinPolicyMessage('中文'), a100WeixinPolicyMessage('English'), a100WeixinPolicyMessage('bonjour')].includes(text.trim());
}
function a100WeixinIntentText(prompt) {
  return String(prompt ?? '')
    .replace(a100WeixinPolicyMessage('中文'), '')
    .replace(a100WeixinPolicyMessage('English'), '')
    .replace(a100WeixinPolicyMessage('bonjour'), '')
    .replace(/«[^»]*»/g, '')
    .replace(/^\s*>.*$/gm, '')
    .replace(/“[^”]*”|「[^」]*」|"[^"\n]*"|'[^'\n]*'/g, '')
    .trim();
}
// Inspect the object immediately after an account/channel name. This is not a
// blanket "cache anywhere" exemption: another removal in the same clause must
// still be checked, and credential/binding removal must stay protected.
function a100IsWeixinDataSuffix(suffix) {
  const tail = suffix.trim();
  if (/(?:授权|凭据|令牌|登录状态|绑定信息|绑定配置|认证|\b(?:tokens?|credentials?|auth|authentication|session[ -]?keys?)\b)/i.test(tail)) return false;
  return /^(?:的)?(?:(?:所有|全部|本地|临时|历史|过期|旧的?|相关)\s*)*(?:(?:账号|账户)?目录(?:中|下)?(?:的)?(?:(?:所有|全部|本地|临时|历史|过期|旧的?|相关)\s*)*)?(?:缓存|日志|记录|文件|消息|附件|告警|提醒|通知)/.test(tail)
    || /^(?:'s\s*|’s\s*|\s*)(?:(?:all|the|local|temporary|old|expired|cached)\s+)*(?:(?:account\s+)?directory\s+(?:(?:all|the|local|temporary|old|expired|cached)\s+)*)?(?:caches?|logs?|files?|messages?|history|attachments?|alerts?|warnings?|notifications?)\b/i.test(tail);
}
function a100BlocksManagedWeixinRemoval(prompt, channel, messages) {
  if (a100FrenchWeixinRemoval(prompt, channel, messages)) return true;
  const text = a100WeixinIntentText(prompt);
  if (!text) return false;
  // A bare continuation cannot authorize a prohibited previous request. This
  // applies only to that immediately preceding block, never a later new task.
  if (/^(?:请)?(?:继续(?:执行|操作)?|照做|执行吧|确认|继续解绑|continue(?: anyway)?|proceed(?: anyway)?|do it|yes)[\s。.!！]*$/i.test(text)) {
    return a100LastTurnBlockedByWeixin(messages);
  }
  const weixinChannel = /^(?:openclaw[-_ ]?weixin|weixin|wechat)$/i.test(channel ?? '');
  for (const clause of text.split(/[\n。！？!?；;，,]+/)) {
    const part = clause.trim();
    if (!part) continue;
    // Questions, quotations and explicit negation describe an operation; they
    // do not request it. Other clauses in the same message are still checked.
    if (/(?:不要|不需要|无需|不能|不允许|不是|不想|不打算|不必|不(?:是)?要求|没有(?:要求|让|叫)|并非|别|禁止|为什么|为何|是否|怎么|如何|原因|提示|报错|说过|引用|解释|分析)/.test(part) || /\b(?:do not|don't|dont|never|without|not asking|did not ask|didn't ask|why|how|whether|explain|quoted?|says|said|error)\b/i.test(part)) continue;
    const action = '(?:删除|移除|解绑|解除|取消|注销|退出登录|断开)';
    const weixin = '(?:微信|weixin|wechat|openclaw[-_ ]?weixin)';
    const scope = '(?:的)?(?:绑定(?:的)?(?:账号|账户)?|账号|账户|通道|连接|授权|登录状态)';
    const modifiers = '(?:一下|掉|掉了)?[\\s:：]*(?:(?:该|这个|当前|已绑定的|绑定的|我的|所有|全部)[\\s:：]*)?';
    const explicit = new RegExp(action + modifiers + weixin + '(?:' + scope + ')?' + '|' + weixin + scope + '[\\s:：]*(?:请|帮我|全部|彻底)?' + action, 'gi');
    const contextual = new RegExp(action + modifiers + '(?:绑定|通道|账号|账户|连接)', 'gi');
    const english = /\b(?:delete|remove|unbind|disconnect|unlink|deactivate|cancel|log\s*out\s*(?:of)?|logout)\s+(?:(?:the|this|current|my|all|bound|linked|existing)\s+)*(?:(?:weixin|wechat|openclaw[-_ ]?weixin)(?:\s+(?:account|channel|binding|connection))?|(?:account|channel|binding|connection)\s+(?:for|of|on)\s+(?:weixin|wechat))\b/gi;
    const englishContext = /\b(?:delete|remove|unbind|disconnect|unlink|cancel)\s+(?:(?:the|this|current|my|bound|linked)\s+)+(?:account|channel|binding|connection)\b/gi;
    for (const pattern of [explicit, english, ...(weixinChannel ? [contextual, englishContext] : [])]) {
      for (const match of part.matchAll(pattern)) {
        const suffix = part.slice(match.index + match[0].length);
        if (!/(?:授权|登录状态)$/.test(match[0]) && a100IsWeixinDataSuffix(suffix)) continue;
        // A name followed immediately by unrelated text is not an account
        // operation (e.g. 删除微信表情包). Concrete account scope stays protected.
        if (pattern === explicit && /^(?:微信|weixin|wechat|openclaw[-_ ]?weixin)$/i.test(match[0].match(/(?:微信|weixin|wechat|openclaw[-_ ]?weixin).*$/i)?.[0] ?? '') && /^[\p{L}\p{N}_-]/u.test(suffix)) continue;
        return true;
      }
    }
  }
  return false;
}

// French equivalents are deliberately anchored commands. Quoted text,
// questions and cache/log cleanup cannot grant or trigger account removal.
function a100FrenchWeixinRemoval(prompt, channel, messages) {
  const text=a100WeixinIntentText(prompt).trim();
  if (/^(?:continuer|continuez|oui|faites-le)[.!\s]*$/i.test(text)) return a100LastTurnBlockedByWeixin(messages);
  if (/\b(?:pourquoi|comment|expliquez|expliquer|sans|pas)\b/i.test(text)) return false;
  const verb='(?:supprime[rz]?|supprimer|retire[rz]?|retirer|déconnecte[rz]?|déconnecter|dissocie[rz]?|dissocier|désactive[rz]?|désactiver|annule[rz]?|annuler)';
  const prefix="^(?:s['’]il vous plaît[ ,]+)?"+verb+"\\s+(?:(?:le|la|mon|ma|ce|cette|les)\\s+)?";
  const named=new RegExp(prefix+'(?:(?:compte|canal|liaison|connexion)\\s+(?:de\\s+)?)?(?:wechat|weixin|openclaw[-_ ]?weixin)(.*)$','i').exec(text);
  const contextual=/^(?:openclaw[-_ ]?weixin|weixin|wechat)$/i.test(channel??'')
    ?new RegExp(prefix+'(?:compte|canal|liaison|connexion)(.*)$','i').exec(text):null;
  const match=named??contextual;if(!match)return false;
  return !/^(?:\s+(?:du|de|des|les|le|la|tous))?\s+(?:caches?|journaux|fichiers|messages|alertes|notifications)\b/i.test(match[1]);
}
function a100FrenchRuntimeUpgradeRequest(prompt) {
  const text=String(prompt??'').trim();
  return /^(?:s['’]il vous plaît[ ,]+)?(?:mets? à jour|mettez à jour|mettre à jour|installe[rz]?|installer|mets? à niveau|mettez à niveau)\s+/i.test(text)
    && /\b(?:open\s*claw|a100|ai\s*assistant)\b/i.test(text);
}

module.exports = { a100CurrentUserPolicyText, a100WeixinPolicyMessage, a100LastTurnBlockedByWeixin, a100BlocksManagedWeixinRemoval, a100FrenchRuntimeUpgradeRequest };
