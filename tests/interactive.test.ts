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
import { fakeSocket } from "./helpers/baileys.js";
import {
  baileysAnswer,
  baileysMessage,
  baileysInteractiveNodes,
} from "../server/baileys-messages.js";
import {
  proto,
  normalizeMessageContent,
  encodeBinaryNode,
  decodeBinaryNode,
} from "baileys";
import { AI } from "../server/ai.js";
const improvementLabels = [
  "Melhorar salários",
  "Melhorar benefícios",
  "Desenvolver a liderança",
  "Oferecer oportunidades de crescimento",
  "Equilibrar a carga de trabalho",
  "Melhorar o ambiente de trabalho",
  "Melhorar a comunicação interna",
  "Pular",
];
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
  assert.equal(f.calls[0].interaction?.choices.length, 8);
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
for (const finish of ["Melhorar a comunicação", "pular"]) {
  test(`Responder aguarda texto sem concluir nem salvar o comando; finalização: ${finish}`, async () => {
    const f = fixture();
    const survey = await f.service.create(
      "Pessoa teste",
      "81999998888",
      crypto.randomUUID(),
    );
    await f.service.receive("first", survey.phone, "1");
    await f.service.receive("second", survey.phone, "não");
    assert.ok(
      !f.calls
        .at(-1)!
        .interaction!.choices.some((c) => c.value === "responder"),
    );
    // Compatibility with an old menu or a typed command still asks for text.
    await f.service.receive("respond", survey.phone, "responder");
    await f.service.receive("respond", survey.phone, "responder");
    const waiting = f.state().surveys[0];
    assert.equal(waiting.question, 2);
    assert.equal(waiting.status, "em andamento");
    assert.deepEqual(waiting.answers, ["1", "não"]);
    assert.equal(f.calls.length, 4);
    assert.match(f.calls.at(-1)!.text, /escrever sua sugestão/);
    assert.deepEqual(
      f.calls.at(-1)!.interaction!.choices.map((c) => c.label),
      ["Pular"],
    );
    const reply =
      finish === "pular" ? f.calls.at(-1)!.interaction!.choices[0].id : finish;
    await f.service.receive("finish", survey.phone, reply);
    assert.equal(f.state().surveys[0].status, "concluída");
    assert.equal(f.state().surveys[0].answers[2], finish);
  });
}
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
    improvementLabels,
  );
  await restarted.receive("finish", s.phone, f.choice(2, "pular").id);
  assert.equal(f.state().surveys[0].status, "concluída");
  assert.equal("human" in f.state().surveys[0], false);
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
test("adaptador Baileys envia listas e botões de resposta com IDs; desativado usa texto; falha incerta não reenvia", async () => {
  const f = fakeSocket();
  const wa = new WhatsApp(true, "native");
  wa.status = "conectado";
  wa.client = f.socket;
  const first = questionInteraction(crypto.randomUUID(), 0);
  const third = questionInteraction(crypto.randomUUID(), 2);
  const id = await wa.send("5581999998888", "pergunta", first);
  assert.ok(id);
  assert.equal(f.relayed[0].options.messageId, id);
  const native = normalizeMessageContent(f.relayed[0].message)!
    .interactiveMessage!.nativeFlowMessage!;
  assert.equal(native.buttons![0].name, "single_select");
  const rows = JSON.parse(native.buttons![0].buttonParamsJson!).sections[0]
    .rows;
  assert.equal(rows.length, 8);
  assert.equal(rows[0].id, first.choices[0].id);
  assert.ok(rows.every((row: any) => row.title.length <= 24));
  rows.forEach((row: any, index: number) => {
    assert.equal(
      [row.title, row.description].filter(Boolean).join(" "),
      first.choices[index].label,
    );
    assert.doesNotMatch(row.title, /…/);
  });
  assert.deepEqual(
    f.relayed[0].options.additionalNodes,
    baileysInteractiveNodes(),
  );
  assert.ok(f.relayed[0].message.interactiveMessage);
  assert.equal(native.messageVersion, 1);
  await wa.send("5581999998888", "aberta", third);
  const buttons = normalizeMessageContent(f.relayed[1].message)!
    .interactiveMessage!.nativeFlowMessage!.buttons!;
  assert.equal(buttons[0].name, "quick_reply");
  assert.equal(
    JSON.parse(buttons[0].buttonParamsJson!).id,
    third.choices[0].id,
  );
  assert.equal(
    JSON.parse(buttons[0].buttonParamsJson!).display_text,
    "Melhorar salários",
  );
  assert.equal(JSON.parse(buttons[7].buttonParamsJson!).display_text, "Pular");
  const plain = new WhatsApp(false);
  plain.client = f.socket;
  plain.status = "conectado";
  await plain.send("5581999998888", "por texto", first);
  assert.equal(f.relayed[2].message.conversation, "por texto");
  let attempts = 0;
  wa.client = {
    ...f.socket,
    relayMessage: async () => {
      attempts++;
      throw Error("sem confirmação");
    },
  } as any;
  await assert.rejects(
    wa.send("5581999998888", "incerto", first),
    /sem confirmação/,
  );
  assert.equal(attempts, 1);
  assert.equal(f.relayed.length, 3);
  wa.client = { ...f.socket, onWhatsApp: async () => [] } as any;
  await assert.rejects(
    wa.send("5581999998888", "inexistente", first),
    /validar o número/,
  );
  assert.equal(f.relayed.length, 3);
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
  assert.equal("human" in f.state().surveys[0], false);
  assert.equal(f.state().surveys[0].question, 0);
  assert.equal(f.state().surveys[0].answers.length, 0);
  assert.match(f.calls.at(-1)!.text, /pesquisa foi encerrada/i);
  assert.doesNotMatch(f.calls.at(-1)!.text, /atendimento|encaminha|pedido/i);
});

test("Outro motivo pede detalhe, preserva escolha e ignora seleção antiga enquanto aguarda texto", async () => {
  const f = fixture();
  const survey = await f.service.create(
    "Pessoa teste",
    "81999998888",
    crypto.randomUUID(),
  );
  const chosen = f.choice(0, "8");
  await f.service.receive("other-main", survey.phone, chosen.id);
  assert.equal(f.state().surveys[0].pendingOther, 0);
  assert.deepEqual(f.state().surveys[0].answers, ["8"]);
  await f.service.receive("other-stale", survey.phone, chosen.id);
  assert.equal(f.state().surveys[0].question, 0);
  await f.service.receive(
    "other-text",
    survey.phone,
    "O transporte até a unidade era difícil",
  );
  assert.equal(
    f.state().surveys[0].otherDetails?.main,
    "O transporte até a unidade era difícil",
  );
  assert.equal(f.state().surveys[0].main, "Outro motivo");
  assert.equal(f.state().surveys[0].question, 1);
  assert.ok(!f.calls.at(-1)!.interaction!.choices.some((c) => c.value === "8"));
  await f.service.receive("other-repeat", survey.phone, "8");
  assert.equal(f.state().surveys[0].question, 1);
  assert.equal(f.state().surveys[0].additional, null);
  await f.service.receive("other-none", survey.phone, "não");
  await f.service.receive("other-finish", survey.phone, "pular");
  assert.equal(f.state().surveys[0].status, "concluída");
  assert.deepEqual(f.state().surveys[0].answers, ["8", "não", "pular"]);
});

test("detalhe adicional pode ser pulado pelo botão sem substituir a categoria", async () => {
  const f = fixture();
  const survey = await f.service.create(
    "Pessoa teste",
    "81999998888",
    crypto.randomUUID(),
  );
  await f.service.receive("main", survey.phone, "1");
  await f.service.receive("additional", survey.phone, "8");
  assert.equal(f.state().surveys[0].pendingOther, 1);
  const skip = f.calls.at(-1)!.interaction!.choices[0];
  await f.service.receive("detail-skip", survey.phone, skip.id);
  assert.equal(f.state().surveys[0].additional, "Outro motivo");
  assert.deepEqual(f.state().surveys[0].answers, ["1", "8"]);
  assert.equal(f.state().surveys[0].question, 2);
  await f.service.receive("finish", survey.phone, "pular");
  assert.equal(f.state().surveys[0].status, "concluída");
});

test("mensagem interativa mostra motivos apenas na lista e preserva o texto no envio sem botões", async () => {
  const { questions, opening } = await import("../server/domain.js");
  const wa = new WhatsApp(true, "native");
  wa.client = fakeSocket().socket;
  const interaction = questionInteraction(crypto.randomUUID(), 0);
  const text = `${opening}\n\n${questions[0]}`;
  const compact = wa.formatText(text, interaction);
  assert.ok(compact.includes(opening));
  assert.match(compact, /Qual foi o principal motivo/);
  assert.doesNotMatch(compact, /1 — Salário|2 — Benefícios|8 — Outro motivo/);
  assert.match(compact, /Toque em “Selecionar motivo”/);
  assert.equal(wa.formatText(compact, interaction), compact);
  assert.doesNotMatch(
    wa.formatText(questions[1], questionInteraction(crypto.randomUUID(), 1)),
    /lista anterior/,
  );
  const suggestion = wa.formatText(
    questions[2],
    questionInteraction(crypto.randomUUID(), 2),
  );
  assert.match(
    suggestion,
    /digitar sua sugestão ou tocar em “Escolher melhoria”/,
  );
  assert.doesNotMatch(suggestion, /Escolha “Responder” ou “Pular”/);
  assert.equal(new WhatsApp(false).formatText(text, interaction), text);

  const f = fixture();
  // The same formatted text must be saved in the conversation and sent.
  const transport = new WhatsApp(true, "native");
  transport.client = fakeSocket().socket;
  const sent: string[] = [];
  const service = new SurveyService(
    new Database(f.storage),
    {
      ready: () => true,
      formatText: (body, choices) => transport.formatText(body, choices),
      send: async (_to, body) => {
        sent.push(body);
        return "ficticio";
      },
    },
    new AI(false),
  );
  await service.create("Pessoa fictícia", "81999998888", crypto.randomUUID());
  assert.equal(f.state().messages[0].text, sent[0]);
  assert.doesNotMatch(sent[0], /1 — Salário/);
});

test("Baileys codifica listas e botões e interpreta somente IDs válidos em respostas nativas", () => {
  const first = questionInteraction(crypto.randomUUID(), 0);
  const third = questionInteraction(crypto.randomUUID(), 2);
  for (const interaction of [first, third]) {
    const encoded = proto.Message.encode(
      baileysMessage("Pergunta de teste", interaction),
    ).finish();
    const decoded = proto.Message.decode(encoded);
    assert.equal(
      normalizeMessageContent(decoded)?.interactiveMessage?.body?.text,
      "Pergunta de teste",
    );
  }
  const key = { id: "ficticio", remoteJid: "5581999998888@s.whatsapp.net" };
  for (const message of [
    {
      listResponseMessage: {
        singleSelectReply: { selectedRowId: first.choices[0].id },
      },
    },
    { buttonsResponseMessage: { selectedButtonId: first.choices[0].id } },
    {
      interactiveResponseMessage: {
        nativeFlowResponseMessage: {
          paramsJson: JSON.stringify({ id: first.choices[0].id }),
        },
      },
    },
  ]) {
    assert.equal(baileysAnswer({ key, message }), first.choices[0].id);
    assert.equal(
      baileysAnswer({ key, message: { ephemeralMessage: { message } } }),
      first.choices[0].id,
    );
  }
  assert.equal(
    baileysAnswer({ key, message: { conversation: "meu relato" } }),
    "meu relato",
  );
  assert.equal(
    baileysAnswer({
      key: { ...key, fromMe: true },
      message: { conversation: "ignorar" },
    }),
    null,
  );
  assert.equal(
    baileysAnswer({
      key,
      message: {
        interactiveResponseMessage: {
          nativeFlowResponseMessage: { paramsJson: "{bad" },
        },
      },
    }),
    null,
  );
  assert.equal(
    baileysAnswer({
      key,
      message: {
        listResponseMessage: {
          singleSelectReply: { selectedRowId: "Salário" },
        },
      },
    }),
    null,
  );
  assert.equal(
    baileysAnswer({ key, message: { imageMessage: { caption: "1" } } }),
    null,
  );
});

test("Baileys aguarda ACK do servidor e não confunde relay com confirmação de envio", async () => {
  const f = fakeSocket();
  let confirm!: (ack: any) => void;
  let waiting = false;
  f.socket.waitForMessage = (() => {
    waiting = true;
    return new Promise((resolve) => {
      confirm = resolve;
    });
  }) as any;
  const wa = new WhatsApp(true, "native");
  wa.client = f.socket;
  wa.status = "conectado";
  let settled = false;
  const sending = wa.send(
    "5581999998888",
    "Pergunta",
    questionInteraction(crypto.randomUUID(), 0),
  );
  void sending.then(() => {
    settled = true;
  });
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(waiting, true);
  assert.equal(f.relayed.length, 1);
  assert.equal(settled, false);
  assert.ok(normalizeMessageContent(f.relayed[0].message)?.interactiveMessage);
  assert.ok(f.relayed[0].message.interactiveMessage);
  assert.ok(!f.relayed[0].message.documentWithCaptionMessage);
  assert.ok(!f.relayed[0].message.viewOnceMessage);
  assert.equal(
    normalizeMessageContent(f.relayed[0].message)!.messageContextInfo!
      .messageSecret!.length,
    32,
  );
  confirm({ tag: "ack", attrs: { class: "message" } });
  assert.equal(await sending, f.relayed[0].options.messageId);
});

test("recusa do WhatsApp fica como falha visível e permite novo envio; ausência de ACK continua incerta", async () => {
  const fixtureData = fixture();
  const f = fakeSocket();
  let ack: any = { tag: "ack", attrs: { class: "message", error: "479" } };
  f.socket.waitForMessage = (async () => ack) as any;
  const wa = new WhatsApp(true, "native");
  wa.client = f.socket;
  wa.status = "conectado";
  const service = new SurveyService(
    new Database(fixtureData.storage),
    wa,
    new AI(false),
  );
  const failed = await service.create(
    "Pessoa teste",
    "81999998888",
    crypto.randomUUID(),
    false,
    { separationType: "Pedido de demissão" },
  );
  assert.equal(failed.sendStatus, "falha");
  assert.match(failed.sendError || "", /código 479/);
  assert.equal(fixtureData.state().messages[0].status, "failed");
  assert.match(
    fixtureData.state().messages[0].failureReason || "",
    /código 479/,
  );
  assert.equal(f.relayed.length, 1);
  ack = { tag: "ack", attrs: { class: "message" } };
  const key = crypto.randomUUID();
  const restarted = await service.restart(failed.id, key);
  assert.equal(restarted.sendStatus, "enviada");
  assert.equal(restarted.sendError, undefined);
  await service.restart(failed.id, key);
  assert.equal(f.relayed.length, 2);
  ack = undefined;
  const uncertain = await service.restart(restarted.id, crypto.randomUUID());
  assert.equal(uncertain.sendStatus, "incerto");
  assert.match(uncertain.sendError || "", /não confirmou/);
  assert.equal(f.relayed.length, 3);
  await assert.rejects(
    service.restart(uncertain.id, crypto.randomUUID()),
    /envio pendente ou sem confirmação/,
  );
  assert.equal(f.relayed.length, 3);
});

test("pesquisa interativa completa envia perguntas sem enumeração, listas e Responder/Pular com os IDs originais", async () => {
  const data = fixture();
  const f = fakeSocket();
  const wa = new WhatsApp(true, "native");
  wa.status = "conectado";
  wa.client = f.socket;
  const service = new SurveyService(
    new Database(data.storage),
    wa,
    new AI(false),
  );
  const survey = await service.create(
    "Pessoa fictícia",
    "81999998888",
    crypto.randomUUID(),
  );
  const first = normalizeMessageContent(
    f.relayed[0].message,
  )!.interactiveMessage!;
  const firstText = first.body!.text!;
  const rows = JSON.parse(
    first.nativeFlowMessage!.buttons![0].buttonParamsJson!,
  ).sections[0].rows;
  assert.match(firstText, /Qual foi o principal motivo/);
  assert.match(firstText, /Selecionar motivo/);
  assert.doesNotMatch(firstText, /1 — Salário|2 — Benefícios|8 — Outro motivo/);
  assert.ok(!first.header?.title);
  assert.equal(rows.length, 8);
  assert.equal(data.state().messages[0].text, firstText);
  await service.receive("main-click", survey.phone, rows[0].id);
  const second = normalizeMessageContent(
    f.relayed[1].message,
  )!.interactiveMessage!;
  assert.doesNotMatch(second.body!.text!, /lista anterior/);
  const additional = JSON.parse(
    second.nativeFlowMessage!.buttons![0].buttonParamsJson!,
  ).sections[0].rows;
  assert.ok(!additional.some((row: any) => row.title === "Salário"));
  const none = additional.find(
    (row: any) => row.title === "Nenhum outro motivo",
  );
  await service.receive("additional-click", survey.phone, none.id);
  const third = normalizeMessageContent(f.relayed[2].message)!
    .interactiveMessage!.nativeFlowMessage!.buttons!;
  const actions = third.map((b) => JSON.parse(b.buttonParamsJson!));
  assert.deepEqual(
    actions.map((b) => b.display_text),
    improvementLabels,
  );
  await service.receive("skip-click", survey.phone, actions[7].id);
  assert.equal(data.state().surveys[0].status, "concluída");
  assert.equal(data.state().surveys[0].main, "Salário");
  assert.equal(data.state().surveys[0].additional, null);
  assert.ok(f.relayed[3].message.conversation.includes("Obrigado"));
});

test("modo texto preserva opções e orienta responder ou pular sem mencionar botões inexistentes", async () => {
  const { questions } = await import("../server/domain.js");
  const plain = new WhatsApp(false);
  const interactive = new WhatsApp(true, "native");
  const first = questionInteraction(crypto.randomUUID(), 0);
  const compact = interactive.formatText(questions[0], first);
  const recovered = plain.formatText(compact, first);
  assert.match(recovered, /1 — Salário/);
  assert.match(recovered, /8 — Outro motivo/);
  assert.doesNotMatch(recovered, /Toque em|Selecionar motivo/);
  const suggestion = plain.formatText(
    questions[2],
    questionInteraction(crypto.randomUUID(), 2),
  );
  assert.match(suggestion, /Escreva sua sugestão/);
  assert.match(suggestion, /digite “pular”/);
  assert.doesNotMatch(suggestion, /Escolha “Responder”|selecione/);
});

test("Baileys serializa native-flow direto com versão e metadados, sem tópicos no texto", async () => {
  const { questions } = await import("../server/domain.js");
  const wa = new WhatsApp(true, "native");
  for (const index of [0, 1, 2]) {
    const interaction = questionInteraction(crypto.randomUUID(), index);
    const text = wa.formatText(questions[index], interaction);
    const content = baileysMessage(text, interaction);
    const encoded = proto.Message.encode(content).finish();
    const decoded = proto.Message.decode(encoded);
    assert.ok(decoded.interactiveMessage);
    assert.equal(
      decoded.interactiveMessage.nativeFlowMessage?.messageVersion,
      1,
    );
    assert.ok(!decoded.documentWithCaptionMessage);
    assert.ok(
      !decoded.viewOnceMessage &&
        !decoded.listMessage &&
        !decoded.buttonsMessage,
    );
    const body = normalizeMessageContent(decoded)!.interactiveMessage!;
    assert.equal(body.body!.text, text);
    assert.doesNotMatch(body.body!.text!, /^\d+\s*[—–-]\s+/m);
    const buttons = body.nativeFlowMessage!.buttons!;
    if (index < 2) {
      assert.equal(buttons[0].name, "single_select");
      const params = JSON.parse(buttons[0].buttonParamsJson!);
      assert.equal(params.title, "Selecionar motivo");
      assert.equal(params.sections[0].rows.length, index === 0 ? 8 : 9);
      assert.deepEqual(
        params.sections[0].rows.map((row: any) => row.id),
        interaction.choices.map((c) => c.id),
      );
    } else {
      assert.deepEqual(
        buttons.map((b) => b.name),
        Array(8).fill("quick_reply"),
      );
      assert.deepEqual(
        buttons.map((b) => JSON.parse(b.buttonParamsJson!).display_text),
        improvementLabels,
      );
    }
    const stanza = await decodeBinaryNode(
      encodeBinaryNode({
        tag: "message",
        attrs: { id: "APENAS-TESTE-LOCAL", type: "text" },
        content: baileysInteractiveNodes(),
      }),
    );
    const nodes = stanza.content as import("baileys").BinaryNode[];
    assert.deepEqual(
      nodes.map((node) => node.tag),
      ["biz"],
    );
    const interactive = (nodes[0].content as import("baileys").BinaryNode[])[0];
    assert.equal(interactive.attrs.type, "native_flow");
    const flow = (interactive.content as import("baileys").BinaryNode[])[0];
    assert.deepEqual(flow.attrs, { v: "9", name: "mixed" });
  }
});

test("respostas native-flow aceitam os nomes de seleção e rejeitam IDs externos", () => {
  const choice = questionInteraction(crypto.randomUUID(), 0).choices[0];
  for (const field of ["id", "selected_id", "selected_row_id"]) {
    for (const id of [choice.id, "externo"]) {
      const message = {
        key: { id: "resposta", remoteJid: "5581999998888@s.whatsapp.net" },
        message: {
          interactiveResponseMessage: {
            nativeFlowResponseMessage: {
              paramsJson: JSON.stringify({ [field]: id }),
            },
          },
        },
      };
      assert.equal(baileysAnswer(message), id === choice.id ? choice.id : null);
    }
  }
});

test("reenvio de pergunta antiga recupera opções e retorna a falha real da tentativa", async () => {
  const data = fixture();
  const socket = fakeSocket();
  const wa = new WhatsApp(true, "native");
  wa.client = socket.socket;
  wa.status = "conectado";
  const service = new SurveyService(
    new Database(data.storage),
    wa,
    new AI(false),
  );
  const survey = await service.create(
    "Pessoa teste",
    "81999998888",
    crypto.randomUUID(),
  );
  const event = data.state().messages[0];
  await service.db.run(async (state, save) => {
    const legacy = state.messages[0];
    legacy.status = "failed";
    delete legacy.interaction;
    await save();
  });
  socket.socket.waitForMessage = (async () => ({
    tag: "ack",
    attrs: { class: "message", error: "479" },
  })) as any;
  const failed = await service.resolve(event.id, "retry");
  assert.equal(failed.status, "failed");
  assert.match(failed.failureReason || "", /479/);
  const sent = normalizeMessageContent(socket.relayed.at(-1)!.message)!;
  const rows = JSON.parse(
    sent.interactiveMessage!.nativeFlowMessage!.buttons![0].buttonParamsJson!,
  ).sections[0].rows;
  assert.equal(rows.length, 8);
  assert.equal(rows[0].id, data.state().messages[0].interaction!.choices[0].id);
  assert.ok(rows[0].id.includes(event.id));
  socket.socket.waitForMessage = (async () => ({
    tag: "ack",
    attrs: { class: "message" },
  })) as any;
  const recovered = await service.resolve(event.id, "retry");
  assert.equal(recovered.status, "sent");
  assert.equal(recovered.failureReason, undefined);
  await service.receive("legacy-choice", survey.phone, rows[0].id);
  assert.equal(data.state().surveys[0].question, 1);
});

test("texto padrão funciona sem variável e seletor exige ativação explícita", (t) => {
  const previous = process.env.WHATSAPP_INTERACTIVE;
  t.after(() => {
    if (previous === undefined) delete process.env.WHATSAPP_INTERACTIVE;
    else process.env.WHATSAPP_INTERACTIVE = previous;
  });
  delete process.env.WHATSAPP_INTERACTIVE;
  const interaction = questionInteraction(crypto.randomUUID(), 0);
  const text = "Pode responder com o número ou escrever o motivo.";
  assert.equal(new WhatsApp().formatText(text, interaction), text);
  process.env.WHATSAPP_INTERACTIVE = "true";
  assert.match(new WhatsApp().formatText(text, interaction), /Toque em/);
});

test("mensagem interativa preserva contexto também no envelope externo dos dispositivos", () => {
  const content = baileysMessage(
    "Pergunta",
    questionInteraction(crypto.randomUUID(), 0),
  );
  const wire = proto.Message.decode(proto.Message.encode(content).finish());
  assert.equal(wire.messageContextInfo?.messageSecret?.length, 32);
  assert.deepEqual(
    wire.messageContextInfo?.messageSecret,
    normalizeMessageContent(wire)?.messageContextInfo?.messageSecret,
  );
});

test("ACK do servidor não comprova entrega; recibos são persistidos sem reenviar perguntas", async () => {
  const f = fixture();
  await f.service.create("Pessoa teste", "81999998888", crypto.randomUUID());
  const event = f.state().messages[0];
  assert.equal(event.status, "sent");
  assert.equal(event.deliveryStatus, undefined);
  await f.service.delivery(event.waId!, "delivered");
  assert.equal(f.state().messages[0].deliveryStatus, "delivered");
  await f.service.delivery(event.waId!, "read");
  await f.service.delivery(event.waId!, "delivered");
  await f.service.delivery("id-desconhecido", "error");
  assert.equal(f.state().messages[0].deliveryStatus, "read");
  assert.ok(f.state().messages[0].deliveryUpdatedAt);
  assert.equal(f.calls.length, 1);
  assert.equal(f.state().surveys[0].question, 0);
});

test("envio padrão usa sendMessage uma vez e mantém opções nas três perguntas, inclusive no reenvio", async () => {
  const data = fixture();
  const f = fakeSocket();
  const wa = new WhatsApp(false);
  wa.client = f.socket;
  wa.status = "conectado";
  const service = new SurveyService(
    new Database(data.storage),
    wa,
    new AI(false),
  );
  const survey = await service.create(
    "Pessoa teste",
    "81999998888",
    crypto.randomUUID(),
    false,
    { separationType: "Pedido de demissão" },
  );
  assert.equal(f.sentTexts.length, 1);
  assert.match(f.sentTexts[0].text, /1 — Salário/);
  assert.doesNotMatch(f.sentTexts[0].text, /Toque em|Selecionar motivo/);
  assert.ok(!f.relayed[0].options.additionalNodes);
  assert.ok(!f.relayed[0].message.documentWithCaptionMessage);
  await service.receive("text-main", survey.phone, "1");
  assert.match(f.sentTexts[1].text, /2 — Benefícios/);
  assert.doesNotMatch(f.sentTexts[1].text, /1 — Salário|lista anterior/);
  await service.receive("text-none", survey.phone, "não");
  assert.match(f.sentTexts[2].text, /digite “pular”/);
  assert.doesNotMatch(f.sentTexts[2].text, /Escolha “Responder”|selecione/);
  await service.receive("text-skip", survey.phone, "pular");
  assert.equal(data.state().surveys[0].status, "concluída");
  const restarted = await service.restart(survey.id, crypto.randomUUID());
  assert.equal(restarted.sendStatus, "enviada");
  assert.match(f.sentTexts.at(-1)!.text, /1 — Salário/);
  assert.equal(f.sentTexts.length, 5);
});

test("envio de texto sem ACK continua incerto e não faz fallback nem reenvio", async () => {
  const f = fakeSocket();
  const wa = new WhatsApp(false);
  wa.client = f.socket;
  wa.status = "conectado";
  f.socket.waitForMessage = (async () => undefined) as any;
  await assert.rejects(wa.send("5581999998888", "Teste"), /não confirmou/);
  assert.equal(f.sentTexts.length, 1);
  f.socket.waitForMessage = (async () => ({
    tag: "ack",
    attrs: { class: "message", error: "479" },
  })) as any;
  await assert.rejects(wa.send("5581999998888", "Teste"), /código 479/);
  assert.equal(f.sentTexts.length, 2);
});

test("troca entre texto e seletor recupera as opções nas três perguntas", async () => {
  const { questions } = await import("../server/domain.js");
  const text = new WhatsApp(false);
  const menu = new WhatsApp(true, "native");
  for (const question of [0, 1]) {
    const interaction = questionInteraction(
      crypto.randomUUID(),
      question,
      "Salário",
    );
    const plain = text.formatText(questions[question], interaction);
    assert.match(plain, /2 — Benefícios/);
    const compact = menu.formatText(plain, interaction);
    assert.doesNotMatch(compact, /^\d+\s*[—–-]\s+/m);
    assert.doesNotMatch(compact, /responder com o número|lista anterior/);
    assert.match(compact, /Selecionar motivo/);
    assert.equal(menu.formatText(compact, interaction), compact);
    const recovered = text.formatText(compact, interaction);
    assert.match(recovered, /2 — Benefícios/);
    assert.doesNotMatch(recovered, /Toque em/);
  }
  const interaction = questionInteraction(crypto.randomUUID(), 2);
  const plain = text.formatText(
    menu.formatText(questions[2], interaction),
    interaction,
  );
  assert.match(plain, /digite “pular”/);
  assert.doesNotMatch(plain, /botões/);
});

test("menu ListMessage envia todas as perguntas sem opções no texto e aceita seleções por ID", async () => {
  const data = fixture();
  const socket = fakeSocket();
  const wa = new WhatsApp(true, "list");
  wa.client = socket.socket;
  wa.status = "conectado";
  const service = new SurveyService(
    new Database(data.storage),
    wa,
    new AI(false),
  );
  const survey = await service.create(
    "Pessoa de exemplo",
    "81999998888",
    crypto.randomUUID(),
  );
  const first = socket.relayed[0].message.listMessage;
  assert.ok(first);
  assert.equal(
    first.listType,
    proto.Message.ListMessage.ListType.SINGLE_SELECT,
  );
  assert.equal(first.buttonText, "Selecionar motivo");
  assert.doesNotMatch(first.description, /1 — Salário|2 — Benefícios/);
  assert.ok(!socket.relayed[0].message.interactiveMessage);
  assert.deepEqual(socket.relayed[0].options.additionalNodes, [
    {
      tag: "biz",
      attrs: {},
      content: [{ tag: "list", attrs: { v: "2", type: "product_list" } }],
    },
  ]);
  const wire = proto.Message.decode(
    proto.Message.encode(socket.relayed[0].message).finish(),
  );
  assert.equal(wire.listMessage!.sections![0].rows!.length, 8);
  const row = first.sections[0].rows[0];
  assert.equal(
    baileysAnswer({
      key: { id: "click", fromMe: false },
      message: {
        listResponseMessage: {
          singleSelectReply: { selectedRowId: row.rowId },
        },
      },
    }),
    row.rowId,
  );
  await service.receive("menu-main", survey.phone, row.rowId);
  const second = socket.relayed[1].message.listMessage;
  assert.doesNotMatch(second.description, /1 — Salário|lista anterior/);
  const workload = second.sections[0].rows.find((r: any) =>
    r.title.startsWith("Jornada"),
  );
  assert.ok(workload);
  assert.equal(
    [workload.title, workload.description].filter(Boolean).join(" "),
    "Jornada ou carga de trabalho",
  );
  assert.doesNotMatch(workload.title, /…/);
  assert.equal(
    data
      .state()
      .messages.flatMap((message) => message.interaction?.choices ?? [])
      .find((choice) => choice.id === workload.rowId)?.label,
    "Jornada ou carga de trabalho",
  );
  assert.ok(!second.sections[0].rows.some((r: any) => r.title === "Salário"));
  await service.receive(
    "menu-none",
    survey.phone,
    second.sections[0].rows.find((r: any) => r.title === "Nenhum outro motivo")
      .rowId,
  );
  const third = socket.relayed[2].message.listMessage;
  assert.equal(third.buttonText, "Escolher melhoria");
  assert.deepEqual(
    third.sections[0].rows.map((r: any) =>
      [r.title, r.description].filter(Boolean).join(" "),
    ),
    improvementLabels,
  );
  assert.doesNotMatch(third.description, /Use os botões abaixo/);
  await service.receive(
    "menu-skip",
    survey.phone,
    third.sections[0].rows[7].rowId,
  );
  assert.equal(data.state().surveys[0].status, "concluída");
  assert.equal(socket.sentTexts.length, 1);
});

test("melhoria escolhida conclui e salva a sugestão, sem comando Responder", async () => {
  const f = fixture();
  const survey = await f.service.create(
    "Pessoa teste",
    "81999998888",
    crypto.randomUUID(),
  );
  await f.service.receive("first", survey.phone, "1");
  await f.service.receive("second", survey.phone, "não");
  await f.service.receive(
    "improvement",
    survey.phone,
    f.choice(2, "Melhorar salários").id,
  );
  assert.equal(f.state().surveys[0].answers[2], "Melhorar salários");
  assert.equal(f.state().surveys[0].status, "concluída");
});

test("formatação repetida mantém instrução única no menu de melhoria e no Pular", async () => {
  const { baileysListMessage } = await import("../server/baileys-messages.js");
  const { questions } = await import("../server/domain.js");
  const wa = new WhatsApp(true, "list");
  const interaction = questionInteraction(crypto.randomUUID(), 2);
  for (const skipOnly of [false, true]) {
    if (skipOnly)
      interaction.choices = interaction.choices.filter(
        (c) => c.value === "pular",
      );
    const initial = skipOnly
      ? "Pode escrever sua sugestão aqui. Se preferir não responder, selecione “Pular” ou escreva “pular”."
      : questions[2];
    const once = wa.formatText(initial, interaction);
    assert.equal(
      wa.formatText(wa.formatText(once, interaction), interaction),
      once,
    );
    assert.doesNotMatch(once, /Responder|Escolher resposta/);
    if (skipOnly) {
      assert.equal(
        baileysListMessage(once, interaction).listMessage!.buttonText,
        "Pular",
      );
      assert.deepEqual(
        interaction.choices.map((c) => c.label),
        ["Pular"],
      );
    } else assert.match(once, /digitar sua sugestão/);
  }
});

test("modelos auxiliares personalizados e seleção de melhoria são usados sem executar o rótulo como comando", async () => {
  const { surveyContent } = await import("../server/survey-content.js");
  const f = fixture();
  const content = {
    ...surveyContent(),
    otherDetail: "Conte mais sobre seu motivo, [Nome].",
    suggestionDetail: "Compartilhe sua proposta, [Nome].",
    closing: "Muito obrigada por responder, [Nome]!",
    improvementOptions: ["Falar com o RH"],
  };
  const state = f.state();
  state.surveyContent = content;
  await f.storage.write(state);
  const survey = await f.service.create(
    "Pessoa Teste",
    "81999998888",
    crypto.randomUUID(),
  );
  await f.service.receive("other", survey.phone, "8");
  assert.equal(
    f.calls.at(-1)!.text,
    "Conte mais sobre seu motivo, Pessoa Teste.",
  );
  assert.deepEqual(
    f.calls.at(-1)!.interaction!.choices.map((c) => c.label),
    ["Pular"],
  );
  await f.service.receive("detail", survey.phone, "pular");
  await f.service.receive("additional", survey.phone, "não");
  await f.service.receive("respond", survey.phone, "responder");
  assert.equal(f.calls.at(-1)!.text, "Compartilhe sua proposta, Pessoa Teste.");
  const original = f.choice(2, "Falar com o RH");
  await f.service.receive("selection", survey.phone, original.id);
  assert.equal(f.state().surveys[0].status, "concluída");
  assert.equal(f.state().surveys[0].answers[2], "Falar com o RH");
  assert.equal(
    f.calls.at(-1)!.text,
    "Muito obrigada por responder, Pessoa Teste!",
  );
});

test("motivos editáveis preservam pesquisas antigas e chegam aos indicadores com seus próprios nomes", async () => {
  const { surveyContent } = await import("../server/survey-content.js");
  const { metrics } = await import("../server/metrics.js");
  const f = fixture();
  const old = await f.service.create(
    "Pessoa anterior",
    "81999998888",
    crypto.randomUUID(),
  );
  const state = f.state();
  state.surveyContent = {
    ...surveyContent(),
    reasonOptions: [
      ["Transporte", "Equipamentos", "Outro motivo"],
      ["Equipamentos", "Transporte", "Falta de treinamento"],
    ],
  };
  await f.storage.write(state);
  const fresh = await f.service.create(
    "Pessoa nova",
    "11999998888",
    crypto.randomUUID(),
  );
  const outgoing = () =>
    f
      .state()
      .messages.filter((e) => e.direction === "out" && e.surveyId === fresh.id)
      .at(-1)!;
  assert.deepEqual(
    outgoing().interaction!.choices.map((c) => c.label),
    ["Transporte", "Equipamentos", "Outro motivo"],
  );
  const wa = new WhatsApp(true, "list");
  const plain = new WhatsApp(false);
  const first = outgoing();
  assert.match(
    wa.formatText(first.text, first.interaction),
    /Selecionar motivo/,
  );
  const plainText = plain.formatText(first.text, first.interaction);
  assert.match(plainText, /1 — Transporte\n2 — Equipamentos\n3 — Outro motivo/);
  assert.doesNotMatch(plainText, /Salário/);
  await f.service.receive(
    "custom-main",
    fresh.phone,
    first.interaction!.choices[0].id,
  );
  assert.deepEqual(
    outgoing().interaction!.choices.map((c) => c.label),
    ["Equipamentos", "Falta de treinamento", "Nenhum outro motivo"],
  );
  await f.service.receive(
    "custom-additional",
    fresh.phone,
    outgoing().interaction!.choices.find((c) => c.value === "3")!.id,
  );
  await f.service.receive("custom-finish", fresh.phone, "pular");
  await f.service.receive("old-main", old.phone, "1");
  await f.service.receive("old-additional", old.phone, "não");
  await f.service.receive("old-finish", old.phone, "pular");
  const rows = f.state().surveys;
  assert.equal(rows.find((s) => s.id === old.id)!.main, "Salário");
  assert.equal(rows.find((s) => s.id === fresh.id)!.main, "Transporte");
  assert.equal(
    rows.find((s) => s.id === fresh.id)!.additional,
    "Falta de treinamento",
  );
  const data = metrics(rows);
  assert.equal(data.main.find((r) => r.label === "Transporte")!.count, 1);
  assert.equal(
    data.additional.find((r) => r.label === "Falta de treinamento")!.count,
    1,
  );
  assert.equal(
    data.organization.main.find((r) => r.label === "Transporte")!.count,
    1,
  );
  assert.equal(
    data.organization.sectors
      .flatMap((g) => g.reasons)
      .some((r) => r.label === "Transporte" && r.count === 1),
    true,
  );
});
