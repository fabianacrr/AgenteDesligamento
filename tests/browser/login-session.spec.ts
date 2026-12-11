import { test, expect } from "@playwright/test";

test("login autentica, preserva sessão ao recarregar e permite sair", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("E-mail ou usuário", { exact: true }).fill("rh");
  await page.getByLabel("Senha", { exact: true }).fill("teste-browser-123");
  await page.getByRole("button", { name: "Entrar no painel" }).click();
  await expect(
    page.getByRole("heading", { name: "Pesquisas de saída", exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Pesquisas de saída", exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("Senha", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Sair", exact: true }).first().click();
  await expect(page.getByLabel("Senha", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Senha", { exact: true })).toBeVisible();
});
