// "Add a record" (UX 21.1): one sheet for everything that a person enters. The kind comes first, and only its fields
// follow. What is similar stands on the sheet before anything is saved.
import { type ReactNode, useEffect, useRef, useState } from "react";
import { type Draft, useEntry } from "../draft.ts";
import { recordPath } from "../opens.ts";
import { Link, Note, useApp } from "../parts.tsx";
import { useProposalWords } from "../proposal-words.ts";
import { RecordFields } from "../record-fields.tsx";
import { type FormKind, recordForm } from "../record-form.ts";
import { type Picked, usePicked } from "../record-pick.tsx";
import { Button, Dialog, Pick, Problem, Refusal, type Refused, Said, Sheet } from "../sheet.tsx";
import type { Question } from "../store.ts";
import type { RecordReceipt, SimilarRecord } from "../types.ts";
import { SimilarTable } from "./similar.tsx";

/** What a person can enter without a record to start from. */
const ANYWHERE: readonly FormKind[] = [
  ...(["event", "decision", "review", "case", "experience", "deadline", "expense", "odometer"] as const),
  ...(["points_balance", "membership", "contact", "contract", "invoice", "vehicle", "trip_purpose"] as const),
];
/** The record that an entry starts from. It fills the field of this name, and nothing else is filled in (NUM-02). */
export type Start = { field: "case" | "vehicle" | "contract"; id: string; title: string; kinds: readonly FormKind[] };
type Props = { words?: string; start?: Start | undefined; shown: Question | null };

/** The button, the sheet behind it, and what came of the last entry. */
export function AddRecord({ words, start, shown }: Props) {
  const { t } = useApp().text;
  const title = words ?? t("add_record");
  const [open, setOpen] = useState(false);
  const [receipt, setReceipt] = useState<RecordReceipt | null>(null);
  const saved = (made: RecordReceipt) => {
    setReceipt(made);
    setOpen(false);
  };
  const show = () => {
    setReceipt(null);
    setOpen(true);
  };
  return (
    <>
      {receipt && <Saved receipt={receipt} />}
      <div className="actions">
        <Button words={title} press={show} />
      </div>
      {open && <AddSheet {...{ title, start, shown, saved }} close={() => setOpen(false)} />}
    </>
  );
}

function Saved({ receipt }: { receipt: RecordReceipt }) {
  const { t } = useApp().text;
  const words = useProposalWords();
  const { disposition, differs, conflict } = receipt;
  const way = recordPath(receipt);
  return (
    <Said>
      {t(disposition === "linked" ? "add_linked" : "add_saved")}{" "}
      {way && (
        <Link className="more" to={way}>
          {t("pro_open_record")}
        </Link>
      )}
      {differs.length > 0 && (
        <span className="block">{t("add_differs", { fields: [...new Set(differs.map(words.field))].join(", ") })}</span>
      )}
      {conflict && <span className="block">{t("add_conflict")}</span>}
    </Said>
  );
}

const NOBODY = "";
/** The similar records that were shown, with the entry that they were shown for. */
type Seen = { entry: string; similar: readonly SimilarRecord[]; late: boolean };
type SheetProps = Omit<Props, "words"> & { title: string; saved: (receipt: RecordReceipt) => void; close: () => void };
function AddSheet({ title, start, shown, saved, close }: SheetProps) {
  const { store, state, text, place } = useApp();
  const { t } = text;
  const words = useProposalWords();
  const kinds = start?.kinds ?? ANYWHERE;
  const [kind, setKind] = useState<FormKind | null>(kinds.length === 1 && kinds[0] ? kinds[0] : null);
  const [about, setAbout] = useState(NOBODY);
  const [problem, setProblem] = useState<string | null>(null);
  const [refused, setRefused] = useState<Refused | null>(null);
  const [seen, setSeen] = useState<Seen | null>(null);
  const [busy, setBusy] = useState<"looking" | "saving" | null>(null);
  // The save under way. Who leaves while Aidar still looks takes it back, and then nothing is sent.
  const wanted = useRef<object | null>(null);
  useEffect(
    () => () => {
      wanted.current = null;
    },
    [],
  );
  const [leaving, setLeaving] = useState(false);
  const form = kind && recordForm(kind, [], place.zone);
  const draft = useEntry(form?.now ?? {}, form?.parts ?? []);
  const picked = usePicked();
  const inCase = start?.field === "case" || draft.form.case || draft.form.case_part;
  // The record that the entry starts from is no question, and a part needs its case.
  const lines = (form?.lines ?? []).filter(
    ([name, shape]) => name !== start?.field && (shape !== "case_part" || inCase),
  );
  const off = busy !== null || !state.online;

  const entryOf = (fields: Record<string, unknown>) => ({
    kind,
    fields: { ...fields, ...(start && { [start.field]: start.id }) },
    ...(about && { concerns_health_of: about }),
  });
  /** The entry as the contract has it, or the sentence that says what is wrong with it. */
  function entry(): ReturnType<typeof entryOf> | string {
    if (!form) return t("add_kind_first");
    const lack = form.lacks({ ...draft, form: { ...draft.form, ...(start && { [start.field]: start.id }) } });
    const found = lack ? { problem: lack } : form.typed(draft);
    if ("problem" in found) return t(found.problem.key, { field: words.field(found.problem.field) });
    return entryOf(found.fields);
  }
  const made = entry();
  const known = typeof made === "string" ? "" : JSON.stringify(made);
  const near = seen?.entry === known ? seen : null;

  async function send(more: { similar_seen?: string[]; link_to?: string }): Promise<void> {
    setBusy("saving");
    const sent = await store.send<RecordReceipt>("/api/v1/records", { ...(made as object), ...more }, shown);
    if (!sent) return;
    if ("value" in sent) return saved(sent.value);
    const late = (sent.current.similar ?? []) as SimilarRecord[];
    if (sent.failure === "STALE_VERSION" && late.length > 0) setSeen({ entry: known, similar: late, late: true });
    else setRefused(sent);
  }
  async function save(link_to?: string): Promise<void> {
    if (off) return;
    setRefused(null);
    setProblem(typeof made === "string" ? made : null);
    if (typeof made === "string") return;
    if (near) await send({ similar_seen: near.similar.map(({ id }) => id), ...(link_to && { link_to }) });
    else {
      const own = {};
      wanted.current = own;
      setBusy("looking");
      const found = await store.look<{ similar: SimilarRecord[] }>({ path: "/api/v1/records/similar", body: made });
      if (wanted.current !== own) return;
      if (found && "failure" in found) setRefused(found);
      else if (found && found.value.similar.length > 0)
        setSeen({ entry: known, similar: found.value.similar, late: false });
      else if (found) await send({});
    }
    setBusy(null);
  }

  const holds = Object.keys(draft.form).some((name) => (draft.form[name] ?? "").trim() !== (form?.now[name] ?? ""));
  /** An entry that was sent cannot be taken back, so the sheet stays until its answer is there. */
  function leave(): void {
    if (busy === "saving") return;
    wanted.current = null;
    setBusy(null);
    if (holds) setLeaving(true);
    else close();
  }
  if (leaving)
    return (
      <Dialog title={title} onClose={() => setLeaving(false)}>
        <p role="alert">{t("add_lose")}</p>
        <div className="actions">
          <Button words={t("stay")} press={() => setLeaving(false)} />
          <Button words={t("add_close")} press={close} />
        </div>
      </Dialog>
    );
  return (
    <Sheet title={title} onSubmit={() => void save()} onClose={leave}>
      {start && (
        <p>
          {words.label(start.field)}: <b>{start.title}</b>
        </p>
      )}
      <fieldset className="fields" disabled={busy !== null}>
        {kinds.length > 1 && (
          <div>
            <Pick
              label={t("add_what")}
              value={kind ?? ""}
              options={[
                ...(kind ? [] : [{ value: "", name: t("add_choose") }]),
                ...kinds.map((one) => ({ value: one, name: words.record(one) })),
              ]}
              onChange={(chosen) => {
                setKind((chosen || null) as FormKind | null);
                setProblem(null);
                setRefused(null);
              }}
            />
          </div>
        )}
        {kind ? (
          <Fields {...{ kind, lines, draft, picked, about, setAbout }} />
        ) : (
          !start && <Note>{t("add_case_hint")}</Note>
        )}
      </fieldset>
      {near && (
        <div>
          <p role="alert">
            <b>{t(near.late ? "pro_no_similar" : "add_same")}</b>
          </p>
          <SimilarTable similar={near.similar} off={off} link={(id) => save(id)} />
          <Note>{t("pro_link_note")}</Note>
        </div>
      )}
      {problem ? <Problem>{problem}</Problem> : refused && <Refusing refused={refused} />}
      {busy && <p role="status">{t(busy === "looking" ? "add_looking" : "add_saving")}</p>}
      <div className="actions">
        <button type="submit" className="button primary" aria-disabled={off || undefined}>
          {t(near ? "pro_a_save_new" : "save")}
        </button>
      </div>
    </Sheet>
  );
}

type FieldsProps = {
  kind: FormKind;
  lines: Parameters<typeof RecordFields>[0]["lines"];
  draft: Draft;
  picked: Picked;
  about: string;
  setAbout: (id: string) => void;
};
function Fields({ kind, lines, draft, picked, about, setAbout }: FieldsProps): ReactNode {
  const { state, text } = useApp();
  const { t } = text;
  // Both rights are needed to say that something is about the health of a person.
  const persons = (state.session?.subjects ?? []).filter(({ health }) => health.read && health.write);
  const person = persons.find(({ id }) => id === about);
  // The entry takes the mark of a record that it names.
  const marked = lines
    .filter(([, shape]) => shape === "record")
    .map(([name]) => picked.of(draft.form[name]))
    .find((one) => one?.about_health);
  const seen = person ? t("add_seen_health", { name: person.name }) : !marked && t("add_seen_all");
  return (
    <>
      <RecordFields {...{ lines, draft, picked }} records={() => []} />
      {persons.length > 0 && (
        <Pick
          label={t("add_health")}
          value={about}
          options={[{ value: NOBODY, name: t("pro_no") }, ...persons.map(({ id, name }) => ({ value: id, name }))]}
          onChange={setAbout}
        />
      )}
      {kind === "expense" && <Note>{t("add_no_receipt")}</Note>}
      {kind === "decision" && <Note>{t("add_decision")}</Note>}
      <Note>{t("add_unsaid")}</Note>
      {marked && <p>{t("pick_health", { title: text.title(marked.title) })}</p>}
      {seen && <p>{seen}</p>}
    </>
  );
}

/** Why the entry was not taken, with the fields that the service names. */
function Refusing({ refused }: { refused: Refused }) {
  const words = useProposalWords();
  const { t } = useApp().text;
  const named = refused.issues.flatMap(({ path }) => path.filter((part) => typeof part === "string").slice(-1));
  const fields = [...new Set(named)].filter((name) => name !== "fields").map(words.field);
  return <Refusal refused={refused}>{fields.length > 0 && t("pro_needs", { fields: fields.join(", ") })}</Refusal>;
}
