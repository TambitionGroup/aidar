// Forward-only migrations. Each file runs in one transaction with its ledger row and the deployment check, so a file
// that breaks a rule of the design leaves nothing behind.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ClientBase } from "pg";
import { assertDeployment, type Stage } from "./deployment-check.ts";

export type Migration = { name: string; sql: string; checksum: string };

export function readMigrations(directory = join(import.meta.dirname, "../migrations")): Migration[] {
  const migrations = readdirSync(directory)
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .map((name) => {
      if (!/^\d{4}_[A-Z]{1,3}-\d{2}_[a-z0-9_]+\.sql$/.test(name)) throw new Error(`migration name: ${name}`);
      const sql = readFileSync(join(directory, name), "utf8");
      return { name, sql, checksum: createHash("sha256").update(sql).digest("hex") };
    });
  const numbers = migrations.map((migration) => migration.name.slice(0, 4));
  if (new Set(numbers).size !== numbers.length) throw new Error("two migrations share a number");
  return migrations;
}

async function applied(client: ClientBase): Promise<Map<string, string>> {
  const { rows } = await client.query("select to_regclass('ops.schema_migration') is not null as present");
  if (!rows[0].present) return new Map();
  const ledger = await client.query("select name, checksum from ops.schema_migration order by name");
  return new Map(ledger.rows.map((row) => [row.name, row.checksum]));
}

/** Runs as aidar_migrator. Returns the names of the migrations it applied. */
export async function migrate(client: ClientBase, migrations = readMigrations(), stage: Stage = "migration") {
  await client.query("select pg_advisory_lock(hashtext('aidar.migrate'))");
  const names: string[] = [];
  try {
    const ledger = await applied(client);
    for (const [name, checksum] of ledger) {
      const file = migrations.find((migration) => migration.name === name);
      if (!file) throw new Error(`${name} was applied, but its file is missing`);
      if (file.checksum !== checksum) throw new Error(`${name} was changed after it was applied`);
    }
    const last = [...ledger.keys()].at(-1) ?? "";
    for (const migration of migrations) {
      if (ledger.has(migration.name)) continue;
      if (migration.name < last) throw new Error(`${migration.name} sorts before an applied migration`);
      await client.query("begin");
      try {
        await client.query("set local role aidar_ddl");
        await client.query(migration.sql);
        await client.query("set local role aidar_ddl");
        await assertDeployment(client, stage);
        await client.query("insert into ops.schema_migration (name, checksum) values ($1, $2)", [
          migration.name,
          migration.checksum,
        ]);
        await client.query("commit");
      } catch (error) {
        await client.query("rollback");
        throw new Error(`${migration.name}: ${(error as Error).message}`, { cause: error });
      }
      names.push(migration.name);
    }
  } finally {
    await client.query("select pg_advisory_unlock(hashtext('aidar.migrate'))");
  }
  return names;
}
