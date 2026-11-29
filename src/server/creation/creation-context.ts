import { detectDirectSearch } from "@/lib/creative-chat-intent";
import {
  assistantRequestsConfirmation,
  isRecord,
  normalizeCreativeBrief,
  userConfirmedCreation,
  userRequestedCreation,
  validTranscript,
} from "@/lib/creative-chat-normalizers";
import { researchContextFromMessages } from "@/lib/creative-research";
import { getCreationSession } from "@/lib/database";
import { clampEpisodeDuration } from "@/lib/production-limits";
import { randomUUID } from "node:crypto";
import "server-only";

import type { CreationConversationInput } from "@/lib/request-validation";
export function prepareCreationContext(body: CreationConversationInput) {
  const { message } = body;
  const sessionId = body.sessionId ?? randomUUID();
  const existingSession = getCreationSession(sessionId);
  const transcript = validTranscript(existingSession?.messages ?? body?.history);
  const lastTranscriptItem = transcript.at(-1);
  const hasLastFailure =
    body?.retry === true &&
    lastTranscriptItem?.role === "assistant" &&
    lastTranscriptItem.text.startsWith("这次没有完成：");
  let failedAttemptUserIndex = -1;
  if (hasLastFailure) {
    for (let index = transcript.length - 2; index >= 0; index--) {
      if (transcript[index].role === "user") {
        failedAttemptUserIndex = index;
        break;
      }
    }
  }
  const failedAttempt =
    hasLastFailure &&
    failedAttemptUserIndex >= 0 &&
    transcript[failedAttemptUserIndex].text === message;
  const history = transcript
    .flatMap((item, index) => {
      if (item.role === "assistant" && item.text.startsWith("这次没有完成：")) return [];
      if (failedAttempt && index === failedAttemptUserIndex) return [];
      return [{ role: item.role, text: item.text }];
    })
    .slice(-12);
  const researchContext = researchContextFromMessages(transcript);
  const messagesBeforeCurrentTurn = failedAttempt
    ? transcript
    : [...transcript, { role: "user" as const, text: message, metadata: null }];
  const lastAssistant = [...transcript]
    .reverse()
    .find((item) => item.role === "assistant" && !item.text.startsWith("这次没有完成："));
  const currentDraftValue =
    existingSession?.currentDraft ?? body?.currentDraft ?? lastAssistant?.metadata?.plan ?? null;
  const currentDraft =
    isRecord(currentDraftValue) && typeof currentDraftValue.targetDuration === "number"
      ? {
          ...currentDraftValue,
          targetDuration: clampEpisodeDuration(currentDraftValue.targetDuration),
        }
      : currentDraftValue;
  const confirmedProposal =
    [...history].reverse().find((item) => item.role === "assistant")?.text ?? "";
  const lastAssistantMetadata = lastAssistant?.metadata;
  const hasStoryDirection =
    isRecord(currentDraft) &&
    typeof currentDraft.direction === "string" &&
    currentDraft.direction.trim().length >= 8;
  const confirmationWasPending = Boolean(
    hasStoryDirection &&
    (existingSession?.awaitingConfirmation ||
      assistantRequestsConfirmation(confirmedProposal) ||
      (Array.isArray(lastAssistantMetadata?.quickReplies) &&
        lastAssistantMetadata.quickReplies.includes("确认开始创作"))),
  );
  // Explicit requests can resume older drafts whose confirmation flag was not saved correctly.
  const confirmedTurn =
    userConfirmedCreation(message, confirmationWasPending) ||
    (hasStoryDirection && userRequestedCreation(message));
  const currentBrief = existingSession?.creativeBrief ?? normalizeCreativeBrief(null, null);
  const directSearchCategory = detectDirectSearch(message);

  return {
    sessionId,
    existingSession,
    transcript,
    history,
    researchContext,
    messagesBeforeCurrentTurn,
    currentDraft,
    confirmedProposal,
    confirmationWasPending,
    confirmedTurn,
    currentBrief,
    directSearchCategory,
    message,
    failedAttempt,
  };
}
export type CreationContext = ReturnType<typeof prepareCreationContext>;
