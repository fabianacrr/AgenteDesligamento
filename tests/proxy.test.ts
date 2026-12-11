import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { createServer, loadConfigFromFile } from "vite";
import { createApp } from "../server/app.js";
import { SurveyService } from "../server/survey.js";
import { Database } from "../server/storage.js";
import { emptyState } from "../server/domain.js";
import { AI } from "../server/ai.js";

test(
  "proxy Vite preserva a origem na porta dinâmica e mantém autenticação e rejeição de sites externos",
  { timeout: 20000 },
  async () => {
    const service = new SurveyService(
      new Database({
        read: async () => emptyState(),
        write: async () => {
          throw Error("Este teste não deve gravar dados.");
        },
      }),
      {
        ready: () => false,
        send: async () => {
          throw Error("Este teste não deve enviar mensagens.");
        },
      },
      new AI(false),
    );
    const app = createApp(
      service,
      { status: "desconectado", qr: null, connect: async () => {} },
      {
        demo: false,
        local: true,
        secret: "s".repeat(32),
        user: "rh",
        password: "senha-proxy-teste-123",
        origin: "http://localhost:5173",
        production: false,
      },
    );
    const backend = app.listen(0, "127.0.0.1");
    await new Promise<void>((r) => backend.once("listening", r));
    let frontend: Awaited<ReturnType<typeof createServer>> | undefined;
    try {
      const loaded = await loadConfigFromFile(
        { command: "serve", mode: "test" },
        path.resolve("vite.config.ts"),
      );
      assert.ok(loaded);
      const existing = loaded.config.server!.proxy!["/api/"];
      const target = `http://127.0.0.1:${(backend.address() as any).port}`;
      frontend = await createServer({
        ...loaded.config,
        configFile: false,
        logLevel: "silent",
        server: {
          ...loaded.config.server,
          host: "127.0.0.1",
          port: 0,
          proxy: {
            "/api/":
              typeof existing === "string" ? target : { ...existing, target },
          },
        },
      });
      await frontend.listen();
      const origin = `http://127.0.0.1:${(frontend.httpServer!.address() as any).port}`;
      const headers = { origin, "Content-Type": "application/json" };
      const wrong = await fetch(origin + "/api/login", {
        method: "POST",
        headers,
        body: JSON.stringify({ user: "rh", password: "errada" }),
      });
      assert.equal(wrong.status, 401);
      const login = await fetch(origin + "/api/login", {
        method: "POST",
        headers,
        body: JSON.stringify({ user: "rh", password: "senha-proxy-teste-123" }),
      });
      assert.equal(login.status, 200);
      const cookie = login.headers.get("set-cookie")!.split(";")[0];
      assert.equal(
        (await fetch(origin + "/api/session", { headers: { cookie } })).status,
        200,
      );
      const blocked = await fetch(origin + "/api/login", {
        method: "POST",
        headers: { ...headers, origin: "https://site-externo.example" },
        body: "{}",
      });
      assert.equal(blocked.status, 403);
    } finally {
      await frontend?.close();
      backend.closeAllConnections();
      await new Promise<void>((r) => backend.close(() => r()));
    }
  },
);
