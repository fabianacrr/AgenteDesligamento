import { test } from "node:test";
import assert from "node:assert/strict";
import { metrics } from "../server/metrics.js";
import { biSurveys } from "./fixtures/bi.js";
import { csvReport } from "../client/dashboard/exports.js";

const base = {
  ...structuredClone(biSurveys[0]),
  sentAt: "2026-11-05T12:00:00Z",
  sector: "TI",
  region: "Nordeste",
  additional: null,
};
const rows = [
  {
    ...base,
    id: "request-done",
    separationType: "Pedido de demissão" as const,
  },
  {
    ...base,
    id: "request-waiting",
    separationType: "Pedido de demissão" as const,
    region: "Sul",
    status: "aguardando" as const,
    main: null,
    answers: [],
  },
  {
    ...base,
    id: "company",
    separationType: "Desligamento pela empresa" as const,
    main: "Benefícios",
  },
  {
    ...base,
    id: "legacy",
    sentAt: "2026-10-10T12:00:00Z",
    main: "Motivos pessoais",
  },
];

test("tipos de desligamento usam pesquisas enviadas e preservam registros sem tipo", () => {
  const original = structuredClone(rows);
  const d = metrics(rows);
  assert.deepEqual(d.separationTypes, [
    {
      label: "Pedido de demissão",
      count: 2,
      completed: 1,
      share: 50,
      participation: 50,
    },
    {
      label: "Desligamento pela empresa",
      count: 1,
      completed: 1,
      share: 25,
      participation: 100,
    },
    {
      label: "Não informado",
      count: 1,
      completed: 1,
      share: 25,
      participation: 100,
    },
  ]);
  assert.equal(
    d.separationTypes.reduce((sum, g) => sum + g.count, 0),
    d.sent,
  );
  assert.deepEqual(rows, original);
});

test("tipo de desligamento combina filtros de período e organização e exporta o recorte", () => {
  const d = metrics(rows, "2026-11-01", "2026-11-30", {
    separationType: "Desligamento pela empresa",
    region: "Nordeste",
    sector: "TI",
  });
  assert.equal(d.sent, 1);
  assert.equal(d.completed, 1);
  assert.equal(d.mainBase, 1);
  assert.equal(d.main.find((g) => g.label === "Benefícios")?.count, 1);
  assert.deepEqual(
    d.records.map((r) => r.id),
    ["company"],
  );
  const csv = csvReport(
    { ...d, updatedAt: new Date().toISOString(), stale: false },
    { from: "2026-11-01", to: "2026-11-30", mode: "demo" },
  );
  assert.ok(csv.includes('"Tipo de desligamento";"Desligamento pela empresa"'));
  assert.ok(csv.includes('"Desligamento pela empresa";"1";"1";"100";"100"'));
  assert.equal(
    metrics(rows, "", "", { separationType: "Não informado" }).sent,
    1,
  );
});

test("tipos sem envios ficam zerados sem contar falhas nem produzir porcentagem inválida", () => {
  const d = metrics([
    { ...rows[0], sentAt: undefined, sendStatus: "falha" as const },
  ]);
  assert.equal(d.sent, 0);
  assert.equal(d.failed, 1);
  assert.equal(d.separationTypes.length, 3);
  for (const group of d.separationTypes) {
    assert.equal(group.count, 0);
    assert.equal(group.share, 0);
    assert.equal(group.participation, 0);
  }
  assert.ok(
    metrics(rows, "2027-01-01", "2027-01-31").separationTypes.every(
      (g) => g.count === 0,
    ),
  );
});
test("painel de tipos exclui históricos pendentes sem inventar categorias ou percentuais", () => {
  const before = structuredClone(rows);
  const d = metrics(rows);
  assert.equal(d.sent, 4);
  assert.equal(d.separationAnalysis.base, 3);
  assert.equal(d.separationAnalysis.pending, 1);
  assert.equal(d.separationAnalysis.types.length, 2);
  assert.deepEqual(
    d.separationAnalysis.types.map((type) => type.count),
    [2, 1],
  );
  assert.ok(
    Math.abs(
      d.separationAnalysis.types.reduce((n, type) => n + type.share, 0) - 100,
    ) < 0.001,
  );
  const empty = metrics([rows[3]]);
  assert.equal(empty.separationAnalysis.base, 0);
  assert.equal(empty.separationAnalysis.pending, 1);
  assert.ok(
    empty.separationAnalysis.types.every(
      (type) => type.count === 0 && type.share === 0,
    ),
  );
  assert.ok(
    empty.separationAnalysis.sectors.every((sector) => sector.count === 0),
  );
  assert.deepEqual(rows, before);
});

test("tipos por setor calculam percentuais dentro do setor e participação no recorte sem excluir quem aguarda", () => {
  const input = [
    rows[0],
    { ...rows[1], sector: "Financeiro" },
    rows[2],
    { ...rows[3], sector: undefined },
  ];
  const d = metrics(input);
  const ti = d.separationBySector.find((s) => s.label === "TI")!;
  assert.equal(ti.count, 2);
  assert.equal(ti.share, 50);
  assert.deepEqual(
    ti.types.map((t) => [t.count, t.share]),
    [
      [1, 50],
      [1, 50],
      [0, 0],
    ],
  );
  const finance = d.separationBySector.find((s) => s.label === "Financeiro")!;
  assert.equal(finance.count, 1);
  assert.equal(finance.types[0].share, 100);
  const unknown = d.separationBySector.find(
    (s) => s.label === "Não informado",
  )!;
  assert.equal(unknown.types[2].count, 1);
  assert.equal(unknown.share, 25);
  const empty = d.separationBySector.find((s) => s.label === "Contabilidade")!;
  assert.equal(empty.count, 0);
  assert.ok(empty.types.every((t) => t.count === 0 && t.share === 0));
  assert.equal(
    d.separationBySector.reduce((n, s) => n + s.count, 0),
    d.sent,
  );
  const filtered = metrics(input, "2026-11-01", "2026-11-30", {
    region: "Nordeste",
    sector: "TI",
    separationType: "Desligamento pela empresa",
  });
  assert.equal(filtered.separationBySector.length, 1);
  assert.equal(filtered.separationBySector[0].types[1].share, 100);
  const csv = csvReport(
    { ...d, updatedAt: "2026-11-09T12:00:00Z", stale: false },
    { from: "", to: "", mode: "demo" },
  );
  assert.ok(csv.includes('"TI";"Pedido de demissão";"1";"2";"50";"66,67"'));
  assert.ok(!csv.includes('"Não informado";"Não informado"'));
});
