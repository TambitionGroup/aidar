// PA-04: what changed since the last visit (HOME-03, HOME-06), the log of today on Home, and the counts that are kept.
import { createHash, randomUUID } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Actor, grantHealth, idOf, put } from "./seed.ts";
import { type Places, seedSources } from "./slice-seed.ts";
import { callApi, connectClient, keepSessions, useDatabase } from "./suite.ts";

type Change = {
  id: string;
  observed_at: string;
  change: { key: string };
  title: { text?: string; neutral_key?: string };
  record_id: string | null;
  source_alias: string | null;
  next_action: { label_key: string } | null;
};
type Home = {
  counts: Record<string, { value: number | null }>;
  changes: { last_visit_at: string | null; since_last_visit: { total: number; rows: Change[] } };
  log_summary: { date: string; entries: number; outcomes: Record<string, number> };
};
type Frame = { snapshot: string; change_seq: number; data: Home };
type Receipt = {
  outcome: string;
  issues?: unknown;
  data: { device_class: string; last_visit_at: string; receipt_id: string };
};
type Kept = { at: string; counts: Home["counts"]; coverage_complete: boolean };
const write = (body: object) => ({
  request_key: randomUUID(),
  fingerprint: createHash("sha256").update(JSON.stringify(body)).digest("hex"),
});
const utc = (at: string | null) => at && new Date(at).toISOString();

const db = useDatabase("last_visit");
let a: Actor;
let b: Actor;
let operator: Buffer;
const id = (name: string) => idOf(a.tenant, name);
beforeAll(async () => {
  a = db.seed.actors["U-A1"] as Actor;
  b = db.seed.actors["U-B1"] as Actor;
  const places: Places = { "WS-A": a, "WS-B": b };
  await seedSources(db.admin, places, "2027-02-12T07:00:00-05:00");
  operator = await connectClient(db.admin, a, ["aidar.context", "aidar.events.write"]);
});
beforeEach(async () => {
  await keepSessions(db.admin);
  await db.admin.query("delete from ops.config where key = 'home.last_visit'");
  await db.admin.query("delete from report.projection_history where kind = 'home'");
});

/** A time of day on a day of March that belongs to one test. */
const on = (day: number, time = "12:00") => `2027-03-${String(day).padStart(2, "0")}T${time}:00-05:00`;
const home = (now: string, device_class: string | null = "phone", session = a.session) =>
  callApi<Frame>(db.app, ["user", session, "rest:getHome"], "api.home", { device_class }, { now });
const see = async (now: string, last_seen: string, device_class = "phone", session = a.session, key = {}) => {
  const body = { device_class, last_seen };
  return callApi<Receipt>(
    db.app,
    ["user", session, "rest:changeSettings"],
    "api.change_settings",
    { ...write(body), ...key, ...body },
    { now, mode: "write" },
  );
};
/** One visit: Home is read, shown, and the service is told. */
const visit = async (now: string, device = "phone", session = a.session) => {
  const { snapshot } = await home(now, device, session);
  return see(now, snapshot, device, session);
};
const send = async (now: string, amount = "1400.00", instance = `policy-${randomUUID()}`) => {
  const source = { binding: id("SRC-A-GMAIL"), message_ref: `m-${randomUUID()}`, revision: "1", received_at: now };
  const event = { kind: "policy_renewal", instance_ref: instance, term_end: "2027-09-12", state: "proposed" };
  const input = { schema: "aidar.event.v1", source, event: { ...event, quote: { amount, currency: "CAD" } } };
  const sent = await callApi<{ outcome: string; data: { event_id: string; row_version: number } }>(
    db.app,
    ["client", operator, "mcp:submit_event"],
    "api.submit_event",
    { ...write(input), input },
    { now, mode: "write" },
  );
  expect(sent.outcome).toBe("committed");
  return { ...sent.data, message: source.message_ref, instance };
};
/** A second adult of the household, without any right to the health of somebody. */
const member = async () => {
  const other = db.seed.actors["U-A2"] as Actor;
  await put(db.admin, "access.membership", { tenant_id: a.tenant, account_id: other.account, role: "owner" });
  const session = Buffer.from(randomUUID().replaceAll("-", "").repeat(2), "hex");
  await put(db.admin, "access.session", {
    ...{ tenant_id: a.tenant, account_id: other.account, verifier: session },
    ...{ idle_expires_at: "2030-01-01Z", absolute_expires_at: "2030-01-01Z" },
  });
  return { ...other, tenant: a.tenant, session };
};
const kept = async (now: string, session = a.session) =>
  (
    await callApi<{ data: { counts: Kept[] } }>(
      db.app,
      ["user", session, "rest:getDailyLog"],
      "api.daily_log",
      { date: null, kind: null, cursor: null },
      { now },
    )
  ).data.counts;

describe("the last visit", () => {
  it("is unknown before the first one, and then nothing is listed", async () => {
    await send(on(1));
    const { data } = await home(on(1, "13:00"));
    expect(data.changes).toEqual({ last_visit_at: null, since_last_visit: { total: 0, rows: [] } });
  });

  it("is the instant of the Home that the screen showed, not the time at which the service was told", async () => {
    const shown = await home(on(2));
    const between = await send(on(2, "12:01"));
    const told = await see(on(2, "12:02"), shown.snapshot);
    expect(told.outcome).toBe("committed");
    expect(told.data).toMatchObject({ device_class: "phone", receipt_id: expect.any(String) });
    expect(utc(told.data.last_visit_at)).toBe(utc(on(2)));
    const { changes } = (await home(on(2, "12:03"))).data;
    expect(utc(changes.last_visit_at)).toBe(utc(on(2)));
    expect(changes.since_last_visit).toEqual({
      total: 1,
      rows: [
        {
          id: expect.any(String),
          observed_at: expect.any(String),
          change: { key: "event.created" },
          title: { text: "Policy renewal" },
          record_id: between.event_id,
          source_alias: "Gmail • Personal",
          next_action: expect.objectContaining({ kind: "open" }),
        },
      ],
    });
    expect(utc(changes.since_last_visit.rows[0]?.observed_at ?? null)).toBe(utc(on(2, "12:01")));
  });

  it("is kept for each kind of device and for each person", async () => {
    await visit(on(3, "08:00"), "phone");
    await visit(on(3, "10:00"), "desktop");
    const last = async (device: string | null, session = a.session) =>
      utc((await home(on(3), device, session)).data.changes.last_visit_at);
    expect(await last("phone")).toBe(utc(on(3, "08:00")));
    expect(await last("desktop")).toBe(utc(on(3, "10:00")));
    expect(await last("tablet")).toBeNull();
    expect(await last(null), "without a kind of device: the latest of all").toBe(utc(on(3, "10:00")));
    expect(await last("phone", b.session)).toBeNull();
    expect(await last("phone", (await member()).session), "another adult of the household").toBeNull();
  });

  it("never moves back and never lies in the future", async () => {
    const early = await home(on(4, "08:00"));
    await visit(on(4, "09:00"));
    const late = await see(on(4, "09:01"), early.snapshot);
    expect(utc(late.data.last_visit_at)).toBe(utc(on(4, "09:00")));
    const ahead = early.snapshot.replace(/\d+$/, String(Date.parse(on(5)) * 1000));
    for (const wrong of [ahead, "s1.1.1", "x", `${early.snapshot}0`])
      expect(await see(on(4, "09:02"), wrong), wrong).toEqual({
        outcome: "invalid",
        issues: [{ path: ["last_seen"], reason: "issue.not_allowed" }],
      });
    expect(utc((await home(on(4))).data.changes.last_visit_at)).toBe(utc(on(4, "09:00")));
  });

  it("is stored once for a repeated request, and a used key takes no other content", async () => {
    const { snapshot } = await home(on(5));
    const key = write({ snapshot });
    const first = await see(on(5), snapshot, "phone", a.session, key);
    expect(await see(on(5, "12:05"), snapshot, "phone", a.session, key)).toEqual({ ...first, outcome: "replay" });
    const other = { ...write({ other: true }), request_key: key.request_key };
    expect((await see(on(5), snapshot, "phone", a.session, other)).outcome).toBe("conflict_key");
  });

  it("changes nothing that other devices would have to read again", async () => {
    const before = await home(on(6));
    expect((await see(on(6), before.snapshot)).outcome).toBe("committed");
    const after = await home(on(6, "12:01"));
    expect(after.change_seq).toBe(before.change_seq);
  });

  it("is not open to an AI client", async () => {
    await expect(
      callApi(
        db.app,
        ["client", operator, "rest:changeSettings"],
        "api.change_settings",
        { ...write({}), device_class: "phone", last_seen: "x" },
        { now: on(6), mode: "write" },
      ),
    ).rejects.toThrow();
  });
});

describe("what changed since then", () => {
  const since = async (now: string, session = a.session) =>
    (await home(now, "phone", session)).data.changes.since_last_visit;

  it("gives the newest first, at most twenty, and the number of all", async () => {
    await visit(on(8, "08:00"));
    const sent: string[] = [];
    for (let n = 0; n < 23; n += 1) sent.unshift((await send(on(8, `09:${String(n).padStart(2, "0")}`))).event_id);
    const { total, rows } = await since(on(8));
    expect(total).toBe(23);
    expect(rows.map((r) => r.record_id)).toEqual(sent.slice(0, 20));
  });

  it("leaves out what the person did in Aidar, and keeps it for somebody else", async () => {
    const other = await member();
    const { event_id } = await send(on(9, "07:00"));
    await send(on(9, "07:30"));
    await visit(on(9, "08:00"));
    await visit(on(9, "08:00"), "phone", other.session);
    await put(db.admin, "report.daily_log", {
      ...{ tenant_id: a.tenant, object_kind: "event", object_id: event_id, material_revision: 1 },
      ...{ change_type: "event.corrected", recorded_at: on(9, "09:00"), business_date: "2027-03-09" },
      ...{ zone: "America/Toronto", actor: a.account, provenance: "user", certainty: "stated" },
    });
    expect((await since(on(9))).total).toBe(0);
    expect(await since(on(9), other.session)).toMatchObject({
      total: 1,
      rows: [{ change: { key: "event.corrected" } }],
    });
  });

  it("shows no change that rests on a withdrawn source", async () => {
    await visit(on(10, "08:00"));
    const gone = await send(on(10, "09:00"));
    expect((await since(on(10))).total).toBe(1);
    await db.admin.query("update source.evidence set availability = 'revoked' where message_ref = $1", [gone.message]);
    expect(await since(on(10))).toEqual({ total: 0, rows: [] });
  });

  it("does not show what was recorded and withdrawn in between, and no day counts it", async () => {
    await visit(on(12, "08:00"));
    const { event_id } = await send(on(12, "09:00"));
    expect((await home(on(12))).data.log_summary.entries).toBe(1);
    await put(db.admin, "life.event_version", {
      ...{ tenant_id: a.tenant, event_id, version_no: 2, title: "Policy renewal", state: "withdrawn" },
      ...{ change_key: "event.withdrawn", reason: "Entered twice", actor: a.account, actor_kind: "user" },
      recorded_at: on(12, "10:00"),
    });
    expect(await since(on(12))).toEqual({ total: 0, rows: [] });
    expect((await home(on(12))).data.log_summary.entries).toBe(0);
  });
});

describe("the log of today on Home", () => {
  it("says how many entries there are and what is unfinished, as the Daily Log does", async () => {
    await send(on(11, "09:00"));
    await send(on(11, "09:30"));
    const now = on(11);
    const { log_summary } = (await home(now)).data;
    const log = (
      await callApi<{ data: { date: string; total: number; outcomes: { outcome: string; total: number }[] } }>(
        db.app,
        ["user", a.session, "rest:getDailyLog"],
        "api.daily_log",
        { date: null, kind: null, cursor: null },
        { now },
      )
    ).data;
    expect(log_summary).toEqual({
      ...{ date: "2027-03-11", entries: 2, watch: { state: "missing", closed_at: null } },
      outcomes: Object.fromEntries(log.outcomes.map((g) => [g.outcome, g.total])),
    });
    expect(log.total).toBe(2);
  });
});

describe("the counts that are kept", () => {
  it("keeps the counts of Home when a visit finds other ones, and not again when they are the same", async () => {
    const day = (time: string) => on(15, time);
    await visit(day("08:00"));
    await visit(day("08:30"));
    expect((await kept(day("09:00"))).map((c) => utc(c.at))).toEqual([utc(day("08:00"))]);
    await put(db.admin, "life.obligation", {
      ...{ tenant_id: a.tenant, obligation_id: id("DUE-15"), title: "Due", state: "open", due_on: "2027-03-15" },
      ...{ domain: "personal", kind: "task" },
    });
    await visit(day("10:00"), "desktop");
    const counts = await kept(day("11:00"));
    expect(counts.map((c) => utc(c.at))).toEqual([utc(day("08:00")), utc(day("10:00"))]);
    const now = (await home(day("10:00"))).data.counts;
    expect(counts[1]).toMatchObject({ counts: now, coverage_complete: expect.any(Boolean) });
    expect(now.due_today?.value).toBe((counts[0]?.counts.due_today?.value ?? 0) + 1);
    expect(await kept(on(16)), "another day has its own").toEqual([]);
  });

  it("keeps them again when only the coverage became another one", async () => {
    const day = (time: string) => on(17, time);
    await visit(day("08:00"));
    await db.admin.query(
      "update report.projection_history set coverage_complete = not coverage_complete where kind = 'home'",
    );
    await visit(day("09:00"));
    expect((await kept(day("10:00"))).map((c) => utc(c.at))).toEqual([utc(day("08:00")), utc(day("09:00"))]);
  });

  it("gives them only to a person who sees the same things now", async () => {
    const other = await member();
    await visit(on(17, "08:00"));
    expect(await kept(on(17))).toHaveLength(1);
    expect(await kept(on(17), other.session)).toEqual([]);
    const grant = await grantHealth(db.admin, a, a, db.seed.subjects["S-A4"] as string, "health.read");
    expect(await kept(on(17)), "a right more").toEqual([]);
    await visit(on(17, "09:00"));
    expect(await kept(on(17))).toHaveLength(1);
    await db.admin.query("update access.grant set state = 'revoked' where grant_id = $1", [grant]);
    expect(
      (await kept(on(17))).map((c) => utc(c.at)),
      "and the right has ended",
    ).toEqual([utc(on(17, "08:00"))]);
  });
});
