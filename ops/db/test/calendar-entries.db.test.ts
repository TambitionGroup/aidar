// XO-03: what the readings of a calendar do to the events that Aidar holds: a change that is followed or left, an entry that is
// joined, one that is gone, and one about health (Data Design 08, Reading a calendar, rules 5 to 9; AT-014, AT-127).
import { randomUUID } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Any, calendarRun, type Entry, emptyCalendar, entry, held, occurrence } from "./calendar-run.ts";
import { type Actor, idOf } from "./seed.ts";
import { seedSources } from "./slice-seed.ts";
import { callApi, connectClient, keepSessions, useDatabase } from "./suite.ts";

const db = useDatabase("calendar_entries");
let a: Actor;
let operator: Buffer;
let blind: Buffer;
const run = calendarRun(
  db,
  () => a,
  () => operator,
);
const { list, check, ask, at } = run;
const DAY = "2027-04-12";
const NEXT = "2027-04-13";
const LATER = "2027-04-15";
const near = (hour: string) => ({ kind: "near" as const, hour });
const SCOPES = ["aidar.context", "aidar.events.write"];
const sql = async (text: string, values: unknown[] = []): Promise<Any[]> => (await db.admin.query(text, values)).rows;
const useClient = (client: Buffer) =>
  db.admin.query(
    `update access.writer_role w set client_grant_id = g.client_grant_id from access.client_grant g join access.client_token t using (client_grant_id)
     where t.verifier = $1 and w.account_id = g.account_id and w.function = 'mail_slot'`,
    [client],
  );

/** An event that did not come from the calendar, as a mail or a person made it. */
async function other(
  title: string,
  day: string,
  { time = "10:00", by = "client", end = true, state = "confirmed" } = {},
) {
  const event = randomUUID();
  await sql(
    "insert into life.event (tenant_id, event_id, domain, kind, state) values ($1, $2, 'personal', 'appointment', $3)",
    [a.tenant, event, state],
  );
  await sql(
    `insert into life.event_version (tenant_id, event_id, version_no, title, state, starts_at, ends_at, source_zone, change_key, actor, actor_kind)
     values ($1, $2, 1, $3, $4, $5, $6, 'America/Toronto', 'event.created', $7, $8)`,
    [
      a.tenant,
      event,
      title,
      state,
      `${day}T${time}:00-04:00`,
      end ? new Date(Date.parse(`${day}T${time}:00-04:00`) + 3_600_000) : null,
      a.account,
      by,
    ],
  );
  return event;
}
/** A person writes the next version of an event. */
async function write(event: string, change: { title?: string; start?: string }) {
  await sql(
    `insert into life.event_version (tenant_id, event_id, version_no, title, state, starts_at, ends_at, source_zone, fields, change_key, actor, actor_kind)
     select v.tenant_id, v.event_id, v.version_no + 1, coalesce($2, v.title), v.state, coalesce($3, v.starts_at), case when $3::timestamptz is null then v.ends_at else $3::timestamptz + interval '1 hour' end,
       v.source_zone, v.fields, 'event.corrected', $4, 'user' from life.event_version v join life.event e using (event_id) where event_id = $1 and v.version_no = e.row_version`,
    [event, change.title ?? null, change.start ?? null, a.account],
  );
  await sql("update life.event set row_version = row_version + 1 where event_id = $1", [event]);
}
const openItem = (event: string, due_on: string | null = null) =>
  sql(
    `insert into life.obligation (tenant_id, event_id, domain, kind, title, state, due_on) values ($1, $2, 'personal', 'task', 'Prepare', 'open', $3) returning obligation_id`,
    [a.tenant, event, due_on],
  ).then(([x]) => x.obligation_id as string);
const event = async (id: string) =>
  (
    await sql(
      "select e.state, e.row_version, v.title, v.starts_at, v.ends_at, v.fields, v.change_key, v.reason from life.event e join life.event_version v using (event_id) where event_id = $1 and v.version_no = e.row_version",
      [id],
    )
  )[0];
const openLines = () =>
  sql("select * from ops.exception where state = 'open' and object_kind = 'calendar' order by kind");
const gone = async (answer: Any, hour: string, by?: Buffer) =>
  check(
    DAY,
    hour,
    answer.data.missing.entries.map((m: Any) => ask(m, "gone")),
    by,
  );
const many = (n: number, prefix = "m", change: Entry = {}) =>
  Array.from({ length: n }, (_, k) =>
    entry(
      `${prefix}-${k}`,
      DAY,
      `${String(8 + Math.floor(k / 4)).padStart(2, "0")}:${String((k % 4) * 15).padStart(2, "0")}`,
      change,
    ),
  );

beforeAll(async () => {
  a = db.seed.actors["U-A1"] as Actor;
  await seedSources(db.admin, { "WS-A": a, "WS-B": db.seed.actors["U-B1"] as Actor }, "2027-04-12T08:30:00-04:00");
  await keepSessions(db.admin);
  blind = await connectClient(db.admin, a, SCOPES);
  operator = await connectClient(db.admin, a, [...SCOPES, "aidar.health.read", "aidar.health.write"], {
    read: [a.self],
    add: [a.self],
  });
});
beforeEach(async () => {
  await emptyCalendar(db.admin);
  await useClient(operator);
});

/** A reminder so many days before the date that it belongs to. */
const remind = (owner: "event_id" | "obligation_id", id: string, on: string, lead: number) =>
  sql(
    `insert into life.reminder (tenant_id, ${owner}, remind_on, lead_days, for_date) values ($1, $2, $3::date, $4, $3::date + $4::integer)`,
    [a.tenant, id, on, lead],
  );

describe("an event follows its calendar", () => {
  it("with its reminders and the open item that was due on its day", async () => {
    await list("2027-04-01", [entry("e-1", "2027-04-22")]);
    const [only] = await held(db.admin);
    const item = await openItem(only.event_id, "2027-04-22");
    for (const [day, lead] of [
      ["2027-04-15", 7],
      ["2027-04-21", 1],
    ])
      await remind("event_id", only.event_id, day as string, lead as number);
    await remind("obligation_id", item, "2027-04-20", 2);
    // The event has a date of its own beside its time, and a reminder of that date.
    await remind("event_id", only.event_id, "2027-04-22", 8);
    await list("2027-04-02", [entry("e-1", "2027-04-23")]);
    expect(
      await sql("select remind_on::text, lead_days, state from life.reminder order by state, remind_on, lead_days"),
    ).toEqual([
      { remind_on: "2027-04-16", lead_days: 7, state: "active" },
      { remind_on: "2027-04-21", lead_days: 2, state: "active" },
      { remind_on: "2027-04-22", lead_days: 1, state: "active" },
      { remind_on: "2027-04-22", lead_days: 8, state: "active" },
      { remind_on: "2027-04-15", lead_days: 7, state: "cancelled" },
      { remind_on: "2027-04-20", lead_days: 2, state: "cancelled" },
      { remind_on: "2027-04-21", lead_days: 1, state: "cancelled" },
    ]);
    expect(await sql("select due_on::text from life.obligation")).toEqual([{ due_on: "2027-04-23" }]);
    // The item keeps its earlier date in its history, and the log of the day has the line of the event only.
    expect(
      await sql(
        "select version_no, action, fields ->> 'due_on' as due_on from life.record_version order by version_no",
      ),
    ).toEqual([
      { version_no: 1, action: "found", due_on: "2027-04-22" },
      { version_no: 2, action: "corrected", due_on: "2027-04-23" },
    ]);
    expect(await sql("select distinct object_kind from report.daily_log")).toEqual([{ object_kind: "event" }]);
  });
  it.each([
    ["an entry of its own, which is the new beginning", (day: string) => entry("e-1", day), "2027-04-23"],
    ["one occurrence of a series, and stays", (day: string) => occurrence("s-1", "2027-04-22", day), "2027-04-22"],
  ])("with an item that repeats, when it is %s", async (_, one, due) => {
    await list("2027-04-01", [one("2027-04-22")]);
    const item = await openItem((await held(db.admin))[0].event_id, "2027-04-22");
    await sql(
      "update life.obligation set repeat_every = 1, repeat_unit = 'month', repeat_from = 'due', repeat_anchor = due_on, repeat_evidence_id = (select min(evidence_id::text)::uuid from source.evidence where tenant_id = obligation.tenant_id) where obligation_id = $1",
      [item],
    );
    await list("2027-04-02", [one("2027-04-23")]);
    expect(await sql("select due_on::text, repeat_anchor::text from life.obligation")).toEqual([
      { due_on: due, repeat_anchor: due },
    ]);
  });
  it("and makes no reminder for a day that is past", async () => {
    await list("2027-04-01", [entry("e-1", "2027-04-22")]);
    const [only] = await held(db.admin);
    await remind("event_id", only.event_id, "2027-04-15", 7);
    await list("2027-04-10", [entry("e-1", "2027-04-16")]);
    expect(await sql("select state from life.reminder")).toEqual([{ state: "cancelled" }]);
  });
  it("leaves an item with another date where it is", async () => {
    await list(DAY, [entry("e-1", NEXT)]);
    const [only] = await held(db.admin);
    await openItem(only.event_id, "2027-04-18");
    await list(DAY, [entry("e-1", LATER)], near("10"));
    expect(await sql("select due_on::text, row_version from life.obligation")).toEqual([
      { due_on: "2027-04-18", row_version: 1 },
    ]);
  });
  it("but not where a person wrote another value, and then the two values stand beside each other", async () => {
    await list(DAY, [entry("e-1", NEXT)]);
    const [only] = await held(db.admin);
    await write(only.event_id, { start: at(LATER, "10", "00") });
    const answer = await list(DAY, [entry("e-1", NEXT, "15:00", { place: "Room 9" })], near("10"));
    expect(answer.data).toMatchObject({ changed: 1 }); // the place is followed, the time is not
    const [now] = await held(db.admin);
    expect(now.starts_at).toEqual(new Date(at(LATER, "10", "00")));
    expect(now.fields.place).toBe("Room 9");
    expect(now.last_reading.start).toBe("2027-04-13T19:00:00Z");
    // The calendar moves once more. The reading before was not the value of the event, so nothing is written.
    const again = await list(DAY, [entry("e-1", NEXT, "16:00", { place: "Room 9" })], near("11"));
    expect(again.data).toMatchObject({ changed: 0, same: 1 });
    expect((await held(db.admin))[0].starts_at).toEqual(new Date(at(LATER, "10", "00")));
  });
  it("and is in step again when the calendar takes the value of the person", async () => {
    await list(DAY, [entry("e-1", NEXT)]);
    await write((await held(db.admin))[0].event_id, { start: at(LATER, "10", "00") });
    await list(DAY, [entry("e-1", LATER)], near("10"));
    await list(DAY, [entry("e-1", LATER, "12:00")], near("11"));
    const [now] = await held(db.admin);
    expect(now).toMatchObject({
      row_version: 3,
      change_key: "event.calendar_moved",
      starts_at: new Date(at(LATER, "12", "00")),
    });
  });
});

describe("an entry with an unknown reference", () => {
  const live = async () =>
    (await sql("select event_id from life.event where state <> 'withdrawn'")).map((x) => x.event_id);
  it("does not join an event with another marker, because others may read that one", async () => {
    await other("Dentist Lee", NEXT);
    await list(DAY, [entry("e-1", NEXT, "10:00", { title: "Dentist Lee", about_health: "yes" })]);
    expect(await live()).toHaveLength(2);
    expect((await held(db.admin))[0].health_subject_id).toBe(a.self);
  });
  it("joins an event from a mail, whose empty fields take the values of the calendar", async () => {
    const meeting = await other("Budget review", NEXT);
    await list(DAY, [entry("e-1", NEXT, "10:00", { title: "Budget review", place: "Room 4" })]);
    expect(await live()).toEqual([meeting]);
    expect(await event(meeting)).toMatchObject({
      row_version: 2,
      change_key: "event.calendar_changed",
      fields: { place: "Room 4", availability: "busy" },
    });
    expect(
      await sql(
        "select change_key, reason from life.event_version v join life.event e using (event_id) where e.state = 'withdrawn' and v.version_no = e.row_version",
      ),
    ).toEqual([{ change_key: "event.withdrawn", reason: "same_as" }]);
    expect(await sql("select count(*)::int as n from life.event_evidence where event_id = $1", [meeting])).toEqual([
      { n: 1 },
    ]);
    await list(DAY, [entry("e-1", LATER, "10:00", { title: "Budget review", place: "Room 4" })], near("10"));
    expect((await event(meeting)).starts_at).toEqual(new Date(at(LATER, "10", "00")));
  });
  it.each([
    ["has another end", { end: false }, 1, 1],
    ["fits two events", {}, 2, 1],
    ["stands twice in the list", {}, 1, 2],
    ["fits an event that was cancelled", { state: "cancelled" }, 1, 1],
  ])("gets an event of its own when it %s", async (_, kind, events, entries) => {
    for (let n = 0; n < events; n++) await other("Budget review", NEXT, kind);
    await list(
      DAY,
      Array.from({ length: entries }, (_x, n) => entry(`e-${n}`, NEXT, "10:00", { title: "Budget review" })),
    );
    expect(await live()).toHaveLength(events + entries);
  });
  it("is the same one under a new reference when the list does not hold the old one any more", async () => {
    await list(DAY, [entry("old", NEXT, "10:00", { title: "Budget review" }), entry("e-2", DAY)]);
    const [, before] = await held(db.admin);
    const answer = await list(
      DAY,
      [entry("new", NEXT, "10:00", { title: "Budget review" }), entry("e-2", DAY)],
      near("10"),
    );
    expect(answer.data.missing.total).toBe(0);
    const [, after] = await held(db.admin);
    expect(after).toMatchObject({
      event_id: before.event_id,
      entry_ref: "new",
      provider_object_ref: "new",
      row_version: 1,
    });
  });
  it("joins with the next complete list when this one was not complete", async () => {
    const meeting = await other("Budget review", NEXT);
    const it = entry("e-1", NEXT, "10:00", { title: "Budget review" });
    await list(DAY, [it], { outcome: "partial" });
    expect(await live()).toHaveLength(2);
    await list(DAY, [it], { hour: "10" });
    expect(await live()).toEqual([meeting]);
  });
  it("keeps both when a person wrote the event of the calendar meanwhile, or an open item names it", async () => {
    await other("Budget review", NEXT);
    const it = entry("e-1", NEXT, "10:00", { title: "Budget review" });
    await list(DAY, [it], { outcome: "partial" });
    await openItem((await held(db.admin))[0].event_id);
    await list(DAY, [it], { hour: "10" });
    expect(await live()).toHaveLength(2);
  });
  it("takes the place of an approved new entry that is on its way", async () => {
    const meeting = await other("Budget review", NEXT, { by: "user", end: false });
    await sql(
      "insert into life.external_target (tenant_id, event_id, purpose, provider, target_ref) select $1, $2, 'calendar', provider, connection_id::text from source.connection where connection_id = $3",
      [a.tenant, meeting, run.binding()],
    );
    await list(DAY, [entry("e-1", NEXT, "10:00", { title: "Budget review" })]);
    expect(await live()).toEqual([meeting]);
    expect((await held(db.admin))[0]).toMatchObject({
      event_id: meeting,
      entry_ref: "e-1",
      last_read_at: new Date(at(DAY, "09")),
    });
  });
});

describe("an entry that is missing", () => {
  const entries = ["1", "2", "3", "4", "5"].map((n) => entry(`e-${n}`, NEXT, `1${n}:00`));
  it("is named with its references and its start, and each answer holds for this one only", async () => {
    const series = [NEXT, "2027-04-20"].map((day) => occurrence("s-1", day));
    await list(DAY, [...entries, ...series]);
    const answer = await list(DAY, [entries[0], entries[1], entries[2]] as Entry[], near("10"));
    expect(answer.data.missing).toEqual({
      total: 4,
      entries: [
        { entry_ref: `s-1.${NEXT}`, series_ref: "s-1", occurrence_on: NEXT, start: "2027-04-13T14:00:00Z" },
        { entry_ref: "e-4", series_ref: null, occurrence_on: null, start: "2027-04-13T18:00:00Z" },
        { entry_ref: "e-5", series_ref: null, occurrence_on: null, start: "2027-04-13T19:00:00Z" },
        { entry_ref: "s-1.2027-04-20", series_ref: "s-1", occurrence_on: "2027-04-20", start: "2027-04-20T14:00:00Z" },
      ],
    });
    const [first, four, five, last] = answer.data.missing.entries;
    const answers = [
      ask(first, "gone"),
      ask(four, entry("e-4", "2027-05-20")), // moved to a day outside the window
      ask(five, "cannot_read"),
      ask(last, occurrence("s-1", NEXT)), // the provider shows another occurrence
    ];
    const checked = await check(DAY, "10", answers);
    expect(checked.data).toMatchObject({ changed: 1, same: 3, held: [] });
    expect(checked.data).not.toHaveProperty("missing");
    const states = Object.fromEntries(
      (await held(db.admin)).map((x) => [x.entry_ref, [x.state, x.last_reading.present]]),
    );
    expect(states).toMatchObject({
      [`s-1.${NEXT}`]: ["cancelled", false],
      "s-1.2027-04-20": ["confirmed", true],
      "e-5": ["confirmed", true],
    });
    expect((await held(db.admin)).find((x) => x.entry_ref === "e-4").starts_at).toEqual(
      new Date("2027-05-20T10:00:00-04:00"),
    );
    expect(
      await sql("select change_key, reason from life.event_version where change_key = 'event.calendar_cancelled'"),
    ).toHaveLength(1);
  });
  it("is asked again when the same last part comes again, as far as it is still missing", async () => {
    await list(DAY, entries);
    const input = {
      ...{
        request_key: randomUUID(),
        binding: run.binding(),
        list_ref: "AQMkADAwCal==",
        list_name: "Calendar",
        slot: { local_date: DAY, local_time: "10:00" },
      },
      report: {
        ...{
          mode: "list",
          window: { kind: "near", first_day: DAY, last_day: "2027-04-20" },
          read_started_at: at(DAY, "10"),
          part: 1,
        },
        ...{ entries: entries.slice(0, 3), last: { total: 3, outcome: "completed", until_day: null } },
      },
    };
    const first = await run.write("report_calendar", input, at(DAY, "10", "09"));
    await check(DAY, "10", [ask(first.data.missing.entries[0], "gone")]);
    const again = await run.write("report_calendar", input, at(DAY, "10", "12"));
    expect(again.outcome).toBe("replay");
    expect(again.data.missing).toMatchObject({ total: 1, entries: [{ entry_ref: "e-5" }] });
  });
  it("stays when a person wrote it or an open item names it, with the reading that it is gone", async () => {
    await list(DAY, entries);
    const all = await held(db.admin);
    await write(all[3].event_id, { title: "My own words" });
    await openItem(all[4].event_id);
    await gone(await list(DAY, entries.slice(0, 3), near("10")), "10");
    expect((await held(db.admin)).slice(3).map((x) => [x.state, x.last_reading])).toEqual([
      ["confirmed", expect.objectContaining({ present: false, title: "Entry e-4" })],
      ["confirmed", expect.objectContaining({ present: false, title: "Entry e-5" })],
    ]);
  });
  it.each(["gone", "cancelled"])("follows its calendar again when it was %s and is listed again", async (how) => {
    await list(DAY, entries);
    const all = await held(db.admin);
    const [item, mine] = [all[4].event_id, all[3].event_id];
    await openItem(item, NEXT);
    await openItem(mine);
    await write(mine, { title: "My own words" });
    if (how === "gone") await gone(await list(DAY, entries.slice(0, 3), near("10")), "10");
    else
      await list(
        DAY,
        [...entries.slice(0, 3), ...entries.slice(3).map((x) => ({ ...x, status: "cancelled" }))],
        near("10"),
      );
    expect((await held(db.admin)).slice(3).map((x) => [x.state, x.last_reading.present])).toEqual([
      ["confirmed", false],
      ["confirmed", false],
    ]);
    const moved = entries.slice(3).map((x) => entry(x.entry_ref as string, LATER, "15:00", { title: "New title" }));
    await list(DAY, [...entries.slice(0, 3), ...moved], near("11"));
    const start = new Date(`${LATER}T15:00:00-04:00`);
    expect(await event(item)).toMatchObject({ title: "New title", starts_at: start });
    expect(await sql("select due_on::text from life.obligation where event_id = $1", [item])).toEqual([
      { due_on: LATER },
    ]);
    // What a person wrote stays, and the other fields follow.
    expect(await event(mine)).toMatchObject({ title: "My own words", starts_at: start });
  });
  it("ends its reminder, and both come back when it is listed again", async () => {
    await list(DAY, entries);
    const [first] = await held(db.admin);
    await remind("event_id", first.event_id, NEXT, 0);
    await gone(await list(DAY, entries.slice(1), near("10")), "10");
    expect(await sql("select state from life.reminder")).toEqual([{ state: "cancelled" }]);
    await list(DAY, entries, near("11"));
    expect((await held(db.admin))[0]).toMatchObject({
      event_id: first.event_id,
      state: "confirmed",
      row_version: 3,
      change_key: "event.calendar_confirmed",
    });
    expect(await sql("select state from life.reminder")).toEqual([{ state: "active" }]);
  });
  it("is not named for a day that the list did not read, nor when it has ended before today", async () => {
    await list(DAY, [entry("e-1", DAY), entry("far", "2027-05-05")]);
    const answer = await list(NEXT, [], { kind: "near", hour: "08" });
    expect(answer.data.missing.total).toBe(0);
  });
  it("is treated as gone when the list names it as cancelled", async () => {
    await list(DAY, entries);
    await list(DAY, [...entries.slice(0, 4), { ...entries[4], status: "cancelled" }], near("10"));
    expect((await held(db.admin)).map((x) => x.state)).toEqual([
      "confirmed",
      "confirmed",
      "confirmed",
      "confirmed",
      "cancelled",
    ]);
  });
  it("changes nothing when the answer belongs to an earlier list or nobody asked for it", async () => {
    await list(DAY, entries);
    const answer = await list(DAY, entries.slice(0, 3), near("10"));
    await list(DAY, entries, near("11"));
    await gone(answer, "10");
    await check(DAY, "11", [ask({ entry_ref: "e-1", series_ref: null, occurrence_on: null }, "gone")]);
    expect((await held(db.admin)).map((x) => x.state)).toEqual(Array(5).fill("confirmed"));
  });
  it("is answered only for the days of the list that missed it", async () => {
    const LATER = "2027-05-05";
    await list(DAY, [entry("e-1", NEXT), entry("e-2", LATER)]);
    expect((await list(DAY, [entry("e-1", NEXT)], near("10"))).data.missing.total).toBe(0);
    const asked = { entry_ref: "e-2", series_ref: null, occurrence_on: null };
    for (const found of ["gone", entry("e-2", LATER, "16:00")])
      expect((await check(DAY, "10", [ask(asked, found)])).data).toMatchObject({ changed: 0, same: 1 });
    expect((await held(db.admin))[1]).toMatchObject({ entry_ref: "e-2", state: "confirmed", row_version: 1 });
  });
});

describe("too much that is gone", () => {
  const close = async (reason: string, line: Any, key = randomUUID()) =>
    callApi<Any>(
      db.app,
      ["user", a.session, "rest:closeException"],
      "api.close_exception",
      {
        id: line.exception_id,
        expected_version: line.row_version,
        reason,
        note: null,
        request_key: key,
        fingerprint: "a".repeat(64),
      },
      { now: at(DAY, "12"), mode: "write" },
    );
  it.each([
    ["ten of 24 are ended", 24, 10, false],
    ["eleven of 24 wait for the person", 24, 11, true],
    ["two of four are ended", 4, 2, false],
    ["three of four wait for the person", 4, 3, true],
    ["three of three are ended", 3, 3, false],
  ])("%s", async (_, all, left, asked) => {
    await list(DAY, many(all));
    const answer = await gone(await list(DAY, many(all).slice(left), near("10")), "10");
    expect(answer.data.question).toBe(asked ? true : undefined);
    expect((await held(db.admin)).filter((x) => x.state === "cancelled")).toHaveLength(asked ? 0 : left);
    expect(await openLines()).toMatchObject(
      asked ? [{ kind: "calendar_emptied", object_id: run.binding(), owner_account_id: a.account }] : [],
    );
  });
  it("counts the ones before in the same list, and those that the list names as cancelled", async () => {
    const all = many(24);
    await list(DAY, all);
    const cancelled = all.slice(0, 6).map((x) => ({ ...x, status: "cancelled" }));
    const answer = await list(DAY, [...cancelled, ...all.slice(11)], near("10"));
    expect(answer.data).toMatchObject({ missing: { total: 5 } });
    expect((await held(db.admin)).filter((x) => x.state === "cancelled")).toHaveLength(6);
    expect((await gone(answer, "10")).data.question).toBe(true);
    expect((await held(db.admin)).filter((x) => x.state === "cancelled")).toHaveLength(6);
  });
  it("is asked at once for more than 50, without a look-up", async () => {
    const all = many(60);
    await list(DAY, all);
    const answer = await list(DAY, all.slice(51), near("10"));
    expect(answer.data).toMatchObject({ question: true, missing: { total: 51, entries: [] } });
    const [line] = await openLines();
    expect((await close("removed_there", line)).outcome).toBe("committed");
    expect((await held(db.admin)).filter((x) => x.state === "cancelled")).toHaveLength(51);
    expect(await openLines()).toEqual([]);
  });
  it("is dropped when the person says that the reading was wrong, and the calendar is not verified until the next list", async () => {
    await list(DAY, many(6));
    await gone(await list(DAY, [], near("10")), "10");
    const [line] = await openLines();
    expect(await close("not_urgent", line)).toEqual({
      outcome: "invalid",
      issues: [{ path: ["reason"], reason: "issue.not_allowed" }],
    });
    expect((await close("reading_wrong", line)).outcome).toBe("committed");
    expect((await held(db.admin)).map((x) => x.state)).toEqual(Array(6).fill("confirmed"));
    expect(
      await sql("select near_until, full_until from source.coverage where connection_id = $1", [run.binding()]),
    ).toEqual([{ near_until: null, full_until: null }]);
    expect((await run.boundary(at(DAY, "12"))).calendar_window.kind).toBe("full");
    const next = await list(DAY, many(6), { hour: "12" });
    expect(next.data).toMatchObject({ same: 6, full_until: "2027-05-12" });
  });
  it("is settled by itself when the entries are listed again", async () => {
    await list(DAY, many(6));
    await gone(await list(DAY, [], near("10")), "10");
    await list(DAY, many(6), near("11"));
    expect(await openLines()).toEqual([]);
    expect(await sql("select closed_reason from ops.exception where kind = 'calendar_emptied'")).toEqual([
      { closed_reason: "replaced" },
    ]);
  });
  it("makes no words of the person from the answer, so they are withheld when the calendar is no source any more", async () => {
    await list(DAY, many(6));
    await gone(await list(DAY, [], near("10")), "10");
    const [line] = await openLines();
    await close("removed_there", line);
    const withheld = async () =>
      (await sql("select distinct life.event_withheld(event_id) as is from life.event where state = 'cancelled'")).map(
        (x) => x.is,
      );
    expect(await withheld()).toEqual([false]);
    await sql("update source.evidence set availability = 'revoked' where connection_id = $1", [run.binding()]);
    expect(await withheld()).toEqual([true]);
  });
  it("applies only what no later reading contradicts", async () => {
    await list(DAY, many(6));
    await gone(await list(DAY, [], near("10")), "10");
    await list(DAY, many(6).slice(0, 2), near("11"));
    const [line] = await openLines();
    await close("removed_there", line);
    expect((await held(db.admin)).map((x) => x.state)).toEqual([
      "confirmed",
      "confirmed",
      ...Array(4).fill("cancelled"),
    ]);
  });
  it("is asked with numbers and days, and a second such reading replaces them", async () => {
    const all = many(24);
    await list(DAY, all);
    await gone(await list(DAY, all.slice(11), near("10")), "10");
    const [line] = await openLines();
    const numbers = { first: DAY, last: "2027-04-20", held: 24, listed: 13, would_end: 11 };
    expect(line.detail).toEqual({ ...numbers, read_at: expect.any(String), which: expect.any(String) });
    expect(Date.parse(line.detail.read_at)).toBe(Date.parse(at(DAY, "10")));
    await gone(await list(DAY, [...all.slice(13), entry("new", DAY, "19:00")], near("11")), "11");
    const lines = await openLines();
    expect(lines).toMatchObject([{ exception_id: line.exception_id, detail: { held: 24, listed: 12, would_end: 13 } }]);
  });
  it("takes no answer about an older reading: what the person saw is what ends", async () => {
    const all = many(24);
    await list(DAY, all);
    await gone(await list(DAY, all.slice(11), near("10")), "10");
    const [read] = await openLines();
    expect(read).toMatchObject({ row_version: 1, detail: { would_end: 11 } });
    // The same entries are gone once more. That is no news.
    await gone(await list(DAY, all.slice(11), near("11")), "11");
    expect(await openLines()).toMatchObject([{ row_version: 1 }]);
    // Now all of them are gone. An answer about eleven ends nothing.
    await gone(await list(DAY, [], near("12")), "12");
    const [now] = await openLines();
    expect(now).toMatchObject({ row_version: 2, detail: { would_end: 24 } });
    for (const reason of ["removed_there", "reading_wrong"])
      expect(await close(reason, read)).toMatchObject({ outcome: "stale_version", current: { row_version: 2 } });
    expect((await held(db.admin)).filter((x) => x.state === "cancelled")).toEqual([]);
    expect((await close("removed_there", now)).outcome).toBe("committed");
    expect((await held(db.admin)).filter((x) => x.state === "cancelled")).toHaveLength(24);
  });
  it("takes no answer either when as many other entries are gone", async () => {
    // More than 50 are taken at once, so one list changes them all.
    const two = (k: number) => String(k).padStart(2, "0");
    const all = Array.from({ length: 104 }, (_, k) =>
      entry(`m-${k}`, DAY, `${two(8 + Math.floor(k / 12))}:${two((k % 12) * 5)}`),
    );
    await list(DAY, all);
    await list(DAY, all.slice(52), near("10"));
    const [read] = await openLines();
    await list(DAY, all.slice(0, 52), near("11"));
    const [now] = await openLines();
    expect([read.detail.would_end, now.detail.would_end]).toEqual([52, 52]);
    expect(now).toMatchObject({ exception_id: read.exception_id, row_version: 2 });
    expect((await close("removed_there", read)).outcome).toBe("stale_version");
  });
  it("is not settled by the list of the next day, which says nothing about the days before it", async () => {
    const later = Array.from({ length: 20 }, (_, k) =>
      entry(`l-${k}`, k < 10 ? "2027-04-15" : "2027-04-16", `${10 + (k % 10)}:00`),
    );
    await list(DAY, [...many(3), ...later]);
    await gone(await list(DAY, [], near("10")), "10");
    expect(await openLines()).toMatchObject([{ detail: { first: DAY, held: 23, would_end: 23 } }]);
    for (const hour of ["08", "09"]) {
      const next = await list(NEXT, later, { hour });
      expect(next.data).toMatchObject({ same: 20, question: true });
      expect((await held(db.admin)).filter((x) => x.state === "cancelled")).toEqual([]);
      expect(await openLines()).toMatchObject([{ kind: "calendar_emptied", detail: { first: DAY, would_end: 3 } }]);
    }
    const [line] = await openLines();
    await close("removed_there", line);
    expect((await held(db.admin)).filter((x) => x.state === "cancelled")).toHaveLength(3);
    expect(await openLines()).toEqual([]);
  });
  it("is not settled by a shorter list that does not hold these days", async () => {
    const LATER = "2027-05-05";
    const later = Array.from({ length: 8 }, (_, k) => entry(`l-${k}`, LATER, `${10 + k}:00`));
    await list(DAY, [...many(4), ...later]);
    await gone(await list(DAY, many(4), { hour: "10" }), "10");
    await list(DAY, many(24), near("11"));
    await list(DAY, many(24), near("12"));
    expect((await held(db.admin)).filter((x) => x.state === "cancelled")).toEqual([]);
    expect(await openLines()).toMatchObject([{ detail: { last: "2027-05-12", held: 12, listed: 4, would_end: 8 } }]);
    await list(DAY, [...many(24), ...later], { hour: "13" });
    expect(await openLines()).toEqual([]);
  });
  it.each([
    ["ends partial", { outcome: "partial" }],
    ["has only begun", { outcome: "begun" }],
  ])(
    "waits for the person also when a look-up of the earlier list comes after a later one that %s",
    async (_, { outcome }) => {
      await list(DAY, many(8));
      const answer = await list(DAY, many(8).slice(6), near("10"));
      expect((await gone(answer, "10")).data.question).toBe(true);
      if (outcome === "partial") await list(DAY, [], { ...near("11"), outcome });
      else {
        const window = { kind: "near", first_day: DAY, last_day: "2027-04-20" };
        const report = {
          mode: "list",
          window,
          read_started_at: at(DAY, "11"),
          part: 1,
          entries: many(8).slice(6),
          last: null,
        };
        expect((await run.part(DAY, "11", report)).outcome).toBe("committed");
      }
      await check(
        DAY,
        "10",
        answer.data.missing.entries.map((m: Any) => ask(m, "cannot_read")),
      );
      expect((await held(db.admin)).map((x) => x.state)).toEqual(Array(8).fill("confirmed"));
      expect(await openLines()).toMatchObject([{ kind: "calendar_emptied" }]);
    },
  );
  it("is not answered again after it was settled", async () => {
    await list(DAY, many(6));
    await gone(await list(DAY, [], near("10")), "10");
    await list(DAY, many(6), near("11"));
    const [line] = await sql("select * from ops.exception where kind = 'calendar_emptied'");
    expect(line.state).toBe("resolved");
    expect((await close("reading_wrong", line)).outcome).toBe("invalid");
    const [{ near_until }] = await sql("select near_until from source.coverage where connection_id = $1", [
      run.binding(),
    ]);
    expect(near_until).not.toBeNull();
  });
  it("is answered by no other reason, and these reasons close no other line", async () => {
    await sql(
      "insert into ops.exception (tenant_id, kind, object_kind, connection_id, source_ref, next_action) values ($1, 'failed_read', 'inbox', $2, 'm-1', 'read_again')",
      [a.tenant, idOf(a.tenant, "SRC-A-OUTLOOK")],
    );
    const [line] = await sql("select * from ops.exception where kind = 'failed_read'");
    expect((await close("removed_there", line)).outcome).toBe("invalid");
  });
});

describe("an entry about health", () => {
  const checkup = (ref: string, day = NEXT, change: Entry = {}) =>
    entry(ref, day, "10:00", { title: "Annual visit", about_health: "yes", ...change });
  it("is marked with the person of the account", async () => {
    await list(DAY, [
      checkup("e-1"),
      entry("e-2", NEXT, "12:00", { about_health: "no" }),
      entry("e-3", NEXT, "13:00", { about_health: "not_said" }),
    ]);
    expect((await held(db.admin)).map((x) => x.health_subject_id)).toEqual([a.self, null, null]);
  });
  it("is not stored for a client that may not write it, and the calendar is then not verified", async () => {
    await useClient(blind);
    const answer = await list(DAY, [entry("e-1", DAY), checkup("e-2")], {}, blind);
    expect(answer.data).toMatchObject({
      new: 1,
      held: [{ entry: 2, reason: "no_health_right" }],
      verified_through: null,
    });
    expect(await held(db.admin)).toHaveLength(1);
    const [line] = await openLines();
    expect(line).toMatchObject({
      kind: "calendar_held",
      reason: "no_health_right",
      owner_account_id: a.account,
      source_ref: null,
      health_subject_id: null,
    });
    expect(await sql("select slot_outcome from source.coverage where connection_id = $1", [run.binding()])).toEqual([
      { slot_outcome: "held" },
    ]);
    expect(JSON.stringify(await sql("select * from ops.receipt"))).not.toContain("Annual");
    await useClient(operator);
    await list(DAY, [entry("e-1", DAY), checkup("e-2")], { hour: "10" });
    expect(await openLines()).toEqual([]);
  });
  /** The words that stand where every member reads them. */
  const openWords = async () =>
    (
      await sql(`select v.title from life.event_version v join life.event e using (event_id) where e.health_subject_id is null
        union all select last_reading ->> 'title' from life.external_target where health_subject_id is null
        union all select title from life.obligation where health_subject_id is null`)
    ).map((x) => x.title);
  const markers = async () =>
    (await held(db.admin)).map((x) => [x.entry_ref, x.health_subject_id, x.health_also, x.row_version, x.change_key]);
  it("that had nothing to do with health before is marked before its new words are written", async () => {
    await list(DAY, [entry("e-1", NEXT, "10:00", { title: "Visit" })]);
    const answer = await list(DAY, [checkup("e-1")], { hour: "10" });
    expect(answer.data).toMatchObject({ changed: 1, held: [] });
    expect(await openWords()).toEqual([]);
    expect(await markers()).toEqual([["e-1", a.self, null, 3, "event.calendar_changed"]]);
    expect(await sql("select version_no, title, change_key from life.event_version order by version_no")).toEqual([
      { version_no: 1, title: "Visit", change_key: "event.created" },
      { version_no: 2, title: "Visit", change_key: "event.classified" },
      { version_no: 3, title: "Annual visit", change_key: "event.calendar_changed" },
    ]);
    const proof =
      "select health_subject_id from source.evidence where kind = 'operator_readback' order by observed_at desc limit 1";
    expect(await sql(proof)).toEqual([{ health_subject_id: a.self }]);
    // The same list again marks nothing a second time.
    await list(DAY, [checkup("e-1")], { hour: "11" });
    expect((await markers())[0]?.[3]).toBe(3);
  });
  it("is not marked by a client without the rights, and its new words are stored nowhere", async () => {
    await list(DAY, [entry("e-1", NEXT, "10:00", { title: "Visit" })]);
    await useClient(blind);
    const answer = await list(DAY, [checkup("e-1")], { hour: "10" }, blind);
    expect(answer.data.held).toEqual([{ entry: 1, reason: "no_health_right" }]);
    expect(await markers()).toEqual([["e-1", null, null, 1, "event.created"]]);
    expect(await openWords()).toEqual(["Visit", "Visit"]);
  });
  it("marks the item that the event belongs to, and what stands beside it", async () => {
    await list(DAY, [entry("e-1", NEXT, "10:00", { title: "Visit" })]);
    const [{ event_id }] = await held(db.admin);
    const item = await openItem(event_id);
    await sql("update life.event set for_item_id = $1 where event_id = $2", [item, event_id]);
    await list(DAY, [checkup("e-1")], { hour: "10" });
    const [row] = await sql("select health_subject_id, row_version from life.obligation where obligation_id = $1", [
      item,
    ]);
    expect(row).toEqual({ health_subject_id: a.self, row_version: 2 });
    expect((await held(db.admin))[0].health_subject_id).toBe(a.self);
    expect(await sql("select action from life.record_version where record_id = $1", [item])).toEqual([
      { action: "found" }, // the words of the item before it had a version
      { action: "classified" },
    ]);
  });
  it("takes each person of its series in one version, and stays as it is when one of them is hidden", async () => {
    const child = db.seed.subjects["S-A3"] as string;
    const both = { read: [a.self, child], add: [a.self, child] };
    const family = await connectClient(db.admin, a, [...SCOPES, "aidar.health.read", "aidar.health.write"], both);
    const visit = (day: string) => occurrence("s-1", day, day, "10:00", { title: "Visit" });
    await list(DAY, [visit(NEXT), visit("2027-04-20")]);
    const [first] = await held(db.admin);
    for (const table of ["life.event", "life.external_target"])
      await sql(`update ${table} set health_subject_id = $2, health_also = array[$3::uuid] where event_id = $1`, [
        first.event_id,
        a.self,
        child,
      ]);
    const answer = await list(DAY, [visit(NEXT), visit("2027-04-20")], { hour: "10" });
    expect(answer.data.held.length).toBeGreaterThan(0);
    expect((await markers())[1]).toEqual(["s-1.2027-04-20", null, null, 1, "event.created"]);
    await useClient(family);
    await list(DAY, [visit(NEXT), visit("2027-04-20")], { hour: "11" }, family);
    expect((await markers())[1]).toEqual(["s-1.2027-04-20", a.self, [child], 2, "event.classified"]);
  });
  it("waits for the next list when too many others were marked in the same call", async () => {
    const visits = (title: string, about_health = "no") =>
      many(26, "v").map((x, k) => ({ ...x, title: `${title} ${k}`, about_health }));
    await list(DAY, visits("Visit"));
    const first = await list(DAY, visits("Checkup", "yes"), near("10"));
    expect(first.data).toMatchObject({ changed: 25, held: [], verified_through: "2027-04-12T13:05:00+00:00" });
    expect(await openWords()).toEqual(["Visit 25", "Visit 25"]);
    const second = await list(DAY, visits("Checkup", "yes"), near("11"));
    expect(second.data).toMatchObject({ changed: 1, held: [], verified_through: "2027-04-12T15:05:00+00:00" });
    expect(await openWords()).toEqual([]);
  });
  it("is held from a client that may not read it, also when it says nothing about health", async () => {
    await list(DAY, [checkup("e-1"), occurrence("s-1", NEXT, NEXT, "12:00", { title: "Visit", about_health: "yes" })]);
    await useClient(blind);
    const answer = await list(
      DAY,
      [
        checkup("e-1", NEXT, { title: "Visit", about_health: "no" }),
        occurrence("s-1", "2027-04-20", "2027-04-20", "12:00", { title: "Visit", about_health: "no" }),
      ],
      near("10"),
      blind,
    );
    expect(answer.data.held.map((x: Any) => x.entry)).toEqual([1, 2]);
    expect((await held(db.admin)).map((x) => x.row_version)).toEqual([1, 1]);
  });
  it("is never named as missing to a client that may not read it", async () => {
    await list(DAY, [checkup("e-1"), entry("e-2", DAY)]);
    await useClient(blind);
    const answer = await list(DAY, [entry("e-2", DAY)], near("10"), blind);
    expect(answer.data).toMatchObject({ missing: { total: 0 }, held: [] });
  });
  it("keeps the answer of the person for its series until the title changes", async () => {
    const visit = (day: string, title = "Visit") =>
      occurrence("s-1", day, day, "10:00", { title, about_health: "yes" });
    await list(DAY, [visit(NEXT)]);
    // The person says that it is not about health.
    const [first] = await held(db.admin);
    await sql("update life.external_target set health_subject_id = null where event_id = $1", [first.event_id]);
    await sql("update life.event set health_subject_id = null, domain = 'personal' where event_id = $1", [
      first.event_id,
    ]);
    await sql("update source.evidence set health_subject_id = null where kind = 'operator_readback'");
    await list(DAY, [visit(NEXT), visit("2027-04-20")], near("10"));
    expect((await held(db.admin)).map((x) => x.health_subject_id)).toEqual([null, null]);
    await list(DAY, [visit(NEXT), visit("2027-04-20"), visit("2027-04-16", "Another visit")], near("11"));
    expect((await held(db.admin)).map((x) => x.health_subject_id)).toEqual([null, a.self, null]);
  });
});
