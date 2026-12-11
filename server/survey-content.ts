import { categories, questionCategories } from "./reason-options.js";
export const defaultSurveyContent = {
  closing:
    "Obrigado por compartilhar sua experiência, [Nome]. Suas respostas ajudarão o RH a identificar oportunidades de melhoria.",
  otherDetail: "Qual foi esse outro motivo? Escreva com suas palavras.",
  suggestionDetail: "Pode escrever sua sugestão aqui.",
  cancelled: "Tudo bem, obrigado pelo seu tempo. A pesquisa foi encerrada.",
  humanClosing:
    "A pesquisa foi encerrada. Obrigado pelo seu tempo e pela participação.",
  reminder:
    "Olá, [Nome]! Passando para lembrar da pesquisa de saída da Magnum Tires. Sua participação é opcional. Se quiser continuar, responda à pergunta abaixo.",
  repeatedReason:
    "Esse já foi o motivo principal. Escolha um motivo diferente ou responda “não”.",
  reasonOptions: [[...categories], [...categories]] as [string[], string[]],
  improvementOptions: [
    "Melhorar salários",
    "Melhorar benefícios",
    "Desenvolver a liderança",
    "Oferecer oportunidades de crescimento",
    "Equilibrar a carga de trabalho",
    "Melhorar o ambiente de trabalho",
    "Melhorar a comunicação interna",
  ],
};
export type SurveyContent = typeof defaultSurveyContent;
export function surveyContent(
  value?: Omit<SurveyContent, "reasonOptions"> & {
    reasonOptions?: [string[], string[]];
  },
): SurveyContent {
  return structuredClone({ ...defaultSurveyContent, ...value });
}

export function contentReasons(
  content: SurveyContent | undefined,
  question: number,
  version?: number,
): readonly string[] {
  return version === 2
    ? (content?.reasonOptions?.[question] ?? questionCategories(version))
    : questionCategories(version);
}
