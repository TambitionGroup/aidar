// SCR-LOG: one business date with what is unfinished, its counts and its entries (UX 15.2; LOG-01, LOG-02).
import { entriesOf, OUTCOME_TONE, OUTCOMES, OutcomeBar } from "../changes.tsx";
import { type Count, countView } from "../counts.ts";
import { dayOf, formatDate, formatNear, formatTime } from "../format.ts";
import { Icon } from "../icons.tsx";
import { BeganAgain, type More, MoreButton, useMore } from "../more.tsx";
import { Chip, Choice, Link, Note, Panel, Table, useAnswer, useApp } from "../parts.tsx";
import { itemPath, LOG_KINDS, type LogKind, logPath } from "../route.ts";
import { navigate } from "../router.ts";
import { SaidThrough, targetOf } from "../row.tsx";
import type { DailyLog, LogEntry } from "../types.ts";
import { Answered } from "./answered.tsx";

export function LogScreen({ date, kind }: { date: string | null; kind: LogKind | null }) {
  const { text, place } = useApp();
  const { t } = text;
  const path = `/api/v1/daily-log${logPath(date, kind).slice("/log".length)}`;
  const answer = useAnswer<DailyLog>({ path });
  const more = useMore<DailyLog>(path);
  const head = ({ data }: DailyLog) => ({
    sub: `${formatDate(data.date, data.zone, place.locale)} · ${t(entriesOf(data.total), { count: data.total })}`,
  });
  return (
    <Answered answer={answer} tab="/" title={t("s_log")} back="/" head={head}>
      {(value) => (
        <>
          <Days data={value.data} kind={kind} />
          <Unfinished value={value} />
          <Counts data={value.data} />
          <Entries {...{ value, kind, more }} />
        </>
      )}
    </Answered>
  );
}

type Data = { data: DailyLog["data"] };
function Days({ data: { earlier, later }, kind }: Data & { kind: LogKind | null }) {
  const { text, place } = useApp();
  if (!earlier && !later) return null;
  const name = (day: string) => formatDate(day, place.zone, place.locale, day.slice(0, 4) !== place.today.slice(0, 4));
  return (
    <nav className="days" aria-label={text.t("log_days")}>
      {earlier && (
        <Link className="button small" to={logPath(earlier, kind)} replace>
          <Icon name="back" size={14} />
          {name(earlier)}
        </Link>
      )}
      {later && (
        <Link className="button small later" to={logPath(later, kind)} replace>
          {name(later)}
          <Icon name="chevron" size={14} />
        </Link>
      )}
    </nav>
  );
}

function Unfinished({ value: { as_of, coverage, data } }: { value: DailyLog }) {
  const { text, place } = useApp();
  const { t } = text;
  const { outcomes } = data;
  if (!outcomes)
    return (
      <Panel title={t("log_unfinished")}>
        <p>{t("log_not_known")}</p>
      </Panel>
    );
  const totals = Object.fromEntries(outcomes.map(({ outcome, total }) => [outcome, total]));
  const rows = outcomes.flatMap(({ outcome, total, items }) =>
    items.map((item, at) => ({
      id: `${outcome} ${item.record_id}`,
      cells: [
        <Chip key="outcome" tone={OUTCOME_TONE[outcome]} bare>
          {text.word(`outcome.${outcome}`)}
        </Chip>,
        <>
          <Link className="more" to={targetOf(item)}>
            {text.title(item.title)}
          </Link>{" "}
          <SaidThrough client={item.said_through} />
          {at === items.length - 1 && total > items.length && (
            <small>{t("log_and_more", { count: total - items.length })}</small>
          )}
        </>,
        text.phrase(item.next),
      ],
    })),
  );
  const time = formatTime(as_of, place.zone, place.locale);
  return (
    <Panel title={t("log_unfinished")} aside={t("mail_page_sub", { time })}>
      <OutcomeBar totals={Object.fromEntries(OUTCOMES.map((one) => [one, totals[one] ?? 0])) as never} />
      {rows.length > 0 && (
        <Table
          label={t("log_unfinished")}
          columns={[
            { head: t("log_outcome"), width: 30 },
            { head: t("log_item"), width: 40 },
            { head: t("log_next"), width: 30 },
          ]}
          rows={rows}
        />
      )}
      {!coverage.complete && <Note icon="partial">{t("log_gaps")}</Note>}
    </Panel>
  );
}

const COUNTED = [
  ["needs_attention", "attention"],
  ["overdue", "c_overdue"],
  ["due_today", "c_due_today"],
  ["waiting_on_others", "c_waiting_on_others"],
  ["approval_needed", "c_approval_needed"],
  ["active_reminders", "c_active_reminders"],
  ["agenda_today", "c_agenda_today"],
  ["pending_writeback", "c_pending_writeback"],
  ["processing_failures", "c_processing_failures"],
] as const;
/** Three fit beside each other on a phone: the first one of the day and the last two. */
function Counts({ data: { counts } }: Data) {
  const { text, place } = useApp();
  const { t } = text;
  if (counts.length === 0) return null;
  const shown = counts.length > 3 ? [...counts.slice(0, 1), ...counts.slice(-2)] : counts;
  const partial = shown.some(({ coverage_complete }) => !coverage_complete);
  return (
    <Panel
      title={t("log_counts")}
      aside={counts.length > shown.length && t("log_counts_shown", { shown: shown.length, total: counts.length })}
    >
      <Table
        label={t("log_counts")}
        columns={[
          { head: t("log_count"), width: 28 },
          ...shown.map(({ at }) => ({
            head: formatTime(at, place.zone, place.locale),
            width: 72 / shown.length,
            right: true,
          })),
        ]}
        rows={[
          ...COUNTED.map(([bucket, name]) => ({
            id: bucket,
            cells: [
              t(name),
              ...shown.map(({ at, counts: own }, place) => {
                const { figure } = countView(own[bucket] as Count);
                const before = shown[place - 1];
                const moved = before && countView(before.counts[bucket] as Count).figure !== figure;
                return moved ? <b key={at}>{figure}</b> : figure;
              }),
            ],
          })),
          {
            id: "coverage",
            cells: [
              t("log_coverage"),
              ...shown.map(({ at, coverage_complete: all }) => (
                <small key={at} className={all ? undefined : "tone-partial"}>
                  {t(all ? "log_complete" : "log_partial")}
                </small>
              )),
            ],
          },
        ]}
      />
      <Note>{t(partial ? "log_counts_partial" : "log_counts_note")}</Note>
    </Panel>
  );
}

function When({ entry: { occurred_at, recorded_at }, date }: { entry: LogEntry; date: string }) {
  const { text, place } = useApp();
  const { t } = text;
  // Within the log of a day its own day is not repeated.
  const near = (instant: string) =>
    dayOf(instant, place.zone) === date
      ? formatTime(instant, place.zone, place.locale)
      : formatNear(instant, { ...place, today: date });
  return (
    <>
      {occurred_at ? near(occurred_at) : t("log_no_time")}{" "}
      <small>{t("log_recorded", { time: near(recorded_at) })}</small>
    </>
  );
}
function What({ entry }: { entry: LogEntry }) {
  const { text } = useApp();
  const { t } = text;
  const { title, change, record_id, certainty, withdrawn, corrects, next_action } = entry;
  const name = text.title(title);
  return (
    <>
      {record_id ? (
        <Link className="more" to={itemPath(record_id)}>
          {name}
        </Link>
      ) : (
        name
      )}{" "}
      <small>
        {text.phrase(change)} {next_action && <span className="block">{text.word(next_action.label_key)}</span>}
      </small>
      {withdrawn ? (
        <>
          {" "}
          <Chip tone="unavailable" bare>
            {t("log_withdrawn")}
          </Chip>{" "}
          <small>
            {withdrawn.reason} {t("log_withdrawn_means")}
          </small>
        </>
      ) : (
        certainty !== "evidenced" && (
          <>
            {" "}
            <Chip tone={certainty === "stated" ? "ok" : "approval"} bare>
              {t(certainty === "stated" ? "log_stated" : "log_reported")}
            </Chip>{" "}
            {certainty === "reported" && <small>{t("log_not_confirmed")}</small>}
          </>
        )
      )}
      {corrects && <small> {t("log_corrects")}</small>}
    </>
  );
}
function Who({ entry: { actor, self, origin, evidence, record_id } }: { entry: LogEntry }) {
  const { t } = useApp().text;
  const { kind, name } = origin;
  // The name of the origin is the one of a client only for what was said through it. Otherwise it is the source.
  const through = kind === "through_client";
  const who =
    actor === "user"
      ? t(self ? "log_you" : "act_other_person")
      : actor === "job"
        ? "Aidar"
        : (through && name) || t("log_a_client");
  const via = kind === "source" ? "log_from" : through && actor !== "client" ? "log_via" : null;
  return (
    <>
      {who} {via && name && <small>{t(via, { name })}</small>}{" "}
      {record_id && evidence.length > 0 && (
        <Link className="more" to={itemPath(record_id, true)}>
          {t("evidence")} {evidence.length}
        </Link>
      )}
    </>
  );
}

type EntriesProps = { value: DailyLog; kind: LogKind | null; more: More<DailyLog> };
function Entries({ value, kind, more }: EntriesProps) {
  const { text } = useApp();
  const { t } = text;
  const { data } = value;
  const entries = [value, ...more.pages].flatMap((page) => page.data.entries);
  const next = (more.pages.at(-1) ?? value).next_cursor;
  const date = new URLSearchParams(location.search).get("date");
  return (
    <Panel title={t("log_list")}>
      <Choice
        label={t("log_kind")}
        options={[
          { value: "all", name: t("log_all") },
          ...LOG_KINDS.map((one) => ({ value: one, name: text.word(`log_kind.${one}`) })),
        ]}
        value={kind ?? "all"}
        choose={(chosen) => navigate(logPath(date, chosen === "all" ? null : chosen), { replace: true })}
      />
      <BeganAgain more={more} />
      {entries.length === 0 ? (
        <p>{t(kind ? "log_none_of_kind" : "log_none")}</p>
      ) : (
        <Table
          label={t("log_list")}
          columns={[
            { head: t("log_event"), width: 22 },
            { head: t("log_what"), width: 46 },
            { head: t("log_who"), width: 32 },
          ]}
          rows={entries.map((entry) => ({
            id: entry.id,
            cells: [
              <When key="when" entry={entry} date={data.date} />,
              <What key="what" entry={entry} />,
              <Who key="who" entry={entry} />,
            ],
          }))}
        />
      )}
      <MoreButton more={more} next={next} />
      <Note>{t("log_note")}</Note>
    </Panel>
  );
}
