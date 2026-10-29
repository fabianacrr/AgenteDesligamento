import { test, expect } from "@playwright/test";
test("reenviar ao mesmo número pede confirmação e mantém as pesquisas anteriores", async ({
  page,
}, info) => {
  await page.goto("/");
  await page.getByLabel("Usuário", { exact: true }).fill("rh");
  await page.getByLabel("Senha", { exact: true }).fill("teste-browser-123");
  await page.getByRole("button", { name: "Entrar no painel" }).click();
  const name = "Reenvio " + info.project.name + " " + Date.now();
  await page.getByLabel("Nome da pessoa").fill(name);
  await page.getByLabel("Região", { exact: true }).fill("Nordeste");
  await page.getByLabel("Setor", { exact: true }).fill("Comercial");
  await page
    .getByRole("textbox", { name: "WhatsApp com DDD", exact: true })
    .fill(info.project.name === "desktop" ? "87999996666" : "88999995555");
  await page
    .getByRole("button", { name: "Enviar convite", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Mensagem enviada");
  const rows = page.getByRole("row").filter({ hasText: name });
  page.once("dialog", (d) => d.dismiss());
  await rows
    .getByRole("button", { name: "Enviar novamente", exact: true })
    .click();
  await expect(rows).toHaveCount(1);
  const complete = async () => {
    await rows.first().getByRole("button", { name: "Ver respostas" }).click();
    const dialog = page.getByRole("dialog");
    for (const label of [
      "Salário e benefícios",
      "Nenhum outro motivo",
      "Pular",
    ])
      await dialog
        .locator(".demo-choice-buttons")
        .getByRole("button", { name: label, exact: true })
        .click();
    await expect(dialog.getByText("concluída", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Fechar detalhes" }).click();
  };
  await complete();
  const before = await page.evaluate(
    async () => await (await fetch("/api/surveys")).json(),
  );
  const source = before.find((s: any) => s.name === name);
  page.once("dialog", (d) => d.accept());
  await rows
    .getByRole("button", { name: "Enviar novamente", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText(
    "Nova pesquisa enviada ao mesmo número",
  );
  await expect(rows).toHaveCount(2);
  const after = await page.evaluate(
    async () => await (await fetch("/api/surveys")).json(),
  );
  const matching = after.filter((s: any) => s.name === name);
  expect(matching[0].phone).toBe(source.phone);
  expect(matching[0].id).not.toBe(source.id);
  expect(matching[1].status).toBe("concluída");
  await complete();
});
