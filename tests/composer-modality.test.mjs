import assert from "node:assert/strict";
import test from "node:test";
import {
  buildComposerModalitySlots,
  parseChatModelOptionId,
  resolveComposerModality,
} from "../src/components/chat/composer-modality.ts";

test("resolveComposerModality locks by edit field", () => {
  assert.equal(resolveComposerModality(null, ""), null);
  assert.equal(
    resolveComposerModality(
      { kind: "storyBible", assetId: "p1", title: "大纲", fields: [] },
      "logline",
    ),
    "text",
  );
  assert.equal(
    resolveComposerModality(
      {
        kind: "character",
        assetId: "c1",
        title: "三视图",
        field: "turnaroundPrompt",
        fields: [],
      },
      "turnaroundPrompt",
    ),
    "image",
  );
  assert.equal(
    resolveComposerModality(
      {
        kind: "shot",
        assetId: "s1",
        title: "视频提示词",
        field: "videoPrompt",
        fields: [],
      },
      "videoPrompt",
    ),
    "video",
  );
});

test("buildComposerModalitySlots always returns three kinds", () => {
  const slots = buildComposerModalitySlots([
    {
      id: "text:v1::m1",
      kind: "text",
      modelId: "m1",
      label: "Model A",
      meta: "文本 · V",
    },
  ]);
  assert.equal(slots.length, 3);
  assert.equal(slots[0].configured, true);
  assert.equal(slots[0].option?.label, "Model A");
  assert.equal(slots[1].configured, false);
  assert.equal(slots[2].configured, false);
});

test("parseChatModelOptionId reads kind vendor and model", () => {
  assert.deepEqual(parseChatModelOptionId("text:vendor-a::gpt-x"), {
    kind: "text",
    vendorId: "vendor-a",
    modelId: "gpt-x",
  });
  assert.equal(parseChatModelOptionId("bad"), null);
});
