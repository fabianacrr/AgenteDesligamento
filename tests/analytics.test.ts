import { test } from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import { metrics } from "../server/metrics.js";
import { textualThemes, previousPeriod } from "../server/analytics.js";
import { csvReport, createPresentation } from "../client/dashboard/exports.js";
import { biSurveys } from "./fixtures/bi.js";
const context = { from: "", to: "", mode: "demo" as const };
const snapshot = () => ({
  ...metrics(biSurveys),
  updatedAt: "2026-10-23T12:00:00Z",
  stale: false,
});
test("menções deduplicam uma pesquisa entre motivo principal e adicional", () => {
  const s = structuredClone(biSurveys[0]);
  s.additional = s.main;
  const d = metrics([s]);
  assert.equal(d.mentions.find((r) => r.label === s.main)?.count, 1);
  assert.equal(d.mentions.find((r) => r.label === s.main)?.main, 1);
  assert.equal(d.mentions.find((r) => r.label === s.main)?.additional, 1);
  assert.equal(d.classifiedBase, 1);
});
test("temas são menções por pesquisa, sem substituir Outro motivo", () => {
  const s = structuredClone(biSurveys[19]);
  const d = metrics([s]);
  assert.equal(d.other.count, 1);
  assert.equal(d.records[0].main, "Outro motivo");
  assert.equal(
    d.themes.find((t) => t.label === "Deslocamento e localização")?.count,
    1,
  );
  assert.equal(
    d.other.themes.find((t) => t.label === "Comunicação e processos")?.count,
    1,
  );
  assert.equal(d.other.records.length, 1);
  assert.deepEqual(textualThemes(["1", "não", "pular"]), []);
  assert.deepEqual(textualThemes(["salário salário salário"]), [
    "Remuneração e benefícios",
  ]);
});
test("ideias do dashboard consideram apenas a resposta aberta da pergunta 3", () => {
  const first = structuredClone(biSurveys[0]);
  first.answers = ["salário e benefícios", "não", "Melhorar a comunicação"];
  const second = structuredClone(biSurveys[1]);
  second.answers = ["comunicação com liderança", "não", "pular"];
  const d = metrics([first, second]);
  assert.equal(d.suggestionBase, 1);
  assert.deepEqual(d.suggestions, [
    { label: "Comunicação e processos", count: 1 },
  ]);
  assert.deepEqual(d.records[0].suggestionThemes, ["Comunicação e processos"]);
});
test("filtros de data e comparação usam períodos contíguos com a mesma duração", () => {
  assert.deepEqual(previousPeriod("2026-10-01", "2026-10-31"), {
    from: "2026-08-31",
    to: "2026-09-30",
  });
  assert.equal(previousPeriod("", ""), null);
  const d = metrics(biSurveys, "2026-10-01", "2026-10-31");
  assert.equal(d.sent, 9);
  assert.equal(d.previous?.sent, 7);
  assert.equal(d.records.length, d.sent);
  assert.equal(d.mainBase, 4);
  assert.equal(d.other.count, 4);
});
test("funil, qualidade, amostra vazia e empate são explícitos", () => {
  const d = snapshot();
  assert.equal(d.funnel[0].count, d.sent);
  assert.equal(d.funnel[1].count, 24);
  assert.equal(d.funnel[3].count, 23);
  assert.equal(d.mainPending, 1);
  assert.equal(d.human, 1);
  assert.equal(d.classificationCoverage, (23 / 24) * 100);
  const zero = metrics([]);
  assert.equal(zero.participation, 0);
  assert.equal(zero.classificationCoverage, 0);
  assert.equal(zero.insights[0].kind, "quality");
  assert.equal(zero.records.length, 0);
  const tie = metrics([biSurveys[0], biSurveys[11]]);
  assert.match(tie.insights[0].title, /empatados/);
});
test("CSV contém números e bases do snapshot e não inclui dados pessoais", () => {
  const d = snapshot();
  const csv = csvReport(d, context);
  assert.match(csv, /\ufeff/);
  assert.match(csv, /"Concluídas";"23";"28"/);
  assert.match(csv, /"Outro motivo"/);
  assert.match(csv, /"Base com texto livre"/);
  assert.doesNotMatch(
    csv,
    /Pessoa Fictícia|5581999998888|O transporte é muito longe/,
  );
  const stale = csvReport({ ...d, stale: true }, context);
  assert.match(stale, /"Dados desatualizados";"Sim"/);
});
test("PowerPoint é um arquivo íntegro com 9 slides, gráficos editáveis e dados agregados", async () => {
  const p = await createPresentation(snapshot(), context);
  const bytes = await p.write({ outputType: "nodebuffer", compression: true });
  const zip = await JSZip.loadAsync(bytes as Buffer);
  const slides = Object.keys(zip.files).filter((f) =>
    /^ppt\/slides\/slide\d+\.xml$/.test(f),
  );
  assert.equal(slides.length, 9);
  const charts = Object.keys(zip.files).filter((f) =>
    /^ppt\/charts\/chart\d+\.xml$/.test(f),
  );
  assert.equal(charts.length, 6);
  assert.ok(Object.keys(zip.files).some((f) => f.endsWith(".xlsx")));
  const text = (
    await Promise.all(slides.map((f) => zip.file(f)!.async("text")))
  ).join(" ");
  assert.match(text, /DEMONSTRAÇÃO/);
  assert.match(text, /Motivos principais/);
  assert.match(text, /28/);
  assert.doesNotMatch(
    text,
    /Pessoa Fictícia|5581999998888|O transporte é muito longe/,
  );
});
test("PowerPoint suporta base vazia e identifica snapshot desatualizado", async () => {
  const p = await createPresentation(
    { ...metrics([]), updatedAt: "2026-10-23T12:00:00Z", stale: true },
    context,
  );
  const zip = await JSZip.loadAsync(
    (await p.write({ outputType: "nodebuffer" })) as Buffer,
  );
  const slide = await zip.file("ppt/slides/slide1.xml")!.async("text");
  assert.match(slide, /CACHE DESATUALIZADO/);
});

test("evolução registra zero nos meses sem envios e mantém coorte da conclusão", () => {
  const first = structuredClone(biSurveys[0]),
    last = structuredClone(biSurveys[1]);
  first.sentAt = "2026-07-01T12:00:00Z";
  last.sentAt = "2026-09-01T12:00:00Z";
  last.completedAt = "2026-10-01T12:00:00Z";
  const d = metrics([first, last]);
  assert.deepEqual(
    d.months.map((m) => [m.month, m.sent, m.completed]),
    [
      ["2026-07", 1, 1],
      ["2026-08", 0, 0],
      ["2026-09", 1, 1],
    ],
  );
});
