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

打开 <http://127.0.0.1:3001>。从“模型与工具”配置供应商连接和模型用途。ORANGECOMEDY_DATA_DIR 可以指定 SQLite 数据库与生成素材的存放目录；未设置时使用仓库下的 ./data。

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
    api/                         Route Handlers：鉴权、校验和响应
      auth/login/                工作区登录与退出
      creative-chat/             新建项目与创作对话 API
      projects/                  项目、生成、资产、导出与渲染 API
      jobs/                      持久任务进度和事件记录
      settings/                  模型供应商、分配与服务配置
      media/                     本地生成素材读取
    login/                       工作区访问页面
    settings/models/             模型配置页面
    layout.tsx                   根布局与全局样式入口
    globals.css                  共享样式与设计变量
  components/
    ui/                           共享交互组件
    creative-chat-ui.tsx         对话消息、执行记录和方案展示
    creative-workspaces.tsx      创作对话与执行流程界面
    creative-project-chat.tsx    项目内 AI 编辑抽屉
    project-home-workspaces.tsx  欢迎页、项目列表与回收站
    text-workspaces.tsx          故事设定、钩子、剧本与修订
    project-asset-workspaces.tsx 人物档案与分镜素材
    video-preview-workspace.tsx  视频选择、预览与导出
    skills-workspace.tsx         Skill 查看、编辑与启用
    studio.tsx                    页面状态协调与工作区组合
    model-settings-page.tsx       模型和供应商配置界面
  lib/
    access-auth.ts                口令会话与 API 鉴权
    agents.ts                     模型请求、重试与结构化结果校验
    creative-tools.ts             搜索和创作资料工具
    database.ts                   SQLite 结构、迁移与数据访问
    error-logs.ts                 应用错误记录
    media.ts                      图片、视频、ComfyUI 与 FFmpeg 适配
    media-jobs.ts                 图片和视频持久任务执行
    model-settings.ts             供应商、模型用途与密钥存储
    pipeline.ts                   创作流水线与可续接检查点
    production-limits.ts          集数、单集时长和分镜限制
    request-validation.ts         API 请求运行时校验
    creative-chat-intent.ts       创作对话意图识别
    tool-truth.ts                 工具执行状态与证据校验
    skill-catalog.ts              创作阶段与 Skill 元信息
    skills.ts                     Skill 读取与自定义版本
    task-queue.ts                 SQLite 持久任务队列
    types.ts                      共享领域类型
  proxy.ts                        工作区访问请求代理
  instrumentation.ts              启动 Node.js 任务工作进程
skills/
  production-contract.md          创作与制作共同约束
  upstream/                       开源 Skill 来源副本与许可
  UPSTREAM-ADAPTATIONS.md          上游来源及适配说明
scripts/                           开发和生产环境脚本
tests/                             API 校验与鉴权回归测试
docs/
  research-and-architecture.md    产品与架构调研
  screenshots/workspace.png      README 工作台截图
data/                              本地数据库、密钥和生成素材（忽略）
```

### 开发与验证

```bash
npm test              # 请求校验和访问控制回归测试
npm run lint          # ESLint
npx tsc --noEmit      # TypeScript 类型检查
npm run build         # 生产构建
npm run format        # 格式化源码
npm run format:check  # 检查格式
```

本项目使用 Next.js 16 App Router。修改框架约定前，请先阅读 node_modules/next/dist/docs/ 中安装版本对应的文档。组件、API、数据访问与验证规范见 [AGENTS.md](AGENTS.md)。

### 当前边界

OrangeComedy 是单工作区、本地优先应用。口令门禁不提供多用户身份或项目级授权；SQLite 工作进程不是分布式队列；本地素材存储也不等同于对象存储或高可用部署。公网、多租户或规模化生产部署需要单独设计身份、授权、队列、存储、监控和恢复能力。

更多产品边界与架构调研见 [docs/research-and-architecture.md](docs/research-and-architecture.md)。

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

Open <http://127.0.0.1:3001>. Configure provider connections and model purposes under **模型与工具** (Models & Tools). Set ORANGECOMEDY_DATA_DIR to choose where the SQLite database and generated media are stored; the default is ./data in the repository.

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

### Project structure

```text
src/
  app/
    api/                         Route Handlers: auth, validation, responses
      auth/login/                Workspace login and logout
      creative-chat/             New-project and creative conversation APIs
      projects/                  Project, generation, assets, export, rendering APIs
      jobs/                      Persisted job progress and event history
      settings/                  Model vendor, assignment, and service settings
      media/                     Local generated-media delivery
    login/                       Workspace access page
    settings/models/             Model settings page
    layout.tsx                   Root layout and global style entry point
    globals.css                  Shared styles and design tokens
  components/
    ui/                           Shared interactive primitives
    creative-chat-ui.tsx         Chat messages, execution history, and plan display
    creative-workspaces.tsx      Creation chat and execution-flow views
    creative-project-chat.tsx    Project-scoped AI editing drawer
    project-home-workspaces.tsx  Welcome, project list, and trash views
    text-workspaces.tsx          Story bible, hooks, scripts, and revisions
    project-asset-workspaces.tsx Character profiles and storyboard assets
    video-preview-workspace.tsx  Video selection, preview, and export
    skills-workspace.tsx         Skill viewing, editing, and activation
    studio.tsx                    Page state coordination and workspace composition
    model-settings-page.tsx       Model and vendor settings interface
  lib/
    access-auth.ts                Password session and API authorization
    agents.ts                     Model transport, retries, output validation
    creative-tools.ts             Search and creative research tools
    database.ts                   SQLite schema, migrations, and data access
    error-logs.ts                 Application error records
    media.ts                      Image, video, ComfyUI, and FFmpeg adapters
    media-jobs.ts                 Persistent image/video job execution
    model-settings.ts             Vendors, model purposes, and secret storage
    pipeline.ts                   Creative pipeline and resumable checkpoints
    production-limits.ts          Episode, duration, and shot limits
    request-validation.ts         Runtime API input validation
    creative-chat-intent.ts       Creative conversation intent detection
    tool-truth.ts                  Tool execution state and evidence checks
    skill-catalog.ts              Creative stages and Skill metadata
    skills.ts                     Skill loading and custom versions
    task-queue.ts                 SQLite-backed job queue
    types.ts                      Shared domain types
  proxy.ts                        Workspace access request proxy
  instrumentation.ts              Starts the Node.js task worker
skills/
  production-contract.md          Shared creative and production constraints
  upstream/                       Open-source Skill sources and licenses
  UPSTREAM-ADAPTATIONS.md          Upstream provenance and adaptation notes
scripts/                           Development and production scripts
tests/                             API validation and auth regression tests
docs/
  research-and-architecture.md    Product and architecture research
  screenshots/workspace.png      README workspace screenshot
data/                              Local database, keys, and generated media (ignored)
```

### Development and validation

```bash
npm test              # Request validation and access-control regressions
npm run lint          # ESLint
npx tsc --noEmit      # TypeScript checks
npm run build         # Production build
npm run format        # Format source files
npm run format:check  # Verify formatting
```

This project uses the Next.js 16 App Router. Before changing framework conventions, read the installed documentation under node_modules/next/dist/docs/. See [AGENTS.md](AGENTS.md) for component, API, persistence, and validation conventions.

### Current boundaries

OrangeComedy is a single-workspace, local-first application. The password gate does not provide multi-user identity or project-level authorization; the SQLite worker is not a distributed queue; and local media storage is not object storage or a high-availability deployment. Public, multi-tenant, or large-scale production deployments need separate identity, authorization, queue, storage, monitoring, and recovery designs.

See [docs/research-and-architecture.md](docs/research-and-architecture.md) for product boundaries and architecture research.
