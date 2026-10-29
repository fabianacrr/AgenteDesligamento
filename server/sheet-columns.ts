import type { Event, State, Survey } from "./domain.js";
import { active } from "./domain.js";
// A:B remain the source of record; C onward are readable, derived columns.
export const surveyHeaders = [
  "id",
  "dados_json",
  "Nome",
  "WhatsApp",
  "Criada em (UTC)",
  "Enviada em (UTC)",
  "Encerrada em (UTC)",
  "Status do envio",
  "Andamento",
  "Pergunta atual",
  "Resposta 1 — motivo principal",
  "Resposta 2 — motivo adicional",
  "Resposta 3 — o que poderia mudar",
  "Motivo principal classificado",
  "Motivo adicional classificado",
  "Revisão pendente",
  "Pedido de atendimento humano",
  "Região",
  "Unidade",
  "Setor",
  "Admissão",
  "Desligamento",
];
export const messageHeaders = [
  "id",
  "dados_json",
  "ID da pesquisa",
  "Nome",
  "WhatsApp",
  "Quem falou",
  "Registrada em (UTC)",
  "Mensagem original",
  "Estado da mensagem",
  "ID no WhatsApp",
  "Tipo de mensagem",
];
export const surveyColumnEnd = "V";
export const messageColumnEnd = "K";
export function surveyCells(s: Survey): string[] {
  return [
    s.id,
    JSON.stringify(s),
    s.name,
    s.phone,
    s.createdAt,
    s.sentAt || "",
    s.completedAt || "",
    s.sendStatus,
    s.status,
    active(s) ? String(s.question + 1) : "Encerrada",
    s.answers[0] || "",
    s.answers[1] || "",
    s.answers[2] || "",
    s.main || "",
    s.additional || "",
    s.review ? "Sim" : "Não",
    s.human ? "Sim" : "Não",
    s.region || "",
    s.unit || "",
    s.sector || "",
    s.hiredAt || "",
    s.exitDate || "",
  ];
}
const stateLabels: Record<Event["status"], string> = {
  pending: "Pendente",
  sending: "Enviando — sem confirmação",
  sent: "Enviada",
  processed: "Recebida e processada",
  uncertain: "Resultado incerto",
  failed: "Falha antes do envio",
};
export function messageCells(e: Event, state: State): string[] {
  const s = state.surveys.find((s) => s.id === e.surveyId);
  return [
    e.id,
    JSON.stringify(e),
    e.surveyId,
    s?.name || "",
    s?.phone || "",
    e.direction === "out" ? "Bot" : "Pessoa",
    e.createdAt,
    e.text,
    e.ignoredReason
      ? `Seleção ignorada — ${e.ignoredReason}`
      : e.direction === "in" && e.status === "pending"
        ? "Recebida — aguardando processamento"
        : stateLabels[e.status],
    e.waId || "",
    e.direction === "in"
      ? "Resposta da pessoa"
      : e.kind === "opening"
        ? "Apresentação + pergunta 1"
        : e.kind === "closing"
          ? "Encerramento"
          : "Pergunta",
  ];
}
