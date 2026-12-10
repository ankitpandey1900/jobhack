import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.integration.test.ts"],
    // The integration database is remote and pooler round trips are slower
    // than the offline unit suite; allow enough time for multi-step auth flows.
    testTimeout: 90000,
    hookTimeout: 90000,
  },
});
