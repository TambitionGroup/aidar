// The part of drill D1 that the first slice needs: the restore of a full copy, and what was taken away after it
// (FX-NORTHWIND variant note_revoked, "after restore", Data Design 14). Simulation on synthetic data. The rest of D1 is
// NOT_RUN until steps DD-05 and DD-06: incremental sets, changes during a copy, forget requests, folder exclusions, the
// cross-check with the journal and the restore role.
import { randomBytes, randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { connection, withClient } from "../src/connect.ts";
import { dropDatabase } from "../src/test-stack.ts";
import { seedMorning } from "./day-seed.ts";
import { type Copy, digests, NARROWER, readCopy, restore, restrict, revokeCredentials } from "./drill.ts";
import { claimId, northwind } from "./northwind-seed.ts";
import type { Row } from "./rows.ts";
import { type Actor, grantHealth, idOf, verifierOf } from "./seed.ts";
import { asPrincipal, callApi, connectClient, grantClient, keepSessions, useDatabase } from "./suite.ts";

const db = useDatabase("drill");
const NIGHT = "2027-02-12T23:00:00-05:00"; // the restore point of the fixture
const FAULT = "2027-02-13T11:00:00-05:00";
const NOON = "2027-02-13T12:00:00-05:00";
const owner = () => db.seed.actors["U-A1"] as Actor;
const id = (name: string) => idOf(owner().tenant, name);
let copy: Copy;
let restored: string;
let changed: string[];
let client: Buffer;
let grants: Record<"kept" | "reduced" | "widened" | "revoked" | "later", string>;

const inRestored = <T>(work: (admin: pg.Client) => Promise<T>) => withClient(connection("postgres", restored), work);
/** The published questions of the review day, with the answer of this database. */
async function answers(app: pg.Client, session: Buffer) {
  const asked = [];
  for (const { effective_at, known_at } of northwind().queries_brd) {
    const args = { entity_id: id("ENT-NORTHWIND"), predicate: "weekly_review_day", effective_at, known_at };
    const person: [string, Buffer, string] = ["user", session, "rest:getHistory"];
    type History = { data: { value: { text: string } | null } };
    const { data } = await callApi<History>(app, person, "api.get_history", args, { now: NOON });
    asked.push(data.value?.text);
  }
  return asked;
}
const rowOf = (table: string, key: string, value: string) =>
  inRestored(async (admin) => (await admin.query(`select * from ${table} where ${key} = $1`, [value])).rows[0]);

beforeAll(async () => {
  const [a, b] = [owner(), db.seed.actors["U-B1"] as Actor];
  await keepSessions(db.admin);
  await seedMorning(db.admin, { "WS-A": a, "WS-B": b }, 2);
  const person = ["user", a.session, "rest:reviewClaim"] as [string, Buffer, string];
  const accept = await callApi(
    ...([db.app, person, "api.review_claim"] as const),
    {
      ...{
        claim_id: claimId(a, "CLAIM-DAY", 2),
        expected_version: 1,
        disposition: "accept",
        change_kind: "correction",
      },
      ...{ expected_fact_version: id("NW-V1"), request_key: randomUUID(), fingerprint: "00".repeat(32) },
    },
    { now: "2027-02-12T16:20:00-05:00", mode: "write" },
  );
  expect(accept.outcome).toBe("committed");
  client = await connectClient(db.admin, a, ["aidar.context", "aidar.search"]);
  const { id: ended } = await grantClient(db.admin, a, ["aidar.context", "aidar.search"]);
  const grant = () => grantHealth(db.admin, a, b, db.seed.subjects["U-A1"] as string, "health.read");
  grants = { kept: await grant(), reduced: await grant(), widened: await grant(), revoked: await grant(), later: "" };
  await db.admin.query(`update access.grant set record_types = '{lab_results}' where grant_id = $1`, [grants.widened]);

  copy = await readCopy(db.database, db.seed.exportVerifier, NIGHT);

  // After the copy: rights are taken away, one is widened and one is given.
  for (const [text, values] of [
    ["update source.evidence set availability = 'revoked' where evidence_id = $1", [id("evidence/NW-S2")]],
    ["update access.grant set state = 'revoked' where grant_id = $1", [grants.revoked]],
    [
      "update access.grant set record_types = '{lab_results}', valid_to = $2 where grant_id = $1",
      [grants.reduced, NOON],
    ],
    ["update access.grant set record_types = null where grant_id = $1", [grants.widened]],
    ["update access.client_grant set revoked_at = $2 where client_grant_id = $1", [ended, NOON]],
    ["update source.connection set state = 'removed' where connection_id = $1", [id("SRC-A-GD1")]],
    ["update life.obligation set health_subject_id = $2 where obligation_id = $1", [id("M2"), a.self]],
    [
      `insert into knowledge.suppression (tenant_id, scope, key, reason, epoch) values ($1, 'meeting_claim', 'CLAIM-ACT-2', 'rejected', 1)`,
      [a.tenant],
    ],
  ] as [string, unknown[]][])
    await db.admin.query(text, values);
  grants.later = await grant();
  const capture = await readCopy(db.database, db.seed.exportVerifier, FAULT);

  restored = await restore(copy, "drill_restored");
  expect(await readRestored()).toEqual(digests(copy));
  changed = await restrict(restored, capture);
  expect(await restrict(restored, capture)).toEqual([]);
  await revokeCredentials(restored, FAULT);
});
afterAll(async () => {
  if (restored) await dropDatabase(restored);
});
async function readRestored() {
  const verifier = verifierOf(randomBytes(32));
  await inRestored((admin) =>
    admin.query(
      "insert into access.service_credential (kind, verifier, session_role) values ('export', $1, 'aidar_export')",
      [verifier],
    ),
  );
  return digests(await readCopy(restored, verifier, NIGHT));
}

describe("a restored copy", () => {
  it("held the same rows as the source before the restrictions, and rows of every part of the slice", () => {
    const rows = (table: string) => copy.get(table)?.length ?? 0;
    for (const table of [
      "life.event",
      "source.evidence",
      "knowledge.edge_version",
      "life.proposal",
      "health.lab_results",
    ])
      expect([table, rows(table) > 0]).toEqual([table, true]);
    expect(copy.has("access.session")).toBe(false);
    expect(JSON.stringify([...copy.values()])).not.toContain(client.toString("hex"));
  });

  it("takes over what was taken away after it, and nothing that was given", async () => {
    expect(changed).toEqual([
      ...['access."grant".record_types', 'access."grant".state', 'access."grant".valid_to'],
      ...["access.client_grant.revoked_at", "knowledge.suppression", "life.obligation.health_subject_id"],
      ...["source.connection.state", "source.evidence.availability"],
    ]);
    const grant = (name: keyof typeof grants) => rowOf('access."grant"', "grant_id", grants[name]);
    expect(await grant("kept")).toMatchObject({ state: "active", record_types: null, valid_to: null });
    expect(await grant("reduced")).toMatchObject({ record_types: ["lab_results"], valid_to: new Date(NOON) });
    expect(await grant("widened")).toMatchObject({ record_types: ["lab_results"] });
    expect(await grant("revoked")).toMatchObject({ state: "revoked" });
    expect(await grant("later")).toBeUndefined();
  });

  it("has a comparison rule for every column that restricts", async () => {
    const { rows } = await db.admin.query(
      "select distinct c from ops.export_object, unnest(restricting_columns) c order by c",
    );
    expect(rows.map((row) => row.c).filter((name) => !(name in NARROWER))).toEqual([]);
  });

  it("keeps every person of both markers, and a switch that is off", () => {
    const [x, y, z] = ["x", "y", "z"];
    const also = (row: Row, now: Row) => NARROWER.health_also?.(null as never, null as never, row, now);
    const mark = (subject: string | null, others: string[] | null = null) => ({
      health_subject_id: subject,
      health_also: others,
    });
    expect(also(mark(null), mark(x))).toBeNull();
    expect(also(mark(x), mark(null))).toBeNull();
    expect(also(mark(x), mark(y))).toEqual([x]);
    expect(also(mark(x, [y]), mark(y, [z]))).toEqual([x, z]);
    const value = (restored: unknown, captured: unknown) =>
      NARROWER.value?.(restored as never, captured as never, {}, {});
    expect([value(true, false), value(false, true), value("dark", "light")]).toEqual([false, false, "dark"]);
  });

  it("keeps an exclusion that was lifted after the copy, and ends an inclusion at its earlier end", () => {
    const [early, late] = ["2027-02-01T05:00:00Z", "2027-02-02T05:00:00Z"];
    const ended = (kind: string | undefined, restored: string | null, captured: string | null) =>
      NARROWER.ended_at?.(restored as never, captured as never, { kind }, { kind });
    expect(ended("exclude", null, late)).toBeNull();
    expect(ended("selected", null, late)).toBeNull();
    for (const kind of ["include", undefined]) {
      expect(ended(kind, null, late)).toBe(late);
      expect(ended(kind, late, early)).toBe(early);
    }
  });

  /** A session that starts after the restore. */
  async function signIn(): Promise<Buffer> {
    const session = verifierOf(randomBytes(32));
    await inRestored((admin) =>
      admin.query(
        `insert into access.session (tenant_id, session_id, account_id, verifier, idle_expires_at, absolute_expires_at)
         values ($1, $2, $3, $4, '2030-01-01Z', '2030-01-01Z')`,
        [owner().tenant, randomUUID(), owner().account, session],
      ),
    );
    return session;
  }

  it("answers the published questions as after the withdrawal, and its proposal is on hold", async () => {
    const session = await signIn();
    const expected = northwind().variants.note_revoked_no_independent_support.queries.map((q) => q.expected_answer);
    await keepSessions(db.admin);
    expect(await answers(db.app, owner().session)).toEqual(expected);
    await withClient(connection("aidar_app", restored), async (app) => {
      expect(await answers(app, session)).toEqual(expected);
    });
    const states = await inRestored(
      async (admin) => (await admin.query("select state, life.is_held(p) as held from life.proposal p")).rows,
    );
    expect(states).toEqual([{ state: "proposed", held: true }]);
  });

  // AT-48: graph, snapshots and series are rebuilt twice from facts after an isolated restore.
  it("comes without projections and builds the same ones again, twice, without a business write", async () => {
    await keepSessions(db.admin);
    const index = async (app: pg.Client, session: Buffer) =>
      asPrincipal(
        app,
        ["user", session, "rest:session"],
        async () => {
          const { rows: before } = await app.query("select * from report.event_index_live");
          const { rows: result } = await app.query("select report.rebuild('event_index') as x");
          const { rows } = await app.query(
            "select event_id, event_version, business_date, sources, health_subject_id from report.event_index_live order by event_id",
          );
          return { before: before.length, generation: result[0].x.generation, rows };
        },
        "commit",
      );
    const session = await signIn();
    const totals = () =>
      inRestored(async (admin) => {
        const { rows } = await admin.query(
          `select (select count(*) from ops.receipt) as receipts, (select count(*) from ops.outbox) as outbox, (select count(*) from ops.audit_event) as audit,
             (select count(*) from life.reminder) as reminders, (select count(*) from life.proposal) as proposals, (select count(*) from ops.exception) as lines,
             (select sum(change_seq) from ops.tenant_clock) as changes`,
        );
        return rows[0];
      });
    const earlier = await totals();
    const source = await index(db.app, owner().session);
    expect(source.rows.length).toBeGreaterThan(0);
    await withClient(connection("aidar_app", restored), async (app) => {
      expect(await index(app, session)).toEqual({ before: 0, generation: 1, rows: source.rows });
      expect(await index(app, session)).toEqual({ before: source.rows.length, generation: 2, rows: source.rows });
    });
    expect(await totals()).toEqual(earlier);
  });

  it("refuses every credential from before the restore", async () => {
    await withClient(connection("aidar_app", restored), async (app) => {
      for (const [kind, verifier, route] of [
        ["user", owner().session, "rest:session"],
        ["client", client, "mcp:get_context"],
        ["job_service", db.seed.jobService, "service:scheduled"],
      ] as const)
        await asPrincipal(app, [kind, verifier, route], async (context) =>
          expect([kind, context]).toEqual([kind, null]),
        );
    });
    const open = "select count(*)::int as n from access.client_grant where revoked_at is null";
    expect((await inRestored((admin) => admin.query(open))).rows).toEqual([{ n: 0 }]);
  });
});
