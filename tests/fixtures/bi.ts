import type { Survey } from "../../server/domain.js";
import { categories } from "../../server/domain.js";
export const biSurveys: Survey[] = Array.from({ length: 28 }, (_, i) => {
  const main =
    i < 10
      ? categories[0]
      : i < 15
        ? categories[1]
        : i < 19
          ? categories[2]
          : i < 23
            ? categories[6]
            : categories[3];
  const answers =
    i < 23
      ? [
          main === "Outro motivo"
            ? "O transporte é muito longe e falta comunicação"
            : String(categories.indexOf(main) + 1),
          i % 3 === 0 ? "2" : "não",
          i % 2 === 0
            ? "Mais reconhecimento e oportunidade de carreira."
            : i % 3 === 0
              ? "Melhorar o salário e benefícios."
              : "Ajustar horário e escala da equipe.",
        ]
      : i === 23
        ? ["O equipamento falhava e faltava estrutura"]
        : [];
  const month = i < 6 ? "07" : i < 12 ? "08" : i < 19 ? "09" : "10";
  return {
    id: "bi-" + i,
    name: "Pessoa Fictícia Confidencial " + i,
    phone: "5581999998888",
    createdAt: `2026-${month}-01T12:00:00Z`,
    sentAt: `2026-${month}-02T12:00:00Z`,
    completedAt: i < 23 ? `2026-${month}-03T12:00:00Z` : undefined,
    sendStatus: "enviada",
    status:
      i < 23
        ? "concluída"
        : i === 23
          ? "em andamento"
          : i === 24
            ? "recusada"
            : i === 25
              ? "atendimento humano"
              : "aguardando",
    question: answers.length,
    answers,
    main: answers.length === 3 ? main : null,
    additional: answers.length === 3 && i % 3 === 0 ? categories[1] : null,
    review: i === 23,
    human: i === 25,
    requestKey: "test-key-" + i,
  };
});
