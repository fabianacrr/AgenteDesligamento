import { OrganizationFields } from "./OrganizationFields";
import type { Organization, DashboardFilters } from "../server/organization";
import React, {
  useState,
  useEffect,
  useCallback,
  useRef,
  lazy,
  Suspense,
} from "react";
import { createRoot } from "react-dom/client";
import {
  Send,
  ChartNoAxesCombined,
  Settings,
  LogOut,
  ArrowUpRight,
  Check,
  MessageSquare,
  Search,
  X,
  RefreshCw,
  ShieldCheck,
  ChevronRight,
  Users,
  Clock,
  CheckCheck,
  TriangleAlert,
  Menu,
  ChevronLeft,
  Info,
  SlidersHorizontal,
  CircleHelp,
} from "lucide-react";
import "./style.css";
import "./shell.css";
import "./surveys.css";
import magnumLogo from "./assets/magnum-logo.svg";
const Dashboard = lazy(() =>
  import("./dashboard/Dashboard").then((m) => ({ default: m.Dashboard })),
);
const categories = [
  "Salário e benefícios",
  "Liderança",
  "Crescimento profissional",
  "Jornada ou carga de trabalho",
  "Ambiente de trabalho",
  "Motivos pessoais",
  "Outro motivo",
];
async function api(url: string, body?: unknown, method = "POST") {
  const r = await fetch("/api" + url, {
    credentials: "same-origin",
    ...(body !== undefined
      ? {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const d = await r.json();
  if (!r.ok) {
    if (r.status === 401 && url !== "/login")
      window.dispatchEvent(new Event("session-expired"));
    throw Error(d.error || "Não foi possível concluir.");
  }
  return d;
}
const date = (s?: string) =>
  s
    ? new Date(s).toLocaleString("pt-BR", {
        dateStyle: "short",
        timeStyle: "short",
      })
    : "—";
function Badge({
  children,
  tone = "",
}: {
  children: React.ReactNode;
  tone?: string;
}) {
  return (
    <span className={"badge " + tone}>
      <i />
      {children}
    </span>
  );
}
function App() {
  const dashboardRequest = useRef(0);
  const resendKeys = useRef(new Map<string, string>());
  const [dashboardFilters, setDashboardFilters] = useState<DashboardFilters>(
    {},
  );
  const [organization, setOrganization] = useState<Organization>({});
  const [session, setSession] = useState<any>(null),
    [checking, setChecking] = useState(true),
    [page, setPage] = useState("Enviar pesquisa"),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [surveys, setSurveys] = useState<any[]>([]),
    [search, setSearch] = useState(""),
    [detail, setDetail] = useState<any>(null),
    [settings, setSettings] = useState<any>(null),
    [dashboard, setDashboard] = useState<any>(null),
    [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [name, setName] = useState(""),
    [phone, setPhone] = useState(""),
    [again, setAgain] = useState(false),
    [requestKey, setRequestKey] = useState(crypto.randomUUID()),
    [reply, setReply] = useState(""),
    [mobile, setMobile] = useState(false);
  const [historyStatus, setHistoryStatus] = useState("todas");
  const [historyPeriod, setHistoryPeriod] = useState("all");
  const [sendFilter, setSendFilter] = useState("all");
  const [showFilters, setShowFilters] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [historyPage, setHistoryPage] = useState(1);
  useEffect(
    () => setHistoryPage(1),
    [search, historyStatus, historyPeriod, sendFilter],
  );
  const [connection, setConnection] = useState<{
    status: string;
    connected: boolean;
  } | null>(null);
  useEffect(() => {
    api("/session")
      .then(setSession)
      .catch(() => {})
      .finally(() => setChecking(false));
    const expired = () => setSession(null);
    window.addEventListener("session-expired", expired);
    return () => window.removeEventListener("session-expired", expired);
  }, []);
  useEffect(() => {
    if (!session) return;
    let active = true;
    const update = async () => {
      try {
        const value = await api("/whatsapp/status");
        if (active) setConnection(value);
      } catch {
        if (active) setConnection({ status: "indisponível", connected: false });
      }
    };
    void update();
    const timer = setInterval(() => void update(), 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [session]);
  const refresh = useCallback(
    async (force = false) => {
      if (!session) return;
      try {
        if (page === "Enviar pesquisa") setSurveys(await api("/surveys"));
        if (page === "Configurações") setSettings(await api("/settings"));
        if (page === "Dashboard") {
          const sequence = ++dashboardRequest.current;
          const result = await api(
            `/dashboard?${new URLSearchParams({ ...dashboardFilters, ...(from ? { from } : {}), ...(to ? { to } : {}), ...(force ? { fresh: "1" } : {}) })}`,
          );
          if (sequence === dashboardRequest.current) setDashboard(result);
        }
      } catch (e) {
        setError((e as Error).message);
      }
    },
    [session, page, from, to, dashboardFilters],
  );
  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 15000);
    return () => clearInterval(timer);
  }, [refresh]);
  useEffect(() => {
    if (!detail) return;
    const previous = document.activeElement as HTMLElement | null;
    const modal = document.querySelector<HTMLElement>(".modal");
    modal?.querySelector<HTMLElement>("button")?.focus();
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDetail(null);
      if (event.key === "Tab" && modal) {
        const items = Array.from(
          modal.querySelectorAll<HTMLElement>(
            "button:not(:disabled),input,select,textarea",
          ),
        ).filter((el) => el.offsetParent !== null);
        const first = items[0],
          last = items.at(-1);
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", handler);
    return () => {
      document.removeEventListener("keydown", handler);
      previous?.focus();
    };
  }, [detail?.id]);
  async function act(fn: () => Promise<void>) {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function open(id: string) {
    await act(async () =>
      setDetail(
        await api(
          "/surveys/" + id,
        ),
      ),
    );
  }
  if (checking)
    return <main className="loading">Carregando Escuta de Saída…</main>;
  if (!session)
    return (
      <main className="login">
        <div className="login-art">
          <div className="wordmark">Magnum Tires</div>
          <div>
            <span className="eyebrow">PESSOAS EM PRIMEIRO LUGAR</span>
            <h1>
              Toda saída tem
              <br />
              algo a ensinar.
            </h1>
            <p>
              Escutar experiências.
              <br />
              Transformar aprendizados em evolução.
            </p>
          </div>
          <small>ESCUTA DE SAÍDA · ACESSO RESTRITO AO RH</small>
        </div>
        <form
          className="login-form"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void act(async () => {
              await api("/login", {
                user: f.get("user"),
                password: f.get("password"),
              });
              setSession(await api("/session"));
            });
          }}
        >
          <span className="eyebrow red">MAGNUM TIRES / RECURSOS HUMANOS</span>
          <h2>Bem-vinda à Escuta de Saída</h2>
          <p>
            Acesse para enviar pesquisas e acompanhar o que podemos melhorar.
          </p>
          <label>
            Usuário
            <input name="user" autoComplete="username" required />
          </label>
          <label>
            Senha
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
          </label>
          {error && (
            <div role="alert" className="alert error">
              {error}
            </div>
          )}
          <button disabled={busy} className="primary">
            {busy ? "Entrando…" : "Entrar no painel"}
            <ArrowUpRight size={18} />
          </button>
          <div className="confidential">
            <ShieldCheck size={17} /> Ambiente confidencial · RH autorizado
          </div>
        </form>
      </main>
    );
  const nav = [
    { label: "Enviar pesquisa", icon: Send },
    { label: "Dashboard", icon: ChartNoAxesCombined },
    ...(page === "Dashboard"
      ? [{ label: "Respostas", icon: MessageSquare }]
      : []),
    { label: "Configurações", icon: Settings },
  ];
  const periodSurveys = surveys.filter(
    (s) =>
      historyPeriod === "all" ||
      new Date(s.sentAt || s.createdAt).getTime() >=
        Date.now() - Number(historyPeriod) * 86400000,
  );
  const statusTabs = [
    ["todas", "Todas"],
    ["aguardando", "Aguardando"],
    ["em andamento", "Em andamento"],
    ["concluída", "Concluídas"],
  ];
  const visible = periodSurveys.filter((s) => {
    const query = search.trim().toLocaleLowerCase("pt-BR");
    const digits = query.replace(/\D/g, "");
    return (
      (!query ||
        s.name.toLocaleLowerCase("pt-BR").includes(query) ||
        (digits.length > 0 && s.phone.replace(/\D/g, "").includes(digits))) &&
      (historyStatus === "todas" || s.status === historyStatus) &&
      (sendFilter === "all" || s.sendStatus === sendFilter)
    );
  });
  const pageCount = Math.max(1, Math.ceil(visible.length / 8));
  const currentPage = Math.min(historyPage, pageCount);
  const pageRows = visible.slice((currentPage - 1) * 8, currentPage * 8);
  const organizationSuggestions = {
    region: [...new Set(surveys.map((s) => s.region).filter(Boolean))].sort(),
    sector: [...new Set(surveys.map((s) => s.sector).filter(Boolean))].sort(),
  };
  const shownError = error ? (
    <div className="alert error" role="alert">
      <TriangleAlert size={18} />
      {error}
      <button aria-label="Fechar aviso" onClick={() => setError("")}>
        <X size={16} />
      </button>
    </div>
  ) : null;
  return (
    <div
      className={
        "shell " +
        (page === "Dashboard"
          ? "dashboard-shell"
          : page === "Enviar pesquisa"
            ? "surveys-shell"
            : "")
      }
    >
      <header className="topbar app-header">
        <button
          className="mobile-menu"
          aria-label="Abrir menu"
          onClick={() => setMobile(!mobile)}
        >
          <Menu />
        </button>
        <div className="header-brand" aria-label="Magnum Tires">
          <img
            className="header-brand-logo"
            src={magnumLogo}
            alt="Magnum Tires"
          />
        </div>
        <span className="header-divider" />
        <span className="header-portal">Portal do RH</span>
        <div className="header-actions">
          <span
            className={
              "header-whatsapp " +
              (connection?.connected && !session.demo ? "connected" : "")
            }
            aria-live="polite"
          >
            <i />
            {session.demo
              ? "WhatsApp demonstração"
              : connection?.connected
                ? "WhatsApp conectado"
                : !connection
                  ? "Verificando WhatsApp"
                  : "WhatsApp desconectado"}
          </span>
          <button
            className="header-help"
            aria-label="Ajuda"
            title="Ajuda"
            onClick={() => {
              setPage("Enviar pesquisa");
              setShowHelp(true);
              setMobile(false);
            }}
          >
            <CircleHelp size={17} />
          </button>
          <span className="header-user" title="Recursos Humanos">
            RH
          </span>
          <button
            className="header-logout"
            aria-label="Sair"
            title="Sair"
            onClick={() =>
              void act(async () => {
                await api("/logout", {});
                setSession(null);
                setDetail(null);
              })
            }
          >
            <LogOut size={15} />
          </button>
        </div>
      </header>
      <aside className={mobile ? "sidebar open" : "sidebar"}>
        <span className="nav-label">MENU</span>
        <nav>
          {nav.map(({ label, icon: Icon }) => (
            <button
              key={label}
              className={page === label ? "active" : ""}
              onClick={() => {
                if (label === "Respostas") {
                  window.dispatchEvent(new Event("dashboard-responses"));
                  setMobile(false);
                  return;
                }
                setPage(label);
                setError("");
                setMobile(false);
              }}
            >
              <Icon size={19} />
              {label}
              <ChevronRight size={15} />
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="privacy">
            <ShieldCheck size={19} />
            <div>
              Escuta com responsabilidade
              <small>Respostas identificadas e confidenciais.</small>
            </div>
          </div>
          <div className="profile">
            <span className="avatar">RH</span>
            <div>
              Recursos Humanos<small>Acesso autorizado</small>
            </div>
            <button
              aria-label="Sair"
              title="Sair"
              onClick={() =>
                void act(async () => {
                  await api("/logout", {});
                  setSession(null);
                  setDetail(null);
                })
              }
            >
              <LogOut size={18} />
            </button>
          </div>
        </div>
      </aside>
      <div className="workspace">
        {session.demo && (
          <div className="demo-banner">
            MODO DE DEMONSTRAÇÃO · Dados fictícios separados · Nenhuma mensagem
            real é enviada
          </div>
        )}
        {session.local && (
          <div className="demo-banner" role="status">
            TESTE LOCAL · WhatsApp real: mensagens podem ser enviadas · Dados
            salvos neste servidor, sem Google Sheets
          </div>
        )}
        <main
          className={
            "main " +
            (page === "Dashboard"
              ? "dashboard-page"
              : page === "Enviar pesquisa"
                ? "surveys-page"
                : "")
          }
        >
          <div className="page-heading">
            <div>
              <span className="eyebrow">ESCUTA DE SAÍDA</span>
              <h1>
                {page === "Enviar pesquisa"
                  ? "Pesquisas de saída"
                  : page === "Dashboard"
                    ? "Inteligência da escuta."
                    : "Tudo pronto para escutar."}
              </h1>
              <p>
                {page === "Enviar pesquisa"
                  ? "Envie convites e acompanhe as respostas em um só lugar."
                  : page === "Dashboard"
                    ? "Entenda os motivos das saídas e transforme relatos em ações."
                    : "Gerencie a conexão do WhatsApp e a apresentação da pesquisa."}
              </p>
            </div>
            {page === "Dashboard" ? (
              <span
                className={
                  "connection-pill " +
                  (session.demo
                    ? "demo"
                    : connection?.connected
                      ? "connected"
                      : "offline")
                }
                aria-live="polite"
                title={connection?.status || "Consultando estado do WhatsApp"}
              >
                <i />
                {session.demo
                  ? "Demonstração"
                  : connection?.connected
                    ? "Conectado"
                    : !connection
                      ? "Verificando…"
                      : connection.status === "conectando"
                        ? "Conectando…"
                        : connection.status === "aguardando QR Code"
                          ? "Aguardando QR"
                          : connection.status === "indisponível"
                            ? "Conexão indisponível"
                            : "Desconectado"}
              </span>
            ) : (
              <span className="heading-icon">
                {page === "Enviar pesquisa" ? (
                  <MessageSquare size={28} />
                ) : page === "Dashboard" ? (
                  <ChartNoAxesCombined size={28} />
                ) : (
                  <Settings size={28} />
                )}
              </span>
            )}
          </div>
          {shownError}
          {notice && (
            <div className="alert success" role="status">
              <Check size={18} />
              {notice}
            </div>
          )}
          {page === "Enviar pesquisa" && (
            <>
              <section className="send-grid">
                <div className="card send-card">
                  <div className="section-head">
                    <div>
                      <h2>Novo convite</h2>
                    </div>
                    <button
                      className="help-toggle"
                      aria-expanded={showHelp}
                      aria-controls="survey-help"
                      onClick={() => setShowHelp(!showHelp)}
                    >
                      Como funciona <ChevronRight size={16} />
                    </button>
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void act(async () => {
                        const result = await api("/surveys", {
                          name,
                          phone,
                          key: requestKey,
                          again,
                          context: organization,
                        });
                        await refresh();
                        setRequestKey(crypto.randomUUID());
                        if (result.sendStatus === "enviada") {
                          setName("");
                          setPhone("");
                          setAgain(false);
                          setOrganization({});
                          setNotice(
                            "Mensagem enviada ao WhatsApp. A entrega e a leitura não estão confirmadas.",
                          );
                        } else
                          setError(
                            "Envio " +
                              result.sendStatus +
                              ". Confira os detalhes antes de tentar novamente.",
                          );
                      });
                    }}
                  >
                    <label>
                      Nome da pessoa
                      <input
                        placeholder="Digite o nome completo"
                        autoComplete="name"
                        value={name}
                        onChange={(e) => {
                          setName(e.target.value);
                          setRequestKey(crypto.randomUUID());
                        }}
                        required
                        minLength={2}
                        maxLength={100}
                      />
                    </label>
                    <label>
                      WhatsApp com DDD
                      <div className="phone-input">
                        <span>+55</span>
                        <input
                          aria-label="WhatsApp com DDD"
                          placeholder="(81) 99999-9999"
                          type="tel"
                          autoComplete="tel-national"
                          value={phone}
                          onChange={(e) => {
                            setPhone(e.target.value);
                            setRequestKey(crypto.randomUUID());
                          }}
                          required
                        />
                      </div>
                    </label>
                    <div className="organization-entry">
                      <OrganizationFields
                        fields={["region", "sector"]}
                        suggestions={organizationSuggestions}
                        value={organization}
                        onChange={(value) => {
                          setOrganization(value);
                          setRequestKey(crypto.randomUUID());
                        }}
                      />
                    </div>
                    <details className="organization-details">
                      <summary>
                        Outros dados para análise (unidade e tempo de empresa)
                      </summary>
                      <OrganizationFields
                        fields={["unit", "hiredAt", "exitDate"]}
                        suggestions={organizationSuggestions}
                        value={organization}
                        onChange={(value) => {
                          setOrganization(value);
                          setRequestKey(crypto.randomUUID());
                        }}
                      />
                    </details>
                    {again && (
                      <div className="alert">
                        Nova pesquisa explicitamente selecionada. O histórico
                        será preservado.
                      </div>
                    )}
                    <button className="primary" disabled={busy}>
                      <Send size={17} />
                      {busy ? "Confirmando envio…" : "Enviar convite"}
                      <ArrowUpRight size={17} />
                    </button>
                  </form>
                </div>
                <div className="how-card" id="survey-help" hidden={!showHelp}>
                  <span className="eyebrow">
                    SIMPLES PARA VOCÊ. LEVE PARA QUEM RESPONDE.
                  </span>
                  <h2>
                    Uma conversa curta.
                    <br />
                    Uma escuta que faz diferença.
                  </h2>
                  <div className="steps">
                    {[
                      [
                        "01",
                        "Envie o convite",
                        "A apresentação e a primeira pergunta chegam pelo WhatsApp.",
                      ],
                      [
                        "02",
                        "Dê espaço para a resposta",
                        "São três perguntas, uma por vez. A participação é opcional.",
                      ],
                      [
                        "03",
                        "Transforme em melhorias",
                        "Acompanhe os motivos e as respostas no dashboard.",
                      ],
                    ].map(([n, t, p]) => (
                      <div key={n}>
                        <span>{n}</span>
                        <div>
                          <h3>{t}</h3>
                          <p>{p}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="how-footer">
                    <MessageSquare size={17} /> Cada resposta é uma oportunidade
                    de evoluir.
                  </div>
                </div>
              </section>
              <section className="card history">
                <div className="history-header">
                  <div>
                    <h2>
                      Histórico de pesquisas{" "}
                      <span className="count">{surveys.length}</span>
                    </h2>
                  </div>
                  <div className="history-tools">
                    <div className="search">
                      <Search size={16} />
                      <input
                        aria-label="Buscar por nome ou telefone"
                        placeholder="Buscar por nome ou telefone"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                      />
                    </div>
                    <select
                      aria-label="Período das pesquisas"
                      value={historyPeriod}
                      onChange={(e) => setHistoryPeriod(e.target.value)}
                    >
                      <option value="all">Todo o período</option>
                      <option value="7">Últimos 7 dias</option>
                      <option value="30">Últimos 30 dias</option>
                      <option value="90">Últimos 90 dias</option>
                    </select>
                    <button
                      className={
                        "filter-toggle " +
                        (sendFilter !== "all" ? "selected" : "")
                      }
                      aria-expanded={showFilters}
                      aria-controls="survey-filters"
                      onClick={() => setShowFilters(!showFilters)}
                    >
                      <SlidersHorizontal size={16} /> Filtros
                      {sendFilter !== "all" ? " (1)" : ""}
                    </button>
                  </div>
                </div>
                <div
                  className="history-tabs"
                  aria-label="Andamento das pesquisas"
                >
                  {statusTabs.map(([value, label]) => (
                    <button
                      key={value}
                      aria-pressed={historyStatus === value}
                      className={historyStatus === value ? "active" : ""}
                      onClick={() => setHistoryStatus(value)}
                    >
                      {label}
                      <span>
                        {
                          periodSurveys.filter(
                            (s) => value === "todas" || s.status === value,
                          ).length
                        }
                      </span>
                    </button>
                  ))}
                </div>
                {showFilters && (
                  <div className="history-filters" id="survey-filters">
                    <label>
                      Status do envio
                      <select
                        value={sendFilter}
                        onChange={(e) => setSendFilter(e.target.value)}
                      >
                        <option value="all">Todos os envios</option>
                        <option value="enviada">Enviada</option>
                        <option value="pendente">Pendente</option>
                        <option value="incerto">Incerto</option>
                        <option value="falha">Falha</option>
                      </select>
                    </label>
                    <button
                      onClick={() => {
                        setSendFilter("all");
                        setHistoryPeriod("all");
                        setHistoryStatus("todas");
                        setSearch("");
                      }}
                    >
                      Limpar filtros
                    </button>
                  </div>
                )}
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>PESSOA</th>
                        <th>REGIÃO / SETOR</th>
                        <th>ENVIADO EM</th>
                        <th>SITUAÇÃO</th>
                        <th>AÇÕES</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pageRows.map((s) => (
                        <tr key={s.id}>
                          <td>
                            <div className="person">
                              <span className="avatar">
                                {s.name.slice(0, 1).toUpperCase()}
                              </span>
                              <div>
                                <strong>{s.name}</strong>
                                <small>{s.phone}</small>
                              </div>
                            </div>
                          </td>
                          <td data-label="Região / Setor">
                            <strong>{s.region || "Não informado"}</strong>
                            <small>{s.sector || "Setor não informado"}</small>
                          </td>
                          <td data-label="Envio">
                            {date(s.sentAt || s.createdAt)}
                            {!s.sentAt && (
                              <small>Criação · envio não confirmado</small>
                            )}
                          </td>
                          <td data-label="Situação">
                            <Badge
                              tone={
                                s.sendStatus === "enviada"
                                  ? "green"
                                  : s.sendStatus === "incerto" ||
                                      s.sendStatus === "falha"
                                    ? "amber"
                                    : ""
                              }
                            >
                              {s.status}
                            </Badge>
                            <div
                              className={
                                "survey-progress " +
                                (s.status === "concluída" ? "complete" : "")
                              }
                              role="progressbar"
                              aria-label={"Respostas de " + s.name}
                              aria-valuemin={0}
                              aria-valuemax={3}
                              aria-valuenow={Math.min(s.question, 3)}
                            >
                              <span
                                style={{
                                  width: `${(Math.min(s.question, 3) / 3) * 100}%`,
                                }}
                              />
                            </div>
                            <small>
                              {Math.min(s.question, 3)} de 3 respostas
                              {s.review ? " · Revisão pendente" : ""}
                            </small>
                            {s.sendStatus !== "enviada" && (
                              <small className="send-state">
                                Envio: {s.sendStatus}
                              </small>
                            )}
                          </td>
                          <td>
                            <button
                              className="text-button"
                              onClick={() => void open(s.id)}
                            >
                              Ver respostas <ArrowUpRight size={15} />
                            </button>
                            <button
                              className="text-button secondary"
                              disabled={busy}
                              onClick={() => {
                                const active = [
                                  "aguardando",
                                  "em andamento",
                                ].includes(s.status);
                                if (
                                  !window.confirm(
                                    `Enviar uma nova pesquisa para ${s.name} (${s.phone})?${active ? " A pesquisa ativa será encerrada e uma nova conversa começará." : " Se houver outra pesquisa ativa para este número, ela será encerrada."} O histórico será preservado.`,
                                  )
                                )
                                  return;
                                void act(async () => {
                                  const key =
                                    resendKeys.current.get(s.id) ||
                                    crypto.randomUUID();
                                  resendKeys.current.set(s.id, key);
                                  const result = await api(
                                    `/surveys/${s.id}/restart`,
                                    { key },
                                  );
                                  await refresh(true);
                                  if (result.sendStatus !== "enviada")
                                    throw Error(
                                      `Envio ${result.sendStatus}. Confira os detalhes da nova pesquisa antes de tentar novamente.`,
                                    );
                                  resendKeys.current.delete(s.id);
                                  setNotice(
                                    "Nova pesquisa enviada ao mesmo número. O histórico anterior foi preservado.",
                                  );
                                });
                              }}
                            >
                              Enviar novamente
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {!visible.length && (
                  <div className="empty">
                    <MessageSquare size={26} />
                    <h3>
                      {surveys.length
                        ? "Nenhuma pesquisa encontrada"
                        : "Sua primeira escuta começa aqui"}
                    </h3>
                    <p>
                      {surveys.length
                        ? "Ajuste a busca, o período ou os filtros para ver mais resultados."
                        : "Envie uma pesquisa para acompanhar as respostas neste espaço."}
                    </p>
                  </div>
                )}
                <div className="table-foot">
                  <span>
                    {visible.length
                      ? `Mostrando ${(currentPage - 1) * 8 + 1}–${Math.min(currentPage * 8, visible.length)} de ${visible.length} pesquisas`
                      : "0 pesquisas"}
                  </span>
                  <div className="history-pagination">
                    <button
                      onClick={() => void refresh()}
                      aria-label="Atualizar pesquisas"
                    >
                      <RefreshCw size={15} />
                    </button>
                    <button
                      aria-label="Página anterior"
                      disabled={currentPage === 1}
                      onClick={() => setHistoryPage(currentPage - 1)}
                    >
                      <ChevronLeft size={17} />
                    </button>
                    <span aria-live="polite">
                      {currentPage} / {pageCount}
                    </span>
                    <button
                      aria-label="Próxima página"
                      disabled={currentPage === pageCount}
                      onClick={() => setHistoryPage(currentPage + 1)}
                    >
                      <ChevronRight size={17} />
                    </button>
                  </div>
                </div>
              </section>
              <div className="survey-bottom-note">
                <Info size={18} />A participação é opcional. A pesquisa contém
                três perguntas enviadas uma por vez.
              </div>
            </>
          )}
          {page === "Dashboard" && (
            <Suspense
              fallback={<div className="empty">Preparando o dashboard…</div>}
            >
              <Dashboard
                data={dashboard}
                filters={dashboardFilters}
                setFilters={setDashboardFilters}
                from={from}
                to={to}
                setPeriod={(start, end) => {
                  setFrom(start);
                  setTo(end);
                }}
                onRefresh={() => void refresh(true)}
                onOpen={(id) => void open(id)}
                mode={
                  session.demo
                    ? "demo"
                    : session.local
                      ? "local"
                      : "real"
                }
              />
            </Suspense>
          )}
          {page === "Configurações" &&
            (settings ? (
              <div className="settings-grid">
                <section className="card chart">
                  <div className="section-head">
                    <span className="icon-tile">
                      <MessageSquare size={20} />
                    </span>
                    <div>
                      <h2>Conexão com WhatsApp</h2>
                      <p>Uma sessão para o piloto do RH.</p>
                    </div>
                  </div>
                  <Badge
                    tone={settings.whatsapp === "conectado" ? "green" : "amber"}
                  >
                    {settings.whatsapp}
                  </Badge>
                  <p>
                    Opções tocáveis no WhatsApp:{" "}
                    {settings.whatsappInteractive
                      ? "ativadas para teste"
                      : "desativadas; envio por texto"}
                    .
                  </p>
                  {settings.qr && (
                    <div className="qr">
                      <img
                        src={settings.qr}
                        alt="QR Code privado para conectar o WhatsApp"
                      />
                      <p>
                        No WhatsApp, abra Aparelhos conectados e escaneie o
                        código.
                      </p>
                    </div>
                  )}
                  <button
                    className="primary"
                    disabled={
                      busy ||
                      session.demo ||
                      settings.whatsapp === "conectando" ||
                      settings.whatsapp === "aguardando QR Code"
                    }
                    onClick={() =>
                      void act(async () => {
                        await api("/whatsapp/connect", {});
                        setNotice(
                          "Conexão iniciada. O estado será atualizado automaticamente.",
                        );
                        await refresh();
                      })
                    }
                  >
                    <RefreshCw size={17} />
                    Conectar / reconectar
                  </button>
                  <p className="muted">
                    O WPPConnect automatiza o WhatsApp Web. Backend e navegador
                    precisam permanecer ativos. Reconectar não dispara pesquisas
                    nem reenvios em massa.
                  </p>
                  <hr />
                  <h3>Armazenamento</h3>
                  <p>
                    {settings.local
                      ? "Teste local: pesquisas salvas em arquivo protegido neste servidor. Não é necessário configurar o JSON do Google. Os dados de teste não são migrados automaticamente para a planilha."
                      : settings.demo
                        ? "Demonstração: dados fictícios locais e mensagens simuladas."
                        : "Google Sheets privado, acessado apenas pelo backend."}
                  </p>
                  {settings.googleSheet?.id && (
                    <p>
                      <a
                        href={`https://docs.google.com/spreadsheets/d/${encodeURIComponent(settings.googleSheet.id)}/edit`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Abrir planilha configurada
                      </a>
                      <br />
                      {settings.googleSheet.active
                        ? "Destino das pesquisas e do histórico de mensagens do bot e da pessoa."
                        : "Destino preparado. Este modo ainda não grava no Google Sheets; configure o acesso Google e APP_MODE=real para ativar."}
                    </p>
                  )}
                  <hr />
                  <h3>Respostas em recuperação</h3>
                  <p>
                    {settings.pendingInbox} mensagens preservadas localmente
                    após falha de armazenamento. Abra a pesquisa no histórico e
                    use “Processar respostas pendentes” após restabelecer a
                    planilha.
                  </p>
                  <hr />
                  <h3>Interpretação com IA</h3>
                  <p>
                    {settings.aiConfigured
                      ? "Provedor configurado no backend."
                      : "Provedor não configurado. Textos livres serão preservados para revisão do RH; respostas numéricas continuam funcionando."}
                  </p>
                </section>
                <section className="card chart">
                  <h2>Apresentação da pesquisa</h2>
                  <p>
                    Enviada junto com a primeira pergunta. Use [Nome] para
                    personalizar. Ajuste a estimativa de duração após medir o
                    piloto.
                  </p>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void act(async () => {
                        await api(
                          "/settings",
                          { opening: settings.opening },
                          "PUT",
                        );
                        setNotice(
                          "Apresentação salva para as próximas pesquisas.",
                        );
                      });
                    }}
                  >
                    <label>
                      Mensagem inicial
                      <textarea
                        rows={10}
                        minLength={20}
                        maxLength={2000}
                        required
                        value={settings.opening}
                        onChange={(e) =>
                          setSettings({ ...settings, opening: e.target.value })
                        }
                      />
                    </label>
                    <button className="primary" disabled={busy}>
                      <Check size={17} />
                      Salvar apresentação
                    </button>
                  </form>
                  <div className="form-note">
                    <ShieldCheck size={15} /> As três perguntas são fixas.
                    Lembretes automáticos estão desativados.
                  </div>
                </section>
              </div>
            ) : (
              <div className="empty">Carregando configurações…</div>
            ))}
          <footer className="footer">
            <span>
              MAGNUM TIRES <b>·</b> Escuta de Saída
            </span>
            <span>Escutar para evoluir.</span>
          </footer>
        </main>
      </div>
      {detail && (
        <div className="modal-backdrop" onClick={() => setDetail(null)}>
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="detail-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-heading">
              <div>
                <span className="eyebrow">RESPOSTAS DA PESQUISA</span>
                <h2 id="detail-title">{detail.name}</h2>
                <p>
                  {detail.phone} · {date(detail.sentAt || detail.createdAt)}
                </p>
              </div>
              <button
                aria-label="Fechar detalhes"
                onClick={() => setDetail(null)}
              >
                <X />
              </button>
            </div>
            <Badge tone={detail.status === "concluída" ? "green" : ""}>
              {detail.status}
            </Badge>
            <details className="organization-details">
                <summary>Região, unidade, setor e datas</summary>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    void act(async () => {
                      await api(
                        `/surveys/${detail.id}/context`,
                        Object.fromEntries(
                          [
                            "region",
                            "unit",
                            "sector",
                            "hiredAt",
                            "exitDate",
                          ].map((k) => [k, f.get(k)]),
                        ),
                      );
                      setNotice("Dados organizacionais atualizados.");
                      await refresh(true);
                    });
                  }}
                >
                  <div className="organization-fields">
                    {(
                      [
                        ["region", "Região"],
                        ["unit", "Unidade"],
                        ["sector", "Setor"],
                        ["hiredAt", "Data de admissão"],
                        ["exitDate", "Data do desligamento"],
                      ] as const
                    ).map(([key, label]) => (
                      <label key={detail.id + key}>
                        {label}
                        <input
                          name={key}
                          type={
                            key === "hiredAt" || key === "exitDate"
                              ? "date"
                              : "text"
                          }
                          maxLength={key === "region" ? 80 : 100}
                          defaultValue={detail[key] || ""}
                        />
                      </label>
                    ))}
                  </div>
                  <button className="outline" disabled={busy}>
                    Salvar dados organizacionais
                  </button>
                  {notice === "Dados organizacionais atualizados." && (
                    <p role="status">{notice}</p>
                  )}
                </form>
            </details>
            {detail.review && (
              <div className="alert">
                Classificação pendente de revisão pelo RH.
              </div>
            )}
            {[
              "Motivo principal",
              "Motivo adicional",
              "O que poderia ter sido diferente?",
            ].map((label, i) => (
              <div className="answer" key={label}>
                <span>
                  {i + 1}. {label}
                </span>
                <p>{detail.answers[i] || "Aguardando resposta"}</p>
                {i < 2 && (
                  <small>
                    Classificação:{" "}
                    {(i === 0 ? detail.main : detail.additional) ||
                      "Sem classificação"}
                    {i === 1 && /^n[ãa]o$/i.test(detail.answers[i] || "")
                      ? " · Não houve outro motivo"
                      : ""}
                  </small>
                )}
              </div>
            ))}
            {detail.answers.length > 0 && (
              <form
                className="review-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  void act(async () => {
                    await api("/surveys/" + detail.id + "/review", {
                      main: f.get("main"),
                      additional: f.get("additional") || null,
                    });
                    setDetail(await api("/surveys/" + detail.id));
                    await refresh();
                    setNotice("Classificação revisada pelo RH.");
                  });
                }}
              >
                <h3>Revisão do RH</h3>
                <label>
                  Motivo principal
                  <select name="main" defaultValue={detail.main || ""} required>
                    <option value="" disabled>
                      Selecione com base na resposta
                    </option>
                    {categories.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Motivo adicional
                  <select
                    name="additional"
                    defaultValue={detail.additional || ""}
                  >
                    <option value="">Nenhum / sem classificação</option>
                    {categories.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <button disabled={busy} className="outline">
                  Salvar revisão
                </button>
              </form>
            )}
            {detail.messages
              .filter((m: any) => m.direction === "out" && m.status !== "sent")
              .map((m: any) => (
                <div className="pending" key={m.id}>
                  <h3>
                    Mensagem{" "}
                    {m.status === "uncertain" || m.status === "sending"
                      ? "com resultado incerto"
                      : "pendente de envio"}
                  </h3>
                  <p className="pre">{m.text}</p>
                  <small>
                    Confira a conversa no WhatsApp antes de agir. Não há reenvio
                    automático.
                  </small>
                  <div className="actions">
                    <button
                      className="outline"
                      disabled={busy || m.status === "sending"}
                      onClick={() => {
                        if (
                          !window.confirm(
                            "Você conferiu a conversa no WhatsApp e confirmou que esta mensagem foi enviada?",
                          )
                        )
                          return;
                        void act(async () => {
                          await api("/messages/" + m.id + "/resolve", {
                            action: "confirm",
                            confirmedUncertain: true,
                          });
                          setDetail(await api("/surveys/" + detail.id));
                          await refresh();
                        });
                      }}
                    >
                      Conferi: já foi enviada
                    </button>
                    <button
                      className="outline"
                      disabled={busy || m.status === "sending"}
                      onClick={() => {
                        if (
                          !window.confirm(
                            "Envie apenas se conferiu no WhatsApp que esta mensagem NÃO foi enviada. Um reenvio indevido pode duplicá-la. Continuar?",
                          )
                        )
                          return;
                        void act(async () => {
                          await api("/messages/" + m.id + "/resolve", {
                            action: "retry",
                            confirmedUncertain: true,
                          });
                          setDetail(await api("/surveys/" + detail.id));
                          await refresh();
                        });
                      }}
                    >
                      Conferi: enviar agora
                    </button>
                  </div>
                </div>
              ))}
            {!detail.sample &&
              ["aguardando", "em andamento"].includes(detail.status) && (
                <button
                  className="outline"
                  disabled={busy}
                  onClick={() =>
                    void act(async () => {
                      await api("/surveys/" + detail.id + "/retry-inbox", {});
                      setDetail(await api("/surveys/" + detail.id));
                      await refresh();
                    })
                  }
                >
                  Processar respostas pendentes desta pesquisa
                </button>
              )}
            {!detail.sample &&
              session.demo &&
              ["aguardando", "em andamento"].includes(detail.status) && (
                <form
                  className="demo-reply"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void act(async () => {
                      await api("/demo/" + detail.id + "/reply", {
                        text: reply,
                      });
                      setReply("");
                      setDetail(await api("/surveys/" + detail.id));
                      await refresh();
                    });
                  }}
                >
                  <h3>Simular resposta · Demonstração</h3>
                  <p>
                    Simule o toque nas opções ou digite uma resposta abaixo.
                  </p>
                  <div className="demo-choice-buttons">
                    {detail.messages
                      .filter(
                        (m: any) =>
                          m.direction === "out" &&
                          m.status === "sent" &&
                          m.interaction?.question === detail.question,
                      )
                      .at(-1)
                      ?.interaction?.choices.filter(
                        (choice: any) =>
                          choice.value !== "rh" &&
                          !choice.id.endsWith(":human"),
                      )
                      .map((choice: any) => (
                        <button
                          key={choice.id}
                          type="button"
                          className="outline"
                          disabled={busy}
                          onClick={() =>
                            void act(async () => {
                              await api("/demo/" + detail.id + "/reply", {
                                text: choice.id,
                              });
                              setDetail(await api("/surveys/" + detail.id));
                              await refresh();
                            })
                          }
                        >
                          {choice.label}
                        </button>
                      ))}
                  </div>

                  <label>
                    Resposta da pessoa
                    <input
                      value={reply}
                      onChange={(e) => setReply(e.target.value)}
                      required
                      maxLength={4000}
                      placeholder="Ex.: 1, não ou pular"
                    />
                  </label>
                  <button disabled={busy} className="primary">
                    Simular recebimento <Send size={16} />
                  </button>
                </form>
              )}
            {error && (
              <div className="alert error" role="alert">
                {error}
              </div>
            )}
            <small className="record-id">ID: {detail.id}</small>
          </section>
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
