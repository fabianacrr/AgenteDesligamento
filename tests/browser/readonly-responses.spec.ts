import { test, expect } from "@playwright/test";
import { biSurveys } from "../fixtures/bi.js";

test("respostas e motivos ficam somente para consulta nos detalhes do RH", async ({
  page,
}) => {
  const survey = {
    ...structuredClone(biSurveys[0]),
    id: "readonly-survey",
    name: "Pessoa de teste",
    phone: "+55 (81) •••••-1234",
    review: true,
    main: "Liderança",
    answers: ["2", "não", "Mais escuta da liderança"],
    messages: [],
  };
  await page.route("**/api/session", (r) =>
    r.fulfill({ json: { local: true, demo: false } }),
  );
  await page.route("**/api/whatsapp/status", (r) =>
    r.fulfill({ json: { connected: false } }),
  );
  await page.route("**/api/surveys", (r) => r.fulfill({ json: [survey] }));
  await page.route("**/api/surveys/readonly-survey", (r) =>
    r.fulfill({ json: survey }),
  );
  await page.goto("/");
  await page
    .getByRole("button", { name: "Ver respostas", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator(".answer").nth(0).locator("p")).toHaveText("2");
  await expect(dialog.locator(".answer").nth(0)).toContainText(
    "Classificação automática: Liderança",
  );
  await expect(dialog.locator(".answer").nth(2).locator("p")).toHaveText(
    "Mais escuta da liderança",
  );
  await expect(
    dialog.locator(
      'select[name="main"], select[name="additional"], textarea, .review-form',
    ),
  ).toHaveCount(0);
  await expect(
    dialog.getByRole("button", { name: "Salvar revisão" }),
  ).toHaveCount(0);
});
