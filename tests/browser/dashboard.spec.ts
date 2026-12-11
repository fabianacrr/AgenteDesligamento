import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import JSZip from "jszip";
import { metrics } from "../../server/metrics.js";
import { biSurveys } from "../fixtures/bi.js";
test("BI: gráficos, temas, Outro, recortes, apresentação e exportação reais", async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/session", (route) =>
    route.fulfill({ json: { demo: true, local: false } }),
  );
  await page.route("**/api/whatsapp/status", (route) =>
    route.fulfill({
      json: { status: "demonstração", connected: false, demo: true },
    }),
  );
  await page.route("**/api/surveys", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/dashboard?*", (route) => {
    const q = new URL(route.request().url()).searchParams;
    return route.fulfill({
      json: {
        ...metrics(biSurveys, q.get("from") || "", q.get("to") || ""),
        updatedAt: "2026-10-23T12:00:00Z",
        stale: false,
      },
    });
  });
  await page.route("**/api/surveys/bi-*", (route) => {
    const id = route.request().url().split("/").at(-1);
    return route.fulfill({
      json: {
        ...biSurveys.find((s) => s.id === id),
        phone: "+55 (81) •••••-8888",
        messages: [],
      },
    });
  });
  await page.goto("/");
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Abrir menu" }).click();
  await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  await expect(
    page.getByRole("heading", {
      name: "Temas principais dos relatos",
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.locator(".ref-main-reasons > p")).toContainText(
    "concluídas e classificadas",
  );
  await expect(page.locator(".ref-rank").first()).toBeVisible();
  await expect(page.locator(".ref-reason-trend svg").first()).toBeVisible();
  await page.screenshot({
    path: `test-results/${info.project.name}-bi-executive.png`,
    fullPage: true,
  });
  await page.getByRole("button", { name: "Exportar", exact: true }).click();
  const csvEvent = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: /^CSV/ }).click();
  const csv = await csvEvent;
  const csvText = await readFile((await csv.path())!, "utf8");
  expect(csvText).toContain('"Concluídas";"23";"28"');
  expect(csvText).not.toContain("Pessoa Fictícia");
  await page.getByRole("button", { name: "Exportar", exact: true }).click();
  const pptEvent = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: /^PowerPoint/ }).click();
  const ppt = await pptEvent;
  expect(ppt.suggestedFilename()).toMatch(/\.pptx$/);
  const zip = await JSZip.loadAsync(await readFile((await ppt.path())!));
  expect(
    Object.keys(zip.files).filter((f) =>
      /^ppt\/slides\/slide\d+\.xml$/.test(f),
    ),
  ).toHaveLength(11);
  await page.getByRole("button", { name: "Mais filtros" }).click();
  await page
    .getByRole("button", { name: "Assuntos e outros motivos", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Temas nos textos livres" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", {
      name: "O que existe por trás de “Outro motivo”?",
    }),
  ).toBeVisible();
  await page.screenshot({
    path: `test-results/${info.project.name}-bi-themes.png`,
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Ler relatos de “Outro motivo”" })
    .click();
  await expect(page.getByLabel("Filtrar por motivo")).toHaveValue(
    "Outro motivo",
  );
  await expect(page.locator(".bi-response-row")).toHaveCount(4);
  await page.getByLabel("Buscar nas respostas").fill("transporte");
  await expect(page.locator(".bi-response-row")).toHaveCount(4);
  await page.locator(".bi-response-row").first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("dialog")).toContainText(
    "O transporte é muito longe",
  );
  await page.getByRole("button", { name: "Fechar detalhes" }).click();
  await page.screenshot({
    path: `test-results/${info.project.name}-bi-responses.png`,
    fullPage: true,
  });
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".bi-print-meta")).toBeVisible();
  await expect(page.locator(".bi-print-meta")).toContainText("DEMONSTRAÇÃO");
  await expect(page.locator(".bi-responses")).toBeHidden();
  await expect(page.locator(".sidebar")).toBeHidden();
  await page.emulateMedia({ media: "screen" });

  await page.getByRole("button", { name: "Selecionar período" }).click();
  await page.getByLabel("Data inicial").fill("2026-10-01");
  await page.getByLabel("Data final").fill("2026-10-31");
  await page.getByRole("button", { name: "Selecionar período" }).click();
  await page.getByRole("button", { name: "Visão geral", exact: true }).click();
  await expect(page.locator(".ref-main-reasons > p")).toContainText(
    "4 respostas concluídas e classificadas",
  );
  await page.getByLabel("Comparar período anterior").check();
  await expect(page.locator(".bi-comparison")).toContainText(
    "7 no período anterior",
  );
  if (info.project.name === "desktop") {
    const pdf = await page.pdf({
      path: "test-results/desktop-bi-DADOS-FICTICIOS.pdf",
      format: "A4",
      landscape: true,
      printBackground: true,
    });
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
  }
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
});

test("layout da referência mantém hierarquia, conexão verdadeira e exportação pelo teclado", async ({
  page,
}, info) => {
  let connected = true;
  const completed = {
    ...structuredClone(biSurveys[0]),
    answers: ["1", "não", "pular"],
    additional: null,
    sentAt: "2026-10-26T12:00:00Z",
  };
  const waiting = {
    ...structuredClone(biSurveys[27]),
    id: "reference-waiting",
    main: null,
    additional: null,
    sentAt: "2026-10-26T12:00:00Z",
  };
  const fixture = {
    ...metrics([completed, waiting]),
    updatedAt: "2026-10-26T12:00:00Z",
    stale: false,
  };
  await page.route("**/api/session", (route) =>
    route.fulfill({ json: { demo: false, local: true } }),
  );
  await page.route("**/api/surveys", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/dashboard?*", (route) =>
    route.fulfill({ json: fixture }),
  );
  await page.route("**/api/whatsapp/status", (route) =>
    route.fulfill({
      json: {
        status: connected ? "conectado" : "desconectado",
        connected,
        demo: false,
      },
    }),
  );
  const navigate = async () => {
    if (info.project.name === "mobile")
      await page.getByRole("button", { name: "Abrir menu" }).click();
    await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  };
  await page.goto("/");
  await navigate();
  await expect(page.locator(".bi-kpi.accent strong")).toHaveText("50%");
  await expect(page.locator(".ref-top-reason")).toContainText("100%");
  await expect(
    page.getByRole("heading", {
      name: "Análise dos motivos de saída",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Unidades e setores", exact: true }),
  ).toBeVisible();
  if (info.project.name === "desktop") {
    expect(
      await page
        .locator(".sidebar")
        .evaluate((el) => getComputedStyle(el).backgroundColor),
    ).toBe("rgb(255, 255, 255)");
    await expect(page.getByText("Portal do RH", { exact: true })).toBeVisible();
    expect(
      await page
        .locator(".app-header")
        .evaluate((el) => getComputedStyle(el).backgroundImage),
    ).toContain("linear-gradient");
  }
  const exportButton = page.getByRole("button", {
    name: "Exportar",
    exact: true,
  });
  await exportButton.focus();
  await page.keyboard.press("ArrowDown");
  await expect(
    page.getByRole("menuitem", { name: /^PowerPoint/ }),
  ).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("menuitem", { name: /^CSV/ })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(exportButton).toBeFocused();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await exportButton.evaluate((el) => el.blur());
  await page.mouse.move(0, 0);
  await page.screenshot({
    path: `test-results/${info.project.name}-dashboard-referencia-DADOS-FICTICIOS.png`,
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  connected = false;
  await page.reload();
  await navigate();
  await expect(page.locator(".ref-mode")).toHaveText("TESTE LOCAL");
});
