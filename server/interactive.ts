import { categories } from "./domain.js";
export type Interaction = {
  kind: "list" | "buttons";
  question: number;
  title: string;
  buttonText: string;
  choices: { id: string; label: string; value: string }[];
};
export const isChoiceId = (value: unknown): value is string =>
  typeof value === "string" &&
  /^escuta:[a-f0-9-]{36}:(?:[1-7]|none|skip|human)$/.test(value);
export function questionInteraction(
  eventId: string,
  question: number,
): Interaction {
  const choices: { label: string; value: string }[] =
    question < 2
      ? categories.map((label, i) => ({ label, value: String(i + 1) }))
      : [];
  if (question === 1)
    choices.push({ label: "Nenhum outro motivo", value: "não" });
  if (question === 2) choices.push({ label: "Pular", value: "pular" });
  const code = (value: string) =>
    ({ não: "none", pular: "skip", rh: "human" })[value] || value;
  return {
    kind: question === 2 ? "buttons" : "list",
    question,
    title:
      question === 0
        ? "Motivo principal"
        : question === 1
          ? "Motivo adicional"
          : "Sua sugestão",
    buttonText: "Selecionar motivo",
    choices: choices.map((c) => ({
      ...c,
      id: `escuta:${eventId}:${code(c.value)}`,
    })),
  };
}
// WPPConnect exposes interactive selections on different fields depending on the client.
// Never interpret a display label as a selection: match the persisted choice identifier.
export function incomingAnswer(message: unknown): string | null {
  if (!message || typeof message !== "object") return null;
  const m = message as any;
  if (m.fromMe || m.isGroupMsg || m.isNotification) return null;
  if (
    ![
      "chat",
      "list_response",
      "buttons_response",
      "template_button_reply",
      "interactive",
    ].includes(m.type)
  )
    return null;
  const choices = [
    m.selectedButtonId,
    m.selectedId,
    m.selectedRowId,
    m.listResponse?.singleSelectReply?.selectedRowId,
    m.listResponseMessage?.singleSelectReply?.selectedRowId,
    m.singleSelectReply?.selectedRowId,
    m.buttonsResponseMessage?.selectedButtonId,
    m.templateButtonReplyMessage?.selectedId,
    m.body,
    m.content,
  ];
  const params =
    m.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson;
  if (typeof params === "string" && params.length <= 4000) {
    try {
      choices.push(JSON.parse(params).id);
    } catch {
      /* Ignore malformed responses. */
    }
  }
  const selected = choices.find(isChoiceId);
  if (selected) return selected;
  if (m.type !== "chat") return null;
  return typeof m.body === "string" && m.body.trim() && m.body.length <= 4000
    ? m.body
    : null;
}
