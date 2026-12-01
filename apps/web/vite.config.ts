import react from "@vitejs/plugin-react";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";
import { fakeApi } from "./dev/fake-api.ts";

export default defineConfig({
  plugins: [react(), fakeApi()],
  build: {
    // One main chunk holds the app; elkjs loads lazily in its own, so this still warns if it slips into the first load.
    chunkSizeWarningLimit: 1100,
  },
  test: {
    // End-to-end specs belong to Playwright, not Vitest.
    include: ["src/**/*.test.{ts,tsx}", "dev/**/*.test.ts"],
    fileParallelism: false,
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      instances: [{ browser: "chromium" }],
    },
  },
});
