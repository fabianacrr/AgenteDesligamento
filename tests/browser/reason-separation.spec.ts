import { test, expect } from "@playwright/test";
import { metrics } from "../../server/metrics.js";
import { biSurveys } from "../fixtures/bi.js";

test("dashboard distingue salário, benefícios e histórico sem redistribuir respostas", async ({
  page,
}, info) => {
  const rows = ["Salário", "Benefícios", "Salário e benefícios"].map(
    (main, i) => ({
      ...structuredClone(biSurveys[0]),
      id: `split-${i}`,
      main,
      additional: ["Benefícios", "Salário", "Salário e benefícios"][i],
      region: "Nordeste",
      sector: "TI",
    }),
  );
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
  await page.goto("/");
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Abrir menu" }).click();
  await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  for (const panel of [".ref-main-reasons", ".ref-additional-reasons"]) {
    const chart = page.locator(panel);
    await expect(
      chart.getByTitle("Ver respostas: Salário", { exact: true }),
    ).toContainText("1 · 33,3%");
    await expect(
      chart.getByTitle("Ver respostas: Benefícios", { exact: true }),
    ).toContainText("1 · 33,3%");
    const historical = chart.getByTitle("Ver respostas: Salário e benefícios", {
      exact: true,
    });
    await expect(historical).toContainText("(histórico)");
    await expect(historical).toContainText("1 · 33,3%");
  }
  await expect(page.locator(".ref-trend-filters button")).toHaveCount(9);
  await page
    .locator(".ref-main-reasons")
    .screenshot({
      path: `test-results/${info.project.name}-salario-beneficios-DADOS-FICTICIOS.png`,
    });
  await page
    .getByRole("button", { name: "Unidades e setores", exact: true })
    .click();
  for (const label of ["Salário", "Benefícios", "Salário e benefícios"])
    await expect(
      page.getByRole("button", {
        name: `TI, ${label}: 1 de 3, 33,3%`,
        exact: true,
      }),
    ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
