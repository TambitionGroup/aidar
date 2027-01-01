// The hours of one day with its events, each in a lane of its own when two overlap.
import { dayOf, formatTime, hourOf } from "./format.ts";
import { useApp } from "./parts.tsx";

type Shown = { id: string; starts_at: string | null; ends_at: string | null };
/** Nothing when no event has a time. */
export function DayStrip({ rows, now }: { rows: Shown[]; now: string }) {
  const { text, place } = useApp();
  const { t } = text;
  const clock = (instant: string) => formatTime(instant, place.zone, place.locale);
  const hour = (instant: string, midnight: number) =>
    dayOf(instant, place.zone) < place.today
      ? 0
      : dayOf(instant, place.zone) > place.today
        ? midnight
        : hourOf(instant, place.zone);
  const ends: number[] = []; // the end of the last event in each lane
  const events = rows.flatMap(({ id, starts_at, ends_at }) => {
    if (!starts_at) return [];
    const from = hour(starts_at, 24);
    const to = Math.max(ends_at ? hour(ends_at, 24) : from + 0.5, from + 0.25);
    const free = ends.findIndex((end) => end <= from);
    const lane = free < 0 ? ends.length : free;
    ends[lane] = to;
    return [{ id, from, to, lane, open: !ends_at }];
  });
  if (events.length === 0) return null;
  const at = hourOf(now, place.zone);
  const first = Math.floor(Math.min(8, at, ...events.map(({ from }) => from)) / 2) * 2;
  const last = Math.ceil(Math.max(18, at, ...events.map(({ to }) => Math.min(to, 24))) / 2) * 2;
  const x = (hours: number) => `${((Math.min(hours, last) - first) / (last - first)) * 100}%`;
  const label = (hours: number) => `${String(hours).padStart(2, "0")}:00`;
  const span = Math.max(2, Math.ceil((last - first) / 4 / 2) * 2);
  const ticks = Array.from({ length: Math.floor((last - first) / span) + 1 }, (_none, n) => first + n * span);
  return (
    <>
      <div
        className="strip"
        role="img"
        aria-label={t("day_strip", { count: events.length, from: label(first), to: label(last), now: clock(now) })}
      >
        <div className="strip-lanes" style={{ height: `calc(${Math.max(1, ends.length)} * 22 * var(--u))` }}>
          {ticks.map((tick) => (
            <i key={tick} className="strip-tick" style={{ left: x(tick) }} />
          ))}
          {events.map(({ id, from, to, lane, open }) => (
            <i
              key={id}
              className={open ? "strip-event open-end" : "strip-event"}
              style={{ left: x(from), right: `calc(100% - ${x(to)})`, top: `calc(${lane} * 22 * var(--u))` }}
            />
          ))}
          <i className="strip-now" style={{ left: x(at) }} />
        </div>
        <div className="strip-hours">
          {ticks.map((tick) => (
            <span key={tick} style={{ left: x(tick) }}>
              {label(tick)}
            </span>
          ))}
        </div>
      </div>
      <ul className="legend">
        <li>
          <i className="swatch" /> {t("legend_event")}
        </li>
        {events.some(({ open }) => open) && (
          <li>
            <i className="swatch open-end" /> {t("legend_open_end")}
          </li>
        )}
      </ul>
    </>
  );
}
