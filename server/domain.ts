import { randomUUID } from "node:crypto";
export const categories = [
  "Salário e benefícios",
  "Liderança",
  "Crescimento profissional",
  "Jornada ou carga de trabalho",
  "Ambiente de trabalho",
  "Motivos pessoais",
  "Outro motivo",
] as const;
export const opening =
  "Olá, [Nome]! Sou o assistente virtual do RH da Magnum Tires.\n\nQueremos entender o que mais pesou na sua decisão de sair da empresa. Respondendo em poucas perguntas, não dura nem 1 minuto\n\nSua resposta é opcional e será acessada pelo RH autorizado.";
export const questions = [
  "1. Qual foi o principal motivo da sua decisão?\n\n1 — Salário e benefícios\n2 — Liderança\n3 — Falta de crescimento profissional\n4 — Jornada ou carga de trabalho\n5 — Ambiente de trabalho\n6 — Motivos pessoais\n7 — Outro motivo\n\nPode responder com o número ou escrever o motivo.",
  "2. Algum outro motivo também contribuiu?\n\nVocê pode responder com um número da lista anterior, escrever o motivo ou responder “não”.",
  "3. O que a empresa poderia ter feito de diferente para você permanecer?\n\nPode responder em poucas palavras ou escrever “pular”.",
];
export type Survey = import("./organization.js").Organization & {
  id: string;
  name: string;
  phone: string;
  createdAt: string;
  sentAt?: string;
  completedAt?: string;
  sendStatus: "pendente" | "enviada" | "incerto" | "falha";
  status:
    | "aguardando"
    | "em andamento"
    | "concluída"
    | "recusada"
    | "encerrada"
    | "atendimento humano";
  question: number;
  answers: string[];
  main: string | null;
  additional: string | null;
  review: boolean;
  human: boolean;
  requestKey: string;
};
export type Event = {
  id: string;
  surveyId: string;
  direction: "in" | "out";
  text: string;
  status: "pending" | "sending" | "sent" | "processed" | "uncertain" | "failed";
  createdAt: string;
  waId?: string;
  kind?: "opening" | "question" | "closing";
  interaction?: import("./interactive.js").Interaction;
  selectionId?: string;
  ignoredReason?: string;
};
export type State = { surveys: Survey[]; messages: Event[]; opening: string };
export const emptyState = (): State => ({ surveys: [], messages: [], opening });
export const now = () => new Date().toISOString();
export const uid = () => randomUUID();
export function phone(value: string) {
  let n = value.replace(/\D/g, "");
  if (n.length === 10 || n.length === 11) n = "55" + n;
  if (!/^55[1-9]\d(?:[2-5]\d{7}|9\d{8})$/.test(n))
    throw new Error("Informe um WhatsApp brasileiro válido com DDD.");
  return n;
}
export const active = (s: Survey) =>
  ["aguardando", "em andamento"].includes(s.status);
export const mask = (p: string) =>
  `+55 (${p.slice(2, 4)}) •••••-${p.slice(-4)}`;

// WhatsApp may still identify a Brazilian mobile without its ninth digit.
export const contactKey = (p: string) =>
  /^55\d{2}9\d{8}$/.test(p) ? p.slice(0, 4) + p.slice(5) : p;
