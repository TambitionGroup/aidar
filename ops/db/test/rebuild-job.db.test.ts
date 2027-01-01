// DD-04: the job that builds the projections of a workspace again (Data Design 07, Generations of a projection, rules 4 to
// 6, and 16; N255).
import type pg from "pg";
import { beforeAll, describe, expect, it } from "vitest";
import { newWorkspace } from "./closing.ts";
import { type Row, Rows } from "./rows.ts";
import { type Actor, grantHealth } from "./seed.ts";
import { seedSources } from "./slice-seed.ts";
import { asPrincipal, callApi, errorOf, keepSessions, useDatabase } from "./suite.ts";
import { type Any, type Lease, sweeper, verifier } from "./sweeper.ts";

const db = useDatabase("rebuild");
const START = Date.parse("2027-03-01T13:04:00Z");
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const at = (ms: number) => new Date(START + ms).toISOString();

let a: Actor;
let mine: Rows;
const { claim } = sweeper(db, () => a.tenant);
const person = (id: string) => db.seed.subjects[id] as string;
beforeAll(async () => {
  a = db.seed.actors["U-A1"] as Actor;
  mine = new Rows(db.admin, { tenant_id: a.tenant, actor: a.account });
  await keepSessions(db.admin);
});

const jobsOf = async (tenant: string) =>
  (await db.admin.query("select * from ops.job where tenant_id = $1 and kind = 'rebuild'", [tenant])).rows;
const dueAt = async () => (await jobsOf(a.tenant))[0].due_at.toISOString();
/** The job of a workspace as it is when the workspace is new, and no other one due. */
async function fresh(due = at(0)): Promise<string> {
  await db.admin.query("delete from ops.exception where object_kind = 'job'");
  await db.admin.query("delete from ops.job");
  await db.admin.query("delete from report.event_index");
  await db.admin.query("delete from report.generation");
  await db.admin.query("delete from report.projection_history");
  const { rows } = await db.admin.query(
    `insert into ops.job (tenant_id, kind, object_id, recurring, account_id, scope, due_at, grant_epoch)
     select tenant_id, 'rebuild', tenant_id, true, owner_account_id, ops.rebuild_scope(), $2, grant_epoch
     from access.tenant where tenant_id = $1 returning job_id`,
    [a.tenant, due],
  );
  return rows[0].job_id;
}
const mineAt = async (now: string): Promise<Lease | undefined> => (await claim(now)).find((l) => l.kind === "rebuild");
const call = (lease: Lease, now: string, args: object = {}) =>
  callApi<Any>(db.app, ["job", verifier(lease), "job:rebuild"], "api.rebuild", args, { now, mode: "write" });
/** One run of the job at an instant: what it did, or null when the queue did not give it out. */
async function run(now: string, args: object = {}): Promise<Any | null> {
  const lease = await mineAt(now);
  return lease ? call(lease, now, args) : null;
}
const parts = async () =>
  (
    await db.admin.query(
      `select generation::int as n, state, health_subject_id as person from report.generation where tenant_id = $1
       order by 1, 3 nulls first`,
      [a.tenant],
    )
  ).rows;
const shown = async () => [...new Set((await parts()).filter((p) => p.state === "live").map((p) => p.n))];
async function event(more: Row = {}): Promise<string> {
  const { event_id } = await mine.make("life.event", {
    ...{ domain: "personal", kind: "appointment", state: "confirmed" },
    ...more,
  });
  await mine.make("life.event_version", { event_id, version_no: 1, title: "Sample", state: "confirmed" });
  const { evidence_id } = await mine.make("source.evidence", { availability: "available", ...more });
  await mine.make("life.event_evidence", { event_id, evidence_id });
  return event_id as string;
}
/** A change of the workspace that raises its change number, as every write does. */
const write = (now: string) =>
  asPrincipal(
    db.app,
    ["user", a.session, "rest:session"],
    async () => {
      await db.app.query("select set_config('aidar_test.now', $1, true)", [now]);
      await db.app.query("select ops.audit('sample', 'event', null, 'committed', null, null)");
    },
    "commit",
  );
const expire = (now: string) =>
  callApi(db.app, ["job_service", db.seed.jobService, "service:expire"], "api.expire_rows", {}, { now, mode: "write" });
const raiseEpoch = () =>
  db.admin.query("update access.tenant set grant_epoch = grant_epoch + 1 where tenant_id = $1", [a.tenant]);

describe("the job of a workspace", () => {
  it("comes with the workspace, acts for its owner and is due at once", async () => {
    const actor = await newWorkspace(db.admin, { job: true });
    const jobs = await jobsOf(actor.tenant);
    expect(jobs).toMatchObject([{ account_id: actor.account, recurring: true, state: "queued", attempt: 0 }]);
    expect(Date.parse(jobs[0].due_at)).toBeLessThanOrEqual(Date.now());
  });

  it("cannot be made by a person, who would give it rights that the person lacks", async () => {
    const code = await asPrincipal(db.app, ["user", a.session, "rest:session"], () =>
      errorOf(
        db.app,
        `insert into ops.job (tenant_id, kind, account_id, scope, due_at, grant_epoch)
         values (access.ctx_tenant(), 'rebuild', access.ctx_account(), ops.rebuild_scope(), now(), access.ctx_epoch())`,
      ),
    );
    expect(code).toBe("22023"); // the word is no list of persons
  });

  it("is the only one that the role of the queue can make without a context", async () => {
    const actor = await newWorkspace(db.admin);
    const added = async (kind: string, scope: string, object = actor.tenant) => {
      await db.admin.query("begin");
      await db.admin.query("set local role aidar_ctx");
      const code = await errorOf(
        db.admin,
        `insert into ops.job (tenant_id, kind, object_id, recurring, account_id, scope, due_at, grant_epoch)
         values ($1, $2, $3, true, $4, ${scope}, now(), 1)`,
        [actor.tenant, kind, object, actor.account],
      );
      await db.admin.query("rollback");
      return code;
    };
    expect(await added("rebuild", "ops.rebuild_scope()")).toBe("no error");
    expect(await added("drive_sweep", "ops.rebuild_scope()")).toBe("42501");
    expect(await added("rebuild", `'{"purposes": ["health.read"], "subjects": "present"}'`)).toBe("42501");
    expect(await added("rebuild", "ops.rebuild_scope()", a.tenant)).toBe("42501");
  });

  it("has the rights that its owner has when it runs", async () => {
    await fresh();
    await event();
    await event({ health_subject_id: person("S-A3") });
    await event({ health_subject_id: person("S-A4") });
    expect(await run(at(0))).toEqual({ outcome: "done", built: ["event_index"] });
    const people = async () => (await parts()).filter((p) => p.state === "live").map((p) => p.person);
    const before = [null, a.self, person("S-A3")];
    expect(new Set(await people())).toEqual(new Set(before));
    const grants = [
      await grantHealth(db.admin, a, a, person("S-A4"), "health.read"),
      await grantHealth(db.admin, a, a, person("S-A4"), "health.write"),
    ];
    expect(await run(at(HOUR))).toMatchObject({ outcome: "done", built: ["event_index"] });
    expect(new Set(await people())).toEqual(new Set([...before, person("S-A4")]));
    const { rows } = await db.admin.query(
      "select health_subject_id as person from report.event_index i where generation = (select max(generation) from report.event_index)",
    );
    expect(new Set(rows.map((row) => row.person))).toEqual(new Set([null, person("S-A3"), person("S-A4")]));
    await db.admin.query("update access.grant set state = 'revoked' where grant_id = any ($1)", [grants]);
  });

  it("is refused to everybody else", async () => {
    await expect(
      callApi(db.app, ["user", a.session, "rest:session"], "api.rebuild", {}, { now: at(0), mode: "write" }),
    ).rejects.toMatchObject({ code: "42501" });
  });
});

describe("when a projection is built", () => {
  it("at once when none is shown, and then twelve hours later when something was written", async () => {
    await fresh();
    expect(await run(at(0))).toEqual({ outcome: "done", built: ["event_index"] });
    expect(await dueAt()).toBe(at(12 * HOUR));
    expect(await run(at(11 * HOUR))).toBeNull();
    await write(at(11 * HOUR));
    expect(await run(at(12 * HOUR))).toMatchObject({ built: ["event_index"] });
    expect(await shown()).toEqual([2]);
  });

  it("not while nothing was written, and then as soon as the queue asks again", async () => {
    await fresh();
    await run(at(0));
    expect(await run(at(12 * HOUR))).toEqual({ outcome: "done", built: [] });
    expect(await dueAt()).toBe(at(12 * HOUR + 50 * MINUTE));
    expect(await shown()).toEqual([1]);
    await write(at(12 * HOUR + 30 * MINUTE));
    expect(await run(at(13 * HOUR))).toMatchObject({ built: ["event_index"] });
  });

  it("not before the twelve hours are over, although the queue asks", async () => {
    const id = await fresh();
    await run(at(0));
    await write(at(HOUR));
    await db.admin.query("update ops.job set due_at = $2 where job_id = $1", [id, at(0)]);
    expect(await run(at(12 * HOUR - MINUTE))).toMatchObject({ built: [] });
    expect(await dueAt()).toBe(at(12 * HOUR + 49 * MINUTE));
    expect(await shown()).toEqual([1]);
  });

  it("at the next run when the rights have changed, whatever the time", async () => {
    await fresh();
    await run(at(0));
    await raiseEpoch();
    expect(await run(at(HOUR))).toMatchObject({ built: ["event_index"] });
    expect(await dueAt()).toBe(at(13 * HOUR));
    expect(await shown()).toEqual([2]);
    expect(await run(at(2 * HOUR))).toBeNull();
  });
});

describe("what a build leaves", () => {
  it("is the end of every note that something has changed, and of nothing else", async () => {
    await fresh();
    await db.admin.query("delete from ops.outbox");
    const note = async (more: Row = {}) => (await mine.make("ops.outbox", { kind: "invalidate", ...more })).outbox_id;
    const ids = {
      plain: await note(),
      health: await note({ health_subject_id: person("S-A3") }),
      other: await note({ kind: "sample" }),
      foreign: await note({ health_subject_id: person("S-A4") }),
    };
    await run(at(0));
    const { rows } = await db.admin.query("select outbox_id, state from ops.outbox");
    const state = Object.fromEntries(rows.map((row) => [row.outbox_id, row.state]));
    expect(Object.fromEntries(Object.entries(ids).map(([name, id]) => [name, state[id as string]]))).toEqual({
      ...{ plain: "done", health: "done", other: "pending", foreign: "pending" },
    });
    const later = (await note()) as string;
    await run(at(12 * HOUR));
    expect((await db.admin.query("select state from ops.outbox where outbox_id = $1", [later])).rows).toEqual([
      { state: "pending" }, // nothing was built, so nothing holds it
    ]);
  });

  it("is what was shown before, when the new one does not hold, and a person hears of it after five tries", async () => {
    const id = await fresh();
    await run(at(0));
    await write(at(HOUR));
    const { rows } = await db.admin.query("select pg_get_functiondef('report.fill_event_index'::regproc) as text");
    await event();
    await db.admin.query(
      "create or replace function report.fill_event_index(p_generation bigint) returns void language sql as 'select null::void'",
    );
    const results: unknown[] = [];
    for (let hour = 12; hour < 40; hour++) results.push((await run(at(hour * HOUR)))?.outcome);
    await db.admin.query(rows[0].text);
    expect(results.filter(Boolean)).toEqual(["refused", "refused", "refused", "refused", "refused"]);
    expect(await shown()).toEqual([1]);
    const line = async () =>
      (await db.admin.query("select state, reason from ops.exception where object_id = $1", [id])).rows;
    expect(await line()).toEqual([{ state: "open", reason: "rebuild" }]);
    const { error_class } = (await jobsOf(a.tenant))[0];
    expect(error_class).toBe("PROJECTION_REFUSED");
    await expire(at(69 * HOUR));
    expect(await run(at(70 * HOUR))).toMatchObject({ outcome: "done", built: ["event_index"] });
    expect(await line()).toEqual([{ state: "resolved", reason: "rebuild" }]);
  });
});

describe("the limits of a generation", () => {
  const S = () => person("S-A3");
  const number = (generation: number, state: string, startedAt: string, who: string | null = null) =>
    mine.make("report.generation", {
      ...{ kind: "event_index", generation, state, started_at: startedAt, health_subject_id: who },
      ended_at: ["retired", "refused"].includes(state) ? startedAt : null,
      validation_result: state === "building" ? null : state === "refused" ? "changed" : "valid",
    });
  const open = (now: string, text = "select report.open_generation('event_index')") =>
    asPrincipal(db.app, ["user", a.session, "rest:session"], async () => {
      await db.app.query("select set_config('aidar_test.now', $1, true)", [now]);
      return errorOf(db.app, text);
    });

  it("are five numbers beside the one that is shown, counted by their part about nobody", async () => {
    await fresh();
    await number(1, "live", at(0));
    for (const n of [2, 3, 4, 5]) await number(n, n % 2 ? "refused" : "building", at(0));
    await number(6, "retired", at(0), S()); // its part about nobody left already
    expect(await open(at(0))).toBe("no error");
    await number(7, "retired", at(0));
    expect(await open(at(0))).toBe("54000");
  });

  it("give way when the daily run removes what nobody reads any more", async () => {
    await fresh();
    for (const n of [1, 2, 3, 4, 5]) await number(n, "retired", at(-HOUR));
    const lease = (await mineAt(at(0))) as Lease;
    expect(await call(lease, at(0))).toEqual({ outcome: "limit", kind: "event_index" });
    await expire(at(0));
    expect(await call(lease, at(0), { last: true })).toMatchObject({ outcome: "done", built: ["event_index"] });
    expect(await shown()).toEqual([6]);
  });

  it("leave a line at once when they stay, and it goes when a build succeeds", async () => {
    const id = await fresh();
    for (const n of [1, 2, 3, 4, 5]) await number(n, "building", at(-5 * HOUR));
    const lease = (await mineAt(at(0))) as Lease;
    expect(await call(lease, at(0))).toMatchObject({ outcome: "limit" });
    await expire(at(0));
    expect(await call(lease, at(0), { last: true })).toEqual({ outcome: "limit", kind: "event_index" });
    const line = async () =>
      (await db.admin.query("select kind, state, reason from ops.exception where object_id = $1", [id])).rows;
    expect(await line()).toEqual([{ kind: "job_failed", state: "open", reason: "rebuild" }]);
    expect((await jobsOf(a.tenant))[0]).toMatchObject({ state: "queued", error_class: "GENERATION_LIMIT", attempt: 1 });
    await expire(at(2 * HOUR));
    expect(await run(at(2 * HOUR))).toMatchObject({ built: ["event_index"] });
    expect(await line()).toMatchObject([{ state: "resolved" }]);
  });

  it("are one hour from the start to the switch", async () => {
    await fresh();
    const build = (started: number, switched: number) =>
      asPrincipal(db.app, ["user", a.session, "rest:session"], async () => {
        const go = async (now: string, text: string) => {
          await db.app.query("select set_config('aidar_test.now', $1, true)", [now]);
          return (await db.app.query(`select ${text} as x`)).rows[0].x;
        };
        const n = await go(at(started), "report.open_generation('event_index')");
        await go(at(started), `report.fill_generation('event_index', ${n})`);
        return go(at(switched), `report.switch_generation('event_index', ${n})`);
      });
    expect(await build(0, 59 * MINUTE)).toMatchObject({ outcome: "switched" });
    expect(await build(0, 61 * MINUTE)).toMatchObject({ outcome: "refused", reason: "changed" });
  });
});

describe("the queue", () => {
  it("gives out two of these jobs in a run, the longest due first, and every other job beside them", async () => {
    await seedSources(db.admin, { "WS-A": a, "WS-B": db.seed.actors["U-B1"] as Actor }, at(0));
    await fresh(at(-HOUR));
    const late: string[] = [];
    for (let i = 0; i < 4; i++) {
      const { tenant } = await newWorkspace(db.admin, { job: true });
      const { rows } = await db.admin.query(
        "update ops.job set due_at = $2 where tenant_id = $1 and kind = 'rebuild' returning job_id",
        [tenant, at(-(i + 2) * HOUR)],
      );
      late.push(rows[0].job_id);
    }
    await seedJobs(db.admin, a, 7);
    const leases = await claim(at(0));
    expect(leases.filter((l) => l.kind === "rebuild").map((l) => l.job_id)).toEqual([late[3], late[2]]);
    expect(leases.filter((l) => l.kind === "test")).toHaveLength(7);
  });
});

const seedJobs = (admin: pg.Client, actor: Actor, n: number) =>
  admin.query(
    `insert into ops.job (tenant_id, kind, scope, due_at, grant_epoch, account_id)
     select tenant_id, 'test', '{"purposes": ["ops.read"]}', $2, grant_epoch, $3 from access.tenant, generate_series(1, $4)
     where tenant_id = $1`,
    [actor.tenant, at(0), actor.account, n],
  );
