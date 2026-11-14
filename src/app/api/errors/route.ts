import { NextResponse } from "next/server";
import { clearErrorLogs, listErrorLogs } from "@/lib/error-logs";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json({ logs: listErrorLogs(500) });
}

export async function DELETE() {
  clearErrorLogs();
  return NextResponse.json({ ok: true });
}
