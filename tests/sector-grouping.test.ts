import { test } from "node:test";
import assert from "node:assert/strict";
import { canonicalSectorLabel } from "../server/sector-options.js";
import { metrics } from "../server/metrics.js";
import { payrollSeparationAnalysis } from "../server/payroll-metrics.js";
import { biSurveys } from "./fixtures/bi.js";

test("setores perdem apenas o complemento da unidade sem misturar áreas diferentes", () => {
  for (const value of [
    "Financeiro - DIST PE",
    "financeiro – Dist SC",
    "Financeiro — Norte Tires Acre",
    " Financeiro  -  MARAJOARA PA ",
  ])
    assert.equal(canonicalSectorLabel(value), "Financeiro");
  assert.equal(
    canonicalSectorLabel("Vendas - Dist Piauhy - Teresina PI"),
    "Vendas",
  );
  assert.equal(canonicalSectorLabel("Vendas MT TANGARA"), "Vendas");
  assert.equal(canonicalSectorLabel("Vendas - NC CACOAL"), "Vendas");
  assert.equal(canonicalSectorLabel("Vendas Matriz"), "Vendas");
  assert.equal(
    canonicalSectorLabel("Transporte - TRANSPORTADORA PE"),
    "Transporte",
  );
  assert.equal(
    canonicalSectorLabel("Infra Estrutura - DIST PE"),
    "Infraestrutura",
  );
  assert.equal(canonicalSectorLabel("Comercial MT ALTA FLORESTA"), "Comercial");
  assert.equal(
    canonicalSectorLabel("Administrativo DIST MT ALTA FLORESTA"),
    "Administrativo",
  );
  assert.equal(canonicalSectorLabel("Operação - NAC CE"), "Operações");
  assert.equal(canonicalSectorLabel("Ti - DIST PE"), "TI");
  assert.equal(
    canonicalSectorLabel("Vendas - Comercial"),
    "Vendas - Comercial",
  );
  assert.equal(
    canonicalSectorLabel("Planejamento - Estratégia"),
    "Planejamento - Estratégia",
  );
  assert.equal(canonicalSectorLabel("Importadora SC"), "Importadora SC");
  assert.equal(canonicalSectorLabel("Distribuidora RS"), "Distribuidora RS");
  assert.equal(
    canonicalSectorLabel("Magnum Auto Center"),
    "Magnum Auto Center",
  );
  assert.equal(canonicalSectorLabel("Implantação"), "Implantação");
});
test("dashboard soma o setor entre unidades e preserva filtros, contagens e dados originais", () => {
  const people = [
    {
      unit: "DIST PE",
      sector: "Financeiro - DIST PE",
      exitDate: "2026-12-01",
      separationType: "Pedido de demissão" as const,
    },
    {
      unit: "DIST DF",
      sector: "Financeiro - DIST DF",
      exitDate: "2026-12-02",
      separationType: "Desligamento pela empresa" as const,
    },
    {
      unit: "DIST PE",
      sector: "Comercial - DIST PE",
      exitDate: "2026-12-03",
      separationType: "Pedido de demissão" as const,
    },
    {
      unit: "PNEU1 CEASA",
      sector: "Importadora SC",
      exitDate: "2026-12-04",
      separationType: "Pedido de demissão" as const,
    },
  ];
  people.forEach((person) => Object.assign(person, { sectorValidated: true }));
  const original = structuredClone(people);
  const all = payrollSeparationAnalysis(people);
  assert.equal(all.base, 4);
  const finance = all.sectors.find((s) => s.label === "Financeiro")!;
  assert.equal(finance.count, 2);
  assert.deepEqual(
    finance.types.map((t) => t.count),
    [1, 1],
  );
  assert.equal(all.sectors.find((s) => s.label === "Importadora SC")?.count, 1);
  assert.equal(
    payrollSeparationAnalysis(people, "", "", {
      sector: "Financeiro",
      unit: "DIST PE",
    }).base,
    1,
  );
  assert.equal(
    payrollSeparationAnalysis(people, "", "", {
      sector: "Financeiro - DIST DF",
    }).base,
    2,
  );
  const surveys = people.slice(0, 3).map((person, i) => ({
    ...structuredClone(biSurveys[0]),
    ...person,
    id: `sector-${i}`,
  }));
  const data = metrics(surveys, "", "", {}, people);
  assert.equal(
    data.organization.sectors.find((s) => s.label === "Financeiro")?.sent,
    2,
  );
  assert.equal(
    data.separationBySector.find((s) => s.label === "Financeiro")?.count,
    2,
  );
  assert.equal(
    data.organization.options.sector.some((s) => s.includes(" - DIST")),
    false,
  );
  assert.ok(data.organization.options.unit.includes("PNEU1 CEASA"));
  assert.equal(
    metrics(surveys, "", "", { sector: "Financeiro", unit: "DIST DF" }, people)
      .sent,
    1,
  );
  assert.deepEqual(people, original);
  assert.equal(surveys[0].sector, "Financeiro - DIST PE");
});
