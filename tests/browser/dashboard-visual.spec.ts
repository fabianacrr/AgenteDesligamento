import { test, expect } from "@playwright/test";
import { metrics } from "../../server/metrics.js";
import { biSurveys } from "../fixtures/bi.js";

test("dashboard legível, legenda única e resumo fiel ao recorte", async ({
  page,
}, info) => {
  let rows = biSurveys.map((survey) => ({
    ...structuredClone(survey),
    region: "Nordeste",
    sector: "Comercial",
  }));
  await page.route("**/api/session", (r) =>
    r.fulfill({ json: { demo: true } }),
  );
  await page.route("**/api/surveys", (r) => r.fulfill({ json: [] }));
  await page.route("**/api/whatsapp/status", (r) =>
    r.fulfill({ json: { connected: false } }),
  );
  await page.route("**/api/dashboard?*", (r) =>
    r.fulfill({
      json: {
        ...metrics(rows),
        updatedAt: new Date().toISOString(),
        stale: false,
      },
    }),
  );
  const open = async () => {
    await page.goto("/");
    if (info.project.name === "mobile")
      await page.getByRole("button", { name: "Abrir menu" }).click();
    await page.getByRole("button", { name: "Dashboard", exact: true }).click();
    await expect(page.locator(".ref-main-reasons")).toBeVisible();
  };
  const withinViewport = async () => {
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  };
  await open();
  await expect(page.locator(".ref-period-insight")).toContainText("10 de 23");
  await expect(page.locator(".ref-period-insight")).toContainText("43,5%");
  await expect(
    page.locator(".ref-reason-trend .recharts-legend-wrapper"),
  ).toHaveCount(0);
  await expect(page.locator(".ref-trend-filters button")).toHaveCount(8);
  const region = page.locator(".ref-region-participation");
  const shortHeight = (await region.boundingBox())!.height;
  expect(shortHeight).toBeLessThan(240);
  const more = page.getByRole("button", { name: "Mais filtros", exact: true });
  const exportButton = page.getByRole("button", {
    name: "Exportar",
    exact: true,
  });
  const moreBox = (await more.boundingBox())!;
  const exportBox = (await exportButton.boundingBox())!;
  expect(Math.abs(moreBox.y - exportBox.y)).toBeLessThan(3);
  expect(moreBox.x + moreBox.width).toBeLessThanOrEqual(exportBox.x);
  await exportButton.click();
  await expect(
    page.getByRole("menuitem", { name: /^PowerPoint/ }),
  ).toBeVisible();
  const menuBox = (await page.getByRole("menu").boundingBox())!;
  expect(menuBox.x).toBeGreaterThanOrEqual(0);
  expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );
  await page.keyboard.press("Escape");
  await withinViewport();
  // The plot keeps usable width beside long labels, including on a phone.
  const plot = page.locator(".bi-suggestions-card .recharts-cartesian-grid");
  expect((await plot.boundingBox())!.width).toBeGreaterThan(130);
  await page.screenshot({
    path: `test-results/${info.project.name}-dashboard-visual-DADOS-FICTICIOS.png`,
    fullPage: true,
  });
  if (info.project.name === "desktop") {
    await page.setViewportSize({ width: 1024, height: 1000 });
    await expect(exportButton).toBeVisible();
    await withinViewport();
    await page.setViewportSize({ width: 1440, height: 1000 });
  }
  const regions = ["Nordeste", "Sudeste", "Sul", "Centro-Oeste", "Norte"];
  rows = rows.map((survey, index) => ({
    ...survey,
    region: regions[index % regions.length],
  }));
  await open();
  await expect(region.locator(".ref-participation > button")).toHaveCount(5);
  expect((await region.boundingBox())!.height).toBeGreaterThan(
    shortHeight + 70,
  );
  rows = [rows[0], { ...rows[1], main: "Liderança" }];
  await open();
  await expect(page.locator(".ref-period-insight")).toContainText(
    "2 motivos empatados",
  );
  await expect(page.locator(".ref-period-insight")).toContainText("50%");
  rows = [];
  await open();
  await expect(page.locator(".ref-period-insight")).toHaveCount(0);
  await expect(page.locator(".ref-main-reasons > p")).toContainText(
    "0 respostas",
  );
  await withinViewport();
});
