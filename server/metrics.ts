import { payrollSeparationAnalysis } from "./payroll-metrics.js";
import {
  matchesOrganization,
  groupName,
  sectorName,
  tenure,
  organizationMetrics,
  type DashboardFilters,
  type Organization,
} from "./organization.js";
import { type Survey } from "./domain.js";
import { reportingCategories } from "./reason-options.js";
import { separationGroups, separationGroup } from "./separation-options.js";
import {
  previousPeriod,
  textualThemes,
  themeRules,
  reportingMonths,
} from "./analytics.js";
export function metrics(
  all: Survey[],
  from = "",
  to = "",
  filters: DashboardFilters = {},
  payrollRecords?: Organization[],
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
  const doneRows = rows.filter((s) => s.status === "concluída");
  const separationTypes = separationGroups.map((label) => {
    const group = rows.filter(
      (s) => separationGroup(s.separationType) === label,
    );
    const completed = group.filter((s) => s.status === "concluída").length;
    return {
      label,
      count: group.length,
      completed,
      share: sent ? (group.length / sent) * 100 : 0,
      participation: group.length ? (completed / group.length) * 100 : 0,
    };
  });
  const reportCategories = reportingCategories(all);
  const answered = rows.filter((s) => !!s.answers[0]).length;
  const rank = (key: "main" | "additional") =>
    reportCategories
      .map((label) => ({
        label,
        count: doneRows.filter((s) => s[key] === label).length,
      }))
      .sort((a, b) => b.count - a.count);
  const main = rank("main"),
    additional = rank("additional");
  const keys = reportingMonths(rows, dateField);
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
    otherDetails: s.otherDetails,
    review: s.review,
    region: s.region,
    unit: s.unit,
    sector: s.sector,
    separationType: s.separationType,
    tenure: tenure(s),
    hiredAt: s.hiredAt,
    exitDate: s.exitDate,
    themes: textualThemes([
      ...s.answers,
      ...Object.values(s.otherDetails || {}),
    ]),
    suggestionThemes: textualThemes([s.answers[2] || ""]),
  }));
  const completedRecords = records.filter((s) => s.status === "concluída");
  const textualBase = completedRecords.filter((s) =>
    [...s.answers, ...Object.values(s.otherDetails || {})].some(
      (a) =>
        a.trim() &&
        !/^[1-8]$/.test(a.trim()) &&
        !/^(não|nao|pular)$/i.test(a.trim()),
    ),
  ).length;
  const themes = themeRules
    .map((t) => ({
      label: t.label,
      count: completedRecords.filter((r) => r.themes.includes(t.label)).length,
    }))
    .filter((t) => t.count > 0)
    .sort((a, b) => b.count - a.count);
  const suggestionBase = completedRecords.filter(
    (s) =>
      s.answers[2]?.trim() && !/^(nao|não|pular)$/i.test(s.answers[2].trim()),
  ).length;
  const suggestions = themeRules
    .map((t) => ({
      label: t.label,
      count: completedRecords.filter((r) =>
        r.suggestionThemes.includes(t.label),
      ).length,
    }))
    .filter((t) => t.count > 0)
    .sort(
      (a, b) => b.count - a.count || a.label.localeCompare(b.label, "pt-BR"),
    );
  const mentions = reportCategories
    .map((label) => ({
      label,
      count: doneRows.filter((s) => s.main === label || s.additional === label)
        .length,
      main: main.find((r) => r.label === label)!.count,
      additional: additional.find((r) => r.label === label)!.count,
    }))
    .sort((a, b) => b.count - a.count);
  const classifiedBase = doneRows.filter((s) => s.main || s.additional).length;
  const mainBase = doneRows.filter((s) => s.main).length,
    additionalBase = doneRows.filter((s) => s.additional).length;
  const other = completedRecords.filter(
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
        main: reportCategories.map((label) => ({
          label,
          count: previousRows.filter(
            (s) => s.status === "concluída" && s.main === label,
          ).length,
        })),
        mainBase: previousRows.filter((s) => s.status === "concluída" && s.main)
          .length,
      }
    : null;
  const review = rows.filter((s) => s.review).length;
  const classificationBase = doneRows.filter((s) => !!s.answers[0]).length;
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
      action: "Acompanhe as respostas e consulte os relatos sem classificação.",
    });
  if (review || mainPending)
    insights.push({
      kind: "quality",
      title: "Há classificações automáticas sinalizadas",
      body: `${review} pesquisas sinalizadas e ${mainPending} respostas principais sem categoria.`,
      action:
        "Consulte as respostas originais. A edição dos motivos pelo RH está bloqueada.",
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
  const organization = organizationMetrics(rows, all, dateField, filters);
  if (payrollRecords) {
    for (const key of ["unit", "sector"] as const)
      organization.options[key] = [
        ...new Set([
          ...organization.options[key],
          ...payrollRecords.map((person) =>
            key === "sector"
              ? sectorName(person.sector)
              : groupName(person.unit),
          ),
        ]),
      ].sort((a, b) => a.localeCompare(b, "pt-BR"));
  }
  const separationBySector = organization.sectors
    .map((sector) => {
      const members = rows.filter((s) => sectorName(s.sector) === sector.label);
      return {
        label: sector.label,
        count: members.length,
        share: sent ? (members.length / sent) * 100 : 0,
        types: separationGroups.map((label) => {
          const count = members.filter(
            (s) => separationGroup(s.separationType) === label,
          ).length;
          return {
            label,
            count,
            share: members.length ? (count / members.length) * 100 : 0,
          };
        }),
      };
    })
    .sort(
      (a, b) => b.count - a.count || a.label.localeCompare(b.label, "pt-BR"),
    );
  const separationBase = separationTypes
    .filter((type) => type.label !== "Não informado")
    .reduce((total, type) => total + type.count, 0);
  const separationAnalysis = {
    source: "surveys" as "surveys" | "payroll",
    base: separationBase,
    pending: sent - separationBase,
    sectorBase: separationBase,
    sectorPending: 0,
    types: separationTypes
      .filter((type) => type.label !== "Não informado")
      .map((type) => ({
        ...type,
        share: separationBase ? (type.count / separationBase) * 100 : 0,
      })),
    sectors: separationBySector
      .map((sector) => {
        const types = sector.types.filter(
          (type) => type.label !== "Não informado",
        );
        const count = types.reduce((total, type) => total + type.count, 0);
        return {
          label: sector.label,
          count,
          share: separationBase ? (count / separationBase) * 100 : 0,
          types: types.map((type) => ({
            ...type,
            share: count ? (type.count / count) * 100 : 0,
          })),
        };
      })
      .sort(
        (a, b) => b.count - a.count || a.label.localeCompare(b.label, "pt-BR"),
      ),
  };
  return {
    separationAnalysis:
      payrollRecords === undefined
        ? separationAnalysis
        : payrollSeparationAnalysis(payrollRecords, from, to, filters),
    separationTypes,
    separationBySector,
    organization,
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
    comments: completedRecords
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
    answered,
    mainPending,
    classificationBase,
    classificationCoverage: classificationBase
      ? (mainBase / classificationBase) * 100
      : 0,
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
  executiveSummary?: import("./dashboard-summary.js").ExecutiveSummary;
  source?: "sample" | "project";
  updatedAt: string;
  stale: boolean;
};
