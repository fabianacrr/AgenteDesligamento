import { test, expect } from "@playwright/test";

test("configurações editam e mostram prévia de cada roteiro separadamente", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("E-mail ou usuário", { exact: true }).fill("rh");
  await page.getByLabel("Senha", { exact: true }).fill("teste-browser-123");
  await page.getByRole("button", { name: "Entrar no painel" }).click();
  await expect(
    page.getByRole("heading", { name: "Pesquisas de saída", exact: true }),
  ).toBeVisible();
  const initial = await (await page.request.get("/api/settings")).json();
  let sends = 0;
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      /\/api\/surveys(?:\/|$)/.test(new URL(request.url()).pathname)
    )
      sends++;
  });
  async function settingsPage() {
    const button = page
      .locator("aside")
      .getByRole("button", { name: "Configurações", exact: true });
    if (!(await button.isVisible()))
      await page.getByRole("button", { name: "Abrir menu" }).click();
    await button.click();
    await expect(page.getByLabel("Roteiro da pesquisa")).toBeVisible();
  }
  try {
    await settingsPage();
    await expect(
      page.getByRole("textbox", { name: "Mensagem inicial", exact: true }),
    ).toHaveValue(initial.opening);
    await page
      .getByLabel("Roteiro da pesquisa")
      .selectOption("Desligamento pela empresa");
    await expect(
      page.getByRole("textbox", { name: "Mensagem inicial", exact: true }),
    ).toHaveValue(initial.companyOpening);
    const opening =
      "Olá, [Nome]! Queremos conhecer sua experiência de trabalho. Sua participação é opcional.";
    const prompts = [
      "Qual aspecto do trabalho precisava melhorar neste período?",
      "Que outro aspecto da experiência você gostaria de destacar?",
      "Que melhoria você sugere para a experiência na empresa?",
    ];
    await page
      .getByRole("textbox", { name: "Mensagem inicial", exact: true })
      .fill(opening);
    const options = [
      ["Transporte", "Equipamentos", "Outro motivo"],
      ["Treinamento", "Processos", "Outro motivo"],
    ];
    for (let i = 0; i < 2; i++)
      await page
        .getByRole("textbox", {
          name: `Opções da pergunta ${i + 1}`,
          exact: true,
        })
        .fill(options[i].join("\n"));
    for (let i = 0; i < 3; i++)
      await page
        .getByLabel(new RegExp(`^Pergunta ${i + 1} —`))
        .fill(prompts[i]);
    await page
      .getByLabel("Roteiro da pesquisa")
      .selectOption("Pedido de demissão");
    await expect(
      page.getByRole("textbox", { name: "Mensagem inicial", exact: true }),
    ).toHaveValue(initial.opening);
    await expect(page.getByLabel(/^Pergunta 1 —/)).toHaveValue(
      initial.questionPrompts[0],
    );
    await page
      .getByLabel("Roteiro da pesquisa")
      .selectOption("Desligamento pela empresa");
    await expect(page.getByLabel(/^Pergunta 1 —/)).toHaveValue(prompts[0]);
    await page
      .getByRole("button", { name: "Visualizar mensagens completas" })
      .click();
    const preview = page.getByRole("region", {
      name: "Prévia das mensagens do WhatsApp",
    });
    await expect(preview).toContainText(prompts[0]);
    await expect(preview).toContainText(prompts[1]);
    await expect(preview).toContainText(prompts[2]);
    for (const option of options.flat())
      await expect(preview).toContainText(option);
    expect(
      (await (await page.request.get("/api/settings")).json()).companyOpening,
    ).toBe(initial.companyOpening);
    await page
      .getByRole("button", { name: "Salvar apresentação e perguntas" })
      .click();
    await expect(page.getByRole("status")).toContainText(
      "Apresentação e perguntas salvas",
    );
    const saved = await (await page.request.get("/api/settings")).json();
    expect(saved.companyOpening).toBe(opening);
    expect(saved.companyQuestionPrompts).toEqual(prompts);
    expect(saved.opening).toBe(initial.opening);
    expect(saved.questionPrompts).toEqual(initial.questionPrompts);
    expect(saved.surveyContent.reasonOptions).toEqual(options);
    await page.reload();
    await settingsPage();
    await page
      .getByLabel("Roteiro da pesquisa")
      .selectOption("Desligamento pela empresa");
    await expect(
      page.getByRole("textbox", { name: "Mensagem inicial", exact: true }),
    ).toHaveValue(opening);
    await expect(page.getByLabel(/^Pergunta 2 —/)).toHaveValue(prompts[1]);
    await expect(
      page.getByRole("textbox", { name: "Opções da pergunta 1", exact: true }),
    ).toHaveValue(options[0].join("\n"));
    await expect(
      page.getByRole("textbox", { name: "Opções da pergunta 2", exact: true }),
    ).toHaveValue(options[1].join("\n"));
    expect(sends).toBe(0);
  } finally {
    await page.request.put("/api/settings", {
      headers: { origin: "http://127.0.0.1:3101" },
      data: initial,
    });
  }
});

test("campos novos aparecem com dados antigos em memória e atualizam sem perder o rascunho", async ({
  page,
}) => {
  await page.clock.install();
  let reads = 0;
  const updatedOpening =
    "Olá, [Nome]! Esta é a apresentação configurada para ouvir sua experiência de trabalho.";
  const updatedPrompts = [
    "Qual aspecto você considera importante melhorar na empresa?",
    "Que outro aspecto você gostaria de destacar neste período?",
    "Qual melhoria você sugere para nossa experiência de trabalho?",
  ];
  await page.route("**/api/settings", async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    reads++;
    if (reads === 1) {
      delete data.companyOpening;
      delete data.companyQuestionPrompts;
    } else {
      data.companyOpening = updatedOpening;
      data.companyQuestionPrompts = updatedPrompts;
    }
    await route.fulfill({ json: data });
  });
  await page.goto("/");
  await page.getByLabel("E-mail ou usuário", { exact: true }).fill("rh");
  await page.getByLabel("Senha", { exact: true }).fill("teste-browser-123");
  await page.getByRole("button", { name: "Entrar no painel" }).click();
  await expect(
    page.getByRole("heading", { name: "Pesquisas de saída", exact: true }),
  ).toBeVisible();
  const nav = page
    .locator("aside")
    .getByRole("button", { name: "Configurações", exact: true });
  if (!(await nav.isVisible()))
    await page.getByRole("button", { name: "Abrir menu" }).click();
  await nav.click();
  const opening = page.getByRole("textbox", {
    name: "Mensagem inicial",
    exact: true,
  });
  const draft =
    "Olá, [Nome]! Este é o rascunho de pedido de demissão que não pode ser apagado.";
  await opening.fill(draft);
  await page
    .getByLabel("Roteiro da pesquisa")
    .selectOption("Desligamento pela empresa");
  await expect(opening).not.toHaveValue("");
  await expect(
    page.getByRole("textbox", { name: /^Pergunta 1 —/ }),
  ).toHaveValue(/Pensando no seu período/);
  await expect(
    page.getByRole("textbox", { name: /^Opções da pergunta 1$/ }),
  ).toBeVisible();
  await page.clock.fastForward(15001);
  await expect.poll(() => reads).toBeGreaterThan(1);
  await expect(opening).toHaveValue(updatedOpening);
  await expect(
    page.getByRole("textbox", { name: /^Pergunta 1 —/ }),
  ).toHaveValue(updatedPrompts[0]);
  await page
    .getByLabel("Roteiro da pesquisa")
    .selectOption("Pedido de demissão");
  await expect(opening).toHaveValue(draft);
});
