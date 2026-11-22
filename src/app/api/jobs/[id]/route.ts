import { authorizeApiRequest } from "@/lib/access-auth";
import { NextResponse } from "next/server";
import { getJobHeartbeat, getJobProgressSnapshot, reconcileStaleCreativeJob } from "@/lib/database";

export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const authResponse = authorizeApiRequest(_request);
  if (authResponse) return authResponse;
  const { id } = await context.params;
  if (new URL(_request.url).searchParams.get("view") === "progress") {
    const heartbeat = getJobHeartbeat(id);
    if (!heartbeat) return NextResponse.json({ error: "任务不存在" }, { status: 404 });
    if (
      heartbeat.kind === "creative" &&
      heartbeat.status === "running" &&
      Date.now() - Date.parse(heartbeat.updatedAt) > 120_000
    ) {
      reconcileStaleCreativeJob(id);
    }
    const snapshot = getJobProgressSnapshot(id);
    return snapshot
      ? NextResponse.json(snapshot)
      : NextResponse.json({ error: "任务不存在" }, { status: 404 });
  }
  const job = reconcileStaleCreativeJob(id);
  return job ? NextResponse.json(job) : NextResponse.json({ error: "任务不存在" }, { status: 404 });
}
