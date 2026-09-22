#!/usr/bin/env node
'use strict';

// Local mailbox bridge for STA-100. It deliberately reads the same Claws Mail
// account file that the desktop client uses and talks directly to IMAP/SMTP.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { createRequire } = require('module');

const releaseRoot = path.resolve(__dirname, '..');
// Mail transport dependencies are release-owned. Do not rely on OpenClaw's
// internal dependency graph because pinned OpenClaw versions may legitimately
// remove or change these packages.
const localRequire = createRequire(path.join(releaseRoot, 'runtime', 'sta100-mail-deps', 'package.json'));
const { ImapFlow } = localRequire('imapflow');
const nodemailer = localRequire('nodemailer');
const { simpleParser } = localRequire('mailparser');

function fail(message, code = 1) {
  process.stderr.write(`sta100-mail: ${message}\n`);
  process.exitCode = code;
}

function usage() {
  return `Usage: sta100-mail <command> [options]

Read commands:
  accounts
  folders --account <id>
  list --account <id> [--folder INBOX] [--limit 20] [--query text]
  read --account <id> --uid <uid> [--folder INBOX]

Write commands (all require --confirm):
  send --account <id> --to <address[,address]> --subject <text> --body <text> --confirm
  reply --account <id> --uid <uid> --body <text> [--folder INBOX] --confirm
  forward --account <id> --uid <uid> --to <address[,address]> [--folder INBOX] --confirm
  move --account <id> --uid <uid> --to-folder <folder> [--folder INBOX] --confirm
  copy --account <id> --uid <uid> --to-folder <folder> [--folder INBOX] --confirm
  delete --account <id> --uid <uid> [--folder INBOX] --confirm
  flag --account <id> --uid <uid> --flag <Seen|Flagged> --value <true|false> [--folder INBOX] --confirm

All successful output is JSON. Passwords are never included in output.`;
}

function parseArgs(argv) {
  const [command, ...rest] = argv;
  const options = {};
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    if (!arg.startsWith('--')) throw new Error(`unexpected argument: ${arg}`);
    const key = arg.slice(2);
    if (key === 'confirm') {
      options.confirm = true;
      continue;
    }
    const value = rest[++i];
    if (value === undefined || value.startsWith('--')) throw new Error(`missing value for --${key}`);
    options[key] = value;
  }
  return { command, options };
}

function clawsConfigPath(root = releaseRoot) {
  return path.join(root, 'data', 'claws-mail', 'accountrc');
}

function credentialVaultPath(root = releaseRoot) {
  return path.join(root, 'data', 'claws-mail', 'openclaw-credentials.json');
}

function credentialKeyPath(root = releaseRoot) {
  return path.join(root, 'data', 'claws-mail', 'openclaw-credentials.key');
}

function readCredentialVault(root = releaseRoot) {
  const fallback = { version: 2, accounts: {} };
  const target = credentialVaultPath(root);
  if (!fs.existsSync(target)) return fallback;
  try {
    const parsed = JSON.parse(fs.readFileSync(target, 'utf8'));
    if (parsed?.version === 1 && parsed.accounts && typeof parsed.accounts === 'object') {
      return { version: 1, accounts: Object.fromEntries(Object.entries(parsed.accounts).map(([id, value]) => [id, { source: 'claws-mail', ...value }])) };
    }
    if (parsed?.version !== 2 || parsed.cipher !== 'AES-256-GCM' || !parsed.nonce || !parsed.ciphertext) return fallback;
    const key = Buffer.from(fs.readFileSync(credentialKeyPath(root), 'utf8').trim(), 'base64');
    if (key.length !== 32) throw new Error('mail credential key is invalid');
    const sealed = Buffer.from(parsed.ciphertext, 'base64');
    if (sealed.length <= 16) throw new Error('mail credential ciphertext is invalid');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(parsed.nonce, 'base64'));
    decipher.setAAD(Buffer.from('sta100-mail-credentials-v2'));
    decipher.setAuthTag(sealed.subarray(sealed.length - 16));
    const plaintext = Buffer.concat([decipher.update(sealed.subarray(0, sealed.length - 16)), decipher.final()]);
    const payload = JSON.parse(plaintext.toString('utf8'));
    if (!payload?.accounts || typeof payload.accounts !== 'object') return fallback;
    return { version: 2, accounts: payload.accounts };
  } catch (error) {
    throw new Error(`encrypted mailbox credentials are unavailable: ${error.message}. Open the A100 secure authorization page and authorize again.`);
  }
}

function applyCredentialRecord(account, supplement) {
  if (!supplement || typeof supplement !== 'object') return account;
  if (!account.imap.host && typeof supplement.imapHost === 'string' && supplement.imapHost.trim()) account.imap.host = supplement.imapHost.trim();
  if (Number.isInteger(supplement.imapPort) && supplement.imapPort > 0 && supplement.imapPort < 65536) account.imap.port = supplement.imapPort;
  if (typeof supplement.imapTLS === 'boolean') account.imap.secure = supplement.imapTLS;
  if (typeof supplement.imapStartTLS === 'boolean') account.imap.startTLS = supplement.imapStartTLS;
  if (!account.imap.user && typeof supplement.imapUser === 'string' && supplement.imapUser.trim()) account.imap.user = supplement.imapUser.trim();
  if (typeof supplement.imapPassword === 'string' && supplement.imapPassword.trim()) account.imap.password = supplement.imapPassword.trim();
  if ((!account.imap.mailbox || account.imap.mailbox === 'INBOX') && typeof supplement.mailbox === 'string' && supplement.mailbox.trim()) account.imap.mailbox = supplement.mailbox.trim();
  if (!account.smtp.host && typeof supplement.smtpHost === 'string' && supplement.smtpHost.trim()) account.smtp.host = supplement.smtpHost.trim();
  if (Number.isInteger(supplement.smtpPort) && supplement.smtpPort > 0 && supplement.smtpPort < 65536) account.smtp.port = supplement.smtpPort;
  if (typeof supplement.smtpTLS === 'boolean') account.smtp.secure = supplement.smtpTLS;
  if (typeof supplement.smtpStartTLS === 'boolean') account.smtp.startTLS = supplement.smtpStartTLS;
  if (!account.smtp.user && typeof supplement.smtpUser === 'string' && supplement.smtpUser.trim()) account.smtp.user = supplement.smtpUser.trim();
  if (typeof supplement.smtpPassword === 'string' && supplement.smtpPassword.trim()) account.smtp.password = supplement.smtpPassword.trim();
  return account;
}

function parseAccountFile(source) {
  const sections = [];
  let current;
  for (const rawLine of source.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = rawLine.trim();
    const section = line.match(/^\[Account:\s*(\d+)\]$/i);
    if (section) {
      current = { number: section[1], values: {} };
      sections.push(current);
      continue;
    }
    if (!current || !line || line.startsWith('#') || line.startsWith(';')) continue;
    const delimiter = line.indexOf('=');
    if (delimiter < 1) continue;
    current.values[line.slice(0, delimiter).trim()] = line.slice(delimiter + 1);
  }
  return sections.map(({ number, values }) => {
    const protocol = Number(values.protocol || values.recvtype || 0);
    const imap = protocol === 1 || protocol === 2;
    const imapPort = Number(values.imap_port || 993);
    const smtpPort = Number(values.smtp_port || 25);
    const imapTLS = Number(values.ssl_imap || values.recvssl || 0);
    const smtpTLS = Number(values.ssl_smtp || values.smtpssl || 0);
    const address = values.address || values.email || values.user_id || values.recvuser || '';
    const receiveUser = values.user_id || values.recvuser || address;
    const smtpUser = values.smtp_user_id || values.smtpuser || receiveUser;
    return {
      id: `claws-${number}`,
      number,
      label: values.name || values.account_name || address || `Claws Mail ${number}`,
      address,
      protocol: imap ? 'imap' : 'unsupported',
      imap: {
        host: values.receive_server || values.recvserver || '',
        port: imapPort > 0 ? imapPort : 993,
        secure: imapTLS === 1,
        startTLS: imapTLS === 2,
        user: receiveUser,
        password: values.recvpass || '',
        mailbox: values.imap_directory || 'INBOX',
      },
      smtp: {
        host: values.smtp_server || values.smtpserver || '',
        port: smtpPort > 0 ? smtpPort : 25,
        secure: smtpTLS === 1,
        startTLS: smtpTLS === 2,
        user: smtpUser,
        password: values.smtppass || values.recvpass || '',
      },
      folders: {
        sent: values.sent_folder || '',
        drafts: values.draft_folder || '',
        trash: values.trash_folder || '',
      },
      ready: Boolean(imap && values.receive_server && receiveUser && values.recvpass),
    };
  });
}

function readAccounts(root = releaseRoot) {
  const configPath = clawsConfigPath(root);
  const credentials = readCredentialVault(root).accounts;
  const clawsAccounts = fs.existsSync(configPath) ? parseAccountFile(fs.readFileSync(configPath, 'utf8')) : [];
  const accounts = clawsAccounts.map((account) => {
    const credential = credentials[account.id] || {};
    // Claws Mail owns account/server settings. The A100 vault only supplies
    // the freshly verified secrets that Claws Mail's password store hides.
    applyCredentialRecord(account, {
      imapPassword: credential.imapPassword,
      smtpPassword: credential.smtpPassword,
    });
    account.source = 'claws-mail';
    account.imapReady = Boolean(account.protocol === 'imap' && account.imap.host && account.imap.user && account.imap.password);
    account.smtpReady = Boolean(account.smtp.host && account.smtp.user && account.smtp.password);
    account.ready = account.imapReady && account.smtpReady;
    account.credentialStored = Boolean(credentials[account.id]?.imapPassword || credentials[account.id]?.smtpPassword || account.imap.password || account.smtp.password);
    account.authorizationStatus = account.ready ? 'ready' : 'authorization_required';
    account.lastVerifiedAt = credentials[account.id]?.verifiedAt || '';
    return account;
  });
  return accounts.sort((left, right) => left.id.localeCompare(right.id));
}

function publicAccount(account) {
  return {
    id: account.id,
    source: account.source || 'claws-mail',
    label: account.label,
    address: account.address,
    protocol: account.protocol,
    imap: { host: account.imap.host, port: account.imap.port, secure: account.imap.secure, startTLS: account.imap.startTLS, mailbox: account.imap.mailbox },
    smtp: { host: account.smtp.host, port: account.smtp.port, secure: account.smtp.secure, startTLS: account.smtp.startTLS },
    folders: account.folders,
    imapReady: Boolean(account.imapReady),
    smtpReady: Boolean(account.smtpReady),
    ready: account.ready,
    credentialStored: Boolean(account.credentialStored),
    authorizationStatus: account.authorizationStatus || (account.ready ? 'ready' : 'authorization_required'),
    authorizationUrl: `http://127.0.0.1:${process.env.STA100_WEB_PORT || '18080'}/?mailbox=${encodeURIComponent(account.id)}&authorize=1#apps`,
    lastVerifiedAt: account.lastVerifiedAt || '',
  };
}

function accountFor(id) {
  const account = readAccounts().find((item) => item.id === id);
  if (!account) throw new Error(`mailbox account not found: ${id}. Open the A100 Application Management page to configure a mailbox.`);
  if (account.protocol !== 'imap') throw new Error(`account ${id} is not an IMAP account`);
  if (!account.imapReady) throw new Error(`account ${id} needs secure authorization. Open http://127.0.0.1:${process.env.STA100_WEB_PORT || '18080'}/?mailbox=${encodeURIComponent(id)}&authorize=1#apps and never paste an authorization code into chat.`);
  return account;
}

function required(options, key) {
  const value = String(options[key] || '').trim();
  if (!value) throw new Error(`--${key} is required`);
  return value;
}

function requireConfirmation(options) {
  if (!options.confirm) throw new Error('this write operation requires --confirm after operator confirmation');
}

function mailbox(options, account) {
  return String(options.folder || account.imap.mailbox || 'INBOX').trim() || 'INBOX';
}

function json(value) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

async function withIMAP(account, selectedMailbox, fn) {
  const client = new ImapFlow({
    host: account.imap.host,
    port: account.imap.port,
    secure: account.imap.secure,
    doSTARTTLS: account.imap.startTLS ? true : undefined,
    auth: { user: account.imap.user, pass: account.imap.password },
    logger: false,
    tls: { minVersion: 'TLSv1.2' },
  });
  try {
    await client.connect();
    if (selectedMailbox) await client.mailboxOpen(selectedMailbox);
    return await fn(client);
  } finally {
    if (client.usable) await client.logout();
  }
}

function envelopeSummary(message) {
  return {
    uid: message.uid,
    subject: message.envelope?.subject || '',
    from: (message.envelope?.from || []).map((entry) => ({ name: entry.name || '', address: entry.address || '' })),
    to: (message.envelope?.to || []).map((entry) => ({ name: entry.name || '', address: entry.address || '' })),
    date: message.envelope?.date ? new Date(message.envelope.date).toISOString() : null,
    flags: [...(message.flags || [])],
    size: message.size || 0,
  };
}

async function listMessages(account, options) {
  const folder = mailbox(options, account);
  const limit = Math.max(1, Math.min(100, Number(options.limit || 20)) || 20);
  return await withIMAP(account, folder, async (client) => {
    let ids;
    if (options.query) ids = await client.search({ or: [{ subject: options.query }, { from: options.query }, { to: options.query }, { body: options.query }] }, { uid: true });
    else ids = await client.search({ all: true }, { uid: true });
    ids = (ids || []).slice(-limit).reverse();
    const messages = [];
    for await (const message of client.fetch(ids, { uid: true, envelope: true, flags: true, size: true }, { uid: true })) messages.push(envelopeSummary(message));
    return { account: account.id, folder, messages };
  });
}

async function readMessage(account, options) {
  const folder = mailbox(options, account);
  const uid = required(options, 'uid');
  return await withIMAP(account, folder, async (client) => {
    const message = await client.fetchOne(uid, { uid: true, envelope: true, flags: true, size: true, source: true }, { uid: true });
    if (!message) throw new Error(`message UID ${uid} was not found in ${folder}`);
    const parsed = await simpleParser(message.source);
    return {
      account: account.id,
      folder,
      message: {
        ...envelopeSummary(message),
        messageId: parsed.messageId || '',
        text: parsed.text || '',
        html: parsed.html || false,
        attachments: (parsed.attachments || []).map((entry) => ({ filename: entry.filename || '', contentType: entry.contentType || '', size: entry.size || 0 })),
      },
    };
  });
}

function addresses(value) {
  const result = String(value || '').split(/[;,]/).map((entry) => entry.trim()).filter(Boolean);
  if (!result.length) throw new Error('at least one recipient is required');
  return result;
}

async function send(account, data) {
  if (!account.smtp.host || !account.smtp.user || !account.smtp.password) throw new Error(`account ${account.id} has no saved SMTP authorization code`);
  const transport = nodemailer.createTransport({
    host: account.smtp.host,
    port: account.smtp.port,
    secure: account.smtp.secure,
    requireTLS: account.smtp.startTLS,
    auth: { user: account.smtp.user, pass: account.smtp.password },
    tls: { minVersion: 'TLSv1.2' },
  });
  try {
    const result = await transport.sendMail({ from: account.address || account.smtp.user, ...data });
    return { account: account.id, messageId: result.messageId, accepted: result.accepted || [], rejected: result.rejected || [] };
  } finally {
    transport.close();
  }
}

async function reply(account, options) {
  const original = await readMessage(account, options);
  const message = original.message;
  const recipient = message.from.map((entry) => entry.address).filter(Boolean);
  if (!recipient.length) throw new Error('original message has no reply address');
  return await send(account, {
    to: recipient,
    subject: /^re:/i.test(message.subject) ? message.subject : `Re: ${message.subject}`,
    text: required(options, 'body'),
    inReplyTo: message.messageId || undefined,
    references: message.messageId || undefined,
  });
}

async function forward(account, options) {
  const original = await readMessage(account, options);
  const message = original.message;
  const originalFrom = message.from.map((entry) => entry.address).filter(Boolean).join(', ');
  const text = `\n\n---------- Forwarded message ----------\nFrom: ${originalFrom}\nSubject: ${message.subject}\nDate: ${message.date || ''}\n\n${message.text}`;
  return await send(account, { to: addresses(required(options, 'to')), subject: /^fwd:/i.test(message.subject) ? message.subject : `Fwd: ${message.subject}`, text });
}

async function mutate(account, options, action) {
  const folder = mailbox(options, account);
  const uid = required(options, 'uid');
  return await withIMAP(account, folder, async (client) => {
    let result;
    if (action === 'move') result = await client.messageMove(uid, required(options, 'to-folder'), { uid: true });
    else if (action === 'copy') result = await client.messageCopy(uid, required(options, 'to-folder'), { uid: true });
    else if (action === 'delete') result = await client.messageDelete(uid, { uid: true });
    else {
      const flag = required(options, 'flag').replace(/^\\?/, '\\');
      const value = String(required(options, 'value')).toLowerCase();
      if (value !== 'true' && value !== 'false') throw new Error('--value must be true or false');
      result = value === 'true' ? await client.messageFlagsAdd(uid, [flag], { uid: true }) : await client.messageFlagsRemove(uid, [flag], { uid: true });
    }
    return { account: account.id, folder, action, uid: Number(uid), ok: Boolean(result) };
  });
}

async function main() {
  const { command, options } = parseArgs(process.argv.slice(2));
  if (!command || command === 'help' || command === '--help') return process.stdout.write(`${usage()}\n`);
  if (command === 'accounts') return json({ configPath: clawsConfigPath(), accounts: readAccounts().map(publicAccount) });
  // Himalaya reads this command through backend.auth.cmd / message.send.auth.cmd.
  // Keep it intentionally undocumented: it writes only the requested secret to
  // stdout for the local child process and must never be invoked from chat.
  if (command === 'credential') {
    const account = accountFor(required(options, 'account'));
    const protocol = required(options, 'protocol').toLowerCase();
    const secret = protocol === 'imap' ? account.imap.password : protocol === 'smtp' ? account.smtp.password : '';
    if (!secret) throw new Error(`account ${account.id} has no saved ${protocol.toUpperCase()} authorization`);
    return process.stdout.write(secret);
  }
  const account = accountFor(required(options, 'account'));
  if (command === 'folders') return json({ account: account.id, folders: await withIMAP(account, null, (client) => client.list()) });
  if (command === 'list') return json(await listMessages(account, options));
  if (command === 'read') return json(await readMessage(account, options));
  if (['send', 'reply', 'forward', 'move', 'copy', 'delete', 'flag'].includes(command)) requireConfirmation(options);
  if (command === 'send') return json(await send(account, { to: addresses(required(options, 'to')), subject: required(options, 'subject'), text: required(options, 'body') }));
  if (command === 'reply') return json(await reply(account, options));
  if (command === 'forward') return json(await forward(account, options));
  if (['move', 'copy', 'delete', 'flag'].includes(command)) return json(await mutate(account, options, command));
  throw new Error(`unknown command: ${command}`);
}

if (require.main === module) main().catch((error) => fail(error instanceof Error ? error.message : String(error)));

module.exports = {
  clawsConfigPath,
  credentialVaultPath,
  readCredentialVault,
  parseAccountFile,
  readAccounts,
  publicAccount,
};
