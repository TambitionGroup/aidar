// The operator of a calendar as the tests of XO-03 need it: what it lists, in which slot, and what Aidar holds then.
import { createHash, randomUUID } from "node:crypto";
import type pg from "pg";
import { type Actor, idOf } from "./seed.ts";
import { callApi, type Suite } from "./suite.ts";

// biome-ignore lint/suspicious/noExplicitAny: the shape of an answer is compared with the contract in the L3 suite.
export type Any = any;
export type Entry = Record<string, unknown>;
export const CALENDAR = "SRC-A-CAL";
export const LIST = { list_ref: "AQMkADAwCal==", list_name: "Calendar" };

/** An entry of one hour on a day at a wall-clock time of Toronto in summer. */
export const entry = (ref: string, day: string, time = "10:00", change: Entry = {}): Entry => {
  const start = `${day}T${time}:00-04:00`;
  return {
    ...{ entry_ref: ref, series_ref: null, original_start: null, title: `Entry ${ref}`, place: null },
    time: { start, end: new Date(Date.parse(start) + 3_600_000).toISOString(), zone: "America/Toronto" },
    ...{ status: "confirmed", availability: "busy", response: "own", organized_by_other: false, other_people: false },
    ...{ about_health: "no", link: null, ...change },
  };
};
export const allDay = (ref: string, first_day: string, last_day: string, change: Entry = {}): Entry =>
  entry(ref, first_day, "10:00", { time: { first_day, last_day }, ...change });
/** One occurrence of a weekly series. pattern is the day on which it stood in the series. */
export const occurrence = (series: string, pattern: string, day = pattern, time = "10:00", change: Entry = {}): Entry =>
  entry(`${series}.${pattern}`, day, time, {
    ...{ series_ref: series, original_start: { at: `${pattern}T${time}:00-04:00`, zone: "America/Toronto" } },
    ...{ title: `Series ${series}`, ...change },
  });

const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * 86_400_000).toISOString().slice(0, 10);
export type ListChange = {
  kind?: "near" | "full";
  hour?: string;
  parts?: Entry[][];
  total?: number;
  outcome?: string;
  until_day?: string | null;
  read?: string;
  binding?: string;
  name?: object;
  now?: string;
};

export function calendarRun(db: Suite, person: () => Actor, verifier: () => Buffer) {
  const write = (tool: string, input: object, now: string, by = verifier()) => {
    const fingerprint = createHash("sha256").update(JSON.stringify(input)).digest("hex");
    const args = { request_key: (input as { request_key: string }).request_key, fingerprint, input };
    return callApi<Any>(db.app, ["client", by, `mcp:${tool}`], `api.${tool}`, args, { now, mode: "write" });
  };
  const binding = (source = CALENDAR) => idOf(person().tenant, source);
  const at = (day: string, hour: string, minute = "05") => `${day}T${hour}:${minute}:00-04:00`;
  /** One part of a list. The report is the whole of it, so a test can change any field. */
  const part = (
    day: string,
    hour: string,
    report: object,
    change: object = {},
    by = verifier(),
    now = at(day, hour, "09"),
  ) =>
    write(
      "report_calendar",
      {
        ...{ request_key: randomUUID(), binding: binding(), ...LIST },
        ...{ slot: { local_date: day, local_time: `${hour}:00` }, report, ...change },
      },
      now,
      by,
    );
  /** A whole list, and the answer to its last part. */
  async function list(day: string, entries: Entry[], change: ListChange = {}, by = verifier()): Promise<Any> {
    const { kind = "full", hour = "09", parts = [entries], outcome = "completed", until_day = null } = change;
    const window = { kind, first_day: day, last_day: addDays(day, kind === "full" ? 30 : 8) };
    const read_started_at = change.read ?? at(day, hour);
    const total = change.total ?? parts.flat().length;
    let answer: Any;
    for (const [n, some] of parts.entries()) {
      const last = n === parts.length - 1 ? { total, outcome, until_day } : null;
      const report = { mode: "list", window, read_started_at, part: n + 1, entries: some, last };
      answer = await part(day, hour, report, change.name, by, change.now);
    }
    return answer;
  }
  /** What the look-up of the missing entries found, in the order of the answer. */
  const check = (day: string, hour: string, answers: object[], by = verifier()) =>
    part(day, hour, { mode: "check", read_started_at: at(day, hour), answers }, {}, by);
  const ask = (missing: Any, found: unknown) => {
    const { entry_ref, series_ref, occurrence_on } = missing;
    return { entry_ref, series_ref, occurrence_on, found };
  };
  const context = async (now: string, by = verifier()): Promise<Any> =>
    (await callApi<Any>(db.app, ["client", by, "mcp:get_context"], "api.get_context", {}, { now })).data;
  const boundary = async (now: string, by = verifier()) =>
    (await context(now, by)).boundaries.find((x: Any) => x.binding === binding());
  return { write, part, list, check, ask, context, boundary, binding, at };
}

/** Two calls that arrive together: both have begun and wait for the coverage of the source before one of them goes on. */
export async function together(
  db: Suite,
  binding: string,
  calls: [(suite: Suite) => Promise<Any>, (suite: Suite) => Promise<Any>],
) {
  // The use of a grant is noted once in five minutes. Without this line the note of the first call holds the second one back.
  await db.admin.query("update access.client_grant set last_used_at = '2030-01-01Z'");
  const gate = await db.connect("postgres");
  await gate.query("begin");
  await gate.query("select 1 from source.coverage where connection_id = $1 for update", [binding]);
  const answers = Promise.all([calls[0](db), calls[1]({ ...db, app: await db.connect("aidar_app") })]);
  const waiting = `select count(*)::int as n from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`;
  while ((await db.admin.query(waiting)).rows[0].n < 2) await new Promise((resolve) => setTimeout(resolve, 10));
  await gate.query("commit");
  return answers;
}

/** The report of a calendar without an entry, for a test that only needs the slot to be read. */
export const emptyList = (binding: string, day: string, hour: string, change: Record<string, unknown> = {}) => {
  const last = { total: 0, outcome: "completed", until_day: null, ...change };
  const window = { kind: "full", first_day: day, last_day: addDays(day, 30) };
  return {
    ...{ request_key: randomUUID(), binding, ...LIST, slot: { local_date: day, local_time: `${hour}:00` } },
    report: { mode: "list", window, read_started_at: zoned(day, `${hour}:03`), part: 1, entries: [], last },
  };
};
/** An instant of a wall-clock time in Toronto. */
const zoned = (day: string, time: string) => `${day}T${time}:00${day < "2027-03-14" ? "-05:00" : "-04:00"}`;

/** What Aidar holds of the calendar: each entry with the newest version of its event. */
export const held = async (admin: pg.Client): Promise<Any[]> =>
  (
    await admin.query(
      `select t.entry_ref, t.series_ref, t.occurrence_on::text, t.provider_object_ref, t.last_reading, t.last_read_at, t.event_id,
         e.state, e.row_version, e.health_subject_id, e.health_also, v.title, v.starts_at, v.ends_at, v.source_zone, v.fields, v.change_key
       from life.external_target t join life.event e using (tenant_id, event_id)
       join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version
       where t.state = 'active' and t.purpose = 'calendar' order by coalesce(v.starts_at, (v.fields ->> 'first')::date), t.entry_ref`,
    )
  ).rows;
/** A calendar that was never read, and no entry of it. */
export async function emptyCalendar(admin: pg.Client) {
  for (const table of [
    "ops.exception",
    "life.external_target",
    "life.reminder",
    "life.record_version",
    "life.obligation",
    "report.daily_log",
  ])
    await admin.query(`delete from ${table}`);
  await admin.query("delete from ops.run where origin = 'operator'");
  await admin.query("delete from life.event_evidence");
  await admin.query("delete from life.event_version");
  await admin.query("delete from life.event");
  await admin.query("delete from source.evidence where kind = 'operator_readback'");
  await admin.query("update source.connection set list_ref = null, list_name = null where kind = 'calendar'");
  await admin.query(
    `update source.coverage set verified_through = null, near_until = null, full_verified_through = null, full_until = null, listing = null,
       last_outcome = null, last_outcome_at = null, slot_outcome = null, slot_outcome_at = null, slots_from = '2027-04-01T00:00:00-04:00'
     where folder_class = 'calendar'`,
  );
}
