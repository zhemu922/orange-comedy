import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTypeScriptModule } from "./typescript-loader.mjs";

const {
  getCreativeCheckpoint,
  getCreativeFailureEpisodeNumber,
  getCreativeResumeStage,
  getCreativeStopAfter,
  getMediaRetry,
} = await loadTypeScriptModule("src/lib/creative-workflow.ts");
const { recoverScriptDrafts, unsavedScriptDrafts, scriptDraftStorageKey } =
  await loadTypeScriptModule("src/lib/project-drafts.ts");

test("review checkpoints advance exactly one creative stage", () => {
  for (const [stage, stopAfter, resumeStage] of [
    ["awaiting_story_review", "first_episode", "screenwriter"],
    ["awaiting_first_episode_review", "scripts", "screenwriter"],
    ["awaiting_scripts_review", "storyboard", "storyboard_director"],
  ]) {
    const job = { kind: "creative", status: "completed", stage, events: [] };
    assert.equal(getCreativeStopAfter(job), stopAfter);
    assert.equal(getCreativeResumeStage(job), resumeStage);
    assert.ok(getCreativeCheckpoint(job));
    assert.equal(getCreativeCheckpoint({ ...job, status: "running" }), null);
  }
  assert.equal(
    getCreativeCheckpoint({ kind: "creative", status: "completed", stage: "toString" }),
    null,
  );
  assert.equal(
    getCreativeResumeStage({
      kind: "creative",
      status: "failed",
      events: [
        { status: "running", stage: "screenwriter" },
        { status: "running", stage: "story_architect" },
      ],
    }),
    null,
    "do not silently resume an earlier stage after another stage failed",
  );
  assert.equal(getCreativeStopAfter({ payload: { stopAfter: "first_episode" } }), "first_episode");
});

test("queued storyboard retry recovers its stage and episode from earlier attempts", () => {
  const interrupted = {
    id: "interrupted",
    kind: "creative",
    status: "failed",
    error: "第 2 集分镜中断",
    payload: {},
    events: [
      {
        status: "running",
        stage: "storyboard_director",
        message: "正在续生成第 2 集分镜（片段 19/20）",
      },
    ],
  };
  const queuedRetry = {
    id: "queued-retry",
    kind: "creative",
    status: "failed",
    payload: { resumeFromJobId: interrupted.id, stopAfter: "storyboard" },
    events: [{ status: "running", stage: "queued", message: "工作进程接管排队任务" }],
  };

  assert.equal(
    getCreativeResumeStage(queuedRetry, [queuedRetry, interrupted]),
    "storyboard_director",
  );
  assert.equal(getCreativeFailureEpisodeNumber(queuedRetry, [queuedRetry, interrupted]), 2);
  assert.equal(getCreativeResumeStage(queuedRetry), null);
});

test("media retry preserves asset and video scope without falling back to creative generation", () => {
  const project = { id: "p", characters: [{ id: "c" }], shots: [{ id: "s" }] };
  const base = { projectId: "p", status: "failed" };
  assert.deepEqual(
    getMediaRetry({ ...base, kind: "character_image", payload: { characterId: "c" } }, project),
    { kind: "character", id: "c" },
  );
  const video = {
    ...base,
    kind: "video_render",
    payload: { provider: "comfyui", shotIds: ["s"], episodeId: "e", assembleOnly: true },
  };
  assert.deepEqual(getMediaRetry(video, project), {
    kind: "video",
    provider: "comfyui",
    shotIds: ["s"],
    episodeId: "e",
    assembleOnly: true,
  });
  for (const job of [
    { ...video, projectId: "other" },
    { ...video, status: "completed" },
    { ...video, payload: {} },
    { ...video, payload: { ...video.payload, shotIds: [] } },
    { ...video, payload: { ...video.payload, shotIds: ["deleted"] } },
    { ...base, kind: "creative" },
  ])
    assert.equal(getMediaRetry(job, project), null);
});

test("draft recovery keeps only unsaved scripts belonging to the current project", () => {
  const episodes = [
    { id: "a", script: "saved" },
    { id: "b", script: "old" },
  ];
  const drafts = { a: "saved", b: "", removed: "stale" };
  assert.deepEqual(unsavedScriptDrafts(drafts, episodes), { b: "" });
  assert.deepEqual(recoverScriptDrafts(JSON.stringify(drafts), episodes), { b: "" });
  for (const input of [null, "{", "[]", "null", '{"a":12}'])
    assert.deepEqual(recoverScriptDrafts(input, episodes), {});
  assert.notEqual(scriptDraftStorageKey("p1"), scriptDraftStorageKey("p2"));
});
