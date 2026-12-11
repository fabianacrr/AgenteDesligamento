import { test, expect } from "@playwright/test";
test("toques simulados percorrem as perguntas pelo mesmo processamento da integração", async ({
  page,
}, info) => {
  await page.goto("/");
  await page.getByLabel("E-mail ou usuário", { exact: true }).fill("rh");
  await page.getByLabel("Senha", { exact: true }).fill("teste-browser-123");
  await page.getByRole("button", { name: "Entrar no painel" }).click();
  await page.getByRole("tab", { name: "Cadastro manual" }).click();
  const name = "Teste de toque " + info.project.name + " " + Date.now();
  await page.getByLabel("Nome da pessoa").fill(name);
  await page.getByLabel("Unidade", { exact: true }).fill("DIST PE");
  await page.getByLabel("Setor", { exact: true }).selectOption("Comercial");
  await page
    .getByLabel("Tipo de desligamento", { exact: true })
    .selectOption("Pedido de demissão");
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
  const records = await (await page.request.get("/api/surveys")).json();
  const record = records.find((row: any) => row.name === name);
  const initial = await (
    await page.request.get(`/api/surveys/${record.id}`)
  ).json();
  const opening = initial.messages.find(
    (message: any) => message.kind === "opening",
  );
  expect(opening.text).not.toMatch(/^\d+\s*[—–-]\s+/m);
  expect(opening.text).toContain("Selecionar motivo");
  expect(opening.interaction.choices).toHaveLength(8);
  await expect(dialog.locator(".demo-choice-buttons button")).toHaveCount(8);
  await dialog
    .locator(".demo-choice-buttons")
    .getByRole("button", { name: "Outro motivo", exact: true })
    .click();
  await expect(dialog.locator(".demo-choice-buttons button")).toHaveCount(1);
  await dialog
    .getByLabel("Resposta da pessoa")
    .fill("Mudança para outra cidade");
  await dialog.getByRole("button", { name: "Simular recebimento" }).click();
  await expect(dialog).toContainText(
    "Detalhe informado: Mudança para outra cidade",
  );
  await expect(dialog).toContainText("Classificação automática: Outro motivo");
  await expect(dialog.locator(".demo-choice-buttons button")).toHaveCount(8);
  await dialog
    .locator(".demo-choice-buttons")
    .getByRole("button", { name: "Nenhum outro motivo", exact: true })
    .click();
  // The current suggestion menu contains seven improvements and Pular.
  await expect(dialog.locator(".demo-choice-buttons button")).toHaveCount(8);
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
