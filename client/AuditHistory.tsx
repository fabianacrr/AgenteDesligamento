import { auditLabels, type AuditEvent } from "../server/audit-types";
export function AuditHistory({ events = [] }: { events?: AuditEvent[] }) {
  return (
    <details className="audit-history">
      <summary>Histórico de ações ({events.length})</summary>
      <p>Identificação pela conta autenticada no sistema.</p>
      {!events.length ? (
        <p>Nenhuma ação registrada após a ativação do histórico.</p>
      ) : (
        <ol>
          {events.map((event) => (
            <li key={event.id}>
              <strong>
                {auditLabels[event.action]} ·{" "}
                {event.phase === "requested"
                  ? "Solicitada"
                  : event.phase === "failed"
                    ? "Não concluída"
                    : "Registrada"}
              </strong>
              <span>
                Conta: {event.account} ·{" "}
                {new Date(event.at).toLocaleString("pt-BR")}
              </span>
              {event.details?.phone && (
                <small>WhatsApp: {event.details.phone}</small>
              )}
              {event.details?.communicated !== undefined && (
                <small>
                  Comunicação confirmada:{" "}
                  {event.details.communicated ? "Sim" : "Não"}
                </small>
              )}
              {typeof event.details?.validatedSector === "string" && (
                <small>
                  Setor validado: {event.details.validatedSector || "Pendente"}
                </small>
              )}
              {event.details?.sendStatus && (
                <small>Estado do envio: {event.details.sendStatus}</small>
              )}
            </li>
          ))}
        </ol>
      )}
    </details>
  );
}
