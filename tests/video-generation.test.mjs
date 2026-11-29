import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTypeScriptModule } from "./typescript-loader.mjs";

async function fixture() {
  const project = {
    id: "project",
    jobs: [],
    episodes: [{ id: "a" }, { id: "b" }],
    shots: [
      { id: "a1", episodeId: "a", videoPath: "/saved.mp4" },
      { id: "a2", episodeId: "a", videoPath: null },
      { id: "b1", episodeId: "b", videoPath: "/other.mp4" },
    ],
  };
  const calls = [];
  let configured = true;
  const videoModule = await loadTypeScriptModule("src/server/projects/video-generation.ts", {
    "@/lib/database": {
      db: { transaction: (fn) => Object.assign(fn, { immediate: fn }) },
      getProject: (id) => (id === project.id ? project : null),
      createJob: (id, kind, payload) => {
        calls.push({ id, kind, payload });
        return { id: "job" };
      },
      updateProject: () => {},
      setJobProgress: () => {},
    },
    "@/lib/media": { comfyVideoConfigured: () => false, videoModelConfigured: () => configured },
    "@/lib/task-queue": { wakePersistentTaskQueue: () => {} },
  });
  return {
    project,
    calls,
    queue: videoModule.queueVideoGeneration,
    disableProvider: () => {
      configured = false;
    },
  };
}

test("video enqueue preserves episode and explicit shot scope", async () => {
  const { queue, calls } = await fixture();
  assert.equal(queue("project", { episodeId: "a", shotIds: ["b1"] }).status, 400);
  assert.equal(queue("project", { episodeId: "foreign" }).status, 400);
  assert.equal(calls.length, 0);
  const result = queue("project", { episodeId: "a" });
  assert.equal(result.status, 202);
  assert.equal(result.body.shotCount, 1);
  assert.deepEqual(calls[0].payload.shotIds, ["a1", "a2"]);
  assert.equal(calls[0].payload.skipExisting, true);
  assert.equal(calls[0].payload.episodeId, "a");
});

test("local assembly needs saved episode clips but no configured model", async () => {
  const { queue, calls, disableProvider } = await fixture();
  disableProvider();
  assert.equal(queue("project", { episodeId: "a", assembleOnly: true }).status, 409);
  assert.equal(queue("project", { episodeId: "a" }).status, 409);
  const result = queue("project", { episodeId: "b", assembleOnly: true });
  assert.equal(result.status, 202);
  assert.equal(result.body.shotCount, 0);
  assert.deepEqual(calls[0].payload.shotIds, ["b1"]);
  assert.equal(calls[0].payload.assembleOnly, true);
});

test("active jobs block concurrent generation without dispatching another task", async () => {
  const { project, queue, calls } = await fixture();
  project.jobs.push({ status: "running" });
  assert.equal(queue("project", { episodeId: "a" }).status, 409);
  assert.equal(calls.length, 0);
});
