import { test } from "node:test";
import assert from "node:assert/strict";
import { metrics } from "../server/metrics.js";
import { biSurveys } from "./fixtures/bi.js";
import { surveyCells } from "../server/sheet-columns.js";
const rows = biSurveys.map((s, i) => ({
  ...s,
  region: i % 2 ? "Nordeste" : "Sul",
  unit: i % 2 ? "Recife" : "Curitiba",
  sector: i % 3 ? "Comercial" : "Operações",
  hiredAt: "2025-01-01",
  exitDate: "2026-09-20",
}));
test("recortes organizacionais preservam denominadores, meses e comparação", () => {
  const d = metrics(rows, "2026-09-01", "2026-09-30", {
    region: "Nordeste",
    sector: "Comercial",
    dateField: "exitDate",
  });
  const expected = rows.filter(
    (s) => s.region === "Nordeste" && s.sector === "Comercial",
  );
  assert.equal(d.sent, expected.length);
  assert.equal(
    d.completed,
    expected.filter((s) => s.status === "concluída").length,
  );
  assert.deepEqual(
    d.months.map((m) => m.month),
    ["2026-09"],
  );
  assert.equal(d.organization.regions.length, 1);
  assert.equal(d.organization.sectors.length, 1);
  assert.equal(d.previous?.sent, 0);
  assert.equal(
    d.organization.main.reduce((a, r) => a + r.count, 0),
    d.organization.mainBase,
  );
  for (const g of d.organization.sectors)
    assert.equal(
      g.reasons.reduce((a, r) => a + r.count, 0),
      g.base,
    );
});
test("dados ausentes são identificados e não inventados; filtro de desligamento exclui datas ausentes", () => {
  const d = metrics(biSurveys);
  assert.equal(d.organization.regions[0].label, "Não informado");
  assert.equal(d.organization.missingContext, d.completed);
  assert.equal(metrics(biSurveys, "", "", { dateField: "exitDate" }).sent, 0);
  assert.equal(
    metrics(biSurveys, "", "", { dateField: "exitDate" }).missingExitDate,
    biSurveys.length,
  );
});
test("dados organizacionais seguem para as colunas legíveis do Sheets", () => {
  assert.deepEqual(
    surveyCells({ ...rows[0], separationType: "Pedido de demissão" }).slice(17),
    [
      "Sul",
      "Curitiba",
      "Operações",
      "2025-01-01",
      "2026-09-20",
      "",
      "",
      "Pedido de demissão",
    ],
  );
});

test("cadastro e edição de contexto persistem sem reenviar convite; datas inválidas são rejeitadas", async () => {
  const { createApp } = await import("../server/app.js");
  const { Database } = await import("../server/storage.js");
  const { SurveyService } = await import("../server/survey.js");
  const { AI } = await import("../server/ai.js");
  const { emptyState } = await import("../server/domain.js");
  let state = emptyState(),
    sends = 0;
  const db = new Database({
    read: async () => structuredClone(state),
    write: async (next) => {
      state = structuredClone(next);
    },
  });
  const service = new SurveyService(
    db,
    { ready: () => true, send: async () => `wa-${++sends}` },
    new AI(false),
  );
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
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    origin: "http://localhost:5173",
  };
  try {
    const auth = await fetch(base + "/login", {
      method: "POST",
      headers,
      body: JSON.stringify({ user: "rh", password: "senha-teste-123" }),
    });
    headers.cookie = auth.headers.get("set-cookie")!;
    for (const context of [
      undefined,
      {},
      { separationType: "" },
      { separationType: "Não informado" },
      { separationType: "Pedido de demissão" },
      { separationType: "Pedido de demissão", unit: "DIST PE" },
      { separationType: "Pedido de demissão", sector: "TI" },
      { separationType: "Pedido de demissão", unit: "   ", sector: "TI" },
      { separationType: "Pedido de demissão", unit: "DIST PE", sector: "   " },
    ]) {
      const rejected = await fetch(base + "/surveys", {
        method: "POST",
        headers,
        body: JSON.stringify({
          name: "Teste obrigatório",
          phone: "81999998888",
          key: crypto.randomUUID(),
          context,
        }),
      });
      assert.equal(rejected.status, 400);
    }
    assert.equal(sends, 0);
    assert.equal(state.surveys.length, 0);
    const created = await fetch(base + "/surveys", {
      method: "POST",
      headers,
      body: JSON.stringify({
        name: "Pessoa de teste",
        phone: "81999998888",
        key: crypto.randomUUID(),
        context: {
          region: "Nordeste",
          unit: "DIST PE",
          sector: "Comercial",
          hiredAt: "2020-01-01",
          exitDate: "2026-01-01",
          separationType: "Pedido de demissão",
        },
      }),
    });
    assert.equal(created.status, 200);
    const survey = (await created.json()) as any;
    assert.equal(state.surveys[0].region, "Nordeste");
    assert.equal(state.surveys[0].separationType, "Pedido de demissão");
    assert.equal(sends, 1);
    const update = await fetch(base + `/surveys/${survey.id}/context`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        region: "Sul",
        unit: "Curitiba",
        sector: "Operações",
        hiredAt: "2020-01-01",
        exitDate: "2026-01-01",
        separationType: "Desligamento pela empresa",
      }),
    });
    assert.equal(update.status, 200);
    assert.equal(state.surveys[0].unit, "Curitiba");
    assert.equal(state.surveys[0].separationType, "Desligamento pela empresa");
    assert.equal(sends, 1);
    const invalid = await fetch(base + `/surveys/${survey.id}/context`, {
      method: "POST",
      headers,
      body: JSON.stringify({ hiredAt: "2026-02-30" }),
    });
    assert.equal(invalid.status, 400);
    for (const patch of [
      { hiredAt: "2027-01-01" },
      { exitDate: "2019-01-01" },
      { unit: " " },
      { sector: " " },
    ]) {
      const before = structuredClone(state);
      const rejected = await fetch(base + `/surveys/${survey.id}/context`, {
        method: "POST",
        headers,
        body: JSON.stringify(patch),
      });
      assert.equal(rejected.status, 400);
      assert.deepEqual(state, before);
    }
    const invalidType = await fetch(base + `/surveys/${survey.id}/context`, {
      method: "POST",
      headers,
      body: JSON.stringify({ separationType: "valor inválido" }),
    });
    assert.equal(invalidType.status, 400);
    assert.equal(
      (
        await fetch(base + `/surveys/${survey.id}/context`, {
          method: "POST",
          headers,
          body: JSON.stringify({ separationType: "" }),
        })
      ).status,
      400,
    );
    assert.equal(state.surveys[0].separationType, "Desligamento pela empresa");
    assert.equal(state.surveys[0].unit, "Curitiba");
    const dashboard = (await (
      await fetch(base + "/dashboard?region=Sul", { headers })
    ).json()) as any;
    assert.equal(dashboard.sent, 1);
    assert.equal(
      dashboard.records[0].separationType,
      "Desligamento pela empresa",
    );
    assert.equal(dashboard.organization.regions[0].label, "Sul");
    const byType = await fetch(
      base +
        "/dashboard?separationType=" +
        encodeURIComponent("Desligamento pela empresa"),
      { headers },
    );
    assert.equal(byType.status, 200);
    assert.equal(((await byType.json()) as any).sent, 1);
    const otherType = await fetch(
      base +
        "/dashboard?separationType=" +
        encodeURIComponent("Pedido de demissão"),
      { headers },
    );
    assert.equal(((await otherType.json()) as any).sent, 0);
    assert.equal(
      (await fetch(base + "/dashboard?separationType=invalido", { headers }))
        .status,
      400,
    );
    const original = structuredClone(state);
    const projectResponse = await fetch(base + "/dashboard?sample=1", {
      headers,
    });
    assert.equal(projectResponse.status, 200);
    const project = (await projectResponse.json()) as any;
    assert.equal(project.source, "project");
    assert.equal(project.sent, 1);
    assert.equal(project.organization.regions[0].label, "Sul");
    const sampleRoute = await fetch(base + "/dashboard/sample/reference-0", {
      headers,
    });
    assert.equal(sampleRoute.status, 404);
    assert.equal((await fetch(base + "/dashboard?sample=1")).status, 401);
    assert.deepEqual(state, original);
    assert.equal(sends, 1);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((r) => server.close(() => r()));
  }
});

test("catálogo de setores existe sem pesquisas e preserva contagens reais e setores adicionais", () => {
  const zero = metrics([]);
  const labels = [
    "Comercial",
    "Operações",
    "Logística",
    "Administrativo",
    "TI",
    "Gente e Cultura",
    "Infraestrutura",
    "Contabilidade",
    "Financeiro",
    "Controladoria",
    "Compras",
    "Marketing",
    "Jurídico",
    "Vendas",
    "Supply",
    "Segurança do Trabalho",
  ];
  assert.deepEqual(
    zero.organization.sectors.map((s) => s.label),
    labels,
  );
  assert.equal(zero.sent, 0);
  assert.equal(zero.completed, 0);
  for (const sector of zero.organization.sectors) {
    assert.equal(sector.completed, 0);
    assert.equal(sector.base, 0);
    assert.equal(sector.top, null);
    assert.ok(sector.reasons.every((r) => r.count === 0));
  }
  assert.ok(
    labels.every((label) => zero.organization.options.sector.includes(label)),
  );
  const source = {
    ...structuredClone(biSurveys[0]),
    sector: "Auditoria Interna",
  };
  const d = metrics([source]);
  assert.equal(d.completed, 1);
  assert.equal(
    d.organization.sectors.find((s) => s.label === "Comercial")!.completed,
    0,
  );
  assert.equal(
    d.organization.sectors.find((s) => s.label === "Auditoria Interna")!
      .completed,
    1,
  );
  const emptyPeriod = metrics([source], "2030-01-01", "2030-01-31");
  assert.equal(
    emptyPeriod.organization.sectors.find(
      (s) => s.label === "Auditoria Interna",
    )!.completed,
    0,
  );
  assert.equal(emptyPeriod.completed, 0);
  const selected = metrics([source], "", "", { sector: "TI" });
  assert.equal(selected.organization.sectors.length, 1);
  assert.equal(selected.organization.sectors[0].label, "TI");
  assert.equal(selected.completed, 0);
});

test("variações de escrita não separam os setores e motivos adicionais usam apenas pesquisas concluídas", () => {
  const records = [
    {
      ...structuredClone(biSurveys[0]),
      sector: " financeiro ",
      region: "nordeste",
      main: "Liderança",
      additional: "Salário e benefícios",
      status: "concluída" as const,
    },
    {
      ...structuredClone(biSurveys[0]),
      sector: "Financeiro",
      region: "Nordeste",
      main: "Salário e benefícios",
      additional: "Liderança",
      status: "em andamento" as const,
    },
  ];
  const d = metrics(records, "", "", {
    sector: "Financeiro",
    region: "Nordeste",
  });
  assert.equal(d.sent, 2);
  assert.equal(d.organization.sectors.length, 1);
  assert.equal(d.organization.sectors[0].sent, 2);
  assert.equal(d.organization.additionalBase, 1);
  assert.equal(
    d.organization.additional.find((r) => r.label === "Salário e benefícios")!
      .count,
    1,
  );
  assert.equal(
    d.organization.additional.find((r) => r.label === "Liderança")!.count,
    0,
  );
});
