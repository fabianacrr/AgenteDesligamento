import {
  mkdir,
  writeFile,
  rename,
  unlink,
  readdir,
  readFile,
} from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
// Short-lived protected write-ahead inbox. Google Sheets remains the source of record.
// A failed Sheets write cannot cause an incoming reply to disappear on restart.
export class DurableInbox {
  private queue = Promise.resolve();
  private diskQueue = Promise.resolve();
  private pending = new Map<string, Promise<unknown>>();
  private lastAcceptedAt = 0;
  constructor(
    private dir: string,
    private consume: (
      id: string,
      phone: string,
      text: string,
      defer?: boolean,
    ) => Promise<unknown>,
  ) {}
  private serial<T>(fn: () => Promise<T>) {
    const p = this.queue.then(fn);
    this.queue = p.then(
      () => {},
      () => {},
    );
    return p;
  }
  private disk<T>(fn: () => Promise<T>) {
    const p = this.diskQueue.then(fn);
    this.diskQueue = p.then(
      () => {},
      () => {},
    );
    return p;
  }
  accept(id: string, phone: string, text: string, defer = false) {
    const existing = this.pending.get(id);
    if (existing) return existing;
    const file = path.join(
      this.dir,
      createHash("sha256").update(id).digest("hex") + ".json",
    );
    // Preserve arrival order even when several messages arrive in the same ms.
    const at = (this.lastAcceptedAt = Math.max(
      Date.now(),
      this.lastAcceptedAt + 1,
    ));
    // Disk writes must not wait for an earlier Sheets/AI/WhatsApp operation.
    const persisted = this.disk(async () => {
      await mkdir(this.dir, { recursive: true, mode: 0o700 });
      await writeFile(
        file + ".tmp",
        JSON.stringify({ id, phone, text, defer, at }),
        { mode: 0o600 },
      );
      await rename(file + ".tmp", file);
    });
    // Observe write failures immediately, even if processing is still queued.
    void persisted.catch(() => {});
    const processing = this.serial(async () => {
      await persisted;
      await this.consume(id, phone, text, defer);
      await this.disk(() => unlink(file));
    });
    const result = processing.finally(() => this.pending.delete(id));
    this.pending.set(id, result);
    return result;
  }
  private async entries() {
    let files: string[];
    try {
      files = await readdir(this.dir);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw e;
    }
    const records = await Promise.all(
      files
        .filter((f) => f.endsWith(".json"))
        .map(async (file) => ({
          file: path.join(this.dir, file),
          ...JSON.parse(await readFile(path.join(this.dir, file), "utf8")),
        })),
    );
    return records.sort((a, b) => a.at - b.at);
  }
  async count() {
    return (await this.disk(() => this.entries())).length;
  }
  retry(phone: string) {
    return this.serial(async () => {
      for (const e of await this.disk(() => this.entries())) {
        if (e.phone !== phone) continue;
        await this.consume(e.id, e.phone, e.text);
        await this.disk(() => unlink(e.file));
      }
    });
  }
}
