'use strict';
const i18n=require('./a100-i18n.cjs');

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { AsyncLocalStorage } = require('node:async_hooks');

// Shared presentation/approval policy. Native tool permissions, timeouts,
// loop detection, resource admission and application update guards still apply.
function createAgentExecutionPolicy({
  policyPath = process.env.A100_AGENT_EXECUTION_POLICY_PATH || path.resolve(__dirname, '../../runtime/agent-execution-policy.json'),
  now = () => performance.now(),
} = {}) {
  let loaded = false, policy, adapters = {};
  const runs = new Map(), children = new Map(), completed = new Map();
  const completedLimit = 256, retentionMs = 30 * 60000;
  const context = new AsyncLocalStorage();
  const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
  function readPolicy() {
    if (!loaded) {
      loaded = true;
      try {
        const value = JSON.parse(fs.readFileSync(policyPath, 'utf8'));
        if (value.formatVersion === 1 && value.enabled === true && value.checkpoints?.action === 'notify-and-continue'
          && Number.isSafeInteger(value.checkpoints.toolTimeMs) && value.checkpoints.toolTimeMs > 0
          && value.packageInstall?.action === 'confirm-once'
          && Number.isSafeInteger(value.packageInstall.approvalTimeoutMs) && value.packageInstall.approvalTimeoutMs > 0) policy = value;
      } catch { /* Optional policy failures retain native behavior. */ }
    }
    return policy;
  }
  const runKey = ctx => ctx?.runId ? JSON.stringify([ctx.sessionKey ?? ctx.sessionId ?? '', ctx.runId]) : undefined;
  function releaseContext(state) {
    if (state.runKeys.size || state.childKeys.size) return;
    // A retry may arrive in the same native run. Weak references let it reuse
    // still-live callbacks without keeping a finished request/config alive.
    if (state.ctx) state.previousContext = new WeakRef(state.ctx);
    if (state.onBlockReply) state.previousReply = new WeakRef(state.onBlockReply);
    delete state.ctx;
    delete state.delivery;
    delete state.onBlockReply;
  }
  function forgetChild(sessionKey, state) {
    if (children.get(sessionKey)?.state !== state) return;
    children.delete(sessionKey);
    state.childKeys.delete(sessionKey);
    releaseContext(state);
  }
  function prune() {
    const time = now();
    for (const [key, record] of completed) if (time - record.at >= retentionMs) completed.delete(key);
    while (completed.size > completedLimit) completed.delete(completed.keys().next().value);
    // Only abandoned, not-yet-started bindings may expire. Running children
    // keep their parent route until their native attempt finalizer runs.
    for (const [key, binding] of children) if (!binding.started && !binding.state.runKeys.size && time - binding.at >= retentionMs) forgetChild(key, binding.state);
  }
  function stateFor(ctx) {
    if (!ctx?.runId) return;
    prune();
    const key = runKey(ctx), binding = children.get(ctx.sessionKey);
    let state = binding?.state ?? runs.get(key) ?? completed.get(key)?.state;
    if (!state) {
      state = { time: 0, notified: false, language: 'en', ownerKey: key, runKeys: new Set(), childKeys: new Set() };
    }
    if (binding) binding.started = true;
    completed.delete(key);
    runs.set(key, state);
    state.runKeys.add(key);
    return state;
  }
  function registerRun(ctx, prompt) {
    if (!readPolicy()) return;
    const state = stateFor(ctx);
    if (!state) return;
    if (state.ownerKey !== runKey(ctx)) {
      // A retry may resume after the previous attempt released its callbacks.
      // Rehydrate only the original external route using the current config.
      if (!state.ctx) {
        state.ctx = state.previousContext?.deref() ?? state.owner;
        state.onBlockReply = state.previousReply?.deref();
        if (state.route) state.delivery = { ...state.route, cfg: ctx.config };
      }
      return;
    }
    state.language = i18n.detect(prompt,ctx.A100TaskLanguage);
    state.ctx = ctx;
    state.owner = { agentId: ctx.agentId, sessionKey: ctx.sessionKey };
    const channel = ctx.messageChannel ?? ctx.messageProvider;
    state.interactive = !/:(?:cron):/.test(ctx.sessionKey ?? '') && !ctx.isHeartbeat
      && ctx.bootstrapContextRunKind !== 'heartbeat';
    if (state.interactive && ['openclaw-weixin', 'wecom', 'feishu', 'whatsapp', 'telegram'].includes(channel) && ctx.messageTo) {
      state.delivery = { cfg: ctx.config, channel, to: ctx.messageTo, accountId: ctx.agentAccountId,
        threadId: ctx.messageThreadId, requesterSessionKey: ctx.sessionKey, mirror: { sessionKey: ctx.sessionKey } };
      const { cfg: _cfg, ...route } = state.delivery;
      state.route = route;
    } else if (state.interactive && typeof ctx.onBlockReply === 'function') state.onBlockReply = ctx.onBlockReply;
  }
  function bindChild(sessionKey) {
    const frame = context.getStore(), state = frame?.state;
    if (state && readPolicy()) {
      children.set(sessionKey, { state, at: now(), started: false });
      state.childKeys.add(sessionKey);
      frame.boundChildren.add(sessionKey);
    }
  }
  function configure(value) { adapters = { ...adapters, ...value }; }
  function buildPromptLines() {
    return readPolicy() ? ['## A100 task execution policy',
      '- Tool-time progress notices are informational; continue the task automatically.',
      '- Installing or updating software/tools requires explicit one-time user approval. A100/OpenClaw upgrades still use the application offline-upgrade flow.', ''] : [];
  }
  function text(state, kind) {
    const zh = state?.language === 'zh';
    return {
      progress: zh ? `工具累计耗时已达到 ${Math.floor((state?.time ?? 0) / 1000)} 秒，任务正在继续执行，无需操作。`
        : i18n.format("Cumulative tool time has reached {0} seconds. The task is continuing; no action is needed.",[Math.floor((state?.time ?? 0) / 1000)],state?.language),
      confirm: zh ? '当前操作需要安装或更新软件、工具，可能占用磁盘、内存和网络资源。请确认是否仅允许本次操作；未确认前不会执行。'
        : i18n.translate('This operation installs or updates software/tools and may use disk, memory and network resources. Confirm whether to allow this operation once. It will not run without confirmation.',state?.language),
      denied: zh ? '未获得本次安装或更新操作的确认，操作未执行。可使用已有工具继续任务。'
        : i18n.translate('This installation or update was not approved and was not executed. Existing tools may still be used.',state?.language),
      timeout: zh ? '安装或更新确认已超时，操作未执行。需要时请重新发起。'
        : i18n.translate('The installation or update confirmation expired. The operation was not executed. Request it again if needed.',state?.language),
      unavailable: zh ? '暂时无法取得安装或更新确认，操作未执行。请稍后重试或使用已有工具。'
        : i18n.translate('Installation or update confirmation is unavailable. The operation was not executed. Try later or use existing tools.',state?.language),
      cancelled: zh ? '任务已取消，本次安装或更新操作未执行。' : i18n.translate('The task was cancelled. The installation or update was not executed.',state?.language),
      changed: zh ? '待确认命令已变化，本次安装或更新操作未执行，请重新发起确认。'
        : i18n.translate('The pending command changed. The installation or update was not executed. Request confirmation again.',state?.language),
    }[kind];
  }
  async function deliver(state, content, id) {
    try {
      const result = state?.delivery && adapters.notify
        ? await adapters.notify({ ...state.delivery, content, idempotencyKey: id })
        : state?.onBlockReply ? await state.onBlockReply({ text: content }) : false;
      return result !== false && result?.ok !== false;
    } catch { return false; }
  }
  // Split only shell structure; quoting text such as echo "npm install" is not
  // an install. Substitutions are inspected as commands, never executed here.
  function shellCommands(input) {
    const parts = [], nested = [];
    let part = '', quote = '', escaped = false;
    const source = String(input ?? '');
    for (let i = 0; i < source.length; i++) {
      const c = source[i];
      if (escaped) { part += c; escaped = false; continue; }
      if (c === '\\' && quote !== "'") { part += c; escaped = true; continue; }
      if (quote !== "'" && (c === '`' || c === '$' && source[i + 1] === '(')) {
        const tick = c === '`';
        let end = i + (tick ? 1 : 2), depth = 1, innerQuote = '', escape = false;
        const begin = end;
        for (; end < source.length; end++) {
          const item = source[end];
          if (escape) { escape = false; continue; }
          if (item === '\\') { escape = true; continue; }
          if (tick) { if (item === '`') break; continue; }
          if (item === innerQuote) { innerQuote = ''; continue; }
          if (!innerQuote && (item === '"' || item === "'")) { innerQuote = item; continue; }
          if (!innerQuote && item === '(') depth++;
          if (!innerQuote && item === ')' && --depth === 0) break;
        }
        nested.push(source.slice(begin, end)); part += 'substitution'; i = end; continue;
      }
      if (c === quote) { quote = ''; part += c; continue; }
      if (!quote && (c === "'" || c === '"')) { quote = c; part += c; continue; }
      // Grouping operators are shell structure too. Quoted/escaped parentheses
      // remain ordinary arguments (for example, an installation guide).
      if (!quote && [';', '\n', '|', '&', '(', ')'].includes(c)) { if (part.trim()) parts.push(part.trim()); part = ''; continue; }
      if (!quote && (c === '{' || c === '}') && (!part.trim() || /\s$/.test(part)) && (!source[i + 1] || /[\s;]/.test(source[i + 1]))) {
        if (part.trim()) parts.push(part.trim()); part = ''; continue;
      }
      part += c;
    }
    if (part.trim()) parts.push(part.trim());
    return { parts, nested };
  }
  function isInstallArgv(argv, depth) {
    if (depth > 8) return false;
    let args = [...argv];
    // These tokens introduce shell command lists; inspect the actual command.
    while (['if', 'then', 'elif', 'else', 'while', 'until', 'do', '!'].includes(args[0])) args.shift();
    while (/^[A-Za-z_][A-Za-z0-9_]*=/.test(args[0] ?? '')) args.shift();
    const name = path.basename(args.shift() ?? '');
    if (name === 'busybox') {
      // BusyBox applets use the same install argument forms as the standalone
      // tools; help/list invocations do not execute an applet.
      return args[0]?.startsWith('-') ? false : isInstallArgv(args, depth + 1);
    }
    const wrappers = {
      sudo: ['-u', '-g', '--user', '--group', '-C', '--close-from', '-D', '--chdir', '-h', '--host', '-p', '--prompt', '-R', '--chroot', '-T', '--command-timeout'],
      env: ['-u', '--unset', '-C', '--chdir'], command: [], nohup: [],
      timeout: ['-s', '--signal', '-k', '--kill-after'], nice: ['-n', '--adjustment'],
      stdbuf: ['-o', '--output', '-e', '--error', '-i', '--input'],
      exec: ['-a'], setsid: [], doas: ['-u', '-C'],
      runuser: ['-u', '--user', '-g', '--group', '-G', '--supp-group', '-s', '--shell'],
    };
    if (name === 'su' || name === 'runuser') {
      const command = args.findIndex(x => x === '-c' || x === '--command' || x === '--session-command');
      if (command >= 0) return isPackageInstall(args[command + 1], depth + 1);
    }
    if (Object.hasOwn(wrappers, name)) {
      const valued = new Set(wrappers[name]);
      if (name === 'command' && /^-[p]*[vV]/.test(args[0] ?? '') || ['--help', '--version'].includes(args[0])) return false;
      while (args.length && (args[0].startsWith('-') || /^[A-Za-z_][A-Za-z0-9_]*=/.test(args[0]))) {
        const flag = args.shift();
        if (flag === '--') break;
        if (name === 'command' && /^-[p]*[vV]/.test(flag)) return false;
        if (name === 'env' && (flag === '-S' || flag === '--split-string' || flag.startsWith('--split-string='))) {
          const value = flag.includes('=') ? flag.slice(flag.indexOf('=') + 1) : args.shift();
          return isInstallArgv([...(adapters.splitArgs?.(value ?? '') ?? []), ...args], depth + 1);
        }
        if (valued.has(flag) && args.length) args.shift();
      }
      if (name === 'timeout' && /^\d+(?:\.\d+)?[smhd]?$/.test(args[0] ?? '')) args.shift();
      return isInstallArgv(args, depth + 1);
    }
    if (['sh', 'bash', 'dash', 'zsh', 'ksh'].includes(name)) {
      const index = args.findIndex(x => /^-[a-z]*c[a-z]*$/i.test(x));
      return index >= 0 && isPackageInstall(args[index + 1], depth + 1);
    }
    if (/^python(?:\d+(?:\.\d+)*)?$/.test(name)) {
      const index = args.indexOf('-m');
      return index >= 0 && /^pip\d*$/.test(args[index + 1] ?? '') && isInstallArgv(['pip', ...args.slice(index + 2)], depth + 1);
    }
    if (['npx', 'uvx'].includes(name)) return !args.includes('--no-install') && !args.includes('--offline') && !args.some(x => ['--help', '-h', '--version', '-v'].includes(x));
    // Exempt only documented, side-effect-free modes of known installers.
    // Tool runners (npx/uvx/npm exec) may install before forwarding --help.
    if (/^(?:apt|apt-get|aptitude|dpkg|rpm|gdebi|gdebi-gtk|pkcon|pip\d*(?:\.\d+)?|uv|dnf|yum|apk|brew)$/.test(name)) {
      if (args.includes('--help')) return false;
      if (['apt', 'apt-get', 'aptitude'].includes(name) && args.some(a => ['--simulate', '--just-print', '--dry-run', '--no-act'].includes(a) || /^-[^-]*s/.test(a))) return false;
      if (name === 'rpm' && args.includes('--test')) return false;
      if (/^pip/.test(name) && args.includes('--dry-run')) return false;
    }
    if (['dpkg', 'rpm', 'gdebi', 'gdebi-gtk', 'pkcon'].includes(name)) {
      // Handle these CLIs separately: dpkg/rpm actions are options, whereas
      // gdebi installs a positional file and pkcon uses a subcommand.
      const valued = new Set(name === 'dpkg'
        ? ['--root', '--instdir', '--admindir', '--log', '--status-fd', '--status-logger', '--pre-invoke', '--post-invoke', '--path-exclude', '--path-include', '--ignore-depends', '--force', '--refuse', '-D', '--debug']
        : name === 'rpm'
          ? ['--root', '--dbpath', '--rcfile', '--macros', '--define', '-D', '--eval', '-E', '--pipe', '--relocate', '--excludepath', '--target']
          : name === 'pkcon' ? ['--filter', '--cache-age'] : ['--option', '-o']);
      let install = false, query = false, operand = false;
      for (let i = 0; i < args.length; i++) {
        const flag = args[i];
        if (['--help', '--version', '--usage'].includes(flag) || ['gdebi', 'gdebi-gtk', 'pkcon'].includes(name) && flag === '-h') return false;
        if (flag === '--') { operand ||= i + 1 < args.length; break; }
        if (valued.has(flag)) { i++; continue; }
        if (name === 'dpkg') {
          if (/^--(?:install|unpack|configure|triggers-only)(?:=|$)/.test(flag) || /^-[^-]*i/.test(flag)) install = true;
          // --info/-I are read-only actions, unlike lowercase -i.
        } else if (name === 'rpm') {
          if (/^--(?:query|verify|eval)(?:=|$)/.test(flag) || /^-[^-]*[qV]/.test(flag)) query = true;
          if (/^--(?:install|upgrade|freshen|reinstall)(?:=|$)/.test(flag) || /^-[^-]*[iUF]/.test(flag)) install = true;
        } else if (name === 'pkcon') {
          if (!flag.startsWith('-')) return ['install', 'install-local', 'update', 'upgrade-system', 'repair'].includes(flag);
        } else {
          if (['--apt-line', '--show-deps', '--show-description'].includes(flag)) query = true;
          if (!flag.startsWith('-')) operand = true;
        }
      }
      return name === 'rpm' ? install && !query : name === 'dpkg' ? install : name === 'pkcon' ? false : operand && !query;
    }
    if (!/^(?:apt|apt-get|aptitude|dpkg|npm|pnpm|yarn|bun|pip\d*(?:\.\d+)?|pipx|uv|conda|mamba|snap|flatpak|brew|dnf|yum|pacman|apk|gem|cargo|go)$/.test(name)) return false;
    const valued = new Set(['--registry', '--prefix', '--cache', '--config', '--userconfig', '--globalconfig', '--cwd', '--directory', '-C', '-c', '--index-url', '--extra-index-url', '--trusted-host', '--cert', '--client-cert', '--timeout', '--retries', '--proxy', '--root', '--dir']);
    while (args[0]?.startsWith('-')) {
      const flag = args.shift();
      if (name === 'pacman' && /^-[^-]*[SU]/.test(flag)) return true;
      if (valued.has(flag)) args.shift();
    }
    const toolRunner = name === 'pipx' && args[0] === 'run' || name === 'uv' && args[0] === 'tool' && args[1] === 'run';
    if (toolRunner) return !args.includes('--no-install') && !args.includes('--offline');
    if (['uv', 'pipx'].includes(name) && ['pip', 'tool'].includes(args[0])) args.shift();
    if (name === 'yarn' && !args.length) return true;
    if (['npm', 'pnpm'].includes(name) && args[0] === 'exec') return !args.includes('--offline') && !args.includes('--no-install');
    return /^(?:install|i|ci|add|update|upgrade|full-upgrade|dist-upgrade|reinstall|sync|self-update|selfupdate)$/.test(args[0] ?? '');
  }
  function isPackageInstall(command, depth = 0) {
    if (depth > 8) return false;
    const { parts, nested } = shellCommands(command);
    if (nested.some(value => isPackageInstall(value, depth + 1))) return true;
    return parts.some(part => {
      const analysis = adapters.analyzeCommand?.(part);
      const segments = analysis?.ok ? analysis.segments : [{ argv: adapters.splitArgs?.(part) }];
      return segments.some(segment => segment.argv && isInstallArgv(segment.argv, depth));
    });
  }
  async function approval(state, ctx, params, signal) {
    const p = readPolicy();
    if (signal?.aborted) return 'cancelled';
    if (!state?.interactive || !adapters.gateway) return 'unavailable';
    const owner = state.ctx ?? ctx, route = state.delivery;
    const timeout = p.packageInstall.approvalTimeoutMs;
    let timer, abort, id, finished = false, outcome, cleanupStarted = false;
    const cancelPending = () => {
      if (!id || cleanupStarted) return;
      cleanupStarted = true;
      // The native record also expires on its own. Resolve it early when this
      // caller stops, so the UI cannot offer a stale confirmation afterwards.
      Promise.resolve().then(() => adapters.gateway('exec.approval.resolve', { timeoutMs: 2000 }, { id, decision: 'deny' })).catch(() => {});
    };
    // Approval waiting is not tool execution time. Only an authenticated native
    // allow-once decision can release this exact call. Model text never does.
    try {
      const stopped = new Promise(resolve => {
        timer = setTimeout(() => resolve('timeout'), timeout); timer.unref?.();
        abort = () => resolve('cancelled'); signal?.addEventListener('abort', abort, { once: true });
      });
      const decision = (async () => {
        const request = await adapters.gateway('exec.approval.request', { timeoutMs: Math.min(timeout, 10000) }, {
          command: params.command, cwd: params.workdir ?? null, env: params.env,
          host: params.host ?? 'gateway', ask: 'always', warningText: text(state, 'confirm'),
          agentId: owner.agentId, sessionKey: owner.sessionKey,
          turnSourceChannel: route?.channel, turnSourceTo: route?.to,
          turnSourceAccountId: route?.accountId, turnSourceThreadId: route?.threadId,
          timeoutMs: timeout, twoPhase: true, suppressDelivery: Boolean(route), requireDeliveryRoute: !route,
        }, { expectFinal: false });
        id = request?.id;
        if (finished) { cancelPending(); return 'cancelled'; }
        if (!id || signal?.aborted) return signal?.aborted ? 'cancelled' : 'unavailable';
        if (Object.hasOwn(request, 'decision')) return request.decision === 'allow-once' ? 'allowed' : 'unavailable';
        if (route) {
          const zh = state.language === 'zh';
          const prompt = text(state, 'confirm') + '\n\n' + (zh ? '待执行命令：\n' : i18n.translate('Pending command:\n',state.language)) + params.command
            + '\n\n' + (zh ? '允许本次操作，请回复：\n' : i18n.translate('To allow this operation once, reply:\n',state.language)) + `/approve ${id} allow-once`
            + '\n' + (zh ? '取消，请回复：\n' : i18n.translate('To cancel, reply:\n',state.language)) + `/approve ${id} deny`;
          if (!await deliver(state, prompt, 'a100-install:' + id)) return 'unavailable';
        }
        if (finished || signal?.aborted) return 'cancelled';
        const result = await adapters.gateway('exec.approval.waitDecision', { timeoutMs: timeout + 1000 }, { id });
        return result?.decision === 'allow-once' ? 'allowed' : result?.decision === 'deny' ? 'denied' : 'timeout';
      })().catch(() => 'unavailable');
      outcome = await Promise.race([decision, stopped]);
      return outcome;
    } finally {
      finished = true;
      clearTimeout(timer); if (abort) signal?.removeEventListener('abort', abort);
      if (outcome !== 'allowed' && outcome !== 'denied') cancelPending();
    }
  }
  // Keep the existing native parameter-preparation hook without overriding any
  // command timeout, background, concurrency or process-control parameters.
  function prepareParams(_toolName, params) { return params; }
  function finishRun(ctx) {
    const key = runKey(ctx), state = runs.get(key);
    if (!state) return;
    runs.delete(key);
    state.runKeys.delete(key);
    forgetChild(ctx.sessionKey, state);
    releaseContext(state);
    // Small scalar/route records preserve same-run retries without retaining
    // finished callbacks or the runtime configuration indefinitely.
    completed.delete(key);
    completed.set(key, { state, at: now() });
    prune();
  }
  async function runTool({ toolName, params = {}, ctx, signal }, execute) {
    const p = readPolicy();
    if (!p) return execute(params);
    const state = stateFor(ctx);
    if (toolName === 'exec' && isPackageInstall(params.command)) {
      let signature;
      try { signature = hash(params); } catch { signature = null; }
      const decision = signature ? await approval(state, ctx, params, signal) : 'unavailable';
      let unchanged = false;
      try { unchanged = signature === hash(params); } catch {}
      const outcome = signal?.aborted ? 'cancelled' : !unchanged ? 'changed' : decision;
      if (outcome !== 'allowed') return { isError: true, content: [{ type: 'text', text: text(state, outcome) }],
        details: { status: 'blocked', a100ExecutionPolicy: 'package_install', reason: outcome, executed: false } };
    }
    const start = now(), frame = { state, boundChildren: new Set() };
    let result, failed = false;
    try {
      result = await context.run(frame, () => execute(params));
      failed = result?.isError === true || ['error', 'forbidden'].includes(result?.details?.status ?? result?.status);
      return result;
    } catch (error) { failed = true; throw error; }
    finally {
      if (failed) for (const key of frame.boundChildren) if (!children.get(key)?.started) forgetChild(key, state);
      // Preserve the existing exclusion for waiting on child admission and
      // known-live process polls; no extra polling or timers are introduced.
      const waiting = ['sessions_spawn', 'sessions_yield'].includes(toolName)
        || toolName === 'process' && ['poll', 'log'].includes(params.action) && adapters.getProcess?.(params.sessionId)?.exited === false;
      if (state && !waiting) {
        state.time += Math.max(0, now() - start);
        if (!state.notified && state.time >= p.checkpoints.toolTimeMs) {
          state.notified = true;
          void deliver(state, text(state, 'progress'), 'a100-progress:' + hash([ctx?.sessionKey, ctx?.runId])).catch(() => {});
        }
      }
    }
  }
  return { configure, registerRun, bindChild, buildPromptLines, prepareParams, runTool, finishRun };
}

module.exports = { ...createAgentExecutionPolicy(), createAgentExecutionPolicy };
