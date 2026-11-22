<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Project conventions

- Read the installed Next.js guides under `node_modules/next/dist/docs/` before changing framework conventions. This repository uses the App Router on Next.js 16. Use `src/proxy.ts` for request proxying, `src/instrumentation.ts` for server startup hooks, and Route Handlers under `src/app/api/**/route.ts`; do not add deprecated `middleware.ts`.
- Keep Route Handlers thin: authenticate, validate an `unknown` request body with a reusable parser in `src/lib/request-validation.ts`, call a server-side service/repository, and return a deliberate status and response shape. Do not trust TypeScript casts as runtime validation.
- Keep secrets and Node-only modules on the server. Add `import "server-only"` to server modules that use SQLite, filesystem access, provider credentials, or cryptography. Client components must call APIs and must never import those modules.
- UI belongs under `src/components/`; shared primitives go under `src/components/ui/`. Keep `studio.tsx` as a page-level state coordinator, and move self-contained view/interaction units into named components with focused props. Avoid duplicating UI, state transitions, or formatting helpers.
- Keep project persistence in `src/lib/database.ts`. Schema updates must be additive and safe for existing local databases. Multi-row invariants belong in SQLite transactions. Never replace user edits or generated assets without an explicit user action and a recoverable revision where the feature supports it.
- Long work must enter the persistent SQLite job queue. Do not run model or media generation inside a request handler or use `after()` as a substitute for a durable queue. Persist progress and events; make restart behavior explicit and avoid automatically replaying a potentially billable in-flight provider request.
- The app is a single-workspace, local-first product. Production mode requires `ORANGECOMEDY_ACCESS_PASSWORD`; all data and media APIs must authorize requests even when the request proxy already checked the cookie. Do not describe this password gate as multi-user identity, role-based access, or tenant isolation.
- Tool activity must be verifiable: show a tool as running only after dispatching it, and show completion only after receiving its backend result. Never fabricate tool traces, search results, sources, statistics, or success states. Distinguish successful execution, no usable results, failure, and no execution; separate sourced facts from model inference or creative suggestions.
- Search responses should provide useful readable findings alongside their sources, not only links or unfiltered search snippets. If sources are inaccessible, irrelevant, or insufficient, say so plainly instead of presenting them as a verified trend or authoritative ranking.
- Prefer named CSS component classes in `src/app/globals.css`, respect the existing light visual system, and include responsive behavior and keyboard/focus states for interactive controls.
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
- Keep Tailwind installed and configured for the shadcn toolchain, but author component styling with named CSS classes in `src/app/globals.css`; do not add Tailwind utility classes to application components.
- Use Radix-backed primitives for accessible keyboard interaction, focus management, menus, selects, and dialogs. Preserve the existing light theme and responsive behavior.

## Validation

- Run `npm test` for request/auth behavior, `npm run lint` for static checks, `npx tsc --noEmit` for types, and `npm run build` for the production bundle when changes affect app behavior or server boundaries.
- Add a focused regression test for new validation, access-control, queue state, or data-integrity behavior. Do not add tests that merely repeat a component's markup.
- Do not claim that a feature was verified unless its corresponding command completed successfully. For jobs or provider integrations, test the local queue and API boundary without making billable external calls.

## 中文规范

本文件与 README 均维护中英文内容。更新规范时同步更新两种语言，避免其中一种语言的规则过时。Next.js 自动生成的规则块应原样保留。

### 框架与服务端边界

- 修改 Next.js 相关实现前，先阅读本仓库安装版本的 `node_modules/next/dist/docs/` 文档。项目使用 Next.js 16 App Router；请求代理使用 `src/proxy.ts`，服务启动逻辑使用 `src/instrumentation.ts`，API 使用 `src/app/api/**/route.ts`。不要新增已弃用的 `middleware.ts`。
- Route Handler 应保持精简：完成鉴权、用 `src/lib/request-validation.ts` 的可复用解析器校验 `unknown` 请求体、调用服务或数据仓库，并返回明确的状态码和响应结构。TypeScript 类型断言不能代替运行时校验。
- 凭据、文件系统、SQLite、加密与仅 Node.js 可用的模块必须留在服务端。相关服务端模块应添加 `import "server-only"`。客户端组件通过 API 调用服务端，不得直接导入这些模块。
- 当前产品是单工作区、本地优先应用。生产环境必须设置 `ORANGECOMEDY_ACCESS_PASSWORD`；即使请求代理已经检查 Cookie，数据和媒体 API 仍须自行授权。不要将口令门禁描述成多用户身份、角色权限或租户隔离。

### 数据、任务与可靠性

- 项目持久化集中在 `src/lib/database.ts`。数据库变更必须采用兼容既有本地数据库的增量迁移；涉及多行约束的写入放在 SQLite 事务中。覆盖用户编辑或生成资产前，必须有明确用户操作，并在功能支持时保留可恢复版本。
- 长时间任务必须进入持久化 SQLite 队列。不得在请求处理器中执行模型或媒体生成，也不得用 `after()` 代替可靠队列。持久化进度与事件，说明进程重启后的行为；不要自动重放可能已经被供应商接收并计费的请求。
- 对工具调用保持可核验：只有真实发起后端工具并收到结果后，才显示“正在调用”或“已完成”。不得伪造工具轨迹、搜索结果、来源、统计数据或成功状态。明确区分执行成功、无有效结果、执行失败和未执行；区分来源事实与模型推断或创作建议。
- 搜索结果需要提供有用的可读内容与来源，不要只展示链接或未经筛选的检索片段。来源不可访问、内容不相关或证据不足时，应如实说明，不得包装成热门榜单或权威结论。

### 组件、样式与源码

- UI 放在 `src/components/`，可复用的共享控件放在 `src/components/ui/`。`studio.tsx` 负责页面级状态协调；自包含视图和交互应拆成具名组件并通过聚焦的 props 组合，避免重复状态逻辑与格式化函数。
- 交互控件基于 `src/components/ui/` 的 shadcn 风格组件构建；缺少基础控件时扩展共享层。Tailwind 保留为 shadcn 工具链依赖，但业务组件样式使用 `src/app/globals.css` 中具名 CSS 类，不在组件中堆 Tailwind 工具类。键盘操作、焦点状态、响应式布局与浅色主题必须保持完整。
- 页面间距、对齐、状态色和交互状态遵循共享设计系统。避免靠 `!important`、重复覆盖或页面特例修补全局样式；优先修正样式归属和公共组件。
- 代码保持清晰、易读，禁止为减少行数而压缩或最小化源码。较长的 JSX、对象、函数调用、条件和链式表达式拆成清楚的多行结构；每行尽量只表达一个逻辑操作。
- 使用项目 Prettier 配置，100 字符作为可读性参考。不要为满足行宽而改变语义或拆坏 URL、生成文本等不可分割字面量。编辑源码后运行 `npm run format`，提交前运行 `npm run format:check`。
- 编辑宽影响文件前先检查当前 diff，尽量做范围最小的改动并保留用户已有工作。

### 页面、文档与验证

- README 应同时提供中文和英文版本，包含项目用途、主要功能、运行方法、目录结构、架构边界和验证命令。README 引用的网页截图必须来自真实运行页面，不得用设计稿或伪造图像冒充；截图不得泄露用户项目内容、聊天记录、凭据或密钥。
- 修改会影响应用行为或服务端边界时运行 `npm test`、`npm run lint`、`npx tsc --noEmit` 与 `npm run build`。针对请求校验、权限、队列状态或数据完整性新增聚焦回归测试；不要只写重复组件标记的测试。
- 只有对应命令成功完成后才报告验证通过。任务队列和模型供应商的验证应覆盖本地队列与 API 边界，不要为验证而发起可能计费的外部生成请求。
