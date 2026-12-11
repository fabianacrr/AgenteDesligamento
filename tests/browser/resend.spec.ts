import { test, expect } from "@playwright/test";

test("tentativa manual recusada mostra falha e permite repetir até obter confirmação", async ({
  page,
}, info) => {
  await page.goto("/");
  await page.getByLabel("E-mail ou usuário", { exact: true }).fill("rh");
  await page.getByLabel("Senha", { exact: true }).fill("teste-browser-123");
  await page.getByRole("button", { name: "Entrar no painel" }).click();
  await page.getByRole("tab", { name: "Cadastro manual" }).click();
  await expect(
    page.getByRole("button", { name: "Enviar convite", exact: true }),
  ).toBeVisible();
  const created = await page.request.post("/api/surveys", {
    headers: { origin: "http://127.0.0.1:3101" },
    data: {
      name: `Tentativa manual ${info.project.name}`,
      phone: info.project.name === "desktop" ? "81999887766" : "81999887765",
      key: crypto.randomUUID(),
      context: {
        unit: "DIST PE",
        sector: "Comercial",
        separationType: "Pedido de demissão",
      },
    },
  });
  expect(created.ok(), await created.text()).toBeTruthy();
  const survey = await created.json();
  await page.reload();
  const detail = await (
    await page.request.get(`/api/surveys/${survey.id}`)
  ).json();
  const event = detail.messages.find(
    (message: any) => message.direction === "out",
  );
  event.status = "failed";
  event.failureReason = "Recusa de teste (479).";
  await page.route(`**/api/surveys/${survey.id}`, (route) =>
    route.fulfill({ json: detail }),
  );
  let attempts = 0;
  await page.route(`**/api/messages/${event.id}/resolve`, (route) => {
    attempts++;
    if (attempts > 1) {
      event.status = "sent";
      delete event.failureReason;
    }
    return route.fulfill({
      json: {
        ok: event.status === "sent",
        id: event.id,
        status: event.status,
        failureReason: event.failureReason,
      },
    });
  });
  await page
    .getByRole("row")
    .filter({ hasText: survey.name })
    .first()
    .getByRole("button", { name: "Ver respostas" })
    .click();
  const button = page
    .getByRole("button", { name: "Conferi: enviar agora" })
    .first();
  page.once("dialog", (dialog) => dialog.accept());
  await button.click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Recusa de teste" }).first(),
  ).toBeVisible();
  await expect(page.getByRole("status")).toHaveCount(0);
  await expect(button).toBeEnabled();
  page.once("dialog", (dialog) => dialog.accept());
  await button.click();
  await expect(page.getByRole("status")).toContainText(
    "Mensagem reenviada com confirmação",
  );
  expect(attempts).toBe(2);
});

test("reenviar ao mesmo número pede confirmação e mantém as pesquisas anteriores", async ({
  page,
}, info) => {
  await page.goto("/");
  await page.getByLabel("E-mail ou usuário", { exact: true }).fill("rh");
  await page.getByLabel("Senha", { exact: true }).fill("teste-browser-123");
  await page.getByRole("button", { name: "Entrar no painel" }).click();
  await page.getByRole("tab", { name: "Cadastro manual" }).click();
  const name = "Reenvio " + info.project.name + " " + Date.now();
  await page.getByLabel("Nome da pessoa").fill(name);
  await page.getByLabel("Unidade", { exact: true }).fill("DIST PE");
  await page.getByLabel("Setor", { exact: true }).selectOption("Comercial");
  await page
    .getByLabel("Tipo de desligamento", { exact: true })
    .selectOption("Desligamento pela empresa");
  await page
    .getByRole("textbox", { name: "WhatsApp com DDD", exact: true })
    .fill(info.project.name === "desktop" ? "87999996666" : "88999995555");
  await page
    .getByLabel(
      "Confirmo que essa pessoa já foi comunicada sobre o desligamento pela empresa.",
    )
    .check();
  await page
    .getByRole("button", { name: "Enviar convite", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Mensagem enviada");
  const rows = page.getByRole("row").filter({ hasText: name });
  page.once("dialog", (d) => d.dismiss());
  await rows
    .getByRole("button", { name: "Enviar novamente", exact: true })
    .click();
  await expect(rows).toHaveCount(1);
  const initial = await (await page.request.get("/api/surveys")).json();
  const original = initial.find((s: any) => s.name === name);
  expect(original.separationType).toBe("Desligamento pela empresa");
  const reminder = rows.getByRole("button", {
    name: "Enviar lembrete",
    exact: true,
  });
  const restartBox = (await rows
    .getByRole("button", { name: "Enviar novamente", exact: true })
    .boundingBox())!;
  const reminderBox = (await reminder.boundingBox())!;
  expect(reminderBox.y).toBeGreaterThanOrEqual(
    restartBox.y + restartBox.height,
  );
  await reminder.click();
  await expect(page.getByRole("status")).toContainText("Lembrete enviado");
  const reminded = await (
    await page.request.get(`/api/surveys/${original.id}`)
  ).json();
  expect(reminded.id).toBe(original.id);
  expect(reminded.answers).toEqual([]);
  expect(reminded.question).toBe(0);
  expect(reminded.sentAt).toBe(original.sentAt);
  expect(
    reminded.messages.filter((m: any) => m.kind === "reminder"),
  ).toHaveLength(1);
  expect(reminded.messages.at(-1).status).toBe("sent");
  const complete = async () => {
    await rows.first().getByRole("button", { name: "Ver respostas" }).click();
    const dialog = page.getByRole("dialog");
    for (const label of ["Salário", "Nenhum outro motivo", "Pular"])
      await dialog
        .locator(".demo-choice-buttons")
        .getByRole("button", { name: label, exact: true })
        .click();
    await expect(dialog.getByText("concluída", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Fechar detalhes" }).click();
  };
  await complete();
  await expect(
    rows.getByRole("button", { name: "Enviar lembrete", exact: true }),
  ).toHaveCount(0);
  const before = await page.evaluate(
    async () => await (await fetch("/api/surveys")).json(),
  );
  const source = before.find((s: any) => s.name === name);
  page.once("dialog", (d) => d.accept());
  await rows
    .getByRole("button", { name: "Enviar novamente", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText(
    "Nova pesquisa enviada ao mesmo número",
  );
  await expect(rows).toHaveCount(2);
  const after = await page.evaluate(
    async () => await (await fetch("/api/surveys")).json(),
  );
  const matching = after.filter((s: any) => s.name === name);
  expect(matching[0].phone).toBe(source.phone);
  expect(matching[0].separationType).toBe("Desligamento pela empresa");
  expect(matching[0].id).not.toBe(source.id);
  expect(matching[1].status).toBe("concluída");
  await complete();
});

test("reenvio mostra recusa sem falso sucesso, renova chave após falha e mantém chave se incerto", async ({
  page,
}, info) => {
  await page.goto("/");
  await page.getByLabel("E-mail ou usuário", { exact: true }).fill("rh");
  await page.getByLabel("Senha", { exact: true }).fill("teste-browser-123");
  await page.getByRole("button", { name: "Entrar no painel" }).click();
  await page.getByRole("tab", { name: "Cadastro manual" }).click();
  const name = "Falha simulada " + info.project.name;
  await page.getByLabel("Nome da pessoa").fill(name);
  await page.getByLabel("Unidade", { exact: true }).fill("DIST PE");
  await page.getByLabel("Setor", { exact: true }).selectOption("Comercial");
  await page
    .getByLabel("Tipo de desligamento", { exact: true })
    .selectOption("Pedido de demissão");
  await page
    .getByRole("textbox", { name: "WhatsApp com DDD", exact: true })
    .fill(info.project.name === "desktop" ? "82999996665" : "83999995554");
  await page
    .getByRole("button", { name: "Enviar convite", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Mensagem enviada");
  const keys: string[] = [];
  let state = "falha";
  await page.route("**/api/surveys/*/restart", (route) => {
    keys.push(route.request().postDataJSON().key);
    return route.fulfill({
      json: {
        sendStatus: state,
        sendError:
          state === "falha"
            ? "O WhatsApp recusou a mensagem (código 479)."
            : "O WhatsApp não confirmou o envio. Confira a conversa antes de reenviar.",
      },
    });
  });
  const button = page
    .getByRole("row")
    .filter({ hasText: name })
    .getByRole("button", { name: "Enviar novamente", exact: true });
  const click = async () => {
    page.once("dialog", (dialog) => dialog.accept());
    await button.click();
    await expect(button).toBeEnabled();
  };
  await click();
  await expect(page.getByRole("alert")).toContainText("código 479");
  await click();
  await expect.poll(() => keys.length).toBe(2);
  expect(keys[0]).not.toBe(keys[1]);
  state = "incerto";
  await click();
  await expect(page.getByRole("alert")).toContainText("não confirmou");
  await click();
  await expect.poll(() => keys.length).toBe(4);
  expect(keys[2]).toBe(keys[3]);
  await expect(page.getByRole("status")).toHaveCount(0);
});
