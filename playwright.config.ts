import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://localhost:3108";
const testDataDirectory = mkdtempSync(join(tmpdir(), "orange-comedy-e2e-"));
const testPassword = "orange-comedy-playwright-test-password";
process.env.ORANGECOMEDY_E2E_DATA_DIR = testDataDirectory;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  retries: 0,
  reporter: "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL,
    trace: "retain-on-failure",
  },
  webServer: {
    command: "node scripts/next-with-env-proxy.mjs start --hostname 127.0.0.1 --port 3108",
    url: `${baseURL}/login`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      ORANGECOMEDY_ACCESS_PASSWORD: testPassword,
      ORANGECOMEDY_DATA_DIR: testDataDirectory,
    },
  },
  globalTeardown: "./tests/e2e/global-teardown.ts",
});
