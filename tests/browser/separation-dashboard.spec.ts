import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import JSZip from "jszip";
import { metrics } from "../../server/metrics.js";
import { separationGroups } from "../../server/separation-options.js";
import { biSurveys } from "../fixtures/bi.js";

test("dashboard compara tipos, filtra motivos e exporta o mesmo recorte", async ({
  page,
}, info) => {
  const base = {
    ...structuredClone(biSurveys[0]),
    region: "Nordeste",
    sector: "TI",
    sentAt: "2026-11-05T12:00:00Z",
    main: "Salário",
    additional: null,
  };
  const rows = [
    { ...base, id: "request", separationType: "Pedido de demissão" as const },
    {
      ...base,
      id: "waiting",
      sector: "Financeiro",
      separationType: "Pedido de demissão" as const,
      status: "aguardando" as const,
      main: null,
      answers: [],
    },
    {
      ...base,
      id: "company",
      separationType: "Desligamento pela empresa" as const,
      main: "Benefícios",
    },
    {
      ...base,
      id: "legacy",
      sector: undefined,
      sentAt: "2026-10-10T12:00:00Z",
      main: "Motivos pessoais",
    },
  ];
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
        ...metrics(rows, q.get("from") || "", q.get("to") || "", {
          sector: q.get("sector") || undefined,
          separationType: separationGroups.find(
            (t) => t === q.get("separationType"),
          ),
        }),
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
  const request = panel.getByRole("button", {
    name: "Filtrar por tipo: Pedido de demissão",
    exact: true,
  });
  const company = panel.getByRole("button", {
    name: "Filtrar por tipo: Desligamento pela empresa",
    exact: true,
  });
  const unknown = panel.getByRole("button", {
    name: "Filtrar por tipo: Não informado",
    exact: true,
  });
  await expect(request.locator("strong")).toHaveText("2");
  await expect(request.locator("b")).toHaveText("66,7%");
  await expect(company.locator("b")).toHaveText("33,3%");
  await expect(unknown).toHaveCount(0);
  await expect(
    panel.getByRole("img", {
      name: "Tipos de desligamento",
    }),
  ).toBeVisible();
  await expect(panel.locator(".pa-separation-pending")).toContainText(
    "1 registro antigo aguarda",
  );
  await expect(panel.locator(".ref-separation-grid > button")).toHaveCount(2);
  const table = panel.locator(".ref-separation-sectors");
  await expect(table.getByRole("columnheader")).toHaveText([
    "Setor",
    "Total de registros",
    "Pedido de demissão",
    "Desligamento pela empresa",
  ]);
  await expect(table.locator("thead th").first()).toHaveCSS(
    "font-size",
    "12px",
  );
  await expect(table.locator("thead")).toBeVisible();
  await expect(table.locator("tbody tr").first()).toHaveCSS(
    "display",
    "table-row",
  );
  await expect(table.locator("tbody td").first()).toHaveCSS(
    "font-size",
    "12px",
  );
  await expect(
    table.getByRole("button", {
      name: "Filtrar TI: Pedido de demissão",
      exact: true,
    }),
  ).toContainText("1 (50%)");
  await expect(
    table.getByRole("button", {
      name: "Filtrar TI: Desligamento pela empresa",
      exact: true,
    }),
  ).toContainText("1 (50%)");
  await panel
    .getByRole("button", { name: "Mostrar setores sem registros", exact: true })
    .click();
  await expect(
    table.getByRole("button", {
      name: "Filtrar setor: Contabilidade",
      exact: true,
    }),
  ).toBeDisabled();
  await panel
    .getByRole("button", { name: "Ocultar setores sem registros", exact: true })
    .click();
  const sectorFilter = panel.getByLabel(
    "Filtrar setor nos tipos de desligamento",
    { exact: true },
  );
  await sectorFilter.selectOption("Financeiro");
  await expect(request.locator("strong")).toHaveText("1");
  await expect(request.locator("b")).toHaveText("100%");
  await expect(table.locator("tbody tr")).toHaveCount(1);
  await expect(page.getByLabel("Setor", { exact: true })).toHaveValue(
    "Financeiro",
  );
  await sectorFilter.selectOption("");
  await expect(request.locator("strong")).toHaveText("2");
  await panel.screenshot({
    path: `test-results/${info.project.name}-tipos-desligamento-DADOS-FICTICIOS.png`,
  });
  await company.click();
  await expect(company.locator("b")).toHaveText("100%");
  await expect(
    page
      .locator(".ref-main-reasons")
      .getByTitle("Ver respostas: Benefícios", { exact: true }),
  ).toContainText("1 · 100%");
  await page.getByRole("button", { name: "Exportar", exact: true }).click();
  await expect(page.getByLabel("Recorte da exportação")).toContainText(
    "Tipo de desligamento: Desligamento pela empresa",
  );
  const downloading = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: /^CSV/ }).click();
  const csv = await readFile((await (await downloading).path())!, "utf8");
  expect(csv).toContain('"Desligamento pela empresa";"1";"1";"100";"100"');
  await page.getByRole("button", { name: "Exportar", exact: true }).click();
  const pptDownloading = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: /^PowerPoint/ }).click();
  const zip = await JSZip.loadAsync(
    await readFile((await (await pptDownloading).path())!),
  );
  const typeSlide = await zip.file("ppt/slides/slide10.xml")!.async("string");
  expect(typeSlide).toContain("Tipos de desligamento");
  expect(typeSlide).toContain(
    "Tipo de desligamento: Desligamento pela empresa",
  );
  expect(await zip.file("ppt/slides/slide11.xml")!.async("string")).toContain(
    "Tipos de desligamento por setor",
  );
  await page.emulateMedia({ media: "print" });
  await expect(panel).toBeVisible();
  await expect(page.locator(".bi-print-meta")).toContainText(
    "Tipo de desligamento: Desligamento pela empresa",
  );
  await page.emulateMedia({ media: "screen" });
  await page
    .getByRole("button", {
      name: "Remover filtro de tipo de desligamento: Desligamento pela empresa",
      exact: true,
    })
    .click();
  await expect(request.locator("strong")).toHaveText("2");
  await page.getByRole("button", { name: "Selecionar período" }).click();
  await page.getByLabel("Data inicial").fill("2026-11-01");
  await page.getByLabel("Data final").fill("2026-11-30");
  await page.getByRole("button", { name: "Selecionar período" }).click();
  await expect(request.locator("b")).toHaveText("66,7%");
  await expect(company.locator("b")).toHaveText("33,3%");
  await expect(unknown).toHaveCount(0);
  await table
    .getByRole("button", {
      name: "Filtrar TI: Desligamento pela empresa",
      exact: true,
    })
    .click();
  await expect(page.getByLabel("Setor", { exact: true })).toHaveValue("TI");
  await expect(
    table.getByRole("button", {
      name: "Filtrar TI: Desligamento pela empresa",
      exact: true,
    }),
  ).toContainText("1 (100%)");
  await expect(company.locator("strong")).toHaveText("1");
  await page.getByRole("button", { name: "Exportar", exact: true }).click();
  const sectorDownload = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: /^CSV/ }).click();
  expect(
    await readFile((await (await sectorDownload).path())!, "utf8"),
  ).toContain('"TI";"Desligamento pela empresa";"1";"1";"100";"100"');
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test("históricos sem tipo não criam uma categoria nem um percentual fictício", async ({
  page,
}, info) => {
  const rows = [
    {
      ...structuredClone(biSurveys[0]),
      separationType: undefined,
      region: "Nordeste",
      sector: "TI",
    },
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
        updatedAt: new Date().toISOString(),
        stale: false,
      },
    }),
  );
  await page.goto("/");
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Abrir menu" }).click();
  await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  const panel = page.locator(".ref-separation-types");
  await expect(panel.locator(".ref-separation-grid strong")).toHaveText([
    "0",
    "0",
  ]);
  await expect(panel.locator(".ref-separation-grid b")).toHaveText([
    "0%",
    "0%",
  ]);
  await expect(
    panel.getByRole("img", {
      name: "Tipos de desligamento",
    }),
  ).toBeVisible();
  await expect(panel.getByText("Não informado", { exact: true })).toHaveCount(
    0,
  );
  await expect(panel.locator(".pa-separation-pending")).toContainText(
    "1 registro antigo aguarda",
  );
  await expect(panel.locator("tbody tr")).toHaveCount(0);
  await page.getByRole("button", { name: "Mais filtros", exact: true }).click();
  await expect(
    page.getByLabel("Filtrar por tipo de desligamento").locator("option"),
  ).toHaveText(["Todos", "Pedido de demissão", "Desligamento pela empresa"]);
});
