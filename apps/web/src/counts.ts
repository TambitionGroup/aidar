// What a number of the service looks like on the screen. Unknown is never drawn as zero (NUM-02).
export type Count = { value: number | null; verified: boolean; at_least?: true; gap_refs: string[] };
export type Gap = {
  ref: string;
  source_alias: string;
  state: string;
  unverified_since: string | null;
  affects: string[];
};
export type Coverage = {
  complete: boolean;
  gaps: Gap[];
  sources_total?: number | undefined;
};

export const UNION = ["overdue", "due_today", "waiting_on_others", "approval_needed", "processing_failures"];

export function countView({ value, verified }: Count): { figure: string; state: "verified" | "partial" | "unknown" } {
  if (value === null) return { figure: "–", state: "unknown" };
  return { figure: String(value), state: verified ? "verified" : "partial" };
}

/** Nothing is connected and nothing was entered: a zero would claim a check that nobody made. */
export const firstUse = (coverage: Coverage, counts: Record<string, Count>): boolean =>
  coverage.sources_total === 0 && Object.values(counts).every(({ value }) => !value);

/** A record counts once in the union and once in each of its buckets. */
export function memberships(rows: { rank: number; buckets: string[] }[]) {
  const sizes = rows.map((row) => row.buckets.filter((bucket) => UNION.includes(bucket)).length);
  return {
    distinct: rows.length,
    total: sizes.reduce((sum, size) => sum + size, 0),
    repeated: rows.filter((_row, at) => (sizes[at] ?? 0) > 1).map((row) => row.rank),
  };
}

export const sameContent = <Copy extends { data: unknown }>(a: Copy, b: Copy): boolean =>
  JSON.stringify(a.data) === JSON.stringify(b.data);

type Listed = { last_visit_at: string | null; since_last_visit: { total: number; rows: unknown[] } };
/** What the person had before them when this visit was told to the service. `at` is null until it has answered. */
export type Visit = { at: string | null; changes: Listed };
/**
 * From then on the service lists only what is newer. Until the visit ends, the earlier list stays below the newer one.
 * A later time than the one of this visit comes from another open page: then the list of the service stands alone.
 */
export function throughVisit<Copy extends { data: { changes?: Listed | undefined } }>(
  home: Copy,
  visit: Visit | null,
): Copy {
  const { changes } = home.data;
  if (!visit || !changes || changes.last_visit_at === visit.changes.last_visit_at) return home;
  if (visit.at !== null && Date.parse(changes.last_visit_at ?? "") !== Date.parse(visit.at)) return home;
  const [newer, held] = [changes.since_last_visit, visit.changes.since_last_visit];
  const both = { total: newer.total + held.total, rows: [...newer.rows, ...held.rows] };
  return { ...home, data: { ...home.data, changes: { ...visit.changes, since_last_visit: both } } };
}

type Dated = {
  due: string | null;
  state: string;
  facts: { label_key: string; unit: string | null; value: string | null; state: string }[];
};
const CLOSED = ["done", "cancelled", "declined", "rejected", "dropped", "withdrawn", "closed"];
/** The same rule as in the list: a recorded time decides, and without one the day does. */
export function lateness({ due, state, facts }: Dated, today: string, now: string): "overdue" | "due" | null {
  if (!due || due > today || CLOSED.includes(state)) return null;
  const time = facts.find(
    (fact) => fact.label_key === "fact.due" && fact.unit === "instant" && fact.state === "current",
  );
  const passed = time?.value ? Date.parse(time.value) < Date.parse(now) : due < today;
  return passed ? "overdue" : "due";
}
