import type { ProjectChatRecord } from "@/lib/types";
import type {
  ChatMessage,
  ChatProcessStep,
  CreationPlan,
  CreativeResearchData,
} from "./chat-types";
export function restoreChatMessages(messages: ProjectChatRecord[]): ChatMessage[] {
  return messages.map((message) => {
    const metadata = message.metadata ?? {};
    const target = typeof metadata.target === "string" ? metadata.target : undefined;
    const candidateRecord =
      metadata.candidate && typeof metadata.candidate === "object"
        ? (metadata.candidate as Record<string, unknown>)
        : null;
    const candidate =
      candidateRecord &&
      typeof candidateRecord.field === "string" &&
      typeof candidateRecord.value === "string"
        ? {
            field: candidateRecord.field,
            value: candidateRecord.value,
            notes:
              typeof candidateRecord.notes === "string"
                ? candidateRecord.notes
                : "已生成修改候选。",
          }
        : typeof metadata.candidate === "string" && typeof metadata.candidateField === "string"
          ? {
              field: metadata.candidateField,
              value: metadata.candidate,
              notes:
                typeof metadata.candidateNotes === "string"
                  ? metadata.candidateNotes
                  : "已生成修改候选。",
            }
          : undefined;
    return {
      role: message.role,
      text: message.text,
      ...(target ? { target } : {}),
      ...(candidate ? { candidate } : {}),
      ...(Array.isArray(metadata.processSteps)
        ? { processSteps: metadata.processSteps as ChatProcessStep[] }
        : {}),
      ...(metadata.research && typeof metadata.research === "object"
        ? { research: metadata.research as CreativeResearchData }
        : {}),
      ...(metadata.plan && typeof metadata.plan === "object"
        ? { plan: metadata.plan as CreationPlan }
        : {}),
      ...(Array.isArray(metadata.quickReplies)
        ? { quickReplies: metadata.quickReplies as string[] }
        : {}),
      ...(typeof metadata.agentLabel === "string" ? { agentLabel: metadata.agentLabel } : {}),
    };
  });
}
