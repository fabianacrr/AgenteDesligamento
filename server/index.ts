import "dotenv/config";
import path from "node:path";
import express from "express";
import { mkdir, open, unlink, readFile } from "node:fs/promises";
import { Database } from "./storage.js";
import { appMode, runtimeStorage } from "./runtime.js";
import { AI } from "./ai.js";
import { SurveyService } from "./survey.js";
import { WhatsApp, DemoWhatsApp } from "./whatsapp.js";
import { DurableInbox } from "./inbox.js";
import { createApp } from "./app.js";
import { DashboardSummarizer } from "./dashboard-summary.js";
import { PayrollQueue } from "./payroll.js";
import { AuditTrail } from "./audit.js";
import { Users } from "./users.js";
const mode = appMode(process.env.APP_MODE);
const demo = mode === "demo";
const local = mode === "local";
if (
  !process.env.RH_PASSWORD ||
  process.env.RH_PASSWORD.length < 12 ||
  !process.env.SESSION_SECRET ||
  process.env.SESSION_SECRET.length < 32
)
  throw Error("Configure RH_PASSWORD (12+ caracteres) e SESSION_SECRET (32+).");
if (mode === "real" && !process.env.GOOGLE_SHEET_ID)
  throw Error("Configure GOOGLE_SHEET_ID.");
process.umask(0o077);
const dir = path.resolve(process.env.DATA_DIR || ".data");
await mkdir(dir, { recursive: true, mode: 0o700 });
const lock = path.join(dir, "backend.lock");
try {
  await open(lock, "wx").then(async (f) => {
    await f.writeFile(String(process.pid));
    await f.close();
  });
} catch {
  const pid = Number(await readFile(lock, "utf8"));
  let alive = true;
  try {
    process.kill(pid, 0);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ESRCH") alive = false;
  }
  if (alive) throw Error("Já existe uma instância em execução neste DATA_DIR.");
  await unlink(lock);
  const f = await open(lock, "wx");
  await f.writeFile(String(process.pid));
  await f.close();
}
const storage = await runtimeStorage(mode, dir, process.env.GOOGLE_SHEET_ID);
const db = new Database(storage),
  wa = demo ? new DemoWhatsApp() : new WhatsApp(),
  service = new SurveyService(db, wa, new AI(!demo));
const inbox = new DurableInbox(
  path.join(dir, demo ? "demo-inbox" : local ? "local-inbox" : "inbox"),
  (id, p, text, defer) => service.receive(id, p, text, defer),
);
if (wa instanceof WhatsApp) {
  wa.onText = (id, p, text, defer) => inbox.accept(id, p, text, defer);
  wa.onDelivery = (id, status) => service.delivery(id, status);
}
// Recovery preserves pending sends; restoring the transport never dispatches them.
await service.recover();
const summarizer = new DashboardSummarizer({
  enabled: !demo && process.env.DASHBOARD_AI_ENABLED !== "false",
  apiKey: process.env.OPENAI_API_KEY,
  model: process.env.OPENAI_SUMMARY_MODEL,
  cacheFile: path.join(dir, `${mode}-dashboard-summary.json`),
});
const audit = new AuditTrail(
  path.join(dir, demo ? "demo-audit.jsonl" : "audit.jsonl"),
);
const app = createApp(
  service,
  wa,
  {
    demo,
    local,
    secret: process.env.SESSION_SECRET!,
    user: process.env.RH_USER || "rh",
    password: process.env.RH_PASSWORD!,
    origin: process.env.APP_ORIGIN || "http://localhost:5173",
    production: process.env.NODE_ENV === "production",
  },
  inbox,
  summarizer,
  await (async () => {
    const payroll = new PayrollQueue(dir, service, audit);
    await payroll.init();
    return payroll;
  })(),
  audit,
  await Users.open(
    path.join(dir, demo ? "demo-users.json" : "users.json"),
    process.env.RH_EMAIL_DOMAIN || "magnumtires.com.br",
  ),
);
app.use(express.static(path.resolve("dist/client")));
app.get("*", (_req, res) =>
  res.sendFile(path.resolve("dist/client/index.html")),
);
const server = app.listen(Number(process.env.PORT || 3001), "0.0.0.0", () =>
  console.log(
    `Escuta de Saída: porta ${process.env.PORT || 3001}; modo ${demo ? "DEMONSTRAÇÃO" : local ? "TESTE LOCAL / WHATSAPP REAL" : "REAL"}`,
  ),
);
if (wa instanceof WhatsApp)
  void wa.restore().catch(() => {
    wa.status = "não foi possível restaurar a sessão; clique em Conectar";
    console.error("Falha ao acessar a sessão salva do WhatsApp.");
  });
let shuttingDown = false;
for (const signal of ["SIGTERM", "SIGINT"] as const)
  process.on(signal, () => {
    if (shuttingDown) return;
    shuttingDown = true;
    const closeTransport =
      wa instanceof WhatsApp
        ? wa
            .close()
            .catch(() =>
              console.error(
                "Encerramento da conexão WhatsApp sem confirmação.",
              ),
            )
        : Promise.resolve();
    server.close(async () => {
      await closeTransport;
      try {
        await unlink(lock);
      } finally {
        process.exit(0);
      }
    });
    setTimeout(() => process.exit(1), 30000).unref();
  });
