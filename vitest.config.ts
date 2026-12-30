import { defineConfig } from "vitest/config";

// One project per test layer (Migration, Recovery and Test Approach 07.1). L0 is lint, types, scan and drift checks.
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "L1",
          include: ["{apps,packages}/*/test/**/*.unit.test.ts", "ops/**/*.unit.test.ts"],
        },
      },
      {
        test: {
          name: "L2",
          include: ["{apps,packages}/*/test/**/*.db.test.ts", "ops/**/*.db.test.ts"],
          globalSetup: ["ops/db/test/global-setup.ts"],
          testTimeout: 30_000,
          hookTimeout: 60_000,
        },
      },
      {
        test: {
          name: "L3",
          include: ["apps/*/test/**/*.handler.test.ts"],
          globalSetup: ["ops/db/test/global-setup.ts", "apps/api/test/global-setup.ts"],
          testTimeout: 30_000,
          hookTimeout: 60_000,
        },
      },
      {
        test: {
          name: "L4",
          include: ["apps/web/test/**/*.interface.test.ts"],
          globalSetup: ["ops/db/test/global-setup.ts", "apps/api/test/global-setup.ts"],
          testTimeout: 60_000,
          hookTimeout: 60_000,
        },
      },
      // Real provider (step CP-02). Not part of any default run: it exists only when its environment is given.
      ...(process.env.AIDAR_NEON_TEST_APP_URL
        ? [
            {
              test: {
                name: "PROVIDER",
                include: ["packages/data-access/test/**/*.provider.test.ts"],
                testTimeout: 60_000,
                hookTimeout: 120_000,
              },
            },
          ]
        : []),
    ],
  },
});
