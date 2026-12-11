export const legacyCategories = [
  "Salário e benefícios",
  "Liderança",
  "Crescimento profissional",
  "Jornada ou carga de trabalho",
  "Ambiente de trabalho",
  "Motivos pessoais",
  "Outro motivo",
] as const;
export const categories = [
  "Salário",
  "Benefícios",
  "Liderança",
  "Crescimento profissional",
  "Jornada ou carga de trabalho",
  "Ambiente de trabalho",
  "Motivos pessoais",
  "Outro motivo",
] as const;
export const reportCategories = [...categories, legacyCategories[0]];
export function reportingCategories(
  rows: readonly { main?: string | null; additional?: string | null }[],
) {
  const defaults = reportCategories.filter(
    (label) =>
      label !== legacyCategories[0] ||
      rows.some((row) => row.main === label || row.additional === label),
  );
  return [
    ...new Set<string>([
      ...defaults,
      ...rows.flatMap((row) =>
        [row.main, row.additional].filter((v): v is string => !!v),
      ),
    ]),
  ];
}
export const questionCategories = (version?: number) =>
  version === 2 ? categories : legacyCategories;
export const reasonLabel = (label: string) =>
  label === legacyCategories[0] ? `${label} (histórico)` : label;
