import { reportingLanguage } from "../../server/reporting-language";
import { ExecutiveSummary } from "./ExecutiveSummary";
import { ResponseCard } from "./ResponseCard";
import {
  ReferenceOverview,
  ReferenceRegions,
  SeparationTypes,
  ChartMenu,
  peoplePalette,
} from "./ReferenceCharts";
import { separationTypes } from "../../server/separation-options";
import type { DashboardFilters } from "../../server/organization";
import { useEffect, useMemo, useState, useRef } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  Legend,
  LabelList,
} from "recharts";
import {
  ArrowUpRight,
  ArrowDownRight,
  ArrowRight,
  Download,
  Presentation,
  FileSpreadsheet,
  Printer,
  RefreshCw,
  Target,
  MessageSquare,
  Send,
  Users,
  CheckCheck,
  ShieldCheck,
  TriangleAlert,
  Search,
  SlidersHorizontal,
  Maximize2,
  Minimize2,
  Info,
  ChevronRight,
  ChevronDown,
  CalendarDays,
  Lightbulb,
  Hourglass,
  Clock3,
  CircleX,
  FileText,
  CircleCheck,
  ChartNoAxesColumnIncreasing,
} from "lucide-react";
import type { DashboardSnapshot } from "../../server/metrics";
import { reasonLabel } from "../../server/reason-options";
import {
  downloadCsv,
  downloadPresentation,
  periodLabel,
  type ReportContext,
} from "./exports";
import "./dashboard.css";
import "./layout.css";
import "./reference.css";
import "./people.css";
import "./responses.css";
import "./separation.css";
import "./readability.css";
const normalizeResponseSearch = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("pt-BR")
    .trim();
const pct = (n: number) =>
  n.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "%";
const short = (s: string) =>
  ({
    "Salário e benefícios": reasonLabel("Salário e benefícios"),
    "Crescimento profissional": "Crescimento profissional",
    "Jornada ou carga de trabalho": "Jornada e carga de trabalho",
  })[s] || s;
const date = (s: string) =>
  new Date(s).toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  });
type Props = {
  data: DashboardSnapshot | null;
  from: string;
  to: string;
  setPeriod: (from: string, to: string) => void;
  onRefresh: () => void;
  onOpen: (id: string) => void;
  mode: ReportContext["mode"];
  filters: DashboardFilters;
  setFilters: (filters: DashboardFilters) => void;
};
export function Dashboard({
  data: d,
  from,
  to,
  setPeriod,
  onRefresh,
  onOpen,
  mode,
  filters,
  setFilters,
}: Props) {
  const [drillTenure, setDrillTenure] = useState("");
  const [summarySelection, setSummarySelection] = useState<{
    ids: string[];
    title: string;
  } | null>(null);
  const [chartReason, setChartReason] = useState<"main" | "additional" | "any">(
    "main",
  );
  const [responseStatus, setResponseStatus] = useState("all");
  const [chartSelection, setChartSelection] = useState(false);
  const [periodOpen, setPeriodOpen] = useState(false);
  const [moreFilters, setMoreFilters] = useState(false);
  const [compare, setCompare] = useState(false);
  const [suggestionWidth, setSuggestionWidth] = useState(320);
  const [tab, setTab] = useState("overview"),
    [category, setCategory] = useState(""),
    [theme, setTheme] = useState(""),
    [suggestionTheme, setSuggestionTheme] = useState(""),
    [onlyReview, setOnlyReview] = useState(false),
    [query, setQuery] = useState(""),
    [exporting, setExporting] = useState(false),
    [error, setError] = useState(""),
    [presentation, setPresentation] = useState(false),
    [page, setPage] = useState(1),
    [ranking, setRanking] = useState<"main" | "additional">("main"),
    [exportMenu, setExportMenu] = useState(false),
    [trendView, setTrendView] = useState<"bar" | "line">("bar");
  useEffect(() => {
    setSummarySelection(null);
  }, [
    from,
    to,
    filters.unit,
    filters.sector,
    filters.region,
    filters.separationType,
    filters.dateField,
  ]);
  const exportRef = useRef<HTMLDivElement>(null),
    exportButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const handler = () => {
      setResponseStatus("all");
      setTab("responses");
    };
    window.addEventListener("dashboard-responses", handler);
    return () => window.removeEventListener("dashboard-responses", handler);
  }, []);
  useEffect(() => {
    if (!exportMenu) return;
    exportRef.current
      ?.querySelector<HTMLButtonElement>('[role="menuitem"]')
      ?.focus();
    const outside = (event: PointerEvent) => {
      if (!exportRef.current?.contains(event.target as Node))
        setExportMenu(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [exportMenu]);
  function exportKeys(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape" && exportMenu) {
      event.preventDefault();
      event.stopPropagation();
      setExportMenu(false);
      exportButton.current?.focus();
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    if (!exportMenu) {
      setExportMenu(true);
      return;
    }
    const items = Array.from(
      exportRef.current?.querySelectorAll<HTMLButtonElement>(
        '[role="menuitem"]',
      ) || [],
    );
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? items.length - 1
          : event.key === "ArrowDown"
            ? (index + 1) % items.length
            : (index - 1 + items.length) % items.length;
    items[next]?.focus();
  }
  useEffect(() => {
    document.body.classList.toggle("bi-presenting", presentation);
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPresentation(false);
    };
    document.addEventListener("keydown", escape);
    return () => {
      document.body.classList.remove("bi-presenting");
      document.removeEventListener("keydown", escape);
    };
  }, [presentation]);
  useEffect(
    () => setPage(1),
    [
      category,
      theme,
      onlyReview,
      query,
      from,
      to,
      suggestionTheme,
      responseStatus,
      chartSelection,
      chartReason,
      drillTenure,
      filters.region,
      filters.unit,
      filters.sector,
      filters.separationType,
      filters.dateField,
      summarySelection,
    ],
  );
  const matchingRecords = useMemo(
    () =>
      d?.records.filter(
        (r) =>
          (!summarySelection || summarySelection.ids.includes(r.id)) &&
          (!chartSelection || r.status === "concluída") &&
          (!drillTenure || r.tenure === drillTenure) &&
          (!category ||
            (chartSelection
              ? chartReason === "any"
                ? r.main === category || r.additional === category
                : r[chartReason] === category
              : r.main === category || r.additional === category)) &&
          (!theme || r.themes.includes(theme)) &&
          (!suggestionTheme || r.suggestionThemes?.includes(suggestionTheme)) &&
          (!onlyReview || r.review) &&
          (!query ||
            normalizeResponseSearch(
              [
                r.name,
                r.main,
                r.additional,
                r.region,
                r.sector,
                r.unit,
                ...r.answers,
                ...Object.values(r.otherDetails || {}),
              ].join(" "),
            ).includes(normalizeResponseSearch(query))),
      ) || [],
    [
      d,
      category,
      theme,
      suggestionTheme,
      onlyReview,
      query,
      chartSelection,
      chartReason,
      drillTenure,
      summarySelection,
    ],
  );
  const statusCounts = [
    { value: "all", label: "Todas", count: matchingRecords.length },
    {
      value: "concluída",
      label: "Concluídas",
      count: matchingRecords.filter((r) => r.status === "concluída").length,
    },
    {
      value: "aguardando",
      label: "Aguardando",
      count: matchingRecords.filter((r) => r.status === "aguardando").length,
    },
    {
      value: "em andamento",
      label: "Em andamento",
      count: matchingRecords.filter((r) => r.status === "em andamento").length,
    },
    {
      value: "closed",
      label: "Encerradas ou recusadas",
      count: matchingRecords.filter(
        (r) => r.status === "encerrada" || r.status === "recusada",
      ).length,
    },
  ];
  const records = matchingRecords.filter(
    (r) =>
      responseStatus === "all" ||
      (responseStatus === "closed"
        ? r.status === "encerrada" || r.status === "recusada"
        : r.status === responseStatus),
  );
  useEffect(() => {
    const last = Math.max(1, Math.ceil(records.length / 10));
    if (page > last) setPage(last);
  }, [records.length, page]);
  const clearResponseFilters = () => {
    setResponseStatus("all");
    setChartSelection(false);
    setDrillTenure("");
    setCategory("");
    setTheme("");
    setSuggestionTheme("");
    setOnlyReview(false);
    setQuery("");
  };
  const responseHasFilters = !!(
    category ||
    theme ||
    suggestionTheme ||
    onlyReview ||
    query ||
    chartSelection ||
    drillTenure ||
    responseStatus !== "all"
  );
  const context: ReportContext = {
    from: d?.period.from ?? from,
    to: d?.period.to ?? to,
    mode,
  };
  const busy =
    !!d &&
    (d.period.from !== from ||
      d.period.to !== to ||
      (
        ["region", "unit", "sector", "dateField", "separationType"] as const
      ).some(
        (k) =>
          (d.filters[k] || (k === "dateField" ? "sentAt" : "")) !==
          (filters[k] || (k === "dateField" ? "sentAt" : "")),
      ));
  const exportScope = [
    `Unidade: ${d?.filters.unit || "Todas"}`,
    `Setor: ${d?.filters.sector || "Todos"}`,
    `Tipo de desligamento: ${d?.filters.separationType || "Todos"}`,
  ].join(" · ");
  useEffect(
    () => setExportMenu(false),
    [
      from,
      to,
      filters.region,
      filters.unit,
      filters.sector,
      filters.dateField,
      filters.separationType,
    ],
  );
  const drilldown = (
    cat = "",
    unit?: string,
    sector?: string,
    tenure = "",
    completedOnly = true,
    reasonField: "main" | "additional" = "main",
  ) => {
    if (unit !== undefined || sector !== undefined)
      setFilters({
        ...filters,
        ...(unit !== undefined ? { unit } : {}),
        ...(sector !== undefined ? { sector } : {}),
      });
    explore(cat);
    setChartSelection(completedOnly);
    setChartReason(reasonField);
    setDrillTenure(tenure);
  };
  const explore = (cat = "", textTheme = "", review = false) => {
    setSummarySelection(null);
    setQuery("");
    setResponseStatus("all");
    setChartSelection(!review && !!(cat || textTheme));
    setChartReason("any");
    setDrillTenure("");
    setCategory(cat);
    setTheme(textTheme);
    setSuggestionTheme("");
    setOnlyReview(review);
    setTab("responses");
  };
  const exploreSuggestion = (textTheme: string) => {
    setResponseStatus("all");
    explore();
    setSuggestionTheme(textTheme);
    setChartSelection(true);
  };
  function quickPeriod(days: number) {
    const end = new Date();
    const start = new Date(
      Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate()),
    );
    start.setUTCDate(start.getUTCDate() - days + 1);
    setPeriod(start.toISOString().slice(0, 10), end.toISOString().slice(0, 10));
  }
  async function exportPpt() {
    if (!d || busy || exporting) return;
    setExporting(true);
    setError("");
    try {
      await downloadPresentation(
        { ...d, main: d.organization.main, mainBase: d.organization.mainBase },
        context,
      );
    } catch {
      setError("Não foi possível gerar o PowerPoint. Tente novamente.");
    } finally {
      setExporting(false);
    }
  }
  const rank = d?.[ranking] || [],
    base = d ? (ranking === "main" ? d.mainBase : d.additionalBase) : 0;
  const top = d?.main.find((r) => r.count > 0),
    ties = top ? d!.main.filter((r) => r.count === top.count).length : 0;
  const chartData = rank
    .filter((r) => r.count > 0)
    .map((r) => ({
      ...r,
      label: short(r.label),
      category: r.label,
      valueLabel: `${r.count} · ${pct(base ? (r.count / base) * 100 : 0)}`,
    }));
  const previous = d?.previous;
  const language = reportingLanguage(d?.filters.separationType);
  const delta =
    previous && previous.sent > 0 && d && d.sent > 0
      ? d.participation - previous.participation
      : null;
  const status = d
    ? [
        { name: "Concluídas", value: d.completed, color: "#e30613" },
        { name: "Aguardando", value: d.waiting, color: "#dfe3eb" },
        { name: "Em andamento", value: d.ongoing, color: "#818ca0" },
        { name: "Recusadas", value: d.refused, color: "#b8a4a8" },
      ].filter((r) => r.value > 0)
    : [];
  return (
    <div
      className="bi-dashboard ref-dashboard"
      data-view={tab}
      aria-busy={busy}
    >
      <div className="bi-print-meta">
        <h1>Escuta de Saída — Magnum Tires</h1>
        <p>
          {mode === "demo"
            ? "DEMONSTRAÇÃO · DADOS SIMULADOS"
            : mode === "local"
              ? "TESTE LOCAL · WHATSAPP REAL"
              : "PILOTO · DADOS REAIS"}{" "}
          · Confidencial — RH autorizado
        </p>
        <p>
          {periodLabel(context)} · Base: {d?.sent ?? 0} pesquisas · Atualização:{" "}
          {d ? date(d.updatedAt) : "—"}
          {d?.stale ? " · DADOS DO CACHE DESATUALIZADOS" : ""}
        </p>
        <p>{exportScope}</p>
      </div>
      <div className="ref-dashboard-heading">
        <div>
          <h1>
            {tab === "regions"
              ? "Análise por unidade e setor"
              : tab === "responses"
                ? "Respostas da pesquisa de saída"
                : tab === "themes"
                  ? "Análise dos relatos e outros motivos"
                  : "Análise dos relatos de saída"}
          </h1>
          <p>
            {filters.dateField === "exitDate"
              ? "Período pela data do desligamento"
              : "Período pela data de envio"}{" "}
            · {periodLabel(context)}
          </p>
        </div>
        <span className={"ref-mode " + mode}>
          {mode === "demo"
            ? "DADOS DEMONSTRATIVOS"
            : mode === "local"
              ? "TESTE LOCAL"
              : "DADOS REAIS"}
        </span>
      </div>
      <div className="bi-toolbar">
        <div className="ref-period-control">
          <span>Período</span>
          <button
            aria-label="Selecionar período"
            aria-expanded={periodOpen}
            onClick={() => setPeriodOpen(!periodOpen)}
          >
            <CalendarDays size={20} />
            <span>
              {from || to
                ? `${from ? from.split("-").reverse().join("/") : "Início"} – ${to ? to.split("-").reverse().join("/") : "Hoje"}`
                : "Todo o histórico"}
            </span>
            <ChevronDown size={14} />
          </button>
          {periodOpen && (
            <div className="ref-period-popover">
              {" "}
              <div className="bi-period">
                <CalendarDays size={19} />
                <label>
                  De
                  <input
                    aria-label="Data inicial"
                    type="date"
                    value={from}
                    onChange={(e) => setPeriod(e.target.value, to)}
                  />
                </label>
                <span>—</span>
                <label>
                  Até
                  <input
                    aria-label="Data final"
                    type="date"
                    value={to}
                    onChange={(e) => setPeriod(from, e.target.value)}
                  />
                </label>
                {(from || to) && (
                  <button
                    className="bi-clear"
                    onClick={() => setPeriod("", "")}
                  >
                    Limpar
                  </button>
                )}
              </div>
              <div className="ref-period-actions">
                {[30, 90, 180].map((n) => (
                  <button
                    key={n}
                    onClick={() => {
                      quickPeriod(n);
                      setPeriodOpen(false);
                    }}
                  >
                    {n} dias
                  </button>
                ))}
                <button
                  onClick={() => {
                    setPeriod("", "");
                    setPeriodOpen(false);
                  }}
                >
                  Todo o histórico
                </button>
              </div>
            </div>
          )}
        </div>
        {(
          [
            ["unit", "Unidade", "Todas"],
            ["sector", "Setor", "Todos"],
          ] as const
        ).map(([key, label, all]) => (
          <label className="ref-filter" key={key}>
            {label}
            <select
              aria-label={label}
              value={filters[key] || ""}
              onChange={(e) =>
                setFilters({ ...filters, [key]: e.target.value })
              }
            >
              <option value="">{all}</option>
              {d?.organization.options[key].map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
        ))}
        <button
          className="ref-more"
          aria-expanded={moreFilters}
          aria-controls="dashboard-more-filters"
          onClick={() => setMoreFilters(!moreFilters)}
        >
          <SlidersHorizontal size={17} />
          Mais filtros
          <ChevronDown size={14} />
        </button>
        <div className="bi-export">
          <button
            title="Atualizar indicadores"
            aria-label="Atualizar indicadores"
            onClick={onRefresh}
          >
            <RefreshCw size={20} />
          </button>
          <button
            className="bi-presentation-button"
            aria-label={
              presentation ? "Sair da apresentação" : "Modo apresentação"
            }
            title={presentation ? "Sair da apresentação" : "Modo apresentação"}
            onClick={() => setPresentation(!presentation)}
          >
            {presentation ? (
              <Minimize2 size={20} />
            ) : (
              <Presentation size={20} />
            )}
          </button>
          <div
            className="bi-export-dropdown"
            ref={exportRef}
            onKeyDown={exportKeys}
          >
            <button
              className="bi-export-primary"
              ref={exportButton}
              aria-haspopup="menu"
              aria-expanded={exportMenu}
              aria-controls="dashboard-exports"
              disabled={!d || busy || exporting}
              onClick={() => setExportMenu(!exportMenu)}
            >
              <Download size={19} />
              {exporting ? "Gerando…" : "Exportar"}
              <ChevronDown size={16} />
            </button>
            {exportMenu && (
              <div
                className="bi-export-menu"
                id="dashboard-exports"
                role="menu"
                aria-label="Formatos de exportação"
              >
                <div
                  className="bi-export-scope"
                  aria-label="Recorte da exportação"
                >
                  <strong>Exportar dados exibidos</strong>
                  <span>{periodLabel(context)}</span>
                  <span>{exportScope}</span>
                  <span>{d?.sent ?? 0} pesquisas no recorte</span>
                </div>
                <button
                  role="menuitem"
                  disabled={!d || busy || exporting}
                  onClick={() => {
                    setExportMenu(false);
                    void exportPpt();
                  }}
                >
                  <Presentation size={17} />
                  <span>
                    PowerPoint (.pptx)
                    <small>Apresentação com gráficos editáveis</small>
                  </span>
                </button>
                <button
                  role="menuitem"
                  disabled={!d || busy || exporting}
                  onClick={() => {
                    setExportMenu(false);
                    if (d && !busy && !exporting)
                      downloadCsv(
                        {
                          ...d,
                          main: d.organization.main,
                          mainBase: d.organization.mainBase,
                        },
                        context,
                      );
                    exportButton.current?.focus();
                  }}
                >
                  <FileSpreadsheet size={17} />
                  <span>
                    CSV<small>Resultados agregados para análise</small>
                  </span>
                </button>
                <button
                  role="menuitem"
                  disabled={!d || busy || exporting}
                  onClick={() => {
                    if (!d || busy || exporting) return;
                    setExportMenu(false);
                    exportButton.current?.focus();
                    setTimeout(() => window.print(), 0);
                  }}
                >
                  <Printer size={17} />
                  <span>
                    Salvar PDF<small>Imprimir o resumo do dashboard</small>
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
      {moreFilters && (
        <div className="ref-more-panel" id="dashboard-more-filters">
          <label>
            Tipo de desligamento
            <select
              aria-label="Filtrar por tipo de desligamento"
              value={filters.separationType || ""}
              onChange={(e) =>
                setFilters({
                  ...filters,
                  separationType: separationTypes.find(
                    (type) => type === e.target.value,
                  ),
                })
              }
            >
              <option value="">Todos</option>
              {separationTypes.map((type) => (
                <option key={type}>{type}</option>
              ))}
            </select>
          </label>
          <label>
            Referência do período
            <select
              aria-label="Referência do período"
              value={filters.dateField || "sentAt"}
              onChange={(e) =>
                setFilters({
                  ...filters,
                  dateField: e.target.value as "sentAt" | "exitDate",
                })
              }
            >
              <option value="sentAt">Data do envio</option>
              <option value="exitDate">Data do desligamento</option>
            </select>
          </label>
          <label className="ref-compare">
            <input
              type="checkbox"
              checked={compare}
              onChange={(e) => setCompare(e.target.checked)}
            />
            Comparar período anterior
          </label>
          <button onClick={onRefresh}>Atualizar indicadores</button>
          <button onClick={() => setPresentation(!presentation)}>
            {presentation ? "Sair da apresentação" : "Modo apresentação"}
          </button>
          <button onClick={() => setTab("themes")}>
            Assuntos e outros motivos
          </button>
          <button
            onClick={() => {
              setFilters({});
              setPeriod("", "");
              setCategory("");
              setTheme("");
              setOnlyReview(false);
            }}
          >
            Limpar filtros
          </button>
        </div>
      )}
      {(filters.region ||
        filters.unit ||
        filters.sector ||
        filters.separationType) && (
        <div
          className="ref-active-filters"
          aria-label="Filtros organizacionais ativos"
        >
          {(
            [
              ["unit", "Unidade"],
              ["sector", "Setor"],
              ["separationType", "Tipo de desligamento"],
            ] as const
          ).map(
            ([key, label]) =>
              filters[key] && (
                <button
                  key={key}
                  aria-label={`Remover filtro de ${label.toLocaleLowerCase("pt-BR")}: ${filters[key]}`}
                  onClick={() => {
                    const next = { ...filters };
                    delete next[key];
                    setFilters(next);
                  }}
                >
                  {label}: {filters[key]} <span aria-hidden="true">×</span>
                </button>
              ),
          )}
        </div>
      )}
      {filters.dateField === "exitDate" && !!d?.missingExitDate && (
        <p className="ref-context-note">
          {d.missingExitDate} pesquisas sem data de desligamento não entram
          neste recorte.
        </p>
      )}
      {error && (
        <div className="alert error" role="alert">
          {error}
        </div>
      )}
      {d?.stale && (
        <div className="alert error" role="alert">
          <TriangleAlert size={16} />
          Consulta indisponível. Exibindo os últimos dados disponíveis, de{" "}
          {date(d.updatedAt)}. As exportações também identificam essa condição.
        </div>
      )}
      {busy && (
        <div className="bi-updating" role="status">
          Atualizando o período…
        </div>
      )}
      {d && !busy && d.sent === 0 && (
        <div className="ref-no-data" role="status">
          <div>
            <strong>Nenhuma pesquisa enviada neste recorte</strong>
            <p>
              {d.separationAnalysis.source === "payroll"
                ? "Os tipos de desligamento mostram a base da folha. Os motivos e relatos serão preenchidos conforme as pesquisas receberem respostas."
                : "Os setores e motivos predefinidos começam em zero. Os gráficos serão preenchidos conforme as pesquisas receberem respostas."}{" "}
              Registros sem unidade ou setor ficam em “Não informado”.
            </p>
          </div>
          {(from ||
            to ||
            filters.region ||
            filters.unit ||
            filters.sector ||
            filters.separationType ||
            filters.dateField === "exitDate") && (
            <button
              onClick={() => {
                setFilters({});
                setPeriod("", "");
              }}
            >
              Mostrar todos os dados
            </button>
          )}
        </div>
      )}
      {!d ? (
        <div className="bi-empty">
          <RefreshCw size={26} />
          <h3>Preparando a visão da escuta</h3>
          <p>Os indicadores serão calculados com os dados disponíveis.</p>
        </div>
      ) : (
        <>
          <nav className="bi-tabs" aria-label="Visões do dashboard">
            {[
              ["overview", "Visão geral"],
              ["regions", "Unidades e setores"],
              ["responses", "Respostas"],
            ].map(([key, label]) => (
              <button
                key={key}
                aria-current={tab === key ? "page" : undefined}
                className={tab === key ? "active" : ""}
                onClick={() => setTab(key)}
              >
                {label}
              </button>
            ))}
          </nav>
          {(tab === "overview" || tab === "regions") &&
            d.organization.missingContext > 0 && (
              <p className="ref-context-note">
                {d.organization.missingContext} pesquisas concluídas sem unidade
                ou setor. Complete os dados nos detalhes da pesquisa.
              </p>
            )}
          {tab === "overview" && (
            <>
              <section className="bi-kpis" aria-label="Indicadores da pesquisa">
                {[
                  {
                    label: "Convites enviados",
                    value: String(d.sent),
                    note: "Envios confirmados",
                    icon: Send,
                  },
                  {
                    label: "Pesquisas concluídas",
                    value: String(d.completed),
                    note: `${d.answered} pessoas iniciaram`,
                    icon: FileText,
                  },
                  {
                    label: "Participação",
                    value: pct(d.participation),
                    note: `${d.completed} de ${d.sent}`,
                    icon: Users,
                  },
                  {
                    label: language.topLabel,
                    value: reasonLabel(
                      d.organization.main.find((r) => r.count)?.label ||
                        "Sem classificação",
                    ),
                    note: d.organization.mainBase
                      ? `${d.organization.main[0].count} de ${d.organization.mainBase} · ${pct((d.organization.main[0].count / d.organization.mainBase) * 100)}`
                      : "Aguardando respostas",
                    icon: ChartNoAxesColumnIncreasing,
                  },
                ].map(({ label, value, note, icon: Icon }, i) => (
                  <button
                    key={label}
                    className={
                      "bi-kpi " +
                      (i === 2 ? "accent" : i === 3 ? "ref-top-reason" : "")
                    }
                    onClick={() =>
                      i === 3
                        ? drilldown(d.organization.main[0]?.label)
                        : i === 1
                          ? drilldown()
                          : explore()
                    }
                  >
                    <span className="pa-kpi-icon">
                      <Icon />
                    </span>
                    <div>
                      <span>{label}</span>
                      <strong>{value}</strong>
                      <small>{note}</small>
                    </div>
                    {i === 2 && (
                      <svg
                        className="pa-participation-ring"
                        viewBox="0 0 64 64"
                        aria-hidden="true"
                      >
                        <circle
                          cx="32"
                          cy="32"
                          r="25"
                          fill="none"
                          stroke="#ffffff30"
                          strokeWidth="9"
                        />
                        <circle
                          cx="32"
                          cy="32"
                          r="25"
                          fill="none"
                          stroke="white"
                          strokeWidth="9"
                          strokeLinecap="round"
                          strokeDasharray={`${Math.min(100, Math.max(0, d.participation)) * 1.5708} 157.08`}
                          transform="rotate(-90 32 32)"
                        />
                      </svg>
                    )}
                  </button>
                ))}
              </section>
              <p className="bi-interpretation-note">{language.contextNote}</p>
              <ExecutiveSummary
                summary={d.executiveSummary}
                busy={busy}
                onExplore={(ids, title) => {
                  explore();
                  setChartSelection(true);
                  setSummarySelection({ ids, title });
                }}
              />
              <ReferenceOverview d={d} explore={drilldown} />
              <SeparationTypes
                d={d}
                onSelectSector={(sector, separationType) =>
                  setFilters({
                    ...filters,
                    sector,
                    ...(separationType ? { separationType } : {}),
                  })
                }
                onSelect={(separationType) =>
                  setFilters({
                    ...filters,
                    separationType:
                      filters.separationType === separationType
                        ? undefined
                        : separationType,
                  })
                }
              />
              <section className="bi-card bi-suggestions-card">
                <ChartMenu
                  title="O que as pessoas sugerem?"
                  onExplore={() => drilldown()}
                />
                <div className="bi-card-heading">
                  <div>
                    <span className="bi-overline">IDEIAS DE MELHORIA</span>
                    <h2>O que as pessoas sugerem?</h2>
                    <p className="bi-base">
                      Respostas à pergunta 3 · Base: {d.suggestionBase ?? 0}{" "}
                      relatos
                    </p>
                  </div>
                  <span className="bi-exploratory">Exploratório</span>
                </div>
                {d.suggestions?.length ? (
                  <ResponsiveContainer
                    width="100%"
                    height={Math.max(
                      180,
                      Math.min(420, d.suggestions.length * 42 + 36),
                    )}
                    onResize={(width) => setSuggestionWidth(width)}
                  >
                    <BarChart
                      data={d.suggestions}
                      layout="vertical"
                      margin={{ top: 8, right: 32, left: 0, bottom: 4 }}
                    >
                      <CartesianGrid
                        horizontal={false}
                        stroke="#e8edf4"
                        strokeDasharray="3 3"
                      />
                      <XAxis
                        type="number"
                        allowDecimals={false}
                        axisLine={false}
                        tickLine={false}
                        tick={{ fontSize: 12 }}
                      />
                      <YAxis
                        type="category"
                        dataKey="label"
                        width={suggestionWidth < 480 ? 115 : 190}
                        axisLine={false}
                        tickLine={false}
                        tick={{ fontSize: suggestionWidth < 480 ? 12 : 13 }}
                      />
                      <Tooltip />
                      <Bar
                        dataKey="count"
                        name="Relatos"
                        fill={peoplePalette[0]}
                        isAnimationActive={false}
                        radius={[0, 5, 5, 0]}
                        maxBarSize={24}
                        onClick={(entry) =>
                          exploreSuggestion(String(entry.payload?.label || ""))
                        }
                      >
                        {d.suggestions.map((row, index) => (
                          <Cell
                            key={row.label}
                            fill={peoplePalette[index ? 1 : 0]}
                          />
                        ))}
                        <LabelList
                          dataKey="count"
                          position="right"
                          fontSize={12}
                        />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="bi-chart-empty">
                    <Lightbulb size={26} />
                    <h3>Ainda não há sugestões em texto</h3>
                    <p>
                      As respostas à pergunta 3 aparecerão aqui quando houver
                      relatos suficientes.
                    </p>
                  </div>
                )}

                <p className="bi-method-note">
                  Agrupamento exploratório por palavras-chave nas sugestões; uma
                  pesquisa pode aparecer em mais de um tema. Clique em uma barra
                  para ler os relatos correspondentes.
                </p>
              </section>
              {compare && (
                <section className="ref-panel bi-comparison">
                  <h2>Comparação com o período anterior</h2>
                  <p>
                    {previous
                      ? `${d.sent} envios no período atual · ${previous.sent} no período anterior (${previous.from} a ${previous.to}). Participação: ${delta === null ? "sem base para comparação" : (delta >= 0 ? "+" : "") + delta.toFixed(1) + " p.p."}.`
                      : "Defina início e fim para comparar períodos de mesma duração."}
                  </p>
                </section>
              )}
            </>
          )}
          {tab === "regions" && <ReferenceRegions d={d} explore={drilldown} />}
          {tab === "themes" && (
            <>
              <div className="bi-section-title">
                <div>
                  <span className="bi-overline">AMPLIE A LEITURA</span>
                  <h2>Quais assuntos aparecem com mais frequência?</h2>
                </div>
              </div>
              <div className="bi-main-grid">
                <section className="bi-card">
                  <div className="bi-card-heading">
                    <div>
                      <ChartMenu
                        title="Assuntos declarados"
                        onExplore={() => explore()}
                      />
                      <h2>Assuntos declarados</h2>
                      <p className="bi-base">
                        Principal + adicional · Base: {d.classifiedBase}{" "}
                        pesquisas com alguma categoria
                      </p>
                    </div>
                  </div>

                  <p className="bi-method-note">
                    Cada pesquisa conta uma vez por assunto, mesmo que ele
                    apareça nas duas respostas. A soma pode ultrapassar 100%.
                  </p>
                  <div className="bi-subjects">
                    {d.mentions.map((r, i) => (
                      <button key={r.label} onClick={() => explore(r.label)}>
                        <span className="bi-subject-n">
                          {String(i + 1).padStart(2, "0")}
                        </span>
                        <div>
                          <span>{r.label}</span>
                          <div className="bi-funnel-track">
                            <i
                              style={{
                                width:
                                  (d.classifiedBase
                                    ? (r.count / d.classifiedBase) * 100
                                    : 0) + "%",
                              }}
                            />
                          </div>
                          <small>
                            {r.main} principal · {r.additional} adicional
                          </small>
                        </div>
                        <strong>
                          {r.count}
                          <small>
                            {pct(
                              d.classifiedBase
                                ? (r.count / d.classifiedBase) * 100
                                : 0,
                            )}
                          </small>
                        </strong>
                        <ChevronRight size={15} />
                      </button>
                    ))}
                  </div>
                </section>
                <section className="bi-card">
                  <div className="bi-card-heading">
                    <div>
                      <ChartMenu
                        title="Temas nos textos livres"
                        onExplore={() => explore()}
                      />
                      <h2>Temas nos textos livres</h2>
                      <p className="bi-base">
                        Base: {d.textualBase} pesquisas com texto livre
                      </p>
                    </div>
                    <span className="bi-exploratory">Exploratório</span>
                  </div>
                  <div className="bi-theme-cards">
                    {d.themes.length ? (
                      d.themes.map((t) => (
                        <button
                          key={t.label}
                          onClick={() => explore("", t.label)}
                        >
                          <span>{t.label}</span>
                          <strong>
                            {t.count}
                            <small>pesquisas com menção</small>
                          </strong>
                          <div className="bi-funnel-track">
                            <i
                              style={{
                                width:
                                  (d.textualBase
                                    ? (t.count / d.textualBase) * 100
                                    : 0) + "%",
                              }}
                            />
                          </div>
                          <small>
                            {pct(
                              d.textualBase
                                ? (t.count / d.textualBase) * 100
                                : 0,
                            )}{" "}
                            da base com texto
                          </small>
                        </button>
                      ))
                    ) : (
                      <div className="bi-chart-empty">
                        <Search size={26} />
                        <h3>Ainda não há temas identificados</h3>
                        <p>
                          Textos livres serão agrupados por menções a assuntos
                          conhecidos.
                        </p>
                      </div>
                    )}
                  </div>

                  <p className="bi-method-note">
                    <Info size={14} />
                    Palavras-chave nas três respostas; uma contagem por
                    pesquisa. Uma menção pode ser negada ou aparecer em outro
                    contexto. Não mede sentimento, não confirma motivo e não
                    altera a classificação declarada.
                  </p>
                </section>
              </div>
              <section className="bi-other">
                <div>
                  <span className="bi-overline">ALÉM DAS CATEGORIAS</span>
                  <h2>O que existe por trás de “Outro motivo”?</h2>
                  <p>
                    Não deixe essa opção virar um ponto cego. Explore os textos
                    e identifique o que precisa de uma leitura mais próxima do
                    RH.
                  </p>
                  <div className="bi-other-numbers">
                    <strong>
                      {d.other.count}
                      <span>pesquisas em “Outro motivo”</span>
                    </strong>
                    <strong>
                      {d.other.unmapped}
                      <span>sem tema textual identificado</span>
                    </strong>
                  </div>
                  <button
                    className="bi-export-primary"
                    disabled={!d.other.count}
                    onClick={() => explore("Outro motivo")}
                  >
                    Ler relatos de “Outro motivo” <ArrowUpRight size={15} />
                  </button>
                </div>
                <div className="bi-other-topics">
                  <span>TEMAS MENCIONADOS NESSE GRUPO</span>
                  {d.other.themes.length ? (
                    d.other.themes.map((t) => (
                      <button
                        key={t.label}
                        onClick={() => {
                          explore("Outro motivo", t.label);
                        }}
                      >
                        <span>{t.label}</span>
                        <strong>{t.count}</strong>
                        <ChevronRight size={14} />
                      </button>
                    ))
                  ) : (
                    <p>
                      {d.other.count
                        ? "Os relatos ainda não têm temas reconhecidos pelas regras. Abra as respostas originais para investigar."
                        : "Ainda não há pesquisas classificadas como “Outro motivo” neste período."}
                    </p>
                  )}
                  <small>
                    Base: {d.other.count} pesquisas. Temas exploratórios podem
                    se sobrepor.
                  </small>
                </div>
              </section>
            </>
          )}
          {tab === "responses" && (
            <section className="bi-card bi-responses">
              <div className="pa-responses-heading">
                <div>
                  <h2>Respostas e relatos</h2>
                  <p>
                    Veja os motivos, leia as sugestões e abra os detalhes de
                    cada pesquisa.
                  </p>
                </div>
                <span className="pa-responses-total">
                  <MessageSquare size={18} />
                  {matchingRecords.length} pesquisas
                </span>
              </div>
              <div
                className="pa-response-summary"
                aria-label="Resumo dos relatos"
              >
                {[
                  {
                    label: "Pesquisas no recorte",
                    value: matchingRecords.length,
                    icon: MessageSquare,
                  },
                  {
                    label: "Concluídas",
                    value: statusCounts[1].count,
                    icon: CircleCheck,
                  },
                  {
                    label: "Aguardando resposta",
                    value: statusCounts[2].count,
                    icon: Clock3,
                  },
                  {
                    label: "Classificação sinalizada",
                    value: matchingRecords.filter((r) => r.review).length,
                    icon: TriangleAlert,
                  },
                ].map(({ label, value, icon: Icon }) => (
                  <div key={label}>
                    <span>
                      <Icon size={19} />
                    </span>
                    <div>
                      <strong>{value}</strong>
                      <small>{label}</small>
                    </div>
                  </div>
                ))}
              </div>
              <div className="pa-response-tools">
                <div className="bi-response-search">
                  <Search size={18} />
                  <input
                    aria-label="Buscar nas respostas"
                    placeholder="Busque por nome, setor ou trecho de uma resposta"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </div>
                <button
                  className="bi-clear"
                  disabled={!responseHasFilters}
                  onClick={clearResponseFilters}
                >
                  Limpar filtros dos relatos
                </button>
              </div>
              <div className="bi-response-filters">
                <label>
                  Motivo declarado
                  <select
                    aria-label="Filtrar por motivo"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  >
                    <option value="">Todos os motivos</option>
                    {d.main.map((c) => (
                      <option key={c.label}>{c.label}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Tema textual
                  <select
                    aria-label="Filtrar por tema"
                    value={theme}
                    onChange={(e) => setTheme(e.target.value)}
                  >
                    <option value="">Todos os temas</option>
                    {d.themes.map((c) => (
                      <option key={c.label}>{c.label}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Tema da sugestão
                  <select
                    aria-label="Filtrar por tema da sugestão"
                    value={suggestionTheme}
                    onChange={(e) => setSuggestionTheme(e.target.value)}
                  >
                    <option value="">Todos os temas</option>
                    {(d.suggestions || []).map((item) => (
                      <option key={item.label}>{item.label}</option>
                    ))}
                  </select>
                </label>
                <label className="bi-review-toggle">
                  <input
                    type="checkbox"
                    checked={onlyReview}
                    onChange={(e) => setOnlyReview(e.target.checked)}
                  />
                  Classificação sinalizada
                </label>
              </div>
              <div
                className="pa-response-status-tabs"
                role="group"
                aria-label="Filtrar relatos por andamento"
              >
                {statusCounts.map((status) => (
                  <button
                    key={status.value}
                    aria-pressed={responseStatus === status.value}
                    onClick={() => setResponseStatus(status.value)}
                  >
                    {status.label}
                    <span>{status.count}</span>
                  </button>
                ))}
              </div>
              <div className="pa-response-results" role="status">
                <strong>
                  {records.length}{" "}
                  {records.length === 1
                    ? "pesquisa encontrada"
                    : "pesquisas encontradas"}
                </strong>
                <span>
                  Clique em um cartão para ver a conversa e os detalhes.
                </span>
              </div>
              {summarySelection && (
                <div className="pa-summary-selection" role="status">
                  Relatos de apoio: {summarySelection.title}{" "}
                  <button
                    type="button"
                    onClick={() => {
                      setSummarySelection(null);
                      setChartSelection(false);
                    }}
                  >
                    Limpar destaque
                  </button>
                </div>
              )}
              <p className="bi-method-note">
                {chartSelection &&
                  `Recorte do gráfico: pesquisas concluídas${chartReason === "any" ? "" : ` e motivo ${chartReason === "additional" ? "adicional" : "principal"}`}. `}
                {suggestionTheme && `Tema de sugestão: ${suggestionTheme}. `}
                {drillTenure && `Tempo de empresa: ${drillTenure}. `}O recorte
                filtra somente os relatos. As exportações seguem os filtros
                gerais do dashboard.
              </p>
              <div className="pa-response-list">
                {records.slice((page - 1) * 10, page * 10).map((r) => (
                  <ResponseCard key={r.id} record={r} onOpen={onOpen} />
                ))}
              </div>
              {!records.length && (
                <div className="bi-chart-empty">
                  <Search size={25} />
                  <h3>Nenhuma resposta nesse recorte</h3>
                  <p>
                    Experimente outro nome, motivo ou andamento para encontrar
                    os relatos.
                  </p>
                  {responseHasFilters && (
                    <button className="bi-clear" onClick={clearResponseFilters}>
                      Limpar filtros dos relatos
                    </button>
                  )}
                </div>
              )}
              <div className="bi-pagination">
                <span>
                  {records.length} pesquisas · página {page} de{" "}
                  {Math.max(1, Math.ceil(records.length / 10))}
                </span>
                <button disabled={page <= 1} onClick={() => setPage(page - 1)}>
                  Anterior
                </button>
                <button
                  disabled={page >= Math.ceil(records.length / 10)}
                  onClick={() => setPage(page + 1)}
                >
                  Próxima
                </button>
              </div>
            </section>
          )}
          <footer className="ref-dashboard-footer">
            <span>
              {mode === "demo" ? "Base demonstrativa. " : ""}Os resultados
              representam quem respondeu à pesquisa. Atualização:{" "}
              {date(d.updatedAt)}.
            </span>
            <button onClick={() => explore()}>
              Ver respostas <ArrowRight size={13} />
            </button>
            <button onClick={() => explore("", "", true)}>
              Ver sinalizadas ({d.review})
            </button>
          </footer>
        </>
      )}
    </div>
  );
}
