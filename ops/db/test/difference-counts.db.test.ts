// PA-02, part D: while Aidar and a provider hold two values, the earlier one holds for Today, the agenda and the lists, and the event is
// one member of the failures until its last day has passed (Data Design 09, A calendar or task change, rule 6).
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Any, allDay, CALENDAR, entry, occurrence } from "./calendar-run.ts";
import { itemCalls } from "./item-calls.ts";
import { at, MON, providerChanges, THU, utc, WED, WRITES } from "./provider-changes.ts";
import type { Row } from "./rows.ts";
import type { Actor } from "./seed.ts";
import { seedSources } from "./slice-seed.ts";
import { callApi, connectClient, keepSessions, useDatabase } from "./suite.ts";
import { TASKS, task } from "./tasks-run.ts";

const db = useDatabase("difference_counts");
let a: Actor;
let operator: Buffer;
const c = providerChanges(
  db,
  () => a,
  () => operator,
);
const { sql, entryOf, itemsOf, attempts, about, decide, approve, answer, settle } = c;
const calls = itemCalls(db);
const TUE = "2027-04-13";
const FRI = "2027-04-16";
const when = (day: string, time: string) => ({ start: at(time, day), end: null, zone: "America/Toronto" });
const reminder = (event: string, day: string, days: number) =>
  sql(
    "insert into life.reminder (tenant_id, event_id, for_date, lead_days, remind_on) values ($1, $2, $3::date, $4::integer, $3::date - $4::integer)",
    ...[a.tenant, event, day, days],
  );
const others = [entry("o", THU, "10:00", { other_people: true }), occurrence("s", THU)];
const eventId = async (ref = "a") => (await entryOf(ref)).event_id as string;
const itemId = async (ref = "t") => (await itemsOf(await eventId(ref)))[0].obligation_id as string;
/** An approved new time that was taken back, so that Aidar holds another one than the calendar. */
const moved = async (day = THU, time = "11:00") => {
  const id = await about("a", { after: when(day, time) });
  await approve(id);
  await decide(id, "withdraw", {}, at("10:20"));
  return eventId();
};
/** The same for a task. */
const taskMoved = async (day = THU) => {
  const id = await about("t", { after: { start: day } }, { kind: "task_change" });
  await approve(id);
  await decide(id, "withdraw", {}, at("10:20"));
  return itemId();
};
async function ask(route: string, name: string, input: Row, now: string, who = a): Promise<Any> {
  await keepSessions(db.admin);
  return callApi<Any>(db.app, ["user", who.session, `rest:${route}`], name, input, { now });
}
const home = (now: string, who = a) => ask("getHome", "api.home", { device_class: "phone" }, now, who);
/** The rows behind each count of Home that hold this record. */
async function buckets(record: string, now: string): Promise<string[]> {
  const { snapshot, data } = await home(now);
  const found: string[] = [];
  for (const [bucket, count] of Object.entries<Any>(data.counts)) {
    const page = await ask("listAttention", "api.list_attention", { snapshot, bucket, cursor: null }, now);
    expect(page.data.total).toBe(count.value ?? 0);
    const rows = page.data.rows.filter((row: Any) => row.record_id === record);
    expect(rows.length).toBeLessThan(2);
    if (rows.length) found.push(bucket);
  }
  return found.filter((bucket) => bucket !== "needs_attention").sort();
}
async function rowOf(record: string, now: string, bucket = "processing_failures"): Promise<Any> {
  const { snapshot } = await home(now);
  const page = await ask("listAttention", "api.list_attention", { snapshot, bucket, cursor: null }, now);
  return page.data.rows.find((row: Any) => row.record_id === record);
}
const tasks = async (now: string): Promise<Any[]> => {
  const { data } = await ask("listTasks", "api.list_tasks", {}, now);
  return JSON.parse(JSON.stringify(data.rows ?? data.dated ?? []));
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
  await c.calendar.list(MON, [entry("a", WED), allDay("d", WED, WED), ...others], { hour: "09" });
  await c.tasks.list(MON, [task("t", WED)]);
  await c.allow(CALENDAR);
  await c.allow(TASKS);
});

describe("PA-02 an open difference on Home", () => {
  it("is in no count while both agree, and while the change is on the way", async () => {
    expect(await buckets(await eventId(), at("09:40"))).toEqual([]);
    const id = await about("a", { after: when(THU, "11:00") });
    await approve(id);
    expect(await buckets(await eventId(), at("10:10"))).toEqual([]);
    expect(await buckets(id, at("10:10"))).toEqual(["pending_writeback"]);
  });

  it("is one member of the failures, and its button names what it opens", async () => {
    const event = await moved();
    expect(await buckets(event, at("10:25"))).toEqual(["processing_failures"]);
    expect(await rowOf(event, at("10:25"))).toMatchObject({
      ...{ status: "failed", starts_at: shown(WED, "10:00"), ends_at: shown(WED, "11:00") },
      reason: { key: "why.differs" },
      next_action: { label_key: "action.choose_day", kind: "choose_day" },
      opens: { kind: "difference", id: event },
    });
  });

  it("leaves the failures with the answer, and once the later day has passed", async () => {
    const event = await moved();
    expect(await buckets(event, at("08:00", THU))).toContain("processing_failures");
    expect(await buckets(event, at("08:00", FRI))).toEqual([]);
    await settle(event, "aidar");
    expect(await buckets(event, at("10:40"))).toEqual([]);
  });

  it("counts once beside a failed change of the same event", async () => {
    const id = await about("a", { after: when(THU, "11:00") });
    await approve(id);
    const [effect] = await attempts(id);
    await c.run.attempt(effect.effect_id, "refused", at("10:07"), { why: "provider_refused" });
    const event = await eventId();
    expect(await c.differences(event)).toMatchObject([{ state: "open" }]);
    expect(await buckets(id, at("10:25"))).toEqual(["processing_failures"]);
    expect(await buckets(event, at("10:25"))).toEqual([]);
    await decide(id, "close", {}, at("10:26"));
    expect(await buckets(id, at("10:30"))).toEqual([]);
    expect(await buckets(event, at("10:30"))).toEqual(["processing_failures"]);
  });

  it("names the field when only the text or the state differs", async () => {
    const event = await eventId();
    await calls.run("life.next_version($1, $2, 'event.corrected', $receipt)", [event, { title: "Tire change" }], {
      on: at("09:30"),
    });
    expect(await rowOf(event, at("09:40"))).toMatchObject({ next_action: { kind: "choose_text" } });
    await calls.run("life.next_version($1, $2, 'event.corrected', $receipt)", [event, { state: "cancelled" }], {
      on: at("09:45"),
    });
    expect(await rowOf(event, at("09:50"))).toMatchObject({ next_action: { kind: "choose_state" } });
  });

  it("is seen by nobody of another workspace", async () => {
    await moved();
    const other = db.seed.actors["U-B1"] as Actor;
    expect((await home(at("10:25"), other)).data.counts.processing_failures.value).toBe(0);
  });
});

describe("PA-02 the earlier value of an entry", () => {
  it("holds on the agenda of its day, and the later one from the answer on", async () => {
    const event = await moved();
    expect(await buckets(event, at("08:00", WED))).toEqual(["agenda_today", "processing_failures"]);
    expect(await buckets(event, at("08:00", THU))).toEqual(["processing_failures"]);
    expect((await home(at("08:00", WED))).data.next_appointment).toMatchObject({
      ...{ record_id: event, starts_at: shown(WED, "10:00"), ends_at: shown(WED, "11:00") },
    });
    await settle(event, "aidar");
    expect(await buckets(event, at("08:00", WED))).toEqual([]);
    expect(await buckets(event, at("08:00", THU))).toEqual(["agenda_today"]);
  });

  it("is the one of Aidar when that is earlier", async () => {
    const event = await moved(TUE);
    expect(await buckets(event, at("08:00", TUE))).toEqual(["agenda_today", "processing_failures"]);
    expect(await buckets(event, at("08:00", WED))).toEqual(["processing_failures"]);
    expect(await buckets(event, at("08:00", THU))).toEqual([]);
  });

  it("holds for an entry of whole days", async () => {
    const id = await about("d", { after: { start: THU, end: FRI } });
    await approve(id);
    await decide(id, "withdraw", {}, at("10:20"));
    const event = await eventId("d");
    expect(await c.differences(event)).toMatchObject([{ state: "open" }]);
    expect(await buckets(event, at("08:00", WED))).toEqual(["agenda_today", "processing_failures"]);
  });

  it("still stands when it is cancelled on one side only", async () => {
    const event = await eventId();
    await reminder(event, WED, 1);
    const id = await about("a", { action: "cancel" });
    await approve(id);
    await decide(id, "withdraw", {}, at("10:20"));
    expect(await buckets(event, at("08:00", TUE))).toEqual(["active_reminders", "processing_failures"]);
    expect(await buckets(event, at("08:00", WED))).toEqual(["active_reminders", "agenda_today", "processing_failures"]);
    await settle(event, "aidar");
    expect(await buckets(event, at("08:00", WED))).toEqual([]);
  });

  it("has a reminder of its own beside the one of the later value", async () => {
    const event = await eventId();
    await reminder(event, WED, 1);
    await moved();
    expect(await buckets(event, at("08:00", TUE))).toEqual(["active_reminders", "processing_failures"]);
    expect(await rowOf(event, at("10:25"))).toMatchObject({ remind_on: TUE });
    await settle(event, "aidar");
    expect(await buckets(event, at("08:00", TUE))).toEqual([]);
    expect(await buckets(event, at("08:00", WED))).toEqual(["active_reminders"]);
  });

  it("holds for the open item that goes with the entry", async () => {
    const event = await eventId();
    const item = await calls.make({ title: "Bring the papers", event_id: event, due_on: WED }, { on: MON });
    await moved();
    expect((await itemsOf(event)).map(({ day }) => day)).toEqual([THU]);
    expect(await buckets(item, at("08:00", WED))).toEqual(["due_today", "processing_failures"]);
    expect(await buckets(event, at("08:00", WED))).toEqual(["agenda_today"]);
    expect(await buckets(item, at("08:00", THU))).toEqual(["overdue", "processing_failures"]);
    expect(await rowOf(item, at("08:00", WED), "due_today")).toMatchObject({ deadline: WED });
  });
});

describe("PA-02 the earlier value of a task", () => {
  it("is due first, on Home and in the list of tasks", async () => {
    const item = await taskMoved();
    expect(await buckets(item, at("08:00", WED))).toEqual(["due_today", "processing_failures"]);
    expect(await rowOf(item, at("08:00", WED), "due_today")).toMatchObject({
      ...{ deadline: WED, reason: { key: "why.due_today" } },
    });
    const row = (await tasks(at("08:00", WED))).find(({ id }) => id === item);
    expect(row).toMatchObject({
      ...{ due: WED, days_left: 0, overdue: false, difference_open: true, date_state: "watching" },
      provider: { task_open: true, last_read_at: expect.any(String) },
      opens: { kind: "difference", id: await eventId("t") },
    });
    expect((await tasks(at("08:00", THU))).find(({ id }) => id === item)).toMatchObject({
      overdue: true,
      days_left: -1,
    });
  });

  it("stays done when a person said so, although it is open there", async () => {
    const item = await itemId();
    await calls.end(item, "done", { on: MON });
    expect(await buckets(item, at("08:00", WED))).toEqual(["processing_failures"]);
    expect(await rowOf(item, at("08:00", WED))).toMatchObject({ next_action: { kind: "choose_state" } });
  });

  it("still counts when it is cancelled here and open there", async () => {
    const item = await itemId();
    await calls.end(item, "cancelled", { on: MON });
    expect(await buckets(item, at("08:00", WED))).toEqual(["due_today", "processing_failures"]);
  });

  it("keeps both days on its page", async () => {
    const item = await taskMoved();
    const page = await ask("getEvent", "api.get_event", { id: item }, at("10:25"));
    expect(page.data.difference).toMatchObject([{ fields: [{ field: "due", reminder_uses: "other" }] }]);
    await answer(await eventId("t"), "aidar", await c.token(await eventId("t")));
    expect((await tasks(at("10:40"))).find(({ id }) => id === item)).toMatchObject({
      ...{ due: THU, difference_open: false },
    });
  });
});

function shown(day: string, time: string) {
  return utc(at(time, day)).replace("Z", "+00:00");
}
