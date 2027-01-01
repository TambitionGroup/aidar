// node ops/db/src/cli.ts bootstrap | add-eraser | add-marker-closer | migrate | check
// The connection string comes from AIDAR_DB_URL and is never printed. The first three run as the project default owner, the
// other two as aidar_migrator. Production needs the Owner's authorization first.
// A new database: bootstrap, migrate, check. One that stands at a migration before 0040: add-eraser, migrate, check.
// One from 0044 to 0050: add-marker-closer, migrate, check.
import pg from "pg";
import { addEraser, addMarkerCloser, bootstrap } from "./bootstrap.ts";
import { assertDeployment, waitingClosures } from "./deployment-check.ts";
import { migrate } from "./migrate.ts";

const commands: Record<string, (client: pg.Client) => Promise<string>> = {
  bootstrap: async (client) => bootstrap(client).then(() => "bootstrap complete"),
  "add-eraser": async (client) => addEraser(client).then(() => "the role aidar_eraser is in place"),
  "add-marker-closer": async (client) =>
    addMarkerCloser(client).then(() => "the roles aidar_marker and aidar_closer are in place"),
  migrate: async (client) => `applied: ${(await migrate(client)).join(", ") || "nothing new"}`,
  check: async (client) => {
    await assertDeployment(client, "release");
    return ["release check passed", ...(await waitingClosures(client)).map((one) => `NOTICE ${one}`)].join("\n");
  },
};

const command = commands[process.argv[2] ?? ""];
if (!command || !process.env.AIDAR_DB_URL) {
  console.error("usage: AIDAR_DB_URL=... node ops/db/src/cli.ts bootstrap|add-eraser|add-marker-closer|migrate|check");
  process.exit(2);
}
const client = new pg.Client({ connectionString: process.env.AIDAR_DB_URL });
try {
  await client.connect();
  console.log(await command(client));
} catch (error) {
  // A provider message can name the project, so only messages of our own SQL and checks are shown.
  const { code, message } = error as { code?: string; message: string };
  const own = code === undefined || code === "P0001";
  console.error(
    own && !/connect|host|endpoint/i.test(message) ? message : `database error ${code ?? "without a code"}`,
  );
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
