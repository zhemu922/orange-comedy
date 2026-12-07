import { callAgentWithTools } from "@/lib/agents";
import { shouldEnableResearchTools } from "@/lib/creative-chat-intent";
import {
  appendResearchSourceMarkers,
  assistantRequestsConfirmation,
  formatCreativeToolResearch,
  isRecord,
  makeCreationValues,
  mergeResearchData,
  normalizeCreativeBrief,
  parseEpisodeDuration,
  type CreationDraft,
  type CreationValues,
} from "@/lib/creative-chat-normalizers";
import {
  creativeToolDefinitions,
  runCreativeTool,
  type CreativeToolProgressEvent,
} from "@/lib/creative-tools";
import {
  attachCreationSessionToProject,
  createProjectFromCreationSession,
  getProject,
  listProjectJobs,
  saveCreationSession,
} from "@/lib/database";
import { recordErrorLog } from "@/lib/error-logs";
import { getModelProfile } from "@/lib/model-settings";
import { enqueueCreativePipeline } from "@/lib/pipeline";
import { MAX_EPISODE_DURATION_SECONDS, clampEpisodeDuration } from "@/lib/production-limits";
import { creationConversationInstructions } from "@/lib/prompts/creative-conversation";
import { resolveMatchedSkill } from "@/lib/skills";
import { createBilledEventStream } from "@/lib/billed-event-stream";
import { createEventStream } from "@/lib/sse";
import type {
  CreativeConversationMemory,
  CreativeResearchData,
  ProjectChatRecord,
} from "@/lib/types";
import { NextResponse } from "next/server";
import "server-only";

import type { CreationConversationInput } from "@/lib/request-validation";
import { prepareCreationContext } from "./creation-context";
import { mergeCreationDraft } from "./creation-draft";
import { createResearchConversation } from "./research-conversation";
type Step = {
  id: string;
  title: string;
  detail: string;
  status: "running" | "completed" | "failed";
  toolName?: string;
};

export function createStoryConversation(
  body: CreationConversationInput,
  billing: { userId?: string | null } = {},
) {
  const context = prepareCreationContext(body);
  if (context.directSearchCategory)
    return createResearchConversation(context, { userId: billing.userId });

  const {
    sessionId,
    existingSession,
    history,
    researchContext,
    messagesBeforeCurrentTurn,
    currentDraft,
    confirmedProposal,
    confirmationWasPending,
    confirmedTurn,
    currentBrief,
    message,
  } = context;
  if (existingSession?.status === "created" && existingSession.projectId) {
    const project = getProject(existingSession.projectId);
    if (project) {
      const priorJobs = listProjectJobs(project.id).filter((job) => job.kind === "creative");
      const jobId =
        priorJobs.find((job) => job.status === "queued" || job.status === "running")?.id ??
        priorJobs.find((job) => job.status === "completed")?.id ??
        enqueueCreativePipeline(project.id);
      const draft: CreationValues = {
        title: project.title,
        direction: project.direction,
        genre: project.genre,
        tone: project.tone,
        visualStyle: project.visualStyle,
        episodeCount: project.episodeCount,
        targetDuration: project.targetDuration,
        aspectRatio: project.aspectRatio,
      };
      return createEventStream(async (emit) => {
        emit("session", { sessionId });
        emit("step", {
          id: "project-create",
          title: "恢复已创建项目",
          detail: `已找到「${project.title}」及其原有生成任务，没有重复创建。`,
          status: "completed",
          toolName: "projects.recover-created",
        });
        emit("result", {
          result: {
            reply: `已创建「${project.title}」，已提交后台创作任务，生成进度会显示在项目页面。`,
            draft,
            readyToCreate: true,
            awaitingConfirmation: false,
            projectCreated: { projectId: project.id, jobId, title: project.title },
            sessionId,
          },
        });
        emit("done", {});
      });
    }
  }
  const model = getModelProfile("text");
  if (!model?.apiKey || !model.model) {
    const errorMessage = "尚未配置文本模型，请先接入并分配文本模型。";
    saveCreationSession(
      sessionId,
      {
        presetId: existingSession?.presetId,
        currentDraft: isRecord(currentDraft) ? currentDraft : null,
        awaitingConfirmation: confirmedTurn && confirmationWasPending,
      },
      [
        ...messagesBeforeCurrentTurn,
        {
          role: "assistant",
          text: `这次没有完成：${errorMessage}`,
          metadata: { quickReplies: ["重试本轮"] },
        },
      ],
    );
    return NextResponse.json(
      { error: errorMessage, code: "MODEL_NOT_ASSIGNED", kind: "text" },
      { status: 409 },
    );
  }

  return createBilledEventStream({ userId: billing.userId, note: "创作对话" }, async (emit) => {
    emit("session", { sessionId });
    saveCreationSession(
      sessionId,
      {
        presetId: existingSession?.presetId,
        currentDraft: isRecord(currentDraft) ? currentDraft : null,
        awaitingConfirmation: confirmedTurn && confirmationWasPending,
      },
      messagesBeforeCurrentTurn,
    );
    let activeStep: Step = {
      id: "skill-load",
      title: "加载故事架构 Skill",
      detail: "正在准备本轮创作流程。",
      status: "running",
      toolName: "skills.resolveMatchedSkill",
    };
    let createdProject: { projectId: string; jobId: string; title: string } | null = null;
    let createdDraft: CreationValues | null = null;
    let toolResearch: CreativeResearchData | undefined;
    let matchedAgentLabel = "漫剧开发";
    const processSteps: Step[] = [];
    const toolLabels: Record<string, string> = {
      web_search: "联网搜索",
      search_trending_content: "搜索热门选题",
      fetch_webpage: "读取网页",
      fetchBaiduRealtimeHotList: "读取百度实时榜",
      create_project: "创建项目并启动创作",
    };
    const step = (event: Step) => {
      activeStep = event;
      const existing = processSteps.findIndex((item) => item.id === event.id);
      if (existing < 0) processSteps.push(event);
      else processSteps[existing] = event;
      emit("step", event);
    };
    const reportTool = (event: CreativeToolProgressEvent) => {
      const toolStep: Step = {
        id: event.id,
        title: toolLabels[event.name] ?? event.name,
        detail: event.detail,
        status: event.action === "started" ? "running" : event.action,
        toolName: event.name,
      };
      const existing = processSteps.findIndex((item) => item.id === toolStep.id);
      if (existing < 0) processSteps.push(toolStep);
      else processSteps[existing] = toolStep;
      emit("tool", event);
    };
    try {
      step({
        id: "skill-load",
        title: "按上下文匹配 Skill",
        detail: "正在根据对话上下文匹配创作指令。",
        status: "running",
        toolName: "skills.resolveMatchedSkill",
      });
      const skill = resolveMatchedSkill({
        stageId: "story-architecture",
        purpose: "chat",
        text: message,
        episodeCount:
          typeof currentDraft === "object" &&
          currentDraft &&
          "episodeCount" in currentDraft &&
          typeof (currentDraft as { episodeCount?: unknown }).episodeCount === "number"
            ? (currentDraft as { episodeCount: number }).episodeCount
            : undefined,
      });
      matchedAgentLabel = skill.name;
      step({
        id: "skill-load",
        title: "按上下文匹配 Skill",
        detail: `${skill.description}${skill.matchedSkillIds?.length ? `（${skill.matchedSkillIds.join(" + ")}）` : ""}`,
        status: "completed",
        toolName: "skills.resolveMatchedSkill",
      });
      emit("intent", { agentLabel: skill.name });
      if (confirmedTurn) {
        const values = makeCreationValues(currentDraft, {}, confirmedProposal);
        const proposedEpisodeCount = confirmedProposal.match(/(?:按.{0,16})?(\d{1,3})\s*集/);
        if (proposedEpisodeCount)
          values.episodeCount = Math.min(100, Math.max(1, Number(proposedEpisodeCount[1])));
        const proposedDuration = parseEpisodeDuration(confirmedProposal);
        if (proposedDuration !== null)
          values.targetDuration = clampEpisodeDuration(proposedDuration);
        if (confirmedProposal.includes("16:9")) values.aspectRatio = "16:9";
        else if (confirmedProposal.includes("9:16")) values.aspectRatio = "9:16";
        step({
          id: "project-create",
          title: "创建项目并启动创作",
          detail: "正在写入本地项目并排入故事架构、剧本、人物和分镜任务。",
          status: "running",
          toolName: "projects.create",
        });
        createdDraft = values;
        const { project } = createProjectFromCreationSession(sessionId, {
          ...values,
          generationMode: "ai",
        });
        const jobId = enqueueCreativePipeline(project.id);
        createdProject = { projectId: project.id, jobId, title: project.title };
        step({
          id: "project-create",
          title: "创建项目并启动创作",
          detail: `「${project.title}」已写入本地，生成任务已排队。`,
          status: "completed",
          toolName: "projects.create",
        });
      }
      if (createdProject && createdDraft) {
        const reply = `已创建「${createdProject.title}」，已提交后台创作任务，生成进度会显示在项目页面。`;
        step({
          id: "response-validation",
          title: "确认项目已创建",
          detail: "确认消息由应用直接生成，不再额外请求模型；完整内容由后台创作任务继续生成。",
          status: "completed",
          toolName: "creative-response.confirm-created",
        });
        attachCreationSessionToProject(
          sessionId,
          createdProject.projectId,
          createdDraft,
          [
            ...messagesBeforeCurrentTurn,
            { role: "assistant", text: reply, metadata: { processSteps } },
          ],
          currentBrief,
        );
        emit("result", {
          result: {
            reply,
            draft: createdDraft,
            readyToCreate: true,
            awaitingConfirmation: false,
            projectCreated: createdProject,
            agentLabel: skill.name,
          },
        });
        emit("done", {});
        return;
      }
      const result = await callAgentWithTools<{
        reply: string;
        draft?: Partial<CreationDraft>;
        creativeBrief?: Partial<CreativeConversationMemory>;
        readyToCreate?: boolean;
      }>(
        skill.agent,
        `${skill.instructions}\n\n${creationConversationInstructions}`,
        {
          history,
          message,
          currentDraft,
          creativeBrief: existingSession?.creativeBrief ?? null,
          researchContext,
        },
        model,
        {
          tools: shouldEnableResearchTools(message) ? creativeToolDefinitions : [],
          trustedEvidence: researchContext.some((item) => item.sources.length > 0),
          executeTool: async (name, args, onProgress) => {
            if (!shouldEnableResearchTools(message))
              throw new Error("本轮没有提出资料检索请求；请直接使用当前故事上下文继续创作。");
            const toolResult = await runCreativeTool(name, args, onProgress ?? reportTool);
            const research = formatCreativeToolResearch(toolResult);
            if (research) toolResearch = mergeResearchData(toolResearch, research);
            return toolResult;
          },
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
                  : "模型本轮已完成，检查是否需要资料工具或继续组织回复。",
              status: action === "started" ? "running" : "completed",
              toolName: "llm.chat.completions",
            });
          },
          onText: (text) => emit("delta", { text }),
          onResetText: () => emit("delta_reset", {}),
          onTool: reportTool,
        },
      );
      step({
        id: "response-validation",
        title: "校验回复与创作草案",
        detail: "校验回复文本，并合并模型返回的已确认字段。",
        status: "running",
        toolName: "creative-response.validate",
      });
      if (!result.reply?.trim()) throw new Error("AI 没有返回可显示的对话内容。");
      const creativeBrief = normalizeCreativeBrief(
        result.creativeBrief,
        existingSession?.creativeBrief ?? null,
      );
      const { draft: merged, durationWasCapped } = mergeCreationDraft({
        modelDraft: result.draft,
        currentDraft,
        fallbackDirection: message,
        message,
        reply: result.reply,
        confirmedTurn,
        confirmedProposal,
        history,
      });
      const completePlan = merged.direction.length >= 8;
      const reply = appendResearchSourceMarkers(
        `${result.reply.trim()}${durationWasCapped && !/60\s*秒|一分钟/.test(result.reply) ? `\n\n单集时长上限为 ${MAX_EPISODE_DURATION_SECONDS} 秒，已按短剧规格设置；更长内容需要拆分为多集。` : ""}`,
        toolResearch,
      );
      const awaitingConfirmation =
        completePlan && (result.readyToCreate === true || assistantRequestsConfirmation(reply));
      const output = {
        reply,
        draft: merged,
        readyToCreate: awaitingConfirmation,
        awaitingConfirmation,
        projectCreated: createdProject,
        agentLabel: skill.name,
      };
      step({
        id: "response-validation",
        title: "校验回复与创作草案",
        detail: `回复和 ${Object.keys(merged).filter((key) => merged[key as keyof CreationDraft]).length} 个方案字段已整理；${awaitingConfirmation ? "等待你确认创作方案" : "继续完善故事方向"}。`,
        status: "completed",
        toolName: "creative-response.validate",
      });
      const savedMessages: Array<Pick<ProjectChatRecord, "role" | "text" | "metadata">> = [
        ...messagesBeforeCurrentTurn,
        {
          role: "assistant",
          text: reply,
          metadata: {
            processSteps,
            plan: merged,
            agentLabel: skill.name,
            quickReplies: output.awaitingConfirmation ? ["确认开始创作", "我想再调整一下"] : [],
            ...(toolResearch ? { research: toolResearch } : {}),
          },
        },
      ];
      if (createdProject && createdDraft)
        attachCreationSessionToProject(
          sessionId,
          createdProject.projectId,
          createdDraft,
          savedMessages,
          creativeBrief,
        );
      else
        saveCreationSession(
          sessionId,
          {
            presetId: existingSession?.presetId,
            currentDraft: merged,
            creativeBrief,
            awaitingConfirmation,
          },
          savedMessages,
        );
      emit("result", {
        result: {
          ...output,
          creativeBrief,
          sessionId,
          ...(toolResearch ? { research: toolResearch } : {}),
        },
      });
      emit("done", {});
    } catch (error) {
      if (createdProject && createdDraft) {
        step({
          id: "creation-recovery",
          title: "恢复项目创建结果",
          detail: "项目已经写入本地并启动生成；已恢复创建结果，避免重复提交。",
          status: "completed",
          toolName: "projects.recover-created",
        });
        const reply = `已创建「${createdProject.title}」，按每集最多 ${MAX_EPISODE_DURATION_SECONDS} 秒的短剧规格启动完整剧本创作，生成进度会显示在项目页面。`;
        attachCreationSessionToProject(
          sessionId,
          createdProject.projectId,
          createdDraft,
          [
            ...messagesBeforeCurrentTurn,
            { role: "assistant", text: reply, metadata: { processSteps, plan: createdDraft } },
          ],
          currentBrief,
        );
        emit("result", {
          result: {
            reply,
            draft: createdDraft,
            readyToCreate: true,
            awaitingConfirmation: false,
            projectCreated: createdProject,
            agentLabel: matchedAgentLabel,
          },
        });
        emit("done", {});
        return;
      }
      const messageText = error instanceof Error ? error.message : "AI 对话失败";
      step({ ...activeStep, detail: messageText, status: "failed" });
      saveCreationSession(
        sessionId,
        {
          presetId: existingSession?.presetId,
          currentDraft: isRecord(currentDraft) ? currentDraft : null,
          creativeBrief: currentBrief,
          awaitingConfirmation: confirmationWasPending,
        },
        [
          ...messagesBeforeCurrentTurn,
          {
            role: "assistant",
            text: `这次没有完成：${messageText}`,
            metadata: { processSteps, quickReplies: ["重试本轮"] },
          },
        ],
      );
      recordErrorLog({ module: "创作对话", action: "creative-chat", error: messageText });
      emit("error", { error: messageText });
    }
  });
}
