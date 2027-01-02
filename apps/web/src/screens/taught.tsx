// What a closed case taught, on the page of the case (UX 16.7). It is what the person says, so nothing confirms it: it
// stands until the person changes or withdraws it.
import { type ReactNode, useState } from "react";
import { useDraft } from "../draft.ts";
import { formatDate, formatShort } from "../format.ts";
import { Note, Panel, Table, useApp } from "../parts.tsx";
import { useProposalWords } from "../proposal-words.ts";
import { RecordFields } from "../record-fields.tsx";
import { recordForm } from "../record-form.ts";
import { usePicked } from "../record-pick.tsx";
import { Button, Field, Problem, Refusal, Said, Sheet } from "../sheet.tsx";
import { useStep } from "../step.ts";
import type { Question } from "../store.ts";
import type { CaseDetail, ExperienceReceipt, ProposedField, RecordReceipt } from "../types.ts";

type Experience = NonNullable<CaseDetail["experience"]>;
type Trigger = NonNullable<Experience["triggers"]>[number];
/** What the page asks after a step of the case. */
export type Ask = "first" | "changed" | "closed_again";
const SAID = ["procedure", "lead_times", "lessons", "warnings"] as const;
const MAX_TRIGGERS = 10;

type Props = { id: string; one: CaseDetail; shown: Question; ask: Ask | null; answered: () => void };
export function Taught({ id, one, shown, ask, answered }: Props) {
  const { t } = useApp().text;
  const [open, setOpen] = useState<"add" | "change" | "withdraw" | null>(null);
  const { off, receipt, refused, clear, act } = useStep<RecordReceipt | ExperienceReceipt>(shown);
  const { experience } = one;
  const { add_experience } = one.steps;
  const show = (form: typeof open) => {
    setOpen(form);
    clear();
  };
  async function send(path: string, body: object): Promise<void> {
    if (!(await act(path, body))) return;
    // Only the form that was sent is done. One that was opened meanwhile stays.
    setOpen((now) => (now === open ? null : now));
    answered();
  }
  const why = refused && <Refusal refused={refused} />;
  const word =
    receipt &&
    (receipt.disposition === "corrected" || receipt.disposition === "withdrawn" ? receipt.disposition : "created");
  const done = word && <Said>{t(`tau_done_${word}`)}</Said>;
  if (!experience && !add_experience) return open ? null : done || why;
  const versions = experience && `/api/v1/records/case_experience/${encodeURIComponent(experience.id)}/versions`;
  const sheet = { off, refused: why, close: () => show(null) };
  const gone = experience?.mark === "case_withdrawn" || one.state === "withdrawn";
  return (
    <Panel title={t("tau_title")} aside={experience && t("tau_as_said")}>
      {done}
      {!open && why}
      {experience ? (
        <>
          {gone && <p>{t("tau_case_withdrawn")}</p>}
          {!gone && experience.mark === "case_reopened" && <p>{t("tau_reopened")}</p>}
          <Parts experience={experience} />
          {ask && ask !== "first" && (
            <p>
              <b>{t(ask === "changed" ? "tau_changed" : "tau_closed_again")}</b>
            </p>
          )}
          <div className="actions">
            {ask && ask !== "first" && <Button words={t("tau_keep")} press={answered} />}
            {!gone && <Button words={t("task_change")} press={() => show("change")} />}
            <Button words={t("pro_a_withdraw")} press={() => show("withdraw")} />
          </div>
        </>
      ) : (
        <>
          {ask === "first" && (
            <p>
              <b>{t("tau_ask")}</b>
            </p>
          )}
          <div className="actions">
            <Button words={t(ask === "first" ? "tau_add_short" : "tau_add")} press={() => show("add")} />
            {ask === "first" && <Button words={t("tau_not_now")} press={answered} />}
          </div>
        </>
      )}
      {open === "add" && !experience && (
        <Form
          {...{ one, ...sheet }}
          title={t("tau_add")}
          send={(fields) => send("/api/v1/records", { kind: "case_experience", fields: { case: id, ...fields } })}
        />
      )}
      {open === "change" && experience && versions && !gone && (
        <Form
          {...{ one, ...sheet }}
          title={t("tau_title")}
          send={(changes) => send(versions, { action: "correct", expected_version: experience.row_version, changes })}
        />
      )}
      {open === "withdraw" && experience && versions && (
        <WithdrawSheet
          {...sheet}
          send={(reason) => send(versions, { action: "withdraw", expected_version: experience.row_version, reason })}
        />
      )}
    </Panel>
  );
}

function Parts({ experience }: { experience: Experience }) {
  const { text, place } = useApp();
  const { t } = text;
  const { label } = useProposalWords();
  const { triggers, re_verify_on } = experience;
  const day = (on: string) => formatDate(on, place.zone, place.locale, on.slice(0, 4) !== place.today.slice(0, 4));
  return (
    <>
      <dl className="pairs">
        {SAID.map(
          (name) =>
            experience[name] && (
              <div key={name}>
                <dt>{label(name)}</dt>
                <dd>{experience[name]}</dd>
              </div>
            ),
        )}
      </dl>
      {triggers && triggers.length > 0 && (
        <Table
          label={label("triggers")}
          columns={[
            { head: label("triggers"), width: 62 },
            { head: t("case_date"), width: 38 },
          ]}
          rows={triggers.map(({ words, on }, at) => ({
            id: `${at}`,
            cells: [words, on ? day(on) : t("task_no_date")],
          }))}
        />
      )}
      <p>{re_verify_on ? t("tau_check_on", { day: day(re_verify_on) }) : t("tau_no_check")}</p>
    </>
  );
}

/** The parts as the form of a record takes them. The case itself is no field of this form. */
function given(experience: Experience | null): ProposedField[] {
  const { triggers, re_verify_on } = experience ?? {};
  const field = (name: string, value: ProposedField["value"]) => ({ field: name, value }) as ProposedField;
  const rows = (triggers ?? []).map(({ words, on }) => ({ text: words, amount: null, on: on ?? null }));
  return [
    ...SAID.map((name) => field(name, experience?.[name] ? { text: experience[name] } : null)),
    field("triggers", rows.length > 0 ? { rows } : null),
    field("re_verify_on", re_verify_on ? { on: re_verify_on } : null),
  ];
}

type SheetProps = { off: boolean; refused: ReactNode; close: () => void };
type FormProps = SheetProps & { one: CaseDetail; title: string; send: (fields: Record<string, unknown>) => void };
function Form({ one, title, send, off, refused, close }: FormProps) {
  const { text, place } = useApp();
  const { t } = text;
  const { field } = useProposalWords();
  const { experience } = one;
  const form = recordForm("case_experience", given(experience), place.zone, true);
  const draft = useDraft(experience?.row_version ?? 0, form.now, form.parts, form.settle);
  const [problem, setProblem] = useState<string | null>(null);
  const problemOf = (fields: Record<string, unknown>): string | null => {
    if (SAID.every((name) => !draft.form[name]?.trim())) return t("tau_one_of", { fields: SAID.map(field).join(", ") });
    const triggers = (fields.triggers ?? []) as Trigger[];
    if (triggers.length > MAX_TRIGGERS) return t("tau_ten");
    // A reminder whose day went by stays in the list, and only a new one has to lie ahead.
    const known = experience?.triggers ?? [];
    const past = triggers.find(
      ({ words, on }) => on && on < place.today && !known.some((old) => old.words === words && old.on === on),
    );
    if (past) return t("tau_past", { words: past.words });
    const check = fields.re_verify_on as string | null | undefined;
    if (check && check < place.today) return t("tau_past_check");
    return Object.keys(fields).length === 0 ? t("task_unchanged") : null;
  };
  const save = () => {
    const found = form.typed(draft);
    if ("problem" in found) return setProblem(t(found.problem.key, { field: field(found.problem.field) }));
    const wrong = problemOf(found.fields);
    setProblem(wrong);
    if (!wrong) send(found.fields);
  };
  const again = draft.clash.map(field).join(", ");
  const dates = one.entries
    .flatMap(({ on, title: name }) => (on ? [`${formatShort(on, place.locale)} ${text.title(name)}`] : []))
    .join("; ");
  const at = form.lines.findIndex(([name]) => name === "lead_times") + 1;
  const fields = { draft, records: () => [], picked: usePicked() };
  return (
    <Sheet title={title} onSubmit={save} onClose={close}>
      <RecordFields {...fields} lines={form.lines.slice(0, at)} />
      {dates && <Note>{t("tau_dates", { dates })}</Note>}
      <RecordFields {...fields} lines={form.lines.slice(at)} />
      <Note>{t("tau_becomes")}</Note>
      {experience && <Note>{t("tau_moves")}</Note>}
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

function WithdrawSheet({ send, off, refused, close }: SheetProps & { send: (reason: string) => void }) {
  const { t } = useApp().text;
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const save = () => {
    const said = reason.trim();
    setProblem(said ? null : t("task_give_reason"));
    if (said) send(said);
  };
  return (
    <Sheet title={t("tau_title")} onSubmit={save} onClose={close}>
      <p>{t("tau_withdraw")}</p>
      <Field label={t("tau_reason")} value={reason} onChange={setReason} />
      {problem ? <Problem>{problem}</Problem> : refused}
      <div className="actions">
        <button type="submit" className="button primary" aria-disabled={off || undefined}>
          {t("pro_a_withdraw")}
        </button>
      </div>
    </Sheet>
  );
}
