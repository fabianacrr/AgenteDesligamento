import {
  sectorName,
  matchesOrganization,
  type Organization,
  type DashboardFilters,
} from "./organization.js";
import { separationTypes, separationGroup } from "./separation-options.js";

// Payroll records are already deduplicated by employment, establishment and exit date.
// Invitations and replies never add records to this population.
export function payrollSeparationAnalysis(
  all: (Organization & { sectorValidated?: boolean })[],
  from = "",
  to = "",
  filters: DashboardFilters = {},
) {
  // This panel compares both types. The type filter still scopes the survey
  // metrics, but must not turn this comparison into a 100% single-type chart.
  const comparisonFilters = { ...filters, separationType: undefined };
  const rows = all.filter(
    (person) =>
      matchesOrganization(person, comparisonFilters) &&
      ((!from && !to) ||
        (!!person.exitDate &&
          (!from || person.exitDate >= from) &&
          (!to || person.exitDate <= to))),
  );
  const classified = rows.filter(
    (person) => separationGroup(person.separationType) !== "Não informado",
  );
  const base = classified.length;
  const typesFor = (people: Organization[]) =>
    separationTypes.map((label) => {
      const count = people.filter(
        (person) => person.separationType === label,
      ).length;
      return {
        label,
        count,
        share: people.length ? (count / people.length) * 100 : 0,
      };
    });
  const validated = classified.filter(
    (person) => person.sectorValidated === true && !!person.sector,
  );
  const sectorBase = validated.length;
  const sectorPending = classified.length - sectorBase;
  const sectors = [
    ...new Set(validated.map((person) => sectorName(person.sector))),
  ]
    .map((label) => {
      const people = validated.filter(
        (person) => sectorName(person.sector) === label,
      );
      return {
        label,
        count: people.length,
        share: sectorBase ? (people.length / sectorBase) * 100 : 0,
        types: typesFor(people),
      };
    })
    .sort(
      (a, b) => b.count - a.count || a.label.localeCompare(b.label, "pt-BR"),
    );
  return {
    source: "payroll" as const,
    base,
    pending: rows.length - base,
    types: typesFor(classified).map((type) => ({
      ...type,
      completed: 0,
      participation: 0,
    })),
    sectorBase,
    sectorPending,
    sectors,
  };
}
