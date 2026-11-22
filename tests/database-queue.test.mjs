import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadTypeScriptModule } from "./typescript-loader.mjs";

test("project creation and initial queued job commit or roll back together", async () => {
  const dataDirectory = await mkdtemp(join(tmpdir(), "orange-comedy-db-test-"));
  const previousDataDirectory = process.env.ORANGECOMEDY_DATA_DIR;
  process.env.ORANGECOMEDY_DATA_DIR = dataDirectory;
  let repository;
  try {
    repository = await loadTypeScriptModule("src/lib/database.ts");
    const created = repository.createProjectWithCreativeJob({
      title: "事务测试",
      direction: "一位店员必须在关门前找到遗失物品的主人。",
      genre: "现实",
      tone: "克制",
      visualStyle: "自然光",
      aspectRatio: "9:16",
      episodeCount: 3,
      targetDuration: 60,
      generationMode: "ai",
    });
    assert.equal(created.project.id.length > 0, true);
    assert.equal(created.jobId.length > 0, true);
    assert.equal(repository.listProjectJobs(created.project.id)[0].status, "queued");

    repository.db
      .prepare("UPDATE jobs SET updated_at = ? WHERE id = ?")
      .run(new Date(Date.now() - 10 * 60_000).toISOString(), created.jobId);
    assert.equal(
      repository.reconcileStaleCreativeJob(created.jobId).status,
      "queued",
      "an old queue position must not be treated as a hung worker",
    );
    assert.equal(repository.claimQueuedJob(created.jobId, "test-worker").status, "running");
    repository.db
      .prepare("UPDATE jobs SET updated_at = ? WHERE id = ?")
      .run(new Date(Date.now() - 10 * 60_000).toISOString(), created.jobId);
    assert.equal(
      repository.reconcileStaleCreativeJob(created.jobId).status,
      "failed",
      "a stale running job should be marked interrupted",
    );

    assert.throws(() =>
      repository.createProjectWithCreativeJob({
        title: "应回滚",
        direction: null,
        genre: "",
        tone: "",
        visualStyle: "",
        aspectRatio: "9:16",
        episodeCount: 3,
        targetDuration: 60,
        generationMode: "ai",
      }),
    );

    const counts = repository.db
      .prepare(
        "SELECT (SELECT COUNT(*) FROM projects) AS projects, (SELECT COUNT(*) FROM jobs) AS jobs",
      )
      .get();
    assert.equal(Number(counts.projects), 1);
    assert.equal(Number(counts.jobs), 1);
  } finally {
    repository?.db.close();
    if (previousDataDirectory === undefined) delete process.env.ORANGECOMEDY_DATA_DIR;
    else process.env.ORANGECOMEDY_DATA_DIR = previousDataDirectory;
    await rm(dataDirectory, { recursive: true, force: true });
  }
});
