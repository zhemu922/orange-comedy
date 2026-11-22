import "server-only";

import { randomUUID } from "node:crypto";
import { db } from "./database";
import type { ErrorLogRecord } from "./types";

type ErrorLogInput = { module: string; action: string; error: unknown; statusCode?: number | null };

function safeMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? "未知错误");
  return (
    raw
      .replace(/\bBearer\s+[^\s,;"']+/gi, "Bearer [已隐藏]")
      .replace(
        /((?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|password|authorization)\s*["']?\s*[:=]\s*["']?)[^\s,;"'}]+/gi,
        "$1[已隐藏]",
      )
      .replace(
        /\b(?:sk-(?:ant-api\d+-|ant-|or-v1-)?|AIza|ghp_|github_pat_|xox[baprs]-)[A-Za-z0-9_-]{12,}/gi,
        "[已隐藏密钥]",
      )
      .replace(/(https?:\/\/)[^/@\s]+:[^/@\s]+@/gi, "$1[已隐藏]@")
      .replace(/[\r\n\t]+/g, " ")
      .trim()
      .slice(0, 1200) || "未提供错误详情"
  );
}

function parseStatusCode(message: string): number | null {
  const match = message.match(/HTTP\s*(\d{3})|[（(](\d{3})[）)]|返回\s*(\d{3})/i);
  const code = match?.[1] ?? match?.[2] ?? match?.[3];
  return code ? Number(code) : null;
}

export function recordErrorLog(input: ErrorLogInput): void {
  try {
    const message = safeMessage(input.error);
    const statusCode = input.statusCode ?? parseStatusCode(message);
    db.prepare(
      "INSERT INTO error_logs (id, created_at, module, action, status_code, message) VALUES (?, ?, ?, ?, ?, ?)",
    ).run(
      randomUUID(),
      new Date().toISOString(),
      input.module.slice(0, 80),
      input.action.slice(0, 100),
      statusCode,
      message,
    );
    db.prepare(
      "DELETE FROM error_logs WHERE id NOT IN (SELECT id FROM error_logs ORDER BY created_at DESC LIMIT 500)",
    ).run();
  } catch {
    // Logging should never replace the original application error.
  }
}

export function listErrorLogs(limit = 200): ErrorLogRecord[] {
  const rows = db
    .prepare(
      "SELECT id, created_at, module, action, status_code, message FROM error_logs ORDER BY created_at DESC LIMIT ?",
    )
    .all(Math.min(500, Math.max(1, Math.trunc(limit)))) as Array<Record<string, unknown>>;
  return rows.map((row) => ({
    id: String(row.id),
    createdAt: String(row.created_at),
    module: String(row.module),
    action: String(row.action),
    statusCode: row.status_code == null ? null : Number(row.status_code),
    message: String(row.message),
  }));
}

export function clearErrorLogs(): void {
  db.prepare("DELETE FROM error_logs").run();
}
