// PA-02, part D: Aidar and a provider hold two values (Data Design 09, A calendar or task change, rule 6). Both are shown, and a
// person settles it. Nothing of the event changes by itself.
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Any, allDay, CALENDAR, entry, occurrence } from "./calendar-run.ts";
import { itemCalls } from "./item-calls.ts";
import { at, hour, MON, providerChanges, THU, utc, WED, WRITES } from "./provider-changes.ts";
import type { Row } from "./rows.ts";
import type { Actor } from "./seed.ts";
import { seedSources } from "./slice-seed.ts";
import { connectClient, keepSessions, useDatabase } from "./suite.ts";
import { TASKS, task, weekly } from "./tasks-run.ts";

const db = useDatabase("differences");
let a: Actor;
let operator: Buffer;
const c = providerChanges(
  db,
  () => a,
  () => operator,
);
const { sql, entryOf, eventOf, itemsOf, remindersOf, attempts, proposalOf, about, propose, decide, approve } = c;
const { differences, answer, settle } = c;
const calls = itemCalls(db);
const FRI = "2027-04-16";
const when = (day: string, time: string) => ({ start: at(time, day), end: null, zone: "America/Toronto" });
const reminder = (event: string, day: string, days: number) =>
  sql(
    "insert into life.reminder (tenant_id, event_id, for_date, lead_days, remind_on) values ($1, $2, $3::date, $4::integer, $3::date - $4::integer)",
    ...[a.tenant, event, day, days],
  );
const others = [entry("o", THU, "10:00", { other_people: true }), occurrence("s", THU)];
/** An instant as the service writes it */
const shown = (time: string) => utc(time).replace("Z", "+00:00");
/** The calendar is read again at an hour of Monday. */
const lists = (entries: Any[], time = "21") => c.calendar.list(MON, [...entries, ...others], { hour: time });
const moved = async (day = THU, time = "11:00", now = at("10:00")) => {
  const id = await about("a", { after: when(day, time) });
  await approve(id, {}, now);
  return id;
};
/** Another value that a person gives in Aidar. */
const correct = (event: string, changes: Row, now: string) =>
  calls.run("life.next_version($1, $2, 'event.corrected', $receipt)", [event, changes], { on: now });
const eventId = async (ref = "a") => (await entryOf(ref)).event_id as string;
const only = async (event: string, now?: string): Promise<Any> => {
  const all = await differences(event, now);
  expect(all).toHaveLength(1);
  return all[0];
};

beforeAll(async () => {
  a = db.seed.actors["U-A1"] as Actor;
  await seedSources(db.admin, { "WS-A": a, "WS-B": db.seed.actors["U-B1"] as Actor }, "2027-04-12T07:30:00-04:00");
  await keepSessions(db.admin);
  const health = { read: [a.self], add: [a.self] };
  operator = await connectClient(db.admin, a, [...WRITES, "aidar.health.read", "aidar.health.write"], health);
});
beforeEach(async () => {
  await c.reset();
  await lists([entry("a", WED)], "09");
  await c.tasks.list(MON, [task("t", WED), weekly("w", WED, "09:30")]);
  await c.allow(CALENDAR);
  await c.allow(TASKS);
});

describe("PA-02 the two values of an entry", () => {
  it("are none while both agree", async () => {
    expect(await differences(await eventId())).toEqual([]);
  });

  it("are on the way while an approved change carries the value of Aidar", async () => {
    await moved();
    expect(await only(await eventId())).toEqual({
      target: (await entryOf("a")).external_target_id,
      version: 2,
      source: c.source(CALENDAR),
      source_alias: expect.any(String),
      provider: "microsoft",
      ...{ basis: "read", read_at: shown(at("09:05")), base_at: null, no_entry: false },
      ...{ state: "on_the_way", answered_on: null, provider_does: null, answers: [] },
      fields: [
        {
          field: "when",
          aidar: { value: { at: hour(THU, "11:00").start }, by: "user", at: shown(at("10:00")) },
          other: { value: { at: hour(WED, "10:00").start }, by: "provider", at: shown(at("09:05")) },
          reminder_uses: "aidar",
        },
        {
          field: "ends",
          aidar: { value: { at: hour(THU, "11:00").end }, by: "user", at: shown(at("10:00")) },
          other: { value: { at: hour(WED, "10:00").end }, by: "provider", at: shown(at("09:05")) },
          reminder_uses: null,
        },
      ],
    });
  });

  it("are a question once the change is withdrawn, and the reminder uses the earlier one", async () => {
    await decide(await moved(), "withdraw", {}, at("10:20"));
    expect(await only(await eventId())).toMatchObject({
      ...{ state: "open", provider_does: "takes", answers: ["provider", "aidar", "send"] },
      fields: [{ field: "when", reminder_uses: "other" }, { field: "ends" }],
    });
  });

  it("go back to the calendar with the reminder and the open item", async () => {
    const event = await eventId();
    await reminder(event, WED, 1);
    await calls.make({ title: "Bring the papers", event_id: event, due_on: WED, remind_on: "2027-04-13" }, { on: MON });
    await decide(await moved(), "withdraw", {}, at("10:20"));
    const answered = await settle(event, "provider");
    expect(answered).toMatchObject({
      outcome: "committed",
      data: {
        ...{ event_id: event, row_version: 3, disposition: "provider", reminder_on: "2027-04-13" },
        ...{ item: { state: "open", due: WED }, kept_next: null, ended_changes: [], proposal: null },
      },
    });
    expect(await eventOf(event)).toMatchObject({
      ...{
        row_version: 3,
        state: "confirmed",
        starts_at: new Date(at("10:00", WED)),
        ends_at: new Date(at("11:00", WED)),
      },
      ...{ change_key: "event.taken_from_provider", actor_kind: "user", receipt_id: answered.data.receipt_id },
    });
    expect(await remindersOf(event)).toEqual([
      "2027-04-13 for 2027-04-14 active",
      "2027-04-14 for 2027-04-15 cancelled",
    ]);
    expect(await differences(event)).toEqual([]);
  });

  it("bring back a reminder that had no place at the new day", async () => {
    const event = await eventId();
    await reminder(event, WED, 1);
    // For a day so near there was no reminder any more.
    await decide(await moved(MON, "18:00"), "withdraw", {}, at("10:20"));
    expect(await remindersOf(event)).toEqual(["2027-04-13 for 2027-04-14 cancelled"]);
    await settle(event, "provider");
    expect(await remindersOf(event)).toEqual(["2027-04-13 for 2027-04-14 active"]);
  });

  it("stay as they are after the answer of Aidar, until one of them changes", async () => {
    const event = await eventId();
    await decide(await moved(), "withdraw", {}, at("10:20"));
    expect(await settle(event, "aidar")).toMatchObject({
      outcome: "committed",
      data: { disposition: "aidar", row_version: 2 },
    });
    expect(await only(event)).toMatchObject({
      state: "answered",
      answered_on: MON,
      answers: ["provider", "aidar", "send"],
    });
    await lists([entry("a", WED)], "15");
    expect(await only(event, at("15:10"))).toMatchObject({ state: "answered" });
    await lists([entry("a", FRI)]);
    expect(await only(event, at("21:10"))).toMatchObject({
      ...{ state: "open", fields: [{ other: { value: { at: hour(FRI, "10:00").start } } }, {}] },
    });
    await settle(event, "aidar", at("21:20"));
    await moved(THU, "15:00", at("21:25"));
    await decide(
      (await sql("select proposal_id from life.proposal where state = 'approved'"))[0].proposal_id,
      ...(["withdraw", {}, at("21:30")] as const),
    );
    expect(await only(event, at("21:31"))).toMatchObject({ state: "open" });
  });

  it("are compared per field, and an answer names what it covers", async () => {
    const event = await eventId();
    await decide(await moved(), "withdraw", {}, at("10:20"));
    await settle(event, "aidar");
    await correct(event, { title: "Tire change" }, at("10:40"));
    expect(await only(event, at("10:41"))).toMatchObject({
      state: "open",
      fields: [
        {
          field: "what",
          aidar: { value: { text: "Tire change" } },
          other: { value: { text: "Entry a" } },
          reminder_uses: null,
        },
      ],
    });
    await settle(event, "provider", at("10:45"));
    expect(await eventOf(event)).toMatchObject({ title: "Entry a", starts_at: new Date(at("11:00", THU)) });
    expect(await only(event, at("10:46"))).toMatchObject({
      state: "answered",
      fields: [{ field: "when" }, { field: "ends" }],
    });
  });

  it("are a question at once when the event is corrected while a change is on the way", async () => {
    const event = await eventId();
    const id = await about("a", { text: "Tire change" });
    await approve(id);
    await correct(event, { title: "Tire change, bay 2" }, at("10:05"));
    expect(await only(event, at("10:06"))).toMatchObject({ state: "open", fields: [{ field: "what" }] });
  });

  it("show the value that the operator read last, also after a failure and after the withdrawal", async () => {
    const event = await eventId();
    const id = await moved();
    const [effect] = await attempts(id);
    await c.run.attempt(effect.effect_id, "different", at("10:07"), {
      before: { read_at: at("10:06"), found: entry("a", FRI, "08:00") },
    });
    expect(await only(event)).toMatchObject({
      ...{
        state: "open",
        read_at: shown(at("10:06")),
        fields: [{ other: { value: { at: hour(FRI, "08:00").start } } }, {}],
      },
    });
    // The answer closes the change that carried this value.
    const answered = await settle(event, "provider", at("10:10"));
    expect(answered).toMatchObject({ outcome: "committed" });
    expect(await proposalOf(id)).toMatchObject({ state: "closed" });
    expect(await eventOf(event)).toMatchObject({ starts_at: new Date(at("08:00", FRI)) });
  });

  it("come back with a report after the withdrawal, and the answer clears its mark", async () => {
    const event = await eventId();
    const id = await moved();
    const [effect] = await attempts(id);
    await decide(id, "withdraw", { keep: { side: "provider", ...(await c.token(event)) } }, at("10:20"));
    expect(await eventOf(event)).toMatchObject({ row_version: 3, starts_at: new Date(at("10:00", WED)) });
    expect(await differences(event, at("10:21"))).toEqual([]);
    await c.run.attempt(effect.effect_id, "written", at("10:30"), {
      readback: { read_at: at("10:29"), found: entry("a", THU, "11:00") },
    });
    expect(await only(event, at("10:31"))).toMatchObject({
      ...{
        state: "open",
        fields: [
          { aidar: { value: { at: hour(WED, "10:00").start } }, other: { value: { at: hour(THU, "11:00").start } } },
          {},
        ],
      },
    });
    expect((await attempts(id))[0]).toMatchObject({ late_open: true });
    await settle(event, "provider", at("10:35"));
    expect(await eventOf(event)).toMatchObject({ starts_at: new Date(at("11:00", THU)) });
    expect((await attempts(id))[0]).toMatchObject({ late_open: false, state: "verified" });
  });

  it("give back what stood before two approvals", async () => {
    const event = await eventId();
    await reminder(event, WED, 1);
    await moved();
    const two = await moved(THU, "15:00", at("10:05"));
    await decide(two, "withdraw", {}, at("10:20"));
    await settle(event, "provider");
    expect(await eventOf(event)).toMatchObject({ starts_at: new Date(at("10:00", WED)), state: "confirmed" });
    expect(await remindersOf(event)).toContain("2027-04-13 for 2027-04-14 active");
  });
});

describe("PA-02 an entry that is cancelled or gone", () => {
  it("stands again with its reminder and its item when an approved cancellation is taken back", async () => {
    const event = await eventId();
    await reminder(event, WED, 1);
    const item = await calls.make(
      { title: "Bring the papers", event_id: event, due_on: WED, remind_on: "2027-04-13" },
      { on: MON },
    );
    const id = await about("a", { action: "cancel" });
    await approve(id);
    expect(await only(event)).toMatchObject({
      state: "on_the_way",
      fields: [
        {
          field: "state",
          aidar: { value: { word: "cancelled" }, by: "user" },
          other: { value: { word: "stands" }, by: "provider" },
        },
      ],
    });
    await decide(id, "withdraw", {}, at("10:20"));
    expect(await only(event)).toMatchObject({ state: "open", provider_does: "reopens" });
    expect(await settle(event, "provider")).toMatchObject({ data: { item: { id: item, state: "open", due: WED } } });
    expect(await eventOf(event)).toMatchObject({ state: "confirmed", starts_at: new Date(at("10:00", WED)) });
    expect(await remindersOf(event)).toEqual(["2027-04-13 for 2027-04-14 active"]);
    expect(await remindersOf(item)).toEqual(["2027-04-13 for 2027-04-14 active"]);
    expect(await differences(event)).toEqual([]);
  });

  it("are two values when the calendar has it no more and a person had changed it", async () => {
    const event = await eventId();
    await correct(event, { title: "Tire change" }, at("09:30"));
    await settle(event, "aidar", at("09:31"));
    await lists([], "15");
    await c.calendar.check(MON, "15", [
      c.calendar.ask({ entry_ref: "a", series_ref: null, occurrence_on: null }, "gone"),
    ]);
    expect(await only(event, at("15:20"))).toMatchObject({
      ...{ state: "open", basis: "read", no_entry: true, provider_does: null, answers: ["aidar", "send"] },
      fields: [{ field: "state", aidar: { value: { word: "stands" } }, other: { value: null } }],
    });
    const sent = await settle(event, "send", at("15:30"));
    expect(await proposalOf(sent.data.proposal)).toMatchObject({ kind: "calendar_change", state: "proposed" });
    await approve(sent.data.proposal, {}, at("15:31"));
    expect((await attempts(sent.data.proposal))[0].attempted_action).toMatchObject({
      action: "create",
      set: { title: "Tire change", ...hour(WED, "10:00") },
    });
    expect(await only(event, at("15:32"))).toMatchObject({ state: "on_the_way" });
  });

  it("takes a cancellation that the operator found there", async () => {
    const event = await eventId();
    const [effect] = await attempts(await moved());
    await c.run.attempt(effect.effect_id, "different", at("10:07"), {
      before: { read_at: at("10:06"), found: entry("a", WED, "10:00", { status: "cancelled" }) },
    });
    expect(await only(event)).toMatchObject({
      ...{ state: "open", provider_does: "cancels", answers: ["provider", "aidar"] },
      fields: [{ field: "state", aidar: { value: { word: "stands" } }, other: { value: { word: "cancelled" } } }],
    });
    await settle(event, "provider");
    expect(await eventOf(event)).toMatchObject({ state: "cancelled", starts_at: new Date(at("11:00", THU)) });
    expect(await differences(event)).toEqual([]);
  });

  it("is no question any more when the event is cancelled as well", async () => {
    const event = await eventId();
    await correct(event, { title: "Tire change" }, at("09:30"));
    await lists([], "15");
    await c.calendar.check(MON, "15", [
      c.calendar.ask({ entry_ref: "a", series_ref: null, occurrence_on: null }, "gone"),
    ]);
    await correct(event, { state: "cancelled" }, at("15:10"));
    expect(await differences(event, at("15:20"))).toEqual([]);
  });

  it("knows no entry for an appointment that an approval made, and withdraws it with its item", async () => {
    const id = await propose(
      { ...hour("2027-04-22", "09:00"), target: c.source(CALENDAR) },
      { kind: "appointment", title: "Tire change" },
    );
    const event = (await approve(id)).data.event.id;
    const [{ obligation_id: item }] = await itemsOf(event);
    expect(await only(event)).toMatchObject({
      ...{ state: "on_the_way", basis: "before_change", read_at: null, base_at: shown(at("10:00")), no_entry: true },
      fields: [
        { field: "what", other: { value: null, by: null } },
        { field: "when", other: { value: null }, reminder_uses: "aidar" },
        { field: "ends" },
      ],
    });
    await decide(id, "withdraw", {}, at("10:20"));
    expect(await only(event)).toMatchObject({ state: "open", provider_does: "withdraws" });
    expect(await settle(event, "provider")).toMatchObject({ data: { item: { id: item, state: "withdrawn" } } });
    expect(await eventOf(event)).toMatchObject({ state: "withdrawn" });
    expect(await differences(event)).toEqual([]);
  });
});

describe("PA-02 the value before the change", () => {
  const plates = async () => {
    const item = await calls.make(
      { title: "Renew the plates", due_on: "2027-04-30", remind_on: "2027-04-29" },
      { on: MON },
    );
    const record = { kind: "deadline", id: item, version: 1 };
    const id = await propose({
      action: "create",
      record,
      target: c.source(CALENDAR),
      text: "Renew the plates",
      after: { start: "2027-05-04" },
    });
    const event = (await decide(id, "approve")).data.event.id as string;
    return { item, id, event };
  };

  it("stands beside a new date of which nothing was read, and comes back with its reminder", async () => {
    const { item, id, event } = await plates();
    expect(await itemsOf(event)).toMatchObject([{ day: "2027-05-04" }]);
    await decide(id, "withdraw", {}, at("10:20"));
    expect(await only(event)).toMatchObject({
      ...{ state: "open", basis: "before_change", read_at: null, no_entry: true, provider_does: "takes" },
      fields: [
        {
          field: "when",
          aidar: { value: { on: "2027-05-04" } },
          other: { value: { on: "2027-04-30" }, by: "user" },
          reminder_uses: "other",
        },
      ],
    });
    await settle(event, "provider");
    expect(await itemsOf(event)).toMatchObject([{ obligation_id: item, day: "2027-04-30", state: "open" }]);
    expect(await remindersOf(item)).toEqual([
      "2027-04-29 for 2027-04-30 active",
      "2027-05-03 for 2027-05-04 cancelled",
    ]);
    expect(await differences(event)).toEqual([]);
  });

  it("is still the one before both after a second approval and a corrected text", async () => {
    const { item, id, event } = await plates();
    const [{ row_version }] = await itemsOf(event);
    const two = await propose({
      ...{ action: "create", record: { kind: "deadline", id: item, version: row_version }, target: c.source(CALENDAR) },
      ...{ text: "Renew the plates", after: { start: "2027-05-06" } },
    });
    await decide(id, "withdraw", {}, at("10:04"));
    await approve(two, {}, at("10:05"));
    await calls.change(item, { title: "Renew both plates" }, { on: at("10:10") });
    await decide(two, "withdraw", {}, at("10:20"));
    expect(await only(event)).toMatchObject({ fields: [{ field: "when", other: { value: { on: "2027-04-30" } } }] });
    await settle(event, "provider");
    expect(await itemsOf(event)).toMatchObject([{ day: "2027-04-30", title: "Renew both plates" }]);
  });
});

describe("PA-02 the two values of a task", () => {
  it("opens the item again with its date when its completion is taken back", async () => {
    const event = await eventId("t");
    const [{ obligation_id: item }] = await itemsOf(event);
    const id = await about("t", { action: "complete" }, { kind: "task_change" });
    await approve(id);
    expect(await only(event)).toMatchObject({
      state: "on_the_way",
      fields: [{ field: "state", aidar: { value: { word: "done" } }, other: { value: { word: "open" } } }],
    });
    await decide(id, "withdraw", {}, at("10:20"));
    expect(await settle(event, "provider")).toMatchObject({ data: { item: { id: item, state: "open", due: WED } } });
    expect(await differences(event)).toEqual([]);
  });

  it("can be completed there as well after it was done here", async () => {
    const event = await eventId("t");
    const [{ obligation_id: item }] = await itemsOf(event);
    await calls.end(item, "done", { on: MON });
    expect(await only(event)).toMatchObject({
      state: "open",
      provider_does: "reopens",
      answers: ["provider", "aidar", "send"],
    });
    const { data } = await settle(event, "send");
    expect(await settle(event, "send")).toMatchObject({ data: { proposal: data.proposal } });
    await approve(data.proposal, {}, at("10:31"));
    expect((await attempts(data.proposal))[0].attempted_action).toMatchObject({ action: "complete", set: {} });
  });

  it("names the date as due, and a task without a time keeps only its day", async () => {
    const event = await eventId("t");
    const id = await about("t", { after: { start: THU } }, { kind: "task_change" });
    await approve(id);
    await decide(id, "withdraw", {}, at("10:20"));
    expect(await only(event)).toMatchObject({
      ...{
        source: c.source(TASKS),
        fields: [
          { field: "due", aidar: { value: { on: THU } }, other: { value: { on: WED } }, reminder_uses: "other" },
        ],
      },
    });
    await settle(event, "provider");
    expect(await itemsOf(event)).toMatchObject([{ day: WED }]);
  });

  it("can only be kept when nobody knows what became of the occurrence", async () => {
    const event = await eventId("w");
    const { missing } = (await c.tasks.list(MON, [task("t", WED), weekly("w", "2027-04-21", "09:30")], { hour: "22" }))
      .data;
    await c.tasks.check(MON, "22", [[missing.tasks[0], "cannot_read"]]);
    expect(await only(event, at("22:30"))).toMatchObject({
      ...{ state: "open", provider_does: null, answers: ["aidar"] },
      fields: [{ field: "state", aidar: { value: { word: "open" } }, other: { value: { word: "unknown" } } }],
    });
    expect(await answer(event, "provider", await c.token(event, at("22:30")), at("22:30"))).toMatchObject({
      ...{ outcome: "invalid", issues: [{ path: ["answer"], reason: "issue.not_allowed" }] },
    });
    await settle(event, "aidar", at("22:31"));
    expect(await only(event, at("22:32"))).toMatchObject({ state: "answered" });
  });
});

describe("PA-02 the answer to a difference", () => {
  it("names the version and the time that the page showed", async () => {
    const event = await eventId();
    await decide(await moved(), "withdraw", {}, at("10:20"));
    const token = await c.token(event);
    for (const wrong of [
      { event_version: token.event_version + 1 },
      { read_at: at("08:00") },
      { read_at: undefined, base_at: token.read_at },
    ] as Row[])
      expect(await answer(event, "provider", { ...token, ...wrong })).toMatchObject({
        outcome: "stale_version",
        current: { row_version: 2, fields: { difference: [{ state: "open" }] } },
      });
    expect(await eventOf(event)).toMatchObject({ row_version: 2 });
  });

  it("is refused when there is nothing to answer, or while it is on the way", async () => {
    const event = await eventId();
    const target = (await entryOf("a")).external_target_id;
    const nothing = { event_version: 1, read_at: at("09:05") };
    expect(await answer(event, "aidar", nothing, undefined, target)).toMatchObject({ outcome: "stale_version" });
    await moved();
    expect(await answer(event, "aidar", await c.token(event))).toMatchObject({
      ...{ outcome: "invalid", issues: [{ path: ["answer"], reason: "issue.not_allowed" }] },
    });
  });

  it("is written once, and its receipt holds no value", async () => {
    const event = await eventId();
    await decide(await moved(), "withdraw", {}, at("10:20"));
    const body = { ...(await c.token(event)), answer: "provider", target: (await entryOf("a")).external_target_id };
    const key = "4b0a4f0e-1a3a-4b65-9f0c-6f3c0f7c2a11";
    const first = await c.write(
      "rest:answerDifference",
      "api.answer_difference",
      { id: event, ...body },
      at("10:30"),
      a,
      key,
    );
    expect(first.outcome).toBe("committed");
    const again = await c.write(
      "rest:answerDifference",
      "api.answer_difference",
      { id: event, ...body },
      at("10:31"),
      a,
      key,
    );
    expect(again).toEqual({ ...first, outcome: "replay" });
    const [receipt] = await sql("select result from ops.receipt where receipt_id = $1", first.data.receipt_id);
    expect(JSON.stringify(receipt.result)).not.toMatch(/2027-04|Entry a/);
    expect(
      await sql(
        "select outcome, reason_code from ops.audit_event where action = 'answer_difference' and object_id = $1",
        event,
      ),
    ).toEqual([{ outcome: "committed", reason_code: "provider" }]);
  });

  it("belongs to the workspace, and shows a marked title as a word only", async () => {
    const event = await eventId();
    await decide(await moved(), "withdraw", {}, at("10:20"));
    const b = db.seed.actors["U-B1"] as Actor;
    const body = {
      id: event,
      target: (await entryOf("a")).external_target_id,
      answer: "aidar",
      event_version: 2,
      read_at: at("09:05"),
    };
    expect(await c.write("rest:answerDifference", "api.answer_difference", body, at("10:30"), b)).toEqual({
      outcome: "not_found",
    });
  });

  it("comes with the withdrawal or the closing, and covers what differs afterwards", async () => {
    const event = await eventId();
    const id = await moved();
    const token = await c.token(event);
    expect(await decide(id, "withdraw", { keep: { side: "aidar", ...token, event_version: 9 } })).toMatchObject({
      ...{ outcome: "stale_version", current: { fields: { because: "record_changed" } } },
    });
    expect(await proposalOf(id)).toMatchObject({ state: "approved" });
    const open = await decide(id, "withdraw", {}, at("10:20"));
    expect(open).toMatchObject({ data: { difference_open: true } });
    const two = await moved(THU, "15:00", at("10:25"));
    const kept = await decide(
      two,
      "withdraw",
      { keep: { side: "aidar", ...(await c.token(event, at("10:26"))) } },
      at("10:27"),
    );
    expect(kept).toMatchObject({ outcome: "committed", data: { difference_open: false } });
    expect(await only(event, at("10:28"))).toMatchObject({ state: "answered" });
  });
});

describe("PA-02 whole days and words", () => {
  it("shows the days of an entry, and its text as the person meant it for the provider", async () => {
    await lists([allDay("d", WED, WED), entry("a", WED)], "15");
    const event = await eventId("d");
    const id = await about("d", { after: { start: THU, end: FRI } });
    await approve(id, {}, at("15:10"));
    await decide(id, "withdraw", {}, at("15:11"));
    expect(await only(event, at("15:12"))).toMatchObject({
      fields: [
        { field: "when", aidar: { value: { on: THU } }, other: { value: { on: WED } } },
        { field: "ends", aidar: { value: { on: FRI } }, other: { value: { on: WED } } },
      ],
    });
  });

  it("sends no private text, and a neutral word is no difference", async () => {
    await lists([entry("a", WED), entry("h", WED, "10:00", { title: "Heart clinic", about_health: "yes" })], "15");
    const event = await eventId("h");
    const id = await about("h", { text: "Appointment" }, { marker: a.self });
    await approve(id, {}, at("15:10"));
    expect(await eventOf(event)).toMatchObject({ title: "Heart clinic" });
    expect(await only(event, at("15:11"))).toMatchObject({
      ...{
        state: "on_the_way",
        fields: [
          { field: "what", aidar: { value: { text: "Appointment" } }, other: { value: { text: "Heart clinic" } } },
        ],
      },
    });
    const [effect] = await attempts(id);
    await c.run.attempt(effect.effect_id, "written", at("15:20"), {
      readback: {
        read_at: at("15:19"),
        found: entry("h", WED, "10:00", { title: "Appointment", about_health: "yes" }),
      },
    });
    expect(await differences(event, at("15:21"))).toEqual([]);
  });
});
