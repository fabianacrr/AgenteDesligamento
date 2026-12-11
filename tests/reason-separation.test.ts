import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyState, surveyQuestions, type State } from "../server/domain.js";
import { questionInteraction } from "../server/interactive.js";
import { Database } from "../server/storage.js";
import { SurveyService } from "../server/survey.js";
import { AI } from "../server/ai.js";
import { metrics } from "../server/metrics.js";
import { biSurveys } from "./fixtures/bi.js";
import { csvReport } from "../client/dashboard/exports.js";

function fixture() {
  let state = emptyState();
  const service = new SurveyService(
    new Database({
      read: async () => structuredClone(state),
      write: async (next: State) => {
        state = structuredClone(next);
      },
    }),
    { ready: () => true, send: async () => crypto.randomUUID() },
    new AI(false),
  );
  return { service, state: () => state };
}

test("novas pesquisas separam salário e benefícios no principal e adicional", async () => {
  const f = fixture();
  const s = await f.service.create(
    "Pessoa fictícia",
    "81999998888",
    crypto.randomUUID(),
  );
  assert.equal(s.questionnaireVersion, 2);
  const opening = f.state().messages[0];
  assert.match(opening.text, /1 — Salário\n2 — Benefícios/);
  assert.doesNotMatch(opening.text, /Salário e benefícios/);
  assert.equal(opening.interaction!.choices.length, 8);
  await f.service.receive("main", s.phone, opening.interaction!.choices[0].id);
  const additional = f.state().messages.at(-1)!;
  assert.ok(
    !additional.interaction!.choices.some((c) => c.label === "Salário"),
  );
  const benefit = additional.interaction!.choices.find(
    (c) => c.label === "Benefícios",
  )!;
  await f.service.receive("additional", s.phone, benefit.id);
  await f.service.receive("finish", s.phone, "pular");
  const d = metrics(f.state().surveys);
  assert.equal(f.state().surveys[0].main, "Salário");
  assert.equal(f.state().surveys[0].additional, "Benefícios");
  assert.equal(d.main.find((r) => r.label === "Salário")!.count, 1);
  assert.equal(d.additional.find((r) => r.label === "Benefícios")!.count, 1);
  assert.equal(
    d.main.find((r) => r.label === "Salário e benefícios"),
    undefined,
  );
});

test("conversas antigas preservam o significado dos números e dos lembretes", async () => {
  const f = fixture();
  const s = await f.service.create(
    "Pessoa fictícia",
    "81999998888",
    crypto.randomUUID(),
  );
  delete f.state().surveys[0].questionnaireVersion;
  delete f.state().surveys[0].questionTexts;
  const opening = f.state().messages[0];
  opening.text = surveyQuestions({})[0];
  opening.interaction = questionInteraction(opening.id, 0, null, 1);
  const reminder = await f.service.remind(s.id, crypto.randomUUID());
  assert.match(reminder.text, /1 — Salário e benefícios/);
  await f.service.receive(
    "legacy-main",
    s.phone,
    opening.interaction.choices[0].id,
  );
  await f.service.receive("legacy-additional", s.phone, "2");
  await f.service.receive("legacy-finish", s.phone, "pular");
  assert.equal(f.state().surveys[0].main, "Salário e benefícios");
  assert.equal(f.state().surveys[0].additional, "Liderança");
  const d = metrics(f.state().surveys);
  assert.equal(
    d.main.find((r) => r.label === "Salário e benefícios")!.count,
    1,
  );
  assert.equal(d.main.find((r) => r.label === "Salário")!.count, 0);
  assert.equal(d.main.find((r) => r.label === "Benefícios")!.count, 0);
});

test("Outro motivo continua pedindo detalhe para número 7 antigo e 8 novo", async () => {
  for (const version of [undefined, 2] as const) {
    const f = fixture();
    const s = await f.service.create(
      "Pessoa fictícia",
      "81999998888",
      crypto.randomUUID(),
    );
    f.state().surveys[0].questionnaireVersion = version;
    if (!version) delete f.state().surveys[0].questionTexts;
    const opening = f.state().messages[0];
    opening.interaction = questionInteraction(
      opening.id,
      0,
      null,
      version ?? 1,
    );
    await f.service.receive("other", s.phone, version ? "8" : "7");
    assert.equal(f.state().surveys[0].main, "Outro motivo");
    assert.equal(f.state().surveys[0].pendingOther, 0);
    await f.service.receive("detail", s.phone, "Distância da unidade");
    assert.equal(
      f.state().surveys[0].otherDetails?.main,
      "Distância da unidade",
    );
  }
});

test("histórico combinado e respostas separadas mantêm denominadores e exportação", () => {
  const rows = ["Salário", "Benefícios", "Salário e benefícios"].map(
    (main, i) => ({
      ...structuredClone(biSurveys[0]),
      id: `reason-${i}`,
      main,
      additional: null,
      sector: "TI",
      region: "Nordeste",
    }),
  );
  const before = structuredClone(rows);
  const d = metrics(rows);
  assert.equal(d.mainBase, 3);
  assert.equal(
    d.main.reduce((n, r) => n + r.count, 0),
    3,
  );
  const sector = d.organization.sectors.find((s) => s.label === "TI")!;
  assert.equal(sector.base, 3);
  for (const reason of ["Salário", "Benefícios", "Salário e benefícios"])
    assert.equal(sector.reasons.find((r) => r.label === reason)!.count, 1);
  const csv = csvReport(
    { ...d, updatedAt: new Date().toISOString(), stale: false },
    { from: "", to: "", mode: "demo" },
  );
  assert.match(csv, /"Salário";"1";"3"/);
  assert.match(csv, /"Benefícios";"1";"3"/);
  assert.match(csv, /"Salário e benefícios";"1";"3"/);
  assert.deepEqual(rows, before);
});
