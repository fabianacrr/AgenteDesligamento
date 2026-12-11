import { test, expect } from "@playwright/test";
import express from "express";
import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { Users } from "../../server/users";
import { createApp } from "../../server/app";
import { SurveyService } from "../../server/survey";
import { Database } from "../../server/storage";
import { emptyState, type State } from "../../server/domain";
import { AI } from "../../server/ai";
import { AuditTrail } from "../../server/audit";

test("recuperação mantém acesso e permite promover contas; tela organiza cadastro, perfis e histórico", async ({
  page,
}) => {
  const dir = await mkdtemp(path.join(tmpdir(), "rh-admin-browser-"));
  const users = await Users.open(path.join(dir, "users.json"));
  let state = emptyState();
  const service = new SurveyService(
    new Database({
      read: async () => structuredClone(state),
      write: async (next: State) => {
        state = structuredClone(next);
      },
    }),
    { ready: () => true, send: async () => crypto.randomUUID() },
    new AI(false),
  );
  const app = createApp(
    service,
    { status: "conectado", qr: null, connect: async () => {} },
    {
      demo: true,
      local: true,
      secret: "s".repeat(40),
      user: "rh",
      password: "admin-browser-123",
      origin: "http://127.0.0.1:3101",
      production: false,
    },
    undefined,
    undefined,
    undefined,
    new AuditTrail(path.join(dir, "audit.jsonl")),
    users,
  );
  app.use(express.static(path.resolve("dist/client")));
  app.get("*", (_req, res) =>
    res.sendFile(path.resolve("dist/client/index.html")),
  );
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const email = "analista.teste@magnumtires.com.br";
  async function navigate(name: string) {
    const button = page
      .locator("aside")
      .getByRole("button", { name, exact: true });
    if (!(await button.isVisible()))
      await page.getByRole("button", { name: "Abrir menu" }).click();
    await button.click();
  }
  try {
    page.on("dialog", (dialog) => void dialog.accept());
    await page.goto(base);
    await page.getByLabel("E-mail ou usuário", { exact: true }).fill("rh");
    await page.getByLabel("Senha", { exact: true }).fill("admin-browser-123");
    await page.getByRole("button", { name: "Entrar no painel" }).click();
    await expect(
      page.getByRole("heading", { name: "Pesquisas de saída", exact: true }),
    ).toBeVisible();
    await navigate("Minha conta");
    await expect(
      page.getByRole("heading", { name: "Acesso de recuperação" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Salvar nova senha" }),
    ).toHaveCount(0);
    await navigate("Usuários");
    await page.getByLabel("Nome", { exact: true }).fill("Analista teste");
    await page.getByLabel("E-mail", { exact: true }).fill("externo@gmail.com");
    await page
      .getByLabel("Senha inicial", { exact: true })
      .fill("analista-browser-123");
    await page.getByRole("button", { name: "Criar usuário" }).click();
    await expect(page.getByRole("alert")).toContainText("@magnumtires.com.br");
    await page.getByLabel("E-mail", { exact: true }).fill(email);
    await page.getByRole("button", { name: "Criar usuário" }).click();
    await expect(page.getByRole("status")).toContainText("Usuário criado");
    const row = page.locator(".accounts-list li").filter({ hasText: email });
    await row.getByRole("button", { name: "Desativar acesso" }).click();
    await expect(row).toContainText("Desativado");
    await row.getByRole("button", { name: "Reativar acesso" }).click();
    await expect(row).toContainText("Analista");
    await expect(
      page.getByRole("heading", { name: "Transferir administração" }),
    ).toHaveCount(0);
    await expect(row.locator(".accounts-access button")).toHaveText([
      "Desativar acesso",
      "Redefinir senha",
      "Tornar administrador",
    ]);
    await row
      .getByRole("button", { name: "Tornar administrador", exact: true })
      .click();
    await expect(row.locator(".accounts-role")).toHaveText("Administrador");
    await expect(
      page.getByRole("heading", { name: "Usuários", exact: true }),
    ).toBeVisible();
    await row.getByRole("button", { name: "Desativar acesso" }).click();
    await expect(row).toContainText("Desativado");
    await row.getByRole("button", { name: "Reativar acesso" }).click();
    await row
      .getByRole("button", { name: "Tornar analista", exact: true })
      .click();
    await expect(row.locator(".accounts-role")).toHaveText("Analista");
    await page
      .getByRole("textbox", { name: "Buscar pessoa cadastrada" })
      .fill("inexistente");
    await expect(page.getByText("Nenhuma pessoa encontrada.")).toBeVisible();
    await page
      .getByRole("textbox", { name: "Buscar pessoa cadastrada" })
      .fill("");
    await row
      .getByRole("button", { name: "Tornar administrador", exact: true })
      .click();
    await expect(row.locator(".accounts-role")).toHaveText("Administrador");
    await page.locator(".accounts-page").screenshot({
      path: `test-results/users-layout-${page.viewportSize()?.width}.png`,
    });
    await page
      .locator("header")
      .getByRole("button", { name: "Sair", exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: "Entrar no painel" }),
    ).toBeVisible();
    await page.getByLabel("E-mail ou usuário", { exact: true }).fill(email);
    await page
      .getByLabel("Senha", { exact: true })
      .fill("analista-browser-123");
    await page.getByRole("button", { name: "Entrar no painel" }).click();
    await expect(
      page.getByRole("heading", { name: "Pesquisas de saída", exact: true }),
    ).toBeVisible();
    await page.getByRole("tab", { name: "Cadastro manual" }).click();
    await page.getByLabel("Nome da pessoa").fill("Pessoa fictícia do teste");
    await page
      .getByRole("textbox", { name: "WhatsApp com DDD", exact: true })
      .fill("81999998888");
    await page.getByLabel("Unidade", { exact: true }).fill("DIST PE");
    await page.getByLabel("Setor", { exact: true }).selectOption("TI");
    await page
      .getByLabel("Tipo de desligamento", { exact: true })
      .selectOption("Pedido de demissão");
    await page
      .getByRole("button", { name: "Enviar convite", exact: true })
      .last()
      .click();
    await expect(
      page.getByRole("row").filter({ hasText: "Pessoa fictícia do teste" }),
    ).toContainText(`Enviado por: ${email}`);
    await navigate("Usuários");
    const recovery = page
      .locator(".accounts-list li")
      .filter({ hasText: "Usuário: rh" });
    await expect(recovery).toContainText("Acesso de recuperação");
    await expect(recovery.getByRole("button")).toHaveCount(0);
    await expect(
      page.locator(".accounts-list li").filter({ hasText: email }),
    ).toContainText("Administrador");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
  } finally {
    await page.goto("about:blank");
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    await rm(dir, { recursive: true, force: true });
  }
});
