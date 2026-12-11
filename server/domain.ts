import type { SurveyContent } from "./survey-content.js";
import { randomUUID } from "node:crypto";
import { legacyCategories } from "./reason-options.js";
export { categories } from "./reason-options.js";
import { opening, questions, type QuestionPrompts } from "./questionnaire.js";
export {
  opening,
  questions,
  defaultQuestionPrompts,
  companyQuestionPrompts,
  buildQuestions,
  surveyOpening,
  type QuestionPrompts,
} from "./questionnaire.js";
export function surveyQuestions(survey: {
  questionnaireVersion?: number;
  questionTexts?: QuestionPrompts;
}) {
  if (survey.questionTexts) return survey.questionTexts;
  if (survey.questionnaireVersion === 2) return questions;
  const legacyFirst =
    questions[0].split("\n\n")[0] +
    "\n\n" +
    legacyCategories
      .map(
        (label, index) =>
          `${index + 1} — ${label === "Crescimento profissional" ? "Falta de crescimento profissional" : label}`,
      )
      .join("\n") +
    "\n\nPode responder com o número ou escrever o motivo.";
  return [legacyFirst, ...questions.slice(1)];
}
export type Survey = import("./organization.js").Organization & {
  invitedBy?: string;
  questionnaireVersion?: 2;
  surveyContent?: SurveyContent;
  questionTexts?: QuestionPrompts;
  id: string;
  name: string;
  phone: string;
  createdAt: string;
  sentAt?: string;
  completedAt?: string;
  sendError?: string;
  sendStatus: "pendente" | "enviada" | "incerto" | "falha";
  status:
    "aguardando" | "em andamento" | "concluída" | "recusada" | "encerrada";
  question: number;
  answers: string[];
  otherDetails?: { main?: string; additional?: string };
  pendingOther?: 0 | 1;
  main: string | null;
  additional: string | null;
  review: boolean;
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
  kind?: "opening" | "question" | "closing" | "reminder";
  requestKey?: string;
  interaction?: import("./interactive.js").Interaction;
  selectionId?: string;
  ignoredReason?: string;
  failureReason?: string;
  deliveryStatus?: "delivered" | "read" | "error";
  deliveryUpdatedAt?: string;
};
export type State = {
  surveys: Survey[];
  messages: Event[];
  opening: string;
  questionPrompts?: QuestionPrompts;
  companyOpening?: string;
  companyQuestionPrompts?: QuestionPrompts;
  surveyContent?: SurveyContent;
};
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
