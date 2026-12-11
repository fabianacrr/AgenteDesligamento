import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Users, recoveryAdminId } from "../server/users.js";
import { createApp } from "../server/app.js";
import { SurveyService } from "../server/survey.js";
import { Database } from "../server/storage.js";
import { AI } from "../server/ai.js";
import { emptyState } from "../server/domain.js";
import { AuditTrail } from "../server/audit.js";

test("redefinição protege contas e dados até a troca obrigatória, persiste e não registra senhas", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "rh-password-reset-"));
  const file = path.join(dir, "users.json");
  const users = await Users.open(file);
  const audit = new AuditTrail(path.join(dir, "audit.jsonl"));
  const service = new SurveyService(
    new Database({ read: async () => emptyState(), write: async () => {} }),
    { ready: () => true, send: async () => "fake" },
    new AI(false),
  );
  const server = createApp(
    service,
    { status: "conectado", qr: null, connect: async () => {} },
    {
      demo: true,
      user: "rh",
      password: "root-reset-test-password",
      secret: "s".repeat(40),
      origin: "http://rh.test",
      production: false,
    },
    undefined,
    undefined,
    undefined,
    audit,
    users,
  ).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${(server.address() as any).port}/api`;
  const request = (url: string, cookie = "", body?: unknown) =>
    fetch(base + url, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        cookie,
        origin: "http://rh.test",
        "content-type": "application/json",
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const login = async (user: string, password: string) => {
    const res = await request("/login", "", { user, password });
    assert.equal(res.status, 200);
    return res.headers.get("set-cookie")!.split(";")[0];
  };
  try {
    const root = await login("rh", "root-reset-test-password");
    const target = await users.create({
      email: "ana@magnumtires.com.br",
      name: "Ana",
      password: "initial-reset-test-password",
    });
    const analyst = await login(target.email!, "initial-reset-test-password");
    const resetUrl = `/users/${target.id}/reset-password`;
    assert.equal((await request(resetUrl, analyst, {})).status, 403);
    assert.equal(
      (await request(`/users/${recoveryAdminId}/reset-password`, root, {}))
        .status,
      400,
    );
    // Resetting personal administrators is allowed; their pending session still cannot administer.
    await users.setRole(recoveryAdminId, target.id, "master");
    const adminCookie = await login(
      target.email!,
      "initial-reset-test-password",
    );
    assert.equal((await request(resetUrl, adminCookie, {})).status, 400);
    const reset = await request(resetUrl, root, {});
    assert.equal(reset.status, 200);
    assert.equal(reset.headers.get("cache-control"), "no-store");
    const { temporaryPassword, user } = await reset.json();
    assert.equal(user.mustChangePassword, true);
    assert.ok(temporaryPassword.length >= 12);
    assert.equal((await request("/session", adminCookie)).status, 401);
    assert.equal(
      (
        await request("/login", "", {
          user: target.email,
          password: "initial-reset-test-password",
        })
      ).status,
      401,
    );
    const restored = await Users.open(file);
    assert.equal(
      (await restored.verify(target.email, temporaryPassword))
        ?.mustChangePassword,
      true,
    );
    const pending = await login(target.email!, temporaryPassword);
    assert.equal(
      (await (await request("/session", pending)).json()).user
        .mustChangePassword,
      true,
    );
    for (const url of [
      "/surveys",
      "/dashboard",
      "/users",
      "/settings",
      "/whatsapp/status",
    ]) {
      const result = await request(url, pending);
      assert.equal(result.status, 403);
      assert.equal((await result.json()).code, "PASSWORD_CHANGE_REQUIRED");
    }
    assert.equal(
      (
        await request("/account/password", pending, {
          currentPassword: "wrong",
          newPassword: "new-reset-password-123",
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await request("/account/password", pending, {
          currentPassword: temporaryPassword,
          newPassword: temporaryPassword,
        })
      ).status,
      400,
    );
    const changed = await request("/account/password", pending, {
      currentPassword: temporaryPassword,
      newPassword: "new-reset-password-123",
    });
    assert.equal(changed.status, 200);
    const fresh = changed.headers.get("set-cookie")!.split(";")[0];
    assert.equal((await request("/session", pending)).status, 401);
    assert.equal((await request("/surveys", fresh)).status, 200);
    assert.equal(
      (await (await request("/session", fresh)).json()).user.mustChangePassword,
      undefined,
    );
    assert.equal(
      await users.verify(target.email, temporaryPassword),
      undefined,
    );
    assert.ok(await users.verify(target.email, "new-reset-password-123"));
    const second = await request(resetUrl, root, {});
    const secondSecret = (await second.json()).temporaryPassword;
    assert.notEqual(secondSecret, temporaryPassword);
    assert.equal((await request("/session", fresh)).status, 401);
    await users.setActive(recoveryAdminId, target.id, false);
    assert.equal((await request(resetUrl, root, {})).status, 400);
    const saved = await readFile(file, "utf8");
    const logs = await readFile(path.join(dir, "audit.jsonl"), "utf8");
    for (const secret of [
      temporaryPassword,
      secondSecret,
      "new-reset-password-123",
    ]) {
      assert.equal(saved.includes(secret), false);
      assert.equal(logs.includes(secret), false);
      assert.equal(JSON.stringify(users.list()).includes(secret), false);
    }
    const events = (await audit.list()).filter(
      (e) => e.action === "passwordReset",
    );
    assert.equal(events.length, 2);
    assert.ok(
      events.every(
        (e) => e.account === "rh" && e.details?.email === target.email,
      ),
    );
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await rm(dir, { recursive: true, force: true });
  }
});
