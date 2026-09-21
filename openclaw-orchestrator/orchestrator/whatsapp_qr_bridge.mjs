import readline from "node:readline";

const modulePath = process.env.OPENCLAW_WHATSAPP_LOGIN_API;
if (!modulePath) throw new Error("OPENCLAW_WHATSAPP_LOGIN_API is required");
const api = await import(modulePath);
const runtime = { log() {}, error() {} };

const input = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
for await (const line of input) {
  let request;
  try {
    request = JSON.parse(line);
    const accountId = typeof request.account === "string" ? request.account : "default";
    const result = request.action === "wait"
      ? await api.waitForWebLogin({
          accountId,
          timeoutMs: Number(request.timeoutMs) || 3000,
          currentQrDataUrl: typeof request.currentQrDataUrl === "string" ? request.currentQrDataUrl : undefined,
          runtime,
        })
      : await api.startWebLoginWithQr({
          accountId,
          timeoutMs: Number(request.timeoutMs) || 30000,
          force: Boolean(request.force),
          runtime,
        });
    process.stdout.write(JSON.stringify({ id: request.id, ok: true, ...result }) + "\n");
  } catch (error) {
    process.stdout.write(JSON.stringify({
      id: request?.id,
      ok: false,
      message: error instanceof Error ? error.message : String(error),
    }) + "\n");
  }
}
