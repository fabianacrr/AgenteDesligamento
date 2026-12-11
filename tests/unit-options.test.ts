import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultUnits } from "../server/unit-options.js";
import { metrics } from "../server/metrics.js";
import { biSurveys } from "./fixtures/bi.js";
import { canonicalOrganizationLabel } from "../server/sector-options.js";

test("unidades cadastradas são distintas e mantêm os nomes fornecidos", () => {
  assert.equal(defaultUnits.length, 57);
  assert.equal(new Set(defaultUnits).size, 57);
  assert.equal(canonicalOrganizationLabel(" dist pe "), "DIST PE");
  assert.ok(defaultUnits.includes("TIRES DESTRIBUIDORA MT"));
  assert.ok(defaultUnits.includes("TIRES DISTRIBUIDORA MT"));
});

test("gráficos por unidade usam a unidade real, preservam os denominadores e não convertem regiões antigas", () => {
  const base = {
    ...biSurveys[0],
    status: "concluída" as const,
    region: "Nordeste",
    sentAt: "2026-11-05T12:00:00Z",
    main: "Salário",
    sector: "TI",
  };
  const rows = [
    { ...base, id: "a", unit: "DIST PE" },
    {
      ...base,
      id: "b",
      unit: "DIST PE",
      status: "aguardando" as const,
      main: null,
    },
    { ...base, id: "c", unit: "DIST SP" },
    { ...base, id: "legacy", unit: undefined },
  ];
  const d = metrics(rows);
  assert.ok(d.organization.options.unit.includes("DIST CONFRESA"));
  const pe = d.organization.units.find((g) => g.label === "DIST PE")!;
  assert.equal(pe.sent, 2);
  assert.equal(pe.completed, 1);
  assert.equal(pe.participation, 50);
  assert.ok(!d.organization.units.some((g) => g.label === "Nordeste"));
  assert.equal(
    d.organization.units.find((g) => g.label === "Não informado")?.completed,
    1,
  );
  assert.equal(
    d.organization.months[0].units.find((g) => g.label === "DIST PE")?.count,
    1,
  );
  assert.equal(d.organization.missingContext, 1);
  const filtered = metrics(rows, "", "", { unit: "DIST PE" });
  assert.equal(filtered.sent, 2);
  assert.equal(filtered.participation, 50);
  assert.deepEqual(
    filtered.records.map((s) => s.id),
    ["a", "b"],
  );
});
