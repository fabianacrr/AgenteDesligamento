import path from "node:path";
import { FileStorage, SheetsStorage, type Storage } from "./storage.js";

export type AppMode = "demo" | "local" | "real";

export function appMode(value: string | undefined): AppMode {
  if (value !== "demo" && value !== "local" && value !== "real")
    throw Error("Configure APP_MODE=demo, local ou real.");
  return value;
}

export async function runtimeStorage(
  mode: AppMode,
  dir: string,
  sheetId?: string,
): Promise<Storage> {
  if (mode !== "real")
    return new FileStorage(
      path.join(dir, mode === "demo" ? "demo.json" : "local-tests.json"),
    );
  if (!sheetId) throw Error("Configure GOOGLE_SHEET_ID.");
  const storage = new SheetsStorage(sheetId);
  await storage.init();
  return storage;
}
