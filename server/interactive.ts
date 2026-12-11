import { defaultSurveyContent } from "./survey-content.js";
import { questionCategories } from "./reason-options.js";
export type Interaction = {
  kind: "list" | "buttons";
  question: number;
  title: string;
  buttonText: string;
  choices: { id: string; label: string; value: string }[];
};
export function interactiveQuestionText(
  text: string,
  interaction?: Interaction,
) {
  if (!interaction) return text;
  if (interaction.kind === "buttons") {
    const skipOnly = interaction.choices.every((c) => c.value === "pular");
    const instruction = skipOnly
      ? "Se preferir não responder, toque em “Pular” ou digite “pular”."
      : "Você pode digitar sua sugestão ou tocar em “Escolher melhoria” para escolher uma opção.";
    const clean = text
      .replace(
        /(?:Escolha “Responder” ou “Pular”|Use os botões abaixo|Toque em “Escolher resposta”|Você pode digitar sua sugestão)[^\n]*/g,
        "",
      )
      .replace(/Se preferir não responder,[^\n]*/g, "")
      .replace(/(?:selecione “Pular”|toque em “Escolher resposta”)[^\n]*/g, "")
      .trim()
      .replace(/ ou$/, ".");
    return `${clean}\n\n${instruction}`;
  }
  return text
    .replace(/^\d+\s*[—–-]\s+.+\r?\n?/gm, "")
    .replace(
      /Pode responder com o número ou escrever o motivo\./g,
      "Toque em “Selecionar motivo” para escolher ou escreva sua resposta aqui.",
    )
    .replace(
      /Você pode responder com um número da lista anterior, escrever o motivo ou responder “não”\./g,
      "Toque em “Selecionar motivo” para escolher ou escreva sua resposta aqui.",
    )
    .replace(
      /Pode responder com o número, escrever o motivo ou responder “não”\./g,
      "Toque em “Selecionar motivo” para escolher ou escreva sua resposta aqui.",
    )
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
export function plainQuestionText(text: string, interaction?: Interaction) {
  if (!interaction) return text;
  if (
    interaction.kind === "buttons" &&
    interaction.choices.every((c) => c.value === "pular") &&
    !/pular/i.test(text)
  )
    return `${text}\n\nDigite “pular” se preferir não responder.`;
  if (interaction.kind === "buttons")
    return text
      .replace(
        "Escolha “Responder” ou “Pular”. Se preferir, escreva sua sugestão diretamente aqui.",
        "Escreva sua sugestão aqui ou digite “pular” se preferir não responder.",
      )
      .replace(
        "Use os botões abaixo ou escreva sua sugestão diretamente aqui.",
        "Escreva sua sugestão aqui ou digite “pular” se preferir não responder.",
      )
      .replace(
        /Você pode digitar sua sugestão[^\n]*|Se preferir não responder, toque em “Pular” ou digite “pular”\./g,
        "Escreva sua sugestão aqui ou digite “pular” se preferir não responder.",
      )
      .replace(/selecione “Pular” ou escreva “pular”/g, "digite “pular”")
      .replace(/selecione “Pular”/g, "digite “pular”");
  // Rebuild from persisted choices, including editable reasons and their original IDs.
  if (/^\d+\s*[—–-]\s+/m.test(text)) {
    const existing = [...text.matchAll(/^(\d+)\s*[—–-]\s+([^\n]+)/gm)];
    const choices = interaction.choices.filter((c) => /^[1-8]$/.test(c.value));
    if (
      existing.length === choices.length &&
      existing.every(
        ([_, code, label], i) =>
          code === choices[i].value &&
          label.replace(
            "Falta de crescimento profissional",
            "Crescimento profissional",
          ) === choices[i].label,
      )
    )
      return text;
    const rows = interaction.choices
      .filter((c) => /^[1-8]$/.test(c.value))
      .map((c) => `${c.value} — ${c.label}`)
      .join("\n");
    return text.replace(/(?:^\d+\s*[—–-]\s+[^\n]*\r?\n?)+/gm, `${rows}\n`);
  }
  // A pending message may have been formatted while interactive mode was active.
  // Restore the choices before sending it as text so the person can answer.
  if (
    !/^\d+\s*[—–-]\s+/m.test(text) &&
    (text.includes("Toque em “Selecionar motivo”") ||
      text.includes("Você pode responder com um número da lista anterior"))
  ) {
    const instruction =
      interaction.question === 0
        ? "Pode responder com o número ou escrever o motivo."
        : "Pode responder com o número, escrever o motivo ou responder “não”.";
    const rows = interaction.choices
      .filter((choice) => /^[1-8]$/.test(choice.value))
      .map((choice) => `${choice.value} — ${choice.label}`)
      .join("\n");
    return text.replace(
      /(?:Toque em “Selecionar motivo”|Você pode responder com um número da lista anterior)[^\n]*/g,
      `${rows}\n\n${instruction}`,
    );
  }
  return text;
}
export const isChoiceId = (value: unknown): value is string =>
  typeof value === "string" &&
  /^escuta:[a-f0-9-]{36}:(?:[1-8]|none|skip|respond|human|improve[1-9])$/.test(
    value,
  );
export function questionInteraction(
  eventId: string,
  question: number,
  main?: string | null,
  version = 2,
  improvementOptions = defaultSurveyContent.improvementOptions,
  reasonOptions?: readonly string[],
): Interaction {
  const choices: { label: string; value: string }[] =
    question < 2
      ? (reasonOptions ?? questionCategories(version))
          .map((label, i) => ({ label, value: String(i + 1) }))
          .filter((c) => question !== 1 || c.label !== main)
      : [];
  if (question === 1)
    choices.push({ label: "Nenhum outro motivo", value: "não" });
  if (question === 2)
    choices.push(
      ...improvementOptions.map((label) => ({ label, value: label })),
      { label: "Pular", value: "pular" },
    );
  const code = (value: string) =>
    ({ não: "none", pular: "skip", responder: "respond" })[value] || value;
  return {
    kind: question === 2 ? "buttons" : "list",
    question,
    title:
      question === 0
        ? "Motivo principal"
        : question === 1
          ? "Motivo adicional"
          : "Sua sugestão",
    buttonText: question === 2 ? "Escolher melhoria" : "Selecionar motivo",
    choices: choices.map((c) => ({
      ...c,
      id: `escuta:${eventId}:${question === 2 && c.value !== "pular" ? `improve${choices.indexOf(c) + 1}` : code(c.value)}`,
    })),
  };
}
// Normalize selection fields, including legacy payloads and Baileys native-flow replies.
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
      const parsed: unknown = JSON.parse(params);
      if (parsed && typeof parsed === "object") {
        const reply = parsed as Record<string, unknown>;
        choices.push(reply.id, reply.selected_id, reply.selected_row_id);
      }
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
