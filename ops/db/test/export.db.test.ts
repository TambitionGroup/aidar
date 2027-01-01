// Data Design 05, 14 and 17: the export credential, the census, change stamps, tombstones and the revocation journal.
import { randomBytes } from "node:crypto";
import type pg from "pg";
import { describe, expect, it } from "vitest";
import { type Actor, grantHealth, verifierOf } from "./seed.ts";
import { asPrincipal, errorOf, everybody, grantClient, useDatabase } from "./suite.ts";

const db = useDatabase("export");
const who = (id: string) => db.seed.actors[id] as Actor;

type Count = { table_name: string; row_count: string; changed_count: string };
const census = async (client: pg.Client, from = "0") =>
  (await client.query("select * from ops.export_census($1::xid8)", [from])).rows as Count[];
const subjects = () => String(Object.keys(db.seed.subjects).length);
const total = (rows: Count[]) => rows.reduce((sum, row) => sum + Number(row.row_count), 0);

describe("the export role", () => {
  it("reads no row and counts no row without an export context", async () => {
    const client = await db.connect("aidar_export");
    expect((await client.query("select tenant_id from access.tenant")).rows).toEqual([]);
    expect(total(await census(client))).toBe(0);
  });

  it("reads every workspace with the export credential, and its census agrees with the rows", async () => {
    const client = await db.connect("aidar_export");
    await asPrincipal(client, ["export", db.seed.exportVerifier, "service:export"], async (context) => {
      expect(context).toEqual({ kind: "export", route: "service:export", purposes: [], subjects: {}, spaces: [] });
      const { rows } = await client.query("select tenant_id from access.tenant");
      expect(rows).toHaveLength(3);
      const counts = await census(client);
      for (const { table_name, row_count } of counts) {
        const read = await client.query(`select count(row_xid) as n from ${table_name.replace(".grant", '."grant"')}`);
        expect(`${table_name} ${read.rows[0].n}`).toBe(`${table_name} ${row_count}`);
      }
      expect(counts.find((row) => row.table_name === "access.subject")?.row_count).toBe(subjects());
    });
  });

  it("holds no write right and no credential column, also when it leaves its read-only default", async () => {
    const client = await db.connect("aidar_export");
    expect((await client.query("show default_transaction_read_only")).rows[0].default_transaction_read_only).toBe("on");
    await client.query("begin read write");
    await client.query("select access.begin_request('export', $1, 'service:export')", [db.seed.exportVerifier]);
    for (const statement of [
      "update access.tenant set zone = 'UTC'",
      "delete from access.tenant",
      "insert into ops.tombstone (table_name, row_key) values ('x', '{}')",
      "select * from access.session",
      "select verifier from access.widget_grant",
      "select secret from access.signing_key",
    ]) {
      expect(`${statement}: ${await errorOf(client, statement)}`).toBe(`${statement}: 42501`);
    }
    await client.query("rollback");
  });
});

describe("the runtime role", () => {
  it("gets nothing for the export credential", async () => {
    await asPrincipal(db.app, ["export", db.seed.exportVerifier, "service:export"], async (context) => {
      expect(context).toBeNull();
    });
  });

  it("cannot run the census, write a tombstone or a journal row, or remove a row", async () => {
    await asPrincipal(db.app, ["user", who("U-A1").session, "rest:session"], async () => {
      expect(await errorOf(db.app, "select * from ops.export_census('0')")).toBe("42501");
      expect(await errorOf(db.app, "insert into ops.tombstone (table_name, row_key) values ('x', '{}')")).toBe("42501");
      expect(
        await errorOf(
          db.app,
          "insert into ops.revocation_journal (object_kind, object_id, new_state) values ('grant', gen_random_uuid(), 'revoked')",
        ),
      ).toBe("42501");
      expect(await errorOf(db.app, "delete from access.subject")).toBe("42501");
    });
  });

  it("cannot choose its own change stamp", async () => {
    const actor = who("U-A1");
    await asPrincipal(db.app, ["user", actor.session, "rest:session"], async () => {
      expect(
        await errorOf(
          db.app,
          "insert into access.subject (tenant_id, kind, display_alias, row_xid) values ($1, 'relative', 'X', '3')",
          [actor.tenant],
        ),
      ).toBe("42501");
      const { rows } = await db.app.query(
        `insert into access.subject (tenant_id, kind, display_alias) values ($1, 'relative', 'X')
         returning row_xid = pg_current_xact_id() as own`,
        [actor.tenant],
      );
      expect(rows[0].own).toBe(true);
    });
  });
});

describe("the census in every other context", () => {
  // aidar_census owns functions that run for other principals. A function of that owner stands in for them here: no
  // person, client, widget, device or job context may see one row through the policy census_read.
  it("counts no row in a user, client, widget, device or job context, and none without a context", async () => {
    await db.admin.query(`create function ops.probe_count() returns bigint language sql stable security definer
      set search_path = pg_catalog, ops, pg_temp as $$ select count(row_xid) from access.subject $$`);
    await db.admin.query("alter function ops.probe_count() owner to aidar_census");
    await db.admin.query("grant execute on function ops.probe_count() to aidar_app, aidar_export");
    const probe = async (client = db.app) => (await client.query("select ops.probe_count() as n")).rows[0].n;

    const actor = who("U-A1");
    const secret = () => verifierOf(randomBytes(32));
    const [widget, device, lease] = [secret(), secret(), secret()];
    const { verifier: client } = await grantClient(db.admin, actor, ["aidar.context"]);
    await db.admin.query(
      `insert into access.widget_grant (tenant_id, account_id, session_id, verifier, health_subject_id, expires_at)
       values ($1, $2, $3, $4, $5, now() + interval '1 day')`,
      [actor.tenant, actor.account, actor.sessionId, widget, actor.self],
    );
    await db.admin.query(
      `insert into access.device_binding (tenant_id, account_id, subject_id, verifier, zone, paired_session_id, expires_at)
       values ($1, $2, $3, $4, 'America/Toronto', $5, now() + interval '1 day')`,
      [actor.tenant, actor.account, actor.self, device, actor.sessionId],
    );
    await db.admin.query(
      `insert into ops.job (tenant_id, kind, scope, due_at, state, lease_verifier, lease_expires_at, grant_epoch, account_id)
       select tenant_id, 'probe', '{"purposes": ["access.read"]}', now(), 'leased', $2, now() + interval '1 hour', grant_epoch, $3
       from access.tenant where tenant_id = $1`,
      [actor.tenant, lease, actor.account],
    );

    expect(await probe()).toBe("0");
    for (const principal of [
      ["user", actor.session, "rest:home"],
      ["client", client, "mcp:get_context"],
      ["widget", widget, "widget:summary"],
      ["device", device, "device:batches"],
      ["job", lease, "job:run"],
      ["job_service", db.seed.jobService, "service:claim_jobs"],
    ] as [string, Buffer, string][]) {
      await asPrincipal(db.app, principal, async (context) => {
        expect(context?.kind).toBe(principal[0]);
        expect(`${principal[0]} ${await probe()}`).toBe(`${principal[0]} 0`);
      });
    }
    const exporter = await db.connect("aidar_export");
    expect(await probe(exporter)).toBe("0");
    await asPrincipal(exporter, ["export", db.seed.exportVerifier, "service:export"], async () =>
      expect(await probe(exporter)).toBe(subjects()),
    );
    await db.admin.query("drop function ops.probe_count()");
  });
});

describe("change capture", () => {
  const snapshot = async () =>
    (await db.admin.query("select pg_snapshot_xmin(pg_current_snapshot())::text as x")).rows[0].x as string;

  /**
   * The lower bound is the oldest transaction that is open anywhere in the server, also in the database of another
   * suite. Only when all that ran beside the seed have ended is every seeded row older than the bound.
   */
  const settled = async () => {
    const { rows } = await db.admin.query("select pg_current_xact_id()::text as x");
    await expect.poll(async () => BigInt(await snapshot()) > BigInt(rows[0].x), { timeout: 30_000 }).toBe(true);
    return snapshot();
  };

  it("an incremental census counts exactly the rows changed since the last run", { timeout: 40_000 }, async () => {
    const migrator = await db.connect("aidar_migrator");
    const from = await settled();
    expect((await census(migrator, from)).filter((row) => row.changed_count !== "0")).toEqual([]);
    await asPrincipal(
      db.app,
      ["user", who("U-A1").session, "rest:session"],
      async () => {
        await db.app.query("update access.subject set display_alias = 'Renamed' where subject_id = $1", [
          who("U-A1").self,
        ]);
      },
      "commit",
    );
    expect((await census(migrator, from)).filter((row) => row.changed_count !== "0")).toEqual([
      { table_name: "access.subject", row_count: subjects(), changed_count: "1" },
    ]);
  });

  it("a transaction that is still open during a run is inside the next run", async () => {
    const writer = await db.connect("aidar_app");
    await writer.query("begin");
    await writer.query("select access.begin_request('user', $1, 'rest:session', $2)", [
      who("U-A2").session,
      await everybody(),
    ]);
    await writer.query("update access.subject set display_alias = 'Late' where subject_id = $1", [who("U-A2").self]);
    const from = await snapshot(); // the lower bound that the run stores
    await writer.query("commit");
    const migrator = await db.connect("aidar_migrator");
    const row = (await census(migrator, from)).find((r) => r.table_name === "access.subject");
    expect(Number(row?.changed_count)).toBeGreaterThanOrEqual(1);
  });

  it("a deleted row leaves a tombstone with its key and no other value", async () => {
    const actor = who("U-A1");
    const id = await grantHealth(db.admin, actor, actor, db.seed.subjects["S-A4"] as string, "health.read");
    await db.admin.query("delete from access.grant where grant_id = $1", [id]);
    const { rows } = await db.admin.query(
      "select table_name, row_key from ops.tombstone where row_key ->> 'grant_id' = $1",
      [id],
    );
    expect(rows).toEqual([{ table_name: "access.grant", row_key: { tenant_id: actor.tenant, grant_id: id } }]);
  });
});

describe("the revocation journal", () => {
  const entries = async (id: string) =>
    (
      await db.admin.query(
        "select object_kind, new_state from ops.revocation_journal where object_id = $1 order by recorded_at",
        [id],
      )
    ).rows.map((row) => `${row.object_kind} ${row.new_state}`);

  it("records what takes a right away, and nothing that gives one", async () => {
    const actor = who("U-B1");
    const id = await grantHealth(db.admin, actor, actor, actor.self, "health.read");
    const change = (set: string) => db.admin.query(`update access.grant set ${set} where grant_id = $1`, [id]);
    await change("valid_to = now() + interval '10 days'");
    await change("valid_to = now() + interval '20 days'"); // wider
    await change("record_types = '{lab_results,imaging}'");
    await change("record_types = '{lab_results}'");
    await change("record_types = null"); // wider
    await change("state = 'suspended'");
    await change("state = 'active'"); // wider
    await change("state = 'revoked'");
    expect(await entries(id)).toEqual([
      "grant narrowed",
      "grant narrowed",
      "grant narrowed",
      "grant revoked",
      "grant revoked",
    ]);
  });

  it("records a lowered role, a closed workspace, a closed account and a revoked session", async () => {
    const actor = who("U-B1");
    await db.admin.query("begin");
    await db.admin.query("update access.membership set role = 'viewer' where account_id = $1", [actor.account]);
    await db.admin.query("update access.membership set role = 'owner' where account_id = $1", [actor.account]);
    await db.admin.query("update access.tenant set state = 'suspended' where tenant_id = $1", [actor.tenant]);
    await db.admin.query("update access.account set state = 'closed' where account_id = $1", [actor.account]);
    await db.admin.query("update access.session set revoked_at = now() where session_id = $1", [actor.sessionId]);
    expect((await entries(actor.account)).sort()).toEqual(["account closed", "membership role_lowered"]);
    expect(await entries(actor.tenant)).toEqual(["tenant closed"]);
    expect(await entries(actor.sessionId)).toEqual(["session revoked"]);
    await db.admin.query("rollback");
  });
});
