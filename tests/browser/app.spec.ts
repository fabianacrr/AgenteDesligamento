import { test, expect } from "@playwright/test";
test("RH entra, envia, recebe três respostas e consulta dashboard e configurações", async ({
  page,
}, info) => {
  await page.goto("/");
  await page.getByLabel("Usuário", { exact: true }).fill("rh");
  await page.getByLabel("Senha", { exact: true }).fill("teste-browser-123");
  await page.getByRole("button", { name: "Entrar no painel" }).click();
  await expect(
    page.getByRole("heading", { name: "Pesquisas de saída" }),
  ).toBeVisible();
  await expect(
    page.getByText("MODO DE DEMONSTRAÇÃO", { exact: false }),
  ).toBeVisible();
  const person = "Pessoa " + info.project.name + " " + Date.now();
  await page.getByLabel("Nome da pessoa").fill(person);
  await page
    .getByRole("textbox", { name: "WhatsApp com DDD", exact: true })
    .fill(info.project.name === "desktop" ? "81999998888" : "11999997777");
  const region = `Região ${info.project.name} ${Date.now()}`;
  const sector = `Setor ${info.project.name} ${Date.now()}`;
  await page.getByLabel("Região", { exact: true }).fill(region);
  await page.getByLabel("Setor", { exact: true }).fill(sector);
  await page
    .getByRole("button", { name: "Enviar convite", exact: true })
    .last()
    .click();
  await expect(page.getByRole("status")).toContainText("Mensagem enviada");
  const row = page.getByRole("row").filter({ hasText: person });
  await row.getByRole("button", { name: "Ver respostas" }).click();
  const dialog = page.getByRole("dialog");
  for (const answer of ["1", "não", "pular"]) {
    await dialog.getByLabel("Resposta da pessoa").fill(answer);
    await dialog.getByRole("button", { name: "Simular recebimento" }).click();
    await expect(dialog.getByText(answer, { exact: true })).toBeVisible();
  }
  await expect(dialog.getByText("concluída", { exact: true })).toBeVisible();
  await page.screenshot({
    path: `test-results/${info.project.name}-responses.png`,
    fullPage: true,
  });
  await page.getByRole("button", { name: "Fechar detalhes" }).click();
  await page.screenshot({
    path: `test-results/${info.project.name}-send.png`,
    fullPage: true,
  });
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Abrir menu" }).click();
  await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  const organizationData = await page.evaluate(async ({ region, sector }) => {
    const response = await fetch(
      `/api/dashboard?${new URLSearchParams({ region, sector, fresh: "1" })}`,
    );
    return response.json();
  }, { region, sector });
  expect(organizationData.sent).toBe(1);
  expect(organizationData.organization.regions[0].label).toBe(region);
  expect(organizationData.organization.sectors[0].label).toBe(sector);
  await expect(page.getByText("Participação", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("heading", {
      name: "Motivos principais de saída",
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.locator(".bi-kpi.accent strong")).toHaveText("100%");
  await expect(page.locator(".ref-main-reasons > p")).toContainText(
    /[1-9]\d* respostas? concluídas? e classificadas?/,
  );
  await page.screenshot({
    path: `test-results/${info.project.name}-dashboard.png`,
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Abrir menu" }).click();
  await page
    .getByRole("button", { name: "Configurações", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Conexão com WhatsApp" }),
  ).toBeVisible();
  await expect(page.getByLabel("Mensagem inicial")).toContainText(
    "Sua resposta é opcional",
  );
  await page.screenshot({
    path: `test-results/${info.project.name}-settings.png`,
    fullPage: true,
  });
});

test("teste local identifica envios reais e habilita conexão sem credenciais Google", async ({
  page,
}, info) => {
  await page.route("**/api/surveys", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/whatsapp/status", (route) =>
    route.fulfill({
      json: { status: "desconectado", connected: false, demo: false },
    }),
  );
  await page.route("**/api/session", (route) =>
    route.fulfill({ json: { demo: false, local: true } }),
  );
  await page.route("**/api/settings", (route) =>
    route.fulfill({
      json: {
        demo: false,
        local: true,
        opening:
          "Olá, [Nome]! Sua resposta é opcional e será acessada pelo RH autorizado.",
        whatsapp: "desconectado",
        qr: null,
        pendingInbox: 0,
        aiConfigured: false,
      },
    }),
  );
  let connects = 0;
  await page.route("**/api/whatsapp/connect", (route) => {
    connects++;
    return route.fulfill({ json: { ok: true } });
  });
  await page.goto("/");
  await expect(page.getByRole("status")).toContainText("TESTE LOCAL");
  await expect(page.getByRole("status")).toContainText("WhatsApp real");
  await expect(
    page.getByText("MODO DE DEMONSTRAÇÃO", { exact: false }),
  ).toHaveCount(0);
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Abrir menu" }).click();
  await page
    .getByRole("button", { name: "Configurações", exact: true })
    .click();
  await expect(
    page.getByText("Não é necessário configurar o JSON do Google.", {
      exact: false,
    }),
  ).toBeVisible();
  const button = page.getByRole("button", { name: "Conectar / reconectar" });
  await expect(button).toBeEnabled();
  await button.click();
  await expect(
    page.getByText("Conexão iniciada.", { exact: false }),
  ).toBeVisible();
  expect(connects).toBe(1);
});
