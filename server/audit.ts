import { appendFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { AuditEvent } from "./audit-types.js";
export class AuditTrail {
  private chain: Promise<unknown> = Promise.resolve();
  constructor(private file: string) {}
  async record(input: Omit<AuditEvent, "id" | "at">) {
    const event: AuditEvent = {
      ...input,
      id: randomUUID(),
      at: new Date().toISOString(),
    };
    const write = this.chain.then(async () => {
      await mkdir(path.dirname(this.file), { recursive: true, mode: 0o700 });
      await appendFile(this.file, JSON.stringify(event) + "\n", {
        mode: 0o600,
      });
    });
    this.chain = write.catch(() => {});
    await write;
    return event;
  }
  async list(
    filter: { surveyId?: string; payrollId?: string; limit?: number } = {},
  ) {
    await this.chain;
    let content: string;
    try {
      content = await readFile(this.file, "utf8");
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw e;
    }
    const events = content
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as AuditEvent);
    const payrollIds = new Set(
      events
        .filter((e) => e.surveyId === filter.surveyId && e.payrollId)
        .map((e) => e.payrollId),
    );
    const requestKeys = new Set(
      events
        .filter(
          (e) =>
            e.surveyId === filter.surveyId ||
            e.relatedSurveyId === filter.surveyId,
        )
        .map((e) => e.requestKey)
        .filter(Boolean),
    );
    return events
      .filter(
        (e) =>
          (!filter.payrollId || e.payrollId === filter.payrollId) &&
          (!filter.surveyId ||
            e.surveyId === filter.surveyId ||
            e.relatedSurveyId === filter.surveyId ||
            (!!e.requestKey && requestKeys.has(e.requestKey)) ||
            (!!e.payrollId && payrollIds.has(e.payrollId))),
      )
      .slice(-Math.min(filter.limit || 200, 10000))
      .reverse();
  }
}
