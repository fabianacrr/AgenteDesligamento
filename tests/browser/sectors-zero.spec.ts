import { test, expect } from "@playwright/test";
import { defaultSectors } from "../../server/sector-options.js";
import { metrics } from "../../server/metrics.js";
import { biSurveys } from "../fixtures/bi.js";
import type { Survey } from "../../server/domain.js";
test("setores predefinidos aparecem no formulário, filtro, matriz e tabela mesmo zerados", async ({
  page,
}, info) => {
  let rows: Survey[] = [];
  const sectors = defaultSectors;
  await page.route("**/api/session", (r) =>
    r.fulfill({ json: { demo: true } }),
  );
  await page.route("**/api/surveys", (r) => r.fulfill({ json: [] }));
  await page.route("**/api/whatsapp/status", (r) =>
    r.fulfill({ json: { connected: false, status: "demonstração" } }),
  );
  await page.route("**/api/dashboard?*", (r) => {
    const q = new URL(r.request().url()).searchParams;
    return r.fulfill({
      json: {
        ...metrics(rows, "", "", { sector: q.get("sector") || "" }),
        updatedAt: new Date().toISOString(),
        stale: false,
      },
    });
  });
  await page.goto("/");
  await expect(page.locator("#organization-sector-options option")).toHaveCount(
    sectors.length + 1,
  );
  for (const value of sectors)
    await expect(
      page.locator(`#organization-sector-options option[value="${value}"]`),
    ).toHaveCount(1);
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Abrir menu" }).click();
  await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  await page
    .getByRole("button", { name: "Unidades e setores", exact: true })
    .click();
  const details = page.locator(".ref-sector-details tbody tr");
  await expect(details).toHaveCount(sectors.length);
  await expect(page.locator(".ref-heatmap tbody tr")).toHaveCount(
    sectors.length,
  );
  await expect(page.locator(".ref-heatmap tbody td button")).toHaveCount(
    sectors.length * 8,
  );
  for (const cell of await page.locator(".ref-heatmap tbody td button").all())
    await expect(cell).toHaveText("0%");
  const filter = page.getByLabel("Setor", { exact: true });
  for (const value of sectors)
    await expect(
      filter
        .locator("option")
        .filter({ hasText: new RegExp("^" + value + "$") }),
    ).toHaveCount(1);
  rows = [
    {
      ...structuredClone(biSurveys[0]),
      sector: "Comercial",
      region: "Nordeste",
      main: "Liderança",
      answers: ["2", "não", "pular"],
    },
  ];
  await page.getByRole("button", { name: "Mais filtros" }).click();
  await page
    .getByRole("button", { name: "Atualizar indicadores", exact: true })
    .click();
  await expect(
    details.filter({ hasText: "Comercial" }).locator("td").first(),
  ).toHaveText("1");
  await expect(
    details.filter({ hasText: "TI" }).locator("td").first(),
  ).toHaveText("0");
  await page.getByRole("button", { name: "Mais filtros" }).click();
  await page.screenshot({
    path: `test-results/${info.project.name}-setores-predefinidos-DADOS-FICTICIOS.png`,
    fullPage: true,
  });
  await filter.selectOption("TI");
  await expect(details).toHaveCount(1);
  await expect(details).toContainText("TI");
  await expect(details.locator("td").first()).toHaveText("0");
  await expect(page.locator(".ref-no-data")).toContainText(
    "Nenhuma pesquisa enviada neste recorte",
  );
  await page.getByRole("button", { name: "Mostrar todos os dados" }).click();
  await expect(filter).toHaveValue("");
  await expect(details).toHaveCount(sectors.length);
  await expect(page.locator(".ref-no-data")).toHaveCount(0);
  await page.getByRole("button", { name: "Visão geral", exact: true }).click();
  await expect(page.locator(".ref-main-reasons")).toContainText(
    "1 respostas concluídas e classificadas",
  );
  await expect(
    page.locator(".ref-reason-trend .recharts-surface").first(),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
