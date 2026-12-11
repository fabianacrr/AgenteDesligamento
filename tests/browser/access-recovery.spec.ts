import { test, expect } from "@playwright/test";

const session = { local: true, demo: false, passwordless: true };
test.beforeEach(async ({ page }) => {
  await page.route("**/api/surveys", (r) => r.fulfill({ json: [] }));
  await page.route("**/api/whatsapp/status", (r) =>
    r.fulfill({ json: { connected: false, status: "desconectado" } }),
  );
});

test("503 inicial mostra reconexão e retorna automaticamente ao painel sem pedir senha", async ({
  page,
}) => {
  await page.clock.install();
  let available = false;
  await page.route("**/api/session", (r) =>
    available
      ? r.fulfill({ json: session })
      : r.fulfill({
          status: 503,
          json: { error: "Sistema temporariamente indisponível" },
        }),
  );
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Conexão indisponível", exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("Senha", { exact: true })).toHaveCount(0);
  available = true;
  await page.clock.runFor(2100);
  await expect(
    page.getByRole("heading", { name: "Pesquisas de saída", exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("Senha", { exact: true })).toHaveCount(0);
});

test("erro de rede permite tentar novamente sem recarregar a página", async ({
  page,
}) => {
  let available = false;
  await page.route("**/api/session", (r) =>
    available ? r.fulfill({ json: session }) : r.abort("connectionfailed"),
  );
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Conexão indisponível", exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("Senha", { exact: true })).toHaveCount(0);
  available = true;
  await page
    .getByRole("button", { name: "Tentar novamente", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Pesquisas de saída", exact: true }),
  ).toBeVisible();
});

test("401 confirmado mostra login e mantém o erro de credenciais sem repetir o envio", async ({
  page,
}) => {
  await page.clock.install();
  let checks = 0,
    logins = 0;
  await page.route("**/api/session", (r) => {
    checks++;
    return r.fulfill({ status: 401, json: { error: "Entre para continuar." } });
  });
  await page.route("**/api/login", (r) => {
    logins++;
    return r.fulfill({
      status: 401,
      json: { error: "Usuário ou senha incorretos." },
    });
  });
  await page.goto("/");
  await page.getByLabel("E-mail ou usuário", { exact: true }).fill("rh");
  await page.getByLabel("Senha", { exact: true }).fill("ficticia");
  await page.getByRole("button", { name: "Entrar no painel" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Usuário ou senha incorretos.",
  );
  await page.clock.runFor(30000);
  expect(checks).toBe(1);
  expect(logins).toBe(1);
  await expect(
    page.getByRole("heading", { name: "Conexão indisponível" }),
  ).toHaveCount(0);
});

test("falha ao consultar sessão após login não pede senha novamente nem repete POST", async ({
  page,
}) => {
  await page.clock.install();
  let state: "login" | "offline" | "ready" = "login",
    logins = 0;
  await page.route("**/api/session", (r) =>
    state === "ready"
      ? r.fulfill({ json: session })
      : r.fulfill({
          status: state === "login" ? 401 : 503,
          json: { error: "Acesso indisponível" },
        }),
  );
  await page.route("**/api/login", (r) => {
    logins++;
    state = "offline";
    return r.fulfill({ json: { ok: true } });
  });
  await page.goto("/");
  await page.getByLabel("E-mail ou usuário", { exact: true }).fill("rh");
  await page.getByLabel("Senha", { exact: true }).fill("ficticia");
  await page.getByRole("button", { name: "Entrar no painel" }).click();
  await expect(
    page.getByRole("heading", { name: "Conexão indisponível", exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("Senha", { exact: true })).toHaveCount(0);
  state = "ready";
  await page.clock.runFor(2100);
  await expect(
    page.getByRole("heading", { name: "Pesquisas de saída", exact: true }),
  ).toBeVisible();
  expect(logins).toBe(1);
});

test("revalidação preserva formulário e um aviso antigo de 401 não derruba sessão válida", async ({
  page,
}) => {
  let available = true,
    checks = 0;
  await page.route("**/api/session", (r) => {
    checks++;
    return available
      ? r.fulfill({ json: session })
      : r.fulfill({ status: 503, json: { error: "Sistema indisponível" } });
  });
  await page.goto("/");
  await page.getByRole("tab", { name: "Cadastro manual" }).click();
  await page.getByLabel("Nome da pessoa").fill("Rascunho preservado");
  available = false;
  await page.evaluate(() => window.dispatchEvent(new Event("session-expired")));
  await expect(
    page.getByRole("heading", { name: "Conexão indisponível", exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("Senha", { exact: true })).toHaveCount(0);
  available = true;
  await page
    .getByRole("button", { name: "Tentar novamente", exact: true })
    .click();
  await expect(page.getByLabel("Nome da pessoa")).toHaveValue(
    "Rascunho preservado",
  );
  const before = checks;
  await page.evaluate(() => window.dispatchEvent(new Event("session-expired")));
  await expect.poll(() => checks).toBeGreaterThan(before);
  await expect(page.getByLabel("Nome da pessoa")).toHaveValue(
    "Rascunho preservado",
  );
  await expect(page.getByLabel("Senha", { exact: true })).toHaveCount(0);
});
