"use client";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import {
  ArrowLeft,
  ArrowRight,
  ArchiveRestore,
  BookOpen,
  Check,
  CheckCircle2,
  Clapperboard,
  Clock3,
  Film,
  FolderOpen,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
  WandSparkles,
  X,
} from "lucide-react";
import type { ProjectRecord, ProjectStatus } from "@/lib/types";
import { formatDate, formatDuration } from "@/components/studio-utils";

export type HomeFilter = "all" | ProjectStatus;
export type CreationPresetId = "premium-comic" | "live-action" | "narration" | "global-adaptation";
export type Providers = {
  text: boolean;
  image: boolean;
  video: boolean;
  ffmpeg: boolean;
  videoEngines: { comfyui: boolean; model: boolean };
};

export const creationPresets: Array<{
  id: CreationPresetId;
  label: string;
  detail: string;
  genre: string;
  tone: string;
  visualStyle: string;
  direction: string;
  icon: typeof Film;
}> = [
  {
    id: "premium-comic",
    label: "精品漫剧",
    detail: "强冲突 · 连续悬念",
    genre: "古装传奇",
    tone: "强冲突 · 高反转 · 电影节奏",
    visualStyle: "电影感国风漫画，统一角色造型，竖屏构图",
    direction:
      "一个被抄家灭门的年轻医女，发现自己能看见每个人身上的死亡倒计时。她必须在七天内找出真正的幕后主使。",
    icon: Clapperboard,
  },
  {
    id: "live-action",
    label: "真人短剧",
    detail: "人物关系 · 情绪推进",
    genre: "家庭情感",
    tone: "情绪浓度高 · 快节奏 · 强代入",
    visualStyle: "电影感真人短剧，真实光影，细腻表演，竖屏构图",
    direction: "一位回乡接手老照相馆的女儿，在一卷未冲洗的胶片里发现母亲隐藏了三十年的秘密。",
    icon: Film,
  },
  {
    id: "narration",
    label: "漫剧解说",
    detail: "观点清楚 · 易于拆集",
    genre: "科幻冒险",
    tone: "节奏明快 · 信息清晰 · 每集有记忆点",
    visualStyle: "高完成度动态漫画，清晰构图，字幕留白，竖屏构图",
    direction: "用轻松易懂的方式讲述一座未来城市里，每个人都必须每周交换一次身份的奇妙规则。",
    icon: BookOpen,
  },
  {
    id: "global-adaptation",
    label: "转绘出海",
    detail: "视觉鲜明 · 跨文化表达",
    genre: "都市奇幻",
    tone: "视觉先行 · 国际化表达 · 强情节",
    visualStyle: "国际流媒体质感的彩色漫画，鲜明轮廓，竖屏构图",
    direction: "一名夜班便利店店员发现，午夜后进店的顾客都来自尚未发生的平行人生。",
    icon: Sparkles,
  },
];

export function Welcome({
  providers,
  onNew,
  onConfigure,
}: {
  providers: Providers;
  onNew: (preset?: CreationPresetId) => void;
  onConfigure: () => void;
}) {
  return (
    <div className="welcome-screen">
      <div className="welcome-hero">
        <div className="welcome-copy">
          <div className="welcome-kicker">
            <Sparkles size={14} /> ORANGECOMEDY STUDIO
          </div>
          <h1 className="welcome-title">
            把一句灵感，
            <br />
            <span>变成可制作的短剧。</span>
          </h1>
          <p>从故事架构、分集剧本到角色设定和镜头分镜，在一个工作台里完成创作与制作准备。</p>
          {providers.text ? (
            <Button variant="default" size="lg" onClick={() => onNew()}>
              <Plus size={18} /> 创建第一个项目 <ArrowRight size={16} />
            </Button>
          ) : (
            <Button variant="default" size="lg" onClick={onConfigure}>
              <Settings2 size={16} /> 连接文本模型 <ArrowRight size={16} />
            </Button>
          )}
          <div className="welcome-reassurance">
            <ShieldCheck size={15} /> 项目保存在本地；仅在你配置并启动后才会请求模型服务。
          </div>
        </div>
        <aside className="setup-card">
          <div className="setup-card-head">
            <div>
              <span>开始使用</span>
              <h2>先完成必要配置</h2>
            </div>
            <span className={`setup-state ${providers.text ? "is-ready" : "is-needed"}`}>
              {providers.text ? "已配置" : "需要配置"}
            </span>
          </div>
          <Button className="setup-step setup-step-primary" onClick={onConfigure}>
            <span className={providers.text ? "setup-check done" : "setup-check"}>
              {providers.text ? <Check size={13} /> : "1"}
            </span>
            <span>
              <b>
                文本模型 <small>必需</small>
              </b>
              <em>
                {providers.text
                  ? "配置已存在；建议先测试实际生成"
                  : "填写地址、模型 ID 和 API Key，然后测试"}
              </em>
            </span>
            <ArrowRight size={15} />
          </Button>
          <div className="setup-step">
            <span className={`setup-check ${providers.image ? "done" : "optional"}`}>
              {providers.image ? <Check size={13} /> : "2"}
            </span>
            <span>
              <b>
                图像生成 <small>可选</small>
              </b>
              <em>
                {providers.image
                  ? "配置已存在；建议先测试实际生成"
                  : "后续可按需添加，用于生成角色图和关键帧"}
              </em>
            </span>
            <span className="setup-later">稍后</span>
          </div>
          <div className="setup-step">
            <span className={`setup-check ${providers.video ? "done" : "optional"}`}>
              {providers.video ? <Check size={13} /> : "3"}
            </span>
            <span>
              <b>
                视频渲染 <small>可选</small>
              </b>
              <em>
                {providers.video
                  ? `配置已存在：${[providers.videoEngines.comfyui && "ComfyUI", providers.videoEngines.model && "视频模型"].filter(Boolean).join(" + ")}；建议先测试渲染`
                  : "后续可按需接入 ComfyUI 工作流或视频模型"}
              </em>
            </span>
            <span className="setup-later">稍后</span>
          </div>
          <div className="setup-card-note">
            <CheckCircle2 size={14} />
            <span>不会用固定样例冒充真实模型输出。文本模型未连接时，项目创建会明确提示配置。</span>
          </div>
        </aside>
      </div>
      <section className="welcome-showcase" aria-label="创作能力预览">
        <div className="showcase-copy">
          <span className="eyebrow">
            <span className="eyebrow-mark" /> CREATIVE PIPELINE
          </span>
          <h2>
            从灵感到镜头，
            <br />
            <em>每一步都看得见。</em>
          </h2>
          <p>
            故事架构、剧本、人物、分镜和连续性审稿在同一条创作链路里运行。你可以随时暂停、编辑和继续。
          </p>
        </div>
        <div className="showcase-steps">
          {creationPresets.slice(0, 3).map((preset, index) => (
            <Button
              variant="default"
              size="default"
              key={preset.id}
              type="button"
              onClick={() => onNew(preset.id)}
            >
              <span>{String(index + 1).padStart(2, "0")}</span>
              <div>
                <b>{preset.label}</b>
                <small>{preset.detail}</small>
              </div>
              <ArrowRight size={14} />
            </Button>
          ))}
        </div>
      </section>
      <div className="welcome-steps">
        <div>
          <span>01</span>
          <b>私有创作空间</b>
          <small>项目与产物保存在当前本地数据目录</small>
        </div>
        <div>
          <span>02</span>
          <b>模型由你选择</b>
          <small>厂商凭据独立管理，生成前可实际测试</small>
        </div>
        <div>
          <span>03</span>
          <b>流程清晰可追溯</b>
          <small>Skill、工具和每一步结果都有记录</small>
        </div>
      </div>
    </div>
  );
}

function trashExpiryLabel(deletedAt: string | null) {
  if (!deletedAt) return "将在 7 天后自动清理";
  const remaining = Math.max(
    0,
    Math.ceil(
      (new Date(deletedAt).getTime() + 7 * 24 * 60 * 60 * 1000 - Date.now()) /
        (24 * 60 * 60 * 1000),
    ),
  );
  return remaining > 0 ? `还剩 ${remaining} 天自动删除` : "即将自动删除";
}

export function TrashWorkspace({
  projects,
  onRestore,
  onDelete,
  onBack,
}: {
  projects: ProjectRecord[];
  onRestore: (id: string) => void;
  onDelete: (id: string) => void;
  onBack: () => void;
}) {
  return (
    <div className="trash-workspace">
      <div className="trash-page-heading">
        <div>
          <div className="eyebrow">
            <Trash2 size={13} /> 项目管理
          </div>
          <h1>回收站</h1>
          <p>移入回收站的项目会保留 7 天，期间可以恢复；到期后会自动永久删除本地数据和生成素材。</p>
        </div>
        <Button variant="outline" onClick={onBack}>
          <ArrowLeft size={15} /> 返回项目工作台
        </Button>
      </div>
      <div className="trash-policy-card">
        <div className="trash-policy-icon">
          <Clock3 size={18} />
        </div>
        <div>
          <b>自动清理策略</b>
          <span>
            项目移入回收站后 7
            天自动删除。永久删除会同时清理该项目关联的剧本、角色、分镜、任务记录和本地生成文件。
          </span>
        </div>
        <span className="trash-policy-badge">7 天保留期</span>
      </div>
      <div className="trash-toolbar">
        <div>
          <b>已删除项目</b>
          <span>{projects.length} 个项目</span>
        </div>
        {projects.length > 0 && <small>请确认后再执行永久删除，删除后无法恢复</small>}
      </div>
      {projects.length ? (
        <div className="trash-project-list">
          {projects.map((project) => (
            <article className="trash-project-card" key={project.id}>
              <div className="trash-project-cover">
                <span className="project-cover-tag">{project.genre || "短剧项目"}</span>
                <b>{project.title}</b>
                <small>
                  {project.episodeCount} 集 · {project.aspectRatio}
                </small>
              </div>
              <div className="trash-project-info">
                <div className="trash-project-title">
                  <div>
                    <h2>{project.title}</h2>
                    <p>{project.storyBible?.logline || project.direction}</p>
                  </div>
                  <span className="trash-expiry">
                    <Clock3 size={13} /> {trashExpiryLabel(project.deletedAt)}
                  </span>
                </div>
                <div className="trash-project-meta">
                  <span>移入时间：{project.deletedAt ? formatDate(project.deletedAt) : "—"}</span>
                  <span>内容完整保留，可恢复继续创作</span>
                </div>
                <div className="trash-project-actions">
                  <Button variant="outline" size="sm" onClick={() => onRestore(project.id)}>
                    <ArchiveRestore size={14} /> 恢复项目
                  </Button>
                  <Button variant="destructive" size="sm" onClick={() => onDelete(project.id)}>
                    <Trash2 size={14} /> 永久删除
                  </Button>
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="trash-empty">
          <div className="trash-empty-icon">
            <Trash2 size={23} />
          </div>
          <b>回收站是空的</b>
          <span>移入回收站的项目会在这里保留 7 天。你可以在项目工作台中移入项目。</span>
          <Button variant="default" onClick={onBack}>
            <ArrowLeft size={14} /> 返回项目工作台
          </Button>
        </div>
      )}
    </div>
  );
}

export function ProjectHome({
  projects,
  allProjects,
  query,
  filter,
  trash,
  onQueryChange,
  onFilterChange,
  onNew,
  onSelect,
  onTrash,
  onRestore,
}: {
  projects: ProjectRecord[];
  allProjects: ProjectRecord[];
  query: string;
  filter: HomeFilter;
  trash: boolean;
  onQueryChange: (value: string) => void;
  onFilterChange: (value: HomeFilter) => void;
  onNew: (preset?: CreationPresetId) => void;
  onSelect: (project: ProjectRecord) => void;
  onTrash: (id: string) => void;
  onRestore: (id: string) => void;
}) {
  const filters: Array<{ id: HomeFilter; label: string }> = [
    { id: "all", label: "全部" },
    { id: "generating", label: "生成中" },
    { id: "ready", label: "已就绪" },
    { id: "draft", label: "草稿" },
    { id: "failed", label: "需处理" },
  ];
  const statusLabel: Record<ProjectStatus, string> = {
    draft: "草稿",
    generating: "生成中",
    ready: "已就绪",
    failed: "需处理",
  };
  const counts: Record<HomeFilter, number> = {
    all: allProjects.length,
    generating: 0,
    ready: 0,
    draft: 0,
    failed: 0,
  };
  allProjects.forEach((project) => {
    counts[project.status] += 1;
  });
  return (
    <div className="project-home">
      <div className="project-home-heading">
        <div>
          <div className="eyebrow">
            <span className="eyebrow-mark" /> {trash ? "项目管理" : "工作区"}
          </div>
          <h1>{trash ? "项目回收站" : "你的创作项目"}</h1>
          <p>
            {trash
              ? "移入回收站的项目仍保留全部内容，可以恢复到项目列表。"
              : "集中查看进度，继续编辑，或从新的灵感开始。"}
          </p>
        </div>
        <div className="heading-actions">
          {trash ? (
            <span className="small-chip">项目已移入回收站</span>
          ) : (
            <Button variant="default" onClick={() => onNew()}>
              <Plus size={16} /> 新建项目
            </Button>
          )}
        </div>
      </div>
      {!trash && (
        <section className="project-creation-hub" aria-label="快速开始创作">
          <div className="creation-hub-hero">
            <div className="creation-hub-copy">
              <span className="creation-hub-kicker">
                <Sparkles size={13} /> IDEA TO STORY
              </span>
              <h2>
                一行灵感，<em>开启一部新剧。</em>
              </h2>
              <p>从故事架构到分集剧本、角色与分镜，在一条可追踪、可编辑的创作流程中完成。</p>
              <Button variant="default" onClick={() => onNew()}>
                <WandSparkles size={15} /> 从空白灵感开始 <ArrowRight size={14} />
              </Button>
            </div>
            <div className="creation-hub-flow" aria-label="创作流程">
              <div>
                <i>01</i>
                <span>
                  <b>故事架构</b>
                  <small>世界观与分集主线</small>
                </span>
              </div>
              <div>
                <i>02</i>
                <span>
                  <b>剧本与视觉</b>
                  <small>人物设定与镜头分镜</small>
                </span>
              </div>
              <div>
                <i>03</i>
                <span>
                  <b>审阅与制作</b>
                  <small>连续性检查与导出</small>
                </span>
              </div>
            </div>
          </div>
          <div className="creation-preset-head">
            <b>从创作方向开始</b>
            <span>预设只会填入可编辑的灵感与风格，不会自动提交任务</span>
          </div>
          <div className="creation-preset-grid">
            {creationPresets.map((preset, index) => (
              <Button
                unstyled
                variant="default"
                size="default"
                className={`creation-preset-card creation-preset-${index}`}
                key={preset.id}
                type="button"
                onClick={() => onNew(preset.id)}
              >
                <span className="creation-preset-icon">
                  <preset.icon size={16} />
                </span>
                <span className="creation-preset-copy">
                  <b>{preset.label}</b>
                  <small>{preset.detail}</small>
                </span>
                <ArrowRight size={14} />
              </Button>
            ))}
          </div>
        </section>
      )}
      {!trash && (
        <>
          <div className="project-stats">
            <article>
              <span>全部项目</span>
              <b>{allProjects.length}</b>
              <small>本地保存</small>
            </article>
            <article>
              <span>进行中</span>
              <b>{counts.generating}</b>
              <small>任务运行中</small>
            </article>
            <article>
              <span>已就绪</span>
              <b>{counts.ready}</b>
              <small>可继续编辑或导出</small>
            </article>
            <article>
              <span>需要处理</span>
              <b>{counts.failed + counts.draft}</b>
              <small>草稿或失败项目</small>
            </article>
          </div>
          <div className="project-toolbar">
            <Label className="project-search">
              <Search size={16} />
              <Input
                value={query}
                onChange={(event) => onQueryChange(event.target.value)}
                placeholder="搜索项目名称、题材或故事方向"
                aria-label="搜索项目"
              />
              {query && (
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => onQueryChange("")}
                  aria-label="清除搜索"
                >
                  <X size={14} />
                </Button>
              )}
            </Label>
            <div className="project-filters" aria-label="按项目状态筛选">
              {filters.map((item) => (
                <Button
                  unstyled
                  variant="default"
                  size="default"
                  key={item.id}
                  className={filter === item.id ? "project-filter selected" : "project-filter"}
                  onClick={() => onFilterChange(item.id)}
                >
                  {item.label}
                  <span>{counts[item.id]}</span>
                </Button>
              ))}
            </div>
          </div>
        </>
      )}
      <div className="project-results-head">
        <h2>
          {trash
            ? "已移入回收站"
            : filter === "all"
              ? "所有项目"
              : filters.find((item) => item.id === filter)?.label}
        </h2>
        <span>{projects.length} 个项目</span>
      </div>
      {projects.length ? (
        <div className="project-card-grid">
          {projects.map((project, index) => (
            <article className="project-home-card" key={project.id}>
              <Button
                className="project-home-open"
                onClick={() => !trash && onSelect(project)}
                disabled={trash}
                aria-label={trash ? `${project.title}，已在回收站` : `打开项目 ${project.title}`}
              >
                <span className={`project-cover project-cover-${index % 4}`}>
                  <span className="project-cover-grain" />
                  <span className="project-cover-tag">{project.genre || "短剧项目"}</span>
                  <span className="project-cover-title">{project.title}</span>
                  <span className="project-cover-meta">
                    {project.aspectRatio} · {project.episodeCount} 集
                  </span>
                </span>
                <span className="project-card-body">
                  <span className="project-card-status">
                    <i className={`project-status-dot status-dot-${project.status}`} />
                    {trash ? "已移入回收站" : statusLabel[project.status]}
                    <small>{formatDate(project.updatedAt)}</small>
                  </span>
                  <b>{project.title}</b>
                  <span className="project-card-direction">
                    {project.storyBible?.logline || project.direction}
                  </span>
                  <span className="project-card-footer">
                    <span>
                      {project.episodeCount} 集 · 每集约 {formatDuration(project.targetDuration)}
                    </span>
                    <span>
                      {trash ? "内容已保留" : "打开项目"} <ArrowRight size={14} />
                    </span>
                  </span>
                </span>
              </Button>
              <div className="project-card-actions">
                {trash ? (
                  <Button variant="outline" size="sm" onClick={() => onRestore(project.id)}>
                    <ArchiveRestore size={14} /> 恢复项目
                  </Button>
                ) : (
                  <Button variant="ghost" size="sm" onClick={() => onTrash(project.id)}>
                    <Trash2 size={14} /> 移入回收站
                  </Button>
                )}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="project-no-results">
          <FolderOpen size={24} />
          <b>{trash ? "回收站是空的" : allProjects.length ? "没有符合条件的项目" : "还没有项目"}</b>
          <span>
            {trash
              ? "移入回收站的项目会保留在这里，支持恢复。"
              : allProjects.length
                ? "试试更短的关键词，或更换状态筛选。"
                : "创建第一个故事项目，生成后会显示在这里。"}
          </span>
          {!trash && allProjects.length === 0 && (
            <Button variant="default" onClick={() => onNew()}>
              <Plus size={15} /> 创建新项目
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
