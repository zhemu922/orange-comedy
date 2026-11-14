# drama-skills upstream adaptation

OrangeComedy adapts applicable workflow methods from [zenstory-ai/drama-skills](https://github.com/zenstory-ai/drama-skills), MIT licensed. The project keeps its own Chinese prompts, JSON schemas, persistence model, and user-editable skills rather than importing upstream skill files verbatim. `production-contract.md` is loaded with every stage so provenance, user intent, persistence truth, output schemas, and revision rules stay consistent.

## Methods used

| Upstream skill | OrangeComedy integration |
| --- | --- |
| `short-drama` | Stage selection is represented by the existing story, script, character, storyboard, and review skills. |
| `short-drama-develop` | Creator constraints, story engine, serialized causal arc, terminal-episode resolution, per-episode entry/goal/obstacle/turn/result/exit pressure, and source-vs-invention boundaries are in `story-architecture.md` and the pipeline prompts. |
| `short-drama-write` | Visible, performable action; scene-level cause and consequence; dialogue intent; short-form story density; duration estimated from performance are in `screenwriting.md`. |
| `short-drama-assets` | Stable identity, story-backed appearance variants, shot-level state, prop ownership, and honest reference-asset tracking are in `character-design.md` and `storyboard.md`. |
| `short-drama-image-prompts` | Static keyframe prompts are separated from movement and include subject, appearance, pose, composition, setting, lighting, and style. This is applied in `storyboard.md`. |
| `short-drama-storyboard` | Script traceability, shot purpose, start/action/end states, visible hand-offs, framing, sound, and performable timing are in `storyboard.md` and the pipeline. |
| `short-drama-video-prompts` | Video prompts describe one continuous action with stable visual anchors and explicit beginning/end states, separate from the static image prompt. |
| `short-drama-produce` | The existing job pipeline records model/tool activity and checkpoints created story, episode, character, script, and shot data as each stage completes. |
| `short-drama-review` | Evidence-based checks of continuity, causality, filming feasibility, script-to-shot alignment, and generation readiness are in `continuity-review.md`. |
| `short-drama-novel-analyze` | Source fact vs inference vs adaptation boundaries are applied to text a user provides in chat. Full manuscript ingestion, chunk indexing, and source-span citations are not present yet. |
| `short-drama-breakdown` | No separate screenplay/PDF/media breakdown stage is exposed; reusable continuity and shot coverage checks are applied after OrangeComedy creates its own script. |
| `short-drama-edit` | Not integrated as a full timeline/audio/subtitle editing workflow. The current renderer's assembly capability remains distinct from an interactive editing skill. |

## Scope

These adaptations guide generation and review; they do not add upstream code, models, media providers, or unsupported file-ingestion and editing features. Output continues to follow OrangeComedy's local Skill schemas so generated work can be saved and edited by the existing application.

## License

The upstream project is distributed under the MIT License. Its notice is preserved in [`licenses/zenstory-drama-skills-MIT.txt`](licenses/zenstory-drama-skills-MIT.txt).
