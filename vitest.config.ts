/// <reference types="vitest" />
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    browser: {
      provider: "playwright",
      screenshotFailures: false,
      headless: true,
      api: { port: 3333 },
      instances: [{ browser: "chromium" }],
    },
    include: ["src/**/*.test.ts", "tests/**/*.test.ts"],
    globals: true,
    environment: "jsdom",
  },
});
