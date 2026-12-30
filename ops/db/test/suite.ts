import pg from "pg";
import { afterAll, beforeAll } from "vitest";
import { connection } from "../src/connect.ts";
import { cloneDatabase, dropDatabase } from "../src/test-stack.ts";
import { type Seed, seedTenants } from "./seed.ts";

export type Suite = {
  database: string;
  admin: pg.Client; // container superuser: seeding and inspection only
  app: pg.Client; // the role a Worker connects with
  seed: Seed;
  connect(user: string): Promise<pg.Client>;
};

/** One database for each test file, cloned from the migrated template and seeded with FX-TENANTS. */
export function useDatabase(label: string): Suite {
  const suite = {} as Suite;
  const clients: pg.Client[] = [];
  suite.connect = async (user) => {
    const client = new pg.Client(connection(user, suite.database));
    await client.connect();
    clients.push(client);
    return client;
  };
  beforeAll(async () => {
    suite.database = await cloneDatabase(label);
    suite.admin = await suite.connect("postgres");
    suite.app = await suite.connect("aidar_app");
    suite.seed = await seedTenants(suite.admin);
  });
  afterAll(async () => {
    await Promise.all(clients.map((client) => client.end()));
    if (suite.database) await dropDatabase(suite.database);
  });
  return suite;
}

/** Runs the work in one transaction that starts with begin_request, and rolls it back unless told to commit. */
export async function asPrincipal<T>(
  client: pg.Client,
  [kind, verifier, route]: [kind: string, verifier: Buffer, route: string],
  work: (context: Record<string, unknown> | null) => Promise<T>,
  end: "commit" | "rollback" = "rollback",
): Promise<T> {
  await client.query("begin");
  try {
    const { rows } = await client.query("select access.begin_request($1, $2, $3) as context", [kind, verifier, route]);
    const result = await work(rows[0].context);
    await client.query(end);
    return result;
  } catch (error) {
    await client.query("rollback");
    throw error;
  }
}

/** The SQLSTATE of a statement that must fail, with the transaction left usable. */
export async function errorOf(client: pg.Client, text: string, values: unknown[] = []): Promise<string> {
  await client.query("savepoint probe");
  try {
    await client.query(text, values);
  } catch (error) {
    await client.query("rollback to probe");
    return (error as pg.DatabaseError).code ?? "unknown";
  }
  await client.query("rollback to probe");
  return "no error";
}
