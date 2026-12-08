import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTypeScriptModule } from "./typescript-loader.mjs";

const costLedger = await loadTypeScriptModule("src/lib/cost-ledger.ts", {
  "./database-team": {
    getRate: () => ({ unit: "second", unitCostCents: 80, label: "视频 · 每秒" }),
    hasCostEntryForJob: () => false,
    recordCostLedger: () => null,
    getProjectBudget: () => ({ limitCents: null, spentCents: 0 }),
    getTeamBudgetSnapshot: () => ({
      teamMonthlyLimitCents: null,
      teamSpentThisMonthCents: 0,
      currency: "CNY",
      rates: [],
    }),
    getUserMonthSpend: () => 0,
    getUserMonthlyLimit: () => null,
  },
});

test("estimateVideoSeconds sums shot durations with fallback", () => {
  assert.equal(costLedger.estimateVideoSeconds([{ duration: 4 }, { duration: 6 }]), 10);
  assert.equal(costLedger.estimateVideoSeconds([{ duration: null }, { duration: 3 }]), 8);
  assert.equal(costLedger.estimateVideoSeconds([]), 5);
});

test("defaultQuantityForJob covers image and video kinds", () => {
  assert.deepEqual(costLedger.defaultQuantityForJob("character_image"), {
    category: "image",
    quantity: 1,
  });
  assert.deepEqual(costLedger.defaultQuantityForJob("shot_image"), {
    category: "image",
    quantity: 1,
  });
  assert.equal(costLedger.defaultQuantityForJob("video_render").category, "video");
});
