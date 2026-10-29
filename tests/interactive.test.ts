import { test } from "node:test";
import assert from "node:assert/strict";
import { Database } from "../server/storage.js";
import { SurveyService } from "../server/survey.js";
import { WhatsApp } from "../server/whatsapp.js";
import { emptyState, categories, type State } from "../server/domain.js";
import {
  questionInteraction,
  incomingAnswer,
  type Interaction,
} from "../server/interactive.js";
import { AI } from "../server/ai.js";
function fixture() {
  let state = emptyState();
  const calls: { text: string; interaction?: Interaction }[] = [];
  const storage = {
    read: async () => structuredClone(state),
    write: async (s: State) => {
      state = structuredClone(s);
    },
  };
  const service = new SurveyService(
    new Database(storage),
    {
      ready: () => true,
      send: async (_to, text, interaction) => {
        calls.push({ text, interaction });
        return "wa-" + calls.length;
      },
    },
    new AI(false),
  );
  const choice = (q: number, value: string) =>
    state.messages
      .find((e) => e.direction === "out" && e.interaction?.question === q)!
      .interaction!.choices.find((c) => c.value === value)!;
  return { service, calls, storage, choice, state: () => state };
}
test("toques classificam sem IA e preservam nomes legíveis, nenhuma segunda causa e pular", async () => {
  const f = fixture();
  const survey = await f.service.create(
    "Pessoa teste",
    "81999998888",
    crypto.randomUUID(),
  );
  assert.equal(f.calls[0].interaction?.choices.length, 7);
  const first = f.choice(0, "1");
  await f.service.receive("click-1", survey.phone, first.id);
  await f.service.receive("click-1", survey.phone, first.id);
  assert.equal(f.state().surveys[0].question, 1);
  assert.equal(f.state().surveys[0].main, categories[0]);
  assert.equal(f.state().surveys[0].answers[0], "1");
  assert.equal(
    f.state().messages.find((e) => e.id === "click-1")!.text,
    categories[0],
  );
  assert.equal(f.calls.length, 2);
  await f.service.receive("stale", survey.phone, first.id);
  assert.equal(f.state().surveys[0].question, 1);
  assert.ok(f.state().messages.find((e) => e.id === "stale")?.ignoredReason);
  await f.service.receive("click-2", survey.phone, f.choice(1, "não").id);
  assert.equal(f.state().surveys[0].additional, null);
  assert.equal(f.state().surveys[0].question, 2);
  assert.equal(f.calls[2].interaction?.kind, "buttons");
  await f.service.receive("click-3", survey.phone, f.choice(2, "pular").id);
  assert.equal(f.state().surveys[0].status, "concluída");
  assert.equal(f.state().surveys[0].review, false);
  assert.equal(f.calls[3].interaction, undefined);
});
test("toques de outra pesquisa não avançam; respostas digitadas continuam funcionando", async () => {
  const f = fixture();
  const a = await f.service.create(
    "Pessoa A",
    "81999998888",
    crypto.randomUUID(),
  );
  const wrong = f.choice(0, "2").id;
  const b = await f.service.create(
    "Pessoa B",
    "11999997777",
    crypto.randomUUID(),
  );
  await f.service.receive("wrong-person", b.phone, wrong);
  assert.equal(f.state().surveys.find((s) => s.id === b.id)!.question, 0);
  await f.service.receive("typed", a.phone, "3");
  assert.equal(f.state().surveys[0].main, categories[2]);
});
test("seleções preservadas no inbox aguardam retomada explícita e finalizam sem atendimento", async () => {
  const f = fixture();
  const s = await f.service.create(
    "Pessoa teste",
    "81999998888",
    crypto.randomUUID(),
  );
  await f.service.receive("deferred", s.phone, f.choice(0, "4").id, true);
  assert.equal(f.state().surveys[0].question, 0);
  const restarted = new SurveyService(
    new Database(f.storage),
    { ready: () => true, send: async () => "sent" },
    new AI(false),
  );
  await restarted.recover();
  assert.equal(f.state().surveys[0].question, 0);
  await restarted.retryInbox(s.id);
  assert.equal(f.state().surveys[0].main, categories[3]);
  await restarted.receive("none", s.phone, f.choice(1, "não").id);
  assert.deepEqual(
    f
      .state()
      .messages.find((e) => e.interaction?.question === 2)!
      .interaction!.choices.map((c) => c.label),
    ["Pular"],
  );
  await restarted.receive("finish", s.phone, f.choice(2, "pular").id);
  assert.equal(f.state().surveys[0].status, "concluída");
  assert.equal(f.state().surveys[0].human, false);
});
test("normaliza retornos WPPConnect de listas e botões, ignorando mídia, grupos e IDs desconhecidos", () => {
  const id = questionInteraction(crypto.randomUUID(), 0).choices[0].id;
  for (const message of [
    {
      type: "list_response",
      listResponse: { singleSelectReply: { selectedRowId: id } },
    },
    { type: "buttons_response", selectedButtonId: id },
    { type: "template_button_reply", selectedId: id },
    { type: "chat", selectedId: id, body: "label" },
  ])
    assert.equal(incomingAnswer(message), id);
  assert.equal(
    incomingAnswer({ type: "chat", body: "minha resposta" }),
    "minha resposta",
  );
  for (const message of [
    { type: "list_response", body: "Salário", selectedRowId: "unknown" },
    { type: "image", body: "1" },
    { type: "chat", body: "1", fromMe: true },
    { type: "chat", body: "1", isGroupMsg: true },
    { type: "chat", body: "a".repeat(4001) },
  ])
    assert.equal(incomingAnswer(message), null);
});
test("adaptador envia listas e botões com IDs; desativado usa texto; falha incerta não gera reenvio", async () => {
  const calls: any[] = [];
  const wa = new WhatsApp(true);
  wa.status = "conectado";
  const client = {
    checkNumberStatus: async () => ({
      numberExists: true,
      canReceiveMessage: true,
      id: { _serialized: "5581999998888@c.us" },
    }),
    sendListMessage: async (to: string, options: any) => {
      calls.push({ kind: "list", to, options });
      return { id: "list-id" };
    },
    sendText: async (to: string, text: string, options?: any) => {
      calls.push({ kind: "text", to, text, options });
      return { id: "text-id" };
    },
  };
  wa.client = client as any;
  const first = questionInteraction(crypto.randomUUID(), 0),
    third = questionInteraction(crypto.randomUUID(), 2);
  assert.equal(await wa.send("5581999998888", "pergunta", first), "list-id");
  assert.equal(calls[0].options.sections[0].rows[0].rowId, first.choices[0].id);
  const rows = calls[0].options.sections[0].rows;
  assert.ok(rows.every((row: any) => row.description === ""));
  assert.ok(rows.every((row: any) => row.title.length <= 24));
  assert.equal(rows[3].title, "Jornada de trabalho");
  await wa.send("5581999998888", "aberta", third);
  assert.equal(calls[1].options.buttons[0].id, third.choices[0].id);
  const plain = new WhatsApp(false);
  plain.client = client as any;
  plain.status = "conectado";
  await plain.send("5581999998888", "por texto", first);
  assert.equal(calls[2].options, undefined);
  let attempts = 0;
  wa.client = {
    ...client,
    sendListMessage: async () => {
      attempts++;
      throw Error("sem confirmação");
    },
  } as any;
  await assert.rejects(
    wa.send("5581999998888", "incerto", first),
    /sem confirmação/,
  );
  assert.equal(attempts, 1);
  assert.equal(calls.length, 3);
  wa.client = { ...client, sendListMessage: undefined } as any;
  await wa.send("5581999998888", "compatibilidade", first);
  assert.equal(calls.at(-1).options, undefined);
});

test("envio interativo incerto preserva opções e só consome o toque após confirmação explícita", async () => {
  let state = emptyState(),
    sends = 0;
  const storage = {
    read: async () => structuredClone(state),
    write: async (s: State) => {
      state = structuredClone(s);
    },
  };
  const service = new SurveyService(
    new Database(storage),
    {
      ready: () => true,
      send: async () => {
        if (++sends === 1) throw Error("sem confirmação");
        return "confirmed";
      },
    },
    new AI(false),
  );
  const survey = await service.create(
    "Pessoa teste",
    "81999998888",
    crypto.randomUUID(),
  );
  const opening = state.messages[0];
  const choice = opening.interaction!.choices[0];
  assert.equal(opening.status, "uncertain");
  await service.receive("pending-touch", survey.phone, choice.id);
  assert.equal(state.surveys[0].question, 0);
  assert.equal(state.messages[1].status, "pending");
  await service.recover();
  assert.equal(sends, 1);
  await service.resolve(opening.id, "confirm", true);
  assert.equal(state.surveys[0].question, 1);
  assert.equal(state.surveys[0].main, categories[0]);
  assert.equal(sends, 2);
  assert.equal(state.messages[0].interaction!.choices[0].id, choice.id);
});

test("opção antiga de atendimento encerra sem encaminhar nem contar pesquisa incompleta como concluída", async () => {
  const f = fixture();
  const s = await f.service.create(
    "Pessoa teste",
    "81999998888",
    crypto.randomUUID(),
  );
  const out = f.state().messages[0];
  const legacyId = `escuta:${out.id}:human`;
  out.interaction!.choices.push({
    id: legacyId,
    label: "Falar com o RH",
    value: "rh",
  });
  await f.service.receive("old-human", s.phone, legacyId);
  assert.equal(f.state().surveys[0].status, "encerrada");
  assert.equal(f.state().surveys[0].human, false);
  assert.equal(f.state().surveys[0].question, 0);
  assert.equal(f.state().surveys[0].answers.length, 0);
  assert.match(f.calls.at(-1)!.text, /pesquisa foi encerrada/i);
  assert.doesNotMatch(f.calls.at(-1)!.text, /atendimento|encaminha|pedido/i);
});
