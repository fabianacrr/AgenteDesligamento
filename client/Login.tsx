import { useState, type FormEventHandler } from "react";
import { Eye, EyeOff, LockKeyhole } from "lucide-react";
import { PortalBrand } from "./PortalBrand";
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
      <header className="login-header portal-header">
        <PortalBrand />
        <span className="login-restricted">Acesso restrito</span>
      </header>

      <main className="login-content">
        <section className="login-panel" aria-labelledby="login-title">
          <span className="login-eyebrow">RECURSOS HUMANOS</span>
          <h1 id="login-title">Escuta de Saída</h1>
          <p className="login-description">
            Acesso exclusivo às pessoas cadastradas pelo administrador do RH.
          </p>

          <form onSubmit={onSubmit} aria-busy={busy}>
            <div className="login-field">
              <label htmlFor="login-user">E-mail ou usuário</label>
              <input
                id="login-user"
                name="user"
                placeholder="Seu e-mail corporativo ou usuário de recuperação"
                inputMode="email"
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
            Esqueceu sua senha? Solicite a redefinição ao administrador do RH.
          </p>
          <p className="login-help">
            Use seu e-mail @magnumtires.com.br e a senha recebida do
            administrador.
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
