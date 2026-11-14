# OrangeComedy

OrangeComedy is a local-first studio for turning a short creative direction into a reviewable short-drama package: story bible, episode scripts, character visual sheets, shot-by-shot storyboard, continuity notes, and a playable preview. It is designed as a specialist-agent pipeline, not a single prompt that writes everything at once.

## Run locally

Requirements: Node.js 20.9+ (Node 22 recommended).

```bash
npm install
npm run dev
```

Open <http://127.0.0.1:3000>. In **模型厂商中心**, add a provider or aggregator once, fetch or enter its model IDs, mark each model's supported purpose, then assign text, image, and video models. Text and image modules reuse that saved provider connection and API Key. The API Key is encrypted at rest in the local data directory and is never returned to the browser. Keep `data/.model-profiles.key` private and back it up together with the encrypted configuration if you need to migrate to another machine. Requests are sent to the service URL you choose.

Image generation is optional and uses the provider's configured image-generation path (OpenAI-compatible by default). Assign an image-capable model in **模型厂商中心 → 模型分配** before generating character sheets or keyframes. Calls can incur provider charges.

Video rendering can use either a ComfyUI workflow or an API video model selected from the same provider/model center. For a model API, assign a video-capable model, then map that provider's submit/status endpoints and response fields once under **模型分配 → 视频生成**. Generation submits one asynchronous task per shot, polls the configured status endpoint, downloads each result to the local media directory, and displays progress. Provider video APIs are not fully standardized; use the vendor's API documentation to configure this mapping. The “check video configuration” action does not submit a billable generation; real end-to-end verification requires the provider's credentials and a generation run. ComfyUI checks connectivity without submitting a generation and needs an API-format workflow with compatible nodes.

To automatically join generated shot clips into one MP4, install FFmpeg and set `FFMPEG_PATH` (for example, `ffmpeg` if it is on `PATH`). The app also checks for `ffmpeg` on the server's `PATH`. Without it, the individual generated clips remain playable and downloadable; the app will not claim that they have been stitched into a final cut.

## Product pipeline

1. **Producer / story architect** turns the direction into a premise, visual contract, cast, and episode beats.
2. **Screenwriter** writes each episode as playable scenes and dialogue.
3. **Character designer** creates stable visual descriptions, costume cues, and a four-view reference-sheet prompt.
4. **Storyboard director** turns the script into numbered shots with composition, camera, dialogue, sound, and separate image/video prompts.
5. **Continuity editor** checks premise, character, episode-hook, and visual continuity and records evidence-backed findings.
6. **Media renderer** optionally generates character/keyframe images and per-shot clips via configured providers; the browser can play the assembled shot sequence.

The job and its stage events are persisted in SQLite. Each creative Agent loads its own Markdown Skill from `skills/`, then calls the selected text model. The **运行记录** view shows which Skill, tool, and model were actually used, along with local asset persistence events. The app never records API Keys or complete prompts in the trace. Episode scripts can be edited and saved; character sheets and keyframes can be generated or regenerated independently. Re-running the creative pipeline currently rebuilds the project's creative assets as a whole; fine-grained dependency invalidation, artifact revision history, authentication, durable queue workers, and object storage are follow-up work. Although model API video generation and local asset storage are implemented, the current app runs jobs in the Next.js process and is intended for one local operator, not an internet-exposed multi-user commercial deployment.

## API

- `GET /api/health`
- `GET /api/settings` — non-secret model status and local ComfyUI configuration
- `POST /api/settings` / `PATCH /api/settings` — test/save model and video provider settings
- `GET /api/projects`
- `POST /api/projects` — create and start a project from one direction
- `GET /api/projects/:id` — project, episodes, characters, shots, job history
- `POST /api/projects/:id/generate` — re-run the creative pipeline
- `GET /api/jobs/:id` — progress and ordered stage events
- `PATCH /api/episodes/:id` — save script edits
- `POST /api/projects/:id/characters/:characterId/image` — generate a character sheet when an image model is configured
- `POST /api/projects/:id/shots/:shotId/image` — generate one storyboard keyframe when an image model is configured
- `POST /api/projects/:id/render` — render per-shot video through ComfyUI, or return an honest animatic preview when it is not configured
- `GET /api/projects/:id/export` — export a project bundle as JSON
- `GET /api/media/:path` — serve generated local assets

## Architecture notes

- `skills/*.md` contains the actual skills loaded by each creative Agent.
- `src/lib/agents.ts` holds the OpenAI-compatible client and strict output normalization.
- `src/lib/pipeline.ts` coordinates the creative stages, persisting artifacts after each stage.
- `src/lib/database.ts` owns the local SQLite schema and repository functions.
- `src/lib/media.ts` contains image and ComfyUI adapters.
- `src/app/api` contains thin HTTP handlers; providers and API secrets stay server-side.

More on the reference-project review and the product boundary is in [docs/research-and-architecture.md](docs/research-and-architecture.md).
