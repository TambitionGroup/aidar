// Below the first view of Today: what changed since the last visit, and the log of the day (UX 03.4; HOME-03, LOG-01).
import { formatNear } from "./format.ts";
import { Icon } from "./icons.tsx";
import { Link, Panel, Table, type Tone, useApp } from "./parts.tsx";
import { itemPath, logPath } from "./route.ts";
import { SaidThrough } from "./row.tsx";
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
            rows={shown.map(
              ({ id, observed_at, title, change, record_id, source_alias, next_action, said_through }) => ({
                id,
                cells: [
                  formatNear(observed_at, place),
                  <>
                    {record_id ? (
                      <Link className="more" to={itemPath(record_id)}>
                        {text.title(title)}
                      </Link>
                    ) : (
                      text.title(title)
                    )}{" "}
                    <small>
                      {text.phrase(change)} {source_alias && <span className="block">{source_alias}</span>}
                    </small>
                    <SaidThrough client={said_through} />
                  </>,
                  next_action ? text.word(next_action.label_key) : t("none"),
                ],
              }),
            )}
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
export type Part = { id: string; name: string; tone: Tone; total: number };
/** Parts of a whole in one bar. Every part also stands below it in words with its number (VIS-05). */
export function PartsBar({ parts, label }: { parts: Part[]; label: (said: string) => string }) {
  const shown = parts.filter(({ total }) => total > 0);
  return (
    <>
      <div
        className="stack"
        role="img"
        aria-label={label(shown.map(({ name, total }) => `${name} ${total}`).join(", "))}
      >
        {shown.map(({ id, tone, total }) => (
          <span key={id} className={`tone-${tone}`} style={{ flexGrow: total }} />
        ))}
      </div>
      <ul className="legend">
        {shown.map(({ id, tone, total, name }) => (
          <li key={id}>
            <span className={`swatch stack-swatch tone-${tone}`} /> {name} <b>{total}</b>
          </li>
        ))}
      </ul>
    </>
  );
}
export function OutcomeBar({ totals }: { totals: Record<Outcome, number> }) {
  const { text } = useApp();
  if (OUTCOMES.every((outcome) => !totals[outcome])) return <p className="muted">{text.t("log_no_item")}</p>;
  const parts = OUTCOMES.map((id) => ({
    ...{ id, total: totals[id], tone: OUTCOME_TONE[id], name: text.word(`outcome.${id}`) },
  }));
  return <PartsBar parts={parts} label={(said) => text.t("log_bar", { said })} />;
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
