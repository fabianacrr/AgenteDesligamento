import { test, expect } from "@playwright/test";

test("Pesquisas: layout, busca, filtros, paginação e ajuda", async ({
  page,
}, info) => {
  const recent = new Date().toISOString();
  const surveys = Array.from({ length: 10 }, (_, i) => ({
    id: `layout-${i}`,
    name: `Pessoa de teste ${i}`,
    phone: `+55 (81) •••••-${1000 + i}`,
    createdAt: i === 9 ? "2020-01-01T12:00:00Z" : recent,
    sentAt: i === 9 ? "2020-01-01T12:00:00Z" : recent,
    sendStatus: i === 8 ? "falha" : "enviada",
    status: i % 2 ? "aguardando" : "concluída",
    question: i % 2 ? 0 : 3,
    review: false,
    human: false,
  }));
  await page.route("**/api/session", (route) =>
    route.fulfill({ json: { demo: true } }),
  );
  await page.route("**/api/whatsapp/status", (route) =>
    route.fulfill({ json: { connected: false, status: "demonstração" } }),
  );
  await page.route("**/api/surveys", (route) =>
    route.fulfill({ json: surveys }),
  );
  await page.goto("/");
  await page.getByRole("tab", { name: "Cadastro manual" }).click();
  await expect(
    page.getByRole("heading", { name: "Pesquisas de saída", exact: true }),
  ).toBeVisible();
  await expect(page.locator("tbody tr")).toHaveCount(8);
  await page.getByRole("button", { name: "Próxima página" }).click();
  await expect(page.locator("tbody tr")).toHaveCount(2);
  await page.getByRole("button", { name: /^Concluídas/ }).click();
  await expect(page.locator("tbody tr")).toHaveCount(5);
  await page.getByRole("button", { name: /^Todas/ }).click();
  await page
    .getByRole("textbox", { name: "Buscar por nome, telefone ou analista" })
    .fill("1003");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody tr")).toContainText("Pessoa de teste 3");
  await page
    .getByRole("textbox", { name: "Buscar por nome, telefone ou analista" })
    .fill("");
  await page.getByLabel("Período das pesquisas").selectOption("7");
  await expect(page.locator(".table-foot")).toContainText("de 9 pesquisas");
  await page.getByRole("button", { name: "Filtros", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Status do envio", exact: true })
    .selectOption("falha");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody tr")).toContainText("Pessoa de teste 8");
  await page.getByRole("button", { name: "Limpar filtros" }).click();
  await page.getByRole("button", { name: "Filtros", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Buscar por nome, telefone ou analista" })
    .fill("inexistente");
  await expect(
    page.getByText("Nenhuma pesquisa encontrada", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("textbox", { name: "Buscar por nome, telefone ou analista" })
    .fill("");
  await expect(page.getByRole("button", { name: "Como funciona" })).toHaveCount(
    0,
  );
  await expect(
    page.getByRole("button", { name: "Ajuda", exact: true }),
  ).toHaveCount(0);
  await expect(page.locator("#survey-help")).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: `test-results/${info.project.name}-pesquisas-layout-DADOS-FICTICIOS.png`,
    fullPage: true,
  });
});
