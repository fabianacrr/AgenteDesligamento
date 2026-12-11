import { RefreshCw } from "lucide-react";
import { PortalBrand } from "./PortalBrand";
import "./login.css";
export function ConnectionUnavailable({
  message,
  retrying,
  onRetry,
}: {
  message: string;
  retrying: boolean;
  onRetry: () => void;
}) {
  return (
    <div className="login-page">
      <header className="login-header portal-header">
        <PortalBrand />
      </header>
      <main className="login-content">
        <section className="login-panel" aria-labelledby="connection-title">
          <span className="login-eyebrow">ESCUTA DE SAÍDA</span>
          <h1 id="connection-title">Conexão indisponível</h1>
          <p className="login-description">
            Não foi possível verificar seu acesso. Quando a conexão voltar, o
            sistema tentará abrir o painel novamente.
          </p>
          <p role="status">{message}</p>
          <button
            type="button"
            className="login-submit"
            disabled={retrying}
            onClick={onRetry}
          >
            <RefreshCw size={18} aria-hidden="true" />{" "}
            {retrying ? "Verificando conexão…" : "Tentar novamente"}
          </button>
          <p className="login-help">
            A conexão é verificada automaticamente. Nenhum formulário será
            reenviado.
          </p>
        </section>
      </main>
    </div>
  );
}
