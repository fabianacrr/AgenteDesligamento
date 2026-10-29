import type { Organization } from "../server/organization";
export function OrganizationFields({
  value,
  onChange,
  fields = ["region", "unit", "sector", "hiredAt", "exitDate"],
  suggestions = {},
}: {
  value: Organization;
  onChange: (value: Organization) => void;
  fields?: readonly (keyof Organization)[];
  suggestions?: Partial<Record<keyof Organization, string[]>>;
}) {
  const labels: Record<keyof Organization, string> = {
    region: "Região",
    unit: "Unidade",
    sector: "Setor",
    hiredAt: "Data de admissão",
    exitDate: "Data do desligamento",
  };
  return (
    <div className="organization-fields">
      {fields.map((key) => (
        <label key={key}>
          {labels[key]}
          <input
            list={suggestions[key] ? `organization-${key}-options` : undefined}
            type={key === "hiredAt" || key === "exitDate" ? "date" : "text"}
            maxLength={key === "region" ? 80 : 100}
            required={key === "region" || key === "sector"}
            value={value[key] || ""}
            onChange={(e) => onChange({ ...value, [key]: e.target.value })}
            placeholder={
              key === "region"
                ? "Ex.: Nordeste"
                : key === "sector"
                  ? "Ex.: Operações"
                  : "Não informado"
            }
          />
          {suggestions[key] && (
            <datalist id={`organization-${key}-options`}>
              {suggestions[key].map((suggestion) => (
                <option key={suggestion} value={suggestion} />
              ))}
            </datalist>
          )}
        </label>
      ))}
    </div>
  );
}
