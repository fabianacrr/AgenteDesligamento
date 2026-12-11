import { test, expect } from "@playwright/test";

test("administrador redefine senha e pessoa precisa trocá-la antes de acessar pesquisas", async ({
  page,
}, info) => {
  const email = `reset-${info.project.name}-${Date.now()}@magnumtires.com.br`;
  async function login(user: string, password: string) {
    await page.getByLabel("E-mail ou usuário", { exact: true }).fill(user);
    await page.getByLabel("Senha", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Entrar no painel" }).click();
  }
  await page.goto("/");
  await expect(
    page.getByText(
      "Esqueceu sua senha? Solicite a redefinição ao administrador do RH.",
    ),
  ).toBeVisible();
  await login("rh", "teste-browser-123");
  await expect(
    page.getByRole("heading", { name: "Pesquisas de saída", exact: true }),
  ).toBeVisible();
  const created = await page.request.post("/api/users", {
    headers: { origin: "http://127.0.0.1:3101" },
    data: {
      email,
      name: "Pessoa teste redefinição",
      password: "initial-reset-browser-123",
    },
  });
  expect(created.ok()).toBeTruthy();
  const nav = page
    .locator("aside")
    .getByRole("button", { name: "Usuários", exact: true });
  if (!(await nav.isVisible()))
    await page.getByRole("button", { name: "Abrir menu" }).click();
  await nav.click();
  const row = page.locator(".accounts-list li").filter({ hasText: email });
  page.once("dialog", (d) => d.dismiss());
  await row
    .getByRole("button", { name: "Redefinir senha", exact: true })
    .click();
  await expect(
    page.getByLabel("Senha temporária", { exact: true }),
  ).toHaveCount(0);
  page.once("dialog", (d) => d.accept());
  await row
    .getByRole("button", { name: "Redefinir senha", exact: true })
    .click();
  const secret = page.getByLabel("Senha temporária", { exact: true });
  await expect(secret).toBeVisible();
  const temporary = await secret.inputValue();
  expect(temporary.length).toBeGreaterThanOrEqual(12);
  await expect(row).toContainText("Troca de senha pendente");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.getByRole("button", { name: "Já anotei, fechar" }).click();
  await expect(secret).toHaveCount(0);
  await page.reload();
  await expect(secret).toHaveCount(0);
  await page
    .locator("header")
    .getByRole("button", { name: "Sair", exact: true })
    .click();
  await login(email, temporary);
  await expect(
    page.getByRole("heading", { name: "Defina sua nova senha" }),
  ).toBeVisible();
  await expect(page.locator("aside")).toHaveCount(0);
  expect((await page.request.get("/api/surveys")).status()).toBe(403);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Defina sua nova senha" }),
  ).toBeVisible();
  await page.getByLabel("Senha atual", { exact: true }).fill(temporary);
  await page
    .getByLabel("Nova senha", { exact: true })
    .fill("updated-reset-browser-456");
  await page
    .getByLabel("Confirmar nova senha", { exact: true })
    .fill("different-reset-password");
  await page.getByRole("button", { name: "Salvar nova senha" }).click();
  await expect(page.getByRole("alert")).toContainText("confirmação");
  await page
    .getByLabel("Confirmar nova senha", { exact: true })
    .fill("updated-reset-browser-456");
  await page.getByRole("button", { name: "Salvar nova senha" }).click();
  await expect(
    page.getByRole("heading", { name: "Pesquisas de saída", exact: true }),
  ).toBeVisible();
  expect((await page.request.get("/api/surveys")).status()).toBe(200);
  await page
    .locator("header")
    .getByRole("button", { name: "Sair", exact: true })
    .click();
  await login(email, temporary);
  await expect(page.getByRole("alert")).toContainText("incorretos");
  await login(email, "updated-reset-browser-456");
  await expect(
    page.getByRole("heading", { name: "Pesquisas de saída", exact: true }),
  ).toBeVisible();
});
