import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import JSZip from "jszip";
import { metrics } from "../../server/metrics.js";
import { biSurveys } from "../fixtures/bi.js";

test("exportação usa período, unidade e setor aplicados e aguarda o carregamento", async ({
  page,
}, info) => {
  const base = {
    ...structuredClone(biSurveys[0]),
    region: "Nordeste",
    unit: "Recife",
    sector: "TI",
    sentAt: "2026-11-05T12:00:00Z",
    main: "Salário",
    additional: null,
  };
  const rows = [
    base,
    {
      ...base,
      id: "waiting",
      status: "aguardando" as const,
      main: null,
      answers: [],
      question: 0,
    },
    {
      ...base,
      id: "other-period",
      sentAt: "2026-10-10T12:00:00Z",
      main: "Benefícios",
    },
    {
      ...base,
      id: "other-sector",
      sector: "Financeiro",
      main: "Motivos pessoais",
    },
    {
      ...base,
      id: "other-unit",
      unit: "Fortaleza",
      main: "Crescimento profissional",
    },
  ];
  await page.route("**/api/session", (r) =>
    r.fulfill({ json: { demo: true } }),
  );
  await page.route("**/api/surveys", (r) => r.fulfill({ json: [] }));
  await page.route("**/api/whatsapp/status", (r) =>
    r.fulfill({ json: { connected: false } }),
  );
  let hold = true,
    release!: () => void,
    reached!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const started = new Promise<void>((resolve) => {
    reached = resolve;
  });
  await page.route("**/api/dashboard?*", async (r) => {
    const q = new URL(r.request().url()).searchParams;
    if (hold && q.get("unit") === "Recife") {
      hold = false;
      reached();
      await gate;
    }
    await r.fulfill({
      json: {
        ...metrics(rows, q.get("from") || "", q.get("to") || "", {
          region: q.get("region") || "",
          unit: q.get("unit") || "",
          sector: q.get("sector") || "",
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
  await page.getByRole("button", { name: "Selecionar período" }).click();
  await page.getByLabel("Data inicial").fill("2026-11-01");
  await page.getByLabel("Data final").fill("2026-11-30");
  await page.getByRole("button", { name: "Selecionar período" }).click();
  await page.getByLabel("Setor", { exact: true }).selectOption("TI");
  await page.getByLabel("Unidade", { exact: true }).selectOption("Recife");
  await started;
  const exportButton = page.getByRole("button", {
    name: "Exportar",
    exact: true,
  });
  try {
    await expect(exportButton).toBeDisabled();
  } finally {
    release();
  }
  await expect(exportButton).toBeEnabled();
  await expect(page.locator(".bi-kpi.accent strong")).toHaveText("50%");
  await exportButton.click();
  const scope = page.getByLabel("Recorte da exportação");
  await expect(scope).toContainText("2026-11-01 a 2026-11-30");
  await expect(scope).toContainText("Unidade: Recife · Setor: TI");
  await expect(scope).toContainText("2 pesquisas no recorte");
  const csvEvent = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: /^CSV/ }).click();
  const csv = await readFile((await (await csvEvent).path())!, "utf8");
  for (const value of [
    '"Pesquisas enviadas";"2";"2"',
    '"Concluídas";"1";"2"',
    '"Participação (%)";"50";"2"',
    '"Salário";"1";"1"',
    '"Benefícios";"0";"1"',
    '"Unidade";"Recife"',
    '"Setor";"TI"',
    '"Período";"2026-11-01 a 2026-11-30 (UTC)"',
  ])
    expect(csv).toContain(value);
  await exportButton.click();
  const pptEvent = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: /^PowerPoint/ }).click();
  const zip = await JSZip.loadAsync(
    await readFile((await (await pptEvent).path())!),
  );
  const slide = await zip.file("ppt/slides/slide1.xml")!.async("string");
  expect(slide).toContain("Base: 2 pesquisas enviadas");
  expect(slide).toContain("2026-11-01 a 2026-11-30");
  const slides = (
    await Promise.all(
      Object.keys(zip.files)
        .filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f))
        .map((f) => zip.file(f)!.async("string")),
    )
  ).join(" ");
  expect(slides).not.toContain("Região: Nordeste");
  expect(slides).toContain("Unidade: Recife");
  expect(slides).toContain("Setor: TI");
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".bi-print-meta")).toContainText(
    "2026-11-01 a 2026-11-30",
  );
  await expect(page.locator(".bi-print-meta")).toContainText(
    "Unidade: Recife · Setor: TI",
  );
  if (info.project.name === "desktop") {
    const pdf = await page.pdf({
      path: "test-results/filtered-export-DADOS-FICTICIOS.pdf",
      format: "A4",
      landscape: true,
      printBackground: true,
    });
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
  }
});
