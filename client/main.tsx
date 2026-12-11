import { whatsappOfflineMessage } from "../server/invitation-guards";
import { api, ApiError } from "./api";
import { settingsWithDefaults } from "./settings-defaults";
import { useSession } from "./useSession";
import { ConnectionUnavailable } from "./ConnectionUnavailable";
import { Login } from "./Login";
import { AccountSettings } from "./AccountSettings";
import { PhoneInput } from "./PhoneInput";
import { OrganizationFields } from "./OrganizationFields";
import { PayrollInvitations } from "./PayrollInvitations";
import { AuditHistory } from "./AuditHistory";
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
} from "lucide-react";
import "./style.css";
import "./shell.css";
import "./surveys.css";
import "./payroll.css";
import { PortalBrand } from "./PortalBrand";
const Dashboard = lazy(() =>
  import("./dashboard/Dashboard").then((m) => ({ default: m.Dashboard })),
);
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
  const [settingsFlow, setSettingsFlow] = useState("Pedido de demissão");
  const settingsOpeningKey =
    settingsFlow === "Desligamento pela empresa" ? "companyOpening" : "opening";
  const settingsPromptsKey =
    settingsFlow === "Desligamento pela empresa"
      ? "companyQuestionPrompts"
      : "questionPrompts";
  const [messagePreview, setMessagePreview] = useState<
    { title?: string; text: string; choices: string[] }[] | null
  >(null);
  const dashboardRequest = useRef(0);
  const settingsDirty = useRef(false);
  const settingsEdited = useRef(new Set<string>());
  const resendKeys = useRef(new Map<string, string>());
  const reminderKeys = useRef(new Map<string, string>());
  const [dashboardFilters, setDashboardFilters] = useState<DashboardFilters>(
    {},
  );
  const [organization, setOrganization] = useState<Organization>({});
  const {
    session,
    setSession,
    phase: accessPhase,
    message: accessMessage,
    retrying: accessRetrying,
    refreshSession,
  } = useSession();
  const [page, setPage] = useState("Enviar pesquisa"),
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
  const [communicated, setCommunicated] = useState(false);
  const [invitationTab, setInvitationTab] = useState("payroll");
  const [historyPeriod, setHistoryPeriod] = useState("all");
  const [sendFilter, setSendFilter] = useState("all");
  const [showFilters, setShowFilters] = useState(false);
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
    if (session) setError("");
    else {
      setPage("Enviar pesquisa");
      settingsDirty.current = false;
      settingsEdited.current.clear();
      setSettings(null);
      setMessagePreview(null);
    }
  }, [session]);
  useEffect(() => {
    if (!session || session.user?.mustChangePassword) return;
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
    async (force = false, scope = dashboardFilters) => {
      if (!session || session.user?.mustChangePassword) return;
      try {
        if (page === "Enviar pesquisa") setSurveys(await api("/surveys"));
        if (page === "Configurações") {
          const latest = settingsWithDefaults(await api("/settings"));
          setSettings((previous: any) => {
            if (!settingsDirty.current || !previous) return latest;
            const next = { ...latest };
            for (const field of settingsEdited.current)
              next[field] = previous[field] ?? latest[field];
            return next;
          });
        }
        if (page === "Dashboard") {
          const sequence = ++dashboardRequest.current;
          const result = await api(
            `/dashboard?${new URLSearchParams({ ...scope, ...(from ? { from } : {}), ...(to ? { to } : {}), ...(force ? { fresh: "1" } : {}) })}`,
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
    await act(async () => setDetail(await api("/surveys/" + id)));
  }
  if (accessPhase === "checking")
    return <main className="loading">Carregando Escuta de Saída…</main>;
  if (accessPhase === "unavailable")
    return (
      <ConnectionUnavailable
        message={accessMessage}
        retrying={accessRetrying}
        onRetry={() => void refreshSession()}
      />
    );
  if (session?.user?.mustChangePassword)
    return (
      <div className="password-required-page">
        <header className="portal-header">
          <PortalBrand />
        </header>
        <main className="password-required-content">
          <h1>Defina sua nova senha</h1>
          <p>
            Sua senha foi redefinida pelo administrador. Troque a senha
            temporária para acessar a plataforma.
          </p>
          <AccountSettings
            user={session.user}
            manage={false}
            onUpdated={() => void refreshSession()}
          />
          <button
            type="button"
            onClick={() =>
              void act(async () => {
                await api("/logout", {});
                setSession(null);
              })
            }
          >
            Sair
          </button>
        </main>
      </div>
    );
  if (!session)
    return (
      <Login
        busy={busy}
        error={error}
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          void act(async () => {
            try {
              await api("/login", {
                user: f.get("user"),
                password: f.get("password"),
              });
            } catch (error) {
              if (
                error instanceof ApiError &&
                (!error.status || error.status >= 500)
              ) {
                await refreshSession();
                return;
              }
              throw error;
            }
            await refreshSession();
          });
        }}
      />
    );
  const nav = [
    { label: "Enviar pesquisa", icon: Send },
    { label: "Dashboard", icon: ChartNoAxesCombined },
    ...(page === "Dashboard"
      ? [{ label: "Respostas", icon: MessageSquare }]
      : []),
    { label: "Minha conta", icon: Settings },
    ...(session.user?.role === "master"
      ? [{ label: "Usuários", icon: Settings }]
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
        (s.invitedBy || "").toLocaleLowerCase("pt-BR").includes(query) ||
        (!query.includes("@") &&
          digits.length > 0 &&
          s.phone.replace(/\D/g, "").includes(digits))) &&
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
      <header className="topbar app-header portal-header">
        <button
          className="mobile-menu"
          aria-label="Abrir menu"
          onClick={() => setMobile(!mobile)}
        >
          <Menu />
        </button>
        <PortalBrand />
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
          <span
            className="header-user"
            title={session.user?.name || "Recursos Humanos"}
          >
            {session.user?.name?.slice(0, 2).toUpperCase() || "RH"}
          </span>
          {!session.passwordless && (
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
          )}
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
              {session.user?.name || "Recursos Humanos"}
              <small>
                {session.user?.role === "master"
                  ? "Administrador"
                  : "Acesso autorizado"}
              </small>
            </div>
            {!session.passwordless && (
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
            )}
          </div>
        </div>
      </aside>
      <div className="workspace">
        {session.demo && <div className="demo-banner"></div>}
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
                    : page === "Minha conta" || page === "Usuários"
                      ? page
                      : "Tudo pronto para escutar."}
              </h1>
              <p>
                {page === "Enviar pesquisa"
                  ? "Envie convites e acompanhe as respostas em um só lugar."
                  : page === "Dashboard"
                    ? "Entenda os motivos das saídas e transforme relatos em ações."
                    : page === "Minha conta"
                      ? "Gerencie sua senha de acesso."
                      : page === "Usuários"
                        ? "Gerencie os acessos individuais da equipe do RH."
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
              <section className="card payroll-invitation">
                <div
                  className="invitation-tabs"
                  role="tablist"
                  aria-label="Origem dos convites"
                >
                  <button
                    role="tab"
                    aria-selected={invitationTab === "payroll"}
                    onClick={() => setInvitationTab("payroll")}
                  >
                    Desligamentos da folha
                  </button>
                  <button
                    role="tab"
                    aria-selected={invitationTab === "manual"}
                    onClick={() => setInvitationTab("manual")}
                  >
                    Cadastro manual
                  </button>
                </div>
                <div
                  hidden={invitationTab !== "payroll"}
                  role="tabpanel"
                  aria-label="Desligamentos da folha"
                >
                  <PayrollInvitations
                    connected={!!connection?.connected || !!session.demo}
                    onSent={async () => {
                      await refresh(true);
                    }}
                  />
                </div>
                <div
                  className="send-grid"
                  hidden={invitationTab !== "manual"}
                  role="tabpanel"
                  aria-label="Cadastro manual"
                >
                  <div className="card send-card">
                    <div className="section-head">
                      <div>
                        <h2>Novo convite</h2>
                      </div>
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
                            communicated,
                          });
                          await refresh();
                          setRequestKey(crypto.randomUUID());
                          if (result.sendStatus === "enviada") {
                            setName("");
                            setPhone("");
                            setAgain(false);
                            setOrganization({});
                            setCommunicated(false);
                            setNotice(
                              "Mensagem enviada ao WhatsApp. A entrega e a leitura não estão confirmadas.",
                            );
                          } else
                            setError(
                              result.sendError ||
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
                            setCommunicated(false);
                            setRequestKey(crypto.randomUUID());
                          }}
                          required
                          minLength={2}
                          maxLength={100}
                        />
                      </label>
                      <label>
                        WhatsApp com DDD
                        <PhoneInput
                          value={phone}
                          onChange={(value) => {
                            setPhone(value);
                            setCommunicated(false);
                            setRequestKey(crypto.randomUUID());
                          }}
                        />
                      </label>
                      <div className="organization-entry">
                        <OrganizationFields
                          fields={["unit", "sector", "separationType"]}
                          suggestions={organizationSuggestions}
                          value={organization}
                          onChange={(value) => {
                            setOrganization(value);
                            setCommunicated(false);
                            setRequestKey(crypto.randomUUID());
                          }}
                        />
                      </div>
                      {organization.separationType ===
                        "Desligamento pela empresa" && (
                        <label className="invitation-confirm">
                          <input
                            type="checkbox"
                            required
                            checked={communicated}
                            onChange={(event) =>
                              setCommunicated(event.target.checked)
                            }
                          />
                          Confirmo que essa pessoa já foi comunicada sobre o
                          desligamento pela empresa.
                        </label>
                      )}
                      {again && (
                        <div className="alert">
                          Nova pesquisa explicitamente selecionada. O histórico
                          será preservado.
                        </div>
                      )}
                      <button
                        className="primary"
                        disabled={busy}
                        onClick={(event) => {
                          if (
                            connection?.connected === false &&
                            !session.demo
                          ) {
                            event.preventDefault();
                            setNotice("");
                            setError(whatsappOfflineMessage);
                          }
                        }}
                      >
                        <Send size={17} />
                        {busy ? "Confirmando envio…" : "Enviar convite"}
                        <ArrowUpRight size={17} />
                      </button>
                    </form>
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
                        aria-label="Buscar por nome, telefone ou analista"
                        placeholder="Buscar por nome, telefone ou analista"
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
                        <th>UNIDADE / SETOR</th>
                        <th>ENVIO / ANALISTA</th>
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
                          <td data-label="Unidade / Setor">
                            <strong>{s.unit || "Não informado"}</strong>
                            <small>{s.sector || "Setor não informado"}</small>
                          </td>
                          <td data-label="Envio">
                            {date(s.sentAt || s.createdAt)}
                            <small
                              className="survey-analyst"
                              title={
                                s.invitedBy ||
                                "Autoria não registrada nesta pesquisa antiga"
                              }
                            >
                              Enviado por: {s.invitedBy || "Não registrado"}
                            </small>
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
                              {s.review ? " · Classificação sinalizada" : ""}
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
                            <div className="survey-followups">
                              <button
                                className="text-button secondary"
                                disabled={busy}
                                onClick={() => {
                                  if (
                                    connection?.connected === false &&
                                    !session.demo
                                  ) {
                                    setNotice("");
                                    setError(whatsappOfflineMessage);
                                    return;
                                  }
                                  const active = [
                                    "aguardando",
                                    "em andamento",
                                  ].includes(s.status);
                                  if (
                                    !window.confirm(
                                      `Enviar uma nova pesquisa para ${s.name} (${s.phone})?${active ? " A pesquisa ativa será encerrada e uma nova conversa começará." : " Se houver outra pesquisa ativa para este número, ela será encerrada."} O histórico será preservado.${s.separationType === "Desligamento pela empresa" ? " Ao confirmar, declaro que essa pessoa já foi comunicada sobre o desligamento pela empresa." : ""}`,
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
                                      {
                                        key,
                                        communicated:
                                          s.separationType ===
                                          "Desligamento pela empresa",
                                      },
                                    );
                                    await refresh(true);
                                    if (result.sendStatus !== "enviada") {
                                      if (result.sendStatus === "falha")
                                        resendKeys.current.delete(s.id);
                                      if (result.id)
                                        setDetail(
                                          await api(`/surveys/${result.id}`),
                                        );
                                      throw Error(
                                        result.sendError ||
                                          `Envio ${result.sendStatus}. Confira os detalhes da nova pesquisa antes de tentar novamente.`,
                                      );
                                    }
                                    resendKeys.current.delete(s.id);
                                    setNotice(
                                      "Nova pesquisa enviada ao mesmo número. O histórico anterior foi preservado.",
                                    );
                                  });
                                }}
                              >
                                Enviar novamente
                              </button>
                              {["aguardando", "em andamento"].includes(
                                s.status,
                              ) &&
                                s.sendStatus === "enviada" && (
                                  <button
                                    className="text-button secondary survey-reminder"
                                    disabled={busy}
                                    onClick={() =>
                                      void act(async () => {
                                        const key =
                                          reminderKeys.current.get(s.id) ||
                                          crypto.randomUUID();
                                        reminderKeys.current.set(s.id, key);
                                        const result = await api(
                                          `/surveys/${s.id}/reminder`,
                                          { key },
                                        );
                                        if (result.status !== "sent") {
                                          if (result.status === "failed")
                                            reminderKeys.current.delete(s.id);
                                          await refresh();
                                          setDetail(
                                            await api(`/surveys/${s.id}`),
                                          );
                                          throw Error(
                                            result.failureReason ||
                                              "Lembrete sem confirmação de envio. Confira os detalhes da pesquisa antes de tentar novamente.",
                                          );
                                        }
                                        reminderKeys.current.delete(s.id);
                                        await refresh();
                                        setNotice(
                                          "Lembrete enviado. A pesquisa e as respostas anteriores foram preservadas.",
                                        );
                                      })
                                    }
                                  >
                                    Enviar lembrete
                                  </button>
                                )}
                            </div>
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
                mode={session.demo ? "demo" : session.local ? "local" : "real"}
              />
            </Suspense>
          )}
          {(page === "Minha conta" ||
            (page === "Usuários" && session.user?.role === "master")) && (
            <AccountSettings
              key={page}
              user={session.user}
              manage={page === "Usuários"}
              onManage={() => {
                if (session.user?.role === "master") setPage("Usuários");
              }}
              onUpdated={() => void refreshSession()}
            />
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
                    O WhatsApp usa Baileys. Mantenha o servidor ativo e a sessão
                    salva para reconectar. Reconectar não dispara pesquisas nem
                    reenvios em massa.
                  </p>
                </section>
                <section className="card chart">
                  <h2>Apresentação e perguntas da pesquisa</h2>
                  <p>
                    Enviada junto com a primeira pergunta. Use [Nome] para
                    personalizar. As alterações valem para novas pesquisas. Ao
                    editar, mantenha o tema de cada pergunta. As categorias e os
                    botões de resposta são compartilhados entre os dois
                    roteiros.
                  </p>
                  <form
                    onChange={(event) => {
                      settingsDirty.current = true;
                      settingsEdited.current.add(
                        event.target.getAttribute("name") || "surveyContent",
                      );
                    }}
                    onSubmit={(e) => {
                      e.preventDefault();
                      void act(async () => {
                        await api(
                          "/settings",
                          {
                            opening: settings.opening,
                            questionPrompts: settings.questionPrompts,
                            companyOpening: settings.companyOpening,
                            companyQuestionPrompts:
                              settings.companyQuestionPrompts,
                            surveyContent: settings.surveyContent,
                          },
                          "PUT",
                        );
                        settingsDirty.current = false;
                        settingsEdited.current.clear();
                        setNotice(
                          "Apresentação e perguntas salvas para as próximas pesquisas.",
                        );
                      });
                    }}
                  >
                    <label>
                      Roteiro da pesquisa
                      <select
                        value={settingsFlow}
                        onChange={(e) => {
                          e.stopPropagation();
                          setSettingsFlow(e.target.value);
                          setMessagePreview(null);
                        }}
                      >
                        <option>Pedido de demissão</option>
                        <option>Desligamento pela empresa</option>
                      </select>
                    </label>
                    <p className="muted">
                      Editando: <strong>{settingsFlow}</strong>. O bot usa este
                      roteiro conforme o tipo de desligamento escolhido no
                      convite.
                    </p>
                    <label>
                      Mensagem inicial
                      <textarea
                        rows={10}
                        minLength={20}
                        maxLength={2000}
                        required
                        name={settingsOpeningKey}
                        value={settings[settingsOpeningKey] ?? ""}
                        onChange={(e) => {
                          setMessagePreview(null);
                          setSettings({
                            ...settings,
                            [settingsOpeningKey]: e.target.value,
                          });
                        }}
                      />
                    </label>
                    {settings[settingsPromptsKey]?.map(
                      (question: string, index: number) => (
                        <div key={index}>
                          <label>
                            Pergunta {index + 1} —{" "}
                            {
                              [
                                settingsFlow === "Desligamento pela empresa"
                                  ? "Aspecto principal"
                                  : "Motivo principal",
                                settingsFlow === "Desligamento pela empresa"
                                  ? "Aspecto adicional"
                                  : "Motivo adicional",
                                "Sugestão de melhoria",
                              ][index]
                            }
                            <textarea
                              rows={3}
                              minLength={10}
                              maxLength={600}
                              required
                              name={settingsPromptsKey}
                              value={question}
                              onChange={(e) => {
                                setMessagePreview(null);
                                setSettings({
                                  ...settings,
                                  [settingsPromptsKey]: settings[
                                    settingsPromptsKey
                                  ].map((text: string, i: number) =>
                                    i === index ? e.target.value : text,
                                  ),
                                });
                              }}
                            />
                          </label>
                          <label>
                            Opções da pergunta {index + 1}
                            <textarea
                              rows={8}
                              required
                              aria-label={`Opções da pergunta ${index + 1}`}
                              value={
                                (index === 2
                                  ? settings.surveyContent?.improvementOptions
                                  : settings.surveyContent?.reasonOptions?.[
                                      index
                                    ]
                                )?.join("\n") ?? ""
                              }
                              onChange={(e) => {
                                setMessagePreview(null);
                                const content = { ...settings.surveyContent };
                                if (index === 2)
                                  content.improvementOptions =
                                    e.target.value.split("\n");
                                else {
                                  content.reasonOptions = [
                                    ...(content.reasonOptions ?? [[], []]),
                                  ];
                                  content.reasonOptions[index] =
                                    e.target.value.split("\n");
                                }
                                setSettings({
                                  ...settings,
                                  surveyContent: content,
                                });
                              }}
                            />
                          </label>
                          <p className="muted">
                            Uma opção por linha, de 3 a 80 caracteres.{" "}
                            {index === 2
                              ? "Até 9 sugestões. Pular é incluído automaticamente."
                              : `Até 8 motivos.${index === 1 ? " Nenhum outro motivo é incluído automaticamente; o motivo principal já escolhido fica oculto." : ""}`}
                          </p>
                        </div>
                      ),
                    )}
                    <details>
                      <summary>Outras mensagens do WhatsApp</summary>
                      <p>
                        Use [Nome] para personalizar. As instruções para
                        escolher ou pular são acrescentadas automaticamente pelo
                        sistema.
                      </p>
                      {[
                        ["closing", "Mensagem de encerramento"],
                        ["otherDetail", "Pedido de detalhe de outro motivo"],
                        [
                          "suggestionDetail",
                          "Orientação para escrever sugestão",
                        ],
                        ["cancelled", "Mensagem quando a pessoa desiste"],
                        [
                          "humanClosing",
                          "Encerramento ao pedir atendimento humano",
                        ],
                        ["reminder", "Introdução do lembrete manual"],
                        [
                          "repeatedReason",
                          "Orientação quando o motivo é repetido",
                        ],
                      ].map(([key, label]) => (
                        <label key={key}>
                          {label}
                          <textarea
                            rows={3}
                            required
                            minLength={10}
                            maxLength={
                              key === "closing" || key === "reminder"
                                ? 1000
                                : 600
                            }
                            value={settings.surveyContent?.[key] ?? ""}
                            onChange={(e) => {
                              setMessagePreview(null);
                              setSettings({
                                ...settings,
                                surveyContent: {
                                  ...settings.surveyContent,
                                  [key]: e.target.value,
                                },
                              });
                            }}
                          />
                        </label>
                      ))}
                    </details>
                    <button className="primary" disabled={busy}>
                      <Check size={17} />
                      Salvar apresentação e perguntas
                    </button>
                    <button
                      type="button"
                      className="outline"
                      disabled={busy}
                      onClick={() =>
                        void act(async () => {
                          const preview = await api("/settings/preview", {
                            separationType: settingsFlow,
                            opening: settings.opening,
                            questionPrompts: settings.questionPrompts,
                            companyOpening: settings.companyOpening,
                            companyQuestionPrompts:
                              settings.companyQuestionPrompts,
                            surveyContent: settings.surveyContent,
                          });
                          setMessagePreview(preview.messages);
                        })
                      }
                    >
                      Visualizar mensagens completas
                    </button>
                  </form>
                  {messagePreview && (
                    <section aria-label="Prévia das mensagens do WhatsApp">
                      <h3>Prévia das mensagens completas — {settingsFlow}</h3>
                      <p>
                        Exemplo com o rascunho atual. Não salva alterações nem
                        envia mensagens. A segunda pergunta pode excluir o
                        motivo já escolhido.
                      </p>
                      {messagePreview.map((message, index) => (
                        <div className="answer" key={index}>
                          <strong>
                            {message.title ?? `Pergunta ${index + 1}`}
                          </strong>
                          <p className="pre">{message.text}</p>
                          {settings.whatsappInteractive && (
                            <details>
                              <summary>Opções no menu</summary>
                              <ul>
                                {message.choices.map((label) => (
                                  <li key={label}>{label}</li>
                                ))}
                              </ul>
                            </details>
                          )}
                        </div>
                      ))}
                    </section>
                  )}
                  <div className="form-note">
                    <ShieldCheck size={15} /> As instruções de seleção e pulo
                    são mantidas pelo sistema. Lembretes automáticos estão
                    desativados.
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
            {detail.invitedBy && (
              <p className="muted">
                Convite enviado por: <strong>{detail.invitedBy}</strong>
              </p>
            )}
            <AuditHistory events={detail.audit} />
            <details className="organization-details">
              <summary>Unidade e setor</summary>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  void act(async () => {
                    const context = {
                      unit: String(f.get("unit") || "").trim(),
                      sector: String(f.get("sector") || "").trim(),
                      separationType: String(f.get("separationType") || ""),
                    };
                    await api(`/surveys/${detail.id}/context`, context);
                    const nextFilters = { ...dashboardFilters };
                    let removedFilter = false;
                    for (const key of [
                      "unit",
                      "sector",
                      "separationType",
                    ] as const) {
                      if (
                        nextFilters[key] &&
                        nextFilters[key] !== (context[key] || "Não informado")
                      ) {
                        delete nextFilters[key];
                        removedFilter = true;
                      }
                    }
                    if (removedFilter) setDashboardFilters(nextFilters);
                    await refresh(true, nextFilters);
                    setNotice(
                      "Dados organizacionais atualizados." +
                        (removedFilter
                          ? " Filtros incompatíveis removidos do dashboard."
                          : ""),
                    );
                  });
                }}
              >
                <OrganizationFields
                  value={{
                    region: detail.region,
                    unit: detail.unit,
                    sector: detail.sector,
                    separationType: detail.separationType,
                  }}
                  suggestions={organizationSuggestions}
                  fields={["unit", "sector", "separationType"]}
                  onChange={(value) => setDetail({ ...detail, ...value })}
                />
                <button className="outline" disabled={busy}>
                  Salvar dados organizacionais
                </button>
                {notice.startsWith("Dados organizacionais atualizados.") && (
                  <p role="status">{notice}</p>
                )}
              </form>
            </details>
            {detail.review && (
              <div className="alert">
                A classificação automática requer atenção. Consulte a resposta
                original; a edição pelo RH está bloqueada.
              </div>
            )}
            {!session.demo &&
              detail.messages.some(
                (m: any) => m.direction === "out" && m.status === "sent",
              ) && (
                <div className="pending">
                  <h3>Entrega no WhatsApp</h3>
                  <button
                    className="outline"
                    disabled={busy}
                    onClick={() => void open(detail.id)}
                  >
                    Atualizar entrega
                  </button>
                  {detail.messages
                    .filter(
                      (m: any) => m.direction === "out" && m.status === "sent",
                    )
                    .map((m: any) => (
                      <p key={m.id}>
                        {m.kind === "opening"
                          ? "Convite"
                          : m.kind === "reminder"
                            ? "Lembrete"
                            : "Mensagem"}
                        :{" "}
                        {m.deliveryStatus === "read"
                          ? "leitura confirmada"
                          : m.deliveryStatus === "delivered"
                            ? "entrega confirmada no destinatário"
                            : m.deliveryStatus === "error"
                              ? "erro informado pelo WhatsApp"
                              : "aceita pelo servidor; entrega ao destinatário ainda sem confirmação"}
                        .
                      </p>
                    ))}
                </div>
              )}
            {[
              "Motivo principal",
              "Motivo adicional",
              "O que a Magnum Tires poderia melhorar?",
            ].map((label, i) => (
              <div className="answer" key={label}>
                <span>
                  {i + 1}. {label}
                </span>
                <p>{detail.answers[i] || "Aguardando resposta"}</p>
                {i < 2 &&
                  detail.otherDetails?.[i === 0 ? "main" : "additional"] && (
                    <p>
                      Detalhe informado:{" "}
                      {detail.otherDetails[i === 0 ? "main" : "additional"]}
                    </p>
                  )}
                {i < 2 && (
                  <small>
                    Classificação automática:{" "}
                    {(i === 0 ? detail.main : detail.additional) ||
                      "Sem classificação"}
                    {i === 1 && /^n[ãa]o$/i.test(detail.answers[i] || "")
                      ? " · Não houve outro motivo"
                      : ""}
                  </small>
                )}
              </div>
            ))}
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
                  {m.failureReason && <p role="alert">{m.failureReason}</p>}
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
                          const result = await api(
                            "/messages/" + m.id + "/resolve",
                            {
                              action: "retry",
                              confirmedUncertain: true,
                            },
                          );
                          setDetail(await api("/surveys/" + detail.id));
                          await refresh();
                          if (result.status !== "sent")
                            throw Error(
                              result.failureReason ||
                                "O WhatsApp não confirmou o reenvio. Confira a conversa antes de tentar novamente.",
                            );
                          setNotice(
                            "Mensagem reenviada com confirmação do WhatsApp.",
                          );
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
