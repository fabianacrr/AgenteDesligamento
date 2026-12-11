import { randomBytes } from "node:crypto";
import {
  normalizeMessageContent,
  proto,
  type WAMessage,
  type BinaryNode,
} from "baileys";
import { incomingAnswer, type Interaction } from "./interactive.js";

// WhatsApp list titles allow 24 characters. Put only the remaining words in
// the description, so long choices stay complete without repeating the title.
function listChoiceText(label: string) {
  if (label.length <= 24) return { title: label };
  const space = label.lastIndexOf(" ", 24);
  const boundary = space > 0 ? space : 24;
  return {
    title: label.slice(0, boundary),
    description: label.slice(boundary).trimStart(),
  };
}

// List menu supported by the rc14 protocol. Evolution API 2.3.7 sends this
// same SINGLE_SELECT payload (PRODUCT_LIST is converted before encryption).
export function baileysListMessage(
  text: string,
  interaction: Interaction,
): proto.IMessage {
  return {
    messageContextInfo: { messageSecret: randomBytes(32) },
    listMessage: {
      description: text,
      buttonText:
        interaction.choices.length === 1 &&
        interaction.choices[0].value === "pular"
          ? "Pular"
          : interaction.buttonText,
      listType: proto.Message.ListMessage.ListType.SINGLE_SELECT,
      sections: [
        {
          title: "Escolha uma opção",
          rows: interaction.choices
            .filter((c) => c.value !== "rh" && !c.id.endsWith(":human"))
            .map((c) => ({
              rowId: c.id,
              ...listChoiceText(c.label),
            })),
        },
      ],
    },
  };
}

export function baileysListNodes(): BinaryNode[] {
  return [
    {
      tag: "biz",
      attrs: {},
      content: [{ tag: "list", attrs: { v: "2", type: "product_list" } }],
    },
  ];
}

// rc14 has no high-level interactive send API. Use an actual native-flow
// message, not a document envelope. Reference: the proposed upstream support
// https://github.com/WhiskeySockets/Baileys/pull/2933 (not merged into rc14).
export function baileysMessage(
  text: string,
  interaction?: Interaction,
): proto.IMessage {
  const messageContextInfo = { messageSecret: randomBytes(32) };
  if (!interaction) return { conversation: text, messageContextInfo };
  const choices = interaction.choices.filter(
    (c) => c.value !== "rh" && !c.id.endsWith(":human"),
  );
  const buttons =
    interaction.kind === "list"
      ? [
          {
            name: "single_select",
            buttonParamsJson: JSON.stringify({
              title: interaction.buttonText,
              sections: [
                {
                  title: "Escolha uma opção",
                  rows: choices.map((c) => ({
                    id: c.id,
                    ...listChoiceText(c.label),
                  })),
                },
              ],
            }),
          },
        ]
      : choices.map((c) => ({
          name: "quick_reply",
          buttonParamsJson: JSON.stringify({ display_text: c.label, id: c.id }),
        }));
  return {
    messageContextInfo,
    interactiveMessage: {
      body: { text },
      nativeFlowMessage: { buttons, messageVersion: 1 },
    },
  };
}

export function baileysInteractiveNodes(): BinaryNode[] {
  // Match the upstream native-flow addon. It accompanies the encrypted
  // payload; the message is neither a document nor a bot invocation.
  return [
    {
      tag: "biz",
      attrs: {},
      content: [
        {
          tag: "interactive",
          attrs: { type: "native_flow", v: "1" },
          content: [
            {
              tag: "native_flow",
              attrs: { v: "9", name: "mixed" },
            },
          ],
        },
      ],
    },
  ];
}

export function baileysAnswer(message: WAMessage): string | null {
  if (message.key.fromMe || !message.message) return null;
  let original: proto.IMessage | null | undefined = message.message;
  for (let depth = 0; original && depth < 5; depth++) {
    if (original.editedMessage || original.protocolMessage) return null;
    original =
      original.ephemeralMessage?.message ??
      original.viewOnceMessage?.message ??
      original.viewOnceMessageV2?.message ??
      original.viewOnceMessageV2Extension?.message;
  }
  const body = normalizeMessageContent(message.message);
  if (!body) return null;
  const selected =
    body.listResponseMessage?.singleSelectReply?.selectedRowId ??
    body.buttonsResponseMessage?.selectedButtonId ??
    body.templateButtonReplyMessage?.selectedId;
  if (selected)
    return incomingAnswer({ type: "interactive", selectedId: selected });
  const params =
    body.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson;
  if (params)
    return incomingAnswer({
      type: "interactive",
      interactiveResponseMessage: {
        nativeFlowResponseMessage: { paramsJson: params },
      },
    });
  const text = body.conversation ?? body.extendedTextMessage?.text;
  return incomingAnswer({ type: "chat", body: text });
}
