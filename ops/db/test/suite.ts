import { createHash, randomBytes } from "node:crypto";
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

export type Answer = Record<string, unknown> & { outcome?: string; data?: never };
/** Calls one function of schema api in a transaction of its own, as the Worker does, at a pinned instant if one is given. */
export async function callApi<Result = Answer>(
  client: pg.Client,
  [kind, verifier, route]: [kind: string, verifier: Buffer, route: string],
  name: string,
  args: unknown,
  { now, mode = "read" }: { now?: string; mode?: "read" | "write" } = {},
): Promise<Result> {
  await client.query("begin");
  try {
    if (now) await client.query("select set_config('aidar_test.now', $1, true)", [now]);
    const { rows } = await client.query("select access.begin_request($1, $2, $3) as context", [kind, verifier, route]);
    if (!rows[0].context) throw new Error("no context");
    if (mode === "read") await client.query("set transaction read only");
    const answer = await client.query(`select ${name}($1::jsonb) as result`, [JSON.stringify(args)]);
    await client.query("commit");
    return answer.rows[0].result;
  } catch (error) {
    await client.query("rollback");
    throw error;
  }
}

/** Sessions of the seed that still hold at the instants of the fixtures. */
export const keepSessions = (admin: pg.Client) =>
  admin.query("update access.session set idle_expires_at = '2030-01-01Z', absolute_expires_at = '2030-01-01Z'");

/** A connected AI client of a person, with the verifier of its access token. As at a real connection, it becomes the
 *  writer of each function that its scopes cover and that no other client holds. */
export async function connectClient(
  admin: pg.Client,
  person: { tenant: string; account: string },
  scopes: string[],
  subjects: string[] = [],
): Promise<Buffer> {
  const verifier = createHash("sha256").update(randomBytes(32)).digest();
  const { rows } = await admin.query(
    `insert into access.client_grant (tenant_id, account_id, client_ref, client_name, scopes, health_subject_ids)
     values ($1, $2, 'sim', 'Simulated client', $3, $4) returning client_grant_id`,
    [person.tenant, person.account, scopes, subjects],
  );
  await admin.query(
    `insert into access.client_token (tenant_id, client_grant_id, kind, verifier, resource, grant_epoch, expires_at)
     values ($1, $2, 'access', $3, 'https://aidar.test/mcp', 1, '2030-01-01Z')`,
    [person.tenant, rows[0].client_grant_id, verifier],
  );
  await admin.query("select access.assign_writer($1, $2)", [person.tenant, rows[0].client_grant_id]);
  return verifier;
}
