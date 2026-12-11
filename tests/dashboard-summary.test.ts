import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import JSZip from "jszip";
import {
  DashboardSummarizer,
  buildSummaryInput,
} from "../server/dashboard-summary.js";
import { metrics } from "../server/metrics.js";
import { biSurveys } from "./fixtures/bi.js";
import { csvReport, createPresentation } from "../client/dashboard/exports.js";
import { reportingLanguage } from "../server/reporting-language.js";

const rows = () => [
  {
    ...structuredClone(biSurveys[0]),
    id: "private-id-a",
    name: "Fabiana Teste",
    phone: "5581999998888",
    unit: "DIST PE",
    sector: "TI",
    main: "Liderança",
    additional: null,
    answers: [
      "A liderança não escutava a equipe",
      "não",
      "Sugiro reuniões de feedback",
    ],
  },
  {
    ...structuredClone(biSurveys[1]),
    id: "private-id-b",
    name: "Romulo Teste",
    unit: "DIST SP",
    sector: "Financeiro",
    main: "Liderança",
    additional: null,
    answers: ["Faltava escuta da gestão", "não", "Sugiro reuniões de feedback"],
  },
];
const result = (
  ref = "R1",
  field = "suggestion",
  quote = "Sugiro reuniões de feedback",
) => ({
  findings: [
    {
      kind: "sugestao",
      title: "Feedback mais frequente",
      description: "Os relatos de apoio sugerem reuniões de feedback.",
      evidence: [{ ref, field, quote }],
    },
  ],
});
const response = (value: unknown) =>
  new Response(
    JSON.stringify({
      status: "completed",
      output: [
        {
          type: "message",
          content: [{ type: "output_text", text: JSON.stringify(value) }],
        },
      ],
    }),
  );
const fake = (fn: (body: any) => Response | Promise<Response>) =>
  (async (_url, init) => fn(JSON.parse(String(init?.body)))) as typeof fetch;

test("resumo desativado ou sem respostas não chama provedor", async () => {
  let calls = 0;
  const fetcher = fake(() => {
    calls++;
    throw Error();
  });
  const off = new DashboardSummarizer({
    enabled: false,
    apiKey: "fake",
    fetcher,
  });
  assert.equal(
    (await off.snapshot(metrics(rows()), rows())).status,
    "disabled",
  );
  const missing = new DashboardSummarizer({ enabled: true, fetcher });
  assert.equal(
    (await missing.snapshot(metrics(rows()), rows())).status,
    "disabled",
  );
  const on = new DashboardSummarizer({
    enabled: true,
    apiKey: "fake",
    fetcher,
  });
  assert.equal((await on.snapshot(metrics([]), [])).status, "empty");
  assert.equal(calls, 0);
});

test("fontes omitem nomes, telefones, e-mails e IDs e distinguem campos; textos longos são limitados explicitamente", () => {
  const records = rows();
  records[0].answers[2] =
    "Eu sou Fabiana Teste, contato +55 (81) 99999-8888 e fabiana@example.com. " +
    "Precisamos de feedback. ".repeat(400);
  records.push({ ...records[0], id: "not-completed", status: "em andamento" });
  const input = buildSummaryInput(metrics(records), records);
  assert.equal(input.sources.length, 2);
  assert.equal(input.limited, true);
  const sent = JSON.stringify(input.sources);
  assert.doesNotMatch(
    sent,
    /Fabiana|Romulo|99999|fabiana@example|private-id|not-completed/i,
  );
  assert.ok(input.sources.every((s) => s.suggestion.length <= 4000));
  assert.deepEqual(input.ids.sort(), ["private-id-a", "private-id-b"]);
});

test("resumo gera uma vez, deduplica pedidos e persiste cache para outra instância", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "escuta-summary-"));
  const cacheFile = path.join(dir, "cache.json");
  let calls = 0;
  const records = rows(),
    data = metrics(records);
  const fetcher = fake((body) => {
    calls++;
    assert.equal(body.store, false);
    assert.equal(body.text.format.strict, true);
    assert.equal(body.text.format.type, "json_schema");
    assert.doesNotMatch(body.input, /private-id|Fabiana|Romulo|5581/);
    const parsed = result();
    parsed.findings[0].evidence.push({ ...parsed.findings[0].evidence[0] });
    return response(parsed);
  });
  try {
    const summary = new DashboardSummarizer({
      enabled: true,
      apiKey: "fake",
      cacheFile,
      fetcher,
    });
    await Promise.all(
      Array.from({ length: 5 }, () => summary.snapshot(data, records)),
    );
    await summary.idle();
    const ready = await summary.snapshot(data, records);
    assert.equal(ready.status, "ready");
    assert.equal(calls, 1);
    assert.equal(ready.findings![0].support, 1);
    assert.equal(ready.findings![0].evidence.length, 1);
    assert.ok(
      records.some((s) => s.id === ready.findings![0].evidence[0].surveyId),
    );
    const restarted = new DashboardSummarizer({
      enabled: true,
      apiKey: "fake",
      cacheFile,
      fetcher,
    });
    assert.equal((await restarted.snapshot(data, records)).status, "ready");
    assert.equal(calls, 1);
    const filtered = metrics(records, "", "", { unit: "DIST PE" });
    assert.equal(
      (await restarted.snapshot(filtered, records)).status,
      "pending",
    );
    await restarted.idle();
    assert.equal(calls, 2);
    assert.equal((await restarted.snapshot(filtered, records)).analyzedBase, 1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("mudança de resposta concluída renova cache, mas abertura e convites aguardando não", async () => {
  let calls = 0;
  const records = rows();
  const summary = new DashboardSummarizer({
    enabled: true,
    apiKey: "fake",
    fetcher: fake(() => {
      calls++;
      return response(result());
    }),
  });
  await summary.snapshot(metrics(records), records);
  await summary.idle();
  const waiting = {
    ...records[0],
    id: "waiting",
    status: "aguardando" as const,
    answers: [],
    main: null,
  };
  await summary.snapshot(metrics([...records, waiting]), [...records, waiting]);
  await summary.idle();
  assert.equal(calls, 1);
  records[0].answers[0] = "Outra formulação do relato";
  await summary.snapshot(metrics(records), records);
  await summary.idle();
  assert.equal(calls, 2);
});

test("evidências inventadas, campo incorreto e falhas da API ficam indisponíveis, com intervalo entre tentativas", async (t) => {
  const records = rows(),
    data = metrics(records);
  let now = 1800000000000;
  t.mock.method(Date, "now", () => now);
  const invalid = [
    result("R999"),
    result("R1", "main", "Liderança"),
    result("R1", "suggestion", "Citação que não existe"),
  ];
  for (const output of invalid) {
    let calls = 0;
    const summary = new DashboardSummarizer({
      enabled: true,
      apiKey: "fake",
      fetcher: fake(() => {
        calls++;
        return response(output);
      }),
    });
    await summary.snapshot(data, records);
    await summary.idle();
    assert.equal((await summary.snapshot(data, records)).status, "unavailable");
    assert.equal(calls, 1);
    now += 61000;
    await summary.snapshot(data, records);
    await summary.idle();
    assert.equal(calls, 2);
  }
  for (const make of [
    () => new Response("quota", { status: 429 }),
    () => new Response(JSON.stringify({ status: "incomplete", output: [] })),
    () =>
      new Response(
        JSON.stringify({
          status: "completed",
          output: [
            {
              type: "message",
              content: [{ type: "refusal", refusal: "Não foi possível" }],
            },
          ],
        }),
      ),
  ]) {
    const summary = new DashboardSummarizer({
      enabled: true,
      apiKey: "fake",
      fetcher: fake(make),
    });
    await summary.snapshot(data, records);
    await summary.idle();
    assert.equal((await summary.snapshot(data, records)).status, "unavailable");
  }
});

test("dados antigos do dashboard não iniciam uma análise nova", async () => {
  let calls = 0;
  const records = rows();
  const summary = new DashboardSummarizer({
    enabled: true,
    apiKey: "fake",
    fetcher: fake(() => {
      calls++;
      return response(result());
    }),
  });
  assert.equal(
    (await summary.snapshot(metrics(records), records, false)).status,
    "unavailable",
  );
  await summary.idle();
  assert.equal(calls, 0);
});

test("exportações incluem resumo pronto com contagens de apoio sem exportar dados pessoais ou evidências", async () => {
  const records = rows();
  const summary = new DashboardSummarizer({
    enabled: true,
    apiKey: "fake",
    fetcher: fake(() => response(result())),
  });
  const data = metrics(records);
  await summary.snapshot(data, records);
  await summary.idle();
  const snapshot = {
    ...data,
    executiveSummary: await summary.snapshot(data, records),
    updatedAt: new Date().toISOString(),
    stale: false,
  };
  const context = { from: "", to: "", mode: "local" as const };
  const csv = csvReport(snapshot, context);
  assert.match(csv, /Feedback mais frequente/);
  assert.doesNotMatch(csv, /private-id|Fabiana|Romulo/);
  const ppt = await createPresentation(snapshot, context);
  const zip = await JSZip.loadAsync(
    (await ppt.write({ outputType: "nodebuffer" })) as Buffer,
  );
  const slides = await Promise.all(
    Object.keys(zip.files)
      .filter((k) => /^ppt\/slides\/slide\d+\.xml$/.test(k))
      .map((k) => zip.file(k)!.async("string")),
  );
  assert.equal(slides.length, 12);
  assert.match(slides.join(" "), /Feedback mais frequente/);
  assert.doesNotMatch(slides.join(" "), /private-id|Fabiana|Romulo/);
});

test("endpoint autenticado entrega indicadores sem esperar a IA e restringe evidências ao filtro", async () => {
  const { createApp } = await import("../server/app.js");
  const { Database } = await import("../server/storage.js");
  const { SurveyService } = await import("../server/survey.js");
  const { AI } = await import("../server/ai.js");
  const { emptyState } = await import("../server/domain.js");
  const state = { ...emptyState(), surveys: rows() };
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const summarizer = new DashboardSummarizer({
    enabled: true,
    apiKey: "fake",
    fetcher: fake(async () => {
      await gate;
      return response(result());
    }),
  });
  const service = new SurveyService(
    new Database({
      read: async () => structuredClone(state),
      write: async () => {
        throw Error("Teste somente leitura");
      },
    }),
    {
      ready: () => false,
      send: async () => {
        throw Error("Nenhuma mensagem pode ser enviada");
      },
    },
    new AI(false),
  );
  const origin = "http://localhost:5173";
  const app = createApp(
    service,
    { status: "desconectado", qr: null, connect: async () => {} },
    {
      demo: false,
      local: true,
      user: "rh",
      password: "senha-ficticia-isolada",
      secret: "segredo-ficticio-de-teste-com-mais-de-32",
      origin,
      production: false,
    },
    undefined,
    summarizer,
  );
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${(server.address() as any).port}`;
  try {
    assert.equal((await fetch(base + "/api/dashboard")).status, 401);
    const login = await fetch(base + "/api/login", {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({ user: "rh", password: "senha-ficticia-isolada" }),
    });
    const headers = { cookie: login.headers.get("set-cookie")!.split(";")[0] };
    const first = (await (
      await fetch(base + "/api/dashboard?unit=DIST%20PE", { headers })
    ).json()) as any;
    assert.equal(first.completed, 1);
    assert.equal(first.executiveSummary.status, "pending");
    release();
    await summarizer.idle();
    const ready = (await (
      await fetch(base + "/api/dashboard?unit=DIST%20PE", { headers })
    ).json()) as any;
    assert.equal(ready.executiveSummary.status, "ready");
    assert.equal(ready.executiveSummary.analyzedBase, 1);
    assert.deepEqual(
      ready.executiveSummary.findings[0].evidence.map((e: any) => e.surveyId),
      ["private-id-a"],
    );
  } finally {
    release();
    await summarizer.idle();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("interpretação distingue decisão de sair, experiência e recorte misto sem alterar categorias", async () => {
  assert.match(
    reportingLanguage("Pedido de demissão").mainTitle,
    /Motivos principais/,
  );
  assert.match(
    reportingLanguage("Desligamento pela empresa").mainTitle,
    /experiência/,
  );
  assert.match(reportingLanguage().mainTitle, /Temas/);
  const records = rows().map((row, i) => ({
    ...row,
    separationType:
      i === 0
        ? ("Pedido de demissão" as const)
        : ("Desligamento pela empresa" as const),
  }));
  const data = metrics(records);
  const sources = buildSummaryInput(data, records).sources;
  assert.deepEqual(
    new Set(sources.map((s) => s.separationType)),
    new Set(["Pedido de demissão", "Desligamento pela empresa"]),
  );
  const summary = new DashboardSummarizer({
    enabled: true,
    apiKey: "fake",
    fetcher: fake((body) => {
      assert.match(body.instructions, /aspectos da experiência/);
      assert.match(
        body.instructions,
        /não pode combinar evidências de tipos diferentes/,
      );
      return response({
        findings: [
          {
            kind: "relato",
            title: "Escuta da liderança",
            description: "Os relatos apontam falta de escuta.",
            evidence: [
              { ref: "R1", field: "main", quote: "Liderança" },
              { ref: "R2", field: "main", quote: "Liderança" },
            ],
          },
        ],
      });
    }),
  });
  await summary.snapshot(data, records);
  await summary.idle();
  assert.equal((await summary.snapshot(data, records)).status, "unavailable");
  const company = metrics(records, "", "", {
    separationType: "Desligamento pela empresa",
  });
  const csv = csvReport(
    { ...company, updatedAt: "2026-12-09T12:00:00Z", stale: false },
    { from: "", to: "", mode: "local" },
  );
  assert.match(csv, /Aspecto principal/);
  assert.match(csv, /experiência de trabalho/);
});
