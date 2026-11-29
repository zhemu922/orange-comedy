import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTypeScriptModule } from "./typescript-loader.mjs";

const { mergeVendorCatalog } = await loadTypeScriptModule("src/lib/model-catalog.ts");

test("model discovery preserves manual IDs and confirmed purposes without mutating inputs", () => {
  const saved = [
    { id: "manual", name: "Manual model", capabilities: ["video"] },
    { id: "existing", name: "Old name", capabilities: ["text", "image"] },
  ];
  const discovered = [
    { id: "existing", name: "Updated name", capabilities: [] },
    { id: "new", name: "New model", capabilities: [] },
  ];
  const snapshot = structuredClone({ saved, discovered });
  assert.deepEqual(mergeVendorCatalog(saved, discovered), [
    saved[0],
    { id: "existing", name: "Updated name", capabilities: ["text", "image"] },
    discovered[1],
  ]);
  assert.deepEqual({ saved, discovered }, snapshot);
});

test("discovery respects the catalog limit while still refreshing existing models", () => {
  const saved = Array.from({ length: 200 }, (_, index) => ({
    id: `model-${index}`,
    name: `Model ${index}`,
    capabilities: index === 199 ? ["text"] : [],
  }));
  const merged = mergeVendorCatalog(saved, [
    { id: "overflow", name: "Overflow", capabilities: [] },
    { id: "model-199", name: "Refreshed", capabilities: [] },
  ]);
  assert.equal(merged.length, 200);
  assert.equal(
    merged.some((model) => model.id === "overflow"),
    false,
  );
  assert.deepEqual(merged[199], {
    id: "model-199",
    name: "Refreshed",
    capabilities: ["text"],
  });
});
