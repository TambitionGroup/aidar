// A simulated calendar of a provider, and the part of the slot operator that lists it whole (pack R2; Data Design 08,
// Reading a calendar). Nothing here is evidence about a real calendar or a real AI client.
import { type Listed, readWhole } from "./lists.ts";
import type { Run } from "./operator.ts";

// biome-ignore lint/suspicious/noExplicitAny: the answers are checked by the client of the protocol, not here.
type Any = any;
/** An entry as report_calendar takes it. Each occurrence of a series is an entry of its own. */
export type SimulatedEntry = { entry_ref: string; series_ref: string | null; time: Any; [field: string]: unknown };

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

  list({ first_day, last_day }: { first_day: string; last_day: string }, zone: string): Listed<SimulatedEntry> {
    if (!this.#request()) return { state: "signed_out" };
    if (this.#fault?.kind === "down") return { state: "down" };
    const items = [...this.#entries.values()].filter(({ entry_ref, time }) => {
      const first = time.first_day ?? localDay(Date.parse(time.start), zone);
      // An entry that ends at midnight does not stand on the day that begins then.
      const last = time.last_day ?? localDay(Math.max(Date.parse(time.start), Date.parse(time.end) - 1), zone);
      return first <= last_day && last >= first_day && !this.#hidden.has(entry_ref);
    });
    if (this.#fault) return { state: "slow", items: items.slice(0, this.#fault.after) };
    return { state: "complete", items };
  }
  /** One entry by its own reference, as the operator reports what it found. */
  find(ref: string): SimulatedEntry | "gone" | "cannot_read" | "signed_out" {
    if (!this.#request()) return "signed_out";
    return this.#closed.has(ref) ? "cannot_read" : (this.#entries.get(ref) ?? "gone");
  }
}

/** Lists one calendar whole, and looks up what Aidar holds and the list did not have. */
export async function readCalendar(run: Run, boundary: Any, local_time: string, Stop: new (why: string) => Error) {
  const { binding, calendar_window: window } = boundary;
  const provider = run.setting.mailbox.calendar(binding);
  await readWhole(run, boundary, local_time, Stop, {
    ...{ folder_class: "calendar", tool: "report_calendar", items: "entries", count: "event_entry", provider },
    ...{ list: () => provider.list(window, run.context.zone), part: { window }, last: { until_day: null } },
    names: ["entry_ref", "series_ref", "occurrence_on"],
    find: ({ entry_ref }) => provider.find(entry_ref),
  });
}
