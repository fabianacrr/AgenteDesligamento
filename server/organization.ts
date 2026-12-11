import { reportingMonths } from "./analytics.js";
import { defaultUnits } from "./unit-options.js";
import {
  defaultSectors,
  canonicalOrganizationLabel,
  canonicalSectorLabel,
} from "./sector-options.js";
import { type Survey } from "./domain.js";
import { reportingCategories } from "./reason-options.js";
import type { SeparationType } from "./separation-options.js";
import { separationGroup } from "./separation-options.js";
export type Organization = {
  region?: string;
  unit?: string;
  sector?: string;
  hiredAt?: string;
  exitDate?: string;
  separationType?: SeparationType;
};
export type DashboardFilters = {
  separationType?: SeparationType | "Não informado";
  region?: string;
  unit?: string;
  sector?: string;
  dateField?: "sentAt" | "exitDate";
};
export const groupName = (value?: string) =>
  canonicalOrganizationLabel(value || "") || "Não informado";
export const sectorName = (value?: string) =>
  canonicalSectorLabel(value || "") || "Não informado";
export function matchesOrganization(s: Organization, f: DashboardFilters) {
  return (
    (!f.separationType ||
      separationGroup(s.separationType) === f.separationType) &&
    (["region", "unit", "sector"] as const).every(
      (k) =>
        !f[k] ||
        (k === "sector"
          ? sectorName(s[k]) === sectorName(f[k])
          : groupName(s[k]) === f[k]),
    )
  );
}
export function tenure(s: Survey) {
  if (!s.hiredAt || !s.exitDate) return "Não informado";
  if (
    s.hiredAt > s.exitDate ||
    !Number.isFinite(Date.parse(s.hiredAt)) ||
    !Number.isFinite(Date.parse(s.exitDate))
  )
    return "Não informado";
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
  filters: DashboardFilters = {},
) {
  const completed = rows.filter((s) => s.status === "concluída");
  const reportCategories = reportingCategories(all);
  const classified = completed.filter((s) => s.main);
  const sectorCatalog = [
    ...new Set<string>([
      ...defaultSectors,
      ...all
        .map((s) => (s.sector ? canonicalSectorLabel(s.sector) : ""))
        .filter((value): value is string => !!value)
        .sort((a, b) => a.localeCompare(b, "pt-BR")),
    ]),
  ];
  const groups = (key: "region" | "unit" | "sector") =>
    [
      ...new Set(
        key === "sector"
          ? filters.sector
            ? [sectorName(filters.sector)]
            : [...sectorCatalog, ...rows.map((s) => sectorName(s.sector))]
          : rows.map((s) => groupName(s[key])),
      ),
    ]
      .map((label) => {
        const sent = rows.filter(
          (s) =>
            (key === "sector" ? sectorName(s[key]) : groupName(s[key])) ===
            label,
        );
        const done = sent.filter((s) => s.status === "concluída");
        const base = done.filter((s) => s.main).length;
        const reasons = reportCategories.map((reason) => ({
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
      .sort((a, b) =>
        key === "sector"
          ? 0
          : b.completed - a.completed ||
            a.label.localeCompare(b.label, "pt-BR"),
      );
  const regions = groups("region"),
    sectors = groups("sector"),
    units = groups("unit");
  const months = reportingMonths(rows, dateField).map((month) => {
    const done = completed.filter((s) => s[dateField]?.startsWith(month));
    const base = done.filter((s) => s.main).length;
    return {
      month,
      completed: done.length,
      base,
      reasons: reportCategories.map((label) => ({
        label,
        count: done.filter((s) => s.main === label).length,
      })),
      units: units.map((u) => ({
        label: u.label,
        count: done.filter((s) => groupName(s.unit) === u.label).length,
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
        reasons: reportCategories.map((reason) => ({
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
    main: reportCategories
      .map((label) => ({
        label,
        count: classified.filter((s) => s.main === label).length,
      }))
      .sort((a, b) => b.count - a.count),
    additionalBase: completed.filter((s) => s.additional).length,
    additional: reportCategories.map((label) => ({
      label,
      count: completed.filter((s) => s.additional === label).length,
    })),
    missingContext: completed.filter((s) => !s.unit || !s.sector).length,
    options: Object.fromEntries(
      (["region", "unit", "sector"] as const).map((k) => [
        k,
        [
          ...new Set([
            ...(k === "sector"
              ? sectorCatalog
              : k === "unit"
                ? defaultUnits
                : []),
            ...all
              .filter((s) => s.sentAt)
              .map((s) =>
                k === "sector" ? sectorName(s[k]) : groupName(s[k]),
              ),
          ]),
        ].sort((a, b) => a.localeCompare(b, "pt-BR")),
      ]),
    ) as Record<"region" | "unit" | "sector", string[]>,
  };
}
