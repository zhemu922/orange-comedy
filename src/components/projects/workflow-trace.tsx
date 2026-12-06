"use client";

import { formatDate, jobLabel } from "@/lib/display-format";
import { creativeSkills } from "@/lib/skill-catalog";
import type { SkillDefinition } from "@/lib/skill-definition";
import type { ProjectBundle } from "@/lib/types";
import { Bot, Check, Server, ShieldCheck, Workflow, Wrench } from "lucide-react";

export function WorkflowWorkspace({
  bundle,
  skills,
}: {
  bundle: ProjectBundle;
  skills: SkillDefinition[];
}) {
  const job = bundle.jobs[0];
  const events = job?.events ?? [];
  const usedSkills = new Set(events.flatMap((event) => (event.skillId ? [event.skillId] : [])));
  const tools = [...new Set(events.flatMap((event) => (event.toolName ? [event.toolName] : [])))];
  const providers = [
    ...new Set(events.flatMap((event) => (event.provider ? [event.provider] : []))),
  ];
  const skillRows = [
    ...skills.filter((skill) => usedSkills.has(skill.id) || skill.role === "core"),
    ...[...usedSkills]
      .filter((id) => !skills.some((skill) => skill.id === id) && !id.includes("+"))
      .map((id) => {
        const event = events.find((item) => item.skillId === id);
        return {
          id,
          name: event?.agentName ?? id,
          agent: "历史匹配版本",
          description: "该项目运行时匹配的 Skill；技能库配置此后可能已调整。",
          active: false,
        };
      }),
  ];
  return (
    <div className="workflow-workspace">
      <div className="section-heading">
        <div>
          <div className="eyebrow">AGENT RUN TRACE</div>
          <h2>Agent 运行记录</h2>
          <p>这里展示已实际执行的模型调用、Skills、工具和本地写入操作，不是预设的演示轨迹。</p>
        </div>
        <span className={`small-chip ${job?.status === "completed" ? "trace-ready" : ""}`}>
          <Workflow size={14} />
          {job
            ? job.status === "completed"
              ? "已完成"
              : job.status === "failed"
                ? "运行失败"
                : job.status === "running"
                  ? "运行中"
                  : "排队中"
            : "尚未运行"}
        </span>
      </div>
      <section className="trace-summary-grid">
        <article className="trace-summary-card">
          <span>本次匹配</span>
          <b>
            {usedSkills.size}{" "}
            <small>
              / {skills.filter((s) => s.source === "builtin").length || creativeSkills.length}
            </small>
          </b>
          <p>{usedSkills.size ? "显示在下方运行轨迹" : "配置模型并启动创作后记录"}</p>
        </article>
        <article className="trace-summary-card">
          <span>本次工具</span>
          <b>{tools.length}</b>
          <p>{tools.slice(0, 2).join(" · ") || "尚无已执行工具"}</p>
        </article>
        <article className="trace-summary-card">
          <span>服务提供商</span>
          <b>{providers.length}</b>
          <p>{providers.join(" · ") || "尚无模型调用记录"}</p>
        </article>
      </section>
      <div className="trace-layout">
        <section className="trace-card">
          <div className="trace-card-heading">
            <div>
              <Bot size={16} />
              <b>Skills 使用情况</b>
            </div>
            <span>匹配库与运行记录</span>
          </div>
          <div className="skill-run-list">
            {skillRows.map((skill, index) => (
              <article className="skill-run-item" key={skill.id}>
                <span className={`skill-step ${usedSkills.has(skill.id) ? "skill-used" : ""}`}>
                  {usedSkills.has(skill.id) ? (
                    <Check size={13} />
                  ) : (
                    String(index + 1).padStart(2, "0")
                  )}
                </span>
                <div>
                  <b>{skill.name}</b>
                  <span>{skill.agent}</span>
                  <p>{skill.description}</p>
                </div>
                <small
                  className={
                    usedSkills.has(skill.id)
                      ? "skill-state-used"
                      : skill.active
                        ? "skill-state-current"
                        : "skill-state-idle"
                  }
                >
                  {usedSkills.has(skill.id) ? "本次已匹配/调用" : "库内可匹配"}
                </small>
              </article>
            ))}
          </div>
        </section>
        <section className="trace-card">
          <div className="trace-card-heading">
            <div>
              <Wrench size={16} />
              <b>实际工具调用</b>
            </div>
            <span>{events.length} 条日志</span>
          </div>
          {events.length ? (
            <div className="trace-event-list">
              {events
                .slice()
                .reverse()
                .map((event) => (
                  <article className="trace-event" key={event.id}>
                    <span className={`trace-event-dot event-${event.status}`} />
                    <div className="trace-event-content">
                      <div className="trace-event-title">
                        <b>{event.agentName || jobLabel(job)}</b>
                        <time>{formatDate(event.createdAt)}</time>
                      </div>
                      <p>{event.message}</p>
                      <div className="trace-tags">
                        {event.skillId && (
                          <span>
                            <Bot size={11} />
                            {skills.find((skill) => skill.id === event.skillId)?.name ??
                              event.agentName ??
                              event.skillId}
                          </span>
                        )}
                        {event.toolName && (
                          <span>
                            <Wrench size={11} />
                            {event.toolName}
                          </span>
                        )}
                        {event.provider && (
                          <span>
                            <Server size={11} />
                            {event.provider}
                          </span>
                        )}
                      </div>
                      {event.detail && <small>{event.detail}</small>}
                    </div>
                  </article>
                ))}
            </div>
          ) : (
            <div className="trace-empty">
              <Workflow size={22} />
              <b>还没有运行记录</b>
              <span>第一次生成后，这里会展示真实模型请求与数据保存轨迹。</span>
            </div>
          )}
        </section>
      </div>
      <div className="trace-disclaimer">
        <ShieldCheck size={14} />
        <span>
          模型输出由所选服务返回；运行日志记录调用类型和服务，不会记录 API Key 或完整私密提示内容。
        </span>
      </div>
    </div>
  );
}
