import { useEffect, useState, type FormEvent } from "react";
import {
  UserPlus,
  UsersRound,
  Search,
  ShieldCheck,
  KeyRound,
  LockKeyhole,
} from "lucide-react";
import { api } from "./api";
import type { Session } from "./useSession";
import "./accounts.css";
type User = NonNullable<Session["user"]>;
export function AccountSettings({
  user,
  manage,
  onManage,
  onUpdated,
}: {
  user?: User;
  manage: boolean;
  onManage?: () => void;
  onUpdated?: () => void;
}) {
  const [users, setUsers] = useState<User[]>([]);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(manage);
  const [temporary, setTemporary] = useState<{
    email: string;
    password: string;
  } | null>(null);
  async function resetPassword(account: User) {
    if (
      !window.confirm(
        `Redefinir a senha de ${account.email}? As sessões atuais serão encerradas e a pessoa precisará trocar a senha temporária no próximo acesso.`,
      )
    )
      return;
    setTemporary(null);
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await api(`/users/${account.id}/reset-password`, {});
      setUsers((previous) =>
        previous.map((item) =>
          item.id === result.user.id ? result.user : item,
        ),
      );
      setTemporary({
        email: result.user.email,
        password: result.temporaryPassword,
      });
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Não foi possível redefinir a senha.",
      );
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!manage || user?.role !== "master") return;
    let active = true;
    api("/users")
      .then((data) => {
        if (active) setUsers(data);
      })
      .catch((error) => {
        if (active) setError(error.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [manage, user?.role]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setMessage("");
    setError("");
    if (
      !manage &&
      values.get("newPassword") !== values.get("confirmPassword")
    ) {
      setError("A confirmação da senha não confere.");
      return;
    }
    setBusy(true);
    try {
      if (manage) {
        setTemporary(null);
        const created = await api("/users", {
          name: values.get("name"),
          email: values.get("email"),
          password: values.get("password"),
        });
        setUsers((previous) => [...previous, created]);
        setQuery("");
        setMessage(
          "Usuário criado. Informe o e-mail e a senha inicial à pessoa por um canal privado.",
        );
      } else {
        await api("/account/password", {
          currentPassword: values.get("currentPassword"),
          newPassword: values.get("newPassword"),
        });
        onUpdated?.();
        setMessage(
          "Senha atualizada. As outras sessões da sua conta foram encerradas.",
        );
      }
      form.reset();
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Não foi possível salvar.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function updateAccount(account: User, kind: "access" | "role") {
    const active = account.active === false;
    const role = account.role === "master" ? "user" : "master";
    const question =
      kind === "access"
        ? `${active ? "Reativar" : "Desativar"} o acesso de ${account.email || account.name}?${active ? "" : " As sessões dessa pessoa serão encerradas."}`
        : `${role === "master" ? "Tornar administrador" : "Tornar analista"}: ${account.name}?${role === "master" ? " Essa pessoa poderá cadastrar usuários e gerenciar os acessos." : " Essa pessoa deixará de gerenciar os acessos."} Ela precisará entrar novamente.`;
    if (!window.confirm(question)) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const updated = await api(
        `/users/${account.id}/${kind}`,
        kind === "access" ? { active } : { role },
      );
      setUsers((previous) =>
        previous.map((item) => (item.id === updated.id ? updated : item)),
      );
      setMessage(
        kind === "access"
          ? "Acesso atualizado."
          : "Perfil atualizado. A pessoa deverá entrar novamente.",
      );
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Não foi possível atualizar o acesso.",
      );
    } finally {
      setBusy(false);
    }
  }
  const filtered = users.filter((account) =>
    `${account.name} ${account.email || account.username}`
      .toLocaleLowerCase("pt-BR")
      .includes(query.trim().toLocaleLowerCase("pt-BR")),
  );
  if (manage && user?.role !== "master") return null;
  return (
    <section
      className={`accounts-page ${manage ? "accounts-management" : "accounts-personal"}`}
    >
      {error && (
        <div role="alert" className="alert error">
          {error}
        </div>
      )}
      {message && (
        <div role="status" className="accounts-success">
          {message}
        </div>
      )}
      {temporary && (
        <section
          className="card accounts-card accounts-temporary"
          role="status"
          aria-label="Senha temporária gerada"
        >
          <h2>Senha temporária gerada</h2>
          <p>
            Entregue esta senha a <strong>{temporary.email}</strong> por um
            canal privado. Ela será exibida somente aqui, até você fechar ou
            sair desta página.
          </p>
          <label>
            Senha temporária
            <input
              value={temporary.password}
              readOnly
              autoComplete="off"
              spellCheck={false}
              onFocus={(e) => e.target.select()}
            />
          </label>
          <p>
            As sessões anteriores foram encerradas. A pessoa deverá definir uma
            nova senha antes de acessar as pesquisas.
          </p>
          <button type="button" onClick={() => setTemporary(null)}>
            Já anotei, fechar
          </button>
        </section>
      )}
      {!manage && (
        <div className="accounts-heading">
          <div>
            <strong>{user?.name || "Minha conta"}</strong>
            <p>{user?.email || user?.username}</p>
          </div>
          {user?.role === "master" && !user.mustChangePassword && onManage && (
            <button
              type="button"
              className="accounts-manage"
              onClick={onManage}
            >
              Ver pessoas e e-mails cadastrados
            </button>
          )}
        </div>
      )}
      {user?.recovery && !manage ? (
        <section className="card accounts-card accounts-recovery">
          <div className="accounts-section-title">
            <span className="accounts-icon">
              <KeyRound size={21} />
            </span>
            <div>
              <h2>Acesso de recuperação</h2>
              <p>Reservado à administração do sistema.</p>
            </div>
          </div>
          <p>
            A senha deste acesso é definida no servidor. Para o uso diário e a
            identificação dos seus envios, utilize uma conta pessoal com e-mail
            corporativo.
          </p>
        </section>
      ) : (
        <section className="card accounts-card accounts-create">
          <div className="accounts-section-title">
            <span className="accounts-icon">
              {manage ? <UserPlus size={21} /> : <LockKeyhole size={21} />}
            </span>
            <div>
              <h2>{manage ? "Adicionar usuário" : "Alterar minha senha"}</h2>
              <p>
                {manage
                  ? "Cadastre o acesso com e-mail corporativo e senha inicial."
                  : "Confirme sua senha atual e escolha uma nova senha."}
              </p>
            </div>
          </div>
          <form onSubmit={(event) => void submit(event)} aria-busy={busy}>
            <fieldset disabled={busy}>
              <div className="accounts-fields">
                {manage ? (
                  <>
                    <label>
                      Nome
                      <input
                        name="name"
                        required
                        maxLength={100}
                        autoComplete="name"
                        placeholder="Nome completo"
                      />
                    </label>
                    <label>
                      E-mail
                      <input
                        name="email"
                        type="email"
                        required
                        maxLength={254}
                        placeholder="nome@magnumtires.com.br"
                        autoCapitalize="none"
                        autoComplete="email"
                        spellCheck={false}
                      />
                    </label>
                    <label>
                      Senha inicial
                      <input
                        name="password"
                        type="password"
                        required
                        minLength={12}
                        maxLength={256}
                        autoComplete="new-password"
                        placeholder="Pelo menos 12 caracteres"
                      />
                    </label>
                  </>
                ) : (
                  <>
                    <input
                      name="username"
                      value={user?.username || ""}
                      readOnly
                      hidden
                      autoComplete="username"
                    />
                    <label>
                      Senha atual
                      <input
                        name="currentPassword"
                        type="password"
                        required
                        maxLength={256}
                        autoComplete="current-password"
                      />
                    </label>
                    <label>
                      Nova senha
                      <input
                        name="newPassword"
                        type="password"
                        required
                        minLength={12}
                        maxLength={256}
                        autoComplete="new-password"
                      />
                    </label>
                    <label>
                      Confirmar nova senha
                      <input
                        name="confirmPassword"
                        type="password"
                        required
                        minLength={12}
                        maxLength={256}
                        autoComplete="new-password"
                      />
                    </label>
                  </>
                )}
              </div>
              <div className="accounts-form-footer">
                <small>
                  {manage
                    ? "A pessoa poderá alterar a senha em Minha conta."
                    : "Use pelo menos 12 caracteres."}
                </small>
                <button
                  type="submit"
                  className="accounts-submit"
                  disabled={busy}
                >
                  {manage && <UserPlus size={16} />}
                  {busy
                    ? "Salvando…"
                    : manage
                      ? "Criar usuário"
                      : "Salvar nova senha"}
                </button>
              </div>
            </fieldset>
          </form>
        </section>
      )}
      {manage && (
        <section className="card accounts-card accounts-directory">
          <div className="accounts-directory-header">
            <div className="accounts-section-title">
              <span className="accounts-icon">
                <UsersRound size={21} />
              </span>
              <div>
                <h2>
                  Pessoas cadastradas{" "}
                  <span className="accounts-count">{users.length}</span>
                </h2>
                <p>Gerencie os perfis e a situação de cada acesso.</p>
              </div>
            </div>
            <label className="accounts-search">
              <Search size={16} />
              <input
                aria-label="Buscar pessoa cadastrada"
                placeholder="Buscar nome ou e-mail"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
          </div>
          <div className="accounts-list-head" aria-hidden="true">
            <span>Pessoa</span>
            <span>Perfil</span>
            <span>Situação</span>
            <span>Ações</span>
          </div>
          {loading ? (
            <p className="accounts-empty">Carregando usuários…</p>
          ) : (
            <ul className="accounts-list">
              {filtered.map((account) => (
                <li key={account.id}>
                  <div className="accounts-person">
                    <span
                      className={`accounts-avatar ${account.recovery ? "recovery" : ""}`}
                      aria-hidden="true"
                    >
                      {account.recovery ? (
                        <ShieldCheck size={21} />
                      ) : (
                        account.name.trim().slice(0, 1).toUpperCase()
                      )}
                    </span>
                    <div className="accounts-identity">
                      <strong>{account.name}</strong>
                      <span>
                        {account.email || `Usuário: ${account.username}`}
                      </span>
                      {account.recovery && <small>Acesso de recuperação</small>}
                    </div>
                  </div>
                  <span className={`accounts-role ${account.role}`}>
                    {account.role === "master" ? "Administrador" : "Analista"}
                  </span>
                  <span
                    className={`accounts-state ${account.active === false ? "inactive" : ""}`}
                  >
                    <i />
                    {account.active === false
                      ? "Desativado"
                      : account.mustChangePassword
                        ? "Troca de senha pendente"
                        : "Ativo"}
                  </span>
                  <div className="accounts-access">
                    {account.recovery ? (
                      <span className="accounts-reserved">
                        Gerenciado no servidor
                      </span>
                    ) : account.id === user?.id ? (
                      <span className="accounts-reserved">Seu acesso</span>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void updateAccount(account, "access")}
                        >
                          {account.active === false
                            ? "Reativar acesso"
                            : "Desativar acesso"}
                        </button>
                        {account.active !== false && account.email && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void resetPassword(account)}
                          >
                            Redefinir senha
                          </button>
                        )}
                        {account.active !== false && account.email && (
                          <button
                            className="accounts-role-action"
                            type="button"
                            disabled={busy}
                            onClick={() => void updateAccount(account, "role")}
                          >
                            {account.role === "master"
                              ? "Tornar analista"
                              : "Tornar administrador"}
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {!loading && !filtered.length && (
            <p className="accounts-empty">Nenhuma pessoa encontrada.</p>
          )}
        </section>
      )}
    </section>
  );
}
