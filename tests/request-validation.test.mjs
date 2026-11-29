import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTypeScriptModule } from "./typescript-loader.mjs";

const {
  parseCreateProjectInput,
  parseCreativeSessionInput,
  parseProjectCreativeChatInput,
  parseCreationConversationInput,
  parseFieldRevisionInput,
  parseSettingsCommand,
  parseVideoProviderInput,
  parseCreativeGenerationInput,
  parseVideoRenderInput,
} = await loadTypeScriptModule("src/lib/request-validation.ts");

test("creative continuation and scoped video requests validate unknown bodies", () => {
  const id = "a8d3fc10-726a-4c22-9b98-3fe8c84f15d2";
  assert.equal(parseCreativeGenerationInput({}).ok, true);
  assert.equal(parseCreativeGenerationInput({ resumeJobId: id }).ok, true);
  for (const value of [null, [], "start", { resumeJobId: "latest" }, { resumeJobId: 3 }])
    assert.equal(parseCreativeGenerationInput(value).ok, false);
  const input = { episodeId: id, shotIds: [id], provider: "video-model", skipExisting: true };
  assert.deepEqual(parseVideoRenderInput(input), {
    ok: true,
    data: { ...input, assembleOnly: undefined },
  });
  assert.equal(parseVideoRenderInput({ assembleOnly: true }).ok, true);
  for (const value of [
    null,
    [],
    { shotIds: [] },
    { shotIds: [id, id] },
    { shotIds: ["all"] },
    { episodeId: "other" },
    { provider: "unknown" },
    { skipExisting: "true" },
    { assembleOnly: 1 },
  ])
    assert.equal(parseVideoRenderInput(value).ok, false);
});

test("purpose configuration validates and normalizes model identifiers for every purpose", () => {
  for (const kind of ["text", "image", "video"]) {
    const command = {
      action: "configure-purpose-model",
      kind,
      vendorId: " vendor ",
      modelId: " model ",
    };
    const parsed = parseSettingsCommand(command);
    assert.equal(parsed.ok, true);
    assert.deepEqual(parsed.data, { ...command, vendorId: "vendor", modelId: "model" });
    for (const invalid of [
      { kind: "unknown" },
      { vendorId: " " },
      { modelId: "" },
      { modelId: "x".repeat(201) },
      { vendorId: null },
      { modelId: 123 },
    ]) {
      assert.equal(parseSettingsCommand({ ...command, ...invalid }).ok, false);
    }
  }
});

test("valid project creation input is normalized and bounded", () => {
  const result = parseCreateProjectInput({
    direction: "一位夜班店员发现午夜顾客来自未来",
    episodeCount: 6,
    targetDuration: 60,
    aspectRatio: "16:9",
  });
  assert.equal(result.ok, true);
  assert.equal(result.data.title, "一位夜班店员发现午夜顾客来自未来");
  assert.equal(result.data.episodeCount, 6);
  assert.equal(result.data.targetDuration, 60);
  assert.equal(result.data.aspectRatio, "16:9");
});

test("creation input rejects invalid direction, episode count and duration", () => {
  assert.equal(parseCreateProjectInput(null).ok, false);
  assert.equal(parseCreateProjectInput({ direction: "太短" }).ok, false);
  assert.equal(
    parseCreateProjectInput({ direction: "足够长的故事创作方向", episodeCount: 101 }).ok,
    false,
  );
  assert.equal(
    parseCreateProjectInput({ direction: "足够长的故事创作方向", episodeCount: 2.5 }).ok,
    false,
  );
  assert.equal(
    parseCreateProjectInput({ direction: "足够长的故事创作方向", targetDuration: 61 }).ok,
    false,
  );
  assert.equal(
    parseCreateProjectInput({ direction: "足够长的故事创作方向", targetDuration: 14 }).ok,
    false,
  );
});

test("missing optional fields use product defaults", () => {
  const result = parseCreateProjectInput({ direction: "有明确冲突的原创故事方向" });
  assert.equal(result.ok, true);
  assert.equal(result.data.episodeCount, 3);
  assert.equal(result.data.targetDuration, 60);
  assert.equal(result.data.aspectRatio, "9:16");
});

test("creative sessions require valid project association for project conversations", () => {
  const id = "a8d3fc10-726a-4c22-9b98-3fe8c84f15d2";
  const projectId = "b9e4ad21-837b-4d33-8ca9-4fe9d95f26e3";
  const projectSession = parseCreativeSessionInput({
    id,
    conversationType: "project",
    projectId,
    greeting: { text: "继续讨论这个项目" },
  });
  assert.equal(projectSession.ok, true);
  assert.equal(projectSession.data.conversationType, "project");
  assert.equal(projectSession.data.projectId, projectId);
  assert.equal(
    parseCreativeSessionInput({ id, conversationType: "project", greeting: { text: "缺项目" } }).ok,
    false,
  );
  assert.equal(
    parseCreativeSessionInput({
      id,
      conversationType: "creation",
      projectId,
      greeting: { text: "草稿不应关联项目" },
    }).ok,
    false,
  );
});

test("project conversation requests validate session identifiers and message content", () => {
  const result = parseProjectCreativeChatInput({
    sessionId: "a8d3fc10-726a-4c22-9b98-3fe8c84f15d2",
    message: "调整第二集的冲突",
    target: "分集剧本 · 第 2 集",
    retry: true,
  });
  assert.equal(result.ok, true);
  assert.equal(result.data.retry, true);
  assert.equal(result.data.target, "分集剧本 · 第 2 集");
  assert.equal(parseProjectCreativeChatInput({ message: "x" }).ok, false);
  assert.equal(
    parseProjectCreativeChatInput({ sessionId: "invalid", message: "有效消息内容" }).ok,
    false,
  );
});

test("creation conversation rejects malformed drafts and unbounded legacy history", () => {
  const parsed = parseCreationConversationInput({ message: "  我有一个原创故事  ", retry: true });
  assert.equal(parsed.ok, true);
  assert.equal(parsed.data.message, "我有一个原创故事");
  assert.equal(parsed.data.sessionId, null);
  assert.equal(parseCreationConversationInput({ message: "有效创作消息", history: {} }).ok, false);
  assert.equal(
    parseCreationConversationInput({ message: "有效创作消息", history: Array(201).fill({}) }).ok,
    false,
  );
  assert.equal(
    parseCreationConversationInput({ message: "有效创作消息", currentDraft: [] }).ok,
    false,
  );
  assert.equal(
    parseCreationConversationInput({ message: "有效创作消息", sessionId: "bad" }).ok,
    false,
  );
});

test("field revision validates the asset and field allowlist before entering model code", () => {
  const request = {
    kind: "episode",
    field: "script",
    assetId: "a8d3fc10-726a-4c22-9b98-3fe8c84f15d2",
    instruction: "让结尾的动作更明确",
    currentValue: "原来的剧本",
  };
  assert.equal(parseFieldRevisionInput(request).ok, true);
  assert.equal(parseFieldRevisionInput({ ...request, field: "projectId" }).ok, false);
  assert.equal(parseFieldRevisionInput({ ...request, kind: "__proto__" }).ok, false);
  assert.equal(parseFieldRevisionInput({ ...request, assetId: "bad" }).ok, false);
  assert.equal(
    parseFieldRevisionInput({ ...request, currentValue: "x".repeat(100_001) }).ok,
    false,
  );
});

test("settings commands validate nested catalog entries and reject invalid actions", () => {
  assert.equal(parseSettingsCommand(null).ok, false);
  assert.equal(parseSettingsCommand({ action: "unknown" }).ok, false);
  assert.equal(
    parseSettingsCommand({
      action: "assign-model",
      kind: "image",
      vendorId: "vendor",
      modelId: "model",
    }).ok,
    true,
  );
  assert.equal(
    parseSettingsCommand({
      action: "assign-model",
      kind: "audio",
      vendorId: "vendor",
      modelId: "model",
    }).ok,
    false,
  );
  const command = {
    action: "save-vendor-model-catalogs",
    catalogs: [
      {
        vendorId: "vendor",
        models: [{ id: "model", name: "Model", capabilities: ["text", "text"] }],
      },
    ],
  };
  const parsed = parseSettingsCommand(command);
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.data.catalogs[0].models[0].capabilities, ["text"]);
  assert.equal(
    parseSettingsCommand({ ...command, catalogs: [{ vendorId: "vendor", models: [null] }] }).ok,
    false,
  );
  assert.equal(
    parseSettingsCommand({
      ...command,
      catalogs: [{ vendorId: "vendor", models: [{ id: "model", capabilities: "text" }] }],
    }).ok,
    false,
  );
  assert.equal(
    parseSettingsCommand({
      ...command,
      catalogs: [{ vendorId: "vendor", models: [{ id: "model", capabilities: ["audio"] }] }],
    }).ok,
    false,
  );
});

test("video settings require typed workflow and adapter fields", () => {
  const workflow = { baseUrl: "http://127.0.0.1:8188", workflowJson: "{}", promptNodeId: "1" };
  const parsed = parseVideoProviderInput(workflow);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.data.promptField, "text");
  assert.equal(parsed.data.timeoutSeconds, 900);
  assert.equal(parseVideoProviderInput({ ...workflow, promptNodeId: 1 }).ok, false);
  assert.equal(parseVideoProviderInput({ ...workflow, timeoutSeconds: "slow" }).ok, false);
  assert.equal(
    parseSettingsCommand({
      action: "save-video-model",
      model: "video",
      submitPath: [],
      statusPath: "/status/{taskId}",
    }).ok,
    false,
  );
  assert.equal(
    parseSettingsCommand({
      action: "save-vendor",
      name: "Vendor",
      baseUrl: "https://example.com",
      videoAdapter: { timeoutSeconds: "slow" },
    }).ok,
    false,
  );
});
