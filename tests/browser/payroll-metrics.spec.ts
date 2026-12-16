import { test, expect } from "@playwright/test";
import { separationTypes } from "../../server/separation-options.js";
import { metrics } from "../../server/metrics.js";
const people = [
  {
    sectorValidated: true,
    unit: "DIST PE",
    sector: "TI - DIST PE",
    exitDate: "2026-12-01",
    separationType: "Pedido de demissão" as const,
  },
  {
    sectorValidated: true,
    unit: "DIST DF",
    sector: "TI - DIST DF",
    exitDate: "2026-12-02",
    separationType: "Desligamento pela empresa" as const,
  },
  {
    sectorValidated: true,
    unit: "DIST DF",
    sector: "Financeiro - DIST DF",
    exitDate: "2026-12-03",
    separationType: "Desligamento pela empresa" as const,
  },
];
test("tipos e setores mostram a folha mesmo sem pesquisas enviadas", async ({
  page,
}, info) => {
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
        ...metrics(
          [],
          q.get("from") || "",
          q.get("to") || "",
          {
            sector: q.get("sector") || undefined,
            separationType: separationTypes.find(
              (type) => type === q.get("separationType"),
            ),
            unit: q.get("unit") || undefined,
          },
          people,
        ),
        updatedAt: new Date().toISOString(),
        stale: false,
      },
    });
  });
  await page.goto("/");
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Abrir menu" }).click();
  await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  const panel = page.locator(".ref-separation-types");
  await expect(
    panel.getByText(/Base da folha · período pela data do desligamento/),
  ).toBeVisible();
  await expect(panel.locator(".pa-separation-total")).toHaveText("3");
  await expect(
    panel
      .getByRole("button", {
        name: "Filtrar por tipo: Pedido de demissão",
        exact: true,
      })
      .locator("strong"),
  ).toHaveText("1");
  await expect(
    panel
      .getByRole("button", {
        name: "Filtrar por tipo: Desligamento pela empresa",
        exact: true,
      })
      .locator("strong"),
  ).toHaveText("2");
  await expect(panel.locator("tbody tr")).toHaveCount(2);
  const company = panel.getByRole("button", {
    name: "Filtrar por tipo: Desligamento pela empresa",
    exact: true,
  });
  await company.click();
  await expect(company).toHaveAttribute("aria-pressed", "true");
  await expect(panel.locator(".pa-separation-total")).toHaveText("3");
  await expect(
    panel
      .getByRole("button", {
        name: "Filtrar por tipo: Pedido de demissão",
        exact: true,
      })
      .locator("strong"),
  ).toHaveText("1");
  await company.click();
  await expect(company).toHaveAttribute("aria-pressed", "false");

  await expect(
    page.getByText("Nenhuma pesquisa enviada neste recorte"),
  ).toBeVisible();
  await panel
    .getByRole("button", { name: "Filtrar setor: TI", exact: true })
    .click();
  await expect(panel.locator(".pa-separation-total")).toHaveText("2");
  await expect(panel.locator("tbody tr")).toHaveCount(1);
  await expect(panel.locator("tbody tr")).toContainText("TI");
  await expect(panel.locator("tbody")).not.toContainText("TI - DIST");
  await page
    .getByRole("combobox", { name: "Unidade", exact: true })
    .selectOption("DIST DF");
  await expect(panel.locator(".pa-separation-total")).toHaveText("1");
  await expect(panel.locator("tbody tr")).toHaveCount(1);
  await page
    .getByRole("combobox", { name: "Unidade", exact: true })
    .selectOption("");
  await expect(panel.locator(".pa-separation-total")).toHaveText("2");
});
