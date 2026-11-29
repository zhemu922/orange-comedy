import { rmSync } from "node:fs";

export default function globalTeardown() {
  const testDataDirectory = process.env.ORANGECOMEDY_E2E_DATA_DIR;

  if (testDataDirectory) {
    rmSync(testDataDirectory, { recursive: true, force: true });
  }
}
