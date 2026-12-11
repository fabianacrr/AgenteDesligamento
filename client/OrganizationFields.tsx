import { useId } from "react";
import { defaultUnits } from "../server/unit-options";
import {
  defaultSectors,
  defaultRegions,
  canonicalOrganizationLabel,
} from "../server/sector-options";
import type { Organization } from "../server/organization";
import { separationTypes } from "../server/separation-options";
export function OrganizationFields({
  value,
  onChange,
  fields = ["unit", "sector", "hiredAt", "exitDate"],
  suggestions = {},
}: {
  value: Organization;
  onChange: (value: Organization) => void;
  fields?: readonly (keyof Organization)[];
  suggestions?: Partial<Record<keyof Organization, string[]>>;
}) {
  const unitOptionsId = useId();
  suggestions = {
    ...suggestions,
    sector: [
      ...new Set([
        ...defaultSectors,
        ...(suggestions.sector || []).map(canonicalOrganizationLabel),
      ]),
    ],
    unit: [
      ...new Set([
        ...defaultUnits,
        ...(suggestions.unit || []).map(canonicalOrganizationLabel),
      ]),
    ],
    region: [
      ...new Set([
        ...defaultRegions,
        ...(suggestions.region || []).map(canonicalOrganizationLabel),
      ]),
    ],
  };
  const labels: Record<keyof Organization, string> = {
    region: "Região",
    unit: "Unidade",
    sector: "Setor",
    hiredAt: "Data de admissão",
    exitDate: "Data do desligamento",
    separationType: "Tipo de desligamento",
  };
  return (
    <div className="organization-fields">
      {fields.map((key) => (
        <label key={key}>
          {labels[key]}
          {key === "separationType" ? (
            <select
              name={key}
              required
              aria-label={labels[key]}
              value={value.separationType || ""}
              onChange={(e) =>
                onChange({
                  ...value,
                  separationType: separationTypes.find(
                    (type) => type === e.target.value,
                  ),
                })
              }
            >
              <option value="" disabled>
                Selecione o tipo
              </option>
              {separationTypes.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          ) : key === "unit" ? (
            <>
              <input
                name="unit"
                aria-label={labels.unit}
                list={unitOptionsId}
                required
                maxLength={100}
                value={value.unit || ""}
                placeholder="Digite ou selecione a unidade"
                onChange={(e) => onChange({ ...value, unit: e.target.value })}
                onBlur={(e) =>
                  onChange({
                    ...value,
                    unit: canonicalOrganizationLabel(e.target.value),
                  })
                }
              />
              <datalist id={unitOptionsId}>
                {suggestions.unit
                  ?.filter((option) => option !== "Não informado")
                  .map((option) => (
                    <option key={option} value={option} />
                  ))}
              </datalist>
            </>
          ) : key === "region" || key === "sector" ? (
            <select
              id={`organization-${key}-options`}
              aria-label={labels[key]}
              name={key}
              required
              value={canonicalOrganizationLabel(value[key] || "")}
              onChange={(e) => onChange({ ...value, [key]: e.target.value })}
            >
              <option value="">
                Selecione {key === "region" ? "a região" : "o setor"}
              </option>
              {[
                ...new Set([
                  ...(suggestions[key] || []),
                  ...(value[key]
                    ? [canonicalOrganizationLabel(value[key]!)]
                    : []),
                ]),
              ]
                .filter((v) => v !== "Não informado")
                .map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
            </select>
          ) : (
            <>
              <input
                name={key}
                list={
                  suggestions[key] ? `organization-${key}-options` : undefined
                }
                type={key === "hiredAt" || key === "exitDate" ? "date" : "text"}
                maxLength={100}
                value={value[key] || ""}
                onChange={(e) => onChange({ ...value, [key]: e.target.value })}
                placeholder="Não informado"
              />
              {suggestions[key] && (
                <datalist id={`organization-${key}-options`}>
                  {suggestions[key].map((suggestion) => (
                    <option key={suggestion} value={suggestion} />
                  ))}
                </datalist>
              )}
            </>
          )}
        </label>
      ))}
    </div>
  );
}
