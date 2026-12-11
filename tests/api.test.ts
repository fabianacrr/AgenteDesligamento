import { test } from "node:test";
import assert from "node:assert/strict";
import { api, ApiError } from "../client/api.js";

test("resposta vazia ou HTML do proxy não expõe erro de JSON e não repete o envio", async (t) => {
  for (const body of ["", "<html>Internal Server Error</html>"]) {
    const fetch = t.mock.method(
      globalThis,
      "fetch",
      async () => new Response(body, { status: 500 }),
    );
    await assert.rejects(api("/login", { user: "rh", password: "ficticia" }), {
      name: "ApiError",
      message:
        "Não foi possível conectar ao sistema. Tente novamente em instantes.",
      status: 500,
    });
    assert.equal(fetch.mock.callCount(), 1);
    fetch.mock.restore();
  }
});

test("resposta inválida com status 200 não é aceita como acesso bem-sucedido", async (t) => {
  for (const body of ["", "<html>Login</html>", "null", '"ok"']) {
    const fetch = t.mock.method(
      globalThis,
      "fetch",
      async () => new Response(body, { status: 200 }),
    );
    await assert.rejects(api("/login", {}), {
      name: "ApiError",
      message:
        "O sistema retornou uma resposta inválida. Tente novamente em instantes.",
    });
    fetch.mock.restore();
  }
});

test("falha de rede usa aviso de conexão", async (t) => {
  t.mock.method(globalThis, "fetch", async () => {
    throw new TypeError("Failed to fetch");
  });
  await assert.rejects(
    api("/login", {}),
    (error: unknown) =>
      error instanceof ApiError &&
      error.status === undefined &&
      error.message ===
        "Não foi possível conectar ao sistema. Tente novamente em instantes.",
  );
});

test("credenciais inválidas e limite de tentativas mantêm a mensagem do servidor", async (t) => {
  for (const [status, message] of [
    [401, "Usuário ou senha incorretos."],
    [429, "Muitas tentativas. Aguarde 15 minutos."],
  ] as const) {
    const fetch = t.mock.method(
      globalThis,
      "fetch",
      async () => new Response(JSON.stringify({ error: message }), { status }),
    );
    await assert.rejects(api("/login", {}), {
      name: "ApiError",
      status,
      message,
    });
    fetch.mock.restore();
  }
});

test("sessão expirada dispara evento mesmo com corpo vazio", async (t) => {
  const target = new EventTarget();
  let expired = 0;
  target.addEventListener("session-expired", () => expired++);
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    value: target,
    configurable: true,
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else Reflect.deleteProperty(globalThis, "window");
  });
  t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("", { status: 401 }),
  );
  await assert.rejects(api("/surveys"), { name: "ApiError", status: 401 });
  assert.equal(expired, 1);
});

test("respostas JSON válidas de login, sessão e listagem continuam funcionando", async (t) => {
  for (const expected of [{ ok: true }, { demo: true, local: false }, []]) {
    const fetch = t.mock.method(
      globalThis,
      "fetch",
      async () => new Response(JSON.stringify(expected), { status: 200 }),
    );
    assert.deepEqual(await api("/session"), expected);
    fetch.mock.restore();
  }
});

test("consulta de sessão com 401 não dispara novo evento de expiração", async (t) => {
  const target = new EventTarget();
  let expired = 0;
  target.addEventListener("session-expired", () => expired++);
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    value: target,
    configurable: true,
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else Reflect.deleteProperty(globalThis, "window");
  });
  t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("", { status: 401 }),
  );
  await assert.rejects(api("/session"), { name: "ApiError", status: 401 });
  assert.equal(expired, 0);
});
