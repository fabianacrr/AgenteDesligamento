const unavailable =
  "Não foi possível conectar ao sistema. Tente novamente em instantes.";
const invalidResponse =
  "O sistema retornou uma resposta inválida. Tente novamente em instantes.";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function api(
  url: string,
  body?: unknown,
  method = "POST",
  signal?: AbortSignal,
) {
  let response: Response;
  let text: string;
  try {
    response = await fetch("/api" + url, {
      credentials: "same-origin",
      ...(signal ? { signal } : {}),
      ...(body !== undefined
        ? {
            method,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }
        : {}),
    });
    text = await response.text();
  } catch {
    // Do not retry requests: an interrupted write may already have succeeded.
    throw new ApiError(unavailable);
  }

  if (response.status === 401 && url !== "/login" && url !== "/session")
    window.dispatchEvent(new Event("session-expired"));

  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    // A development proxy or reverse proxy may return an empty body or HTML.
    // Never show its raw response or a JSON parser error to the user.
  }

  if (response.status === 403 && data?.code === "PASSWORD_CHANGE_REQUIRED")
    window.dispatchEvent(new Event("password-change-required"));

  if (!response.ok) {
    const message =
      typeof data?.error === "string" && data.error.trim()
        ? data.error
        : response.status === 401 && url !== "/login"
          ? "Sua sessão expirou. Entre novamente."
          : unavailable;
    throw new ApiError(message, response.status);
  }

  if (data === null || typeof data !== "object")
    throw new ApiError(invalidResponse, response.status);

  return data;
}
