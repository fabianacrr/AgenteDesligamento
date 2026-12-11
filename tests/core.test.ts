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
  s.create("Pessoa Teste", "81999998888", crypto.randomUUID(), false, {
    separationType: "Pedido de demissão",
  });
test("lembrete manual preserva pesquisa e indicadores, repete a pergunta atual e deduplica a solicitação", async () => {
  const { service, storage, wa } = fixture();
  const survey = await create(service);
  const before = structuredClone(storage.state.surveys);
  const key = crypto.randomUUID();
  const [first, repeated] = await Promise.all([
    service.remind(survey.id, key),
    service.remind(survey.id, key),
  ]);
  assert.equal(first.id, repeated.id);
  assert.equal(first.status, "sent");
  assert.equal(first.kind, "reminder");
  assert.match(first.text, /participação é opcional/);
  assert.match(first.text, /1\. Qual/);
  assert.deepEqual(storage.state.surveys, before);
  assert.equal(wa.sent.length, 2);
  assert.equal(metrics(storage.state.surveys).sent, 1);
  await service.receive("answer", survey.phone, "3");
  const inProgress = structuredClone(storage.state.surveys);
  const next = await service.remind(survey.id, crypto.randomUUID());
  assert.match(next.text, /2\. Além/);
  assert.deepEqual(storage.state.surveys, inProgress);
  assert.ok(!next.interaction!.choices.some((c) => c.label === "Liderança"));
  const { messageCells } = await import("../server/sheet-columns.js");
  assert.equal(messageCells(next, storage.state).at(-1), "Lembrete");
});
test("lembrete de Outro motivo preserva o detalhe pendente e permite continuar", async () => {
  const { service, storage } = fixture();
  const survey = await create(service);
  await service.receive("other", survey.phone, "8");
  const event = await service.remind(survey.id, crypto.randomUUID());
  assert.match(event.text, /Qual foi esse outro motivo/);
  assert.deepEqual(
    event.interaction!.choices.map((c) => c.value),
    ["pular"],
  );
  assert.equal(storage.state.surveys[0].pendingOther, 0);
  await service.receive("detail", survey.phone, "Distância de casa");
  assert.equal(
    storage.state.surveys[0].otherDetails?.main,
    "Distância de casa",
  );
  assert.equal(storage.state.surveys[0].question, 1);
});
test("lembrete não envia para pesquisa encerrada, recusa ou concluída, nem offline", async () => {
  for (const status of ["encerrada", "recusada", "concluída"] as const) {
    const { service, storage, wa } = fixture();
    const survey = await create(service);
    storage.state.surveys[0].status = status;
    await assert.rejects(
      service.remind(survey.id, crypto.randomUUID()),
      /apenas para pesquisas/,
    );
    assert.equal(wa.sent.length, 1);
  }
  const { service, storage, wa } = fixture();
  const survey = await create(service);
  wa.online = false;
  await assert.rejects(
    service.remind(survey.id, crypto.randomUUID()),
    /Conecte-se ao WhatsApp/,
  );
  assert.equal(storage.state.messages.length, 1);
});
test("lembrete incerto não é reenviado silenciosamente e bloqueia novo envio até resolução", async () => {
  const { service, wa } = fixture();
  const survey = await create(service);
  wa.fail = true;
  const key = crypto.randomUUID();
  const event = await service.remind(survey.id, key);
  assert.equal(event.status, "uncertain");
  wa.fail = false;
  assert.equal((await service.remind(survey.id, key)).id, event.id);
  await assert.rejects(
    service.remind(survey.id, crypto.randomUUID()),
    /sem confirmação/,
  );
  assert.equal(wa.sent.length, 1);
});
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
test("números 1 a 8 usam regra sem IA", async () => {
  const ai = new AI();
  for (let i = 1; i <= 8; i++)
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
  assert.equal("human" in storage.state.surveys[0], false);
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
    assert.equal(
      sent.messages.find((m: { role: string }) => m.role === "user").content,
      "Não tinha oportunidade de crescer",
    );
    assert.equal(sent.response_format.type, "json_object");
    const system = sent.messages.find(
      (m: { role: string }) => m.role === "system",
    );
    assert.match(system.content, /category/);
    for (const category of categories)
      assert.ok(system.content.includes(category));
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
  assert.equal(surveyUpdate.range, "Pesquisas!A3:Y3");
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
  assert.equal("human" in storage.state.surveys[0], false);
  assert.equal(storage.state.surveys[0].status, "em andamento");
});

test("adaptador Baileys verifica destinatário e retorna o mesmo ID usado no sendMessage", async () => {
  const { WhatsApp } = await import("../server/whatsapp.js");
  const wa = new WhatsApp(false);
  const calls: string[] = [];
  let messageId: string | undefined;
  wa.status = "conectado";
  wa.client = {
    user: { id: "5581999990000@s.whatsapp.net" },
    waitForMessage: async () => ({ tag: "ack", attrs: { class: "message" } }),
    onWhatsApp: async (to: string) => {
      calls.push(to);
      return [{ exists: true, jid: "558199998888@s.whatsapp.net" }];
    },
    sendMessage: async (to: string, content: any, options: any) => {
      calls.push(to, content.text);
      messageId = options.messageId;
      return {
        key: { id: messageId },
        message: { conversation: content.text },
      };
    },
  } as any;
  const result = await wa.send("5581999998888", "mensagem de teste");
  assert.ok(result);
  assert.equal(result, messageId);
  assert.deepEqual(calls, [
    "5581999998888",
    "558199998888@s.whatsapp.net",
    "mensagem de teste",
  ]);
  wa.client = { onWhatsApp: async () => [{ exists: false }] } as any;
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

test("teste local exige login, permite conectar e não oferece simulação de respostas", async () => {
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
    assert.equal(login.status, 200);
    const headers = {
      origin: "http://localhost:5173",
      cookie: login.headers.get("set-cookie")!.split(";")[0],
    };
    const session = (await (
      await fetch(base + "/session", { headers })
    ).json()) as any;
    assert.deepEqual(session, {
      demo: false,
      local: true,
      passwordless: false,
      user: {
        id: session.user.id,
        username: "rh",
        name: "Recuperação do sistema",
        role: "master",
        active: true,
        recovery: true,
      },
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

test("fora do modo local, estado da conexão exige login, reflete o WhatsApp e não expõe QR", async () => {
  const { service } = fixture();
  const wa = {
    status: "desconectado",
    qr: "qr-privado",
    connect: async () => {},
  };
  const app = createApp(service, wa, {
    demo: false,
    local: false,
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
    {
      region: "Nordeste",
      sector: "Comercial",
      separationType: "Desligamento pela empresa",
    },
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
  assert.equal(a.separationType, "Desligamento pela empresa");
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
    /Conecte-se ao WhatsApp/,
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

test("RH consulta respostas mas não altera motivos nem pela rota legada", async () => {
  const { service, storage } = fixture();
  const survey = await create(service);
  await service.receive("readonly-1", survey.phone, "3");
  await service.receive("readonly-2", survey.phone, "não");
  await service.receive("readonly-3", survey.phone, "Mais escuta da liderança");
  const original = structuredClone(storage.state);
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
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${(server.address() as any).port}/api`;
  const headers = {
    "Content-Type": "application/json",
    origin: "http://localhost:5173",
    cookie: "",
  };
  try {
    const login = await fetch(base + "/login", {
      method: "POST",
      headers,
      body: JSON.stringify({ user: "rh", password: "senha-teste-123" }),
    });
    headers.cookie = login.headers.get("set-cookie")!;
    const response = await fetch(`${base}/surveys/${survey.id}/review`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        main: "Motivos pessoais",
        additional: "Outro motivo",
        answers: ["Texto adulterado"],
        review: false,
      }),
    });
    assert.equal(response.status, 403);
    assert.deepEqual(storage.state, original);
    const detailResponse = await fetch(`${base}/surveys/${survey.id}`, {
      headers,
    });
    assert.equal(detailResponse.status, 200);
    const detail = (await detailResponse.json()) as any;
    assert.deepEqual(detail.answers, original.surveys[0].answers);
    assert.equal(detail.main, "Liderança");
    assert.equal(detail.additional, null);
    // The context endpoint must not offer a second path to overwrite responses.
    const context = await fetch(`${base}/surveys/${survey.id}/context`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        sector: "Comercial",
        main: "Motivos pessoais",
        answers: ["Adulterado"],
      }),
    });
    assert.equal(context.status, 200);
    assert.deepEqual(
      storage.state.surveys[0].answers,
      original.surveys[0].answers,
    );
    assert.equal(storage.state.surveys[0].main, "Liderança");
    assert.deepEqual(storage.state.messages, original.messages);
    const dashboard = (await (
      await fetch(`${base}/dashboard?fresh=1`, { headers })
    ).json()) as any;
    assert.equal(
      dashboard.main.find((r: any) => r.label === "Liderança").count,
      1,
    );
    assert.equal(
      dashboard.main.find((r: any) => r.label === "Motivos pessoais").count,
      0,
    );
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("limite do login ignora acessos corretos e continua bloqueando tentativas inválidas", async () => {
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
  await new Promise<void>((r) => server.once("listening", r));
  const url = `http://127.0.0.1:${(server.address() as any).port}/api/login`;
  const login = (password: string) =>
    fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        origin: "http://localhost:5173",
      },
      body: JSON.stringify({ user: "rh", password }),
    });
  try {
    for (let i = 0; i < 18; i++) {
      const result = await login("senha-teste-123");
      await result.json();
      assert.equal(result.status, 200);
    }
    for (let i = 0; i < 15; i++) {
      const result = await login("senha-errada-teste");
      await result.json();
      assert.equal(result.status, 401);
    }
    const blocked = await login("senha-teste-123");
    assert.equal(blocked.status, 429);
    assert.equal(Number(blocked.headers.get("retry-after")) > 0, true);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("modo local exige senha, aceita a própria origem e preserva a proteção contra sites externos", async () => {
  const { service } = fixture();
  const app = createApp(
    service,
    { status: "desconectado", qr: null, connect: async () => {} },
    {
      demo: false,
      local: true,
      secret: "s".repeat(32),
      user: "rh",
      password: "senha-teste-123",
      origin: "http://localhost:5173",
      production: false,
    },
  );
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", r));
  const origin = `http://127.0.0.1:${(server.address() as any).port}`;
  try {
    assert.equal((await fetch(origin + "/api/session")).status, 401);
    assert.equal((await fetch(origin + "/api/surveys")).status, 401);
    const login = (password: string) =>
      fetch(origin + "/api/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          origin: origin.replace("127.0.0.1", "localhost"),
        },
        body: JSON.stringify({ user: "rh", password }),
      });
    for (let i = 0; i < 18; i++) {
      const result = await login("senha-incorreta");
      await result.json();
      assert.equal(result.status, 401);
    }
    const accepted = await login("senha-teste-123");
    assert.equal(accepted.status, 200);
    const cookie = accepted.headers.get("set-cookie")!.split(";")[0];
    const session = await fetch(origin + "/api/session", {
      headers: { cookie },
    });
    assert.equal(session.status, 200);
    assert.equal(((await session.json()) as any).passwordless, false);
    for (const allowed of [
      origin,
      origin.replace("127.0.0.1", "localhost"),
      "http://127.0.0.1:5173",
    ]) {
      const result = await fetch(origin + "/api/logout", {
        method: "POST",
        headers: { origin: allowed, cookie },
      });
      assert.equal(result.status, 200);
    }
    const rejected = await fetch(origin + "/api/logout", {
      method: "POST",
      headers: { origin: "https://outro-site.example", cookie },
    });
    assert.equal(rejected.status, 403);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("produção continua exigindo autenticação mesmo com a flag local", async () => {
  const { service } = fixture();
  const app = createApp(
    service,
    { status: "desconectado", qr: null, connect: async () => {} },
    {
      demo: false,
      local: true,
      secret: "s".repeat(32),
      user: "rh",
      password: "senha-teste-123",
      origin: "http://localhost:5173",
      production: true,
    },
  );
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", r));
  try {
    const base = `http://127.0.0.1:${(server.address() as any).port}/api`;
    assert.equal((await fetch(base + "/session")).status, 401);
    assert.equal((await fetch(base + "/surveys")).status, 401);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("reenvio de registro antigo exige preenchimento do tipo antes de criar nova pesquisa", async () => {
  const { service, storage, wa } = fixture();
  const legacy = await create(service);
  delete storage.state.surveys[0].separationType;
  const before = structuredClone(storage.state);
  const sentBefore = wa.sent.length;
  await assert.rejects(
    service.restart(legacy.id, crypto.randomUUID()),
    /tipo de desligamento/,
  );
  assert.deepEqual(storage.state, before);
  assert.equal(wa.sent.length, sentBefore);
});

test("sugestões sobre atendimento humano e não na última pergunta concluem sem perder respostas", async () => {
  for (const suggestion of [
    "Melhorar o atendimento humano aos colaboradores",
    "Era difícil falar com o RH quando eu precisava",
    "não",
  ]) {
    const { service, storage } = fixture();
    const survey = await create(service);
    for (const answer of ["1", "não", suggestion])
      await service.receive(crypto.randomUUID(), survey.phone, answer);
    const saved = storage.state.surveys[0];
    assert.equal(saved.status, "concluída");
    assert.deepEqual(saved.answers, ["1", "não", suggestion]);
    assert.equal(metrics(storage.state.surveys).mainBase, 1);
  }
});

test("pedido explícito para parar continua encerrando a pesquisa na terceira pergunta", async () => {
  const { service, storage } = fixture();
  const survey = await create(service);
  for (const answer of ["1", "não", "cancelar"])
    await service.receive(crypto.randomUUID(), survey.phone, answer);
  assert.equal(storage.state.surveys[0].status, "recusada");
});

test("inbox grava novas entradas enquanto a anterior processa e deduplica chamadas simultâneas", async () => {
  const { DurableInbox } = await import("../server/inbox.js");
  const dir = await mkdtemp(tmpdir() + "/escuta-inbox-paralela-");
  let release!: () => void, started!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const firstStarted = new Promise<void>((resolve) => (started = resolve));
  const consumed: string[] = [];
  const inbox = new DurableInbox(dir, async (id) => {
    consumed.push(id);
    if (id === "one") {
      started();
      await gate;
    }
  });
  const first = inbox.accept("one", "5581999998888", "1");
  await firstStarted;
  const second = inbox.accept("two", "5581999997777", "2");
  const duplicate = inbox.accept("two", "5581999997777", "2");
  const done = Promise.allSettled([first, second, duplicate]);
  try {
    assert.equal(await inbox.count(), 2);
    assert.deepEqual(consumed, ["one"]);
  } finally {
    release();
    await done;
    await rm(dir, { recursive: true, force: true });
  }
  assert.deepEqual(consumed, ["one", "two"]);
});

test("recuperação do inbox mantém ordem de mensagens recebidas no mesmo milissegundo", async (t) => {
  const { DurableInbox } = await import("../server/inbox.js");
  const dir = await mkdtemp(tmpdir() + "/escuta-inbox-order-");
  t.mock.method(Date, "now", () => 1800000000000);
  try {
    const inbox = new DurableInbox(dir, async () => {
      throw Error("falha simulada");
    });
    const pending = await Promise.allSettled([
      inbox.accept("one", "5581999998888", "1"),
      inbox.accept("two", "5581999998888", "2"),
    ]);
    assert.ok(pending.every((result) => result.status === "rejected"));
    assert.equal(await inbox.count(), 2);
    const consumed: string[] = [];
    const restarted = new DurableInbox(dir, async (id) => {
      consumed.push(id);
    });
    await restarted.retry("5581999998888");
    assert.deepEqual(consumed, ["one", "two"]);
    assert.equal(await restarted.count(), 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("edição das perguntas preserva pesquisas antigas e aplica o texto às novas, incluindo lembretes", async () => {
  const { service, storage, wa } = fixture();
  const old = await create(service);
  // Simulate a survey created before editable templates existed.
  delete storage.state.surveys[0].questionTexts;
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
        "content-type": "application/json",
        origin: "http://localhost:5173",
      },
      body: JSON.stringify({ user: "rh", password: "senha-teste-123" }),
    });
    const headers = {
      "content-type": "application/json",
      origin: "http://localhost:5173",
      cookie: login.headers.get("set-cookie")!.split(";")[0],
    };
    const settings = (await (
      await fetch(base + "/settings", { headers })
    ).json()) as any;
    assert.equal(settings.questionPrompts.length, 3);
    const content = {
      ...settings.surveyContent,
      closing: "Muito obrigada pela sua participação, [Nome]!",
      otherDetail: "Conte um pouco mais sobre esse motivo, [Nome].",
      reminder: "Olá, [Nome]! Gostaríamos de ouvir sua opinião nesta pesquisa.",
      improvementOptions: ["Investir em treinamento", "Melhorar a comunicação"],
    };
    for (const options of [
      [],
      ["Duplicada", "duplicada"],
      ["Pular"],
      Array(10).fill("Sugestão"),
    ]) {
      const invalidContent = await fetch(base + "/settings", {
        method: "PUT",
        headers,
        body: JSON.stringify({
          opening: settings.opening,
          surveyContent: { ...content, improvementOptions: options },
        }),
      });
      assert.equal(invalidContent.status, 400);
    }
    for (const reasonOptions of [
      [[], ["Transporte"]],
      [["Duplicado", "duplicado"], ["Transporte"]],
      [["Nenhum outro motivo"], ["Transporte"]],
      [Array(9).fill("Motivo"), ["Transporte"]],
    ]) {
      const invalidReasons = await fetch(base + "/settings", {
        method: "PUT",
        headers,
        body: JSON.stringify({
          opening: settings.opening,
          surveyContent: { ...content, reasonOptions },
        }),
      });
      assert.equal(invalidReasons.status, 400);
    }
    const questionPrompts = [
      "O que mais influenciou sua saída?",
      "Houve outro motivo para sua saída?",
      "Que melhoria você gostaria de sugerir?",
    ];
    const invalid = await fetch(base + "/settings", {
      method: "PUT",
      headers,
      body: JSON.stringify({
        opening: settings.opening,
        questionPrompts: ["curto"],
      }),
    });
    assert.equal(invalid.status, 400);
    const saved = await fetch(base + "/settings", {
      method: "PUT",
      headers,
      body: JSON.stringify({
        opening: settings.opening,
        questionPrompts,
        surveyContent: content,
      }),
    });
    assert.equal(saved.status, 200);
    const beforePreview = structuredClone(storage.state);
    const sendsBeforePreview = wa.sent.length;
    const preview = await fetch(base + "/settings/preview", {
      method: "POST",
      headers,
      body: JSON.stringify({
        opening: "Olá, [Nome]! Esta é uma prévia da apresentação.",
        questionPrompts,
      }),
    });
    assert.equal(preview.status, 200);
    const rendered = (await preview.json()) as any;
    assert.match(rendered.messages[0].text, /Olá, Pessoa de exemplo!/);
    assert.match(rendered.messages[0].text, /O que mais influenciou/);
    assert.match(rendered.messages[0].text, /1 — Salário/);
    assert.deepEqual(storage.state, beforePreview);
    assert.equal(wa.sent.length, sendsBeforePreview);
    const persisted = (await (
      await fetch(base + "/settings", { headers })
    ).json()) as any;
    assert.deepEqual(persisted.questionPrompts, questionPrompts);
    assert.deepEqual(persisted.surveyContent, content);
    assert.deepEqual(rendered.messages[2].choices, [
      ...content.improvementOptions,
      "Pular",
    ]);
    assert.ok(
      rendered.messages.some(
        (m: any) =>
          m.text === "Muito obrigada pela sua participação, Pessoa de exemplo!",
      ),
    );
    await service.receive("old-answer", old.phone, "3");
    assert.match(wa.sent.at(-1)!, /Além desse motivo/);
    const fresh = await service.create(
      "Nova Pessoa",
      "11999998888",
      crypto.randomUUID(),
      false,
      { separationType: "Pedido de demissão" },
    );
    assert.match(wa.sent.at(-1)!, /1\. O que mais influenciou sua saída\?/);
    assert.match(wa.sent.at(-1)!, /1 — Salário\n2 — Benefícios/);
    await service.receive("new-answer", fresh.phone, "3");
    assert.match(wa.sent.at(-1)!, /2\. Houve outro motivo/);
    await service.remind(fresh.id, crypto.randomUUID());
    assert.match(wa.sent.at(-1)!, /2\. Houve outro motivo/);
    await service.receive("new-additional", fresh.phone, "não");
    assert.match(wa.sent.at(-1)!, /3\. Que melhoria/);
    const question = storage.state.messages
      .filter((e) => e.surveyId === fresh.id && e.direction === "out")
      .at(-1)!;
    assert.deepEqual(
      question.interaction!.choices.map((c) => c.label),
      [...content.improvementOptions, "Pular"],
    );
    await service.receive(
      "chosen-improvement",
      fresh.phone,
      question.interaction!.choices[0].id,
    );
    assert.equal(
      storage.state.surveys.find((s) => s.id === fresh.id)!.answers[2],
      "Investir em treinamento",
    );
    assert.equal(
      wa.sent.at(-1),
      "Muito obrigada pela sua participação, Nova Pessoa!",
    );
    await service.receive("old-additional", old.phone, "não");
    const oldQuestion = storage.state.messages
      .filter((e) => e.surveyId === old.id && e.direction === "out")
      .at(-1)!;
    assert.equal(
      oldQuestion.interaction!.choices[0].label,
      "Melhorar salários",
    );
    await service.receive("old-completion", old.phone, "pular");
    assert.match(wa.sent.at(-1)!, /Obrigado por compartilhar/);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((r) => server.close(() => r()));
  }
});
