import { test, expect } from "@playwright/test";

for (const connected of [false, true]) {
  test(`convite manual: confirmação e conexão (${connected})`, async ({
    page,
  }) => {
    let posts: any[] = [];
    await page.route("**/api/session", (r) =>
      r.fulfill({ json: { demo: false, local: true } }),
    );
    await page.route("**/api/whatsapp/status", (r) =>
      r.fulfill({
        json: { connected, status: connected ? "conectado" : "desconectado" },
      }),
    );
    await page.route("**/api/surveys", async (r) => {
      if (r.request().method() === "POST") {
        posts.push(r.request().postDataJSON());
        await r.fulfill({ json: { sendStatus: "enviada" } });
      } else await r.fulfill({ json: [] });
    });
    await page.goto("/");
    await page.getByRole("tab", { name: "Cadastro manual" }).click();
    const send = page.getByRole("button", {
      name: "Enviar convite",
      exact: true,
    });
    if (!connected) {
      await send.click();
      await expect(page.getByRole("alert")).toContainText(
        "O envio não foi possível. Conecte-se ao WhatsApp e tente novamente.",
      );
      expect(posts).toHaveLength(0);
      return;
    }
    await page.getByLabel("Nome da pessoa").fill("Pessoa fictícia");
    await page
      .getByRole("textbox", { name: "WhatsApp com DDD", exact: true })
      .fill("81999998888");
    await page.getByLabel("Unidade", { exact: true }).fill("DIST PE");
    await page.getByLabel("Setor", { exact: true }).selectOption("TI");
    await page
      .getByLabel("Tipo de desligamento", { exact: true })
      .selectOption("Pedido de demissão");
    const confirm = page.getByRole("checkbox", {
      name: /Confirmo que essa pessoa/,
    });
    await expect(confirm).toHaveCount(0);
    await page
      .getByLabel("Tipo de desligamento", { exact: true })
      .selectOption("Desligamento pela empresa");
    await send.click();
    expect(posts).toHaveLength(0);
    await expect(confirm).not.toBeChecked();
    await confirm.check();
    await page.getByLabel("Nome da pessoa").fill("Outra pessoa fictícia");
    await expect(confirm).not.toBeChecked();
    await confirm.check();
    await send.click();
    await expect(page.getByRole("status")).toContainText("Mensagem enviada");
    expect(posts).toHaveLength(1);
    expect(posts[0].communicated).toBe(true);
    expect(posts[0].context.separationType).toBe("Desligamento pela empresa");
  });
}
