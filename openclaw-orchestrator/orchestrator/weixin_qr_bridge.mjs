import readline from "node:readline";

const modulePath = process.env.OPENCLAW_WEIXIN_CHANNEL_MODULE;
if (!modulePath) throw new Error("OPENCLAW_WEIXIN_CHANNEL_MODULE is required");

const nativeWrite = process.stdout.write.bind(process.stdout);
const emit = (value) => nativeWrite(`${JSON.stringify(value)}\n`);
let capturedOutput = "";

// The official login helper writes terminal progress (and refreshed QR URLs)
// directly to stdout. Keep the bridge protocol as NDJSON and forward only a
// structured QR update when the plugin refreshes the code.
process.stdout.write = (chunk, encoding, callback) => {
  const text = Buffer.isBuffer(chunk) ? chunk.toString() : String(chunk);
  capturedOutput = (capturedOutput + text).slice(-16384);
  // The plugin emits this marker immediately after the QR scan is accepted,
  // while the server is still completing first-time account verification.
  // Forward it so the UI can show progress instead of appearing stuck until
  // loginWithQrWait returns the final bot credentials.
  if (text.includes("正在验证")) {
    emit({ type: "progress", ok: true, message: "微信扫码已确认，正在验证微信登录" });
  }
  const matches = capturedOutput.match(/https?:\/\/[^\s\u001b]+/g);
  const qrUrl = matches?.at(-1)?.replace(/[.,)]+$/, "");
  if (qrUrl) {
    capturedOutput = "";
    emit({ type: "qr", ok: true, qrUrl, message: "Weixin QR code refreshed" });
  }
  if (typeof encoding === "function") encoding();
  if (typeof callback === "function") callback();
  return true;
};

const { weixinPlugin } = await import(modulePath);
const gateway = weixinPlugin?.gateway;
if (!gateway?.loginWithQrStart || !gateway?.loginWithQrWait) {
  throw new Error("The bundled Weixin plugin does not expose its QR login API");
}

const input = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
for await (const line of input) {
  let request;
  try {
    request = JSON.parse(line);
    const accountId = typeof request.account === "string" ? request.account : "default";
    const started = await gateway.loginWithQrStart({
      accountId,
      force: Boolean(request.force),
      verbose: false,
    });
    if (!started?.qrDataUrl) {
      throw new Error(started?.message || "Weixin did not return a scannable QR code");
    }
    emit({
      id: request.id,
      type: "qr",
      ok: true,
      qrUrl: started.qrDataUrl,
      message: started.message,
    });
    const completed = await gateway.loginWithQrWait({
      accountId,
      sessionKey: started.sessionKey,
      timeoutMs: Number(request.timeoutMs) || 480000,
    });
    // The channel wrapper in the bundled plugin currently preserves the
    // human-readable "already connected" message but may omit its internal
    // alreadyConnected flag. Preserve that semantic distinction for A100 so
    // an old binding can never be mistaken for this QR session succeeding.
    const completionMessage = typeof completed?.message === "string" ? completed.message : "";
    const alreadyConnected = completed?.alreadyConnected === true
      || /already connected/i.test(completionMessage)
      || completionMessage.includes("已连接过");
    emit({ id: request.id, type: "complete", ok: true, ...completed, alreadyConnected });
  } catch (error) {
    emit({
      id: request?.id,
      type: "error",
      ok: false,
      message: error instanceof Error ? error.message : String(error),
    });
  }
  break;
}
