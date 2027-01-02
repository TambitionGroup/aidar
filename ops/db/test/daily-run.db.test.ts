// DD-04: what the daily run removes, and what it leaves (Data Design 07, What the daily run removes, and Generations of a
// projection, rules 1 to 3).
import type pg from "pg";
import { beforeAll, describe, expect, it } from "vitest";
import { connection, withClient } from "../src/connect.ts";
import { waitingClosures } from "../src/deployment-check.ts";
import { given } from "./closing.ts";
import { type Row, Rows } from "./rows.ts";
import type { Actor } from "./seed.ts";
import { asPrincipal, callApi, keepSessions, useDatabase } from "./suite.ts";

const db = useDatabase("daily");
const NOW = "2027-08-01T10:04:00.000Z";
const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.parse(NOW) - days * DAY).toISOString();
const FAR = "2030-01-01T00:00:00Z";

type Report = { removed: Record<string, number>; more: boolean; closures: number; answers: number; uploads: number };
const daily = (now = NOW, client = db.app) =>
  callApi<Report>(
    client,
    ["job_service", db.seed.jobService, "service:expire"],
    "api.expire_rows",
    {},
    { now, mode: "write" },
  );

let a: Actor;
let b: Actor;
let mine: Rows;
beforeAll(async () => {
  a = db.seed.actors["U-A1"] as Actor;
  b = db.seed.actors["U-B1"] as Actor;
  mine = new Rows(db.admin, { tenant_id: a.tenant, actor: a.account });
  await keepSessions(db.admin);
});

/** A request to close the account, whose waiting time ended some days ago. */
const closing = (state: string, days: number, more: Row = {}) =>
  make("access.closure_request", {
    ...{ state, requested_by: a.account, requested_at: ago(60), cancel_until: ago(days) },
    ...more,
  });
const make = async (table: string, row: Row) => mine.make(table, { ...(await given(mine, a, table)), ...row });
const has = async (table: string, key: string, id: unknown) =>
  (await db.admin.query(`select 1 from ${table} where ${key} = $1`, [id])).rowCount === 1;
/** Makes one row for each case, lets the run pass, and says which cases are still there. */
async function left(table: string, key: string, cases: Record<string, Row>): Promise<string[]> {
  const made: [string, unknown][] = [];
  for (const [name, row] of Object.entries(cases)) made.push([name, (await make(table, row))[key]]);
  await daily();
  const still: string[] = [];
  for (const [name, id] of made) if (await has(table, key, id)) still.push(name);
  return still;
}
const count = async (table: string) => (await db.admin.query(`select count(*)::int as n from ${table}`)).rows[0].n;

describe("the daily run removes", () => {
  it("a session thirty days after it ended or was revoked, and not while another row names it", async () => {
    const open = { idle_expires_at: FAR, absolute_expires_at: FAR };
    const over = { idle_expires_at: ago(31), absolute_expires_at: FAR };
    const named = (await make("access.session", over)).session_id;
    await make("access.device_binding", { paired_session_id: named, subject_id: a.self, expires_at: FAR });
    const widget = (await make("access.session", over)).session_id;
    await make("access.widget_grant", { session_id: widget, expires_at: ago(29) });
    const both = (await make("access.session", over)).session_id;
    await make("access.widget_grant", { session_id: both, expires_at: ago(31) });
    expect(
      await left("access.session", "session_id", {
        open,
        idle29: { ...open, idle_expires_at: ago(29) },
        idle31: over,
        limit29: { ...open, absolute_expires_at: ago(29) },
        limit31: { ...open, absolute_expires_at: ago(31) },
        revoked29: { ...open, revoked_at: ago(29) },
        revoked31: { ...open, revoked_at: ago(31) },
      }),
    ).toEqual(["open", "idle29", "limit29", "revoked29"]);
    const there = async (id: unknown) => has("access.session", "session_id", id);
    expect([await there(named), await there(widget), await there(both)]).toEqual([true, true, false]);
  });

  it("the access of a widget after the same time", async () => {
    expect(
      await left("access.widget_grant", "widget_grant_id", {
        open: { expires_at: FAR },
        expired29: { expires_at: ago(29) },
        expired31: { expires_at: ago(31) },
        revoked29: { expires_at: FAR, revoked_at: ago(29) },
        revoked31: { expires_at: FAR, revoked_at: ago(31) },
      }),
    ).toEqual(["open", "expired29", "revoked29"]);
  });

  it("a token of an AI client ninety days after it was replaced or ended", async () => {
    const open = { expires_at: FAR };
    expect(
      await left("access.client_token", "token_id", {
        open,
        replaced89: { ...open, kind: "refresh", used_at: ago(89) },
        replaced91: { ...open, kind: "refresh", used_at: ago(91) },
        expired89: { expires_at: ago(89) },
        expired91: { expires_at: ago(91) },
        revoked89: { ...open, revoked_at: ago(89) },
        revoked91: { ...open, revoked_at: ago(91) },
      }),
    ).toEqual(["open", "replaced89", "expired89", "revoked89"]);
  });

  it("an export and a link to join thirty days after their end", async () => {
    expect(
      await left("access.export_request", "request_id", {
        open: { ready_until: FAR },
        ended29: { ready_until: ago(29), state: "closed" },
        ended31: { ready_until: ago(31), state: "closed" },
        unused31: { ready_until: ago(31), state: "open" },
      }),
    ).toEqual(["open", "ended29"]);
    expect(
      await left("family.join_link", "link_id", {
        open: { expires_at: FAR },
        expired29: { expires_at: ago(29) },
        expired31: { expires_at: ago(31) },
        used29: { expires_at: FAR, used_at: ago(29), used_by_account_id: a.account },
        used31: { expires_at: FAR, used_at: ago(31), used_by_account_id: a.account },
        ended31: { expires_at: FAR, ended_at: ago(31) },
      }),
    ).toEqual(["open", "expired29", "used29"]);
  });

  it("an upload thirty days after its end, and the address of one whose time is over", async () => {
    const day = (days: number) => ({ started_at: ago(days + 1), expires_at: ago(days) });
    const open = { state: "open", encrypted_address: Buffer.from("sample"), key_no: 1 };
    const { item_revision_id } = await make("source.item_revision", {});
    expect(
      await left("source.upload", "upload_id", {
        running: { started_at: ago(0.5), expires_at: ago(-0.5), ...open },
        over1: { ...day(1), ...open },
        unopened1: day(1),
        over31: { ...day(31), ...open },
        ended29: { ...day(29), state: "expired", ended_at: ago(29) },
        ended31: { ...day(31), state: "expired", ended_at: ago(31) },
        stored29: { ...day(28.5), state: "completed", ended_at: ago(29), item_revision_id },
        stored31: { ...day(30.5), state: "completed", ended_at: ago(31), item_revision_id },
      }),
    ).toEqual(["running", "over1", "unopened1", "ended29", "stored29"]);
    const { rows } = await db.admin.query(
      `select state, encrypted_address is null as emptied, key_no, (ended_at = expires_at) as at_its_time, count(*)::int as n
       from source.upload where state in ('opening', 'open') or ended_at = $1 group by 1, 2, 3, 4 order by 1`,
      [ago(1)],
    );
    expect(rows).toEqual([
      { state: "expired", emptied: true, key_no: null, at_its_time: true, n: 2 },
      { state: "open", emptied: false, key_no: 1, at_its_time: null, n: 1 },
    ]);
    expect(await has("source.item_revision", "item_revision_id", item_revision_id)).toBe(true);
  });

  it("a job and an outbox row thirty days after they were over, and never one that is open", async () => {
    const job = { kind: "sample", created_at: ago(300), due_at: ago(300) };
    const over = { ...job, state: "done", ended_at: ago(31) };
    const closure = async (state: string, end = {}) => ({
      ...{ ...over, kind: "closure" },
      object_id: (await closing(state, 40, end)).request_id,
    });
    const closedLine = { state: "resolved", closed_at: ago(40), closed_reason: "job_ran" };
    const withLine = async (line: Row) => {
      const { job_id } = await make("ops.job", over);
      await make("ops.exception", {
        kind: "job_failed",
        object_kind: "job",
        object_id: job_id,
        next_action: "review_job",
        ...line,
      });
      return has.bind(null, "ops.job", "job_id", job_id);
    };
    const open = await withLine({ state: "open" });
    const closed = await withLine(closedLine);
    expect(
      await left("ops.job", "job_id", {
        queued: job,
        done29: { ...over, ended_at: ago(29) },
        done31: over,
        failed31: { ...over, state: "failed" },
        blocked31: { ...over, state: "blocked" },
        cancelled: await closure("cancelled"),
        finished: await closure("done", { closed_at: ago(35) }),
      }),
    ).toEqual(["queued", "done29", "finished"]);
    expect([await open(), await closed()]).toEqual([true, false]);
    const row = { kind: "invalidate", object_kind: "edge", created_at: ago(300) };
    expect(
      await left("ops.outbox", "outbox_id", {
        pending: row,
        done29: { ...row, state: "done", ended_at: ago(29) },
        done31: { ...row, state: "done", ended_at: ago(31) },
        failed31: { ...row, state: "failed", ended_at: ago(31) },
      }),
    ).toEqual(["pending", "done29"]);
  });

  it("the answer about the request of an AI client one day later", async () => {
    expect(
      await left("access.client_request", "request_digest", {
        hours23: { answered_at: ago(23 / 24) },
        hours25: { answered_at: ago(25 / 24) },
      }),
    ).toEqual(["hours23"]);
  });

  it("no receipt and no audit row, however old", async () => {
    await make("ops.receipt", { committed_at: ago(3000) });
    await make("ops.audit_event", { occurred_at: ago(3000) });
    const before = [await count("ops.receipt"), await count("ops.audit_event")];
    await daily();
    expect([await count("ops.receipt"), await count("ops.audit_event")]).toEqual(before);
  });

  it("the rows of every workspace, and nothing more when it runs again", async () => {
    const theirs = new Rows(db.admin, { tenant_id: b.tenant, actor: b.account });
    const ended = { kind: "invalidate", state: "done", ended_at: ago(31) };
    await make("ops.outbox", ended);
    await theirs.make("ops.outbox", ended);
    expect((await daily()).removed).toEqual({ "ops.outbox": 2 });
    expect(await daily()).toMatchObject({ removed: {}, more: false, answers: 0, uploads: 0 });
  });

  it("a thousand rows of a table in a run, and the rest in the next one", async () => {
    await db.admin.query(
      `insert into ops.outbox (tenant_id, kind, object_kind, object_id, state, ended_at)
       select $1, 'invalidate', 'edge', gen_random_uuid(), 'done', $2 from generate_series(1, 1001)`,
      [a.tenant, ago(31)],
    );
    expect(await daily()).toMatchObject({ removed: { "ops.outbox": 1000 }, more: true });
    expect(await daily()).toMatchObject({ removed: { "ops.outbox": 1 }, more: false });
  });
});

describe("the daily run", () => {
  it("is open to its own credential and route only", async () => {
    await make("ops.outbox", { kind: "invalidate", state: "done", ended_at: ago(31) });
    const before = await count("ops.outbox");
    const code = (principal: [string, Buffer, string], text: string) =>
      asPrincipal(db.app, principal, async (context) => {
        if (!context) return "no context";
        return db.app.query(text).then(
          () => "no error",
          (error: pg.DatabaseError) => error.code,
        );
      });
    const run = "select api.expire_rows('{}')";
    const core = "select ops.expire_rows()";
    const claim: [string, Buffer, string] = ["job_service", db.seed.jobService, "service:claim_jobs"];
    const person: [string, Buffer, string] = ["user", a.session, "rest:session"];
    expect([
      await code(claim, run),
      await code(claim, core),
      await code(person, run),
      await code(person, core),
    ]).toEqual([...["42501", "42501", "42501", "42501"]]);
    for (const part of ["access.expire_answers()", "source.expire_uploads()"])
      expect([part, await code(person, `select ${part}`)]).toEqual([part, "42501"]);
    expect(await code(["user", a.session, "service:expire"], core)).toBe("no context");
    expect(await count("ops.outbox")).toBe(before);
    await expect(db.app.query(core)).rejects.toMatchObject({ code: "42501" });
  });

  it("counts the closures that have waited two days for their end, and the release check names them", async () => {
    const names = () =>
      withClient(connection("aidar_migrator", db.database), async (migrator) => {
        await migrator.query("select set_config('aidar_test.now', $1, false)", [NOW]);
        return waitingClosures(migrator);
      });
    const before = (await daily()).closures;
    expect(await names()).toHaveLength(before);
    await closing("requested", 1);
    await closing("cancelled", 5);
    expect((await daily()).closures).toBe(before);
    expect(await names()).toHaveLength(before);
    await db.admin.query("update access.closure_request set state = 'cancelled' where state = 'requested'");
    const { request_id: due } = await closing("requested", 3);
    const other = new Rows(db.admin, { tenant_id: b.tenant, actor: b.account });
    const { request_id: running } = await other.make("access.closure_request", {
      ...{
        state: "running",
        requested_by: b.account,
        requested_at: ago(60),
        cancel_until: ago(9),
        closed_at: ago(4.5),
      },
    });
    expect((await daily()).closures).toBe(before + 2);
    expect(await names()).toEqual([
      `the closure ${running} is running since 4 days`,
      `the closure ${due} is requested since 3 days`,
    ]);
  });
});

describe("the generations of a projection", () => {
  const S = () => db.seed.subjects["S-A3"] as string;
  const numbers = async (table: string) =>
    (
      await db.admin.query(
        `select generation::int as n, health_subject_id as person, count(*)::int as rows from ${table}
         where tenant_id = $1 group by 1, 2 order by 1, 2 nulls first`,
        [a.tenant],
      )
    ).rows.map((row) => `${row.n}${row.person ? " person" : ""}: ${row.rows}`);
  const part = (generation: number, state: string, person: string | null = null, more: Row = {}) => {
    const ended = state === "retired" || state === "refused" ? ago(0.01) : null;
    const result = state === "building" ? null : state === "refused" ? "changed" : "valid";
    const row = { kind: "event_index", generation, state, ended_at: ended, validation_result: result };
    return make("report.generation", { ...row, health_subject_id: person, started_at: ago(0.02), ...more });
  };
  const rows = (generation: number, n: number, person: string | null = null) =>
    db.admin.query(
      `insert into report.event_index (tenant_id, generation, event_id, event_version, domain, kind, sources, health_subject_id)
       select $1, $2, gen_random_uuid(), 1, 'personal', 'appointment', 1, $3 from generate_series(1, $4)`,
      [a.tenant, generation, person, n],
    );
  const empty = async () => {
    await db.admin.query("delete from report.event_index");
    await db.admin.query("delete from report.generation");
  };

  it("keep every row that is shown, also of a part that is older than the others (N253)", async () => {
    await empty();
    // The first build held both parts. A builder without the right to the person went on by two numbers.
    await part(1, "retired");
    await part(1, "live", S());
    await part(2, "retired");
    await part(3, "live");
    for (const [n, person] of [
      [1, null],
      [1, S()],
      [2, null],
      [3, null],
    ] as const)
      await rows(n, 23, person);
    const { removed } = await daily();
    expect(removed).toEqual({ "report.event_index": 46, "report.generation": 2 });
    expect(await numbers("report.event_index")).toEqual(["1 person: 23", "3: 23"]);
    expect(await numbers("report.generation")).toEqual(["1 person: 1", "3: 1"]);
  });

  it("lose a row that took a marker after the build, and no other", async () => {
    await empty();
    await part(1, "live");
    await rows(1, 3);
    await db.admin.query(
      "update report.event_index set health_subject_id = $1 where event_index_id = (select event_index_id from report.event_index limit 1)",
      [S()],
    );
    expect((await daily()).removed).toEqual({ "report.event_index": 1 });
    expect(await numbers("report.event_index")).toEqual(["1: 2"]);
  });

  it("keep a build that runs, and lose one that stopped six hours ago", async () => {
    await empty();
    await part(1, "building", null, { started_at: ago(5.9 / 24) });
    await part(2, "building", null, { started_at: ago(6.1 / 24) });
    await part(3, "refused");
    await part(4, "building", null, { started_at: ago(5.9 / 24) }); // it has no row yet
    await part(5, "live");
    for (const n of [1, 2, 3, 5]) await rows(n, 2);
    await daily();
    expect(await numbers("report.event_index")).toEqual(["1: 2", "5: 2"]);
    expect(await numbers("report.generation")).toEqual(["1: 1", "4: 1", "5: 1"]);
  });

  it("keep the rows of a part about two persons, whichever of them a row names first", async () => {
    await empty();
    const two = { health_subject_id: S(), health_also: [a.self] };
    await part(1, "live", S(), two);
    await rows(1, 2);
    await db.admin.query("update report.event_index set health_subject_id = $1, health_also = $2", [a.self, [S()]]);
    expect((await daily()).removed).toEqual({});
    await db.admin.query("update report.event_index set health_also = null");
    expect((await daily()).removed).toEqual({ "report.event_index": 2 });
  });

  it("keep the entries of the highest number without its rows, so that it is not given twice", async () => {
    await empty();
    await part(1, "live");
    await part(2, "refused");
    await part(2, "refused", S());
    await rows(1, 1);
    await rows(2, 1);
    await daily();
    expect(await numbers("report.event_index")).toEqual(["1: 1"]);
    expect(await numbers("report.generation")).toEqual(["1: 1", "2: 1", "2 person: 1"]);
  });

  it("leave in more than one run when they are many, the entry of the part last, within the limit of a statement", async () => {
    await empty();
    await part(1, "retired");
    await part(2, "live");
    await rows(1, 50_001);
    await rows(2, 20_000);
    await db.admin.query("analyze report.event_index");
    const before = performance.now();
    expect(await daily()).toMatchObject({ removed: { "report.event_index": 50_000 }, more: true });
    const took = performance.now() - before;
    expect(await numbers("report.generation")).toEqual(["1: 1", "2: 1"]);
    expect(await daily()).toMatchObject({ removed: { "report.event_index": 1, "report.generation": 1 }, more: false });
    expect(await numbers("report.event_index")).toEqual(["2: 20000"]);
    expect(took).toBeLessThan(8000);
  });
});
