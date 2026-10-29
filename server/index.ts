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
if (wa instanceof WhatsApp)
  wa.onText = (id, p, text, defer) => inbox.accept(id, p, text, defer);
// No automatic dispatch or reconnect on startup; recovery preserves pending sends.
await service.recover();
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
for (const signal of ["SIGTERM", "SIGINT"] as const)
  process.on(signal, () => {
    server.close(async () => {
      if (wa instanceof WhatsApp && wa.client) await wa.client.close();
      await unlink(lock);
      process.exit(0);
    });
  });
