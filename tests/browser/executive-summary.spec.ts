import { test, expect } from "@playwright/test";
import { metrics } from "../../server/metrics.js";
import { biSurveys } from "../fixtures/bi.js";
import type { ExecutiveSummary } from "../../server/dashboard-summary.js";

const sources = () => [
  {
    ...structuredClone(biSurveys[0]),
    id: "summary-one",
    name: "Pessoa Fictícia Um",
    unit: "DIST PE",
    sector: "TI",
    answers: ["A gestão não escutava", "não", "Sugiro reuniões de feedback"],
  },
  {
    ...structuredClone(biSurveys[1]),
    id: "summary-two",
    name: "Pessoa Fictícia Dois",
    unit: "DIST PE",
    sector: "TI",
    answers: [
      "Faltava escuta da liderança",
      "não",
      "Sugiro reuniões de feedback",
    ],
  },
  {
    ...structuredClone(biSurveys[2]),
    id: "summary-other",
    name: "Pessoa Fictícia Três",
    unit: "DIST SP",
    sector: "TI",
  },
];
const ready = (): ExecutiveSummary => ({
  status: "ready",
  completedBase: 3,
  analyzedBase: 3,
  limited: false,
  generatedAt: "2026-12-02T12:00:00Z",
  findings: [
    {
      kind: "relato",
      title: "Escuta da liderança",
      description:
        "Nos relatos de apoio, a escuta da equipe aparece como ponto de atenção.",
      support: 2,
      evidence: [
        {
          surveyId: "summary-one",
          field: "main",
          quote: "A gestão não escutava",
        },
        {
          surveyId: "summary-two",
          field: "main",
          quote: "Faltava escuta da liderança",
        },
      ],
    },
    {
      kind: "sugestao",
      title: "Reuniões de feedback",
      description: "As respostas de apoio sugerem reuniões de feedback.",
      support: 2,
      evidence: [
        {
          surveyId: "summary-one",
          field: "suggestion",
          quote: "Sugiro reuniões de feedback",
        },
        {
          surveyId: "summary-two",
          field: "suggestion",
          quote: "Sugiro reuniões de feedback",
        },
      ],
    },
  ],
});

test("resumo mostra evidências e abre somente os relatos de apoio, mantendo exportação no recorte geral", async ({
  page,
}, info) => {
  const rows = sources();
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
        executiveSummary: ready(),
      },
    }),
  );
  await page.goto("/");
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Abrir menu" }).click();
  await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  const panel = page.getByRole("region", {
    name: "Resumo inteligente dos relatos",
  });
  await expect(
    panel.getByRole("heading", { name: "O que os relatos mostram" }),
  ).toBeVisible();
  await expect(panel.locator("article")).toHaveCount(2);
  await expect(panel.locator(".pa-summary-findings")).toHaveCSS("display", "grid");
  await expect(panel.locator("header")).toHaveCSS("display", "flex");
  await expect(panel).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(panel).toContainText("3 pesquisas analisadas");
  await expect(
    panel.getByText("Sugestão de melhoria", { exact: true }),
  ).toBeVisible();
  await panel.screenshot({
    path: `test-results/${info.project.name}-resumo-inteligente-DADOS-FICTICIOS.png`,
    style: ".app-header{visibility:hidden}",
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await panel
    .getByRole("button", { name: "2 relatos de apoio" })
    .first()
    .click();
  await expect(page.locator(".bi-response-row")).toHaveCount(2);
  await expect(page.locator(".pa-summary-selection")).toContainText(
    "Escuta da liderança",
  );
  await expect(page.locator(".bi-response-row")).not.toContainText([
    "Pessoa Fictícia Três",
  ]);
  await page.getByRole("button", { name: "Limpar destaque" }).click();
  await expect(page.locator(".bi-response-row")).toHaveCount(3);
});

test("resumo apresenta estados sem chave e em geração sem inventar destaques", async ({
  page,
}, info) => {
  let status: ExecutiveSummary["status"] = "disabled";
  const rows = sources();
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
        executiveSummary: {
          status,
          completedBase: 3,
          analyzedBase: 3,
          limited: false,
        },
      },
    }),
  );
  async function open() {
    await page.goto("/");
    if (info.project.name === "mobile")
      await page.getByRole("button", { name: "Abrir menu" }).click();
    await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  }
  await open();
  const panel = page.getByRole("region", {
    name: "Resumo inteligente dos relatos",
  });
  await expect(panel).toContainText(
    "após configurar a integração com a OpenAI",
  );
  await expect(panel.locator("article")).toHaveCount(0);
  status = "pending";
  await open();
  await expect(panel).toHaveAttribute("aria-busy", "true");
  await expect(panel.getByRole("status")).toContainText(
    "Analisando os relatos",
  );
  await expect(page.locator(".ref-main-reasons")).toBeVisible();
});
