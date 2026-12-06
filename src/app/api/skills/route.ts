import { authorizeApiRequest } from "@/lib/access-auth";
import { NextResponse } from "next/server";
import {
  activateCreativeSkill,
  createCustomSkill,
  deleteCustomSkill,
  listCreativeSkills,
  updateCustomSkill,
} from "@/lib/skills";
import { creativeSkills } from "@/lib/skill-catalog";
import { recordErrorLog } from "@/lib/error-logs";
import { parseSkillsCommand } from "@/lib/request-validation";

export const runtime = "nodejs";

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
  const parsed = parseSkillsCommand(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const body = parsed.data;
  try {
    if (body.action === "create") {
      createCustomSkill({
        stageId: body.stageId,
        name: body.name,
        agent: body.agent,
        description: body.description,
        instructions: body.instructions,
      });
    } else if (body.action === "update") {
      updateCustomSkill(body.id, {
        stageId: body.stageId,
        name: body.name,
        agent: body.agent,
        description: body.description,
        instructions: body.instructions,
      });
    } else if (body.action === "activate") activateCreativeSkill(body.id);
    else deleteCustomSkill(body.id);
    return NextResponse.json({ skills: listCreativeSkills() });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Skill 操作失败";
    recordErrorLog({
      module: "Skill 管理",
      action: body.action,
      error: message,
    });
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
