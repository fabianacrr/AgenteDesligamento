import { test, expect } from "@playwright/test";

test("salvar unidade e setor nos detalhes atualiza gráficos e mantém as respostas", async ({
  page,
  baseURL,
}, info) => {
  const headers = { origin: baseURL! };
  expect(
    (
      await page.request.post("/api/login", {
        headers,
        data: { user: "rh", password: "teste-browser-123" },
      })
    ).ok(),
  ).toBe(true);
  const targetUnit = `Nova unidade digitada ${info.project.name} ${Date.now()}`;
  const unit = `Unidade fictícia ${info.project.name} ${Date.now()}`;
  const created = await page.request.post("/api/surveys", {
    headers,
    data: {
      name: unit,
      phone: info.project.name === "desktop" ? "85999994444" : "31999994444",
      key: crypto.randomUUID(),
      context: {
        unit,
        sector: "TI",
        separationType: "Desligamento pela empresa",
      },
    },
  });
  expect(created.ok()).toBe(true);
  const survey = await created.json();
  for (const text of ["3", "não", "pular"])
    expect(
      (
        await page.request.post(`/api/demo/${survey.id}/reply`, {
          headers,
          data: { text },
        })
      ).ok(),
    ).toBe(true);
  expect(
    (
      await page.request.post("/api/surveys", {
        headers,
        data: {
          name: "Convite fictício aguardando",
          phone:
            info.project.name === "desktop" ? "85999995555" : "31999995555",
          key: crypto.randomUUID(),
          context: {
            unit,
            sector: "TI",
            separationType: "Desligamento pela empresa",
          },
        },
      })
    ).ok(),
  ).toBe(true);
  await page.goto("/");
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Abrir menu" }).click();
  await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  await page.getByLabel("Unidade", { exact: true }).selectOption(unit);
  await page.getByLabel("Setor", { exact: true }).selectOption("TI");
  await page
    .getByRole("button", {
      name: "Filtrar por tipo: Desligamento pela empresa",
      exact: true,
    })
    .click();
  await expect(page.locator(".ref-region-participation")).toContainText(unit);
  // Ao alterar a unidade, o filtro da unidade antiga deve ser removido.
  await page
    .locator(".ref-region-participation .ref-participation > button")
    .filter({ hasText: unit })
    .click();
  await expect(page.getByLabel("Unidade", { exact: true })).toHaveValue(unit);
  await page
    .getByRole("button", { name: `Abrir respostas de ${unit}`, exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText("Unidade e setor", { exact: true }).click();
  await dialog.getByLabel("Unidade", { exact: true }).fill(targetUnit);
  await dialog
    .getByLabel("Setor", { exact: true })
    .selectOption("Gente e Cultura");
  await dialog
    .getByLabel("Tipo de desligamento", { exact: true })
    .selectOption("Pedido de demissão");
  await dialog
    .getByRole("button", { name: "Salvar dados organizacionais" })
    .click();
  await expect(dialog.getByRole("status")).toHaveText(
    "Dados organizacionais atualizados. Filtros incompatíveis removidos do dashboard.",
  );
  await dialog.getByRole("button", { name: "Fechar detalhes" }).click();
  await expect(page.getByLabel("Unidade", { exact: true })).toHaveValue("");
  await expect(page.getByLabel("Setor", { exact: true })).toHaveValue("");
  await expect(
    page.getByRole("button", {
      name: "Remover filtro de tipo de desligamento: Desligamento pela empresa",
      exact: true,
    }),
  ).toHaveCount(0);
  await page
    .locator(".bi-tabs")
    .getByRole("button", { name: "Visão geral", exact: true })
    .click();
  const region = page.locator(
    ".ref-region-participation .ref-participation > button",
  );
  await expect(region.filter({ hasText: targetUnit })).toContainText("100%");
  await expect(region.filter({ hasText: unit })).toContainText("0%");
  await expect(page.getByLabel("Filtros organizacionais ativos")).toHaveCount(
    0,
  );
  await page
    .getByRole("button", { name: "Unidades e setores", exact: true })
    .click();
  await expect(page.locator(".ref-regions-grid .ref-rank")).toContainText(
    targetUnit,
  );
  const sector = page
    .locator(".ref-sector-details tbody tr")
    .filter({ hasText: "Gente e Cultura" });
  await expect(sector).toContainText("Liderança");
  await expect(sector).toContainText("100%");
  const persisted = await (
    await page.request.get(`/api/surveys/${survey.id}`)
  ).json();
  expect(persisted.unit).toBe(targetUnit);
  expect(persisted.sector).toBe("Gente e Cultura");
  expect(persisted.separationType).toBe("Pedido de demissão");
  expect(persisted.answers).toEqual(["3", "não", "pular"]);
});
