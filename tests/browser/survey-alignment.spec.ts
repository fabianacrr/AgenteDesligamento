import { test, expect } from "@playwright/test";
import { metrics } from "../../server/metrics.js";
import { biSurveys } from "../fixtures/bi.js";

test("cadastro padronizado e gráfico adicional usam apenas a segunda causa das pesquisas concluídas", async ({
  page,
}, info) => {
  const rows = [
    {
      ...structuredClone(biSurveys[0]),
      id: "extra-salary",
      name: "Pessoa adicional salário",
      main: "Liderança",
      additional: "Salário",
    },
    {
      ...structuredClone(biSurveys[0]),
      id: "main-salary",
      name: "Pessoa principal salário",
      main: "Salário",
      additional: "Liderança",
    },
    {
      ...structuredClone(biSurveys[0]),
      id: "unfinished",
      name: "Pessoa não concluída",
      status: "em andamento" as const,
      main: "Liderança",
      additional: "Salário",
    },
  ];
  await page.route("**/api/session", (r) =>
    r.fulfill({ json: { local: true } }),
  );
  await page.route("**/api/surveys", (r) => r.fulfill({ json: rows }));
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
  await page.getByLabel("Unidade", { exact: true }).fill("DIST PE");
  await page
    .getByLabel("Setor", { exact: true })
    .selectOption("Gente e Cultura");
  await expect(
    page.getByLabel("Data de admissão", { exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByLabel("Data do desligamento", { exact: true }),
  ).toHaveCount(0);
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Abrir menu" }).click();
  await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  const chart = page.locator(".ref-additional-reasons");
  await expect(chart).toContainText(
    "2 pesquisas concluídas com motivo adicional classificado",
  );
  await expect(chart.getByRole("button", { name: /Salário/ })).toContainText(
    "1 · 50%",
  );
  await expect(
    page.getByRole("heading", { name: "Motivos por tempo de empresa" }),
  ).toHaveCount(0);
  await chart.getByRole("button", { name: /Salário/ }).click();
  await expect(page.locator(".bi-response-row")).toHaveCount(1);
  await expect(page.locator(".bi-response-row")).toContainText(
    "Pessoa adicional salário",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("evolução oferece os oito motivos com filtros e usa os resultados concluídos", async ({
  page,
}, info) => {
  const rows = [
    {
      ...structuredClone(biSurveys[0]),
      main: "Outro motivo",
      answers: ["8", "não", "pular"],
    },
  ];
  await page.route("**/api/session", (r) =>
    r.fulfill({ json: { local: true } }),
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
  const chart = page.locator(".ref-reason-trend");
  const controls = chart.locator(".ref-trend-filters button");
  await expect(controls).toHaveCount(8);
  await expect(chart.locator(".ref-single-month")).toBeVisible();
  await expect(chart.locator(".recharts-bar")).toHaveCount(1);
  for (const label of [
    "Salário",
    "Benefícios",
    "Liderança",
    "Crescimento profissional",
    "Jornada de trabalho",
    "Ambiente de trabalho",
    "Motivos pessoais",
  ])
    await chart
      .locator(".ref-trend-filters")
      .getByRole("button", { name: label, exact: true })
      .click();
  await expect(chart.locator(".recharts-bar-rectangle")).toHaveCount(1);
  const other = chart
    .locator(".ref-trend-filters")
    .getByRole("button", { name: "Outro motivo", exact: true });
  await expect(other).toHaveAttribute("aria-pressed", "true");
  await expect(chart).toContainText("100%");
  await other.click();
  await expect(other).toHaveAttribute("aria-pressed", "true");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
