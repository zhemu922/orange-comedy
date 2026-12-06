"use client";

import { CircleAlert, CircleCheck, LoaderCircle } from "lucide-react";

export type AgentActivityEvent = {
  id: string;
  stage: string;
  status: string;
  message: string;
  agentName?: string | null;
  toolName?: string | null;
  provider?: string | null;
  detail?: string | null;
  createdAt: string;
  jobStatus: string;
};

export function WorkflowIcon({ events }: { events: Array<{ status: string }> }) {
  const status = events[0]?.status;
  if (status === "failed" || status === "error") return <CircleAlert size={13} />;
  if (status === "completed" || status === "success" || status === "succeeded") {
    return <CircleCheck size={13} />;
  }
  return <LoaderCircle size={13} className="spin" />;
}

function agentStatusLabel(event: AgentActivityEvent) {
  if (event.status === "failed" || event.status === "error") return "失败";
  if (event.status === "completed" || event.status === "success" || event.status === "succeeded") {
    return "已完成";
  }
  if (event.status === "running" || event.status === "started") return "执行中";
  if (event.jobStatus === "queued") return "排队中";
  return event.status;
}

export function AgentEventItem({ event }: { event: AgentActivityEvent }) {
  const statusLabel = agentStatusLabel(event);
  const kind = [event.toolName, event.provider].filter(Boolean).join(" · ");
  const meta = [event.stage, event.detail].filter(Boolean).join(" · ");
  return (
    <article className={`project-agent-event is-${event.status}`}>
      <span className="project-agent-event-icon" aria-hidden="true">
        {event.status === "failed" || event.status === "error" ? (
          <CircleAlert size={13} />
        ) : event.status === "completed" ||
          event.status === "success" ||
          event.status === "succeeded" ? (
          <CircleCheck size={13} />
        ) : (
          <LoaderCircle size={13} className={event.status === "running" ? "spin" : ""} />
        )}
      </span>
      <div className="project-agent-event-copy">
        <div className="project-agent-event-title">
          <b>{event.agentName || "OrangeComedy Agent"}</b>
          {kind ? <span className="project-agent-event-kind">{kind}</span> : null}
        </div>
        {event.message ? <div className="project-agent-event-detail">{event.message}</div> : null}
        <div className="project-agent-event-status">
          <strong>{statusLabel}</strong>
          {meta ? <span>{meta}</span> : null}
        </div>
      </div>
    </article>
  );
}
