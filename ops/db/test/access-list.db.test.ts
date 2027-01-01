// Step F-05: who may use Aidar is decided by the list that travels with each call (AIDAR-ACS-1.0-RC1, Data Design 05 to
// 07). No table holds it. A missing list and an empty one let nobody in.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { type Actor, ISSUER, put } from "./seed.ts";
import { approvalOf, asPrincipal, digestOf, grantClient, useDatabase } from "./suite.ts";

const db = useDatabase("accesslist");
const who = (id: string) => db.seed.actors[id] as Actor;
const entry = (id: string) => digestOf(ISSUER, id);
const fresh = () => createHash("sha256").update(randomBytes(32)).digest();
const hex = () => randomBytes(32).toString("hex");
const LONG_AGO = "2020-01-01T00:00:00Z";

type Kind = "user" | "client" | "widget" | "device" | "job";
const ROUTE: Record<Kind, string> = {
  ...{ user: "rest:getHome", client: "mcp:get_context", widget: "widget:summary", device: "device:batches" },
  job: "job:test",
};
const TABLE = {
  user: "access.session",
  client: "access.client_grant",
  widget: "access.widget_grant",
  device: "access.device_binding",
};
const credentials = {} as Record<Kind, Buffer>;
const open = (kind: Kind, allowed: Buffer[] | null, verifier = credentials[kind]) =>
  asPrincipal(db.app, [kind, verifier, ROUTE[kind]], async (context) => context, "commit", allowed);

/** A leased job of a workspace. */
async function lease({ tenant }: Actor, { account }: Actor, object: string | null = null): Promise<Buffer> {
  const verifier = fresh();
  await db.admin.query(
    `insert into ops.job (tenant_id, kind, scope, due_at, state, account_id, object_id, grant_epoch, lease_verifier, lease_expires_at)
     select tenant_id, 'test', '{"purposes": ["ops.read"]}', now(), 'leased', $2, $3, grant_epoch, $4, now() + interval '1 hour'
     from access.tenant where tenant_id = $1`,
    [tenant, account, object, verifier],
  );
  return verifier;
}

beforeAll(async () => {
  const one = who("U-A1");
  const ends = "2035-01-01Z";
  credentials.user = one.session;
  credentials.client = (await grantClient(db.admin, one, ["aidar.context"])).verifier;
  const own = { tenant_id: one.tenant, account_id: one.account, expires_at: ends };
  credentials.widget = fresh();
  await put(db.admin, TABLE.widget, { ...own, verifier: credentials.widget, session_id: one.sessionId });
  credentials.device = fresh();
  await put(db.admin, TABLE.device, {
    ...{ ...own, verifier: credentials.device, subject_id: one.self, zone: "UTC", paired_session_id: one.sessionId },
  });
  credentials.job = await lease(one, one);
  // The same person with a second provider. Only a later step joins accounts. The table permits it already.
  await put(db.admin, "access.identity", { issuer: "https://second.test", subject: "one", account_id: one.account });
});

it("every identity carries the digest of its issuer and subject, whoever writes it", async () => {
  const { rows } = await db.admin.query("select issuer, subject, digest from access.identity");
  expect(rows.length).toBeGreaterThan(2);
  for (const { issuer, subject, digest } of rows) expect(digest).toEqual(digestOf(issuer, subject));
  const forged = { issuer: ISSUER, subject: "forged", account_id: who("U-A1").account, digest: entry("U-B1") };
  await put(db.admin, "access.identity", forged);
  const stored = "update access.identity set subject = $2 where subject = $1 returning digest";
  expect((await db.admin.query(stored, ["forged", "forged"])).rows).toEqual([{ digest: entry("forged") }]);
  expect((await db.admin.query(stored, ["forged", "renamed"])).rows).toEqual([{ digest: entry("renamed") }]);
  await db.admin.query("delete from access.identity where subject = 'renamed'");
});

describe.each(Object.keys(ROUTE) as Kind[])("the credential of a %s", (kind) => {
  const second = digestOf("https://second.test", "one");
  const LISTS: [string, () => Buffer[] | null, boolean][] = [
    ["no list", () => null, false],
    ["an empty list", () => [], false],
    ["a list with another account only", () => [entry("U-B1")], false],
    ["a list with the subject of another provider", () => [digestOf("https://other.test", "U-A1")], false],
    ["a list with the account", () => [entry("U-A1")], true],
    ["a list with the account after another one", () => [entry("U-B1"), entry("U-A1")], true],
    ["a list with the second identity of the account only", () => [second], true],
  ];
  it.each(LISTS)("with %s", async (_name, list, opens) => {
    expect((await open(kind, list())) !== null).toBe(opens);
  });
  if (kind !== "job") {
    it("keeps its time of last use when it is refused", async () => {
      const last = async () =>
        (
          await db.admin.query(`select last_used_at as at from ${TABLE[kind]} where account_id = $1`, [
            who("U-A1").account,
          ])
        ).rows[0].at;
      await db.admin.query(`update ${TABLE[kind]} set last_used_at = $1 where account_id = $2`, [
        LONG_AGO,
        who("U-A1").account,
      ]);
      await open(kind, [entry("U-B1")]);
      expect(await last()).toEqual(new Date(LONG_AGO));
      await open(kind, [entry("U-A1")]);
      expect(await last()).not.toEqual(new Date(LONG_AGO));
    });
  }
  it("is refused and served again with the list, and another account notices nothing", async () => {
    for (const list of [[entry("U-B1")], [entry("U-B1"), entry("U-A1")]]) {
      expect((await open(kind, list)) !== null).toBe(list.length === 2);
      expect(await open("user", list, who("U-B1").session)).toMatchObject({ actor: who("U-B1").account });
    }
  });
});

it("only the first account of the list is told so, with its local date, and only in the session of the app", async () => {
  const [a, b] = [entry("U-A1"), entry("U-B1")];
  const { rows } = await db.admin.query(
    "select (ops.clock_now() at time zone t.zone)::date::text as today from access.tenant t where t.tenant_id = $1",
    [who("U-A1").tenant],
  );
  expect(await open("user", [a, b])).toMatchObject({ first_listed: rows[0].today });
  expect(await open("user", [b, a])).not.toHaveProperty("first_listed");
  expect(await open("client", [a, b])).not.toHaveProperty("first_listed");
});

describe("a job", () => {
  const [connection, binding] = [randomUUID(), randomUUID()];
  const [owner, source] = [() => who("U-A1"), () => who("U-B1")];
  const both = () => [entry("U-A1"), entry("U-B1")];
  beforeAll(async () => {
    // U-B1 is a member of the workspace of U-A1 and owns a source in it.
    const { tenant } = owner();
    await put(db.admin, "access.membership", { tenant_id: tenant, account_id: source().account, role: "viewer" });
    await put(db.admin, "source.connection", {
      ...{ tenant_id: tenant, connection_id: connection, kind: "drive", provider: "google_drive" },
      ...{ account_alias: "Shared", owner_account_id: source().account },
    });
    await put(db.admin, "source.drive_binding", {
      ...{ tenant_id: tenant, drive_binding_id: binding, connection_id: connection },
      ...{ drive_ref: "main", root_item_ref: "folder", label: "Folder" },
    });
    await db.admin.query("delete from ops.job");
  });

  it("needs the owner of the workspace, the account it acts for and the owner of its source", async () => {
    const cases: [Buffer, boolean[]][] = [
      [await lease(owner(), owner()), [true, false, true]],
      [await lease(owner(), source()), [false, false, true]],
      [await lease(owner(), owner(), binding), [false, false, true]],
      [await lease(owner(), owner(), connection), [false, false, true]],
    ];
    for (const [verifier, expected] of cases) {
      const opened = [];
      for (const list of [[entry("U-A1")], [entry("U-B1")], both()])
        opened.push((await open("job", list, verifier)) !== null);
      expect(opened).toEqual(expected);
    }
  });

  const claim = (limit: number, allowed: Buffer[] | null) =>
    asPrincipal(
      db.app,
      ["job_service", db.seed.jobService, "service:claim_jobs"],
      async () =>
        (
          await db.app.query("select api.claim_jobs($1, $2) as r", [
            JSON.stringify({ limit, lease_seconds: 60 }),
            allowed,
          ])
        ).rows[0].r.jobs.map((job: { job_id: string }) => job.job_id) as string[],
      "commit",
      null, // the scheduled handler is no person and needs no entry
    );
  const queue = async (actor: Actor, minutes: number, more: object = {}, account = actor.account) => {
    const { rows } = await db.admin.query(
      `insert into ops.job (tenant_id, kind, scope, due_at, account_id, grant_epoch, object_id, recurring)
       select $1, 'test', '{"purposes": []}', now() - make_interval(mins => $3), $2, x.epoch, x.object_id, coalesce(x.recurring, false)
       from jsonb_to_record($4) x (epoch bigint, object_id uuid, recurring boolean) returning job_id`,
      [actor.tenant, account, minutes, JSON.stringify({ epoch: 1, ...more })],
    );
    return rows[0].job_id as string;
  };

  it("of an account that is not listed stays as it is, and takes no place of a listed one", async () => {
    await db.admin.query("delete from ops.job");
    await db.admin.query("update access.tenant set grant_epoch = 7");
    const ofSource = await queue(owner(), 50, { object_id: binding, recurring: true });
    const stale = await queue(owner(), 40, { epoch: 3 });
    const ofMember = await queue(owner(), 35, { epoch: 7 }, source().account);
    const plain = await queue(owner(), 30, { epoch: 7 });
    const other = await queue(source(), 10, { epoch: 7 });
    const rows = async () =>
      (await db.admin.query("select * from ops.job where job_id <> $1 order by job_id", [other])).rows;
    const before = await rows();
    for (const list of [null, []]) expect(await claim(50, list)).toEqual([]);
    expect(await claim(1, [entry("U-B1")])).toEqual([other]);
    expect(await rows()).toEqual(before);
    // Without the other person only the job for them and the one of their source wait. The old job is set aside, as before.
    expect(await claim(50, [entry("U-A1")])).toEqual([plain]);
    const states = await db.admin.query("select job_id, state, attempt from ops.job where job_id = any ($1)", [
      [ofSource, ofMember, stale],
    ]);
    const stateOf = Object.fromEntries(states.rows.map((row) => [row.job_id, [row.state, row.attempt]]));
    expect(stateOf).toEqual({ [stale]: ["blocked", 0], [ofSource]: ["queued", 0], [ofMember]: ["queued", 0] });
    expect((await claim(50, both())).sort()).toEqual([ofSource, ofMember].sort());
  });
});

describe("the functions that make a credential", () => {
  const call = async (name: string, args: object, allowed: Buffer[] | null) =>
    (await db.app.query(`select ${name}($1, $2) as r`, [JSON.stringify(args), allowed])).rows[0].r;
  const signIn = (subject: string, allowed: Buffer[] | null, more: object = {}) =>
    call(
      "access.complete_sign_in",
      { issuer: ISSUER, subject, session: hex(), previous: null, zone: "UTC", locale: "en", currency: "CAD", ...more },
      allowed,
    );
  const everything = async () => {
    const counts: Record<string, unknown> = {};
    for (const table of ["access.account", "access.identity", "access.tenant", "access.session", "ops.audit_event"])
      counts[table] = (await db.admin.query(`select count(*)::int as n from ${table}`)).rows[0].n;
    return counts;
  };

  it("a sign-in of an account that is not listed stores nothing, also for an account that exists", async () => {
    const before = await everything();
    for (const subject of ["new", "U-A1"])
      for (const list of [null, [], [entry("U-B1")], [digestOf("https://second.test", "one")]])
        expect(await signIn(subject, list)).toEqual({ outcome: "not_listed" });
    expect(await everything()).toEqual(before);
  });
  it("a refused sign-in leaves the session of the browser alone", async () => {
    await signIn("new", [entry("U-B1")], { previous: who("U-B1").session.toString("hex") });
    expect(await open("user", [entry("U-B1")], who("U-B1").session)).not.toBeNull();
  });
  it("a listed account gets in, as the only condition", async () => {
    const list = [entry("U-B1"), entry("new")];
    expect(await signIn("new", list)).toEqual({ outcome: "signed_in", created: true });
    expect(await signIn("new", list)).toEqual({ outcome: "signed_in", created: false });
  });

  const common = { client_ref: "sim", resource: "https://aidar.test/mcp" };
  const approve = async () => {
    const approval = approvalOf();
    await asPrincipal(
      db.app,
      ["user", who("U-A1").session, "rest:decideConnection"],
      () => db.app.query("select api.approve_connection($1)", [JSON.stringify(approval)]),
      "commit",
    );
    const { code, redirect_uri, code_challenge } = approval;
    return { ...common, code, redirect_uri, code_challenge };
  };
  const tokens = () => ({ access: hex(), refresh: hex() });
  const works = async (access: string) => (await open("client", [entry("U-A1")], Buffer.from(access, "hex"))) !== null;
  const lines = async () =>
    (await db.admin.query("select count(*)::int as n from ops.audit_event where action like 'token_%'")).rows[0].n;

  it("a refused exchange leaves the code unused, and a refused refresh the token", async () => {
    const code = await approve();
    const first = tokens();
    const before = await lines();
    for (const list of [null, [], [entry("U-B1")]])
      expect(await call("access.exchange_code", { ...code, ...first }, list)).toEqual({ outcome: "invalid_grant" });
    expect(await lines()).toBe(before);
    expect(await call("access.exchange_code", { ...code, ...first }, [entry("U-A1")])).toMatchObject({
      outcome: "issued",
    });
    const next = { ...common, refresh: first.refresh, access: hex(), next: hex() };
    for (const list of [null, [], [entry("U-B1")]])
      expect(await call("access.rotate_refresh", next, list)).toEqual({ outcome: "invalid_grant" });
    expect(await works(first.access)).toBe(true);
    expect(await call("access.rotate_refresh", next, [entry("U-A1")])).toMatchObject({ outcome: "issued" });
    expect(await works(next.access)).toBe(true);
  });
  it("a second use ends no grant while the account is not listed, and ends it when it is", async () => {
    const code = await approve();
    const first = tokens();
    await call("access.exchange_code", { ...code, ...first }, [entry("U-A1")]);
    await call("access.exchange_code", { ...code, ...tokens() }, [entry("U-B1")]);
    expect(await works(first.access)).toBe(true);
    await call("access.exchange_code", { ...code, ...tokens() }, [entry("U-A1")]);
    expect(await works(first.access)).toBe(false);
  });
  it("a client ends its token without any entry", async () => {
    const code = await approve();
    const first = tokens();
    await call("access.exchange_code", { ...code, ...first }, [entry("U-A1")]);
    await db.app.query("select access.revoke_token($1)", [JSON.stringify({ token: first.refresh, client_ref: "sim" })]);
    expect(await works(first.access)).toBe(false);
  });
});

it("the credentials that are not a person's need no entry", async () => {
  const service = ["job_service", db.seed.jobService, "service:claim_jobs"] as [string, Buffer, string];
  const exporter = await db.connect("aidar_export");
  const recovery = ["export", db.seed.exportVerifier, "service:export"] as [string, Buffer, string];
  for (const list of [null, [], [entry("U-B1")]]) {
    expect(await asPrincipal(db.app, service, async (context) => context, "rollback", list)).toMatchObject({
      kind: "job_service",
    });
    expect(await asPrincipal(exporter, recovery, async (context) => context, "rollback", list)).toMatchObject({
      kind: "export",
    });
  }
});

it("no function with the former parameters is left, so no call can go without the list (N213)", async () => {
  const { rows } = await db.admin.query(
    `select p.pronamespace::regnamespace || '.' || p.proname as name, pg_get_function_arguments(p.oid) as takes from pg_proc p
     where p.proname in ('begin_request', 'resolve_credential', 'complete_sign_in', 'exchange_code', 'rotate_refresh', 'claim_jobs')
     order by 1`,
  );
  expect(rows.map((row) => row.name)).toEqual([
    "access.begin_request",
    "access.complete_sign_in",
    "access.exchange_code",
    "access.resolve_credential",
    "access.rotate_refresh",
    "api.claim_jobs",
    "ops.claim_jobs",
  ]);
  for (const { takes } of rows) expect(takes).toMatch(/p_allowed bytea\[\]( DEFAULT NULL::bytea\[\])?$/);
});
