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

    const projectSessionId = "f6b173d9-6d42-4df0-9d35-4b7d3bf1b940";
    repository.createCreationSession({
      id: projectSessionId,
      conversationType: "project",
      projectId: created.project.id,
      greeting: { role: "assistant", text: "独立项目会话", metadata: null },
    });
    assert.equal(
      repository.appendCreationSessionMessage(projectSessionId, {
        role: "user",
        text: "只保存在这条会话",
        metadata: null,
      }),
      true,
    );
    const projectSession = repository.getCreationSession(projectSessionId);
    assert.equal(projectSession.conversationType, "project");
    assert.equal(projectSession.messages.length, 2);
    // Project dialogue is project-scoped; nested project sessions are not listed in the sidebar feed.
    assert.equal(
      repository.listCreativeSessions().some((session) => session.id === projectSessionId),
      false,
    );

    const secondProjectSessionId = "e64cd709-e286-4d33-a143-b9e2b58b88ca";
    repository.createCreationSession({
      id: secondProjectSessionId,
      conversationType: "project",
      projectId: created.project.id,
      greeting: { role: "assistant", text: "另一条独立讨论", metadata: null },
    });
    repository.appendCreationSessionMessage(secondProjectSessionId, {
      role: "user",
      text: "只属于第二条会话",
      metadata: null,
    });
    assert.deepEqual(
      repository.getCreationSession(projectSessionId).messages.map((message) => message.text),
      ["独立项目会话", "只保存在这条会话"],
    );
    assert.deepEqual(
      repository.getCreationSession(secondProjectSessionId).messages.map((message) => message.text),
      ["另一条独立讨论", "只属于第二条会话"],
    );
    assert.equal(repository.deleteCreativeSession(projectSessionId), true);
    assert.equal(repository.getCreationSession(projectSessionId), null);
    assert.equal(
      repository.db
        .prepare("SELECT COUNT(*) AS count FROM creation_session_messages WHERE session_id = ?")
        .get(projectSessionId).count,
      0,
      "deleting a session should cascade only to its messages",
    );
    assert.equal(repository.getProject(created.project.id).title, "事务测试");
    assert.equal(
      repository
        .listCreativeSessions()
        .filter((session) => session.projectId === created.project.id).length,
      0,
    );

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

    const outline = {
      number: 1,
      title: "首集",
      hook: "失物",
      outline: "寻找失主",
      foreshadowing: "钥匙",
      cliffhanger: "门外有人",
    };
    repository.saveEpisodeOutline(created.project.id, outline);
    const episodeId = repository.getProject(created.project.id).episodes[0].id;
    repository.saveEpisodeOutline(created.project.id, { ...outline, title: "首集修订" });
    repository.updateEpisodeScript(episodeId, "原始剧本");
    assert.equal(repository.getProject(created.project.id).episodes[0].id, episodeId);
    repository.replaceShots(created.project.id, [
      {
        episodeNumber: 1,
        number: 1,
        sceneTitle: "店内",
        description: "发现钥匙",
        action: "拾起",
        composition: "特写",
        camera: "固定",
        dialogue: "是谁的？",
        sound: "铃声",
        imagePrompt: "钥匙",
        videoPrompt: "拾起钥匙",
        duration: 5,
      },
    ]);
    const shotId = repository.getProject(created.project.id).shots[0].id;
    repository.updateShotMedia(shotId, "video", "/media/clip.mp4");
    repository.updateEpisodeVideo(episodeId, "/media/episode.mp4");
    repository.updateProject(created.project.id, { finalVideoPath: "/media/final.mp4" });
    repository.updateEpisodeScript(episodeId, "用户修改后的剧本");
    const changed = repository.getProject(created.project.id);
    assert.equal(changed.episodes[0].finalVideoPath, null);
    assert.equal(changed.finalVideoPath, null);
    assert.equal(changed.shots[0].id, shotId);
    assert.equal(changed.shots[0].videoPath, "/media/clip.mp4");
    assert.equal(changed.shots[0].status, "needs_review");
    const revisions = repository.listAssetRevisions(created.project.id, "episode", episodeId);
    assert.equal(
      revisions.some((revision) => revision.payload.script === "原始剧本"),
      true,
    );
    repository.updateEpisodeVideo(episodeId, "/media/new-episode.mp4");
    repository.updateEpisodeScript(episodeId, "用户修改后的剧本");
    assert.equal(
      repository.getProject(created.project.id).episodes[0].finalVideoPath,
      "/media/new-episode.mp4",
    );
    assert.equal(
      repository.listAssetRevisions(created.project.id, "episode", episodeId).length,
      revisions.length,
    );
    repository.updateShot(shotId, { action: "慢慢拾起" });
    assert.equal(repository.getProject(created.project.id).episodes[0].finalVideoPath, null);
    repository.updateEpisodeVideo(episodeId, "/media/another.mp4");
    repository.updateShotMedia(shotId, "video", "/media/replaced-clip.mp4");
    assert.equal(repository.getProject(created.project.id).episodes[0].finalVideoPath, null);
    assert.equal(
      repository.getProject(created.project.id).shots[0].videoPath,
      "/media/replaced-clip.mp4",
    );
  } finally {
    repository?.db.close();
    if (previousDataDirectory === undefined) delete process.env.ORANGECOMEDY_DATA_DIR;
    else process.env.ORANGECOMEDY_DATA_DIR = previousDataDirectory;
    await rm(dataDirectory, { recursive: true, force: true });
  }
});
