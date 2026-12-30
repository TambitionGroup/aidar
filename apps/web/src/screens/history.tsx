// SCR-HISTORY: one fact on two clocks, when it applies and when Aidar learned it (UX 18.3).
import { type CSSProperties, useId } from "react";
import { type Chart, twoClocks } from "../clocks.ts";
import { addDays, dayOf, endOfDay, formatShort, instantOf } from "../format.ts";
import { useSay } from "../lines.tsx";
import { Chip, Note, Panel, Table, type Tone, useAnswer, useApp } from "../parts.tsx";
import { historyPath, wikiPath } from "../route.ts";
import { navigate } from "../router.ts";
import type { HistoryAnswer } from "../types.ts";
import { Answered } from "./answered.tsx";

type History = HistoryAnswer["data"];
type Asked = { on: string | null; known: string | null };
/** One question of the person with the answer of the service. The number stands in the chart and in the table. */
type Question = { no: number; on: string; known: string | null; answer: History };
const PATH = "/api/v1/knowledge/history";
const COLOURS = 3; // the values that have a colour of their own. Further values have an outline only.

function useAnswerText() {
  const { t } = useApp().text;
  return ({ answer_state, value, values }: History): string => {
    if (answer_state === "resolved")
      return value?.text ?? values?.map(({ text }) => text).join(", ") ?? t("not_recorded");
    return t(answer_state);
  };
}

function Choice({
  fact,
  asked,
  decided,
}: {
  fact: Parameters<typeof historyPath>[0];
  asked: Asked;
  decided: string | null;
}) {
  const { text, place } = useApp();
  const { t } = text;
  const [onId, knownId] = [useId(), useId()];
  const { on, known } = asked;
  const ask = (on: string | null, known: string | null) => navigate(historyPath(fact, on, known), { replace: true });
  const day = on ?? place.today;
  const earlier = known ?? addDays(decided ? dayOf(decided, place.zone) : place.today, decided ? -1 : 0);
  const modes = [
    { key: "current", active: !on && !known, open: () => ask(null, null) },
    { key: "effective_on", active: on !== null && !known, open: () => ask(day, null) },
    { key: "known_then", active: known !== null, open: () => ask(day, earlier) },
  ] as const;
  return (
    <section className="panel" aria-label={t("which_clocks")}>
      <fieldset className="choice" aria-label={t("which_clocks")}>
        {modes.map(({ key, active, open }) => (
          <button key={key} type="button" aria-pressed={active} onClick={open}>
            {t(key)}
          </button>
        ))}
      </fieldset>
      {(on || known) && (
        <div className="field-pair">
          <div className="field">
            <label htmlFor={onId}>{t("effective_on")}</label>
            <input
              id={onId}
              type="date"
              value={day}
              onChange={({ target }) => target.value && ask(target.value, known)}
            />
          </div>
          {known && (
            <div className="field">
              <label htmlFor={knownId}>{t("known_on")}</label>
              <input
                id={knownId}
                type="date"
                value={known}
                max={place.today}
                onChange={({ target }) => target.value && ask(day, target.value)}
              />
            </div>
          )}
        </div>
      )}
    </section>
  );
}

const STATE_TONE: Record<Exclude<History["answer_state"], "resolved">, Tone> = {
  ...{ not_recorded: "unknown", indeterminate: "unknown", conflicting: "partial" },
};
function Answer({ asked, answer, today }: { asked: Asked; answer: History; today: History | undefined }) {
  const { t } = useApp().text;
  const say = useSay();
  const words = useAnswerText();
  const { answer_state: state, known, effective } = answer;
  const [on, then] = [asked.on ? say.day(asked.on) : t("today_inline"), asked.known && say.day(asked.known)];
  const value = words(answer);
  const earlier = asked.known !== null && known?.superseded_at != null;
  const sentences = [
    then ? t("knew_then", { known: then, day: on }) : t("knows_now", { day: on }),
    then && today && (words(today) === value ? t("same_today") : t("other_today", { value: words(today) })),
    state === "resolved" && effective && t("applies", { period: say.period(effective) }),
  ];
  return (
    <section className="panel lead" aria-live="polite">
      <div className="lead-top">
        {state !== "resolved" ? (
          <Chip tone={STATE_TONE[state]}>{t(state)}</Chip>
        ) : (
          <Chip tone={earlier ? "stale" : "ok"}>{t(earlier ? "earlier_knowledge" : "current_knowledge")}</Chip>
        )}
      </div>
      <h2>{value}</h2>
      <p>{sentences.filter(Boolean).join(" ")}</p>
    </section>
  );
}

const placeOf = (left: number, right: number): CSSProperties => ({
  left: `${left * 100}%`,
  width: `${(right - left) * 100}%`,
});
function TwoClocks({ chart, questions }: { chart: Chart; questions: Question[] }) {
  const { text, place } = useApp();
  const { t } = text;
  const say = useSay();
  const { rows, values, first, share } = chart;
  const end = (known: string) => Date.parse(endOfDay(known, place.zone));
  const rowName = ({ from, to }: Chart["rows"][number]) =>
    to ? t("known_both", { from: say.day(from), to: say.day(to) }) : t("known_from", { from: say.day(from) });
  const said = rows.map((row) => {
    const held = row.segments.map((segment) =>
      t("value_period", { value: segment.text, period: say.period({ ...segment, precision: "day" }) }),
    );
    return t("row_said", { row: rowName(row), values: held.join(", ") || t("not_recorded") });
  });
  const marksOf = ({ from, to }: Chart["rows"][number]) =>
    questions.filter(({ known }) => {
      const at = known === null ? Number.POSITIVE_INFINITY : end(known);
      return Date.parse(from) <= at && (to === null || at < Date.parse(to));
    });
  const colour = (value: string) => {
    const at = values.indexOf(value);
    return at < COLOURS ? `value-${at + 1}` : "value-more";
  };
  const days = [
    ...new Set([first, ...rows.flatMap(({ segments }) => segments.map(({ from }) => from ?? first)), place.today]),
  ];
  // A label that would run into the one before it is left out. Its room grows with the text size of the person.
  const room = (0.15 * Number.parseFloat(getComputedStyle(document.documentElement).fontSize)) / 16;
  const ticks: { day: string; late: boolean }[] = [];
  let taken = 0;
  for (const day of days.sort()) {
    const late = share(day) > 0.7;
    if (share(day) - (late ? room : 0) < taken) continue;
    taken = share(day) + (late ? 0 : room);
    ticks.push({ day, late });
  }
  return (
    <Panel title={t("two_clocks")}>
      <div className="clocks" role="img" aria-label={t("clocks_label", { rows: said.join(" ") })}>
        {rows.map((row) => (
          <div key={row.from} className={`clocks-row${marksOf(row).length > 0 ? " asked" : ""}`}>
            <span>{rowName(row)}</span>
            <div className="clocks-track">
              {row.segments.map(({ id, text, from, to }) => (
                <span
                  key={id}
                  className={`clocks-value ${colour(text)}${to === null ? " open-end" : ""}`}
                  style={placeOf(from ? share(from) : 0, to ? share(to) : 1)}
                >
                  <b>{text}</b>
                </span>
              ))}
              {marksOf(row).map(({ no, on }) => (
                <i
                  key={no}
                  className="clocks-mark"
                  style={{ left: `${((share(on) + share(addDays(on, 1))) / 2) * 100}%` }}
                >
                  {no}
                </i>
              ))}
            </div>
          </div>
        ))}
        <div className="clocks-days">
          {ticks.map(({ day, late }) => (
            <span key={day} className={late ? "late" : undefined} style={{ left: `${share(day) * 100}%` }}>
              {formatShort(day, place.locale)}
            </span>
          ))}
        </div>
      </div>
      <ul className="legend">
        {values.map((value) => (
          <li key={value}>
            <i className={`swatch ${colour(value)}`} /> {value}
          </li>
        ))}
        <li>
          <i className="swatch mark" /> {t("legend_question")}
        </li>
      </ul>
      <Note>{t("clocks_note")}</Note>
    </Panel>
  );
}

function Questions({ questions }: { questions: Question[] }) {
  const { text, place } = useApp();
  const { t } = text;
  const say = useSay();
  const words = useAnswerText();
  return (
    <Panel title={t("questions")}>
      <Table
        label={t("questions")}
        columns={[
          { head: t("no"), width: 12 },
          { head: t("effective_on"), width: 28 },
          { head: t("known_on"), width: 30 },
          { head: t("answer"), width: 30 },
        ]}
        rows={questions.map(({ no, on, known, answer }) => ({
          id: `${no}`,
          cells: [
            no,
            say.head(on),
            known ? say.head(known) : say.head(place.today),
            <b key="answer">{words(answer)}</b>,
          ],
        }))}
      />
    </Panel>
  );
}

const TOUCHED = ["earlier_briefs_changed", "calendar_occurrences_moved", "tasks_created", "proposals_created"] as const;
function Kept({ history: { versions = [], effects = [] }, more }: { history: History; more: boolean }) {
  const { t } = useApp().text;
  const say = useSay();
  const [touched] = effects;
  const kind = versions.find(({ change }) => change === "correction" || change === "later_change")?.change;
  return (
    <>
      <Panel title={t("versions_kept")}>
        <Table
          label={t("versions_kept")}
          columns={[
            { head: t("fact_value"), width: 24 },
            { head: t("applies_head"), width: 34 },
            { head: t("known_head"), width: 42 },
          ]}
          rows={versions.map(({ version_id, value, holds, effective, known }) => ({
            id: version_id,
            cells: [
              holds ? value.text : t("no_longer", { value: value.text }),
              say.period(effective).replace(/^./, (letter) => letter.toUpperCase()),
              <>
                {known.superseded_at
                  ? t("span_both", { from: say.day(known.recorded_at), to: say.day(known.superseded_at) })
                  : t("span_from", { from: say.day(known.recorded_at) })}
                <small>{t(known.superseded_at ? "superseded_kept" : "current")}</small>
              </>,
            ],
          }))}
        />
        {more && <Note>{t("versions_more", { count: versions.length })}</Note>}
      </Panel>
      {touched && (
        <Panel title={t("touched")} aside={say.head(touched.decided_at)}>
          <Table
            label={t("touched")}
            columns={[
              { head: t("effect"), width: 70 },
              { head: t("value"), width: 30, right: true },
            ]}
            rows={TOUCHED.map((name) => ({ id: name, cells: [t(name), touched.counts[name]] }))}
          />
        </Panel>
      )}
      {(kind === "correction" || kind === "later_change") && <Note icon="document">{t(`confirmed_${kind}`)}</Note>}
    </>
  );
}

type Props = { id: string; predicate: string } & Asked;
export function HistoryScreen({ id, predicate, on, known }: Props) {
  const { text, place } = useApp();
  const { t } = text;
  const fact = { entity_id: id, predicate };
  const effective = on && { effective_at: instantOf(on, "12:00", place.zone) };
  const body = { ...fact, ...effective, ...(known && { known_at: endOfDay(known, place.zone) }) };
  const answer = useAnswer<HistoryAnswer>({ path: PATH, body });
  // Beside an earlier state of knowledge stands what the same question answers today.
  const present = useAnswer<HistoryAnswer>(known ? { path: PATH, body: { ...fact, ...effective } } : null);
  const today = present.value?.data;
  return (
    <Answered
      answer={answer}
      tab="/knowledge"
      title={t("history_title", { fact: text.word(`fact.${predicate}`) || t("fact") })}
      back={wikiPath(id)}
      head={() => ({ sub: t("history_sub") })}
      above={<Choice fact={fact} asked={{ on, known }} decided={answer.value?.data.effects?.[0]?.decided_at ?? null} />}
    >
      {({ data, next_cursor }) => {
        const day = on ?? place.today;
        const questions: Question[] = [{ no: 1, on: day, known, answer: data }];
        if (today) questions.push({ no: 2, on: day, known: null, answer: today });
        const { versions = [] } = data;
        const chart = next_cursor ? null : twoClocks(versions, place.today, place.zone);
        return (
          <>
            <Answer asked={{ on, known }} answer={data} today={today} />
            {chart && <TwoClocks chart={chart} questions={questions} />}
            <Questions questions={questions} />
            {versions.length > 0 && <Kept history={data} more={next_cursor !== null} />}
          </>
        );
      }}
    </Answered>
  );
}
