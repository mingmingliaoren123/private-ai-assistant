#!/usr/bin/env python3
"""Pinned 2026.6.8/Weixin 2.4.3 transport changes; fail closed on drift."""
from pathlib import Path
import json,sys,shutil,subprocess
kind, root = sys.argv[1], Path(sys.argv[2])
base=Path(__file__).resolve().parent.parent

def one(pattern, marker=None):
    files=[p for p in root.glob(pattern) if marker is None or marker in p.read_text()]
    if len(files)!=1: raise RuntimeError(f'expected one {pattern}, got {len(files)}')
    return files[0]

def save(file,text):
    tmp=file.with_name(file.stem+'.a100-recovery-tmp'+file.suffix)
    try:
        tmp.write_text(text)
        subprocess.run(['node','--check',str(tmp)],check=True)
        tmp.replace(file)
    finally:
        tmp.unlink(missing_ok=True)

def patch(file,changes):
    text=file.read_text()
    if '// A100_CHANNEL_RECOVERY_V1' in text:return
    for old,new in changes:
        if text.count(old)!=1:raise RuntimeError(f'{file}: expected one marker: {old[:100]!r}, got {text.count(old)}')
        text=text.replace(old,new,1)
    save(file,'// A100_CHANNEL_RECOVERY_V1\n'+text)

def feature_patch(file, marker, changes):
    text=file.read_text()
    if marker in text:return
    for old,new in changes:
        if text.count(old)!=1:raise RuntimeError(f'{file}: expected one feature marker: {old[:100]!r}, got {text.count(old)}')
        text=text.replace(old,new,1)
    save(file,'// '+marker+'\n'+text)

def span(file,start,end=None):
    text=file.read_text()
    if '// A100_CHANNEL_RECOVERY_V1' in text:return ''
    begin=text.index(start)
    return text[begin:text.index(end,begin) if end else len(text)]

def helper(dest):
    dest.mkdir(parents=True,exist_ok=True)
    # replace instead of truncating shared hardlinked package files
    for src,name in [(base/'scripts/openclaw-runtime/channel-recovery.mjs','a100-channel-recovery.mjs'),(base/'config/channel-recovery.json','a100-channel-recovery.json')]:
        temp=dest/(name+'.tmp');shutil.copyfile(src,temp);temp.replace(dest/name)

if kind=='gateway':
    if json.loads((root/'package.json').read_text())['version']!='2026.6.8':raise RuntimeError('unsupported gateway version')
    helper(root/'dist')
    file=one('dist/server-channels-*.js')
    patch(file,[
      ('const CHANNEL_RESTART_POLICY = {','import { accountRecovery, managedChannels, boundedCleanup, terminalRecoveryReason } from "./a100-channel-recovery.mjs";\nconst CHANNEL_RESTART_POLICY = {'),
      ('return setRuntime(channelId, accountId, abortSignal?.aborted ? sanitizeAbortedTaskStatusPatch(patch, getRuntime(channelId, accountId)) : patch);', '''if (managedChannels.has(channelId) && !abortSignal?.aborted) {
            const recovery = accountRecovery(channelId, accountId);
            if (patch.connected === true) recovery.healthy();
            else if (patch.healthState === 'logged-out' || patch.healthState === 'conflict') recovery.failure(patch.healthState);
            else if (terminalRecoveryReason(channelId,patch.lastError)) recovery.failure(patch.lastError);
        }
        return setRuntime(channelId, accountId, abortSignal?.aborted ? sanitizeAbortedTaskStatusPatch(patch, getRuntime(channelId, accountId)) : patch);'''),
      ('const rKey = restartKey(channelId, id);\n\t\t\t\tif (store.tasks.has(id)) {', '''const rKey = restartKey(channelId, id);
                const recovery = managedChannels.has(channelId) ? accountRecovery(channelId, id, patch => setRuntime(channelId, id, patch)) : null;
                if (store.tasks.has(id)) {'''),
      ('const existingStart = store.starting.get(id);', 'if (recovery && !preserveRestartAttempts && !preserveManualStop) recovery.reset();\n                const existingStart = store.starting.get(id);'),
      ('\t\t\t\t\tsetRuntime(channelId, id, {\n\t\t\t\t\t\taccountId: id,\n\t\t\t\t\t\tenabled: true,\n\t\t\t\t\t\tconfigured: true,\n\t\t\t\t\t\trunning: true,', '\t\t\t\t\tif (recovery) recovery.begin();\n\t\t\t\t\tsetRuntime(channelId, id, {\n\t\t\t\t\t\taccountId: id,\n\t\t\t\t\t\tenabled: true,\n\t\t\t\t\t\tconfigured: true,\n\t\t\t\t\t\trunning: true,'),
      ('await startChannelInternal(channelId, id, { preserveManualStop: true });', 'await startChannelInternal(channelId, id, { preserveManualStop: true, preserveRestartAttempts: managedChannels.has(channelId) });'),
      ('await stopTaskScopedApprovalRuntime();', 'await (managedChannels.has(channelId) ? boundedCleanup(stopTaskScopedApprovalRuntime()) : stopTaskScopedApprovalRuntime());'),
      ('\t\t\t\t\tconst attempt = (restartAttempts.get(rKey) ?? 0) + 1;', '''                    if (recovery) {
                        if (abort.signal.aborted) return;
                        const decision = recovery.failure(getRuntime(channelId, id).lastError || 'transport stopped');
                        setRuntime(channelId, id, {restartPending: !decision.terminal});
                        if (decision.terminal) return;
                        log.warn?.(`[${id}] connection interrupted; automatic retry is scheduled`);
                        try {
                            await recovery.wait(abort.signal);
                            if (abort.signal.aborted || manuallyStopped.has(rKey)) return;
                            if (store.tasks.get(id) === trackedPromise) store.tasks.delete(id);
                            if (store.aborts.get(id) === abort) store.aborts.delete(id);
                            recovery.begin();
                            await startChannelInternal(channelId, id, {preserveRestartAttempts:true,preserveManualStop:true});
                        } catch {}
                        return;
                    }
                    const attempt = (restartAttempts.get(rKey) ?? 0) + 1;'''),
      ('const startChannel = async (channelId, accountId) => {\n\t\tawait startChannelInternal(channelId, accountId);', '''const startChannel = async (channelId, accountId, options = {}) => {
        if(options.a100Recovery) { accountRecovery(channelId,accountId).begin(); await startChannelInternal(channelId,accountId,{preserveRestartAttempts:true,preserveManualStop:true}); return; }
        await startChannelInternal(channelId, accountId);'''),
      ('\t\t\t\tawait plugin.gateway.stopAccount({','\t\t\t\tconst stopTask = Promise.resolve().then(() => plugin.gateway.stopAccount({'),
      ('\t\t\t\t\tsetStatus: (next) => setRuntime(channelId, id, next)\n\t\t\t\t});','\t\t\t\t\tsetStatus: (next) => setRuntime(channelId, id, next)\n\t\t\t\t}));\n                await (managedChannels.has(channelId) ? boundedCleanup(stopTask) : stopTask);'),
    ])
    health=one('dist/server-runtime-startup-services-*.js','function startChannelHealthMonitor')
    patch(health,[
      ('const log = createSubsystemLogger("gateway/health-monitor");','import { accountRecovery, managedChannels } from "./a100-channel-recovery.mjs";\nconst log = createSubsystemLogger("gateway/health-monitor");'),
      ('\t\t\t\t\tif (health.healthy) continue;', '''                    if (managedChannels.has(channelId)) {
                        const recovery = accountRecovery(channelId, accountId);
                        const state = recovery.snapshot();
                        if (state.a100RecoveryState === 'blocked' || state.a100RetryAt > now || status.restartPending) continue;
                        if (state.a100TransportManaged && status.running) continue;
                        if (health.healthy) continue;
                        // Exited tasks are recovered by the channel manager itself.
                        if (!status.running) continue;
                        if(state.a100RecoveryState !== 'cooldown') { recovery.failure(status.lastError || health.reason); continue; }
                    }
                    if (health.healthy) continue;'''),
      ('await channelManager.startChannel(channelId, accountId);', 'await channelManager.startChannel(channelId, accountId, {a100Recovery:managedChannels.has(channelId)});'),
      ('\t\t\t\t\t\tchannelManager.resetRestartAttempts(channelId, accountId);','\t\t\t\t\t\tif (!managedChannels.has(channelId)) channelManager.resetRestartAttempts(channelId, accountId);')
    ])
    rpc=one('dist/channels-*.js','const channelsHandlers =')
    patch(rpc,[
      ('\t\t\tconst hookError = channelStatusFailureMessage', '''            for (const field of ['a100RecoveryState','a100RecoveryReason','a100RetryAt','a100TransportManaged','busy','activeRuns']) {
                const value = resolveRuntimeSnapshot(channelId, accountId, defaultAccountId)?.[field];
                if (value !== undefined) snapshot[field] = value;
            }
            const hookError = channelStatusFailureMessage''')
    ])
    feature_patch(rpc,'A100_FEISHU_CONNECTION_STATUS_V1',[
      ('const channelsHandlers =', 'import { connectionMatchesAccount } from "./a100-channel-recovery.mjs";\nconst channelsHandlers ='),
      ("'a100TransportManaged','busy','activeRuns'", "'a100TransportManaged','busy','activeRuns','a100ConnectionReady','a100ConnectionAppId','a100ConnectionDomain'"),
      ('            const hookError = channelStatusFailureMessage', '''            if (channelId === 'feishu' && snapshot.a100ConnectionReady === true && !connectionMatchesAccount(channelId, accountId, account)) snapshot.a100ConnectionReady = false;
            const hookError = channelStatusFailureMessage''')
    ])
    readiness=one('dist/server.impl-*.js','function shouldIgnoreReadinessFailure')
    patch(readiness,[
      ('function shouldIgnoreReadinessFailure(accountSnapshot, health) {', "function shouldIgnoreReadinessFailure(accountSnapshot, health) {\n\tif (['blocked','cooldown','reconnecting'].includes(accountSnapshot.a100RecoveryState)) return true;")
    ])
    # Telegram already owns abortable long-poll cleanup. Reuse its recovery points.
    telegram=one('dist/monitor-polling.runtime-*.js')
    patch(telegram,[
      ('var TelegramPollingSession = class {','import { accountRecovery } from "./a100-channel-recovery.mjs";\nvar TelegramPollingSession = class {\n\t#a100Recovery;'),
      ('\tconstructor(opts) {\n\t\tthis.opts = opts;\n\t\tthis.#transportState =', '\tconstructor(opts) {\n\t\tthis.opts = opts;\n\t\tthis.#a100Recovery = accountRecovery("telegram", opts.accountId);\n\t\tthis.#transportState ='),
      ('\t\tthis.#status.notePollingStart();','\t\tthis.#a100Recovery.managed();\n\t\tthis.#status.notePollingStart();'),
      ('\t\t\tthis.#status.notePollingStop();','\t\t\tthis.#status.notePollingStop();\n\t\t\tthis.#a100Recovery.managed(false);'),
      ('\t\tresetTelegramRestartBackoffState(this.#restartBackoffState);','\t\tresetTelegramRestartBackoffState(this.#restartBackoffState);\n\t\tthis.#a100Recovery.healthy();'),
      ('\t\tconst { delayMs, stopTimeoutSuffix } = resolveTelegramRestartDelayMs(this.#restartBackoffState, opts);','\t\tconst { stopTimeoutSuffix } = resolveTelegramRestartDelayMs(this.#restartBackoffState, opts);\n\t\tconst { delayMs } = this.#a100Recovery.failure("transport interrupted");'),
      ('\t\t\tawait sleepWithAbort(delayMs, this.opts.abortSignal);','\t\t\tawait this.#a100Recovery.wait(this.opts.abortSignal);\n\t\t\tthis.#a100Recovery.begin();'),
      ('const runner = run(bot, this.opts.runnerOptions);', 'const runner = run(bot, {...this.opts.runnerOptions, runner:{...this.opts.runnerOptions?.runner, maxRetryTime:0}});'),
      ('\t\t\t\tpollState.errorCode = message.errorCode ?? null;', '\t\t\t\tpollState.errorCode = message.errorCode ?? null;\n                this.#a100Recovery.failure({error_code:message.errorCode, message:message.message});'),
      ('\t\t\t\tif (isConflict) {\n\t\t\t\t\tthis.#webhookCleared = false;', '\t\t\t\tif (isConflict) {\n                    this.#a100Recovery.failure(err, "conflict");\n\t\t\t\t\tthis.#webhookCleared = false;'),
      ('\t\t\tif (isConflict) this.#webhookCleared = false;', '\t\t\tif (isConflict) { this.#webhookCleared = false; this.#a100Recovery.failure(err, "conflict"); }'),
    ])
    worker=root/'dist/telegram-ingress-worker.runtime.js'
    patch(worker,[
      ('\t\t\t\tawait sleep(resolveBackoff(failures));', '\t\t\t\tthrow err; // Parent account lifecycle owns abortable retry/backoff.')
    ])
elif kind=='weixin':
    if json.loads((root/'package.json').read_text())['version']!='2.4.3':raise RuntimeError('unsupported WeChat version')
    helper(root/'dist')
    api=root/'dist/src/api/api.js'
    old_get=span(api, 'export async function apiGetFetch(params) {', '/**\n * Common fetch wrapper')
    new_get=old_get.replace('        if (t !== undefined)\n            clearTimeout(t);\n        const rawText', '        const rawText').replace('    catch (err) {\n        if (t !== undefined)\n            clearTimeout(t);\n        throw err;\n    }', '    finally { if (t !== undefined) clearTimeout(t); }')
    api_post=span(api, 'export async function apiPostFetch(params) {', '/**\n * Long-poll')
    new_post=api_post.replace('const controller = params.timeoutMs !== undefined ? new AbortController() : undefined;', """const controller = params.timeoutMs !== undefined || params.signal ? new AbortController() : undefined;
    let responseStarted = false;
    const onAbort = () => controller?.abort();
    params.signal?.addEventListener('abort', onAbort, {once:true});
    if (params.signal?.aborted) onAbort();""")
    new_post=new_post.replace('        if (t !== undefined)\n            clearTimeout(t);\n        const rawText', '        responseStarted = true;\n        const rawText')
    new_post=new_post.replace('    catch (err) {\n        if (t !== undefined)\n            clearTimeout(t);\n        throw err;\n    }', """    catch (err) {
        if (responseStarted && err?.name === 'AbortError') err.a100BodyReadTimeout = true;
        throw err;
    } finally {
        if (t !== undefined) clearTimeout(t);
        params.signal?.removeEventListener('abort', onAbort);
    }""")
    patch(api,[
      (old_get,new_get), (api_post,new_post),
      ('            label: "getUpdates",','            label: "getUpdates",\n            signal: params.signal,'),
      ('if (err instanceof Error && err.name === "AbortError") {','if (!params.signal?.aborted && !err.a100BodyReadTimeout && err instanceof Error && err.name === "AbortError") {'),
      ('return { ret: 0, msgs: [], get_updates_buf: params.get_updates_buf };','return { ret: 0, msgs: [], get_updates_buf: params.get_updates_buf, a100PollTimedOut: true };')
    ])
    patch(root/'dist/src/api/session-guard.js', [
        ('export function pauseSession(accountId) {','export function resumeSession(accountId) { pauseUntilMap.delete(accountId); }\nexport function pauseSession(accountId) {')
    ])
    monitor=root/'dist/src/monitor/monitor.js'
    patch(monitor,[
      ('const DEFAULT_LONG_POLL_TIMEOUT_MS', 'import { resumeSession } from "../api/session-guard.js";\nimport { accountRecovery } from "../../a100-channel-recovery.mjs";\nconst DEFAULT_LONG_POLL_TIMEOUT_MS'),
      ('    let consecutiveFailures = 0;','''    let consecutiveFailures = 0;
    const recovery = accountRecovery('openclaw-weixin', accountId);
    recovery.managed();
    resumeSession(accountId);
    try {'''),
      ('                timeoutMs: nextTimeoutMs,','                timeoutMs: Math.min(120000, Math.max(1000, nextTimeoutMs)),\n                signal: abortSignal,'),
      ('                nextTimeoutMs = resp.longpolling_timeout_ms;','                nextTimeoutMs = Math.min(120000, Math.max(1000, resp.longpolling_timeout_ms));'),
      ('                    pauseSession(accountId);','''                    recovery.failure('session-expired');
                    setStatus?.({accountId, connected:false, lastError:'WeChat session expired; relink required'});
                    pauseSession(accountId);'''),
      ('                    await sleep(pauseMs, abortSignal);','                    await recovery.wait(abortSignal);'),
      (span(monitor, '                consecutiveFailures += 1;', '            consecutiveFailures = 0;\n            setStatus'), '''                recovery.failure('network');
                setStatus?.({accountId, connected:false, lastError:'WeChat service connection failed'});
                errLog('WeChat service connection failed; automatic retry is scheduled');
                await recovery.wait(abortSignal);
                recovery.begin();
                continue;
            }
'''),
      ('            setStatus?.({ accountId, lastEventAt: Date.now() });','''            if (resp.a100PollTimedOut) {
                continue; // Idle long-poll timeouts keep the plugin's original behavior.
            }
            if (!resp.a100PollTimedOut) {
                recovery.healthy();
                setStatus?.({ accountId, connected:true, lastError:null, lastEventAt:Date.now(), lastTransportActivityAt:Date.now() });
            }'''),
      ('                const cachedConfig = await configManager.getForUser(fromUserId, full.context_token);',''),
      ('                await processOneMessage(full, {','''                setStatus?.({accountId, busy:true, lastRunActivityAt:Date.now()});
                try {
                const cachedConfig = await configManager.getForUser(fromUserId, full.context_token);
                await processOneMessage(full, {'''),
      ('                    errLog,\n                });','''                    errLog,
                }); } catch (err) {
                    if(abortSignal?.aborted) return;
                    errLog('WeChat message processing failed: '+String(err));
                } finally {setStatus?.({accountId,busy:false});}'''),
      (span(monitor, '            consecutiveFailures += 1;\n            errLog','        }\n    }\n    aLog.info'), '''            recovery.failure(err);
            setStatus?.({accountId, connected:false, lastError:'WeChat service connection failed'});
            errLog('WeChat service connection failed; automatic retry is scheduled');
            await recovery.wait(abortSignal);
            recovery.begin();
'''),
      ('    aLog.info(`Monitor ended`);','''    } finally {recovery.managed(false);}
    aLog.info(`Monitor ended`);'''),
      (span(monitor,'function sleep(ms, signal) {'), '')
    ])
elif kind=='whatsapp':
    helper(root/'dist')
    controller=one('dist/connection-controller-*.js')
    patch(controller,[
      ('const DEFAULT_RECONNECT_POLICY = {','import { accountRecovery, boundedCleanup, abortError, abortableOperation } from "./a100-channel-recovery.mjs";\nconst DEFAULT_RECONNECT_POLICY = {'),
      ('\t\tthis.accountId = params.accountId;','\t\tthis.accountId = params.accountId;\n\t\tthis.a100Recovery = accountRecovery("whatsapp",params.accountId);'),
      ('sock = await createWaSocket(false, this.verbose, {\n\t\t\t\tauthDir: this.authDir,\n\t\t\t\t...this.socketTiming\n\t\t\t});', """const creatingSocket = createWaSocket(false, this.verbose, {
                authDir:this.authDir, ...this.socketTiming
            }).then(socket=>{if(this.abortSignal?.aborted){closeWaSocket(socket);throw abortError();}return socket;});
            sock = await abortableOperation(creatingSocket,this.abortSignal);"""),
      ('\t\t\tawait waitForWaConnection(sock, { timeoutMs: this.socketTiming.connectTimeoutMs });','''            if(this.abortSignal?.aborted) throw abortError();
            await waitForWaConnection(sock, { timeoutMs: this.socketTiming.connectTimeoutMs, signal:this.abortSignal });'''),
      ('\t\t\tconst listener = await params.createListener({','\t\t\tif(this.abortSignal?.aborted) throw abortError();\n\t\t\tconst listener = await params.createListener({'),
      ('\t\tthis.reconnectAttempts += 1;','''        const recovery = this.a100Recovery.failure('network');
        this.reconnectAttempts += 1;'''),
      ('delayMs: computeBackoff(this.reconnectPolicy, this.reconnectAttempts),','delayMs: recovery.delayMs,'),
      (span(controller, '\t\tif (connection.backgroundTasks.size > 0) {', '\n\t}\n\tasync waitBeforeRetry'), '''        closeWaSocket(connection.sock);
        const cleanup = Promise.allSettled([
            ...connection.backgroundTasks,
            Promise.resolve().then(() => connection.listener.close?.())
        ]);
        await boundedCleanup(cleanup);
        connection.backgroundTasks.clear();'''),
      ('\t\tawait this.sleep(delayMs, this.abortSignal);','\t\tawait this.sleep(delayMs, this.abortSignal);\n\t\tthis.a100Recovery.begin();')
    ])
    session=one('dist/session-*.js','async function waitForWaConnection')
    patch(session,[
      ('\t\tconst cleanup = () => {\n\t\t\tevWithOff.off?.("connection.update", handler);','\t\tconst cleanup = () => {\n\t\t\toptions.signal?.removeEventListener("abort",onAbort);\n\t\t\tevWithOff.off?.("connection.update", handler);'),
      ('\t\tsock.ev.on("connection.update", handler);','''        const onAbort=()=>{cleanup();const error=new Error('WhatsApp connection stopped');error.name='AbortError';reject(error);};
        options.signal?.addEventListener('abort',onAbort,{once:true});
        if(options.signal?.aborted){onAbort();return;}
        sock.ev.on("connection.update", handler);''')
    ])
    monitor=one('dist/monitor-*.js')
    patch(monitor,[
      ('async function monitorWebChannel(verbose,','import { accountRecovery } from "./a100-channel-recovery.mjs";\nasync function monitorWebChannel(verbose,'),
      ('\tconst maxMediaBytes = resolveWhatsAppMediaMaxBytes(account);','\tconst recovery=accountRecovery("whatsapp",account.accountId);\n\trecovery.managed();\n\tconst maxMediaBytes = resolveWhatsAppMediaMaxBytes(account);'),
      ('\t\t\t\tonHeartbeat: (snapshot) => {','\t\t\t\tonHeartbeat: (snapshot) => {\n\t\t\t\t\tif(snapshot.lastTransportActivityAt && Date.now()-snapshot.lastTransportActivityAt<90000) recovery.healthy();'),
      ('\t\t\tstatusController.noteConnected();','\t\t\tstatusController.noteConnected();\n\t\t\trecovery.healthy();'),
      ('\t\tstatusController.markStopped();','\t\trecovery.managed(false);\n\t\tstatusController.markStopped();')
    ])
elif kind=='feishu':
    helper(root/'dist')
    # The SDK owns an untracked DataCache interval per WSClient. Recreating
    # clients without releasing it would retain every closed client forever.
    sdk=root/'node_modules/@larksuiteoapi/node-sdk'
    if json.loads((sdk/'package.json').read_text())['version']!='1.66.0':
        raise RuntimeError('unsupported Feishu SDK version')
    for variant in ('lib','es'):
        file=sdk/variant/'index.js'
        cache=span(file,'class DataCache {','var ErrorCode;')
        updated=cache.replace('        setInterval(() => {','        if (this.a100ClearTimer) return;\n        this.a100ClearTimer = setInterval(() => {')
        updated=updated.replace('        }, clearIntervalMs);','        }, clearIntervalMs);\n        this.a100ClearTimer.unref?.();')
        patch(file,[
            (cache,updated),
            ('    close(params = {}) {', '    close(params = {}) {\n        clearInterval(this.dataCache.a100ClearTimer);\n        this.dataCache.a100ClearTimer = undefined;'),
            ('            this.eventDispatcher = eventDispatcher;', '            this.dataCache.clearAtInterval();\n            this.eventDispatcher = eventDispatcher;')
        ])
    file=one('dist/monitor.account-*.js')
    patch(file,[
      ('const FEISHU_WS_RECONNECT_INITIAL_DELAY_MS', 'import { accountRecovery, abortableOperation } from "./a100-channel-recovery.mjs";\nconst FEISHU_WS_RECONNECT_INITIAL_DELAY_MS'),
      ('\tlet attempt = 0;\n\twhile (true) {','\tlet attempt = 0;\n\tconst recovery=accountRecovery("feishu",accountId);\n\trecovery.managed();\n\ttry {\n\twhile (true) {'),
      ('\t\t\tawait wsClient.start({ eventDispatcher });','''            // Stop must close a socket even while the SDK is still starting.
            const closeOnAbort=()=>cleanupFeishuWsClient({accountId,wsClient,error,clearIdentity:false});
            if(abortSignal?.aborted){closeOnAbort();break;}
            const readyTimeout = setTimeout(()=>rejectReady(new Error('Feishu WebSocket startup timed out')),60000);
            try { await abortableOperation(Promise.all([wsClient.start({eventDispatcher}), ready]),abortSignal,closeOnAbort); }
            finally {clearTimeout(readyTimeout);}
            if(abortSignal?.aborted)break;
'''),
      ('\t\t\twsClient = await createFeishuWSClient(account, { onError: handleWsError });', '''            let resolveReady, rejectReady;
            const ready = new Promise((resolve,reject)=>{resolveReady=resolve;rejectReady=reject;});
            ready.catch(()=>{});
            wsClient = await createFeishuWSClient(account, {
                autoReconnect:false,
                onError:err=>{rejectReady(err);handleWsError(err);},
                onReconnecting:()=>handleWsError(new Error("WebSocket connection interrupted")),
                onReady:()=>{
                    if(abortSignal?.aborted || wsClients.get(accountId)!==wsClient){wsClient?.close({force:true});return;}
                    wsClient.wsConfig.updateWs({autoReconnect:true});
                    recovery.healthy();resolveReady();
                }
            });
            // The SDK start() returns before the HTTP handshake. Prevent an old
            // handshake from creating a socket after this lifecycle was stopped.
            if(typeof wsClient.connect === 'function') {
                const connect=wsClient.connect.bind(wsClient);
                wsClient.connect=async()=>{
                    if(abortSignal?.aborted || wsClients.get(accountId)!==wsClient)return false;
                    const connected=await connect();
                    if(abortSignal?.aborted || wsClients.get(accountId)!==wsClient){wsClient.close({force:true});return false;}
                    return connected;
                };
            }'''),
      ("\t\t\t\tif (isFeishuWsTerminalError(err)) {\n\t\t\t\t\treportTerminalError(err);\n\t\t\t\t\treturn;\n\t\t\t\t}\n\t\t\t\terror(`feishu[${accountId}]: WebSocket SDK reported recoverable error: ${formatFeishuWsErrorForLog(err)}`);", "\t\t\t\treportTerminalError(err);"),
      ('\t\t\tconst delayMs = getFeishuWsReconnectDelayMs(attempt);\n\t\t\terror(`feishu[${accountId}]: WebSocket connection ended', '\t\t\tconst {delayMs}=recovery.failure(cycleEnd);\n\t\t\terror(`feishu[${accountId}]: WebSocket connection ended'),
      ('\t\t\tconst delayMs = getFeishuWsReconnectDelayMs(attempt);\n\t\t\terror(`feishu[${accountId}]: WebSocket start failed', '\t\t\tconst {delayMs}=recovery.failure(err);\n\t\t\terror(`feishu[${accountId}]: WebSocket start failed'),
      ('\t}\n\tcleanupFeishuWsClient({\n\t\taccountId,\n\t\twsClient: void 0,','\t}\n\t} finally {recovery.managed(false);}\n\tcleanupFeishuWsClient({\n\t\taccountId,\n\t\twsClient: void 0,'),
      ("\t\t\tif (!await waitForAbortableDelay(delayMs, abortSignal)) break;\n\t\t} catch", "\t\t\tawait recovery.wait(abortSignal);\n\t\t\trecovery.begin();\n\t\t} catch"),
      ("\t\t\tif (!await waitForAbortableDelay(delayMs, abortSignal)) break;\n\t\t}\n", "\t\t\ttry { await recovery.wait(abortSignal); recovery.begin(); } catch {break;}\n\t\t}\n"),
    ])
    feature_patch(file,'A100_FEISHU_CONNECTION_STATUS_V1',[
      ('\t\tlet wsClient;\n\t\ttry {', '\t\tlet wsClient;\n        const connection=recovery.trackConnection({appId:account.appId,domain:account.domain}, current=>current?.appId===account.appId && current?.appSecret===account.appSecret && current?.domain===account.domain);\n\t\ttry {'),
      ('onError:err=>{rejectReady(err);handleWsError(err);},', 'onError:err=>{connection.close();rejectReady(err);handleWsError(err);},'),
      ('onReconnecting:()=>handleWsError(new Error("WebSocket connection interrupted")),', 'onReconnecting:()=>{connection.close();handleWsError(new Error("WebSocket connection interrupted"));},'),
      ('recovery.healthy();resolveReady();', 'connection.ready();recovery.healthy();resolveReady();'),
      ('const closeOnAbort=()=>cleanupFeishuWsClient({accountId,wsClient,error,clearIdentity:false});', 'const closeOnAbort=()=>{connection.close();cleanupFeishuWsClient({accountId,wsClient,error,clearIdentity:false});};'),
      ('\t\t\tif (cycleEnd === "abort") {', '\t\t\tconnection.close();\n\t\t\tif (cycleEnd === "abort") {'),
      ('\t\t} catch (err) {\n\t\t\tcleanupFeishuWsClient({', '\t\t} catch (err) {\n\t\t\tconnection.close();\n\t\t\tcleanupFeishuWsClient({'),
      ('\t\t}\n\t}\n\t} finally {recovery.managed(false);}', '\t\t} finally {connection.close();}\n\t}\n\t} finally {recovery.managed(false);}')
    ])
elif kind=='wecom':
    helper(root/'dist')
    file=root/'dist/src/monitor.js'
    patch(file,[
      ('export async function monitorWeComProvider(options) {','import { accountRecovery, boundedCleanup } from "../a100-channel-recovery.mjs";\nexport async function monitorWeComProvider(options) {'),
      ('    const { account, config, runtime, abortSignal, setStatus } = options;','    const { account, config, runtime, abortSignal, setStatus } = options;\n    if(abortSignal?.aborted) return;\n    const recovery=accountRecovery("wecom",account.accountId);\n    recovery.managed();'),
      ('            maxReconnectAttempts: WS_MAX_RECONNECT_ATTEMPTS,','            maxReconnectAttempts: 0, // A100 account recovery owns network retries'),
      ('            await cleanupAccount(account.accountId);','            await boundedCleanup(cleanupAccount(account.accountId));'),
      ('        wsClient.on("authenticated", () => {', '        wsClient.on("authenticated", () => {\n            if(abortSignal?.aborted) return;'),
      ('            setWeComWebSocket(account.accountId, wsClient);','            setWeComWebSocket(account.accountId, wsClient);\n            recovery.healthy();'),
      ('            const errorMsg = `Kicked by server:', '            recovery.failure("kicked by server");\n            const errorMsg = `Kicked by server:'),
      ('                const errorMsg = `Auth failure attempts exhausted', '                recovery.failure("Auth failure attempts exhausted");\n                const errorMsg = `Auth failure attempts exhausted'),
      ('                await cleanup();\n                resolve();', '                try { await cleanup(); } finally { resolve(); }'),
      ('                    running: false,\n                    lastError: errorMsg,', '                    running: false,\n                    connected: false,\n                    lastError: errorMsg,'),
      ('            wsClient.connect();','            if(!abortSignal?.aborted) wsClient.connect();'),
      ('            if(!abortSignal?.aborted) wsClient.connect();\n        });\n    });\n}', '            if(!abortSignal?.aborted) wsClient.connect();\n        });\n    }).finally(() => recovery.managed(false));\n}'),
    ])
else:raise RuntimeError('unknown patch target')
