// PA-02, Data Design 09, "State of an open item" and "The case and the event of an open item", 08, "Reading a task list",
// and 17. These are the functions under the routes: one way to write an item, its reminder and its versions, for a person
// and for a report of a client.
import { randomBytes, randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { type Row, Rows } from "./rows.ts";
import type { Actor } from "./seed.ts";
import { asPrincipal, callApi, connectClient, errorOf, keepSessions, useDatabase } from "./suite.ts";

const db = useDatabase("items");
const who = (id: string) => db.seed.actors[id] as Actor;
const person = (id: string) => db.seed.subjects[id] as string;
const DAY = "2027-03-10";
type By = [string, Buffer, string];
const session = (id = "U-A1"): By => ["user", who(id).session, "rest:changeItem"];
let client: By;
let made: Rows;
beforeAll(async () => {
  await keepSessions(db.admin);
  made = new Rows(db.admin, { tenant_id: who("U-A1").tenant, actor: who("U-A1").account });
  const people = [who("U-A1").self, person("S-A3")];
  const verifier = await connectClient(
    db.admin,
    who("U-A1"),
    ["aidar.context", "aidar.events.write", "aidar.health.read", "aidar.health.write"],
    { read: people, add: people },
  );
  client = ["client", verifier, "mcp:report_tasks"];
});

type When = { by?: By; on?: string; receipt?: boolean };
/** One function of schema life in a transaction of its own, with a receipt that comes last, as a route writes it. */
async function run<T = string>(text: string, values: unknown[], when: When = {}): Promise<T> {
  const { by = session(), on = DAY, receipt = true } = when;
  const id = randomUUID();
  await db.app.query("select set_config('aidar_test.now', $1, false)", [
    on.includes("T") ? on : `${on}T12:00:00-05:00`,
  ]);
  return asPrincipal(
    db.app,
    by,
    async () => {
      const { rows } = await db.app.query(`select ${text.replace("$receipt", `'${id}'::uuid`)} as answer`, values);
      if (receipt) {
        await db.app.query(
          `insert into ops.receipt (tenant_id, receipt_id, principal_kind, principal_id, operation, request_key, fingerprint, outcome, result)
           values (access.ctx_tenant(), $1, access.ctx_kind(), access.ctx_principal(), 'changeItem', $2, $3, 'committed', '{}')`,
          [id, randomUUID(), randomBytes(32)],
        );
      }
      return rows[0].answer;
    },
    "commit",
  );
}
const make = (
  values: Row,
  {
    marker = null as string[] | null,
    evidence = null as unknown,
    ...when
  }: When & { marker?: string[] | null; evidence?: unknown } = {},
) => run("life.make_item($1, $2, $3, $receipt)", [{ title: "Return the router", ...values }, marker, evidence], when);
const change = (item: string, changes: Row, when?: When, action = "corrected") =>
  run<number | null>("life.change_item($1, $2, $3, null, null, $receipt, 'changeItem')", [item, changes, action], when);
type End = {
  outcome: string;
  needs?: string;
  row_version?: number;
  next_item?: { id: string; due: string } | null;
  no_next_item?: string | null;
};
const end = (
  item: string,
  state = "done",
  { day = null as string | null, next = true, ...when }: When & { day?: string | null; next?: boolean } = {},
) => run<End>("life.end_item($1, $2, $3, null, null, $receipt, 'changeItem', $4)", [item, state, day, next], when);
const reopen = (item: string, when?: When) =>
  run<End & { id?: string }>("life.reopen_item($1, null, $receipt, 'changeItem')", [item], when);

const itemOf = async (id: string): Promise<Row> =>
  (
    await db.admin.query(
      `select o.*, o.due_on::text as due_on, o.done_on::text as done_on, o.repeat_anchor::text as repeat_anchor, o.amount::text as amount,
         o.waiting_since::text as waiting_since, ops.marker_key(o.health_subject_id, o.health_also) as persons from life.obligation o where o.obligation_id = $1`,
      [id],
    )
  ).rows[0];
/** Every reminder of an item, as "day state", with the date that it is for. */
const reminders = async (id: string): Promise<string[]> =>
  (
    await db.admin.query(
      `select coalesce(r.for_date::text, 'no date') || ': ' || coalesce(r.remind_on, (r.remind_at at time zone 'America/Toronto')::date)::text || ' ' || r.state as line
       from life.reminder r where r.obligation_id = $1 or r.event_id = $1 order by 1`,
      [id],
    )
  ).rows.map((row) => row.line);
const versions = async (id: string): Promise<Row[]> =>
  (
    await db.admin.query(
      `select version_no as no, action, actor_kind, fields, reason from life.record_version where record_kind = 'deadline' and record_id = $1 order by version_no`,
      [id],
    )
  ).rows;
const actions = async (id: string) => (await versions(id)).map((v) => `${v.no} ${v.action}`);
const logged = async (id: string) =>
  (
    await db.admin.query(
      "select change_type from report.daily_log where object_id = $1 order by material_revision, recorded_at",
      [id],
    )
  ).rows.map((row) => row.change_type);

describe("an item that somebody makes", () => {
  it("has its first version, one line in the log, and a reminder when a day is given", async () => {
    const id = await make({
      due_on: "2027-04-12",
      remind_on: "2027-04-09",
      kind: "return",
      amount: 89.99,
      currency: "CAD",
    });
    expect(await itemOf(id)).toMatchObject({
      state: "open",
      due_on: "2027-04-12",
      kind: "return",
      amount: "89.9900",
      domain: "personal",
      row_version: 1,
    });
    expect(await reminders(id)).toEqual(["2027-04-12: 2027-04-09 active"]);
    expect(await actions(id)).toEqual(["1 entered"]);
    expect((await versions(id))[0]?.fields).toMatchObject({
      title: "Return the router",
      remind_on: "2027-04-09",
      due_on: "2027-04-12",
    });
    expect(await logged(id)).toEqual(["item.entered"]);
    expect(await reminders(await make({ due_on: "2027-04-12" }))).toEqual([]);
  });

  it("is recorded and not entered when a client reports it, and a list can leave out the line of the log", async () => {
    const loud = await make({ due_on: "2027-04-12" }, { by: client });
    const quiet = await make({ due_on: "2027-04-12", quiet: true }, { by: client });
    expect([await actions(loud), await logged(loud)]).toEqual([["1 recorded"], ["item.recorded"]]);
    expect([await actions(quiet), await logged(quiet)]).toEqual([["1 recorded"], []]);
  });

  it("needs the receipt that it names at the end of the transaction", async () => {
    await expect(make({}, { receipt: false })).rejects.toMatchObject({ code: "23503" });
  });

  it("waits since today when nobody says since when", async () => {
    expect(await itemOf(await make({ waiting_on: "The shop" }))).toMatchObject({
      state: "waiting",
      waiting_since: DAY,
    });
  });

  it("takes no value that is not one of an item", async () => {
    await expect(make({ state: "done" })).rejects.toMatchObject({ code: "22023" });
    await expect(make({ beside_event_id: randomUUID() })).rejects.toMatchObject({ code: "22023" });
  });
});

describe("the reminder follows the date", () => {
  const given = async () => make({ due_on: "2027-04-12", remind_on: "2027-04-09" });

  it("keeps its days before the date, and the same date again finds it", async () => {
    const id = await given();
    await change(id, { due_on: "2027-05-20" });
    expect(await reminders(id)).toEqual(["2027-04-12: 2027-04-09 cancelled", "2027-05-20: 2027-05-17 active"]);
    await change(id, { due_on: "2027-04-12" });
    expect(await reminders(id)).toEqual(["2027-04-12: 2027-04-09 active", "2027-05-20: 2027-05-17 cancelled"]);
  });

  it("stays sent for a date that comes back, and the new date gets one of its own", async () => {
    const id = await given();
    await db.admin.query("update life.reminder set state = 'done' where obligation_id = $1", [id]);
    await change(id, { due_on: "2027-04-20" });
    expect(await reminders(id)).toEqual(["2027-04-12: 2027-04-09 done", "2027-04-20: 2027-04-17 active"]);
    await change(id, { due_on: "2027-04-12" });
    expect(await reminders(id)).toEqual(["2027-04-12: 2027-04-09 done", "2027-04-20: 2027-04-17 cancelled"]);
  });

  it("is not raised for a day that is past, and the next date still knows the days before", async () => {
    const id = await given();
    await change(id, { due_on: "2027-03-12" });
    expect(await reminders(id)).toEqual(["2027-03-12: 2027-03-09 done", "2027-04-12: 2027-04-09 cancelled"]);
    await change(id, { due_on: "2027-03-20" });
    expect(await reminders(id)).toContain("2027-03-20: 2027-03-17 active");
  });

  it("keeps its day when the date goes away, and its time of day when it has one", async () => {
    const id = await given();
    await change(id, { due_on: null });
    expect(await reminders(id)).toEqual(["no date: 2027-04-09 active"]);
    const timed = await given();
    // Nine in the morning in Toronto, before and after the clocks change.
    await db.admin.query(
      "update life.reminder set remind_on = null, remind_at = '2027-04-09T09:00:00-04:00' where obligation_id = $1",
      [timed],
    );
    await change(timed, { due_on: "2027-12-12" });
    const { rows } = await db.admin.query(
      "select remind_at from life.reminder where obligation_id = $1 and state = 'active'",
      [timed],
    );
    expect(rows).toEqual([{ remind_at: new Date("2027-12-09T09:00:00-05:00") }]);
  });

  it("is the day that a person names, in the place of every other one", async () => {
    const id = await given();
    await change(id, { remind_on: "2027-04-01" });
    expect(await reminders(id)).toEqual(["2027-04-12: 2027-04-01 active", "2027-04-12: 2027-04-09 cancelled"]);
    await change(id, { remind_on: null });
    expect(await reminders(id)).toEqual(["2027-04-12: 2027-04-01 cancelled", "2027-04-12: 2027-04-09 cancelled"]);
    await change(id, { remind_on: "2027-04-09" });
    expect(await reminders(id)).toEqual(["2027-04-12: 2027-04-01 cancelled", "2027-04-12: 2027-04-09 active"]);
    await change(id, { due_on: "2027-06-12", remind_on: "2027-06-01" });
    expect((await reminders(id)).filter((line) => line.endsWith("active"))).toEqual(["2027-06-12: 2027-06-01 active"]);
  });

  it("follows the date of an event in the same way", async () => {
    const { event_id } = await made.make("life.event", { kind: "appointment" });
    await made.make("life.reminder", {
      event_id,
      for_date: "2027-04-12",
      lead_days: 3,
      remind_on: "2027-04-09",
      state: "active",
    });
    const move = (day: string | null) => run("life.move_reminders(null, $1, $2)", [event_id, day]);
    await move("2027-05-20");
    await move("2027-05-20");
    expect(await reminders(event_id as string)).toEqual([
      "2027-04-12: 2027-04-09 cancelled",
      "2027-05-20: 2027-05-17 active",
    ]);
  });
});

describe("a change of an item", () => {
  it("writes the next version, and what the item said before when nobody had kept that", async () => {
    const { obligation_id: id } = (await made.make("life.obligation", {
      title: "Old words",
      domain: "personal",
      kind: "follow_up",
      state: "open",
      due_on: "2027-04-12",
    })) as { obligation_id: string };
    expect(await change(id, { title: "New words" })).toBe(2);
    expect((await versions(id)).map((v) => [v.no, v.action, (v.fields as Row).title])).toEqual([
      [1, "found", "Old words"],
      [2, "corrected", "New words"],
    ]);
    expect(await logged(id)).toEqual(["item.corrected"]);
    const { rows } = await db.admin.query(
      "select action, object_kind, outcome, reason_code as reason from ops.audit_event where object_id = $1",
      [id],
    );
    expect(rows).toEqual([
      { action: "changeItem", object_kind: "deadline", outcome: "committed", reason: "corrected" },
    ]);
  });

  it("writes nothing when nothing differs, and nothing to a closed item", async () => {
    const id = await make({ due_on: "2027-04-12", remind_on: "2027-04-09" });
    expect(await change(id, { due_on: "2027-04-12", title: "Return the router", remind_on: "2027-04-09" })).toBeNull();
    await end(id);
    expect(await change(id, { title: "Other words" })).toBeNull();
    expect(await change(randomUUID(), { title: "Other words" })).toBeNull();
    expect(await actions(id)).toEqual(["1 entered", "2 done"]);
  });

  it("has a day or an instant, and one of them empties the other", async () => {
    const id = await make({ due_on: "2027-04-12" });
    await change(id, { due_at: "2027-04-12T15:00:00-04:00" });
    expect(await itemOf(id)).toMatchObject({ due_on: null, due_at: new Date("2027-04-12T19:00:00Z") });
    await change(id, { due_on: null, due_at: "2027-04-13T15:00:00-04:00" });
    expect(await itemOf(id)).toMatchObject({ due_on: null, due_at: new Date("2027-04-13T19:00:00Z") });
    await change(id, { due_on: "2027-04-14" });
    expect(await itemOf(id)).toMatchObject({ due_on: "2027-04-14", due_at: null });
  });

  it("waits for somebody and waits no more, and neither moves the date", async () => {
    const id = await make({ due_on: "2027-04-12" });
    await change(id, { waiting_on: "The shop", next_review_on: "2027-03-17" }, {}, "waiting");
    expect(await itemOf(id)).toMatchObject({
      state: "waiting",
      waiting_on: "The shop",
      waiting_since: DAY,
      due_on: "2027-04-12",
    });
    await change(id, { priority: "high" }, {}, "priority_changed");
    expect(await itemOf(id)).toMatchObject({ state: "waiting", priority: "high" });
    await change(id, { waiting_on: null }, {}, "not_waiting");
    expect(await itemOf(id)).toMatchObject({
      state: "open",
      waiting_on: null,
      waiting_since: null,
      next_review_on: null,
      priority: "high",
    });
  });

  it("keeps an item that waits for a decision in that state", async () => {
    const { obligation_id: id } = (await made.make("life.obligation", {
      kind: "follow_up",
      domain: "personal",
      state: "pending_approval",
      waiting_on: "The owner",
      waiting_since: DAY,
    })) as { obligation_id: string };
    await change(id, { priority: "low", waiting_on: null }, {}, "priority_changed");
    expect(await itemOf(id)).toMatchObject({ state: "pending_approval", priority: "low" });
  });

  it("begins a repetition again at a new date, ends it with the date, and keeps what said so", async () => {
    const { evidence_id } = await made.make("source.evidence", {
      kind: "user_statement",
      stated_by: who("U-A1").account,
    });
    const id = await make(
      { due_on: "2027-01-31", repeat_every: 1, repeat_unit: "month", repeat_from: "due" },
      { evidence: evidence_id },
    );
    expect(await itemOf(id)).toMatchObject({ repeat_anchor: "2027-01-31", repeat_evidence_id: evidence_id });
    await change(id, { title: "Other words" });
    expect(await itemOf(id)).toMatchObject({ repeat_anchor: "2027-01-31" });
    await change(id, { due_on: "2027-02-15" });
    expect(await itemOf(id)).toMatchObject({ repeat_anchor: "2027-02-15", repeat_evidence_id: evidence_id });
    await change(id, { due_on: null });
    expect(await itemOf(id)).toMatchObject({
      repeat_every: null,
      repeat_unit: null,
      repeat_anchor: null,
      repeat_evidence_id: null,
    });
  });
});

describe("the event that is made for an item", () => {
  const eventOf = async (id: string) =>
    (
      await db.admin.query(
        `select e.event_id, e.kind, e.state, e.row_version as no, v.title, v.due_on::text, v.fields, v.state as version_state, v.change_key from life.event e
         join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version where e.for_item_id = $1`,
        [id],
      )
    ).rows;
  const event = (id: string, when?: When) => run("life.item_event($1, null, $receipt)", [id], when);

  it("is one, holds the words and the times, and follows a correction and a withdrawal and nothing else", async () => {
    const id = await make({ due_on: "2027-04-12" });
    const first = await event(id);
    expect(await event(id)).toBe(first);
    expect(await eventOf(id)).toMatchObject([
      {
        event_id: first,
        kind: "open_item",
        state: "confirmed",
        no: 1,
        title: "Return the router",
        due_on: "2027-04-12",
        fields: {},
      },
    ]);
    await change(id, { priority: "high" });
    expect(await eventOf(id)).toMatchObject([{ no: 1 }]);
    await change(id, { title: "Return the modem", due_at: "2027-04-13T21:30:00-04:00" });
    expect(await eventOf(id)).toMatchObject([
      {
        no: 2,
        title: "Return the modem",
        due_on: "2027-04-13",
        fields: { due_at: "2027-04-14T01:30:00+00:00" },
        change_key: "event.corrected",
      },
    ]);
    await end(id);
    await reopen(id);
    expect(await eventOf(id)).toMatchObject([{ no: 2, state: "confirmed" }]);
    await run("life.withdraw_item($1, 'Entered twice', null, $receipt, 'changeItem')", [id]);
    expect(await eventOf(id)).toMatchObject([{ no: 3, state: "withdrawn", version_state: "withdrawn" }]);
    expect(await actions(id)).toEqual(
      ["1 entered", "2 priority_changed", "3 corrected", "4 done", "5 reopened", "6 withdrawn"].map((line) =>
        line.replace("priority_changed", "corrected"),
      ),
    );
  });

  it("is made for an item that stands beside another event too", async () => {
    const { event_id: other } = await made.make("life.event", { kind: "appointment" });
    const { obligation_id: id } = (await made.make("life.obligation", {
      kind: "follow_up",
      domain: "personal",
      state: "open",
      beside_event_id: other,
    })) as { obligation_id: string };
    const own = await event(id);
    expect(await itemOf(id)).toMatchObject({ event_id: own, beside_event_id: other });
  });

  it("is that of the item when it has one, and nothing for an item that is not there", async () => {
    const { event_id } = await made.make("life.event", { kind: "bill" });
    const id = await make({ event_id });
    expect(await event(id)).toBe(event_id);
    expect(await event(randomUUID())).toBeNull();
  });
});

describe("the end of an item", () => {
  it("is done on a day, and its reminder ends", async () => {
    const id = await make({ due_on: "2027-04-12", remind_on: "2027-04-09" });
    expect(await end(id, "done", { day: "2027-03-08" })).toEqual({
      outcome: "done",
      row_version: 2,
      next_item: null,
      no_next_item: "does_not_repeat",
    });
    expect(await itemOf(id)).toMatchObject({ state: "done", done_on: "2027-03-08" });
    expect(await reminders(id)).toEqual(["2027-04-12: 2027-04-09 done"]);
    expect(await end(id)).toEqual({ outcome: "item_closed" });
    expect(await end(randomUUID())).toEqual({ outcome: "not_found" });
  });

  it("is cancelled without being done", async () => {
    const id = await make({ due_on: "2027-04-12" });
    await end(id, "cancelled");
    expect(await itemOf(id)).toMatchObject({ state: "cancelled", done_on: null });
  });

  it.each([
    ["vehicle_care", "open", "vehicle_care", true],
    ["invoice", "open", "settlement", true],
    ["writeback", "open", "pending_writeback", false],
    ["follow_up", "pending_approval", "decision", false],
  ])("needs other evidence than a word for %s in the state %s", async (kind, state, needs, cancels) => {
    const { obligation_id: id } = (await made.make("life.obligation", { kind, domain: "personal", state })) as {
      obligation_id: string;
    };
    expect(await end(id)).toEqual({ outcome: "other_evidence_needed", needs });
    expect(await actions(id)).toEqual([]);
    expect((await end(id, "cancelled")).outcome).toBe(cancels ? "cancelled" : "other_evidence_needed");
  });
});

describe("an item that repeats", () => {
  const repeating = (due_on: string, every: number, unit: string, from = "due", more: Row = {}) =>
    made
      .make("source.evidence", { kind: "user_statement", stated_by: who("U-A1").account })
      .then(({ evidence_id }) =>
        make({ due_on, repeat_every: every, repeat_unit: unit, repeat_from: from, ...more }, { evidence: evidence_id }),
      );

  it.each([
    ["the last day of a month", "2027-01-31", 1, "month", ["2027-02-28", "2027-03-31", "2027-04-30"]],
    ["a day of a leap year", "2028-02-29", 1, "year", ["2029-02-28", "2030-02-28", "2031-02-28", "2032-02-29"]],
    ["every two weeks", "2027-03-01", 2, "week", ["2027-03-15", "2027-03-29"]],
    ["every ten days", "2027-02-25", 10, "day", ["2027-03-07"]],
    ["every quarter from the end of November", "2027-11-30", 3, "month", ["2028-02-29", "2028-05-30"]],
  ])("goes on from %s", async (_, first, every, unit, next) => {
    let id = await repeating(first, every, unit);
    for (const due of next) {
      const answer = await end(id);
      expect(answer).toMatchObject({ next_item: { due }, no_next_item: null });
      id = (answer.next_item as { id: string }).id;
    }
  });

  it("counts from the day on which it was done when that was said", async () => {
    const id = await repeating("2027-03-01", 1, "month", "done");
    expect((await end(id, "done", { day: "2027-03-08" })).next_item).toMatchObject({ due: "2027-04-08" });
  });

  it("leaves no date out that has passed already", async () => {
    const id = await repeating("2026-11-15", 1, "month");
    expect((await end(id)).next_item).toMatchObject({ due: "2026-12-15" });
  });

  it("hands on its words, case, priority and days before, and no amount, event or waiting", async () => {
    const { case_id } = await made.make("knowledge.case");
    const { event_id } = await made.make("life.event", { kind: "bill" });
    const id = await repeating("2027-04-12", 1, "month", "due", {
      ...{
        kind: "bill",
        service_code: "SVC-09",
        title: "Pay the club",
        remind_on: "2027-04-09",
        amount: 80,
        currency: "CAD",
      },
      ...{ priority: "high", case_id, event_id, waiting_on: "The club" },
    });
    const { next_item } = await end(id);
    const next = (next_item as { id: string }).id;
    expect(await itemOf(next)).toMatchObject({
      ...{
        state: "open",
        kind: "bill",
        service_code: "SVC-09",
        title: "Pay the club",
        due_on: "2027-05-12",
        priority: "high",
        case_id,
      },
      ...{
        event_id: null,
        amount: null,
        currency: null,
        waiting_on: null,
        previous_id: id,
        repeat_every: 1,
        repeat_anchor: "2027-04-12",
      },
    });
    expect(await reminders(next)).toEqual(["2027-05-12: 2027-05-09 active"]);
    expect([await actions(next), await logged(next)]).toEqual([["1 recorded"], []]);
  });

  it("keeps its local time of day when the clocks change", async () => {
    const id = await repeating("2027-02-20", 1, "month");
    await change(id, { due_at: "2027-02-20T09:00:00-05:00" });
    const { next_item } = await end(id);
    expect(await itemOf((next_item as { id: string }).id)).toMatchObject({
      due_on: null,
      due_at: new Date("2027-03-20T09:00:00-04:00"),
    });
  });

  it("goes on also when one date is cancelled, and ends with the whole series", async () => {
    expect((await end(await repeating("2027-04-12", 1, "month"), "cancelled")).next_item).toMatchObject({
      due: "2027-05-12",
    });
    const whole = await end(await repeating("2027-04-12", 1, "month"), "cancelled", { next: false });
    expect(whole).toMatchObject({ next_item: null, no_next_item: null });
  });

  it("leaves the next date to the provider that holds the task", async () => {
    const id = await repeating("2027-04-12", 1, "month");
    const event_id = await run("life.item_event($1, null, $receipt)", [id]);
    await made.make("life.external_target", { event_id, purpose: "task", state: "active" });
    expect(await end(id)).toMatchObject({ next_item: null, no_next_item: "at_provider" });
  });

  describe("and is opened again", () => {
    it("takes back the next item that nobody changed, and a later done makes a new one", async () => {
      const id = await repeating("2027-04-12", 1, "month", "due", { remind_on: "2027-04-09" });
      const { next_item } = await end(id);
      const next = (next_item as { id: string }).id;
      expect(await reopen(id)).toEqual({ outcome: "reopened", row_version: 3 });
      expect(await run("life.take_back_next($1, null, $receipt, 'changeItem')", [id])).toBeNull();
      expect(await itemOf(id)).toMatchObject({ state: "open", due_on: "2027-04-12", done_on: null });
      expect(await reminders(id)).toEqual(["2027-04-12: 2027-04-09 active"]);
      expect(await itemOf(next)).toMatchObject({ state: "withdrawn" });
      expect(await reminders(next)).toEqual(["2027-05-12: 2027-05-09 cancelled"]);
      const again = await end(id);
      expect(again).toMatchObject({ next_item: { due: "2027-05-12" }, no_next_item: null });
      expect((again.next_item as { id: string }).id).not.toBe(next);
    });

    it("keeps a next item that somebody changed, and a later done makes no second one", async () => {
      const id = await repeating("2027-04-12", 1, "month");
      const next = (await end(id)).next_item as { id: string };
      await change(next.id, { title: "Other words" });
      await reopen(id);
      expect(await run("life.take_back_next($1, null, $receipt, 'changeItem')", [id])).toEqual({
        id: next.id,
        due: "2027-05-12",
      });
      expect(await itemOf(next.id)).toMatchObject({ state: "open" });
      expect(await end(id)).toMatchObject({ next_item: { id: next.id }, no_next_item: "already_there" });
    });
  });
});

describe("an item that is opened again", () => {
  it("waits for nobody, and a reminder whose day is past does not come back", async () => {
    const id = await make({ due_on: "2027-04-12", remind_on: "2027-03-12", waiting_on: "The shop" });
    await end(id);
    await keepSessions(db.admin);
    await reopen(id, { on: "2027-03-20" });
    expect(await itemOf(id)).toMatchObject({
      state: "open",
      waiting_on: null,
      waiting_since: null,
      done_on: null,
      closure_evidence_id: null,
    });
    expect(await reminders(id)).toEqual(["2027-04-12: 2027-03-12 done"]);
    expect(await reopen(id)).toEqual({ outcome: "item_open" });
    expect(await reopen(randomUUID())).toEqual({ outcome: "not_found" });
  });

  it("names the other open item of its event", async () => {
    const { event_id } = await made.make("life.event", { kind: "bill" });
    const id = await make({ event_id });
    await end(id);
    const other = await make({ event_id });
    expect(await reopen(id)).toEqual({ outcome: "other_item", id: other });
    expect(await itemOf(id)).toMatchObject({ state: "done" });
  });
});

describe("the marker of an item", () => {
  it("is that of the item before, exactly, also in a case that is about more people", async () => {
    const both = [who("U-A1").self, person("S-A3")];
    const { event_id: case_id } = await made.make("life.event", {
      kind: "case",
      state: "active",
      health_subject_id: both[0],
      health_also: [both[1]],
      domain: "health",
    });
    await made.make("knowledge.case", { case_id, health_subject_id: both[0], health_also: [both[1]] });
    const evidence = await made.make("source.evidence", { kind: "user_statement", stated_by: who("U-A1").account });
    const id = await make(
      { due_on: "2027-04-12", repeat_every: 1, repeat_unit: "month", repeat_from: "due" },
      { marker: [both[0] as string], evidence: evidence.evidence_id },
    );
    // The case was marked for the second person after the item was in it, and the item had a marker of its own.
    await db.admin.query("update life.obligation set case_id = $2 where obligation_id = $1", [id, case_id]);
    const { next_item } = await end(id);
    expect(await itemOf((next_item as { id: string }).id)).toMatchObject({
      persons: [both[0]],
      health_taken: false,
      case_id,
    });
  });

  it("lets no change put the item into a case of somebody else", async () => {
    const { event_id: case_id } = await made.make("life.event", {
      kind: "case",
      state: "active",
      health_subject_id: person("S-A3"),
      domain: "health",
    });
    await made.make("knowledge.case", { case_id, health_subject_id: person("S-A3") });
    const id = await make({});
    await expect(change(id, { case_id })).rejects.toMatchObject({ code: "42501" });
    const marked = await make({}, { marker: [person("S-A3")] });
    expect(await change(marked, { case_id })).toBe(2);
  });

  it("is not seen on an event that has a hidden item, and no answer says so", async () => {
    // U-A2 shares nothing with U-A1, so the hidden item belongs to S-A4, for whom nobody has a right.
    const { event_id } = await made.make("life.event", { kind: "bill" });
    const hidden = (await made.make("life.obligation", {
      event_id,
      kind: "bill",
      domain: "health",
      state: "open",
      health_subject_id: person("S-A4"),
    })) as { obligation_id: string };
    const id = await make({ event_id });
    expect(await itemOf(id)).toMatchObject({ event_id: null, beside_event_id: event_id });
    await end(hidden.obligation_id).then((answer) => expect(answer).toEqual({ outcome: "not_found" }));
    const { event_id: second } = await made.make("life.event", { kind: "bill" });
    const early = await make({ event_id: second });
    await end(early);
    await made.make("life.obligation", {
      event_id: second,
      kind: "bill",
      domain: "health",
      state: "open",
      health_subject_id: person("S-A4"),
    });
    expect(await reopen(early)).toEqual({ outcome: "reopened", row_version: 3 });
    expect(await itemOf(early)).toMatchObject({ state: "open", event_id: null, beside_event_id: second });
    await asPrincipal(db.app, session(), async () => {
      expect(await errorOf(db.app, "select beside_event_id from life.obligation")).toBe("42501");
    });
  });
});

describe("two items for one task at a provider", () => {
  const replace = (item: string, other: string) =>
    run<End>("life.replace_item($1, $2, null, $receipt, 'report_tasks')", [item, other], { by: client });

  it("become one, which takes over what it does not have itself", async () => {
    const { case_id } = await made.make("knowledge.case");
    const mine = await make({
      due_on: "2027-04-12",
      remind_on: "2027-04-09",
      priority: "high",
      waiting_on: "The shop",
      waiting_since: "2027-03-01",
      case_id,
    });
    const listed = await make({ due_on: "2027-04-20" }, { by: client });
    expect(await replace(mine, listed)).toMatchObject({ outcome: "cancelled" });
    expect(await itemOf(mine)).toMatchObject({ state: "cancelled", replaced_by_id: listed });
    expect(await itemOf(listed)).toMatchObject({
      state: "waiting",
      priority: "high",
      waiting_on: "The shop",
      waiting_since: "2027-03-01",
      case_id,
    });
    expect(await reminders(listed)).toEqual(["2027-04-20: 2027-04-17 active"]);
    expect(await reminders(mine)).toEqual(["2027-04-12: 2027-04-09 done"]);
    expect(await replace(mine, listed)).toMatchObject({ outcome: "item_closed" });
    await reopen(mine);
    expect(await itemOf(mine)).toMatchObject({ state: "open", replaced_by_id: null });
  });

  it("leave what the other one has, and a done one as it is", async () => {
    const mine = await make({ priority: "high", remind_on: "2027-04-09", due_on: "2027-04-12" });
    const listed = await make({ priority: "low", remind_on: "2027-04-19", due_on: "2027-04-20" });
    await replace(mine, listed);
    expect(await itemOf(listed)).toMatchObject({ priority: "low", row_version: 1 });
    expect(await reminders(listed)).toEqual(["2027-04-20: 2027-04-19 active"]);
    const later = await make({ priority: "high" });
    const done = await make({});
    await end(done);
    await replace(later, done);
    expect(await itemOf(later)).toMatchObject({ state: "cancelled", replaced_by_id: done });
    expect(await itemOf(done)).toMatchObject({ state: "done", priority: null, row_version: 2 });
    expect(await replace(later, later)).toMatchObject({ outcome: "not_found" });
  });
});

describe("a document that names the date of a next item", () => {
  type Held = { outcome: string; data: { event_id: string | null; disposition: string; reason?: string } };
  let mail: string;
  let messages = 0;
  const mailbox = async (more: Row = {}) =>
    (await made.make("source.connection", { kind: "mail", state: "active", ...more })).connection_id as string;
  const submit = async (instance_ref: string, term_end: string, { state = "proposed", binding = mail } = {}) => {
    const source = {
      binding,
      message_ref: `m-${++messages}`,
      revision: "1",
      received_at: `2027-03-09T10:00:${String(messages).padStart(2, "0")}Z`,
    };
    const input = {
      schema: "aidar.event.v1",
      request_key: randomUUID(),
      source,
      event: { kind: "policy_renewal", instance_ref, term_end, state },
    };
    return callApi<Held>(
      db.app,
      ["user", who("U-A1").session, "rest:submitEvent"],
      "api.submit_event",
      { request_key: input.request_key, fingerprint: randomBytes(32).toString("hex"), input },
      { now: `${DAY}T12:00:00-05:00`, mode: "write" },
    );
  };
  const itemsOf = async (event: string | null) =>
    (
      await db.admin.query("select obligation_id as id from life.obligation where event_id = $1 order by created_at", [
        event,
      ])
    ).rows.map((row) => row.id);
  /** The renewal of a year, whose item repeats every year and is done. Answers its next item. */
  const renewed = async (instance: string, term_end: string) => {
    const { data } = await submit(instance, term_end);
    const [item] = await itemsOf(data.event_id);
    const { evidence_id } = await made.make("source.evidence", {
      kind: "user_statement",
      stated_by: who("U-A1").account,
    });
    await change(item, {
      repeat_every: 1,
      repeat_unit: "year",
      repeat_from: "due",
      repeat_evidence_id: evidence_id,
      remind_on: "2027-04-02",
    });
    return { item, next: async () => ((await end(item)).next_item as { id: string }).id };
  };
  beforeAll(async () => {
    mail = await mailbox();
  });

  it("joins the one that waits, moves its date and its reminder, and leaves the rest as it is", async () => {
    const next = await (await renewed("policy-1", "2027-04-12")).next();
    await change(next, { priority: "high", waiting_on: "The insurer" });
    const { data } = await submit("policy-1", "2028-04-20");
    expect(data.disposition).toBe("created");
    expect(await itemsOf(data.event_id)).toEqual([next]);
    expect(await itemOf(next)).toMatchObject({
      due_on: "2028-04-20",
      repeat_anchor: "2027-04-12",
      repeat_every: 1,
      priority: "high",
      waiting_on: "The insurer",
    });
    expect(await reminders(next)).toEqual(["2028-04-12: 2028-04-02 cancelled", "2028-04-20: 2028-04-10 active"]);
    expect(await actions(next)).toEqual(["1 recorded", "2 corrected", "3 joined"]);
  });

  it("asks for the decision on the item that it joined", async () => {
    const next = await (await renewed("policy-2", "2027-04-12")).next();
    await submit("policy-2", "2028-04-12", { state: "awaiting_decision" });
    expect(await itemOf(next)).toMatchObject({ state: "pending_approval" });
  });

  it("leaves the date of a person", async () => {
    const next = await (await renewed("policy-3", "2027-04-12")).next();
    await change(next, { due_on: "2028-04-01" });
    await change(next, { title: "Other words" });
    const { data } = await submit("policy-3", "2028-04-20");
    expect(await itemsOf(data.event_id)).toEqual([next]);
    expect(await itemOf(next)).toMatchObject({ due_on: "2028-04-01" });
  });

  it.each([
    ["another policy", "policy-5", "2028-04-12"],
    ["a date more than 30 days away", "policy-4", "2028-05-13"],
  ])("makes an item of its own for %s", async (_, instance, term_end) => {
    const next = await (await renewed("policy-4", "2027-04-12")).next();
    const { data } = await submit(instance, term_end);
    expect(await itemsOf(data.event_id)).not.toContain(next);
    expect(await itemsOf(data.event_id)).toHaveLength(1);
    await run("life.withdraw_item($1, 'Test', null, $receipt, 'changeItem')", [next]);
    await db.admin.query(
      "update life.event set state = 'withdrawn', instance_ref = null, term_end = null where instance_ref = 'policy-4'",
    );
  });

  it("is held when two of them wait", async () => {
    await (await renewed("policy-6", "2027-04-12")).next();
    await (await renewed("policy-6", "2027-04-20")).next();
    const { outcome, data } = await submit("policy-6", "2028-04-16");
    expect([outcome, data.event_id, data.reason]).toEqual(["held", null, "several_matches"]);
  });

  it("is the next one already when it came before the other was done", async () => {
    const { item } = await renewed("policy-7", "2027-04-12");
    const { data } = await submit("policy-7", "2028-04-20");
    const [next] = await itemsOf(data.event_id);
    expect(next).not.toBe(item);
    expect(await end(item)).toMatchObject({
      next_item: { id: next, due: "2028-04-20" },
      no_next_item: "already_there",
    });
    expect(await itemOf(next)).toMatchObject({
      previous_id: item,
      repeat_every: 1,
      repeat_unit: "year",
      repeat_anchor: "2028-04-20",
    });
  });

  it("is about both persons of its source, and the second message finds the same event", async () => {
    const both = [who("U-A1").self, person("S-A3")].sort();
    const binding = await mailbox({ health_subject_id: both[0], health_also: [both[1]] });
    const first = await submit("policy-8", "2027-04-12", { binding });
    const second = await submit("policy-8", "2027-04-12", { binding, state: "awaiting_decision" });
    expect(second.data).toMatchObject({ event_id: first.data.event_id, disposition: "revised" });
    const [item] = await itemsOf(first.data.event_id);
    expect(await itemOf(item)).toMatchObject({ persons: both, state: "pending_approval" });
    const { rows } = await db.admin.query(
      `select ops.marker_key(e.health_subject_id, e.health_also) as event, ops.marker_key(s.health_subject_id, s.health_also) as source from life.event e
       join source.source_event s on s.event_id = e.event_id where e.event_id = $1`,
      [first.data.event_id],
    );
    expect(rows).toEqual([
      { event: both, source: both },
      { event: both, source: both },
    ]);
  });
});

describe("the readings that exist", () => {
  const found = (kind: string, id: unknown) =>
    run<Row | null>("report.found_json($1, $2, null, null, ops.clock_now(), 'America/Toronto')", [kind, id], {
      receipt: false,
    });

  it("leave out a withdrawn item, and show an item in the place of the event that was made for it", async () => {
    const id = await make({ due_on: "2027-04-12" });
    const event = await run("life.item_event($1, null, $receipt)", [id]);
    const candidates = () =>
      run<string[]>(
        "array(select c.id::text from report.candidates(ops.clock_now(), 'America/Toronto', '{event,obligation}', null) c where c.id in ($1, $2))",
        [id, event],
        { receipt: false },
      );
    expect(await candidates()).toEqual([id]);
    expect(await found("obligation", id)).toMatchObject({ title: { text: "Return the router" } });
    for (const name of [id, event]) {
      const answer = await callApi<{ data: Row }>(
        db.app,
        ["user", who("U-A1").session, "rest:getEvent"],
        "api.get_event",
        { id: name },
      );
      expect(answer.data).toMatchObject({ event_id: id, title: { text: "Return the router" }, due: "2027-04-12" });
    }
    await run("life.withdraw_item($1, 'Entered twice', null, $receipt, 'changeItem')", [id]);
    expect(await candidates()).toEqual([]);
    expect(await found("obligation", id)).toBeNull();
  });

  it("hide the words of a reported item whose source is gone, unless a person wrote them", async () => {
    const connection = await made.make("source.connection", { kind: "drive", state: "active" });
    const report = async () =>
      (await made.make("source.evidence", { kind: "operator_readback", connection_id: connection.connection_id }))
        .evidence_id;
    const evidence = await report();
    const ids = [await make({}, { by: client, evidence }), await make({}, { by: client, evidence })];
    await change(ids[1] as string, { title: "My own words" });
    await end(ids[0] as string);
    await reopen(ids[0] as string);
    expect(await found("obligation", ids[0])).toMatchObject({
      title: { text: "Return the router" },
      evidence: [evidence],
    });
    await db.admin.query("update source.evidence set availability = 'revoked' where evidence_id = $1", [evidence]);
    expect(await found("obligation", ids[0])).toMatchObject({ title: { neutral_key: "title.source_unavailable" } });
    expect(await found("obligation", ids[1])).toMatchObject({ title: { text: "My own words" } });
  });
});

describe("a client that reports a task list", () => {
  it("changes, ends and reopens an item with the same functions", async () => {
    const id = await make({ due_on: "2027-04-12" }, { by: client });
    await change(id, { title: "Other words" }, { by: client });
    await end(id, "done", { by: client, day: "2027-03-09" });
    await reopen(id, { by: client });
    await run("life.item_event($1, null, $receipt)", [id], { by: client });
    expect((await versions(id)).map((v) => `${v.action} by ${v.actor_kind}`)).toEqual([
      "recorded by client",
      "corrected by client",
      "done by client",
      "reopened by client",
    ]);
  });
});
