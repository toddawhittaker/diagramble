// The exit-criteria specs: real launches from the mock LTI platform into the built server
// and its PostgreSQL database, driven by a browser (SPEC.md sections 1 "Canvas launch" and
// 3.9). The other config runs against `vite preview` with a fake save API and needs none
// of this.
import { resolve } from "node:path";
import { defineConfig } from "@playwright/test";
import { APP_URL, ltiSettings, MOCK_URL } from "./e2e-server/stack.ts";

const inCI = Boolean(process.env.CI);
const databaseUrl = process.env.DATABASE_URL;
const hasDatabase = databaseUrl !== undefined && databaseUrl !== "";
const root = resolve(import.meta.dirname, "../..");

const MISSING =
  "DATABASE_URL is not set, and the server-backed specs need a PostgreSQL server. Start one with:\n" +
  "  docker run -d --rm --name diagramble-pg -p 5432:5432 -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=diagramble_test postgres:18\n" +
  "then export DATABASE_URL=postgres://postgres:postgres@localhost:5432/diagramble_test";

if (!hasDatabase) {
  // CI always has the database, so a missing one there is a mistake, not a reason to skip.
  if (inCI) throw new Error(MISSING);
  console.log("Skipping the server-backed specs: DATABASE_URL is not set (see docs/WORKFLOW.md, \"Local development\").");
}

export default defineConfig({
  testDir: "e2e-server",
  // The specs are not safe to run again after a failure: each leaves its person's project changed.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  // Without a database the one placeholder spec runs and is reported as skipped.
  testMatch: hasDatabase ? "*.spec.ts" : "no-database.spec.ts",
  testIgnore: hasDatabase ? "no-database.spec.ts" : undefined,
  use: {
    baseURL: MOCK_URL,
    trace: "retain-on-failure",
    video: "off",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
  webServer: !hasDatabase
    ? []
    : [
        {
          command: `node packages/mock-lti/src/main.ts --tool-url ${APP_URL} --port 4000`,
          cwd: root,
          url: MOCK_URL,
          reuseExistingServer: false,
        },
        {
          // Makes a database of its own, migrates it by starting the server, and drops it on exit.
          command: "node apps/web/e2e-server/serve.ts",
          cwd: root,
          url: `${APP_URL}/health`,
          reuseExistingServer: false,
          gracefulShutdown: { signal: "SIGTERM", timeout: 10_000 },
          env: {
            PORT: "3000",
            APP_ORIGIN: APP_URL,
            STATIC_DIR: resolve(root, "apps/web/dist"),
            ...ltiSettings(),
          },
        },
      ],
});
