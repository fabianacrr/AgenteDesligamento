import { test, expect } from "@playwright/test";
import { metrics } from "../../server/metrics.js";
import { defaultUnits } from "../../server/unit-options.js";
import { biSurveys } from "../fixtures/bi.js";

test("participação usa uma barra por unidade, mostra cinco e permite expandir sem perder dados", async ({
  page,
}, info) => {
  const rows = defaultUnits.slice(0, 7).flatMap((unit, index) => [
    {
      ...biSurveys[0],
      id: `done-${index}`,
      status: "concluída" as const,
      unit,
      sector: "TI",
    },
    {
      ...biSurveys[0],
      id: `waiting-${index}`,
      status: "aguardando" as const,
      unit,
      sector: "TI",
      main: null,
      answers: [],
    },
  ]);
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
        ...metrics(rows, "", "", { unit: q.get("unit") || undefined }),
        updatedAt: new Date().toISOString(),
        stale: false,
      },
    });
  });
  await page.goto("/");
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Abrir menu" }).click();
  await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  const panel = page.locator(".ref-region-participation");
  const units = panel.locator(".ref-participation > button:visible");
  await expect(units).toHaveCount(5);
  await expect(units.first()).toContainText("1 de 2 concluídas");
  await expect(units.first().getByRole("progressbar")).toHaveAttribute(
    "aria-valuenow",
    "50",
  );
  await expect(units.first().locator("i")).toHaveCount(1);
  const expand = panel.getByRole("button", { name: "Ver todas as 7 unidades" });
  await expect(expand).toHaveAttribute("aria-expanded", "false");
  await expand.click();
  await expect(units).toHaveCount(7);
  const list = panel.locator(".ref-participation");
  expect((await list.boundingBox())!.height).toBeLessThanOrEqual(231);
  await panel.getByRole("button", { name: "Mostrar menos unidades" }).click();
  await expect(units).toHaveCount(5);
  await page.emulateMedia({ media: "print" });
  await expect(units).toHaveCount(7);
  await page.emulateMedia({ media: "screen" });
  await expect(units).toHaveCount(5);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await panel.screenshot({
    path: `test-results/${info.project.name}-participacao-unidades-DADOS-FICTICIOS.png`,
  });
  await units.first().click();
  await expect(page.getByLabel("Unidade", { exact: true })).not.toHaveValue("");
  await expect(page.locator(".bi-response-row")).toHaveCount(2);
});
