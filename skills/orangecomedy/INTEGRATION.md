# OrangeComedy Skill 接入与维护

## 两种使用方式

**应用调用**由 `src/lib/skills.ts` 将共通制作规范、当前阶段核心、任务匹配的专项和适用的自定义补充组合为提示词。阶段、ID 与路径在 `src/lib/skill-catalog.ts` 维护。文件内容不替代调用方 JSON Schema、验证器或持久化逻辑。

**文件型技能工具**从本目录 `SKILL.md` 开始，根据任务读取阶段和参考文件。独立使用不依赖 OrangeComedy 的 SQLite、队列或专有接口；按用户要求交付可编辑成果，实际写文件需使用当前环境的文件工具。

## 运行内容

| 阶段 ID              | 核心文件                      | 可匹配专项 ID                                                                     |
| -------------------- | ----------------------------- | --------------------------------------------------------------------------------- |
| `story-architecture` | `story-architecture/SKILL.md` | `oc-premise-theme`、`oc-character-conflict`、`oc-series-engine`、`oc-genre-hooks` |
| `screenwriting`      | `screenwriting/SKILL.md`      | `oc-dialogue`、`oc-scene-craft`、`oc-story-beats`                                 |
| `character-design`   | `character-design/SKILL.md`   | —                                                                                 |
| `storyboard`         | `storyboard/SKILL.md`         | `oc-still-frame`、`oc-video-prompt`                                               |
| `continuity-review`  | `continuity-review/SKILL.md`  | —                                                                                 |

应用直接读取这 14 份正文，不会自动展开 Markdown 链接。对应用运行必需的创作约束应放进会被加载的核心或专项。`references/` 中的方法需要文件读取能力或显式接入后才能补充进上下文，不能宣称已被应用自动注入。

## 边界与维护

- 保留既有阶段职责和输出字段。分支节点、翻译段落、封面方案或连续性账本可作为创作方法使用，不代表新增了应用功能或存储实体。
- 用户和项目的目标时长、画幅、表现形式优先；默认值不成为所有作品的固定模板。
- 核对文件路径、Skill `name`、catalog ID 与专项匹配；它们不是同一类标识，不因显示名称变化而随意改 ID。
- 修改生产规则时，同时核对共通制作规范和阶段提示词；不要靠互相矛盾的指令争夺优先级。
- 只改正文时检查 frontmatter、相对链接和内容一致性，并运行技能加载与匹配测试。若修改了运行代码、Schema、持久化或队列，则执行项目规定的对应验证。
- 开源分发本目录时保留完整文件结构与 `LICENSE`。本目录的许可不替代仓库其他部分的许可约定。
