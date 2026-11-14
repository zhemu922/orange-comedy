import { NextResponse } from "next/server";
import { getJob } from "@/lib/database";

export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const job = getJob(id);
  return job ? NextResponse.json(job) : NextResponse.json({ error: "任务不存在" }, { status: 404 });
}
