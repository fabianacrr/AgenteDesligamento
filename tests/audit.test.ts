import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { AuditTrail } from "../server/audit.js";
import { emptyState, type State } from "../server/domain.js";
import { Database } from "../server/storage.js";
import { SurveyService } from "../server/survey.js";
import { AI } from "../server/ai.js";
import { createApp } from "../server/app.js";

test("auditoria usa a conta autenticada, preserva registros e vincula envio, edição e reenvio", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "rh-audit-"));
  const audit = new AuditTrail(path.join(dir, "audit.jsonl"));
  let state = emptyState();
  const service = new SurveyService(
    new Database({
      read: async () => structuredClone(state),
      write: async (next: State) => {
        state = structuredClone(next);
      },
    }),
    { ready: () => true, send: async () => "fake-wa" },
    new AI(false),
  );
  const app = createApp(
    service,
    { status: "conectado", qr: null, connect: async () => {} },
    {
      demo: true,
      secret: "a".repeat(40),
      user: "rh-teste",
      password: "teste-123456789",
      origin: "http://rh.test",
      production: false,
    },
    undefined,
    undefined,
    undefined,
    audit,
  );
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw Error("address");
  const base = `http://127.0.0.1:${address.port}`;
  try {
    assert.equal((await fetch(base + "/api/surveys")).status, 401);
    const login = await fetch(base + "/api/login", {
      method: "POST",
      headers: { origin: "http://rh.test", "content-type": "application/json" },
      body: JSON.stringify({ user: "rh-teste", password: "teste-123456789" }),
    });
    const cookie = login.headers.get("set-cookie")!.split(";")[0];
    const post = async (url: string, data: unknown) =>
      fetch(base + url, {
        method: "POST",
        headers: {
          origin: "http://rh.test",
          cookie,
          "content-type": "application/json",
        },
        body: JSON.stringify(data),
      });
    const create = await post("/api/surveys", {
      name: "Pessoa fictícia",
      phone: "81999998888",
      key: crypto.randomUUID(),
      account: "pessoa-forjada",
      context: {
        unit: "DIST PE",
        sector: "TI",
        separationType: "Pedido de demissão",
      },
    });
    assert.equal(create.status, 200);
    const survey = await create.json();
    assert.equal(
      (
        await post(`/api/surveys/${survey.id}/context`, {
          unit: "DIST DF",
          sector: "Financeiro",
          separationType: "Desligamento pela empresa",
        })
      ).status,
      200,
    );
    const restart = await post(`/api/surveys/${survey.id}/restart`, {
      key: crypto.randomUUID(),
      communicated: true,
    });
    assert.equal(restart.status, 200);
    const next = await restart.json();
    const detail = await (
      await fetch(base + `/api/surveys/${survey.id}`, { headers: { cookie } })
    ).json();
    assert.ok(
      detail.audit.some(
        (e: any) => e.action === "invitation" && e.phase === "requested",
      ),
    );
    assert.ok(
      detail.audit.some(
        (e: any) => e.action === "organization" && e.phase === "completed",
      ),
    );
    assert.ok(
      detail.audit.some(
        (e: any) =>
          e.action === "resend" &&
          e.phase === "completed" &&
          e.surveyId === next.id,
      ),
    );
    assert.ok(detail.audit.every((e: any) => e.account === "rh-teste"));
    const restored = new AuditTrail(path.join(dir, "audit.jsonl"));
    assert.equal(
      (await restored.list({ surveyId: survey.id })).length,
      detail.audit.length,
    );
    const content = await readFile(path.join(dir, "audit.jsonl"), "utf8");
    assert.doesNotMatch(content, /81999998888|pessoa-forjada|teste-123456789/);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await rm(dir, { recursive: true, force: true });
  }
});
