// Step F-04, the access of an external AI client (Data Design 06 and 17, rows A-22 to A-26 of the architecture track):
// two lists of people, an answer that is given once, and a present access that ends only when its successor connects.
import { randomBytes, randomUUID } from "node:crypto";
import type pg from "pg";
import { describe, expect, it } from "vitest";
import { type Actor, grantHealth, put } from "./seed.ts";
import { approvalOf, asPrincipal, callListed, errorOf, grantClient, useDatabase } from "./suite.ts";

const db = useDatabase("clientgrant");
const who = (id: string) => db.seed.actors[id] as Actor;
const hex = () => randomBytes(32).toString("hex");
const S = { context: "aidar.context", search: "aidar.search", read: "aidar.health.read", add: "aidar.health.write" };

const call = async (client: pg.Client, name: string, args: object) =>
  (await client.query(`select ${name}($1) as result`, [JSON.stringify(args)])).rows[0].result;
const as = (route: string, name: string, args: object, person = who("U-A1"), client = db.app) =>
  asPrincipal(client, ["user", person.session, `rest:${route}`], () => call(client, name, args), "commit");

type Approval = ReturnType<typeof approvalOf>;
const decide = (approval: Approval, person?: Actor, client?: pg.Client) =>
  as("decideConnection", "api.approve_connection", approval, person, client);
const exchange = async (approval: Approval, client = db.app) => {
  const tokens = { access: hex(), refresh: hex() };
  const { code, redirect_uri, code_challenge, resource } = approval;
  const args = { code, redirect_uri, code_challenge, resource, client_ref: approval.client.ref, ...tokens };
  return { ...tokens, result: await callListed(client, "access.exchange_code", args) };
};
/** Allowed by the person, and connected by the client. */
const connect = async (more: object = {}, person?: Actor) => {
  const approval = approvalOf(more);
  expect(await decide(approval, person)).toEqual({ outcome: "approved" });
  const tokens = await exchange(approval);
  expect(tokens.result.outcome).toBe("issued");
  return { ...tokens, id: await grantOf(approval) };
};
const grantOf = async ({ request }: Approval): Promise<string> =>
  (
    await db.admin.query("select client_grant_id as id from access.client_request where request_digest = $1", [
      Buffer.from(request, "hex"),
    ])
  ).rows[0]?.id;
const opens = (access: string) =>
  asPrincipal(db.app, ["client", Buffer.from(access, "hex"), "mcp:get_context"], async (context) => context);
type Describe = { request?: string; ended?: boolean; asked?: string[]; client?: object };
const describeRequest = async (more: Describe = {}, person?: Actor) => {
  const { request, client, asked } = approvalOf();
  const args = { request, client, asked, ended: false, ...more };
  return (await as("describeConnection", "api.describe_connection", args, person)).data;
};
const list = async (person?: Actor) => (await as("listClients", "api.list_clients", {}, person)).data.clients;
const counts = async () =>
  (
    await db.admin.query(`select (select count(*)::int from access.client_grant) as grants,
      (select count(*)::int from access.client_request) as requests, (select count(*)::int from ops.receipt) as receipts,
      (select count(*)::int from access.client_token) as tokens`)
  ).rows[0];

describe("two lists of people", () => {
  it("reading one person and adding for another gives exactly that, for the client and in the list", async () => {
    const [self, managed] = [who("U-A1").self, db.seed.subjects["S-A3"] as string];
    await grantHealth(db.admin, who("U-A1"), who("U-A1"), managed, "health.write");
    const health = [
      { person: self, read: true, add: false },
      { person: managed, read: false, add: true },
    ];
    const { access, id } = await connect({ health });
    const context = await opens(access);
    expect(context).toMatchObject({ subjects: { "health.read": [self], "health.write": [managed] } });
    expect(context?.scopes).toEqual([S.context, S.read, S.add]);
    const listed = (await list()).find((one: { id: string }) => one.id === id);
    expect(listed.health).toEqual([
      { person: self, read: true, add: false },
      { person: managed, read: false, add: true },
    ]);
    expect(listed.scopes).toEqual([S.context, S.read, S.add]);
    // The reading list says nothing about writing, also on a write route.
    await asPrincipal(db.app, ["client", Buffer.from(access, "hex"), "mcp:submit_event"], async (write) =>
      expect(write).toMatchObject({ subjects: { "health.write": [managed] }, write_only: [managed] }),
    );
  });

  it("the table refuses a health scope without people, people without the scope, and a review without reading", async () => {
    const [actor, self] = [who("U-A1"), who("U-A1").self];
    const refused = async (scopes: string[], people: object) => {
      const failed = await grantClient(db.admin, actor, scopes, people).then(
        () => null,
        (error: { code: string }) => error.code,
      );
      return failed;
    };
    expect(await refused([S.context, S.read], {})).toBe("23514");
    expect(await refused([S.context, S.read], { add: [self] })).toBe("23514");
    expect(await refused([S.context], { read: [self] })).toBe("23514");
    expect(await refused([S.context], { add: [self] })).toBe("23514");
    expect(await refused([S.context, S.add], { read: [self] })).toBe("23514");
    expect(await refused([S.context, "aidar.review"], {})).toBe("23514");
    expect(await refused([S.context, "aidar.review", S.add], { add: [self] })).toBe("23514");
    expect(await refused([S.context, "aidar.review", S.read], { read: [self] })).toBeNull();
  });

  it("a grant is never changed: the owner of the functions may only connect, use and end it", async () => {
    const { rows } = await db.admin.query(
      `select a.attname::text as name from pg_attribute a where a.attrelid = 'access.client_grant'::regclass
         and a.attnum > 0 and not a.attisdropped and has_column_privilege('aidar_ctx', a.attrelid, a.attnum, 'UPDATE') order by 1`,
    );
    expect(rows.map((row) => row.name)).toEqual(["connected_at", "last_used_at", "revoked_at"]);
  });
});

describe("the answer of a person", () => {
  it.each([
    ["without the basic scope", () => ({ scopes: [S.search] }), ["scopes"], "issue.missing"],
    [
      "with a scope outside the request",
      () => ({ scopes: [S.context, "aidar.intake"] }),
      ["scopes", 1],
      "issue.not_allowed",
    ],
    [
      "with reading that was not asked for",
      () => ({ asked: [S.context, S.add], health: [{ person: who("U-A1").self, read: true, add: false }] }),
      ["health", 0, "read"],
      "issue.not_allowed",
    ],
    [
      "with adding that was not asked for",
      () => ({ asked: [S.context, S.read], health: [{ person: who("U-A1").self, read: true, add: true }] }),
      ["health", 0, "add"],
      "issue.not_allowed",
    ],
    [
      "with a review and nobody to read",
      () => ({
        asked: [S.context, "aidar.review", S.read, S.add],
        scopes: [S.context, "aidar.review"],
        health: [{ person: who("U-A1").self, read: false, add: true }],
      }),
      ["health"],
      "issue.missing",
    ],
    [
      "with one person twice",
      () => {
        const one = { person: who("U-A1").self, read: true, add: false };
        return { health: [one, { ...one, add: true }] };
      },
      ["health", 1, "person"],
      "issue.not_allowed",
    ],
    ["that names an access that does not exist", () => ({ replaces: randomUUID() }), ["replaces"], "issue.not_allowed"],
  ])("%s is INVALID and leaves nothing", async (_name, more, path, reason) => {
    const before = await counts();
    const approval = approvalOf(more());
    expect(await decide(approval)).toEqual({ outcome: "invalid", issues: [{ path, reason }] });
    expect(await counts()).toEqual(before);
    // The request is not used up: the person can still answer it.
    expect(await decide(approvalOf({ request: approval.request }))).toEqual({ outcome: "approved" });
  });

  it("cannot give a health right that the person does not hold now", async () => {
    const [own, relative, foreign] = [who("U-A1").self, db.seed.subjects["S-A4"], who("U-B1").self];
    const outcome = async (...health: object[]) => (await decide(approvalOf({ health }))).outcome;
    expect(await outcome({ person: own, read: true, add: true })).toBe("approved");
    const before = await counts();
    expect(await outcome({ person: own, read: true, add: false }, { person: relative, read: true, add: false })).toBe(
      "denied",
    );
    expect(await outcome({ person: foreign, read: false, add: true })).toBe("denied");
    expect(await outcome({ person: randomUUID(), read: true, add: false })).toBe("denied");
    expect(await counts()).toEqual(before);
  });

  it("a person with both switches off is not part of the access", async () => {
    const { id } = await connect({ health: [{ person: who("U-A1").self, read: false, add: false }] });
    expect((await list()).find((one: { id: string }) => one.id === id)).toMatchObject({
      scopes: [S.context],
      health: [],
    });
  });

  it("is given once: a second answer is refused, whatever it says and whoever sends it", async () => {
    const first = approvalOf();
    expect(await decide(first)).toEqual({ outcome: "approved" });
    const before = await counts();
    const answered = { outcome: "invalid", issues: [{ path: ["request"], reason: "issue.request_answered" }] };
    const { request } = first;
    expect(await decide(approvalOf({ request }))).toEqual(answered);
    expect(await decide(approvalOf({ request, decision: "refuse" }))).toEqual(answered);
    expect(await decide(approvalOf({ request }), who("U-B1"))).toEqual(answered);
    expect(await counts()).toEqual(before);
  });

  it("two answers at the same moment, from two accounts, leave one", async () => {
    const { request } = approvalOf();
    const clients = [await db.connect("aidar_app"), await db.connect("aidar_app")];
    const answers = await Promise.all([
      decide(approvalOf({ request }), who("U-A1"), clients[0]),
      decide(approvalOf({ request, decision: "refuse" }), who("U-B1"), clients[1]),
    ]);
    expect(answers.filter((one) => one.outcome === "invalid")).toHaveLength(1);
    const { rows } = await db.admin.query("select answer from access.client_request where request_digest = $1", [
      Buffer.from(request, "hex"),
    ]);
    expect(rows).toHaveLength(1);
  });

  it("sent again with the same key it is the same answer, with a new code until one was used", async () => {
    const approval = approvalOf();
    await decide(approval);
    const before = await counts();
    const again = { ...approval, code: hex() };
    expect(await decide(again)).toEqual({ outcome: "approved" });
    expect(await counts()).toEqual({ ...before, tokens: before.tokens + 1 });
    expect((await exchange(again)).result.outcome).toBe("issued");
    expect(await decide({ ...approval, code: hex() })).toEqual({
      outcome: "invalid",
      issues: [{ path: ["request"], reason: "issue.request_answered" }],
    });
    expect(await decide({ ...approval, fingerprint: hex() })).toEqual({ outcome: "conflict_key" });
  });

  it("a refusal is an answer too: it can be repeated, and it creates no access", async () => {
    const refusal = approvalOf({ decision: "refuse", scopes: undefined, health: undefined, code: undefined });
    const before = await counts();
    expect(await decide(refusal)).toEqual({ outcome: "refused" });
    expect(await decide(refusal)).toEqual({ outcome: "refused" });
    expect(await counts()).toEqual({ ...before, requests: before.requests + 1, receipts: before.receipts + 1 });
    expect(await grantOf(refusal)).toBeNull();
  });

  it("leaves an audit line, and neither it nor the receipt holds the code, the address or the request", async () => {
    const approval = approvalOf({ redirect_uri: "https://client.test/cb?secret=1" });
    await decide(approval);
    await exchange(approval);
    await decide(approvalOf({ decision: "refuse" }));
    const lines = async (where: string, value: unknown) => {
      const text = `select action, principal_kind, object_kind, outcome from ops.audit_event where ${where} and action like 'client_%'`;
      const { rows } = await db.admin.query(`${text} order by action`, [value]);
      return rows.map((row) => Object.values(row).join(" "));
    };
    expect(await lines("object_id = $1", await grantOf(approval))).toEqual([
      "client_allowed user client_grant committed",
      "client_connected client client_grant committed",
    ]);
    expect(await lines("object_id is null and tenant_id = $1", who("U-A1").tenant)).toContain(
      "client_refused user client_request committed",
    );
    const stored = await db.admin.query(`select to_jsonb(r)::text as row from ops.receipt r
      union all select to_jsonb(a)::text from ops.audit_event a union all select to_jsonb(c)::text from access.consent_event c`);
    const text = stored.rows.map((row) => row.row).join("\n");
    for (const secret of ["secret=1", "client.test/cb", approval.code, approval.request])
      expect(text).not.toContain(secret);
  });

  it("the record of answered requests keeps one day", async () => {
    const [old, fresh] = [approvalOf(), approvalOf()];
    await decide(old);
    await decide(fresh);
    await db.admin.query(
      "update access.client_request set answered_at = answered_at - interval '25 hours' where request_digest = $1",
      [Buffer.from(old.request, "hex")],
    );
    await decide(approvalOf());
    expect([await grantOf(old), typeof (await grantOf(fresh))]).toEqual([undefined, "string"]);
  });
});

describe("the page that asks", () => {
  it("shows the account, and only people whose health rights it holds, one right at a time", async () => {
    const [a1, a3] = [who("U-A1").self, db.seed.subjects["S-A3"] as string];
    const open = await describeRequest({ asked: [S.context, S.read] });
    expect(open).toMatchObject({ state: "open", account: { id: who("U-A1").account } });
    const rights = (data: typeof open) =>
      data.people.map((one: { person: { id: string }; may_give_read: boolean; may_give_add: boolean }) => [
        one.person.id,
        one.may_give_read,
        one.may_give_add,
      ]);
    expect(rights(open)).toEqual([
      [a1, true, false],
      [a3, true, false],
    ]);
    expect(rights(await describeRequest({ asked: [S.context, S.read, S.add] }))[0]).toEqual([a1, true, true]);
    expect((await describeRequest({ asked: [S.context, S.search] })).people).toEqual([]);
    expect(JSON.stringify(open)).not.toContain(db.seed.subjects["S-A4"]);
    expect(JSON.stringify(open)).not.toContain(who("U-A2").self);
  });

  it("knows an answered request for its own account only, and an ended one", async () => {
    const approval = approvalOf();
    await decide(approval);
    const { request } = approval;
    const answered = { state: "answered", answer: "approved", answered_at: expect.any(String) };
    expect(await describeRequest({ request })).toEqual(answered);
    expect(await describeRequest({ request, ended: true })).toEqual(answered);
    expect(await describeRequest({ request }, who("U-B1"))).toEqual({ state: "ended" });
    expect(await describeRequest({ ended: true })).toEqual({ state: "ended" });
    const refusal = approvalOf({ decision: "refuse" });
    await decide(refusal);
    expect(await describeRequest({ request: refusal.request })).toMatchObject({ state: "answered", answer: "refused" });
  });

  it("shows the present access of the same client, and whether it may be carried over", async () => {
    const self = who("U-A1").self;
    const client = { ...approvalOf().client, ref: "present-client" };
    const { id } = await connect({ client, health: [{ person: self, read: true, add: false }] });
    const waiting = approvalOf({ client });
    await decide(waiting);
    const present = async (asking: object, person?: Actor) =>
      (await describeRequest({ client: { ...client, ...asking } }, person)).present;
    const shown = {
      id,
      connected_at: expect.any(String),
      last_used_at: null,
      scopes: [S.context, S.read],
      health: [{ person: self, read: true, add: false }],
      may_carry_over: true,
    };
    expect(await present({})).toEqual([shown]);
    expect(await present({ only_this_device: true })).toEqual([{ ...shown, may_carry_over: false }]);
    expect(await present({ identified_by: "self_registered" })).toEqual([{ ...shown, may_carry_over: false }]);
    expect(await present({ ref: "another-client" })).toEqual([]);
    expect(await present({}, who("U-B1"))).toEqual([]);
  });
});

describe("more access for a client that is connected", () => {
  const client = () => ({ ...approvalOf().client, ref: `client-${randomUUID()}` });

  it("ends the present access with the exchange, not before, and says why", async () => {
    const asking = client();
    const old = await connect({ client: asking });
    const refusal = approvalOf({ client: asking, decision: "refuse" });
    await decide(refusal);
    expect(await opens(old.access)).not.toBeNull();
    const unused = approvalOf({ client: asking, replaces: old.id });
    await decide(unused);
    expect(await opens(old.access)).not.toBeNull();
    // A second waiting addition to the same access. Only one of the two can take its place.
    const more = approvalOf({ client: asking, scopes: [S.context, S.search], replaces: old.id });
    await decide(more);
    const next = await exchange(more);
    expect(next.result).toEqual({ outcome: "issued", scopes: [S.context, S.search] });
    expect([await opens(old.access), (await opens(next.access))?.scopes]).toEqual([null, [S.context, S.search]]);
    expect((await exchange(unused)).result).toEqual({ outcome: "invalid_grant" });
    const { rows } = await db.admin.query(
      "select action, reason from access.consent_event where client_grant_id = $1 order by occurred_at, action",
      [old.id],
    );
    expect(rows).toEqual([
      { action: "granted", reason: null },
      { action: "revoked", reason: "replaced" },
    ]);
    const listed = (await list()).map((one: { id: string }) => one.id);
    expect([listed.includes(old.id), listed.includes(await grantOf(more))]).toEqual([false, true]);
  });

  it("may keep what the present access holds, also when the client did not ask for it again", async () => {
    const [asking, self] = [client(), who("U-A1").self];
    const health = [{ person: self, read: true, add: false }];
    const old = await connect({ client: asking, scopes: [S.context, S.search], health });
    const asked = [S.context, "aidar.events.write"];
    const whole = { client: asking, asked, scopes: [S.context, S.search, "aidar.events.write"], health };
    expect((await decide(approvalOf(whole))).outcome).toBe("invalid");
    const wider = { ...whole, health: [{ person: self, read: true, add: true }], replaces: old.id };
    expect(await decide(approvalOf(wider))).toMatchObject({ issues: [{ path: ["health", 0, "add"] }] });
    const next = await connect({ ...whole, replaces: old.id });
    expect((await opens(next.access))?.subjects).toEqual({ "health.read": [self], "health.write": [] });
  });

  it("ends with the present access when the person takes that away first", async () => {
    const asking = client();
    const old = await connect({ client: asking });
    const more = approvalOf({ client: asking, replaces: old.id });
    await decide(more);
    const revoke = { request_key: randomUUID(), fingerprint: hex(), id: old.id };
    expect((await as("revokeClient", "api.revoke_client", revoke)).outcome).toBe("revoked");
    expect((await exchange(more)).result).toEqual({ outcome: "invalid_grant" });
    expect((await decide(approvalOf({ client: asking, replaces: old.id }))).outcome).toBe("invalid");
  });

  it("at the same moment as the end of the present access, no order leaves the addition alive alone", async () => {
    for (let round = 0; round < 6; round++) {
      const asking = client();
      const old = await connect({ client: asking });
      const more = approvalOf({ client: asking, replaces: old.id });
      const revoke = { request_key: randomUUID(), fingerprint: hex(), id: old.id };
      const [one, two] = [await db.connect("aidar_app"), await db.connect("aidar_app")];
      await Promise.all([
        as("revokeClient", "api.revoke_client", revoke, who("U-A1"), one),
        decide(more, who("U-A1"), two),
      ]);
      expect((await exchange(more)).result).toEqual({ outcome: "invalid_grant" });
    }
  });

  it.each([
    ["a client that registered itself", { identified_by: "self_registered", address: null }],
    ["a program on this device", { only_this_device: true, redirect_host: "127.0.0.1" }],
  ])("%s carries nothing over", async (_name, change) => {
    const asking = { ...client(), ...change };
    const old = await connect({ client: asking });
    const refused = { outcome: "invalid", issues: [{ path: ["replaces"], reason: "issue.not_allowed" }] };
    expect(await decide(approvalOf({ client: asking, replaces: old.id }))).toEqual(refused);
    // Also not when only the present access was given that way.
    const trusted = { ...asking, ...approvalOf().client, ref: asking.ref };
    expect(await decide(approvalOf({ client: trusted, replaces: old.id }))).toEqual(refused);
    const beside = await connect({ client: asking, scopes: [S.context, S.search] });
    expect([await opens(old.access), await opens(beside.access)]).not.toContain(null);
  });

  it("another person, another client and an access that never connected cannot be named", async () => {
    const asking = client();
    const old = await connect({ client: asking });
    const waiting = approvalOf({ client: asking });
    await decide(waiting);
    const refused = { outcome: "invalid", issues: [{ path: ["replaces"], reason: "issue.not_allowed" }] };
    expect(await decide(approvalOf({ client: asking, replaces: old.id }), who("U-B1"))).toEqual(refused);
    expect(await decide(approvalOf({ replaces: old.id }))).toEqual(refused);
    expect(await decide(approvalOf({ client: asking, replaces: await grantOf(waiting) }))).toEqual(refused);
  });
});

it("the list of a person holds no access that another member of the same workspace gave", async () => {
  const [a, b] = [who("U-A1"), who("U-B1")];
  await put(db.admin, "access.membership", { tenant_id: a.tenant, account_id: b.account, role: "owner" });
  const { id } = await grantClient(db.admin, { tenant: a.tenant, account: b.account }, [S.context]);
  expect((await list()).map((one: { id: string }) => one.id)).not.toContain(id);
  const present = (await describeRequest()).present.map((one: { id: string }) => one.id);
  expect(present).not.toContain(id);
});

describe("an access whose code was never used", () => {
  it("opens nothing, even if a token for it existed", async () => {
    const { id, verifier } = await grantClient(db.admin, who("U-A1"), [S.context]);
    expect(await opens(verifier.toString("hex"))).toMatchObject({ client: id });
    await db.admin.query("update access.client_grant set connected_at = null where client_grant_id = $1", [id]);
    expect(await opens(verifier.toString("hex"))).toBeNull();
  });
  it("is in no list, gives nothing, and ends when its code has ended", async () => {
    const person = who("U-B1");
    const approval = approvalOf();
    await decide(approval, person);
    const id = await grantOf(approval);
    expect((await list(person)).map((one: { id: string }) => one.id)).not.toContain(id);
    const revoke = { request_key: randomUUID(), fingerprint: hex(), id };
    expect(await as("revokeClient", "api.revoke_client", revoke, person)).toEqual({ outcome: "not_found" });
    const state = async () => {
      const { rows } = await db.admin.query(
        `select g.revoked_at is not null as ended, (select reason from access.consent_event c
           where c.client_grant_id = g.client_grant_id and c.action = 'revoked') as reason
         from access.client_grant g where client_grant_id = $1`,
        [id],
      );
      return rows[0];
    };
    await decide(approvalOf(), person);
    expect(await state()).toEqual({ ended: false, reason: null });
    await db.admin.query(
      "update access.client_grant set created_at = created_at - interval '11 minutes' where client_grant_id = $1",
      [id],
    );
    await decide(approvalOf(), person);
    expect((await state()).ended).toBe(false); // its code still lives
    await db.admin.query("update access.client_token set expires_at = now() where client_grant_id = $1", [id]);
    await decide(approvalOf(), person);
    expect(await state()).toEqual({ ended: true, reason: "never_connected" });
  });

  it("does not become the one that writes for a function before it connects", async () => {
    const writer = async () =>
      (
        await db.admin.query(
          "select client_grant_id as id from access.writer_role where tenant_id = $1 and function = 'mail_event'",
          [who("U-B1").tenant],
        )
      ).rows[0]?.id;
    const approval = approvalOf({ scopes: [S.context, "aidar.events.write"] });
    await decide(approval, who("U-B1"));
    expect(await writer()).toBeUndefined();
    await exchange(approval);
    expect(await writer()).toBe(await grantOf(approval));
    const more = { scopes: [S.context, "aidar.events.write", S.search], replaces: await grantOf(approval) };
    const next = await connect(more, who("U-B1"));
    expect(await writer()).toBe(next.id);
  });
});

it("the runtime role reaches no answered request", async () => {
  await asPrincipal(db.app, ["user", who("U-A1").session, "rest:getSession"], async () =>
    expect(await errorOf(db.app, "select * from access.client_request")).toBe("42501"),
  );
});
