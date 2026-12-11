import { test } from "node:test";
import assert from "node:assert/strict";
import {
  emptyState,
  companyQuestionPrompts,
  type State,
} from "../server/domain.js";
import { Database } from "../server/storage.js";
import { SurveyService } from "../server/survey.js";
import { AI } from "../server/ai.js";
import { createApp } from "../server/app.js";
import {
  interactiveQuestionText,
  type Interaction,
} from "../server/interactive.js";

test("configurações editam e visualizam cada roteiro sem misturar envios ou alterar pesquisas anteriores", async () => {
  let state = emptyState();
  const sent: { text: string; interaction?: Interaction }[] = [];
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
        sent.push({ text, interaction });
        return `mock-${sent.length}`;
      },
    },
    new AI(false),
  );
  const old = await service.create(
    "Teste antigo",
    "81999998888",
    crypto.randomUUID(),
    false,
    { separationType: "Desligamento pela empresa" },
  );
  const originalQuestions = structuredClone(old.questionTexts);
  const app = createApp(
    service,
    { status: "conectado", qr: null, connect: async () => {} },
    {
      demo: true,
      secret: "s".repeat(40),
      user: "rh",
      password: "senha-teste-123",
      origin: "http://rh.test",
      production: false,
    },
  );
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api`;
  try {
    const login = await fetch(base + "/login", {
      method: "POST",
      headers: { origin: "http://rh.test", "content-type": "application/json" },
      body: JSON.stringify({ user: "rh", password: "senha-teste-123" }),
    });
    const headers = {
      origin: "http://rh.test",
      "content-type": "application/json",
      cookie: login.headers.get("set-cookie")!.split(";")[0],
    };
    const initial = await (await fetch(base + "/settings", { headers })).json();
    assert.deepEqual(initial.companyQuestionPrompts, companyQuestionPrompts);
    assert.match(initial.companyOpening, /sua experiência de trabalho/);
    const draft = {
      surveyContent: {
        ...initial.surveyContent,
        reasonOptions: [
          ["Transporte", "Equipamentos", "Outro motivo"],
          ["Treinamento", "Processos", "Outro motivo"],
        ],
      },
      opening:
        "Olá, [Nome]! Queremos entender sua decisão de sair. Sua participação é opcional.",
      questionPrompts: [
        "O que motivou sua decisão de sair?",
        "Que outro fator pesou na decisão?",
        "O que você sugere para melhorar?",
      ],
      companyOpening:
        "Olá, [Nome]! Queremos ouvir sobre sua experiência. A participação é opcional.",
      companyQuestionPrompts: [
        "Qual aspecto do trabalho precisava melhorar?",
        "Qual outro aspecto da experiência você destaca?",
        "Que melhoria você sugere para a experiência de trabalho?",
      ],
    };
    const count = sent.length;
    for (const type of ["Pedido de demissão", "Desligamento pela empresa"]) {
      const preview = await fetch(base + "/settings/preview", {
        method: "POST",
        headers,
        body: JSON.stringify({ ...draft, separationType: type }),
      });
      assert.equal(preview.status, 200);
      const result = await preview.json();
      const company = type === "Desligamento pela empresa";
      const prompts = company
        ? draft.companyQuestionPrompts
        : draft.questionPrompts;
      assert.ok(
        result.messages[0].text.includes(
          (company ? draft.companyOpening : draft.opening).replaceAll(
            "[Nome]",
            "Pessoa de exemplo",
          ),
        ),
      );
      prompts.forEach((prompt, i) =>
        assert.ok(result.messages[i].text.includes(prompt)),
      );
      assert.deepEqual(
        result.messages[0].choices,
        draft.surveyContent.reasonOptions[0],
      );
      assert.deepEqual(result.messages[1].choices, [
        ...draft.surveyContent.reasonOptions[1],
        "Nenhum outro motivo",
      ]);
    }
    assert.equal(sent.length, count);
    assert.equal(state.companyOpening, undefined);
    const invalid = await fetch(base + "/settings", {
      method: "PUT",
      headers,
      body: JSON.stringify({ ...draft, companyQuestionPrompts: ["curto"] }),
    });
    assert.equal(invalid.status, 400);
    const saved = await fetch(base + "/settings", {
      method: "PUT",
      headers,
      body: JSON.stringify(draft),
    });
    assert.equal(saved.status, 200);
    const persisted = await (
      await fetch(base + "/settings", { headers })
    ).json();
    assert.equal(persisted.opening, draft.opening);
    assert.equal(persisted.companyOpening, draft.companyOpening);
    assert.deepEqual(
      persisted.companyQuestionPrompts,
      draft.companyQuestionPrompts,
    );
    assert.deepEqual(state.surveys[0].questionTexts, originalQuestions);
    assert.deepEqual(
      persisted.surveyContent.reasonOptions,
      draft.surveyContent.reasonOptions,
    );
    const company = await service.create(
      "Pessoa empresa",
      "81999997777",
      crypto.randomUUID(),
      false,
      { separationType: "Desligamento pela empresa" },
    );
    assert.ok(
      sent.at(-1)!.text.includes("Queremos ouvir sobre sua experiência"),
    );
    assert.ok(sent.at(-1)!.text.includes(draft.companyQuestionPrompts[0]));
    assert.deepEqual(
      sent.at(-1)!.interaction!.choices.map((c) => c.label),
      draft.surveyContent.reasonOptions[0],
    );
    assert.doesNotMatch(sent.at(-1)!.text, /^\d+ — /m);
    await service.receive("company-1", company.phone, "1");
    assert.ok(sent.at(-1)!.text.includes(draft.companyQuestionPrompts[1]));
    assert.deepEqual(
      sent.at(-1)!.interaction!.choices.map((c) => c.label),
      [...draft.surveyContent.reasonOptions[1], "Nenhum outro motivo"],
    );
    await service.receive("company-2", company.phone, "não");
    assert.ok(sent.at(-1)!.text.includes(draft.companyQuestionPrompts[2]));
    await service.receive("company-3", company.phone, "pular");
    const voluntary = await service.create(
      "Pessoa voluntária",
      "11999997777",
      crypto.randomUUID(),
      false,
      { separationType: "Pedido de demissão" },
    );
    assert.ok(
      sent.at(-1)!.text.includes("Queremos entender sua decisão de sair"),
    );
    assert.deepEqual(
      sent.at(-1)!.interaction!.choices.map((c) => c.label),
      draft.surveyContent.reasonOptions[0],
    );
    await service.receive(
      "voluntary-main-options",
      voluntary.phone,
      sent.at(-1)!.interaction!.choices[0].id,
    );
    assert.deepEqual(
      sent.at(-1)!.interaction!.choices.map((c) => c.label),
      [...draft.surveyContent.reasonOptions[1], "Nenhum outro motivo"],
    );
    assert.equal(
      state.surveys.find((s) => s.id === voluntary.id)!.main,
      "Transporte",
    );
    draft.questionPrompts.forEach((prompt, i) =>
      assert.ok(voluntary.questionTexts![i].includes(prompt)),
    );
    const before = structuredClone(company.questionTexts);
    await db.run(async (s, save) => {
      s.companyQuestionPrompts = [
        "Texto futuro da primeira pergunta?",
        "Texto futuro da segunda pergunta?",
        "Texto futuro da terceira pergunta?",
      ];
      await save();
    });
    assert.deepEqual(
      state.surveys.find((s) => s.id === company.id)!.questionTexts,
      before,
    );
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});
