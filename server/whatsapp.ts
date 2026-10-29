import { incomingAnswer, type Interaction } from "./interactive.js";
import path from "node:path";
import { mkdir } from "node:fs/promises";
import type { Whatsapp } from "@wppconnect-team/wppconnect";
import { NotSentError, type Transport } from "./survey.js";
async function timed<T>(operation: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("WhatsApp sem confirmação no prazo")),
          20000,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer!);
  }
}
export class WhatsApp implements Transport {
  constructor(
    private interactive = process.env.WHATSAPP_INTERACTIVE === "true",
  ) {}
  client?: Whatsapp;
  status = "desconectado";
  qr: string | null = null;
  private connecting = false;
  private incoming = Promise.resolve();
  onText: (
    id: string,
    phone: string,
    text: string,
    defer?: boolean,
  ) => Promise<unknown> = async () => {};
  ready() {
    return this.status === "conectado" && !!this.client;
  }
  async send(to: string, text: string, interaction?: Interaction) {
    if (!this.ready()) throw Error("WhatsApp desconectado");
    let target: string;
    try {
      const profile = await timed(this.client!.checkNumberStatus(to + "@c.us"));
      if (!profile.numberExists || !profile.canReceiveMessage) throw Error();
      target = profile.id._serialized;
    } catch {
      throw new NotSentError("Não foi possível validar o número no WhatsApp.");
    }
    if (interaction)
      interaction = {
        ...interaction,
        choices: interaction.choices.filter(
          (c) => c.value !== "rh" && !c.id.endsWith(":human"),
        ),
      };
    const client = this.client!;
    // Choose a single send path before calling WhatsApp. Never retry a possibly delivered message.
    const result =
      this.interactive &&
      interaction?.kind === "list" &&
      typeof client.sendListMessage === "function"
        ? client.sendListMessage(target, {
            title: interaction.title,
            description: text,
            buttonText: interaction.buttonText,
            sections: [
              {
                title: "Escolha uma opção",
                rows: interaction.choices.map((c) => ({
                  rowId: c.id,
                  title:
                    c.label === "Jornada ou carga de trabalho"
                      ? "Jornada de trabalho"
                      : c.label.length > 24
                        ? c.label.slice(0, 21) + "…"
                        : c.label,
                  // WhatsApp repeats both fields in the selected-option message.
                  description: "",
                })),
              },
            ],
          })
        : this.interactive && interaction?.kind === "buttons"
          ? client.sendText(target, text, {
              useTemplateButtons: true,
              buttons: interaction.choices.map((c) => ({
                id: c.id,
                text: c.label,
              })),
              footer: "Você também pode responder por texto.",
            })
          : client.sendText(target, text);
    const r = await timed(result);
    const id = typeof r.id === "string" ? r.id : (r.id as any)?._serialized;
    if (!id) throw Error("Resultado do envio sem identificador");
    return id;
  }
  async connect() {
    if (this.connecting) return;
    this.connecting = true;
    this.status = "conectando";
    this.qr = null;
    try {
      if (this.client) {
        await this.client.close();
        this.client = undefined;
      }
      const root = path.resolve(process.env.DATA_DIR || ".data", "whatsapp");
      await mkdir(root, { recursive: true, mode: 0o700 });
      const { create, defaultLogger } =
        await import("@wppconnect-team/wppconnect");
      defaultLogger.silent = true;
      const client = await create({
        session: "magnum-rh",
        folderNameToken: root,
        mkdirFolderToken: "",
        headless: true,
        logQR: false,
        disableWelcome: true,
        updatesLog: false,
        disableGoogleAnalytics: true,
        autoClose: 120000,
        puppeteerOptions: {
          userDataDir: path.join(root, "browser"),
          ...(process.env.CHROME_PATH
            ? { executablePath: process.env.CHROME_PATH }
            : {}),
        },
        catchQR: (base64) => {
          this.qr = base64;
          this.status = "aguardando QR Code";
        },
        statusFind: (status) => {
          if (
            [
              "browserClose",
              "autocloseCalled",
              "disconnectedMobile",
              "serverClose",
              "deleteToken",
            ].includes(status)
          ) {
            this.status = "desconectado";
            this.qr = null;
          }
        },
        logger: defaultLogger,
      });
      this.client = client;
      this.status = "conectado";
      this.qr = null;
      let connectedAt = Math.floor(Date.now() / 1000);
      client.onStateChange((state) => {
        if (state === "CONNECTED") {
          connectedAt = Math.floor(Date.now() / 1000);
          this.status = "conectado";
          this.qr = null;
        } else this.status = `desconectado (${state})`;
      });
      client.onMessage((m) => {
        this.incoming = this.incoming
          .then(async () => {
            const answer = incomingAnswer(m);
            if (answer === null) return;
            let from = m.from;
            if (from.endsWith("@lid")) {
              try {
                const entry = await client.getPnLidEntry(from);
                from = entry?.phoneNumber?._serialized || "";
              } catch {
                return;
              }
            }
            if (!/^\d+@c\.us$/.test(from)) return;
            const id =
              typeof m.id === "string" ? m.id : (m.id as any)?._serialized;
            if (!id) return;
            try {
              await this.onText(
                id,
                from.replace("@c.us", ""),
                answer,
                !m.timestamp || m.timestamp < connectedAt,
              );
            } catch {
              console.error(
                "Falha ao persistir mensagem recebida; verificar pendências no painel.",
              );
            }
          })
          .catch(() => {
            console.error("Falha ao receber mensagem.");
          });
      });
    } catch {
      this.status = "falha de conexão";
      this.qr = null;
    } finally {
      this.connecting = false;
    }
  }
}
export class DemoWhatsApp implements Transport {
  status = "demonstração";
  qr = null;
  ready() {
    return true;
  }
  async send() {
    return "demo-" + crypto.randomUUID();
  }
  async connect() {}
}
