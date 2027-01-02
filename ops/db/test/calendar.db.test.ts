// XO-03: a calendar is read as a state. An operator lists the whole window, and Aidar compares the list with what it holds
// (Data Design 08, Reading a calendar; API 07, report_calendar).
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  allDay,
  calendarRun,
  type Entry,
  emptyCalendar,
  entry,
  held,
  LIST,
  occurrence,
  together,
} from "./calendar-run.ts";
import type { Actor } from "./seed.ts";
import { seedSources } from "./slice-seed.ts";
import { connectClient, keepSessions, useDatabase } from "./suite.ts";

const db = useDatabase("calendar");
let a: Actor;
let operator: Buffer;
const run = calendarRun(
  db,
  () => a,
  () => operator,
);
const { list, part, boundary, at } = run;
const DAY = "2027-04-12";
const NEXT = "2027-04-13";
const instant = (text: string | null) => (text === null ? null : Date.parse(text));
const window = (kind: string, first_day: string, last_day: string) => ({ kind, first_day, last_day });
const coverage = async () =>
  (
    await db.admin.query(
      `select verified_through, near_until::text, full_verified_through, full_until::text, last_outcome, slot_outcome, slot_outcome_at
       from source.coverage where connection_id = $1 and folder_class = 'calendar'`,
      [run.binding()],
    )
  ).rows[0];
const issue = (path: unknown[], reason = "issue.not_allowed") => ({ outcome: "invalid", issues: [{ path, reason }] });

beforeAll(async () => {
  a = db.seed.actors["U-A1"] as Actor;
  await seedSources(db.admin, { "WS-A": a, "WS-B": db.seed.actors["U-B1"] as Actor }, "2027-04-12T08:30:00-04:00");
  await keepSessions(db.admin);
  operator = await connectClient(db.admin, a, ["aidar.context", "aidar.events.write"]);
});
beforeEach(() => emptyCalendar(db.admin));

describe("the window of a calendar", () => {
  it("is full for a new calendar, near after a full list, and full again 24 hours later", async () => {
    const first = await boundary(at(DAY, "09"));
    expect(first).toMatchObject({
      calendar_window: window("full", DAY, "2027-05-12"),
      list_ref: null,
      position: null,
      start_from: null,
    });
    await list(DAY, [entry("e-1", DAY)]);
    const second = await boundary(at(DAY, "10"));
    expect(second).toMatchObject({ calendar_window: window("near", DAY, "2027-04-20"), list_ref: LIST.list_ref });
    expect((await boundary(at(NEXT, "09", "04"))).calendar_window.kind).toBe("near");
    expect((await boundary(at(NEXT, "09", "05"))).calendar_window).toEqual(window("full", NEXT, "2027-05-13"));
  });
  it("does not change the policy digest when it moves", async () => {
    const before = await run.context(at(DAY, "09"));
    await list(DAY, [entry("e-1", DAY)]);
    expect((await run.context(at(DAY, "10"))).policy_digest).toBe(before.policy_digest);
  });
  it("is taken as get_context gave it", async () => {
    const report = { mode: "list", read_started_at: at(DAY, "09"), part: 1, entries: [], last: null };
    for (const other of [
      window("full", DAY, "2027-05-11"),
      window("full", NEXT, "2027-05-13"),
      window("near", DAY, "2027-04-20"), // a full list is due
    ])
      expect(await part(DAY, "09", { ...report, window: other })).toEqual(issue(["report", "window"]));
  });
  it("may still be near within an hour after the full list became due", async () => {
    await list(DAY, [entry("e-1", DAY)]);
    expect(
      (await list(NEXT, [entry("e-1", DAY)], { kind: "near", read: at(NEXT, "09", "30"), now: at(NEXT, "09", "40") }))
        .outcome,
    ).toBe("committed");
  });
});

describe("a complete list", () => {
  it("verifies a new calendar with its first list", async () => {
    const answer = await list(DAY, [entry("e-1", DAY), entry("e-2", "2027-05-10")]);
    expect(answer.data).toMatchObject({ new: 2, changed: 0, same: 0, held: [], links_left_out: [] });
    expect(instant(answer.data.verified_through)).toBe(instant(at(DAY, "09")));
    expect(answer.data).toMatchObject({ near_until: "2027-05-12", full_until: "2027-05-12" });
    expect(answer.data.missing).toEqual({ total: 0, entries: [] });
    expect(await coverage()).toMatchObject({ last_outcome: "completed", slot_outcome: "completed" });
  });
  it("comes in three parts, and only the last one verifies", async () => {
    const entries = [entry("e-1", DAY), entry("e-2", DAY, "12:00"), entry("e-3", DAY, "14:00")];
    const report = { mode: "list", window: window("full", DAY, "2027-05-12"), read_started_at: at(DAY, "09") };
    const first = await part(DAY, "09", { ...report, part: 1, entries: entries.slice(0, 1), last: null });
    expect(first.data).toMatchObject({ new: 1, verified_through: null });
    expect(first.data).not.toHaveProperty("missing");
    expect(await held(db.admin)).toHaveLength(1); // an entry is not lost when a later part fails
    await part(DAY, "09", { ...report, part: 2, entries: entries.slice(1, 2), last: null });
    const last = { total: 3, outcome: "completed", until_day: null };
    const third = await part(DAY, "09", { ...report, part: 3, entries: entries.slice(2), last });
    expect(instant(third.data.verified_through)).toBe(instant(at(DAY, "09")));
  });
  it("near moves the near days and leaves the time of the full list", async () => {
    await list(DAY, [entry("e-1", DAY), entry("e-2", "2027-05-10")]);
    await list(DAY, [entry("e-1", DAY)], { kind: "near", hour: "10" });
    const now = await coverage();
    expect(now).toMatchObject({ near_until: "2027-04-20", full_until: "2027-05-12" });
    expect(now.verified_through).toEqual(new Date(at(DAY, "10")));
    expect(now.full_verified_through).toEqual(new Date(at(DAY, "09")));
    const { rows } = await db.admin.query(
      `select source.day_verified(v, d::date) as at from source.coverage v, unnest($2::text[]) with ordinality u (d, n)
       where v.connection_id = $1 order by n`,
      [run.binding(), ["2027-04-20", "2027-04-21", "2027-05-12", "2027-05-13"]],
    );
    expect(rows.map((x) => x.at)).toEqual([
      now.verified_through,
      now.full_verified_through,
      now.full_verified_through,
      null,
    ]);
  });
  it("that ends earlier verifies only the days that it read completely", async () => {
    const answer = await list(DAY, [entry("e-1", DAY)], { until_day: "2027-04-25" });
    expect(answer.data).toMatchObject({ near_until: "2027-04-25", full_until: "2027-04-25" });
    await emptyCalendar(db.admin);
    const beyond = await list(DAY, [entry("e-1", DAY)], { until_day: "2027-05-13" });
    expect(beyond).toEqual(issue(["report", "last", "until_day"], "issue.out_of_range"));
  });
});

describe("a list that is not complete", () => {
  const entries = [entry("e-1", DAY), entry("e-2", DAY, "12:00")];
  it.each([
    ["has another total", { total: 3 }, "partial"],
    ["was read only in part", { outcome: "partial" }, "partial"],
    ["failed", { outcome: "failed" }, "failed"],
  ])("moves nothing when it %s, and its entries stay", async (_, change, outcome) => {
    const answer = await list(DAY, entries, change);
    expect(answer.data).toMatchObject({ new: 2, verified_through: null, near_until: null, full_until: null });
    expect(answer.data).not.toHaveProperty("missing");
    expect(await coverage()).toMatchObject({ verified_through: null, last_outcome: outcome, slot_outcome: outcome });
    expect(await held(db.admin)).toHaveLength(2);
  });
  it("moves nothing when a part is missing, also with the right number of entries", async () => {
    const report = { mode: "list", window: window("full", DAY, "2027-05-12"), read_started_at: at(DAY, "09") };
    const last = { total: 2, outcome: "completed", until_day: null };
    const answer = await part(DAY, "09", { ...report, part: 2, entries, last });
    expect(answer.data).toMatchObject({ new: 2, verified_through: null });
    expect((await coverage()).slot_outcome).toBe("partial");
  });
  it("is repaired by the next list", async () => {
    await list(DAY, entries, { outcome: "partial" });
    const answer = await list(DAY, entries, { hour: "10" });
    expect(answer.data).toMatchObject({ new: 0, same: 2 });
    expect(instant(answer.data.verified_through)).toBe(instant(at(DAY, "10")));
  });
  it("that began before the one that stands moves nothing and brings nothing back", async () => {
    await list(DAY, [entry("e-1", DAY)], { hour: "10" });
    const late = await list(DAY, [entry("e-1", DAY, "15:00"), entry("e-9", DAY)], { now: at(DAY, "10", "30") });
    expect(late.data).toMatchObject({ new: 0, changed: 0, same: 2 });
    expect(late.data).not.toHaveProperty("missing");
    expect((await coverage()).verified_through).toEqual(new Date(at(DAY, "10")));
    const [only, ...others] = await held(db.admin);
    expect(others).toEqual([]);
    expect(only.starts_at).toEqual(new Date(at(DAY, "10", "00")));
  });
});

describe("what a list may not say", () => {
  const report = {
    ...{ mode: "list", window: window("full", DAY, "2027-05-12"), read_started_at: at(DAY, "09") },
    ...{ part: 1, entries: [], last: null },
  };
  const last = { total: 0, outcome: "completed", until_day: null };
  it("is a part twice, a part after the last, or a last part before another one", async () => {
    await part(DAY, "09", { ...report, part: 2 });
    expect(await part(DAY, "09", { ...report, part: 2 })).toEqual(issue(["report", "part"]));
    expect(await part(DAY, "09", { ...report, part: 1, last })).toEqual(issue(["report", "part"]));
    await part(DAY, "09", { ...report, part: 3, last });
    expect(await part(DAY, "09", { ...report, part: 4 })).toEqual(issue(["report", "part"]));
  });
  it("is a second run of the same slot", async () => {
    await part(DAY, "09", report);
    const second = { ...report, read_started_at: at(DAY, "09", "07") };
    expect(await part(DAY, "09", second)).toEqual(issue(["slot"]));
  });
  it("is a reading time in the future, a slot that does not exist, or another calendar", async () => {
    const ahead = { ...report, read_started_at: at(DAY, "10") };
    expect(await part(DAY, "09", ahead)).toEqual(issue(["report", "read_started_at"], "issue.out_of_range"));
    expect(await part(DAY, "07", { ...report, read_started_at: at(DAY, "07") })).toEqual(issue(["slot"]));
    await list(DAY, [entry("e-1", DAY)]);
    const other = await list(DAY, [entry("x-1", DAY)], { kind: "near", hour: "10", name: { list_ref: "other" } });
    expect(other).toEqual(issue(["list_ref"], "issue.other_list"));
    expect(await held(db.admin)).toHaveLength(1);
  });
  it("is another calendar also when the first lists of two calendars arrive together", async () => {
    const first = (list_ref: string, hour: string) => (suite: typeof db) =>
      calendarRun(
        suite,
        () => a,
        () => operator,
      ).list(DAY, [entry(list_ref, DAY, "15:00")], { hour, name: { list_ref } });
    const answers = await together(db, run.binding(), [first("one", "09"), first("two", "10")]);
    expect(answers.map((x) => x.outcome).sort()).toEqual(["committed", "invalid"]);
    expect(answers).toContainEqual(issue(["list_ref"], "issue.other_list"));
    const kept = answers[0].outcome === "committed" ? "one" : "two";
    expect((await held(db.admin)).map((x) => x.entry_ref)).toEqual([kept]);
    const { rows } = await db.admin.query("select list_ref from source.connection where connection_id = $1", [
      run.binding(),
    ]);
    expect(rows).toEqual([{ list_ref: kept }]);
  });
  it("is an entry that ends before it starts, an unknown zone, or a series without its date", async () => {
    const wrong = async (change: Entry) =>
      part(DAY, "09", { ...report, entries: [entry("e-1", DAY), entry("e-2", DAY, "10:00", change)] });
    const time = { start: at(DAY, "10"), end: at(DAY, "09"), zone: "America/Toronto" };
    expect(await wrong({ time })).toEqual(issue(["report", "entries", 1, "time"], "issue.out_of_range"));
    expect(await wrong({ time: { ...time, end: at(DAY, "11"), zone: "Eastern/Nowhere" } })).toEqual(
      issue(["report", "entries", 1, "time", "zone"], "issue.bad_format"),
    );
    expect(await wrong({ series_ref: "s-1" })).toEqual(
      issue(["report", "entries", 1, "original_start"], "issue.missing"),
    );
    expect(await held(db.admin)).toEqual([]);
  });
  it("comes from a client that is not the writer, or names a source of another kind", async () => {
    const other = await connectClient(db.admin, a, ["aidar.context", "aidar.events.write"]);
    expect(await part(DAY, "09", report, {}, other)).toEqual({ outcome: "denied" });
    expect(await part(DAY, "09", report, { binding: run.binding("SRC-A-OUTLOOK") })).toEqual(issue(["binding"]));
    expect(await part(DAY, "09", report, { binding: "nowhere" })).toEqual({ outcome: "not_found" });
  });
  it("is renamed without becoming another calendar", async () => {
    await list(DAY, []);
    await list(DAY, [], { kind: "near", hour: "10", name: { list_name: "Work" } });
    const { rows } = await db.admin.query(
      "select list_ref, list_name from source.connection where connection_id = $1",
      [run.binding()],
    );
    expect(rows).toEqual([{ list_ref: LIST.list_ref, list_name: "Work" }]);
  });
});

describe("a new entry", () => {
  it("becomes an appointment with its reading, its source and no reminder", async () => {
    await list(DAY, [
      entry("e-1", DAY, "10:00", {
        ...{ title: "Budget\u202e  review", place: "Room 4", response: "not_answered" },
        ...{ organized_by_other: true, other_people: true, link: "https://outlook.office365.com/calendar/item/e-1" },
      }),
    ]);
    const [only] = await held(db.admin);
    expect(only).toMatchObject({
      ...{ state: "confirmed", row_version: 1, title: "Budget review", source_zone: "America/Toronto" },
      ...{ change_key: "event.created", provider_object_ref: "e-1", occurrence_on: null, series_ref: null },
      starts_at: new Date(at(DAY, "10", "00")),
      ends_at: new Date(at(DAY, "11", "00")),
      fields: {
        ...{ place: "Room 4", tentative: false, availability: "busy", response: "not_answered" },
        ...{ organized_by_other: true, other_people: true },
      },
    });
    expect(only.last_reading).toMatchObject({
      ...{ present: true, title: "Budget review", start: "2027-04-12T14:00:00Z", end: "2027-04-12T15:00:00Z" },
      ...{ first: null, last: null, state: "confirmed", link: "https://outlook.office365.com/calendar/item/e-1" },
    });
    const { rows } = await db.admin.query(
      `select s.kind, s.source_at, x.role, (select count(*)::int from life.reminder) as reminders, (select count(*)::int from life.obligation) as items
       from life.event_evidence x join source.evidence s using (tenant_id, evidence_id) where x.event_id = $1`,
      [only.event_id],
    );
    expect(rows).toEqual([
      { kind: "operator_readback", source_at: new Date(at(DAY, "09")), role: "notice", reminders: 0, items: 0 },
    ]);
  });
  it("of whole days has dates and no time", async () => {
    await list(DAY, [allDay("e-1", "2027-04-14", "2027-04-16", { title: null })]);
    const [only] = await held(db.admin);
    expect(only).toMatchObject({ title: "(No title)", starts_at: null, ends_at: null, source_zone: null });
    expect(only.fields).toMatchObject({ first: "2027-04-14", last: "2027-04-16" });
    expect(only.last_reading).toMatchObject({ title: null, start: null, first: "2027-04-14", last: "2027-04-16" });
  });
  it("loses a link that is no address of its provider, and the answer names its number", async () => {
    const answer = await list(DAY, [
      entry("e-1", DAY),
      entry("e-2", DAY, "12:00", { link: "https://outlook.office365.com.example.org/e-2" }),
      entry("e-3", DAY, "13:00", { link: "http://outlook.office365.com/e-3" }),
    ]);
    expect(answer.data.links_left_out).toEqual([2, 3]);
    expect((await held(db.admin)).map((x) => x.last_reading.link)).toEqual([null, null, null]);
  });
  it("is in the log of the day, but not when the calendar is read for the first time", async () => {
    await list(DAY, [entry("e-1", DAY)]);
    await list(DAY, [entry("e-1", DAY), entry("e-2", DAY, "16:00")], { kind: "near", hour: "10" });
    const { rows } = await db.admin.query(
      `select l.change_type, l.material_revision, t.entry_ref from report.daily_log l join life.external_target t on t.event_id = l.object_id`,
    );
    expect(rows).toEqual([{ change_type: "event.created", material_revision: 1, entry_ref: "e-2" }]);
  });
  it("that the provider lists as cancelled is counted and not stored", async () => {
    const answer = await list(DAY, [entry("e-1", DAY), entry("e-2", DAY, "12:00", { status: "cancelled" })]);
    expect(answer.data).toMatchObject({ new: 1, same: 1, missing: { total: 0 } });
    expect(answer.data.verified_through).not.toBeNull();
    expect(await held(db.admin)).toHaveLength(1);
  });
});

describe("a later reading", () => {
  it("that is the same writes only its time", async () => {
    await list(DAY, [entry("e-1", DAY)]);
    const answer = await list(DAY, [entry("e-1", DAY)], { kind: "near", hour: "10" });
    expect(answer.data).toMatchObject({ new: 0, changed: 0, same: 1 });
    const [only] = await held(db.admin);
    expect(only).toMatchObject({ row_version: 1, last_read_at: new Date(at(DAY, "10")) });
  });
  it("that moves the entry makes the next version, with the calendar as its source", async () => {
    await list(DAY, [entry("e-1", DAY)]);
    const answer = await list(DAY, [entry("e-1", NEXT, "11:30")], { kind: "near", hour: "10" });
    expect(answer.data).toMatchObject({ changed: 1, same: 0 });
    const [only] = await held(db.admin);
    expect(only).toMatchObject({
      row_version: 2,
      change_key: "event.calendar_moved",
      starts_at: new Date(at(NEXT, "11", "30")),
    });
    const { rows } = await db.admin.query(
      `select count(*)::int as sources, (select array_agg(change_type) from report.daily_log) as log from life.event_evidence x
       join life.event_version v on v.event_id = x.event_id and v.version_no = 2 and v.recorded_at = x.linked_at and v.receipt_id is null and x.receipt_id is null`,
    );
    expect(rows).toEqual([{ sources: 1, log: ["event.calendar_moved"] }]);
  });
  it("of the answer alone makes a version and no line in the log", async () => {
    await list(DAY, [entry("e-1", DAY, "10:00", { response: "not_answered" })]);
    await list(DAY, [entry("e-1", DAY, "10:00", { response: "accepted" })], { kind: "near", hour: "10" });
    const [only] = await held(db.admin);
    expect(only).toMatchObject({
      row_version: 2,
      change_key: "event.calendar_changed",
      fields: { response: "accepted" },
    });
    expect((await db.admin.query("select 1 from report.daily_log")).rows).toEqual([]);
  });
  it("changes an entry of whole days into one with a time and back", async () => {
    await list(DAY, [allDay("e-1", NEXT, NEXT)]);
    await list(DAY, [entry("e-1", NEXT)], { kind: "near", hour: "10" });
    let [only] = await held(db.admin);
    expect(only.starts_at).toEqual(new Date(at(NEXT, "10", "00")));
    expect(only.fields).not.toHaveProperty("first");
    await list(DAY, [allDay("e-1", NEXT, NEXT)], { kind: "near", hour: "11" });
    [only] = await held(db.admin);
    expect(only).toMatchObject({ starts_at: null, ends_at: null, fields: { first: NEXT, last: NEXT } });
  });
});

describe("one entry, one event", () => {
  const events = async () => (await db.admin.query("select 1 from life.event where state <> 'withdrawn'")).rows.length;
  const near = (hour: string) => ({ kind: "near" as const, hour });
  it("holds for an occurrence that is moved to another day and back", async () => {
    const other = occurrence("s-1", "2027-04-20");
    await list(DAY, [occurrence("s-1", NEXT), other]);
    await list(DAY, [occurrence("s-1", NEXT, "2027-04-15"), other], near("10"));
    await list(DAY, [occurrence("s-1", NEXT), other], near("11"));
    const all = await held(db.admin);
    expect(all.map((x) => [x.series_ref, x.occurrence_on, x.row_version])).toEqual([
      ["s-1", NEXT, 3],
      ["s-1", "2027-04-20", 1],
    ]);
    expect(await events()).toBe(2);
  });
  it("holds for a series whose time changes, also when every occurrence gets a new reference", async () => {
    await list(DAY, [occurrence("s-1", NEXT), occurrence("s-1", "2027-04-20")]);
    const later = (day: string) => occurrence("s-1", day, day, "15:00", { entry_ref: `new.${day}` });
    await list(DAY, [later(NEXT), later("2027-04-20")], near("10"));
    const all = await held(db.admin);
    expect(all.map((x) => [x.entry_ref, x.occurrence_on, x.row_version])).toEqual([
      [`new.${NEXT}`, NEXT, 2],
      ["new.2027-04-20", "2027-04-20", 2],
    ]);
    expect(await events()).toBe(2);
  });
  it("takes the day of an evening occurrence from the wall clock and not from UTC", async () => {
    await list(DAY, [occurrence("s-1", NEXT, NEXT, "21:30")]);
    expect((await held(db.admin))[0].occurrence_on).toBe(NEXT);
  });
  it("takes the references of the occurrences themselves when a series has two on one date", async () => {
    const morning = occurrence("s-1", NEXT, NEXT, "09:00", { entry_ref: "o-1" });
    const evening = occurrence("s-1", NEXT, NEXT, "18:00", { entry_ref: "o-2" });
    for (const hour of ["09", "10", "11"]) await list(DAY, [morning, evening], hour === "09" ? {} : near(hour));
    const all = await held(db.admin);
    expect(all.map((x) => [x.provider_object_ref, x.series_ref, x.occurrence_on, x.row_version])).toEqual([
      ["o-1", null, null, 1],
      ["o-2", null, null, 1],
    ]);
    expect(await events()).toBe(2);
  });
  it("keeps the event of an occurrence that the provider gives another series", async () => {
    await list(DAY, [occurrence("s-1", NEXT)]);
    // The provider gives the occurrence another series, as after a change of all later ones.
    const split = occurrence("s-2", NEXT, NEXT, "10:00", { entry_ref: `s-1.${NEXT}`, title: "Series s-1" });
    const answer = await list(DAY, [split], near("10"));
    expect(answer.data.missing.total).toBe(0);
    expect(await events()).toBe(1);
    expect((await held(db.admin))[0]).toMatchObject({ series_ref: "s-2", occurrence_on: NEXT });
  });
});
