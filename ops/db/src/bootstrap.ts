import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ClientBase } from "pg";
import { assertDeployment } from "./deployment-check.ts";

const sql = (name: string) => readFileSync(join(import.meta.dirname, "../bootstrap", name), "utf8");

/** One transaction as the project default owner: any difference leaves the database as it was. */
async function asOwner(client: ClientBase, file: string, check?: () => Promise<void>): Promise<void> {
  await client.query("begin");
  try {
    await client.query(sql("roles.sql"));
    await client.query(sql(file));
    await check?.();
    await client.query(
      "drop function pg_temp.create_roles(), pg_temp.role_differences(text[], boolean), pg_temp.design_roles()",
    );
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  }
}

/** A new database, or a second look at one that is set up. */
export const bootstrap = (client: ClientBase): Promise<void> =>
  asOwner(client, "0001_F-03_bootstrap.sql", () => assertDeployment(client, "bootstrap"));

/** The role that step DD-04 brings, for a database that an earlier version has set up. It makes the later ones as well. */
export const addEraser = (client: ClientBase): Promise<void> => asOwner(client, "0002_DD-04_eraser.sql");

/** The two roles that step PA-02 brings, for a database that has aidar_eraser. */
export const addMarkerCloser = (client: ClientBase): Promise<void> => asOwner(client, "0003_PA-02_marker_closer.sql");
