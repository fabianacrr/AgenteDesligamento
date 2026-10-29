import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { metrics } from "../../server/metrics.js";
import { referenceSurveys } from "../fixtures/reference.js";
test("modelo BI: todas as telas, filtros organizacionais, cruzamentos e exportação do recorte", async ({
  page,
}, info) => {
  if (info.project.name === "desktop")
    await page.setViewportSize({ width: 1586, height: 992 });
  await page.route("**/api/session", (r) =>
    r.fulfill({ json: { demo: true } }),
  );
  await page.route("**/api/whatsapp/status", (r) =>
    r.fulfill({ json: { connected: false, status: "demonstração" } }),
  );
  await page.route("**/api/surveys", (r) => r.fulfill({ json: [] }));
  await page.route("**/api/dashboard?*", (r) => {
    const q = new URL(r.request().url()).searchParams;
    return r.fulfill({
      json: {
        ...metrics(referenceSurveys, q.get("from") || "", q.get("to") || "", {
          region: q.get("region") || "",
          unit: q.get("unit") || "",
          sector: q.get("sector") || "",
          dateField: (q.get("dateField") || "sentAt") as "sentAt" | "exitDate",
        }),
        updatedAt: "2026-10-26T12:00:00Z",
        stale: false,
      },
    });
  });
  await page.goto("/");
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Abrir menu" }).click();
  await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  await page.getByRole("button", { name: "Mais filtros" }).click();
  await page.getByLabel("Referência do período").selectOption("exitDate");
  await page.getByRole("button", { name: "Mais filtros" }).click();
  await page.getByRole("button", { name: "Selecionar período" }).click();
  await page.getByLabel("Data inicial").fill("2026-01-01");
  await page.getByLabel("Data final").fill("2026-06-30");
  await page.getByRole("button", { name: "Selecionar período" }).click();
  await page.mouse.move(0, 0);
  await expect(page.locator(".bi-kpi.accent strong")).toHaveText("75%");
  await expect(page.locator(".ref-top-reason")).toContainText(
    "63 de 180 · 35%",
  );
  await page.screenshot({
    path: `test-results/${info.project.name}-modelo-visao-geral-DADOS-FICTICIOS.png`,
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Regiões e setores", exact: true })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "Análise por região e setor",
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.locator(".ref-sector-details tbody tr")).toHaveCount(5);
  await page.screenshot({
    path: `test-results/${info.project.name}-modelo-regioes-setores-DADOS-FICTICIOS.png`,
    fullPage: true,
  });
  await page.getByRole("textbox", { name: "Buscar setor" }).fill("Logística");
  await expect(page.locator(".ref-sector-details tbody tr")).toHaveCount(1);
  await page
    .locator(".ref-sector-details tbody")
    .getByRole("button", { name: "Ver respostas" })
    .click();
  await expect(page.getByLabel("Setor", { exact: true })).toHaveValue(
    "Logística",
  );
  await expect(page.locator(".bi-response-row")).toHaveCount(10);
  await page.screenshot({
    path: `test-results/${info.project.name}-modelo-respostas-DADOS-FICTICIOS.png`,
    fullPage: true,
  });
  await page.getByRole("button", { name: "Visão geral", exact: true }).click();
  await expect(page.locator(".bi-kpi").nth(1)).toContainText("30");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exportar", exact: true }).click();
  await page.getByRole("menuitem", { name: /^CSV/ }).click();
  const csv = await readFile((await (await download).path())!, "utf8");
  expect(csv).toContain('"Setor";"Logística"');
  expect(csv).toContain('"Concluídas";"30"');
  expect(csv).not.toContain("Pessoa demonstrativa");
  await page.getByLabel("Setor", { exact: true }).selectOption("");
  await page.getByLabel("Região", { exact: true }).selectOption("Nordeste");
  await expect(page.locator(".bi-kpi").nth(1)).toContainText("72");
  await page
    .getByRole("button", { name: "Regiões e setores", exact: true })
    .click();
  await expect(
    page.locator(".ref-heatmap").first().getByRole("button").first(),
  ).toBeVisible();
  await page
    .locator(".ref-heatmap")
    .first()
    .getByRole("button")
    .first()
    .click();
  await expect(page.getByLabel("Filtrar por motivo")).not.toHaveValue("");
  await page
    .getByRole("button", { name: "Regiões e setores", exact: true })
    .click();
  await page
    .getByText("Evolução e motivos por região", { exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Evolução das respostas por região" }),
  ).toBeVisible();
  await page.screenshot({
    path: `test-results/${info.project.name}-modelo-evolucao-regional-DADOS-FICTICIOS.png`,
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
