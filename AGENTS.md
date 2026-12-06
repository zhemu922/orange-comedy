<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Project conventions

- Read the installed Next.js guides under `node_modules/next/dist/docs/` before changing framework conventions. This repository uses the App Router on Next.js 16. Use `src/proxy.ts` for request proxying, `src/instrumentation.ts` for server startup hooks, and Route Handlers under `src/app/api/**/route.ts`; do not add deprecated `middleware.ts`.
- Keep Route Handlers thin: authenticate, validate an `unknown` request body with a reusable parser in `src/lib/request-validation.ts`, call a server-side service/repository, and return a deliberate status and response shape. Do not trust TypeScript casts as runtime validation.
- Keep secrets and Node-only modules on the server. Add `import "server-only"` to server modules that use SQLite, filesystem access, provider credentials, or cryptography. Client components must call APIs and must never import those modules.
- UI belongs under feature folders in `src/components/`; shared primitives go under `src/components/ui/` and shared chat presentation under `src/components/chat/`. App Router pages render their own feature entry; layouts compose navigation and `children` only. Keep page-local drafts, requests, and editing state out of workspace context. Do not recreate a global `Studio` view switch or empty page placeholders. Use focused props, hooks, and shared formatting helpers.
- Workspace navigation must use App Router URLs as its source of truth. Keep path generation and legacy URL normalization in `src/lib/workspace-routes.ts`. Read project/session destinations through the abortable route loader, validate their association before committing view data, and preserve the shared workspace layout across client navigation. Do not add competing local menu state or manual `popstate` handlers.
- Keep `src/lib/database.ts` as the public persistence facade, with focused `database-*.ts` repositories. Importing a repository must not start timers; maintenance and queue startup belong to `src/server/startup.ts`. Schema updates must be additive and safe for existing local databases. Multi-row invariants belong in SQLite transactions. Never replace user edits or generated assets without an explicit user action and a recoverable revision where the feature supports it.
- Long work must enter the persistent SQLite job queue. Do not run model or media generation inside a request handler or use `after()` as a substitute for a durable queue. Persist progress and events; make restart behavior explicit and avoid automatically replaying a potentially billable in-flight provider request.
- Creative/project chat and field-revision remain request-bound SSE (not a durable chat job queue). Soft navigation usually lets the server finish and persist; `createEventStream` cancel only stops emits. Gate UI updates and redirects with `usePageActivity`. Project chat remounts must poll when the last stored turn is a user message (mirror creation-session restore). Do not abort the upstream model solely because the client left, and do not turn chat into the media job queue without an explicit product decision.
- The app is a single-workspace, local-first product. Production mode requires `ORANGECOMEDY_ACCESS_PASSWORD`; all data and media APIs must authorize requests even when the request proxy already checked the cookie. Do not describe this password gate as multi-user identity, role-based access, or tenant isolation.
- Tool activity must be verifiable: show a tool as running only after dispatching it, and show completion only after receiving its backend result. Never fabricate tool traces, search results, sources, statistics, or success states. Distinguish successful execution, no usable results, failure, and no execution; separate sourced facts from model inference or creative suggestions.
- Search responses should provide useful readable findings alongside their sources, not only links or unfiltered search snippets. If sources are inaccessible, irrelevant, or insufficient, say so plainly instead of presenting them as a verified trend or authoritative ranking.
- Keep `src/app/globals.css` as the ordered import entry; author named component classes in their owning `src/styles/` stylesheet. Preserve import order while the frozen `src/styles/legacy/` cascade is migrated; do not append more override layers or `!important` in modern feature sheets. Respect the existing light visual system, and include responsive behavior and keyboard/focus states for interactive controls.
- Feature CSS ownership is consolidated: dual-pane layout in `project-conversation.css` / `project-dual-pane.css`, scroll/tabs in `project-scroll.css`, embedded model density in `model-settings-embedded-isolation.css` with finals in `model-layout.css` / `workspace-layout.css`, drawer/inspector chrome in `ui.css`. Remaining cross-file exact-selector overlaps are intentional (`:root` token bridge, `application.css` / `status.css` theme tints, ui primitives over structure). Prefer folding cascade winners into the owner file over stacking another override.
- Layout and typography use the tokens in `src/styles/ui.css` (`--space-*`, `--text-*`, `--page-gutter`, `--inspector-width`, `--sans` / `--serif`). Do not invent a second gutter or type scale in feature sheets. Live surfaces use at least `--text-caption` (12px). When a rule appears ineffective, change the **winning** selector after the cascade (for example drawer width on `.project-ai-drawer.ui-dialog-content` in `ui.css`), not only an earlier feature file. See [docs/design-system.md](docs/design-system.md).
- Keep Route Handlers thin (auth → validate `unknown` → service → status). Keep hooks single-purpose; keep drafts/request/editing state on the page, not in workspace context. Prefer multi-line readable source over compressed one-liners.
- Preserve existing user changes. Before editing broad files, inspect their current diff and make the smallest scoped change.

## Documentation and tool execution

- Keep `README.md` available in both Chinese and English, covering the product, features, local setup, repository structure, architecture boundaries, and validation commands. Any webpage screenshot linked from the README must come from a real running page; never substitute a mockup or fabricated image. Exclude user projects, chat history, credentials, and secrets from screenshots.
- Make tool activity verifiable: show a tool as running only after dispatching it, and show completion only after receiving its backend result. Never fabricate tool traces, search results, sources, statistics, or success states. Distinguish success, no usable results, failure, and no execution; separate sourced facts from model inference or creative suggestions.
- Search responses should provide useful readable findings alongside their sources, not only links or unfiltered snippets. If sources are inaccessible, irrelevant, or insufficient, say so plainly rather than presenting them as a verified trend or authoritative ranking.

## Source formatting

- Keep source code readable and consistently formatted; never minify or compress code just to reduce line count.
- Break long JSX, object literals, function calls, conditions, and chained expressions into clear multi-line structures. Keep one logical operation per line where practical.
- Use the repository Prettier configuration with a 100-character print width. Treat that width as a readability guide, not a reason to split strings or syntax in ways that change behavior; URLs, generated content, and other indivisible literals may exceed it.
- Run `npm run format` after source edits and `npm run format:check` to verify formatting before completion.

## UI components

- Build shared interactive UI from shadcn-style primitives in `src/components/ui/` rather than raw controls in feature pages. Extend the shared layer when a needed primitive is missing.
- Keep Tailwind installed and configured for the shadcn toolchain, but author component styling with named CSS classes in `src/styles/`; do not add Tailwind utility classes to application components.
- Use Radix-backed primitives for accessible keyboard interaction, focus management, menus, selects, and dialogs. Preserve the existing light theme and responsive behavior.

## Validation

- Run `npm test` for request/auth/data/navigation/tool behavior, `npm run lint` for ESLint and the `check:boundaries` runtime import guard, `npx tsc --noEmit` for types, and `npm run build` for the production bundle when changes affect app behavior or server boundaries.
- Browser smoke: `npm run test:e2e` (build + Playwright). Prefer extending `tests/e2e/` for access gate, workspace routes, logout/session clear, and local settings UI. Do not add e2e that call live billable providers; mock or skip generation/render/chat completion against external models.
- Add a focused regression test for new validation, access-control, queue state, SSE disconnect persistence, chat restore/poll, or data-integrity behavior. Do not add tests that merely repeat a component's markup.
- Do not claim that a feature was verified unless its corresponding command completed successfully. For jobs or provider integrations, test the local queue and API boundary without making billable external calls.

## 中文规范

本文件与 README 均维护中英文内容。更新规范时同步更新两种语言，避免其中一种语言的规则过时。Next.js 自动生成的规则块应原样保留。

### 框架与服务端边界

- 修改 Next.js 相关实现前，先阅读本仓库安装版本的 `node_modules/next/dist/docs/` 文档。项目使用 Next.js 16 App Router；请求代理使用 `src/proxy.ts`，服务启动逻辑使用 `src/instrumentation.ts`，API 使用 `src/app/api/**/route.ts`。不要新增已弃用的 `middleware.ts`。
- Route Handler 应保持精简：完成鉴权、用 `src/lib/request-validation.ts` 的可复用解析器校验 `unknown` 请求体、调用服务或数据仓库，并返回明确的状态码和响应结构。TypeScript 类型断言不能代替运行时校验。
- 凭据、文件系统、SQLite、加密与仅 Node.js 可用的模块必须留在服务端。相关服务端模块应添加 `import "server-only"`。客户端组件通过 API 调用服务端，不得直接导入这些模块。
- 当前产品是单工作区、本地优先应用。生产环境必须设置 `ORANGECOMEDY_ACCESS_PASSWORD`；即使请求代理已经检查 Cookie，数据和媒体 API 仍须自行授权。不要将口令门禁描述成多用户身份、角色权限或租户隔离。

### 数据、任务与可靠性

- `src/lib/database.ts` 是持久化公共门面，具体逻辑按职责放在 `database-*.ts` 仓库中。导入数据模块不得隐式启动计时器；维护与队列启动集中到 `src/server/startup.ts`。数据库变更必须采用兼容既有本地数据库的增量迁移；涉及多行约束的写入放在 SQLite 事务中。覆盖用户编辑或生成资产前，必须有明确用户操作，并在功能支持时保留可恢复版本。
- 长时间任务必须进入持久化 SQLite 队列。不得在请求处理器中执行模型或媒体生成，也不得用 `after()` 代替可靠队列。持久化进度与事件，说明进程重启后的行为；不要自动重放可能已经被供应商接收并计费的请求。
- 创作/项目对话与字段修改仍是请求内 SSE，不是与图像/视频同级的持久聊天任务队列。软导航通常仍会让服务端跑完并落库；`createEventStream` 的 cancel 只停止 emit。用 `usePageActivity` 抑制离页后的 UI 更新与跳转。项目对话回页时，若末条为 user，应轮询拉取已落库的助手回复（对齐创作会话恢复）。不要仅因客户端离开就中止上游模型；未经明确产品决策，不要把聊天改造成媒体任务队列。
- 对工具调用保持可核验：只有真实发起后端工具并收到结果后，才显示“正在调用”或“已完成”。不得伪造工具轨迹、搜索结果、来源、统计数据或成功状态。明确区分执行成功、无有效结果、执行失败和未执行；区分来源事实与模型推断或创作建议。
- 搜索结果需要提供有用的可读内容与来源，不要只展示链接或未经筛选的检索片段。来源不可访问、内容不相关或证据不足时，应如实说明，不得包装成热门榜单或权威结论。

### 组件、样式与源码

- UI 按业务放在 `src/components/` 各功能目录；基础控件放在 `ui/`，共用聊天展示放在 `chat/`。App Router 页面渲染自己的业务入口，布局只组合导航和 `children`。草稿、请求和编辑状态归属各自页面，不放进工作区全局上下文。不得重新引入全局 `Studio` 视图分发器或返回空内容的页面占位；使用聚焦 props、Hook 和公共格式化函数。
- 工作区导航以 App Router URL 为唯一页面状态来源；路径生成与旧链接规范化集中在 `src/lib/workspace-routes.ts`。项目和会话通过可取消的路由加载器读取，校验关联关系后再更新视图；客户端导航保留共享工作区布局。不要另建与 URL 竞争的菜单状态，也不要手动监听 `popstate` 恢复页面。
- 交互控件基于 `src/components/ui/` 的 shadcn 风格组件构建；缺少基础控件时扩展共享层。Tailwind 保留为 shadcn 工具链依赖，但`src/app/globals.css` 只保留有序导入，业务样式使用 `src/styles/` 对应文件中的具名 CSS 类；迁移期间保持冻结的 `legacy/` 级联顺序，不再追加覆盖层或在现代 feature 层使用 `!important`，不在组件中堆 Tailwind 工具类。键盘操作、焦点状态、响应式布局与浅色主题必须保持完整。
- Feature 样式归属已收口：双栏布局看 `project-conversation.css` / `project-dual-pane.css`，滚动与 tabs 看 `project-scroll.css`，嵌入模型密度看 `model-settings-embedded-isolation.css`，终态看 `model-layout.css` / `workspace-layout.css`，抽屉 chrome 看 `ui.css`。剩余跨文件精确选择器重叠应为有意分层（`:root` 令牌桥、`application.css` / `status.css` 主题色、ui 原语叠结构）。优先把级联胜出值收进归属文件，不要再堆覆盖层。
- 页面间距、对齐、状态色和交互状态遵循共享设计系统（见 [docs/design-system.md](docs/design-system.md)）。布局与字号使用 `ui.css` 令牌（含 `--sans` / `--serif`）；禁止在 feature 样式里另起一套 gutter；业务字号下限为 `--text-caption`（12px）。样式改动无效时，先核对 `globals.css` 导入顺序并修改真正胜出的选择器（例如项目对话宽度改 `ui.css` 的 `.project-ai-drawer.ui-dialog-content`）。避免靠 `!important`、重复覆盖或页面特例修补全局样式；优先修正样式归属和公共组件。
- Route Handler 保持精简（鉴权 → 校验 `unknown` → 服务 → 状态）；Hook 单职责；草稿/请求/编辑状态留在页面。代码保持清晰、易读，禁止为减少行数而压缩或最小化源码。较长的 JSX、对象、函数调用、条件和链式表达式拆成清楚的多行结构；每行尽量只表达一个逻辑操作。
- 使用项目 Prettier 配置，100 字符作为可读性参考。不要为满足行宽而改变语义或拆坏 URL、生成文本等不可分割字面量。编辑源码后运行 `npm run format`，提交前运行 `npm run format:check`。
- 编辑宽影响文件前先检查当前 diff，尽量做范围最小的改动并保留用户已有工作。

### 页面、文档与验证

- README 应同时提供中文和英文版本，包含项目用途、主要功能、运行方法、目录结构、架构边界和验证命令。README 引用的网页截图必须来自真实运行页面，不得用设计稿或伪造图像冒充；截图不得泄露用户项目内容、聊天记录、凭据或密钥。
- 修改会影响应用行为或服务端边界时运行 `npm test`、`npm run lint`（含运行时依赖边界检查）、`npx tsc --noEmit` 与 `npm run build`。浏览器冒烟用 `npm run test:e2e`（含 build + Playwright）；优先扩展 `tests/e2e/` 覆盖口令门禁、工作区路由、清会话回登录与本地设置 UI，不要新增会打真实计费供应商的 e2e。
- 针对请求校验、权限、队列状态、SSE 断线落库、对话恢复/轮询或数据完整性新增聚焦回归测试；不要只写重复组件标记的测试。
- 只有对应命令成功完成后才报告验证通过。任务队列和模型供应商的验证应覆盖本地队列与 API 边界，不要为验证而发起可能计费的外部生成请求。

## Architecture boundaries / 架构边界

- Server use cases live in `src/server/` and must never import browser components. Client dependency graphs must not reach `server-only`, Node builtins, or `src/server/`, including through facades or dynamic imports. Keep `npm run check:boundaries` passing.
- First-run and resumed generation share stage contracts under `src/server/pipeline/` and `src/lib/prompts/`. Keep progress and checkpoint persistence explicit; do not fork prompts or relax validation in a retry path.
- 服务端用例放在 `src/server/`，不得引用浏览器组件。客户端依赖链不能通过门面或动态导入触达 `server-only`、Node 内置模块或 `src/server/`；保持 `npm run check:boundaries` 通过。
- 首次生成和失败续跑共用 `src/server/pipeline/` 与 `src/lib/prompts/` 的阶段合同。进度与检查点持久化必须明确；不得复制出另一套提示词或在重试时放宽校验。

See / 详见 [docs/architecture.md](docs/architecture.md).
