# drama-skills upstream integration

OrangeComedy now vendors the upstream MIT Skill files from [zenstory-ai/drama-skills](https://github.com/zenstory-ai/drama-skills) and loads them verbatim for the five production stages. The repository is the source of the writing and production method; OrangeComedy only adds its local JSON output contract, persistence fields, timeout/retry behavior, and user-editable custom Skill layer so the existing application can save and revise the result. The original MIT notice is preserved in `skills/licenses/zenstory-drama-skills-MIT.txt` and `skills/upstream/drama-skills/LICENSE`.

For story development and screenplay writing, the project also vendors the MIT [jtydhr88/screenwriting-skills](https://github.com/jtydhr88/screenwriting-skills) library. Its workflow, series-engine, story-structure, scene-craft, dialogue and Chinese-series methods are loaded as additional upstream references; the full 26-skill library remains available under `skills/upstream/screenwriting-skills/` without turning every specialist skill into a conflicting always-on prompt.

## Methods used

| Upstream skill | OrangeComedy integration |
| --- | --- |
| `short-drama` | Stage selection is represented by the existing story, script, character, storyboard, and review skills. |
| `short-drama-develop` | Loaded verbatim from `skills/upstream/drama-skills/short-drama-develop/SKILL.md`, with selected series-engine and series-structure methods from `screenwriting-skills`; the pipeline adds the local JSON schema and project state as input. |
| `short-drama-write` | Loaded verbatim from `skills/upstream/drama-skills/short-drama-write/SKILL.md`, with selected story-structure, scene-craft, dialogue and Chinese-series methods from `screenwriting-skills`; the pipeline adds the local JSON schema, episode context and duration contract. |
| `short-drama-assets` | Loaded verbatim from `skills/upstream/drama-skills/short-drama-assets/SKILL.md`; the existing character schema stores its stable identity and visual contract. |
| `short-drama-image-prompts` | The upstream skill remains vendored as a reference for the storyboard stage; image and video prompt fields stay separate in OrangeComedy. |
| `short-drama-storyboard` | Loaded verbatim from `skills/upstream/drama-skills/short-drama-storyboard/SKILL.md`; the pipeline adds the local structured shot schema. |
| `short-drama-video-prompts` | The upstream skill remains vendored as a reference for the storyboard stage; video prompts are stored separately from static keyframe prompts. |
| `short-drama-produce` | The existing job pipeline records model/tool activity and checkpoints created story, episode, character, script, and shot data as each stage completes. |
| `short-drama-review` | Loaded verbatim from `skills/upstream/drama-skills/short-drama-review/SKILL.md`; the pipeline adds the local review JSON schema. |
| `short-drama-novel-analyze` | Source fact vs inference vs adaptation boundaries are applied to text a user provides in chat. Full manuscript ingestion, chunk indexing, and source-span citations are not present yet. |
| `short-drama-breakdown` | No separate screenplay/PDF/media breakdown stage is exposed; reusable continuity and shot coverage checks are applied after OrangeComedy creates its own script. |
| `short-drama-edit` | Not integrated as a full timeline/audio/subtitle editing workflow. The current renderer's assembly capability remains distinct from an interactive editing skill. |

## Scope

The upstream files are used as the production method, not paraphrased prompt copies. OrangeComedy's adapter supplies only the application boundary: JSON schemas, database persistence, model/tool calls, and editable custom overlays. Upstream references and scripts are vendored alongside each Skill so future upgrades can be diffed rather than silently rewritten.

## License

The upstream project is distributed under the MIT License. Its notice is preserved in [`licenses/zenstory-drama-skills-MIT.txt`](licenses/zenstory-drama-skills-MIT.txt).
