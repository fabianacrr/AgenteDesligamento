import {
  matchesOrganization,
  tenure,
  organizationMetrics,
  type DashboardFilters,
} from "./organization.js";
import { type Survey, categories } from "./domain.js";
import { previousPeriod, textualThemes, themeRules } from "./analytics.js";
export function metrics(
  all: Survey[],
  from = "",
  to = "",
  filters: DashboardFilters = {},
) {
  const scoped = all.filter((s) => matchesOrganization(s, filters));
  const dateField = filters.dateField || "sentAt";
  const byDate = (items: Survey[], start: string, end: string) =>
    items.filter(
      (s) =>
        s.sentAt &&
        s[dateField] &&
        (!start || s[dateField]!.slice(0, 10) >= start) &&
        (!end || s[dateField]!.slice(0, 10) <= end),
    );
  const rows = byDate(scoped, from, to),
    sent = rows.length,
    completed = rows.filter((s) => s.status === "concluída").length;
  const answered = rows.filter((s) => !!s.answers[0]).length;
  const rank = (key: "main" | "additional") =>
    categories
      .map((label) => ({
        label,
        count: rows.filter((s) => s[key] === label).length,
      }))
      .sort((a, b) => b.count - a.count);
  const main = rank("main"),
    additional = rank("additional");
  const keys = [...new Set(rows.map((s) => s[dateField]!.slice(0, 7)))].sort();
  // Fill gaps so a line never hides months without sends. Very long histories stay sparse.
  if (keys.length > 1) {
    const first = new Date(keys[0] + "-01T00:00:00Z"),
      last = new Date(keys.at(-1)! + "-01T00:00:00Z");
    const span =
      (last.getUTCFullYear() - first.getUTCFullYear()) * 12 +
      last.getUTCMonth() -
      first.getUTCMonth();
    if (span <= 120) {
      keys.length = 0;
      for (let i = 0; i <= span; i++) {
        const month = new Date(first);
        month.setUTCMonth(first.getUTCMonth() + i);
        keys.push(month.toISOString().slice(0, 7));
      }
    }
  }
  const months = keys.map((month) => ({
    month,
    sent: rows.filter((s) => s[dateField]!.startsWith(month)).length,
    completed: rows.filter(
      (s) => s[dateField]!.startsWith(month) && s.status === "concluída",
    ).length,
    answered: rows.filter(
      (s) => s[dateField]!.startsWith(month) && s.answers[0],
    ).length,
  }));
  const records = rows.map((s) => ({
    id: s.id,
    name: s.name,
    sentAt: s.sentAt!,
    status: s.status,
    main: s.main,
    additional: s.additional,
    answers: s.answers,
    review: s.review,
    human: s.human,
    region: s.region,
    unit: s.unit,
    sector: s.sector,
    tenure: tenure(s),
    hiredAt: s.hiredAt,
    exitDate: s.exitDate,
    themes: textualThemes(s.answers),
    suggestionThemes: textualThemes([s.answers[2] || ""]),
  }));
  const textualBase = records.filter((s) =>
    s.answers.some(
      (a) =>
        a.trim() &&
        !/^[1-7]$/.test(a.trim()) &&
        !/^(não|nao|pular)$/i.test(a.trim()),
    ),
  ).length;
  const themes = themeRules
    .map((t) => ({
      label: t.label,
      count: records.filter((r) => r.themes.includes(t.label)).length,
    }))
    .filter((t) => t.count > 0)
    .sort((a, b) => b.count - a.count);
  const suggestionBase = records.filter(
    (s) =>
      s.answers[2]?.trim() &&
      !/^(nao|não|pular)$/i.test(s.answers[2].trim()),
  ).length;
  const suggestions = themeRules
    .map((t) => ({
      label: t.label,
      count: records.filter((r) => r.suggestionThemes.includes(t.label)).length,
    }))
    .filter((t) => t.count > 0)
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "pt-BR"));
  const mentions = categories
    .map((label) => ({
      label,
      count: rows.filter((s) => s.main === label || s.additional === label)
        .length,
      main: main.find((r) => r.label === label)!.count,
      additional: additional.find((r) => r.label === label)!.count,
    }))
    .sort((a, b) => b.count - a.count);
  const classifiedBase = rows.filter((s) => s.main || s.additional).length;
  const mainBase = rows.filter((s) => s.main).length,
    additionalBase = rows.filter((s) => s.additional).length;
  const other = records.filter(
    (s) => s.main === "Outro motivo" || s.additional === "Outro motivo",
  );
  const otherThemes = themeRules
    .map((t) => ({
      label: t.label,
      count: other.filter((r) => r.themes.includes(t.label)).length,
    }))
    .filter((t) => t.count > 0)
    .sort((a, b) => b.count - a.count);
  const period = previousPeriod(from, to),
    previousRows = period ? byDate(scoped, period.from, period.to) : [];
  const previous = period
    ? {
        ...period,
        sent: previousRows.length,
        completed: previousRows.filter((s) => s.status === "concluída").length,
        participation: previousRows.length
          ? (previousRows.filter((s) => s.status === "concluída").length /
              previousRows.length) *
            100
          : 0,
        main: categories.map((label) => ({
          label,
          count: previousRows.filter((s) => s.main === label).length,
        })),
        mainBase: previousRows.filter((s) => s.main).length,
      }
    : null;
  const review = rows.filter((s) => s.review).length,
    human = rows.filter((s) => s.human).length;
  const mainPending = rows.filter((s) => s.answers[0] && !s.main).length;
  const leaders = main.filter((r) => r.count > 0 && r.count === main[0].count);
  const insights: {
    kind: "focus" | "quality" | "attention" | "other";
    title: string;
    body: string;
    action: string;
    category?: string;
  }[] = [];
  if (mainBase && leaders.length === 1)
    insights.push({
      kind: "focus",
      title: `${leaders[0].label} lidera os motivos principais`,
      body: `${leaders[0].count} de ${mainBase} respostas classificadas (${Math.round((leaders[0].count / mainBase) * 100)}%). É um sinal desta amostra, não uma medida de toda a empresa.`,
      action: "Investigar os relatos antes de definir um plano de ação.",
      category: leaders[0].label,
    });
  else if (leaders.length > 1)
    insights.push({
      kind: "focus",
      title: "Os motivos principais estão empatados",
      body: `${leaders.length} categorias têm ${leaders[0].count} respostas cada, na base de ${mainBase} classificadas.`,
      action: "Compare as respostas originais das categorias líderes.",
    });
  else
    insights.push({
      kind: "quality",
      title: "A escuta ainda está formando sua base",
      body: `${sent} pesquisas enviadas e ${mainBase} motivos principais classificados.`,
      action: "Acompanhe respostas e revise as classificações pendentes.",
    });
  if (review || mainPending)
    insights.push({
      kind: "quality",
      title: "Há classificações para revisar",
      body: `${review} pesquisas sinalizadas e ${mainPending} respostas principais sem categoria.`,
      action: "Revise os textos para ampliar a base dos gráficos.",
    });
  if (other.length)
    insights.push({
      kind: "other",
      title: "“Outro motivo” merece uma leitura próxima",
      body: `${other.length} pesquisas citam essa categoria. ${other.filter((s) => !s.themes.length).length} não têm temas identificados pelas regras de texto.`,
      action:
        "Leia os relatos; os temas exploratórios não substituem a categoria declarada.",
      category: "Outro motivo",
    });
  return {
    organization: organizationMetrics(rows, all, dateField),
    filters: { ...filters, dateField },
    missingExitDate: scoped.filter((s) => s.sentAt && !s.exitDate).length,
    sent,
    completed,
    waiting: rows.filter((s) => s.status === "aguardando").length,
    ongoing: rows.filter((s) => s.status === "em andamento").length,
    refused: rows.filter((s) => s.status === "recusada").length,
    failed: scoped.filter(
      (s) =>
        s.sendStatus === "falha" &&
        (!from || s.createdAt.slice(0, 10) >= from) &&
        (!to || s.createdAt.slice(0, 10) <= to),
    ).length,
    participation: sent ? (completed / sent) * 100 : 0,
    main,
    additional,
    mainBase,
    additionalBase,
    months,
    comments: records
      .filter(
        (s) => s.answers[2] && s.answers[2].trim().toLowerCase() !== "pular",
      )
      .map((s) => ({
        id: s.id,
        name: s.name,
        text: s.answers[2],
        review: s.review,
      })),
    review,
    human,
    answered,
    mainPending,
    classificationCoverage: answered ? (mainBase / answered) * 100 : 0,
    mentions,
    classifiedBase,
    themes,
    textualBase,
    suggestions,
    suggestionBase,
    other: {
      count: other.length,
      themes: otherThemes,
      unmapped: other.filter((s) => !s.themes.length).length,
      records: other,
    },
    funnel: [
      { label: "Enviadas", count: sent },
      { label: "Responderam à 1ª", count: answered },
      {
        label: "Responderam à 2ª",
        count: rows.filter((s) => s.answers[1]).length,
      },
      { label: "Concluídas", count: completed },
    ],
    insights,
    previous,
    records,
    period: { from, to },
    dateBasis: "UTC",
  };
}
export type DashboardData = ReturnType<typeof metrics>;
export type DashboardSnapshot = DashboardData & {
  source?: "sample" | "project";
  updatedAt: string;
  stale: boolean;
};
