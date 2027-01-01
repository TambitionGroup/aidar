// PA-03: the rules that a person gives the assistants, and the limits of a monitor (Data Design 14, Saving a rule).
import { randomBytes, randomUUID } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { editionOf, framed } from "./brief-input.ts";
import { seedMorning } from "./day-seed.ts";
import { type Actor, grantHealth, idOf, put, verifierOf } from "./seed.ts";
import { callApi, connectClient, keepSessions, useDatabase } from "./suite.ts";

const db = useDatabase("rules");
const DAY = "2027-02-12";
const NOW = `${DAY}T12:00:00-05:00`;
const ADDRESS = "https://example.org/values/sample";
let a: Actor;
let child: string;
let member: Buffer;
let author: Buffer;
let plain: Buffer;
const id = (name: string) => idOf(a.tenant, name);

// biome-ignore lint/suspicious/noExplicitAny: the shape of an answer is compared with the contract in the L3 suite.
type Any = any;
const write = (operation: string, name: string, input: object, more: object = {}, session = a.session, now = NOW) => {
  const body = { request_key: randomUUID(), ...input };
  const sent = { ...framed(body), ...body, ...more };
  return callApi<Any>(db.app, ["user", session, `rest:${operation}`], name, sent, { now, mode: "write" });
};
const create = (input: object, session?: Buffer, now?: string) =>
  write("createRule", "api.create_rule", { scope: { kind: "everything" }, ...input }, {}, session, now);
const change = (id: string, expected_version: number, input: object, session?: Buffer) =>
  write("changeRule", "api.change_rule", { expected_version, ...input }, { id }, session);
const decide = (
  id: string,
  expected_version: number,
  decision: string,
  more: object = {},
  session?: Buffer,
  now?: string,
) => write("decideRule", "api.decide_rule", { expected_version, decision, ...more }, { id }, session, now);
const list = async (session = a.session): Promise<Any> =>
  (await callApi<Any>(db.app, ["user", session, "rest:listRules"], "api.list_rules", {}, { now: NOW })).data;
const rule = async (id: string, session = a.session): Promise<Any> =>
  (await list(session)).rules.find((r: Any) => r.rule_id === id);
const given = async (client: Buffer): Promise<Any> =>
  (await callApi<Any>(db.app, ["client", client, "mcp:get_context"], "api.get_context", {}, { now: NOW })).data;
const stored = async (table = "ops.rules") =>
  (await db.admin.query(`select count(*)::int as n from ${table}`)).rows[0].n as number;

const term = (value: string | null, more: object = {}) => ({
  ...{ value, unit: "points", source: "Sample term sheet", checked_on: "2027-01-15", ...more },
});
const measured = { key: "value", name: "Sample value", unit: "points", source_address: ADDRESS };
async function monitor(limits: object[] = [], more: object = {}): Promise<string> {
  const rule_id = randomUUID();
  const made = { type: "financial_product", name: "Sample product", items: [measured], limits };
  await put(db.admin, "ops.rules", {
    ...{ tenant_id: a.tenant, rule_id, kind: "monitor", rule_text: "Watch the sample product", monitor: made },
    ...{ status: "active", activated_by: a.account, activated_at: "2027-01-15T09:00:00-05:00", ...more },
  });
  return rule_id;
}
const limit = (key: string, at: object | null, band: object | null) => ({
  ...{ key, item: "value", side: "lower", limit: at, close_band: band },
});

beforeAll(async () => {
  a = db.seed.actors["U-A1"] as Actor;
  const b = db.seed.actors["U-B1"] as Actor;
  child = db.seed.subjects["S-A3"] as string;
  await seedMorning(db.admin, { "WS-A": a, "WS-B": b }, 2);
  await keepSessions(db.admin);
  author = await connectClient(
    db.admin,
    a,
    ["aidar.context", "aidar.search", "aidar.brief.write", "aidar.health.read"],
    {
      read: [a.self],
    },
  );
  plain = await connectClient(db.admin, a, ["aidar.context"]);
  // Another member of the workspace, who may read and add health data of the child and is not the owner.
  member = verifierOf(randomBytes(32));
  await put(db.admin, "access.membership", { tenant_id: a.tenant, account_id: b.account, role: "editor" });
  await put(db.admin, "access.subject", {
    ...{ tenant_id: a.tenant, subject_id: id("member"), kind: "self", display_alias: "Second Member" },
    managed_by_account_id: b.account,
  });
  await db.admin.query(
    `insert into access.session (tenant_id, session_id, account_id, verifier, idle_expires_at, absolute_expires_at)
     values ($1, gen_random_uuid(), $2, $3, '2030-01-01Z', '2030-01-01Z')`,
    [a.tenant, b.account, member],
  );
  for (const purpose of ["health.read", "health.write"] as const)
    await grantHealth(db.admin, a, { ...b, tenant: a.tenant }, child, purpose);
});
beforeEach(async () => {
  for (const table of ["report.monitor_result", "ops.rules", "ops.local_rules", "ops.version_history"])
    await db.admin.query(`delete from ${table}`);
});

describe("a new rule", () => {
  it("is proposed, and reaches an assistant only once the owner activated it", async () => {
    const made = await create({
      what: "Name the amount before the date.",
      scope: { kind: "service", service: "SVC-03" },
    });
    expect(made).toMatchObject({ outcome: "committed", data: { row_version: 1, status: "proposed" } });
    const { rule_id } = made.data;
    expect(await rule(rule_id)).toMatchObject({
      ...{ kind: "rule", words: "Name the amount before the date.", scope: { kind: "service", service: "SVC-03" } },
      ...{ status: "proposed", implemented: true, concerns_health_of: null, dated_on: DAY, activated_at: null },
      ...{ given_to_assistants: false, may_change: true, may_activate: true, monitor: null, revisions: [] },
    });
    expect(await given(plain)).toMatchObject({ rules: [], rules_left_out: 0 });
    expect(await decide(rule_id, 1, "activate")).toMatchObject({ data: { row_version: 2, status: "active" } });
    expect((await given(plain)).rules).toEqual([
      {
        ...{ rule_id, row_version: 2, concerns_health_of: null, scope: { kind: "service", service: "SVC-03" } },
        ...{ words: "Name the amount before the date.", activated_at: expect.any(String), activated_by: null },
      },
    ]);
    expect(await rule(rule_id)).toMatchObject({
      ...{ status: "active", given_to_assistants: true, may_activate: false },
      revisions: [{ row_version: 1, status: "proposed", words: "Name the amount before the date.", reason: null }],
    });
  });
  it("can be activated in the same step", async () => {
    const { data } = await create({ what: "Short sentences.", activate: true });
    expect(data).toMatchObject({ row_version: 1, status: "active" });
    expect((await given(plain)).rules).toHaveLength(1);
  });
  it("takes a source that the person has, and no other", async () => {
    const source = id("SRC-A-GMAIL");
    const { data } = await create({ what: "Receipts only.", scope: { kind: "source", source } });
    expect(await rule(data.rule_id)).toMatchObject({ scope: { kind: "source", source } });
    const foreign = idOf((db.seed.actors["U-B1"] as Actor).tenant, "SRC-B-GMAIL");
    for (const other of [randomUUID(), foreign])
      expect(await create({ what: "x", scope: { kind: "source", source: other } })).toEqual({ outcome: "not_found" });
  });
  it("gives the first answer again for the same request, and refuses another one under its key", async () => {
    const body = { what: "Once.", request_key: randomUUID() };
    const first = await create(body);
    expect(await create(body)).toEqual({ outcome: "replay", data: first.data });
    expect(await create({ ...body, what: "Twice." })).toEqual({ outcome: "conflict_key" });
    expect(await stored()).toBe(1);
  });
});

describe("who may save and decide", () => {
  it("is the owner for a general rule, and nobody else", async () => {
    const { data } = await create({ what: "A rule of the owner." });
    expect(await decide(data.rule_id, 1, "activate", {}, member)).toEqual({ outcome: "not_found" });
    expect(await create({ what: "x", activate: true }, member)).toEqual({ outcome: "denied" });
    expect(await stored()).toBe(1);
  });
  it("is a person with both rights for a rule about somebody's health", async () => {
    const made = await create({ what: "Compare with the last result.", concerns_health_of: child, activate: true });
    const { rule_id } = made.data;
    expect(await stored()).toBe(0);
    expect(await rule(rule_id)).toMatchObject({ concerns_health_of: child, status: "active", may_change: true });
    // The author may read only the owner's own health data, and the plain client none.
    for (const client of [author, plain]) expect((await given(client)).rules).toEqual([]);
    await db.admin.query(
      `update access.grant set state = 'revoked' where tenant_id = $1 and grantee_account_id = $2 and subject_id = $3 and purpose = 'health.write'`,
      [...[a.tenant, a.account, child]],
    );
    expect(await rule(rule_id)).toMatchObject({ may_change: false, may_activate: false });
    expect(await decide(rule_id, 1, "pause")).toEqual({ outcome: "denied" });
    expect(await create({ what: "x", concerns_health_of: child })).toEqual({ outcome: "denied" });
    await grantHealth(db.admin, a, a, child, "health.write");
    expect(await decide(rule_id, 1, "pause")).toMatchObject({ data: { row_version: 2, status: "paused" } });
  });
  it("is nobody who may add to the health data and not read it", async () => {
    const { data } = await create({ what: "Compare with the last result.", concerns_health_of: child, activate: true });
    const ended = `update access.grant set state = 'revoked'
      where tenant_id = $1 and grantee_account_id = $2 and subject_id = $3 and purpose = 'health.read' and state = 'active'`;
    await db.admin.query(ended, [a.tenant, a.account, child]);
    expect(await rule(data.rule_id)).toBeUndefined();
    for (const version of [1, 7]) {
      expect(await decide(data.rule_id, version, "pause")).toEqual({ outcome: "not_found" });
      expect(await change(data.rule_id, version, { what: "x" })).toEqual({ outcome: "not_found" });
    }
    expect(await create({ what: "x", concerns_health_of: child })).toEqual({ outcome: "denied" });
    await grantHealth(db.admin, a, a, child, "health.read");
    expect(await rule(data.rule_id)).toMatchObject({ row_version: 1, status: "active" });
  });
  it("shows the name of another person who activated a rule", async () => {
    const { data } = await create({ what: "From the owner.", concerns_health_of: a.self, activate: true });
    const other = (db.seed.actors["U-B1"] as Actor).account;
    await db.admin.query("update ops.local_rules set activated_by = $1", [other]);
    expect((await rule(data.rule_id)).activated_by).toBe("Second Member");
    expect((await given(author)).rules).toMatchObject([{ concerns_health_of: a.self, activated_by: "Second Member" }]);
  });
  it("is no client and no job", async () => {
    const { data } = await create({ what: "Text." });
    await expect(
      callApi(
        db.app,
        ["client", plain, "mcp:get_context"],
        "api.decide_rule",
        { id: data.rule_id },
        { now: NOW, mode: "write" },
      ),
    ).rejects.toThrow("route not served");
  });
});

describe("the next version", () => {
  it("keeps the one before unchanged, with the reason", async () => {
    const { data } = await create({ what: "Old words.", activate: true });
    const changed = await change(data.rule_id, 1, { what: "New words.", reason: "Clearer" });
    expect(changed).toMatchObject({ outcome: "committed", data: { row_version: 2, status: "active" } });
    expect(await rule(data.rule_id)).toMatchObject({
      ...{ words: "New words.", scope: { kind: "everything" }, status: "active", row_version: 2 },
      revisions: [{ row_version: 1, words: "Old words.", status: "active", reason: "Clearer" }],
    });
    expect((await given(plain)).rules).toMatchObject([{ row_version: 2, words: "New words." }]);
  });
  it("carries the name of who changed an active rule", async () => {
    const { data } = await create({ what: "Words of the other member.", activate: true });
    await db.admin.query("update ops.rules set activated_by = $1", [(db.seed.actors["U-B1"] as Actor).account]);
    expect((await rule(data.rule_id)).activated_by).toBe("Second Member");
    await change(data.rule_id, 1, { what: "My words." });
    expect((await rule(data.rule_id)).activated_by).toBeNull();
  });
  it("leaves a trace of who saved, changed and decided", async () => {
    const { data } = await create({ what: "Text." });
    await change(data.rule_id, 1, { what: "Other text." });
    await decide(data.rule_id, 2, "activate");
    const { rows } = await db.admin.query(
      "select action, outcome, actor from ops.audit_event where object_id = $1 order by occurred_at, action",
      [data.rule_id],
    );
    const actions = rows.map((row) => row.action).sort();
    expect(actions).toEqual(["change_rule", "create_rule", "decide_rule"]);
    expect(new Set(rows.map((row) => `${row.outcome} ${row.actor}`))).toEqual(new Set([`committed ${a.account}`]));
  });
  it("names the present version when another one was meant", async () => {
    const { data } = await create({ what: "Text." });
    await change(data.rule_id, 1, { what: "Other text." });
    for (const answer of [await change(data.rule_id, 1, { what: "Third" }), await decide(data.rule_id, 1, "activate")])
      expect(answer).toEqual({
        ...{
          outcome: "stale_version",
          current: { row_version: 2, fields: { words: "Other text.", state: "proposed" } },
        },
      });
    expect((await rule(data.rule_id)).words).toBe("Other text.");
  });
  it("of an inherited rule keeps its own words for the scope", async () => {
    const rule_id = randomUUID();
    await put(db.admin, "ops.rules", {
      ...{ tenant_id: a.tenant, rule_id, kind: "answered_question", rule_text: "Inherited", scope: "Only in spring" },
    });
    expect((await rule(rule_id)).scope).toEqual({ kind: "words", words: "Only in spring" });
    await change(rule_id, 1, { what: "Changed" });
    expect(await rule(rule_id)).toMatchObject({ words: "Changed", scope: { kind: "words" } });
  });
});

describe("a decision", () => {
  it("ends a rule for good", async () => {
    const { data } = await create({ what: "Text.", activate: true });
    expect(await decide(data.rule_id, 1, "retire", { reason: "Done" })).toMatchObject({
      data: { row_version: 2, status: "ended" },
    });
    expect(await rule(data.rule_id)).toMatchObject({
      ...{ status: "ended", retired_on: DAY, may_change: false, may_activate: false, given_to_assistants: false },
    });
    expect((await given(plain)).rules).toEqual([]);
    const ended = (path: string) => ({ outcome: "invalid", issues: [{ path: [path], reason: "issue.rule_ended" }] });
    expect(await decide(data.rule_id, 2, "activate")).toEqual(ended("decision"));
    expect(await change(data.rule_id, 2, { what: "x" })).toEqual(ended("expected_version"));
  });
  it("rejects only what is proposed", async () => {
    const proposed = (await create({ what: "One." })).data.rule_id;
    const active = (await create({ what: "Two.", activate: true })).data.rule_id;
    expect(await decide(proposed, 1, "reject")).toMatchObject({ data: { status: "ended" } });
    expect(await decide(active, 1, "reject")).toEqual({
      ...{ outcome: "invalid", issues: [{ path: ["decision"], reason: "issue.not_proposed" }] },
    });
  });
  it("pauses and resumes", async () => {
    const { data } = await create({ what: "Text.", activate: true });
    expect(await decide(data.rule_id, 1, "pause")).toMatchObject({ data: { row_version: 2, status: "paused" } });
    expect((await given(plain)).rules).toEqual([]);
    expect(await rule(data.rule_id)).toMatchObject({ status: "paused", may_activate: true });
    expect(await decide(data.rule_id, 2, "activate")).toMatchObject({ data: { row_version: 3, status: "active" } });
  });
  it("changes nothing when the rule is so already", async () => {
    const { data } = await create({ what: "Text.", activate: true });
    expect(await decide(data.rule_id, 1, "activate")).toMatchObject({ data: { row_version: 1, status: "active" } });
    expect((await rule(data.rule_id)).revisions).toEqual([]);
  });
  it("cannot activate what Aidar has no function for", async () => {
    const rule_id = randomUUID();
    const row = { tenant_id: a.tenant, rule_id, kind: "live_requirement", rule_text: "Hand over", implemented: false };
    await put(db.admin, "ops.rules", row);
    expect(await rule(rule_id)).toMatchObject({ implemented: false, may_activate: false });
    expect(await decide(rule_id, 1, "activate")).toEqual({ outcome: "capability_blocked" });
    expect(await decide(rule_id, 1, "pause")).toMatchObject({ data: { status: "paused" } });
  });
  it("stops at fifty active rules, for the general ones and for each person apart", async () => {
    for (let n = 0; n < 50; n++)
      await create(
        { what: `Rule ${n}`, activate: true },
        undefined,
        `2027-02-11T09:00:${n + 10 > 59 ? "59" : n + 10}-05:00`,
      );
    const full = { outcome: "invalid", issues: [{ path: ["activate"], reason: "issue.too_many_rules" }] };
    expect(await create({ what: "One more", activate: true })).toEqual(full);
    const waits = (await create({ what: "One more" })).data.rule_id;
    expect(await decide(waits, 1, "activate")).toEqual({
      ...full,
      issues: [{ path: ["decision"], reason: "issue.too_many_rules" }],
    });
    expect(await create({ what: "About health", concerns_health_of: a.self, activate: true })).toMatchObject({
      outcome: "committed",
    });
    // More can come only by a transfer. The oldest fifty are given, and the page says which are not.
    const rule_id = randomUUID();
    await put(db.admin, "ops.rules", {
      ...{ tenant_id: a.tenant, rule_id, kind: "rule", rule_text: "Loaded", status: "active", activated_by: a.account },
      activated_at: "2027-02-11T20:00:00-05:00",
    });
    const context = await given(plain);
    expect([context.rules.length, context.rules_left_out]).toEqual([50, 1]);
    expect(context.rules.map((r: Any) => r.rule_id)).not.toContain(rule_id);
    expect((await list()).left_out).toBe(1);
    expect(await rule(rule_id)).toMatchObject({ status: "active", given_to_assistants: false });
  });
});

describe("the limits of a monitor", () => {
  const ask = async (rule: string, limits: object[], version = 1) => change(rule, version, { limits });
  it("become the next version, each with its source and the day of the check", async () => {
    const monitored = await monitor([limit("L1", term("70.00"), term("5.00"))]);
    const answer = await ask(monitored, [
      { key: "L1", limit: term("68.00") },
      { item: "value", side: "upper", limit: { value: "110.00", unit: "points" }, close_band: null },
    ]);
    expect(answer).toMatchObject({ outcome: "committed", data: { row_version: 2, status: "active" } });
    const { limits } = (await rule(monitored)).monitor;
    expect(limits).toEqual([
      {
        ...{ key: "L1", item: "value", side: "lower", limit: { ...term("68.00"), verified: true } },
        close_band: { ...term("5.00"), verified: true },
      },
      {
        ...{ key: "L2.2", item: "value", side: "upper", close_band: null },
        limit: { value: "110.00", unit: "points", source: null, checked_on: null, verified: false },
      },
    ]);
    expect((await rule(monitored)).revisions).toHaveLength(1);
    await ask(
      monitored,
      [
        { key: "L1", removed: true },
        { key: "L2.2", close_band: term("2") },
      ],
      2,
    );
    expect((await rule(monitored)).monitor.limits.map((l: Any) => [l.key, l.close_band.value])).toEqual([
      ["L2.2", "2"],
    ]);
  });
  it("are refused with the place, and nothing is saved", async () => {
    const monitored = await monitor([limit("L1", term("70.00"), null)]);
    const cases: [object, (string | number)[], string][] = [
      [{ key: "L1", limit: term("1", { unit: "dollars" }) }, ["limits", 0, "limit", "unit"], "issue.unit_differs"],
      [{ key: "L1", close_band: term("0.00") }, ["limits", 0, "close_band", "value"], "issue.zero_band"],
      [{ key: "L1", close_band: term("-1") }, ["limits", 0, "close_band", "value"], "issue.zero_band"],
      [{ key: "L1", close_band: term("1", { unit: "x" }) }, ["limits", 0, "close_band", "unit"], "issue.unit_differs"],
      [
        { key: "L1", limit: term("1", { checked_on: "2027-02-13" }) },
        ["limits", 0, "limit", "checked_on"],
        "issue.day_ahead",
      ],
      [{ key: "L9", removed: true }, ["limits", 0, "key"], "issue.not_allowed"],
      [{ key: "L1", item: "other" }, ["limits", 0, "item"], "issue.not_a_monitor"],
    ];
    for (const [input, path, reason] of cases)
      expect(await ask(monitored, [input])).toEqual({ outcome: "invalid", issues: [{ path, reason }] });
    const plainRule = (await create({ what: "Text." })).data.rule_id;
    expect(await ask(plainRule, [{ key: "L1", removed: true }])).toEqual({
      ...{ outcome: "invalid", issues: [{ path: ["limits"], reason: "issue.not_a_monitor" }] },
    });
    expect(await rule(monitored)).toMatchObject({ row_version: 1 });
    const many = Array.from({ length: 20 }, () => ({ item: "value", side: "lower", limit: null, close_band: null }));
    expect(await ask(monitored, many)).toMatchObject({
      issues: [{ path: ["limits", 19], reason: "issue.out_of_range" }],
    });
  });
});

describe("one monitor", () => {
  it("is no rule in get_context and takes the place of none", async () => {
    await monitor([limit("L1", term("90"), null)]);
    await create({ what: "Short sentences.", activate: true });
    const { rules, rules_left_out } = await given(plain);
    expect([rules.map((r: Any) => r.words), rules_left_out]).toEqual([["Short sentences."], 0]);
  });
  const read = async (id: string, session = a.session): Promise<Any> =>
    callApi<Any>(db.app, ["user", session, "rest:getMonitor"], "api.get_monitor", { id }, { now: NOW });
  it("has its terms as they are now and its values as they were stored", async () => {
    const monitored = await monitor([limit("L1", term("70.00"), term("5.00"))]);
    const valuation = { value: "98.5", unit: "points", on: "2027-02-10", source_address: ADDRESS, verified: true };
    for (const [date, value] of [
      ["2027-02-10", "80.00"],
      ["2027-02-11", "74.00"],
    ] as const) {
      const now = `${date}T06:10:00-05:00`;
      const { data } = await callApi<Any>(
        db.app,
        ["client", author, "mcp:get_context"],
        "api.get_context",
        {},
        { now },
      );
      const reading = {
        ...{ item: "value", observed_at: now, published_at: date, value, unit: "points", source_address: ADDRESS },
        verified: true,
      };
      const monitors = [{ monitor_id: monitored, readings: [reading], valuation }];
      const input = editionOf(data.brief.cutoff, {}, { local_date: date, monitors });
      const sent = ["client", author, "mcp:publish_brief"] as const;
      const answer = await callApi<Any>(db.app, [...sent], "api.publish_brief", framed(input), { now, mode: "write" });
      expect(answer).toMatchObject({ outcome: "committed" });
      if (date === "2027-02-10") await change(monitored, 1, { limits: [{ key: "L1", limit: term("71.00") }] });
    }
    const { data } = await read(monitored);
    expect(data).toMatchObject({
      ...{ monitor_id: monitored, row_version: 2, name: "Sample product", type: "financial_product", status: "active" },
      ...{
        may_change: true,
        items: [{ item: "value", name: "Sample value", unit: "points", source_address: ADDRESS }],
      },
    });
    expect(
      data.terms.map((t: Any) => [t.term, t.limit, t.item, t.side, t.value, t.source, t.checked_on, t.verified]),
    ).toEqual([
      ["limit", "L1", "value", "lower", "71.00", "Sample term sheet", "2027-01-15", true],
      ["close_band", "L1", "value", "lower", "5.00", "Sample term sheet", "2027-01-15", true],
      ["valuation", null, null, null, "98.5", ADDRESS, "2027-02-10", true],
    ]);
    expect(
      data.series.map((s: Any) => [s.date, s.rule_version, s.value, s.change, s.limits[0].limit, s.limits[0].distance]),
    ).toEqual([
      ["2027-02-11", 2, "74.00", "-6.00", "71.00", "3.00"],
      ["2027-02-10", 1, "80.00", null, "70.00", "10.00"],
    ]);
  });
  it("is found only when it is a monitor of this workspace", async () => {
    const other = (await create({ what: "Text." })).data.rule_id;
    const foreign = await monitor([], { tenant_id: (db.seed.actors["U-B1"] as Actor).tenant });
    for (const id of [other, foreign, randomUUID()]) expect(await read(id)).toEqual({ outcome: "not_found" });
  });
});
