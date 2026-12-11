import { test, expect } from "@playwright/test";
import { metrics } from "../../server/metrics.js";
import { biSurveys } from "../fixtures/bi.js";

test("um mês mostra distribuição real; dois meses retomam a evolução sem aumentar o painel", async ({
  page,
}, info) => {
  let rows = [
    "Salário",
    "Salário",
    "Salário",
    "Benefícios",
    "Liderança",
    "Motivos pessoais",
  ].map((main, i) => ({
    ...structuredClone(biSurveys[0]),
    id: `single-${i}`,
    main,
    sentAt: "2026-12-05T12:00:00Z",
    createdAt: "2026-12-05T12:00:00Z",
    completedAt: "2026-12-05T12:05:00Z",
  }));
  // An invitation in November is not a month with classified responses.
  const pending = {
    ...structuredClone(biSurveys[0]),
    id: "waiting",
    sentAt: "2026-11-05T12:00:00Z",
    main: null,
    status: "aguardando" as const,
    answers: [],
  };
  await page.route("**/api/session", (r) =>
    r.fulfill({ json: { demo: true } }),
  );
  await page.route("**/api/whatsapp/status", (r) =>
    r.fulfill({ json: { connected: false } }),
  );
  await page.route("**/api/surveys", (r) => r.fulfill({ json: [] }));
  await page.route("**/api/dashboard?*", (r) =>
    r.fulfill({
      json: {
        ...metrics([...rows, pending]),
        stale: false,
        updatedAt: "2026-12-09T12:00:00Z",
      },
    }),
  );
  const navigate = async () => {
    await page.goto("/");
    if (info.project.name === "mobile")
      await page.getByRole("button", { name: "Abrir menu" }).click();
    await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  };
  await navigate();
  const chart = page.locator(".ref-reason-trend");
  await expect(
    chart.getByRole("img", { name: "Distribuição dos motivos em Dez/2026" }),
  ).toBeVisible();
  await expect(chart.locator(".recharts-bar")).toHaveCount(1);
  await expect(chart.locator(".recharts-area")).toHaveCount(0);
  const legend = chart.getByLabel("Motivos na evolução");
  await expect(
    legend.getByRole("button", { name: "Salário", exact: true }),
  ).toContainText("50%");
  await expect(
    legend.getByRole("button", { name: "Benefícios", exact: true }),
  ).toContainText("16,7%");
  await expect(chart.locator(".pa-month-base")).toHaveText("Base mensal: 6");
  const height = (await chart.boundingBox())!.height;
  await chart.screenshot({
    path: `test-results/${info.project.name}-single-month.png`,
  });
  rows = rows.map((row, i) =>
    i < 3 ? { ...row, sentAt: "2026-11-05T12:00:00Z" } : row,
  );
  await navigate();
  await expect(chart.locator(".ref-single-month")).toHaveCount(0);
  await expect(chart.locator(".recharts-area")).toHaveCount(8);
  await expect(chart.locator(".pa-month-base")).toHaveText(
    "Base mensal: 3 · 3",
  );
  expect(Math.abs((await chart.boundingBox())!.height - height)).toBeLessThan(
    3,
  );
});
