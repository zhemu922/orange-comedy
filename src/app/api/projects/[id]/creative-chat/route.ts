import { NextResponse } from "next/server";
import { appendProjectChatMessage, getProject, listProjectChatMessages } from "@/lib/database";
import { callAgentWithTools } from "@/lib/agents";
import { getCreativeSkill } from "@/lib/skills";
import { getModelProfile } from "@/lib/model-settings";
import { recordErrorLog } from "@/lib/error-logs";

export const runtime = "nodejs";

type StreamEvent = { id: string; title: string; detail: string; status: "running" | "completed" | "failed"; toolName?: string };
type Emit = (event: string, payload: Record<string, unknown>) => void;

function createEventStream(run: (emit: Emit) => Promise<void>) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const emit: Emit = (event, payload) => {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`));
      };
      void run(emit).catch((error) => {
        try { emit("error", { error: error instanceof Error ? error.message : "AI 对话失败。" }); } catch { /* client disconnected */ }
      }).finally(() => {
        try { controller.close(); } catch { /* stream already cancelled */ }
      });
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const project = getProject(id);
  if (!project) return NextResponse.json({ error: "项目不存在" }, { status: 404 });
  const body = await request.json().catch(() => null) as { message?: unknown; history?: unknown } | null;
  const message = typeof body?.message === "string" ? body.message.trim().slice(0, 4000) : "";
  if (message.length < 2) return NextResponse.json({ error: "请先输入你想调整的内容。" }, { status: 400 });
  const model = getModelProfile("text");
  if (!model?.apiKey || !model.model) {
    const error = "尚未配置文本模型，请先接入并分配文本模型。";
    appendProjectChatMessage(id, { role: "user", text: message, metadata: null });
    appendProjectChatMessage(id, { role: "assistant", text: `这次没有完成：${error}`, metadata: null });
    return NextResponse.json({ error, code: "MODEL_NOT_ASSIGNED", kind: "text" }, { status: 409 });
  }
  const storedHistory = listProjectChatMessages(id);
  const history = storedHistory.slice(-12).map(({ role, text }) => ({ role, text }));
  appendProjectChatMessage(id, { role: "user", text: message, metadata: null });

  return createEventStream(async (emit) => {
    let activeStep: StreamEvent = { id: "project-context", title: "读取项目上下文", detail: "正在准备项目资料。", status: "running", toolName: "database.getProject" };
    const processSteps: StreamEvent[] = [];
    const step = (event: StreamEvent) => {
      activeStep = event;
      const existing = processSteps.findIndex((item) => item.id === event.id);
      if (existing < 0) processSteps.push(event);
      else processSteps[existing] = event;
      emit("step", event);
    };
    try {
      step({ id: "project-context", title: "读取项目上下文", detail: `已加载「${project.title}」的故事圣经、${project.episodes.length} 集分集线索和 ${project.characters.length} 位角色设定。`, status: "completed", toolName: "database.getProject" });
      step({ id: "skill-load", title: "加载故事架构 Skill", detail: "将项目事实与故事架构指令一起交给创作 Agent。", status: "running", toolName: "skills.getCreativeSkill" });
      const skill = getCreativeSkill("story-architecture");
      step({ id: "skill-load", title: "加载故事架构 Skill", detail: `本次实际使用：${skill.name} · ${skill.agent}${skill.source === "custom" ? "（自定义版本）" : "（内置版本）"}。`, status: "completed", toolName: "skills.getCreativeSkill" });

      const result = await callAgentWithTools<{ reply: string }>(skill.agent, `${skill.instructions}\n\n这是已建立项目中的创作讨论。结合项目的故事圣经、剧本、角色与分集线索，为用户做持续、可执行的二次创作。需要查证现实资料、近期题材趋势或用户提供了参考网址时，主动调用搜索/抓取工具并给出来源。不要静默改写数据库，也不要声称已经保存；把每次修改建议清楚地展示出来，说明受影响的集数/角色，引导用户在对应工作区确认或编辑。回复 JSON：{"reply":"面向用户的自然语言回复，放在第一字段以支持实时显示"}。`, {
        project: { title: project.title, direction: project.direction, genre: project.genre, tone: project.tone, visualStyle: project.visualStyle },
        storyBible: project.storyBible,
        episodes: project.episodes.map(({ number, title, hook, outline, foreshadowing, cliffhanger }) => ({ number, title, hook, outline, foreshadowing, cliffhanger })),
        characters: project.characters.map(({ name, role, motivation, visualDescription }) => ({ name, role, motivation, visualDescription })),
        history, message,
      }, model, {
        onModel: ({ round, action }) => step({ id: `model-request-${round}`, title: `文本模型 · 第 ${round} 轮`, detail: action === "started" ? `正在流式调用 ${model.name} · ${model.model}。` : "模型本轮已完成，检查是否需要资料工具或继续组织回复。", status: action === "started" ? "running" : "completed", toolName: "llm.chat.completions" }),
        onText: (text) => emit("delta", { text }),
        onResetText: () => emit("delta_reset", {}),
        onTool: (event) => emit("tool", event),
      });
      step({ id: "model-request", title: "请求文本模型", detail: `模型已返回，使用 ${model.name} · ${model.model}。`, status: "completed", toolName: "llm.chat.completions" });

      step({ id: "response-validation", title: "校验 AI 回复", detail: "检查模型 JSON 结构和可展示的回复文本。", status: "running", toolName: "creative-response.validate" });
      if (!result.reply?.trim()) throw new Error("AI 没有返回可显示的对话内容。");
      const reply = result.reply.trim();
      step({ id: "response-validation", title: "校验 AI 回复", detail: `回复校验通过，共 ${reply.length} 个字符；没有修改数据库。`, status: "completed", toolName: "creative-response.validate" });
      appendProjectChatMessage(id, { role: "assistant", text: reply, metadata: { processSteps } });
      emit("result", { result: { reply } });
      emit("done", {});
    } catch (error) {
      const messageText = error instanceof Error ? error.message : "AI 对话失败";
      recordErrorLog({ module: "项目创作对话", action: "creative-chat", error: messageText });
      step({ ...activeStep, detail: messageText, status: "failed" });
      appendProjectChatMessage(id, { role: "assistant", text: `这次没有完成：${messageText}`, metadata: { processSteps } });
      emit("error", { error: messageText });
    }
  });
}
