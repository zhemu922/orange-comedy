# OrangeComedy

> [English](#english) · [简体中文](#简体中文)

## 简体中文

OrangeComedy 是一个本地优先的 AI 短剧创作与制作工作台。用户从灵感对话开始，逐步完善故事大纲、人物档案、钩子伏笔和分集剧本，再进入角色设定图、分镜关键帧与视频制作。文本、图片和视频模型分别配置，创作资产与任务记录保存在本地。

### 工作台截图

![OrangeComedy 工作台首页](docs/screenshots/workspace.png)

截图展示新建项目的工作台首页，不包含用户项目、聊天记录或模型凭据。

### 功能概览

- **对话式故事开发**：围绕题材、人物、冲突、集数与视觉方向逐步确认创作方案。
- **分阶段创作**：故事架构、短剧编剧、角色设计、分镜导演和连续性审稿各司其职。
- **短剧剧本与分镜**：剧本以时间码组织；生产设定按每集最长 60 秒校验。
- **可编辑创作资产**：故事设定、人物、分集剧本及视觉资产可在工作区中查看和调整。
- **模型与工具配置**：分别配置文本、图像、视频服务；视频也可接入 ComfyUI。
- **真实工具执行记录**：调用记录来自后端实际执行结果，并保留成功、无结果和失败状态。
- **本地任务与素材**：SQLite 保存项目、任务与进度；生成媒体保存在本地数据目录。

### 本地运行

要求：Node.js 20.9 或更高版本（建议 Node.js 22）。

```bash
npm install
npm run dev
```

打开 <http://127.0.0.1:3001>。“模型与工具”分为三个职责独立的页面：创作配置按剧本、图片、视频展示当前配置，在侧边抽屉中选择模型或手动填写模型 ID，并设置视频接口或 ComfyUI 工作流；模型目录只用于浏览、搜索和筛选模型；厂商设置只负责接入服务、管理凭据、测试连接和读取模型列表。ORANGECOMEDY_DATA_DIR 可以指定 SQLite 数据库与生成素材的存放目录；未设置时使用仓库下的 ./data。

供应商凭据会加密后保存在服务端，不会返回给浏览器。迁移数据目录时，需将 data/.model-profiles.key 与加密后的配置一并备份并妥善保管。不要把 data/、API Key、数据库或加密密钥提交到版本库。

图片生成是可选功能；生成角色设定图或分镜关键帧前，需要分配支持图片生成的模型。视频制作支持供应商视频模型或 ComfyUI。视频 API 的提交与状态协议因供应商而异，应按服务商文档配置；供应商调用可能产生费用。FFmpeg 也是可选项。未安装时可以分别预览和下载片段，但应用不会声称已合成为最终 MP4。

### 生产环境访问

生产模式要求设置至少 12 个字符的随机口令 ORANGECOMEDY_ACCESS_PASSWORD。应用提供单工作区口令门禁与 HttpOnly、SameSite Cookie，不是多用户身份系统、项目所有权、角色权限或租户隔离。当前产品适用于可信的单人操作或受控私有网络，不应将该门禁描述为面向公网的多租户安全方案。

```bash
ORANGECOMEDY_ACCESS_PASSWORD='请替换为随机长口令' npm run build
ORANGECOMEDY_ACCESS_PASSWORD='使用相同口令' npm run start
```

请通过部署平台的密钥管理功能设置口令，不要提交到源代码。登录 API 是公开入口，其余数据和媒体 API 都会在处理请求时校验访问权限。

### 创作流程

1. 制片人 / 故事架构师完善核心创意、故事设定、人物关系与分集节拍。
2. 短剧编剧为每集写出可执行的时间码剧本，单集时长不超过 60 秒。
3. 角色设计师定义稳定的外观、服装、声音和参考提示词。
4. 分镜导演将剧本拆成带时长、动作、对白、镜头、声音及图片/视频提示词的镜头。
5. 连续性编辑检查故事逻辑、节奏、资产与制作连续性。
6. 可选媒体任务使用已配置的服务生成角色图、关键帧和视频片段。

项目与执行阶段记录保存在 SQLite。创建项目和初始任务通过事务一起写入。SQLite 持久任务队列可恢复尚未开始的任务；若进程停止时供应商请求仍在执行，应用不会盲目重放可能已计费的请求，而会标记中断、保留已保存产物，并允许支持检查点的创作阶段继续处理。该队列服务于单个应用实例，不是分布式任务系统或高可用集群。

“AI 执行记录”展示本次实际加载的 Skill、真实调用的工具、模型阶段和资产保存事件。系统不应将未执行的工具伪装成已调用，也不会在记录中保存 API Key 或完整提示词。

### API 概览

- `GET /api/health`：健康检查。
- `GET /api/settings`、`POST /api/settings`、`PATCH /api/settings`：读取非敏感模型状态并测试或保存设置。
- `GET /api/projects`、`POST /api/projects`：读取项目列表或创建项目。
- `GET /api/projects/:id`、`POST /api/projects/:id/generate`：读取项目或排入创作任务。
- `POST /api/projects/:id/creative-chat`：继续项目创作对话。
- `GET /api/jobs/:id`：读取持久任务进度及阶段事件。
- `PATCH /api/episodes/:id`：保存剧本修改。
- `POST /api/projects/:id/characters/:characterId/image`：生成角色设定图。
- `POST /api/projects/:id/shots/:shotId/image`：生成分镜关键帧。
- `POST /api/projects/:id/render`：排入视频渲染任务或返回可用的预览结果。
- `GET /api/projects/:id/export`、`GET /api/media/:path`：导出项目或读取本地生成素材。

### 项目结构

```text
src/
  app/
    (workspace)/                 共享布局；各 page.tsx 渲染对应业务页面
      sessions/[sessionId]/      独立创作会话
      projects/[projectId]/      项目内容与 discussions/[sessionId] 讨论
      settings/                  模型分类与独立错误日志
      skills/、trash/            技能与回收站
    api/                         鉴权、运行时校验、服务调用和 HTTP 响应
    login/                       工作区访问页面
    globals.css                  有序样式入口，不承载页面样式
    layout.tsx                   根布局
  components/
    workspace/                   侧栏、共享摘要、通知、路由数据加载
    creation/                    首页、会话页面、预设与会话 API
    projects/
      components/                故事、剧本、人物、分镜、视频与运行记录
      hooks/                     项目读取、资产保存、生成和 AI 编辑
      project-workspace.tsx      项目页面组合，不管理其他页面
    settings/
      models/                    厂商、目录、分配、ComfyUI 视图与操作 Hook
      error-logs-page.tsx        独立日志页面
    chat/                        消息、执行过程、SSE 客户端与历史恢复
    skills/                      技能页面与编辑器
    ui/                          共享交互基础组件
  server/
    creation/                    创作上下文、资料检索与故事对话
    projects/                    项目对话与字段修改服务
    pipeline/                    首次生成、续跑、编剧、分镜、审稿与进度
    research/                    安全网络访问、网页解析、榜单与趋势检索
    settings/                    厂商、模型与视频设置用例
    startup.ts                   显式启动队列和维护计时器
  lib/
    database.ts                  持久化公共入口（兼容门面）
    database-*.ts                连接、增量 schema、项目/会话/任务/资产仓库
    pipeline.ts、creative-tools.ts 流水线与工具公共入口
    agents.ts、llm-transport.ts、llm/   模型编排与传输（超时/流式/兼容回退）
    model-settings*.ts           供应商、模型用途与加密配置存储
    request-validation.ts        请求解析公共入口
    settings-validation.ts       类型化设置命令与嵌套输入校验
    prompts/                     共用提示词与生成合同
    workspace-routes.ts          路径生成、菜单归属与旧链接兼容
    types.ts                     共享领域类型
  styles/
    legacy/                      冻结的历史样式，按原顺序保留
    ui.css、status.css           基础组件与语义状态色
    chat.css、creation-chat-*.css 对话控件、创作流程与活动状态
    project-*.css                项目资产、对话、文本和工作区样式
    models.css、model-catalog.css 模型视图与目录样式
    model-error-logs.css            独立错误日志视图样式
    workspace-*.css、creative-sessions.css 工作区、会话和菜单样式
  proxy.ts                       访问代理
  instrumentation.ts             服务端启动入口
skills/                           生产合同与第一方漫剧技能
scripts/                          开发、构建和架构边界检查
tests/                           校验、鉴权、数据完整性、路由和工具回归
docs/architecture.md             当前架构、依赖方向与待处理债务
docs/design-system.md            布局/字号令牌与样式归属（配色仍在 ui.css）
docs/screenshots/workspace.png    真实工作台截图
data/                            本地数据与生成素材（忽略）
```

### 页面路由与导航

工作区路由位于 `src/app/(workspace)/`，路由组名不出现在 URL 中。公共布局只组合 `WorkspaceProvider`、侧栏与 `children`；每个 `page.tsx` 渲染自己的业务页面。会话内容、项目草稿、AI 编辑和模型表单状态归属各自页面，不再由一个 `Studio` 组件切换全部视图。

| 页面                | URL                                                                                     |
| ------------------- | --------------------------------------------------------------------------------------- |
| 创作首页            | `/`、`/sessions`                                                                        |
| 独立创作会话        | `/sessions/[sessionId]`                                                                 |
| 项目管理 / 项目内容 | `/projects`、`/projects/[projectId]`                                                    |
| 项目讨论            | `/projects/[projectId]/discussions/[sessionId]`                                         |
| Skill / 回收站      | `/skills`、`/trash`                                                                     |
| 模型中心            | `/settings/models`（用途首页）；`/settings/models/vendors`、`catalog`、`assignments?kind=text\|image\|video`、`comfyui` |
| 错误日志            | `/settings/logs`                                                                        |

`src/lib/workspace-routes.ts` 统一生成路径、解析菜单归属及兼容旧的 `?tab=` 链接。菜单高亮以 URL 为准；`components/workspace/workspace-route-loader.ts` 读取项目和会话，校验归属后再交给对应页面，导航离开时取消旧读取请求。URL 保存页面位置，聊天和项目内容仍通过服务端 SQLite 持久化。普通子路由切换保留共享布局；整页刷新会重新读取服务端内容，不保证保留未提交的输入。

### 开发与验证

```bash
npm test              # 校验、鉴权、数据、路由与工具回归
npm run lint          # ESLint + architecture boundaries
npx tsc --noEmit      # TypeScript 类型检查
npm run build         # 生产构建
npm run test:e2e      # Playwright 登录与访问边界回归
npm audit --omit=dev  # 生产依赖安全审计
npm run format        # 格式化源码
npm run format:check  # 检查格式
```

本项目使用 Next.js 16 App Router。修改框架约定前，请先阅读 node_modules/next/dist/docs/ 中安装版本对应的文档。组件、API、数据访问与验证规范见 [AGENTS.md](AGENTS.md)。

### 当前边界

OrangeComedy 是单工作区、本地优先应用。口令门禁不提供多用户身份或项目级授权；SQLite 工作进程不是分布式队列；本地素材存储也不等同于对象存储或高可用部署。公网、多租户或规模化生产部署需要单独设计身份、授权、队列、存储、监控和恢复能力。

当前代码分层与剩余技术债见 [docs/architecture.md](docs/architecture.md)。布局与字号令牌见 [docs/design-system.md](docs/design-system.md)。历史产品边界与架构调研见 [docs/research-and-architecture.md](docs/research-and-architecture.md)。

---

## English

OrangeComedy is a local-first workspace for AI-assisted short-drama development and production. Start with a creative conversation and refine the story outline, character bible, hooks, and episode scripts. Continue with character references, storyboard keyframes, and video production. Text, image, and video models are configured separately, while creative assets and job history are stored locally.

### Workspace screenshot

![OrangeComedy workspace home](docs/screenshots/workspace.png)

This is a clean capture of the new-project workspace. It contains no user project, chat history, or model credentials.

### Features

- **Conversational story development**: clarify genre, characters, conflict, episode count, and visual direction step by step.
- **Specialist creative stages**: story architecture, screenwriting, character design, storyboarding, and continuity review.
- **Timed scripts and storyboards**: scripts use timecodes, with a maximum episode duration of 60 seconds.
- **Editable creative assets**: review and revise story settings, characters, episode scripts, and visual assets.
- **Model and tool configuration**: configure text, image, and video services independently; video can also use ComfyUI.
- **Grounded tool execution history**: records reflect backend execution and preserve success, no-result, and failure states.
- **Local jobs and media**: SQLite stores projects, jobs, and progress; generated media stays in the local data directory.

### Run locally

Requirements: Node.js 20.9 or newer (Node.js 22 recommended).

```bash
npm install
npm run dev
```

Open <http://127.0.0.1:3001>. **模型与工具** (Models & Tools) separates three responsibilities. Creation configuration shows script, image, and video assignments; a side drawer lets you choose a model or enter its ID and configure provider video interfaces or ComfyUI workflows. The model catalog is read-only, with search and filters. Provider settings handle connections, credentials, connection tests, and model discovery. Set ORANGECOMEDY_DATA_DIR to choose where the SQLite database and generated media are stored; the default is ./data in the repository.

Provider credentials are encrypted on the server and are never returned to the browser. When migrating the data directory, back up data/.model-profiles.key together with the encrypted settings and keep both private. Never commit data/, API keys, databases, or encryption keys.

Image generation is optional. Assign an image-capable model before generating character references or storyboard keyframes. Video production supports a provider video model or ComfyUI. Video APIs differ between providers; configure submit and status fields according to the vendor documentation. Provider calls may incur charges. FFmpeg is optional; without it, clips can be previewed and downloaded individually, but the app will not claim to have assembled a final MP4.

### Production access

Production mode requires a random ORANGECOMEDY_ACCESS_PASSWORD of at least 12 characters. The app provides a single-workspace password gate with an HttpOnly, SameSite cookie. This is not multi-user identity, project ownership, role-based access, or tenant isolation. The current product is intended for a trusted single operator or a controlled private network, not as a multi-customer security solution exposed to the public internet.

```bash
ORANGECOMEDY_ACCESS_PASSWORD='replace-with-a-long-random-secret' npm run build
ORANGECOMEDY_ACCESS_PASSWORD='use-the-same-secret' npm run start
```

Set the password in your deployment platform's secret manager, not in source control. The login API is intentionally public; all other data and media APIs verify access while handling each request.

### Creative workflow

1. The producer / story architect refines the premise, story bible, cast, and episode beats.
2. The screenwriter writes a performable, timecoded script for each episode, up to 60 seconds per episode.
3. The character designer defines consistent appearance, costumes, voice, and reference prompts.
4. The storyboard director turns scripts into timed shots with action, dialogue, camera, sound, and image/video prompts.
5. The continuity editor checks story logic, pacing, assets, and production continuity.
6. Optional media jobs use configured services to generate character images, keyframes, and video clips.

Projects and stage events are stored in SQLite. A transaction creates a project and its initial job together. The SQLite-backed queue recovers jobs that had not started when the process stopped. If a provider request was already in flight, the app does not blindly replay a request that may have been accepted and billed. It marks the job as interrupted, preserves saved output, and lets supported creative stages continue from checkpoints. This queue serves one application instance; it is not a distributed job system or a high-availability cluster.

The “AI 执行记录” (AI execution history) shows Skills loaded for the current run, tools actually called, model stages, and asset-save events. Unexecuted tools must never be presented as called, and records do not store API keys or complete prompts.

### API overview

- `GET /api/health`: health check.
- `GET /api/settings`, `POST /api/settings`, `PATCH /api/settings`: read non-secret model status and test or save settings.
- `GET /api/projects`, `POST /api/projects`: list or create projects.
- `GET /api/projects/:id`, `POST /api/projects/:id/generate`: read a project or enqueue creative work.
- `POST /api/projects/:id/creative-chat`: continue a project conversation.
- `GET /api/jobs/:id`: read persisted job progress and stage events.
- `PATCH /api/episodes/:id`: save script edits.
- `POST /api/projects/:id/characters/:characterId/image`: generate a character reference.
- `POST /api/projects/:id/shots/:shotId/image`: generate a storyboard keyframe.
- `POST /api/projects/:id/render`: enqueue video rendering or return an available preview result.
- `GET /api/projects/:id/export`, `GET /api/media/:path`: export a project or read locally generated media.

### Page routes and navigation

Workspace routes live in `src/app/(workspace)/`; the group name is omitted from URLs. The layout composes only `WorkspaceProvider`, navigation, and `children`. Every `page.tsx` renders its own feature page. Conversation content, project drafts, AI editing, and model forms belong to their pages instead of a single view-switching `Studio` component.

| Page                   | URL                                                                                     |
| ---------------------- | --------------------------------------------------------------------------------------- |
| Creative home          | `/`, `/sessions`                                                                        |
| Creation conversation  | `/sessions/[sessionId]`                                                                 |
| Project list / content | `/projects`, `/projects/[projectId]`                                                    |
| Project discussion     | `/projects/[projectId]/discussions/[sessionId]`                                         |
| Skills / trash         | `/skills`, `/trash`                                                                     |
| Model center           | `/settings/models` (purpose overview); `/settings/models/vendors`, `catalog`, `assignments?kind=text\|image\|video`, `comfyui` |
| Error logs             | `/settings/logs`                                                                        |

`src/lib/workspace-routes.ts` owns path generation, menu resolution, and legacy `?tab=` links. The URL determines the selected menu. `components/workspace/workspace-route-loader.ts` fetches and validates project/session associations before the destination page commits the result, and navigation cancels obsolete requests. URLs identify locations; SQLite persists conversations and project content. Client navigation preserves the shared layout; a full reload reads saved server content again and does not guarantee restoration of unsent input.

### Project structure

```text
src/
  app/
    (workspace)/                 Shared layout; each page renders its feature
      sessions/[sessionId]/      Independent creative conversation
      projects/[projectId]/      Project content and discussions/[sessionId]
      settings/                  Model categories and independent logs
      skills/, trash/            Skills and trash
    api/                         Authorization, parsing, service calls, HTTP responses
    login/                       Workspace access page
    globals.css                  Ordered stylesheet entry only
    layout.tsx                   Root layout
  components/
    workspace/                   Sidebar, shared summaries, notifications, route loader
    creation/                    Home, session page, presets, session API
    projects/
      components/                Story, scripts, characters, shots, video, activity
      hooks/                     Loading, asset saves, generation, AI editing
      project-workspace.tsx      Project page composition only
    settings/
      models/                    Vendor/catalog/assignment/ComfyUI views and actions
      error-logs-page.tsx        Independent logs page
    chat/                        Messages, activity, client SSE, history restoration
    skills/                      Skills page and editor
    ui/                          Shared interactive primitives
  server/
    creation/                    Creation context, research, story conversation
    projects/                    Project conversation and field revision
    pipeline/                    Initial/resumed runs, writing, shots, review, progress
    research/                    Safe transport, page parsing, rankings, trend research
    settings/                    Vendor, model, video configuration use cases
    startup.ts                   Explicit queue and maintenance startup
  lib/
    database.ts                  Public persistence facade
    database-*.ts                Connection, additive schema, focused repositories
    pipeline.ts, creative-tools.ts Public workflow and tool facades
    agents.ts, llm-transport.ts, llm/   Model orchestration and transport (timeouts/stream/fallback)
    model-settings*.ts           Provider assignments and encrypted configuration
    request-validation.ts        Public request parser entry
    settings-validation.ts       Typed settings commands and nested validation
    prompts/                     Shared prompts and generation contracts
    workspace-routes.ts          Paths, menu ownership, legacy links
    types.ts                     Shared domain types
  styles/
    legacy/                      Frozen historical cascade in original order
    ui.css, status.css           Primitives and semantic status colors
    chat.css, creation-chat-*.css Chat controls, creation flow, and activity
    project-*.css                Project assets, conversation, text, and layout
    models.css, model-catalog.css Model views and catalog
    model-error-logs.css           Independent error-log view styles
    workspace-*.css, creative-sessions.css Workspace, sessions, and menu styles
  proxy.ts                       Access proxy
  instrumentation.ts             Server startup entry
skills/                           Production contract and first-party manhua skills
scripts/                          Development, build, architecture checks
tests/                            Validation, auth, data, navigation, tool regressions
docs/architecture.md              Current boundaries and remaining technical debt
docs/design-system.md             Layout/type tokens and stylesheet ownership (colors stay in ui.css)
docs/screenshots/workspace.png    Real workspace screenshot
data/                             Local data and generated media (ignored)
```

### Development and validation

```bash
npm test              # Validation, auth, data, route, and tool regressions
npm run lint          # ESLint + architecture boundaries
npx tsc --noEmit      # TypeScript checks
npm run build         # Production build
npm run test:e2e      # Playwright access and login regression
npm audit --omit=dev  # Production dependency security audit
npm run format        # Format source files
npm run format:check  # Verify formatting
```

This project uses the Next.js 16 App Router. Before changing framework conventions, read the installed documentation under node_modules/next/dist/docs/. See [AGENTS.md](AGENTS.md) for component, API, persistence, and validation conventions.

### Current boundaries

OrangeComedy is a single-workspace, local-first application. The password gate does not provide multi-user identity or project-level authorization; the SQLite worker is not a distributed queue; and local media storage is not object storage or a high-availability deployment. Public, multi-tenant, or large-scale production deployments need separate identity, authorization, queue, storage, monitoring, and recovery designs.

See [docs/architecture.md](docs/architecture.md) for current code boundaries and remaining debt; [docs/design-system.md](docs/design-system.md) for layout/type tokens; [docs/research-and-architecture.md](docs/research-and-architecture.md) covers the earlier product research.
