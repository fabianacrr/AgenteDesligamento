import { test, expect } from "@playwright/test";
test("dashboard mostra somente dados do projeto e não oferece base fictícia", async ({
  page,
}, info) => {
  await page.goto("/");
  await page.getByLabel("E-mail ou usuário", { exact: true }).fill("rh");
  await page.getByLabel("Senha", { exact: true }).fill("teste-browser-123");
  await page.getByRole("button", { name: "Entrar no painel" }).click();
  await expect(
    page.getByRole("heading", { name: "Pesquisas de saída", exact: true }),
  ).toBeVisible();
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Abrir menu" }).click();
  await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  await page.getByRole("button", { name: "Mais filtros" }).click();
  await expect(page.getByLabel("Fonte dos dados")).toHaveCount(0);
  await expect(page.getByText("EXEMPLO DA IMAGEM")).toHaveCount(0);
  const snapshot = await page.evaluate(async () =>
    (await (await fetch("/api/dashboard?fresh=1")).json()) as {
      source: string;
      sent: number;
      records: unknown[];
    },
  );
  expect(snapshot.source).toBe("project");
  expect(snapshot.records.length).toBeLessThanOrEqual(snapshot.sent);
  await page.getByRole("button", { name: "Mais filtros" }).click();
  await expect(
    page.getByRole("heading", { name: "O que as pessoas sugerem?" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
