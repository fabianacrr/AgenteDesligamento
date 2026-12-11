import {
  ArrowUpRight,
  CheckCheck,
  Clock3,
  MapPin,
  MessageSquare,
} from "lucide-react";
import type { DashboardSnapshot } from "../../server/metrics";
import { reasonLabel } from "../../server/reason-options";

import { reportingLanguage } from "../../server/reporting-language";

type Record = DashboardSnapshot["records"][number];
export function ResponseCard({
  record: r,
  onOpen,
}: {
  record: Record;
  onOpen: (id: string) => void;
}) {
  const language = reportingLanguage(r.separationType);
  const completed = r.status === "concluída";
  const count = Math.min(3, r.answers.length);
  return (
    <button
      className="bi-response-row"
      onClick={() => onOpen(r.id)}
      aria-label={`Abrir respostas de ${r.name}`}
    >
      <div className="bi-response-top">
        <span className="avatar">
          {r.name
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map((part) => part[0])
            .join("")
            .toLocaleUpperCase("pt-BR")}
        </span>
        <span className="pa-response-person">
          <strong>{r.name}</strong>
          <small>
            {new Date(r.sentAt).toLocaleString("pt-BR", {
              dateStyle: "short",
              timeStyle: "short",
            })}
          </small>
        </span>
        <span className="pa-response-status" data-status={r.status}>
          {completed ? <CheckCheck size={14} /> : <Clock3 size={14} />}{" "}
          {r.status.charAt(0).toLocaleUpperCase("pt-BR") + r.status.slice(1)}
        </span>
        <span className="pa-response-open">
          Ver detalhes <ArrowUpRight size={16} />
        </span>
      </div>
      <div className="pa-response-context">
        <span>
          <MapPin size={13} />
          {r.unit || "Unidade não informada"}
        </span>
        <span>{r.sector || "Setor não informado"}</span>
        {r.separationType && <span>{r.separationType}</span>}
        <span className="pa-response-progress">{count} de 3 respostas</span>
      </div>
      <div className="bi-original-answers">
        {[
          language.mainLabel,
          language.additionalLabel,
          "Sugestão de melhoria",
        ].map((label, index) => {
          const category = index === 0 ? r.main : r.additional;
          const answer = r.answers[index];
          const extra =
            index < 2
              ? r.otherDetails?.[index === 0 ? "main" : "additional"]
              : undefined;
          return (
            <div key={label} data-answer={index}>
              <span className="pa-answer-label">
                {index === 2 && <MessageSquare size={13} />} {label}
              </span>
              {index < 2 && (
                <strong className="pa-answer-category">
                  {category
                    ? reasonLabel(category)
                    : !answer
                      ? "Aguardando resposta"
                      : index === 1 &&
                          /^(não|nao|nenhum)[.!\s]*$/i.test(answer.trim())
                        ? "Nenhum outro motivo"
                        : "Sem classificação"}
                </strong>
              )}
              {index < 2 && answer && /^\d+$/.test(answer.trim()) && (
                <small className="pa-original-caption">Resposta original</small>
              )}
              <p className={!answer ? "pa-answer-empty" : undefined}>
                {answer || "Ainda não respondida"}
              </p>
              {extra && <p>Detalhe informado: {extra}</p>}
            </div>
          );
        })}
      </div>
      <div className="pa-response-bottom">
        <div className="bi-tags">
          {r.themes.map((theme) => (
            <span key={theme}>{theme}</span>
          ))}
        </div>
        {r.review && (
          <span className="bi-exploratory">Classificação sinalizada</span>
        )}
      </div>
    </button>
  );
}
