import { useState, type FormEventHandler } from "react";
import { Eye, EyeOff, LockKeyhole } from "lucide-react";
import loginLogo from "./assets/login-reference.png";
import "./login.css";

type LoginProps = {
  busy: boolean;
  error: string;
  onSubmit: FormEventHandler<HTMLFormElement>;
};

export function Login({ busy, error, onSubmit }: LoginProps) {
  const [showPassword, setShowPassword] = useState(false);

  return (
    <div className="login-page">
      <header className="login-header">
        <span className="login-brand">
          <img src={loginLogo} alt="Magnum Tires" />
        </span>
        <span className="login-header-divider" aria-hidden="true" />
        <span className="login-portal">Portal do RH</span>
        <span className="login-restricted">Acesso restrito</span>
      </header>

      <main className="login-content">
        <section className="login-panel" aria-labelledby="login-title">
          <span className="login-eyebrow">RECURSOS HUMANOS</span>
          <h1 id="login-title">Escuta de Saída</h1>
          <p className="login-description">
            Entre com seu usuário e senha para acessar o sistema.
          </p>

          <form onSubmit={onSubmit} aria-busy={busy}>
            <div className="login-field">
              <label htmlFor="login-user">Usuário</label>
              <input
                id="login-user"
                name="user"
                placeholder="Digite seu usuário"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                required
              />
            </div>
            <div className="login-field">
              <label htmlFor="login-password">Senha</label>
              <div className="login-password">
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  placeholder="Digite sua senha"
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  className="login-password-toggle"
                  aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                  aria-controls="login-password"
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((value) => !value)}
                >
                  {showPassword ? (
                    <EyeOff size={19} aria-hidden="true" />
                  ) : (
                    <Eye size={19} aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>
            {error && (
              <div role="alert" className="alert error login-error">
                {error}
              </div>
            )}
            <button
              type="submit"
              className="login-submit"
              disabled={busy}
              aria-label={busy ? "Entrando…" : "Entrar no painel"}
            >
              {busy ? "Entrando…" : "Entrar"}
            </button>
          </form>

          <p className="login-confidential">
            <LockKeyhole size={18} aria-hidden="true" />
            Acesso exclusivo ao RH autorizado.
          </p>
          <p className="login-help">
            Precisa de acesso? Entre em contato com o administrador.
          </p>
        </section>
      </main>

      <footer className="login-footer">
        <span>Magnum Tires · Recursos Humanos</span>
        <span>Escuta de Saída</span>
      </footer>
    </div>
  );
}
