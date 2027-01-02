// SCR-ACTIVITY: what ran, what stayed open, what was committed and who did it (UX 21.4; REL-03, REL-05, FAM-04).
import { type ReactNode, useState } from "react";
import type { FailureCode } from "../api.ts";
import { PartsBar } from "../changes.tsx";
import { addDays, formatDate, formatDay, formatNear, formatTime } from "../format.ts";
import { Icon } from "../icons.tsx";
import { BeganAgain, type More, MoreButton, useMore } from "../more.tsx";
import { Chip, Choice, Link, Note, Outside, Panel, Table, type Tone, useAnswer, useApp } from "../parts.tsx";
import { ACTIVITY_GROUPS, type ActivityGroup, activityPath, itemPath, originalAddress } from "../route.ts";
import { navigate } from "../router.ts";
import { Field, Sheet } from "../sheet.tsx";
import type { Question } from "../store.ts";
import type { TextKey } from "../text.ts";
import type { Activity, CloseExceptionInput, ExceptionReceipt } from "../types.ts";
import { Answered } from "./answered.tsx";

type Group<Name extends ActivityGroup> = Extract<Activity["data"], { group: Name }>;
type Run = Group<"runs">["rows"][number];
type Line = Group<"exceptions">["rows"][number];
type Who = Group<"audit">["rows"][number]["who"];

/** A word of the stored vocabulary. One of a later release says so and never shows its key. */
function useNamed() {
  const { text } = useApp();
  return (prefix: string, value: string) => text.word(`${prefix}.${value}`) || text.t("word_unknown");
}

export function ActivityScreen({ group, until }: { group: ActivityGroup; until: string | null }) {
  const { t } = useApp().text;
  const path = `/api/v1/activity?${new URLSearchParams({ group, ...(until && { until }) })}`;
  const answer = useAnswer<Activity>({ path });
  const more = useMore<Activity>(path);
  return (
    <Answered answer={answer} tab="/" title={t("s_activity")} back="/menu" head={() => ({ sub: t(`act_${group}`) })}>
      {(value) => (
        <>
          <Choice
            label={t("act_group")}
            options={ACTIVITY_GROUPS.map((one) => ({ value: one, name: t(`act_${one}`) }))}
            value={group}
            choose={(chosen) => navigate(activityPath(chosen), { replace: true })}
          />
          <Shown key={group} {...{ value, more }} shown={answer.question} />
        </>
      )}
    </Answered>
  );
}

type Props = { value: Activity; more: More<Activity>; shown: Question };
function Shown({ value, more, shown }: Props) {
  const { data } = value;
  const next = (more.pages.at(-1) ?? value).next_cursor;
  const foot = <MoreButton more={more} next={next} />;
  const head = <BeganAgain more={more} />;
  const later = more.pages.map((page) => page.data);
  /** The rows of every page that was asked for. */
  function all<Row>(rows: readonly Row[]): Row[] {
    return [...rows, ...later.flatMap((page) => (page.group === data.group ? (page.rows as unknown as Row[]) : []))];
  }
  if (data.group === "runs") return <Runs data={data} rows={all(data.rows)} {...{ head, foot }} />;
  if (data.group === "exceptions") return <Exceptions data={data} rows={all(data.rows)} {...{ head, foot, shown }} />;
  if (data.group === "receipts") return <Receipts rows={all(data.rows)} {...{ head, foot }} />;
  if (data.group === "audit") return <Audit rows={all(data.rows)} {...{ head, foot }} />;
  return null; // What counted at once stands on the page of the client, which asks for it there (UX 21.11).
}
type Frame = { head: ReactNode; foot: ReactNode };

const END_TONE = {
  ...{ complete: "ok", partial: "partial", blocked: "waiting", failed: "failed", running: "pending" },
} as const satisfies Record<Run["state"], Tone>;
const ENDS = Object.keys(END_TONE) as Run["state"][];

function Runs({ data: { days, unattended }, rows, head, foot }: { data: Group<"runs">; rows: Run[] } & Frame) {
  const { text, place } = useApp();
  const { t } = text;
  const named = useNamed();
  const total = (end: Run["state"]) => days.reduce((sum, day) => sum + day[end], 0);
  const first = days[0]?.date;
  const last = days.at(-1)?.date;
  const nextWeek = last && last < place.today && addDays(last, 7);
  return (
    <>
      <Panel title={t("act_week")}>
        {ENDS.some(total) ? (
          <PartsBar
            parts={ENDS.map((id) => ({ id, name: t(`act_${id}`), tone: END_TONE[id], total: total(id) }))}
            label={(said) => t("act_bar", { said })}
          />
        ) : (
          <p>{t("act_no_run_week")}</p>
        )}
        <Table
          label={t("act_week")}
          columns={[
            { head: t("act_day"), width: 34 },
            { head: t("act_ends"), width: 66 },
          ]}
          rows={[...days].reverse().map((day) => ({
            id: day.date,
            cells: [
              formatDate(day.date, place.zone, place.locale, false),
              ENDS.some((end) => day[end] > 0) ? (
                <span key="ends" className="ends">
                  {ENDS.filter((end) => day[end] > 0).map((end) => (
                    <Chip key={end} tone={END_TONE[end]} bare>
                      {day[end]} {t(`act_${end}`)}{" "}
                    </Chip>
                  ))}
                </span>
              ) : (
                <span key="none" className="muted">
                  {t("act_no_run")}
                </span>
              ),
            ],
          }))}
        />
        <nav className="days" aria-label={t("act_weeks")}>
          {first && (
            <Link className="button small" to={activityPath("runs", addDays(first, -1))} replace>
              <Icon name="back" size={14} />
              {t("act_earlier")}
            </Link>
          )}
          {nextWeek && (
            <Link
              className="button small later"
              to={activityPath("runs", nextWeek < place.today ? nextWeek : null)}
              replace
            >
              {t("act_later")}
              <Icon name="chevron" size={14} />
            </Link>
          )}
        </nav>
      </Panel>
      {unattended.length > 0 && (
        <Panel title={t("act_in_a_row")}>
          <Table
            label={t("act_in_a_row")}
            columns={[
              { head: t("act_run"), width: 38 },
              { head: t("act_passes"), width: 32 },
              { head: t("act_last_pass"), width: 30 },
            ]}
            rows={unattended.map(({ kind, passes, required, last_pass_at }) => ({
              id: kind,
              cells: [
                named("run_kind", kind),
                <>
                  {t("act_passes_of", { passes: Math.min(passes, required), required })}{" "}
                  {passes >= required && (
                    <Chip tone="ok" bare>
                      {t("act_unattended")}
                    </Chip>
                  )}
                </>,
                last_pass_at ? formatNear(last_pass_at, place) : "–",
              ],
            }))}
          />
          <Note>{t("act_unattended_note")}</Note>
        </Panel>
      )}
      <Panel title={t("act_runs")}>
        {head}
        {rows.length === 0 && <p>{t("act_nothing")}</p>}
        {rows.map((run) => (
          <OneRun key={run.id} run={run} />
        ))}
        {foot}
        <Note>{t("act_effects_later")}</Note>
      </Panel>
    </>
  );
}

function OneRun({ run }: { run: Run }) {
  const { text, place } = useApp();
  const { t } = text;
  const named = useNamed();
  const { started_at, ended_at, kind, state, origin, slot, counts, coverage } = run;
  const stages = Object.entries(counts).map(([stage, total]) => ({ name: named("stage", stage), stage, total }));
  const largest = Math.max(...stages.map(({ total }) => total), 1);
  const facts: [string, ReactNode][] = [
    [t("act_started"), formatDay(started_at, place)],
    [t("act_ended"), ended_at && formatDay(ended_at, place)],
    [
      t("act_slot"),
      slot && [formatDate(slot.date, place.zone, place.locale, false), slot.time].filter(Boolean).join(" "),
    ],
    [t("act_area"), named("domain", run.domain)],
    [t("act_scope"), run.scope],
    [
      t("act_coverage"),
      coverage.length > 0 &&
        coverage.map(({ source_alias, folder_class, outcome }) => (
          <span key={`${source_alias} ${folder_class}`} className="block">
            {source_alias}, {t(`src_class_${folder_class}`)}: {t(`act_read_${outcome}`)}
          </span>
        )),
    ],
    [t("act_summary"), run.summary],
    [t("act_next"), run.next_step],
    [t("act_review"), run.next_review_on && formatDate(run.next_review_on, place.zone, place.locale)],
    [t("act_rule"), run.rule_version],
    [t("act_id"), run.label],
  ];
  const mark = origin === "scheduled" ? null : t(`act_${origin}`);
  return (
    <details className="run">
      <summary>
        <strong>
          {named("run_kind", kind)}{" "}
          <small>
            {formatNear(started_at, place)}
            {ended_at && `–${formatTime(ended_at, place.zone, place.locale)}`}
          </small>
        </strong>
        <Chip tone={END_TONE[state]} bare>
          {t(`act_${state}`)}
        </Chip>
        <Icon name="chevron" size={14} />
        {mark && <small>{mark}</small>}
      </summary>
      {stages.length > 0 && (
        <div
          className="bars"
          role="img"
          aria-label={t("act_stages", { said: stages.map(({ name, total }) => `${name} ${total}`).join(", ") })}
        >
          {stages.map(({ stage, name, total }) => (
            <div key={stage} className="bar">
              <span>{name}</span>
              <span className="bar-track">
                <i className="bar-fill" style={{ width: `${(total / largest) * 100}%` }} />
              </span>
              <span className="bar-value">{total}</span>
            </div>
          ))}
        </div>
      )}
      <dl className="pairs">
        {facts.map(
          ([name, fact]) =>
            fact && (
              <div key={name} className="pair">
                <dt>{name}</dt>
                <dd>{fact}</dd>
              </div>
            ),
        )}
      </dl>
    </details>
  );
}

type ExceptionsProps = { data: Group<"exceptions">; rows: Line[]; shown: Question } & Frame;
function Exceptions({ data, rows, head, foot, shown }: ExceptionsProps) {
  const { text, place } = useApp();
  const { t } = text;
  const named = useNamed();
  const [closing, setClosing] = useState<Line | null>(null);
  const [done, setDone] = useState<TextKey | null>(null);
  const open = (line: Line) => {
    setDone(null);
    setClosing(line);
  };
  const end = (said: TextKey | null) => {
    setClosing(null);
    setDone(said);
  };
  const step = (line: Line): ReactNode => {
    const { closed, next_action, answer, record_id } = line;
    if (closed)
      return (
        <>
          {t("act_closed", { when: formatNear(closed.at, place) })}{" "}
          <small>
            {closed.by_person
              ? text.word(`closing.${closed.reason}`) || named("reason", closed.reason)
              : named("reason", closed.reason)}{" "}
            {closed.note && <span className="block">{closed.note}</span>}
          </small>
        </>
      );
    const words = next_action && text.word(next_action);
    if (answer === "waiting_amount" && record_id)
      return (
        <Link className="more" to={itemPath(record_id)}>
          {words || t("open")}
        </Link>
      );
    if (answer === "location")
      return (
        <Link className="more" to="/sources">
          {words || t("act_to_source")}
        </Link>
      );
    if (answer === "close" || answer === "emptied_calendar")
      return (
        <button type="button" className="more" onClick={() => open(line)}>
          {answer === "close" ? t("act_close") : words || t("emp_title")}
        </button>
      );
    return words || "–";
  };
  return (
    <Panel title={t("act_exceptions")} aside={data.open > 0 && t("act_open", { count: data.open })}>
      {head}
      {done && (
        <p className="line tone-ok" role="status">
          <Icon name="check" size={16} />
          <span>{t(done)}</span>
        </p>
      )}
      {data.open === 0 && <p>{t("act_no_exception")}</p>}
      {rows.length > 0 && (
        <Table
          label={t("act_exceptions")}
          columns={[
            { head: t("act_what"), width: 42 },
            { head: t("act_seen"), width: 28 },
            { head: t("act_step"), width: 30 },
          ]}
          rows={rows.map((line) => ({
            id: line.id,
            cells: [
              <>
                {named("exception", line.kind)}{" "}
                <small>
                  {line.reason && <span className="block">{named("reason", line.reason)}</span>}
                  {[named("object", line.object_kind), line.source_alias].filter(Boolean).join(", ")}
                </small>{" "}
                {line.evidence && (
                  <Outside className="more" href={originalAddress(line.evidence)}>
                    {t("open_original")}
                    <Icon name="external" size={16} />
                  </Outside>
                )}
              </>,
              <>
                {t("act_first", { when: formatNear(line.first_seen, place) })}{" "}
                <span className="block">{t("act_last", { when: formatNear(line.last_seen, place) })}</span>
              </>,
              <div key="step">{step(line)}</div>,
            ],
          }))}
        />
      )}
      {foot}
      {closing?.answer === "close" && (
        <ClosingSheet
          line={rows.find(({ id }) => id === closing.id) ?? closing}
          name={named("exception", closing.kind)}
          shown={shown}
          onEnd={(closed) => end(closed ? "act_line_closed" : null)}
        />
      )}
      {closing?.answer === "emptied_calendar" && (
        <EmptiedSheet
          line={closing}
          changed={rows.some(({ id, row_version }) => id === closing.id && row_version !== closing.row_version)}
          shown={shown}
          onEnd={(answered) => end(answered ? "emp_done" : null)}
        />
      )}
    </Panel>
  );
}

const REASONS = [
  ...(["handled_elsewhere", "filed_by_hand", "not_needed"] as const),
  ...(["not_urgent", "no_mark_in_source", "not_health"] as const),
] satisfies CloseExceptionInput["reason"][];
/** With these two the person says that the sender marked without need, so the sheet asks about the sender (UX 03.7). */
const ABOUT_SENDER: CloseExceptionInput["reason"][] = ["not_urgent", "no_mark_in_source"];
const hasSender = ({ kind, object_kind }: Line) => kind === "marked_urgent_unplaced" && object_kind === "message";
type Problem = FailureCode | "choose" | "senders_full" | "sender_stays";
type SheetProps = { line: Line; name: string; shown: Question; onEnd: (closed: boolean) => void };
function ClosingSheet({ line, name, shown, onEnd }: SheetProps) {
  const { store, state, text } = useApp();
  const { t } = text;
  const [reason, setReason] = useState<CloseExceptionInput["reason"] | "">("");
  const [words, setWords] = useState("");
  const [counts, setCounts] = useState<"yes" | "no">("yes");
  const asks = reason !== "" && hasSender(line) && ABOUT_SENDER.includes(reason);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const blocked = busy || !state.online;
  async function save() {
    if (blocked) return;
    if (!reason) return setProblem("choose");
    setBusy(true);
    setProblem(null);
    const said = words.trim();
    const input: CloseExceptionInput = {
      ...{ expected_version: line.row_version, reason },
      ...(said && { note: said }),
      ...(asks && counts === "no" && { sender_counts: false }),
    };
    const sent = await store.send<ExceptionReceipt>(`/api/v1/exceptions/${line.id}/closure`, input, shown);
    setBusy(false);
    if (!sent) return;
    if ("failure" in sent) {
      const sender = sent.issues.find(({ path }) => path[0] === "sender_counts");
      if (!sender) return setProblem(sent.failure);
      return setProblem(sender.reason === "issue.out_of_range" ? "senders_full" : "sender_stays");
    }
    onEnd(true);
  }
  const said = (): string => {
    if (problem === "choose") return t("act_choose_reason");
    if (problem === "senders_full") return `${t("act_senders_full")} ${t("act_sender_without")}`;
    if (problem === "sender_stays") return `${t("act_sender_stays")} ${t("act_sender_without")}`;
    return t(problem === "OFFLINE" || problem === "UNAVAILABLE" ? "outcome_unknown" : "not_recorded_answer");
  };
  const moved = problem === "STALE_VERSION" || problem === "INVALID" || problem === "NOT_FOUND";
  return (
    <Sheet title={t("act_close_title")} onSubmit={save} onClose={() => onEnd(false)}>
      <p>{[name, line.source_alias].filter(Boolean).join(", ")}</p>
      <Choice
        label={t("act_close_title")}
        options={REASONS.map((one) => ({ value: one, name: text.word(`closing.${one}`) }))}
        value={reason as CloseExceptionInput["reason"]}
        choose={(chosen) => {
          setReason(chosen);
          setProblem(null);
        }}
      />
      {asks && (
        <div>
          <p aria-hidden="true">{t("act_sender")}</p>
          <Choice
            label={t("act_sender")}
            options={[
              { value: "yes", name: t("yes") },
              { value: "no", name: t("pro_no") },
            ]}
            value={counts}
            choose={(chosen) => {
              setCounts(chosen);
              setProblem(null);
            }}
          />
          {counts === "no" && <Note>{t("act_sender_no")}</Note>}
        </div>
      )}
      <Field label={t("act_close_note")} value={words} onChange={setWords} />
      {problem && (
        <p className="line tone-failed" role="alert">
          <Icon name="failed" size={16} />
          <span>
            {said()}
            {moved && ` ${t("amount_moved")}`}
          </span>
        </p>
      )}
      <div className="actions">
        <button type="submit" className="button primary" aria-disabled={blocked || undefined}>
          {t("act_close_it")}
        </button>
      </div>
      <Note>{t("act_close_means")}</Note>
    </Sheet>
  );
}

const EMPTIED = ["removed_there", "reading_wrong"] as const;
type EmptiedProps = { line: Line; changed: boolean; shown: Question; onEnd: (answered: boolean) => void };
/** Many entries are gone from a calendar at once. The person says whether that is so (UX 16.1). The answer is about the
 * number that stands here, so this sheet keeps the line that was opened and takes no answer once the line has changed. */
function EmptiedSheet({ line, changed, shown, onEnd }: EmptiedProps) {
  const { store, state, text } = useApp();
  const { t } = text;
  const [reason, setReason] = useState<(typeof EMPTIED)[number] | "">("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<FailureCode | "choose" | null>(null);
  const refused = problem === "STALE_VERSION" || problem === "INVALID" || problem === "NOT_FOUND";
  const moved = changed || refused;
  const blocked = busy || moved || !state.online;
  async function save() {
    if (blocked) return;
    if (!reason) return setProblem("choose");
    setBusy(true);
    setProblem(null);
    const input: CloseExceptionInput = { expected_version: line.row_version, reason };
    const sent = await store.send<ExceptionReceipt>(`/api/v1/exceptions/${line.id}/closure`, input, shown);
    setBusy(false);
    if (!sent) return;
    if ("failure" in sent) return setProblem(sent.failure);
    onEnd(true);
  }
  const said = (): string | null => {
    // A line that changed after a lost reply can have changed by this very answer.
    if (moved) return [refused && t("not_recorded_answer"), t("emp_moved")].filter(Boolean).join(" ");
    if (problem === "choose") return t("emp_choose");
    if (!problem) return null;
    return t(problem === "OFFLINE" || problem === "UNAVAILABLE" ? "outcome_unknown" : "not_recorded_answer");
  };
  // While the answer is on its way, its own change of the line is no news.
  const trouble = busy ? null : said();
  const count = line.entries ?? 0;
  const words = line.object_kind === "tasks" ? "empt" : "emp";
  return (
    <Sheet title={t(`${words}_title`)} onSubmit={save} onClose={() => onEnd(false)}>
      <p>
        {line.source_alias && <strong className="block">{line.source_alias}</strong>}
        {t(`${words}_${count > 1 ? "gone" : count === 1 ? "gone_one" : "gone_many"}`, { count })}
      </p>
      <Choice
        label={t(`${words}_title`)}
        options={EMPTIED.map((one) => ({ value: one, name: t(`${words}_${one}`) }))}
        value={reason as (typeof EMPTIED)[number]}
        choose={(chosen) => {
          setReason(chosen);
          if (problem === "choose") setProblem(null);
        }}
      />
      {reason && <Note>{t(`${words}_${reason}_means`)}</Note>}
      {trouble && (
        <p className="line tone-failed" role="alert">
          <Icon name="failed" size={16} />
          <span>{trouble}</span>
        </p>
      )}
      <div className="actions">
        <button type="submit" className="button primary" aria-disabled={blocked || undefined}>
          {t("save")}
        </button>
      </div>
    </Sheet>
  );
}

function useWho() {
  const { t } = useApp().text;
  return ({ kind, name, self }: Who): string => {
    if (kind === "user") return t(self ? "log_you" : "act_other_person");
    if (kind === "client") return name ?? t("log_a_client");
    return kind === "job" ? "Aidar" : t(`act_${kind}`);
  };
}
type Plain = { id: string; when: string; who: Who; what: ReactNode; result: ReactNode };
function PlainTable({ title, rows, head, foot }: { title: string; rows: Plain[] } & Frame) {
  const { text, place } = useApp();
  const { t } = text;
  const named = useWho();
  return (
    <Panel title={title}>
      {head}
      {rows.length === 0 ? (
        <p>{t("act_nothing")}</p>
      ) : (
        <Table
          label={title}
          columns={[
            { head: t("act_who"), width: 32 },
            { head: t("act_action"), width: 40 },
            { head: t("act_result"), width: 28 },
          ]}
          rows={rows.map(({ id, when, who, what, result }) => ({
            id,
            cells: [
              <>
                {formatNear(when, place)} <small>{named(who)}</small>
              </>,
              what,
              result,
            ],
          }))}
        />
      )}
      {foot}
      <Note>{t("act_plain_note")}</Note>
    </Panel>
  );
}
function Receipts({ rows, ...frame }: { rows: Group<"receipts">["rows"] } & Frame) {
  const { t } = useApp().text;
  const named = useNamed();
  return (
    <PlainTable
      {...frame}
      title={t("act_receipts")}
      rows={rows.map(({ id, who, operation, code, committed_at }) => ({
        ...{ id, who, when: committed_at, what: named("operation", operation) },
        result: (
          <Chip key="result" tone={code === "HELD" ? "waiting" : "ok"} bare>
            {t(code === "HELD" ? "act_held" : "act_committed")}
          </Chip>
        ),
      }))}
    />
  );
}
function Audit({ rows, ...frame }: { rows: Group<"audit">["rows"] } & Frame) {
  const { t } = useApp().text;
  const named = useNamed();
  return (
    <PlainTable
      {...frame}
      title={t("act_audit")}
      rows={rows.map(({ id, who, action, object_kind, outcome, reason, occurred_at }) => ({
        ...{ id, who, when: occurred_at },
        what: (
          <>
            {named("audit", action)} <small>{named("object", object_kind)}</small>
          </>
        ),
        result: (
          <>
            {named("outcome_of", outcome)} {reason && <small>{named("reason", reason)}</small>}
          </>
        ),
      }))}
    />
  );
}
