import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTypeScriptModule } from "./typescript-loader.mjs";

const tokenUsage = await loadTypeScriptModule("src/lib/llm/usage.ts");

test("parseTokenUsage accepts OpenAI-style usage payloads", () => {
  const usage = tokenUsage.parseTokenUsage({
    prompt_tokens: 120,
    completion_tokens: 80,
    total_tokens: 200,
  });
  assert.deepEqual(usage, {
    promptTokens: 120,
    completionTokens: 80,
    totalTokens: 200,
  });
});

test("addTokenUsage accumulates rounds", () => {
  const sum = tokenUsage.addTokenUsage(
    { promptTokens: 10, completionTokens: 5, totalTokens: 15 },
    { promptTokens: 20, completionTokens: 7, totalTokens: 27 },
  );
  assert.deepEqual(sum, {
    promptTokens: 30,
    completionTokens: 12,
    totalTokens: 42,
  });
});
