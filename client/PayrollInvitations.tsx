import { whatsappOfflineMessage } from "../server/invitation-guards";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import type { PayrollPerson } from "../server/payroll";
import { api } from "./api";
import { PhoneInput } from "./PhoneInput";
import { separationTypes } from "../server/separation-options";
import { AuditHistory } from "./AuditHistory";
import type { AuditEvent } from "../server/audit-types";

type Person = PayrollPerson & {
  phone: string;
  communicated: boolean;
  validatedSector?: string;
  status: string;
  surveyId?: string;
  audit?: AuditEvent[];
};
type Queue = {
  people: Person[];
  total: number;
  excluded: number;
  importedAt?: string;
};
const date = (value?: string) =>
  value ? value.split("-").reverse().join("/") : "Não informado";
export function PayrollInvitations({
  onSent,
  connected,
}: {
  onSent: () => Promise<void>;
  connected: boolean;
}) {
  const [data, setData] = useState<Queue>({
    people: [],
    total: 0,
    excluded: 0,
  });
  const [selected, setSelected] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState("");
  const [drafts, setDrafts] = useState<
    Record<
      string,
      { phone: string; communicated: boolean; validatedSector: string }
    >
  >({});
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState({
    from: "",
    to: "",
    unit: "",
    sector: "",
    type: "",
  });
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const dialog = useRef<HTMLElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const refresh = useCallback(async () => setData(await api("/payroll")), []);
  useEffect(() => {
    void refresh().catch(() =>
      setError("Não foi possível carregar a fila de validação."),
    );
  }, [refresh]);
  useEffect(() => {
    if (!open) return;
    previousFocus.current = document.activeElement as HTMLElement;
    dialog.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
      if (event.key === "Tab") {
        const focusable = Array.from(
          dialog.current?.querySelectorAll<HTMLElement>(
            "button:not(:disabled),input:not(:disabled),select:not(:disabled)",
          ) ?? [],
        ).filter((el) => el.offsetParent !== null);
        const first = focusable[0],
          last = focusable.at(-1);
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", keydown);
    return () => {
      document.removeEventListener("keydown", keydown);
      previousFocus.current?.focus();
    };
  }, [open]);
  const pending = data.people.filter((p) => !p.surveyId || !p.validatedSector);
  const invalidPeriod = !!(
    filters.from &&
    filters.to &&
    filters.from > filters.to
  );
  const updateFilter = (key: keyof typeof filters, value: string) => {
    setFilters((current) => ({
      ...current,
      [key]: value,
      ...(key === "unit" ? { sector: "" } : {}),
    }));
    setPage(1);
    setSelected([]);
    setExpanded("");
    setOpen(false);
  };
  const filtered = pending.filter(
    (p) =>
      !invalidPeriod &&
      (!filters.from || (!!p.exitDate && p.exitDate >= filters.from)) &&
      (!filters.to || (!!p.exitDate && p.exitDate <= filters.to)) &&
      (!filters.unit || p.unit === filters.unit) &&
      (!filters.sector || p.sector === filters.sector) &&
      (!filters.type || p.separationType === filters.type) &&
      `${p.name} ${p.unit} ${p.registration}`
        .toLocaleLowerCase("pt-BR")
        .includes(search.toLocaleLowerCase("pt-BR")),
  );
  const pages = Math.max(1, Math.ceil(filtered.length / 7));
  const currentPage = Math.min(page, pages);
  const rows = filtered.slice((currentPage - 1) * 7, currentPage * 7);
  const chosen = data.people.filter((p) => selected.includes(p.id));
  const draft = (person: Person) =>
    drafts[person.id] ?? {
      phone: person.phone,
      communicated: person.communicated,
      validatedSector: person.validatedSector || "",
    };
  const validate = (person: Person) => {
    setSelected((ids) => (ids.includes(person.id) ? ids : [...ids, person.id]));
    setExpanded(person.id);
    setOpen(true);
    setError("");
    setMessage("");
  };
  const save = async (person: Person, send: boolean) => {
    if (send && !connected) {
      setMessage("");
      setError(whatsappOfflineMessage);
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await api(
        `/payroll/${person.id}/${send ? "send" : "draft"}`,
        draft(person),
      );
      await refresh();
      setDrafts((current) => {
        const next = { ...current };
        delete next[person.id];
        return next;
      });
      if (send) {
        await onSent();
        setMessage(
          result.sendStatus === "enviada"
            ? "Convite enviado. A entrega e a leitura serão acompanhadas no histórico."
            : "Confira o estado do envio no histórico antes de tentar novamente.",
        );
      } else
        setMessage(
          "Validação salva. O setor informado já pode alimentar os gráficos. Nenhuma mensagem foi enviada.",
        );
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Não foi possível salvar o convite.",
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="payroll-intro">
        <p>Pessoas importadas da folha para envio da pesquisa de saída.</p>
        <button
          className="payroll-sync"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError("");
            setMessage("");
            try {
              setData(await api("/payroll/sync", {}));
              setMessage("Planilha atualizada. Nenhum convite foi enviado.");
            } catch (e) {
              setError(
                e instanceof Error
                  ? e.message
                  : "Falha ao atualizar a planilha.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <RefreshCw size={14} /> Atualizar planilha
        </button>
      </div>
      <div className="payroll-toolbar">
        <span>
          {filtered.length} de {pending.length} aguardando validação
        </span>
        <label className="payroll-search">
          <Search size={14} />
          <input
            aria-label="Buscar na folha"
            placeholder="Buscar pessoa ou unidade"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </label>
        {selected.length > 0 && (
          <button
            className="payroll-action"
            onClick={() => {
              setOpen(true);
              if (!expanded) setExpanded(selected[0]);
            }}
          >
            Validar selecionados ({selected.length})
          </button>
        )}
      </div>
      <div className="payroll-filters" aria-label="Filtros da folha">
        <label>
          Desligamento de
          <input
            type="date"
            aria-label="Desligamento de"
            value={filters.from}
            max={filters.to || undefined}
            onChange={(e) => updateFilter("from", e.target.value)}
          />
        </label>
        <label>
          Até
          <input
            type="date"
            aria-label="Desligamento até"
            value={filters.to}
            min={filters.from || undefined}
            onChange={(e) => updateFilter("to", e.target.value)}
          />
        </label>
        <label>
          Unidade da folha
          <select
            aria-label="Filtrar unidade da folha"
            value={filters.unit}
            onChange={(e) => updateFilter("unit", e.target.value)}
          >
            <option value="">Todas as unidades</option>
            {[
              ...new Set(
                pending.map((p) => p.unit).filter((v): v is string => !!v),
              ),
            ]
              .sort((a, b) => a.localeCompare(b, "pt-BR"))
              .map((unit) => (
                <option key={unit}>{unit}</option>
              ))}
          </select>
        </label>
        <label>
          Setor da folha
          <select
            aria-label="Filtrar setor da folha"
            value={filters.sector}
            onChange={(e) => updateFilter("sector", e.target.value)}
          >
            <option value="">Todos os setores</option>
            {[
              ...new Set(
                pending
                  .filter((p) => !filters.unit || p.unit === filters.unit)
                  .map((p) => p.sector)
                  .filter((v): v is string => !!v),
              ),
            ]
              .sort((a, b) => a.localeCompare(b, "pt-BR"))
              .map((sector) => (
                <option key={sector}>{sector}</option>
              ))}
          </select>
        </label>
        <label>
          Tipo na folha
          <select
            aria-label="Filtrar tipo da folha"
            value={filters.type}
            onChange={(e) => updateFilter("type", e.target.value)}
          >
            <option value="">Todos os tipos</option>
            {separationTypes.map((type) => (
              <option key={type}>{type}</option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={() => {
            setFilters({ from: "", to: "", unit: "", sector: "", type: "" });
            setSearch("");
            setPage(1);
            setSelected([]);
            setOpen(false);
          }}
        >
          Limpar filtros
        </button>
      </div>
      {invalidPeriod && (
        <p role="alert" className="payroll-filter-error">
          A data inicial deve ser anterior ou igual à data final.
        </p>
      )}
      {!open && error && (
        <div className="alert error" role="alert">
          {error}
        </div>
      )}
      {!open && message && (
        <div className="alert success" role="status">
          {message}
        </div>
      )}
      <div className="table-wrap payroll-table">
        <table>
          <thead>
            <tr>
              <th>
                <span className="sr-only">Selecionar</span>
              </th>
              <th>PESSOA</th>
              <th>TIPO DE DESLIGAMENTO</th>
              <th>SITUAÇÃO</th>
              <th>
                <span className="sr-only">Ações</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((person) => (
              <tr
                key={person.id}
                className={selected.includes(person.id) ? "selected" : ""}
              >
                <td>
                  <input
                    type="checkbox"
                    aria-label={`Selecionar ${person.name}`}
                    checked={selected.includes(person.id)}
                    onChange={(e) =>
                      setSelected((ids) =>
                        e.target.checked
                          ? [...ids, person.id]
                          : ids.filter((id) => id !== person.id),
                      )
                    }
                  />
                </td>
                <td>
                  <strong>{person.name}</strong>
                </td>
                <td>{person.separationType}</td>
                <td>
                  <span
                    className={`payroll-status ${person.status === "pendente" ? "pending" : ""}`}
                  >
                    <i />
                    {person.status === "pendente"
                      ? "Pendente"
                      : "Aguardando validação"}
                  </span>
                </td>
                <td>
                  <button
                    className="payroll-action"
                    onClick={() => validate(person)}
                  >
                    Validar convite <ArrowUpRight size={14} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && (
        <p className="payroll-empty">
          {data.total
            ? "Nenhuma pessoa pendente para esta busca."
            : "Nenhuma importação disponível. Configure a planilha da folha para carregar os dados."}
        </p>
      )}
      <div className="payroll-pagination">
        <small>
          {data.total} pessoas elegíveis ·{" "}
          {data.importedAt
            ? `Importado em ${new Date(data.importedAt).toLocaleString("pt-BR")}`
            : "Sem importação"}
        </small>
        <div>
          <button
            aria-label="Página anterior da folha"
            disabled={currentPage === 1}
            onClick={() => setPage(currentPage - 1)}
          >
            <ChevronLeft size={16} />
          </button>
          <span>
            {currentPage} de {pages}
          </span>
          <button
            aria-label="Próxima página da folha"
            disabled={currentPage === pages}
            onClick={() => setPage(currentPage + 1)}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
      {open && (
        <aside
          className="payroll-drawer"
          ref={dialog}
          role="dialog"
          aria-modal="true"
          aria-labelledby="payroll-title"
        >
          <header>
            <div>
              <h2 id="payroll-title">Validar convites</h2>
              <p>
                {chosen.length}{" "}
                {chosen.length === 1
                  ? "pessoa selecionada"
                  : "pessoas selecionadas"}
              </p>
            </div>
            <button
              aria-label="Fechar validação"
              onClick={() => setOpen(false)}
            >
              <X size={23} />
            </button>
          </header>
          {error && (
            <div className="alert error" role="alert">
              {error}
            </div>
          )}
          {message && (
            <div className="alert success" role="status">
              {message}
            </div>
          )}
          {chosen.map((person) => (
            <section
              className={`payroll-person ${expanded === person.id ? "expanded" : ""}`}
              key={person.id}
            >
              <button
                className="payroll-person-heading"
                aria-expanded={expanded === person.id}
                onClick={() =>
                  setExpanded(expanded === person.id ? "" : person.id)
                }
              >
                <strong>{person.name}</strong>
                <span>{person.separationType}</span>
                <ChevronDown size={21} />
              </button>
              {expanded === person.id && (
                <form
                  className="payroll-validation"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void save(person, true);
                  }}
                >
                  <h3>Dados da folha</h3>
                  <div className="payroll-source-fields">
                    {[
                      ["Tipo de desligamento", person.separationType],
                      ["Unidade", person.unit],
                      ["Setor na origem", person.sector],
                      ["Admissão", date(person.hiredAt)],
                      ["Desligamento", date(person.exitDate)],
                    ].map(([label, value]) => (
                      <label key={label}>
                        {label}
                        <input
                          aria-label={label}
                          title={value}
                          value={value || "Não informado"}
                          readOnly
                        />
                      </label>
                    ))}
                  </div>
                  <div className="payroll-contact">
                    <label className="payroll-sector-field">
                      Setor validado
                      <input
                        aria-label="Setor validado"
                        aria-describedby={`payroll-sector-help-${person.id}`}
                        value={draft(person).validatedSector}
                        autoComplete="off"
                        maxLength={120}
                        placeholder="Escreva o setor correto"
                        onChange={(e) =>
                          setDrafts((current) => ({
                            ...current,
                            [person.id]: {
                              ...draft(person),
                              validatedSector: e.target.value,
                            },
                          }))
                        }
                      />
                      <small id={`payroll-sector-help-${person.id}`}>
                        Informe apenas o setor, sem a unidade. RH, DHO e DP são
                        setores distintos. Salve para incluí-lo nos gráficos por
                        setor.
                      </small>
                    </label>
                    <label>
                      WhatsApp com DDD
                      <PhoneInput
                        value={draft(person).phone}
                        onChange={(value) =>
                          setDrafts((d) => ({
                            ...d,
                            [person.id]: { ...draft(person), phone: value },
                          }))
                        }
                      />
                    </label>
                    <label className="payroll-confirm">
                      <input
                        type="checkbox"
                        checked={draft(person).communicated}
                        disabled={!!person.surveyId}
                        onChange={(e) =>
                          setDrafts((d) => ({
                            ...d,
                            [person.id]: {
                              ...draft(person),
                              communicated: e.target.checked,
                            },
                          }))
                        }
                      />
                      Confirmo que a pessoa já foi comunicada sobre o
                      desligamento.
                    </label>
                  </div>
                  {!connected && (
                    <p className="payroll-offline">
                      O envio não foi possível. Conecte-se ao WhatsApp para
                      enviar. Você pode salvar a pendência.
                    </p>
                  )}
                  {person.surveyId && (
                    <p className="payroll-offline">
                      Convite processado. Acompanhe o envio no histórico de
                      pesquisas.
                    </p>
                  )}
                  <AuditHistory events={person.audit} />
                  <footer>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void save(person, false)}
                    >
                      Salvar validação
                    </button>
                    <button
                      type="submit"
                      className="primary"
                      disabled={
                        busy ||
                        !!person.surveyId ||
                        !draft(person).communicated ||
                        !draft(person).phone.trim() ||
                        !person.unit ||
                        draft(person).validatedSector.trim().length < 2
                      }
                    >
                      {busy ? "Salvando…" : "Enviar convite"}
                    </button>
                  </footer>
                </form>
              )}
            </section>
          ))}
        </aside>
      )}
    </>
  );
}
