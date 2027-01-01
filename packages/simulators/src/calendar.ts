// A simulated calendar of a provider, and the part of the slot operator that lists it whole (pack R2; Data Design 08,
// Reading a calendar). Nothing here is evidence about a real calendar or a real AI client.
import type { Run } from "./operator.ts";

// biome-ignore lint/suspicious/noExplicitAny: the answers are checked by the client of the protocol, not here.
type Any = any;
/** An entry as report_calendar takes it. Each occurrence of a series is an entry of its own. */
export type SimulatedEntry = { entry_ref: string; series_ref: string | null; time: Any; [field: string]: unknown };
type Listed = { state: "signed_out" | "down" } | { state: "complete" | "slow"; entries: SimulatedEntry[] };

const MOST = 100;
const localDay = (instant: number, timeZone: string) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone, dateStyle: "short" }).format(new Date(instant));

export class SimulatedCalendar {
  readonly list_ref: string;
  list_name = "Calendar";
  #entries = new Map<string, SimulatedEntry>();
  #closed = new Set<string>();
  #hidden = new Set<string>();
  #fault: { kind: "down" | "slow"; after: number } | null = null;
  readonly #request: () => boolean;
  constructor(binding: string, request: () => boolean) {
    this.list_ref = `list/${binding}==`;
    this.#request = request;
  }

  /** Adds an entry, or changes the one with this reference. */
  put(...entries: SimulatedEntry[]): void {
    for (const entry of entries) this.#entries.set(entry.entry_ref, entry);
  }
  remove(...refs: string[]): void {
    for (const ref of refs) this.#entries.delete(ref);
  }
  unreadable(ref: string, yes: boolean): void {
    this.#closed[yes ? "add" : "delete"](ref);
  }
  /** The next lists leave this entry out, although it stands in the calendar. */
  overlook(ref: string, yes: boolean): void {
    this.#hidden[yes ? "add" : "delete"](ref);
  }
  fail(kind: "down" | "slow" | null, after = 0): void {
    this.#fault = kind && { kind, after };
  }

  list({ first_day, last_day }: { first_day: string; last_day: string }, zone: string): Listed {
    if (!this.#request()) return { state: "signed_out" };
    if (this.#fault?.kind === "down") return { state: "down" };
    const entries = [...this.#entries.values()].filter(({ entry_ref, time }) => {
      const first = time.first_day ?? localDay(Date.parse(time.start), zone);
      // An entry that ends at midnight does not stand on the day that begins then.
      const last = time.last_day ?? localDay(Math.max(Date.parse(time.start), Date.parse(time.end) - 1), zone);
      return first <= last_day && last >= first_day && !this.#hidden.has(entry_ref);
    });
    if (this.#fault) return { state: "slow", entries: entries.slice(0, this.#fault.after) };
    return { state: "complete", entries };
  }
  /** One entry by its own reference, as the operator reports what it found. */
  find(ref: string): SimulatedEntry | "gone" | "cannot_read" | "signed_out" {
    if (!this.#request()) return "signed_out";
    return this.#closed.has(ref) ? "cannot_read" : (this.#entries.get(ref) ?? "gone");
  }
}

/** Lists one calendar whole, and looks up what Aidar holds and the list did not have. */
export async function readCalendar(run: Run, boundary: Any, local_time: string, Stop: new (why: string) => Error) {
  const { binding, source_alias, calendar_window: window } = boundary;
  const common = { binding, policy: run.context.policy_digest, date: run.date, hour: run.hour };
  const failed = run.key("slot_coverage", { ...common, folder_class: "calendar" });
  // A list that an earlier start of this slot began is not continued. The next slot reads the whole calendar again.
  if ((await run.known(run.key("calendar", { ...common, mode: "list", part: 1 }))) || (await run.known(failed))) return;

  const calendar = run.setting.mailbox.calendar(binding);
  const slot = { local_date: run.date, local_time };
  const read_started_at = run.setting.now();
  const listed = calendar.list(window, run.context.zone);
  if (listed.state === "signed_out") throw new Stop("signed_out");
  const counts = { filed_record: 0, open_item: 0, event_entry: 0, no_action: 0 };
  const folder = {
    source_alias,
    folder_class: "calendar",
    outcome: "failed" as "completed" | "partial" | "failed",
    counts,
  };
  run.report.folders.push(folder);
  if (!("entries" in listed)) {
    const report = { mode: "range", start_position: null, end_position: null, read_started_at };
    const { code } = await run.write("report_coverage", {
      ...{ request_key: failed, source_alias, folder_class: "calendar", trigger: { slot }, read_at: read_started_at },
      ...{ interval: null, report, counts, outcome: "failed" },
    } as { request_key: string });
    if (!["COMMITTED", "REPLAY"].includes(code)) run.problem(code);
    return;
  }

  const { entries } = listed;
  const outcome = listed.state === "complete" ? "completed" : "partial";
  const named = { binding, list_ref: calendar.list_ref, list_name: calendar.list_name, slot };
  const parts = Math.max(1, Math.ceil(entries.length / MOST));
  const send = async (mode: "list" | "check", part: number, report: object) => {
    const request_key = run.key("calendar", { ...common, mode, part });
    const answer = await run.repeat("report_calendar", { request_key, ...named, report: { mode, ...report } });
    if (["COMMITTED", "REPLAY"].includes(answer.code)) return answer.data;
    run.problem(answer.code);
    return null;
  };
  let answer: Any = null;
  for (let part = 1; part <= parts; part++) {
    const last = part === parts ? { total: entries.length, outcome, until_day: null } : null;
    const some = entries.slice((part - 1) * MOST, part * MOST);
    answer = await send("list", part, { window, read_started_at, part, entries: some, last });
    if (!answer) return;
    counts.event_entry += some.length - answer.held.length;
  }
  folder.outcome = outcome;
  const missing = answer.missing?.entries ?? [];
  if (missing.length === 0) return;
  const answers = missing.map(({ entry_ref, series_ref, occurrence_on }: Any) => {
    const found = calendar.find(entry_ref);
    if (found === "signed_out") throw new Stop("signed_out");
    return { entry_ref, series_ref, occurrence_on, found };
  });
  await send("check", 1, { read_started_at, answers });
}
