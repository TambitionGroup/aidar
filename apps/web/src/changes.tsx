// Below the first view of Today: what changed since the last visit, and the log of the day (UX 03.4; HOME-03, LOG-01).
import { formatNear } from "./format.ts";
import { Icon } from "./icons.tsx";
import { Link, Panel, Table, type Tone, useApp } from "./parts.tsx";
import { itemPath, logPath } from "./route.ts";
import type { Changes, LogSummary } from "./types.ts";

/** So many stand on Today (A-97). The Daily Log holds them all. */
const ON_TODAY = 5;
export function WhatChanged({ changes }: { changes: Changes | undefined }) {
  const { text, place } = useApp();
  const { t } = text;
  // Before the first visit that was kept there is nothing to compare with.
  if (!changes?.last_visit_at) return null;
  const since = formatNear(changes.last_visit_at, place);
  const { total, rows } = changes.since_last_visit;
  const shown = rows.slice(0, ON_TODAY);
  return (
    <Panel title={t("changed")} aside={total > 0 && t("changed_from", { time: since })}>
      {total === 0 ? (
        <p>{t("changed_none", { time: since })}</p>
      ) : (
        <>
          <Table
            label={t("changed")}
            columns={[
              { head: t("changed_when"), width: 20 },
              { head: t("changed_what"), width: 50 },
              { head: t("changed_next"), width: 30 },
            ]}
            rows={shown.map(({ id, observed_at, title, change, record_id, source_alias, next_action }) => ({
              id,
              cells: [
                formatNear(observed_at, place),
                <>
                  <Link className="more" to={itemPath(record_id)}>
                    {text.title(title)}
                  </Link>{" "}
                  <small>
                    {text.phrase(change)} {source_alias && <span className="block">{source_alias}</span>}
                  </small>
                </>,
                next_action ? text.word(next_action.label_key) : t("none"),
              ],
            }))}
          />
          <div className="actions">
            <Link className="button small" to={logPath()}>
              {t("changed_all", { shown: shown.length, total })}
            </Link>
          </div>
        </>
      )}
    </Panel>
  );
}

export const OUTCOMES = ["completed", "waiting", "failed", "deferred", "pending", "approval"] as const;
type Outcome = (typeof OUTCOMES)[number];
export const OUTCOME_TONE: Record<Outcome, Tone> = {
  ...{ completed: "ok", waiting: "waiting", failed: "failed" },
  ...{ deferred: "plain", pending: "pending", approval: "approval" },
};
/** The items by outcome, as parts of one bar. Every part also stands below it in words with its number (VIS-05). */
export function OutcomeBar({ totals }: { totals: Record<Outcome, number> }) {
  const { text } = useApp();
  const parts = OUTCOMES.filter((outcome) => totals[outcome] > 0).map((outcome) => ({
    ...{ outcome, tone: OUTCOME_TONE[outcome], total: totals[outcome], name: text.word(`outcome.${outcome}`) },
  }));
  if (parts.length === 0) return <p className="muted">{text.t("log_no_item")}</p>;
  const said = parts.map(({ name, total }) => `${name} ${total}`).join(", ");
  return (
    <>
      <div className="stack" role="img" aria-label={text.t("log_bar", { said })}>
        {parts.map(({ outcome, tone, total }) => (
          <span key={outcome} className={`tone-${tone}`} style={{ flexGrow: total }} />
        ))}
      </div>
      <ul className="legend">
        {parts.map(({ outcome, tone, total, name }) => (
          <li key={outcome}>
            <span className={`swatch stack-swatch tone-${tone}`} /> {name} <b>{total}</b>
          </li>
        ))}
      </ul>
    </>
  );
}

export const entriesOf = (count: number) => (count === 1 ? "log_entries_one" : "log_entries");
export function LogToday({ summary }: { summary: LogSummary | undefined }) {
  const { t } = useApp().text;
  if (!summary) return null;
  const { entries, outcomes } = summary;
  return (
    <Panel title={t("s_log")} aside={t("log_today", { entries: t(entriesOf(entries), { count: entries }) })}>
      <OutcomeBar totals={outcomes} />
      <div className="actions">
        <Link className="button small" to={logPath()}>
          {t("log_open")}
          <Icon name="chevron" size={14} />
        </Link>
      </div>
    </Panel>
  );
}
