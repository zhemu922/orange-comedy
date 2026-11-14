import { NextResponse } from "next/server";
import { getProject } from "@/lib/database";
import { enqueueCreativePipeline } from "@/lib/pipeline";
import { isTextProviderConfigured } from "@/lib/agents";

export const runtime = "nodejs";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  if (!isTextProviderConfigured()) return NextResponse.json({ error: "尚未分配文本模型，已为你跳转到模型厂商配置。", code: "MODEL_NOT_ASSIGNED", kind: "text" }, { status: 409 });
  const { id } = await context.params;
  if (!getProject(id)) return NextResponse.json({ error: "项目不存在" }, { status: 404 });
  const jobId = enqueueCreativePipeline(id);
  return NextResponse.json({ jobId, mode: isTextProviderConfigured() ? "ai" : "demo" }, { status: 202 });
}
