import { authorizeApiRequest } from "@/lib/access-auth";
import { NextResponse } from "next/server";
import { clearErrorLogs, listErrorLogs } from "@/lib/error-logs";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const authResponse = authorizeApiRequest(request);
  if (authResponse) return authResponse;
  return NextResponse.json({ logs: listErrorLogs(500) });
}

export async function DELETE(request: Request) {
  const authResponse = authorizeApiRequest(request);
  if (authResponse) return authResponse;
  clearErrorLogs();
  return NextResponse.json({ ok: true });
}
