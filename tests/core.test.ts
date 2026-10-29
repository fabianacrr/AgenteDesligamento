import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { Database, FileStorage, type Storage } from "../server/storage.js";
import { emptyState, phone, categories, type State } from "../server/domain.js";
import { SurveyService, type Transport } from "../server/survey.js";
import { AI } from "../server/ai.js";
import { metrics } from "../server/metrics.js";
import { createApp } from "../server/app.js";
delete process.env.AI_API_KEY;
delete process.env.AI_MODEL;
class Memory implements Storage {
  state = emptyState();
  fail = false;
  async read() {
    return structuredClone(this.state);
  }
  async write(s: State) {
    if (this.fail) throw Error("storage down");
    this.state = structuredClone(s);
  }
}
class MockWA implements Transport {
  sent: string[] = [];
  fail = false;
  online = true;
  ready() {
    return this.online;
  }
  async send(_to: string, text: string) {
    if (this.fail) throw Error("timeout");
    this.sent.push(text);
    return "wa-" + this.sent.length;
  }
}
function fixture() {
  const storage = new Memory(),
    wa = new MockWA(),
    db = new Database(storage),
    service = new SurveyService(db, wa, new AI());
  return { storage, wa, db, service };
}
const create = (s: SurveyService) =>
  s.create("Pessoa Teste", "81999998888", crypto.randomUUID());
test("normaliza e rejeita telefones inválidos", () => {
  assert.equal(phone("(81) 99999-8888"), "5581999998888");
  assert.equal(phone("+55 81 99999-8888"), "5581999998888");
  assert.throws(() => phone("123"));
});
test("três perguntas, números, não na pergunta 2 e pular na pergunta 3", async () => {
  const { service, storage, wa } = fixture();
  await create(service);
  assert.match(wa.sent[0], /Olá, Pessoa Teste/);
  assert.match(wa.sent[0], /1\. Qual/);
  await service.receive("m1", "5581999998888", "1");
  await service.receive("m2", "5581999998888", "não");
  await service.receive("m3", "5581999998888", "pular");
  const s = storage.state.surveys[0];
  assert.equal(s.status, "concluída");
  assert.equal(s.main, categories[0]);
  assert.equal(s.additional, null);
  assert.deepEqual(s.answers, ["1", "não", "pular"]);
  assert.equal(s.question, 3);
  assert.equal(wa.sent.length, 4);
});
test("números 1 a 7 usam regra sem IA", async () => {
  const ai = new AI();
  for (let i = 1; i <= 7; i++)
    assert.deepEqual(await ai.classify(String(i)), {
      category: categories[i - 1],
      review: false,
    });
});
test("indisponibilidade da IA mantém texto e segue para revisão", async () => {
  const { service, storage } = fixture();
  await create(service);
  await service.receive(
    "m1",
    "5581999998888",
    "Não tinha oportunidade de crescer",
  );
  assert.equal(
    storage.state.surveys[0].answers[0],
    "Não tinha oportunidade de crescer",
  );
  assert.equal(storage.state.surveys[0].main, null);
  assert.equal(storage.state.surveys[0].review, true);
  assert.equal(storage.state.surveys[0].question, 1);
});
test("recusa encerra e não insiste", async () => {
  const { service, storage, wa } = fixture();
  await create(service);
  await service.receive("m1", "5581999998888", "Não quero participar");
  await service.receive("m2", "5581999998888", "oi");
  assert.equal(storage.state.surveys[0].status, "recusada");
  assert.equal(wa.sent.length, 2);
});
test("pedido por atendente encerra a pesquisa sem abrir atendimento", async () => {
  const { service, storage, wa } = fixture();
  await create(service);
  await service.receive("m1", "5581999998888", "Quero falar com o RH");
  assert.equal(storage.state.surveys[0].human, false);
  assert.equal(storage.state.surveys[0].status, "encerrada");
  assert.match(wa.sent[1], /pesquisa foi encerrada/i);
  assert.doesNotMatch(wa.sent[1], /pedido|atendimento|encaminha/i);
  const count = wa.sent.length;
  await service.receive("after-close", "5581999998888", "oi");
  assert.equal(wa.sent.length, count);
  assert.doesNotMatch(wa.sent[1], /minutos|horas/);
});
test("deduplicação, clique repetido e ordem concorrente", async () => {
  const { service, storage, wa } = fixture();
  const key = crypto.randomUUID();
  await Promise.all([
    service.create("Teste", "81999998888", key),
    service.create("Teste", "81999998888", key),
  ]);
  assert.equal(wa.sent.length, 1);
  await Promise.all([
    service.receive("m1", "5581999998888", "2"),
    service.receive("m1", "5581999998888", "2"),
    service.receive("m2", "5581999998888", "6"),
  ]);
  assert.deepEqual(storage.state.surveys[0].answers, ["2", "6"]);
  assert.equal(wa.sent.length, 3);
  await assert.rejects(create(service), /ativa/);
});
test("contato sem pesquisa não recebe resposta", async () => {
  const { service, wa } = fixture();
  await service.receive("m", "5581999998888", "1");
  assert.equal(wa.sent.length, 0);
});
test("falha ao gravar não avança nem envia próxima pergunta", async () => {
  const { service, storage, wa } = fixture();
  await create(service);
  storage.fail = true;
  await assert.rejects(service.receive("m1", "5581999998888", "1"));
  assert.equal(storage.state.surveys[0].question, 0);
  assert.equal(wa.sent.length, 1);
  storage.fail = false;
  await service.receive("m1", "5581999998888", "1");
  assert.equal(storage.state.surveys[0].question, 1);
});
test("retoma andamento persistido após nova instância sem disparo automático", async () => {
  const dir = await mkdtemp(tmpdir() + "/escuta-test-");
  try {
    const file = dir + "/demo.json",
      wa = new MockWA();
    let s = new SurveyService(
      new Database(new FileStorage(file)),
      wa,
      new AI(),
    );
    await create(s);
    await s.receive("m1", "5581999998888", "3");
    s = new SurveyService(new Database(new FileStorage(file)), wa, new AI());
    await s.recover();
    assert.equal(wa.sent.length, 2);
    await s.receive("m2", "5581999998888", "não");
    await s.receive("m3", "5581999998888", "pular");
    const state = await new FileStorage(file).read();
    assert.equal(state.surveys[0].status, "concluída");
  } finally {
    await rm(dir, { recursive: true });
  }
});
test("envio incerto não é reenviado na recuperação", async () => {
  const { service, storage, wa } = fixture();
  wa.fail = true;
  await create(service);
  assert.equal(storage.state.surveys[0].sendStatus, "incerto");
  wa.fail = false;
  await service.recover();
  assert.equal(wa.sent.length, 0);
  const e = storage.state.messages[0];
  await assert.rejects(service.resolve(e.id, "retry"), /Confira/);
  await service.resolve(e.id, "confirm", true);
  assert.equal(storage.state.surveys[0].sendStatus, "enviada");
});
test("indicadores usam mesma coorte por envio e protegem divisão por zero", async () => {
  const { service, storage } = fixture();
  await create(service);
  await service.receive("m1", "5581999998888", "1");
  await service.receive("m2", "5581999998888", "não");
  await service.receive("m3", "5581999998888", "pular");
  storage.state.surveys[0].sentAt = "2026-09-30T12:00:00Z";
  storage.state.surveys[0].completedAt = "2026-10-01T12:00:00Z";
  const september = metrics(storage.state.surveys, "2026-09-01", "2026-09-30");
  assert.equal(september.participation, 100);
  const october = metrics(storage.state.surveys, "2026-10-01", "2026-10-31");
  assert.equal(october.sent, 0);
  assert.equal(october.completed, 0);
  assert.equal(october.participation, 0);
  assert.equal(september.mainBase, 1);
  assert.equal(september.additionalBase, 0);
});
test("autenticação protege todas as rotas e verifica origem de mutações", async () => {
  const { service } = fixture();
  const app = createApp(
    service,
    { status: "demo", qr: null, connect: async () => {} },
    {
      demo: true,
      secret: "s".repeat(32),
      user: "rh",
      password: "senha-teste-123",
      origin: "http://localhost:5173",
      production: false,
    },
  );
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", () => r()));
  const base = `http://127.0.0.1:${(server.address() as any).port}/api`;
  try {
    for (const route of [
      "/surveys",
      "/dashboard",
      "/settings",
      "/session",
      "/surveys/qualquer",
    ])
      assert.equal((await fetch(base + route)).status, 401);
    assert.equal(
      (
        await fetch(base + "/whatsapp/connect", {
          method: "POST",
          headers: { origin: "http://localhost:5173" },
        })
      ).status,
      401,
    );
    assert.equal(
      (
        await fetch(base + "/login", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            origin: "https://outro.local",
          },
          body: JSON.stringify({ user: "rh", password: "senha-teste-123" }),
        })
      ).status,
      403,
    );
    const login = await fetch(base + "/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        origin: "http://localhost:5173",
      },
      body: JSON.stringify({ user: "rh", password: "senha-teste-123" }),
    });
    assert.equal(login.status, 200);
    const cookie = login.headers.get("set-cookie")!;
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Strict/);
    assert.equal(
      (await fetch(base + "/surveys", { headers: { cookie } })).status,
      200,
    );
  } finally {
    server.closeAllConnections();
    await new Promise<void>((r) => server.close(() => r()));
  }
});

test("inbox durável preserva mensagem durante falha e permite recuperação explícita", async () => {
  const { DurableInbox } = await import("../server/inbox.js");
  const { service, storage } = fixture();
  const dir = await mkdtemp(tmpdir() + "/escuta-inbox-");
  try {
    await create(service);
    const inbox = new DurableInbox(dir, (id, p, text) =>
      service.receive(id, p, text),
    );
    storage.fail = true;
    await assert.rejects(inbox.accept("m-durable", "5581999998888", "2"));
    assert.equal(await inbox.count(), 1);
    storage.fail = false;
    const restarted = new DurableInbox(dir, (id, p, text) =>
      service.receive(id, p, text),
    );
    await restarted.retry("5581999998888");
    assert.equal(await restarted.count(), 0);
    assert.deepEqual(storage.state.surveys[0].answers, ["2"]);
  } finally {
    await rm(dir, { recursive: true });
  }
});

test("recuperação não despacha inbox ou mensagens pendentes no boot", async () => {
  const { service, storage, wa } = fixture();
  await create(service);
  storage.state.messages.push({
    id: "saved-inbox",
    surveyId: storage.state.surveys[0].id,
    direction: "in",
    text: "3",
    status: "pending",
    createdAt: new Date().toISOString(),
  });
  await service.recover();
  assert.equal(wa.sent.length, 1);
  assert.equal(storage.state.surveys[0].question, 0);
  await service.retryInbox(storage.state.surveys[0].id);
  assert.equal(wa.sent.length, 2);
  assert.equal(storage.state.surveys[0].main, categories[2]);
});

test("falha no envio de pergunta mantém resposta salva e bloqueia próximo avanço", async () => {
  const { service, storage, wa } = fixture();
  await create(service);
  wa.fail = true;
  await service.receive("m1", "5581999998888", "1");
  assert.deepEqual(storage.state.surveys[0].answers, ["1"]);
  assert.equal(storage.state.surveys[0].question, 1);
  await service.receive("m2", "5581999998888", "não");
  assert.equal(storage.state.surveys[0].question, 1);
  wa.fail = false;
  const uncertain = storage.state.messages.find(
    (e) => e.status === "uncertain",
  )!;
  await service.resolve(uncertain.id, "retry", true);
  assert.equal(storage.state.surveys[0].question, 2);
});

test("identificação brasileira com nono dígito e ID legado é equivalente", async () => {
  const { service, storage } = fixture();
  await create(service);
  await service.receive("legacy", "558199998888", "1");
  assert.equal(storage.state.surveys[0].question, 1);
});

test("AI valida esquema, rejeita categorias inventadas e marca ambiguidade", async () => {
  const originalFetch = globalThis.fetch;
  process.env.AI_API_KEY = "fake-test-only";
  process.env.AI_MODEL = "fake-model";
  try {
    const ai = new AI();
    let sent: any;
    globalThis.fetch = async (_url, options) => {
      sent = JSON.parse(options!.body as string);
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  category: "Crescimento profissional",
                  ambiguous: false,
                }),
              },
            },
          ],
        }),
      );
    };
    assert.deepEqual(await ai.classify("Não tinha oportunidade de crescer"), {
      category: "Crescimento profissional",
      review: false,
    });
    assert.equal(sent.messages[1].content, "Não tinha oportunidade de crescer");
    assert.doesNotMatch(JSON.stringify(sent), /Pessoa Teste|5581/);
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: '{"category":"inventado","ambiguous":false}',
              },
            },
          ],
        }),
      );
    assert.deepEqual(await ai.classify("texto"), {
      category: null,
      review: true,
    });
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: { content: '{"category":"Liderança","ambiguous":true}' },
            },
          ],
        }),
      );
    assert.deepEqual(await ai.classify("ambíguo"), {
      category: null,
      review: true,
    });
  } finally {
    globalThis.fetch = originalFetch;
    delete process.env.AI_API_KEY;
    delete process.env.AI_MODEL;
  }
});

test("Sheets atualiza por ID mesmo após reordenação e usa RAW", async () => {
  const { SheetsStorage } = await import("../server/storage.js");
  const { service, storage } = fixture();
  await create(service);
  const record = storage.state.surveys[0];
  let payload: any;
  const sheets = new SheetsStorage("fake-sheet");
  (sheets as any).auth = {
    getClient: async () => ({
      request: async (options: any) => {
        if (options.method === "GET")
          return {
            data: {
              valueRanges: [
                {
                  values: [
                    ["id", "dados_json"],
                    ["outro", "{}"],
                    [record.id, "{}"],
                  ],
                },
                { values: [] },
                { values: [["opening", "antes"]] },
              ],
            },
          };
        payload = options.data;
        return { data: {} };
      },
    }),
  };
  await sheets.write(storage.state);
  const surveyUpdate = payload.data.find((d: any) =>
    d.range.startsWith("Pesquisas!A3:"),
  );
  assert.equal(surveyUpdate.range, "Pesquisas!A3:V3");
  assert.equal(surveyUpdate.values[0][0], record.id);
  assert.equal(payload.valueInputOption, "RAW");
});

test("histórico recebido ao reconectar é persistido sem disparo retroativo", async () => {
  const { service, storage, wa } = fixture();
  await create(service);
  await service.receive("old-message", "5581999998888", "3", true);
  assert.equal(wa.sent.length, 1);
  assert.equal(storage.state.surveys[0].question, 0);
  await service.recover();
  assert.equal(wa.sent.length, 1);
  await service.retryInbox(storage.state.surveys[0].id);
  assert.equal(storage.state.surveys[0].main, categories[2]);
});

test("texto sobre tratamento humano e não querer culpar não encerra pesquisa", async () => {
  const { service, storage } = fixture();
  await create(service);
  await service.receive(
    "intent",
    "5581999998888",
    "Não quero culpar ninguém, mas faltou um tratamento humano",
  );
  assert.equal(storage.state.surveys[0].human, false);
  assert.equal(storage.state.surveys[0].status, "em andamento");
});

test("adaptador WPPConnect verifica destinatário e confirma somente ID retornado", async () => {
  const { WhatsApp } = await import("../server/whatsapp.js");
  const wa = new WhatsApp();
  const calls: string[] = [];
  wa.status = "conectado";
  wa.client = {
    checkNumberStatus: async (to: string) => {
      calls.push(to);
      return {
        numberExists: true,
        canReceiveMessage: true,
        id: { _serialized: "558199998888@c.us" },
      };
    },
    sendText: async (to: string, text: string) => {
      calls.push(to, text);
      return { id: "confirmed-id" };
    },
  } as any;
  assert.equal(
    await wa.send("5581999998888", "mensagem de teste"),
    "confirmed-id",
  );
  assert.deepEqual(calls, [
    "5581999998888@c.us",
    "558199998888@c.us",
    "mensagem de teste",
  ]);
  wa.client = {
    checkNumberStatus: async () => ({ numberExists: false }),
  } as any;
  await assert.rejects(wa.send("5581999998888", "não enviar"), /validar/);
});

test("demonstração não chama IA externa mesmo com credenciais presentes", async () => {
  process.env.AI_API_KEY = "fake";
  process.env.AI_MODEL = "fake";
  try {
    assert.deepEqual(await new AI(false).classify("salário baixo"), {
      category: null,
      review: true,
    });
  } finally {
    delete process.env.AI_API_KEY;
    delete process.env.AI_MODEL;
  }
});

test("teste local funciona sem Google e preserva pesquisas separado da demonstração", async () => {
  const { appMode, runtimeStorage } = await import("../server/runtime.js");
  const dir = await mkdtemp(tmpdir() + "/escuta-local-");
  try {
    assert.equal(appMode("local"), "local");
    assert.throws(() => appMode("desconhecido"));
    await assert.rejects(runtimeStorage("real", dir), /GOOGLE_SHEET_ID/);
    const storage = await runtimeStorage("local", dir);
    const wa = new MockWA();
    let service = new SurveyService(new Database(storage), wa, new AI(false));
    await create(service);
    await service.receive("local1", "5581999998888", "2");
    service = new SurveyService(
      new Database(await runtimeStorage("local", dir)),
      wa,
      new AI(false),
    );
    await service.recover();
    await service.receive("local2", "5581999998888", "não");
    await service.receive("local3", "5581999998888", "pular");
    assert.equal((await storage.read()).surveys[0].status, "concluída");
    assert.equal(
      (await (await runtimeStorage("demo", dir)).read()).surveys.length,
      0,
    );
  } finally {
    await rm(dir, { recursive: true });
  }
});

test("teste local protege QR, permite conectar e não oferece simulação de respostas", async () => {
  const { service } = fixture();
  let connected = 0;
  const wa = {
    status: "aguardando QR Code",
    qr: "data:image/png;base64,qr-apenas-de-teste",
    connect: async () => {
      connected++;
    },
  };
  const app = createApp(service, wa, {
    demo: false,
    local: true,
    secret: "s".repeat(32),
    user: "rh",
    password: "senha-teste-123",
    origin: "http://localhost:5173",
    production: false,
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", r));
  const base = `http://127.0.0.1:${(server.address() as any).port}/api`;
  try {
    assert.equal((await fetch(base + "/settings")).status, 401);
    const login = await fetch(base + "/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        origin: "http://localhost:5173",
      },
      body: JSON.stringify({ user: "rh", password: "senha-teste-123" }),
    });
    const cookie = login.headers.get("set-cookie")!;
    const headers = { cookie, origin: "http://localhost:5173" };
    const session = (await (
      await fetch(base + "/session", { headers })
    ).json()) as any;
    assert.deepEqual(session, {
      demo: false,
      local: true,
    });
    const settings = (await (
      await fetch(base + "/settings", { headers })
    ).json()) as any;
    assert.equal(settings.qr, wa.qr);
    assert.equal(settings.local, true);
    assert.equal(
      (await fetch(base + "/whatsapp/connect", { method: "POST", headers }))
        .status,
      200,
    );
    assert.equal(connected, 1);
    assert.equal(
      (
        await fetch(base + "/demo/inexistente/reply", {
          method: "POST",
          headers,
        })
      ).status,
      404,
    );
  } finally {
    server.closeAllConnections();
    await new Promise<void>((r) => server.close(() => r()));
  }
});

test("dashboard valida datas, atualiza sob demanda e identifica cache indisponível", async () => {
  const { service, storage } = fixture();
  await create(service);
  const app = createApp(
    service,
    { status: "demo", qr: null, connect: async () => {} },
    {
      demo: true,
      secret: "s".repeat(32),
      user: "rh",
      password: "senha-teste-123",
      origin: "http://localhost:5173",
      production: false,
    },
  );
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", r));
  const base = `http://127.0.0.1:${(server.address() as any).port}/api`;
  try {
    const login = await fetch(base + "/login", {
      method: "POST",
      headers: {
        origin: "http://localhost:5173",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ user: "rh", password: "senha-teste-123" }),
    });
    const headers = { cookie: login.headers.get("set-cookie")! };
    assert.equal(
      (await fetch(base + "/dashboard?from=2026-02-31", { headers })).status,
      400,
    );
    const initial = (await (
      await fetch(base + "/dashboard", { headers })
    ).json()) as any;
    assert.equal(initial.sent, 1);
    assert.equal(initial.stale, false);
    const original = storage.read.bind(storage);
    storage.read = async () => {
      throw Error("offline");
    };
    const stale = (await (
      await fetch(base + "/dashboard?fresh=1", { headers })
    ).json()) as any;
    assert.equal(stale.stale, true);
    assert.equal(stale.sent, 1);
    assert.equal(stale.updatedAt, initial.updatedAt);
    assert.equal(
      ((await (await fetch(base + "/dashboard", { headers })).json()) as any)
        .stale,
      true,
    );
    storage.read = original;
    const restored = (await (
      await fetch(base + "/dashboard?fresh=1", { headers })
    ).json()) as any;
    assert.equal(restored.stale, false);
    assert.ok(restored.records);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((r) => server.close(() => r()));
  }
});

test("estado da conexão exige login, reflete o WhatsApp e não expõe QR", async () => {
  const { service } = fixture();
  const wa = {
    status: "desconectado",
    qr: "qr-privado",
    connect: async () => {},
  };
  const app = createApp(service, wa, {
    demo: false,
    local: true,
    secret: "s".repeat(32),
    user: "rh",
    password: "senha-teste-123",
    origin: "http://localhost:5173",
    production: false,
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", r));
  const base = `http://127.0.0.1:${(server.address() as any).port}/api`;
  try {
    assert.equal((await fetch(base + "/whatsapp/status")).status, 401);
    const login = await fetch(base + "/login", {
      method: "POST",
      headers: {
        origin: "http://localhost:5173",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ user: "rh", password: "senha-teste-123" }),
    });
    const headers = { cookie: login.headers.get("set-cookie")! };
    let state = (await (
      await fetch(base + "/whatsapp/status", { headers })
    ).json()) as any;
    assert.deepEqual(state, {
      status: "desconectado",
      connected: false,
      demo: false,
    });
    wa.status = "conectado";
    state = (await (
      await fetch(base + "/whatsapp/status", { headers })
    ).json()) as any;
    assert.equal(state.connected, true);
    assert.equal(state.qr, undefined);
    assert.equal(JSON.stringify(state).includes("qr-privado"), false);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((r) => server.close(() => r()));
  }
});

test("enviar novamente reinicia o mesmo contato, preserva contexto e impede disparos duplicados", async () => {
  const { service, storage, wa } = fixture();
  const first = await service.create(
    "Pessoa teste",
    "81999998888",
    crypto.randomUUID(),
    false,
    { region: "Nordeste", sector: "Comercial" },
  );
  const oldChoice = storage.state.messages[0].interaction!.choices[0].id;
  const key = crypto.randomUUID();
  const [a, b] = await Promise.all([
    service.restart(first.id, key),
    service.restart(first.id, key),
  ]);
  assert.equal(a.id, b.id);
  assert.notEqual(a.id, first.id);
  assert.equal(a.phone, first.phone);
  assert.equal(a.region, "Nordeste");
  assert.equal(a.sector, "Comercial");
  assert.equal(storage.state.surveys.length, 2);
  assert.equal(storage.state.surveys[0].status, "encerrada");
  assert.equal(wa.sent.length, 2);
  await service.receive("old-choice-after-restart", first.phone, oldChoice);
  assert.equal(storage.state.surveys[1].question, 0);
  await service.receive("new-response", first.phone, "1");
  assert.equal(storage.state.surveys[1].question, 1);
  assert.equal(storage.state.surveys[0].question, 0);
});
test("nova pesquisa para contato concluído mantém respostas anteriores", async () => {
  const { service, storage } = fixture();
  const first = await create(service);
  for (const [i, text] of ["1", "não", "pular"].entries())
    await service.receive("old-" + i, first.phone, text);
  const original = structuredClone(storage.state.surveys[0]);
  const next = await service.restart(first.id, crypto.randomUUID());
  assert.deepEqual(storage.state.surveys[0], original);
  assert.equal(next.question, 0);
  assert.deepEqual(next.answers, []);
});
test("reenvio bloqueado por desconexão ou resultado incerto não encerra pesquisa existente", async () => {
  const { service, storage, wa } = fixture();
  const first = await create(service);
  wa.online = false;
  await assert.rejects(
    service.restart(first.id, crypto.randomUUID()),
    /desconectado/,
  );
  assert.equal(storage.state.surveys.length, 1);
  assert.equal(storage.state.surveys[0].status, "aguardando");
  wa.online = true;
  wa.fail = true;
  await service.receive("first-reply", first.phone, "1");
  await assert.rejects(
    service.restart(first.id, crypto.randomUUID()),
    /sem confirmação/,
  );
  assert.equal(storage.state.surveys.length, 1);
  assert.equal(storage.state.surveys[0].status, "em andamento");
});
