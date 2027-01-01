// Data Design 07 and 17: receipts, audit, the tenant clock, exceptions and fenced job leases.
import { createHash, randomUUID } from "node:crypto";
import type pg from "pg";
import { describe, expect, it } from "vitest";
import type { Actor } from "./seed.ts";
import { asPrincipal, errorOf, everybody, useDatabase } from "./suite.ts";

const db = useDatabase("control");
const who = (id: string) => db.seed.actors[id] as Actor;
const user = (id: string): [string, Buffer, string] => ["user", who(id).session, "rest:events"];
const fingerprint = (value: string) => createHash("sha256").update(value).digest();

const RECEIPT = `insert into ops.receipt (tenant_id, principal_kind, principal_id, operation, request_key, fingerprint, outcome, result)
  values ($1, $2, $3, 'test.write', $4, $5, 'committed', '{}')`;
const receipt = (actor: Actor, key: string, kind = "user", principal = actor.account) => [
  actor.tenant,
  kind,
  principal,
  key,
  fingerprint(key),
];

describe("receipts and audit rows", () => {
  it("one request key gives one receipt, also when two requests arrive together", async () => {
    const actor = who("U-A1");
    const [first, second] = [await db.connect("aidar_app"), await db.connect("aidar_app")];
    const run = (client: pg.Client) =>
      asPrincipal(client, user("U-A1"), () => client.query(RECEIPT, receipt(actor, "same-key")), "commit");
    const results = await Promise.allSettled([run(first), run(second)]);
    expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
    const rejected = results.find((result) => result.status === "rejected") as PromiseRejectedResult;
    expect(rejected.reason.code).toBe("23505");
  });

  it("nobody writes a receipt or an audit row in the name of another principal or workspace", async () => {
    const [actor, other] = [who("U-A1"), who("U-A2")];
    await asPrincipal(db.app, user("U-A1"), async () => {
      expect(await errorOf(db.app, RECEIPT, receipt(actor, "a", "user", other.account))).toBe("42501");
      expect(await errorOf(db.app, RECEIPT, receipt(actor, "a", "job"))).toBe("42501");
      expect(await errorOf(db.app, RECEIPT, receipt(other, "a"))).toBe("42501");
      const audit = `insert into ops.audit_event (tenant_id, actor, principal_kind, action, object_kind, outcome)
        values ($1, $2, $3, 'test', 'test', 'committed')`;
      expect(await errorOf(db.app, audit, [actor.tenant, other.account, "user"])).toBe("42501");
      expect(await errorOf(db.app, audit, [actor.tenant, actor.account, "migration"])).toBe("42501");
      expect(await errorOf(db.app, audit, [actor.tenant, actor.account, "user"])).toBe("no error");
    });
  });

  it("a receipt and an audit row are never changed, and their time is set by the server", async () => {
    await asPrincipal(db.app, user("U-A1"), async () => {
      for (const table of ["ops.receipt", "ops.audit_event", "access.consent_event"]) {
        expect(`${table} ${await errorOf(db.app, `update ${table} set tenant_id = tenant_id`)}`).toBe(`${table} 42501`);
        expect(`${table} ${await errorOf(db.app, `delete from ${table}`)}`).toBe(`${table} 42501`);
      }
      expect(await errorOf(db.app, "insert into ops.receipt (committed_at) values (now())")).toBe("42501");
      expect(await errorOf(db.app, "insert into ops.audit_event (occurred_at) values (now())")).toBe("42501");
    });
  });

  it("a row about a health subject is seen only by a principal that may read this subject", async () => {
    const actor = who("U-A1");
    const insert = `insert into ops.exception (tenant_id, kind, object_kind, health_subject_id) values ($1, 'test', 'test', $2)`;
    await db.admin.query(insert, [actor.tenant, db.seed.subjects["S-A3"]]);
    await db.admin.query(insert, [actor.tenant, db.seed.subjects["S-A4"]]);
    await asPrincipal(db.app, user("U-A1"), async () => {
      const { rows } = await db.app.query("select health_subject_id from ops.exception");
      expect(rows.map((row) => row.health_subject_id)).toEqual([db.seed.subjects["S-A3"]]);
      expect(await errorOf(db.app, insert, [actor.tenant, db.seed.subjects["S-A4"]])).toBe("42501");
    });
  });
});

describe("the tenant clock", () => {
  const AUDIT = `insert into ops.audit_event (tenant_id, actor, principal_kind, action, object_kind, outcome)
    values ($1, $2, 'user', 'test', 'test', 'committed')`;

  it("moves by one for each committed write of the workspace, however many rows it wrote, and only for it", async () => {
    const read = async () =>
      (await db.admin.query("select tenant_id, change_seq::int as seq from ops.tenant_clock")).rows as {
        tenant_id: string;
        seq: number;
      }[];
    const before = await read();
    for (const end of ["commit", "rollback", "commit"] as const) {
      await asPrincipal(
        db.app,
        user("U-A1"),
        async () => {
          await db.app.query(AUDIT, [who("U-A1").tenant, who("U-A1").account]);
          await db.app.query(AUDIT, [who("U-A1").tenant, who("U-A1").account]);
        },
        end,
      );
    }
    const after = await read();
    for (const row of before) {
      const moved = row.tenant_id === who("U-A1").tenant ? 2 : 0;
      expect(after.find((a) => a.tenant_id === row.tenant_id)?.seq).toBe(row.seq + moved);
    }
  });

  it("cannot be moved by the runtime role itself", async () => {
    await asPrincipal(db.app, user("U-A1"), async () => {
      expect(await errorOf(db.app, "update ops.tenant_clock set change_seq = 0")).toBe("42501");
    });
  });
});

describe("jobs", () => {
  const JOB = `insert into ops.job (tenant_id, job_id, kind, scope, due_at, grant_epoch) values ($1, $2, 'test', $3, $4, $5)`;
  const enqueue = async (
    id: string,
    scope: unknown = { purposes: ["ops.read"] },
    due = new Date(Date.now() - 1000),
  ) => {
    const job = randomUUID();
    await asPrincipal(
      db.app,
      user(id),
      (context) => db.app.query(JOB, [who(id).tenant, job, JSON.stringify(scope), due, context?.epoch]),
      "commit",
    );
    return job;
  };
  const claim = async (client = db.app, seconds = 60) =>
    asPrincipal(
      client,
      ["job_service", db.seed.jobService, "service:claim_jobs"],
      async () => (await client.query("select * from ops.claim_jobs(10, $1, $2)", [seconds, await everybody()])).rows,
      "commit",
    );
  const verifier = (secret: string) => createHash("sha256").update(Buffer.from(secret, "hex")).digest();
  const stateOf = async (job: string) =>
    (await db.admin.query("select state, attempt, error_class from ops.job where job_id = $1", [job])).rows[0];

  it("never hold more authority than the request that creates them", async () => {
    const actor = who("U-A1");
    await asPrincipal(db.app, user("U-A1"), async (context) => {
      const tryScope = (scope: unknown, epoch = context?.epoch) =>
        errorOf(db.app, JOB, [actor.tenant, randomUUID(), JSON.stringify(scope), new Date(), epoch]);
      expect(await tryScope({ purposes: ["ops.read"], subjects: { "health.read": [actor.self] } })).toBe("no error");
      expect(await tryScope({ purposes: ["service.export"] })).toBe("42501");
      expect(await tryScope({ purposes: [], subjects: { "health.read": [db.seed.subjects["S-A4"]] } })).toBe("42501");
      expect(await tryScope({ purposes: [], subjects: { "other.right": [actor.self] } })).toBe("42501");
      expect(await tryScope({ purposes: [], role: "owner" })).toBe("42501");
      expect(await tryScope([])).toBe("42501");
      expect(await tryScope({ purposes: [] }, 999)).toBe("42501");
    });
  });

  it("are claimed only by the scheduled handler", async () => {
    await expect(db.app.query("select * from ops.claim_jobs(1, 60)")).rejects.toMatchObject({ code: "AD001" });
    await asPrincipal(db.app, user("U-A1"), async () => {
      expect(await errorOf(db.app, "select * from ops.claim_jobs(1, 60)")).toBe("AD001");
    });
  });

  it("are given to one of two handlers, and the lease opens the scope of its own workspace only", async () => {
    const jobs = [await enqueue("U-A1"), await enqueue("U-B1")];
    const later = await enqueue("U-A1", undefined, new Date(Date.now() + 3_600_000));
    const [first, second] = [await db.connect("aidar_app"), await db.connect("aidar_app")];
    const claimed = (await Promise.all([claim(first), claim(second)])).flat();
    expect(claimed.map((row) => row.job_id).sort()).toEqual(jobs.sort());
    expect((await stateOf(later)).state).toBe("queued");
    for (const { job_id, lease_secret } of claimed) {
      await asPrincipal(db.app, ["job", verifier(lease_secret), "job:run"], async (context) => {
        expect(context).toMatchObject({ kind: "job", principal: job_id, purposes: ["ops.read"], subjects: {} });
        const { rows } = await db.app.query("select distinct tenant_id from ops.job");
        expect(rows).toEqual([{ tenant_id: context?.tenant }]);
        expect((await db.app.query("select 1 from access.subject")).rowCount).toBe(0);
      });
    }
  });

  it("lose the first lease when they are claimed again after it ended", async () => {
    const job = await enqueue("U-A2");
    const [first] = await claim(db.app, 1);
    await db.admin.query("update ops.job set lease_expires_at = now() - interval '1 second' where job_id = $1", [job]);
    const [second] = await claim();
    expect(second.job_id).toBe(job);
    await asPrincipal(db.app, ["job", verifier(first.lease_secret), "job:run"], async (context) =>
      expect(context).toBeNull(),
    );
    await asPrincipal(db.app, ["job", verifier(second.lease_secret), "job:run"], async (context) =>
      expect(context).toMatchObject({ lease: 2 }),
    );
  });

  it("are blocked, never run, when authority changed after they were created", async () => {
    const job = await enqueue("U-A2");
    await db.admin.query("update access.tenant set grant_epoch = grant_epoch + 1 where tenant_id = $1", [
      who("U-A2").tenant,
    ]);
    expect((await claim()).map((row) => row.job_id)).not.toContain(job);
    expect(await stateOf(job)).toEqual({ state: "blocked", attempt: 0, error_class: "STALE_EPOCH" });
  });

  it("lose a running lease when authority changes", async () => {
    await enqueue("U-A2");
    const [lease] = await claim();
    await db.admin.query("update access.tenant set grant_epoch = grant_epoch + 1 where tenant_id = $1", [
      who("U-A2").tenant,
    ]);
    await asPrincipal(db.app, ["job", verifier(lease.lease_secret), "job:run"], async (context) =>
      expect(context).toBeNull(),
    );
  });
});
