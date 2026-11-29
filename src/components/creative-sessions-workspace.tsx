"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import SelectField from "@/components/ui/select-field";
import { formatDate } from "@/lib/display-format";
import type { CreativeSessionSummary, ProjectRecord } from "@/lib/types";
import { ArrowRight, Bot, Clock3, MessageCircle, Plus, Search, Sparkles } from "lucide-react";

export function CreativeSessionsWorkspace({
  sessions,
  projects,
  loading,
  onOpen,
  onNewCreation,
  onNewProjectSession,
}: {
  sessions: CreativeSessionSummary[];
  projects: ProjectRecord[];
  loading: boolean;
  onOpen: (session: CreativeSessionSummary) => void;
  onNewCreation: () => void;
  onNewProjectSession: (projectId: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [projectId, setProjectId] = useState("");
  const [filter, setFilter] = useState("all");
  const filtered = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase();
    return sessions.filter((session) => {
      if (filter === "draft" && session.status !== "draft") return false;
      if (filter === "project" && !session.projectId) return false;
      if (!normalized) return true;
      return [session.title, session.projectTitle, session.preview]
        .filter(Boolean)
        .some((value) => value!.toLocaleLowerCase().includes(normalized));
    });
  }, [filter, query, sessions]);
  const projectOptions = projects.map((project) => ({ value: project.id, label: project.title }));

  return (
    <section className="creative-sessions-page">
      <header className="creative-sessions-header">
        <div>
          <span className="eyebrow">
            <MessageCircle size={14} /> 创作空间
          </span>
          <h1>创作会话</h1>
          <p>每次讨论都会单独保存。草稿确认后创建项目；同一个项目也可以继续开启多条讨论。</p>
        </div>
        <Button onClick={onNewCreation}>
          <Plus size={15} /> 新建创作会话
        </Button>
      </header>

      <div className="creative-session-project-start">
        <div className="creative-session-project-icon">
          <Sparkles size={17} />
        </div>
        <div className="creative-session-project-copy">
          <b>从已有项目继续讨论</b>
          <span>新会话会单独保存，不会混入项目的其他对话。</span>
        </div>
        <SelectField
          label="选择项目"
          value={projectId}
          options={projectOptions}
          onChange={setProjectId}
        />
        <Button
          variant="outline"
          disabled={!projectId}
          onClick={() => projectId && onNewProjectSession(projectId)}
        >
          <Plus size={15} /> 新建项目讨论
        </Button>
      </div>

      <div className="creative-session-toolbar">
        <label className="creative-session-search">
          <Search size={16} />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索会话内容或项目名称"
            aria-label="搜索会话"
          />
        </label>
        <div className="creative-session-filters" aria-label="会话筛选">
          {[
            ["all", "全部"],
            ["draft", "待创建"],
            ["project", "项目讨论"],
          ].map(([value, label]) => (
            <Button
              key={value}
              size="sm"
              variant={filter === value ? "secondary" : "ghost"}
              onClick={() => setFilter(value)}
              aria-pressed={filter === value}
            >
              {label}
            </Button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="creative-sessions-empty">
          <Bot size={22} />
          正在载入会话…
        </div>
      ) : filtered.length ? (
        <div className="creative-sessions-list">
          {filtered.map((session) => (
            <article className="creative-session-card" key={session.id}>
              <div className="creative-session-card-main">
                <div className="creative-session-card-topline">
                  <span
                    className={`creative-session-kind ${session.status === "draft" ? "is-draft" : "is-project"}`}
                  >
                    {session.status === "draft" ? "待确认" : session.projectTitle || "项目会话"}
                  </span>
                  <span className="creative-session-date">
                    <Clock3 size={13} />
                    {formatDate(session.updatedAt)}
                  </span>
                </div>
                <h2>{session.title}</h2>
                <p>{session.preview || "会话已保存，可以继续这段讨论。"}</p>
                <small>
                  {session.messageCount} 条消息
                  {session.status === "draft" ? " · 确认后才会创建项目" : " · 独立对话记录"}
                </small>
              </div>
              <Button variant="outline" onClick={() => onOpen(session)}>
                {session.status === "draft" ? "继续创作" : "打开会话"} <ArrowRight size={15} />
              </Button>
            </article>
          ))}
        </div>
      ) : (
        <div className="creative-sessions-empty">
          <MessageCircle size={24} />
          <b>{query ? "没有匹配的会话" : "还没有创作会话"}</b>
          <span>
            {query ? "试试其他关键词。" : "开始一段创作对话，未确认的故事草稿也会保存在这里。"}
          </span>
          {!query && (
            <Button variant="outline" onClick={onNewCreation}>
              <Plus size={15} /> 新建创作会话
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
