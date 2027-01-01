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

/** An entry of the access list, as the Worker hands it to the database (Data Design 05). */
export const digestOf = (issuer: string, subject: string): Buffer =>
  createHash("sha256").update(`${issuer}\n${subject}`).digest();
let reader: pg.Client; // a connection of its own, so that the list never waits for a test that holds a lock
/** The access list with every account of the database: for the tests whose subject is something else. */
export async function everybody(): Promise<Buffer[]> {
  const { rows } = await reader.query("select coalesce(array_agg(digest), '{}') as list from access.identity");
  return rows[0].list;
}

/** One database for each test file, cloned from the migrated template unless it builds its own, and seeded with FX-TENANTS. */
export function useDatabase(label: string, build = cloneDatabase): Suite {
  const suite = {} as Suite;
  const clients: pg.Client[] = [];
  suite.connect = async (user) => {
    const client = new pg.Client(connection(user, suite.database));
    await client.connect();
    clients.push(client);
    return client;
  };
  beforeAll(async () => {
    suite.database = await build(label);
    suite.admin = await suite.connect("postgres");
    suite.app = await suite.connect("aidar_app");
    reader = await suite.connect("postgres");
    suite.seed = await seedTenants(suite.admin);
  });
  afterAll(async () => {
    await Promise.all(clients.map((client) => client.end()));
    if (suite.database) await dropDatabase(suite.database);
  });
  return suite;
}

/** How many sessions of this database wait for a chain that another one holds. Other files run on the same server. */
export async function waitingForChain(client: pg.Client): Promise<number> {
  const { rows } = await client.query(
    `select count(*)::int as n from pg_locks where locktype = 'advisory' and not granted
       and database = (select oid from pg_database where datname = current_database())`,
  );
  return rows[0].n;
}

const BEGIN = "select access.begin_request($1, $2, $3, $4) as context";
/** Runs the work in one transaction that starts with begin_request, and rolls it back unless told to commit. */
export async function asPrincipal<T>(
  client: pg.Client,
  [kind, verifier, route]: [kind: string, verifier: Buffer, route: string],
  work: (context: Record<string, unknown> | null) => Promise<T>,
  end: "commit" | "rollback" = "rollback",
  allowed?: Buffer[] | null,
): Promise<T> {
  const list = allowed === undefined ? await everybody() : allowed;
  await client.query("begin");
  try {
    const { rows } = await client.query(BEGIN, [kind, verifier, route, list]);
    const result = await work(rows[0].context);
    await client.query(end);
    return result;
  } catch (error) {
    await client.query("rollback");
    throw error;
  }
}

/** Calls a function that makes a credential, with the access list beside its arguments as the Worker does. */
export const callListed = async (client: pg.Client, name: string, args: object, allowed?: Buffer[]) =>
  (await client.query(`select ${name}($1, $2) as result`, [JSON.stringify(args), allowed ?? (await everybody())]))
    .rows[0].result;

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
  const list = await everybody();
  await client.query("begin");
  try {
    if (now) await client.query("select set_config('aidar_test.now', $1, true)", [now]);
    const { rows } = await client.query(BEGIN, [kind, verifier, route, list]);
    if (!rows[0].context) throw new Error("no context");
    if (mode === "read") await client.query("set transaction read only");
    const takesList = name === "api.claim_jobs";
    const answer = await client.query(`select ${name}($1::jsonb${takesList ? ", $2" : ""}) as result`, [
      JSON.stringify(args),
      ...(takesList ? [list] : []),
    ]);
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

export type Holder = { tenant: string; account: string };
/** The people of a health scope: one list for reading and one for adding. */
export type HealthPeople = { read?: unknown[]; add?: unknown[] };
/** A connected grant of an AI client, written directly, with the verifier of its access token. */
export async function grantClient(
  admin: pg.Client,
  person: Holder,
  scopes: string[],
  { read = [], add = [] }: HealthPeople = {},
): Promise<{ id: string; verifier: Buffer }> {
  const verifier = createHash("sha256").update(randomBytes(32)).digest();
  const { rows } = await admin.query(
    `insert into access.client_grant (tenant_id, account_id, client_ref, client_name, identified_by, client_address,
       redirect_host, only_this_device, scopes, health_read_subject_ids, health_write_subject_ids, connected_at)
     values ($1, $2, 'sim', 'Simulated client', 'registered', 'https://client.test', 'client.test', false, $3, $4, $5, now())
     returning client_grant_id as id`,
    [person.tenant, person.account, scopes, read, add],
  );
  await admin.query(
    `insert into access.client_token (tenant_id, client_grant_id, kind, verifier, resource, grant_epoch, expires_at)
     values ($1, $2, 'access', $3, 'https://aidar.test/mcp', 1, '2030-01-01Z')`,
    [person.tenant, rows[0].id, verifier],
  );
  return { id: rows[0].id, verifier };
}
const hex = () => randomBytes(32).toString("hex");
/** The answer of a person to the request of a simulated AI client, as the Worker hands it to api.approve_connection. */
export const approvalOf = (more: object = {}) => ({
  request_key: hex(),
  fingerprint: hex(),
  request: hex(),
  decision: "approve",
  client: {
    ref: "sim",
    name: "Simulated client",
    identified_by: "registered",
    address: "https://client.test",
    redirect_host: "client.test",
    only_this_device: false,
  },
  asked: ["aidar.context", "aidar.search", "aidar.events.write", "aidar.health.read", "aidar.health.write"],
  scopes: ["aidar.context"],
  health: [] as { person: unknown; read: boolean; add: boolean }[],
  replaces: null as string | null,
  redirect_uri: "https://client.test/cb",
  code_challenge: "c".repeat(43),
  resource: "https://aidar.test/mcp",
  code: hex(),
  ...more,
});
/** As at a real connection, the client becomes the writer of each function that its scopes cover and that nobody holds. */
export async function connectClient(
  admin: pg.Client,
  person: Holder,
  scopes: string[],
  health: HealthPeople = {},
): Promise<Buffer> {
  const { id, verifier } = await grantClient(admin, person, scopes, health);
  await admin.query("select access.assign_writer($1, $2)", [person.tenant, id]);
  return verifier;
}
