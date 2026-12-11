import { test, expect } from "@playwright/test";
import { defaultUnits } from "../../server/unit-options.js";

test("analista registra e corrige o tipo de desligamento sem alterar respostas", async ({
  page,
}, info) => {
  await page.goto("/");
  await page.getByLabel("E-mail ou usuário", { exact: true }).fill("rh");
  await page.getByLabel("Senha", { exact: true }).fill("teste-browser-123");
  await page.getByRole("button", { name: "Entrar no painel" }).click();
  await page.getByRole("tab", { name: "Cadastro manual" }).click();
  await expect(page.getByLabel("Região", { exact: true })).toHaveCount(0);
  const unit = page.getByLabel("Unidade", { exact: true });
  await expect(unit).toHaveAttribute("required", "");
  const optionsId = await unit.getAttribute("list");
  const suggestedUnits = await page
    .locator(`datalist[id="${optionsId}"] option`)
    .evaluateAll((options) =>
      options.map((option) => (option as HTMLOptionElement).value),
    );
  expect(suggestedUnits).toEqual(expect.arrayContaining([...defaultUnits]));
  const type = page.getByLabel("Tipo de desligamento", { exact: true });
  await expect(type).toHaveAttribute("required", "");
  await expect(type).toHaveValue("");
  await expect(type.locator("option")).toHaveText([
    "Selecione o tipo",
    "Pedido de demissão",
    "Desligamento pela empresa",
  ]);
  const name = `Tipo fictício ${info.project.name} ${Date.now()}`;
  await page.getByLabel("Nome da pessoa").fill(name);
  await page
    .getByRole("textbox", { name: "WhatsApp com DDD", exact: true })
    .fill(info.project.name === "desktop" ? "71999993333" : "27999993333");
  await page.getByLabel("Unidade", { exact: true }).fill("dist pe");
  await page.getByLabel("Setor", { exact: true }).selectOption("TI");
  await page
    .getByRole("button", { name: "Enviar convite", exact: true })
    .click();
  expect(
    await type.evaluate(
      (el) => (el as HTMLSelectElement).validity.valueMissing,
    ),
  ).toBe(true);
  expect(
    (await (await page.request.get("/api/surveys")).json()).some(
      (row: any) => row.name === name,
    ),
  ).toBe(false);
  await type.selectOption("Pedido de demissão");
  await page.locator(".send-card").screenshot({
    path: `test-results/${info.project.name}-tipo-desligamento-DADOS-FICTICIOS.png`,
  });
  await page
    .getByRole("button", { name: "Enviar convite", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Mensagem enviada");
  await expect(type).toHaveValue("");
  const rows = await (await page.request.get("/api/surveys")).json();
  const survey = rows.find((row: any) => row.name === name);
  expect(survey.unit).toBe("DIST PE");
  expect(survey.region).toBeFalsy();
  expect(survey.separationType).toBe("Pedido de demissão");
  await page
    .getByRole("row")
    .filter({ hasText: name })
    .getByRole("button", { name: "Ver respostas" })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText("Unidade e setor", { exact: true }).click();
  await expect(
    dialog.getByLabel("Tipo de desligamento", { exact: true }),
  ).toHaveValue("Pedido de demissão");
  await dialog
    .getByLabel("Tipo de desligamento", { exact: true })
    .selectOption("Desligamento pela empresa");
  await dialog
    .getByRole("button", { name: "Salvar dados organizacionais" })
    .click();
  await expect(dialog.getByRole("status")).toContainText(
    "Dados organizacionais atualizados",
  );
  await dialog.getByRole("button", { name: "Fechar detalhes" }).click();
  await page.reload();
  await page
    .getByRole("row")
    .filter({ hasText: name })
    .getByRole("button", { name: "Ver respostas" })
    .click();
  await dialog.getByText("Unidade e setor", { exact: true }).click();
  await expect(
    dialog.getByLabel("Tipo de desligamento", { exact: true }),
  ).toHaveValue("Desligamento pela empresa");
  const saved = await (
    await page.request.get(`/api/surveys/${survey.id}`)
  ).json();
  expect(saved.answers).toEqual([]);
  expect(saved.status).toBe("aguardando");
  expect(saved.messages).toHaveLength(1);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
