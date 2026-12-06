import { after, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadTypeScriptModule } from "./typescript-loader.mjs";

const dataDirectory = await mkdtemp(join(tmpdir(), "orange-comedy-confirmation-"));
const previousDataDirectory = process.env.ORANGECOMEDY_DATA_DIR;
process.env.ORANGECOMEDY_DATA_DIR = dataDirectory;
const repository = await loadTypeScriptModule("src/lib/database.ts");
after(async () => {
  repository.db.close();
  if (previousDataDirectory === undefined) delete process.env.ORANGECOMEDY_DATA_DIR;
  else process.env.ORANGECOMEDY_DATA_DIR = previousDataDirectory;
  await rm(dataDirectory, { recursive: true, force: true });
});

const normalizers = await loadTypeScriptModule("src/lib/creative-chat-normalizers.ts");
const intent = await loadTypeScriptModule("src/lib/creative-chat-intent.ts");
const limits = await loadTypeScriptModule("src/lib/production-limits.ts");
const research = await loadTypeScriptModule("src/lib/creative-research.ts");
const context = await loadTypeScriptModule("src/server/creation/creation-context.ts", {
  "@/lib/creative-chat-intent": intent,
  "@/lib/creative-chat-normalizers": normalizers,
  "@/lib/creative-research": research,
  "@/lib/database": repository,
  "@/lib/production-limits": limits,
});
const draft = {
  title: "替身县令今天也不能露馅",
  direction:
    "女书吏沈砚假扮失踪县令七天，调查灾粮调包案。破案越成功，身份越危险，最终主动认罪救下灾民。",
  genre: "古风悬疑轻喜剧",
  tone: "紧凑、机智",
  visualStyle: "竖屏古风漫剧",
  episodeCount: 24,
  targetDuration: 60,
  aspectRatio: "9:16",
};
const proposal = "按《替身县令今天也不能露馅》推进，24集，每集60秒。确认开始，或指出要改哪一处。";
let modelCalls = 0;
let modelAvailable = true;
let modelReply;
const queuedProjects = [];
const { createStoryConversation } = await loadTypeScriptModule(
  "src/server/creation/story-conversation.ts",
  {
    "@/lib/agents": {
      callAgentWithTools: async () => {
        modelCalls++;
        assert.ok(modelReply, "confirmation must create a project without another model call");
        return modelReply;
      },
    },
    "@/lib/creative-chat-intent": intent,
    "@/lib/creative-chat-normalizers": normalizers,
    "@/lib/creative-tools": {
      creativeToolDefinitions: [],
      runCreativeTool: () => assert.fail("confirmation must not invoke research"),
    },
    "@/lib/database": repository,
    "@/lib/error-logs": { recordErrorLog: () => {} },
    "@/lib/model-settings": {
      getModelProfile: () =>
        modelAvailable ? { name: "测试模型", model: "local-test", apiKey: "test-only" } : null,
    },
    "@/lib/pipeline": {
      // Exercise the real persisted job; do not wake workers or call a billable provider.
      enqueueCreativePipeline: (projectId) => {
        queuedProjects.push(projectId);
        const { job, created } = repository.getOrCreateActiveJob(projectId, "creative");
        assert.equal(created, false, "project creation must already have persisted its job");
        return job.id;
      },
    },
    "@/lib/production-limits": limits,
    "@/lib/prompts/creative-conversation": await loadTypeScriptModule(
      "src/lib/prompts/creative-conversation.ts",
    ),
    "@/lib/skills": {
      getCreativeSkill: () => ({
        name: "短剧开发",
        agent: "故事架构师",
        instructions: "测试创作指令",
        source: "builtin",
      }),
      resolveMatchedSkill: () => ({
        name: "短剧开发",
        agent: "故事架构师",
        instructions: "测试创作指令",
        source: "matched",
        matchedSkillIds: ["story-architecture"],
        description: "已匹配阶段核心「story-architecture」",
      }),
    },
    "@/lib/sse": await loadTypeScriptModule("src/lib/sse.ts"),
    "./creation-context": context,
    "./creation-draft": await loadTypeScriptModule("src/server/creation/creation-draft.ts"),
    "./research-conversation": {
      createResearchConversation: () => assert.fail("confirmation must not start research"),
    },
  },
);

function seedSession({ awaitingConfirmation = false, text = proposal, plan = draft } = {}) {
  const sessionId = randomUUID();
  repository.saveCreationSession(sessionId, { currentDraft: plan, awaitingConfirmation }, [
    { role: "assistant", text, metadata: plan ? { plan } : null },
  ]);
  return sessionId;
}

async function readResult(response) {
  assert.equal(response.headers.get("content-type"), "text/event-stream; charset=utf-8");
  const events = (await response.text())
    .trim()
    .split("\n\n")
    .map((event) => {
      const [name, data] = event.split("\n");
      return { name: name.slice(7), data: JSON.parse(data.slice(6)) };
    });
  assert.equal(
    events.find((event) => event.name === "error"),
    undefined,
  );
  assert.equal(events.at(-1).name, "done");
  return events.find((event) => event.name === "result").data.result;
}

test("natural confirmation creates the agreed project and one persistent job without another model round", async () => {
  const sessionId = seedSession();
  const callsBefore = modelCalls;
  const result = await readResult(
    createStoryConversation({ sessionId, message: "可以的，开始创作" }),
  );
  const { projectId, jobId } = result.projectCreated;
  assert.equal(modelCalls, callsBefore);
  assert.equal(result.awaitingConfirmation, false);
  const project = repository.getProject(projectId);
  for (const [key, value] of Object.entries(draft)) assert.equal(project[key], value, key);
  assert.equal(project.generationMode, "ai");
  assert.deepEqual(
    repository.listProjectJobs(projectId).map((job) => ({ id: job.id, status: job.status })),
    [{ id: jobId, status: "queued" }],
  );
  assert.equal(queuedProjects.at(-1), projectId);
  assert.equal(repository.getCreationSession(sessionId).status, "created");
  assert.equal(
    repository.getCreationSession(sessionId).messages.filter((item) => item.role === "user").length,
    1,
  );

  const repeated = await readResult(createStoryConversation({ sessionId, message: "创作" }));
  assert.deepEqual(repeated.projectCreated, result.projectCreated);
  assert.equal(repository.listProjectJobs(projectId).length, 1);
  assert.equal(modelCalls, callsBefore);
});

test("explicit creation recovers old sessions that only acknowledged starting", async () => {
  const sessionId = seedSession({
    text: "已确认开始。当前故事信息已足够进入项目创建与后续分集开发。",
  });
  const result = await readResult(createStoryConversation({ sessionId, message: "创作" }));
  assert.equal(repository.getProject(result.projectCreated.projectId).title, draft.title);
});

test("pending confirmation is recovered from the proposal and its saved plan card", () => {
  const sessionId = seedSession({ plan: null });
  repository.saveCreationSession(sessionId, { currentDraft: null }, [
    { role: "assistant", text: proposal, metadata: { plan: draft } },
  ]);
  assert.equal(
    context.prepareCreationContext({ sessionId, message: "可以的" }).confirmedTurn,
    true,
  );
});

test("questions, revisions, unrelated approvals and missing story directions cannot create projects", () => {
  const readySessionId = seedSession({ awaitingConfirmation: true });
  for (const message of ["先别创作", "可以，但改成12集", "可以开始创作吗？"]) {
    assert.equal(
      context.prepareCreationContext({ sessionId: readySessionId, message }).confirmedTurn,
      false,
      message,
    );
  }
  const developingSessionId = seedSession({ text: "你更希望突出人物关系还是悬疑？" });
  assert.equal(
    context.prepareCreationContext({ sessionId: developingSessionId, message: "可以" })
      .confirmedTurn,
    false,
  );
  const emptySessionId = seedSession({ plan: null });
  assert.equal(
    context.prepareCreationContext({ sessionId: emptySessionId, message: "创作" }).confirmedTurn,
    false,
  );
});

test("structured readiness persists confirmation even without the exact prompt wording", async () => {
  const sessionId = seedSession({ text: "你希望怎么展开？" });
  modelReply = { reply: "这是完整的初版故事方案，可随时调整。", draft, readyToCreate: true };
  try {
    const result = await readResult(createStoryConversation({ sessionId, message: "先整理方案" }));
    assert.equal(result.awaitingConfirmation, true);
    assert.equal(result.projectCreated, null);
    const session = repository.getCreationSession(sessionId);
    assert.equal(session.awaitingConfirmation, true);
    assert.equal(session.status, "draft");
    const confirmed = await readResult(createStoryConversation({ sessionId, message: "可以" }));
    assert.ok(confirmed.projectCreated.projectId);
  } finally {
    modelReply = undefined;
  }
});

test("missing model configuration preserves the confirmation and stores the user turn once", async () => {
  const sessionId = seedSession({ awaitingConfirmation: true });
  modelAvailable = false;
  try {
    const response = createStoryConversation({ sessionId, message: "创作" });
    assert.equal(response.status, 409);
    assert.equal((await response.json()).code, "MODEL_NOT_ASSIGNED");
    const session = repository.getCreationSession(sessionId);
    assert.equal(session.awaitingConfirmation, true);
    assert.equal(session.messages.filter((item) => item.role === "user").length, 1);
  } finally {
    modelAvailable = true;
  }
  const result = await readResult(
    createStoryConversation({ sessionId, message: "创作", retry: true }),
  );
  assert.ok(result.projectCreated.projectId);
  assert.equal(
    repository.getCreationSession(sessionId).messages.filter((item) => item.role === "user").length,
    1,
  );
});
