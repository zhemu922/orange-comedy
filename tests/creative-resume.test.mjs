import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTypeScriptModule } from "./typescript-loader.mjs";

const workflow = await loadTypeScriptModule("src/lib/creative-workflow.ts");
const timing = await loadTypeScriptModule("src/lib/storyboard-timing.ts");

async function fixture() {
  const project = {
    id: "project",
    targetDuration: 60,
    episodeCount: 3,
    storyBible: { title: "故事" },
    characters: [{ id: "character" }],
    shots: [],
    episodes: [1, 2, 3].map((number) => ({
      id: `episode-${number}`,
      number,
      title: `第${number}集`,
      outline: "大纲",
      cliffhanger: `悬念${number}`,
      script: "",
    })),
  };
  const jobs = new Map();
  const writes = [],
    checkpoints = [],
    failures = [],
    batches = [];
  const pipelineModule = await loadTypeScriptModule("src/server/pipeline/creative-resume.ts", {
    "@/lib/agents": { isScriptDurationValid: () => true, isTextProviderConfigured: () => true },
    "@/lib/database": {
      getProject: () => structuredClone(project),
      getJob: (id) => jobs.get(id),
      updateProject: (_, patch) => Object.assign(project, patch),
      updateEpisodeScript: (id, script) => {
        project.episodes.find((episode) => episode.id === id).script = script;
      },
      setJobProgress: (_, event) => {
        if (event.status === "failed") failures.push(event);
      },
      saveStoryboardBatch: (_, __, shots) =>
        project.shots.push(
          ...shots.map((shot) => ({ ...shot, episodeId: `episode-${shot.episodeNumber}` })),
        ),
    },
    "@/lib/error-logs": { recordErrorLog: () => {} },
    "@/lib/model-settings": {
      getModelProfile: () => ({ name: "test", model: "local-stub", apiKey: "test" }),
    },
    "@/lib/production-limits": { MIN_SHOT_DURATION_SECONDS: 2, maxShotsForEpisode: () => 30 },
    "@/lib/skills": {
      creativeSkills: ["screenwriting", "storyboard", "continuity-review"].map((id) => ({ id })),
      getCreativeSkill: (id) => ({ id, agent: id }),
    },
    "@/lib/creative-workflow": workflow,
    "@/lib/storyboard-timing": timing,
    "./creative-checkpoint": { saveCreativeCheckpoint: (_, __, stage) => checkpoints.push(stage) },
    "./continuity-review": { runContinuityReview: async () => ({ summary: "完成" }) },
    "./pipeline-progress": { recordTool: () => {} },
    "./screenwriting": {
      writeEpisodeScript: async (input) => {
        writes.push(input);
        return `新剧本${input.episode.number}`;
      },
    },
    "./storyboard": {
      splitStoryboardScript: () => [{ script: "一" }, { script: "二" }],
      storyboardScriptHash: () => "abcdef",
      generateStoryboardBatch: async (input) => {
        batches.push(input);
        const shots = [];
        let remaining = input.targetDuration;
        while (remaining > 0) {
          const duration = Math.min(15, remaining);
          shots.push({ episodeNumber: input.episodeNumber, number: shots.length + 1, duration });
          remaining -= duration;
        }
        return shots;
      },
    },
  });
  const job = (id, stage, extra = {}) => ({
    id,
    projectId: "project",
    kind: "creative",
    status: "completed",
    stage,
    events: [],
    ...extra,
  });
  return {
    project,
    jobs,
    writes,
    checkpoints,
    failures,
    batches,
    job,
    run: pipelineModule.resumeCreativePipeline,
  };
}

test("guided writing stops at first episode and continues without overwriting user edits", async () => {
  const f = await fixture();
  f.jobs.set("story", f.job("story", "awaiting_story_review"));
  f.jobs.set(
    "first",
    f.job("first", "queued", { payload: { workflow: "guided", stopAfter: "first_episode" } }),
  );
  await f.run("project", "first", "story");
  assert.deepEqual(
    f.writes.map((input) => input.episode.number),
    [1],
  );
  assert.deepEqual(f.checkpoints, ["awaiting_first_episode_review"]);
  assert.equal(f.batches.length, 0);
  f.project.episodes[0].script = "用户修订的首集";
  f.jobs.set("first", f.job("first", "awaiting_first_episode_review"));
  f.jobs.set(
    "rest",
    f.job("rest", "queued", { payload: { workflow: "guided", stopAfter: "scripts" } }),
  );
  await f.run("project", "rest", "first");
  assert.deepEqual(
    f.writes.map((input) => input.episode.number),
    [1, 2, 3],
  );
  assert.equal(f.project.episodes[0].script, "用户修订的首集");
  assert.equal(f.writes[2].previousEpisodeEnds[1].previousScriptEnding, "新剧本2");
  assert.equal(f.checkpoints.at(-1), "awaiting_scripts_review");
  assert.equal(f.batches.length, 0);
  assert.deepEqual(f.failures, []);
});

test("repeated storyboard retry reads durable checkpoints from older attempts", async () => {
  const f = await fixture();
  f.project.episodeCount = 1;
  f.project.episodes = [{ ...f.project.episodes[0], script: "一二" }];
  f.project.shots = [
    { id: "saved", episodeId: "episode-1", number: 1, duration: 5, videoPath: "/saved.mp4" },
  ];
  f.jobs.set(
    "original",
    f.job("original", "failed", {
      status: "failed",
      events: [
        {
          status: "running",
          stage: "storyboard_director",
          message: "已保存第 1 集分镜片段 1/2",
          detail: "script-hash:abcdef",
        },
      ],
    }),
  );
  f.jobs.set(
    "retry",
    f.job("retry", "failed", {
      status: "failed",
      payload: { resumeFromJobId: "original" },
      events: [
        {
          status: "running",
          stage: "storyboard_director",
          message: "正在续生成第 1 集分镜（片段 2/2）",
        },
      ],
    }),
  );
  f.jobs.set(
    "current",
    f.job("current", "queued", { payload: { workflow: "guided", stopAfter: "storyboard" } }),
  );
  await f.run("project", "current", "retry");
  assert.deepEqual(
    f.batches.map((input) => input.batchIndex),
    [1],
  );
  assert.equal(f.project.shots[0].videoPath, "/saved.mp4");
  assert.equal(f.batches[0].targetDuration, 55);
  assert.equal(f.project.shots.length, 5);
  assert.equal(
    f.project.shots.reduce((sum, shot) => sum + shot.duration, 0),
    60,
  );
  assert.deepEqual(f.failures, []);
});
