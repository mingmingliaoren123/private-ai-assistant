#!/usr/bin/env bash
set -euo pipefail

# Apply A100's OpenClaw 2026.6.8 WhatsApp login compatibility fixes. Keep the
# login alive on slow devices, use WhatsApp's live Web protocol version for new
# links, and handle the companion registration refresh added by WhatsApp.
PLUGIN_ROOT="${1:-}"
if [[ -z "$PLUGIN_ROOT" || ! -d "$PLUGIN_ROOT/dist" ]]; then
  echo "usage: $0 <whatsapp-plugin-root>" >&2
  exit 2
fi

login_file="$(rg -l --max-count 1 'const ACTIVE_LOGIN_TTL_MS = (3|10) \* 6e4;' "$PLUGIN_ROOT/dist" --glob 'login-qr-*.js' | head -n 1 || true)"
if [[ -z "$login_file" ]]; then
  echo "WhatsApp 2026.6.8 login TTL marker was not found under $PLUGIN_ROOT" >&2
  exit 1
fi

session_file="$(rg -l --max-count 1 'toLintErrorObject\(update\.lastDisconnect' "$PLUGIN_ROOT/dist" --glob 'session-*.js' | head -n 1 || true)"
if [[ -z "$session_file" ]]; then
  echo "WhatsApp 2026.6.8 disconnect marker was not found under $PLUGIN_ROOT" >&2
  exit 1
fi

connection_file="$(rg -l --max-count 1 'const POST_PAIRING_RESTART_STATUS = 515;' "$PLUGIN_ROOT/dist" --glob 'connection-controller-*.js' | head -n 1 || true)"
if [[ -z "$connection_file" ]]; then
  echo "WhatsApp 2026.6.8 pairing controller marker was not found under $PLUGIN_ROOT" >&2
  exit 1
fi

baileys_socket_file="$PLUGIN_ROOT/node_modules/baileys/lib/Socket/socket.js"
baileys_messages_file="$PLUGIN_ROOT/node_modules/baileys/lib/Socket/messages-recv.js"
if [[ ! -f "$baileys_socket_file" || ! -f "$baileys_messages_file" ]]; then
  echo "WhatsApp Baileys runtime was not found under $PLUGIN_ROOT/node_modules" >&2
  exit 1
fi

LOGIN_FILE="$login_file" node <<'NODE'
const fs = require('fs');
const file = process.env.LOGIN_FILE;
let source = fs.readFileSync(file, 'utf8');

const authImportOriginal = 'import { f as readWebAuthExistsForDecision, g as readWebSelfId, n as WHATSAPP_AUTH_UNSTABLE_CODE } from "./auth-store-e9VzLZ-S.js";';
const authImportPatched = 'import { C as waitForCredsSaveQueue, f as readWebAuthExistsForDecision, g as readWebSelfId, n as WHATSAPP_AUTH_UNSTABLE_CODE } from "./auth-store-e9VzLZ-S.js";';
if (!source.includes(authImportPatched)) {
  if (!source.includes(authImportOriginal)) throw new Error(`unexpected WhatsApp login auth import: ${file}`);
  source = source.replace(authImportOriginal, authImportPatched);
}

const original = 'const ACTIVE_LOGIN_TTL_MS = 3 * 6e4;';
const patched = 'const ACTIVE_LOGIN_TTL_MS = 10 * 6e4;';
if (!source.includes(patched)) {
  if (!source.includes(original)) throw new Error(`unexpected WhatsApp login module format: ${file}`);
  source = source.replace(original, patched);
}

const statusMessages = [
  [
    'latest.error ? `WhatsApp login failed: ${latest.error}` : "WhatsApp login failed."',
    'latest.error ? `WhatsApp login failed${latest.errorStatus ? ` (status=${latest.errorStatus})` : ""}: ${latest.error}` : "WhatsApp login failed."',
  ],
  [
    'current.error ? `WhatsApp login failed: ${current.error}` : "WhatsApp QR update ended without an active QR."',
    'current.error ? `WhatsApp login failed${current.errorStatus ? ` (status=${current.errorStatus})` : ""}: ${current.error}` : "WhatsApp QR update ended without an active QR."',
  ],
];
for (const [before, after] of statusMessages) {
  if (!source.includes(after)) {
    if (!source.includes(before)) throw new Error(`unexpected WhatsApp login error format: ${file}`);
    source = source.replace(before, after);
  }
}

const qrPromiseDeclaration = `\tconst qrPromise = new Promise((resolve, reject) => {
\t\tresolveQr = resolve;
\t\trejectQr = reject;
\t});`;
const handledQrPromiseDeclaration = `${qrPromiseDeclaration}
\t// Node 24 terminates on a rejection before the later Promise.race attaches.
\t// Mark the QR timeout as observed immediately; the race still receives it.
\tqrPromise.catch(() => {});`;
if (!source.includes(handledQrPromiseDeclaration)) {
  if (!source.includes(qrPromiseDeclaration)) throw new Error(`unexpected WhatsApp QR promise format: ${file}`);
  source = source.replace(qrPromiseDeclaration, handledQrPromiseDeclaration);
}

const nextTaskHelper = `function waitForNextTask() {
\treturn new Promise((resolve) => {
\t\tsetImmediate(resolve);
\t});
}`;
const handoffHelper = `${nextTaskHelper}
function waitForWhatsAppSocketHandoff() {
\treturn new Promise((resolve) => setTimeout(resolve, 1200));
}`;
if (!source.includes(handoffHelper)) {
  if (!source.includes(nextTaskHelper)) throw new Error(`unexpected WhatsApp login task helper: ${file}`);
  source = source.replace(nextTaskHelper, handoffHelper);
}

const recoveredConnectedOriginal = `\tif (loginStartResult.outcome === "connected") {
\t\tconst selfId = readWebSelfId(account.authDir);
\t\tconst who = selfId.e164 ?? selfId.jid ?? "unknown";
\t\tawait resetActiveLogin(account.accountId);
\t\treturn {`;
const recoveredConnectedPatched = `\tif (loginStartResult.outcome === "connected") {
\t\tconst selfId = readWebSelfId(account.authDir);
\t\tconst who = selfId.e164 ?? selfId.jid ?? "unknown";
\t\tawait waitForCredsSaveQueue(account.authDir);
\t\tawait resetActiveLogin(account.accountId);
\t\tawait waitForWhatsAppSocketHandoff();
\t\treturn {`;
if (!source.includes(recoveredConnectedPatched)) {
  if (!source.includes(recoveredConnectedOriginal)) throw new Error(`unexpected recovered WhatsApp login completion: ${file}`);
  source = source.replace(recoveredConnectedOriginal, recoveredConnectedPatched);
}

const polledConnectedOriginal = `\t\tif (login.connected) {
\t\t\tconst message = "✅ Linked! WhatsApp is ready.";
\t\t\truntime.log(success(message));
\t\t\tawait resetActiveLogin(account.accountId);
\t\t\treturn {`;
const polledConnectedPatched = `\t\tif (login.connected) {
\t\t\tconst message = "✅ Linked! WhatsApp is ready.";
\t\t\truntime.log(success(message));
\t\t\tawait waitForCredsSaveQueue(account.authDir);
\t\t\tawait resetActiveLogin(account.accountId);
\t\t\tawait waitForWhatsAppSocketHandoff();
\t\t\treturn {`;
if (!source.includes(polledConnectedPatched)) {
  if (!source.includes(polledConnectedOriginal)) throw new Error(`unexpected polled WhatsApp login completion: ${file}`);
  source = source.replace(polledConnectedOriginal, polledConnectedPatched);
}
fs.writeFileSync(file, source);
NODE

SESSION_FILE="$session_file" node <<'NODE'
const fs = require('fs');
const file = process.env.SESSION_FILE;
let source = fs.readFileSync(file, 'utf8');
const original = 'reject(toLintErrorObject(update.lastDisconnect ?? /* @__PURE__ */ new Error("Connection closed"), "Non-Error rejection"));';
const patched = 'reject(toLintErrorObject(update.lastDisconnect?.error ?? update.lastDisconnect ?? /* @__PURE__ */ new Error("Connection closed"), "WhatsApp connection closed"));';
if (!source.includes(patched)) {
  if (!source.includes(original)) throw new Error(`unexpected WhatsApp session error format: ${file}`);
  source = source.replace(original, patched);
}

const liveVersionImport = 'import { fetchLatestWaWebVersion } from "baileys";';
if (!source.includes(liveVersionImport)) {
  const runtimeImport = source.match(/^import \{[^\n]+fetchLatestBaileysVersion[^\n]+\} from "\.\/session\.runtime-[^"]+\.js";$/m)?.[0];
  if (!runtimeImport) throw new Error(`unexpected WhatsApp session runtime import: ${file}`);
  source = source.replace(runtimeImport, `${runtimeImport}\n${liveVersionImport}`);
}

const versionLookupOriginal = `\tconst { version } = await fetchLatestBaileysVersion();`;
const versionLookupLegacy = `\tconst versionLookup = fetchLatestBaileysVersion();
\tconst versionResult = await Promise.race([
\t\tversionLookup,
\t\tnew Promise((resolve) => setTimeout(() => resolve(null), 3e3))
\t]);`;
const versionLookupPatched = `\t// GitHub's Baileys source version can lag behind WhatsApp Web and produce
\t// QR codes that the phone accepts initially but cannot finish linking.
\t// Fresh links get extra time on slow ARM hosts; established sessions keep
\t// the short startup budget and fall back to Baileys' bundled version.
\tconst versionLookup = fetchLatestWaWebVersion();
\tconst versionLookupTimeoutMs = state.creds.registered || state.creds.me ? 3e3 : 10e3;
\tconst versionResult = await Promise.race([
\t\tversionLookup,
\t\tnew Promise((resolve) => setTimeout(() => resolve(null), versionLookupTimeoutMs))
\t]);`;
if (!source.includes(versionLookupPatched)) {
  if (source.includes(versionLookupLegacy)) source = source.replace(versionLookupLegacy, versionLookupPatched);
  else if (source.includes(versionLookupOriginal)) source = source.replace(versionLookupOriginal, versionLookupPatched);
  else throw new Error(`unexpected WhatsApp version lookup format: ${file}`);
}
const versionOptionOriginal = `\t\tversion,
\t\tlogger,`;
const versionOptionPatched = `\t\t...(versionResult?.version ? { version: versionResult.version } : {}),
\t\tlogger,`;
if (!source.includes(versionOptionPatched)) {
  if (!source.includes(versionOptionOriginal)) throw new Error(`unexpected WhatsApp socket version format: ${file}`);
  source = source.replace(versionOptionOriginal, versionOptionPatched);
}
fs.writeFileSync(file, source);
NODE

BAILEYS_SOCKET_FILE="$baileys_socket_file" BAILEYS_MESSAGES_FILE="$baileys_messages_file" node <<'NODE'
const fs = require('fs');

const socketFile = process.env.BAILEYS_SOCKET_FILE;
let socket = fs.readFileSync(socketFile, 'utf8');

const qrBlockOriginal = `        const refNodes = getBinaryNodeChildren(pairDeviceNode, 'ref');
        const noiseKeyB64 = Buffer.from(creds.noiseKey.public).toString('base64');
        const identityKeyB64 = Buffer.from(creds.signedIdentityKey.public).toString('base64');
        const advB64 = creds.advSecretKey;
        let qrMs = qrTimeout || 60000; // time to let a QR live
        const genPairQR = () => {
            if (!ws.isOpen) {
                return;
            }
            const refNode = refNodes.shift();
            if (!refNode) {
                void end(new Boom('QR refs attempts ended', { statusCode: DisconnectReason.timedOut }));
                return;
            }
            const ref = refNode.content.toString('utf-8');
            const qr = buildPairingQRData(ref, noiseKeyB64, identityKeyB64, advB64, browser);
            ev.emit('connection.update', { qr });
            qrTimer = setTimeout(genPairQR, qrMs);
            qrMs = qrTimeout || 20000; // shorter subsequent qrs
        };
        genPairQR();`;
const qrBlockPatched = `        const refNodes = getBinaryNodeChildren(pairDeviceNode, 'ref');
        const noiseKeyB64 = Buffer.from(creds.noiseKey.public).toString('base64');
        const identityKeyB64 = Buffer.from(creds.signedIdentityKey.public).toString('base64');
        let currentRef;
        const renderPairingQR = () => {
            if (!currentRef) {
                return;
            }
            const qr = buildPairingQRData(currentRef, noiseKeyB64, identityKeyB64, creds.advSecretKey, browser);
            ev.emit('connection.update', { qr });
        };
        refreshPairingQR = renderPairingQR;
        let qrMs = qrTimeout || 60000; // time to let a QR live
        const genPairQR = () => {
            if (!ws.isOpen) {
                return;
            }
            const refNode = refNodes.shift();
            if (!refNode) {
                void end(new Boom('QR refs attempts ended', { statusCode: DisconnectReason.timedOut }));
                return;
            }
            currentRef = refNode.content.toString('utf-8');
            renderPairingQR();
            qrTimer = setTimeout(genPairQR, qrMs);
            qrMs = qrTimeout || 20000; // shorter subsequent qrs
        };
        genPairQR();`;

const refreshDeclarationMarker = `    // QR gen
    ws.on('CB:iq,type:set,pair-device', async (stanza) => {`;
const refreshDeclarationPatched = `    // Re-render the current QR when WhatsApp retires its advertised secret.
    let refreshPairingQR;
    // QR gen
    ws.on('CB:iq,type:set,pair-device', async (stanza) => {`;
if (!socket.includes(refreshDeclarationPatched)) {
  if (!socket.includes(refreshDeclarationMarker)) throw new Error(`unexpected Baileys QR declaration: ${socketFile}`);
  socket = socket.replace(refreshDeclarationMarker, refreshDeclarationPatched);
}
if (!socket.includes(qrBlockPatched)) {
  if (!socket.includes(qrBlockOriginal)) throw new Error(`unexpected Baileys QR generator: ${socketFile}`);
  socket = socket.replace(qrBlockOriginal, qrBlockPatched);
}

const pairSuccessMarker = `    // device paired for the first time
    // if device pairs successfully, the server asks to restart the connection
    ws.on('CB:iq,,pair-success', async (stanza) => {`;
const companionRefreshPatched = `    // WhatsApp may retire the registration secret after the phone's first
    // confirmation. Rotate it and redraw the same ref; consuming another ref
    // here leaves the phone waiting for an unusable QR until the pool resets.
    ws.on('CB:notification,type:companion_reg_refresh', (node) => {
        const validRefresh = getBinaryNodeChild(node, 'companion_reg_refresh') || getBinaryNodeChild(node, 'pair-device-rotate-qr');
        if (!validRefresh || creds.me) {
            return;
        }
        creds.advSecretKey = randomBytes(32).toString('base64');
        ev.emit('creds.update', { advSecretKey: creds.advSecretKey });
        refreshPairingQR?.();
    });
    // device paired for the first time
    // if device pairs successfully, the server asks to restart the connection
    ws.on('CB:iq,,pair-success', async (stanza) => {`;
if (!socket.includes(companionRefreshPatched)) {
  if (!socket.includes(pairSuccessMarker)) throw new Error(`unexpected Baileys pair-success marker: ${socketFile}`);
  socket = socket.replace(pairSuccessMarker, companionRefreshPatched);
}
fs.writeFileSync(socketFile, socket);

const messagesFile = process.env.BAILEYS_MESSAGES_FILE;
let messages = fs.readFileSync(messagesFile, 'utf8');
const ackOriginal = 'const stanza = buildAckStanza(node, errorCode, authState.creds.me.id);';
const ackPatched = 'const stanza = buildAckStanza(node, errorCode, authState.creds.me?.id);';
if (!messages.includes(ackPatched)) {
  if (!messages.includes(ackOriginal)) throw new Error(`unexpected Baileys pre-login acknowledgement: ${messagesFile}`);
  messages = messages.replace(ackOriginal, ackPatched);
}
fs.writeFileSync(messagesFile, messages);
NODE

CONNECTION_FILE="$connection_file" node <<'NODE'
const fs = require('fs');
const file = process.env.CONNECTION_FILE;
let source = fs.readFileSync(file, 'utf8');

const authImportOriginal = 'import { c as logoutWeb, f as readWebAuthExistsForDecision, r as WhatsAppAuthUnstableError } from "./auth-store-e9VzLZ-S.js";';
const authImportPatched = 'import { C as waitForCredsSaveQueue, c as logoutWeb, f as readWebAuthExistsForDecision, r as WhatsAppAuthUnstableError, v as readWebSelfIdentityForDecision } from "./auth-store-e9VzLZ-S.js";';
if (!source.includes(authImportPatched)) {
  if (!source.includes(authImportOriginal)) throw new Error(`unexpected WhatsApp pairing auth import: ${file}`);
  source = source.replace(authImportOriginal, authImportPatched);
}

const restartMessageHelper = `function getLoginSocketRestartMessage(kind) {
\treturn kind === "timeout" ? WHATSAPP_LOGIN_TIMEOUT_RESTART_MESSAGE : WHATSAPP_LOGIN_RESTART_MESSAGE;
}`;
const credentialBarrierHelper = `${restartMessageHelper}
const POST_PAIRING_AUTH_TIMEOUT_MS = 3e4;
async function waitForPostPairingCredentials(authDir) {
\tconst deadline = Date.now() + POST_PAIRING_AUTH_TIMEOUT_MS;
\twhile (Date.now() < deadline) {
\t\tawait waitForCredsSaveQueue(authDir);
\t\tconst auth = await readWebAuthExistsForDecision(authDir);
\t\tconst identity = await readWebSelfIdentityForDecision(authDir);
\t\tif (auth.outcome === "stable" && auth.exists && identity.outcome === "stable" && (identity.identity?.e164 || identity.identity?.jid || identity.identity?.lid)) return true;
\t\tawait new Promise((resolve) => setTimeout(resolve, 200));
\t}
\treturn false;
}`;
if (!source.includes(credentialBarrierHelper)) {
  if (!source.includes(restartMessageHelper)) throw new Error(`unexpected WhatsApp restart helper: ${file}`);
  source = source.replace(restartMessageHelper, credentialBarrierHelper);
}

const restartOriginal = `\t\t\tcloseWaSocket(currentSock);
\t\t\ttry {
\t\t\t\tcurrentSock = await createSocket(false, params.verbose, {`;
const restartPatched = `\t\t\tcloseWaSocket(currentSock);
\t\t\tif (restartKind === "post-pairing" && !await waitForPostPairingCredentials(params.authDir)) return {
\t\t\t\toutcome: "failed",
\t\t\t\tmessage: WHATSAPP_LOGIN_AUTH_NOT_PERSISTED_MESSAGE,
\t\t\t\terror: new WhatsAppAuthUnstableError(WHATSAPP_LOGIN_AUTH_NOT_PERSISTED_MESSAGE)
\t\t\t};
\t\t\ttry {
\t\t\t\tcurrentSock = await createSocket(false, params.verbose, {`;
if (!source.includes(restartPatched)) {
  if (!source.includes(restartOriginal)) throw new Error(`unexpected WhatsApp post-pairing restart block: ${file}`);
  source = source.replace(restartOriginal, restartPatched);
}

fs.writeFileSync(file, source);
NODE

echo "patched WhatsApp login runtime: $login_file, $session_file, $connection_file, $baileys_socket_file"
