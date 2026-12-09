import { defineConfig } from "vitest/config";
import path from "node:path";

const url = process.env.TEST_DATABASE_URL ?? "postgresql://ytl:ytl@localhost:5432/ytl_test?schema=public";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    environment: "node",
    include: ["tests/integration/**/*.test.ts"],
    setupFiles: ["tests/setup.ts"],
    globalSetup: ["tests/integration/global-setup.ts"],
    env: { DATABASE_URL: url },
    fileParallelism: false,
    testTimeout: 20_000,
  },
});
