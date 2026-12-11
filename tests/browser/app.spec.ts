import { test, expect } from "@playwright/test";
test("RH entra, envia, recebe três respostas e consulta dashboard e configurações", async ({
  page,
}, info) => {
  test.setTimeout(60000);
  await page.goto("/");
  await page.getByLabel("E-mail ou usuário", { exact: true }).fill("rh");
  await page.getByLabel("Senha", { exact: true }).fill("teste-browser-123");
  await page.getByRole("button", { name: "Entrar no painel" }).click();
  await page.getByRole("tab", { name: "Cadastro manual" }).click();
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
  const unit = "DIST PE";
  const sector = "Comercial";
  await page.getByLabel("Unidade", { exact: true }).fill(unit);
  await page.getByLabel("Setor", { exact: true }).selectOption(sector);
  await page
    .getByLabel("Tipo de desligamento", { exact: true })
    .selectOption("Pedido de demissão");
  const prior = await (
    await page.request.get(
      `/api/dashboard?${new URLSearchParams({ unit, sector, fresh: "1" })}`,
    )
  ).json();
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
  const organizationData = await page.evaluate(
    async ({ unit, sector }) => {
      const response = await fetch(
        `/api/dashboard?${new URLSearchParams({ unit, sector, fresh: "1" })}`,
      );
      return response.json();
    },
    { unit, sector },
  );
  expect(organizationData.sent).toBe(prior.sent + 1);
  expect(organizationData.organization.units[0].label).toBe(unit);
  expect(organizationData.organization.sectors[0].label).toBe(sector);
  await expect(page.getByText("Participação", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("heading", {
      name: "Temas principais dos relatos",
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
  const settingsBeforePreview = await (
    await page.request.get("/api/settings")
  ).json();
  await page
    .getByLabel(/Pergunta 1 —/)
    .fill("Qual motivo você gostaria de destacar nesta prévia?");
  await page.getByText("Outras mensagens do WhatsApp", { exact: true }).click();
  await page
    .getByRole("textbox", { name: "Mensagem de encerramento", exact: true })
    .fill("Obrigada por contribuir, [Nome]! Sua opinião faz diferença.");
  await page
    .getByRole("textbox", {
      name: "Opções da pergunta 3",
      exact: true,
    })
    .fill("Oferecer treinamento\nMelhorar a comunicação");
  await page
    .getByRole("textbox", { name: "Opções da pergunta 1", exact: true })
    .fill("Transporte\nEquipamentos\nOutro motivo");
  await page
    .getByRole("textbox", { name: "Opções da pergunta 2", exact: true })
    .fill("Transporte\nTreinamento\nOutro motivo");
  // The live refresh must update connection status without erasing the draft.
  await page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/settings") &&
      response.request().method() === "GET",
    { timeout: 20000 },
  );
  await expect(
    page.getByRole("textbox", {
      name: "Mensagem de encerramento",
      exact: true,
    }),
  ).toHaveValue("Obrigada por contribuir, [Nome]! Sua opinião faz diferença.");
  await page
    .getByRole("button", { name: "Visualizar mensagens completas" })
    .click();
  const preview = page.getByRole("region", {
    name: "Prévia das mensagens do WhatsApp",
  });
  await expect(preview).toContainText(
    "Qual motivo você gostaria de destacar nesta prévia?",
  );
  await expect(preview).not.toContainText("1 — Salário");
  await preview.getByText("Opções no menu", { exact: true }).first().click();
  await expect(preview).toContainText("Transporte");
  await expect(preview).toContainText("Treinamento");
  await expect(preview).toContainText(
    "Obrigada por contribuir, Pessoa de exemplo!",
  );
  const settingsAfterPreview = await (
    await page.request.get("/api/settings")
  ).json();
  expect(settingsAfterPreview.questionPrompts).toEqual(
    settingsBeforePreview.questionPrompts,
  );
  expect(settingsAfterPreview.surveyContent).toEqual(
    settingsBeforePreview.surveyContent,
  );
  await page
    .getByRole("button", { name: "Salvar apresentação e perguntas" })
    .click();
  await expect(
    page.getByText(
      "Apresentação e perguntas salvas para as próximas pesquisas.",
    ),
  ).toBeVisible();
  await page.reload();
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Abrir menu" }).click();
  await page
    .getByRole("button", { name: "Configurações", exact: true })
    .click();
  await page.getByText("Outras mensagens do WhatsApp", { exact: true }).click();
  await expect(
    page.getByRole("textbox", {
      name: "Mensagem de encerramento",
      exact: true,
    }),
  ).toHaveValue("Obrigada por contribuir, [Nome]! Sua opinião faz diferença.");
  await expect(
    page.getByRole("textbox", {
      name: "Opções da pergunta 3",
      exact: true,
    }),
  ).toHaveValue("Oferecer treinamento\nMelhorar a comunicação");
  await expect(
    page.getByRole("textbox", { name: "Opções da pergunta 1", exact: true }),
  ).toHaveValue("Transporte\nEquipamentos\nOutro motivo");
  await page.screenshot({
    path: `test-results/${info.project.name}-settings.png`,
    fullPage: true,
  });
  const restoredSettings = await page.request.put("/api/settings", {
    headers: { origin: "http://127.0.0.1:3101" },
    data: {
      opening: settingsBeforePreview.opening,
      questionPrompts: settingsBeforePreview.questionPrompts,
      surveyContent: settingsBeforePreview.surveyContent,
    },
  });
  expect(restoredSettings.ok()).toBe(true);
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
