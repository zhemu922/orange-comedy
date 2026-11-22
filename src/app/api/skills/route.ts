import { authorizeApiRequest } from "@/lib/access-auth";
import { NextResponse } from "next/server";
import {
  activateCreativeSkill,
  createCustomSkill,
  deleteCustomSkill,
  listCreativeSkills,
  updateCustomSkill,
} from "@/lib/skills";
import { creativeSkills, type CreativeSkillId } from "@/lib/skill-catalog";
import { recordErrorLog } from "@/lib/error-logs";

export const runtime = "nodejs";

const field = (value: unknown, name: string, max: number): string => {
  if (typeof value !== "string") throw new Error(`${name}不能为空。`);
  const result = value.trim();
  if (!result || result.length > max) throw new Error(`${name}长度需为 1–${max} 个字符。`);
  return result;
};

function skillInput(body: Record<string, unknown>) {
  const stageId = field(body.stageId, "所属模块", 64);
  if (!creativeSkills.some((stage) => stage.id === stageId))
    throw new Error("请选择有效的工作流模块。");
  return {
    stageId: stageId as CreativeSkillId,
    name: field(body.name, "Skill 名称", 60),
    agent: field(body.agent, "角色名称", 60),
    description: field(body.description, "功能说明", 240),
    instructions: field(body.instructions, "指令内容", 20_000),
  };
}

export async function GET(request: Request) {
  const authResponse = authorizeApiRequest(request);
  if (authResponse) return authResponse;
  return NextResponse.json({
    skills: listCreativeSkills(),
    stages: creativeSkills.map(({ id, name, agent, description }) => ({
      id,
      name,
      agent,
      description,
    })),
  });
}

export async function POST(request: Request) {
  const authResponse = authorizeApiRequest(request);
  if (authResponse) return authResponse;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.action !== "string")
    return NextResponse.json({ error: "请求内容不完整。" }, { status: 400 });
  try {
    if (body.action === "create") createCustomSkill(skillInput(body));
    else if (body.action === "update")
      updateCustomSkill(field(body.id, "Skill", 120), skillInput(body));
    else if (body.action === "activate") activateCreativeSkill(field(body.id, "Skill", 120));
    else if (body.action === "delete") deleteCustomSkill(field(body.id, "Skill", 120));
    else return NextResponse.json({ error: "不支持的 Skill 操作。" }, { status: 400 });
    return NextResponse.json({ skills: listCreativeSkills() });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Skill 操作失败";
    recordErrorLog({
      module: "Skill 管理",
      action: typeof body.action === "string" ? body.action : "unknown",
      error: message,
    });
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
