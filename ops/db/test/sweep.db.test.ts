// W-04: one fenced lease for each drive root, pages that are recorded with their continuation, and one receipt for each
// revision of a file (FX-RENEWAL, DOC-QUOTE). Also finding N4: what a job may do ends with the rights of its person.
import { createHash } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { type Actor, idOf } from "./seed.ts";
import { type Places, seedSources } from "./slice-seed.ts";
import { asPrincipal, callApi, useDatabase } from "./suite.ts";

const db = useDatabase("sweep");
const THROUGH = "2027-02-11T08:00:00-05:00";
const EVENING = "2027-02-11T18:04:00-05:00";
const MORNING = "2027-02-12T08:04:00-05:00";
let a: Actor;
let b: Actor;
const id = (name: string) => idOf(a.tenant, name);

// biome-ignore lint/suspicious/noExplicitAny: internal answers without a published schema.
type Any = any;
type Lease = { job_id: string; kind: string; lease_secret: string };
const claim = (now: string, limit = 50, client = db.app) =>
  callApi<Any>(
    client,
    ["job_service", db.seed.jobService, "service:claim_jobs"],
    "api.claim_jobs",
    { limit, lease_seconds: 120 },
    { now, mode: "write" },
  ).then((answer) => answer.jobs as Lease[]);
const verifier = (lease: Lease) => createHash("sha256").update(Buffer.from(lease.lease_secret, "hex")).digest();
const run = (lease: Lease, name: string, now: string, args: object = {}, client = db.app) =>
  callApi<Any>(client, ["job", verifier(lease), "job:drive_sweep"], `api.${name}`, args, { now, mode: "write" });
const jobOf = async (binding: string) => {
  const { rows } = await db.admin.query("select * from ops.job where object_id = $1", [id(binding)]);
  return rows[0];
};
/** Leaves one root due and moves every other job away, so that a test claims exactly its own. */
async function only(binding: string, now: string): Promise<Lease> {
  await db.admin.query(
    `update ops.job set state = 'queued', lease_verifier = null, lease_expires_at = null, attempt = 0,
       due_at = case when object_id = $1 then $2::timestamptz else 'infinity' end`,
    [id(binding), now],
  );
  const leases = await claim(now);
  expect(leases).toHaveLength(1);
  return leases[0] as Lease;
}
const file = (ref: string, revision: string, modified: string, name = `${ref}.pdf`) => ({
  ...{ ref, revision, name, modified_at: modified, size: 1024, digest: `digest-${revision}` },
});
const REV1 = file("DOC-QUOTE", "r1", "2027-02-11T17:05:00-05:00", "Renewal quote 2027.pdf");
const REV2 = file("DOC-QUOTE", "r2", "2027-02-12T06:40:00-05:00", "Renewal quote 2027.pdf");
const page = (cursor: string | null, items: object[], next: string | null = null) => ({ cursor, items, next });
const registered = async (ref: string) => {
  const { rows } = await db.admin.query(
    `select r.revision_no, r.revision_ref, i.current_revision_id = r.item_revision_id as current,
            (select count(*)::int from source.evidence e where e.item_revision_id = r.item_revision_id) as evidence,
            (select count(*)::int from ops.receipt x where x.operation = 'register_revision'
               and x.result ->> 'item_revision_id' = r.item_revision_id::text) as receipts
     from source.drive_item i join source.item_revision r using (tenant_id, drive_item_id)
     where i.native_item_ref = $1 order by r.revision_no`,
    [ref],
  );
  return rows;
};
const coverage = async (folder = "drive_knowledge", source = "SRC-A-GD1") => {
  const { rows } = await db.admin.query(
    "select verified_through, last_outcome from source.coverage where connection_id = $1 and folder_class = $2",
    [id(source), folder],
  );
  return rows[0];
};
const at = (text: string) => new Date(text).toISOString();
const errorOf = (work: Promise<unknown>) =>
  work.then(
    () => "no error",
    (error: Any) => error.code ?? error.message,
  );

beforeAll(async () => {
  a = db.seed.actors["U-A1"] as Actor;
  b = db.seed.actors["U-B1"] as Actor;
  const places: Places = { "WS-A": a, "WS-B": b };
  await seedSources(db.admin, places, THROUGH);
});

describe("the job of a drive root", () => {
  it("exists once from the activation of the root on, with the rights that a sweep needs and no more", async () => {
    const { rows } = await db.admin.query(
      `select count(*)::int as roots, count(j.job_id)::int as jobs, count(distinct j.scope)::int as scopes
       from source.drive_binding d left join ops.job j on j.object_id = d.drive_binding_id and j.tenant_id = d.tenant_id`,
    );
    expect(rows[0]).toEqual({ roots: 7, jobs: 7, scopes: 1 });
    expect(await jobOf("SRC-A-GD1/Insurance")).toMatchObject({
      ...{ kind: "drive_sweep", state: "queued", recurring: true, account_id: a.account },
      scope: { purposes: ["source.read", "source.write", "ops.read", "ops.write"] },
    });
  });
  it("is given to one of two handlers, and no household takes every place", async () => {
    const [first, second] = [await db.connect("aidar_app"), await db.connect("aidar_app")];
    const [one, two] = await Promise.all([claim(EVENING, 2, first), claim(EVENING, 2, second)]);
    const jobs = [...one, ...two].map((lease) => lease.job_id);
    expect(new Set(jobs).size).toBe(jobs.length);
    const { rows } = await db.admin.query("select distinct tenant_id from ops.job where state = 'leased'");
    expect(rows).toHaveLength(2);
  });
});

describe("a sweep", () => {
  const ROOT = "SRC-A-GD1/Insurance";

  it("registers each revision of a file once, with one evidence row and one receipt", async () => {
    const evening = await only(ROOT, EVENING);
    expect(await run(evening, "begin_sweep", EVENING)).toEqual({
      ...{ outcome: "scan", provider: "google_drive", drive_ref: "main", cursor: null },
      root_item_ref: "SRC-A-GD1.Insurance",
    });
    expect(await run(evening, "record_page", EVENING, page(null, [REV1]))).toEqual({
      ...{ outcome: "complete", registered: 1 },
    });
    const morning = await only(ROOT, MORNING);
    await run(morning, "begin_sweep", MORNING);
    expect(await run(morning, "record_page", MORNING, page(null, [REV2]))).toMatchObject({ registered: 1 });
    const again = await only(ROOT, "2027-02-13T08:04:00-05:00");
    await run(again, "begin_sweep", "2027-02-13T08:04:00-05:00");
    expect(await run(again, "record_page", "2027-02-13T08:04:00-05:00", page(null, [REV2]))).toMatchObject({
      registered: 0,
    });
    expect(await registered("DOC-QUOTE")).toEqual([
      { revision_no: 1, revision_ref: "r1", current: false, evidence: 1, receipts: 1 },
      { revision_no: 2, revision_ref: "r2", current: true, evidence: 1, receipts: 1 },
    ]);
    const { rows } = await db.admin.query(
      "select status, coverage from ops.run where kind = 'drive_sweep' order by started_at",
    );
    expect(rows.map((row) => [row.status, row.coverage.registered])).toEqual([
      ["complete", 1],
      ["complete", 1],
      ["complete", 0],
    ]);
  });

  it("is due again at the next slot, and moves the boundary when every root of the class is verified", async () => {
    expect((await jobOf(ROOT)).due_at.toISOString()).toBe(at("2027-02-14T08:00:00-05:00"));
    // Receipts belongs to the same folder class and was never read.
    expect((await coverage()).last_outcome).toBe("partial");
    const now = "2027-02-13T08:05:00-05:00";
    const other = await only("SRC-A-GD1/Receipts", now);
    await run(other, "begin_sweep", now);
    await run(other, "record_page", now, page(null, []));
    const { verified_through, last_outcome } = await coverage();
    expect([verified_through.toISOString(), last_outcome]).toEqual([at("2027-02-13T08:04:00-05:00"), "completed"]);
    expect((await jobOf("SRC-A-GD1/Receipts")).due_at.toISOString()).toBe(at("2027-02-14T08:00:00-05:00"));
  });

  it("goes on at the recorded page after an interruption, without a duplicate", async () => {
    const [start, later] = ["2027-02-14T08:04:00-05:00", "2027-02-14T09:04:00-05:00"];
    const files = [1, 2, 3, 4].map((n) => file(`F-${n}`, "r1", start));
    const first = await only(ROOT, start);
    await run(first, "begin_sweep", start);
    expect(await run(first, "record_page", start, page(null, files.slice(0, 2), "p2"))).toEqual({
      ...{ outcome: "continue", registered: 2, cursor: "p2" },
    });
    // The runner dies here. Its lease ends, and the next sweep of the hour takes over.
    const [second] = (await claim(later)) as [Lease];
    expect(await run(second, "begin_sweep", later)).toMatchObject({ outcome: "scan", cursor: "p2" });
    expect(await run(second, "record_page", later, page(null, files.slice(0, 2), "p2"))).toEqual({
      outcome: "stale_cursor",
    });
    // One file moved to the second page while the sweep stood still.
    expect(await run(second, "record_page", later, page("p2", files.slice(1)))).toMatchObject({
      ...{ outcome: "complete", registered: 2 },
    });
    for (const { ref } of files) expect(await registered(ref)).toMatchObject([{ receipts: 1, evidence: 1 }]);
    // The boundary is the start of the interrupted sweep, not its end.
    const { rows } = await db.admin.query(
      "select verified_at from source.scan_checkpoint where drive_binding_id = $1",
      [id(ROOT)],
    );
    expect(rows[0].verified_at.toISOString()).toBe(at(start));
  });

  it("cannot be written by a runner whose lease has ended", async () => {
    const [start, later] = ["2027-02-15T08:04:00-05:00", "2027-02-15T09:04:00-05:00"];
    const stale = await only(ROOT, start);
    await run(stale, "begin_sweep", start);
    expect(await errorOf(run(stale, "record_page", later, page(null, [file("LATE", "r1", start)])))).toBe("no context");
    const [current] = (await claim(later)) as [Lease];
    // Even inside its own time the older lease is worth nothing once another one was given.
    expect(await errorOf(run(stale, "record_page", start, page(null, [file("LATE", "r1", start)])))).toBe("no context");
    await run(current, "begin_sweep", later);
    await run(current, "record_page", later, page(null, []));
    expect(await errorOf(run(current, "record_page", later, page(null, [])))).toBe("no context");
    expect(await registered("LATE")).toEqual([]);
  });

  it("holds its lease until the page is stored, also when the lease ends meanwhile", async () => {
    const start = "2027-02-16T08:04:00-05:00";
    const lease = await only(ROOT, start);
    await run(lease, "begin_sweep", start);
    const client = await db.connect("aidar_app");
    await client.query("begin");
    await client.query("select set_config('aidar_test.now', $1, true)", [start]);
    await client.query("select access.begin_request('job', $1, 'job:drive_sweep')", [verifier(lease)]);
    const args = JSON.stringify(page(null, [file("SLOW", "r1", start)]));
    await client.query("select api.record_page($1::jsonb)", [args]);
    expect(await claim("2027-02-16T08:30:00-05:00")).toEqual([]);
    await client.query("commit");
    expect(await registered("SLOW")).toMatchObject([{ receipts: 1 }]);
  });

  it("refuses a runner that began its request in time and lost the lease before it wrote", async () => {
    const start = "2027-02-16T10:04:00-05:00";
    const lease = await only(ROOT, start);
    await run(lease, "begin_sweep", start);
    const client = await db.connect("aidar_app");
    await client.query("begin");
    await client.query("select set_config('aidar_test.now', $1, true)", [start]);
    await client.query("select access.begin_request('job', $1, 'job:drive_sweep')", [verifier(lease)]);
    expect(await claim("2027-02-16T11:04:00-05:00")).toHaveLength(1);
    const args = JSON.stringify(page(null, [file("STALE", "r1", start)]));
    await expect(client.query("select api.record_page($1::jsonb)", [args])).rejects.toMatchObject({
      ...{ code: "AD001", message: "lease lost" },
    });
    await client.query("rollback");
    expect(await registered("STALE")).toEqual([]);
  });

  it("shows a failed read as a gap, tries again later each time, and starts over when the position is lost", async () => {
    const start = "2027-02-17T08:04:00-05:00";
    const first = await only(ROOT, start);
    await run(first, "begin_sweep", start);
    await run(first, "record_page", start, page(null, [], "p2"));
    expect(await run(first, "pause_sweep", start, { error: "unavailable" })).toEqual({ outcome: "paused" });
    expect(await coverage()).toMatchObject({ last_outcome: "failed" });
    const waited = async () => ((await jobOf(ROOT)).due_at.getTime() - Date.parse(start)) / 60_000;
    expect([await waited(), (await jobOf(ROOT)).error_class]).toEqual([50, "unavailable"]);
    const next = "2027-02-17T09:04:00-05:00";
    const [second] = (await claim(next)) as [Lease];
    expect(await run(second, "begin_sweep", next)).toMatchObject({ cursor: "p2" });
    await run(second, "pause_sweep", next, { error: "cursor_expired" });
    expect(await waited()).toBe(60 + 100);
    const third = await only(ROOT, "2027-02-17T11:04:00-05:00");
    expect(await run(third, "begin_sweep", "2027-02-17T11:04:00-05:00")).toMatchObject({ cursor: null });
    await run(third, "record_page", "2027-02-17T11:04:00-05:00", page(null, []));
    expect(await coverage()).toMatchObject({ last_outcome: "completed" });
    expect(await jobOf(ROOT)).toMatchObject({ attempt: 0, error_class: null });
  });

  it("goes on in the next hour when a folder has more pages than one sweep reads", async () => {
    const start = "2027-02-18T08:04:00-05:00";
    const lease = await only(ROOT, start);
    await run(lease, "begin_sweep", start);
    await run(lease, "record_page", start, page(null, [], "p2"));
    await run(lease, "pause_sweep", start, { error: null });
    expect(await jobOf(ROOT)).toMatchObject({ state: "queued", attempt: 0, due_at: new Date(start) });
  });

  it("reads nothing of a root or a source that is no longer active", async () => {
    const start = "2027-02-19T08:04:00-05:00";
    const set = (table: string, key: string, name: string, state: string) =>
      db.admin.query(`update source.${table} set state = $2 where ${key} = $1`, [id(name), state]);
    for (const [table, key, name] of [
      ["connection", "connection_id", "SRC-A-GD1"],
      ["drive_binding", "drive_binding_id", ROOT],
    ] as const) {
      const before = await only(ROOT, start);
      await run(before, "begin_sweep", start);
      await set(table, key, name, "paused");
      expect(await run(before, "record_page", start, page("p2", [file("GONE", "r1", start)]))).toEqual({
        outcome: "not_active",
      });
      const after = await only(ROOT, start);
      expect(await run(after, "begin_sweep", start)).toEqual({ outcome: "not_active" });
      expect((await jobOf(ROOT)).due_at.toISOString()).toBe(at("2027-02-20T08:00:00-05:00"));
      await set(table, key, name, "active");
    }
    expect(await registered("GONE")).toEqual([]);
  });

  it("lets a withdrawal of the source wait for the page that is being stored", async () => {
    const start = "2027-02-19T10:04:00-05:00";
    const lease = await only(ROOT, start);
    await run(lease, "begin_sweep", start);
    const client = await db.connect("aidar_app");
    await client.query("begin");
    await client.query("select set_config('aidar_test.now', $1, true)", [start]);
    await client.query("select access.begin_request('job', $1, 'job:drive_sweep')", [verifier(lease)]);
    await client.query("select api.record_page($1::jsonb)", [JSON.stringify(page(null, []))]);
    const pause = "update source.drive_binding set state = 'paused' where drive_binding_id = $1";
    await db.admin.query("set lock_timeout = '100ms'");
    expect(await errorOf(db.admin.query(pause, [id(ROOT)]))).toBe("55P03");
    await db.admin.query("reset lock_timeout");
    await client.query("commit");
  });

  it("sees nothing of another household", async () => {
    const lease = await only(ROOT, MORNING);
    await asPrincipal(db.app, ["job", verifier(lease), "job:drive_sweep"], async () => {
      const { rows } = await db.app.query("select distinct tenant_id from source.connection");
      expect(rows).toEqual([{ tenant_id: a.tenant }]);
      expect((await db.app.query("select 1 from life.event")).rowCount).toBe(0);
    });
    expect(await errorOf(run({ ...lease, lease_secret: "00".repeat(32) }, "begin_sweep", MORNING))).toBe("no context");
  });
});

describe("a root of health documents", () => {
  const now = "2027-02-20T08:04:00-05:00";
  const evidence =
    "select e.health_subject_id from source.evidence e join source.item_revision r using (tenant_id, item_revision_id) join source.drive_item i using (tenant_id, drive_item_id) where i.native_item_ref = $1";
  beforeAll(async () => {
    await db.admin.query(
      `insert into source.drive_binding (tenant_id, drive_binding_id, connection_id, drive_ref, root_item_ref, label, health_subject_id)
       values ($1, $2, $3, 'main', 'health-root', 'Health', $4)`,
      [a.tenant, id("SRC-A-GD1/Health"), id("SRC-A-GD1"), a.self],
    );
  });

  it("marks what it registers, and its job holds the right for that one person", async () => {
    expect((await jobOf("SRC-A-GD1/Health")).scope.subjects).toEqual({
      "health.read": [a.self],
      "health.write": [a.self],
    });
    const lease = await only("SRC-A-GD1/Health", now);
    await run(lease, "begin_sweep", now);
    expect(await run(lease, "record_page", now, page(null, [file("LAB", "r1", now)]))).toMatchObject({ registered: 1 });
    expect((await db.admin.query(evidence, ["LAB"])).rows).toEqual([{ health_subject_id: a.self }]);
  });

  it("does not register a file that comes from an unmarked folder, and shows the gap", async () => {
    const lease = await only("SRC-A-GD1/Health", now);
    await run(lease, "begin_sweep", now);
    const moved = file("DOC-QUOTE", "r3", now);
    expect(await run(lease, "record_page", now, page(null, [moved]))).toEqual({ outcome: "complete", registered: 0 });
    expect(await registered("DOC-QUOTE")).toHaveLength(2);
    expect(await coverage("drive_inbox")).toMatchObject({ last_outcome: "partial" });
  });
});

describe("the selection of a root", () => {
  it("is a matter of the person who authorized the source", async () => {
    const select = (connection: string) =>
      asPrincipal(db.app, ["user", a.session, "rest:sources"], () =>
        errorOf(
          db.app.query(
            `insert into source.drive_binding (tenant_id, connection_id, drive_ref, root_item_ref, label) values ($1, $2, 'main', $3, 'x')`,
            [a.tenant, connection, connection],
          ),
        ),
      );
    expect(await select(id("SRC-A-GD1"))).toBe("no error");
    await db.admin.query("update source.connection set owner_account_id = $2 where connection_id = $1", [
      id("SRC-A-GD2"),
      b.account,
    ]);
    expect(await select(id("SRC-A-GD2"))).toBe("42501");
  });
});

describe("the authority of a job (finding N4)", () => {
  const ROOT = "SRC-A-GD1/Insurance";
  const allowed = async (lease: Lease, now = MORNING) => (await errorOf(run(lease, "begin_sweep", now))) === "no error";
  const account = (state: string) =>
    db.admin.query("update access.account set state = $2 where account_id = $1", [a.account, state]);

  it("ends with the account of its person, and comes back with it", async () => {
    const lease = await only(ROOT, MORNING);
    await account("suspended");
    expect(await allowed(lease)).toBe(false);
    await db.admin.query("update ops.job set lease_expires_at = $2 where object_id = $1", [id(ROOT), MORNING]);
    expect(await claim(MORNING)).toEqual([]);
    await account("active");
    const [again] = (await claim(MORNING)) as [Lease];
    expect(await allowed(again)).toBe(true);
  });

  it("shrinks with the role of its person in the workspace", async () => {
    const role = (name: string) =>
      db.admin.query("update access.membership set role = $2 where account_id = $1 and tenant_id = $3", [
        a.account,
        name,
        a.tenant,
      ]);
    await role("viewer");
    const lease = await only(ROOT, MORNING);
    await asPrincipal(db.app, ["job", verifier(lease), "job:drive_sweep"], async (context) =>
      expect(context).toMatchObject({ purposes: [], subjects: {} }),
    );
    await role("owner");
  });

  it("is given anew to a recurring job after a change of rights, and the running lease ends", async () => {
    const lease = await only(ROOT, MORNING);
    await db.admin.query("update access.tenant set grant_epoch = grant_epoch + 1 where tenant_id = $1", [a.tenant]);
    expect(await allowed(lease)).toBe(false);
    const again = await only(ROOT, MORNING);
    expect(await allowed(again)).toBe(true);
  });

  it("loses a health right on the day it ends", async () => {
    const subject = db.seed.subjects["S-A3"] as string;
    // The end is known before the job is created, so no change of rights happens later.
    await db.admin.query("update access.grant set valid_to = $2 where subject_id = $1", [subject, MORNING]);
    const { rows } = await db.admin.query(
      `insert into ops.job (tenant_id, kind, scope, due_at, grant_epoch, account_id)
       select tenant_id, 'test', $2, '2027-01-01Z', grant_epoch, $3 from access.tenant where tenant_id = $1 returning job_id`,
      [a.tenant, { purposes: ["ops.read"], subjects: { "health.read": [subject, a.self] } }, a.account],
    );
    const subjects = async (now: string) => {
      const lease = (await claim(now)).find((one) => one.job_id === rows[0].job_id) as Lease;
      await db.app.query("begin");
      await db.app.query("select set_config('aidar_test.now', $1, true)", [now]);
      const answer = await db.app.query("select access.begin_request('job', $1, 'job:test') as c", [verifier(lease)]);
      await db.app.query("rollback");
      return answer.rows[0].c.subjects["health.read"].sort();
    };
    expect(await subjects(EVENING)).toEqual([subject, a.self].sort());
    expect(await subjects("2027-02-12T09:04:00-05:00")).toEqual([a.self]);
  });
});
