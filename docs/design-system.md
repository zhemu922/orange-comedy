# Design system / 设计系统

Layout and typography conventions for OrangeComedy. Color and elevation tokens live in
[`src/styles/ui.css`](../src/styles/ui.css); this document does **not** redefine hex values.
Principles follow Apple HIG (`layout`, `typography`, `sidebars`, Liquid Glass layer discipline)
adapted to this local-first web desktop workspace.

布局与排版约定。语义色与 elevation 以 `ui.css` 为准。原则对齐 Apple HIG 与两层结构（玻璃 chrome /
不透明内容），落到本仓库的本地优先工作区。

## Principles / 原则

1. **Two layers only / 两层结构**：玻璃与 blur **只**用于侧栏、工具条、sheet/drawer。内容区保持
   不透明纸面（`--card` / paper），不要给内容卡叠多层阴影。
2. **Hierarchy first / 先层级**：一屏一个主任务；用间距与发丝分割线分组，避免 card soup。
3. **Progressive disclosure / 渐进披露**：默认讨论区干净；局部调整再显示上下文条或 inspector。
4. **Readable type / 可读字号**：正文 ≥ 13px（`--text-body`）；caption ≥ 12px（`--text-caption`）。
5. **Shared rhythm / 统一节奏**：间距只用 spacing 令牌；页面 gutter 只来自 `--page-gutter`，且
   **只加一层**。统一由 `WorkspaceShell` 内的 `.workspace-main` 提供；业务页（Skills / 项目 /
   模型等）只排内容，禁止再写 `padding-inline: var(--page-gutter)`。
6. **Change the winning selector / 改胜出规则**：`globals.css` 后加载的层会盖住前面的 feature
   规则。改尺寸时改真正生效的选择器（例如抽屉宽度改 `.project-ai-drawer.ui-dialog-content` in
   `ui.css`），不要只改被盖住的 feature 文件。

## Layer model / 图层

| Layer             | Surfaces                                     | Tokens                                            |
| ----------------- | -------------------------------------------- | ------------------------------------------------- |
| Functional chrome | Sidebar, toolbars, sheets/drawers            | `--glass-fill`, `--glass-blur`, `--glass-sat`     |
| Content paper     | Home, project panes, lists, chat thread body | `--card`, `--background`                          |
| Grouped canvas    | Behind glass / inset grouped lists           | `--canvas`, `--fill-secondary`, `--fill-tertiary` |

Separators use `--separator` hairlines. Primary filled actions use `--primary` sparingly.
Accent fills are for selected chrome / status only — not decorative gradients.

## Tokens / 令牌

Defined on `:root` in [`src/styles/ui.css`](../src/styles/ui.css). Prefer these names in new
rules; keep semantic color aliases (`--background`, `--foreground`, …) stable.

### Spacing

| Token       | Value | Use                  |
| ----------- | ----- | -------------------- |
| `--space-1` | 4px   | tight inline gaps    |
| `--space-2` | 8px   | chip / control gaps  |
| `--space-3` | 12px  | related group gaps   |
| `--space-4` | 16px  | section padding      |
| `--space-5` | 24px  | page block space     |
| `--space-6` | 32px  | major section breaks |
| `--space-7` | 40px  | hero / large section |
| `--space-8` | 56px  | rare page breaks     |

Aliases: `--studio-page-block-space` → `--space-6` (responsive overrides may shrink it).

### Type scale

| Token             | Value                    | Use                      |
| ----------------- | ------------------------ | ------------------------ |
| `--text-caption`  | 12px                     | labels, meta, timestamps |
| `--text-body`     | 13px                     | primary readable copy    |
| `--text-body-lg`  | 15px                     | chat / emphasized body   |
| `--text-title`    | 17px                     | panel / section titles   |
| `--text-title-lg` | 22px                     | page subsection titles   |
| `--text-display`  | clamp(28px, 3.6vw, 40px) | page H1 / hero           |

Chrome uses `--sans` (`-apple-system` / SF first). Hero copy may use `--display` (same stack,
restrained). Minimum interactive control height: `--control-min-height` (28px desktop).

### Layout chrome

| Token                       | Default          | Use                                  |
| --------------------------- | ---------------- | ------------------------------------ |
| `--page-gutter`             | 40px             | content column horizontal padding    |
| `--sidebar-width`           | 252px            | expanded workspace sidebar           |
| `--sidebar-width-collapsed` | 68px             | icon rail                            |
| `--inspector-width`         | min(720px, 72vw) | project dialogue drawer              |
| `--window-radius`           | 0                | flush paper main (Notes/Finder-like) |

Aliases: `--studio-page-gutter` → `--page-gutter`. Responsive breakpoints (1100 / 780 / 520)
may reduce gutter and block space; do not invent a second gutter in feature sheets.

### Elevation

| Token           | Use                                         |
| --------------- | ------------------------------------------- |
| `--elevation-0` | Flat / none — prefer hairline inset borders |
| `--elevation-1` | Soft raised chips, selected segmented pills |
| `--elevation-2` | Menus, popovers                             |
| `--elevation-3` | Sheets, drawers, rare modals                |

Never use raw `--foreground` as a `box-shadow` color — it reads as opaque ink, not elevation.

### Glass

| Token          | Use                            |
| -------------- | ------------------------------ |
| `--glass-blur` | ~28px backdrop blur on chrome  |
| `--glass-sat`  | saturation boost for glass     |
| `--glass-fill` | translucent fill over `--card` |

## Ownership / 归属

| Kind                                                    | Where                                                              |
| ------------------------------------------------------- | ------------------------------------------------------------------ |
| Theme colors + shared controls + layout/typeface tokens | `src/styles/ui.css`                                                |
| Workspace shell + page inset (`.workspace-main`)        | `WorkspaceShell` + `workspace-layout.css`                          |
| Persistent workspace sidebar                            | `src/styles/workspace-sidebar.css`                                 |
| Feature layout (creation, project, models, skills…)     | `src/styles/<feature>.css`                                         |
| Page chrome theme bridge                                | `src/styles/application.css` — **not** button/dialog primitives    |
| Project AI drawer chrome                                | `ui.css` (`.project-ai-drawer…`); structure only in feature sheets |
| Segmented module / text nav finals                      | `ui.css` + `project-scroll.css` / `workspace-text.css`             |
| Embedded model center                                   | `model-settings-embedded*.css` + `model-layout.css`                |
| Frozen historical cascade                               | `src/styles/legacy/` — **do not append**                           |

Import order lives only in [`src/app/globals.css`](../src/app/globals.css). Do not add another
global override layer after `workspace-layout.css`. Prefer folding cascade winners into the
owner file over stacking overrides.

## Code alignment / 与代码规范对齐

- Route Handlers stay thin: auth → validate `unknown` → service → status/shape.
- Pages own drafts and request state; workspace context stays navigation-only.
- Named CSS classes only; no Tailwind utilities in app components.
- Prefer tokens over magic pixel values when touching spacing or type.
- After source edits: `npm run format`; before done: `format:check`, `test`, `lint`, `tsc`.

See also [AGENTS.md](../AGENTS.md) and [architecture.md](architecture.md).
