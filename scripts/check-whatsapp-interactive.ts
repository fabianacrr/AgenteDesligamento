import "dotenv/config";
import assert from "node:assert/strict";
import {
  normalizeMessageContent,
  proto,
  encodeBinaryNode,
  decodeBinaryNode,
} from "baileys";
import { questionInteraction } from "../server/interactive.js";
import {
  baileysMessage,
  baileysInteractiveNodes,
  baileysListMessage,
  baileysListNodes,
} from "../server/baileys-messages.js";
import { questions, opening } from "../server/domain.js";
import { WhatsApp } from "../server/whatsapp.js";

// Offline protocol check: no socket is created and no real contact is loaded.
// Verify the experimental encoder independently of the production send mode.
const enabled = process.env.WHATSAPP_INTERACTIVE === "true";
const format =
  process.env.WHATSAPP_MENU_FORMAT === "native" ? "native" : "list";
const transport = new WhatsApp(true, format);
const results = [];
for (const index of [0, 1, 2]) {
  const interaction = questionInteraction(crypto.randomUUID(), index);
  const original =
    index === 0
      ? `${opening.replaceAll("[Nome]", "Pessoa de teste")}\n\n${questions[0]}`
      : questions[index];
  const text = transport.formatText(original, interaction);
  assert.doesNotMatch(text, /^\d+\s*[—–-]\s+/m);
  const decoded = proto.Message.decode(
    proto.Message.encode(
      format === "list"
        ? baileysListMessage(text, interaction)
        : baileysMessage(text, interaction),
    ).finish(),
  );
  if (format === "list") {
    assert.ok(decoded.listMessage);
    assert.equal(decoded.listMessage.description, text);
    assert.equal(
      decoded.listMessage.listType,
      proto.Message.ListMessage.ListType.SINGLE_SELECT,
    );
    assert.equal(
      decoded.listMessage.sections![0].rows!.length,
      interaction.choices.length,
    );
    results.push({
      pergunta: index + 1,
      tipo: "menu de seleção",
      opcoes: interaction.choices.length,
      topicosNoTexto: false,
    });
    continue;
  }
  const content = normalizeMessageContent(decoded)!.interactiveMessage!;
  assert.ok(decoded.interactiveMessage);
  assert.ok(!decoded.documentWithCaptionMessage && !decoded.viewOnceMessage);
  assert.equal(content.nativeFlowMessage?.messageVersion, 1);
  assert.equal(content.body!.text, text);
  const buttons = content.nativeFlowMessage!.buttons!;
  const params = buttons.map((button) => JSON.parse(button.buttonParamsJson!));
  const choices = index < 2 ? params[0].sections[0].rows : params;
  assert.equal(choices.length, interaction.choices.length);
  results.push({
    pergunta: index + 1,
    tipo: index < 2 ? "lista clicável" : "botões de resposta",
    opcoes: choices.length,
    topicosNoTexto: false,
  });
}
const node = await decodeBinaryNode(
  encodeBinaryNode({
    tag: "message",
    attrs: { id: "TESTE-LOCAL", type: "text" },
    content: format === "list" ? baileysListNodes() : baileysInteractiveNodes(),
  }),
);
assert.deepEqual(
  (node.content as import("baileys").BinaryNode[]).map((child) => child.tag),
  ["biz"],
);
console.log(
  JSON.stringify(
    {
      resultado: "aprovado",
      modoConfigurado: enabled
        ? "interativo experimental"
        : "texto padrão do Baileys",
      verificacao: "protocolo local — não valida a renderização no WhatsApp",
      perguntas: results,
      mensagensReaisEnviadas: 0,
    },
    null,
    2,
  ),
);
