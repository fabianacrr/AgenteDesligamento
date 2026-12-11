import { test, expect } from "@playwright/test";
import { metrics } from "../../server/metrics.js";
import { biSurveys } from "../fixtures/bi.js";

test("People Analytics mantém a composição da referência com valores e cliques reais", async ({
  page,
}, info) => {
  const base = {
    ...structuredClone(biSurveys[0]),
    sector: "TI",
    unit: "DIST PE",
    sentAt: "2026-10-05T12:00:00Z",
    main: "Motivos pessoais",
    additional: null,
  };
  const rows = [
    {
      ...base,
      id: "one",
      main: "Salário e benefícios",
      additional: "Liderança",
    },
    {
      ...base,
      id: "two",
      main: "Salário e benefícios",
      additional: "Motivos pessoais",
      unit: "DIST GO",
    },
    {
      ...base,
      id: "three",
      additional: "Salário e benefícios",
      unit: "DIST RS",
    },
    { ...base, id: "four", sentAt: "2026-11-05T12:00:00Z" },
    ...[0, 1, 2].map((i) => ({
      ...base,
      id: `waiting-${i}`,
      status: "aguardando" as const,
      answers: [],
      main: null,
    })),
  ];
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
        updatedAt: "2026-11-09T12:00:00Z",
        stale: false,
      },
    }),
  );
  await page.goto("/");
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Abrir menu" }).click();
  await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  await expect(page.locator(".bi-kpi.accent strong")).toHaveText("57,1%");
  await expect(page.locator(".bi-kpi.accent small")).toHaveText("4 de 7");
  await expect(page.locator(".pa-participation-ring")).toBeVisible();
  await expect(
    page.getByRole("img", {
      name: "Temas principais: 4 respostas classificadas",
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.locator(".pa-donut-total")).toHaveText("4");
  const main = page.locator(".ref-main-reasons");
  await expect(main.locator("button[data-reason]")).toHaveCount(9);
  await expect(
    main.getByTitle("Ver respostas: Motivos pessoais", { exact: true }),
  ).toContainText("2 · 50%");
  await expect(
    main.getByTitle("Ver respostas: Salário e benefícios", { exact: true }),
  ).toContainText("2 · 50%");
  await expect(page.locator(".ref-reason-trend .recharts-area")).toHaveCount(9);
  await expect(page.locator(".ref-trend-filters button:visible")).toHaveCount(
    9,
  );
  const trend = page.locator(".ref-reason-trend");
  const legend = trend.getByLabel("Motivos na evolução");
  await expect(legend.locator(".pa-trend-legend-month")).toHaveText("Nov/2026");
  await expect(
    legend.getByRole("button", { name: "Motivos pessoais", exact: true }),
  ).toContainText("100%");
  const heightBefore = (await trend.boundingBox())!.height;
  await legend
    .getByRole("button", { name: "Outro motivo", exact: true })
    .click();
  await expect(trend.locator(".recharts-area")).toHaveCount(8);
  expect(
    Math.abs((await trend.boundingBox())!.height - heightBefore),
  ).toBeLessThan(2);
  await legend
    .getByRole("button", { name: "Outro motivo", exact: true })
    .click();
  const charts = page.locator(".pa-overview > .ref-chart-grid");
  if (info.project.name === "desktop") {
    const left = (await main.boundingBox())!;
    const right = (await page.locator(".ref-reason-trend").boundingBox())!;
    expect(Math.abs(left.y - right.y)).toBeLessThan(2);
    expect(right.width).toBeGreaterThan(left.width);
    expect(left.y).toBeLessThan(
      (await page.locator(".ref-separation-types").boundingBox())!.y,
    );
  }
  await charts.screenshot({
    path: `test-results/${info.project.name}-people-analytics-DADOS-FICTICIOS.png`,
  });
  await page.screenshot({
    path: `test-results/${info.project.name}-people-analytics-pagina-DADOS-FICTICIOS.png`,
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await expect(page.locator(".ref-trend-filters button:visible")).toHaveCount(
    9,
  );
  await main
    .getByLabel("Opções: Temas principais dos relatos", { exact: true })
    .click();
  await main
    .getByRole("button", { name: "Explorar respostas", exact: true })
    .click();
  await expect(page.locator(".bi-response-row")).toHaveCount(4);
});
