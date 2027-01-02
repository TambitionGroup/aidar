// PA-02, part D: a person approves a change of a calendar or a task list (Data Design 09, A calendar or task change, rules 1, 2, 4
// and 5; Proposals, rule 3; Ending a change, rules 5 and 6). The event, its reminder and its open item follow at the approval, and
// the operator gets exactly what was approved.
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Any, CALENDAR, entry, occurrence } from "./calendar-run.ts";
import { itemCalls } from "./item-calls.ts";
import { at, hour, MON, providerChanges, THU, utc, WED, WRITES } from "./provider-changes.ts";
import type { Row } from "./rows.ts";
import type { Actor } from "./seed.ts";
import { seedSources } from "./slice-seed.ts";
import { connectClient, keepSessions, useDatabase } from "./suite.ts";
import { TASKS, task, weekly } from "./tasks-run.ts";

const db = useDatabase("calendar_changes");
let a: Actor;
let operator: Buffer;
const c = providerChanges(
  db,
  () => a,
  () => operator,
);
const { sql, entryOf, eventOf, itemsOf, remindersOf, attempts, proposalOf, propose, about, decide, approve, detail } =
  c;
const calls = itemCalls(db);
const when = (day: string, time: string) => ({ start: at(time, day), end: null, zone: "America/Toronto" });
const invalid = (path: (string | number)[], reason: string) => ({
  ...{ outcome: "invalid", issues: [{ path, reason: `issue.${reason}` }] },
});
const reminder = (event: string, day: string, days: number) =>
  sql(
    "insert into life.reminder (tenant_id, event_id, for_date, lead_days, remind_on) values ($1, $2, $3::date, $4::integer, $3::date - $4::integer)",
    ...[a.tenant, event, day, days],
  );
const waiting = async (now: string): Promise<Any[]> => (await c.run.waiting(now)).data.actions;

beforeAll(async () => {
  a = db.seed.actors["U-A1"] as Actor;
  await seedSources(db.admin, { "WS-A": a, "WS-B": db.seed.actors["U-B1"] as Actor }, "2027-04-12T07:30:00-04:00");
  await keepSessions(db.admin);
  const health = { read: [a.self], add: [a.self] };
  operator = await connectClient(db.admin, a, [...WRITES, "aidar.health.read", "aidar.health.write"], health);
});
beforeEach(async () => {
  await c.reset();
  await c.calendar.list(MON, [entry("a", WED), entry("o", THU, "10:00", { other_people: true }), occurrence("s", THU)]);
  await c.tasks.list(MON, [task("t", WED), weekly("w", WED, "09:30")]);
  await c.allow(CALENDAR);
  await c.allow(TASKS);
});

describe("PA-02 approve a change of an entry", () => {
  it("writes the next version of the event, moves its reminder and its item, and hands the operator what was approved", async () => {
    const { event_id } = await entryOf("a");
    await reminder(event_id, WED, 1);
    const id = await about("a", { after: when(THU, "11:00") });
    expect((await detail(id)).data.change).toMatchObject({
      ...{ action: "change", scope: null, notice_to_others: null, private_text: false },
      target: { source: c.source(CALENDAR), provider: "microsoft", list: "Calendar" },
      before: { start: hour(WED, "10:00").start, end: hour(WED, "10:00").end },
      // The entry keeps its length when only the start was named.
      after: { start: hour(THU, "11:00").start, end: hour(THU, "11:00").end, zone_assumed: false },
      event: { id: event_id, row_version: 1 },
      sends: { text: "Entry a", times: { start: hour(THU, "11:00").start } },
    });
    const answer = await approve(id);
    expect(answer).toMatchObject({
      outcome: "committed",
      data: { stage: "approved", event: { id: event_id, row_version: 2 }, only_task_changes: false, became: null },
    });
    expect(await eventOf(event_id)).toMatchObject({
      ...{ row_version: 2, state: "confirmed", title: "Entry a", change_key: "event.moved", actor_kind: "user" },
      ...{
        starts_at: new Date(at("11:00", THU)),
        ends_at: new Date(at("12:00", THU)),
        receipt_id: answer.data.receipt_id,
      },
    });
    expect(await remindersOf(event_id)).toEqual([
      "2027-04-13 for 2027-04-14 cancelled",
      "2027-04-14 for 2027-04-15 active",
    ]);
    const [effect] = await attempts(id);
    expect(effect).toMatchObject({
      state: "prepared",
      revision_no: 1,
      item_no: 0,
      attempt_no: 1,
      writeback_kind: null,
    });
    expect(await proposalOf(id)).toMatchObject({ state: "approved", event_id });
    const [action] = await waiting(at("10:05"));
    expect(action).toMatchObject({
      ...{ effect_id: effect.effect_id, action: "change", scope: null, occurrence: null, intended_version: 2 },
      ...{ set: hour(THU, "11:00"), expect: { title: "Entry a", place: null, ...hour(WED, "10:00") } },
      entry: { entry_ref: "a" },
    });
    await c.run.attempt(effect.effect_id, "written", at("10:07"), {
      readback: { read_at: at("10:06"), found: entry("a", THU, "11:00") },
    });
    expect((await detail(id, at("10:10"))).data.row.stage).toBe("confirmed");
  });

  it("changes the words of both, and only those", async () => {
    const id = await about("a", { text: "Tire change, bay 2" });
    await approve(id);
    expect(await eventOf((await entryOf("a")).event_id)).toMatchObject({
      ...{ title: "Tire change, bay 2", change_key: "event.corrected", starts_at: new Date(at("10:00", WED)) },
    });
    expect((await waiting(at("10:05")))[0].set).toEqual({ title: "Tire change, bay 2" });
  });

  it("binds the version of the event that the page showed", async () => {
    const id = await about("a", { after: when(THU, "11:00") });
    expect(await decide(id, "approve")).toMatchObject(invalid(["event_version"], "missing"));
    expect(await decide(id, "approve", { event_version: 7 })).toMatchObject({
      ...{ outcome: "stale_version", current: { fields: { because: "record_changed" } } },
    });
    expect(await attempts(id)).toEqual([]);
  });

  it("cancels the event with its reminder and its open item, and keeps what an answer would bring back", async () => {
    const { event_id } = await entryOf("a");
    await reminder(event_id, WED, 1);
    const item = await calls.make({ title: "Bring the papers", event_id, due_on: WED, remind_on: MON }, { on: MON });
    const id = await about("a", { action: "cancel" });
    expect((await detail(id)).data.change).toMatchObject({ action: "cancel", after: null, sends: { text: "Entry a" } });
    await approve(id);
    expect(await eventOf(event_id)).toMatchObject({
      state: "cancelled",
      change_key: "event.cancelled",
      row_version: 2,
    });
    expect(await remindersOf(event_id)).toEqual(["2027-04-13 for 2027-04-14 cancelled"]);
    expect(await itemsOf(event_id)).toMatchObject([{ obligation_id: item, state: "cancelled" }]);
    expect((await attempts(id))[0]).toMatchObject({
      attempted_action: { action: "cancel", set: {}, scope: null, occurrence: null },
      undo: { items: [item], reminders: [expect.any(String)] },
    });
  });

  it("asks which ones of a series, and whether other people get a notice", async () => {
    const one = await about("s.2027-04-15", { after: when(THU, "12:00") });
    expect((await detail(one)).data.row.missing).toEqual(["scope"]);
    expect(await approve(one)).toMatchObject(invalid(["changes", "change", "scope"], "missing"));
    await decide(one, "correct", { changes: { change: { scope: "one" } } });
    expect(await approve(one)).toMatchObject({ outcome: "committed" });
    expect((await attempts(one))[0].attempted_action).toMatchObject({
      ...{ scope: "one", occurrence: { on: THU, time: null, repeats: true } },
    });
    const two = await about("o", { action: "cancel" });
    expect(await approve(two)).toMatchObject(invalid(["changes", "change", "notice_to_others"], "missing"));
    await decide(two, "correct", { changes: { change: { notice_to_others: false } } });
    expect(await approve(two)).toMatchObject({ outcome: "committed" });
    expect((await attempts(two))[0].attempted_action).toMatchObject({ notice_to_others: false });
  });

  it("is refused without the permission of the owner of the calendar, and without an entry that was read", async () => {
    const id = await about("a", { after: when(THU, "11:00") });
    await c.allow(CALENDAR, false);
    expect((await detail(id)).data).toMatchObject({
      blocked_by: "target_not_allowed",
      decisions: ["correct", "reject"],
    });
    expect(await approve(id)).toMatchObject(invalid(["decision"], "target_not_allowed"));
    await c.allow(CALENDAR);
    const unknown = await propose({ after: when(THU, "11:00") });
    expect((await detail(unknown)).data.row.missing).toEqual(["record"]);
    expect(await decide(unknown, "approve")).toMatchObject(invalid(["target"], "target_needed"));
  });

  it("keeps the time of day when an earlier release named only the day", async () => {
    const { event_id } = await entryOf("a");
    const content = { occurrence_id: event_id, scope: "one", starting_on: { before: WED, after: THU } };
    await approve(await propose(content, { kind: "calendar_move", title: "Lesson moves to Thursday" }));
    expect(await eventOf(event_id)).toMatchObject({ title: "Entry a", starts_at: new Date(at("10:00", THU)) });
  });
});

describe("PA-02 approve a change of a task", () => {
  it("moves the open item with the task", async () => {
    const { event_id } = await entryOf("t");
    const id = await about("t", { after: { start: THU } }, { kind: "task_change" });
    expect(await approve(id)).toMatchObject({ outcome: "committed" });
    expect(await itemsOf(event_id)).toMatchObject([{ day: THU, state: "open" }]);
    expect((await waiting(at("10:05")))[0]).toMatchObject({
      ...{ action: "change", set: { day: THU, time: null, zone: null }, expect: { title: "Task t", day: WED } },
      target: { kind: "tasks" },
    });
  });

  it("ends the item of a completed occurrence at the approval, and the list brings the next one (L249)", async () => {
    const { event_id } = await entryOf("w");
    const id = await about("w", { action: "complete" }, { kind: "task_change" });
    expect((await detail(id)).data.change).toMatchObject({
      ...{ action: "complete", scope: "one" },
      occurrence: { on: WED, time: "09:30", repeats: true, closes: { title: { text: "Task w" } } },
    });
    expect(await approve(id)).toMatchObject({ data: { only_task_changes: false } });
    expect(await itemsOf(event_id)).toMatchObject([{ state: "done" }]);
    const [effect] = await attempts(id);
    expect(effect.attempted_action).toMatchObject({ set: {}, scope: "one", occurrence: { on: WED, time: "09:30" } });
    await c.run.attempt(effect.effect_id, "written", at("10:07"), {
      ...{
        list: c.run.refs.tasks,
        readback: {
          read_at: at("10:06"),
          found: { completed_at: at("10:06"), now: weekly("w", "2027-04-21", "09:30") },
        },
      },
    });
    await c.tasks.list(MON, [task("t", WED), weekly("w", "2027-04-21", "09:30")], { hour: "22" });
    const open = await sql("select title, state, due_at from life.obligation where title = 'Task w' order by due_at");
    expect(open.map(({ state, due_at }) => [state, due_at.toISOString()])).toEqual([
      ["done", utc(at("09:30", WED)).replace("Z", ".000Z")],
      ["open", utc(at("09:30", "2027-04-21")).replace("Z", ".000Z")],
    ]);
  });

  it("completes only the task when the item was done before", async () => {
    const { event_id } = await entryOf("t");
    const [{ obligation_id, row_version }] = await itemsOf(event_id);
    await calls.end(obligation_id, "done", { on: MON });
    const id = await about("t", { action: "complete" }, { kind: "task_change" });
    expect((await detail(id)).data.change.occurrence).toMatchObject({ on: WED, closes: null });
    expect(await approve(id)).toMatchObject({ outcome: "committed", data: { only_task_changes: true } });
    expect(await itemsOf(event_id)).toMatchObject([{ state: "done", row_version: row_version + 1 }]);
    expect(await attempts(id)).toHaveLength(1);
  });
});

describe("PA-02 a new entry", () => {
  const appointment = (content: Row = {}, more: Row = {}) =>
    propose(
      {
        start: at("09:00", "2027-04-22"),
        end: at("09:45", "2027-04-22"),
        zone: "America/Toronto",
        target: c.source(CALENDAR),
        ...content,
      },
      { kind: "appointment", title: "Tire change", ...more },
    );

  it("comes with a confirmed appointment when a calendar was chosen", async () => {
    const id = await appointment();
    const answer = await approve(id);
    expect(answer).toMatchObject({ outcome: "committed", data: { stage: "approved" } });
    const event = answer.data.event.id;
    expect(await itemsOf(event)).toMatchObject([{ title: "Tire change", state: "open" }]);
    const [action] = await waiting(at("10:05"));
    expect(action).toMatchObject({
      ...{ action: "create", entry: null, expect: {}, intended_version: 1, notice_to_others: null },
      set: { title: "Tire change", start: utc(at("09:00", "2027-04-22")), end: utc(at("09:45", "2027-04-22")) },
    });
    expect((await sql("select base_value from life.external_target where event_id = $1", event))[0].base_value).toEqual(
      {
        made: true,
      },
    );
  });

  it("is chosen and filled with correct, and needs an end at a calendar", async () => {
    const id = await appointment({ target: undefined, end: undefined });
    expect((await detail(id)).data.change).toMatchObject({
      target: null,
      choices: [{ source: c.source(CALENDAR), list: "Calendar" }],
    });
    await decide(id, "correct", { changes: { change: { target: c.source(CALENDAR) } } });
    expect((await detail(id)).data.row.missing).toEqual(["end"]);
    expect(await approve(id)).toMatchObject(invalid(["changes", "change", "end"], "missing"));
    await decide(id, "correct", { changes: { change: { end: at("10:00", "2027-04-22") } } });
    expect(await approve(id)).toMatchObject({ outcome: "committed" });
    const other = await appointment({ target: undefined });
    expect(await decide(other, "correct", { changes: { change: { target: c.source("SRC-A-DRIVE") } } })).toMatchObject(
      invalid(["changes", "change", "target"], "target_not_allowed"),
    );
  });

  it("is corrected after a failure as the same event and the same target", async () => {
    const id = await appointment();
    const event = (await approve(id)).data.event.id;
    const [first] = await attempts(id);
    await c.run.attempt(first.effect_id, "not_possible", at("10:07"), { why: "not_supported" });
    const change = { start: at("11:00", "2027-04-22"), end: at("12:00", "2027-04-22") };
    expect(await decide(id, "correct", { changes: { change } }, at("10:10"))).toMatchObject({ outcome: "committed" });
    expect(await eventOf(event)).toMatchObject({ row_version: 1, starts_at: new Date(at("09:00", "2027-04-22")) });
    expect(await approve(id, {}, at("10:11"))).toMatchObject({
      outcome: "committed",
      data: { event: { id: event, row_version: 2 } },
    });
    expect(await itemsOf(event)).toMatchObject([{ state: "open", due_at: new Date(at("11:00", "2027-04-22")) }]);
    const [, second] = await attempts(id);
    expect(second).toMatchObject({
      external_target_id: first.external_target_id,
      revision_no: 2,
      attempted_action: { action: "create" },
    });
  });

  it("offers an appointment of that day that Aidar holds already, and makes no second one", async () => {
    await c.calendar.list(
      MON,
      [
        entry("a", WED),
        entry("o", THU, "10:00", { other_people: true }),
        occurrence("s", THU),
        entry("v", "2027-04-22", "09:00", { title: "Tire change" }),
        entry("w", "2027-04-22", "14:00", { title: "Tire change" }),
      ],
      { hour: "21" },
    );
    // What a person wrote about that day is no appointment.
    await sql("update life.event set kind = 'experience' where event_id = $1", (await entryOf("w")).event_id);
    const held = (await entryOf("v")).event_id;
    const id = await appointment();
    const similar = [expect.objectContaining({ kind: "event", id: held })];
    expect((await detail(id)).data.similar).toEqual(similar);
    expect(await decide(id, "approve")).toMatchObject({
      ...{ outcome: "stale_version", current: { fields: { because: "similar_exists", similar } } },
    });
    // It stands in that calendar, so nothing is written there.
    expect(await decide(id, "approve", { similar_seen: [held], link_to: held })).toMatchObject({
      ...{ outcome: "committed", data: { event: { id: held, row_version: 1 }, stage: "recorded" } },
    });
    expect(await attempts(id)).toEqual([]);
    expect(await sql("select 1 from life.event_version where title = 'Tire change'")).toHaveLength(2);
  });

  it("gives an open item an event of its own, as a day in a calendar or as a task", async () => {
    const item = await calls.make({ title: "Renew the plates", due_on: "2027-04-30" }, { on: MON });
    const record = { kind: "deadline", id: item, version: 1 };
    const day = { action: "create", record, text: "Renew the plates", after: { start: "2027-04-30" } };
    const id = await propose({ ...day, target: c.source(CALENDAR) });
    expect((await detail(id)).data.change).toMatchObject({ action: "create", event: null, before: null });
    const answer = await decide(id, "approve");
    expect(answer).toMatchObject({ outcome: "committed" });
    expect(await eventOf(answer.data.event.id)).toMatchObject({ for_item_id: item, row_version: 1 });
    expect((await attempts(id))[0].attempted_action.set).toEqual({
      title: "Renew the plates",
      first: "2027-04-30",
      last: "2027-04-30",
    });
    const two = await propose({ ...day, target: c.source(TASKS) }, { kind: "task_change" });
    expect(await approve(two)).toMatchObject({ outcome: "committed", data: { event: { id: answer.data.event.id } } });
    expect((await attempts(two))[0].attempted_action.set).toEqual({
      title: "Renew the plates",
      day: "2027-04-30",
      time: null,
      zone: null,
    });
    const bases = await sql(
      "select purpose, base_value from life.external_target where event_id = $1 order by purpose",
      answer.data.event.id,
    );
    expect(bases).toMatchObject([
      {
        purpose: "calendar",
        base_value: { time: { value: { first: "2027-04-30", last: "2027-04-30" }, origin: "person" } },
      },
      { purpose: "task", base_value: { time: { value: { day: "2027-04-30" }, origin: "person" } } },
    ]);
  });
});

describe("PA-02 health and a change at a provider", () => {
  it("sends the neutral word, and never a text from before the marking", async () => {
    await c.calendar.list(
      MON,
      [entry("a", WED, "10:00", { title: "Heart clinic", about_health: "yes" }), entry("o", THU), occurrence("s", THU)],
      { hour: "21" },
    );
    const made = { start: at("09:00", "2027-04-22"), end: at("10:00", "2027-04-22"), target: c.source(CALENDAR) };
    const id = await propose(made, { kind: "appointment", title: "Heart clinic", marker: a.self });
    expect((await detail(id)).data.change).toMatchObject({ private_text: true, sends: { text: "Appointment" } });
    await approve(id);
    expect((await attempts(id))[0].attempted_action.set).toMatchObject({ title: "Appointment" });
    const late = await propose(
      { ...made, start: at("11:00", "2027-04-22"), end: at("12:00", "2027-04-22") },
      { kind: "appointment", title: "Scan of the knee" },
    );
    await sql("update life.proposal set health_subject_id = $2 where proposal_id = $1", late, a.self);
    expect((await detail(late)).data.blocked_by).toBe("text_needed");
    expect(await decide(late, "approve")).toMatchObject({ current: { fields: { because: "text_needed" } } });
    await decide(late, "correct", { changes: { change: { start: at("11:30", "2027-04-22") } } });
    expect(await decide(late, "approve")).toMatchObject({ outcome: "committed" });
    expect((await attempts(late))[0].attempted_action.set.title).toBe("Appointment");
  });
});

describe("PA-02 a change that is out of date", () => {
  it("ends one that waits when a later one moves the same event, and says so", async () => {
    const one = await about("a", { after: when(THU, "11:00") });
    await approve(one);
    const two = await about("a", { after: when(THU, "15:00") });
    const answer = await approve(two);
    expect(answer.data.ended_changes).toMatchObject([{ proposal: one }]);
    expect(await proposalOf(one)).toMatchObject({ state: "withdrawn" });
    expect((await waiting(at("10:05"))).map((x) => x.set.start)).toEqual([hour(THU, "15:00").start]);
  });

  it("keeps one whose values still stand", async () => {
    const one = await about("a", { after: when(THU, "11:00") });
    await approve(one);
    await approve(await about("a", { text: "Tire change" }));
    expect(await proposalOf(one)).toMatchObject({ state: "approved" });
    expect(await waiting(at("10:05"))).toHaveLength(2);
  });

  it("is not approved or tried again when the record has other values", async () => {
    const id = await about("a", { after: when(THU, "11:00") });
    const other = await about("a", { after: when(THU, "16:00") });
    await approve(other);
    expect((await detail(id)).data.blocked_by).toBe("out_of_date");
    expect(await approve(id)).toMatchObject({
      outcome: "stale_version",
      current: { fields: { because: "record_changed" } },
    });
    const [effect] = await attempts(other);
    await c.run.attempt(effect.effect_id, "refused", at("10:07"), { why: "provider_refused" });
    await c.run.ask(effect.effect_id, at("10:10"));
    await c.run.checked(effect.effect_id, 1, "absent", at("10:12"), { read_at: at("10:11"), found: entry("a", WED) });
    expect((await detail(other, at("10:15"))).data.decisions).toContain("retry");
    await approve(await about("a", { after: when(THU, "17:00") }), {}, at("10:16"));
    expect((await detail(other, at("10:17"))).data.decisions).not.toContain("retry");
    expect(await decide(other, "retry", {}, at("10:18"))).toMatchObject({ outcome: "stale_version" });
  });

  it("ends the completion that waits when the item is opened again", async () => {
    const { event_id } = await entryOf("t");
    const id = await about("t", { action: "complete" }, { kind: "task_change" });
    await approve(id);
    const [{ obligation_id, row_version }] = await itemsOf(event_id);
    await calls.send(obligation_id, { action: "reopen", expected_version: row_version }, { on: at("10:03") });
    expect(await proposalOf(id)).toMatchObject({ state: "withdrawn" });
  });
});

describe("PA-02 the value before the change", () => {
  const base = async (ref: string) => (await entryOf(ref)).base_value;

  it("is what the calendar or a person said last, and never what only an approval wrote", async () => {
    await approve(await about("a", { after: when(THU, "11:00") }));
    const first = (await base("a")).time;
    expect(first).toMatchObject({ value: { start: hour(WED, "10:00").start }, origin: "reading" });
    await approve(await about("a", { after: when(THU, "15:00") }), {}, at("10:05"));
    expect((await base("a")).time).toEqual(first);
    // Once the calendar shows the approved value, it is the value before the next change.
    await c.calendar.list(
      MON,
      [entry("a", THU, "15:00"), entry("o", THU, "10:00", { other_people: true }), occurrence("s", THU)],
      { hour: "21" },
    );
    await approve(await about("a", { after: when(THU, "17:00") }), {}, at("21:30"));
    expect((await base("a")).time).toMatchObject({ value: { start: hour(THU, "15:00").start }, origin: "reading" });
  });
});
