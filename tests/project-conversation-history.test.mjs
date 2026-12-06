import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadTypeScriptModule } from "./typescript-loader.mjs";

test("creating a project seeds one continuous project dialogue from the creation session", async () => {
  const dataDirectory = await mkdtemp(join(tmpdir(), "orange-comedy-project-chat-"));
  const previousDataDirectory = process.env.ORANGECOMEDY_DATA_DIR;
  process.env.ORANGECOMEDY_DATA_DIR = dataDirectory;
  let repository;
  try {
    repository = await loadTypeScriptModule("src/lib/database.ts");
    const sessionId = "a1111111-1111-4111-8111-111111111111";
    repository.createCreationSession({
      id: sessionId,
      conversationType: "creation",
      greeting: { role: "assistant", text: "先聊聊故事灵感", metadata: null },
    });
    repository.saveCreationSession(
      sessionId,
      {
        currentDraft: {
          title: "替身县令今天也不能露馅",
          direction: "女书吏假扮县令破案",
          genre: "古风权谋",
          tone: "轻喜剧",
          visualStyle: "竖屏古风漫剧",
          aspectRatio: "9:16",
          episodeCount: 24,
          targetDuration: 60,
        },
        awaitingConfirmation: true,
      },
      [
        { role: "assistant", text: "先聊聊故事灵感", metadata: null },
        { role: "user", text: "可以的，开始创作", metadata: null },
        { role: "assistant", text: "已确认开始。", metadata: null },
      ],
    );

    const { project, created } = repository.createProjectFromCreationSession(sessionId, {
      title: "替身县令今天也不能露馅",
      direction: "女书吏假扮县令破案",
      genre: "古风权谋",
      tone: "轻喜剧",
      visualStyle: "竖屏古风漫剧",
      aspectRatio: "9:16",
      episodeCount: 24,
      targetDuration: 60,
      generationMode: "ai",
    });
    assert.equal(created, true);

    const history = repository.listProjectChatMessages(project.id);
    assert.deepEqual(
      history.map((message) => message.text),
      ["先聊聊故事灵感", "可以的，开始创作", "已确认开始。"],
    );

    repository.appendProjectChatMessage(project.id, {
      role: "user",
      text: "项目创建后继续讨论主角动机",
      metadata: { target: "项目整体" },
    });
    const continued = repository.getProject(project.id);
    assert.equal(continued.chatMessages.at(-1).text, "项目创建后继续讨论主角动机");
    assert.equal(continued.chatMessages.length, 4);

    // Opening the project again must not invent a second transcript.
    assert.equal(repository.seedProjectChatFromSessions(project.id, sessionId), 0);
    assert.equal(repository.ensureProjectChatHistory(project.id).length, 4);
    assert.equal(
      repository.listCreativeSessions().some((session) => session.projectId === project.id),
      false,
    );
  } finally {
    if (previousDataDirectory === undefined) delete process.env.ORANGECOMEDY_DATA_DIR;
    else process.env.ORANGECOMEDY_DATA_DIR = previousDataDirectory;
    await rm(dataDirectory, { recursive: true, force: true });
  }
});

test("project chat can finish an assistant turn after the client has left the stream", async () => {
  const dataDirectory = await mkdtemp(join(tmpdir(), "orange-comedy-project-chat-leave-"));
  const previousDataDirectory = process.env.ORANGECOMEDY_DATA_DIR;
  process.env.ORANGECOMEDY_DATA_DIR = dataDirectory;
  let repository;
  try {
    repository = await loadTypeScriptModule("src/lib/database.ts");
    const created = repository.createProjectWithCreativeJob({
      title: "离页续写",
      direction: "测试软导航后落库",
      genre: "测试",
      tone: "克制",
      visualStyle: "简约",
      aspectRatio: "9:16",
      episodeCount: 3,
      targetDuration: 60,
      generationMode: "demo",
    });
    repository.appendProjectChatMessage(created.project.id, {
      role: "user",
      text: "用户已离页，服务端仍应保存回复",
      metadata: { target: "项目整体" },
    });
    // Mimic createEventStream.cancel: emits stop, persistence still runs.
    repository.appendProjectChatMessage(created.project.id, {
      role: "assistant",
      text: "离页后写入的助手回复",
      metadata: { agentLabel: "测试" },
    });
    const reloaded = repository.getProject(created.project.id);
    assert.equal(reloaded.chatMessages.at(-2).role, "user");
    assert.equal(reloaded.chatMessages.at(-1).role, "assistant");
    assert.equal(reloaded.chatMessages.at(-1).text, "离页后写入的助手回复");
  } finally {
    if (previousDataDirectory === undefined) delete process.env.ORANGECOMEDY_DATA_DIR;
    else process.env.ORANGECOMEDY_DATA_DIR = previousDataDirectory;
    await rm(dataDirectory, { recursive: true, force: true });
  }
});

test("empty project chat is backfilled from linked creation sessions", async () => {
  const dataDirectory = await mkdtemp(join(tmpdir(), "orange-comedy-project-chat-ensure-"));
  const previousDataDirectory = process.env.ORANGECOMEDY_DATA_DIR;
  process.env.ORANGECOMEDY_DATA_DIR = dataDirectory;
  let repository;
  try {
    repository = await loadTypeScriptModule("src/lib/database.ts");
    const created = repository.createProjectWithCreativeJob({
      title: "旧项目",
      direction: "历史数据兼容",
      genre: "测试",
      tone: "克制",
      visualStyle: "简约",
      aspectRatio: "9:16",
      episodeCount: 3,
      targetDuration: 60,
      generationMode: "demo",
    });
    const sessionId = "b2222222-2222-4222-8222-222222222222";
    repository.createCreationSession({
      id: sessionId,
      conversationType: "creation",
      projectId: created.project.id,
      messages: [
        { role: "user", text: "创作前的第一句话", metadata: null },
        { role: "assistant", text: "创作前的回复", metadata: null },
      ],
    });
    // Legacy rows may already be linked before project_chat_messages was seeded.
    repository.db
      .prepare("UPDATE creation_sessions SET status = 'created' WHERE id = ?")
      .run(sessionId);
    assert.equal(repository.listProjectChatMessages(created.project.id).length, 0);

    const ensured = repository.ensureProjectChatHistory(created.project.id);
    assert.deepEqual(
      ensured.map((message) => message.text),
      ["创作前的第一句话", "创作前的回复"],
    );
    assert.equal(repository.getProject(created.project.id).chatMessages.length, 2);
  } finally {
    if (previousDataDirectory === undefined) delete process.env.ORANGECOMEDY_DATA_DIR;
    else process.env.ORANGECOMEDY_DATA_DIR = previousDataDirectory;
    await rm(dataDirectory, { recursive: true, force: true });
  }
});
