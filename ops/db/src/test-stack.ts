// Builds and clones test databases on the local stack. Test support only. Synthetic data only.
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { addEraser, addMarkerCloser, bootstrap } from "./bootstrap.ts";
import { connection, type StackName, withClient } from "./connect.ts";
import { migrate } from "./migrate.ts";

export const TEMPLATE = "aidar_template";
const sql = (name: string) => readFileSync(join(import.meta.dirname, "../test", name), "utf8");

/** The state of a new managed project: a platform administrator named after the database, which owns the database. */
export async function createPlatformDatabase(name: string, stack: StackName = "main"): Promise<void> {
  await withClient(connection("postgres", "postgres", stack), async (client) => {
    const { rows } = await client.query("select 1 from pg_roles where rolname = 'aidar_owner'");
    if (rows.length === 0) await client.query(sql("platform.sql"));
    await client.query(`drop database if exists ${pg.escapeIdentifier(name)} with (force)`);
    await client.query(`create database ${pg.escapeIdentifier(name)} owner aidar_owner`);
  });
  await withClient(connection("postgres", name, stack), (client) => client.query(sql("platform-database.sql")));
}

export async function dropDatabase(name: string, stack: StackName = "main"): Promise<void> {
  await withClient(connection("postgres", "postgres", stack), (client) =>
    client.query(`drop database if exists ${pg.escapeIdentifier(name)} with (force)`),
  );
}

/** Bootstrap, migrations and the pinnable clock, once for each test run. Suites clone the result. */
export async function buildTemplate(): Promise<void> {
  await createPlatformDatabase(TEMPLATE);
  await withClient(connection("aidar_owner", TEMPLATE), async (client) => {
    // Roles outlive the databases of the stack, so a stack of a former version gets the later roles like an upgrade.
    const { rows } = await client.query(
      `select array_agg(rolname::text) @> '{aidar_eraser}' as eraser, array_agg(rolname::text) @> '{aidar_closer}' as closer
       from pg_roles having array_agg(rolname::text) @> '{aidar_migrator}'`,
    );
    if (rows[0] && !rows[0].closer) await (rows[0].eraser ? addMarkerCloser : addEraser)(client);
    await bootstrap(client);
  });
  await withClient(connection("aidar_migrator", TEMPLATE), async (client) => {
    await migrate(client);
    await client.query("begin");
    await client.query(sql("clock.sql"));
    await client.query("commit");
  });
}

export async function cloneDatabase(label: string): Promise<string> {
  const name = `t_${label}_${randomBytes(4).toString("hex")}`;
  // Two suites may clone at the same moment. The template accepts one copy at a time.
  await withClient(connection("postgres", "postgres"), async (client) => {
    await client.query("select pg_advisory_lock(42)");
    await client.query(`create database ${name} template ${TEMPLATE} owner aidar_owner strategy file_copy`);
    // A copy does not carry the privileges of the database itself. These two lines repeat the bootstrap.
    await client.query(`revoke temporary on database ${name} from public`);
    await client.query(`grant create on database ${name} to aidar_ddl`);
  });
  return name;
}
