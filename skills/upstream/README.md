# Vendored open-source Skills

本目录保存项目实际加载的开源 Skill 原文件。文件保持上游目录结构，运行时由
`src/lib/skills.ts` 读取；本地 `production-contract.md` 只负责把这些 Skill 接到项目
的 JSON 输出、数据库和工作台流程，不替换上游 Skill 的创作方法。

## drama-skills

- 来源：[zenstory-ai/drama-skills](https://github.com/zenstory-ai/drama-skills)
- 许可证：MIT（见本目录 `drama-skills/LICENSE`）
- 项目锁定版本：`37232f6d22e174c36e321d2e3a1a3ae871e7d602`
- 已直接用于五个内置阶段：`short-drama-develop`、`short-drama-write`、
  `short-drama-assets`、`short-drama-storyboard`、`short-drama-review`

## screenwriting-skills

- 来源：[jtydhr88/screenwriting-skills](https://github.com/jtydhr88/screenwriting-skills)
- 许可证：MIT（见本目录 `screenwriting-skills/LICENSE`）
- 项目锁定版本：`51115f18d160aa8b2ac5813e4432b6f0b425358f`
- 已保存完整 26 项技能库；故事架构和剧本阶段会按需读取其中的结构、剧集圣经、
  场景、对白和中文剧集方法参考，不会把所有技能同时塞进每次请求。

如果要升级上游内容，请重新同步对应仓库，检查许可证和目录变化，再更新
`src/lib/skill-catalog.ts` 与 `src/lib/skills.ts` 的映射。
