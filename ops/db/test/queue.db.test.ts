// DD-04: what becomes of a job that fails again and again, and of one that is over (Data Design 06, 07; TA JOB-01, JOB-02).
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { beginClosing, newWorkspace } from "./closing.ts";
import type { Actor } from "./seed.ts";
import { seedSources } from "./slice-seed.ts";
import { callApi, useDatabase } from "./suite.ts";
import { type Any, errorOf, type Lease, sweeper, verifier } from "./sweeper.ts";

const db = useDatabase("queue");
const ROOT = "SRC-A-GD1/Insurance";
const START = Date.parse("2027-03-01T13:04:00Z");
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const at = (ms: number) => new Date(START + ms).toISOString();

let a: Actor;
const { claim, run, jobOf } = sweeper(db, () => a.tenant);
beforeAll(async () => {
  a = db.seed.actors["U-A1"] as Actor;
  await seedSources(db.admin, { "WS-A": a, "WS-B": db.seed.actors["U-B1"] as Actor }, at(0));
  await db.admin.query("update ops.job set due_at = 'infinity'");
});

const jobBy = async (id: string) => (await db.admin.query("select * from ops.job where job_id = $1", [id])).rows[0];
const linesOf = async (id: string) =>
  (
    await db.admin.query(
      "select * from ops.exception where object_kind = 'job' and object_id = $1 order by first_seen, exception_id",
      [id],
    )
  ).rows;
/** A job that runs once. Nothing in this release makes one, and a later step may. */
async function once(due = at(0)): Promise<string> {
  const { rows } = await db.admin.query(
    `insert into ops.job (tenant_id, kind, scope, due_at, grant_epoch, account_id)
     select tenant_id, 'test', '{"purposes": ["ops.read"]}', $2, grant_epoch, $3 from access.tenant where tenant_id = $1 returning job_id`,
    [a.tenant, due, a.account],
  );
  return rows[0].job_id;
}
/** The queued job of a closure that has begun. */
async function closure(): Promise<string> {
  const { job } = await beginClosing(db.admin, await newWorkspace(db.admin));
  await db.admin.query(
    "update ops.job set state = 'queued', attempt = 0, lease_verifier = null, lease_expires_at = null where job_id = $1",
    [job],
  );
  return job;
}
async function due(id: string, now: string) {
  await db.admin.query("update ops.job set due_at = case when job_id = $1 then $2::timestamptz else 'infinity' end", [
    ...[id, now],
  ]);
}
const given = async (id: string, now: string): Promise<Lease | undefined> =>
  (await claim(now)).find((lease) => lease.job_id === id);
const release = (lease: Lease, route: string, now: string, args: object) =>
  callApi<Any>(db.app, ["job", verifier(lease), route], "api.release_job", args, { now, mode: "write" });
/** The hours after the start in which the job was given to a handler that never answered. */
async function lost(id: string, hours: number): Promise<number[]> {
  const given_at: number[] = [];
  for (let hour = 0; hour <= hours; hour++) if (await given(id, at(hour * HOUR))) given_at.push(hour);
  return given_at;
}

describe("a job whose handler never comes back", () => {
  it("is tried five times in a row, then once a day, and a person gets one line", async () => {
    const { job_id, health_subject_id } = await jobOf(ROOT);
    await due(job_id, at(0));
    expect(await lost(job_id, 54)).toEqual([0, 1, 2, 3, 4, 29, 54]);
    expect(await linesOf(job_id)).toMatchObject([
      {
        ...{ tenant_id: a.tenant, kind: "job_failed", state: "open", reason: "drive_sweep", health_subject_id },
        ...{ owner_account_id: a.account, next_action: "review_job" },
      },
    ]);
  });

  it("closes the line by itself as soon as it ran", async () => {
    const { job_id } = await jobOf(ROOT);
    const now = at(4 * DAY);
    const lease = (await given(job_id, now)) as Lease;
    await run(lease, "begin_sweep", now);
    expect(await linesOf(job_id)).toMatchObject([{ state: "open" }]);
    await run(lease, "pause_sweep", now, { error: null });
    expect(await jobOf(ROOT)).toMatchObject({ state: "queued", attempt: 0, ended_at: null });
    expect(await linesOf(job_id)).toMatchObject([{ state: "resolved", closed_reason: "job_ran", closed_by: null }]);
  });

  it("is over after five times when it runs only once", async () => {
    const id = await once();
    await due(id, at(0));
    expect(await lost(id, 30)).toEqual([0, 1, 2, 3, 4]);
    expect(await jobBy(id)).toMatchObject({ state: "failed", error_class: "LEASE_LOST", lease_verifier: null });
    expect((await jobBy(id)).ended_at.toISOString()).toBe(at(5 * HOUR));
    expect(await linesOf(id)).toMatchObject([{ state: "open", reason: "test" }]);
  });

  it("is a closure: it waits a day after three times and never ends", async () => {
    const job = await closure();
    await due(job, at(0));
    expect(await lost(job, 78)).toEqual([0, 1, 2, 27, 52, 77]);
    expect(await jobBy(job)).toMatchObject({ state: "leased", attempt: 6 });
    // Nobody is left who could read a line. The release check names the closure.
    expect(await linesOf(job)).toEqual([]);
  });
});

describe("a job that reports a failure", () => {
  const waits = async (id: string, now: string) => ((await jobBy(id)).due_at.getTime() - Date.parse(now)) / 60_000;

  it("waits longer each time and a day from the fifth on, and then a person gets a line", async () => {
    const { job_id } = await jobOf(ROOT);
    const waited: number[] = [];
    for (let time = 0; time < 7; time++) {
      const now = at(10 * DAY + time * 2 * DAY);
      if (time < 5) expect(await linesOf(job_id)).toHaveLength(1);
      await due(job_id, now);
      const lease = (await given(job_id, now)) as Lease;
      await run(lease, "begin_sweep", now);
      await run(lease, "pause_sweep", now, { error: "unavailable" });
      waited.push(await waits(job_id, now));
    }
    expect(waited).toEqual([50, 100, 200, 400, 1430, 1430, 1430]);
    expect(await linesOf(job_id)).toMatchObject([{ state: "resolved" }, { state: "open", reason: "drive_sweep" }]);
  });

  it("gets a new line when a person closed the one before and it fails again", async () => {
    const { job_id } = await jobOf(ROOT);
    await db.admin.query(
      `update ops.exception set state = 'resolved', closed_at = now(), closed_reason = 'not_needed', closed_by = $2
       where object_id = $1 and state = 'open'`,
      [job_id, a.account],
    );
    const now = at(30 * DAY);
    await due(job_id, now);
    await run((await given(job_id, now)) as Lease, "pause_sweep", now, { error: "unavailable" });
    expect((await linesOf(job_id)).filter((line) => line.state === "open")).toHaveLength(1);
  });

  it("goes back into the queue by its own handler only, and a closure waits a day after the third failure", async () => {
    const job = await closure();
    const waited: number[] = [];
    for (let time = 0; time < 4; time++) {
      const now = at(40 * DAY + time * 2 * DAY);
      await due(job, now);
      const lease = (await given(job, now)) as Lease;
      expect(await release(lease, "job:closure", now, { error: "not_stored:timeout" })).toEqual({
        outcome: "released",
      });
      expect(await errorOf(release(lease, "job:closure", now, { error: null }))).toBe("no context");
      waited.push(await waits(job, now));
    }
    expect(waited).toEqual([50, 100, 1430, 1430]);
    expect(await jobBy(job)).toMatchObject({ state: "queued", error_class: "not_stored:timeout", attempt: 4 });
  });

  it("starts to count again after a part that was done, and comes back when it says", async () => {
    const job = await closure();
    const now = at(60 * DAY);
    await due(job, now);
    const lease = (await given(job, now)) as Lease;
    const later = at(61 * DAY);
    await release(lease, "job:closure", now, { error: null, due: later });
    expect(await jobBy(job)).toMatchObject({ state: "queued", attempt: 0, error_class: null, due_at: new Date(later) });
  });

  it("is not handed back on the route of a sweep, which has its own way", async () => {
    const { job_id } = await jobOf(ROOT);
    const now = at(70 * DAY);
    await due(job_id, now);
    const lease = (await given(job_id, now)) as Lease;
    expect(await errorOf(release(lease, "job:drive_sweep", now, { error: null }))).toBe("42501");
  });
});

describe("the end of a job and of an outbox row", () => {
  it("is the moment in which its state became final, and no earlier one counts", async () => {
    const id = await once();
    expect((await jobBy(id)).ended_at).toBeNull();
    for (const state of ["done", "failed", "blocked"]) {
      await db.admin.query("update ops.job set state = $2 where job_id = $1", [id, state]);
      const { ended_at } = await jobBy(id);
      expect(ended_at).not.toBeNull();
      await db.admin.query("update ops.job set error_class = 'SAMPLE' where job_id = $1", [id]);
      expect((await jobBy(id)).ended_at).toEqual(ended_at);
      await db.admin.query("update ops.job set state = 'queued' where job_id = $1", [id]);
      expect((await jobBy(id)).ended_at).toBeNull();
    }
    const { rows } = await db.admin.query(
      `insert into ops.outbox (tenant_id, kind, object_kind, object_id, row_xid) values ($1, 'invalidate', 'edge', $2, pg_current_xact_id())
       returning outbox_id, ended_at`,
      [a.tenant, randomUUID()],
    );
    expect(rows[0].ended_at).toBeNull();
    const ended = async (state: string) =>
      (
        await db.admin.query("update ops.outbox set state = $2 where outbox_id = $1 returning ended_at", [
          rows[0].outbox_id,
          state,
        ])
      ).rows[0].ended_at;
    expect(await ended("done")).not.toBeNull();
    expect(await ended("pending")).toBeNull();
    expect(await ended("failed")).not.toBeNull();
  });

  it("cannot be written by the runtime role", async () => {
    const { rows } = await db.admin.query(
      `select has_column_privilege('aidar_app', 'ops.job', 'ended_at', 'UPDATE') as job,
              has_column_privilege('aidar_app', 'ops.outbox', 'ended_at', 'UPDATE') as outbox`,
    );
    expect(rows[0]).toEqual({ job: false, outbox: false });
  });
});
