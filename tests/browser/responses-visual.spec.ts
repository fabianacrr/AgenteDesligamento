import { test, expect } from "@playwright/test";
import { metrics } from "../../server/metrics.js";
import { biSurveys } from "../fixtures/bi.js";
import type { Survey } from "../../server/domain.js";

test("relatos exibem resumo, andamento, busca e detalhes sem alterar respostas", async ({
  page,
}, info) => {
  const rows: Survey[] = Array.from({ length: 14 }, (_, index) => ({
    ...structuredClone(biSurveys[0]),
    id: `response-visual-${index}`,
    name: index === 0 ? "Ana Fictícia" : `Pessoa de teste ${index}`,
    region: "Nordeste",
    sector: index === 0 ? "Gente e Cultura" : "TI",
    unit: "Unidade fictícia",
    separationType: "Pedido de demissão",
    status:
      index < 11
        ? "concluída"
        : index === 11
          ? "aguardando"
          : index === 12
            ? "em andamento"
            : "encerrada",
    review: index === 0,
    main: index < 11 ? "Liderança" : null,
    additional: null,
    answers:
      index < 11
        ? ["3", "não", "Mais escuta e clareza na comunicação."]
        : index === 11
          ? []
          : index === 12
            ? ["1"]
            : ["não quero participar"],
  }));
  const original = structuredClone(rows);
  const writes: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/") && r.method() !== "GET")
      writes.push(r.method());
  });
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
  await page.route("**/api/surveys/response-visual-*", (r) =>
    r.fulfill({
      json: {
        ...rows.find((row) => row.id === r.request().url().split("/").at(-1)),
        messages: [],
        phone: "+55 (81) •••••-0000",
      },
    }),
  );
  await page.goto("/");
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Abrir menu" }).click();
  await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  await page
    .locator(".bi-tabs")
    .getByRole("button", { name: "Respostas", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Respostas e relatos", exact: true }),
  ).toBeVisible();
  const summary = page.getByLabel("Resumo dos relatos");
  await expect(summary.locator("strong")).toHaveText(["14", "11", "1", "1"]);
  const cards = page.locator(".bi-response-row");
  await expect(cards).toHaveCount(10);
  const first = cards.first();
  await expect(first).toContainText("Ana Fictícia");
  await expect(first.locator(".pa-response-context")).toContainText(
    "Gente e Cultura",
  );
  await expect(first.locator(".pa-answer-category").first()).toHaveText(
    "Liderança",
  );
  await expect(first.locator('[data-answer="0"] p')).toHaveText("3");
  await expect(first.locator('[data-answer="1"] p')).toHaveText("não");
  await expect(first.locator('[data-answer="2"] p')).toHaveText(
    "Mais escuta e clareza na comunicação.",
  );
  await expect(first).toHaveCSS("border-radius", "14px");
  await page.locator(".bi-responses").screenshot({
    path: `test-results/${info.project.name}-respostas-layout-DADOS-FICTICIOS.png`,
    style:
      ".pa-response-list > .bi-response-row:nth-child(n+3) {display:none} .app-header {visibility:hidden}",
  });
  await page.getByRole("button", { name: "Próxima", exact: true }).click();
  await expect(page.locator(".bi-pagination")).toContainText("página 2 de 2");
  const statuses = page.getByRole("group", {
    name: "Filtrar relatos por andamento",
  });
  await statuses.getByRole("button", { name: /^Aguardando/ }).click();
  await expect(cards).toHaveCount(1);
  await expect(cards.first().locator(".pa-response-status")).toHaveText(
    "Aguardando",
  );
  await expect(page.locator(".bi-pagination")).toContainText("página 1 de 1");
  await statuses.getByRole("button", { name: /^Em andamento/ }).click();
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText("Pessoa de teste 12");
  await page
    .locator(".pa-response-tools")
    .getByRole("button", { name: "Limpar filtros dos relatos", exact: true })
    .click();
  const search = page.getByLabel("Buscar nas respostas");
  await search.fill("ana ficticia");
  await expect(cards).toHaveCount(1);
  await search.fill("gente e cultura");
  await expect(cards).toHaveCount(1);
  await search.fill("LIDERANCA");
  await expect(page.locator(".pa-response-results")).toContainText(
    "11 pesquisas encontradas",
  );
  await page
    .getByLabel("Filtrar por tema da sugestão")
    .selectOption("Comunicação e processos");
  await expect(page.locator(".bi-pagination")).toContainText("página 1 de 2");
  await search.fill("texto-inexistente");
  await expect(
    page.getByRole("heading", { name: "Nenhuma resposta nesse recorte" }),
  ).toBeVisible();
  await page
    .locator(".pa-response-tools")
    .getByRole("button", { name: "Limpar filtros dos relatos", exact: true })
    .click();
  await page.getByLabel("Classificação sinalizada", { exact: true }).check();
  await expect(cards).toHaveCount(1);
  await cards.first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Ana Fictícia");
  await expect(dialog.locator(".answer").nth(0).locator("p")).toHaveText("3");
  await expect(
    dialog.locator(
      'textarea, select[name="main"], select[name="additional"], .review-form',
    ),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Fechar detalhes" }).click();
  await search.fill("Ana Fictícia");
  await page
    .locator(".bi-tabs")
    .getByRole("button", { name: "Visão geral", exact: true })
    .click();
  await page
    .locator(".ref-main-reasons")
    .getByTitle("Ver respostas: Liderança", { exact: true })
    .click();
  await expect(search).toHaveValue("");
  await expect(page.locator(".pa-response-results")).toContainText(
    "11 pesquisas encontradas",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(writes).toEqual([]);
  expect(rows).toEqual(original);
});
