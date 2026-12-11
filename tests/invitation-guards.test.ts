import { test } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server/app.js";
import { SurveyService } from "../server/survey.js";
import { Database } from "../server/storage.js";
import { emptyState } from "../server/domain.js";
import { AI } from "../server/ai.js";
import {
  whatsappOfflineMessage,
  communicationConfirmationMessage,
} from "../server/invitation-guards.js";

test("convites bloqueiam WhatsApp desconectado e exigem ciência do desligamento inclusive no reenvio", async () => {
  let state = emptyState();
  let sent = 0;
  const wa = { status: "conectado", qr: null, connect: async () => {} };
  const service = new SurveyService(
    new Database({
      read: async () => structuredClone(state),
      write: async (next) => {
        state = structuredClone(next);
      },
    }),
    {
      ready: () => wa.status === "conectado",
      send: async () => `fake-${++sent}`,
    },
    new AI(false),
  );
  const server = createApp(service, wa, {
    demo: false,
    local: true,
    secret: "i".repeat(40),
    user: "rh",
    password: "invitation-test-password",
    origin: "http://rh.test",
    production: false,
  }).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${(server.address() as any).port}`;
  let cookie = "";
  const post = (url: string, body: unknown) =>
    fetch(base + url, {
      method: "POST",
      headers: {
        origin: "http://rh.test",
        "content-type": "application/json",
        cookie,
      },
      body: JSON.stringify(body),
    });
  try {
    const login = await post("/api/login", {
      user: "rh",
      password: "invitation-test-password",
    });
    cookie = login.headers.get("set-cookie")!.split(";")[0];
    const input = {
      name: "Pessoa fictícia",
      phone: "81999998888",
      key: crypto.randomUUID(),
      context: {
        unit: "DIST PE",
        sector: "TI",
        separationType: "Desligamento pela empresa",
      },
    };
    for (const communicated of [undefined, false]) {
      const response = await post("/api/surveys", { ...input, communicated });
      assert.equal(response.status, 400);
      assert.equal(
        (await response.json()).error,
        communicationConfirmationMessage,
      );
    }
    assert.equal(sent, 0);
    assert.equal(state.surveys.length, 0);
    const created = await post("/api/surveys", {
      ...input,
      communicated: true,
    });
    assert.equal(created.status, 200);
    const survey = await created.json();
    assert.equal(sent, 1);
    const before = structuredClone(state);
    const deniedRestart = await post(`/api/surveys/${survey.id}/restart`, {
      key: crypto.randomUUID(),
    });
    assert.equal(deniedRestart.status, 400);
    assert.deepEqual(state, before);
    wa.status = "desconectado";
    for (const url of [
      "/api/surveys",
      `/api/surveys/${survey.id}/restart`,
      "/api/payroll/fake/send",
    ]) {
      const response = await post(url, {
        ...input,
        key: crypto.randomUUID(),
        communicated: true,
      });
      assert.equal(response.status, 503);
      assert.equal((await response.json()).error, whatsappOfflineMessage);
    }
    assert.equal(sent, 1);
    assert.deepEqual(state, before);
    wa.status = "conectado";
    assert.equal(
      (
        await post(`/api/surveys/${survey.id}/restart`, {
          key: crypto.randomUUID(),
          communicated: true,
        })
      ).status,
      200,
    );
    assert.equal(sent, 2);
    const voluntary = await post("/api/surveys", {
      ...input,
      phone: "81988887777",
      key: crypto.randomUUID(),
      context: { ...input.context, separationType: "Pedido de demissão" },
    });
    assert.equal(voluntary.status, 200);
    assert.equal(sent, 3);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
