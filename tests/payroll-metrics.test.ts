import { test } from "node:test";
import assert from "node:assert/strict";
import { metrics } from "../server/metrics.js";
import { payrollSeparationAnalysis } from "../server/payroll-metrics.js";
import type { Organization } from "../server/organization.js";
import { emptyState } from "../server/domain.js";
import { SurveyService } from "../server/survey.js";
import { Database } from "../server/storage.js";
import { AI } from "../server/ai.js";
import { PayrollQueue } from "../server/payroll.js";
import { createApp } from "../server/app.js";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
const people: (Organization & { sectorValidated: boolean })[] = [
  {
    sectorValidated: true,
    unit: "DIST PE",
    sector: "TI",
    exitDate: "2026-12-01",
    separationType: "Pedido de demissão",
  },
  {
    sectorValidated: true,
    unit: "DIST PE",
    sector: "TI",
    exitDate: "2026-12-02",
    separationType: "Desligamento pela empresa",
  },
  {
    sectorValidated: true,
    unit: "DIST DF",
    sector: "Financeiro",
    exitDate: "2026-12-03",
    separationType: "Desligamento pela empresa",
  },
  {
    sectorValidated: true,
    unit: "DIST PE",
    sector: "TI",
    exitDate: "2026-11-01",
    separationType: "Pedido de demissão",
  },
];
test("tipos usam a folha sem convites, filtram pela data de desligamento e preservam métricas das pesquisas", () => {
  const data = metrics(
    [],
    "2026-12-01",
    "2026-12-31",
    { dateField: "sentAt" },
    people,
  );
  assert.equal(data.sent, 0);
  assert.equal(data.completed, 0);
  assert.equal(data.separationAnalysis.source, "payroll");
  assert.equal(data.separationAnalysis.base, 3);
  assert.deepEqual(
    data.separationAnalysis.types.map((t) => t.count),
    [1, 2],
  );
  assert.deepEqual(
    data.separationAnalysis.sectors.map((s) => [s.label, s.count]),
    [
      ["TI", 2],
      ["Financeiro", 1],
    ],
  );
  assert.deepEqual(
    data.separationAnalysis.sectors[0].types.map((t) => t.share),
    [50, 50],
  );
  assert.equal(
    payrollSeparationAnalysis(people, "", "", { unit: "DIST DF" }).base,
    1,
  );
  assert.equal(
    payrollSeparationAnalysis(people, "", "", {
      sector: "TI",
      separationType: "Desligamento pela empresa",
    }).base,
    3,
  );
  assert.equal(payrollSeparationAnalysis(people, "2027-01-01").base, 0);
  assert.equal(metrics([], "", "", {}, []).separationAnalysis.base, 0);
});
test("dashboard usa o snapshot da folha e convites repetidos não duplicam a população", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "rh-payroll-metrics-"));
  let state = emptyState();
  let sends = 0;
  const service = new SurveyService(
    new Database({
      read: async () => structuredClone(state),
      write: async (next) => {
        state = structuredClone(next);
      },
    }),
    { ready: () => true, send: async () => `fake-${++sends}` },
    new AI(false),
  );
  await writeFile(
    path.join(dir, "payroll-queue.json"),
    JSON.stringify({
      people: people.map((p, i) => ({
        ...p,
        id: String(i),
        name: "Pessoa fictícia",
        registration: String(i),
        sourcePhone: "",
        sourceGroup: "",
        sourceReason: "",
      })),
      reviews: {},
      excluded: 0,
    }),
  );
  const queue = new PayrollQueue(dir, service);
  await queue.init();
  const server = createApp(
    service,
    { status: "conectado", qr: null, connect: async () => {} },
    {
      demo: true,
      user: "rh",
      password: "payroll-metrics-test",
      secret: "s".repeat(40),
      origin: "http://rh.test",
      production: false,
    },
    undefined,
    undefined,
    queue,
  ).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${(server.address() as any).port}`;
  try {
    const login = await fetch(base + "/api/login", {
      method: "POST",
      headers: { origin: "http://rh.test", "content-type": "application/json" },
      body: JSON.stringify({ user: "rh", password: "payroll-metrics-test" }),
    });
    const cookie = login.headers.get("set-cookie")!.split(";")[0];
    const snapshot = async () => {
      const res = await fetch(
        base + "/api/dashboard?from=2026-12-01&to=2026-12-31&fresh=1",
        { headers: { cookie } },
      );
      assert.equal(res.status, 200);
      return res.json();
    };
    const before = await snapshot();
    assert.equal(before.separationAnalysis.base, 3);
    assert.equal(before.sent, 0);
    assert.equal(before.separationAnalysis.sectorBase, 0);
    assert.equal(before.separationAnalysis.sectorPending, 3);
    assert.deepEqual(before.separationAnalysis.sectors, []);
    await queue.review(
      "0",
      { phone: "", communicated: false, validatedSector: "RH" },
      false,
    );
    const validated = await snapshot();
    assert.equal(validated.separationAnalysis.base, 3);
    assert.equal(validated.separationAnalysis.sectorBase, 1);
    assert.equal(validated.separationAnalysis.sectorPending, 2);
    assert.equal(validated.separationAnalysis.sectors[0].label, "RH");
    assert.equal(validated.separationAnalysis.sectors[0].share, 100);
    assert.equal(sends, 0);
    const invitation = await queue.review(
      "0",
      { phone: "81999998888", communicated: true },
      true,
    );
    await service.restart(invitation.surveyId!, crypto.randomUUID());
    const after = await snapshot();
    assert.deepEqual(after.separationAnalysis, validated.separationAnalysis);
    assert.equal(state.surveys.length, 2);
    assert.equal(sends, 2);
    assert.equal(
      JSON.stringify(await queue.analyticsRecords()).includes(
        "Pessoa fictícia",
      ),
      false,
    );
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await rm(dir, { recursive: true, force: true });
  }
});

test("setores exigem validação por pessoa, preservam RH e DHO distintos e não reduzem o total geral", () => {
  const rows = [
    { ...people[0], sector: "RH", sectorValidated: true },
    { ...people[1], sector: "DHO", sectorValidated: true },
    { ...people[2], sector: "Distribuidora SC", sectorValidated: false },
    { ...people[2], sector: undefined, sectorValidated: true },
  ];
  const data = payrollSeparationAnalysis(rows);
  assert.equal(data.base, 4);
  assert.equal(data.sectorBase, 2);
  assert.equal(data.sectorPending, 2);
  assert.deepEqual(data.sectors.map((row) => row.label).sort(), ["DHO", "RH"]);
  assert.deepEqual(
    data.sectors.map((row) => row.share),
    [50, 50],
  );
  const pending = payrollSeparationAnalysis(
    rows.map((row) => ({ ...row, sectorValidated: false })),
  );
  assert.equal(pending.base, 4);
  assert.equal(pending.sectorPending, 4);
  assert.deepEqual(pending.sectors, []);
});
