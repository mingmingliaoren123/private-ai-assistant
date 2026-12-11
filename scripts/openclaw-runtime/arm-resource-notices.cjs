'use strict';
const i18n=require('./a100-i18n.cjs');

const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { AsyncLocalStorage } = require('node:async_hooks');

// Resource notices and admission choices are independent of subagent limits.
// No command execution, automatic cleanup, process cancellation, or model calls.
function createResourceNotices({
  policyPath = process.env.A100_RESOURCE_NOTICES_PATH || path.resolve(__dirname, '../../runtime/arm-resource-notices.json'),
  arch = process.arch, now = Date.now, readFile = file => fs.readFileSync(file, 'utf8'),
  statfs = file => fs.statfsSync(file),
  diskPath = process.env.OPENCLAW_STATE_DIR || path.resolve(__dirname, '../../data'),
  setTimer = setInterval, clearTimer = clearInterval, token = () => randomBytes(16).toString('hex'),
  log = message => console.warn('[A100 resource notices] ' + message), taskManager,
} = {}) {
  let policy, loaded = false, cached, timer, adapters = {};
  const pending = new Map(), recent = new Map(), active = new Map(), notices = new Map(), inFlight = new Set(), retries = new Map();
  const noticeStates = new Map();
  const attempts = new Set(), processes = new Map();
  const contexts = new AsyncLocalStorage();
  const channels = new Set(['openclaw-weixin', 'wecom', 'feishu', 'whatsapp', 'telegram']);
  const marker = '[A100_RESOURCE:';
  function readPolicy() {
    if (!loaded) {
      loaded = true;
      try {
        const value = { notificationRetrySeconds: 60, notificationMaxAttempts: 3, notificationTimeoutSeconds: 2,
          memoryHardLimitPercent: 95, diskHardLimitPercent: 95,
          noticeIntervalsSeconds: [1800, 3600, 10800, 43200, 86400], recoveryStableSeconds: 180, ...JSON.parse(readFile(policyPath)) };
        const numbers = ['memoryWarningPercent', 'memoryCriticalPercent', 'minimumAvailableBytes', 'diskWarningPercent', 'memoryHardLimitPercent', 'diskHardLimitPercent', 'sampleIntervalSeconds', 'repeatNoticeSeconds', 'choiceTimeoutSeconds', 'maximumPendingChoices', 'maximumPendingBytes', 'maximumTaskBytes', 'notificationRetrySeconds', 'notificationMaxAttempts', 'notificationTimeoutSeconds'];
        if (value.formatVersion === 1 && value.enabled === true && value.architectures?.includes(arch)
          && numbers.every(k => Number.isFinite(value[k]) && value[k] > 0)
          && value.memoryWarningPercent < value.memoryCriticalPercent && value.memoryCriticalPercent <= 100 && value.diskWarningPercent <= 100
          && value.memoryHardLimitPercent <= 100 && value.diskHardLimitPercent <= 100
          && Number.isSafeInteger(value.maximumPendingChoices) && Number.isSafeInteger(value.notificationMaxAttempts)
          && Number.isFinite(value.recoveryStableSeconds) && value.recoveryStableSeconds > 0
          && Array.isArray(value.noticeIntervalsSeconds) && value.noticeIntervalsSeconds.length > 0
          && value.noticeIntervalsSeconds.every((seconds, index, all) => Number.isFinite(seconds) && seconds > 0 && (!index || seconds >= all[index - 1]))) policy = value;
      } catch { /* An unavailable optional policy must not break normal work. */ }
    }
    return policy;
  }
  function configure(value) { adapters = { ...adapters, ...value }; }
  function diagnostic(kind) {
    const key = 'diagnostic:' + kind, time = now();
    if (time - (notices.get(key) ?? -Infinity) >= (readPolicy()?.repeatNoticeSeconds ?? 600) * 1000) {
      notices.set(key, time);
      try { log(kind + ' sampling failed; reading is unknown, not zero'); } catch {}
    }
  }
  function snapshot(force = false) {
    const p = readPolicy();
    if (!p) return {};
    if (!force && cached && now() - cached.at < p.sampleIntervalSeconds * 1000) return cached;
    let memory = null, disk = null;
    try {
      const raw = readFile('/proc/meminfo');
      const total = Number(/^MemTotal:\s+(\d+)\s+kB/m.exec(raw)?.[1]) * 1024;
      const available = Number(/^MemAvailable:\s+(\d+)\s+kB/m.exec(raw)?.[1]) * 1024;
      if (!(total > 0 && available >= 0 && available <= total)) throw Error('invalid memory counters');
      memory = { percent: (total - available) / total * 100, availableBytes: available, availableMB: Math.floor(available / 1048576) };
    } catch { diagnostic('memory'); }
    try {
      const s = statfs(diskPath), blocks = Number(s.blocks), free = Number(s.bfree), available = Math.max(0, Number(s.bavail));
      const used = blocks - free, denominator = used + available;
      if (!(blocks > 0 && free >= 0 && used >= 0 && Number.isFinite(available) && denominator > 0)) throw Error('invalid disk counters');
      // Match df's percentage, including reserved blocks and upward rounding.
      disk = { percent: Math.ceil(used / denominator * 100), path: diskPath };
    } catch { diagnostic('disk'); }
    cached = { at: now(), memory, disk };
    observeRecovery(cached);
    return cached;
  }
  function levels(sample) {
    const p = readPolicy();
    if (!p) return [];
    const result = [];
    if (sample.memory) {
      if (sample.memory.percent >= p.memoryCriticalPercent || sample.memory.availableBytes < p.minimumAvailableBytes) result.push('memory-critical');
      else if (sample.memory.percent >= p.memoryWarningPercent) result.push('memory-warning');
    }
    if (sample.disk?.percent >= p.diskWarningPercent) result.push('disk-warning');
    return result;
  }
  function hardLimited(sample) {
    const p = readPolicy();
    return Boolean(p && (sample.memory?.percent >= p.memoryHardLimitPercent || sample.disk?.percent >= p.diskHardLimitPercent));
  }
  const choiceKind = entry => entry?.hardBlocked ? 'blocked' : entry?.deferred ? 'deferred' : 'choice';
  const resourceGroup = level => level.startsWith('memory-') ? 'memory' : 'disk';
  const severity = level => level === 'memory-critical' ? 2 : 1;
  function observeRecovery(sample) {
    const p = readPolicy(), found = levels(sample), time = sample.at;
    for (const [key, state] of noticeStates) {
      const available = sample[state.group] != null;
      const normal = available && !found.some(level => resourceGroup(level) === state.group);
      // A gap in sampling or an unknown reading cannot prove stable recovery.
      if (!normal || state.observedAt == null || time - state.observedAt > p.sampleIntervalSeconds * 2000) state.normalSince = null;
      if (normal) {
        state.normalSince ??= time;
        if (time - state.normalSince >= p.recoveryStableSeconds * 1000) { noticeStates.delete(key); continue; }
      }
      state.observedAt = time;
    }
  }
  function recordNotice(key, fresh, time) {
    const p = readPolicy();
    for (const level of fresh) {
      const group = resourceGroup(level), id = key + ':' + group, previous = noticeStates.get(id);
      const stage = previous ? Math.min(previous.stage + (severity(level) > previous.severity ? 0 : 1), p.noticeIntervalsSeconds.length - 1) : 0;
      noticeStates.delete(id);
      noticeStates.set(id, { group, stage, severity: Math.max(severity(level), previous?.severity ?? 0),
        nextAt: time + p.noticeIntervalsSeconds[stage] * 1000, observedAt: time, normalSince: null });
    }
    // Records contain only timing/severity, never message contents or credentials.
    while (noticeStates.size > Math.max(256, p.maximumPendingChoices * 4)) noticeStates.delete(noticeStates.keys().next().value);
  }
  const incomingText = ctx => String(ctx?.BodyForCommands ?? ctx?.CommandBody ?? ctx?.RawBody ?? ctx?.BodyForAgent ?? ctx?.Body ?? '').trim();
  // WeChat embeds quoted text in Body. Only its actual new text may authorize
  // work; never search quoted warnings (which contain every choice action).
  const choiceText = ctx => ctx?.Provider === 'openclaw-weixin' && typeof ctx.A100ResourceReplyText === 'string'
    ? ctx.A100ResourceReplyText.trim() : incomingText(ctx);
  function shortAction(text) {
    // Accept a copied visible option exactly; do not interpret arbitrary
    // sentences containing an action word as consent.
    const french=i18n.resourceAction(text);if(french)return french;
    const displayed = text.replace(/^\s*[-•]\s*/, '').trim().toLowerCase();
    const options = {
      '继续执行：接受风险，执行原任务。': 'CONTINUE',
      '先清理：暂不执行，请自行清理资源后再来重试任务。': 'DEFER',
      '先清理：暂不执行，请自行清理资源。': 'DEFER',
      '重新检测：清理后检测，资源恢复才执行。': 'RECHECK',
      'continue: accept the risk and run the original task.': 'CONTINUE',
      'clean up first: do not run the task yet. free up resources yourself, then retry the task.': 'DEFER',
      'clean up first: hold the task and free resources yourself.': 'DEFER',
      'recheck: check after cleanup; run only once resources recover.': 'RECHECK',
    };
    if (Object.hasOwn(options, displayed)) return options[displayed];
    const normalized = text.toLowerCase().replace(/[，,；;]/g, ' ').replace(/[。.!！]+$/g, '').replace(/\s+/g, ' ').trim();
    // The displayed option includes a parenthetical explanation. Accept the
    // full copied line as well as its short label, without interpreting an
    // arbitrary sentence as consent.
    const short = normalized.replace(/\s*[（(][^）)]*[）)]\s*$/u, '').trim();
    if (['继续', '继续执行', '了解风险 继续执行', 'continue', 'continue execution', 'continue accepting the risk'].includes(short)) return 'CONTINUE';
    if (['先清理', '暂不执行', '暂不执行 先清理', 'clean up first', 'not now', 'not now clean up first'].includes(short)) return 'DEFER';
    if (['重新检测', '重新检测并执行', 'recheck', 'recheck and run'].includes(short)) return 'RECHECK';
  }
  function remember(key, lang, kind) {
    recent.delete(key);
    recent.set(key, { lang, kind, at: now() });
    while (recent.size > readPolicy().maximumPendingChoices) recent.delete(recent.keys().next().value);
  }
  function identity(ctx) {
    // Sender and account remain part of the key even when a group shares a session.
    const session = ctx?.SessionKey;
    return session ? JSON.stringify([session, ctx.Provider ?? ctx.Surface ?? '', ctx.AccountId ?? '', ctx.SenderId ?? ctx.From ?? '', ctx.MessageThreadId ?? ctx.ThreadId ?? '']) : undefined;
  }
  function excluded(ctx, opts) {
    return opts?.isHeartbeat === true || /:(?:cron|subagent):/.test(ctx?.SessionKey ?? '')
      || ['heartbeat', 'system', 'room_event'].includes(ctx?.InboundEventKind) || Boolean(ctx?.InputProvenance);
  }
  function language(ctx) { return i18n.detect(incomingText(ctx),ctx?.A100TaskLanguage); }
  function isManagementCommand(text) {
    // Only commands known to finish without creating model/tool work bypass
    // admission. Unknown/plugin commands, skills, bash and reset-with-task do not.
    if (/^\/(?:new|reset|stop|abort)$/i.test(text)) return true;
    if (/^\/(?:help|commands|status|whoami|id|context|tools|usage|model|models|think|thinking|verbose|reasoning|elevated|activation|send|queue|approvals)$/i.test(text)) return true;
    if (/^\/(?:context\s+(?:list|detail|json)|tools\s+(?:compact|verbose)|model\s+(?:list|status)|approve\s+\S+\s+(?:allow-once|allow-always|deny))$/i.test(text)) return true;
    return /^\/subagents(?:\s+list|\s+(?:info|log|kill)\s+\S+)?$/i.test(text);
  }
  function encode(data) { return marker + Buffer.from(JSON.stringify(data)).toString('base64url') + ']'; }
  // This is internal Control UI metadata, never part of channel-facing text.
  // Apply only to resource replies generated here, not user/model messages.
  function channelReply(reply) {
    return { ...reply, text: reply.text.replace(/\s*\[A100_RESOURCE:[A-Za-z0-9_-]+\]/g, '').trim() };
  }
  function resourceDetails(sample, p, lang) {
    const zh=lang==='zh';
    const found = levels(sample);
    const parts = [];
    const memory = sample?.memory;
    if (found.some(level => level.startsWith('memory-')) && memory && Number.isFinite(memory.percent)) {
      const current = Math.round(memory.percent);
      const warning = Math.round(p.memoryWarningPercent);
      const critical = Math.round(p.memoryCriticalPercent);
      const available = Number.isFinite(memory.availableMB) ? Math.max(0, Math.floor(memory.availableMB)) : null;
      const minimum = Math.max(0, Math.floor(p.minimumAvailableBytes / 1048576));
      parts.push(zh
        ? `内存使用率 ${current}%（提醒阈值 ${warning}%，确认阈值 ${critical}%）${available === null ? '。' : `；可用内存 ${available} MB（确认阈值 <${minimum} MB）。`}`
        : i18n.format("Memory usage is {0}% (warning at {1}%, confirmation at {2}%){3}",[current,warning,critical,available === null ? '.' : i18n.format('; available memory is {0} MB (confirmation below {1} MB).',[available,minimum],lang)],lang));
    }
    if (found.includes('disk-warning') && sample?.disk && Number.isFinite(sample.disk.percent)) {
      const current = Math.round(sample.disk.percent);
      const warning = Math.round(p.diskWarningPercent);
      parts.push(zh
        ? `数据分区已使用 ${current}%（提醒阈值 ${warning}%）。`
        : i18n.format("Data partition usage: {0}% (warning at {1}%).",[current,warning],lang));
    }
    return parts;
  }
  function payload(kind, sample, lang, id, reason) {
    const p = readPolicy(), found = levels(sample), zh = lang === 'zh';
    if (['choice', 'deferred'].includes(kind) && (hardLimited(sample) || pending.get(id)?.hardBlocked)) kind = 'blocked';
    const parts = resourceDetails(sample, p, lang);
    if (!parts.length) {
      if (found.some(x => x.startsWith('memory-'))) parts.push(zh ? '设备内存资源偏高。' : i18n.translate('Device memory resources are high.',lang));
      if (found.includes('disk-warning')) parts.push(zh ? '应用数据所在分区可用空间偏低。' : i18n.translate('The application data filesystem has low free space.',lang));
    }
    const tail = {
      blocked: zh ? '已达到资源强制限制，任务尚未执行，不能继续放行。请先清理资源，再选择“重新检测”。' : i18n.translate('The resource hard limit has been reached. The task has not run and cannot be approved to continue. Free up resources, then select “Recheck”.',lang),
      choice: reason === 'reading-unavailable'
        ? (zh ? '暂时无法确认资源是否恢复，原任务尚未执行。请稍后重新检测，或明确选择了解风险后继续。' : i18n.translate('Resource recovery could not be confirmed. The original task has not run. Recheck later, or explicitly accept the risk and continue.',lang))
        : (zh ? '任务尚未开始，继续可能导致任务失败或系统无响应。' : i18n.translate('The task has not started. Continuing may cause task failure or make the system unresponsive.',lang)),
      deferred: zh ? '任务尚未执行。请自行清理资源，再选择“重新检测”。' : i18n.translate('The task has not run. Free resources yourself, then select “Recheck”.',lang),
      notice: zh ? '资源使用偏高，当前任务继续执行。' : i18n.translate('Resource usage is high. The current task will continue.',lang),
      expired: zh ? '待执行任务已过期或已被处理，请重新发送原任务；未自动执行。' : i18n.translate('The held task has expired or has already been handled. Send the original task again; it was not started automatically.',lang),
      full: zh ? '待确认任务数量已达到上限，本任务尚未执行。请清理资源后重新发送任务。' : i18n.translate('The pending confirmation limit has been reached. This task has not run. Free resources and send it again.',lang),
      oversized: zh ? '任务或附件超过资源告警暂存上限，本任务尚未执行。请先清理资源，再重新发送原任务及附件。' : i18n.translate('The task or attachments exceed the resource-warning holding limit. This task has not run. Free resources, then resend the original task and attachments.',lang),
      busy: zh ? '该任务已在处理中，请勿重复提交。' : i18n.translate('This task is already being processed. Do not submit it again.',lang),
      resumed: zh ? '已确认，正在执行此前暂存的原任务；无需重复发送。' : i18n.translate('Confirmed. Starting the original held task; do not send it again.',lang),
      handled: zh ? '此前任务已确认执行，请勿重复提交。可查看原任务的执行结果；如需新任务，请发送具体任务内容。' : i18n.translate('The previous task was already accepted for execution. Do not submit it again. Check its result, or send the details of a new task.',lang),
    }[kind] ?? '';
    const expiresAt = id ? pending.get(id)?.created + p.choiceTimeoutSeconds * 1000 : undefined;
    let text = (kind === 'resumed' ? '✅ ' : '⚠️ ') + [...parts, tail].filter(Boolean).join('\n\n');
    if (reason === 'replaced') text += zh ? ' 此前暂存的未执行任务已由本次新任务替换，旧任务不会执行。' : i18n.translate(' This new task has replaced the previously held task. The previous task will not run.',lang);
    if (reason === 'replacement-too-large') text += zh ? ' 新消息或附件超过暂存上限，未替换此前任务；下方选择仍对应此前暂存的原任务。' : i18n.translate(' The new message or attachments exceed the holding limit. The previous task is retained; these choices still apply to that original task.',lang);
    if (reason === 'unrecognized-choice') text += zh ? ' 未识别本次选择，原任务仍保留，尚未执行。请只回复下列一种选项。' : i18n.translate('The choice was not recognized. The original task is retained and has not run. Reply with just one of the options below.',lang);
    if (reason === 'still-high') text += zh ? ' 重新检测后资源仍未恢复，原任务尚未执行。' : i18n.translate('Resources are still low after rechecking. The original task has not run.',lang);
    if (kind === 'replaced') text += zh ? '此前暂存的未执行任务已由本次新任务替换，旧任务不会执行。' : i18n.translate('This new task has replaced the previously held task. The previous task will not run.',lang);
    if (Number.isFinite(expiresAt)) {
      const minutes = Math.max(1, Math.ceil((expiresAt - now()) / 60000));
      text += zh ? `\n\n请在 ${minutes} 分钟内选择：` : i18n.format("\n\nChoose within {0} minute{1}:",[minutes,minutes === 1 ? '' : 's'],lang);
    }
    if (kind === 'blocked') text += zh
      ? `\n\n强制限制阈值：运行内存 ${p.memoryHardLimitPercent}%，数据分区 ${p.diskHardLimitPercent}%。`
      : i18n.format("\n\nHard limits: memory {0}%, data partition {1}%.",[p.memoryHardLimitPercent,p.diskHardLimitPercent],lang);
    if (id) text += (kind === 'blocked' ? '' : zh ? '\n- 继续执行：接受风险，执行原任务。' : i18n.translate('\n- Continue: accept the risk and run the original task.',lang)) + (zh ? '\n- 先清理：暂不执行，请自行清理资源后再来重试任务。\n- 重新检测：清理后检测，资源恢复才执行。' : i18n.translate('\n- Clean up first: do not run the task yet. Free up resources yourself, then retry the task.\n- Recheck: check after cleanup; run only once resources recover.',lang));
    text += '\n' + encode({ kind, levels: found, memoryPercent: sample.memory ? Math.round(sample.memory.percent) : null, availableMB: sample.memory?.availableMB ?? null, diskPercent: sample.disk?.percent ?? null,
      memoryWarningPercent: p?.memoryWarningPercent ?? null, memoryCriticalPercent: p?.memoryCriticalPercent ?? null,
      minimumAvailableMB: p ? Math.floor(p.minimumAvailableBytes / 1048576) : null, diskWarningPercent: p?.diskWarningPercent ?? null,
      memoryHardLimitPercent: p?.memoryHardLimitPercent ?? null, diskHardLimitPercent: p?.diskHardLimitPercent ?? null,
      token: id ?? null, lang, reason, expiresAt });
    return { text };
  }
  function prune() {
    const p = readPolicy();
    if (!p) return;
    for (const [key, entry] of recent) if (now() - entry.at >= p.choiceTimeoutSeconds * 1000) recent.delete(key);
    for (const [id, entry] of pending) if (now() - entry.created >= p.choiceTimeoutSeconds * 1000) { pending.delete(id); remember(entry.key, entry.lang, 'expired'); }
    for (const [key, at] of notices) if (now() - at > p.repeatNoticeSeconds * 2000) notices.delete(key);
    for (const [key, entry] of retries) if (!inFlight.has(key) && now() > entry.expiresAt) retries.delete(key);
    const retention = p.noticeIntervalsSeconds.at(-1) * 2000;
    for (const [key, state] of noticeStates) if (now() - state.observedAt > retention) noticeStates.delete(key);
  }
  async function bounded(work) {
    let timeout;
    try {
      return await Promise.race([Promise.resolve().then(work), new Promise(resolve => { timeout = setTimeout(() => resolve(false), 2000); timeout.unref?.(); })]);
    } catch { return false; }
    finally { clearTimeout(timeout); }
  }
  async function publish(context, reply, idempotencyKey, outstanding = []) {
    // Background commands may outlive their originating model attempt. Reuse
    // a current native owner when available, never a disposed session writer.
    const candidates = [...attempts].filter(value => value.ctx.SessionKey === context.ctx.SessionKey);
    if (context.background) {
      const owner = candidates.find(value => value.sessionWriter?.write && !value.sessionWriter.closed);
      if (owner) context = { ...context, sessionWriter: owner.sessionWriter };
    }
    const { ctx, opts, sessionWriter } = context;
    async function attempt(work, countsAsDelivery = true) {
      const controller = new AbortController();
      let timeout;
      const operation = Promise.resolve().then(() => work(controller.signal)).then(result => result !== false && result?.ok !== false, () => false);
      outstanding.push(operation.then(ok => ({delivered: countsAsDelivery && ok})));
      try {
        return await Promise.race([operation, new Promise(resolve => {
          timeout = setTimeout(() => { controller.abort(); resolve(false); }, readPolicy().notificationTimeoutSeconds * 1000);
          timeout.unref?.();
        })]);
      } finally { clearTimeout(timeout); }
    }
    const channel = ctx.OriginatingChannel ?? ctx.Provider ?? ctx.Surface;
    const to = ctx.OriginatingTo ?? ctx.From;
    const write = operation => sessionWriter ? sessionWriter.write(operation) : operation();
    // An initializing attempt may own the transcript before binding its
    // writer. Deliver the warning without a competing file write in that gap.
    const displayOnly = context.background && !sessionWriter && candidates.length > 0;
    const mirror = () => !displayOnly && adapters.mirror
      ? attempt(() => write(() => adapters.mirror({ sessionKey: ctx.SessionKey,
        ...sessionWriter?.target, text: reply.text, idempotencyKey })), false) : false;
    if (channels.has(channel) && to && adapters.notify) {
      const delivered = await attempt(abortSignal => adapters.notify({ cfg: opts?.config, channel, to, accountId: ctx.AccountId, threadId: ctx.MessageThreadId,
        requesterSessionKey: ctx.SessionKey, content: channelReply(reply).text, idempotencyKey, abortSignal,
        gateway: { timeoutMs: readPolicy().notificationTimeoutSeconds * 1000 },
        // Running tasks mirror separately through their native session owner.
        ...sessionWriter || displayOnly ? {} : { mirror: { sessionKey: ctx.SessionKey, idempotencyKey } } }));
      if (delivered && !sessionWriter) return true;
      await mirror();
      // History persistence cannot acknowledge delivery to the channel.
      return delivered;
    }
    // History and visible delivery are independent: a failing transcript must
    // not prevent a warning from reaching the active browser.
    await mirror();
    const shown = context.background
      ? adapters.emit ? await attempt(() => adapters.emit({ sessionKey: ctx.SessionKey, agentId: ctx.AgentId, text: reply.text, idempotencyKey })) : false
      : opts?.onBlockReply ? await attempt(() => write(() => opts.onBlockReply(reply))) : false;
    return shown;
  }
  async function notify(context, sample) {
    const { ctx, lang } = context;
    const key = identity(ctx), p = readPolicy();
    if (!key || !p || context.background && [...active.values()].some(value => !value.background && identity(value.ctx) === key)) return;
    const found = levels(sample), time = now();
    const fresh = found.filter(level => {
      if (context.acceptedLevels?.includes(level)) return false;
      const state = noticeStates.get(key + ':' + resourceGroup(level));
      return !state || severity(level) > state.severity || time >= state.nextAt;
    });
    if (!fresh.length || inFlight.has(key)) return;
    const signature = fresh.join(',');
    let retry = retries.get(key);
    if (!retry || retry.signature !== signature || time >= retry.expiresAt) {
      retry = { signature, attempts: 0, at: time, nextAt: time,
        expiresAt: time + p.noticeIntervalsSeconds[0] * 1000, idempotencyKey: 'a100-resource:' + token() };
      retries.set(key, retry);
    }
    if (retry.attempts >= p.notificationMaxAttempts || time < retry.nextAt) return;
    retry.attempts++;
    retry.nextAt = time + p.notificationRetrySeconds * 1000;
    inFlight.add(key);
    const reply = payload('notice', sample, lang);
    const outstanding = [];
    const acknowledge = () => {
      if (retry.recorded) return;
      retry.recorded = true;
      recordNotice(key, fresh, now());
      if (retries.get(key) === retry) retries.delete(key);
    };
    try {
      if (await publish(context, reply, retry.idempotencyKey, outstanding)) {
        acknowledge();
      } else {
        try { log('resource notification was not confirmed; limited retry scheduled; business task continues'); } catch {}
      }
    } finally {
      // A plugin ignoring cancellation retains its single flight until it
      // actually settles. Timeouts cannot stack background send operations.
      void Promise.allSettled(outstanding).then(results => {
        // A transport can acknowledge a successful send after our UI timeout.
        // Keep that acknowledgement so the next poll cannot send it again.
        if (results.some(result => result.status === 'fulfilled' && result.value?.delivered === true)) {
          acknowledge();
        }
        inFlight.delete(key);
      });
    }
  }
  function poll() {
    const sample = snapshot();
    prune();
    // Multiple turns share one sample. A slow/failed notification cannot stack.
    for (const context of active.values()) void notify(context, sample);
  }
  function start(context) {
    const id = Symbol(), p = readPolicy();
    active.set(id, context);
    if (!timer) { timer = setTimer(poll, p.sampleIntervalSeconds * 1000); timer.unref?.(); }
    void notify(context, snapshot());
    return () => {
      active.delete(id);
      if (!active.size && timer) { clearTimer(timer); timer = undefined; }
    };
  }
  let taskEvents = taskManager;
  try { taskEvents ??= require('./channel-task-manager.cjs'); } catch { /* Standalone resource tests/old development layouts. */ }
  function pendingChoice(ctx) {
    const key = identity(ctx), value = choiceText(ctx);
    return Boolean(key && ([...pending.values()].some(entry => entry.key === key) && shortAction(value)
      || /^A100_RESOURCE [a-f0-9]{32} (CONTINUE|DEFER|RECHECK)$/i.test(value)));
  }
  function clearChoice(ctx, choiceToken) { const key=identity(ctx); if(!key)return; for(const [id,entry] of pending)if(entry.key===key && (!choiceToken || id===choiceToken))pending.delete(id); if(!choiceToken)recent.delete(key); }
  taskEvents?.configure({isResourceChoice:pendingChoice,clearResource:clearChoice});
  async function runReply({ ctx, opts, prepareHeldTurn }, run) {
    const p = readPolicy(), key = identity(ctx), text = incomingText(ctx), replyText = choiceText(ctx), lang = language(ctx);
    if (!p || !key) return run(ctx, opts);
    if (excluded(ctx, opts)) return contexts.run({ excluded: true }, () => run(ctx, opts));
    const heldReply = async (...args) => {
      const entry = pending.get(args[3]);
      if (entry && hardLimited(args[1])) entry.hardBlocked = true;
      // Use the native session initializer/recorder before an early reply, so
      // a new chat and its original user message survive history reloads.
      const prepared = await prepareHeldTurn?.();
      const reply = payload(...args);
      // Optional task tracking does not change resource admission decisions.
      taskEvents?.resourceEvent(ctx, args[0] === 'blocked' ? 'choice' : args[0], args[3], p.choiceTimeoutSeconds * 1000,
        {hardBlocked:entry?.hardBlocked===true||hardLimited(args[1])});
      const channel = ctx.OriginatingChannel ?? ctx.Provider ?? ctx.Surface;
      if (channels.has(channel)) await bounded(() => adapters.mirror?.({
        sessionKey: prepared?.sessionKey ?? ctx.SessionKey, agentId: prepared?.agentId,
        storePath: prepared?.storePath, expectedSessionId: prepared?.sessionId,
        text: reply.text, idempotencyKey: 'a100-resource-choice:' + token(),
      }));
      // Preserve metadata in native history for web choices/localization, but
      // return only readable text to the channel's native outbound pipeline.
      return channels.has(channel) ? channelReply(reply) : reply;
    };
    prune();
    if (/^\/(?:new|reset|stop|abort)$/i.test(text)) {
      for (const [id, entry] of pending) if (entry.key === key) pending.delete(id);
      recent.delete(key);
      return run(ctx, opts);
    }
    // Native slash commands (status, help, approvals, etc.) remain usable.
    if (isManagementCommand(text)) return run(ctx, opts);
    const previous = [...pending].find(([, entry]) => entry.key === key);
    const match = /^A100_RESOURCE ([a-f0-9]{32}) (CONTINUE|DEFER|RECHECK)$/i.exec(replyText);
    const short = shortAction(replyText);
    // Admission must reflect current resources. Only background monitoring may
    // reuse the shared sample; a stale low reading must not admit a new task.
    let effective = ctx, effectiveOpts = opts, sample = snapshot(true), acceptedLevels;
    if (match || (short && previous)) {
      const id = match ? match[1].toLowerCase() : previous[0], action = match ? match[2].toUpperCase() : short, entry = pending.get(id);
      if (!entry || entry.key !== key) return heldReply('expired', {}, lang);
      if (entry.running) return heldReply('busy', {}, entry.lang);
      sample = snapshot(true);
      if (hardLimited(sample)) entry.hardBlocked = true;
      if (entry.hardBlocked) {
        if (action === 'DEFER') entry.deferred = true;
        // An old CONTINUE button, typed consent or a stale low sample must not
        // bypass the hard limit. Only a successful explicit recheck unlocks it.
        if (action !== 'RECHECK' || !sample.memory || !sample.disk || hardLimited(sample)) {
          return heldReply('blocked', sample, entry.lang, id);
        }
        entry.hardBlocked = false;
      }
      if (action === 'DEFER') { entry.deferred = true; return heldReply('deferred', sample, entry.lang, id); }
      if (action === 'RECHECK' && (!sample.memory || !sample.disk)) return heldReply('choice', sample, entry.lang, id, 'reading-unavailable');
      if (action === 'RECHECK' && levels(sample).some(x => x !== 'memory-warning')) return heldReply('choice', sample, entry.lang, id, 'still-high');
      // Claim synchronously before any asynchronous operation, preventing double execution.
      entry.running = true;
      pending.delete(id);
      remember(key, entry.lang, 'handled');
      taskEvents?.resourceEvent(ctx, 'resumed', id);
      acceptedLevels = levels(sample);
      if (acceptedLevels.includes('memory-critical')) acceptedLevels.push('memory-warning');
      // Retain the currently authenticated sender, route, and message ID. Only
      // restore the original task content/attachments; never execute the choice command.
      effective = { ...ctx, ...entry.content };
      effectiveOpts = { ...opts, ...entry.attachments };
      // Best-effort acknowledgement is independent of business execution.
      // Never retry the task if notification delivery fails.
      void publish({ ctx, opts }, payload('resumed', {}, entry.lang), 'a100-resource-resumed:' + id).catch(() => {});
    } else {
      if (short && recent.has(key)) {
        const last = recent.get(key);
        return heldReply(last.kind, {}, last.lang);
      }
      // Malformed/pasted choices must not replace the original task. Quoted
      // commands are deliberately not interpreted as consent.
      const looksLikeChoice = /^A100_RESOURCE\b/i.test(replyText)
        || (/^\[引用:/.test(replyText) && Boolean(shortAction(replyText.split('\n').at(-1))))
        || (/^(?:继续执行|了解风险|暂不执行|先清理|重新检测|continue(?:\s|$)|clean up first|recheck(?:\s|$))/i.test(replyText) && replyText.length < 120);
      if (looksLikeChoice && previous) return heldReply(choiceKind(previous[1]), sample, previous[1].lang, previous[0], 'unrecognized-choice');
      if (/^A100_RESOURCE\b/i.test(replyText) || (short && !['continue', '继续', 'not now'].includes(replyText.toLowerCase()))) return heldReply('expired', {}, lang);
      const replacePrevious = () => { if (previous) pending.delete(previous[0]); };
      if (!hardLimited(sample) && !levels(sample).some(x => x !== 'memory-warning')) {
        replacePrevious();
        recent.delete(key);
        if (previous) void publish({ ctx, opts }, payload('replaced', {}, lang), 'a100-resource-replaced:' + token()).catch(() => {});
        return contexts.run({ ctx, opts, lang }, () => run(ctx, opts));
      }
      if (pending.size - (previous ? 1 : 0) >= p.maximumPendingChoices) return heldReply('full', sample, lang);
      const oversized = () => previous
        ? heldReply(choiceKind(previous[1]), sample, previous[1].lang, previous[0], 'replacement-too-large')
        : heldReply('oversized', sample, lang);
      const content = {};
      for (const field of ['Body', 'BodyForAgent', 'BodyForCommands', 'CommandBody', 'RawBody', 'A100ResourceReplyText', 'MediaPath', 'MediaPaths', 'MediaType', 'MediaTypes', 'MediaUrl', 'MediaUrls', 'Transcript']) {
        if (ctx[field] !== undefined) content[field] = ctx[field];
      }
      const attachments = {};
      for (const field of ['images', 'imageOrder']) if (opts?.[field] !== undefined) attachments[field] = opts[field];
      let bytes;
      try { bytes = Buffer.byteLength(JSON.stringify({ content, attachments })); } catch { return oversized(); }
      const heldBytes = [...pending.values()].reduce((sum, entry) => sum + entry.bytes, 0) - (previous?.[1].bytes ?? 0);
      if (bytes > p.maximumTaskBytes || bytes + heldBytes > p.maximumPendingBytes) return oversized();
      // Keep references to native attachment descriptors; never copy binary data or full cfg.
      const id = token();
      replacePrevious();
      recent.delete(key);
      pending.set(id, { key, created: now(), content, attachments, bytes, lang, hardBlocked: hardLimited(sample) });
      return heldReply('choice', sample, lang, id, previous ? 'replaced' : undefined);
    }
    const context = { ctx: effective, opts: effectiveOpts, lang: language(effective), acceptedLevels };
    return contexts.run(context, () => run(effective, effectiveOpts));
  }
  async function monitorRun(params, run) {
    if (!readPolicy() || contexts.getStore()?.excluded || /:(?:cron|subagent):/.test(params.sessionKey ?? '')
      || params.isHeartbeat === true || params.bootstrapContextRunKind === 'heartbeat' || params.inputProvenance
      || ['heartbeat', 'system', 'room_event'].includes(params.currentInboundEventKind)) return run();
    const inherited = contexts.getStore();
    const context = { ...(inherited ?? {
      ctx: { SessionKey: params.sessionKey, Provider: params.messageChannel ?? params.messageProvider, AccountId: params.agentAccountId,
        SenderId: params.senderId ?? params.messageTo, From: params.messageTo, MessageThreadId: params.messageThreadId, Body: params.prompt },
      opts: { onBlockReply: params.onBlockReply, config: params.config },
      lang: i18n.detect(params.prompt,params.A100TaskLanguage),
    }), sessionWriter: { closed: false, pending: new Set(),
      target: { expectedSessionId: params.sessionId, agentId: params.agentId },
    } };
    context.opts = { ...context.opts, config: context.opts?.config ?? params.config };
    if (!identity(context.ctx)) return run();
    return contexts.run(context, async () => {
      attempts.add(context);
      try { return await run(); }
      finally { try { await context.sessionWriter.stop?.(); } finally { attempts.delete(context); } }
    });
  }
  function bindSessionWriter(withOwnedWrites) {
    const context = contexts.getStore(), writer = context?.sessionWriter;
    if (!writer || writer.closed || writer.stop) return;
    const writeScope = new AsyncLocalStorage();
    const guardWrite = operation => {
      if (writer.closed && !writeScope.getStore()?.active) return Promise.resolve(false);
      const scope = { active: true };
      const pending = Promise.resolve().then(() => writeScope.run(scope, operation));
      writer.pending.add(pending);
      const settled = () => { scope.active = false; writer.pending.delete(pending); };
      void pending.then(settled, settled);
      return pending;
    };
    writer.write = operation => writer.closed ? Promise.resolve(false) : withOwnedWrites(operation, guardWrite);
    let stopped;
    writer.stop = () => {
      if (stopped) return stopped;
      writer.closed = true;
      stopMonitoring();
      // Drain only writes already started, before the native owner is disposed.
      // A late network send cannot start another write after this point.
      stopped = Promise.allSettled([...writer.pending]).then(() => undefined);
      return stopped;
    };
    const stopMonitoring = start(context);
    return writer.stop;
  }
  function trackProcess(session) {
    const context = contexts.getStore();
    if (!readPolicy() || !session?.id || session.exited || !context?.sessionWriter || context.excluded || processes.has(session.id)) return;
    const ctx = {};
    for (const key of ['SessionKey', 'AgentId', 'Provider', 'Surface', 'OriginatingChannel', 'OriginatingTo', 'AccountId', 'SenderId', 'From', 'MessageThreadId', 'ThreadId']) if (context.ctx[key] !== undefined) ctx[key] = context.ctx[key];
    ctx.AgentId ??= context.sessionWriter.target.agentId;
    const background = { ctx, lang: context.lang, acceptedLevels: context.acceptedLevels,
      opts: { config: context.opts?.config }, background: true };
    processes.set(session.id, start(background));
  }
  function finishProcess(session) {
    const id = typeof session === 'string' ? session : session?.id;
    processes.get(id)?.();
    processes.delete(id);
  }
  return { configure, pendingChoice, clearChoice, isEnabled: () => Boolean(readPolicy()), snapshot, levels, runReply, monitorRun, bindSessionWriter, trackProcess, finishProcess };
}

const instance = createResourceNotices();
module.exports = instance;
module.exports.createResourceNotices = createResourceNotices;
