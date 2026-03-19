import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["test/**/*.test.ts"],
    coverage: {
      reporter: ["text", "lcov"],
      exclude: ["templates/**", "dist/**", "test/**", "vitest.config.ts"],
      thresholds: {
        lines: 90,
        statements: 90,
        branches: 85,
        functions: 90
      }
    }
  }
});

