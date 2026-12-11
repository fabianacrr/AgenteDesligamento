import makeWASocket, {
  DisconnectReason,
  generateWAMessageFromContent,
  generateMessageIDV2,
  jidNormalizedUser,
  makeCacheableSignalKeyStore,
  useMultiFileAuthState,
  proto,
  type BinaryNode,
  type UserFacingSocketConfig,
  type WASocket,
  type WAMessage,
  type WAMessageKey,
  type WAMessageContent,
  type WAVersion,
} from "baileys";
import pino from "pino";
import QRCode from "qrcode";
import { Reconnection } from "./reconnection.js";
import {
  interactiveQuestionText,
  plainQuestionText,
  type Interaction,
} from "./interactive.js";
import {
  baileysAnswer,
  baileysMessage,
  baileysInteractiveNodes,
  baileysListMessage,
  baileysListNodes,
} from "./baileys-messages.js";
import path from "node:path";
import { mkdir, chmod, readFile, writeFile, rename } from "node:fs/promises";
import { NotSentError, type Transport } from "./survey.js";

async function timed<T>(operation: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(Error("WhatsApp sem confirmação no prazo")),
          20000,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer!);
  }
}
const logger = pino({ level: "silent" });
// Protocol version is independent of the pinned npm package version. rc14's
// bundled revision is rejected with 405. Verified against the official
// WhiskeySockets/Baileys src/Defaults/index.ts on 2026-12-03.
export function whatsappWebVersion(
  value = process.env.WHATSAPP_WEB_VERSION || "2,3000,1056491763",
): WAVersion {
  if (!/^\d+,\d+,\d+$/.test(value))
    throw Error(
      "WHATSAPP_WEB_VERSION deve conter três números separados por vírgulas.",
    );
  const parts = value.split(",").map(Number);
  if (!parts.every((part) => Number.isSafeInteger(part) && part > 0))
    throw Error("WHATSAPP_WEB_VERSION inválida.");
  return parts as WAVersion;
}
export class WhatsApp implements Transport {
  constructor(
    private interactive = process.env.WHATSAPP_INTERACTIVE === "true",
    private menuFormat: "list" | "native" = process.env.WHATSAPP_MENU_FORMAT ===
    "native"
      ? "native"
      : "list",
  ) {}
  client?: WASocket;
  status = "desconectado";
  qr: string | null = null;
  lastDisconnectCode?: number;
  private connecting = false;
  private incoming = Promise.resolve();
  private credentials = Promise.resolve();
  private generation = 0;
  private stopped = false;
  private manualRequired = false;
  private connectedAt = 0;
  private pairingTimer?: ReturnType<typeof setTimeout>;
  private recovery = new Reconnection(
    () => this.connect(true),
    (status) => {
      this.status = status;
    },
  );
  onText: (
    id: string,
    phone: string,
    text: string,
    defer?: boolean,
  ) => Promise<unknown> = async () => {};
  onDelivery: (
    id: string,
    status: "delivered" | "read" | "error",
  ) => Promise<unknown> = async () => {};
  // Retry retrieval only: never dispatches a new survey or replays application sends.
  private retryMessages = new Map<string, WAMessageContent>();
  private async getMessage(key: WAMessageKey) {
    return key.id ? this.retryMessages.get(key.id) : undefined;
  }
  private get root() {
    return path.resolve(process.env.DATA_DIR || ".data", "whatsapp-baileys");
  }
  private dispose() {
    clearTimeout(this.pairingTimer);
    this.pairingTimer = undefined;
    const client = this.client;
    this.client = undefined;
    // Do not logout: restart must preserve the linked session.
    try {
      client?.end(undefined);
    } catch {
      console.error("Encerramento da conexão WhatsApp sem confirmação.");
    }
  }
  async close() {
    this.stopped = true;
    this.generation++;
    this.recovery.stop();
    this.status = "desconectado";
    this.qr = null;
    this.dispose();
    await this.credentials;
  }
  ready() {
    return this.status === "conectado" && !!this.client;
  }
  formatText(text: string, interaction?: Interaction) {
    const formatted = this.interactive
      ? interactiveQuestionText(text, interaction)
      : plainQuestionText(text, interaction);
    return formatted;
  }
  async send(to: string, text: string, interaction?: Interaction) {
    if (!this.ready()) throw new NotSentError("WhatsApp desconectado");
    const client = this.client!;
    let target: string;
    try {
      const profile = (await timed(client.onWhatsApp(to)))?.[0];
      if (!profile?.exists || !profile.jid) throw Error();
      target = profile.jid;
    } catch {
      throw new NotSentError("Não foi possível validar o número no WhatsApp.");
    }
    // Use Baileys' supported high-level send for ordinary text. The custom
    // native-flow relay is opt-in because server acceptance does not prove
    // that a WhatsApp client can render that experimental payload.
    const body = this.formatText(text, interaction);
    const useInteractive = this.interactive && !!interaction;
    if (!useInteractive) {
      const messageId = generateMessageIDV2(client.user?.id);
      const acknowledgement = client.waitForMessage<BinaryNode>(
        messageId,
        20000,
      );
      const [ack, sent] = await Promise.all([
        acknowledgement,
        timed(client.sendMessage(target, { text: body }, { messageId })),
      ]);
      this.checkAcknowledgement(ack);
      if (!sent?.key.id || !sent.message)
        throw Error("O WhatsApp não retornou o identificador da mensagem.");
      this.cacheMessage(sent.key.id, sent.message);
      return sent.key.id;
    }
    // Build once, relay once, then require server acknowledgement before reporting sent.
    const content =
      this.menuFormat === "list"
        ? baileysListMessage(body, interaction!)
        : baileysMessage(body, interaction);
    const message = generateWAMessageFromContent(target, content, {
      userJid: client.user?.id || "",
      messageId: generateMessageIDV2(client.user?.id),
    });
    if (!message.key.id || !message.message)
      throw new NotSentError("Não foi possível preparar a mensagem.");
    this.cacheMessage(message.key.id, message.message);
    // Register before relay so a fast acknowledgement cannot be missed.
    const acknowledgement = client.waitForMessage<BinaryNode>(
      message.key.id,
      20000,
    );
    const [ack] = await Promise.all([
      acknowledgement,
      timed(
        client.relayMessage(target, message.message, {
          messageId: message.key.id,
          ...(this.interactive && interaction
            ? {
                additionalNodes:
                  this.menuFormat === "list"
                    ? baileysListNodes()
                    : baileysInteractiveNodes(),
              }
            : {}),
        }),
      ),
    ]);
    this.checkAcknowledgement(ack);
    return message.key.id;
  }
  private cacheMessage(id: string, message: WAMessageContent) {
    this.retryMessages.set(id, message);
    if (this.retryMessages.size > 200)
      this.retryMessages.delete(this.retryMessages.keys().next().value!);
  }
  private checkAcknowledgement(ack: BinaryNode | undefined) {
    if (!ack || ack.tag !== "ack" || ack.attrs.class !== "message")
      throw Error("O WhatsApp não confirmou o envio no prazo.");
    if (ack.attrs.error) {
      const code = /^\d{3}$/.test(ack.attrs.error)
        ? ack.attrs.error
        : "desconhecido";
      throw new NotSentError(
        `O WhatsApp recusou a mensagem (código ${code}). Nenhum reenvio automático foi realizado.`,
      );
    }
  }
  protected createClient(options: UserFacingSocketConfig): WASocket {
    return makeWASocket(options);
  }
  async restore() {
    if (this.stopped || this.connecting || this.client) return;
    try {
      try {
        await readFile(path.join(this.root, "invalid-session"));
        this.manualRequired = true;
        this.recovery.stop(
          "sessão desconectada; clique em Conectar e leia um novo QR Code",
        );
        return;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
      const creds = JSON.parse(
        await readFile(path.join(this.root, "creds.json"), "utf8"),
      );
      // Baileys authenticates saved sessions through creds.me. A QR-linked
      // session may still have registered=false (that flag also serves pairing-code flows).
      if (!creds.me?.id) return;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
      throw error;
    }
    this.recovery.restoring();
    await this.connect(true);
  }
  async connect(automatic = false) {
    if (
      this.connecting ||
      this.ready() ||
      (automatic && (this.stopped || this.manualRequired))
    )
      return;
    if (!automatic) {
      this.recovery.reset();
      this.recovery.restoring();
      this.stopped = false;
      this.manualRequired = false;
    }
    const generation = ++this.generation;
    const current = () => generation === this.generation && !this.stopped;
    this.connecting = true;
    this.status = "conectando";
    this.qr = null;
    this.dispose();
    try {
      await this.credentials;
      if (!automatic) {
        try {
          await readFile(path.join(this.root, "invalid-session"));
          await rename(this.root, `${this.root}-archived-${Date.now()}`);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        }
      }
      await mkdir(this.root, { recursive: true, mode: 0o700 });
      await chmod(this.root, 0o700);
      const { state, saveCreds } = await useMultiFileAuthState(this.root);
      if (!current()) return;
      const client = this.createClient({
        version: whatsappWebVersion(),
        auth: {
          creds: state.creds,
          keys: makeCacheableSignalKeyStore(state.keys, logger),
        },
        logger,
        markOnlineOnConnect: false,
        syncFullHistory: false,
        shouldSyncHistoryMessage: () => false,
        shouldIgnoreJid: (jid) =>
          jid.endsWith("@g.us") ||
          jid.endsWith("@broadcast") ||
          jid.endsWith("@newsletter"),
        getMessage: (key) => this.getMessage(key),
        connectTimeoutMs: 20000,
        defaultQueryTimeoutMs: 20000,
        retryRequestDelayMs: 1000,
        maxMsgRetryCount: 3,
      });
      this.client = client;
      client.ev.on("messages.update", (updates) => {
        if (!current()) return;
        for (const { key, update } of updates) {
          if (!key.fromMe || !key.id || update.status == null) continue;
          const status =
            update.status === proto.WebMessageInfo.Status.ERROR
              ? "error"
              : update.status >= proto.WebMessageInfo.Status.READ
                ? "read"
                : update.status === proto.WebMessageInfo.Status.DELIVERY_ACK
                  ? "delivered"
                  : undefined;
          if (status)
            void this.onDelivery(key.id, status).catch(() => {
              console.error(
                "Falha ao registrar confirmação de entrega do WhatsApp.",
              );
            });
        }
      });
      this.pairingTimer = setTimeout(() => {
        if (!current() || this.ready()) return;
        this.generation++;
        this.qr = null;
        if (this.manualRequired)
          this.recovery.stop(
            "pareamento expirado; clique em Conectar para tentar novamente",
          );
        else this.recovery.transient();
        this.dispose();
      }, 120000);
      this.pairingTimer.unref?.();
      client.ev.on("creds.update", () => {
        if (!current()) return;
        this.credentials = this.credentials
          .then(async () => {
            await saveCreds();
            await chmod(path.join(this.root, "creds.json"), 0o600);
          })
          .catch(() => {
            if (!current()) return;
            this.generation++;
            this.qr = null;
            this.recovery.stop(
              "falha ao salvar sessão; verifique o armazenamento antes de reconectar",
            );
            this.dispose();
          });
      });
      client.ev.on("connection.update", (update) => {
        if (!current()) return;
        if (update.qr) {
          this.manualRequired = true;
          if (automatic) {
            this.generation++;
            this.recovery.stop(
              "sessão expirada; clique em Conectar para parear novamente",
            );
            this.qr = null;
            this.dispose();
          } else {
            this.recovery.stop("aguardando QR Code");
            void QRCode.toDataURL(update.qr)
              .then((qr) => {
                if (current() && this.manualRequired) this.qr = qr;
              })
              .catch(() => {
                if (current())
                  this.status = "falha ao gerar QR Code; clique em Conectar";
              });
          }
        }
        if (update.connection === "open") {
          clearTimeout(this.pairingTimer);
          this.manualRequired = false;
          this.connectedAt = Math.floor(Date.now() / 1000);
          this.qr = null;
          this.recovery.connected();
        } else if (update.connection === "close") {
          this.generation++; // Ignore delayed updates and messages from this socket.
          this.qr = null;
          this.dispose();
          const code = (
            update.lastDisconnect?.error as { output?: { statusCode?: number } }
          )?.output?.statusCode;
          this.lastDisconnectCode = code;
          console.error(
            "Conexão WhatsApp encerrada; código:",
            code ?? "indisponível",
          );
          if (
            [
              DisconnectReason.loggedOut,
              DisconnectReason.badSession,
              DisconnectReason.multideviceMismatch,
              DisconnectReason.connectionReplaced,
              DisconnectReason.forbidden,
            ].includes(code as number)
          ) {
            this.manualRequired = true;
            if (
              [
                DisconnectReason.loggedOut,
                DisconnectReason.badSession,
                DisconnectReason.multideviceMismatch,
              ].includes(code as number)
            ) {
              this.credentials = this.credentials
                .then(() =>
                  writeFile(
                    path.join(this.root, "invalid-session"),
                    String(code),
                    { mode: 0o600 },
                  ),
                )
                .catch(() => {
                  console.error(
                    "Falha ao registrar sessão inválida do WhatsApp.",
                  );
                });
            }
            this.recovery.stop(
              code === DisconnectReason.connectionReplaced
                ? "conexão substituída; verifique outra instância antes de reconectar"
                : "sessão desconectada; clique em Conectar e leia um novo QR Code",
            );
          } else if (code === DisconnectReason.restartRequired) {
            const pairing = this.manualRequired;
            this.manualRequired = false;
            if (pairing) this.recovery.restoring();
            this.recovery.transient();
          } else if (!this.manualRequired) {
            this.recovery.transient();
          } else {
            this.recovery.stop(
              "pareamento interrompido; clique em Conectar para tentar novamente",
            );
          }
        }
      });
      client.ev.on("messages.upsert", ({ messages, type }) => {
        if (!current()) return;
        for (const message of messages) {
          const connectedAt = this.connectedAt;
          const online = this.ready();
          this.incoming = this.incoming
            .then(async () => {
              if (!current()) return;
              const answer = baileysAnswer(message);
              if (answer === null) return;
              const phone = await this.senderPhone(message, client);
              if (!phone || !message.key.id || !current()) return;
              const timestamp = Number(message.messageTimestamp || 0);
              const defer =
                !online ||
                type !== "notify" ||
                !timestamp ||
                timestamp < connectedAt;
              // Do not block persistence of the next message while processing an earlier one.
              void this.onText(message.key.id, phone, answer, defer).catch(
                () => {
                  console.error(
                    "Falha ao persistir mensagem recebida; verificar pendências no painel.",
                  );
                },
              );
            })
            .catch(() => {
              console.error("Falha ao receber mensagem.");
            });
        }
      });
    } catch {
      if (current()) {
        this.generation++;
        this.dispose();
        this.qr = null;
        this.recovery.transient();
      }
    } finally {
      this.connecting = false;
    }
  }
  private async senderPhone(
    message: WAMessage,
    client: WASocket,
  ): Promise<string | null> {
    const remote = message.key.remoteJid;
    if (!remote || !/@(?:s\.whatsapp\.net|lid)$/.test(remote)) return null;
    let jid = jidNormalizedUser(remote);
    if (jid.endsWith("@lid")) {
      const alternative = message.key.remoteJidAlt;
      jid = alternative?.endsWith("@s.whatsapp.net")
        ? jidNormalizedUser(alternative)
        : (await timed(client.signalRepository.lidMapping.getPNForLID(jid))) ||
          "";
    }
    return /^55\d{10,11}@s\.whatsapp\.net$/.test(jid)
      ? jid.split("@")[0]
      : null;
  }
}
export class DemoWhatsApp implements Transport {
  status = "demonstração";
  qr = null;
  formatText(text: string, interaction?: Interaction) {
    return interactiveQuestionText(text, interaction);
  }
  ready() {
    return true;
  }
  async send() {
    return "demo-" + crypto.randomUUID();
  }
  async connect() {}
}
