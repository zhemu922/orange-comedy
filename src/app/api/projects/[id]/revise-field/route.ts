import { authorizeApiRequest } from "@/lib/access-auth";
import { callAgentWithTools, normalizeScript } from "@/lib/agents";
import { appendProjectChatMessage, getProject, listProjectChatMessages } from "@/lib/database";
import {
  creativeToolDefinitions,
  runCreativeTool,
  type CreativeToolProgressEvent,
} from "@/lib/creative-tools";
import { getModelProfile } from "@/lib/model-settings";
import { getCreativeSkill } from "@/lib/skills";
import { recordErrorLog } from "@/lib/error-logs";
import type { CharacterRecord, EpisodeRecord, ShotRecord, StoryBible } from "@/lib/types";

export const runtime = "nodejs";

const fieldSets = {
  storyBible: new Set<keyof StoryBible>([
    "logline",
    "world",
    "seasonArc",
    "visualContract",
    "audience",
  ]),
  episode: new Set<keyof EpisodeRecord>([
    "title",
    "hook",
    "outline",
    "foreshadowing",
    "cliffhanger",
    "script",
  ]),
  character: new Set<keyof CharacterRecord>([
    "name",
    "role",
    "age",
    "description",
    "personality",
    "motivation",
    "visualDescription",
    "turnaroundPrompt",
    "voice",
    "palette",
    "costume",
    "negativePrompt",
  ]),
  shot: new Set<keyof ShotRecord>([
    "sceneTitle",
    "description",
    "action",
    "composition",
    "camera",
    "dialogue",
    "sound",
    "imagePrompt",
    "videoPrompt",
    "duration",
  ]),
};

type AssetKind = keyof typeof fieldSets;
type ProcessStep = {
  id: string;
  title: string;
  detail: string;
  status: "running" | "completed" | "failed";
  toolName?: string;
};
type Emit = (event: string, payload: Record<string, unknown>) => void;

function skillFor(kind: AssetKind, field: string) {
  if (kind === "storyBible") return getCreativeSkill("story-architecture");
  if (kind === "episode")
    return field === "script"
      ? getCreativeSkill("screenwriting")
      : getCreativeSkill("story-architecture");
  if (kind === "character") return getCreativeSkill("character-design");
  return getCreativeSkill("storyboard");
}

function createEventStream(run: (emit: Emit) => Promise<void>) {
  const encoder = new TextEncoder();
  let disconnected = false;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const emit: Emit = (event, payload) => {
        if (disconnected) return;
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`),
          );
        } catch {
          disconnected = true;
        }
      };
      void run(emit)
        .catch((error) => {
          try {
            emit("error", { error: error instanceof Error ? error.message : "AI 字段调整失败。" });
          } catch {
            /* client disconnected */
          }
        })
        .finally(() => {
          if (!disconnected)
            try {
              controller.close();
            } catch {
              /* stream already cancelled */
            }
        });
    },
    cancel() {
      disconnected = true;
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
  const authResponse = authorizeApiRequest(request);
  if (authResponse) return authResponse;
  const { id } = await context.params;
  const project = getProject(id);
  if (!project) return Response.json({ error: "项目不存在。" }, { status: 404 });

  const body = (await request.json().catch(() => null)) as {
    kind?: unknown;
    assetId?: unknown;
    field?: unknown;
    currentValue?: unknown;
    instruction?: unknown;
    retry?: unknown;
  } | null;
  const kind =
    typeof body?.kind === "string" && Object.hasOwn(fieldSets, body.kind)
      ? (body.kind as AssetKind)
      : null;
  const field = typeof body?.field === "string" ? body.field : "";
  const assetId = typeof body?.assetId === "string" ? body.assetId : "";
  const instruction = typeof body?.instruction === "string" ? body.instruction.trim() : "";
  const currentValue = typeof body?.currentValue === "string" ? body.currentValue : "";
  if (!kind || !fieldSets[kind].has(field as never))
    return Response.json({ error: "请选择一个可调整的内容字段。" }, { status: 400 });
  if (instruction.length < 4 || instruction.length > 4_000)
    return Response.json({ error: "请写下具体调整要求（4–4000 字）。" }, { status: 400 });
  const maxLength =
    kind === "episode"
      ? field === "script"
        ? 100_000
        : 8_000
      : kind === "storyBible"
        ? field === "logline" || field === "visualContract"
          ? 4_000
          : field === "audience"
            ? 1_000
            : 8_000
        : 5_000;
  if (currentValue.length > maxLength)
    return Response.json({ error: `当前内容超过 ${maxLength} 字符限制。` }, { status: 400 });

  const episode =
    kind === "episode" ? project.episodes.find((item) => item.id === assetId) : undefined;
  const character =
    kind === "character" ? project.characters.find((item) => item.id === assetId) : undefined;
  const shot = kind === "shot" ? project.shots.find((item) => item.id === assetId) : undefined;
  if (
    (kind === "episode" && !episode) ||
    (kind === "character" && !character) ||
    (kind === "shot" && !shot) ||
    (kind === "storyBible" && assetId !== id)
  ) {
    return Response.json({ error: "所选内容已不存在或不属于当前项目。" }, { status: 404 });
  }
  const target = `${kind}:${assetId}:${field}`;
  const model = getModelProfile("text");
  if (!model?.apiKey || !model.model) {
    appendProjectChatMessage(id, { role: "user", text: instruction, metadata: { target } });
    appendProjectChatMessage(id, {
      role: "assistant",
      text: "这次没有生成修改稿：尚未配置文本模型。",
      metadata: { target, quickReplies: ["重试本轮"] },
    });
    return Response.json(
      { error: "尚未配置文本模型。", code: "MODEL_NOT_ASSIGNED", kind: "text" },
      { status: 409 },
    );
  }
  let relatedMessages = listProjectChatMessages(id).filter(
    (message) => message.metadata?.target === target,
  );
  let retryingFailedTurn = false;
  if (
    body?.retry === true &&
    relatedMessages.at(-1)?.role === "assistant" &&
    relatedMessages.at(-1)?.text.startsWith("这次没有生成修改稿：")
  ) {
    let previousUserIndex = -1;
    for (let index = relatedMessages.length - 2; index >= 0; index--) {
      if (relatedMessages[index].role === "user") {
        previousUserIndex = index;
        break;
      }
    }
    retryingFailedTurn =
      previousUserIndex >= 0 && relatedMessages[previousUserIndex].text === instruction;
    if (retryingFailedTurn)
      relatedMessages = relatedMessages.filter(
        (_, index) => index !== relatedMessages.length - 1 && index !== previousUserIndex,
      );
  }
  if (!retryingFailedTurn)
    appendProjectChatMessage(id, { role: "user", text: instruction, metadata: { target } });
  const skill = skillFor(kind, field);
  const relatedEpisode = shot
    ? project.episodes.find((item) => item.id === shot.episodeId)
    : undefined;
  const contextData = {
    project: {
      title: project.title,
      direction: project.direction,
      genre: project.genre,
      tone: project.tone,
      visualStyle: project.visualStyle,
      targetDuration: project.targetDuration,
    },
    creativeBrief: project.creativeBrief,
    storyBible: project.storyBible,
    episode: episode
      ? {
          number: episode.number,
          title: episode.title,
          hook: episode.hook,
          outline: episode.outline,
          foreshadowing: episode.foreshadowing,
          cliffhanger: episode.cliffhanger,
          ...(field === "script" ? { script: episode.script } : {}),
        }
      : relatedEpisode
        ? {
            number: relatedEpisode.number,
            title: relatedEpisode.title,
            hook: relatedEpisode.hook,
            outline: relatedEpisode.outline,
            script: relatedEpisode.script,
          }
        : null,
    character: character
      ? {
          name: character.name,
          role: character.role,
          age: character.age,
          description: character.description,
          personality: character.personality,
          motivation: character.motivation,
          visualDescription: character.visualDescription,
          turnaroundPrompt: character.turnaroundPrompt,
          voice: character.voice,
          palette: character.palette,
          costume: character.costume,
          negativePrompt: character.negativePrompt,
        }
      : null,
    shot: shot
      ? {
          sceneTitle: shot.sceneTitle,
          description: shot.description,
          action: shot.action,
          composition: shot.composition,
          camera: shot.camera,
          dialogue: shot.dialogue,
          sound: shot.sound,
          imagePrompt: shot.imagePrompt,
          videoPrompt: shot.videoPrompt,
          duration: shot.duration,
        }
      : null,
    currentField: { field, value: currentValue },
    userInstruction: instruction,
    recentRelatedConversation: relatedMessages
      .filter(
        (message) =>
          !message.text.startsWith("这次没有生成修改稿：") && message.text !== instruction,
      )
      .slice(-8)
      .map(({ role, text }) => ({ role, text })),
  };

  return createEventStream(async (emit) => {
    let activeStep: ProcessStep = {
      id: "selected-field",
      title: "读取选中内容",
      detail: `${kind} · ${field}`,
      status: "running",
      toolName: "database.getProject",
    };
    const processSteps: ProcessStep[] = [];
    const step = (event: ProcessStep) => {
      activeStep = event;
      const index = processSteps.findIndex((item) => item.id === event.id);
      if (index < 0) processSteps.push(event);
      else processSteps[index] = event;
      emit("step", event);
    };
    const reportTool = (event: CreativeToolProgressEvent) => {
      const labels: Record<string, string> = {
        web_search: "联网搜索",
        search_trending_content: "搜索热门选题",
        fetch_webpage: "读取网页",
        fetchBaiduRealtimeHotList: "读取百度实时榜",
      };
      const toolStep: ProcessStep = {
        id: event.id,
        title: labels[event.name] ?? event.name,
        detail: event.detail,
        status: event.action === "started" ? "running" : event.action,
        toolName: event.name,
      };
      const index = processSteps.findIndex((item) => item.id === event.id);
      if (index < 0) processSteps.push(toolStep);
      else processSteps[index] = toolStep;
      emit("tool", event);
    };
    try {
      emit("intent", { agentLabel: skill.name });
      step({
        ...activeStep,
        detail: `已载入「${project.title}」及相关内容，可按要求只修改当前字段。`,
        status: "completed",
      });
      step({
        id: "skill-load",
        title: "加载对应创作 Skill",
        detail: "正在读取当前字段对应的创作规范。",
        status: "running",
        toolName: "skills.getCreativeSkill",
      });
      step({
        id: "skill-load",
        title: "加载对应创作 Skill",
        detail: `本次实际使用：${skill.name} · ${skill.agent}${skill.source === "custom" ? "（自定义版本）" : "（内置版本）"}。`,
        status: "completed",
        toolName: "skills.getCreativeSkill",
      });
      const durationField = kind === "shot" && field === "duration";
      const scriptField = kind === "episode" && field === "script";
      const instructionText = `${skill.instructions}\n\n你正在为创作者调整已选中的单独字段。只修改 input.currentField.field 这一项，遵循项目已确认的事实、人物设定和制作约束；保留未要求改动的含义，避免扩展到其他字段。可参考 input.recentRelatedConversation 中针对同一字段的对话。按照 input.userInstruction 执行。${durationField ? "这是镜头时长字段：candidate 必须只返回 2–15 之间的整数秒数，不要写单位。" : ""}${scriptField ? `这是完整单集剧本字段，必须使用短视频时间轴格式：每段写“【起始秒–结束秒】”，从 0 秒开始，前后段首尾相接，最后结束在 ${project.targetDuration} 秒；每段写具体画面 / 动作、对白 / 旁白、声音 / 字幕。` : ""}只返回 JSON：{"candidate":"该字段完整的新文本","notes":"简短说明做了什么调整"}。candidate 不能包含字段名、Markdown 围栏或解释。`;
      const result = await callAgentWithTools<{ candidate: string; notes?: string }>(
        skill.agent,
        instructionText,
        contextData,
        model,
        {
          tools: creativeToolDefinitions,
          executeTool: async (name, args, onProgress) =>
            runCreativeTool(name, args, onProgress ?? reportTool),
          onReconnect: ({ attempt, maxAttempts, reason }) =>
            step({
              id: "model-reconnect",
              title: "恢复模型连接",
              detail: `${reason}；正在自动重试（${attempt}/${maxAttempts}）。`,
              status: "running",
              toolName: "llm.chat.completions",
            }),
          onModel: ({ round, action }) => {
            if (
              action === "started" &&
              processSteps.some(
                (item) => item.id === "model-reconnect" && item.status === "running",
              )
            )
              step({
                id: "model-reconnect",
                title: "恢复模型连接",
                detail: "已恢复连接，继续本轮模型请求。",
                status: "completed",
                toolName: "llm.chat.completions",
              });
            step({
              id: `model-request-${round}`,
              title: `文本模型 · 第 ${round} 轮`,
              detail:
                action === "started"
                  ? `正在流式调用 ${model.name} · ${model.model}。`
                  : "模型本轮已完成，检查是否需要资料工具或继续组织修改稿。",
              status: action === "started" ? "running" : "completed",
              toolName: "llm.chat.completions",
            });
          },
          onTool: reportTool,
          onText: (text) => emit("delta", { text }),
          onResetText: () => emit("delta_reset", {}),
        },
      );
      step({
        id: "response-validation",
        title: "校验修改候选",
        detail: "正在检查字段内容与制作约束。",
        status: "running",
        toolName: "creative-response.validate",
      });
      if (typeof result.candidate !== "string" || result.candidate.trim().length < 1)
        throw new Error("模型没有返回可用的修改稿。");
      const candidate = scriptField
        ? normalizeScript(result.candidate, project.targetDuration)
        : result.candidate.trim();
      if (candidate.length > maxLength)
        throw new Error(`AI 修改稿超过 ${maxLength} 字符，未保存。请缩短要求后重试。`);
      if (
        durationField &&
        (!/^\d+$/.test(candidate) || Number(candidate) < 2 || Number(candidate) > 15)
      )
        throw new Error("AI 返回的镜头时长无效，请重新生成 2–15 秒的整数时长。");
      const notes =
        typeof result.notes === "string" ? result.notes : "已生成这一个字段的候选修改稿。";
      step({
        id: "response-validation",
        title: "校验修改候选",
        detail: `候选稿已生成（${candidate.length} 字符），尚未保存到项目。`,
        status: "completed",
        toolName: "creative-response.validate",
      });
      appendProjectChatMessage(id, {
        role: "assistant",
        text: notes,
        metadata: {
          target,
          candidate,
          candidateField: field,
          candidateNotes: notes,
          processSteps,
          agentLabel: skill.name,
        },
      });
      emit("result", { result: { candidate, notes, agentLabel: skill.name } });
      emit("done", {});
    } catch (error) {
      const message = error instanceof Error ? error.message : "AI 字段调整失败。";
      step({ ...activeStep, detail: message, status: "failed" });
      appendProjectChatMessage(id, {
        role: "assistant",
        text: `这次没有生成修改稿：${message}`,
        metadata: { target, processSteps, quickReplies: ["重试本轮"] },
      });
      recordErrorLog({ module: "项目内容编辑", action: "revise-field", error: message });
      emit("error", { error: message });
    }
  });
}
