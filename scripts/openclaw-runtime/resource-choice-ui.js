/* A100 resource choices: use the Control UI's native chat sender and history. */
(() => {
  'use strict';
  const i18n=globalThis.A100I18n;
  const pattern = /\[A100_RESOURCE:([A-Za-z0-9_\s-]+)\]/;
  const markerPattern = /\[A100_RESOURCE:[^\]]*(?:\]|$)/g;
  function decode(text) {
    if (typeof text !== 'string') return null;
    const match = pattern.exec(text);
    if (!match) return null;
    try {
      const value = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(match[1].replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))));
      return value && ['choice', 'deferred', 'blocked', 'notice', 'expired', 'full', 'oversized', 'busy', 'replaced', 'resumed', 'handled'].includes(value.kind)
        && Array.isArray(value.levels) && value.levels.every(level => ['memory-warning', 'memory-critical', 'disk-warning'].includes(level))
        && [value.memoryPercent, value.availableMB, value.diskPercent].every(number => number === null || Number.isFinite(number))
        ? value : null;
    } catch { return null; }
  }
  function lang(fallback = 'en') {
    const locale = i18n.normalize(document.querySelector('openclaw-app')?.settings?.locale);
    if (locale) return locale;
    return i18n.normalize(new URL(location.href).searchParams.get('lang')) || fallback;
  }
  function describe(data) {
    const zh = lang(data.lang) === 'zh', lines = [];
    if (data.levels?.some(level => level.startsWith('memory-'))) {
      const current = Number.isFinite(data.memoryPercent) ? Math.round(data.memoryPercent) : null;
      const warning = Number.isFinite(data.memoryWarningPercent) ? Math.round(data.memoryWarningPercent) : null;
      const critical = Number.isFinite(data.memoryCriticalPercent) ? Math.round(data.memoryCriticalPercent) : null;
      const available = Number.isFinite(data.availableMB) ? Math.max(0, Math.floor(data.availableMB)) : null;
      const minimum = Number.isFinite(data.minimumAvailableMB) ? Math.max(0, Math.floor(data.minimumAvailableMB)) : null;
      let memory = current === null
        ? (zh ? '设备内存资源偏高' : i18n.translate('Device memory resources are high',lang(data.lang)))
        : (zh ? `内存使用率 ${current}%` : i18n.format("Memory usage is {0}%",[current],lang(data.lang)));
      if (warning !== null && critical !== null) memory += zh
        ? `（提醒阈值 ${warning}%，确认阈值 ${critical}%）`
        : i18n.format(" (warning at {0}%, confirmation at {1}%)",[warning,critical],lang(data.lang));
      if (available !== null) memory += zh ? `；可用内存 ${available} MB` : i18n.format("; available memory is {0} MB",[available],lang(data.lang));
      if (available !== null && minimum !== null) memory += zh
        ? `（确认阈值 <${minimum} MB）` : i18n.format(" (confirmation below {0} MB)",[minimum],lang(data.lang));
      lines.push(memory + (zh ? '。' : '.'));
    }
    if (data.levels?.includes('disk-warning')) {
      const current = Number.isFinite(data.diskPercent) ? Math.round(data.diskPercent) : null;
      const warning = Number.isFinite(data.diskWarningPercent) ? Math.round(data.diskWarningPercent) : null;
      let disk = current === null ? (zh ? '应用数据所在分区可用空间偏低' : i18n.translate('The application data filesystem has low free space',lang(data.lang)))
        : (zh ? `数据分区已使用 ${current}%` : i18n.format("Data partition usage: {0}%",[current],lang(data.lang)));
      if (warning !== null) disk += zh ? `（提醒阈值 ${warning}%）` : i18n.format(" (warning at {0}%)",[warning],lang(data.lang));
      lines.push(disk + (zh ? '。' : '.'));
    }
    const messages = {
      blocked: zh ? '已达到资源强制限制，任务尚未执行，不能继续放行。请先清理资源，再选择“重新检测”。' : i18n.translate('The resource hard limit has been reached. The task has not run and cannot be approved to continue. Free up resources, then select “Recheck”.',lang(data.lang)),
      choice: zh ? '任务尚未开始，继续可能导致任务失败或系统无响应。' : i18n.translate('The task has not started. Continuing may cause task failure or make the system unresponsive.',lang(data.lang)),
      deferred: zh ? '任务尚未执行。请自行清理资源，再选择“重新检测”。' : i18n.translate('The task has not run. Free resources yourself, then select “Recheck”.',lang(data.lang)),
      notice: zh ? '资源使用偏高，当前任务继续执行。' : i18n.translate('Resource usage is high. The current task will continue.',lang(data.lang)),
      expired: zh ? '待执行任务已过期或已被处理。请重新发送原任务；未自动执行。' : i18n.translate('The held task has expired or has already been handled. Send the original task again; it was not started automatically.',lang(data.lang)),
      full: zh ? '待确认任务数量已达到上限，本任务尚未执行。请清理资源后重新发送任务。' : i18n.translate('The pending confirmation limit has been reached. This task has not run. Free resources and send it again.',lang(data.lang)),
      oversized: zh ? '任务或附件超过暂存上限，本任务尚未执行。请先清理资源，再重新发送原任务及附件。' : i18n.translate('The task or attachments exceed the holding limit. This task has not run. Free resources, then resend the original task and attachments.',lang(data.lang)),
      busy: zh ? '该任务已在处理中，请勿重复提交。' : i18n.translate('This task is already being processed. Do not submit it again.',lang(data.lang)),
      replaced: zh ? '此前暂存的未执行任务已由本次新任务替换，旧任务不会执行。' : i18n.translate('This new task has replaced the previously held task. The previous task will not run.',lang(data.lang)),
      resumed: zh ? '已确认，正在执行此前暂存的原任务；无需重复发送。' : i18n.translate('Confirmed. Starting the original held task; do not send it again.',lang(data.lang)),
      handled: zh ? '此前任务已确认执行，请勿重复提交。可查看原任务的执行结果；如需新任务，请发送具体任务内容。' : i18n.translate('The previous task was already accepted for execution. Do not submit it again. Check its result, or send the details of a new task.',lang(data.lang)),
    };
    if (data.kind === 'choice' && data.reason === 'reading-unavailable') messages.choice = zh
      ? '暂时无法确认资源是否恢复，原任务尚未执行。请稍后重新检测，或明确选择了解风险后继续。'
      : i18n.translate('Resource recovery could not be confirmed. The original task has not run. Recheck later, or explicitly accept the risk and continue.',lang(data.lang));
    lines.push(messages[data.kind]);
    if (data.reason === 'replaced') lines.push(messages.replaced);
    if (data.reason === 'replacement-too-large') lines.push(zh
      ? '新消息或附件超过暂存上限，未替换此前任务；下方选择仍对应此前暂存的原任务。'
      : i18n.translate('The new message or attachments exceed the holding limit. The previous task is retained; these choices still apply to that original task.',lang(data.lang)));
    if (data.reason === 'unrecognized-choice') lines.push(zh
      ? '未识别本次选择，原任务仍保留，尚未执行。请重新选择。'
      : i18n.translate('The choice was not recognized. The original task is retained and has not run. Choose again.',lang(data.lang)));
    if (data.reason === 'still-high') lines.push(zh
      ? '重新检测后资源仍未恢复，原任务尚未执行。'
      : i18n.translate('Resources are still low after rechecking. The original task has not run.',lang(data.lang)));
    if (Number.isFinite(data.expiresAt)) {
      const remaining = data.expiresAt - Date.now();
      const minutes = Math.max(1, Math.ceil(remaining / 60000));
      lines.push(remaining > 0
        ? (zh ? `请在 ${minutes} 分钟内选择：` : i18n.format("Choose within {0} minute{1}:",[minutes,minutes === 1 ? '' : 's'],lang(data.lang)))
        : (zh ? '选择已过期，请重新发送原任务。' : i18n.translate('This choice has expired. Resend the original task.',lang(data.lang))));
    }
    if (data.kind === 'blocked') lines.push(zh
      ? `强制限制阈值：运行内存 ${data.memoryHardLimitPercent}%，数据分区 ${data.diskHardLimitPercent}%。`
      : i18n.format("Hard limits: memory {0}%, data partition {1}%.",[data.memoryHardLimitPercent,data.diskHardLimitPercent],lang(data.lang)));
    let text = (data.kind === 'resumed' ? '✅ ' : '⚠️ ') + lines.join('\n\n');
    if (data.token && Number.isFinite(data.expiresAt) && data.expiresAt > Date.now()) text += (data.kind === 'blocked' ? '' : zh
      ? '\n- 继续执行：接受风险，执行原任务。' : i18n.translate('\n- Continue: accept the risk and run the original task.',lang(data.lang))) + (zh
      ? '\n- 先清理：暂不执行，请自行清理资源后再来重试任务。\n- 重新检测：清理后检测，资源恢复才执行。'
      : i18n.translate('\n- Clean up first: do not run the task yet. Free up resources yourself, then retry the task.\n- Recheck: check after cleanup; run only once resources recover.',lang(data.lang)));
    return text;
  }
  function localizeText(text) {
    if (typeof text !== 'string') return text;
    const data = decode(text);
    return data ? describe(data) : text.replace(markerPattern, '');
  }
  function localizeMessage(message, { assistant = false } = {}) {
    // Native final/delta events can omit role until the UI normalizes them.
    // Accept that only at known assistant entry points; never rewrite users.
    if (!message || (String(message.role ?? '').toLowerCase() !== 'assistant' && !(assistant && !message.role))) return message;
    const raw = typeof message.content === 'string' ? message.content : Array.isArray(message.content) ? message.content.filter(block => block?.type === 'text').map(block => block.text).join('\n') : message.text;
    const resource = message.a100ResourceNotice ?? decode(raw) ?? decode(message.text) ?? (Array.isArray(message.content)
      ? decode(message.content.filter(block => block?.type === 'text').map(block => block.text).join('')) : null);
    // A malformed/still-streaming marker must never be visible. Ordinary
    // replies and user input keep their original content and whitespace.
    if (!resource && ![raw, message.text].some(value => typeof value === 'string' && value.includes('[A100_RESOURCE:'))) return message;
    const next = { ...message };
    if (assistant && !next.role) next.role = 'assistant';
    if (resource) next.a100ResourceNotice = resource;
    const visible = resource ? describe(resource) : null;
    if (typeof next.text === 'string') next.text = visible ?? localizeText(next.text);
    if (typeof next.content === 'string') next.content = visible ?? localizeText(next.content);
    if (Array.isArray(next.content)) {
      // A streamed marker may span blocks even while incomplete/invalid.
      // Sanitize their combined text so the following block cannot leak its ID.
      const cleaned = visible ?? localizeText(next.content.filter(block => block?.type === 'text').map(block => block.text).join(''));
      let shown = false;
      next.content = next.content.map(block => {
        if (block?.type !== 'text') return block;
        const text = shown ? '' : cleaned;
        shown = true;
        return { ...block, text };
      });
    }
    return next;
  }
  function visibleStream(text) {
    if (typeof text !== 'string') return text;
    // Keep the underlying delta buffer intact so split markers still decode
    // when complete. Suppress a partial prefix while streaming, too.
    const visible = localizeText(text);
    const prefix = '[A100_RESOURCE:';
    for (let n = prefix.length - 1; n > 0; n--) {
      if (visible.endsWith(prefix.slice(0, n))) return visible.slice(0, -n);
    }
    return visible;
  }
  function receiveLiveMessage(target, event) {
    const message = event?.message;
    if (!message || message.role !== 'assistant') return false;
    const data = message.a100ResourceNotice ?? decode(textOf(message));
    // Intercept only advisory notices. Choice and ordinary message handling
    // retain the pinned UI's existing lifecycle, refresh and selection rules.
    if (data?.kind !== 'notice') return false;
    const projected = localizeMessage(message);
    const id = message.idempotencyKey ?? event.messageId;
    const messages = [...(target.chatMessages ?? [])];
    const index = messages.findIndex(value => id && (value.a100ResourceMessageId === id || value.id === id || value.idempotencyKey === id));
    projected.a100ResourceMessageId = id;
    if (index >= 0) messages[index] = projected; else messages.push(projected);
    target.chatMessages = messages;
    // Never clear or replace the current model stream, run ID or composer.
    target.requestUpdate?.();
    return true;
  }
  globalThis.A100ResourceUI = { decode, describe, localizeText, localizeMessage, visibleStream, receiveLiveMessage };
  let app, observer, queued = false, dialog, reopen, noticeKey, dismissed = new Set(), expiryTimer, expiryKey;
  const seenChoicesKey = 'a100-resource-seen-choices';
  let seenChoices = {};
  try {
    const value = JSON.parse(sessionStorage.getItem(seenChoicesKey) || '{}');
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      seenChoices = Object.fromEntries(Object.entries(value).filter(([, expiry]) => Number.isFinite(expiry) && expiry > Date.now()).slice(-128));
      dismissed = new Set(Object.keys(seenChoices));
    }
  } catch { /* Storage is optional; resource choices remain usable. */ }
  function rememberChoice(key, expiry) {
    seenChoices[key] = expiry;
    seenChoices = Object.fromEntries(Object.entries(seenChoices).filter(([, end]) => end > Date.now()).slice(-128));
    try { sessionStorage.setItem(seenChoicesKey, JSON.stringify(seenChoices)); } catch {}
  }
  function clearExpiry() { clearTimeout(expiryTimer); expiryTimer = undefined; expiryKey = undefined; }
  function close() { dialog?.close(); dialog?.remove(); dialog = null; noticeKey = null; }
  function clearReopen() { reopen?.remove(); reopen = null; }
  function textOf(message) {
    return typeof message.content === 'string' ? message.content : Array.isArray(message.content) ? message.content.filter(block => block.type === 'text').map(block => block.text).join('\n') : message.text ?? '';
  }
  function refresh() {
    queued = false;
    if (!app || app.tab !== 'chat') { close(); clearReopen(); clearExpiry(); return; }
    let choice;
    // Only the latest resource/task reply is actionable; old confirmations
    // remain readable history and can never open a new task automatically.
    for (const message of [...(app.chatMessages ?? [])].reverse()) {
      if (message.role === 'user') break;
      if (message.role !== 'assistant') continue;
      const data = message.a100ResourceNotice ?? decode(textOf(message));
      if (data?.kind === 'notice') continue;
      if (data && ['choice', 'deferred', 'blocked'].includes(data.kind) && /^[a-f0-9]{32}$/.test(data.token ?? '') && Number.isFinite(data.expiresAt)) choice = data;
      break;
    }
    // Changing measurements/reason must not reopen the same task's dialog.
    const choiceKey = choice ? `${app.sessionKey}:${choice.token}:${choice.kind}` : null;
    const key = choice ? `${choiceKey}:${lang(choice.lang)}` : null;
    if (!choice) { close(); clearReopen(); clearExpiry(); return; }
    const expired = choice.expiresAt <= Date.now();
    if (expired) clearExpiry();
    else if (expiryKey !== key) {
      clearExpiry(); expiryKey = key;
      expiryTimer = setTimeout(schedule, Math.min(2147483647, Math.max(1, choice.expiresAt - Date.now())));
    }
    // Expiring an open dialog must disable it, but reading old history must
    // not open a stale dialog that the user never had open in this page.
    if (expired && noticeKey !== key && !dismissed.has(choiceKey)) { close(); clearReopen(); return; }
    if (dismissed.has(choiceKey)) {
      close();
      if (reopen?.dataset.key === key && reopen.isConnected) return;
      clearReopen();
      reopen = document.createElement('button'); reopen.type = 'button'; reopen.className = 'btn'; reopen.dataset.key = key;
      reopen.textContent = lang(choice.lang) === 'zh' ? '查看待执行任务的资源选择' : i18n.translate('Review resource choice for held task',lang(choice.lang));
      reopen.style.cssText = 'position:fixed;right:24px;bottom:24px;z-index:1000;max-width:90vw;';
      reopen.addEventListener('click', () => { dismissed.delete(choiceKey); clearReopen(); schedule(); });
      document.body.append(reopen);
      return;
    }
    clearReopen();
    if (noticeKey === key && dialog?.isConnected) {
      Object.assign(dialog.a100Choice, choice);
      dialog.querySelector('[data-resource-description]').textContent = describe(choice);
      if (expired) {
        dialog.querySelectorAll('[data-resource-action]').forEach(button => { button.disabled = true; });
        dialog.querySelector('[role="alert"]').textContent = lang(choice.lang) === 'zh'
          ? '选择已过期，请重新发送原任务；未自动执行。'
          : i18n.translate('This choice has expired. Resend the original task; it was not started automatically.',lang(choice.lang));
      }
      return;
    }
    close();
    const session = app.sessionKey, zh = lang(choice.lang) === 'zh';
    noticeKey = key;
    rememberChoice(choiceKey, choice.expiresAt);
    dialog = document.createElement('dialog');
    dialog.a100Choice = choice;
    dialog.className = 'a100-resource-dialog';
    dialog.style.cssText = 'max-width:560px;width:calc(100% - 48px);padding:24px;border:1px solid #9b8548;border-radius:12px;background:var(--bg,#fff);color:var(--text,#222);box-shadow:0 16px 64px #0005;';
    const title = document.createElement('h3');
    title.textContent = zh ? '设备资源提醒' : i18n.translate('Device resource warning',lang(choice.lang));
    const content = document.createElement('p'); content.dataset.resourceDescription = ''; content.textContent = describe(choice); content.style.cssText = 'line-height:1.65;white-space:pre-line';
    const actions = document.createElement('div'); actions.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap;margin-top:20px';
    const error = document.createElement('p'); error.setAttribute('role', 'alert');
    for (const [action, label] of [
      ['CONTINUE', zh ? '继续执行' : i18n.translate('Continue',lang(choice.lang))],
      ['DEFER', zh ? '先清理' : i18n.translate('Clean up first',lang(choice.lang))],
      ['RECHECK', zh ? '重新检测' : i18n.translate('Recheck',lang(choice.lang))],
    ]) {
      if (choice.kind === 'blocked' && action === 'CONTINUE') continue;
      const button = document.createElement('button'); button.type = 'button'; button.className = 'btn'; button.textContent = label;
      button.dataset.resourceAction = action;
      button.disabled = expired;
      button.addEventListener('click', async () => {
        if (choice.expiresAt <= Date.now()) {
          error.textContent = zh ? '选择已过期，请重新发送原任务；未自动执行。' : i18n.translate('This choice has expired. Resend the original task; it was not started automatically.',lang(choice.lang)); return;
        }
        if (app.sessionKey !== session || !app.connected || app.chatSending || app.chatRunId) {
          error.textContent = zh ? '请等待当前操作完成或重新检测；尚未启动任务。' : i18n.translate('Wait for the current operation or recheck. The task has not started.',lang(choice.lang)); return;
        }
        actions.querySelectorAll('button').forEach(node => { node.disabled = true; });
        try {
          // Explicit text overrides do not send or clear the user's draft attachments.
          await app.handleSendChat(`A100_RESOURCE ${choice.token} ${action}`, { restoreDraft: true });
          if (app.lastError) throw Error(app.lastError);
          dismissed.add(choiceKey); close();
          if (dismissed.size > 128) dismissed = new Set([choiceKey]);
        } catch {
          error.textContent = zh ? '选择提交未确认，请重试；不会自动重复执行任务。' : i18n.translate('The choice was not confirmed. Retry; the task will not be repeated automatically.',lang(choice.lang));
          actions.querySelectorAll('button').forEach(node => { node.disabled = false; });
        }
      });
      actions.append(button);
    }
    dialog.append(title, content, actions, error);
    if (expired) error.textContent = zh ? '选择已过期，请重新发送原任务；未自动执行。' : i18n.translate('This choice has expired. Resend the original task; it was not started automatically.',lang(choice.lang));
    dialog.addEventListener('cancel', () => { dismissed.add(choiceKey); schedule(); });
    document.body.append(dialog); dialog.showModal();
  }
  function schedule() { if (!queued) { queued = true; requestAnimationFrame(refresh); } }
  function attach() {
    app = document.querySelector('openclaw-app');
    if (!app) return;
    observer?.disconnect();
    observer = new MutationObserver(schedule); observer.observe(app, { childList: true, subtree: true, characterData: true });
    schedule();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', attach, { once: true }); else attach();
})();
