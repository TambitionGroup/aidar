import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ClientBase } from "pg";
import { assertDeployment } from "./deployment-check.ts";

const file = join(import.meta.dirname, "../bootstrap/0001_F-03_bootstrap.sql");

/** Runs as the project default owner. One transaction: any difference leaves the database as it was. */
export async function bootstrap(client: ClientBase): Promise<void> {
  await client.query("begin");
  try {
    await client.query(readFileSync(file, "utf8"));
    await assertDeployment(client, "bootstrap");
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  }
}
