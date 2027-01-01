// The page of a record that a person entered or stated (UX 05.2, 14.1): what it says and who said each part, its
// versions, and the steps that a person can take.
import { type ReactNode, useState } from "react";
import { useDraft } from "../draft.ts";
import { formatNear } from "../format.ts";
import { recordPath } from "../opens.ts";
import { Link, Note, Panel, Table, useAnswer, useApp } from "../parts.tsx";
import { useProposalWords } from "../proposal-words.ts";
import { RecordFields } from "../record-fields.tsx";
import { recordForm } from "../record-form.ts";
import { usePicked } from "../record-pick.tsx";
import { type ChangedKind, itemPath } from "../route.ts";
import { Button, Field, Problem, Refusal, type Refused, Said, Sheet } from "../sheet.tsx";
import { useStep } from "../step.ts";
import type { Question } from "../store.ts";
import type {
  ChangeRecordInput,
  CorrectionReceipt,
  FieldValue,
  RecordDetail,
  RecordReceipt,
  SimilarRecord,
} from "../types.ts";
import { useValues } from "../values.ts";
import { AddRecord, type Start } from "./add-record.tsx";
import { Answered } from "./answered.tsx";
import { useTaskWords } from "./tasks.tsx";

type Data = RecordDetail["data"];
/** A step without its version: that is the one of the page at the time it is sent. */
type Step = ChangeRecordInput extends infer One ? (One extends unknown ? Omit<One, "expected_version"> : never) : never;
/** What a step answers. The correction of an entry of the log has an answer of its own. */
type Receipt = Pick<RecordReceipt, "ended_changes"> & {
  disposition: RecordReceipt["disposition"] | CorrectionReceipt["disposition"];
};
type Changes = Extract<ChangeRecordInput, { action: "correct" }>["changes"];

export function RecordScreen({ kind, id }: { kind: ChangedKind; id: string }) {
  const { text } = useApp();
  const words = useProposalWords();
  const answer = useAnswer<RecordDetail>({ path: `/api/v1/records/${kind}/${encodeURIComponent(id)}` });
  return (
    <Answered
      answer={answer}
      tab="/"
      title={words.record(kind)}
      back={kind === "event" ? itemPath(id) : "/"}
      head={({ data }) => ({
        title: text.title(data.title),
        sub: text.t("rec_version", { kind: words.record(kind), version: data.row_version }),
      })}
    >
      {({ data }) => <Entered {...{ kind, data }} shown={answer.question} />}
    </Answered>
  );
}

type Props = { kind: ChangedKind; data: Data; shown: Question };
function Entered({ kind, data, shown }: Props) {
  const { text } = useApp();
  const { t } = text;
  const [open, setOpen] = useState<"correct" | "withdraw" | null>(null);
  const { off, receipt, refused, clear, act } = useStep<Receipt>(shown);
  const { id, row_version, state, fact_state, said_through, similar, steps } = data;
  const show = (form: typeof open) => {
    setOpen(form);
    clear();
  };
  async function send(step: Step): Promise<void> {
    const path = `/api/v1/records/${kind}/${encodeURIComponent(id)}/versions`;
    const done =
      kind === "event" && step.action === "correct"
        ? await act(`/api/v1/events/${encodeURIComponent(id)}`, entryChange(step), {
            ...{ method: "PATCH", version: row_version },
          })
        : await act(path, { ...step, expected_version: row_version });
    // Only the form that was sent is done. One that was opened meanwhile stays.
    if (done) setOpen((now) => (now === open ? null : now));
  }
  const why = refused && <Refusal refused={refused} />;
  const form = { kind, data, off, refused, send, close: () => show(null) };
  const gone = state === "withdrawn";
  return (
    <>
      {receipt && <Done receipt={receipt} />}
      {!open && why}
      <Panel title={t("rec_says")}>
        {gone ? (
          <p>{t(kind === "event" ? "rec_log_gone" : "rec_gone")}</p>
        ) : (
          <p>{t(fact_state === "supported" ? "rec_supported" : "rec_stated")}</p>
        )}
        {!gone && said_through && <p>{t("rec_through", { name: said_through })}</p>}
        <Values data={data} />
        {!gone && kind === "expense" && fact_state === "stated" && <Note>{t("add_no_receipt")}</Note>}
        {!gone && data.conflict && <Note>{t("add_conflict")}</Note>}
        {!gone && fact_state === "supported" && !steps.withdraw && <Note>{t("rec_no_withdraw")}</Note>}
        <div className="actions">
          {steps.confirm && <Button words={t("rec_confirm")} off={off} press={() => send({ action: "confirm" })} />}
          {steps.correct && <Button words={t("correct")} press={() => show("correct")} />}
          {steps.withdraw && <Button words={t("pro_a_withdraw")} press={() => show("withdraw")} />}
        </div>
      </Panel>
      {similar.length > 0 && <Alike similar={similar} />}
      {!gone && <Next {...{ kind, data, shown }} />}
      <Versions data={data} />
      {open === "correct" && steps.correct && <CorrectSheet {...form} />}
      {open === "withdraw" && steps.withdraw && <WithdrawSheet {...form} />}
    </>
  );
}

/** An entry of the log is corrected by its own route, which names no action and no kind. */
function entryChange({ reason, changes, similar_seen }: Extract<Step, { action: "correct" }>): object {
  return { reason, changes: changes.fields, ...(similar_seen && { similar_seen }) };
}

function Done({ receipt: { disposition, ended_changes } }: { receipt: Receipt }) {
  const { text } = useApp();
  const { t } = text;
  const said = disposition === "withdrawn" || disposition === "confirmed" ? disposition : "corrected";
  return (
    <Said>
      {t(disposition === "unchanged" ? "task_unchanged" : `rec_done_${said}`)}
      {ended_changes.length > 0 && (
        <span className="block">
          {t("task_ended_changes", { titles: ended_changes.map(({ title }) => text.title(title)).join(", ") })}
        </span>
      )}
    </Said>
  );
}

function Values({ data: { fields, said_through } }: { data: Data }) {
  const { t } = useApp().text;
  const { label } = useProposalWords();
  const { value } = useValues();
  const who = { person: t("rec_person"), document: t("rec_document"), client: said_through ?? t("log_a_client") };
  return (
    <Table
      label={t("rec_says")}
      columns={[
        { head: t("rec_field"), width: 30 },
        { head: t("rec_value"), width: 44 },
        { head: t("rec_by"), width: 26 },
      ]}
      rows={fields.map(({ field, value: own, by, other }) => ({
        id: field,
        cells: [
          label(field),
          <>
            {own ? value(field, own) : t("not_recorded")}{" "}
            {other && <small className="block">{t("rec_also", { value: value(field, other) })}</small>}
          </>,
          by ? who[by] : "–",
        ],
      }))}
    />
  );
}

/** Two records are never joined here. The person looks at the other one and withdraws the one that is too many. */
function Alike({ similar }: { similar: readonly SimilarRecord[] }) {
  const { text } = useApp();
  const words = useProposalWords();
  const { day } = useValues();
  return (
    <Panel title={text.t("pro_similar")}>
      <Similar similar={similar} day={day} kind={words.record} />
      <Note>{text.t("rec_similar_note")}</Note>
    </Panel>
  );
}
type SimilarProps = {
  similar: readonly SimilarRecord[];
  day: (on: string) => string;
  kind: (kind: string) => string;
};
function Similar({ similar, day, kind }: SimilarProps) {
  const { text } = useApp();
  return (
    <ul className="plain">
      {similar.map((one) => {
        const way = recordPath(one);
        return (
          <li key={one.id}>
            {way ? (
              <Link className="more" to={way}>
                {text.title(one.title)}
              </Link>
            ) : (
              <b>{text.title(one.title)}</b>
            )}{" "}
            <small>{[kind(one.kind), one.date && day(one.date)].filter(Boolean).join(", ")}</small>
          </li>
        );
      })}
    </ul>
  );
}

/** What is entered from this page, because it names this record. */
function Next({ kind, data, shown }: Props) {
  const { text } = useApp();
  const { t } = text;
  if (kind !== "vehicle" && kind !== "contract") return null;
  const start: Start = {
    ...{ field: kind, id: data.id, title: text.title(data.title) },
    kinds: kind === "vehicle" ? ["odometer"] : ["invoice"],
  };
  return <AddRecord words={t(kind === "vehicle" ? "rec_add_km" : "rec_add_invoice")} {...{ start, shown }} />;
}

function Versions({ data: { versions } }: { data: Data }) {
  const { text, place } = useApp();
  const { t } = text;
  const { who } = useTaskWords();
  if (versions.length === 0) return null;
  return (
    <Panel title={t("rec_history")}>
      <Table
        label={t("rec_history")}
        columns={[
          { head: t("task_version_head"), width: 18 },
          { head: t("task_change"), width: 46 },
          { head: t("task_when_who"), width: 36 },
        ]}
        rows={versions.map(({ row_version, action, recorded_at, actor, self, reason }) => ({
          id: `${row_version}`,
          cells: [
            row_version,
            <>
              {t(`rec_a_${action}`)} {reason && <small className="block">{t("quoted", { words: reason })}</small>}
            </>,
            <>
              {formatNear(recorded_at, place)} <small>{who({ by: actor, self })}</small>
            </>,
          ],
        }))}
      />
    </Panel>
  );
}

type FormProps = {
  kind: ChangedKind;
  data: Data;
  off: boolean;
  refused: Refused | null;
  send: (step: Step) => Promise<void>;
  close: () => void;
};
function CorrectSheet({ kind, data, off, refused, send, close }: FormProps) {
  const { state, text, place } = useApp();
  const { t } = text;
  const words = useProposalWords();
  const { value, day } = useValues();
  // A document is corrected by a document only, so what it decides has no field here.
  const decided = data.fields.filter(({ by }) => by === "document").map(({ field }) => words.field(field));
  const open = data.fields.filter(({ by }) => by !== "document");
  const form = recordForm(kind, open, place.zone, true);
  const draft = useDraft(data.row_version, form.now, form.parts, form.settle);
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const own = (name: string): FieldValue | null => open.find(({ field }) => field === name)?.value ?? null;
  const records = (name: string) => {
    const held = own(name);
    return held && "record" in held ? [{ id: held.record.id, title: text.title(held.record.title) }] : [];
  };
  const picked = usePicked();
  const chosen = (id: string) => {
    const one = picked.of(id);
    return one && text.title(one.title);
  };
  const titleOf = (id: string): string =>
    chosen(id) ??
    (state.session?.subjects ?? []).find((person) => person.id === id)?.name ??
    form.lines.flatMap(([name]) => records(name)).find((record) => record.id === id)?.title ??
    t("pro_unnameable");
  const changes = form.changes(draft, titleOf);
  const similar = (refused?.current.similar ?? []) as SimilarRecord[];
  const shownAs = (name: string, one: FieldValue | null) => (one ? value(name, one) : t("not_recorded"));
  const save = () => {
    if (off) return;
    const found = form.typed(draft);
    if ("problem" in found) return setProblem(t(found.problem.key, { field: words.field(found.problem.field) }));
    if (Object.keys(found.fields).length === 0) return setProblem(t("task_unchanged"));
    if (!reason.trim()) return setProblem(t("task_give_reason"));
    setProblem(null);
    void send({
      ...{ action: "correct", reason: reason.trim(), changes: { kind, fields: found.fields } as Changes },
      ...(similar.length > 0 && { similar_seen: similar.map(({ id }) => id) }),
    });
  };
  return (
    <Sheet title={t("correct")} onSubmit={save} onClose={close}>
      <RecordFields {...{ draft, records, picked }} lines={form.lines} />
      {decided.length > 0 && <Note>{t("rec_decided", { fields: decided.join(", ") })}</Note>}
      {changes.length > 0 && (
        <div>
          <Table
            label={t("rec_changes")}
            columns={[
              { head: t("rec_field"), width: 30 },
              { head: t("rec_now"), width: 35 },
              { head: t("rec_new"), width: 35 },
            ]}
            rows={changes.map(({ field, value: next }) => ({
              id: field,
              cells: [words.label(field), shownAs(field, own(field)), shownAs(field, next)],
            }))}
          />
        </div>
      )}
      <Field label={t("task_reason")} value={reason} onChange={setReason} />
      {similar.length > 0 && (
        <div>
          <p role="alert">
            <b>{t("pro_no_similar")}</b>
          </p>
          <Similar similar={similar} day={day} kind={words.record} />
        </div>
      )}
      <Trouble {...{ problem }} refused={similar.length > 0 ? null : refused} />
      {draft.clash.length > 0 && (
        <Problem>{t("draft_clash", { fields: draft.clash.map(words.field).join(", ") })}</Problem>
      )}
      <Submit words={t(similar.length > 0 ? "task_save_beside" : "save")} off={off} />
      <Note>{t("rec_correct_note")}</Note>
    </Sheet>
  );
}

function WithdrawSheet({ kind, off, refused, send, close }: FormProps) {
  const { t } = useApp().text;
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const save = () => {
    if (off) return;
    if (!reason.trim()) return setProblem(t("task_give_reason"));
    setProblem(null);
    void send({ action: "withdraw", reason: reason.trim() });
  };
  return (
    <Sheet title={t("pro_a_withdraw")} onSubmit={save} onClose={close}>
      <p>{t(kind === "event" ? "rec_log_withdraw_ask" : "rec_withdraw_ask")}</p>
      <Field label={t("task_reason")} value={reason} onChange={setReason} />
      <Trouble {...{ problem, refused }} />
      <Submit words={t("pro_a_withdraw")} off={off} />
    </Sheet>
  );
}

const Trouble = ({ problem, refused }: { problem: string | null; refused: Refused | null }): ReactNode =>
  problem ? <Problem>{problem}</Problem> : refused && <Refusal refused={refused} />;
const Submit = ({ words, off }: { words: string; off: boolean }) => (
  <div className="actions">
    <button type="submit" className="button primary" aria-disabled={off || undefined}>
      {words}
    </button>
  </div>
);
