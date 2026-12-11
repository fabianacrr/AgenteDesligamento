import { test } from "node:test";
import assert from "node:assert/strict";
import { Reconnection } from "../server/reconnection.js";
import {
  DisconnectReason,
  initAuthCreds,
  BufferJSON,
  type UserFacingSocketConfig,
} from "baileys";
import { fakeSocket } from "./helpers/baileys.js";
import { WhatsApp } from "../server/whatsapp.js";
import { mkdtemp, rm, mkdir, writeFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
const flush = () => new Promise<void>((r) => setImmediate(r));

test("restauração habilita tentativas limitadas antes da primeira conexão", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let calls = 0;
  const recovery = new Reconnection(
    async () => {
      calls++;
      recovery.transient();
    },
    () => {},
    [5, 10],
  );
  recovery.restoring();
  recovery.transient();
  t.mock.timers.tick(5);
  await flush();
  assert.equal(calls, 1);
  t.mock.timers.tick(10);
  await flush();
  assert.equal(calls, 2);
  t.mock.timers.tick(100000);
  await flush();
  assert.equal(calls, 2);
});

async function registered(dir: string) {
  const root = path.join(dir, "whatsapp-baileys");
  await mkdir(root, { recursive: true, mode: 0o700 });
  const creds = {
    ...initAuthCreds(),
    registered: false,
    me: { id: "5581999998888@s.whatsapp.net" },
  };
  await writeFile(
    path.join(root, "creds.json"),
    JSON.stringify(creds, BufferJSON.replacer),
  );
}
async function environment(t: any) {
  const dir = await mkdtemp(path.join(tmpdir(), "escuta-baileys-"));
  const previous = process.env.DATA_DIR;
  process.env.DATA_DIR = dir;
  t.after(async () => {
    if (previous === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = previous;
    await rm(dir, { recursive: true, force: true });
  });
  return dir;
}
function closeUpdate(code: number) {
  return {
    connection: "close",
    lastDisconnect: { error: { output: { statusCode: code } } },
  };
}

test("Baileys restaura credenciais persistentes; perfil antigo WPP não inicia pareamento automático", async (t) => {
  const dir = await environment(t);
  const sockets: ReturnType<typeof fakeSocket>[] = [];
  class FakeWhatsApp extends WhatsApp {
    protected override createClient(options: UserFacingSocketConfig) {
      assert.equal(options.syncFullHistory, false);
      assert.equal(options.markOnlineOnConnect, false);
      const f = fakeSocket();
      sockets.push(f);
      return f.socket;
    }
  }
  const wa = new FakeWhatsApp();
  await wa.restore();
  assert.equal(sockets.length, 0);
  const old = path.join(dir, "whatsapp", "browser", "Default");
  await mkdir(old, { recursive: true });
  await writeFile(path.join(old, "marker"), "perfil antigo preservado");
  await wa.restore();
  assert.equal(sockets.length, 0);
  await registered(dir);
  await wa.restore();
  assert.equal(wa.ready(), false);
  sockets[0].ev.emit("connection.update", { connection: "open" });
  assert.equal(wa.ready(), true);
  await wa.close();
  assert.equal(sockets[0].ends(), 1);
  const restarted = new FakeWhatsApp();
  await restarted.restore();
  sockets[1].ev.emit("connection.update", { connection: "open" });
  assert.equal(restarted.ready(), true);
  assert.equal(
    await readFile(path.join(old, "marker"), "utf8"),
    "perfil antigo preservado",
  );
  await restarted.close();
});

test("restauração Baileys que exige QR para, oculta o código e ignora open atrasado", async (t) => {
  const dir = await environment(t);
  await registered(dir);
  let calls = 0;
  const f = fakeSocket();
  class FakeWhatsApp extends WhatsApp {
    protected override createClient() {
      calls++;
      return f.socket;
    }
  }
  const wa = new FakeWhatsApp();
  t.mock.timers.enable({ apis: ["setTimeout"] });
  await wa.restore();
  f.ev.emit("connection.update", { qr: "QR-FICTICIO" });
  f.ev.emit("connection.update", { connection: "open" });
  assert.equal(wa.ready(), false);
  assert.equal(wa.qr, null);
  assert.match(wa.status, /sessão expirada/);
  assert.equal(f.ends(), 1);
  t.mock.timers.tick(100000);
  await flush();
  assert.equal(calls, 1);
  await wa.close();
});

test("reconexão só ocorre após conexão anterior, com backoff, sem duplicar tentativas e com limite", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let calls = 0;
  const status: string[] = [];
  const recovery = new Reconnection(
    async () => {
      calls++;
      throw Error("offline");
    },
    (s) => status.push(s),
    [5, 10],
  );
  recovery.transient();
  t.mock.timers.tick(100);
  assert.equal(calls, 0);
  recovery.connected();
  recovery.transient();
  recovery.transient();
  t.mock.timers.tick(4);
  assert.equal(calls, 0);
  t.mock.timers.tick(1);
  await flush();
  assert.equal(calls, 1);
  t.mock.timers.tick(9);
  assert.equal(calls, 1);
  t.mock.timers.tick(1);
  await flush();
  assert.equal(calls, 2);
  assert.match(status.at(-1)!, /interrompida/);
  t.mock.timers.tick(100000);
  assert.equal(calls, 2);
  recovery.stop();
});

test("novo QR ou encerramento cancela tentativas e mantém o aviso, mesmo com eventos repetidos", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let calls = 0,
    status = "";
  const recovery = new Reconnection(
    async () => {
      calls++;
    },
    (s) => {
      status = s;
    },
    [5],
  );
  recovery.connected();
  recovery.transient();
  recovery.stop("novo QR necessário");
  recovery.transient();
  t.mock.timers.tick(100000);
  await flush();
  assert.equal(calls, 0);
  assert.equal(status, "novo QR necessário");
});

test("Baileys recupera queda transitória, ignora socket antigo e para em logout", async (t) => {
  await environment(t);
  const sockets: ReturnType<typeof fakeSocket>[] = [];
  let secondReady!: () => void;
  const reconnected = new Promise<void>((resolve) => {
    secondReady = resolve;
  });
  class FakeWhatsApp extends WhatsApp {
    protected override createClient() {
      const f = fakeSocket();
      sockets.push(f);
      if (sockets.length === 2) secondReady();
      return f.socket;
    }
  }
  const wa = new FakeWhatsApp();
  t.mock.timers.enable({ apis: ["setTimeout"] });
  await wa.connect();
  sockets[0].ev.emit("connection.update", { connection: "open" });
  assert.equal(wa.ready(), true);
  sockets[0].ev.emit(
    "connection.update",
    closeUpdate(DisconnectReason.connectionLost),
  );
  assert.equal(wa.ready(), false);
  t.mock.timers.tick(5000);
  await reconnected;
  assert.equal(sockets.length, 2);
  sockets[1].ev.emit("connection.update", { connection: "open" });
  assert.equal(wa.ready(), true);
  sockets[1].ev.emit(
    "connection.update",
    closeUpdate(DisconnectReason.loggedOut),
  );
  sockets[0].ev.emit("connection.update", { connection: "open" });
  assert.equal(wa.ready(), false);
  assert.match(wa.status, /QR Code/);
  t.mock.timers.tick(100000);
  await flush();
  assert.equal(sockets.length, 2);
  await wa.close();
  assert.equal(sockets[1].ends(), 1);
});

test("Baileys entrega a segunda mensagem ao inbox sem esperar processamento e resolve LID sem inferir número", async (t) => {
  await environment(t);
  const f = fakeSocket();
  class FakeWhatsApp extends WhatsApp {
    protected override createClient() {
      return f.socket;
    }
  }
  const wa = new FakeWhatsApp();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  t.after(async () => {
    release();
    await wa.close();
  });
  const delivered: { id: string; phone: string; defer?: boolean }[] = [];
  wa.onText = async (id, phone, _text, defer) => {
    delivered.push({ id, phone, defer });
    if (id === "one") await gate;
  };
  await wa.connect();
  f.ev.emit("connection.update", { connection: "open" });
  const message = (
    id: string,
    remoteJid = "5581999998888@s.whatsapp.net",
    remoteJidAlt?: string,
  ) => ({
    key: { id, remoteJid, remoteJidAlt },
    message: { conversation: "1" },
    messageTimestamp: Math.floor(Date.now() / 1000),
  });
  f.ev.emit("messages.upsert", {
    type: "notify",
    messages: [
      message("one"),
      message("two"),
      message("lid", "123456@lid", "5581999998888@s.whatsapp.net"),
      message("unresolved", "98765@lid"),
      message("group", "group@g.us"),
      message("status", "status@broadcast"),
    ],
  });
  await flush();
  await flush();
  assert.deepEqual(
    delivered.map((m) => m.id),
    ["one", "two", "lid"],
  );
  assert.ok(delivered.every((m) => m.phone === "5581999998888" && !m.defer));
  f.ev.emit("messages.upsert", {
    type: "append",
    messages: [message("historical")],
  });
  await flush();
  assert.equal(delivered.at(-1)?.defer, true);
});

test("pareamento manual mostra QR, salva credenciais, reinicia sem novo QR e não faz envios", async (t) => {
  const dir = await environment(t);
  const sockets: ReturnType<typeof fakeSocket>[] = [];
  const configs: UserFacingSocketConfig[] = [];
  let created!: () => void;
  const second = new Promise<void>((r) => {
    created = r;
  });
  class FakeWhatsApp extends WhatsApp {
    protected override createClient(config: UserFacingSocketConfig) {
      configs.push(config);
      const f = fakeSocket();
      sockets.push(f);
      if (sockets.length === 2) created();
      return f.socket;
    }
  }
  const wa = new FakeWhatsApp();
  await wa.connect();
  sockets[0].ev.emit("connection.update", { qr: "APENAS-QR-FICTICIO" });
  // QR encoding is asynchronous; do not print it or use a real account.
  for (let n = 0; n < 100 && !wa.qr; n++)
    await new Promise((resolve) => setTimeout(resolve, 10));
  assert.match(wa.qr || "", /^data:image\/png;base64,/);
  configs[0].auth!.creds.me = { id: "5581999998888@s.whatsapp.net" };
  sockets[0].ev.emit("creds.update", {});
  sockets[0].ev.emit(
    "connection.update",
    closeUpdate(DisconnectReason.restartRequired),
  );
  await new Promise((r) => setTimeout(r, 5100));
  await second;
  assert.equal(configs[1].auth!.creds.registered, false);
  assert.ok(configs[1].auth!.creds.me?.id);
  sockets[1].ev.emit("connection.update", { connection: "open" });
  assert.equal(wa.ready(), true);
  assert.equal(wa.qr, null);
  assert.ok(sockets.every((f) => f.relayed.length === 0));
  await wa.close();
  const creds = JSON.parse(
    await readFile(path.join(dir, "whatsapp-baileys", "creds.json"), "utf8"),
  );
  assert.equal(creds.registered, false);
  assert.ok(creds.me?.id);
});

test("logout Baileys é persistido; novo pareamento arquiva sessão inválida e não repete mensagens", async (t) => {
  const dir = await environment(t);
  await registered(dir);
  const sockets: ReturnType<typeof fakeSocket>[] = [];
  const configs: UserFacingSocketConfig[] = [];
  class FakeWhatsApp extends WhatsApp {
    protected override createClient(config: UserFacingSocketConfig) {
      configs.push(config);
      const f = fakeSocket();
      sockets.push(f);
      return f.socket;
    }
  }
  const wa = new FakeWhatsApp();
  await wa.restore();
  sockets[0].ev.emit("connection.update", { connection: "open" });
  sockets[0].ev.emit(
    "connection.update",
    closeUpdate(DisconnectReason.loggedOut),
  );
  await wa.close();
  const marker = path.join(dir, "whatsapp-baileys", "invalid-session");
  assert.equal(
    await readFile(marker, "utf8"),
    String(DisconnectReason.loggedOut),
  );
  const fresh = new FakeWhatsApp();
  await fresh.restore();
  assert.equal(sockets.length, 1);
  assert.match(fresh.status, /QR Code/);
  await fresh.connect();
  assert.equal(sockets.length, 2);
  assert.equal(configs[1].auth!.creds.registered, false);
  const { readdir, stat } = await import("node:fs/promises");
  const backups = (await readdir(dir)).filter((name) =>
    name.startsWith("whatsapp-baileys-archived-"),
  );
  assert.equal(backups.length, 1);
  assert.equal(
    (await stat(path.join(dir, "whatsapp-baileys"))).mode & 0o777,
    0o700,
  );
  assert.ok(sockets.every((f) => f.relayed.length === 0));
  await fresh.close();
});

test("restartRequired repetido respeita o limite em vez de reiniciar indefinidamente", async (t) => {
  await environment(t);
  const sockets: ReturnType<typeof fakeSocket>[] = [];
  let next!: () => void;
  class FakeWhatsApp extends WhatsApp {
    protected override createClient() {
      const f = fakeSocket();
      sockets.push(f);
      next?.();
      return f.socket;
    }
  }
  const wa = new FakeWhatsApp();
  t.mock.timers.enable({ apis: ["setTimeout"] });
  await wa.connect();
  for (const delay of [5000, 10000, 20000, 40000, 60000]) {
    const created = new Promise<void>((resolve) => {
      next = resolve;
    });
    sockets
      .at(-1)!
      .ev.emit(
        "connection.update",
        closeUpdate(DisconnectReason.restartRequired),
      );
    t.mock.timers.tick(delay);
    await created;
  }
  sockets
    .at(-1)!
    .ev.emit(
      "connection.update",
      closeUpdate(DisconnectReason.restartRequired),
    );
  assert.match(wa.status, /interrompida/);
  assert.equal(sockets.length, 6);
  t.mock.timers.tick(200000);
  await flush();
  assert.equal(sockets.length, 6);
  await wa.close();
});

test("recibos de entrega ignoram ACK, mensagens alheias e socket encerrado", async (t) => {
  await environment(t);
  const f = fakeSocket();
  class FakeWhatsApp extends WhatsApp {
    protected override createClient() {
      return f.socket;
    }
  }
  const wa = new FakeWhatsApp();
  t.after(() => wa.close());
  const updates: string[] = [];
  wa.onDelivery = async (id, status) => {
    updates.push(`${id}:${status}`);
  };
  await wa.connect();
  f.ev.emit("connection.update", { connection: "open" });
  for (const [id, status, fromMe] of [
    ["ack", 2, true],
    ["delivery", 3, true],
    ["read", 4, true],
    ["error", 0, true],
    ["other", 3, false],
  ] as const) {
    f.ev.emit("messages.update", [{ key: { id, fromMe }, update: { status } }]);
  }
  await flush();
  assert.deepEqual(updates, ["delivery:delivered", "read:read", "error:error"]);
  await wa.close();
  f.ev.emit("messages.update", [
    { key: { id: "late", fromMe: true }, update: { status: 3 } },
  ]);
  assert.equal(updates.length, 3);
});

test("revisão do protocolo WhatsApp é configurável sem mudar a versão npm", async (t) => {
  const { whatsappWebVersion } = await import("../server/whatsapp.js");
  const previous = process.env.WHATSAPP_WEB_VERSION;
  delete process.env.WHATSAPP_WEB_VERSION;
  t.after(() => {
    if (previous === undefined) delete process.env.WHATSAPP_WEB_VERSION;
    else process.env.WHATSAPP_WEB_VERSION = previous;
  });
  assert.deepEqual(whatsappWebVersion(), [2, 3000, 1056491763]);
  assert.deepEqual(
    whatsappWebVersion("2,3000,1234567890"),
    [2, 3000, 1234567890],
  );
  assert.throws(() => whatsappWebVersion("7.0.0-rc14"), /WHATSAPP_WEB_VERSION/);
  assert.throws(() => whatsappWebVersion("2,3000,0"), /WHATSAPP_WEB_VERSION/);
  await environment(t);
  let used: number[] | undefined;
  const f = fakeSocket();
  class FakeWhatsApp extends WhatsApp {
    protected override createClient(options: UserFacingSocketConfig) {
      used = options.version;
      return f.socket;
    }
  }
  process.env.WHATSAPP_WEB_VERSION = "2,3000,1234567890";
  const wa = new FakeWhatsApp();
  await wa.connect();
  assert.deepEqual(used, [2, 3000, 1234567890]);
  await wa.close();
});
