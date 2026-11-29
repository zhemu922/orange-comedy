import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadTypeScriptModule } from "./typescript-loader.mjs";

test("purpose configuration saves manual models and assignments together and rejects invalid changes", async () => {
  const directory = await mkdtemp(join(tmpdir(), "orange-comedy-model-test-"));
  const previous = process.env.ORANGECOMEDY_DATA_DIR;
  process.env.ORANGECOMEDY_DATA_DIR = directory;
  let repository;
  try {
    repository = await loadTypeScriptModule("src/lib/database.ts");
    const settings = await loadTypeScriptModule("src/lib/model-settings.ts");
    const vendor = settings.saveModelVendor({
      name: "Test provider",
      baseUrl: "https://api.example.test/v1",
      apiKey: "local-test-key",
      models: [{ id: "unmarked", name: "Unmarked", capabilities: [] }],
    });
    assert.throws(() => settings.assignVendorModel("text", vendor.id, "unmarked"));
    settings.assignVendorModel("text", vendor.id, "unmarked", true);
    settings.assignVendorModel("image", vendor.id, "unmarked", true);
    settings.assignVendorModel("video", vendor.id, " manual-video ", true);
    const assignments = settings.getModelAssignments();
    assert.deepEqual(assignments, {
      text: { vendorId: vendor.id, modelId: "unmarked" },
      image: { vendorId: vendor.id, modelId: "unmarked" },
      video: { vendorId: vendor.id, modelId: "manual-video" },
    });
    assert.deepEqual(settings.listModelVendors()[0].models, [
      { id: "unmarked", name: "Unmarked", capabilities: ["text", "image"] },
      { id: "manual-video", name: "manual-video", capabilities: ["video"] },
    ]);
    const file = join(directory, ".model-profiles.json");
    const before = await readFile(file, "utf8");
    for (const [vendorId, modelId] of [
      ["missing", "model"],
      [vendor.id, " "],
      [vendor.id, "x".repeat(201)],
    ]) {
      assert.throws(() => settings.assignVendorModel("text", vendorId, modelId, true));
      assert.equal(await readFile(file, "utf8"), before);
    }
    const models = Array.from({ length: 200 }, (_, index) => ({
      id: `model-${index}`,
      name: `Model ${index}`,
      capabilities: [],
    }));
    settings.saveVendorModelCatalogs([{ vendorId: vendor.id, models }]);
    const fullCatalog = await readFile(file, "utf8");
    assert.throws(() => settings.assignVendorModel("text", vendor.id, "overflow", true));
    assert.equal(await readFile(file, "utf8"), fullCatalog);
    settings.assignVendorModel("text", vendor.id, "model-199", true);
    assert.equal(settings.listModelVendors()[0].models.length, 200);
    assert.deepEqual(settings.getModelAssignments().text, {
      vendorId: vendor.id,
      modelId: "model-199",
    });
  } finally {
    repository?.db.close();
    if (previous === undefined) delete process.env.ORANGECOMEDY_DATA_DIR;
    else process.env.ORANGECOMEDY_DATA_DIR = previous;
    await rm(directory, { recursive: true, force: true });
  }
});
