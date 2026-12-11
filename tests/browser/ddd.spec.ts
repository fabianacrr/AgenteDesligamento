import { test, expect } from "@playwright/test";

test("seleção de DDD preserva o telefone e aceita colar números completos", async ({
  page,
}) => {
  await page.route("**/api/session", (r) =>
    r.fulfill({ json: { local: true } }),
  );
  await page.route("**/api/surveys", (r) => r.fulfill({ json: [] }));
  await page.route("**/api/whatsapp/status", (r) =>
    r.fulfill({ json: { connected: false } }),
  );
  await page.goto("/");
  await page.getByRole("tab", { name: "Cadastro manual" }).click();
  const phone = page.getByRole("textbox", {
    name: "WhatsApp com DDD",
    exact: true,
  });
  const ddd = page.getByRole("combobox", { name: "DDD", exact: true });
  await ddd.selectOption("11");
  await expect(phone).toHaveValue("11");
  await phone.fill("(11) 99999-8888");
  await ddd.selectOption("81");
  await expect(phone).toHaveValue("81999998888");
  await phone.fill("+55 (21) 99999-8888");
  await expect(ddd).toHaveValue("21");
  await ddd.selectOption("91");
  await expect(phone).toHaveValue("91999998888");
  await phone.fill("(55) 99999-8888");
  await expect(ddd).toHaveValue("55");
  await ddd.selectOption("31");
  await expect(phone).toHaveValue("31999998888");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
