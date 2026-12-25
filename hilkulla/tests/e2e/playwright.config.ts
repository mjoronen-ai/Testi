import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "@playwright/test";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const PORT = 3456;

export default defineConfig({
  testDir: here,
  outputDir: path.join(root, "test-results"),
  timeout: 90_000,
  expect: { timeout: 10_000 },
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: `http://127.0.0.1:${PORT}`, trace: "retain-on-failure" },
  webServer: {
    command: "npm run build && node dist/server/index.js",
    cwd: root,
    url: `http://127.0.0.1:${PORT}/healthz`,
    reuseExistingServer: false,
    env: {
      PORT: String(PORT),
      NO_OPEN: "1",
      HILKULLA_QUESTIONS: path.join(here, "fixtures/questions.json"),
      HILKULLA_RAISES: path.join(here, "fixtures/raise.json"),
    },
    timeout: 60_000,
  },
});
