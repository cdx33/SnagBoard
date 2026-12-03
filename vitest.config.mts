import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    include: ["tests/unit/**/*.test.ts", "shared/**/*.test.ts", "src/**/*.test.ts", "packager/**/*.test.ts"],
    environment: "node",
  },
});
