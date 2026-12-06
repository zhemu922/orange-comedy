import type { Dispatch, SetStateAction } from "react";
import type { ChatProcessStep, CreativeChatStreamEvent } from "@/components/chat/chat-types";
import { updateChatProcess } from "@/components/chat/stream";

export type CreativeStreamTurnSetters = {
  setPendingLabel: (label: string) => void;
  setProcessSteps: (steps: ChatProcessStep[]) => void;
  setLiveReply: Dispatch<SetStateAction<string>>;
};

export function applyCreativeStreamEvent(
  processRef: { current: ChatProcessStep[] },
  setters: CreativeStreamTurnSetters,
  event: CreativeChatStreamEvent,
) {
  if (event.type === "intent" && event.agentLabel) setters.setPendingLabel(event.agentLabel);
  updateChatProcess(processRef, setters.setProcessSteps, event);
  if (event.type === "delta" && event.text) setters.setLiveReply((current) => current + event.text);
  if (event.type === "delta_reset") setters.setLiveReply("");
}
