// Runs the project's own scale case (ops/db/test/source-scale.db.test.ts) on a temporary branch of the Neon test project.
// The case and its helpers stay as they are. Only the two modules that reach the local container stack are replaced.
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
  test: { include: ["ops/db/test/source-scale.db.test.ts"], testTimeout: 120_000, hookTimeout: 120_000 },
};
