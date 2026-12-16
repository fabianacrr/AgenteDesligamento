import { test, expect } from "@playwright/test";

test("fila da folha abre validação, salva sem enviar e exige confirmação antes do convite", async ({
  page,
}, info) => {
  const people = [
    "Marina Costa",
    "Rafael Menezes",
    "Juliana Prado",
    "Carlos Vieira",
    "Ana Ribeiro",
    "Pedro Lima",
    "Luiza Santos",
  ].map((name, i) => ({
    id: `person-${i}`,
    name,
    registration: String(i + 1),
    separationType: i % 2 ? "Pedido de demissão" : "Desligamento pela empresa",
    unit: i % 2 ? "DIST DF" : "DIST PE",
    sector: i % 2 ? "TI" : "Financeiro",
    hiredAt: "2022-03-14",
    exitDate: i < 3 ? "2026-12-04" : "2026-12-03",
    sourceReason: "",
    sourceGroup: "Involuntário",
    sourcePhone: "",
    phone: "",
    communicated: false,
    validatedSector: "",
    status: "aguardando validação",
    audit:
      i === 0
        ? [
            {
              id: "audit-1",
              at: "2026-12-09T12:00:00Z",
              account: "rh-teste",
              action: "validation",
              phase: "completed",
              payrollId: "person-0",
              details: { communicated: false },
            },
          ]
        : [],
  }));
  let sent = 0,
    saved = 0;
  await page.route("**/api/session", (r) =>
    r.fulfill({ json: { demo: true } }),
  );
  await page.route("**/api/whatsapp/status", (r) =>
    r.fulfill({ json: { connected: true, status: "conectado" } }),
  );
  await page.route("**/api/surveys", (r) => r.fulfill({ json: [] }));
  await page.route("**/api/payroll", (r) =>
    r.fulfill({
      json: {
        people,
        total: 7,
        excluded: 0,
        importedAt: "2026-12-08T12:00:00Z",
      },
    }),
  );
  await page.route("**/api/payroll/*/draft", async (r) => {
    saved++;
    const body = r.request().postDataJSON();
    expect(body.validatedSector).toBe("DHO");
    people[0].validatedSector = body.validatedSector;
    await r.fulfill({ json: { saved: true } });
  });
  await page.route("**/api/payroll/*/send", async (r) => {
    sent++;
    expect(r.request().postDataJSON().communicated).toBe(true);
    expect(r.request().postDataJSON().validatedSector).toBe("DHO");
    await r.fulfill({
      json: { surveyId: "new-survey", sendStatus: "enviada" },
    });
  });
  await page.goto("/");
  await expect(
    page.getByRole("tab", { name: "Desligamentos da folha" }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".payroll-table tbody tr")).toHaveCount(7);
  await page
    .getByRole("button", { name: "Validar convite", exact: true })
    .first()
    .click();
  const dialog = page.getByRole("dialog", { name: "Validar convites" });
  await expect(dialog).toBeVisible();
  await dialog.getByText("Histórico de ações (1)", { exact: true }).click();
  await expect(dialog.getByText(/Conta: rh-teste/)).toBeVisible();
  await expect(
    dialog.getByLabel("Tipo de desligamento", { exact: true }),
  ).toHaveValue("Desligamento pela empresa");
  await expect(dialog.getByLabel("Unidade", { exact: true })).toHaveAttribute(
    "readonly",
    "",
  );
  const send = dialog.getByRole("button", {
    name: "Enviar convite",
    exact: true,
  });
  await expect(send).toBeDisabled();
  await expect(
    dialog.getByLabel("Setor na origem", { exact: true }),
  ).toHaveValue("Financeiro");
  await expect(
    dialog.getByLabel("Setor validado", { exact: true }),
  ).toHaveValue("");
  await dialog.getByLabel("Setor validado", { exact: true }).fill("DHO");
  await dialog.getByRole("button", { name: "Salvar validação" }).click();
  await expect(
    dialog.getByLabel("Setor validado", { exact: true }),
  ).toHaveValue("DHO");
  expect(saved).toBe(1);
  expect(sent).toBe(0);
  await dialog
    .getByRole("textbox", { name: "WhatsApp com DDD", exact: true })
    .fill("81999998888");
  await expect(send).toBeDisabled();
  await dialog.getByRole("checkbox").check();
  await expect(send).toBeEnabled();
  await send.click();
  expect(sent).toBe(1);
  await page.getByRole("button", { name: "Fechar validação" }).click();
  for (const person of people)
    await page
      .getByRole("checkbox", { name: `Selecionar ${person.name}`, exact: true })
      .check();
  await page.getByRole("button", { name: "Validar selecionados (7)" }).click();
  await expect(dialog.locator(".payroll-person")).toHaveCount(7);
  if (info.project.name === "desktop")
    await page.setViewportSize({ width: 1536, height: 1024 });
  await page.screenshot({
    path: `test-results/${info.project.name}-payroll-validation.png`,
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await page.getByRole("tab", { name: "Cadastro manual" }).click();
  await expect(
    page.getByRole("textbox", { name: "Nome da pessoa" }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Desligamentos da folha" }).click();
  await page.getByLabel("Filtrar unidade da folha").selectOption("DIST DF");
  await page.getByLabel("Filtrar setor da folha").selectOption("TI");
  await page
    .getByLabel("Filtrar tipo da folha")
    .selectOption("Pedido de demissão");
  await expect(page.locator(".payroll-table tbody tr")).toHaveCount(3);
  await page.getByLabel("Desligamento de", { exact: true }).fill("2026-12-03");
  await page.getByLabel("Desligamento até", { exact: true }).fill("2026-12-03");
  await expect(page.locator(".payroll-table tbody tr")).toHaveCount(2);
  await expect(
    page.getByRole("button", { name: /Validar selecionados/ }),
  ).toHaveCount(0);
  expect(sent).toBe(1);
  await page
    .getByRole("button", { name: "Limpar filtros", exact: true })
    .click();
  await expect(page.locator(".payroll-table tbody tr")).toHaveCount(7);
  await page.getByLabel("Desligamento de", { exact: true }).fill("2026-12-05");
  await page.getByLabel("Desligamento até", { exact: true }).fill("2026-12-03");
  await expect(page.getByRole("alert")).toContainText("data inicial");
  expect(sent).toBe(1);
});
