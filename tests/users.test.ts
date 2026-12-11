import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Users } from "../server/users.js";
import { createApp } from "../server/app.js";
import { emptyState, type State } from "../server/domain.js";
import { Database } from "../server/storage.js";
import { SurveyService } from "../server/survey.js";
import { AI } from "../server/ai.js";
import { AuditTrail } from "../server/audit.js";

test("contas pessoais persistem sem senha em texto e não armazenam a credencial de recuperação", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "rh-users-"));
  try {
    const file = path.join(dir, "users.json");
    const users = await Users.open(file);
    users.configureRecovery("rh", "master-password-test", 1);
    const results = await Promise.allSettled([
      users.create({
        email: "Ana@magnumtires.com.br",
        name: "Ana RH",
        password: "ana-password-test",
      }),
      users.create({
        email: "ana@magnumtires.com.br",
        name: "Ana duplicada",
        password: "other-password-test",
      }),
    ]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    await assert.rejects(
      users.create({
        email: "email-invalido",
        name: "Teste",
        password: "senha-teste-valida",
      }),
      /magnumtires/,
    );
    assert.equal(
      users.list().find((u) => u.email === "ana@magnumtires.com.br")?.username,
      "ana@magnumtires.com.br",
    );
    const restored = await Users.open(file);
    restored.configureRecovery("rh", "changed-env-password", 2);
    assert.equal(
      await restored.verify("rh", "master-password-test"),
      undefined,
    );
    assert.ok(await restored.verify("rh", "changed-env-password"));
    assert.equal(
      await restored.verify("novo-master", "changed-env-password"),
      undefined,
    );
    const ana = await restored.verify(
      " ANA@MAGNUMTIRES.COM.BR ",
      "ana-password-test",
    );
    assert.equal(ana?.role, "user");
    assert.equal(restored.list().length, 2);
    assert.equal(JSON.stringify(restored.list()).includes('"hash"'), false);
    const contents = await readFile(file, "utf8");
    assert.equal(contents.includes("master-password-test"), false);
    assert.equal(contents.includes("ana-password-test"), false);
    assert.equal((await stat(file)).mode & 0o777, 0o600);
    await assert.rejects(
      restored.create({
        email: "short@magnumtires.com.br",
        name: "Teste",
        password: "123",
      }),
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("master cria contas, usuário comum não gerencia contas e troca somente a própria senha", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "rh-accounts-api-"));
  const users = await Users.open(path.join(dir, "users.json"));
  const audit = new AuditTrail(path.join(dir, "audit.jsonl"));
  let state = emptyState();
  const service = new SurveyService(
    new Database({
      read: async () => structuredClone(state),
      write: async (next: State) => {
        state = structuredClone(next);
      },
    }),
    { ready: () => true, send: async () => "fake" },
    new AI(false),
  );
  const app = createApp(
    service,
    { status: "conectado", qr: null, connect: async () => {} },
    {
      demo: true,
      secret: "s".repeat(40),
      user: "rh",
      password: "master-password-test",
      origin: "http://rh.test",
      production: false,
    },
    undefined,
    undefined,
    undefined,
    audit,
    users,
  );
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api`;
  const request = (url: string, cookie = "", body?: unknown) =>
    fetch(base + url, {
      method: body ? "POST" : "GET",
      headers: {
        origin: "http://rh.test",
        cookie,
        "content-type": "application/json",
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  const cookieOf = (response: Response) =>
    response.headers.get("set-cookie")!.split(";")[0];
  try {
    assert.equal((await request("/users")).status, 401);
    const master = cookieOf(
      await request("/login", "", {
        user: "rh",
        password: "master-password-test",
      }),
    );
    const created = await request("/users", master, {
      email: "ana@magnumtires.com.br",
      name: "Ana RH",
      password: "ana-password-test",
      role: "master",
    });
    assert.equal(created.status, 201);
    const account = await created.json();
    assert.equal(account.role, "user");
    assert.equal(account.hash, undefined);
    const ana = cookieOf(
      await request("/login", "", {
        user: "ana@magnumtires.com.br",
        password: "ana-password-test",
      }),
    );
    const otherSession = cookieOf(
      await request("/login", "", {
        user: "ana@magnumtires.com.br",
        password: "ana-password-test",
      }),
    );
    assert.equal((await request("/users", ana)).status, 403);
    assert.equal(
      (
        await request("/users", ana, {
          email: "invasor@magnumtires.com.br",
          name: "Não autorizado",
          password: "invasor-test-123",
        })
      ).status,
      403,
    );
    const me = await (await request("/session", ana)).json();
    assert.equal(me.user.email, "ana@magnumtires.com.br");
    assert.equal(
      (
        await request("/account/password", ana, {
          currentPassword: "wrong",
          newPassword: "new-ana-password",
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await request("/account/password", ana, {
          currentPassword: "ana-password-test",
          newPassword: "short",
        })
      ).status,
      400,
    );
    const changed = await request("/account/password", ana, {
      currentPassword: "ana-password-test",
      newPassword: "new-ana-password",
      id: users.list()[0].id,
    });
    assert.equal(changed.status, 200);
    assert.equal((await request("/session", otherSession)).status, 401);
    assert.equal((await request("/session", cookieOf(changed))).status, 200);
    assert.equal((await request("/session", master)).status, 200);
    assert.equal(
      (
        await request("/login", "", {
          user: "ana@magnumtires.com.br",
          password: "ana-password-test",
        })
      ).status,
      401,
    );
    assert.equal(
      (
        await request("/login", "", {
          user: "ana@magnumtires.com.br",
          password: "new-ana-password",
        })
      ).status,
      200,
    );
    const restored = await Users.open(path.join(dir, "users.json"));
    assert.ok(
      await restored.verify("ana@magnumtires.com.br", "new-ana-password"),
    );
    const events = await audit.list({});
    assert.ok(
      events.some(
        (e) =>
          e.account === "ana@magnumtires.com.br" &&
          e.action === "passwordChanged",
      ),
    );
    assert.ok(
      events.some((e) => e.account === "rh" && e.action === "userCreated"),
    );
    assert.equal(JSON.stringify(events).includes("password-test"), false);
    const tampered = master.slice(0, -1) + (master.endsWith("a") ? "b" : "a");
    assert.equal((await request("/session", tampered)).status, 401);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    await rm(dir, { recursive: true, force: true });
  }
});
