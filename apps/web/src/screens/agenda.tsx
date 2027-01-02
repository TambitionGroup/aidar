// SCR-AGENDA: the confirmed entries of a range of days, what overlaps, how far each day is verified, and apart from them
// what is only proposed and what waits for others (UX 16.1; ACT-02, ACT-03, ACT-10, BOX-04, NUM-02).
import type { ReactNode } from "react";
import { DayStrip } from "../day-strip.tsx";
import { addDays, dayOf, formatDate, formatNear, formatTime, zoneName } from "../format.ts";
import { Chip, Choice, Link, Note, Panel, Table, useAnswer, useApp } from "../parts.tsx";
import {
  AGENDA_DAYS,
  type AgendaDays,
  agendaPath,
  attentionPath,
  briefPath,
  itemPath,
  proposalPath,
  taskPath,
  tasksPath,
} from "../route.ts";
import { navigate } from "../router.ts";
import { SaidThrough } from "../row.tsx";
import { Button, Refusal, Said } from "../sheet.tsx";
import { useStep } from "../step.ts";
import { SURFACES } from "../surfaces.ts";
import type { Agenda, AgendaDay, AgendaEntry, SameAppointmentInput, SameReceipt, Tasks } from "../types.ts";
import { Answered } from "./answered.tsx";
import { EmptiedPanels } from "./emptied.tsx";

type Data = Agenda["data"];

export function AgendaScreen({ days }: { days: AgendaDays }) {
  const { text, place } = useApp();
  const { t } = text;
  const question = { path: `/api/v1/agenda?from=${place.today}&to=${addDays(place.today, days - 1)}` };
  const answer = useAnswer<Agenda>(question);
  // A join drops both questions, also when the days were changed in between, so the receipt stands above the days.
  const join = useStep<SameReceipt>(question);
  return (
    <Answered
      answer={answer}
      tab="/agenda"
      title={t("agenda")}
      back="/"
      head={({ as_of }) => ({
        sub: t("ag_sub", {
          day: formatDate(place.today, place.zone, place.locale),
          zone: zoneName(as_of, place.zone),
          time: formatTime(as_of, place.zone, place.locale),
        }),
      })}
      above={
        <Choice
          label={t("ag_range")}
          options={AGENDA_DAYS.map((one) => ({ value: `${one}`, name: t(`ag_${one}`) }))}
          value={`${days}`}
          choose={(chosen) => {
            join.clear();
            navigate(agendaPath(Number(chosen) as AgendaDays), { replace: true });
          }}
        />
      }
    >
      {({ data, as_of }) => (
        <>
          {join.receipt && <Said>{t(join.receipt.answer === "same" ? "ag_same_done" : "ag_different_done")}</Said>}
          {join.refused && <Refusal refused={join.refused} />}
          <EmptiedPanels rows={data.calendar_emptied} shown={question} />
          <Same entries={data.entries} {...join} />
          {data.entries.some(({ conflicts }) => conflicts.length > 0) && <Note>{t("ag_overlap_note")}</Note>}
          {data.more && <Note>{t("ag_more")}</Note>}
          {days > 1 && <PerDay days={data.days} bars={days === 7} />}
          {data.days
            .filter(({ date }) => days === 1 || data.entries.some((entry) => stands(entry, date, place.zone)))
            .map((day) => (
              <Day key={day.date} day={day} data={data} now={as_of} />
            ))}
          <Proposed rows={data.proposed} />
          {data.dated.length > 0 && <Dated rows={data.dated} />}
          <Panel title={t("ag_tasks")}>
            <p>{t("ag_tasks_line", { open: data.open_items, due: data.due_30 })}</p>
            <div className="actions">
              <Link className="button" to={tasksPath()}>
                {t("ag_tasks")}
              </Link>
              <Link className="button" to={attentionPath("open_undated")}>
                {t("ag_undated")}
              </Link>
              <Link className="button" to={SURFACES.proposals.path}>
                {t("s_proposals")}
              </Link>
            </div>
          </Panel>
          <WaitingOn />
          <Calendars rows={data.calendars} />
        </>
      )}
    </Answered>
  );
}

/** The first and the last day of an entry. One that ends at midnight does not reach into the next day. */
function stretch({ all_day, start, end }: AgendaEntry, zone: string): [string, string] | null {
  if (all_day) return [all_day.first, all_day.last];
  if (!start) return null;
  const first = dayOf(start, zone);
  const lasts = end !== null && Date.parse(end) > Date.parse(start);
  return [first, lasts ? dayOf(new Date(Date.parse(end) - 1).toISOString(), zone) : first];
}
function stands(entry: AgendaEntry, day: string, zone: string): boolean {
  const days = stretch(entry, zone);
  return days !== null && days[0] <= day && day <= days[1];
}

function useAgendaWords() {
  const { text, place } = useApp();
  const { t } = text;
  const clock = (instant: string) => formatTime(instant, place.zone, place.locale);
  const day = (value: string) => {
    const own = dayOf(value, place.zone);
    return formatDate(own, place.zone, place.locale, own.slice(0, 4) !== place.today.slice(0, 4));
  };
  return {
    clock,
    day,
    /** The day with the time, when there is one. */
    when: (value: string) => (value.length === 10 ? day(value) : `${day(value)} ${clock(value)}`),
    verified: ({ verified, verified_at }: AgendaDay): string => {
      const when = verified_at && formatNear(verified_at, place);
      if (verified) return when ? t("ag_read_at", { when }) : "";
      return when ? t("ag_read_until", { when }) : t("ag_never_read");
    },
  };
}

function NotVerified({ day }: { day: AgendaDay }) {
  const { t } = useApp().text;
  const { verified } = useAgendaWords();
  return (
    <>
      <Chip tone="unknown" bare>
        {t("ag_not_verified")}
      </Chip>{" "}
      <small>{verified(day)}</small>
    </>
  );
}

function Day({ day, data, now }: { day: AgendaDay; data: Data; now: string }) {
  const { text, place } = useApp();
  const { t } = text;
  const words = useAgendaWords();
  const entries = data.entries.filter((entry) => stands(entry, day.date, place.zone));
  const name = words.day(day.date);
  const today = day.date === place.today;
  return (
    <Panel
      title={today ? `${t("today")} · ${name}` : name}
      aside={day.entries > 0 && t(day.entries === 1 ? "ag_count_one" : "ag_count", { count: day.entries })}
    >
      {today && (
        <DayStrip
          rows={entries.map(({ occurrence_id: id, start, end }) => ({ id, starts_at: start, ends_at: end }))}
          now={now}
        />
      )}
      {entries.length > 0 && (
        <Table
          label={name}
          columns={[
            { head: t("time"), width: 27 },
            { head: t("event"), width: 50 },
            { head: t("ag_calendar"), width: 23 },
          ]}
          rows={entries.map((entry) => ({
            id: entry.occurrence_id,
            cells: [
              <Hours key="time" entry={entry} day={day.date} />,
              <What key="event" entry={entry} />,
              entry.calendar?.alias ?? t("ag_aidar_only"),
            ],
          }))}
        />
      )}
      {!day.verified ? (
        <p>
          <NotVerified day={day} />
        </p>
      ) : (
        <p>
          {day.entries === 0 && <b>{t("ag_free")}</b>} <small>{words.verified(day)}</small>
        </p>
      )}
    </Panel>
  );
}

function Hours({ entry: { start, end, zone, all_day }, day }: { entry: AgendaEntry; day: string }) {
  const { text, place } = useApp();
  const { t } = text;
  const words = useAgendaWords();
  if (all_day)
    return all_day.first === all_day.last
      ? t("ag_all_day")
      : t("ag_all_days", { from: words.day(all_day.first), to: words.day(all_day.last) });
  if (!start) return "–";
  // A time of another day is named with its day.
  const near = (instant: string) =>
    dayOf(instant, place.zone) === day ? words.clock(instant) : `${words.day(instant)} ${words.clock(instant)}`;
  return (
    <>
      {end ? t("time_to", { from: near(start), to: near(end) }) : near(start)}
      {zone && (
        <small className="block">
          {t("ag_zone", { time: formatTime(start, zone, place.locale), zone: zoneName(start, zone) })}
        </small>
      )}
    </>
  );
}

function What({ entry }: { entry: AgendaEntry }) {
  const { text } = useApp();
  const { t } = text;
  const { clock, when } = useAgendaWords();
  const { occurrence_id: id, earlier } = entry;
  const was = earlier && (earlier.start ?? earlier.on);
  const line = (key: string, words: ReactNode) => (
    <span key={key} className="block said">
      {words}
    </span>
  );
  return (
    <>
      <Link className="more" to={itemPath(id)} from="agenda_today">
        {text.title(entry.title)}
      </Link>{" "}
      {entry.place && <small className="block">{entry.place}</small>} <SaidThrough client={entry.said_through} />{" "}
      {entry.response === "not_answered" &&
        line(
          "response",
          <Chip tone="waiting" bare>
            {t("ag_not_answered")}
          </Chip>,
        )}
      {entry.tentative &&
        line(
          "tentative",
          <Chip tone="unknown" bare>
            {t("ag_tentative")}
          </Chip>,
        )}
      {entry.not_seen &&
        line(
          "seen",
          <Chip tone="stale" bare>
            {entry.last_read_at ? t("ag_not_seen", { time: clock(entry.last_read_at) }) : t("ag_not_seen_plain")}
          </Chip>,
        )}
      {entry.not_at_provider &&
        line(
          "provider",
          <Chip tone="pending" bare>
            {t("dif_on_way")}
          </Chip>,
        )}
      {was && line("earlier", <small>{t("ag_earlier", { value: when(was) })}</small>)}
      {entry.conflicts.map((other) =>
        line(
          other.occurrence_id,
          <span className="tone-due">
            {t(other.minutes === 1 ? "ag_overlaps_one" : "ag_overlaps", {
              title: text.title(other.title),
              minutes: other.minutes,
              from: clock(other.from),
              to: clock(other.to),
            })}
          </span>,
        ),
      )}
      {entry.difference_open &&
        line(
          "differs",
          <>
            <small className="block">{t("ag_both_mean")}</small>{" "}
            <Link className="more" to={itemPath(id)} from="agenda_today">
              {t("ag_both")}
            </Link>
          </>,
        )}
      {entry.meeting_brief &&
        line(
          "brief",
          <Link className="more" to={briefPath(id)} from="agenda_today">
            {t("ag_prepare")}
          </Link>,
        )}
    </>
  );
}

/** One question for each pair, put to the entry that the calendar made. Nothing is joined by itself. */
function Same({ entries, off, act }: { entries: AgendaEntry[] } & Pick<ReturnType<typeof useStep>, "off" | "act">) {
  const { text } = useApp();
  const { t } = text;
  const { when } = useAgendaWords();
  const asked = new Set<string>();
  const pairs = [...entries]
    .sort((a, b) => Number(a.calendar === null) - Number(b.calendar === null))
    .flatMap((entry) => {
      const { occurrence_id: id, same_as } = entry;
      if (!same_as || asked.has(`${same_as.id} ${id}`)) return [];
      asked.add(`${id} ${same_as.id}`);
      return [{ entry, other: same_as }];
    });
  return pairs.map(({ entry, other }) => {
    const { occurrence_id: id, row_version: event_version, calendar } = entry;
    const at = entry.start ?? entry.all_day?.first;
    const give = (answer: SameAppointmentInput["answer"]) => {
      const body: SameAppointmentInput = { answer, other: other.id, event_version, other_version: other.row_version };
      void act(`/api/v1/events/${encodeURIComponent(id)}/same`, body);
    };
    return (
      <section key={`${id} ${other.id}`} className="panel lead">
        <h2>{t("ag_same", { title: text.title(other.title) })}</h2>
        <p>{[text.title(entry.title), at && when(at), calendar?.alias].filter(Boolean).join(" · ")}</p>
        <p>{t("ag_same_stay")}</p>
        <div className="actions">
          <Button words={t("ag_same_yes")} off={off} press={() => give("same")} />
          <Button words={t("ag_same_no")} off={off} press={() => give("different")} />
          <Link className="button" to={itemPath(other.id)} from="agenda_today">
            {t("ag_same_other")}
          </Link>
        </div>
      </section>
    );
  });
}

function PerDay({ days, bars }: { days: AgendaDay[]; bars: boolean }) {
  const { t } = useApp().text;
  const { day, verified } = useAgendaWords();
  const largest = Math.max(...days.map(({ entries }) => entries), 1);
  const unsure = days.some((one) => !one.verified);
  // No zero stands for a day that nobody has read.
  const figure = (one: AgendaDay) => (one.entries === 0 && !one.verified ? "–" : `${one.entries}`);
  return (
    <Panel title={t("ag_days")}>
      {bars && (
        <>
          <div
            className="bars"
            role="img"
            aria-label={t("ag_days_said", { said: days.map((one) => `${day(one.date)} ${figure(one)}`).join(", ") })}
          >
            {days.map((one) => (
              <div key={one.date} className="bar">
                <span>{day(one.date)}</span>
                <span className="bar-track">
                  <i
                    className={one.verified || one.entries === 0 ? "bar-fill" : "bar-fill hatched"}
                    style={{ width: `${(one.entries / largest) * 100}%` }}
                  />
                </span>
                <span className="bar-value">{figure(one)}</span>
              </div>
            ))}
          </div>
          <ul className="legend">
            <li>
              <i className="swatch series" /> {t("legend_event")}
            </li>
            {unsure && (
              <li>
                <i className="swatch hatched" /> {t("ag_not_verified")}
              </li>
            )}
          </ul>
        </>
      )}
      <Table
        label={t("ag_days")}
        columns={[
          { head: t("ag_day"), width: 30 },
          { head: t("ag_events"), width: 25 },
          { head: t("ag_read"), width: 45 },
        ]}
        rows={days.map((one) => ({
          id: one.date,
          cells: [
            day(one.date),
            one.entries === 0 && one.verified ? t("ag_free") : figure(one),
            one.verified ? verified(one) : <NotVerified key="read" day={one} />,
          ],
        }))}
      />
    </Panel>
  );
}

function Proposed({ rows }: { rows: Data["proposed"] }) {
  const { text } = useApp();
  const { t } = text;
  const { day, when } = useAgendaWords();
  if (rows.length === 0) return null;
  return (
    <section className="panel proposed" aria-label={t("ag_proposed")}>
      <ul>
        {rows.map(({ proposal, title, start, on, source_alias, drops_at }) => {
          const at = start ?? on;
          return (
            <li key={proposal}>
              <Chip tone="suggestion">{t("ag_proposed")}</Chip>{" "}
              <strong className="block">
                <Link className="more" to={proposalPath(proposal)}>
                  {text.title(title)}
                </Link>
              </strong>{" "}
              {[at && when(at), source_alias].filter(Boolean).join(" · ")}
              {drops_at && <small className="block">{t("ag_drops", { day: day(drops_at) })}</small>}
            </li>
          );
        })}
      </ul>
      <Note>{t("ag_proposed_note")}</Note>
    </section>
  );
}

function Dated({ rows }: { rows: Data["dated"] }) {
  const { text } = useApp();
  const { t } = text;
  const { day } = useAgendaWords();
  return (
    <Panel title={t("ag_dated")}>
      <Table
        label={t("ag_dated")}
        columns={[
          { head: t("ag_dated_item"), width: 64 },
          { head: t("ag_dated_due"), width: 36 },
        ]}
        rows={rows.map(({ id, title, type, due_on, said_through }) => ({
          id,
          cells: [
            <>
              <Link className="more" to={taskPath(id)}>
                {text.title(title)}
              </Link>{" "}
              {type && <small>{t(`date_type_${type}`)}</small>} <SaidThrough client={said_through} />
            </>,
            day(due_on),
          ],
        }))}
      />
    </Panel>
  );
}

function WaitingOn() {
  const { text } = useApp();
  const { t } = text;
  const { day } = useAgendaWords();
  const { value, failure } = useAnswer<Tasks>({ path: "/api/v1/tasks?group=waiting" });
  if (!value)
    return (
      failure && (
        <Panel title={t("ag_waiting")}>
          <p>{t("failed_title")}</p>
        </Panel>
      )
    );
  const { rows, numbers } = value.data;
  return (
    <Panel
      title={t("ag_waiting")}
      aside={
        numbers.waiting > 0 && (
          <Link className="more" to={tasksPath("waiting")}>
            {t("ag_waiting_all")} {numbers.waiting}
          </Link>
        )
      }
    >
      {rows.length === 0 ? (
        <p>{t("ag_waiting_none")}</p>
      ) : (
        <Table
          label={t("ag_waiting")}
          columns={[
            { head: t("ag_dated_item"), width: 40 },
            { head: t("ag_waiting_on"), width: 32 },
            { head: t("ag_waiting_next"), width: 28 },
          ]}
          rows={rows.slice(0, WAITING).map((row) => ({
            id: row.id,
            cells: [
              <Link key="item" className="more" to={taskPath(row.id)}>
                {text.title(row.title)}
              </Link>,
              <>
                {row.waiting?.on ?? t("task_unnamed")}{" "}
                {row.waiting?.since && (
                  <small className="block">{t("task_since", { day: day(row.waiting.since) })}</small>
                )}
              </>,
              row.waiting?.next_review_on ? day(row.waiting.next_review_on) : "–",
            ],
          }))}
        />
      )}
    </Panel>
  );
}
/** So many stand here. The link above them opens all. */
const WAITING = 5;

function Calendars({ rows }: { rows: Data["calendars"] }) {
  const { text, place } = useApp();
  const { t } = text;
  const { day } = useAgendaWords();
  if (rows.length === 0) return <Note>{t("ag_no_calendar")}</Note>;
  return (
    <Panel title={t("ag_calendars")}>
      <Table
        label={t("ag_calendars")}
        columns={[
          { head: t("ag_calendar"), width: 40 },
          { head: t("ag_read"), width: 30 },
          { head: t("ag_through"), width: 30 },
        ]}
        rows={rows.map(({ source, alias, last_read_at, through }) => ({
          id: source,
          cells: [
            alias,
            last_read_at ? formatNear(last_read_at, place) : t("ag_never_read"),
            through ? day(through) : "–",
          ],
        }))}
      />
    </Panel>
  );
}
