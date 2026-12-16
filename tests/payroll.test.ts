import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { csvRows, parsePayroll, PayrollQueue } from "../server/payroll.js";
import { Database } from "../server/storage.js";
import { emptyState, type State } from "../server/domain.js";
import { SurveyService } from "../server/survey.js";
import { AuditTrail } from "../server/audit.js";
import { AI } from "../server/ai.js";

const headers = [
  "matricula",
  "nome",
  "grupo_desligamento",
  "data_admissao",
  "data_desligamento",
  "nome_fantasia_ref",
  "departamento",
  "telefones",
  "numemp_ref",
  "codigo_estabelecimento",
];
const values = [
  headers,
  [
    "123",
    "Pessoa Exemplo",
    "Involuntário",
    "2022-03-14",
    "2026-12-04",
    "DIST PE",
    "Financeiro",
    "",
    "1",
    "1",
  ],
  [
    "124",
    "Pessoa Voluntária",
    "Voluntário",
    "2023-03-14",
    "2026-12-03",
    "DIST PE",
    "TI",
    "",
    "1",
    "1",
  ],
  [
    "125",
    "Transferência",
    "Transferência",
    "2023-03-14",
    "2026-12-03",
    "DIST PE",
    "TI",
    "",
    "1",
    "1",
  ],
];
test("importação lê CSV em coluna única, conserva nomes e ignora grupos fora dos dois roteiros", () => {
  const csv = values.map((row) => [
    row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(","),
  ]);
  const normal = parsePayroll(values),
    packed = parsePayroll(csv);
  assert.deepEqual(packed, normal);
  assert.equal(packed.people.length, 2);
  assert.equal(packed.excluded, 1);
  assert.equal(packed.people[0].separationType, "Desligamento pela empresa");
  assert.equal(packed.people[1].separationType, "Pedido de demissão");
  assert.deepEqual(parsePayroll([...values, values[1]]), normal);
  assert.deepEqual(
    csvRows('"um, dois","aspas ""duplas"""\r\n"linha\nnova",ok'),
    [
      ["um, dois", 'aspas "duplas"'],
      ["linha\nnova", "ok"],
    ],
  );
  assert.throws(() => parsePayroll([["nome"]]), /coluna obrigatória/);
});

test("fila persiste pendência, exige comunicação e telefone, envia uma única pesquisa mesmo após reiniciar", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "escuta-payroll-"));
  const audit = new AuditTrail(path.join(dir, "audit.jsonl"));
  let state = emptyState(),
    sends = 0;
  const service = new SurveyService(
    new Database({
      read: async () => structuredClone(state),
      write: async (next: State) => {
        state = structuredClone(next);
      },
    }),
    { ready: () => true, send: async () => `fake-${++sends}` },
    new AI(false),
  );
  try {
    await writeFile(
      path.join(dir, "payroll-source.json"),
      JSON.stringify({
        values,
        spreadsheetId: "ficticio",
        sheetName: "Folha",
        importedAt: "2026-12-08T12:00:00Z",
      }),
    );
    const queue = new PayrollQueue(dir, service, audit);
    await queue.init();
    assert.equal(sends, 0);
    const entry = (await queue.list()).people[0];
    await assert.rejects(
      queue.review(
        entry.id,
        { phone: "81999998888", communicated: false },
        true,
      ),
      /Confirme/,
    );
    await assert.rejects(
      queue.review(
        entry.id,
        { phone: "", communicated: true, validatedSector: "Financeiro" },
        true,
      ),
      /WhatsApp/,
    );
    await assert.rejects(
      queue.review(
        entry.id,
        { phone: "123", communicated: true, validatedSector: "Financeiro" },
        true,
      ),
      /válido/,
    );
    await assert.rejects(
      queue.review(
        entry.id,
        { phone: "81999998888", communicated: true },
        true,
      ),
      /setor validado/,
    );
    await queue.review(
      entry.id,
      { phone: "", communicated: false, validatedSector: "Financeiro" },
      false,
    );
    assert.equal(sends, 0);
    const restored = new PayrollQueue(dir, service, audit);
    await restored.init();
    assert.equal((await restored.list()).people[0].phone, "");
    assert.equal(
      (await restored.list()).people[0].validatedSector,
      "Financeiro",
    );
    assert.equal((await restored.analyticsRecords())[0].sector, "Financeiro");
    const [first, repeat] = await Promise.all([
      restored.review(
        entry.id,
        {
          phone: "81999998888",
          communicated: true,
          validatedSector: "Financeiro",
        },
        true,
        "analista@magnumtires.com.br",
      ),
      restored.review(
        entry.id,
        {
          phone: "81999998888",
          communicated: true,
          validatedSector: "Financeiro",
        },
        true,
        "analista@magnumtires.com.br",
      ),
    ]);
    assert.equal(first.surveyId, repeat.surveyId);
    assert.equal(sends, 1);
    assert.equal(state.surveys.length, 1);
    assert.equal(state.surveys[0].invitedBy, "analista@magnumtires.com.br");
    assert.match(state.surveys[0].questionTexts![0], /Pensando no seu período/);
    assert.equal(state.surveys[0].sector, "Financeiro");
    assert.equal(state.surveys[0].exitDate, "2026-12-04");
    assert.equal((await restored.list()).people[0].status, "enviada");
    await restored.review(
      entry.id,
      { phone: "", communicated: false, validatedSector: "DHO" },
      false,
      "analista@magnumtires.com.br",
    );
    assert.equal(state.surveys[0].sector, "DHO");
    assert.equal((await restored.list()).people[0].sector, "Financeiro");
    assert.equal((await restored.analyticsRecords())[0].sector, "DHO");
    assert.equal(sends, 1);
    const final = new PayrollQueue(dir, service, audit);
    await final.init();
    await final.review(
      entry.id,
      {
        phone: "81999998888",
        communicated: true,
        validatedSector: "Financeiro",
      },
      true,
    );
    assert.equal(sends, 1);
    const events = await audit.list({ surveyId: first.surveyId });
    assert.ok(
      events.some(
        (e) => e.action === "validation" && e.details?.communicated === true,
      ),
    );
    assert.equal(
      events.filter((e) => e.action === "invitation" && e.phase === "requested")
        .length,
      1,
    );
    assert.doesNotMatch(
      await readFile(path.join(dir, "audit.jsonl"), "utf8"),
      /5581999998888/,
    );
    assert.equal(
      JSON.parse(await readFile(path.join(dir, "payroll-queue.json"), "utf8"))
        .reviews[entry.id].surveyId,
      first.surveyId,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
