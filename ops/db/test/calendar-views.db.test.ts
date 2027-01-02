// XO-03: where a reading of a calendar is seen: Home, the sources, the run of the slot and the lines that wait for a person
// (Data Design 08, Reading a calendar, rules 4, 6, 8 and 10; Data Design 08, Expected sources).
import { randomUUID } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  type Any,
  allDay,
  calendarRun,
  type Entry,
  emptyCalendar,
  emptyList,
  entry,
  held,
  LIST,
} from "./calendar-run.ts";
import { type Actor, idOf } from "./seed.ts";
import { seedSources } from "./slice-seed.ts";
import { asPrincipal, connectClient, keepSessions, useDatabase } from "./suite.ts";

const db = useDatabase("calendar_views");
let a: Actor;
let operator: Buffer;
const run = calendarRun(
  db,
  () => a,
  () => operator,
);
const { list, check, ask, at } = run;
const DAY = "2027-04-12";
const YESTERDAY = "2027-04-11";
const near = (hour: string) => ({ kind: "near" as const, hour });
const _id = (key: string) => idOf(a.tenant, key);
const sql = async (text: string, values: unknown[] = []): Promise<Any[]> => (await db.admin.query(text, values)).rows;
const home = async (now = at(DAY, "09", "20")) => {
  const [x] = await sql(
    `select (select count(*)::int from life.record_buckets($1, 'America/Toronto') where bucket = 'agenda_today') as agenda,
       (select count(*)::int from life.record_buckets($1, 'America/Toronto') where bucket = 'processing_failures') as failures,
       life.next_appointment($1, 'America/Toronto', source.expected_json($1, 'America/Toronto')) as next,
       (select to_jsonb(s) from source.expected_sources($1, 'America/Toronto') s where s.connection_id = $2) as source`,
    [now, run.binding()],
  );
  return x;
};
const slot = (local_date: string, local_time: string) => ({ slot: { local_date, local_time } });
const coverage = (folder_class: string, source: string, hour: string, change: object = {}) =>
  run.write(
    "report_coverage",
    {
      ...{
        request_key: randomUUID(),
        source_alias: source,
        folder_class,
        outcome: "completed",
        trigger: slot(DAY, `${hour}:00`),
      },
      ...{ read_at: at(DAY, hour), interval: { start: "2027-04-12T08:30:00-04:00", end: at(DAY, hour) } },
      ...{
        report: { mode: "range", start_position: null, end_position: "p-1" },
        counts: { filed_record: 0, open_item: 0, event_entry: 0, no_action: 0 },
      },
      ...change,
    },
    at(DAY, hour, "09"),
  );
const closeRun = async (hour: string) => {
  const evidence = { requested_at: null, accepted_at: null, delivered_at: null, archived_at: null, verified_at: null };
  const input = {
    request_key: randomUUID(),
    run: { kind: "mail_slot", local_date: DAY, local_time: `${hour}:00` },
    evidence,
  };
  return (await run.write("close_run", input, at(DAY, hour, "10"))).data;
};

beforeAll(async () => {
  a = db.seed.actors["U-A1"] as Actor;
  await seedSources(db.admin, { "WS-A": a, "WS-B": db.seed.actors["U-B1"] as Actor }, "2027-04-12T08:30:00-04:00");
  await keepSessions(db.admin);
  operator = await connectClient(db.admin, a, ["aidar.context", "aidar.events.write"]);
});
beforeEach(() => emptyCalendar(db.admin));

describe("the agenda of today on Home", () => {
  it("counts an entry of whole days on each of its days, and none that was declined", async () => {
    await list(DAY, [
      ...[
        entry("e-1", DAY),
        allDay("e-2", DAY, DAY),
        allDay("e-3", YESTERDAY, "2027-04-13"),
        allDay("e-4", YESTERDAY, YESTERDAY),
      ],
      ...[
        entry("e-5", DAY, "12:00", { response: "declined" }),
        allDay("e-6", DAY, DAY, { response: "declined" }),
        allDay("e-7", "2027-04-13", "2027-04-13"),
      ],
      entry("e-8", DAY, "13:00", { response: "not_answered" }),
    ]);
    expect((await home()).agenda).toBe(4);
  });
  it("names the next appointment with its calendar, and never one that was declined", async () => {
    await list(DAY, [entry("e-1", DAY, "10:00", { response: "declined" }), entry("e-2", DAY, "11:00")]);
    const { next } = await home();
    expect(next).toMatchObject({
      title: { text: "Entry e-2" },
      source_alias: "Outlook calendar • Personal primary",
      conflict: null,
    });
    expect(Date.parse(next.verified_at)).toBe(Date.parse(at(DAY, "09")));
  });
  it("names the calendar that still holds the appointment, not the one where it was removed later", async () => {
    await list(DAY, [entry("e-1", DAY, "11:00")]);
    await sql(
      `insert into life.external_target (tenant_id, event_id, provider, purpose, target_ref, entry_ref, last_reading, last_read_at)
       select tenant_id, event_id, provider, purpose, $1, 'other-1', '{"present": false}', last_read_at + interval '5 minutes'
       from life.external_target where target_ref = $2`,
      [idOf(a.tenant, "SRC-A-OUTLOOK"), run.binding()],
    );
    expect((await home()).next.source_alias).toBe("Outlook calendar • Personal primary");
  });
  it("makes no conflict of two entries with the same title, start and end, and one of any other overlap", async () => {
    const same = { title: "Budget review" };
    await list(DAY, [entry("e-1", DAY, "10:00", same), entry("e-2", DAY, "10:00", same)]);
    expect((await home()).next.conflict).toBeNull();
    await list(
      DAY,
      [entry("e-1", DAY, "10:00", same), entry("e-2", DAY, "10:00", same), entry("e-3", DAY, "10:30")],
      near("10"),
    );
    expect((await home()).next.conflict).toMatchObject({ title: { text: "Entry e-3" }, overlap_minutes: 30 });
  });
});

describe("whether today is verified", () => {
  it("needs a complete list that holds today, and the slots decide whether it is late", async () => {
    expect((await home()).source.gap).toBe("never_checked");
    await list(DAY, [entry("e-1", DAY)]);
    expect((await home()).source).toMatchObject({ gap: null, gap_affects: [] });
    expect((await home(at(DAY, "10", "59"))).source.gap).toBeNull();
    expect((await home(at(DAY, "11", "00"))).source.gap).toBe("delayed");
    await list(DAY, [entry("e-1", DAY)], near("11"));
    expect((await home(at(DAY, "11", "20"))).source.gap).toBeNull();
  });
  it("is not given by a reading of another kind from before", async () => {
    await sql(
      "update source.coverage set verified_through = $1, last_outcome = 'completed' where folder_class = 'calendar'",
      [at(DAY, "09")],
    );
    expect((await home()).source.gap).toBe("delayed");
  });
  it("is lost while an entry of today was not seen in the last list", async () => {
    await list(DAY, [entry("e-1", DAY), entry("e-2", DAY, "14:00"), entry("e-3", "2027-04-14")]);
    const answer = await list(DAY, [entry("e-1", DAY), entry("e-3", "2027-04-14")], near("10"));
    expect((await home(at(DAY, "10", "20"))).source.gap).toBe("delayed");
    const [missing] = answer.data.missing.entries;
    await check(DAY, "10", [ask(missing, "cannot_read")]);
    expect((await home(at(DAY, "10", "20"))).source.gap).toBe("delayed");
    await list(DAY, [entry("e-1", DAY)], near("11")); // one of another day says nothing about today
    await check(DAY, "11", [ask(missing, "gone")]);
    expect((await home(at(DAY, "11", "20"))).source.gap).toBeNull();
  });
});

describe("the run of the slot", () => {
  const mail = async (hour: string) => {
    for (const folder of ["inbox", "sent", "junk"]) await coverage(folder, "Outlook • Personal", hour);
  };
  it("is closed when the list of the calendar was complete, and names the calendar when it was not", async () => {
    await mail("09");
    await list(DAY, [entry("e-1", DAY)]);
    expect(await closeRun("09")).toMatchObject({ state: "closed" });
    const [{ coverage: read }] = await sql(
      "select coverage from ops.run where slot_local_time = '09:00' and origin = 'operator'",
    );
    expect(read[`${run.binding()}/calendar`]).toMatchObject({ outcome: "completed", entries: 1 });
    await mail("10");
    await list(DAY, [entry("e-1", DAY)], { ...near("10"), outcome: "partial" });
    expect(await closeRun("10")).toMatchObject({ state: "closed_with_gaps", missing: [{ folder_class: "calendar" }] });
  });
  it("takes report_coverage for a calendar only when nothing could be listed", async () => {
    const alias = "Outlook calendar • Personal primary";
    expect(await coverage("calendar", alias, "09")).toEqual({
      outcome: "invalid",
      issues: [{ path: ["outcome"], reason: "issue.not_allowed" }],
    });
    const change = { outcome: "failed", interval: null };
    expect((await coverage("calendar", alias, "09", change)).data).toMatchObject({
      last_outcome: "failed",
      verified_through: null,
    });
  });
  it("takes an empty calendar as read", async () => {
    const answer = await run.write("report_calendar", emptyList(run.binding(), DAY, "09"), at(DAY, "09", "09"));
    expect(answer.data).toMatchObject({ new: 0, full_until: "2027-05-12" });
  });
});

describe("the sources", () => {
  it("name the calendar and the days that are verified", async () => {
    await list(DAY, [entry("e-1", DAY)]);
    const [x] = await sql(
      "select source.describe_source(c, $2) as source from source.connection c where connection_id = $1",
      [run.binding(), at(DAY, "09", "20")],
    );
    expect(x.source.write_target).toEqual({ list_name: LIST.list_name, write_allowed: false });
    expect(x.source.folder_classes).toMatchObject([
      { folder_class: "calendar", near_until: "2027-05-12", full_until: "2027-05-12" },
    ]);
  });
  it("show what waits for the person: how much would be ended, and an entry that was held", async () => {
    const all = ["08", "10", "12", "14", "16"].map((hour) => entry(`e-${hour}`, DAY, `${hour}:30`));
    const kept = entry("k-1", DAY, "17:30");
    await list(DAY, [...all, kept]);
    const answer = await list(DAY, [kept], near("10"));
    await check(
      DAY,
      "10",
      answer.data.missing.entries.map((x: Any) => ask(x, "gone")),
    );
    expect((await home(at(DAY, "10", "20"))).failures).toBe(1);
    const [{ line }] = await asPrincipal(
      db.app,
      ["user", a.session, "rest:listActivity"],
      async () =>
        (await db.app.query("select ops.exception_json(x) as line from ops.exception x where state = 'open'")).rows,
    );
    expect(line).toMatchObject({
      kind: "calendar_emptied",
      object_kind: "calendar",
      source_alias: "Outlook calendar • Personal primary",
      entries: 5,
      answer: "emptied_calendar",
    });
    await list(DAY, all as Entry[], near("11"));
    await list(DAY, [...all, entry("h-1", DAY, "15:00", { about_health: "yes" })], near("12"));
    expect((await home(at(DAY, "12", "20"))).failures).toBe(1);
    expect(await held(db.admin)).toHaveLength(6);
  });
});
