import { test, expect } from "@playwright/test";
import { metrics } from "../../server/metrics.js";
import { biSurveys } from "../fixtures/bi.js";
import { separationGroups } from "../../server/separation-options.js";

test("People Analytics padroniza sugestões, tipos, regiões, matrizes e assuntos", async ({
  page,
}, info) => {
  const rows = biSurveys.map((survey, index) => ({
    ...structuredClone(survey),
    unit: `UNIDADE ${String((index % 20) + 1).padStart(2, "0")}`,
    sector: ["Gente e Cultura", "Financeiro", "TI"][index % 3],
    separationType:
      index % 2
        ? ("Pedido de demissão" as const)
        : ("Desligamento pela empresa" as const),
  }));
  await page.route("**/api/session", (r) =>
    r.fulfill({ json: { demo: true } }),
  );
  await page.route("**/api/surveys", (r) => r.fulfill({ json: [] }));
  await page.route("**/api/whatsapp/status", (r) =>
    r.fulfill({ json: { connected: false } }),
  );
  await page.route("**/api/dashboard?*", (r) => {
    const q = new URL(r.request().url()).searchParams;
    return r.fulfill({
      json: {
        ...metrics(rows, q.get("from") || "", q.get("to") || "", {
          unit: q.get("unit") || undefined,
          sector: q.get("sector") || undefined,
          separationType: separationGroups.find(
            (t) => t === q.get("separationType"),
          ),
        }),
        updatedAt: "2026-11-09T12:00:00Z",
        stale: false,
      },
    });
  });
  await page.goto("/");
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Abrir menu" }).click();
  await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  const suggestions = page.locator(".bi-suggestions-card");
  await expect(
    suggestions.locator(".recharts-label-list text").first(),
  ).toHaveText("12");
  await expect(suggestions).toHaveCSS("border-radius", "14px");
  await expect(
    suggestions.locator(".recharts-bar-rectangle path").first(),
  ).toHaveAttribute("fill", "#ff0025");
  await expect(
    suggestions.locator(".recharts-bar-rectangle path").nth(1),
  ).toHaveAttribute("fill", "#343d49");
  await expect(
    page
      .locator(".ref-separation-grid > button")
      .nth(1)
      .locator(".ref-separation-track i"),
  ).toHaveCSS("background-color", "rgb(52, 61, 73)");
  await suggestions.screenshot({
    path: `test-results/${info.project.name}-people-sugestoes-DADOS-FICTICIOS.png`,
    style: ".app-header {visibility:hidden}",
  });
  await page
    .getByRole("button", { name: "Unidades e setores", exact: true })
    .click();
  await expect(page.locator(".ref-region-kpis > span")).toHaveCount(4);
  await expect(page.locator(".ref-region-kpis > span").first()).toHaveCSS(
    "border-radius",
    "14px",
  );
  await expect(
    page.locator(".ref-regions-grid .ref-rank-track i").first(),
  ).toHaveCSS("background-color", "rgb(255, 0, 37)");
  const unitList = page.getByRole("region", {
    name: "Lista de respostas por unidade",
  });
  await expect(unitList.getByRole("button")).toHaveCount(20);
  const scroll = await unitList.evaluate((el) => ({
    height: el.clientHeight,
    total: el.scrollHeight,
  }));
  expect(scroll.height).toBeLessThanOrEqual(188);
  expect(scroll.total).toBeGreaterThan(scroll.height);
  await unitList.getByRole("button").last().scrollIntoViewIfNeeded();
  await expect(unitList.getByRole("button").last()).toBeInViewport();
  await unitList.evaluate((el) => {
    el.scrollTop = 0;
  });
  const heatmap = page.locator(".ref-regions-grid .ref-heatmap");
  await expect(heatmap.locator("thead")).toBeVisible();
  await expect(heatmap.locator("tbody tr").first()).toHaveCSS(
    "display",
    "table-row",
  );
  const populatedCell = heatmap.getByRole("button", {
    name: /^TI, Liderança:/,
  });
  await expect(populatedCell).not.toHaveText("0%");
  const emptyCell = heatmap.getByRole("button", {
    name: /^Comercial, Salário:/,
  });
  await expect(emptyCell).toHaveCSS("background-color", "rgb(243, 240, 246)");
  await expect(page.locator(".ref-sector-details thead")).toBeVisible();
  await expect(
    page.locator(".ref-unit-evolution .recharts-bar-rectangle path").first(),
  ).toHaveAttribute("fill", "#ff0025");
  await page.locator(".ref-regions-grid").screenshot({
    path: `test-results/${info.project.name}-people-regioes-setores-DADOS-FICTICIOS.png`,
    style: ".app-header {visibility:hidden}",
  });
  await page.locator(".ref-regional-extra").screenshot({
    path: `test-results/${info.project.name}-people-regional-DADOS-FICTICIOS.png`,
    style: ".app-header {visibility:hidden}",
  });
  await populatedCell.click();
  await expect(page.getByLabel("Setor", { exact: true })).toHaveValue("TI");
  await expect(page.getByLabel("Filtrar por motivo")).toHaveValue("Liderança");
  await expect(page.locator(".bi-response-row")).not.toHaveCount(0);
  await page
    .getByRole("button", { name: "Remover filtro de setor: TI", exact: true })
    .click();
  await page.getByRole("button", { name: "Mais filtros", exact: true }).click();
  await page
    .getByRole("button", { name: "Assuntos e outros motivos", exact: true })
    .click();
  await expect(page.locator(".bi-main-grid > .bi-card").first()).toHaveCSS(
    "border-radius",
    "14px",
  );
  await expect(
    page
      .locator(".bi-subjects > button")
      .first()
      .locator(".bi-funnel-track > i"),
  ).toHaveCSS("background-color", "rgb(255, 0, 37)");
  await expect(
    page
      .locator(".bi-theme-cards > button")
      .first()
      .locator(".bi-funnel-track > i"),
  ).toHaveCSS("background-color", "rgb(255, 0, 37)");
  await expect(page.locator(".bi-other")).toHaveCSS("border-radius", "14px");
  await page.locator(".bi-main-grid").screenshot({
    path: `test-results/${info.project.name}-people-assuntos-DADOS-FICTICIOS.png`,
    style: ".app-header {visibility:hidden}",
  });
  await page.locator(".bi-other").screenshot({
    path: `test-results/${info.project.name}-people-outros-DADOS-FICTICIOS.png`,
    style: ".app-header {visibility:hidden}",
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByLabel("Opções: Assuntos declarados", { exact: true }).click();
  await page
    .locator(".bi-main-grid > .bi-card")
    .first()
    .getByRole("button", { name: "Explorar respostas", exact: true })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "Respostas e relatos",
      exact: true,
    }),
  ).toBeVisible();
});
