// node ops/db/src/cli.ts bootstrap | migrate | check
// The connection string comes from AIDAR_DB_URL and is never printed. bootstrap runs as the project default owner,
// the other two as aidar_migrator. Production needs the Owner's authorization first.
import pg from "pg";
import { bootstrap } from "./bootstrap.ts";
import { assertDeployment } from "./deployment-check.ts";
import { migrate } from "./migrate.ts";

const commands: Record<string, (client: pg.Client) => Promise<string>> = {
  bootstrap: async (client) => bootstrap(client).then(() => "bootstrap complete"),
  migrate: async (client) => `applied: ${(await migrate(client)).join(", ") || "nothing new"}`,
  check: async (client) => assertDeployment(client, "release").then(() => "release check passed"),
};

const command = commands[process.argv[2] ?? ""];
if (!command || !process.env.AIDAR_DB_URL) {
  console.error("usage: AIDAR_DB_URL=... node ops/db/src/cli.ts bootstrap|migrate|check");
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
