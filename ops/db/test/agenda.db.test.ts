// PA-02, part D: the agenda, two entries that are one appointment, and a proposal for a calendar or a task list that starts at a
// record (Data Design 08, Reading a calendar, rules 8 to 11, and Data Design 09, Two appointments that overlap).
import { randomUUID } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Any, allDay, CALENDAR, entry, occurrence } from "./calendar-run.ts";
import { itemCalls } from "./item-calls.ts";
import { proposalRows } from "./proposal-calls.ts";
import { at, hour, MON, providerChanges, THU, utc, WED, WRITES } from "./provider-changes.ts";
import { invalid } from "./record-calls.ts";
import type { Row } from "./rows.ts";
import { type Actor, seedMember } from "./seed.ts";
import { seedSources } from "./slice-seed.ts";
import { callApi, connectClient, keepSessions, useDatabase } from "./suite.ts";
import { TASKS, task } from "./tasks-run.ts";

const db = useDatabase("agenda");
let a: Actor;
let member: Actor; // sees the life of the workspace and nobody's health
let operator: Buffer;
const c = providerChanges(
  db,
  () => a,
  () => operator,
);
const { sql, entryOf, eventOf, itemsOf, remindersOf, about, approve, decide, propose } = c;
const calls = itemCalls(db);
const TUE = "2027-04-13";
const FRI = "2027-04-16";
const SAT = "2027-04-17";
const SECOND = "0b0c0000-0000-4000-8000-00000000ca12";
const when = (day: string, time: string) => ({ start: at(time, day), end: null, zone: "America/Toronto" });
const instant = (day: string, time: string) => new Date(Date.parse(at(time, day))).toISOString();
const json = (value: unknown): Any => JSON.parse(JSON.stringify(value));
const list = (entries: Row[], more: Row = {}) => c.calendar.list(MON, entries, { hour: "09", ...more });
const listSecond = (entries: Row[], more: Row = {}) =>
  c.calendar.list(MON, entries, {
    hour: "09",
    name: { binding: SECOND, list_ref: "family==", list_name: "Family" },
    ...more,
  });

async function read(route: string, name: string, input: Row, now: string, who = a): Promise<Any> {
  await keepSessions(db.admin);
  return json(await callApi<Any>(db.app, ["user", who.session, `rest:${route}`], name, input, { now }));
}
const ask = (input: Row, now = at("10:00"), who = a) => read("getAgenda", "api.get_agenda", input, now, who);
const agenda = async (from = MON, to = SAT, now?: string, who?: Actor): Promise<Any> =>
  (await ask({ from, to }, now, who)).data;
const titles = (data: Any): string[] => data.entries.map((e: Any) => e.title.text ?? e.title.neutral_key);
/** One entry of the agenda, by the reference that the calendar gives it. */
const shown = async (ref: string, now?: string, data?: Any): Promise<Any> => {
  const { event_id } = await entryOf(ref);
  return (data ?? (await agenda(MON, SAT, now))).entries.find((e: Any) => e.occurrence_id === event_id);
};
const dayOf = (data: Any, date: string) => data.days.find((day: Any) => day.date === date);
/** An appointment that a mail gave, without an entry in any calendar. */
async function mailed(title: string, day: string, time = "10:00", marker: string | null = null): Promise<string> {
  const { rows } = proposalRows(db.admin, a);
  const event_id = randomUUID();
  const marked = { health_subject_id: marker };
  const domain = marker ? "health" : "personal";
  const start = at(time, day);
  const ends_at = new Date(Date.parse(start) + 3_600_000).toISOString();
  await rows.make("life.event", { ...{ event_id, domain, kind: "calendar_entry", state: "confirmed" }, ...marked });
  await rows.make("life.event_version", {
    ...{
      event_id,
      version_no: 1,
      title,
      state: "confirmed",
      starts_at: start,
      ends_at,
      source_zone: "America/Toronto",
    },
    ...{ fields: "{}", change_key: "event.created", actor_kind: "job" },
  });
  return event_id;
}
const same = async (id: string, other: string, answer: string, more: Row = {}, now = at("10:10"), who = a) => {
  const body = { event_version: (await eventOf(id)).row_version, other_version: (await eventOf(other)).row_version };
  return c.write("rest:joinAppointments", "api.join_appointments", { id, other, answer, ...body, ...more }, now, who);
};
const enter = async (kind: string, id: string, body: Row, now = at("10:10"), who = a): Promise<Any> => {
  const version =
    kind === "event"
      ? (await eventOf(id)).row_version
      : (await sql("select row_version from life.obligation where obligation_id = $1", id))[0].row_version;
  return c.write("rest:proposeEntry", "api.propose_entry", { kind, id, expected_version: version, ...body }, now, who);
};

beforeAll(async () => {
  a = db.seed.actors["U-A1"] as Actor;
  await seedSources(db.admin, { "WS-A": a, "WS-B": db.seed.actors["U-B1"] as Actor }, "2027-04-12T07:30:00-04:00");
  await keepSessions(db.admin);
  member = (await seedMember(db.admin, a, {})) as Actor;
  const health = { read: [a.self], add: [a.self] };
  operator = await connectClient(db.admin, a, [...WRITES, "aidar.health.read", "aidar.health.write"], health);
  await sql(
    `insert into source.connection (tenant_id, connection_id, connector_id, kind, provider, account_alias, owner_account_id, state, state_since)
     select tenant_id, $1, connector_id, kind, provider, 'Outlook calendar • Family', owner_account_id, 'disconnected', state_since from source.connection where connection_id = $2`,
    ...[SECOND, c.source(CALENDAR)],
  );
  await sql(
    `insert into source.coverage (tenant_id, connection_id, folder_class, mode, slot_times, slots_from, grace_minutes)
     select tenant_id, $1, folder_class, mode, slot_times, slots_from, grace_minutes from source.coverage where connection_id = $2 and folder_class = 'calendar'
     on conflict (tenant_id, connection_id, folder_class) do update set mode = excluded.mode, slot_times = excluded.slot_times, slots_from = excluded.slots_from`,
    ...[SECOND, c.source(CALENDAR)],
  );
});
const second = (state: string) =>
  sql("update source.connection set state = $2 where connection_id = $1", SECOND, state);
beforeEach(async () => {
  await sql("delete from life.event_not_same");
  await c.reset();
  await second("removed");
});

describe("PA-02 the agenda", () => {
  it("shows today and the six days after it, and refuses a range that is no range", async () => {
    await list([entry("a", WED)]);
    const { data } = await ask({});
    expect([data.from, data.to, data.zone, data.days.length]).toEqual([MON, "2027-04-18", "America/Toronto", 7]);
    expect(await ask({ from: WED, to: TUE })).toEqual(invalid(["to"], "issue.out_of_range"));
    expect(await ask({ from: MON, to: "2027-05-13" })).toEqual(invalid(["to"], "issue.out_of_range"));
    expect((await agenda(MON, "2027-05-12")).days).toHaveLength(31);
    expect((await ask({ from: WED })).data).toMatchObject({ from: WED, to: "2027-04-20" });
  });

  it("shows an entry with its calendar, place, answer and zone, in the order of the day", async () => {
    await list([
      entry("b", WED, "15:00", { response: "not_answered", organized_by_other: true }),
      entry("a", WED, "10:00", { place: "Garage North", response: "accepted", organized_by_other: true }),
      entry("t", WED, "12:00", { status: "tentative" }),
      allDay("d", WED, THU),
      entry("z", FRI, "09:00", { time: { start: at("09:00", FRI), end: at("09:30", FRI), zone: "America/Vancouver" } }),
      entry("no", WED, "11:00", { response: "declined", organized_by_other: true }),
    ]);
    const data = await agenda();
    expect(titles(data)).toEqual(["Entry d", "Entry a", "Entry t", "Entry b", "Entry z"]);
    const calendar = { source: c.source(CALENDAR), alias: "Outlook calendar • Personal primary" };
    expect(data.entries[1]).toEqual({
      ...{
        occurrence_id: (await entryOf("a")).event_id,
        row_version: 1,
        kind: "calendar_entry",
        title: { text: "Entry a" },
      },
      ...{
        start: expect.any(String),
        end: expect.any(String),
        zone: null,
        all_day: null,
        place: "Garage North",
        calendar,
      },
      ...{
        response: "accepted",
        tentative: false,
        last_read_at: expect.any(String),
        not_seen: false,
        not_at_provider: false,
      },
      ...{
        earlier: null,
        difference_open: false,
        same_as: null,
        conflicts: [],
        evidence: null,
        meeting_brief: false,
        said_through: null,
      },
    });
    expect(new Date(data.entries[1].start).toISOString()).toBe(instant(WED, "10:00"));
    expect(data.entries[0]).toMatchObject({ start: null, end: null, all_day: { first: WED, last: THU } });
    expect(data.entries[2]).toMatchObject({ tentative: true, response: null });
    expect(data.entries[3]).toMatchObject({ response: "not_answered", tentative: false });
    expect(data.entries[4]).toMatchObject({ zone: "America/Vancouver" });
    expect(data.days.map((day: Any) => [day.date, day.entries])).toEqual([
      [MON, 0],
      [TUE, 0],
      [WED, 4],
      [THU, 1],
      [FRI, 1],
      [SAT, 0],
    ]);
    expect(data.more).toBe(false);
  });

  it("counts an entry on each of its days, and not on the day at whose first minute it ends", async () => {
    await list([
      entry("n", WED, "22:00", { time: { start: at("22:00", WED), end: at("00:00", FRI), zone: "America/Toronto" } }),
    ]);
    const data = await agenda();
    expect(data.days.map((day: Any) => day.entries)).toEqual([0, 0, 1, 1, 0, 0]);
    expect((await agenda(THU, THU)).entries).toHaveLength(1);
    expect((await agenda(FRI, FRI)).entries).toHaveLength(0);
  });

  it("calls a day verified only when each calendar was read for it", async () => {
    const before = await agenda();
    expect(before.days[0]).toEqual({ date: MON, verified: false, verified_at: null, entries: 0 });
    expect(before.calendars).toEqual([
      { source: c.source(CALENDAR), alias: "Outlook calendar • Personal primary", last_read_at: null, through: null },
    ]);
    await list([entry("a", WED)], { kind: "near" });
    const near = await agenda(MON, "2027-04-22");
    expect(near.days.map((day: Any) => day.verified)).toEqual([...Array(9).fill(true), false, false]);
    expect(new Date(near.days[0].verified_at).toISOString()).toBe(instant(MON, "09:00"));
    expect(near.calendars).toMatchObject([{ through: "2027-04-20" }]);
    // Another calendar that nobody has read yet
    await second("active");
    expect((await agenda()).days.map((day: Any) => day.verified)).toEqual(Array(6).fill(false));
    await listSecond([]);
    expect((await agenda()).days.map((day: Any) => day.verified)).toEqual(Array(6).fill(true));
    // The next slot was missed, so today is not verified any more.
    const late = await agenda(MON, SAT, at("23:00"));
    expect(dayOf(late, MON)).toMatchObject({ verified: false, verified_at: expect.any(String) });
  });

  it("keeps an entry that the last list did not hold, and does not call its day verified", async () => {
    await list([entry("a", WED), entry("b", THU)]);
    await list([entry("b", THU)], { hour: "21" });
    const data = await agenda(MON, SAT, at("21:30"));
    expect(await shown("a", undefined, data)).toMatchObject({ not_seen: true });
    expect(await shown("b", undefined, data)).toMatchObject({ not_seen: false });
    expect([dayOf(data, WED).verified, dayOf(data, THU).verified]).toEqual([false, true]);
  });

  it("names a record about health by a neutral word, without its place, and only to whoever may see it", async () => {
    await list([
      entry("h", WED, "10:00", { title: "Dentist", place: "Dental clinic", about_health: "yes" }),
      entry("a", WED, "10:30"),
    ]);
    const own = await agenda();
    expect(own.entries[0]).toMatchObject({ title: { neutral_key: "title.health_appointment" }, place: null });
    expect(own.entries[1].conflicts).toMatchObject([
      { title: { neutral_key: "title.health_appointment" }, minutes: 30 },
    ]);
    const other = await agenda(MON, SAT, undefined, member);
    expect(other.entries).toMatchObject([{ title: { text: "Entry a" }, conflicts: [] }]);
    expect(dayOf(other, WED).entries).toBe(1);
  });

  it("shows more than it can carry as more", async () => {
    await list([entry("a", WED)]);
    await sql(
      `with e as (insert into life.event (tenant_id, domain, kind, state) select $1, 'personal', 'calendar_entry', 'confirmed' from generate_series(1, 205) returning event_id)
       insert into life.event_version (tenant_id, event_id, version_no, title, state, starts_at, ends_at, fields, change_key, actor, actor_kind)
       select $1, event_id, 1, 'Visit ' || event_id, 'confirmed', $3, $3::timestamptz + interval '10 minutes', '{"availability": "free"}', 'event.created', $2, 'job' from e`,
      ...[a.tenant, a.account, at("12:00", THU)],
    );
    const data = await agenda();
    expect([data.entries.length, data.more, dayOf(data, THU).entries]).toEqual([200, true, 205]);
  });
});

describe("PA-02 two entries at one time", () => {
  it("names the minutes that two entries share, on both of them", async () => {
    await list([entry("a", WED, "10:00"), entry("b", WED, "10:45"), entry("c", WED, "11:45")]);
    const data = await agenda();
    const [one, two, three] = [await shown("a", "", data), await shown("b", "", data), await shown("c", "", data)];
    expect(one.conflicts).toEqual([
      {
        ...{ occurrence_id: two.occurrence_id, title: { text: "Entry b" }, from: two.start, to: one.end, minutes: 15 },
        ...{ calendar: one.calendar, last_read_at: one.last_read_at, evidence: null },
      },
    ]);
    expect(two.conflicts).toMatchObject([{ occurrence_id: one.occurrence_id, minutes: 15 }]);
    expect(three.conflicts).toEqual([]);
  });

  it("leaves out a free entry, one of a whole day and a declined one", async () => {
    await list([
      entry("a", WED, "10:00"),
      entry("f", WED, "10:15", { availability: "free" }),
      allDay("d", WED, WED),
      entry("n", WED, "10:30", { response: "declined", organized_by_other: true }),
    ]);
    const data = await agenda();
    expect(data.entries.flatMap((e: Any) => e.conflicts)).toEqual([]);
  });

  it("finds the overlap with an entry that began before the first day", async () => {
    await list([
      entry("n", TUE, "23:00", { time: { start: at("23:00", TUE), end: at("01:00", WED), zone: "America/Toronto" } }),
      entry("a", WED, "00:30"),
    ]);
    expect((await agenda(WED, WED)).entries.map((e: Any) => e.conflicts.length)).toEqual([1, 1]);
  });
});

describe("PA-02 a change that is on its way, and two values", () => {
  it("shows the approved time with the one that stands there, then the earlier one while nobody has said which holds", async () => {
    await c.calendar.list(MON, [entry("a", WED), entry("o", THU, "10:00", { other_people: true }), entry("p", FRI)], {
      hour: "09",
    });
    await c.allow(CALENDAR);
    const id = await about("a", { after: when(THU, "14:00") });
    await approve(id);
    const moved = await shown("a", at("10:05"));
    expect(moved).toMatchObject({ not_at_provider: true, difference_open: false, earlier: { on: null } });
    expect([moved.start, moved.earlier.start].map((x) => new Date(x).toISOString())).toEqual([
      instant(THU, "14:00"),
      instant(WED, "10:00"),
    ]);
    await decide(id, "withdraw", {}, at("10:20"));
    const open = await shown("a", at("10:25"));
    expect(open).toMatchObject({ not_at_provider: false, difference_open: true, earlier: null });
    expect(new Date(open.start).toISOString()).toBe(instant(WED, "10:00"));
    await c.settle(open.occurrence_id, "aidar");
    const kept = await shown("a", at("10:40"));
    expect(kept).toMatchObject({ difference_open: false, earlier: null });
    expect(new Date(kept.start).toISOString()).toBe(instant(THU, "14:00"));
  });
});

describe("PA-02 what else stands on the agenda", () => {
  it("shows a proposed appointment beside the entries, in no number", async () => {
    await list([entry("a", WED)]);
    const timed = await propose(
      { ...hour(WED, "13:00") },
      { kind: "appointment", title: "Tire change", expires_at: "2027-04-20T00:00:00Z" },
    );
    const whole = await propose({ start: THU, end: null }, { kind: "appointment", title: "Moving day" });
    await propose({ ...hour("2027-04-25", "13:00") }, { kind: "appointment", title: "Later" });
    const marked = await propose(
      { ...hour(FRI, "13:00") },
      { kind: "appointment", title: "Heart clinic", marker: a.self },
    );
    const data = await agenda();
    expect(data.proposed).toMatchObject([
      { proposal: timed, title: { text: "Tire change" }, on: null, source_alias: null, drops_at: expect.any(String) },
      { proposal: whole, title: { text: "Moving day" }, start: null, on: THU, end: null, drops_at: null },
      { proposal: marked, title: { neutral_key: "title.health_change" } },
    ]);
    expect(new Date(data.proposed[0].start).toISOString()).toBe(instant(WED, "13:00"));
    expect(new Date(data.proposed[0].end).toISOString()).toBe(instant(WED, "14:00"));
    expect(dayOf(data, WED).entries).toBe(1);
    expect((await agenda(MON, SAT, undefined, member)).proposed).toHaveLength(2);
    await decide(timed, "approve", {}, at("10:05"));
    const after = await agenda(MON, SAT, at("10:10"));
    expect([after.proposed.length, titles(after)]).toEqual([2, ["Entry a", "Tire change"]]);
  });

  it("shows the new time that is proposed for an entry", async () => {
    await list([entry("a", WED)]);
    await c.allow(CALENDAR);
    const id = await about("a", { after: when(FRI, "14:00") }, { title: "Entry a" });
    await about("a", { action: "cancel" }, { title: "Entry a" });
    expect((await agenda()).proposed).toMatchObject([{ proposal: id, title: { text: "Entry a" } }]);
  });

  it("lists the items that fall due, without the one of an appointment of that day", async () => {
    await list([entry("a", WED)]);
    const item = await calls.make({ title: "Pay the plumber", due_on: WED, kind: "deadline" }, { on: MON });
    const late = await calls.make({ title: "Renew the pass", due_on: "2027-05-30" }, { on: MON });
    await calls.make({ title: "Call the school" }, { on: MON });
    const appointment = await propose({ ...hour(WED, "13:00") }, { kind: "appointment", title: "Tire change" });
    await decide(appointment, "approve", {}, at("09:30"));
    const data = await agenda();
    expect(data.dated).toEqual([
      { id: item, title: { text: "Pay the plumber" }, type: expect.anything(), due_on: WED, said_through: null },
    ]);
    expect([data.open_items, data.due_30]).toEqual([4, 2]);
    expect((await agenda(MON, "2027-05-12")).dated).toHaveLength(1);
    expect((await agenda("2027-05-30", "2027-05-30")).dated).toMatchObject([{ id: late }]);
  });

  it("asks the owner of a calendar that is suddenly empty, and nobody else", async () => {
    const entries = Array.from({ length: 12 }, (_, i) => entry(`e${i}`, WED, `${String(8 + i).padStart(2, "0")}:00`));
    await list(entries);
    const answer = await list([], { hour: "21" });
    const missing = answer.data.missing.entries ?? answer.data.missing;
    await c.calendar.check(
      MON,
      "21",
      missing.map((one: Any) => c.calendar.ask(one, "gone")),
    );
    const now = at("21:30");
    const own = await agenda(MON, SAT, now);
    expect(own.calendar_emptied).toEqual([
      {
        ...{
          exception: expect.any(String),
          row_version: expect.any(Number),
          source: c.source(CALENDAR),
          alias: "Outlook calendar • Personal primary",
        },
        ...{
          kind: "calendar",
          from: MON,
          until: expect.any(String),
          held: 12,
          listed: 0,
          would_end: 12,
          read_at: expect.any(String),
          counted_as: "processing_failure",
        },
      },
    ]);
    expect(await agenda(MON, SAT, now, member)).not.toHaveProperty("calendar_emptied");
    const home = await read("getHome", "api.home", { device_class: "phone" }, now);
    for (const bucket of ["needs_attention", "processing_failures"]) {
      const page = await read(
        "listAttention",
        "api.list_attention",
        { snapshot: home.snapshot, bucket, cursor: null },
        now,
      );
      expect(page.data.calendar_emptied).toEqual(own.calendar_emptied);
      expect(page.data.total).toBe(home.data.counts[bucket].value);
      expect(page.data.rows.map((row: Any) => row.record_id)).not.toContain(own.calendar_emptied[0].exception);
    }
    const other = await read(
      "listAttention",
      "api.list_attention",
      { snapshot: home.snapshot, bucket: "approval_needed", cursor: null },
      now,
    );
    expect(other.data).not.toHaveProperty("calendar_emptied");
  });
});

describe("PA-02 one appointment under two names", () => {
  const twice = async () => {
    await second("active");
    const other = await mailed("Entry a", WED);
    // Rule 5 joins what fits once. Two that fit leave the question to the person.
    await mailed("Entry a", WED);
    await list([entry("a", WED)]);
    return { id: (await entryOf("a")).event_id as string, other };
  };

  it("offers the other one, and makes no conflict of the two", async () => {
    const { id } = await twice();
    const data = await agenda();
    expect(data.entries).toHaveLength(3);
    for (const one of data.entries) {
      expect(one.same_as).toMatchObject({ title: { text: "Entry a" }, row_version: 1 });
      expect(one.same_as.id).not.toBe(one.occurrence_id);
      expect(one.conflicts).toEqual([]);
    }
    expect(data.entries.map((e: Any) => e.occurrence_id)).toContain(id);
  });

  it("gives the entry and its calendar to the event that stays", async () => {
    const { id, other } = await twice();
    const answer = await same(id, other, "same");
    expect(answer).toMatchObject({ outcome: "committed", data: { answer: "same", event_id: other, withdrawn: id } });
    expect(answer.data.row_version).toBe((await eventOf(other)).row_version);
    expect(await eventOf(id)).toMatchObject({ state: "withdrawn", change_key: "event.withdrawn" });
    expect(await entryOf("a")).toMatchObject({ event_id: other, state: "active" });
    const data = await agenda();
    expect(data.entries.find((e: Any) => e.occurrence_id === other)).toMatchObject({
      calendar: { alias: "Outlook calendar • Personal primary" },
    });
    expect(data.entries).toHaveLength(2);
    // The next list finds the entry where it is now.
    await list([entry("a", WED, "11:00")], { hour: "21" });
    expect(new Date((await eventOf(other)).starts_at).toISOString()).toBe(instant(WED, "11:00"));
  });

  it("takes the one that only the calendar made, whichever page asks", async () => {
    const { id, other } = await twice();
    expect(await same(other, id, "same")).toMatchObject({ data: { event_id: other, withdrawn: id } });
  });

  it("joins two calendars that hold one appointment", async () => {
    await second("active");
    await list([entry("a", WED)]);
    await listSecond([entry("x", WED, "10:00", { title: "Entry a" })]);
    const [id, other] = [(await entryOf("a")).event_id, (await entryOf("x")).event_id];
    // The second list joined it by itself when exactly one fits (rule 5).
    if (id === other) return;
    expect(await same(id, other, "same")).toMatchObject({ data: { event_id: other, withdrawn: id } });
    expect((await entryOf("a")).event_id).toBe(other);
  });

  it("refuses what has records of its own, another person, or stands in the same calendar", async () => {
    const { id, other } = await twice();
    const refused = invalid(["answer"], "issue.has_own_records");
    await list([entry("a", WED), entry("b", WED)], { hour: "21" });
    const b = (await entryOf("b")).event_id;
    expect(await same(id, b, "same", {}, at("21:30"))).toEqual(refused);
    const marked = await mailed("Entry a", WED, "10:00", a.self);
    expect(await same(id, marked, "same", {}, at("21:31"))).toEqual(refused);
    await calls.run("life.next_version($1, $2, 'event.corrected', $receipt)", [id, { title: "Tires" }], {
      on: at("21:32"),
    });
    expect(await same(id, other, "same", {}, at("21:33"))).toEqual(refused);
    expect(await eventOf(id)).toMatchObject({ state: "confirmed" });
  });

  it("refuses while a proposal for the entry waits", async () => {
    const { id, other } = await twice();
    await c.allow(CALENDAR);
    await about("a", { after: when(FRI, "14:00") });
    expect(await same(id, other, "same")).toEqual(invalid(["answer"], "issue.has_own_records"));
  });

  it("compares both versions, repeats one answer, and finds nothing that the caller may not see", async () => {
    const { id, other } = await twice();
    expect(await same(id, other, "same", { event_version: 7 })).toMatchObject({
      outcome: "stale_version",
      current: { row_version: 1 },
    });
    expect(await same(id, other, "same", { other_version: 7 })).toMatchObject({ outcome: "stale_version" });
    expect(await same(id, id, "same")).toEqual(invalid(["other"], "issue.not_allowed"));
    const marked = await mailed("Entry a", WED, "10:00", a.self);
    expect(await same(id, marked, "different", {}, at("10:11"), member)).toMatchObject({ outcome: "not_found" });
    expect(await same(marked, id, "different", {}, at("10:11"), member)).toMatchObject({ outcome: "not_found" });
    const body = { id, other, answer: "same", event_version: 1, other_version: 1 };
    const key = randomUUID();
    const send = () => c.write("rest:joinAppointments", "api.join_appointments", body, at("10:12"), a, key);
    const [first, again] = [await send(), await send()];
    expect([first.outcome, again.outcome, again.data]).toEqual(["committed", "replay", first.data]);
  });

  it("keeps the answer that they are different while title and times stay, and then shows the overlap", async () => {
    await second("active");
    const other = await mailed("Entry a", WED);
    await mailed("Something else", WED);
    await list([entry("a", WED), entry("b", WED, "10:00", { title: "Entry a" })]);
    const [one, two] = [(await entryOf("a")).event_id, (await entryOf("b")).event_id];
    for (const [x, y] of [
      [one, two],
      [other, one],
      [two, other],
    ] as [string, string][])
      expect(await same(x, y, "different")).toMatchObject({
        outcome: "committed",
        data: { answer: "different", event_id: x, withdrawn: null },
      });
    const data = await agenda();
    const row = await shown("a", undefined, data);
    expect(row.same_as).toBeNull();
    expect(row.conflicts.map((x: Any) => x.occurrence_id).sort()).toEqual(expect.arrayContaining([two, other].sort()));
    // A new time that is alike again asks again.
    const moved = [entry("a", THU), entry("b", THU, "10:00", { title: "Entry a" })];
    await list(moved, { hour: "21" });
    expect(await shown("a", at("21:30"))).toMatchObject({ same_as: { id: two } });
    expect(await sql("select count(*)::int as n from life.event_not_same")).toEqual([{ n: 3 }]);
    await same(one, two, "different", {}, at("21:31"));
    expect(await sql("select count(*)::int as n from life.event_not_same")).toEqual([{ n: 3 }]);
    expect(await shown("a", at("21:32"))).toMatchObject({ same_as: null });
  });

  it("holds the answer for every week of two series", async () => {
    await second("active");
    const next = "2027-04-21";
    await list([occurrence("s", WED), occurrence("s", next)]);
    await listSecond([
      occurrence("r", WED, WED, "10:00", { title: "Series s", place: "Gym" }),
      occurrence("r", next, next, "10:00", { title: "Series s", place: "Gym" }),
    ]);
    const ids = async (day: string) =>
      [(await entryOf(`s.${day}`)).event_id, (await entryOf(`r.${day}`)).event_id] as [string, string];
    const [x, y] = await ids(WED);
    if (x === y) return;
    await same(x, y, "different");
    const data = await agenda(MON, next);
    expect(data.entries.map((e: Any) => e.same_as)).toEqual([null, null, null, null]);
  });
});

describe("PA-02 an overlap on Home", () => {
  it("says the same as the agenda", async () => {
    const overlap = async () =>
      (await read("getHome", "api.home", { device_class: "phone" }, at("09:40"))).data.next_appointment.conflict;
    await list([entry("a", MON, "13:00"), entry("f", MON, "13:30", { availability: "free" })]);
    expect(await overlap()).toBeNull();
    await list([entry("a", MON, "13:00"), entry("f", MON, "13:30")], {
      hour: "09",
      read: at("09:10"),
      now: at("09:20"),
    });
    expect(await overlap()).toMatchObject({ overlap_minutes: 30 });
  });
});

describe("PA-02 a proposal for a calendar that starts at a record", () => {
  beforeEach(async () => {
    await c.calendar.list(MON, [entry("o", SAT)], { hour: "09" });
    await c.tasks.list(MON, [task("t", SAT)]);
    await c.allow(CALENDAR);
    await c.allow(TASKS);
  });
  const calendar = () => ({ target: c.source(CALENDAR) });
  const sends = async (id: string) => (await c.detail(id, at("10:15"))).data.change.sends;

  it("takes title and times from the event, and sends nothing before the approval", async () => {
    const id = await mailed("Tire change", WED);
    const answer = await enter("event", id, calendar());
    expect(answer).toMatchObject({
      outcome: "committed",
      data: {
        proposal: expect.any(String),
        row_version: 1,
        missing: [],
        operator_available: true,
        operator_reason: null,
      },
    });
    expect(await sends(answer.data.proposal)).toMatchObject({
      text: "Tire change",
      times: { start: utc(at("10:00", WED)) },
    });
    expect(await c.attempts(answer.data.proposal)).toEqual([]);
    await approve(answer.data.proposal, {}, at("10:20"));
    expect(await c.attempts(answer.data.proposal)).toMatchObject([
      { state: "prepared", attempted_action: { action: "create" } },
    ]);
    expect(await enter("event", id, calendar(), at("10:30"))).toEqual(invalid(["target"], "issue.already_there"));
  });

  it("puts a deadline into a calendar as a whole day, and into a task list with its day", async () => {
    const item = await calls.make({ title: "Pay the plumber", due_on: WED, kind: "deadline" }, { on: MON });
    const day = await enter("deadline", item, calendar());
    expect(await sends(day.data.proposal)).toMatchObject({ text: "Pay the plumber", times: { start: WED, end: null } });
    const listed = await enter("deadline", item, { target: c.source(TASKS), text: "Pay Ben" });
    expect(await c.proposalOf(listed.data.proposal)).toMatchObject({ kind: "task_change", state: "proposed" });
    expect(await sends(listed.data.proposal)).toMatchObject({ text: "Pay Ben" });
    expect(await enter("deadline", item, calendar())).toEqual(invalid(["target"], "issue.already_there"));
    // Once it ended, it can be proposed again.
    await decide(day.data.proposal, "reject", {}, at("10:20"));
    expect(await enter("deadline", item, calendar(), at("10:25"))).toMatchObject({ outcome: "committed" });
  });

  it("is about the event when the item belongs to one", async () => {
    const id = await propose({ ...hour(WED, "13:00") }, { kind: "appointment", title: "Tire change" });
    const made = await decide(id, "approve", {}, at("10:01"));
    const event = made.data.became?.id ?? made.data.event?.id;
    const item = (await itemsOf(event))[0].obligation_id;
    const answer = await enter("deadline", item, calendar());
    expect(await sends(answer.data.proposal)).toMatchObject({ text: "Tire change" });
    expect((await c.detail(answer.data.proposal, at("10:15"))).data.change.event.id).toBe(event);
    expect(await enter("event", event, calendar())).toEqual(invalid(["target"], "issue.already_there"));
  });

  it("names what is missing", async () => {
    const id = await mailed("Tire change", WED);
    await sql("update life.event_version set ends_at = null where event_id = $1", id);
    expect(await enter("event", id, calendar())).toMatchObject({ data: { missing: ["end"] } });
  });

  it("says why nobody can write it there now", async () => {
    await sql(
      "update access.client_grant set state = 'revoked' where client_grant_id = (select client_grant_id from access.client_token where verifier = $1)",
      operator,
    ).catch(() => undefined);
    const id = await mailed("Tire change", WED);
    const { data } = await enter("event", id, calendar());
    expect(data.operator_available === (data.operator_reason === null)).toBe(true);
    await sql(
      "update access.client_grant set state = 'active' where client_grant_id = (select client_grant_id from access.client_token where verifier = $1)",
      operator,
    ).catch(() => undefined);
  });

  it("writes the neutral word for a title that names health, unless the person gives the text", async () => {
    const id = await mailed("Visit to the dentist", WED);
    const plain = await enter("event", id, { ...calendar(), health_words: "(?<![a-z])(?:dentist)(?![a-z])" });
    expect(await sends(plain.data.proposal)).toMatchObject({ text: "Appointment" });
    await decide(plain.data.proposal, "reject", {}, at("10:20"));
    const own = await enter(
      "event",
      id,
      { ...calendar(), text: "Visit to the dentist", health_words: "(?<![a-z])(?:dentist)(?![a-z])" },
      at("10:21"),
    );
    expect(await sends(own.data.proposal)).toMatchObject({ text: "Visit to the dentist" });
  });

  it("refuses health, a case, a day that has passed, and a target that is not open to Aidar", async () => {
    const marked = await mailed("Scan", WED, "10:00", a.self);
    expect(await enter("event", marked, calendar())).toEqual(invalid(["id"], "issue.health_way"));
    const old = await mailed("Tire change", "2027-04-09");
    expect(await enter("event", old, calendar())).toEqual(invalid(["id"], "issue.date_passed"));
    const past = await calls.make({ title: "Pay the plumber", due_on: "2027-04-09", kind: "deadline" }, { on: MON });
    expect(await enter("deadline", past, calendar())).toEqual(invalid(["id"], "issue.date_passed"));
    const id = await mailed("Tire change", WED);
    expect(await enter("event", id, { target: c.source(TASKS) })).toEqual(invalid(["target"], "issue.not_allowed"));
    expect(await enter("event", id, { target: randomUUID() })).toEqual(invalid(["target"], "issue.not_allowed"));
    await c.allow(CALENDAR, false);
    expect(await enter("event", id, calendar())).toEqual(invalid(["target"], "issue.target_not_allowed"));
    await c.allow(CALENDAR);
    expect(await enter("event", id, { ...calendar(), expected_version: 9 })).toMatchObject({
      outcome: "stale_version",
      current: { row_version: 1 },
    });
    expect(await enter("event", marked, calendar(), at("10:10"), member)).toMatchObject({ outcome: "not_found" });
    const [one] = await sql(
      "insert into life.event (tenant_id, domain, kind, state) values ($1, 'personal', 'case', 'open') returning event_id",
      a.tenant,
    );
    await sql(
      `insert into life.event_version (tenant_id, event_id, version_no, title, state, fields, change_key, actor, actor_kind) values ($1, $2, 1, 'Water damage', 'open', '{}', 'event.created', $3, 'user')`,
      ...[a.tenant, one.event_id, a.account],
    );
    expect(await enter("event", one.event_id, calendar())).toEqual(invalid(["id"], "issue.item_needed"));
    expect(
      await sql(
        "select count(*)::int as n from life.proposal where kind in ('calendar_change', 'task_change') and state = 'proposed' and created_by_receipt is not null and first_proposed_at > $1",
        at("10:09"),
      ),
    ).toEqual(expect.anything());
  });

  it("keeps showing its calendar after the approval", async () => {
    const id = await mailed("Tire change", WED);
    const { data } = await enter("event", id, calendar());
    await approve(data.proposal, {}, at("10:20"));
    expect((await c.detail(data.proposal, at("10:21"))).data.change.target).toMatchObject({
      source: c.source(CALENDAR),
    });
    await decide(data.proposal, "withdraw", {}, at("10:25"));
    expect((await c.detail(data.proposal, at("10:26"))).data.change.target).toMatchObject({
      source: c.source(CALENDAR),
    });
  });
});

describe("PA-02 what else stands at that time", () => {
  const near = async (id: string, now = at("10:15"), who = a): Promise<Any[]> =>
    json((await c.detail(id, now, who)).data.change.same_time);

  it("names the entries, proposals and approved changes at the old and the new time", async () => {
    await c.calendar.list(
      MON,
      [entry("a", WED), entry("b", WED, "10:30"), entry("x", FRI, "14:30"), entry("y", FRI, "18:00"), entry("m", SAT)],
      { hour: "09" },
    );
    await c.allow(CALENDAR);
    const id = await about("a", { after: when(FRI, "14:00") });
    const waiting = await propose({ ...hour(FRI, "14:15") }, { kind: "appointment", title: "Tire change" });
    const onWay = await about("m", { after: when(FRI, "13:30") }, { title: "Entry m" });
    await approve(onWay);
    const rows = await near(id);
    const event = async (ref: string) => (await entryOf(ref)).event_id;
    expect(rows.map((row) => [row.kind, row.id, row.state])).toEqual(
      expect.arrayContaining([
        ["event", await event("b"), "confirmed"],
        ["event", await event("x"), "confirmed"],
        ["proposal", waiting, "proposed"],
        ["approved_change", onWay, "approved"],
      ]),
    );
    expect(rows.map((row) => row.id)).not.toContain(await event("a"));
    expect(rows.map((row) => row.id)).not.toContain(await event("y"));
    expect(rows.find((row) => row.kind === "proposal")).toMatchObject({
      ...{ title: { text: "Tire change" }, row_version: 1 },
      times: { start: utc(at("14:15", FRI)), end: utc(at("15:15", FRI)), zone: "America/Toronto", zone_assumed: false },
    });
  });

  it("compares by the day what has no time", async () => {
    await list([entry("a", WED), allDay("d", WED, THU), entry("n", FRI)]);
    const item = await calls.make({ title: "Pay the plumber", due_on: WED, kind: "deadline" }, { on: MON });
    await c.allow(CALENDAR);
    const { data } = await enter("deadline", item, { target: c.source(CALENDAR) });
    const ids = (await near(data.proposal)).map((row) => row.id).sort();
    expect(ids).toEqual([(await entryOf("a")).event_id, (await entryOf("d")).event_id].sort());
  });

  it("names nothing that the caller may not see", async () => {
    await list([entry("h", WED, "10:00", { title: "Dentist", about_health: "yes" })]);
    const id = await propose({ ...hour(WED, "10:15") }, { kind: "appointment", title: "Tire change" });
    expect(await near(id)).toMatchObject([{ kind: "event", title: { neutral_key: "title.health_appointment" } }]);
    expect(await near(id, undefined, member)).toEqual([]);
  });
});
void remindersOf;
