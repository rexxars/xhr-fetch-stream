/// <reference types="vitest" />
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    browser: {
      name: "chromium",
      provider: "playwright",
      screenshotFailures: false,
      headless: true,
      api: { port: 3333 },
    },
    include: ["src/**/*.test.ts", "tests/**/*.test.ts"],
    globals: true,
    environment: "jsdom",
  },
});
