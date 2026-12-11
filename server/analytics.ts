import type { Survey } from "./domain.js";

const normalize = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
// Exploratory mentions, never a replacement for the declared reason. One count per survey.
export const themeRules = [
  {
    label: "Remuneração e benefícios",
    pattern:
      /\b(salari\w*|remuner\w*|benefici\w*|comissa\w*|pagamento\w*|vale[ -]?(refeicao|alimentacao)|plano de saude)\b/,
  },
  {
    label: "Liderança e gestão",
    pattern:
      /\b(lider\w*|gestor\w*|gestao|chefe\w*|supervisor\w*|gerente\w*)\b/,
  },
  {
    label: "Carreira e desenvolvimento",
    pattern:
      /\b(cresc\w*|carreira\w*|promoc\w*|oportunidade\w*|treinamento\w*|desenvolvimento)\b/,
  },
  {
    label: "Jornada e sobrecarga",
    pattern:
      /\b(jornada\w*|horario\w*|escala\w*|sobrecarga|hora extra|horas extras|carga de trabalho|cansac\w*|folga\w*)\b/,
  },
  {
    label: "Ambiente e relacionamento",
    pattern:
      /\b(ambiente\w*|assedio|respeito|relacionamento\w*|conflito\w*|colega\w*|clima)\b/,
  },
  {
    label: "Reconhecimento e valorização",
    pattern: /\b(reconhec\w*|valoriz\w*|feedback\w*)\b/,
  },
  {
    label: "Comunicação e processos",
    pattern:
      /\b(comunic\w*|processo\w*|organizacao|planejamento|informacao|burocracia)\b/,
  },
  {
    label: "Estrutura e ferramentas",
    pattern:
      /\b(estrutura\w*|ferramenta\w*|equipamento\w*|sistema\w*|seguranca)\b/,
  },
  {
    label: "Deslocamento e localização",
    pattern:
      /\b(desloc\w*|transporte\w*|distancia\w*|longe|trajeto\w*|localizacao|viagem\w*)\b/,
  },
  {
    label: "Saúde, família e questões pessoais",
    pattern:
      /\b(saude|familia\w*|pessoal|pessoais|filho\w*|doenca\w*|ansiedade)\b/,
  },
];
export function textualThemes(answers: string[]) {
  const text = normalize(
    answers
      .filter(
        (a) =>
          !/^[1-8]$/.test(a.trim()) && !/^(nao|não|pular)$/i.test(a.trim()),
      )
      .join(" "),
  );
  return themeRules
    .filter((rule) => rule.pattern.test(text))
    .map((rule) => rule.label);
}
export function cohort(all: Survey[], from = "", to = "") {
  return all.filter(
    (s) =>
      s.sentAt &&
      (!from || s.sentAt.slice(0, 10) >= from) &&
      (!to || s.sentAt.slice(0, 10) <= to),
  );
}
export function previousPeriod(from: string, to: string) {
  if (!from || !to) return null;
  const start = Date.parse(from + "T00:00:00Z"),
    end = Date.parse(to + "T00:00:00Z");
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end)
    return null;
  const span = end - start + 86400000;
  return {
    from: new Date(start - span).toISOString().slice(0, 10),
    to: new Date(start - 86400000).toISOString().slice(0, 10),
  };
}

// Shared by the dashboard and exports so empty months have the same treatment.
export function reportingMonths(
  rows: readonly Survey[],
  dateField: "sentAt" | "exitDate",
) {
  const keys = [
    ...new Set(
      rows.flatMap((s) => (s[dateField] ? [s[dateField]!.slice(0, 7)] : [])),
    ),
  ].sort();
  if (keys.length < 2) return keys;
  const first = new Date(keys[0] + "-01T00:00:00Z");
  const last = new Date(keys.at(-1)! + "-01T00:00:00Z");
  const span =
    (last.getUTCFullYear() - first.getUTCFullYear()) * 12 +
    last.getUTCMonth() -
    first.getUTCMonth();
  if (!Number.isFinite(span) || span > 120) return keys;
  return Array.from({ length: span + 1 }, (_, index) => {
    const month = new Date(first);
    month.setUTCMonth(first.getUTCMonth() + index);
    return month.toISOString().slice(0, 7);
  });
}
