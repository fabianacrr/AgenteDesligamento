import { EventEmitter } from "node:events";
import { generateWAMessageFromContent, type WASocket } from "baileys";
export function fakeSocket() {
  const ev = new EventEmitter();
  let ends = 0;
  const relayed: { jid: string; message: any; options: any }[] = [];
  const sentTexts: { jid: string; text: string; options: any }[] = [];
  const socket = {
    ev,
    user: { id: "5581999990000@s.whatsapp.net" },
    end: () => {
      ends++;
    },
    waitForMessage: async () => ({ tag: "ack", attrs: { class: "message" } }),
    onWhatsApp: async () => [
      { exists: true, jid: "5581999998888@s.whatsapp.net" },
    ],
    relayMessage: async (jid: string, message: any, options: any) => {
      relayed.push({ jid, message, options });
      return options.messageId;
    },
    sendMessage: async (
      jid: string,
      content: { text: string },
      options: any,
    ) => {
      sentTexts.push({ jid, text: content.text, options });
      const message = generateWAMessageFromContent(
        jid,
        { conversation: content.text },
        {
          userJid: "5581999990000@s.whatsapp.net",
          messageId: options.messageId,
        },
      );
      // Model the native API's relay while retaining which entry point was used.
      await socket.relayMessage(jid, message.message!, options);
      return message;
    },
    signalRepository: { lidMapping: { getPNForLID: async () => null } },
  } as unknown as WASocket;
  return { socket, ev, relayed, sentTexts, ends: () => ends };
}
