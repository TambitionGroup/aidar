// Runs the project's own cases with many rows on a temporary branch of the Neon test project: source-scale.db.test.ts, and
// the one case of daily-run.db.test.ts with 50,000 rows. The cases and their helpers stay as they are. Only the two modules that reach the local container stack are replaced.
import { fileURLToPath } from "node:url";

const target = fileURLToPath(new URL("scale-target.mjs", import.meta.url));
export default {
  root: process.cwd(),
  plugins: [
    {
      name: "neon-instead-of-the-local-stack",
      enforce: "pre",
      resolveId: (source) => (["../src/connect.ts", "../src/test-stack.ts"].includes(source) ? target : null),
    },
  ],
  test: {
    include: ["ops/db/test/source-scale.db.test.ts", "ops/db/test/daily-run.db.test.ts"],
    testNamePattern: /20,000 items|10,000 items|takes everything away|leave in more than one run when they are many/,
    fileParallelism: false,
    testTimeout: 120_000,
    hookTimeout: 120_000,
  },
};
