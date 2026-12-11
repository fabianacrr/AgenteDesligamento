import { defaultUnits } from "./unit-options.js";
// Shared catalog for entry forms and analytics. Defines labels, never survey records.
export const defaultSectors = [
  "Comercial",
  "Operações",
  "Logística",
  "Administrativo",
  "TI",
  "Gente e Cultura",
  "Infraestrutura",
  "Contabilidade",
  "Financeiro",
  "Controladoria",
  "Compras",
  "Marketing",
  "Jurídico",
  "Vendas",
  "Supply",
  "Segurança do Trabalho",
] as const;

export const defaultRegions = [
  "Norte",
  "Nordeste",
  "Centro-Oeste",
  "Sudeste",
  "Sul",
] as const;
const key = (value: string) =>
  value
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[-\s]+/g, " ");
export function canonicalOrganizationLabel(value: string) {
  return (
    [...defaultSectors, ...defaultRegions, ...defaultUnits].find(
      (label) => key(label) === key(value),
    ) || value.trim()
  );
}

// Payroll may append an establishment to the department. Keep source records
// untouched; use this label only to group departments and apply sector filters.
const sectorLabels = [
  ...defaultSectors,
  "Sistema",
  "Crédito",
  "Cobrança",
  "RH",
  "DP",
  "DHO",
  "Supply Chain",
  "Torre de controle",
  "Transporte",
  "Segurança",
  "Estoque",
  "Faturamento",
  "Garantias",
  "Implantação",
  "Projeto Trainee",
  "B2B",
];
const unitStart =
  /^(?:dist(?:ribuidora)?|imp(?:ortadora)?|nt|nc|nac(?:ional)?|mgm|mgt|marajoara|amazonas|tires|pneu\s*1|norte\s+tires|saint\s+louis|magnum\s+auto\s+center|montes\s+claros|transportadora|matriz)\b/i;
export function canonicalSectorLabel(value: string) {
  const text = value.trim().replace(/\s+/g, " ");
  if (!text) return "";
  const parts = text.split(/\s+[-–—]\s+/);
  let department = text;
  if (parts.length > 1 && unitStart.test(parts.slice(1).join(" - ")))
    department = parts[0];
  else {
    // Some source labels omit the separator, e.g. "Vendas MT TANGARA".
    const prefix = [...sectorLabels]
      .sort((a, b) => b.length - a.length)
      .find(
        (label) =>
          key(text).startsWith(key(label) + " ") &&
          (unitStart.test(key(text).slice(key(label).length + 1)) ||
            /^(?:mt|pe|sc)\b/i.test(key(text).slice(key(label).length + 1))),
      );
    if (prefix) department = prefix;
  }
  // Preserve populated source names when a department cannot be inferred.
  if (key(department) === "infra estrutura") return "Infraestrutura";
  if (key(department) === "operacao") return "Operações";
  return (
    sectorLabels.find((label) => key(label) === key(department)) || department
  );
}
