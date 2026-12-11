import { test, expect } from "@playwright/test";

test("master cadastra conta individual e a pessoa altera sua senha", async ({
  page,
}, info) => {
  const username = `ana-${info.project.name}-${Date.now()}@magnumtires.com.br`;
  const initial = "senha-inicial-teste-123";
  const updated = "senha-nova-teste-456";
  async function login(user: string, password: string) {
    await page.getByLabel("E-mail ou usuário", { exact: true }).fill(user);
    await page.getByLabel("Senha", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Entrar no painel" }).click();
    await expect(
      page.getByRole("heading", { name: "Pesquisas de saída", exact: true }),
    ).toBeVisible();
  }
  async function navigate(name: string) {
    const button = page
      .locator("aside")
      .getByRole("button", { name, exact: true });
    if (!(await button.isVisible()))
      await page.getByRole("button", { name: "Abrir menu" }).click();
    await button.click();
  }
  async function logout() {
    await page
      .locator("header")
      .getByRole("button", { name: "Sair", exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: "Entrar no painel" }),
    ).toBeVisible();
  }
  await page.goto("/");
  await login("rh", "teste-browser-123");
  await navigate("Minha conta");
  await page
    .getByRole("button", { name: "Ver pessoas e e-mails cadastrados" })
    .click();
  await page.getByLabel("Nome", { exact: true }).fill("Ana RH teste");
  await page.getByLabel("E-mail", { exact: true }).fill(username);
  await page.getByLabel("Senha inicial", { exact: true }).fill(initial);
  await page.getByRole("button", { name: "Criar usuário" }).click();
  await expect(page.getByRole("status")).toContainText("Usuário criado");
  await expect(page.locator(".accounts-list")).toContainText(username);
  await logout();
  await login(username, initial);
  await expect(
    page
      .locator("aside")
      .getByRole("button", { name: "Usuários", exact: true }),
  ).toHaveCount(0);
  await navigate("Minha conta");
  await page.getByLabel("Senha atual", { exact: true }).fill(initial);
  await page.getByLabel("Nova senha", { exact: true }).fill(updated);
  await page
    .getByLabel("Confirmar nova senha", { exact: true })
    .fill("outra-senha-diferente");
  await page.getByRole("button", { name: "Salvar nova senha" }).click();
  await expect(page.getByRole("alert")).toContainText("confirmação");
  await page.getByLabel("Confirmar nova senha", { exact: true }).fill(updated);
  await page.getByRole("button", { name: "Salvar nova senha" }).click();
  await expect(page.getByRole("status")).toContainText("Senha atualizada");
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Pesquisas de saída", exact: true }),
  ).toBeVisible();
  await logout();
  await login(username, updated);
  await navigate("Minha conta");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
});
