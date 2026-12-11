import { test, expect } from "@playwright/test";
import { metrics } from "../../server/metrics.js";
import { biSurveys } from "../fixtures/bi.js";
import { separationTypes } from "../../server/separation-options.js";

test("gráficos e resumo distinguem experiência de trabalho dos motivos de pedir demissão", async ({
  page,
}, info) => {
  const rows = separationTypes.map((separationType, i) => ({
    ...structuredClone(biSurveys[0]),
    id: `context-${i}`,
    unit: "DIST PE",
    sector: "TI",
    separationType,
    main: "Salário",
  }));
  await page.route("**/api/session", (r) =>
    r.fulfill({ json: { demo: true } }),
  );
  await page.route("**/api/surveys", (r) => r.fulfill({ json: [] }));
  await page.route("**/api/whatsapp/status", (r) =>
    r.fulfill({ json: { connected: false } }),
  );
  await page.route("**/api/dashboard?*", (r) => {
    const type = new URL(r.request().url()).searchParams.get("separationType");
    return r.fulfill({
      json: {
        ...metrics(rows, "", "", {
          separationType: separationTypes.find((t) => t === type),
        }),
        updatedAt: "2026-12-09T12:00:00Z",
        stale: false,
        executiveSummary: {
          status: "ready",
          analyzedBase: type ? 1 : 2,
          completedBase: type ? 1 : 2,
          limited: false,
          findings: [
            {
              kind: "relato",
              scope: type || "Pedido de demissão",
              title: "Remuneração",
              description: "O relato menciona a remuneração.",
              support: 1,
              evidence: [
                { surveyId: "context-0", field: "main", quote: "Salário" },
              ],
            },
          ],
        },
      },
    });
  });
  await page.goto("/");
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Abrir menu" }).click();
  await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  const main = page.locator(".ref-main-reasons");
  await expect(main.getByRole("heading")).toHaveText(
    "Temas principais dos relatos",
  );
  await expect(page.locator(".bi-interpretation-note")).toContainText(
    "aspectos da experiência",
  );
  await page.getByRole("button", { name: "Mais filtros", exact: true }).click();
  await page
    .getByLabel("Filtrar por tipo de desligamento")
    .selectOption("Desligamento pela empresa");
  await expect(main.getByRole("heading")).toHaveText(
    "Aspectos da experiência a melhorar",
  );
  await expect(page.locator(".pa-summary-scope")).toHaveText(
    "Desligamento pela empresa",
  );
  await expect(page.locator(".bi-interpretation-note")).toContainText(
    "experiência de trabalho",
  );
  await page
    .getByLabel("Filtrar por tipo de desligamento")
    .selectOption("Pedido de demissão");
  await expect(main.getByRole("heading")).toHaveText(
    "Motivos principais de saída",
  );
  await expect(page.locator(".pa-summary-scope")).toHaveText(
    "Pedido de demissão",
  );
  await expect(page.locator(".bi-interpretation-note")).toContainText(
    "decisão de sair",
  );
});
