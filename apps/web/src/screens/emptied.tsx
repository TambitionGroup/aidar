// Many entries are gone from a calendar or a task list at once. Aidar cancels nothing until the person has said whether
// they removed them (UX 16.1, 21.4; ACT-02, REL-05).
import { useState } from "react";
import type { FailureCode } from "../api.ts";
import { formatDate, formatDay } from "../format.ts";
import { Icon } from "../icons.tsx";
import { Choice, Link, Note, useApp } from "../parts.tsx";
import { agendaPath } from "../route.ts";
import { Button, Said, Sheet } from "../sheet.tsx";
import type { Question } from "../store.ts";
import type { Agenda, CloseExceptionInput, ExceptionReceipt } from "../types.ts";

type Row = NonNullable<Agenda["data"]["calendar_emptied"]>[number];
const wordsOf = ({ kind }: { kind: string }) => (kind === "tasks" ? "empt" : "emp");

/** The question above the days of the agenda, with what was there before and what the last reading held. */
export function EmptiedPanels({ rows = [], shown }: { rows: Row[] | undefined; shown: Question }) {
  const { state, text, place } = useApp();
  const { t } = text;
  const [open, setOpen] = useState<Row | null>(null);
  const [done, setDone] = useState(false);
  const day = (on: string) => formatDate(on, place.zone, place.locale, on.slice(0, 4) !== place.today.slice(0, 4));
  return (
    <>
      {done && <Said>{t("emp_done")}</Said>}
      {rows.map((row) => {
        const { exception, alias: name, held, listed, from, until, read_at } = row;
        const words = wordsOf(row);
        return (
          <section key={exception} className="panel lead">
            <h2>{t(`${words}_title`)}</h2>
            <p>
              {t(listed === 0 ? `${words}_had_none` : `${words}_had`, {
                ...{ name, held, listed, when: formatDay(read_at, place) },
                ...{ from: from ? day(from) : "", until: until ? day(until) : "" },
              })}
            </p>
            <div className="actions">
              <Button
                words={t("emp_say")}
                off={!state.online}
                press={() => {
                  setDone(false);
                  setOpen(row);
                }}
              />
            </div>
          </section>
        );
      })}
      {open && (
        <EmptiedSheet
          line={{
            ...{ id: open.exception, row_version: open.row_version, alias: open.alias },
            ...{ kind: open.kind, entries: open.would_end },
          }}
          changed={rows.some((row) => row.exception === open.exception && row.row_version !== open.row_version)}
          shown={shown}
          onEnd={(answered) => {
            setOpen(null);
            setDone(answered);
          }}
        />
      )}
    </>
  );
}

/** In the list behind a count: the way to the question. */
export function EmptiedLines({ rows }: { rows: Row[] | undefined }) {
  const { t } = useApp().text;
  return rows?.map((row) => (
    <Link key={row.exception} className="line tone-failed" to={agendaPath()}>
      <Icon name="failed" size={16} />
      <span>{t(`${wordsOf(row)}_line`, { name: row.alias })}</span>
      <Icon name="chevron" size={14} />
    </Link>
  ));
}

const EMPTIED = ["removed_there", "reading_wrong"] as const;
/** The part of an exception that the question is about. Without `entries` the number was not stored. */
export type Emptied = {
  id: string;
  row_version: number;
  alias: string | null;
  kind: string;
  entries: number | null;
};
type EmptiedProps = { line: Emptied; changed: boolean; shown: Question; onEnd: (answered: boolean) => void };
/** Many entries are gone from a calendar at once. The person says whether that is so (UX 16.1). The answer is about the
 * number that stands here, so this sheet keeps the line that was opened and takes no answer once the line has changed. */
export function EmptiedSheet({ line, changed, shown, onEnd }: EmptiedProps) {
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
  const words = wordsOf(line);
  return (
    <Sheet title={t(`${words}_title`)} onSubmit={save} onClose={() => onEnd(false)}>
      <p>
        {line.alias && <strong className="block">{line.alias}</strong>}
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
