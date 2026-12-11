import { test, expect } from "@playwright/test";
import { metrics } from "../../server/metrics.js";
import { biSurveys } from "../fixtures/bi.js";
import type { Survey } from "../../server/domain.js";
test("motivos zerados permanecem visíveis e cores e percentuais acompanham novas respostas", async ({
  page,
}, info) => {
  let rows: Survey[] = [];
  await page.route("**/api/session", (r) =>
    r.fulfill({ json: { demo: true } }),
  );
  await page.route("**/api/surveys", (r) => r.fulfill({ json: [] }));
  await page.route("**/api/whatsapp/status", (r) =>
    r.fulfill({ json: { connected: false, status: "demonstração" } }),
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
  const reasons = page.locator(
    ".ref-main-reasons .pa-reason-legend button[data-reason]",
  );
  await expect(reasons).toHaveCount(8);
  const panel = page.locator(".ref-main-reasons");
  const initialHeight = (await panel.boundingBox())!.height;
  const legend = panel.getByRole("region", {
    name: "Todos os motivos de saída",
  });
  await expect(legend).toHaveCSS("height", "175px");
  expect(await legend.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(
    true,
  );
  for (const row of await reasons.all())
    await expect(row).toContainText("0 · 0%");
  const leadership = reasons.filter({ hasText: "Liderança" });
  await expect(leadership.locator("i")).toHaveCSS(
    "background-color",
    "rgb(30, 97, 177)",
  );
  await page.getByRole("button", { name: "Mais filtros" }).click();
  rows = [
    {
      ...structuredClone(biSurveys[0]),
      id: "zero-leadership",
      main: "Liderança",
      answers: ["2", "não", "pular"],
    },
  ];
  await page
    .getByRole("button", { name: "Atualizar indicadores", exact: true })
    .click();
  await expect(leadership).toContainText("1 · 100%");
  await expect(reasons.filter({ hasText: "Motivos pessoais" })).toContainText(
    "0 · 0%",
  );
  rows.push({
    ...structuredClone(biSurveys[0]),
    id: "zero-salary",
    main: "Salário",
  });
  await page
    .getByRole("button", { name: "Atualizar indicadores", exact: true })
    .click();
  await expect(leadership).toContainText("1 · 50%");
  await expect(leadership.locator("i")).toHaveCSS(
    "background-color",
    "rgb(30, 97, 177)",
  );
  await expect(reasons).toHaveCount(8);
  expect(
    Math.abs((await panel.boundingBox())!.height - initialHeight),
  ).toBeLessThan(2);
  await legend.scrollIntoViewIfNeeded();
  await legend.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await expect(reasons.filter({ hasText: "Outro motivo" })).toBeInViewport();
  expect(
    Math.abs((await panel.boundingBox())!.height - initialHeight),
  ).toBeLessThan(2);
  await legend.evaluate((el) => {
    el.scrollTop = 0;
  });
  await page.getByRole("button", { name: "Mais filtros" }).click();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Mais filtros" }).click();
  rows.push({
    ...structuredClone(biSurveys[0]),
    id: "custom-transport",
    main: "Transporte",
    additional: null,
  });
  await page
    .getByRole("button", { name: "Atualizar indicadores", exact: true })
    .click();
  await expect(reasons).toHaveCount(9);
  await expect(reasons.filter({ hasText: "Transporte" })).toContainText("1 ·");
  await expect(
    page
      .locator(".ref-trend-filters")
      .getByRole("button", { name: "Transporte", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.screenshot({
    path: `test-results/${info.project.name}-motivos-zerados-DADOS-FICTICIOS.png`,
    fullPage: true,
  });
});
