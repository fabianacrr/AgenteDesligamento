import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Users, recoveryAdminId } from "../server/users.js";
import { createApp } from "../server/app.js";
import { AuditTrail } from "../server/audit.js";
import { SurveyService } from "../server/survey.js";
import { Database } from "../server/storage.js";
import { AI } from "../server/ai.js";
import { emptyState, type State } from "../server/domain.js";

test("recuperação é protegida e administradores pessoais podem ser promovidos, desativados e rebaixados", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "rh-admin-"));
  try {
    const file = path.join(dir, "users.json");
    const users = await Users.open(file);
    users.configureRecovery("rh", "env-recovery-password", 1);
    assert.equal(users.list().length, 1);
    assert.equal(users.list()[0].id, recoveryAdminId);
    for (const email of [
      "ana@gmail.com",
      "ana@sub.magnumtires.com.br",
      "ana@magnumtires.com.br.evil.test",
    ])
      await assert.rejects(
        users.create({ email, name: "Ana", password: "ana-password-test" }),
        /magnumtires/,
      );
    const ana = await users.create(
      {
        email: " ANA@MAGNUMTIRES.COM.BR ",
        name: "Ana",
        password: "ana-password-test",
      },
      recoveryAdminId,
    );
    const bia = await users.create(
      {
        email: "bia@magnumtires.com.br",
        name: "Bia",
        password: "bia-password-test",
      },
      recoveryAdminId,
    );
    assert.equal(await users.verify("rh", "old-stored-password"), undefined);
    assert.ok(await users.verify("rh", "env-recovery-password"));
    await assert.rejects(
      users.changePassword(
        recoveryAdminId,
        "env-recovery-password",
        "changed-password",
      ),
      /servidor/,
    );
    await assert.rejects(
      users.setActive(recoveryAdminId, recoveryAdminId, false),
    );
    await assert.rejects(
      users.setRole(recoveryAdminId, recoveryAdminId, "user"),
    );
    await users.setRole(recoveryAdminId, ana.id, "master");
    await users.setRole(ana.id, bia.id, "master");
    assert.equal(
      users.list().filter((u) => u.role === "master" && u.active).length,
      3,
    );
    assert.ok(await users.verify("rh", "env-recovery-password"));
    await users.setActive(recoveryAdminId, ana.id, false);
    assert.equal(await users.verify(ana.email, "ana-password-test"), undefined);
    await assert.rejects(
      users.create(
        {
          email: "forjada@magnumtires.com.br",
          name: "Forjada",
          password: "forjada-password",
        },
        ana.id,
      ),
    );
    await users.setRole(recoveryAdminId, bia.id, "user");
    await assert.rejects(users.setRole(bia.id, ana.id, "master"));
    const restored = await Users.open(file);
    restored.configureRecovery("rh", "rotated-env-password", 2);
    assert.equal(
      await restored.verify("rh", "env-recovery-password"),
      undefined,
    );
    assert.ok(await restored.verify("rh", "rotated-env-password"));
    assert.equal(restored.find(ana.id)?.active, false);
    assert.equal(restored.find(bia.id)?.role, "user");
    assert.ok(await restored.verify(bia.email, "bia-password-test"));
    const saved = await readFile(file, "utf8");
    assert.doesNotMatch(
      saved,
      /env-recovery-password|rotated-env-password|system:recovery-admin/,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("API restringe perfis ao administrador e a senha atual do ambiente funciona sem alterar as contas pessoais", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "rh-recovery-api-"));
  const file = path.join(dir, "users.json");
  const users = await Users.open(file);
  const audit = new AuditTrail(path.join(dir, "audit.jsonl"));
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
  const servers: ReturnType<ReturnType<typeof createApp>["listen"]>[] = [];
  async function start(store: Users, password: string) {
    const app = createApp(
      service,
      { status: "conectado", qr: null, connect: async () => {} },
      {
        demo: true,
        secret: "s".repeat(40),
        user: "rh",
        password,
        origin: "http://rh.test",
        production: false,
      },
      undefined,
      undefined,
      undefined,
      audit,
      store,
    );
    const server = app.listen(0, "127.0.0.1");
    servers.push(server);
    await new Promise<void>((resolve) => server.once("listening", resolve));
    return `http://127.0.0.1:${(server.address() as { port: number }).port}/api`;
  }
  let base = await start(users, "env-recovery-password");
  const request = (url: string, cookie = "", body?: unknown) =>
    fetch(base + url, {
      method: body ? "POST" : "GET",
      headers: {
        cookie,
        origin: "http://rh.test",
        "content-type": "application/json",
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  const cookieOf = (response: Response) =>
    response.headers.get("set-cookie")!.split(";")[0];
  const login = async (user: string, password: string) =>
    cookieOf(await request("/login", "", { user, password }));
  try {
    assert.equal(
      (
        await request("/login", "", {
          user: "rh",
          password: "old-stored-password",
        })
      ).status,
      401,
    );
    const root = await login("rh", "env-recovery-password");
    const me = await (await request("/session", root)).json();
    assert.equal(me.user.recovery, true);
    assert.equal(
      (
        await request("/account/password", root, {
          currentPassword: "env-recovery-password",
          newPassword: "changed-password",
        })
      ).status,
      400,
    );
    const ana = await (
      await request("/users", root, {
        email: "ana@magnumtires.com.br",
        name: "Ana",
        password: "ana-password-test",
      })
    ).json();
    const bia = await (
      await request("/users", root, {
        email: "bia@magnumtires.com.br",
        name: "Bia",
        password: "bia-password-test",
      })
    ).json();
    const anaOld = await login(ana.email, "ana-password-test");
    const biaCookie = await login(bia.email, "bia-password-test");
    assert.equal((await request("/users", anaOld)).status, 403);
    assert.equal(
      (await request(`/users/${bia.id}/role`, anaOld, { role: "master" }))
        .status,
      403,
    );
    assert.equal(
      (await request(`/users/${ana.id}/role`, root, { role: "master" })).status,
      200,
    );
    assert.equal((await request("/session", root)).status, 200);
    assert.equal((await request("/session", anaOld)).status, 401);
    const anaCookie = await login(ana.email, "ana-password-test");
    assert.equal(
      (await (await request("/session", anaCookie)).json()).user.role,
      "master",
    );
    assert.equal(
      (
        await request(`/users/${recoveryAdminId}/access`, anaCookie, {
          active: false,
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await request(`/users/${recoveryAdminId}/role`, anaCookie, {
          role: "user",
        })
      ).status,
      400,
    );
    const data = {
      name: "Pessoa fictícia",
      phone: "81999998888",
      key: crypto.randomUUID(),
      invitedBy: "forjada@magnumtires.com.br",
      context: {
        unit: "DIST PE",
        sector: "TI",
        separationType: "Pedido de demissão",
      },
    };
    const survey = await (await request("/surveys", anaCookie, data)).json();
    assert.equal(survey.invitedBy, ana.email);
    const replay = await (await request("/surveys", biaCookie, data)).json();
    assert.equal(replay.invitedBy, ana.email);
    const restart = await (
      await request(`/surveys/${survey.id}/restart`, biaCookie, {
        key: crypto.randomUUID(),
      })
    ).json();
    assert.equal(restart.invitedBy, bia.email);
    assert.equal(
      (await request(`/users/${bia.id}/access`, anaCookie, { active: false }))
        .status,
      200,
    );
    assert.equal((await request("/session", biaCookie)).status, 401);
    await request(`/users/${bia.id}/access`, root, { active: true });
    assert.equal((await request("/session", biaCookie)).status, 401);
    assert.equal(
      (
        await request("/users/transfer-admin", root, {
          targetId: ana.id,
          currentPassword: "env-recovery-password",
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await request("/account/admin-email", root, {
          email: "coord@magnumtires.com.br",
          currentPassword: "env-recovery-password",
        })
      ).status,
      404,
    );
    base = await start(await Users.open(file), "rotated-env-password");
    assert.equal((await request("/session", root)).status, 401);
    assert.equal(
      (
        await request("/login", "", {
          user: "rh",
          password: "env-recovery-password",
        })
      ).status,
      401,
    );
    const newRoot = await login("rh", "rotated-env-password");
    assert.equal((await request("/session", newRoot)).status, 200);
    assert.equal((await request("/session", anaCookie)).status, 200);
    assert.equal(
      (await request(`/users/${ana.id}/access`, newRoot, { active: false }))
        .status,
      200,
    );
    assert.equal((await request("/session", anaCookie)).status, 401);
    assert.equal((await request("/session", newRoot)).status, 200);
    const events = await audit.list({});
    assert.ok(
      events.some(
        (event) =>
          event.action === "roleChanged" && event.details?.email === ana.email,
      ),
    );
    assert.doesNotMatch(
      JSON.stringify(events),
      /env-recovery-password|rotated-env-password/,
    );
  } finally {
    for (const server of servers)
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    await rm(dir, { recursive: true, force: true });
  }
});
