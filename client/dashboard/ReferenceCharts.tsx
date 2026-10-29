import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  LabelList,
} from "recharts";
import {
  MapPin,
  ChartNoAxesColumnIncreasing,
  CalendarDays,
  Search,
} from "lucide-react";
import { useState } from "react";
import type { DashboardSnapshot } from "../../server/metrics";
export const colors = [
  "#e30613",
  "#1e61b1",
  "#0795a3",
  "#b37b19",
  "#64748b",
  "#8754a1",
  "#a1aab8",
];
export const percent = (n: number) =>
  n.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "%";
const labels = [
  "Salário e benefícios",
  "Liderança",
  "Crescimento profissional",
  "Jornada de trabalho",
  "Ambiente de trabalho",
  "Motivos pessoais",
  "Outro motivo",
];
const cats = [
  "Salário e benefícios",
  "Liderança",
  "Crescimento profissional",
  "Jornada ou carga de trabalho",
  "Ambiente de trabalho",
  "Motivos pessoais",
  "Outro motivo",
];
const monthLabel = (s: string) => {
  const value = new Date(s + "-01T12:00:00Z")
    .toLocaleDateString("pt-BR", { month: "short" })
    .replace(".", "");
  return value.charAt(0).toUpperCase() + value.slice(1) + "/" + s.slice(0, 4);
};
type Data = DashboardSnapshot["organization"];
type Explore = (
  category?: string,
  region?: string,
  sector?: string,
  tenure?: string,
  completedOnly?: boolean,
) => void;
function Empty({
  children = "Sem respostas para este recorte.",
}: {
  children?: React.ReactNode;
}) {
  return <div className="ref-empty">{children}</div>;
}
function Panel({
  title,
  note,
  children,
  className = "",
}: {
  title: string;
  note?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={"ref-panel " + className}>
      <h2>{title}</h2>
      {note && <p>{note}</p>}
      {children}
    </section>
  );
}
export function Rank({
  rows,
  base,
  onClick,
}: {
  rows: { label: string; count: number }[];
  base: number;
  onClick: (label: string) => void;
}) {
  const nonzero = rows.filter((r) => r.count);
  const max = Math.max(1, ...nonzero.map((r) => r.count));
  const raw = max / 7,
    power = 10 ** Math.floor(Math.log10(raw)),
    ratio = raw / power;
  const step = Math.max(
    1,
    power * (ratio <= 1 ? 1 : ratio <= 2 ? 2 : ratio <= 5 ? 5 : 10),
  );
  const ceiling = Math.ceil(max / step) * step;
  return nonzero.length ? (
    <div className="ref-rank">
      <div className="ref-rank-rows">
        {nonzero.map((r, i) => (
          <button
            key={r.label}
            onClick={() => onClick(r.label)}
            title={`Ver respostas: ${r.label}`}
          >
            <span className="ref-rank-label">
              {r.label === "Jornada ou carga de trabalho"
                ? "Jornada de trabalho"
                : r.label}
            </span>
            <span
              className="ref-rank-track"
              style={{
                backgroundSize: `${100 / (ceiling / step)}% 100%`,
                backgroundImage:
                  "linear-gradient(to right, #e8eef6 1px, transparent 1px)",
              }}
            >
              <i
                style={{
                  width: `${(r.count / ceiling) * 100}%`,
                  background: colors[i % colors.length],
                }}
              />
              <b style={{ left: `${(r.count / ceiling) * 100}%` }}>
                {r.count} · {percent(base ? (r.count / base) * 100 : 0)}
              </b>
            </span>
          </button>
        ))}
      </div>
      <div className="ref-rank-axis">
        {Array.from({ length: ceiling / step + 1 }, (_, i) => (
          <span key={i}>{i * step}</span>
        ))}
      </div>
    </div>
  ) : (
    <Empty />
  );
}
function Heatmap({
  groups,
  explore,
  by = "sector",
}: {
  groups: Data["sectors"];
  explore: Explore;
  by?: "sector" | "region";
}) {
  const populated = cats.filter((c) =>
    groups.some((g) => g.reasons.some((r) => r.label === c && r.count)),
  );
  const max = Math.max(
    1,
    ...groups.flatMap((g) =>
      g.reasons.map((r) => (g.base ? (r.count / g.base) * 100 : 0)),
    ),
  );
  return groups.length && populated.length ? (
    <>
      <div className="ref-heat-scroll">
        <table className="ref-heatmap">
          <thead>
            <tr>
              <th>{by === "sector" ? "Setor" : "Região"}</th>
              {populated.map((c) => (
                <th key={c}>
                  {c === "Crescimento profissional"
                    ? "Carreira"
                    : labels[cats.indexOf(c)]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <tr key={g.label}>
                <th>
                  {g.label}
                  <small> · n = {g.base}</small>
                </th>
                {populated.map((c) => {
                  const count =
                    g.reasons.find((r) => r.label === c)?.count || 0;
                  const p = g.base ? (count / g.base) * 100 : 0;
                  return (
                    <td key={c}>
                      <button
                        style={{
                          background: `color-mix(in srgb, #0060bf ${8 + (p / max) * 92}%, #eff6ff)`,
                          color: p / max > 0.6 ? "white" : "#142c4f",
                        }}
                        onClick={() =>
                          explore(
                            c,
                            by === "region" ? g.label : undefined,
                            by === "sector" ? g.label : undefined,
                          )
                        }
                        aria-label={`${g.label}, ${c}: ${count} de ${g.base}, ${percent(p)}`}
                      >
                        {percent(p)}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="ref-heat-legend">
        <span>0%</span>
        <i />
        <span>{percent(max)}</span>
      </div>
      <p className="ref-footnote">
        Percentual das respostas concluídas e classificadas de cada{" "}
        {by === "sector" ? "setor" : "região"}.
      </p>
    </>
  ) : (
    <Empty />
  );
}
export function ReferenceOverview({
  d,
  explore,
}: {
  d: DashboardSnapshot;
  explore: Explore;
}) {
  const o = d.organization;
  const reasons = cats.map((c, i) => ({ label: c, color: colors[i] }));
  const lineData = o.months.map((m) => ({
    month: monthLabel(m.month),
    ...Object.fromEntries(
      reasons.map((c, i) => [
        `v${i}`,
        m.base
          ? ((m.reasons.find((r) => r.label === c.label)?.count || 0) /
              m.base) *
            100
          : 0,
      ]),
    ),
  }));
  const maxTrend = Math.max(
    20,
    ...o.months.flatMap((m) =>
      reasons
        .slice(0, 3)
        .map((c) =>
          m.base
            ? ((m.reasons.find((r) => r.label === c.label)?.count || 0) /
                m.base) *
              100
            : 0,
        ),
    ),
  );
  const trendCeiling = Math.ceil(maxTrend / 20) * 20;
  const leading = o.main.find((r) => r.count),
    region = o.regions[0],
    peak = [...o.months].sort((a, b) => b.completed - a.completed)[0];
  return (
    <>
      <div className="ref-chart-grid">
        <Panel
          title="Motivos principais de saída"
          note={`${o.mainBase} respostas concluídas e classificadas`}
          className="ref-main-reasons"
        >
          <Rank rows={o.main} base={o.mainBase} onClick={(c) => explore(c)} />
        </Panel>
        <Panel
          title="Evolução dos motivos"
          note="Percentual das respostas classificadas de cada mês"
          className="ref-reason-trend"
        >
          {o.months.length ? (
            <div className="ref-line-chart">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={lineData}
                  margin={{ top: 24, right: 30, left: -12, bottom: 0 }}
                >
                  <CartesianGrid stroke="#e5ebf3" />
                  <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                  <YAxis
                    domain={[0, trendCeiling]}
                    ticks={Array.from(
                      { length: trendCeiling / 20 + 1 },
                      (_, i) => i * 20,
                    )}
                    tickFormatter={(v) => v + "%"}
                    tick={{ fontSize: 10 }}
                  />
                  <Tooltip
                    formatter={(v) => (Number(v) ? percent(Number(v)) : "")}
                  />
                  <Legend
                    itemSorter={() => 0}
                    wrapperStyle={{ fontSize: 11 }}
                  />
                  {reasons.slice(0, 3).map((c, i) => (
                    <Line
                      key={c.label}
                      dataKey={"v" + i}
                      name={c.label}
                      stroke={c.color}
                      strokeWidth={2.3}
                      dot={{ r: 4, fill: c.color, strokeWidth: 0 }}
                      isAnimationActive={false}
                    >
                      <LabelList
                        dataKey={"v" + i}
                        content={({ x, y, value, index }) => {
                          const m = o.months[Number(index)];
                          const blue =
                            m?.reasons.find((r) => r.label === reasons[1].label)
                              ?.count || 0;
                          const green =
                            m?.reasons.find((r) => r.label === reasons[2].label)
                              ?.count || 0;
                          const above =
                            i === 0 || (i === 1 ? blue >= green : green > blue);
                          return Number(value) ? (
                            <text
                              x={Number(x)}
                              y={Number(y) + (above ? -11 : 18)}
                              fill={c.color}
                              textAnchor="middle"
                              fontSize={11}
                            >
                              {percent(Number(value))}
                            </text>
                          ) : (
                            <g />
                          );
                        }}
                      />
                    </Line>
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <Empty />
          )}
          <p className="ref-footnote">
            Base mensal: {o.months.map((m) => m.base).join(" · ") || "0"}
          </p>
        </Panel>
        <Panel
          title="Motivos por tempo de empresa"
          note="Base: pesquisas concluídas com motivo classificado"
        >
          <div className="ref-tenures">
            {o.tenures.length ? (
              o.tenures.map((t) => (
                <div className="ref-tenure" key={t.label}>
                  <span>
                    {t.label}
                    <small>n = {t.base}</small>
                  </span>
                  <div>
                    {t.reasons.map(
                      (r, i) =>
                        r.count > 0 && (
                          <button
                            key={r.label}
                            style={{
                              width: `${(r.count / t.base) * 100}%`,
                              background: colors[i],
                            }}
                            title={`${r.label}: ${r.count} de ${t.base}`}
                            onClick={() =>
                              explore(r.label, undefined, undefined, t.label)
                            }
                          >
                            {Math.round((r.count / t.base) * 100)}%
                          </button>
                        ),
                    )}
                  </div>
                </div>
              ))
            ) : (
              <Empty />
            )}
          </div>
          <div className="ref-legend">
            {reasons
              .filter((c) =>
                o.tenures.some((t) =>
                  t.reasons.some((r) => r.label === c.label && r.count),
                ),
              )
              .map((c) => (
                <span key={c.label}>
                  <i style={{ background: c.color }} />
                  {labels[cats.indexOf(c.label)]}
                </span>
              ))}
          </div>
        </Panel>
        <Panel
          title="Participação por região"
          note="Convites enviados e pesquisas concluídas"
        >
          <div className="ref-legend ref-legend-top">
            <span>
              <i style={{ background: colors[1] }} />
              Convites enviados
            </span>
            <span>
              <i style={{ background: colors[2] }} />
              Pesquisas concluídas
            </span>
          </div>
          <div className="ref-participation">
            {o.regions.length ? (
              o.regions.map((r) => (
                <button
                  key={r.label}
                  onClick={() =>
                    explore("", r.label, undefined, undefined, false)
                  }
                >
                  <span>{r.label}</span>
                  <div>
                    <i
                      style={{
                        width: `${(r.sent / Math.max(1, ...o.regions.map((g) => g.sent))) * 100}%`,
                        background: colors[1],
                      }}
                    >
                      <b>{r.sent}</b>
                    </i>
                    <i
                      style={{
                        width: `${(r.completed / Math.max(1, ...o.regions.map((g) => g.sent))) * 100}%`,
                        background: colors[2],
                      }}
                    >
                      <b>{r.completed}</b>
                    </i>
                  </div>
                  <strong>{percent(r.participation)}</strong>
                </button>
              ))
            ) : (
              <Empty />
            )}
          </div>
        </Panel>
      </div>
      <section className="ref-summary">
        <h2>Resumo do período</h2>
        <div>
          <ChartNoAxesColumnIncreasing />
          <span>
            {leading?.label || "Sem motivo classificado"}
            <small>
              {leading
                ? `${leading.count} de ${o.mainBase} respostas · ${percent((leading.count / o.mainBase) * 100)}`
                : "Aguardando respostas"}
            </small>
          </span>
        </div>
        <div>
          <MapPin />
          <span>
            {region?.label || "Sem região"}
            <small>
              {region
                ? `${region.completed} de ${o.completedBase} concluídas`
                : "Cadastre os dados organizacionais"}
            </small>
          </span>
        </div>
        <div>
          <CalendarDays />
          <span>
            {peak ? monthLabel(peak.month) : "Sem período"}
            <small>
              {peak
                ? `${peak.completed} respostas · maior volume mensal`
                : "Aguardando envios"}
            </small>
          </span>
        </div>
      </section>
    </>
  );
}
export function ReferenceRegions({
  d,
  explore,
}: {
  d: DashboardSnapshot;
  explore: Explore;
}) {
  const [query, setQuery] = useState("");
  const o = d.organization;
  const sectors = o.sectors.filter((s) =>
    s.label
      .toLocaleLowerCase("pt-BR")
      .includes(query.toLocaleLowerCase("pt-BR")),
  );
  const top = o.main.find((r) => r.count);
  const series = o.regions.map((r, i) => ({
    label: r.label,
    color: colors[i % colors.length],
  }));
  const trend = o.months.map((m) => ({
    month: monthLabel(m.month),
    ...Object.fromEntries(
      series.map((r, i) => [
        "r" + i,
        m.regions.find((g) => g.label === r.label)?.count || 0,
      ]),
    ),
  }));
  return (
    <>
      <div className="ref-region-kpis">
        <span>
          <ChartNoAxesColumnIncreasing />
          <b>{d.completed}</b> pesquisas concluídas
        </span>
        <span>
          <MapPin />
          <b>
            {o.regions.filter((r) => r.label !== "Não informado").length}
          </b>{" "}
          regiões
        </span>
        <span>
          <ChartNoAxesColumnIncreasing />
          <b>
            {o.sectors.filter((r) => r.label !== "Não informado").length}
          </b>{" "}
          setores
        </span>
        <span>
          Principal motivo: <strong>{top?.label || "Sem classificação"}</strong>
        </span>
      </div>
      <div className="ref-chart-grid ref-regions-grid">
        <Panel
          title="Respostas por região"
          note={`${o.completedBase} respondentes; não representa o total de desligamentos.`}
        >
          <Rank
            rows={o.regions.map((r) => ({
              label: r.label,
              count: r.completed,
            }))}
            base={o.completedBase}
            onClick={(r) => explore("", r)}
          />
        </Panel>
        <Panel
          title="Motivos por setor"
          note="Percentual dentro de cada setor · base ao lado do nome"
        >
          <Heatmap groups={o.sectors} explore={explore} />
        </Panel>
      </div>
      <section className="ref-panel ref-sector-details">
        <div className="ref-panel-header">
          <h2>Detalhamento por setor</h2>
          <label className="ref-sector-search">
            <Search size={16} />
            <input
              aria-label="Buscar setor"
              placeholder="Buscar setor"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <span>{sectors.length} setores</span>
        </div>
        <div className="ref-table-scroll">
          <table>
            <thead>
              <tr>
                {[
                  "Setor",
                  "Concluídas",
                  "Principal motivo",
                  "Quantidade",
                  "% do setor",
                  "Ação",
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sectors.map((s) => (
                <tr key={s.label}>
                  <th>{s.label}</th>
                  <td>{s.completed}</td>
                  <td>{s.top?.label || "Sem classificação"}</td>
                  <td>{s.top?.count || 0}</td>
                  <td>
                    {percent(
                      s.base && s.top ? (s.top.count / s.base) * 100 : 0,
                    )}
                  </td>
                  <td>
                    <button onClick={() => explore("", undefined, s.label)}>
                      Ver respostas
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!sectors.length && <Empty />}
        <p className="ref-footnote">
          Mostrando {sectors.length} de {o.sectors.length} setores · percentuais
          sobre motivos classificados.
        </p>
      </section>
      <section className="ref-panel ref-highlights">
        <h2>Principais destaques por setor</h2>
        <div>
          {o.sectors
            .filter((s) => s.top)
            .slice(0, 2)
            .map((s) => (
              <button
                key={s.label}
                onClick={() => explore(s.top!.label, undefined, s.label)}
              >
                <ChartNoAxesColumnIncreasing />
                <span>
                  <b>{s.label}</b>
                  <strong>
                    {s.top!.count} de {s.base}
                  </strong>{" "}
                  citaram {s.top!.label.toLocaleLowerCase("pt-BR")} (
                  {percent((s.top!.count / s.base) * 100)}).
                </span>
              </button>
            ))}
        </div>
        {!o.sectors.some((s) => s.top) && <Empty />}
      </section>
      <details className="ref-regional-extra">
        <summary>Evolução e motivos por região</summary>
        <div className="ref-chart-grid">
          <Panel
            title="Evolução das respostas por região"
            note="Pesquisas concluídas em cada mês"
          >
            {o.months.length ? (
              <div className="ref-line-chart">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={trend}>
                    <CartesianGrid stroke="#e5ebf3" vertical={false} />
                    <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Legend
                      itemSorter={() => 0}
                      wrapperStyle={{ fontSize: 11 }}
                    />
                    {series.map((r, i) => (
                      <Bar
                        key={r.label}
                        dataKey={"r" + i}
                        name={r.label}
                        fill={r.color}
                        stackId="regions"
                        isAnimationActive={false}
                      />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <Empty />
            )}
          </Panel>
          <Panel
            title="Motivos por região"
            note="Percentual dos motivos classificados em cada região"
          >
            <Heatmap groups={o.regions} explore={explore} by="region" />
          </Panel>
        </div>
      </details>
    </>
  );
}
