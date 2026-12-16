import { useState } from "react";
import {
  UserRoundMinus,
  Building2,
  UsersRound,
  Database,
  Laptop,
  ChartNoAxesColumnIncreasing,
  SlidersHorizontal,
} from "lucide-react";
import type { DashboardSnapshot } from "../../server/metrics";
const colors = ["#c40017", "#343d49"];
const percent = (value: number) =>
  value.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "%";
type Type = DashboardSnapshot["separationTypes"][number]["label"];
export function SeparationTypes({
  d,
  onSelect,
  onSelectSector,
}: {
  d: DashboardSnapshot;
  onSelect: (type: Type) => void;
  onSelectSector: (sector: string, type?: Type) => void;
}) {
  const [showEmpty, setShowEmpty] = useState(false);
  const analysis = d.separationAnalysis;
  const sectors = analysis.sectors.filter(
    (sector) => showEmpty || sector.count > 0,
  );
  const circumference = Math.PI * 120;
  let offset = 0;
  return (
    <section className="ref-panel ref-separation-types pa-separation-panel">
      <header className="pa-separation-title">
        <span>
          <UserRoundMinus size={30} />
        </span>
        <div>
          <h2>Tipos de desligamento</h2>
          {analysis.source === "payroll" && (
            <p>
              Base da folha · período pela data do desligamento · comparação dos
              dois tipos
            </p>
          )}
        </div>
      </header>
      <div className="pa-separation-overview">
        <div className="pa-separation-distribution">
          <svg
            viewBox="0 0 180 180"
            className="pa-separation-donut"
            role="img"
            aria-label="Tipos de desligamento"
          >
            <circle
              cx="90"
              cy="90"
              r="60"
              fill="none"
              stroke="#ececf2"
              strokeWidth="27"
            />
            {analysis.types.map((type, index) => {
              const start = offset;
              offset += type.share / 100;
              return (
                <circle
                  key={type.label}
                  cx="90"
                  cy="90"
                  r="60"
                  fill="none"
                  stroke={colors[index]}
                  strokeWidth="27"
                  strokeDasharray={`${(type.share / 100) * circumference} ${circumference}`}
                  strokeDashoffset={-start * circumference}
                  transform="rotate(-90 90 90)"
                >
                  <title>
                    {type.label}: {type.count} ({percent(type.share)})
                  </title>
                </circle>
              );
            })}
            <text
              x="90"
              y="89"
              textAnchor="middle"
              className="pa-separation-total"
            >
              {analysis.base}
            </text>
            <text
              x="90"
              y="108"
              textAnchor="middle"
              className="pa-separation-caption"
            >
              Registros
            </text>
          </svg>
          <div className="pa-separation-legend">
            {analysis.types.map((type, index) => (
              <button
                key={type.label}
                aria-label={`Ver distribuição: ${type.label}`}
                onClick={() => onSelect(type.label)}
              >
                <i style={{ background: colors[index] }} />
                <span>{type.label}</span>
                <strong>
                  {type.count} ({percent(type.share)})
                </strong>
              </button>
            ))}
          </div>
        </div>
        <div className="ref-separation-grid">
          {analysis.types.map((type, index) => {
            const Icon = index === 0 ? UserRoundMinus : Building2;
            return (
              <button
                key={type.label}
                onClick={() => onSelect(type.label)}
                aria-label={`Filtrar por tipo: ${type.label}`}
                aria-pressed={d.filters.separationType === type.label}
              >
                <Icon size={30} />
                <span>{type.label}</span>
                <div className="ref-separation-value">
                  <strong>{type.count}</strong>
                  <b>{percent(type.share)}</b>
                </div>
                <div className="ref-separation-track">
                  <i
                    style={{
                      width: `${type.share}%`,
                      background: colors[index],
                    }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </div>
      <section className="pa-separation-sector-panel">
        <div className="ref-separation-sector-heading">
          <span className="pa-separation-sector-icon">
            <ChartNoAxesColumnIncreasing size={26} />
          </span>
          <div>
            <h3>Tipos de desligamento por setor</h3>
            <p>
              {analysis.source === "payroll"
                ? `Setores validados pelo analista · ${analysis.sectorBase} de ${analysis.base} desligamentos com setor validado · ${analysis.sectorPending} aguardam validação.`
                : "Quantidade e percentual dentro de cada setor · registros com tipo preenchido."}
            </p>
          </div>
          <label className="pa-separation-filter">
            <SlidersHorizontal size={16} />
            <select
              aria-label="Filtrar setor nos tipos de desligamento"
              value={d.filters.sector || ""}
              onChange={(e) => onSelectSector(e.target.value)}
            >
              <option value="">Filtrar setor · Todos</option>
              {d.organization.options.sector
                .filter((sector) => sector !== "Não informado")
                .map((sector) => (
                  <option key={sector}>{sector}</option>
                ))}
            </select>
          </label>
        </div>
        <div className="ref-table-scroll ref-separation-sectors">
          <table>
            <thead>
              <tr>
                <th scope="col">Setor</th>
                <th scope="col">Total de registros</th>
                {analysis.types.map((type, index) => (
                  <th key={type.label} scope="col">
                    <i style={{ background: colors[index] }} />
                    {type.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sectors.map((sector) => {
                const Icon = /gente|cultura/i.test(sector.label)
                  ? UsersRound
                  : /financeiro|contab/i.test(sector.label)
                    ? Database
                    : sector.label === "TI"
                      ? Laptop
                      : Building2;
                return (
                  <tr key={sector.label}>
                    <th scope="row">
                      <button
                        disabled={!sector.count}
                        onClick={() => onSelectSector(sector.label)}
                        aria-label={`Filtrar setor: ${sector.label}`}
                      >
                        <Icon size={20} />
                        {sector.label === "Não informado"
                          ? "Setor não preenchido"
                          : sector.label}
                      </button>
                    </th>
                    <td className="pa-separation-sector-total">
                      {sector.count} ({percent(sector.share)})
                    </td>
                    {sector.types.map((type, index) => (
                      <td key={type.label}>
                        <button
                          disabled={!type.count}
                          onClick={() =>
                            onSelectSector(sector.label, type.label)
                          }
                          aria-label={`Filtrar ${sector.label}: ${type.label}`}
                          title={`${type.count} de ${sector.count} registros do setor · ${percent(type.share)}`}
                        >
                          <span>
                            {type.count} ({percent(type.share)})
                          </span>
                          <span className="ref-separation-track">
                            <i
                              style={{
                                width: `${type.share}%`,
                                background: colors[index],
                              }}
                            />
                          </span>
                        </button>
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!sectors.length && (
          <p className="pa-separation-empty">
            {analysis.source === "payroll"
              ? "Ainda não há setores validados neste recorte. Revise o setor na validação dos convites e salve, mesmo sem enviar a pesquisa."
              : "Ainda não há registros com tipo de desligamento preenchido neste recorte."}
          </p>
        )}
        <footer className="pa-separation-footer">
          <button
            onClick={() => setShowEmpty(!showEmpty)}
            aria-pressed={showEmpty}
          >
            {showEmpty
              ? "Ocultar setores sem registros"
              : "Mostrar setores sem registros"}
          </button>
          <span>
            {analysis.source === "payroll"
              ? "Clique no setor ou tipo para filtrar as pesquisas. A comparação mantém os dois tipos."
              : "Clique no setor ou tipo para filtrar."}
          </span>
        </footer>
      </section>
      {!!analysis.pending && (
        <p className="pa-separation-pending">
          {analysis.pending}{" "}
          {analysis.pending === 1
            ? "registro antigo aguarda"
            : "registros antigos aguardam"}{" "}
          preenchimento do tipo e{" "}
          {analysis.pending === 1 ? "não entra" : "não entram"} nesta análise.
        </p>
      )}
    </section>
  );
}
