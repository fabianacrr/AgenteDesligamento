import { test } from "node:test";
import assert from "node:assert/strict";
import {
  emptyState,
  companyQuestionPrompts,
  defaultQuestionPrompts,
  buildQuestions,
  surveyQuestions,
  type State,
} from "../server/domain.js";
import { Database } from "../server/storage.js";
import { SurveyService } from "../server/survey.js";
import { AI } from "../server/ai.js";
import {
  interactiveQuestionText,
  type Interaction,
} from "../server/interactive.js";

function fixture() {
  let state = emptyState();
  const calls: { text: string; interaction?: Interaction }[] = [];
  const db = new Database({
    read: async () => structuredClone(state),
    write: async (next: State) => {
      state = structuredClone(next);
    },
  });
  const service = new SurveyService(
    db,
    {
      ready: () => true,
      formatText: interactiveQuestionText,
      send: async (_phone, text, interaction) => {
        calls.push({ text, interaction });
        return `test-${calls.length}`;
      },
    },
    new AI(false),
  );
  return { service, db, calls, state: () => state };
}

test("empresa usa novos enunciados e mantém os mesmos códigos, categorias e conclusão", async () => {
  const company = fixture();
  const voluntary = fixture();
  const survey = await company.service.create(
    "Pessoa teste",
    "81999998888",
    crypto.randomUUID(),
    false,
    {
      separationType: "Desligamento pela empresa",
    },
  );
  const other = await voluntary.service.create(
    "Pessoa teste",
    "81999998888",
    crypto.randomUUID(),
    false,
    {
      separationType: "Pedido de demissão",
    },
  );
  assert.match(company.calls[0].text, /Pensando no seu período/);
  assert.doesNotMatch(company.calls[0].text, /sua decisão|^\d+ — /m);
  assert.match(voluntary.calls[0].text, /sua decisão/);
  const options = (f: ReturnType<typeof fixture>, index: number) =>
    f.calls[index].interaction!.choices.map(({ value, label }) => ({
      value,
      label,
    }));
  assert.deepEqual(options(company, 0), options(voluntary, 0));
  await company.service.receive("main", survey.phone, "3");
  await voluntary.service.receive("main", other.phone, "3");
  assert.match(company.calls[1].text, /Além desse aspecto, houve outro ponto/);
  assert.deepEqual(options(company, 1), options(voluntary, 1));
  const reminder = await company.service.remind(survey.id, crypto.randomUUID());
  assert.match(reminder.text, /Além desse aspecto/);
  await company.service.receive("additional", survey.phone, "não");
  await voluntary.service.receive("additional", other.phone, "não");
  assert.match(
    company.calls[3].text,
    /Se quiser, você também pode comentar como foi conduzido o seu desligamento/,
  );
  assert.deepEqual(options(company, 3), options(voluntary, 2));
  const suggestion = "Explicar melhor as etapas do desligamento.";
  await company.service.receive("suggestion", survey.phone, suggestion);
  const result = company.state().surveys[0];
  assert.equal(result.status, "concluída");
  assert.equal(result.main, "Liderança");
  assert.equal(result.additional, null);
  assert.deepEqual(result.answers, ["3", "não", suggestion]);
});

test("reenviar seleciona o roteiro da empresa e pesquisas antigas mantêm o texto original", async () => {
  const f = fixture();
  const old = await f.service.create(
    "Pessoa teste",
    "81999998888",
    crypto.randomUUID(),
    false,
    {
      separationType: "Pedido de demissão",
    },
  );
  const original = [...old.questionTexts!];
  await f.db.run(async (state, save) => {
    state.surveys[0].separationType = "Desligamento pela empresa";
    state.questionPrompts = [
      "Personalizada 1?",
      "Personalizada 2?",
      "Personalizada 3?",
    ];
    await save();
  });
  assert.deepEqual(surveyQuestions(f.state().surveys[0]), original);
  const restarted = await f.service.restart(old.id, crypto.randomUUID());
  assert.equal(restarted.separationType, "Desligamento pela empresa");
  companyQuestionPrompts.forEach((prompt, index) =>
    assert.ok(restarted.questionTexts![index].includes(prompt)),
  );
  assert.deepEqual(f.state().surveys[0].questionTexts, original);
});

test("pedido de demissão preserva perguntas configuradas e o formato das instruções é compartilhado", () => {
  const custom: [string, string, string] = [
    "Primeira pergunta?",
    "Segunda pergunta?",
    "Terceira pergunta?",
  ];
  const voluntary = buildQuestions(custom, "Pedido de demissão");
  const company = buildQuestions(
    defaultQuestionPrompts,
    "Desligamento pela empresa",
  );
  custom.forEach((prompt, index) => {
    assert.ok(voluntary[index].startsWith(`${index + 1}. ${prompt}`));
    assert.equal(
      company[index].split("\n\n").slice(1).join("\n\n"),
      voluntary[index].split("\n\n").slice(1).join("\n\n"),
    );
  });
});
