import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "./api";
export type Session = {
  user?: {
    id: string;
    username: string;
    email?: string;
    name: string;
    role: "master" | "user";
    active?: boolean;
    recovery?: boolean;
    mustChangePassword?: boolean;
  };
  demo?: boolean;
  local?: boolean;
  passwordless?: boolean;
};
type Access = {
  phase: "checking" | "ready" | "login" | "unavailable";
  session: Session | null;
  message: string;
  retrying: boolean;
};
const initial: Access = {
  phase: "checking",
  session: null,
  message: "",
  retrying: false,
};
export function useSession() {
  const [access, setAccess] = useState<Access>(initial);
  const current = useRef(access);
  const epoch = useRef(0);
  const mounted = useRef(false);
  const inFlight = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const failures = useRef(0);
  const probe = useRef<() => Promise<void>>(async () => {});
  const publish = useCallback((next: Access) => {
    current.current = next;
    if (mounted.current) setAccess(next);
  }, []);
  const setSession = useCallback(
    (session: Session | null) => {
      epoch.current++;
      controller.current?.abort();
      clearTimeout(retryTimer.current);
      inFlight.current = false;
      failures.current = 0;
      publish({
        phase: session ? "ready" : "login",
        session,
        message: "",
        retrying: false,
      });
    },
    [publish],
  );
  const refreshSession = useCallback(async () => {
    if (!mounted.current || inFlight.current) return;
    clearTimeout(retryTimer.current);
    inFlight.current = true;
    const request = ++epoch.current;
    const abort = new AbortController();
    controller.current = abort;
    const timeout = setTimeout(() => abort.abort(), 8000);
    publish({
      ...current.current,
      phase:
        current.current.phase === "unavailable"
          ? "unavailable"
          : current.current.session
            ? "ready"
            : "checking",
      retrying: true,
    });
    try {
      const session = await api("/session", undefined, "GET", abort.signal);
      if (!mounted.current || request !== epoch.current) return;
      if (
        !session ||
        Array.isArray(session) ||
        (typeof session.demo !== "boolean" &&
          typeof session.local !== "boolean")
      )
        throw new ApiError(
          "O sistema retornou uma resposta inválida. Tente novamente em instantes.",
        );
      failures.current = 0;
      publish({ phase: "ready", session, message: "", retrying: false });
    } catch (error) {
      if (!mounted.current || request !== epoch.current) return;
      if (error instanceof ApiError && error.status === 401) {
        failures.current = 0;
        publish({
          phase: "login",
          session: null,
          message: "",
          retrying: false,
        });
      } else {
        publish({
          ...current.current,
          phase: "unavailable",
          retrying: false,
          message:
            error instanceof Error
              ? error.message
              : "Não foi possível conectar ao sistema.",
        });
        const delay = Math.min(
          2000 * 2 ** Math.min(failures.current++, 4),
          30000,
        );
        // Only this read-only session probe is retried, never form submissions.
        retryTimer.current = setTimeout(() => void probe.current(), delay);
      }
    } finally {
      clearTimeout(timeout);
      if (request === epoch.current) {
        inFlight.current = false;
        controller.current = null;
      }
    }
  }, [publish]);
  probe.current = refreshSession;
  useEffect(() => {
    mounted.current = true;
    void refreshSession();
    // A stale 401 from another request must be checked against the current session.
    const expired = () => {
      void refreshSession();
    };
    const online = () => {
      if (current.current.phase === "unavailable") void refreshSession();
    };
    window.addEventListener("session-expired", expired);
    window.addEventListener("password-change-required", expired);
    window.addEventListener("online", online);
    return () => {
      mounted.current = false;
      epoch.current++;
      inFlight.current = false;
      controller.current?.abort();
      clearTimeout(retryTimer.current);
      window.removeEventListener("session-expired", expired);
      window.removeEventListener("password-change-required", expired);
      window.removeEventListener("online", online);
    };
  }, [refreshSession]);
  return { ...access, setSession, refreshSession };
}
