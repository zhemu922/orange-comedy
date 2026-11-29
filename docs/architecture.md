# Architecture / 架构

## 中文

本文件描述当前代码的职责和仍未完成的治理工作，不以文件行数作为架构质量的唯一标准。

### 请求与页面的依赖方向

```text
App Router page → 功能页面 → 页面 Hook / 共享 UI
                       ↓ HTTP / SSE
Route Handler → 请求校验 → server 用例 → lib 数据仓库 / 供应商适配
```

- `app/(workspace)/layout.tsx` 仅提供工作区上下文、导航外壳及 `children`。页面不是空入口，也不再把业务交给一个全局 `Studio` 分发。
- `components/workspace/` 仅共享导航所需摘要、服务可用性、通知与公共列表操作。项目正文、剧本草稿、模型表单及对话流状态保留在各自页面。
- `components/projects/hooks/` 分别处理项目读取与轮询、资产保存、任务提交和 AI 交互；`components/projects/components/` 展示对应内容。
- `components/settings/models/` 按厂商、目录、分配和 ComfyUI 分视图，状态与保存动作分离。视图通过 `Pick` 限定可访问的控制器字段。错误日志有独立路由和数据读取，不依赖整个模型设置表单。
- `components/chat/` 共享消息展示、执行记录、SSE 解析和历史恢复；纯历史恢复不依赖 JSX。
- `lib/workspace-routes.ts` 统一路径与兼容规则。动态页面等待 Next.js 的异步参数，路由加载器校验项目和会话关联，取消失效读取。长对话完成后不得把已离开的用户重新跳回旧页面。

### 服务端职责

- `api/**/route.ts` 保留鉴权、解析、调用及响应。创作、项目对话、字段修改与模型设置流程已移到 `server/`；设置命令使用有判别字段的联合类型，嵌套目录与视频字段先运行时校验再调用存储。
- `server/creation/` 分开上下文准备、直接资料检索、故事对话和创作草案合并；纯草案字段合并及单集时长优先级可独立测试，对话服务负责 SSE 事件与会话保存。
- `server/research/` 分开公共地址校验及安全网络传输、正文解析、来源榜单与趋势聚合。不能通过另一个直接 `fetch` 绕过公共网络限制。
- `server/pipeline/` 分开首次创作、续跑、阶段模型执行、编剧、分镜、审稿和进度。首次生成与续跑共用编剧实现和同一份提示词合同，检查点与已有资产的保护逻辑保留。
- `server/settings/` 分开模型、厂商和视频用例；`lib/model-settings*.ts` 保留加密配置与供应商适配职责。
- `lib/database.ts`、`lib/pipeline.ts` 和 `lib/creative-tools.ts` 保留稳定公共入口，内部按职责分解。兼容门面不是放置新业务逻辑的容器。数据库导入不再隐式启动清理计时器；`instrumentation.ts → server/startup.ts` 显式启动维护与队列。

### 样式归属与迁移

`app/globals.css` 只导入样式。现有规则按原始顺序分离到 `styles/`，提取时核对 CSS 节点和声明顺序一致，不借重构改变 UI。

- `styles/ui.css`：共享控件和主题变量。
- `styles/status.css`：成功、运行和失败等语义状态。
- `styles/chat.css`：聊天消息与编辑控件；创作对话、项目对话、工具活动和项目资产操作按组件职责分文件。
- `styles/models.css`、`model-error-logs.css`、`model-catalog.css`、`model-layout.css` 与 `model-settings-*.css`：模型中心各独立视图、响应式规则与嵌入工作区适配。
- `styles/workspace-layout.css`、`creative-sessions.css`、`workspace-menu.css` 与 `research-source-links.css`：工作区框架、会话列表、菜单及来源链接。
- `styles/legacy/`：冻结历史主题和旧布局层，不继续追加补丁。

这一步是隔离历史级联，不是完成样式重写。原有 **684 个重复选择器和 30 处 `!important`** 仍保留，不能声称已消除。后续应按页面逐项合并到所属文件，对桌面、折叠侧栏和移动端做视觉对照后再删除旧规则。

### 检查与仍存在的边界

`npm run lint` 同时执行 ESLint 和 `check:boundaries`。后者分析 TypeScript 擦除类型后的静态及字面量动态导入，阻止客户端依赖服务端、服务端依赖 UI、基础控件反向依赖业务视图，以及布局直接挂载业务页面。它不替代构建，也不能识别运行时拼接的任意导入字符串。

回归测试覆盖请求校验、访问口令、SQLite 原子写入与队列、路由关联及取消、工具证据与公共网络地址限制。测试不提交可能计费的生成请求。

剩余工作必须明确区分：

1. 历史 CSS 仍需逐页去重；当前迁移保留级联以保护现有界面。
2. 对话仍采用请求内 SSE，不能把页面离开后的结果保存机制等同于持久聊天任务队列。模型、图像与视频生产任务继续使用现有 SQLite 队列。
3. 端到端浏览器回归覆盖还不完整；构建与静态检查不能证明所有真实供应商协议都正确。
4. 数据、模型适配和部分较大的编辑器仍可按新增业务继续细分。不要为了行数再添加一层仅转发参数的包装，也不要一次性重写数据库或公开 API。

## English

This document describes implemented responsibilities and remaining debt. File length alone is not an architecture standard.

### Dependency direction

```text
App Router page → feature page → page hooks / shared UI
                        ↓ HTTP / SSE
Route Handler → request parser → server use case → repositories / provider adapters
```

Layouts compose the workspace provider, navigation, and `children`. Each page renders its feature entry. Workspace context contains shared navigation summaries, availability, notifications, and list operations; drafts, editing state, model forms, and streams remain page-local.

Project hooks separate loading/polling, asset persistence, task submission, and AI interaction. Model settings separate vendor, catalog, assignment, and ComfyUI views and actions; views expose selected controller fields. Logs load independently. Shared chat rendering, streaming, and history restoration live under `components/chat/`.

URLs determine navigation. Dynamic pages await Next.js parameters. Route loading verifies project/session association and cancels stale reads. A request completing after navigation must not redirect the newly opened page.

### Server responsibilities

Route Handlers authorize, parse, call services, and form responses. Creation, project conversations, field revisions, and settings use cases live under `server/`. Settings inputs are discriminated commands with runtime validation of nested catalogs and video fields.

Creation also isolates draft-field merging and episode-duration precedence as pure, independently tested logic. Research separates restricted public transport, page extraction, ranking sources, and aggregation. Pipeline modules separate initial/resumed orchestration, stage execution, screenwriting, storyboards, review, and progress. Initial and resumed writing share one implementation and prompt contract; persistence checkpoints continue protecting existing assets.

Public `database`, `pipeline`, and `creative-tools` facades retain stable imports. They are compatibility boundaries rather than new business-logic containers. Importing persistence no longer starts maintenance timers; `instrumentation.ts → server/startup.ts` starts maintenance and the durable worker explicitly.

### Styles and remaining debt

`app/globals.css` is an ordered import entry. Rules moved into stylesheet owners with their original node and declaration order preserved. Chat, creation, project conversation, model catalog, error logs, workspace sessions, menus, and project assets have focused stylesheets imported consecutively in their original cascade order. Large project sheets are split by existing feature sections; `styles/legacy/` freezes historical themes and layouts.

This isolates the cascade but does not remove its debt: **684 repeated selectors and 30 `!important` declarations remain**. Consolidate one page at a time, compare desktop/collapsed-sidebar/mobile rendering, then remove the superseded rules. Do not append another global override layer.

`npm run lint` includes `check:boundaries`, which inspects emitted runtime imports, including literal dynamic imports. It rejects client-to-server, server-to-UI, primitive-to-feature, and layout-to-feature dependencies. It cannot analyze arbitrary computed import strings or replace a production build.

Tests cover validation, password access, SQLite/queue integrity, navigation association/cancellation, tool evidence, and public network address restrictions without billable generation calls.

Remaining limitations: CSS consolidation is incomplete; request-bound chat SSE is not a durable chat job queue; browser end-to-end coverage is incomplete; and provider protocols require integration-specific verification. Existing model/media production tasks continue using SQLite jobs. Further module splits should follow ownership and behavior rather than an arbitrary line limit.
