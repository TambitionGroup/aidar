// The two clocks of one fact as rows of a chart: one row for each period of knowledge, one segment for each value.
import { addDays, dayOf } from "./format.ts";
import type { HistoryAnswer } from "./types.ts";

export type KeptVersion = NonNullable<HistoryAnswer["data"]["versions"]>[number];
/** Days, with `to` as the first day after the segment. Null is not limited. */
type Segment = { id: string; text: string; from: string | null; to: string | null };
type KnowledgeRow = { from: string; to: string | null; segments: Segment[] };
export type Chart = {
  rows: KnowledgeRow[];
  values: string[];
  first: string;
  last: string;
  /** The place of a day on the axis, from 0 to 1. */
  share: (day: string) => number;
};

/** Null when there is nothing to draw: no version, or values that hold side by side, which the table shows. */
export function twoClocks(versions: KeptVersion[], today: string, zone: string): Chart | null {
  if (versions.length === 0) return null;
  const time = Date.parse;
  const changes = versions.flatMap(({ known }) => [known.recorded_at, known.superseded_at ?? known.recorded_at]);
  const periods = [...new Map(changes.map((at) => [time(at), at])).values()].sort((a, b) => time(a) - time(b));
  const day = (value: string | null) => value && dayOf(value, zone);
  const rows = periods.map((from, at): KnowledgeRow => {
    const known = versions.filter(
      (one) =>
        one.holds &&
        time(one.known.recorded_at) <= time(from) &&
        (one.known.superseded_at === null || time(one.known.superseded_at) > time(from)),
    );
    const segments = known
      .map(({ version_id, value, effective }) => ({
        ...{ id: version_id, text: value.text, from: day(effective.from), to: day(effective.to) },
      }))
      .sort((a, b) => (a.from ?? "").localeCompare(b.from ?? ""));
    return { from, to: periods[at + 1] ?? null, segments };
  });
  const side = rows.some(({ segments }) =>
    segments.some(({ to }, at) => at + 1 < segments.length && (to === null || to > (segments[at + 1]?.from ?? ""))),
  );
  if (side) return null;
  const segments = rows.flatMap((row) => row.segments);
  const days = [today, ...segments.flatMap(({ from, to }) => [from, to])].filter((one) => one !== null).sort();
  const first = days[0] ?? today;
  const last = addDays(days.at(-1) ?? today, 1);
  const length = time(last) - time(first);
  return {
    ...{ rows, first, last, values: [...new Set(segments.map(({ text }) => text))] },
    share: (one) => Math.min(1, Math.max(0, (time(one) - time(first)) / length)),
  };
}
