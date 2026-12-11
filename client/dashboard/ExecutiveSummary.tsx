import {
  Sparkles,
  ArrowUpRight,
  MessageSquare,
  Lightbulb,
  Clock3,
  ChevronDown,
} from "lucide-react";
import type { ExecutiveSummary as Summary } from "../../server/dashboard-summary";
import "./summary.css";
import { useState } from "react";

export function ExecutiveSummary({
  summary,
  busy,
  onExplore,
}: {
  summary?: Summary;
  busy: boolean;
  onExplore: (ids: string[], title: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  if (!summary) return null;
  const pending = busy || summary.status === "pending";
  const ready = !pending && summary.status === "ready";
  return (
    <section
      className={`ref-panel pa-executive-summary ${ready ? "is-ready" : "is-idle"}`}
      aria-label="Resumo inteligente dos relatos"
      aria-busy={pending}
    >
      <header>
        <span className="pa-summary-icon">
          <Sparkles size={20} />
        </span>
        <div>
          <h2>O que os relatos mostram</h2>
          <p>
            {ready
              ? `${summary.analyzedBase} pesquisas analisadas · interpretação dos relatos com IA`
              : "Uma leitura dos temas e sugestões de quem respondeu"}
          </p>
        </div>
        {ready && <span className="pa-summary-badge">Resumo inteligente</span>}
      </header>
      {pending && (
        <p role="status" className="pa-summary-state">
          <Clock3 size={15} />
          Analisando os relatos deste recorte…
        </p>
      )}
      {!pending && summary.status === "disabled" && (
        <p className="pa-summary-state">
          O resumo inteligente estará disponível após configurar a integração
          com a OpenAI.
        </p>
      )}
      {!pending && summary.status === "empty" && (
        <p className="pa-summary-state">
          O resumo aparecerá quando houver pesquisas concluídas com respostas
          para analisar.
        </p>
      )}
      {!pending && summary.status === "unavailable" && (
        <p role="status" className="pa-summary-state">
          O resumo está temporariamente indisponível. Uma nova tentativa será
          feita automaticamente.
        </p>
      )}
      {ready && (
        <>
          <div
            className="pa-summary-findings"
            data-count={Math.min(summary.findings?.length || 0, 3)}
          >
            {summary.findings?.map((finding, index) => (
              <article
                key={`${finding.kind}-${index}`}
                hidden={!expanded && index >= 3}
                data-kind={finding.kind}
              >
                <span className="pa-summary-kind">
                  {finding.kind === "sugestao" ? (
                    <Lightbulb size={14} />
                  ) : (
                    <MessageSquare size={14} />
                  )}{" "}
                  {finding.kind === "sugestao"
                    ? "Sugestão de melhoria"
                    : "Assunto dos relatos"}
                </span>
                <h3>{finding.title}</h3>
                {finding.scope && (
                  <small className="pa-summary-scope">
                    {finding.scope === "Não informado"
                      ? "Tipo de desligamento não informado"
                      : finding.scope}
                  </small>
                )}
                <p>{finding.description}</p>
                <button
                  type="button"
                  onClick={() =>
                    onExplore(
                      [...new Set(finding.evidence.map((e) => e.surveyId))],
                      finding.title,
                    )
                  }
                >
                  <span className="pa-summary-support-count">
                    {finding.support}
                  </span>{" "}
                  {finding.support === 1
                    ? "relato de apoio"
                    : "relatos de apoio"}
                  <ArrowUpRight size={14} />
                </button>
              </article>
            ))}
          </div>
          <footer>
            <span>
              Leitura exploratória; consulte os relatos antes de definir ações.
              {summary.limited
                ? ` Amostra limitada a ${summary.analyzedBase} pesquisas recentes; textos extensos podem ter sido reduzidos.`
                : ""}
            </span>
            {(summary.findings?.length || 0) > 3 && (
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => setExpanded((v) => !v)}
              >
                {expanded ? "Mostrar menos" : "Ver todos os destaques"}
                <ChevronDown size={14} aria-hidden="true" />
              </button>
            )}
            {summary.generatedAt && (
              <small className="pa-summary-updated">
                <Clock3 size={12} aria-hidden="true" />
                Atualizado em{" "}
                <time dateTime={summary.generatedAt}>
                  {new Date(summary.generatedAt).toLocaleString("pt-BR")}
                </time>
              </small>
            )}
          </footer>
        </>
      )}
    </section>
  );
}
