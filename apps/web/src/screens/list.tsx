// SCR-ATTENTION, also with the bucket of today's agenda: the exact set behind one count, for the same snapshot.
import { useEffect } from "react";
import { type Count, countView, firstUse, memberships, UNION } from "../counts.ts";
import { DayStrip } from "../day-strip.tsx";
import { formatTime, zoneName } from "../format.ts";
import { Icon } from "../icons.tsx";
import { Notices } from "../notices.tsx";
import { Link, Note, Panel, Screen, SubHeader, Table, useApp, Waiting } from "../parts.tsx";
import { attentionPath, BUCKETS, type Bucket } from "../route.ts";
import { FullRow, UnfiledLines, UrgentLines } from "../row.tsx";
import type { Copy } from "../store.ts";
import type { TextKey } from "../text.ts";
import type { Item } from "../types.ts";
import { EmptiedLines } from "./emptied.tsx";

const COUNTED = BUCKETS.filter((bucket) => bucket !== "open_undated");
type Counted = (typeof COUNTED)[number];

function DayOf({ rows, now }: { rows: Item[]; now: string }) {
  const { text, place } = useApp();
  const { t } = text;
  const clock = (instant: string) => formatTime(instant, place.zone, place.locale);
  const timed = rows.flatMap(({ record_id: id, starts_at, ends_at, title }) =>
    starts_at ? [{ id, starts_at, ends_at, title }] : [],
  );
  if (timed.length === 0) return null;
  return (
    <Panel title={t("today")} aside={t("now", { time: clock(now) })}>
      <DayStrip rows={timed} now={now} />
      <Table
        label={t("agenda")}
        columns={[
          { head: t("time"), width: 36 },
          { head: t("event"), width: 64 },
        ]}
        rows={timed.map(({ id, starts_at, ends_at, title }) => ({
          id,
          cells: [ends_at ? `${clock(starts_at)}–${clock(ends_at)}` : clock(starts_at), text.title(title)],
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
  const first = list?.last.data;
  const shown = list
    ? list.rows.length +
      (first?.urgent_notices?.length ?? 0) +
      (first?.unfiled_urgent?.length ?? 0) +
      (first?.calendar_emptied?.length ?? 0)
    : 0;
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
          {agenda && <DayOf rows={list.rows} now={home.as_of} />}
          {bucket === "needs_attention" && <Why copy={copy} rows={list.rows} />}
          <UrgentLines lines={list.last.data.urgent_notices} from={bucket} />
          <UnfiledLines lines={list.last.data.unfiled_urgent} />
          <EmptiedLines rows={list.last.data.calendar_emptied} />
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
