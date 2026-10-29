import { test, expect } from "@playwright/test";
test("toques simulados percorrem as perguntas pelo mesmo processamento da integração", async ({
  page,
}, info) => {
  await page.goto("/");
  await page.getByLabel("Usuário", { exact: true }).fill("rh");
  await page.getByLabel("Senha", { exact: true }).fill("teste-browser-123");
  await page.getByRole("button", { name: "Entrar no painel" }).click();
  const name = "Teste de toque " + info.project.name + " " + Date.now();
  await page.getByLabel("Nome da pessoa").fill(name);
  await page.getByLabel("Região", { exact: true }).fill("Nordeste");
  await page.getByLabel("Setor", { exact: true }).fill("Comercial");
  await page
    .getByRole("textbox", { name: "WhatsApp com DDD", exact: true })
    .fill(info.project.name === "desktop" ? "84999998888" : "85999997777");
  await page
    .getByRole("button", { name: "Enviar convite", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Mensagem enviada");
  await page
    .getByRole("row")
    .filter({ hasText: name })
    .getByRole("button", { name: "Ver respostas" })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator(".demo-choice-buttons button")).toHaveCount(7);
  await dialog
    .locator(".demo-choice-buttons")
    .getByRole("button", { name: "Salário e benefícios", exact: true })
    .click();
  await expect(dialog).toContainText("Classificação: Salário e benefícios");
  await expect(dialog.locator(".demo-choice-buttons button")).toHaveCount(8);
  await dialog
    .locator(".demo-choice-buttons")
    .getByRole("button", { name: "Nenhum outro motivo", exact: true })
    .click();
  await expect(dialog.locator(".demo-choice-buttons button")).toHaveCount(1);
  await expect(
    dialog.getByRole("button", { name: "Falar com o RH", exact: true }),
  ).toHaveCount(0);
  await dialog
    .locator(".demo-choice-buttons")
    .getByRole("button", { name: "Pular", exact: true })
    .click();
  await expect(dialog.getByText("concluída", { exact: true })).toBeVisible();
  await expect(dialog.locator(".demo-choice-buttons")).toHaveCount(0);
});
