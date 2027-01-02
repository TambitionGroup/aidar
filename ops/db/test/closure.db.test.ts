// DD-04, Data Design 06 (What a closure does) and 13 rule 10: the request, its cancellation, the right of the job and
// the first part of a closure. What is deleted afterwards is in erase.db.test.ts.
import { randomBytes, randomUUID } from "node:crypto";
import type pg from "pg";
import { beforeAll, describe, expect, it } from "vitest";
import { beginClosing, newWorkspace } from "./closing.ts";
import { Rows } from "./rows.ts";
import { type Actor, ISSUER, put, verifierOf } from "./seed.ts";
import {
  asPrincipal,
  callApi,
  callListed,
  digestOf,
  errorOf,
  grantClient,
  keepSessions,
  useDatabase,
} from "./suite.ts";
import { type Any, type Lease, verifier } from "./sweeper.ts";

const db = useDatabase("closure");
const DAY = 86_400_000;
const at = (days: number, minutes = 0) => new Date(Date.now() + days * DAY + minutes * 60_000).toISOString();
const one = async (text: string, values: unknown[] = []) => (await db.admin.query(text, values)).rows[0];
const keys = (more: object = {}) => ({ request_key: randomUUID(), fingerprint: "00".repeat(32), ...more });

const asOwner = (who: Actor, id: string, name: string, args: object, now?: string, client = db.app) =>
  keepSessions(db.admin).then(() =>
    callApi<Any>(client, ["user", who.session, `rest:${id}`], name, args, { ...(now && { now }), mode: "write" }),
  );
const request = (who: Actor, { now, client, ...args }: Any = {}) =>
  asOwner(who, "requestClosure", "api.request_closure", keys(args), now, client);
const cancel = (who: Actor, { now, client, ...args }: Any = {}) =>
  asOwner(who, "cancelClosure", "api.cancel_closure", keys(args), now, client);
const session = (who: Actor, now?: string) => asOwner(who, "getSession", "api.get_session", {}, now);

/** Claims as the scheduled handler does. Without a list nobody has an entry. */
async function claim(now: string, allowed: Buffer[] = [], client: pg.Client = db.app): Promise<Lease[]> {
  await client.query("begin");
  try {
    await client.query("select set_config('aidar_test.now', $1, true)", [now]);
    await client.query("select access.begin_request('job_service', $1, 'service:claim_jobs', '{}')", [
      db.seed.jobService,
    ]);
    const { rows } = await client.query("select api.claim_jobs($1, $2) as result", [
      { limit: 50, lease_seconds: 300 },
      allowed,
    ]);
    await client.query("commit");
    return rows[0].result.jobs;
  } catch (error) {
    await client.query("rollback");
    throw error;
  }
}
const run = (lease: Lease, now: string, client = db.app) =>
  callApi<Any>(client, ["job", verifier(lease), "job:closure"], "api.run_closure", {}, { now, mode: "write" });
/** The lease of the closure of this workspace, when the handler gets one. */
async function leaseOf(who: Actor, now: string): Promise<Lease | undefined> {
  const { job_id } = await one(
    "select job_id from ops.job where tenant_id = $1 and kind = 'closure' and state in ('queued', 'leased')",
    [who.tenant],
  );
  return (await claim(now)).find((lease) => lease.job_id === job_id);
}
/** Requested, waited for and begun. */
async function close(who: Actor): Promise<{ lease: Lease; now: string }> {
  const now = at(14, 1);
  await request(who);
  const lease = (await leaseOf(who, now)) as Lease;
  expect(await run(lease, now)).toMatchObject({ state: "running" });
  return { lease, now };
}

describe("a requested closure", () => {
  let owner: Actor;
  beforeAll(async () => {
    owner = await newWorkspace(db.admin);
  });

  it("waits 14 days and is in the session of the owner until then", async () => {
    expect((await session(owner)).data.closure).toBeNull();
    const before = await session(owner);
    const asked = await request(owner, { now: "2027-03-01T15:00:00Z" });
    const closure = {
      ...{ state: "requested", requested_at: "2027-03-01T15:00:00+00:00", cancel_until: "2027-03-15T15:00:00+00:00" },
      ...{ last_day: "2027-03-15", may_cancel: true },
    };
    expect(asked).toMatchObject({ outcome: "accepted", data: { closure } });
    const after = await session(owner, "2027-03-02T15:00:00Z");
    expect(after.data.closure).toEqual(closure);
    expect(after.valid_until).toBe("2027-03-15T15:00:00+00:00");
    expect(after.change_seq).toBeGreaterThan(before.change_seq);
    expect((await session(owner, "2027-03-15T15:00:00Z")).data.closure).toMatchObject({ may_cancel: false });
  });

  it("is one request, however often and from however many devices it is sent", async () => {
    const [first, second] = [keys(), keys()];
    const before = await one("select request_id from access.closure_request where tenant_id = $1", [owner.tenant]);
    expect(await request(owner, first)).toMatchObject({
      outcome: "accepted",
      data: { closure: { state: "requested" } },
    });
    expect(await request(owner, first)).toMatchObject({ outcome: "replay" });
    expect(await request(owner, { ...first, fingerprint: "11".repeat(32) })).toEqual({ outcome: "conflict_key" });
    expect(await request(owner, second)).toMatchObject({ outcome: "accepted" });
    const { rows } = await db.admin.query("select request_id from access.closure_request where tenant_id = $1", [
      owner.tenant,
    ]);
    expect(rows).toEqual([before]);
    const { rows: jobs } = await db.admin.query(
      `select kind, object_id, scope, state, due_at = (select cancel_until from access.closure_request r where r.request_id = object_id) as due
       from ops.job where tenant_id = $1`,
      [owner.tenant],
    );
    expect(jobs).toEqual([{ kind: "closure", object_id: before.request_id, scope: {}, state: "queued", due: true }]);
  });

  it("is made once when two devices ask at the same moment", async () => {
    const person = await newWorkspace(db.admin);
    const second = await db.connect("aidar_app");
    const answers = await Promise.all([request(person), request(person, { client: second })]);
    expect(answers.map(({ outcome }) => outcome)).toEqual(["accepted", "accepted"]);
    const { n } = await one("select count(*)::int as n from access.closure_request where tenant_id = $1", [
      person.tenant,
    ]);
    expect(n).toBe(1);
  });

  it("ends with a cancellation, and can be asked for again", async () => {
    const before = await session(owner, "2027-03-10T15:00:00Z");
    expect(await cancel(owner, { now: "2027-03-10T15:00:00Z" })).toMatchObject({
      outcome: "accepted",
      data: { closure: null },
    });
    const after = await session(owner, "2027-03-10T15:00:00Z");
    expect(after.data.closure).toBeNull();
    expect(after.valid_until).toBeNull();
    expect(after.change_seq).toBeGreaterThan(before.change_seq);
    const { rows } = await db.admin.query("select state from ops.job where tenant_id = $1", [owner.tenant]);
    expect(rows).toEqual([{ state: "done" }]);
    const { job_id } = await one("select job_id from ops.job where tenant_id = $1", [owner.tenant]);
    expect((await claim("2027-04-20T15:00:00Z")).map((lease) => lease.job_id)).not.toContain(job_id);
    // A second press finds what the first one did.
    expect(await cancel(owner)).toMatchObject({ outcome: "accepted", data: { closure: null } });
    expect(await request(owner, { now: at(0) })).toMatchObject({ data: { closure: { state: "requested" } } });
  });

  it("cannot be cancelled after the last moment", async () => {
    const { cancel_until } = await one(
      "select cancel_until from access.closure_request where tenant_id = $1 and state = 'requested'",
      [owner.tenant],
    );
    expect(await cancel(owner, { now: cancel_until.toISOString() })).toEqual({
      outcome: "invalid",
      issues: [{ path: [], reason: "issue.cancel_ended" }],
    });
    expect((await session(owner)).data.closure).toMatchObject({ state: "requested" });
  });

  it("belongs to the owner alone: no member, client, device or widget asks for it or sees it", async () => {
    const member = await newWorkspace(db.admin);
    const verifierOfMember = verifierOf(randomBytes(32));
    await put(db.admin, "access.membership", { tenant_id: owner.tenant, account_id: member.account, role: "editor" });
    await db.admin.query(
      `insert into access.session (tenant_id, account_id, verifier, idle_expires_at, absolute_expires_at)
       values ($1, $2, $3, now() + interval '7 days', now() + interval '30 days')`,
      [owner.tenant, member.account, verifierOfMember],
    );
    const other = { ...member, tenant: owner.tenant, session: verifierOfMember };
    expect("closure" in (await session(other)).data).toBe(false);
    expect((await session(other)).valid_until ?? null).toBeNull();
    expect(await request(other)).toEqual({ outcome: "denied" });
    expect(await cancel(other)).toEqual({ outcome: "denied" });
    const client = await grantClient(db.admin, owner, ["aidar.context"]);
    await asPrincipal(db.app, ["client", client.verifier, "mcp:search"], async () => {
      for (const name of ["api.request_closure", "api.cancel_closure", "api.run_closure"])
        expect(await errorOf(db.app, `select ${name}('{}')`)).toBe("42501");
    });
  });
});

describe("the right of the closure job", () => {
  it("comes from its request alone: no list, no epoch and no state counts", async () => {
    const person = await newWorkspace(db.admin);
    await request(person);
    await db.admin.query(
      "update access.tenant set state = 'suspended', grant_epoch = grant_epoch + 7 where tenant_id = $1",
      [person.tenant],
    );
    await db.admin.query("update access.account set state = 'suspended' where account_id = $1", [person.account]);
    await db.admin.query("delete from access.session where tenant_id = $1", [person.tenant]);
    await db.admin.query("delete from access.membership where tenant_id = $1", [person.tenant]);
    expect(await leaseOf(person, at(13, 23 * 60))).toBeUndefined();
    const job = () => one("select state, attempt from ops.job where tenant_id = $1", [person.tenant]);
    expect(await job()).toEqual({ state: "queued", attempt: 0 });
    const now = at(14, 1);
    const lease = (await leaseOf(person, now)) as Lease;
    expect(await job()).toEqual({ state: "leased", attempt: 1 });
    const context = await asPrincipal(
      db.app,
      ["job", verifier(lease), "job:closure"],
      async () => {
        await db.app.query("select set_config('aidar_test.now', $1, true)", [now]);
        const { rows } = await db.app.query("select access.begin_request('job', $1, 'job:closure', '{}') as c", [
          verifier(lease),
        ]);
        return rows[0].c;
      },
      "rollback",
      [],
    );
    expect(context).toMatchObject({ kind: "job", tenant: person.tenant, purposes: [], subjects: {}, spaces: [] });
  });

  it("does not exist before the last moment, also for a lease that somebody holds", async () => {
    const person = await newWorkspace(db.admin);
    const { lease, request: id } = await beginClosing(db.admin, person, { state: "requested" });
    const context = () => asPrincipal(db.app, ["job", lease, "job:closure"], async (c) => c, "rollback", []);
    expect(await context()).toMatchObject({ tenant: person.tenant });
    // After a restore the waiting time starts again. The job itself needs no change.
    await db.admin.query(
      "update access.closure_request set cancel_until = now() + interval '14 days' where request_id = $1",
      [id],
    );
    expect(await context()).toBeNull();
    await db.admin.query("update access.closure_request set state = 'cancelled' where request_id = $1", [id]);
    await db.admin.query(
      "update access.closure_request set cancel_until = now() - interval '1 day' where request_id = $1",
      [id],
    );
    expect(await context()).toBeNull();
  });

  it("holds on no other route, and no other job has it", async () => {
    const [person, other] = [await newWorkspace(db.admin), await newWorkspace(db.admin)];
    const closing = await beginClosing(db.admin, person);
    const sweep = await beginClosing(db.admin, other, { kind: "drive_sweep" });
    const context = (lease: Buffer, route: string) =>
      asPrincipal(db.app, ["job", lease, route], async (c) => c !== null, "rollback");
    expect(await context(closing.lease, "job:closure")).toBe(true);
    expect(await context(closing.lease, "job:drive_sweep")).toBe(false);
    expect(await context(sweep.lease, "job:closure")).toBe(false);
    expect(await context(sweep.lease, "job:drive_sweep")).toBe(true);
    // The request of another workspace gives nothing.
    await db.admin.query("update ops.job set object_id = $2, kind = 'closure' where job_id = $1", [
      sweep.job,
      closing.request,
    ]);
    await db.admin.query("delete from access.closure_request where tenant_id = $1", [other.tenant]);
    expect(await context(sweep.lease, "job:closure")).toBe(false);
  });

  it("is given once to two handlers that run at the same time, and again when the lease is lost", async () => {
    const person = await newWorkspace(db.admin);
    await request(person);
    const second = await db.connect("aidar_app");
    const now = at(14, 1);
    const [a, b] = await Promise.all([claim(now), claim(now, [], second)]);
    const mine = [...a, ...b].filter((lease) => lease.kind === "closure");
    const { job_id } = await one("select job_id from ops.job where tenant_id = $1", [person.tenant]);
    expect(mine.filter((lease) => lease.job_id === job_id)).toHaveLength(1);
    expect(await leaseOf(person, at(14, 4))).toBeUndefined();
    const again = (await leaseOf(person, at(14, 30))) as Lease;
    expect(again.job_id).toBe(job_id);
    // The first holder comes too late.
    await expect(run(mine.find((lease) => lease.job_id === job_id) as Lease, at(14, 31))).rejects.toThrow("no context");
    // Three lost leases in a row: the next try waits a day.
    expect(await leaseOf(person, at(14, 90))).toBeDefined();
    expect(await leaseOf(person, at(14, 150))).toBeUndefined();
    expect(await leaseOf(person, at(15, 100))).toBeDefined();
  });
});

describe("the first part of a closure", () => {
  it("ends every credential, every connection and every other job, and deletes the identities", async () => {
    const person = await newWorkspace(db.admin);
    const rows = new Rows(db.admin, { tenant_id: person.tenant, actor: person.account });
    const client = await grantClient(db.admin, person, ["aidar.context"]);
    const [widget, device] = [verifierOf(randomBytes(32)), verifierOf(randomBytes(32))];
    await db.admin.query(
      `insert into access.widget_grant (tenant_id, account_id, session_id, verifier, expires_at)
       values ($1, $2, $3, $4, now() + interval '90 days')`,
      [person.tenant, person.account, person.sessionId, widget],
    );
    const binding = await rows.make("access.device_binding", {
      ...{ account_id: person.account, subject_id: person.self, verifier: device },
      ...{ paired_session_id: person.sessionId, expires_at: at(90) },
    });
    await rows.make("health.health_batch", { subject_id: person.self, binding_id: binding.binding_id });
    await rows.make("access.connector", { state: "active", encrypted_token_ref: "sample-reference" });
    const token = { encrypted_token: Buffer.from("sample"), key_no: 1 };
    await rows.make("access.operator_task", { account_id: person.account, task_ref: "trig_SampleTask0001", ...token });
    const upload = { state: "open", encrypted_address: Buffer.from("sample"), key_no: 1 };
    await rows.make("source.upload", { account_id: person.account, ...upload, started_at: at(0), expires_at: at(1) });
    await db.admin.query(
      `insert into ops.job (tenant_id, account_id, kind, object_id, scope, due_at, grant_epoch, recurring)
       values ($1, $2, 'drive_sweep', gen_random_uuid(), '{}', now(), 1, true)`,
      [person.tenant, person.account],
    );
    // The person belongs to another workspace too, and is signed in there.
    const host = await newWorkspace(db.admin);
    const guest = verifierOf(randomBytes(32));
    await db.admin.query("insert into access.membership (tenant_id, account_id, role) values ($1, $2, 'viewer')", [
      host.tenant,
      person.account,
    ]);
    await db.admin.query(
      `insert into access.session (tenant_id, account_id, verifier, idle_expires_at, absolute_expires_at)
       values ($1, $2, $3, now() + interval '7 days', now() + interval '30 days')`,
      [host.tenant, person.account, guest],
    );
    const epoch = async () =>
      Number((await one("select grant_epoch from access.tenant where tenant_id = $1", [person.tenant])).grant_epoch);
    const before = await epoch();
    const holds = async (kind: string, secret: Buffer, route: string) =>
      asPrincipal(db.app, [kind, secret, route], async (c) => c !== null);
    const credentials: [string, Buffer, string][] = [
      ["user", person.session, "rest:getSession"],
      ["client", client.verifier, "mcp:get_context"],
      ["widget", widget, "widget:summary"],
      ["device", device, "device:batches"],
    ];
    for (const one of credentials) expect([one[0], await holds(...one)]).toEqual([one[0], true]);

    const count = async (table: string, key = "tenant_id", value = person.tenant) =>
      (await one(`select count(*)::int as n from ${table} where ${key} = $1`, [value])).n;
    expect(await count("access.operator_task")).toBe(1);

    const { now } = await close(person);

    for (const one of credentials) expect([one[0], await holds(...one)]).toEqual([one[0], false]);
    expect(await epoch()).toBeGreaterThan(before);
    for (const table of ["access.session", "access.widget_grant", "access.client_token", "access.operator_task"])
      expect([table, await count(table)]).toEqual([table, 0]);
    expect(await count("access.session", "account_id", person.account)).toBe(0);
    expect(await count("access.session", "tenant_id", host.tenant)).toBe(1);
    expect(await count("access.identity", "account_id", person.account)).toBe(0);
    expect(
      await one(
        "select verifier = $2 as holds, revoked_at is not null as ended from access.device_binding where tenant_id = $1",
        [person.tenant, device],
      ),
    ).toEqual({ holds: false, ended: true });
    expect(
      await one("select state, encrypted_token_ref from access.connector where tenant_id = $1", [person.tenant]),
    ).toEqual({
      ...{ state: "revoked", encrypted_token_ref: null },
    });
    expect(
      await one("select state, encrypted_address from source.upload where tenant_id = $1", [person.tenant]),
    ).toEqual({ state: "expired", encrypted_address: null });
    expect(
      await one("select state, error_class from ops.job where tenant_id = $1 and kind <> 'closure'", [person.tenant]),
    ).toEqual({
      ...{ state: "blocked", error_class: "WORKSPACE_CLOSED" },
    });
    expect(
      await one(
        `select t.state as tenant, a.state as account, a.closed_at = r.closed_at as same, r.state, r.closed_at = $2::timestamptz as moment
         from access.tenant t join access.account a on a.account_id = t.owner_account_id
         join access.closure_request r on r.tenant_id = t.tenant_id where t.tenant_id = $1`,
        [person.tenant, now],
      ),
    ).toEqual({ tenant: "closed", account: "closed", same: true, state: "running", moment: true });
  });

  it("is followed by the deletion, and a later sign-in makes a new and empty workspace", async () => {
    const person = await newWorkspace(db.admin);
    const { lease, now } = await close(person);
    const later = (minutes: number) => new Date(Date.parse(now) + minutes * 60_000).toISOString();
    expect(await run(lease, later(1))).toMatchObject({ state: "running", left: false, not_before: expect.any(String) });
    await db.admin.query(
      "update ops.job set state = 'queued', lease_verifier = null, lease_expires_at = null where job_id = $1",
      [lease.job_id],
    );
    const again = (await claim(later(30))).find(({ job_id }) => job_id === lease.job_id) as Lease;
    expect(await run(again, later(31))).toMatchObject({ state: "done", left: false });
    expect((await one("select count(*)::int as n from ops.job where tenant_id = $1", [person.tenant])).n).toBe(0);
    const verified = { issuer: ISSUER, subject: person.account, session: randomBytes(32).toString("hex") };
    const defaults = { zone: "America/Toronto", locale: "en-CA", currency: "CAD", display_name: null };
    const answer = await callListed(db.app, "access.complete_sign_in", { ...verified, ...defaults }, [
      digestOf(ISSUER, person.account),
    ]);
    expect(answer).toMatchObject({ outcome: "signed_in" });
    const fresh = await one("select account_id from access.identity where issuer = $1 and subject = $2", [
      ISSUER,
      person.account,
    ]);
    expect(fresh.account_id).not.toBe(person.account);
  });

  it("and a cancellation can never both win", async () => {
    const person = await newWorkspace(db.admin);
    await request(person, { now: at(-14, 1) }); // the last moment is in one minute
    const second = await db.connect("aidar_app");
    const { request_id } = await one("select request_id from access.closure_request where tenant_id = $1", [
      person.tenant,
    ]);
    const [job] = (await claim(at(0, 2))).filter(({ kind }) => kind === "closure") as [Lease];
    // The cancellation holds the row while the job begins, and commits before it.
    await second.query("begin");
    await second.query("select access.begin_request('user', $1, 'rest:cancelClosure', $2)", [
      person.session,
      [digestOf(ISSUER, person.account)],
    ]);
    const { rows } = await second.query("select api.cancel_closure($1) as result", [keys()]);
    expect(rows[0].result).toMatchObject({ outcome: "accepted", data: { closure: null } });
    const begun = run(job, at(0, 2)).catch((error) => error.code ?? error.message);
    await new Promise((resolve) => setTimeout(resolve, 200));
    await second.query("commit");
    expect(await begun).not.toMatchObject({ state: "running" });
    expect(await one("select state from access.closure_request where request_id = $1", [request_id])).toEqual({
      state: "cancelled",
    });
    expect(await one("select state from access.tenant where tenant_id = $1", [person.tenant])).toEqual({
      state: "active",
    });
    expect((await session(person)).data.closure).toBeNull();
  });

  it("is the only way to close a workspace: aidar_ctx, which may write every epoch, cannot close one", async () => {
    const person = await newWorkspace(db.admin);
    await db.admin.query("begin");
    await db.admin.query("set local role aidar_ctx");
    const code = await db.admin
      .query("update access.tenant set state = 'closed' where tenant_id = $1", [person.tenant])
      .then((result) => `changed ${result.rowCount}`)
      .catch((error) => error.code);
    await db.admin.query("rollback");
    expect(code).toBe("42501");
  });

  it("changes nothing without a closure job, whoever calls it", async () => {
    const person = await newWorkspace(db.admin);
    await beginClosing(db.admin, person, { state: "requested" });
    await asPrincipal(db.app, ["user", person.session, "rest:getSession"], async () => {
      expect(await errorOf(db.app, "select access.begin_closure()")).toBe("42501");
    });
    expect(await errorOf(db.app, "select access.begin_closure()").catch((error) => error.code)).toBe("25P01");
    expect(await one("select state from access.tenant where tenant_id = $1", [person.tenant])).toEqual({
      state: "active",
    });
  });
});

describe("the family spaces of a workspace that closes", () => {
  type Member = { who: Actor; role?: string; way?: string; since?: string; more?: object };
  async function space(holder: Actor | null, members: Member[], more: object = {}): Promise<string> {
    const { space_id } = await one(
      `insert into family.shared_space select (jsonb_populate_record(null::family.shared_space, $1::jsonb)).* returning space_id`,
      [
        {
          ...{ space_id: randomUUID(), label: "Sample family", owner_tenant_id: holder?.tenant ?? null },
          ...{ row_version: 1, created_at: at(-400), row_xid: "3", ...more },
        },
      ],
    );
    for (const { who, role = "editor", way = "link", since = at(-100), more: extra = {} } of members)
      await db.admin.query(
        "insert into family.visibility select (jsonb_populate_record(null::family.visibility, $1::jsonb)).*",
        [
          {
            ...{ space_id, visibility_id: randomUUID(), account_id: who.account, role, way, shown_as: "Sample" },
            ...{
              valid_from: since,
              checked_at: way === "folder" ? at(0) : null,
              suspended: false,
              row_xid: "3",
              ...extra,
            },
          },
        ],
      );
    return space_id;
  }
  const people = async (n: number) => {
    const list: Actor[] = [];
    while (list.length < n) list.push(await newWorkspace(db.admin));
    return list;
  };
  const spaceOf = (id: string) =>
    one(
      "select owner_tenant_id as holder, ended_with is not null as goes, row_version from family.shared_space where space_id = $1",
      [id],
    );
  const memberOf = (id: string, who: Actor) =>
    one("select role, role_limit, way, ended_as from family.visibility where space_id = $1 and account_id = $2", [
      id,
      who.account,
    ]);

  it("passes the space to the editor who has belonged to it longest, and never to one of the folder", async () => {
    const [me, folder, late, early, viewer] = (await people(5)) as [Actor, Actor, Actor, Actor, Actor];
    const id = await space(me, [
      { who: me, way: "created", since: at(-300) },
      { who: folder, way: "folder", since: at(-250) },
      { who: viewer, role: "viewer", since: at(-240) },
      { who: late, since: at(-50) },
      { who: early, since: at(-200) },
    ]);
    const { rows: links } = await db.admin.query(
      `insert into family.join_link (space_id, made_by_account_id, role, verifier, expires_at)
       values ($1, $2, 'editor', $3, now() + interval '30 days') returning link_id`,
      [id, me.account, randomBytes(32)],
    );
    await close(me);
    expect(await spaceOf(id)).toEqual({ holder: early.tenant, goes: false, row_version: 2 });
    expect(await memberOf(id, early)).toEqual({ role: "editor", role_limit: null, way: "created", ended_as: null });
    expect(await memberOf(id, me)).toMatchObject({ ended_as: "workspace_closed" });
    expect(await memberOf(id, late)).toMatchObject({ way: "link", ended_as: null });
    expect(
      await one("select ended_at is not null as ended from family.join_link where link_id = $1", [links[0].link_id]),
    ).toEqual({ ended: true });
  });

  it("leaves the space without a holder when no other editor counts now, and its people go on reading", async () => {
    const [me, folder, limited, suspended, viewer, closed] = (await people(6)) as Actor[] as [
      ...[Actor, Actor, Actor],
      ...[Actor, Actor, Actor],
    ];
    await db.admin.query("update access.tenant set state = 'closed' where tenant_id = $1", [closed.tenant]);
    const id = await space(me, [
      { who: me, way: "created" },
      { who: folder, way: "folder" },
      { who: limited, more: { role_limit: "viewer" } },
      { who: suspended, more: { suspended: true } },
      { who: closed },
      { who: viewer, role: "viewer" },
    ]);
    await close(me);
    expect(await spaceOf(id)).toEqual({ holder: null, goes: false, row_version: 2 });
    expect(await memberOf(id, viewer)).toMatchObject({ ended_as: null });
  });

  it("takes a space that nobody else belongs to, whoever made it, and one that was dropped", async () => {
    const [me, other] = (await people(2)) as [Actor, Actor];
    const alone = await space(me, [{ who: me, way: "created" }]);
    const last = await space(null, [{ who: me }, { who: other, more: { ended_at: at(-1), ended_as: "left" } }]);
    const dropped = await space(me, [{ who: me, way: "created", more: { ended_at: at(-1), ended_as: "left" } }], {
      dropped_at: at(-1),
    });
    const shared = await space(me, [{ who: me, way: "created" }, { who: other }], { dropped_at: at(-1) });
    const guest = await space(other, [{ who: other, way: "created" }, { who: me }]);
    const foreign = await space(other, [{ who: other, way: "created" }]);
    await close(me);
    for (const id of [alone, last, dropped, shared]) expect(await spaceOf(id)).toMatchObject({ goes: true });
    expect(await spaceOf(guest)).toEqual({ holder: other.tenant, goes: false, row_version: 1 });
    expect(await memberOf(guest, me)).toMatchObject({ ended_as: "workspace_closed" });
    expect(await spaceOf(foreign)).toEqual({ holder: other.tenant, goes: false, row_version: 1 });
  });
});
