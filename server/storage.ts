import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { GoogleAuth } from "google-auth-library";
import { emptyState, type State } from "./domain.js";
import {
  surveyHeaders,
  messageHeaders,
  surveyCells,
  messageCells,
  surveyColumnEnd,
  messageColumnEnd,
} from "./sheet-columns.js";
export interface Storage {
  read(): Promise<State>;
  write(state: State): Promise<void>;
}
export class FileStorage implements Storage {
  constructor(private file: string) {}
  async read() {
    try {
      return JSON.parse(await readFile(this.file, "utf8")) as State;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return emptyState();
      throw e;
    }
  }
  async write(s: State) {
    await mkdir(path.dirname(this.file), { recursive: true, mode: 0o700 });
    await writeFile(this.file + ".tmp", JSON.stringify(s), { mode: 0o600 });
    await rename(this.file + ".tmp", this.file);
  }
}
// One writer, one backend. Rows are resolved by ID on every write, never cached row numbers.
export class SheetsStorage implements Storage {
  private auth = new GoogleAuth({
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
  constructor(private id: string) {}
  private async request(suffix: string, body?: unknown) {
    let client;
    try {
      client = await this.auth.getClient();
    } catch {
      throw new Error(
        "Acesso Google não configurado. Forneça uma credencial autorizada para gravar na planilha.",
      );
    }
    for (let attempt = 0; ; attempt++) {
      try {
        const r = await client.request({
          url: `https://sheets.googleapis.com/v4/spreadsheets/${this.id}${suffix}`,
          method: body ? "POST" : "GET",
          data: body,
          retry: false,
          timeout: 15000,
        });
        return r.data as any;
      } catch (e) {
        const status = (e as any).response?.status;
        if (status === 401)
          throw new Error("Credencial Google recusada ou expirada.");
        if (status === 403)
          throw new Error(
            "Sem permissão no Google Sheets. Habilite a API e compartilhe a planilha com a conta autorizada como Editor.",
          );
        if (status === 404)
          throw new Error(
            "Planilha não encontrada ou sem acesso. Confira GOOGLE_SHEET_ID e o compartilhamento.",
          );
        if (attempt >= 3 || !(status === 429 || status >= 500))
          throw new Error("Falha no Google Sheets. Tente novamente.");
        await new Promise((r) =>
          setTimeout(r, 400 * 2 ** attempt + Math.random() * 200),
        );
      }
    }
  }
  async connectionInfo() {
    const meta = await this.request(
      "?fields=spreadsheetId,properties(title),sheets(properties(sheetId,title))",
    );
    return { spreadsheetId: meta.spreadsheetId, title: meta.properties?.title };
  }
  async init() {
    const meta = await this.request("");
    const titles = meta.sheets.map((s: any) => s.properties.title);
    const missing = ["Pesquisas", "Mensagens", "Configuracoes"].filter(
      (t) => !titles.includes(t),
    );
    if (missing.length)
      await this.request(":batchUpdate", {
        requests: missing.map((title) => ({
          addSheet: { properties: { title } },
        })),
      });
    // Prepare headers and readable projections, including legacy A:B records.
    // Runs under the backend's single-instance lock, without sending WhatsApp messages.
    await this.write(await this.read());
    const prepared = missing.length ? await this.request("") : meta;
    const formatting: unknown[] = [];
    for (const entry of prepared.sheets) {
      const { sheetId, title } = entry.properties;
      if (!["Pesquisas", "Mensagens"].includes(title) || sheetId === undefined)
        continue;
      const columns =
        title === "Pesquisas" ? surveyHeaders.length : messageHeaders.length;
      formatting.push(
        {
          updateSheetProperties: {
            properties: { sheetId, gridProperties: { frozenRowCount: 1 } },
            fields: "gridProperties.frozenRowCount",
          },
        },
        {
          updateDimensionProperties: {
            range: {
              sheetId,
              dimension: "COLUMNS",
              startIndex: 1,
              endIndex: 2,
            },
            properties: { hiddenByUser: true },
            fields: "hiddenByUser",
          },
        },
        {
          repeatCell: {
            range: {
              sheetId,
              startRowIndex: 0,
              endRowIndex: 1,
              endColumnIndex: columns,
            },
            cell: {
              userEnteredFormat: {
                backgroundColor: { red: 0.89, green: 0.02, blue: 0.07 },
                textFormat: {
                  bold: true,
                  foregroundColor: { red: 1, green: 1, blue: 1 },
                },
                wrapStrategy: "WRAP",
              },
            },
            fields: "userEnteredFormat",
          },
        },
      );
    }
    if (formatting.length)
      await this.request(":batchUpdate", { requests: formatting });
  }
  private async rows() {
    const r = await this.request(
      `/values:batchGet?ranges=Pesquisas!A:${surveyColumnEnd}&ranges=Mensagens!A:${messageColumnEnd}&ranges=Configuracoes!A:B`,
    );
    const rows = r.valueRanges.map((v: any) => v.values || []) as string[][][];
    for (let index = 0; index < 2; index++) {
      const header = rows[index]?.[0];
      if (header?.length && (header[0] !== "id" || header[1] !== "dados_json"))
        throw new Error(
          "Formato incompatível nas abas Pesquisas/Mensagens. Nenhum registro foi sobrescrito.",
        );
    }
    return rows;
  }
  async read() {
    const [s, m, c] = await this.rows();
    return {
      surveys: s
        .filter((r) => r[0] && r[1] && r[0] !== "id")
        .map((r) => JSON.parse(r[1])),
      messages: m
        .filter((r) => r[0] && r[1] && r[0] !== "id")
        .map((r) => JSON.parse(r[1])),
      companyOpening:
        c.find((r) => r[0] === "companyOpening")?.[1] || undefined,
      companyQuestionPrompts: c.find(
        (r) => r[0] === "companyQuestionPrompts",
      )?.[1]
        ? JSON.parse(c.find((r) => r[0] === "companyQuestionPrompts")![1])
        : undefined,
      questionPrompts: c.find((r) => r[0] === "questionPrompts")?.[1]
        ? JSON.parse(c.find((r) => r[0] === "questionPrompts")![1])
        : undefined,
      surveyContent: c.find((r) => r[0] === "surveyContent")?.[1]
        ? JSON.parse(c.find((r) => r[0] === "surveyContent")![1])
        : undefined,
      opening: c.find((r) => r[0] === "opening")?.[1] || emptyState().opening,
    } as State;
  }
  async write(state: State) {
    const rows = await this.rows();
    const data: any[] = [];
    const tabs = [
      {
        tab: "Pesquisas",
        end: surveyColumnEnd,
        headers: surveyHeaders,
        cells: state.surveys.map(surveyCells),
      },
      {
        tab: "Mensagens",
        end: messageColumnEnd,
        headers: messageHeaders,
        cells: state.messages.map((e) => messageCells(e, state)),
      },
    ];
    for (const [i, spec] of tabs.entries()) {
      const old = rows[i];
      if (JSON.stringify(old[0]) !== JSON.stringify(spec.headers))
        data.push({
          range: `${spec.tab}!A1:${spec.end}1`,
          values: [spec.headers],
        });
      let next = Math.max(old.length + 1, 2);
      for (const cells of spec.cells) {
        const index = old.findIndex((r) => r[0] === cells[0]);
        const previous =
          index < 0
            ? []
            : Array.from({ length: cells.length }, (_, i) =>
                String(old[index][i] ?? ""),
              );
        if (index >= 0 && JSON.stringify(previous) === JSON.stringify(cells))
          continue;
        const row = index >= 0 ? index + 1 : next++;
        data.push({
          range: `${spec.tab}!A${row}:${spec.end}${row}`,
          values: [cells],
        });
      }
    }
    let nextConfigRow = rows[2].length + 1;
    for (const [key, value] of [
      ["opening", state.opening],
      ...(state.companyOpening
        ? [["companyOpening", state.companyOpening]]
        : []),
      ...(state.companyQuestionPrompts
        ? [
            [
              "companyQuestionPrompts",
              JSON.stringify(state.companyQuestionPrompts),
            ],
          ]
        : []),
      ...(state.surveyContent
        ? [["surveyContent", JSON.stringify(state.surveyContent)]]
        : []),
      ...(state.questionPrompts
        ? [["questionPrompts", JSON.stringify(state.questionPrompts)]]
        : []),
    ]) {
      const index = rows[2].findIndex((r) => r[0] === key);
      const row = index < 0 ? nextConfigRow++ : index + 1;
      data.push({
        range: `Configuracoes!A${row}:B${row}`,
        values: [[key, value]],
      });
    }
    // RAW prevents spreadsheet formula injection in user input.
    await this.request("/values:batchUpdate", {
      valueInputOption: "RAW",
      data,
    });
  }
}
export class Database {
  private queue = Promise.resolve();
  constructor(public storage: Storage) {}
  run<T>(fn: (s: State, save: () => Promise<void>) => Promise<T>): Promise<T> {
    const result = this.queue.then(async () => {
      const state = await this.storage.read();
      return fn(state, () => this.storage.write(state));
    });
    this.queue = result.then(
      () => {},
      () => {},
    );
    return result;
  }
}
