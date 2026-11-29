import "server-only";

import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { initializeDatabaseSchema } from "./database-schema";

const dataDir = resolve(
  /*turbopackIgnore: true*/ process.env.ORANGECOMEDY_DATA_DIR ??
    join(/*turbopackIgnore: true*/ process.cwd(), "data"),
);
mkdirSync(dataDir, { recursive: true });
mkdirSync(join(dataDir, "generated"), { recursive: true });

type DbGlobal = typeof globalThis & { __orangeComedyDb?: Database.Database };
const globalDb = globalThis as DbGlobal;

export const db = globalDb.__orangeComedyDb ?? new Database(join(dataDir, "orange-comedy.sqlite"));
globalDb.__orangeComedyDb = db;
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
initializeDatabaseSchema(db);

export function getDataDirectory(): string {
  return dataDir;
}

export function getGeneratedDirectory(): string {
  return join(dataDir, "generated");
}

export function safeMediaPath(relativePath: string): string {
  const root = join(dataDir, "generated");
  const absolute = resolve(root, relativePath);
  const rootPrefix = root.endsWith(sep) ? root : root + sep;
  if (absolute !== root && !absolute.startsWith(rootPrefix)) throw new Error("无效的媒体路径");
  mkdirSync(dirname(absolute), { recursive: true });
  return absolute;
}
