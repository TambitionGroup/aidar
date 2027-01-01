// SCR-DETAIL/case: a case with its entries, and its closing (UX 16.7). Only a person closes a case, and closing it ends no
// open item.
import { type FormEvent, type ReactNode, useState } from "react";
import { type Part, useDraft } from "../draft.ts";
import { formatDate, formatShort } from "../format.ts";
import { recordPath } from "../opens.ts";
import { Chip, Choice, Link, Note, Panel, Table, useApp } from "../parts.tsx";
import { Button, Field, Problem, Refusal, type Refused, Said, Sheet, useUnsent } from "../sheet.tsx";
import { useStep } from "../step.ts";
import type { Question } from "../store.ts";
import type { CaseDetail, CaseReceipt, ChangeCaseInput } from "../types.ts";
import { AddRecord } from "./add-record.tsx";
import { CaseItems } from "./case-items.tsx";
import { type Ask, Taught } from "./taught.tsx";

type Step = ChangeCaseInput extends infer One ? (One extends unknown ? Omit<One, "expected_version"> : never) : never;
type Closing = NonNullable<CaseDetail["closed"]>;
const RESULTS = ["reached", "partly", "not_reached", "given_up"] as const;

function useDay() {
  const { place } = useApp();
  return (day: string, year = true) => formatDate(day, place.zone, place.locale, year);
}
/** "Case · open since Tue 2 Feb 2027 · version 4" */
export function CaseLine({ one: { state, opened_on, closed }, version }: { one: CaseDetail; version: number }) {
  const { t } = useApp().text;
  const day = useDay();
  if (state === "closed" && closed) return t("case_closed_on", { day: day(closed.on), version });
  if (state === "withdrawn") return t("case_withdrawn_version", { version });
  return opened_on ? t("case_open_since", { day: day(opened_on), version }) : t("case_open_version", { version });
}

/** What a person enters on the page of a case. */
const IN_CASE = ["event", "decision", "review", "experience", "deadline", "expense"] as const;
type Props = { id: string; title: string; version: number; one: CaseDetail; shown: Question };
export function CaseParts({ id, title, version, one, shown }: Props) {
  const { t } = useApp().text;
  const [open, setOpen] = useState<"close" | "correct" | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const { off, receipt, refused, clear, act: send } = useStep<CaseReceipt>(shown);
  async function act(step: Step): Promise<void> {
    const path = `/api/v1/records/case/${encodeURIComponent(id)}/versions`;
    const done = await send(path, { ...step, expected_version: version });
    if (!done) return;
    // Only the form that was sent is done. One that was opened meanwhile stays.
    setOpen((now) => (now === open ? null : now));
    if (done.disposition === "reopened") setAsk(null);
    else if (done.experience) setAsk(done.disposition === "corrected" ? "changed" : "closed_again");
    else setAsk(done.disposition === "closed" ? "first" : null);
  }
  const why = refused && <Refusing refused={refused} />;
  const show = (form: typeof open) => {
    setOpen(form);
    clear();
  };
  const form = { one, act, off, refused: why, close: () => show(null) };
  const closing = open === "close" && one.steps.close;
  const correcting = open === "correct" && one.steps.correct;
  return (
    <>
      {receipt && <Said>{t(`case_done_${receipt.disposition}`)}</Said>}
      {!closing && !correcting && why}
      {one.closed && (
        <Panel title={t("case_how_closed")}>
          <Closed closed={one.closed} />
          <div className="actions">
            {one.steps.correct && <Button words={t("correct")} press={() => show("correct")} />}
            {one.steps.reopen && <Button words={t("case_reopen")} off={off} press={() => act({ action: "reopen" })} />}
          </div>
          <Note>{t("case_outcome_note")}</Note>
          {one.steps.reopen && <Note>{t("case_reopen_note")}</Note>}
        </Panel>
      )}
      <Taught {...{ id, one, shown, ask }} answered={() => setAsk(null)} />
      <Entries one={one} />
      {one.state === "open" && (
        <AddRecord words={t("rec_add_case")} start={{ field: "case", id, title, kinds: IN_CASE }} shown={shown} />
      )}
      {closing ? (
        <CloseForm {...form} />
      ) : (
        <Panel title={t("case_still_open")}>
          <CaseItems items={one.open_items} />
          {one.steps.close && (
            <>
              <div className="actions">
                <Button words={t("case_close")} press={() => show("close")} />
              </div>
              <Note>{t("case_close_sub")}</Note>
            </>
          )}
        </Panel>
      )}
      {correcting && one.closed && <CorrectSheet {...form} closed={one.closed} version={version} />}
    </>
  );
}
function Refusing({ refused }: { refused: Refused }) {
  const { t } = useApp().text;
  const { because } = refused.current as { because?: string };
  return <Refusal refused={refused}>{because === "open_items" && t("case_no_new")}</Refusal>;
}

const TONE = { open: "plain", closed: "ok", withdrawn: "unknown" } as const;
function Entries({ one }: { one: CaseDetail }) {
  const { text, place } = useApp();
  const { t } = text;
  return (
    <Panel
      title={t("case_one")}
      aside={
        <Chip tone={TONE[one.state]} bare>
          {t(`case_s_${one.state}`)}
        </Chip>
      }
    >
      {one.entries.length === 0 ? (
        <p>{t("case_no_entries")}</p>
      ) : (
        <>
          <Table
            label={t("case_one")}
            columns={[
              { head: t("case_entry"), width: 46 },
              { head: t("case_part"), width: 28 },
              { head: t("case_date"), width: 26 },
            ]}
            rows={one.entries.map(({ id, kind, part, title, on, late }) => {
              const way = recordPath({ kind, id });
              return {
                id,
                cells: [
                  <>
                    {way ? (
                      <Link className="more" to={way}>
                        {text.title(title)}
                      </Link>
                    ) : (
                      text.title(title)
                    )}{" "}
                    {late && <small className="block">{t("case_late")}</small>}
                  </>,
                  t(`part_${part}`),
                  on ? formatShort(on, place.locale) : "–",
                ],
              };
            })}
          />
          <Note>{t("case_part_note")}</Note>
        </>
      )}
    </Panel>
  );
}

function Closed({ closed: { on, result, outcome } }: { closed: Closing }) {
  const { t } = useApp().text;
  const day = useDay();
  return (
    <dl className="pairs">
      <div>
        <dt>{t("case_closed_day")}</dt>
        <dd>{day(on)}</dd>
      </div>
      <div>
        <dt>{t("case_result")}</dt>
        <dd>{t(`result_${result}`)}</dd>
      </div>
      <div>
        <dt>{t("case_outcome")}</dt>
        <dd>{outcome}</dd>
      </div>
    </dl>
  );
}

type FormProps = {
  one: CaseDetail;
  act: (step: Step) => Promise<void>;
  off: boolean;
  refused: ReactNode;
  close: () => void;
};
type Typed = { closed_on: string; result: string; outcome: string };
/** What keeps a closing from being sent, in words. */
function useProblem(opened_on: string | null) {
  const { text, place } = useApp();
  const { t } = text;
  const day = useDay();
  return ({ closed_on, result, outcome }: Typed): string | null => {
    if (!closed_on) return t("task_give_day");
    if (closed_on > place.today) return t("case_ahead");
    if (opened_on && closed_on < opened_on) return t("case_before_start", { day: day(opened_on) });
    if (!result) return t("case_choose_result");
    return outcome.trim() ? null : t("pro_give", { field: t("f_outcome") });
  };
}
type Put = (name: keyof Typed) => (value: string) => void;
function ClosingFields({ typed, put }: { typed: Typed; put: Put }) {
  const { text, place } = useApp();
  const { t } = text;
  return (
    <>
      <Field
        label={t("case_closed_day")}
        type="date"
        max={place.today}
        value={typed.closed_on}
        onChange={put("closed_on")}
      />
      <div className="field wide">
        <span className="label" aria-hidden="true">
          {t("case_result")}
        </span>
        <Choice
          label={t("case_result")}
          options={RESULTS.map((value) => ({ value, name: t(`result_${value}`) }))}
          value={typed.result as (typeof RESULTS)[number]}
          choose={put("result")}
        />
      </div>
      <Field label={t("case_outcome")} value={typed.outcome} onChange={put("outcome")} long />
    </>
  );
}

/** Nothing is chosen at the start but the day, and every open item stands above the button. */
function CloseForm({ one, act, off, refused, close }: FormProps) {
  const { text, place } = useApp();
  const { t } = text;
  const [typed, setTyped] = useState<Typed>({ closed_on: place.today, result: "", outcome: "" });
  const [problem, setProblem] = useState<string | null>(null);
  const problemOf = useProblem(one.opened_on);
  useUnsent(typed.result !== "" || typed.outcome !== "" || typed.closed_on !== place.today);
  const save = (event: FormEvent) => {
    event.preventDefault();
    const found = problemOf(typed);
    setProblem(found);
    if (found) return;
    void act({
      ...{ action: "close", closed_on: typed.closed_on, result: typed.result as Closing["result"] },
      ...{ outcome: typed.outcome.trim(), open_items_seen: one.open_items.map(({ id }) => id) },
    });
  };
  return (
    <Panel title={t("case_close")}>
      <form className="fields" noValidate onSubmit={save}>
        <ClosingFields typed={typed} put={(name) => (value) => setTyped((last) => ({ ...last, [name]: value }))} />
        <h3>{t("case_still_open")}</h3>
        <CaseItems items={one.open_items} />
        {problem ? <Problem>{problem}</Problem> : refused}
        <div className="actions">
          <button type="submit" className="button primary" aria-disabled={off || undefined}>
            {t("case_close")}
          </button>
          <Button words={t("case_keep_open")} press={close} />
        </div>
      </form>
      <Note>{t("case_outcome_note")}</Note>
    </Panel>
  );
}

const PARTS: readonly Part[] = [["closed_on"], ["result"], ["outcome"]];
const LABELS = { closed_on: "f_closed_on", result: "f_result", outcome: "f_outcome" } as const;
type CorrectProps = FormProps & { closed: Closing; version: number };
function CorrectSheet({ one, closed, version, act, off, refused, close }: CorrectProps) {
  const { t } = useApp().text;
  const now = { closed_on: closed.on, result: closed.result, outcome: closed.outcome };
  const { form, put, typed, clash } = useDraft(version, now, PARTS);
  const [problem, setProblem] = useState<string | null>(null);
  const problemOf = useProblem(one.opened_on);
  const filled = form as Typed;
  const save = () => {
    const changes = {
      ...(typed("closed_on") && { closed_on: filled.closed_on }),
      ...(typed("result") && { result: filled.result as Closing["result"] }),
      ...(typed("outcome") && { outcome: filled.outcome.trim() }),
    };
    const found = problemOf(filled) ?? (Object.keys(changes).length === 0 ? t("task_unchanged") : null);
    setProblem(found);
    if (!found) void act({ action: "correct", changes });
  };
  const again = clash.map((name) => t(LABELS[name as keyof typeof LABELS])).join(", ");
  return (
    <Sheet title={t("case_correct_closing")} onSubmit={save} onClose={close}>
      <ClosingFields typed={filled} put={put} />
      {problem ? <Problem>{problem}</Problem> : refused}
      {again && <Problem>{t("draft_clash", { fields: again })}</Problem>}
      <div className="actions">
        <button type="submit" className="button primary" aria-disabled={off || undefined}>
          {t("save")}
        </button>
      </div>
    </Sheet>
  );
}
