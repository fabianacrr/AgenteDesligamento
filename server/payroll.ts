import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { GoogleAuth } from "google-auth-library";
import { phone, mask } from "./domain.js";
import type { AuditTrail } from "./audit.js";
import type { Organization } from "./organization.js";
import type { SurveyService } from "./survey.js";

export type PayrollPerson = Organization & {
  id: string;
  name: string;
  registration: string;
  sourceReason: string;
  sourceGroup: string;
  sourcePhone: string;
};
export type PayrollReview = {
  phone: string;
  communicated: boolean;
  validatedSector?: string;
  key: string;
  surveyId?: string;
  savedAt: string;
};
type Source = {
  values: string[][];
  spreadsheetId: string;
  sheetName: string;
  importedAt: string;
};
type QueueState = {
  people: PayrollPerson[];
  reviews: Record<string, PayrollReview>;
  importedAt?: string;
  spreadsheetId?: string;
  sheetName?: string;
  excluded: number;
};

// Accept both a real table and a CSV export pasted into a single Sheets cell column.
export function csvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [],
    value = "",
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"') {
      if (quoted && text[i + 1] === '"') {
        value += '"';
        i++;
      } else quoted = !quoted;
    } else if (char === "," && !quoted) {
      row.push(value);
      value = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && text[i + 1] === "\n") i++;
      row.push(value);
      rows.push(row);
      row = [];
      value = "";
    } else value += char;
  }
  if (quoted) throw Error("Planilha: CSV com aspas incompletas.");
  if (value || row.length) {
    row.push(value);
    rows.push(row);
  }
  return rows;
}
export function parsePayroll(values: string[][]) {
  const rows =
    values[0]?.length === 1 && values[0][0].includes(",")
      ? values.flatMap((row) => csvRows(row[0] || ""))
      : values;
  const headers =
    rows[0]?.map((value) =>
      value
        .replace(/^\uFEFF/, "")
        .trim()
        .toLowerCase(),
    ) ?? [];
  for (const key of [
    "matricula",
    "nome",
    "grupo_desligamento",
    "data_desligamento",
  ])
    if (!headers.includes(key))
      throw Error(`Planilha: coluna obrigatória ausente (${key}).`);
  const people = new Map<string, PayrollPerson>();
  let excluded = 0;
  for (const row of rows.slice(1)) {
    if (!row.some(Boolean)) continue;
    const get = (key: string) => (row[headers.indexOf(key)] || "").trim();
    const group = get("grupo_desligamento");
    const separationType =
      group === "Voluntário"
        ? "Pedido de demissão"
        : group === "Involuntário"
          ? "Desligamento pela empresa"
          : undefined;
    if (!separationType) {
      excluded++;
      continue;
    }
    const registration = get("matricula"),
      name = get("nome");
    const exitDate = get("data_desligamento");
    if (!registration || !name || !/^\d{4}-\d{2}-\d{2}$/.test(exitDate))
      throw Error(
        "Planilha: registro elegível sem matrícula, nome ou data de desligamento válida.",
      );
    const id = createHash("sha256")
      .update(
        JSON.stringify([
          registration,
          exitDate,
          get("numemp_ref"),
          get("codigo_estabelecimento"),
        ]),
      )
      .digest("hex")
      .slice(0, 32);
    let sourcePhone = "";
    try {
      sourcePhone = phone(get("telefones"));
    } catch {
      /* RH supplies a valid contact during validation. */
    }
    people.set(id, {
      id,
      name,
      registration,
      separationType,
      exitDate,
      hiredAt: get("data_admissao") || undefined,
      unit:
        get("nome_fantasia_ref") ||
        get("filial") ||
        get("estabelecimento") ||
        undefined,
      sector: get("departamento") || get("centro_custo") || undefined,
      sourceReason: get("motivo_desligamento"),
      sourceGroup: group,
      sourcePhone,
    });
  }
  return {
    people: [...people.values()].sort(
      (a, b) =>
        b.exitDate!.localeCompare(a.exitDate!) ||
        a.name.localeCompare(b.name, "pt-BR"),
    ),
    excluded,
  };
}
async function saveJson(file: string, data: unknown) {
  await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  await writeFile(file + ".tmp", JSON.stringify(data), { mode: 0o600 });
  await rename(file + ".tmp", file);
}
export class PayrollQueue {
  private state: QueueState = { people: [], reviews: {}, excluded: 0 };
  private chain: Promise<unknown> = Promise.resolve();
  constructor(
    private dir: string,
    private service: SurveyService,
    private audit?: AuditTrail,
  ) {}
  private get file() {
    return path.join(this.dir, "payroll-queue.json");
  }
  private get sourceFile() {
    return path.join(this.dir, "payroll-source.json");
  }
  private exclusive<T>(fn: () => Promise<T>): Promise<T> {
    const result = this.chain.then(fn);
    this.chain = result.catch(() => {});
    return result;
  }
  async init() {
    try {
      this.state = JSON.parse(await readFile(this.file, "utf8"));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    try {
      const source: Source = JSON.parse(
        await readFile(this.sourceFile, "utf8"),
      );
      this.state = {
        ...this.state,
        ...parsePayroll(source.values),
        importedAt: source.importedAt,
        spreadsheetId: source.spreadsheetId,
        sheetName: source.sheetName,
      };
      await saveJson(this.file, this.state);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  async analyticsRecords(): Promise<Organization[]> {
    await this.chain;
    return this.state.people.map((person) => {
      const validatedSector = this.state.reviews[person.id]?.validatedSector;
      return {
        unit: person.unit,
        region: person.region,
        sector: validatedSector || undefined,
        sectorValidated: !!validatedSector,
        separationType: person.separationType,
        hiredAt: person.hiredAt,
        exitDate: person.exitDate,
      };
    });
  }

  async list() {
    await this.chain;
    const surveys = await this.service.db.run(async (state) =>
      state.surveys.map((s) => ({ id: s.id, sendStatus: s.sendStatus })),
    );
    const events = (await this.audit?.list({ limit: 10000 })) ?? [];
    return {
      importedAt: this.state.importedAt,
      spreadsheetId: this.state.spreadsheetId,
      total: this.state.people.length,
      excluded: this.state.excluded,
      people: this.state.people.map((person) => {
        const review = this.state.reviews[person.id];
        const survey = surveys.find((s) => s.id === review?.surveyId);
        return {
          ...person,
          phone: review?.phone ?? person.sourcePhone,
          validatedSector: review?.validatedSector ?? "",
          communicated: review?.communicated ?? false,
          status: survey
            ? survey.sendStatus === "enviada"
              ? "enviada"
              : survey.sendStatus === "falha"
                ? "falha"
                : "incerto"
            : review
              ? "pendente"
              : "aguardando validação",
          surveyId: review?.surveyId,
          audit: events
            .filter((event) => event.payrollId === person.id)
            .slice(0, 30),
        };
      }),
    };
  }
  async sync() {
    return this.exclusive(async () => {
      const id = process.env.PAYROLL_SHEET_ID || this.state.spreadsheetId;
      if (!id) throw Error("Planilha da folha não configurada.");
      try {
        const auth = new GoogleAuth({
          scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"],
        });
        const client = await auth.getClient();
        const base = `https://sheets.googleapis.com/v4/spreadsheets/${id}`;
        const meta = await client.request<any>({
          url: base + "?fields=sheets.properties",
          timeout: 15000,
        });
        const tabs = meta.data.sheets.map((s: any) => s.properties);
        const tab =
          process.env.PAYROLL_SHEET_TAB ||
          this.state.sheetName ||
          (tabs.length === 1 ? tabs[0].title : undefined);
        if (!tab || !tabs.some((t: any) => t.title === tab)) throw Error("tab");
        if (
          (tabs.find((t: any) => t.title === tab)?.gridProperties?.rowCount ||
            0) > 20000
        )
          throw Error("Planilha excede o limite desta importação.");
        const range = `'${tab.replaceAll("'", "''")}'!A1:AB20000`;
        const response = await client.request<any>({
          url: base + "/values/" + encodeURIComponent(range),
          timeout: 15000,
        });
        const source: Source = {
          values: response.data.values ?? [],
          spreadsheetId: id,
          sheetName: tab,
          importedAt: new Date().toISOString(),
        };
        const parsed = parsePayroll(source.values);
        await saveJson(this.sourceFile, source);
        this.state = {
          ...this.state,
          ...parsed,
          importedAt: source.importedAt,
          spreadsheetId: id,
          sheetName: tab,
        };
        await saveJson(this.file, this.state);
      } catch {
        throw Error(
          "Planilha: não foi possível sincronizar. Confira a credencial Google, a permissão de leitura e a aba configurada. A importação anterior foi preservada.",
        );
      }
    });
  }
  async review(
    id: string,
    input: { phone: string; communicated: boolean; validatedSector?: string },
    send: boolean,
    account = "sistema",
  ) {
    return this.exclusive(async () => {
      const person = this.state.people.find((p) => p.id === id);
      if (!person) throw Error("Convite não encontrado na planilha.");
      const previous = this.state.reviews[id];
      // A repeated click returns the same survey, including uncertain/failed sends.
      if (previous?.surveyId && send) return { surveyId: previous.surveyId };
      const enteredSector = (
        input.validatedSector ??
        previous?.validatedSector ??
        ""
      )
        .trim()
        .replace(/\s+/g, " ");
      if (
        enteredSector &&
        (enteredSector.length < 2 || enteredSector.length > 120)
      )
        throw Error("Informe um setor validado com 2 a 120 caracteres.");
      // Reuse an existing spelling without inferring a department from the source.
      const sectorKey = (value: string) =>
        value
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .toLocaleLowerCase("pt-BR");
      const validatedSector =
        Object.values(this.state.reviews)
          .map((review) => review.validatedSector)
          .find(
            (value) => value && sectorKey(value) === sectorKey(enteredSector),
          ) || enteredSector;
      if (send && !input.communicated)
        throw Error(
          "Confirme que a pessoa já foi comunicada sobre o desligamento.",
        );
      const number = input.phone.trim() ? phone(input.phone) : "";
      if (send && !number) throw Error("Informe um número WhatsApp com DDD.");
      if (send && !validatedSector)
        throw Error("Informe o setor validado antes de enviar o convite.");
      if (send && (!person.unit || !person.separationType))
        throw Error(
          "Planilha: preencha unidade e tipo na origem antes de enviar.",
        );
      const review: PayrollReview = {
        phone: previous?.surveyId ? previous.phone : number,
        communicated: previous?.surveyId
          ? previous.communicated
          : input.communicated,
        validatedSector,
        surveyId: previous?.surveyId,
        key: previous?.key || randomUUID(),
        savedAt: new Date().toISOString(),
      };
      this.state.reviews[id] = review;
      await this.audit?.record({
        account,
        action: "validation",
        phase: "requested",
        payrollId: id,
        details: {
          phone: number ? mask(number) : "Não informado",
          communicated: review.communicated,
          validatedSector,
        },
      });
      await saveJson(this.file, this.state);
      await this.audit?.record({
        account,
        action: "validation",
        phase: "completed",
        payrollId: id,
        details: {
          phone: number ? mask(number) : "Não informado",
          communicated: review.communicated,
          validatedSector,
        },
      });
      if (!send) {
        if (review.surveyId) {
          await this.service.db.run(async (state, save) => {
            const survey = state.surveys.find(
              (item) => item.id === review.surveyId,
            );
            if (survey) {
              survey.sector = validatedSector || undefined;
              await save();
            }
          });
        }
        return { saved: true };
      }
      await this.audit?.record({
        account,
        action: "invitation",
        phase: "requested",
        payrollId: id,
        requestKey: review.key,
      });
      let survey;
      try {
        survey = await this.service.create(
          person.name,
          number,
          review.key,
          false,
          {
            unit: person.unit,
            sector: validatedSector,
            hiredAt: person.hiredAt,
            exitDate: person.exitDate,
            separationType: person.separationType,
          },
          account,
        );
      } catch (error) {
        await this.audit?.record({
          account,
          action: "invitation",
          phase: "failed",
          payrollId: id,
          requestKey: review.key,
        });
        throw error;
      }
      review.surveyId = survey.id;
      await saveJson(this.file, this.state);
      await this.audit?.record({
        account,
        action: "invitation",
        phase: "completed",
        payrollId: id,
        surveyId: survey.id,
        requestKey: review.key,
        details: { sendStatus: survey.sendStatus },
      });
      return { surveyId: survey.id, sendStatus: survey.sendStatus };
    });
  }
}
