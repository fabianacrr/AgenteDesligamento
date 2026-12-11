// Shared text defaults used by the bot and the settings editor. No runtime dependencies.
export const opening =
  "Olá, [Nome]! Sou o assistente virtual do RH da Magnum Tires.\n\nQueremos entender o que mais pesou na sua decisão de sair da empresa. São três perguntas rápidas.\n\nSua resposta é opcional e será acessada pelo RH autorizado.";
export const questions = [
  "1. Qual foi o principal motivo que influenciou sua saída da Magnum Tires?\n\n1 — Salário\n2 — Benefícios\n3 — Liderança\n4 — Falta de crescimento profissional\n5 — Jornada ou carga de trabalho\n6 — Ambiente de trabalho\n7 — Motivos pessoais\n8 — Outro motivo\n\nPode responder com o número ou escrever o motivo.",
  "2. Além desse motivo, houve outro fator que contribuiu para sua saída?\n\nVocê pode responder com um número da lista anterior, escrever o motivo ou responder “não”.",
  "3. Na sua opinião, o que a Magnum Tires poderia melhorar na experiência de quem trabalha aqui?\n\nEscolha “Responder” ou “Pular”. Se preferir, escreva sua sugestão diretamente aqui.",
];
export type QuestionPrompts = [string, string, string];
export const defaultQuestionPrompts = questions.map((question) =>
  question.split("\n\n")[0].replace(/^\d+\. /, ""),
) as QuestionPrompts;
export const companyQuestionPrompts: QuestionPrompts = [
  "Pensando no seu período na Magnum Tires, qual aspecto da sua experiência de trabalho você acha que mais precisava melhorar?",
  "Além desse aspecto, houve outro ponto da sua experiência de trabalho que também poderia melhorar?",
  "Na sua opinião, o que a Magnum Tires poderia melhorar na experiência de quem trabalha aqui? Se quiser, você também pode comentar como foi conduzido o seu desligamento.",
];
export function buildQuestions(
  prompts: QuestionPrompts,
  separationType?: import("./separation-options.js").SeparationType,
  companyPrompts: QuestionPrompts = companyQuestionPrompts,
): QuestionPrompts {
  const selected =
    separationType === "Desligamento pela empresa" ? companyPrompts : prompts;
  return questions.map(
    (question, index) =>
      `${index + 1}. ${selected[index]}\n\n${question.split("\n\n").slice(1).join("\n\n")}`,
  ) as QuestionPrompts;
}
export function surveyOpening(
  template: string,
  separationType?: import("./separation-options.js").SeparationType,
  companyTemplate?: string,
) {
  if (
    separationType === "Desligamento pela empresa" &&
    companyTemplate !== undefined
  )
    return companyTemplate;
  return separationType === "Desligamento pela empresa"
    ? template.replace(
        "Queremos entender o que mais pesou na sua decisão de sair da empresa.",
        "Queremos ouvir sobre sua experiência de trabalho na Magnum Tires e o que poderia melhorar.",
      )
    : template;
}
