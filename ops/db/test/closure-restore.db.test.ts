// DD-04, Data Design 06 (What a closure does, points 2 and 7): what a restore does with the closures of the copy and of the
// database that is replaced. Simulation on synthetic data. The restore kit itself is step DD-06.
import { randomBytes, randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { connection, withClient } from "../src/connect.ts";
import { dropDatabase } from "../src/test-stack.ts";
import { beginClosing, countRows, fillWorkspace, newWorkspace } from "./closing.ts";
import { readCopy, restore, restrict, resumeClosures, revokeCredentials } from "./drill.ts";
import type { Actor } from "./seed.ts";
import { verifierOf } from "./seed.ts";
import { callApi, useDatabase } from "./suite.ts";
import { type Any, type Lease, verifier } from "./sweeper.ts";

const db = useDatabase("closure_copy");
const MINUTE = 60_000;
const start = Date.now();
const at = (minutes: number) => new Date(start + minutes * MINUTE).toISOString();
const [NIGHT, FAULT] = [at(1), at(600)];
const service = randomBytes(32);

/** People by what happened to them: [before the copy, after it]. */
const people = {} as Record<"cancelled" | "closed" | "asked_twice" | "running" | "without_job" | "stays", Actor>;
const requests = {} as Record<keyof typeof people, string>;
let restored: string;
let counts: Record<string, Record<string, number>>;
let steps: string[];

const inRestored = <T>(work: (client: pg.Client) => Promise<T>) => withClient(connection("postgres", restored), work);
const ask = (actor: Actor, state: string, until = "14 days", request = randomUUID()) =>
  db.admin
    .query(
      `with r as (insert into access.closure_request (tenant_id, request_id, requested_by, requested_at, cancel_until, state)
         values ($1, $2, $3, now() - interval '20 days', now() + $4::interval, $5) returning *)
       insert into ops.job (tenant_id, kind, object_id, account_id, scope, due_at, grant_epoch)
       select tenant_id, 'closure', request_id, requested_by, '{}', cancel_until, 1 from r`,
      [actor.tenant, request, actor.account, until, state],
    )
    .then(() => request);
const end = (actor: Actor, request: string, state: string) =>
  db.admin.query(
    `with j as (update ops.job set state = 'done', lease_verifier = null, lease_expires_at = null where tenant_id = $1 and kind = 'closure')
     update access.closure_request set state = $3, closed_at = case when $3 = 'done' then now() end where tenant_id = $1 and request_id = $2`,
    [actor.tenant, request, state],
  );
/** The state that a finished closure leaves. Only the state counts here, not the rows that went. */
const finish = async (actor: Actor, request: string) => {
  await end(actor, request, "done");
  await db.admin.query("update access.tenant set state = 'closed' where tenant_id = $1", [actor.tenant]);
  await db.admin.query("update access.account set state = 'closed', closed_at = now() where account_id = $1", [
    actor.account,
  ]);
};
async function countAll(client: pg.Client) {
  const all: Record<string, Record<string, number>> = {};
  for (const [name, { tenant }] of Object.entries(people)) all[name] = await countRows(client, tenant);
  return all;
}

/** The hourly handler on the restored database, as often as somebody has a closure to run. */
async function runHours(hours: number): Promise<string[]> {
  return withClient(connection("aidar_app", restored), async (app) => {
    const done: string[] = [];
    for (let hour = 1; hour <= hours; hour++) {
      const now = at(600 + hour * 60);
      // Nobody is on the access list, so only closures are taken.
      await app.query("begin");
      await app.query("select set_config('aidar_test.now', $1, true)", [now]);
      await app.query("select access.begin_request('job_service', $1, 'service:claim_jobs', '{}')", [
        verifierOf(service),
      ]);
      const { rows } = await app.query("select api.claim_jobs($1, '{}') as x", [{ limit: 50, lease_seconds: 300 }]);
      await app.query("commit");
      for (const lease of rows[0].x.jobs as Lease[]) {
        for (let part: Any = { left: true }; part.left; ) {
          part = await callApi<Any>(
            app,
            ["job", verifier(lease), "job:closure"],
            "api.run_closure",
            {},
            { now, mode: "write" },
          );
          done.push(part.state);
        }
      }
    }
    return done;
  });
}

beforeAll(async () => {
  for (const name of ["cancelled", "closed", "asked_twice", "running", "without_job", "stays"] as const) {
    people[name] = await newWorkspace(db.admin, { job: true });
    await fillWorkspace(db.admin, people[name]);
    await db.admin.query("delete from access.closure_request where tenant_id = $1", [people[name].tenant]);
    await db.admin.query("delete from ops.job where tenant_id = $1 and kind <> 'rebuild'", [people[name].tenant]);
  }
  requests.cancelled = await ask(people.cancelled, "requested", "1 hour");
  requests.asked_twice = await ask(people.asked_twice, "requested", "1 hour");
  requests.without_job = await ask(people.without_job, "requested", "1 hour");
  requests.running = (await beginClosing(db.admin, people.running)).request;
  await db.admin.query("update access.tenant set state = 'closed' where tenant_id = $1", [people.running.tenant]);

  const copy = await readCopy(db.database, db.seed.exportVerifier, NIGHT);
  copy.set(
    "ops.job",
    (copy.get("ops.job") ?? []).filter((row) => row.object_id !== requests.without_job),
  );

  await end(people.cancelled, requests.cancelled, "cancelled");
  await end(people.asked_twice, requests.asked_twice, "cancelled");
  for (const name of ["asked_twice", "closed"] as const) {
    requests[name] = await ask(people[name], "requested", "-1 hour");
    await finish(people[name], requests[name]);
  }
  const capture = await readCopy(db.database, db.seed.exportVerifier, FAULT);
  restored = await restore(copy, "closures_restored");
  await restrict(restored, capture);
  await revokeCredentials(restored, FAULT);
  await resumeClosures(restored, capture, FAULT);
  await inRestored((client) =>
    client.query(
      "insert into access.service_credential (kind, verifier, session_role) values ('job_service', $1, 'aidar_app')",
      [verifierOf(service)],
    ),
  );
  counts = await inRestored(countAll);
  steps = await runHours(3);
});
afterAll(async () => {
  if (restored) await dropDatabase(restored);
});
const stateOf = (name: keyof typeof people) =>
  inRestored(async (client) => {
    const { rows } = await client.query(
      `select r.state, r.cancel_until, t.state as workspace from access.closure_request r join access.tenant t using (tenant_id)
       where r.request_id = $1`,
      [requests[name]],
    );
    return rows[0];
  });
const rowsOf = (name: keyof typeof people) =>
  inRestored(async (client) => {
    const left = Object.entries(await countRows(client, people[name].tenant)).filter(([, n]) => n > 0);
    return left.map(([table]) => table);
  });
const STAYS = ["access.closure_request", "access.tenant", "ops.revocation_journal"];

describe("a closure and a restore", () => {
  it("erases a workspace again that was closed after the copy, by the same order", async () => {
    expect(Object.keys(counts.closed ?? {}).length).toBeGreaterThan(50);
    expect(counts.closed?.["life.event"]).toBeGreaterThan(0);
    for (const name of ["closed", "asked_twice"] as const) {
      expect([name, await stateOf(name)]).toMatchObject([name, { state: "done", workspace: "closed" }]);
      expect([name, await rowsOf(name)]).toEqual([name, STAYS]);
    }
    expect(steps.filter((state) => state === "done")).toHaveLength(3);
  });

  it("goes on with a closure that ran when the copy was taken, although no lease is in a copy", async () => {
    expect(await stateOf("running")).toMatchObject({ state: "done", workspace: "closed" });
    expect(await rowsOf("running")).toEqual(STAYS);
  });

  it("lets every other open request wait its whole time again, and makes its job when it has none", async () => {
    for (const name of ["cancelled", "without_job"] as const) {
      const until = new Date(Date.parse(FAULT) + 14 * 24 * 60 * MINUTE);
      expect([name, await stateOf(name)]).toEqual([
        name,
        { state: "requested", cancel_until: until, workspace: "active" },
      ]);
      const jobs = await inRestored((client) =>
        client.query("select state, object_id from ops.job where tenant_id = $1 and kind = 'closure'", [
          people[name].tenant,
        ]),
      );
      expect(jobs.rows).toEqual([{ state: "queued", object_id: requests[name] }]);
    }
  });

  it("changes no row of a workspace without a closure, and its projections can be built again", async () => {
    const after = await inRestored((client) => countRows(client, people.stays.tenant));
    expect(after).toEqual(counts.stays);
    const jobs = await inRestored((client) =>
      client.query("select kind, state from ops.job where tenant_id = $1", [people.stays.tenant]),
    );
    expect(jobs.rows).toEqual([{ kind: "rebuild", state: "queued" }]);
  });
});
