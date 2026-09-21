#!/usr/bin/env node
'use strict';

// Read-only ARM mailbox diagnostic. Passwords are prompted on the terminal and
// are never logged, written to the result file, or sent to a shell command.
const fs = require('fs');
const path = require('path');
const dns = require('dns').promises;
const readline = require('readline');
const { execFile, execFileSync } = require('child_process');

function option(name, fallback = '') {
  const index = process.argv.indexOf(name);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const scriptRoot = path.resolve(__dirname, '..');
const appRoot = path.resolve(option('--app-root', process.env.APP_ROOT || scriptRoot));
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const outputPath = path.resolve(option('--output', `/tmp/a100-arm-mail-auth-${stamp}.txt`));
const requestedAccount = option('--account-id', process.env.A100_MAIL_ACCOUNT_ID || '');
const noPrompt = process.argv.includes('--no-prompt');
const output = fs.createWriteStream(outputPath, { mode: 0o600 });

function log(message = '') {
  const line = String(message);
  process.stdout.write(`${line}\n`);
  output.write(`${line}\n`);
}

function section(title) {
  log(`\n===== ${title} =====`);
}

function commandVersion(command, args) {
  try {
    return execFileSync(command, args, { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch (error) {
    return `unavailable: ${error.message}`;
  }
}

function parseAccountFile(source) {
  const sections = [];
  let current = null;
  for (const raw of source.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = raw.trim();
    const match = line.match(/^\[Account:\s*(\d+)\]$/i);
    if (match) {
      current = { number: match[1], values: {} };
      sections.push(current);
      continue;
    }
    if (!current || !line || line.startsWith('#') || line.startsWith(';')) continue;
    const equals = line.indexOf('=');
    if (equals > 0) current.values[line.slice(0, equals).trim()] = line.slice(equals + 1).trim();
  }
  return sections.map(({ number, values }) => {
    const imapSecurity = Number(values.ssl_imap || 0);
    const smtpSecurity = Number(values.ssl_smtp || 0);
    const address = values.address || values.email || values.user_id || values.recvuser || '';
    const imapUser = values.user_id || values.recvuser || address;
    const smtpUser = values.smtp_user_id || values.smtpuser || imapUser;
    return {
      id: `claws-${number}`,
      label: values.name || values.account_name || address || `Claws Mail ${number}`,
      address,
      imap: {
        host: values.receive_server || values.recvserver || '',
        port: Number(values.imap_port || 993),
        secure: imapSecurity === 1,
        startTLS: imapSecurity === 2,
        user: imapUser,
        mailbox: values.imap_directory || 'INBOX',
        authMethod: values.imap_auth_method || '0',
      },
      smtp: {
        host: values.smtp_server || values.smtpserver || '',
        port: Number(values.smtp_port || 25),
        secure: smtpSecurity === 1,
        startTLS: smtpSecurity === 2,
        user: smtpUser,
        authMethod: values.smtp_auth_method || '0',
      },
    };
  });
}

function safeAccount(account) {
  return {
    id: account.id,
    label: account.label,
    address: account.address,
    imap: { ...account.imap },
    smtp: { ...account.smtp },
  };
}

function errorInfo(error) {
  if (!error) return null;
  return {
    name: error.name || '',
    code: error.code || '',
    responseCode: error.responseCode || '',
    command: error.command || '',
    message: String(error.message || error).replace(/(password|pass|authorization|auth)\s*[:=]\s*\S+/gi, '$1=[REDACTED]'),
  };
}

function withTimeout(promise, milliseconds) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(Object.assign(new Error(`timeout after ${milliseconds}ms`), { code: 'ETIMEOUT' })), milliseconds)),
  ]);
}

function run(command, args, timeout = 20000) {
  return new Promise((resolve) => {
    execFile(command, args, { encoding: 'utf8', timeout, maxBuffer: 1024 * 1024 }, (error, stdout, stderr) => {
      resolve({ ok: !error, code: error?.code || 0, stdout: stdout.trim(), stderr: stderr.trim() });
    });
  });
}

async function probeTLS(host, port, startTLSProtocol) {
  const args = ['s_client', '-connect', `${host}:${port}`, '-servername', host, '-brief'];
  if (startTLSProtocol) args.push('-starttls', startTLSProtocol);
  const result = await run('openssl', args, 25000);
  const outputText = `${result.stdout}\n${result.stderr}`.replace(/\r/g, '').trim();
  return { ok: result.ok, command: `openssl ${args.join(' ')}`, output: outputText.slice(-4000) };
}

async function lookupHost(host) {
  try {
    return { ok: true, addresses: await dns.lookup(host, { all: true }) };
  } catch (error) {
    return { ok: false, error: errorInfo(error) };
  }
}

async function promptSecret(label) {
  if (noPrompt) return '';
  const tty = '/dev/tty';
  if (!fs.existsSync(tty)) throw new Error('interactive terminal /dev/tty is unavailable; run without --no-prompt on the ARM desktop terminal');
  const inputFd = fs.openSync(tty, 'r');
  const outputFd = fs.openSync(tty, 'w');
  const input = fs.createReadStream(null, { fd: inputFd, autoClose: false });
  const outputStream = fs.createWriteStream(null, { fd: outputFd, autoClose: false });
  const rl = readline.createInterface({ input, output: outputStream });
  try {
    try { execFileSync('stty', ['-echo'], { stdio: [inputFd, outputFd, outputFd] }); } catch {}
    const value = await new Promise((resolve) => rl.question(`${label}: `, resolve));
    outputStream.write('\n');
    return value.trim();
  } finally {
    try { execFileSync('stty', ['echo'], { stdio: [inputFd, outputFd, outputFd] }); } catch {}
    rl.close();
    input.close();
    outputStream.close();
    fs.closeSync(inputFd);
    fs.closeSync(outputFd);
  }
}

async function probeMailbox(account, imapPassword, smtpPassword) {
  const result = { imap: {}, smtp: {} };
  let localRequire;
  try {
    localRequire = require('module').createRequire(path.join(appRoot, 'openclaw', 'package.json'));
  } catch (error) {
    result.runtimeError = `cannot load OpenClaw runtime dependencies: ${error.message}`;
    return result;
  }

  let ImapFlow;
  let nodemailer;
  try {
    ImapFlow = localRequire('imapflow').ImapFlow;
    nodemailer = localRequire('nodemailer');
  } catch (error) {
    result.runtimeError = `cannot load imapflow/nodemailer: ${error.message}`;
    return result;
  }

  const imapStarted = Date.now();
  const client = new ImapFlow({
    host: account.imap.host,
    port: account.imap.port,
    secure: account.imap.secure,
    doSTARTTLS: account.imap.startTLS ? true : undefined,
    auth: { user: account.imap.user, pass: imapPassword },
    logger: false,
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 20000,
    tls: { minVersion: 'TLSv1.2' },
  });
  client.on('error', () => {});
  try {
    await withTimeout(client.connect(), 25000);
    const capabilities = client.serverCapabilities ? [...client.serverCapabilities.keys()] : [];
    await withTimeout(client.mailboxOpen(account.imap.mailbox || 'INBOX'), 15000);
    result.imap = { ok: true, latencyMs: Date.now() - imapStarted, secure: account.imap.secure, startTLS: account.imap.startTLS, capabilities };
  } catch (error) {
    result.imap = { ok: false, latencyMs: Date.now() - imapStarted, error: errorInfo(error) };
  } finally {
    try { if (client.usable) await client.logout(); else client.close(); } catch {}
  }

  const smtpStarted = Date.now();
  const transport = nodemailer.createTransport({
    host: account.smtp.host,
    port: account.smtp.port,
    secure: account.smtp.secure,
    requireTLS: account.smtp.startTLS,
    auth: { user: account.smtp.user, pass: smtpPassword },
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 20000,
    tls: { minVersion: 'TLSv1.2' },
    logger: false,
  });
  try {
    await withTimeout(transport.verify(), 25000);
    result.smtp = { ok: true, latencyMs: Date.now() - smtpStarted, secure: account.smtp.secure, startTLS: account.smtp.startTLS };
  } catch (error) {
    result.smtp = { ok: false, latencyMs: Date.now() - smtpStarted, error: errorInfo(error) };
  } finally {
    transport.close();
  }
  return result;
}

async function fetchJSON(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
    const text = await response.text();
    let body;
    try { body = JSON.parse(text); } catch { body = text.slice(0, 1000); }
    return { ok: response.ok, status: response.status, body };
  } catch (error) {
    return { ok: false, error: errorInfo(error) };
  }
}

async function main() {
  log('===== A100 ARM mailbox authorization diagnostic =====');
  log(`Generated: ${new Date().toISOString()}`);
  log(`Application root: ${appRoot}`);
  log(`Result file: ${outputPath}`);
  section('System');
  log(`uname: ${commandVersion('uname', ['-a'])}`);
  log(`arch: ${commandVersion('uname', ['-m'])}`);
  log(`node: ${process.version}`);
  log(`openssl: ${commandVersion('openssl', ['version'])}`);

  section('A100 runtime');
  for (const file of [
    path.join(appRoot, 'data', 'claws-mail', 'accountrc'),
    path.join(appRoot, 'data', 'claws-mail', 'openclaw-credentials.json'),
    path.join(appRoot, 'data', 'claws-mail', 'openclaw-credentials.key'),
    path.join(appRoot, 'openclaw', 'package.json'),
  ]) {
    try {
      const stat = fs.statSync(file);
      log(`${file}: ${stat.mode.toString(8).slice(-4)} ${stat.uid}:${stat.gid} ${stat.size} bytes`);
    } catch (error) {
      log(`${file}: missing (${error.code || error.message})`);
    }
  }
  log(JSON.stringify({ health: await fetchJSON('http://127.0.0.1:18080/api/health'), mailboxes: await fetchJSON('http://127.0.0.1:18080/api/v1/email/mailboxes') }, null, 2));

  const configPath = path.join(appRoot, 'data', 'claws-mail', 'accountrc');
  let accounts = [];
  try { accounts = parseAccountFile(fs.readFileSync(configPath, 'utf8')); } catch (error) {
    log(`Cannot read accountrc: ${error.message}`);
  }
  section('Claws Mail non-secret configuration');
  log(`Configuration file: ${configPath}`);
  log(JSON.stringify(accounts.map(safeAccount), null, 2));
  const account = accounts.find((item) => item.id === requestedAccount || item.address.toLowerCase() === requestedAccount.toLowerCase()) || accounts[0];
  if (!account) throw new Error('no Claws Mail account found in data/claws-mail/accountrc');
  log(`Selected account: ${account.id} (${account.address || account.label})`);

  section('DNS');
  log(JSON.stringify({ imap: await lookupHost(account.imap.host), smtp: await lookupHost(account.smtp.host) }, null, 2));
  section('TLS and port probes');
  const imapTLS = await probeTLS(account.imap.host, account.imap.port, account.imap.startTLS ? 'imap' : '');
  const smtpTLS = await probeTLS(account.smtp.host, account.smtp.port, account.smtp.startTLS ? 'smtp' : '');
  log(JSON.stringify({ imap: imapTLS, smtp: smtpTLS }, null, 2));

  if (noPrompt) {
    log('Credentials were not entered because --no-prompt was supplied. Runtime login verification skipped.');
  } else {
    section('Runtime client verification');
    log('The next values are read only in memory and are never written to this result file.');
    const imapPassword = await promptSecret(`IMAP authorization code/app password for ${account.imap.user}`);
    const same = (await promptSecret('Use the same credential for SMTP? [Y/n]')).toLowerCase() !== 'n';
    const smtpPassword = same ? imapPassword : await promptSecret(`SMTP authorization code/app password for ${account.smtp.user}`);
    const runtime = await probeMailbox(account, imapPassword, smtpPassword);
    log(JSON.stringify(runtime, null, 2));
    log(`Credentials entered: IMAP=${imapPassword ? 'yes' : 'no'}, SMTP=${smtpPassword ? 'yes' : 'no'}`);
    if (!runtime.imap?.ok || !runtime.smtp?.ok) {
      log('Diagnosis: Claws Mail account settings may be valid, but A100/OpenClaw runtime authentication did not pass. Compare the server capabilities and TLS mode above; this runtime uses IMAP LOGIN through imapflow and SMTP AUTH PLAIN through nodemailer.');
    } else {
      log('Diagnosis: A100/OpenClaw runtime IMAP and SMTP verification passed. Retry the A100 secure authorization page; if it still fails, inspect the API response and data/claws-mail permissions.');
    }
  }
  section('Summary');
  log('No password, authorization code, credential file contents, or secret environment value was written to the result file.');
  log(`Diagnostic result: ${outputPath}`);
}

main().catch((error) => {
  log(`FATAL: ${error.message}`);
  process.exitCode = 1;
}).finally(() => output.end());
