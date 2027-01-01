// SCR-TASKS: what is open, how many days each date has left, and what is closed (UX 16.3; ACT-02, ACT-05, DATE-01).
import type { ReactNode } from "react";
import { dayOf, formatDate, formatDay, formatMoney, formatNear, formatShort, formatTime } from "../format.ts";
import { Icon } from "../icons.tsx";
import { BeganAgain, MoreButton, useMore } from "../more.tsx";
import { wayTo } from "../opens.ts";
import { Chip, Choice, Link, Note, Outside, Panel, Table, type Tone, useAnswer, useApp } from "../parts.tsx";
import { itemPath, originalAddress, TASK_GROUPS, type TaskGroup, taskPath, tasksPath } from "../route.ts";
import { navigate } from "../router.ts";
import { SURFACES } from "../surfaces.ts";
import type { TaskRow, Tasks } from "../types.ts";
import { Answered } from "./answered.tsx";

/** So many bars are drawn. The table below holds every date. */
const BARS = 14;

export const STATE_TONE = {
  ...{ open: "plain", waiting: "waiting", done: "ok", cancelled: "unavailable", withdrawn: "unavailable" },
} as const satisfies Record<NonNullable<TaskRow["state"]>, Tone>;

/** The words that the list and the page of one item share. */
export function useTaskWords() {
  const { text, place } = useApp();
  const { t } = text;
  return {
    /** A day in a narrow column: without its weekday, and with the year when it is another one. */
    short(value: string): string {
      const day = dayOf(value, place.zone);
      const other = day.slice(0, 4) !== place.today.slice(0, 4);
      const date = other
        ? t("day_of_year", { day: formatShort(day, place.locale), year: day.slice(0, 4) })
        : formatShort(day, place.locale);
      return value.length === 10 ? date : `${date} ${formatTime(value, place.zone, place.locale)}`;
    },
    /** A day in a sentence or a cell with room. */
    full: (day: string) => formatDate(day, place.zone, place.locale, day.slice(0, 4) !== place.today.slice(0, 4)),
    say: ({ amount, currency }: { amount: string; currency: string }) => `${formatMoney(amount)} ${currency}`,
    left: (days: number) => (days < 0 ? t("task_late", { days: -days }) : `${days}`),
    who({ by, self }: { by: "user" | "client" | "job"; self: boolean }): string {
      if (by === "job") return "Aidar";
      if (by === "client") return t("log_a_client");
      return t(self ? "log_you" : "act_other_person");
    },
  };
}

export function TasksScreen({ group }: { group: TaskGroup }) {
  const { text, place } = useApp();
  const { t } = text;
  const path = `/api/v1/tasks?group=${group}`;
  const answer = useAnswer<Tasks>({ path });
  const more = useMore<Tasks>(path);
  return (
    <Answered
      answer={answer}
      tab="/agenda"
      title={t("s_tasks")}
      back="/menu"
      head={({ as_of }) => ({ sub: t("task_as_of", { when: formatDay(as_of, place) }) })}
    >
      {(value) => {
        const { data } = value;
        const rows = [...data.rows, ...more.pages.flatMap((page) => page.data.rows)];
        const next = (more.pages.at(-1) ?? value).next_cursor;
        return (
          <>
            <Choice
              label={t("task_filter")}
              options={TASK_GROUPS.map((one) => ({ value: one, name: `${t(`task_g_${one}`)} ${data.numbers[one]}` }))}
              value={group}
              choose={(chosen) => navigate(tasksPath(chosen), { replace: true })}
            />
            <BeganAgain more={more} />
            {data.group === "closed" ? <Closed rows={rows} /> : <Open rows={rows} writeback={data.writeback} />}
            <MoreButton more={more} next={next} />
          </>
        );
      }}
    </Answered>
  );
}

/** The name of a row leads to the item, or to the record of a date that has no item. */
function RowName({ row: { id, kind, record_id, title, said_through } }: { row: TaskRow }) {
  const { text } = useApp();
  const to = kind === "item" ? taskPath(id) : record_id && itemPath(record_id);
  const name = to ? (
    <Link className="cell-link" to={to}>
      {text.title(title)}
    </Link>
  ) : (
    text.title(title)
  );
  if (!said_through) return name;
  return (
    <>
      {name} <small className="block">{text.t("task_said_through", { name: said_through })}</small>
    </>
  );
}
/** What waits for the person somewhere else, by the name of what it opens. */
function Elsewhere({ row: { opens } }: { row: TaskRow }) {
  const { t } = useApp().text;
  const to = opens && opens.kind !== "item" && wayTo(opens);
  if (!to) return null;
  return (
    <Link className="more" to={to}>
      {t(`opens_${opens.kind}`)}
    </Link>
  );
}
function MaySame({ row: { possibly_same } }: { row: TaskRow }) {
  const { text } = useApp();
  return (
    possibly_same && (
      <span className="block">
        {text.t("task_maybe_same")}{" "}
        <Link className="more" to={taskPath(possibly_same.id)}>
          {text.title(possibly_same.title)}
        </Link>
      </span>
    )
  );
}

type OpenProps = { rows: TaskRow[]; writeback: Tasks["data"]["writeback"] };
function Open({ rows, writeback }: OpenProps) {
  const { t } = useApp().text;
  const undated = rows.filter(({ due }) => due === null);
  const dated = rows.filter(({ due }) => due !== null);
  if (rows.length === 0 && !writeback)
    return (
      <Panel title={t("s_tasks")}>
        <p>{t("task_empty")}</p>
      </Panel>
    );
  return (
    <>
      {(undated.length > 0 || writeback) && <Undated rows={undated} writeback={writeback} />}
      {dated.length > 0 && <DaysLeft rows={dated} />}
      {dated.length > 0 && <Dated rows={dated} />}
      <LastRead rows={rows} />
    </>
  );
}

function Undated({ rows, writeback }: OpenProps) {
  const { text } = useApp();
  const { t } = text;
  const { full, say } = useTaskWords();
  const priority = (value: TaskRow["priority"]) => value && <small>{t(`priority_of_${value}`)}</small>;
  const bare = ({ state, waiting, remind_on, opens }: TaskRow) =>
    state === "open" && !waiting && !remind_on && (!opens || opens.kind === "item");
  const state = (row: TaskRow): ReactNode => {
    if (bare(row))
      return (
        <>
          <Chip tone="unknown" bare>
            {t("task_no_date")}
          </Chip>{" "}
          <small>{t("task_never_overdue")}</small> {priority(row.priority)}
        </>
      );
    const own = row.state ?? "open";
    return (
      <>
        <Chip tone={STATE_TONE[own]} bare>
          {t(`task_${own}`)}
        </Chip>{" "}
        {row.waiting && <small>{row.waiting.on ?? t("task_unnamed")}</small>} {priority(row.priority)}
      </>
    );
  };
  const next = (row: TaskRow): ReactNode => {
    const { opens, waiting, remind_on } = row;
    if (opens && opens.kind !== "item" && wayTo(opens)) return <Elsewhere row={row} />;
    if (waiting?.next_review_on) return t("task_look", { day: full(waiting.next_review_on) });
    if (remind_on) return t("task_remind", { day: full(remind_on) });
    return row.kind === "item" && bare(row) ? (
      <Link className="more" to={taskPath(row.id)}>
        {t("task_set_date")}
      </Link>
    ) : (
      "–"
    );
  };
  return (
    <Panel title={t("task_open_items")} aside={rows.length > 0 && t("task_without_date", { count: rows.length })}>
      <Table
        label={t("task_open_items")}
        columns={[
          { head: t("task_item"), width: 40 },
          { head: t("task_state"), width: 29 },
          { head: t("task_next"), width: 31 },
        ]}
        rows={[
          ...(writeback
            ? [
                {
                  id: "writeback",
                  cells: [
                    <>
                      {t("task_writebacks")}{" "}
                      <small>
                        {t("task_writebacks_of", { count: writeback.count, day: full(writeback.oldest_on) })}
                      </small>
                    </>,
                    <>
                      <Chip tone="pending" bare>
                        {t("task_open")}
                      </Chip>{" "}
                      {priority(writeback.priority)}
                    </>,
                    <Link key="list" className="more" to={SURFACES.proposals.path}>
                      {t("task_approve_list")}
                    </Link>,
                  ],
                },
              ]
            : []),
          ...rows.map((row) => ({
            id: row.id,
            cells: [
              <>
                <RowName row={row} />{" "}
                <small>
                  {row.amount && <span className="block">{say(row.amount)}</span>}
                  {row.waiting?.since && (
                    <span className="block">{t("task_since", { day: full(row.waiting.since) })}</span>
                  )}
                  <MaySame row={row} />
                </small>
              </>,
              <div key="state">{state(row)}</div>,
              <div key="next">{next(row)}</div>,
            ],
          })),
        ]}
      />
      <Note>{t("task_open_note")}</Note>
    </Panel>
  );
}

function DaysLeft({ rows }: { rows: TaskRow[] }) {
  const { text } = useApp();
  const { t } = text;
  const { left } = useTaskWords();
  const bars = rows.slice(0, BARS).map((row) => ({ row, days: row.days_left ?? 0, name: text.title(row.title) }));
  const largest = Math.max(...bars.map(({ days }) => days), 1);
  return (
    <Panel title={t("task_days_left")} aside={rows.length > BARS && t("task_nearest", { count: BARS })}>
      <div
        className="bars days-left"
        role="img"
        aria-label={t("task_days_said", { said: bars.map(({ name, days }) => `${name} ${left(days)}`).join(", ") })}
      >
        {bars.map(({ row, name, days }) => (
          <div key={row.id} className="bar">
            <span>{name}</span>
            <span className="bar-track">
              <i
                className={row.due_within_30_days ? "bar-fill near" : "bar-fill"}
                style={{ width: `${(Math.max(days, 0) / largest) * 100}%` }}
              />
            </span>
            <span className="bar-value">{left(days)}</span>
          </div>
        ))}
      </div>
      <ul className="legend">
        <li>
          <i className="swatch near" /> {t("task_near")}
        </li>
        <li>
          <i className="swatch series" /> {t("task_later")}
        </li>
      </ul>
    </Panel>
  );
}

function Dated({ rows }: { rows: TaskRow[] }) {
  const { t } = useApp().text;
  const { short, say, left } = useTaskWords();
  return (
    <Panel title={t("task_dated")}>
      <Table
        label={t("task_dated")}
        columns={[
          { head: t("task_item"), width: 42 },
          { head: t("task_due"), width: 21 },
          { head: t("task_days"), width: 15, right: true },
          { head: t("task_reminder"), width: 22 },
        ]}
        rows={rows.map((row) => ({
          id: row.id,
          cells: [
            <>
              <RowName row={row} />{" "}
              <small>
                {row.type && <span className="block">{t(`date_type_${row.type}`)}</span>}
                {row.amount && <span className="block">{say(row.amount)}</span>}
                {row.amount_waits && <span className="block">{t("task_amount_waits")}</span>}
                {row.priority && <span className="block">{t(`priority_of_${row.priority}`)}</span>}
                <MaySame row={row} />
              </small>{" "}
              {row.waiting && (
                <>
                  <Chip tone="waiting" bare>
                    {t("task_waiting")}
                  </Chip>{" "}
                  <small>{row.waiting.on ?? t("task_unnamed")}</small>{" "}
                </>
              )}
              {row.date_state && row.date_state !== "watching" && row.date_state !== "reminder" && (
                <Chip tone="unavailable" bare>
                  {t(`date_${row.date_state}`)}
                </Chip>
              )}
              {row.difference_open && (
                <Chip tone="partial" bare>
                  {t("task_two_values")}
                </Chip>
              )}{" "}
              <Elsewhere row={row} />
            </>,
            row.due && short(row.due),
            row.days_left === null ? (
              "–"
            ) : row.overdue ? (
              <b key="late" className="tone-overdue">
                {left(row.days_left)}
              </b>
            ) : (
              left(row.days_left)
            ),
            row.remind_on ? short(row.remind_on) : "–",
          ],
        }))}
      />
      <Note>{t("task_dated_note")}</Note>
    </Panel>
  );
}

/** When each task list was read last: what was completed there is done here only from then on. */
function LastRead({ rows }: { rows: TaskRow[] }) {
  const { text, place } = useApp();
  const read = new Map<string, string>();
  for (const { provider } of rows)
    if (provider?.last_read_at && provider.last_read_at > (read.get(provider.source_alias) ?? ""))
      read.set(provider.source_alias, provider.last_read_at);
  return [...read].map(([name, at]) => (
    <Note key={name}>{text.t("task_list_read", { name, when: formatNear(at, place) })}</Note>
  ));
}

function Closed({ rows }: { rows: TaskRow[] }) {
  const { t } = useApp().text;
  return (
    <Panel title={t("task_closed_items")}>
      {rows.length === 0 ? (
        <p>{t("task_empty")}</p>
      ) : (
        <Table
          label={t("task_closed_items")}
          columns={[
            { head: t("task_item"), width: 38 },
            { head: t("task_state"), width: 28 },
            { head: t("task_by"), width: 34 },
          ]}
          rows={rows.map((row) => ({
            id: row.id,
            cells: [
              <RowName key="name" row={row} />,
              <ClosedState key="state" row={row} />,
              row.closed ? <ClosedBy key="by" closed={row.closed} state={row.state} /> : "–",
            ],
          }))}
        />
      )}
      <Note>{t("task_closed_note")}</Note>
    </Panel>
  );
}
function ClosedState({ row: { state, date_state, closed } }: { row: TaskRow }) {
  const { t } = useApp().text;
  const { full } = useTaskWords();
  const tone = state ? STATE_TONE[state] : "unavailable";
  return (
    <>
      <Chip tone={tone} bare>
        {state ? t(`task_${state}`) : date_state ? t(`date_${date_state}`) : "–"}
      </Chip>{" "}
      {closed && <small>{full(closed.on)}</small>}
    </>
  );
}
type ClosedProps = { closed: NonNullable<TaskRow["closed"]>; state: TaskRow["state"] };
export function ClosedBy({ closed, state }: ClosedProps) {
  const { t } = useApp().text;
  const { who } = useTaskWords();
  const { evidence, reason } = closed;
  return (
    <>
      {who(closed)}{" "}
      <small>
        {reason && <span className="block">{t("quoted", { words: reason })}</span>}
        {!reason && !evidence && state === "done" && closed.by === "user" && closed.self && t("task_own_word")}
      </small>{" "}
      {evidence && (
        <Outside className="more" href={originalAddress(evidence)}>
          {t("task_evidence")}
          <span className="visually-hidden">, {t("opens_new")}</span>
          <Icon name="external" size={14} />
        </Outside>
      )}
    </>
  );
}
