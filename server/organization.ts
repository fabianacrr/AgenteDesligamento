import { categories, type Survey } from "./domain.js";
export type Organization = {
  region?: string;
  unit?: string;
  sector?: string;
  hiredAt?: string;
  exitDate?: string;
};
export type DashboardFilters = {
  region?: string;
  unit?: string;
  sector?: string;
  dateField?: "sentAt" | "exitDate";
};
export const groupName = (value?: string) => value?.trim() || "Não informado";
export function matchesOrganization(s: Survey, f: DashboardFilters) {
  return (["region", "unit", "sector"] as const).every(
    (k) => !f[k] || groupName(s[k]) === f[k],
  );
}
export function tenure(s: Survey) {
  if (!s.hiredAt || !s.exitDate) return "Não informado";
  const hired = new Date(s.hiredAt),
    exit = new Date(s.exitDate);
  const months =
    (exit.getUTCFullYear() - hired.getUTCFullYear()) * 12 +
    exit.getUTCMonth() -
    hired.getUTCMonth() -
    (exit.getUTCDate() < hired.getUTCDate() ? 1 : 0);
  return months <= 3
    ? "Até 3 meses"
    : months <= 12
      ? "4 a 12 meses"
      : months <= 36
        ? "1 a 3 anos"
        : "Acima de 3 anos";
}
export function organizationMetrics(
  rows: Survey[],
  all: Survey[],
  dateField: "sentAt" | "exitDate",
) {
  const completed = rows.filter((s) => s.status === "concluída");
  const classified = completed.filter((s) => s.main);
  const groups = (key: "region" | "unit" | "sector") =>
    [...new Set(rows.map((s) => groupName(s[key])))]
      .map((label) => {
        const sent = rows.filter((s) => groupName(s[key]) === label);
        const done = sent.filter((s) => s.status === "concluída");
        const base = done.filter((s) => s.main).length;
        const reasons = categories.map((reason) => ({
          label: reason,
          count: done.filter((s) => s.main === reason).length,
        }));
        const top = [...reasons].sort((a, b) => b.count - a.count)[0];
        return {
          label,
          sent: sent.length,
          completed: done.length,
          base,
          reasons,
          top: top.count ? top : null,
          participation: sent.length ? (done.length / sent.length) * 100 : 0,
        };
      })
      .sort(
        (a, b) =>
          b.completed - a.completed || a.label.localeCompare(b.label, "pt-BR"),
      );
  const regions = groups("region"),
    sectors = groups("sector"),
    units = groups("unit");
  const months = [...new Set(rows.map((s) => s[dateField]!.slice(0, 7)))]
    .sort()
    .map((month) => {
      const done = completed.filter((s) => s[dateField]?.startsWith(month));
      const base = done.filter((s) => s.main).length;
      return {
        month,
        completed: done.length,
        base,
        reasons: categories.map((label) => ({
          label,
          count: done.filter((s) => s.main === label).length,
        })),
        regions: regions.map((r) => ({
          label: r.label,
          count: done.filter((s) => groupName(s.region) === r.label).length,
        })),
      };
    });
  const tenures = [
    "Até 3 meses",
    "4 a 12 meses",
    "1 a 3 anos",
    "Acima de 3 anos",
    "Não informado",
  ]
    .map((label) => {
      const done = classified.filter((s) => tenure(s) === label);
      return {
        label,
        base: done.length,
        reasons: categories.map((reason) => ({
          label: reason,
          count: done.filter((s) => s.main === reason).length,
        })),
      };
    })
    .filter((r) => r.base);
  return {
    regions,
    sectors,
    units,
    months,
    tenures,
    completedBase: completed.length,
    mainBase: classified.length,
    main: categories
      .map((label) => ({
        label,
        count: classified.filter((s) => s.main === label).length,
      }))
      .sort((a, b) => b.count - a.count),
    missingContext: completed.filter((s) => !s.region || !s.sector).length,
    options: Object.fromEntries(
      (["region", "unit", "sector"] as const).map((k) => [
        k,
        [
          ...new Set(all.filter((s) => s.sentAt).map((s) => groupName(s[k]))),
        ].sort((a, b) => a.localeCompare(b, "pt-BR")),
      ]),
    ) as Record<"region" | "unit" | "sector", string[]>,
  };
}
