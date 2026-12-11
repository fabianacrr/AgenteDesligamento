import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  Cell,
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
  Lightbulb,
  MoreVertical,
} from "lucide-react";
import { useState } from "react";
import { reportingLanguage } from "../../server/reporting-language";
import type { DashboardSnapshot } from "../../server/metrics";
import {
  categories,
  reportCategories,
  reasonLabel,
} from "../../server/reason-options";
export const colors = [
  "#e30613",
  "#d97706",
  "#1e61b1",
  "#0795a3",
  "#b37b19",
  "#64748b",
  "#8754a1",
  "#a1aab8",
  "#9f445e",
];
export const peoplePalette = [
  "#ff0025",
  "#343d49",
  "#c14463",
  "#8b94a2",
  "#e794a8",
  "#616a77",
  "#c8a1af",
];
export const percent = (n: number) =>
  n.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "%";
const peopleColor = (label: string) =>
  label === "Motivos pessoais"
    ? "#ff0025"
    : label === "Salário"
      ? "#c14463"
      : label === "Benefícios"
        ? "#e794a8"
        : label === "Salário e benefícios"
          ? "#343d49"
          : colors[
              Math.max(
                0,
                reportCategories.indexOf(
                  label as (typeof reportCategories)[number],
                ),
              )
            ];
const cats: string[] = reportCategories;
const displayReason = (label: string) =>
  label === "Jornada ou carga de trabalho"
    ? "Jornada de trabalho"
    : reasonLabel(label);
const monthLabel = (s: string) => {
  const value = new Date(s + "-01T12:00:00Z")
    .toLocaleDateString("pt-BR", { month: "short" })
    .replace(".", "");
  return value.charAt(0).toUpperCase() + value.slice(1) + "/" + s.slice(0, 4);
};
type Data = DashboardSnapshot["organization"];
type Explore = (
  category?: string,
  unit?: string,
  sector?: string,
  tenure?: string,
  completedOnly?: boolean,
  reasonField?: "main" | "additional",
) => void;
function Empty({
  children = "Sem respostas para este recorte.",
}: {
  children?: React.ReactNode;
}) {
  return <div className="ref-empty">{children}</div>;
}
export function ChartMenu({
  title,
  onExplore,
}: {
  title: string;
  onExplore: () => void;
}) {
  return (
    <details className="pa-panel-menu">
      <summary aria-label={`Opções: ${title}`}>
        <MoreVertical size={17} />
      </summary>
      <button
        onClick={(e) => {
          onExplore();
          e.currentTarget.closest("details")?.removeAttribute("open");
        }}
      >
        Explorar respostas
      </button>
    </details>
  );
}
function Panel({
  title,
  note,
  children,
  className = "",
  onExplore,
}: {
  title: string;
  note?: string;
  children: React.ReactNode;
  className?: string;
  onExplore?: () => void;
}) {
  return (
    <section className={"ref-panel " + className}>
      <h2>{title}</h2>
      {onExplore && <ChartMenu title={title} onExplore={onExplore} />}
      {note && <p>{note}</p>}
      {children}
    </section>
  );
}
export function Rank({
  rows,
  base,
  onClick,
  showZero = false,
  palette,
  scrollLabel,
}: {
  scrollLabel?: string;
  palette?: readonly string[];
  showZero?: boolean;
  rows: { label: string; count: number }[];
  base: number;
  onClick: (label: string) => void;
}) {
  const displayed = showZero ? rows : rows.filter((r) => r.count > 0);
  const max = Math.max(1, ...displayed.map((r) => r.count));
  const raw = max / 7,
    power = 10 ** Math.floor(Math.log10(raw)),
    ratio = raw / power;
  const step = Math.max(
    1,
    power * (ratio <= 1 ? 1 : ratio <= 2 ? 2 : ratio <= 5 ? 5 : 10),
  );
  const ceiling = Math.ceil(max / step) * step;
  return displayed.length ? (
    <div className="ref-rank">
      <div
        className="ref-rank-rows"
        role={scrollLabel ? "region" : undefined}
        aria-label={scrollLabel}
        tabIndex={scrollLabel ? 0 : undefined}
      >
        {displayed.map((r, i) => (
          <button
            key={r.label}
            className={r.count === 0 ? "is-zero" : undefined}
            onClick={() => onClick(r.label)}
            title={`Ver respostas: ${r.label}`}
          >
            <span className="ref-rank-label">
              {r.label === "Jornada ou carga de trabalho"
                ? "Jornada de trabalho"
                : reasonLabel(r.label)}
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
                  background:
                    palette?.[i % palette.length] ||
                    colors[
                      cats.indexOf(r.label) >= 0
                        ? cats.indexOf(r.label)
                        : i % colors.length
                    ],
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
  by?: "sector" | "unit";
}) {
  const cats = [
    ...new Set([
      ...reportCategories,
      ...groups.flatMap((g) => g.reasons.map((r) => r.label)),
    ]),
  ];
  const populated =
    by === "sector"
      ? cats.filter(
          (c) =>
            categories.some((label) => label === c) ||
            groups.some((g) => g.reasons.some((r) => r.label === c && r.count)),
        )
      : cats.filter((c) =>
          groups.some((g) => g.reasons.some((r) => r.label === c && r.count)),
        );
  const max = Math.max(
    0,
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
              <th>{by === "sector" ? "Setor" : "Unidade"}</th>
              {populated.map((c) => (
                <th key={c}>
                  {c === "Crescimento profissional"
                    ? "Carreira"
                    : displayReason(c)}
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
                          background: p
                            ? `color-mix(in srgb, #e30626 ${18 + (p / (max || 1)) * 82}%, #fff0f4)`
                            : "#f3f0f6",
                          color: p / (max || 1) > 0.6 ? "white" : "#142c4f",
                        }}
                        onClick={() =>
                          explore(
                            c,
                            by === "unit" ? g.label : undefined,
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
        {max ? (
          <>
            <span>0%</span>
            <i />
            <span>{percent(max)}</span>
          </>
        ) : (
          <span>
            Aguardando respostas classificadas · todos os valores em 0%
          </span>
        )}
      </div>
      <p className="ref-footnote">
        Percentual das respostas concluídas e classificadas de cada{" "}
        {by === "sector" ? "setor" : "unidade"}.
      </p>
    </>
  ) : (
    <Empty />
  );
}
function ReasonsDonut({
  rows,
  base,
  onClick,
}: {
  rows: { label: string; count: number }[];
  base: number;
  onClick: (label: string) => void;
}) {
  const active = rows.filter((r) => r.count > 0);
  let offset = 0;
  return (
    <div className="pa-donut-layout">
      <svg
        className="pa-donut"
        viewBox="0 0 180 180"
        role="img"
        aria-label={`Temas principais: ${base} respostas classificadas`}
      >
        <circle
          cx="90"
          cy="90"
          r="60"
          fill="none"
          stroke="#ececf2"
          strokeWidth="32"
        />
        {active.map((row) => {
          const fraction = row.count / base,
            start = offset;
          offset += fraction;
          const angle = (start + fraction / 2) * Math.PI * 2 - Math.PI / 2;
          return (
            <g key={row.label}>
              <circle
                cx="90"
                cy="90"
                r="60"
                fill="none"
                stroke={peopleColor(row.label)}
                strokeWidth="32"
                strokeDasharray={`${fraction * 376.991} 376.991`}
                strokeDashoffset={-start * 376.991}
                transform="rotate(-90 90 90)"
              >
                <title>
                  {reasonLabel(row.label)}: {row.count} ·{" "}
                  {percent(fraction * 100)}
                </title>
              </circle>
              {fraction >= 0.1 && (
                <text
                  x={90 + 60 * Math.cos(angle)}
                  y={94 + 60 * Math.sin(angle)}
                  textAnchor="middle"
                  fill="white"
                  fontSize="11"
                  fontWeight="600"
                >
                  {percent(fraction * 100)}
                </text>
              )}
            </g>
          );
        })}
        <text x="90" y="88" textAnchor="middle" className="pa-donut-total">
          {base}
        </text>
        <text x="90" y="105" textAnchor="middle" className="pa-donut-caption">
          Respostas
        </text>
      </svg>
      <div
        className="pa-reason-legend"
        role="region"
        aria-label="Todos os motivos de saída"
        tabIndex={0}
      >
        {rows.map((row) => (
          <button
            key={row.label}
            data-reason={row.label}
            title={`Ver respostas: ${row.label}`}
            onClick={() => onClick(row.label)}
          >
            <i style={{ background: peopleColor(row.label) }} />
            <span>
              {reasonLabel(row.label)}
              <small>
                {row.count} · {percent(base ? (row.count / base) * 100 : 0)}
              </small>
            </span>
          </button>
        ))}
      </div>
    </div>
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
  const language = reportingLanguage(d.filters.separationType);
  const [hoveredMonth, setHoveredMonth] = useState<number | null>(null);
  const [showAllUnits, setShowAllUnits] = useState(false);
  const cats = [
    ...new Set<string>([
      ...reportCategories,
      ...o.main.map((r) => r.label),
      ...o.additional.map((r) => r.label),
    ]),
  ].filter(
    (c) =>
      categories.some((label) => label === c) ||
      o.main.some((r) => r.label === c && r.count) ||
      o.additional.some((r) => r.label === c && r.count),
  );
  const [hiddenReasons, setHiddenReasons] = useState<string[]>([]);
  const visibleReasons = cats.filter((c) => !hiddenReasons.includes(c));
  const reasons = cats.map((c, i) => ({ label: c, color: peopleColor(c) }));
  const plottedMonths = o.months.filter((month) => month.base > 0);
  const singleMonth = plottedMonths.length === 1 ? plottedMonths[0] : undefined;
  const lineData = plottedMonths.map((m) => ({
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
  const legendMonth =
    plottedMonths[hoveredMonth ?? plottedMonths.length - 1] ??
    plottedMonths.at(-1);
  const monthDistribution = singleMonth
    ? reasons
        .filter((reason) => visibleReasons.includes(reason.label))
        .map((reason) => ({
          label: reasonLabel(reason.label),
          color: reason.color,
          value:
            ((singleMonth.reasons.find((row) => row.label === reason.label)
              ?.count || 0) /
              singleMonth.base) *
            100,
        }))
        .filter((row) => row.value > 0)
    : [];
  const trendCeiling = 100;
  const leading = o.main.find((r) => r.count),
    region = o.units[0],
    peak = [...o.months].sort((a, b) => b.completed - a.completed)[0];
  const leaders = leading
    ? o.main.filter((reason) => reason.count === leading.count)
    : [];
  return (
    <div className="pa-overview">
      {leading && (
        <p className="ref-period-insight">
          <Lightbulb size={18} aria-hidden="true" />
          <span>
            {leaders.length === 1 ? (
              <>
                <strong>{reasonLabel(leading.label)}</strong> é o{" "}
                {language.topLabel.toLocaleLowerCase("pt-BR")}:{" "}
                <strong>
                  {leading.count} de {o.mainBase}
                </strong>{" "}
                respostas classificadas (
                {percent((leading.count / o.mainBase) * 100)}).
              </>
            ) : (
              <>
                <strong>{leaders.length} motivos empatados</strong> na
                liderança, com {leading.count} de {o.mainBase} respostas
                classificadas cada (
                {percent((leading.count / o.mainBase) * 100)}).
              </>
            )}
          </span>
        </p>
      )}
      <div className="ref-chart-grid">
        <Panel
          title={language.mainTitle}
          note={`${o.mainBase} respostas concluídas e classificadas`}
          className="ref-main-reasons"
          onExplore={() => explore()}
        >
          <ReasonsDonut
            rows={cats.map((label) => ({
              label,
              count: o.main.find((r) => r.label === label)?.count || 0,
            }))}
            base={o.mainBase}
            onClick={(c) => explore(c)}
          />
          {d.mainPending > 0 && (
            <small className="ref-footnote">
              {d.mainPending} respostas principais sem classificação disponíveis
              nos relatos.
            </small>
          )}
        </Panel>
        <Panel
          title={language.trendTitle}
          note={
            singleMonth
              ? `${monthLabel(singleMonth.month)} · percentual dos motivos entre as respostas concluídas e classificadas`
              : `${language.mainLabel} · percentual entre as concluídas e classificadas do mês`
          }
          className="ref-reason-trend"
          onExplore={() => explore()}
        >
          {singleMonth ? (
            <div
              className="ref-line-chart ref-single-month"
              role="img"
              aria-label={`Distribuição dos motivos em ${monthLabel(singleMonth.month)}`}
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={monthDistribution}
                  margin={{ top: 24, right: 15, left: -12, bottom: 0 }}
                  accessibilityLayer
                >
                  <CartesianGrid vertical={false} stroke="#e9e7f0" />
                  <XAxis
                    dataKey="label"
                    tick={false}
                    label={{
                      value: monthLabel(singleMonth.month),
                      position: "insideBottom",
                      fontSize: 11,
                    }}
                  />
                  <YAxis
                    domain={[0, 100]}
                    ticks={[0, 20, 40, 60, 80, 100]}
                    tickFormatter={(value) => value + "%"}
                    tick={{ fontSize: 11 }}
                  />
                  <Tooltip
                    labelFormatter={(_label, payload) =>
                      payload?.[0]?.payload?.label || ""
                    }
                    formatter={(value) => [percent(Number(value)), "Respostas"]}
                  />
                  <Bar
                    dataKey="value"
                    maxBarSize={38}
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={false}
                  >
                    {monthDistribution.map((row) => (
                      <Cell key={row.label} fill={row.color} />
                    ))}
                    <LabelList
                      dataKey="value"
                      position="top"
                      formatter={(value: unknown) =>
                        Number(value) > 0 ? percent(Number(value)) : ""
                      }
                      style={{ fontSize: 11, fill: "#48566b" }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : plottedMonths.length ? (
            <div className="ref-line-chart">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  accessibilityLayer
                  data={lineData}
                  onMouseMove={(state) => {
                    if (state.activeTooltipIndex != null) {
                      const index = Number(state.activeTooltipIndex);
                      if (Number.isInteger(index) && plottedMonths[index])
                        setHoveredMonth(index);
                    }
                  }}
                  onMouseLeave={() => setHoveredMonth(null)}
                  margin={{ top: 24, right: 30, left: -12, bottom: 0 }}
                >
                  <CartesianGrid vertical={false} stroke="#e9e7f0" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis
                    domain={[0, trendCeiling]}
                    ticks={Array.from(
                      { length: trendCeiling / 20 + 1 },
                      (_, i) => i * 20,
                    )}
                    tickFormatter={(v) => v + "%"}
                    tick={{ fontSize: 11 }}
                  />
                  <Tooltip formatter={(v) => percent(Number(v))} />
                  {reasons.map(
                    (c, i) =>
                      visibleReasons.includes(c.label) && (
                        <Area
                          key={c.label}
                          dataKey={"v" + i}
                          name={reasonLabel(c.label)}
                          stroke={c.color}
                          fill={c.color}
                          fillOpacity={
                            o.main.some((r) => r.label === c.label && r.count)
                              ? 0.12
                              : 0
                          }
                          strokeOpacity={
                            o.main.some((r) => r.label === c.label && r.count)
                              ? 1
                              : 0
                          }
                          strokeWidth={2.3}
                          dot={
                            o.main.some((r) => r.label === c.label && r.count)
                              ? { r: 3, fill: c.color, strokeWidth: 0 }
                              : false
                          }
                          isAnimationActive={false}
                        >
                          <LabelList
                            dataKey={"v" + i}
                            content={({ x, y, value, index }) => {
                              return visibleReasons.length === 1 &&
                                Number(value) ? (
                                <text
                                  x={Number(x)}
                                  y={Number(y) - 11}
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
                        </Area>
                      ),
                  )}
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <Empty />
          )}
          <div
            className="ref-trend-filters"
            aria-label="Motivos na evolução"
            tabIndex={0}
          >
            <small className="pa-trend-legend-month">
              {legendMonth ? monthLabel(legendMonth.month) : "Sem respostas"}
            </small>
            {reasons.map((c) => (
              <button
                key={c.label}
                type="button"
                aria-label={displayReason(c.label)}
                aria-pressed={visibleReasons.includes(c.label)}
                onClick={() =>
                  setHiddenReasons((current) =>
                    current.includes(c.label)
                      ? current.filter((label) => label !== c.label)
                      : visibleReasons.length > 1
                        ? [...current, c.label]
                        : current,
                  )
                }
              >
                <i style={{ background: c.color }} />
                <span>
                  {displayReason(c.label)}
                  <small>
                    {percent(
                      legendMonth?.base
                        ? ((legendMonth.reasons.find((r) => r.label === c.label)
                            ?.count || 0) /
                            legendMonth.base) *
                            100
                        : 0,
                    )}
                  </small>
                </span>
              </button>
            ))}
          </div>
          <p className="ref-footnote pa-month-base">
            Base mensal: {plottedMonths.map((m) => m.base).join(" · ") || "0"}
          </p>
        </Panel>
        <Panel
          title={language.additionalTitle}
          note={`${o.additionalBase} pesquisas concluídas com ${language.additionalLabel.toLocaleLowerCase("pt-BR")} classificado`}
          className="ref-additional-reasons"
          onExplore={() =>
            explore("", undefined, undefined, undefined, true, "additional")
          }
        >
          <Rank
            rows={o.additional
              .filter((row) => cats.includes(row.label))
              .sort((a, b) => b.count - a.count)}
            base={o.additionalBase}
            showZero={!o.additionalBase}
            onClick={(c) =>
              explore(c, undefined, undefined, undefined, true, "additional")
            }
          />
        </Panel>
        <Panel
          title="Participação por unidade"
          note="Convites enviados e pesquisas concluídas"
          className="ref-region-participation"
          onExplore={() => explore("", undefined, undefined, undefined, false)}
        >
          <div
            className="ref-participation pa-unit-participation"
            id="unit-participation-list"
          >
            {o.units.length ? (
              o.units.map((r, index) => (
                <button
                  key={r.label}
                  hidden={!showAllUnits && index >= 5}
                  title={`${r.label}: ${r.completed} de ${r.sent} pesquisas concluídas (${percent(r.participation)})`}
                  onClick={() =>
                    explore("", r.label, undefined, undefined, false)
                  }
                >
                  <span>{r.label}</span>
                  <div className="pa-unit-progress">
                    <small>
                      {r.completed} de {r.sent} concluídas
                    </small>
                    <span
                      className="pa-unit-track"
                      role="progressbar"
                      aria-label={`Participação: ${r.label}`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={r.participation}
                      aria-valuetext={`${r.completed} de ${r.sent} pesquisas concluídas · ${percent(r.participation)}`}
                    >
                      <i style={{ width: `${r.participation}%` }} />
                    </span>
                  </div>
                  <strong>{percent(r.participation)}</strong>
                </button>
              ))
            ) : (
              <Empty />
            )}
          </div>
          {o.units.length > 5 && (
            <button
              className="pa-unit-expand"
              type="button"
              aria-expanded={showAllUnits}
              aria-controls="unit-participation-list"
              onClick={() => setShowAllUnits((current) => !current)}
            >
              {showAllUnits
                ? "Mostrar menos unidades"
                : `Ver todas as ${o.units.length} unidades`}
            </button>
          )}
        </Panel>
      </div>
      <section className="ref-summary">
        <h2>Resumo do período</h2>
        <div>
          <ChartNoAxesColumnIncreasing />
          <span>
            {reasonLabel(leading?.label || "Sem motivo classificado")}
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
            {region?.label || "Sem unidade"}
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
    </div>
  );
}
export { SeparationTypes } from "./SeparationTypes";
export function ReferenceRegions({
  d,
  explore,
}: {
  d: DashboardSnapshot;
  explore: Explore;
}) {
  const [query, setQuery] = useState("");
  const o = d.organization;
  const language = reportingLanguage(d.filters.separationType);
  const sectors = o.sectors.filter((s) =>
    s.label
      .toLocaleLowerCase("pt-BR")
      .includes(query.toLocaleLowerCase("pt-BR")),
  );
  const top = o.main.find((r) => r.count);
  const series = o.units.map((r, i) => ({
    label: r.label,
    color: peoplePalette[i % peoplePalette.length],
  }));
  const trend = o.months.map((m) => ({
    month: monthLabel(m.month),
    ...Object.fromEntries(
      series.map((r, i) => [
        "r" + i,
        m.units.find((g) => g.label === r.label)?.count || 0,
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
            {o.units.filter((r) => r.label !== "Não informado").length}
          </b>{" "}
          unidades
        </span>
        <span>
          <ChartNoAxesColumnIncreasing />
          <b>
            {o.sectors.filter((r) => r.label !== "Não informado").length}
          </b>{" "}
          setores
        </span>
        <span>
          {language.topLabel}:{" "}
          <strong>{reasonLabel(top?.label || "Sem classificação")}</strong>
        </span>
      </div>
      <div className="ref-chart-grid ref-regions-grid">
        <div className="ref-unit-column">
          <Panel
            title="Respostas por unidade"
            className="ref-unit-responses"
            note={`${o.completedBase} respondentes; não representa o total de desligamentos.`}
            onExplore={() => explore()}
          >
            <Rank
              rows={o.units.map((r) => ({
                label: r.label,
                count: r.completed,
              }))}
              palette={peoplePalette}
              scrollLabel="Lista de respostas por unidade"
              base={o.completedBase}
              onClick={(r) => explore("", r)}
            />
          </Panel>
          <Panel
            title="Evolução das respostas por unidade"
            className="ref-unit-evolution"
            note="Pesquisas concluídas em cada mês"
            onExplore={() => explore()}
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
        </div>
        <Panel
          title={language.sectorTitle}
          note="Percentual dentro de cada setor · base ao lado do nome"
          onExplore={() => explore()}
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
                  language.mainLabel,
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
                  <td>{reasonLabel(s.top?.label || "Sem classificação")}</td>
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
                  citaram {reasonLabel(s.top!.label).toLocaleLowerCase("pt-BR")}{" "}
                  ({percent((s.top!.count / s.base) * 100)}).
                </span>
              </button>
            ))}
        </div>
        {!o.sectors.some((s) => s.top) && <Empty />}
      </section>
      <section className="ref-regional-extra" aria-label="Motivos por unidade">
        <div className="ref-chart-grid">
          <Panel
            title={language.unitTitle}
            note="Percentual dos motivos classificados em cada unidade"
            onExplore={() => explore()}
          >
            <Heatmap groups={o.units} explore={explore} by="unit" />
          </Panel>
        </div>
      </section>
    </>
  );
}
