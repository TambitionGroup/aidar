// Step CP-02, evidence class "real provider": the same suite on the managed test project. It runs only when both
// connection strings are given, in the environment of the test-environment step. Never on a project with real data.
import pg from "pg";
import { createNeonDataAccess } from "../src/index.ts";
import { installConformance } from "./conformance/install.ts";
import { describeConformance } from "./conformance/suite.ts";

const need = (name: string) => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`); // never print a value
  return value;
};

describeConformance("Neon adapter, managed test project", async () => {
  const app = need("AIDAR_NEON_TEST_APP_URL");
  const migrator = new pg.Client({ connectionString: need("AIDAR_NEON_TEST_MIGRATOR_URL") });
  await migrator.connect();
  const users = await installConformance(migrator).finally(() => migrator.end());
  const allowed = users.map((user) => user.entry);
  const nowhere = new URL(app);
  return {
    data: createNeonDataAccess(app, { allowed }),
    impatient: createNeonDataAccess(app, { allowed, statementTimeoutMs: 300 }),
    unreachable: createNeonDataAccess(nowhere.href, { endpoint: "https://127.0.0.1:9/sql" }),
    closed: createNeonDataAccess(app),
    users,
  };
});
