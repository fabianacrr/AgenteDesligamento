import { test, expect } from "@playwright/test";
import { metrics } from "../../server/metrics.js";
import { biSurveys } from "../fixtures/bi.js";

test("motivos adicionais mudam de posição conforme a quantidade de respostas", async ({
  page,
}, info) => {
  let leading = "Liderança";
  await page.route("**/api/session", (r) =>
    r.fulfill({ json: { demo: true } }),
  );
  await page.route("**/api/surveys", (r) => r.fulfill({ json: [] }));
  await page.route("**/api/whatsapp/status", (r) =>
    r.fulfill({ json: { connected: false } }),
  );
  await page.route("**/api/dashboard?*", (r) => {
    const rows = [
      leading,
      leading,
      leading === "Liderança" ? "Benefícios" : "Liderança",
    ].map((additional, i) => ({
      ...biSurveys[0],
      id: String(i),
      status: "concluída" as const,
      unit: "DIST PE",
      sector: "TI",
      additional,
    }));
    return r.fulfill({
      json: {
        ...metrics(rows),
        updatedAt: new Date().toISOString(),
        stale: false,
      },
    });
  });
  async function openDashboard() {
    await page.goto("/");
    if (info.project.name === "mobile")
      await page.getByRole("button", { name: "Abrir menu" }).click();
    await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  }
  await openDashboard();
  const bars = page.locator(".ref-additional-reasons .ref-rank-rows > button");
  await expect(bars.first()).toHaveAttribute(
    "title",
    "Ver respostas: Liderança",
  );
  await expect(bars.first()).toContainText("2 · 66,7%");
  await expect(bars.nth(1)).toContainText("1 · 33,3%");
  leading = "Benefícios";
  await openDashboard();
  await expect(bars.first()).toHaveAttribute(
    "title",
    "Ver respostas: Benefícios",
  );
  await expect(bars.first()).toContainText("2 · 66,7%");
  await bars.first().click();
  await expect(page.getByLabel("Filtrar por motivo")).toHaveValue("Benefícios");
});
