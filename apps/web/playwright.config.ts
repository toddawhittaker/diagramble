import { defineConfig } from "@playwright/test";

const inCI = Boolean(process.env.CI);

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: inCI ? 2 : 1,
  retries: inCI ? 1 : 0,
  timeout: 30_000,
  use: {
    baseURL: "http://localhost:4173",
    trace: "retain-on-failure",
    video: "off",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
  webServer: {
    command: "vite preview --port 4173 --strictPort",
    url: "http://localhost:4173",
    reuseExistingServer: !inCI,
  },
});
