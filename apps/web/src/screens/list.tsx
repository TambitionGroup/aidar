// SCR-ATTENTION, also with the bucket of today's agenda: the exact set behind one count, for the same snapshot.
import { useEffect } from "react";
import { type Count, countView, firstUse, memberships, UNION } from "../counts.ts";
import { dayOf, formatTime, hourOf, zoneName } from "../format.ts";
import { Icon } from "../icons.tsx";
import { Notices } from "../notices.tsx";
import { Link, Note, Panel, Screen, SubHeader, Table, useApp, Waiting } from "../parts.tsx";
import { attentionPath, BUCKETS, type Bucket } from "../route.ts";
import { FullRow, UnfiledLines } from "../row.tsx";
import type { Copy } from "../store.ts";
import type { TextKey } from "../text.ts";
import type { Item } from "../types.ts";

const COUNTED = BUCKETS.filter((bucket) => bucket !== "open_undated");
type Counted = (typeof COUNTED)[number];

function DayStrip({ rows, now }: { rows: Item[]; now: string }) {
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
  const events = rows.flatMap(({ record_id, starts_at, ends_at, title }) => {
    if (!starts_at) return [];
    const from = hour(starts_at, 24);
    const to = Math.max(ends_at ? hour(ends_at, 24) : from + 0.5, from + 0.25);
    const free = ends.findIndex((end) => end <= from);
    const lane = free < 0 ? ends.length : free;
    ends[lane] = to;
    return [{ id: record_id, from, to, lane, open: !ends_at, starts_at, ends_at, title: text.title(title) }];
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
    <Panel title={t("today")} aside={t("now", { time: clock(now) })}>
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
      <Table
        label={t("agenda")}
        columns={[
          { head: t("time"), width: 36 },
          { head: t("event"), width: 64 },
        ]}
        rows={events.map(({ id, starts_at, ends_at, title }) => ({
          id,
          cells: [ends_at ? `${clock(starts_at)}–${clock(ends_at)}` : clock(starts_at), title],
        }))}
      />
    </Panel>
  );
}

function BucketTable({ copy: { home }, rows }: { copy: Copy; rows: Item[] }) {
  const { text, place } = useApp();
  const { t, word } = text;
  const members = (bucket: Counted) => {
    const { value, verified } = home.data.counts[bucket];
    if (value === null) return t("unknown");
    if (value === 0) return t(verified ? "none" : "none_known");
    const ranks = rows.filter((row) => row.buckets.includes(bucket)).map((row) => row.rank);
    // The rows of the union do not hold every member of a count that stands beside it.
    return ranks.length === value ? t("number", { numbers: ranks.join(", ") }) : t("not_listed");
  };
  const line = (bucket: Counted) => countView(home.data.counts[bucket] as Count).figure;
  return (
    <Panel title={t("buckets", { time: formatTime(home.as_of, place.zone, place.locale) })}>
      <Table
        label={t("filters")}
        columns={[
          { head: t("bucket"), width: 44 },
          { head: t("value"), width: 20, right: true },
          { head: t("items"), width: 36 },
        ]}
        rows={COUNTED.filter((bucket) => bucket !== "needs_attention").map((bucket) => ({
          id: bucket,
          cells: [word(`bucket.${bucket}`), line(bucket), members(bucket)],
        }))}
        foot={[t("distinct"), line("needs_attention"), ""]}
      />
    </Panel>
  );
}

function Why({ copy: { home }, rows }: { copy: Copy; rows: Item[] }) {
  const { t } = useApp().text;
  const { counts } = home.data;
  const { distinct, total, repeated } = memberships(rows);
  // The sentence is said only when the loaded rows are the whole set.
  if (distinct !== counts.needs_attention.value || total === distinct) return null;
  return (
    <p className="line tone-unknown">
      <span>
        <b>{t("why_distinct", { distinct, total })}</b>{" "}
        {t("why_distinct_body", { items: t("number", { numbers: repeated.join(", ") }), total })}
      </span>
    </p>
  );
}

export function List({ copy, bucket }: { copy: Copy; bucket: Bucket }) {
  const { store, state, text, place } = useApp();
  const { t, word } = text;
  const { home } = copy;
  const { value: list, failure, loading } = state.lists[bucket] ?? {};
  useEffect(() => {
    // `copy` is named, because a new copy of Today comes with a new list.
    if (copy) store.openList(bucket);
  }, [store, bucket, copy]);
  const time = formatTime(home.as_of, place.zone, place.locale);
  const sub = t("list_sub", {
    ...{ scope: word(home.data.header.scope_key), time, zone: zoneName(home.as_of, place.zone) },
  });
  const count = list?.last.data.total ?? 0;
  const shown = list ? list.rows.length + (list.last.data.unfiled_urgent?.length ?? 0) : 0;
  // A count of Aidar's own records can be certain while a source is not. The sentence speaks of every source.
  const { sources_total: total = 0, sources_verified: verified = 0 } = home.coverage;
  const empty = () =>
    total === 0
      ? t("empty_unknown")
      : home.coverage.complete
        ? t("empty_verified", { time, total })
        : t("empty_records", { count: total - verified, total });
  const agenda = bucket === "agenda_today";
  return (
    <Screen
      tab={agenda ? "/agenda" : "/"}
      header={<SubHeader title={agenda ? t("agenda") : word(`bucket.${bucket}`)} sub={sub} />}
    >
      <nav className="filters" aria-label={t("filters")}>
        {COUNTED.map((name) => (
          <Link
            key={name}
            className="filter"
            to={attentionPath(name)}
            replace
            aria-current={name === bucket ? "page" : undefined}
          >
            {t(`c_${name}` as TextKey)}{" "}
            <b>{firstUse(home.coverage, home.data.counts) ? "–" : countView(home.data.counts[name] as Count).figure}</b>
          </Link>
        ))}
      </nav>
      {state.recounted && (
        <p className="line tone-waiting" role="status">
          <Icon name="refresh" size={16} />
          <span>{t("list_changed", { time: formatTime(state.recounted, place.zone, place.locale) })}</span>
        </p>
      )}
      <Notices copy={copy} unfiled={false} />
      {!list ? (
        <Waiting failure={loading ? null : failure} retry={() => store.openList(bucket)} />
      ) : (
        <>
          <p className="shown" data-shown={shown}>
            {t(shown === count ? "shown" : "shown_part", { shown, count, time })}
          </p>
          {agenda && <DayStrip rows={list.rows} now={home.as_of} />}
          {bucket === "needs_attention" && <Why copy={copy} rows={list.rows} />}
          <UnfiledLines lines={list.last.data.unfiled_urgent} />
          {list.rows.length > 0 ? (
            <section className="panel list" aria-label={word(`bucket.${bucket}`)}>
              <ul>
                {list.rows.map((item) => (
                  <FullRow key={item.record_id} item={item} from={bucket} />
                ))}
              </ul>
            </section>
          ) : (
            count === 0 && (
              <section className="panel">
                <p>{empty()}</p>
              </section>
            )
          )}
          {list.last.next_cursor && (
            <button type="button" className="button" disabled={loading} onClick={() => store.openList(bucket, true)}>
              {t("show_more", { count: count - shown })}
            </button>
          )}
          {failure && (
            <p className="line tone-failed" role="alert">
              {t("failed_title")}
            </p>
          )}
          {!list.last.data.counted_in_attention && !UNION.includes(bucket) && <Note>{t("not_in_union")}</Note>}
          {bucket === "needs_attention" && !list.last.next_cursor && <BucketTable copy={copy} rows={list.rows} />}
        </>
      )}
    </Screen>
  );
}
