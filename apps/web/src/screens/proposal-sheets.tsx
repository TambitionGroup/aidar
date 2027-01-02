// The sheets of one proposal: correct it, leave items out, give a reason, and end an approved change (UX 16.2, 16.5).
import { type ReactNode, useState } from "react";
import { type Part, useDraft, type Values } from "../draft.ts";
import { dayOf, formatTime, instantOf } from "../format.ts";
import { Note, useAnswer, useApp, Waiting } from "../parts.tsx";
import { useProposalWords } from "../proposal-words.ts";
import { RecordFields } from "../record-fields.tsx";
import { FORMS, type FormKind, hasForm, recordForm } from "../record-form.ts";
import { usePicked } from "../record-pick.tsx";
import { Field, Pick, Problem, Sheet } from "../sheet.tsx";
import type { DecideProposalInput, Detail, Proposal, ProposedChange } from "../types.ts";
import { useValues } from "../values.ts";

type Data = Proposal["data"];
/** A decision without its revision: that is the one on the page at the time it is sent. */
export type Step = DecideProposalInput extends infer One
  ? One extends unknown
    ? Omit<One, "revision">
    : never
  : never;
type Correct = Extract<DecideProposalInput, { decision: "correct" }>;
type Props = {
  data: Data;
  act: (step: Step) => Promise<void>;
  busy: boolean;
  refusal: ReactNode;
  close: () => void;
};

/** The record whose form corrects this proposal. None for a rule, whose words are changed in the conversation. */
export function formOf({ row, record, fields }: Data): FormKind | null {
  const kind = row.kind === "task" ? "deadline" : row.type === "change" ? record?.kind : row.type;
  if (!kind || !hasForm(kind)) return null;
  // The closing of a case, for one, has fields that the form of a case does not have.
  const held = FORMS[kind].some(([name]) => fields.some(({ field }) => field === name));
  return row.type !== "change" || held ? kind : null;
}
export function CorrectSheet(props: Props) {
  const { change, list } = props.data;
  if (list) return <LeaveOutSheet {...props} list={list} />;
  if (change) return <ChangeSheet {...props} change={change} />;
  const kind = formOf(props.data);
  return kind && <EntrySheet {...props} kind={kind} />;
}

type SendProps = { problem: string | null; clash?: readonly string[] } & Pick_<Props, "data" | "busy" | "refusal">;
type Pick_<From, Key extends keyof From> = { [Name in Key]: From[Name] };
/** `clash` names what the person typed while another revision changed it. */
function Send({ problem, refusal, busy, data, clash = [] }: SendProps) {
  const { state, text } = useApp();
  return (
    <>
      {problem ? <Problem>{problem}</Problem> : refusal}
      {clash.length > 0 && <Problem>{text.t("draft_clash", { fields: clash.join(", ") })}</Problem>}
      <div className="actions">
        <button type="submit" className="button primary" aria-disabled={busy || !state.online || undefined}>
          {text.t("pro_a_make", { revision: data.row.revision + 1 })}
        </button>
      </div>
    </>
  );
}

function EntrySheet({ data, kind, act, close, busy, refusal }: Props & { kind: FormKind }) {
  const { text, place } = useApp();
  const { t } = text;
  const words = useProposalWords();
  const form = recordForm(kind, data.fields, place.zone, data.row.type === "change");
  const draft = useDraft(data.row.revision, form.now, form.parts, form.settle);
  const picked = usePicked();
  const [problem, setProblem] = useState<string | null>(null);
  const save = () => {
    const found = form.typed(draft);
    if ("problem" in found) return setProblem(t(found.problem.key, { field: words.field(found.problem.field) }));
    if (Object.keys(found.fields).length === 0) return setProblem(t("task_unchanged"));
    setProblem(null);
    const changes = { entry: { type: kind, fields: found.fields } } as Correct["changes"];
    void act({ decision: "correct", changes });
  };
  /** What a field holds, and what the service offers for it when only a name was given. */
  const records = (name: string) => {
    const own = data.fields.find(({ field }) => field === name)?.value;
    const held = own && "record" in own ? [own.record] : [];
    const offered = data.choose_from.filter(({ field, id }) => field === name && id !== held[0]?.id);
    return [...held, ...offered].map(({ id, title }) => ({ id, title: text.title(title) }));
  };
  return (
    <Sheet title={t("pro_a_correct")} onSubmit={save} onClose={close}>
      <RecordFields {...{ lines: form.lines, draft, records, picked }} />
      <Send {...{ problem, refusal, busy, data }} clash={draft.clash.map(words.field)} />
      <Note>{t("pro_correct_note")}</Note>
    </Sheet>
  );
}

const TIMES: Part = ["day", "from", "until", "last"];
const ONCE: Part = ["on", "at"];
const NAMES = {
  text: "f_text",
  day: "f_when",
  scope: "f_scope",
  target: "f_target",
  notice: "f_notice_to_others",
  on: "f_occurrence",
} as const;
const HERE = "here"; // the choice of no calendar: the entry stays in Aidar
function ChangeSheet({ data, change, act, close, busy, refusal }: Props & { change: ProposedChange }) {
  const { text, place } = useApp();
  const { t } = text;
  const { action, after, scope, target, sends, notice_to_others, choices, occurrence } = change;
  const own = after?.zone ?? place.zone;
  const time = (value: string | null | undefined) => (value && value.length > 10 ? formatTime(value, own, "en") : "");
  const first = after?.start ? dayOf(after.start, own) : "";
  const now: Values = {
    ...{
      text: sends?.text ?? text.title(data.row.title),
      day: first,
      from: time(after?.start),
      until: time(after?.end),
    },
    last: after?.end ? dayOf(after.end, own) : first,
    ...{ scope: scope ?? "", target: target?.source ?? "" },
    notice: notice_to_others === null ? "" : notice_to_others ? "yes" : "no",
    ...{ on: occurrence?.on ?? "", at: occurrence?.time ?? "" },
  };
  // The last day follows the first one until the person gives it a day of its own.
  const [own_last, setOwnLast] = useState(false);
  const { form, put, typed, clash } = useDraft(
    data.row.revision,
    now,
    [...([["text"], TIMES, ["scope"], ["target"], ["notice"], ONCE] as const)],
    (next, _form, _known, newer) => (own_last || !next.day ? next : { ...next, last: addSpan(next.day, newer) }),
  );
  const putDay = (value: string) => {
    put("day")(value);
    if (value && !own_last) put("last")(addSpan(value, now));
  };
  const putLast = (value: string) => {
    put("last")(value);
    setOwnLast(value !== "");
  };
  const [problem, setProblem] = useState<string | null>(null);
  const get = (name: string) => form[name] ?? "";

  type Fields = Extract<NonNullable<Correct["changes"]>, { change: object }>["change"];
  function times(): Fields | string {
    const [day, from, until] = [get("day"), get("from"), get("until")];
    if (!day) return t("pro_give", { field: t("f_on") });
    const last = get("last") || day;
    if (!from) {
      if (until) return t("pro_give_until");
      if (last < day) return t("pro_give_end");
      return { start: day, end: last === day ? null : last };
    }
    const start = instantOf(day, from, own);
    if (!until) return last === day ? { start, end: null, zone: own } : t("pro_give_until");
    const end = instantOf(last, until, own);
    return end > start ? { start, end, zone: own } : t("pro_give_end");
  }
  const save = () => {
    const made: Fields = {};
    if (typed("text")) {
      if (!get("text").trim()) return setProblem(t("pro_give", { field: t("f_text") }));
      made.text = get("text").trim();
    }
    if (typed("day")) {
      const found = times();
      if (typeof found === "string") return setProblem(found);
      Object.assign(made, found);
    }
    if (typed("scope")) made.scope = get("scope") as "one" | "series";
    if (typed("target")) made.target = get("target") === HERE ? null : get("target");
    if (typed("notice")) made.notice_to_others = get("notice") === "yes";
    if (typed("on")) {
      if (!get("on")) return setProblem(t("pro_give", { field: t("f_occurrence") }));
      made.occurrence = { on: get("on"), time: get("at") || null, repeats: occurrence?.repeats ?? false };
    }
    if (Object.keys(made).length === 0) return setProblem(t("task_unchanged"));
    setProblem(null);
    void act({ decision: "correct", changes: { change: made } });
  };
  const unsaid = (said: string) => (said ? [] : [{ value: "", name: t("needed") }]);
  const task = data.row.kind === "task_change";
  const written = action === "create" || action === "change";
  return (
    <Sheet title={t("pro_a_correct")} onSubmit={save} onClose={close}>
      {written && (
        <>
          <Field label={t("pro_text")} value={get("text")} onChange={put("text")} />
          <div className="field-pair">
            <Field label={t("pro_day")} type="date" value={get("day")} onChange={putDay} />
            {!task && <Field label={t("pro_last_day")} type="date" value={get("last")} onChange={putLast} />}
          </div>
          <div className="field-pair">
            <Field label={t("pro_from_time")} type="time" value={get("from")} onChange={put("from")} />
            {!task && <Field label={t("pro_until")} type="time" value={get("until")} onChange={put("until")} />}
          </div>
        </>
      )}
      {action === "complete" && (
        <div className="field-pair">
          <Field label={t("pro_occurrence")} type="date" value={get("on")} onChange={put("on")} />
          <Field label={t("pro_time")} type="time" value={get("at")} onChange={put("at")} />
        </div>
      )}
      {!task && action !== "create" && (
        <Pick
          label={t("pro_applies")}
          value={get("scope")}
          options={[
            ...unsaid(now.scope ?? ""),
            ...[
              { value: "one", name: t("pro_only_one") },
              { value: "series", name: t("pro_series") },
            ],
          ]}
          onChange={put("scope")}
        />
      )}
      {(choices.length > 0 || target) && (
        <Pick
          label={t("pro_target")}
          value={get("target")}
          options={[
            ...unsaid(now.target ?? ""),
            ...places(target, choices),
            ...(action === "create" ? [{ value: HERE, name: t("pro_stays_here") }] : []),
          ]}
          onChange={put("target")}
        />
      )}
      {!task && (
        <Pick
          label={t("pro_notice")}
          value={get("notice")}
          options={[
            ...(now.notice ? [] : [{ value: "", name: t("pro_notice_unsaid") }]),
            ...[
              { value: "no", name: t("pro_notice_none") },
              { value: "yes", name: t("pro_notice_sent") },
            ],
          ]}
          onChange={put("notice")}
        />
      )}
      <Send {...{ problem, refusal, busy, data }} clash={clash.map((name) => t(NAMES[name as keyof typeof NAMES]))} />
      <Note>{t("pro_correct_note")}</Note>
    </Sheet>
  );
}
/** The last day at the same distance from another first day. */
function addSpan(day: string, { day: first = "", last = "" }: Values): string {
  const span = first && last ? Date.parse(last) - Date.parse(first) : 0;
  return new Date(Date.parse(day) + span).toISOString().slice(0, 10);
}
function places(target: ProposedChange["target"], choices: ProposedChange["choices"]) {
  const all = [...(target && !choices.some(({ source }) => source === target.source) ? [target] : []), ...choices];
  return all.map(({ source, alias, list }) => ({ value: source, name: [alias, list].filter(Boolean).join(", ") }));
}

function LeaveOutSheet({ data, list, act, close, busy, refusal }: Props & { list: NonNullable<Data["list"]> }) {
  const { text } = useApp();
  const { t } = text;
  const [out, setOut] = useState<readonly number[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const chosen = list.filter(({ no }) => out.includes(no)).map(({ no }) => no);
  const save = () => {
    if (chosen.length === 0) return setProblem(t("pro_leave_which"));
    if (chosen.length === list.length) return setProblem(t("pro_leave_all"));
    setProblem(null);
    void act({ decision: "correct", changes: { left_out: chosen } });
  };
  return (
    <Sheet title={t("pro_a_leave_out")} onSubmit={save} onClose={close}>
      <fieldset className="checks">
        <legend>{t("pro_leave_which")}</legend>
        {list.map(({ no, title, out_of_date }) => (
          <label key={no} className="check">
            <input
              type="checkbox"
              aria-label={text.title(title)}
              checked={out.includes(no)}
              onChange={({ target }) => setOut(target.checked ? [...out, no] : out.filter((one) => one !== no))}
            />
            <span>
              {text.title(title)} {out_of_date && <small className="block">{t("pro_not_out_of_date")}</small>}
            </span>
          </label>
        ))}
      </fieldset>
      <Send {...{ problem, refusal, busy, data }} />
      <Note>{t("pro_leave_note")}</Note>
    </Sheet>
  );
}

/** Reject or decline, with a reason when the person likes to give one. */
export function ReasonSheet({ data, decision, act, close, busy, refusal }: Props & { decision: "reject" | "decline" }) {
  const { state, text } = useApp();
  const { t } = text;
  const [reason, setReason] = useState("");
  const words = t(decision === "decline" ? "pro_a_decline" : data.list ? "pro_a_reject_all" : "pro_a_reject");
  const said = reason.trim();
  return (
    <Sheet title={words} onSubmit={() => void act({ decision, ...(said && { reason: said }) })} onClose={close}>
      <Field label={t("pro_reason")} value={reason} onChange={setReason} />
      {refusal}
      <div className="actions">
        <button type="submit" className="button primary" aria-disabled={busy || !state.online || undefined}>
          {words}
        </button>
      </div>
    </Sheet>
  );
}

type End = { decision: "withdraw" | "close"; items?: number[] };
type Difference = NonNullable<Detail["data"]["difference"]>[number];
type Keep = NonNullable<Extract<DecideProposalInput, { decision: "withdraw" }>["keep"]>;
/** Ends the writing. Where the two sides hold two values, each button names the one that it keeps. */
export function EndSheet({ data, end, ...rest }: Props & { end: End }) {
  const event = data.change?.event;
  const asked = end.items === undefined && event ? event.id : null;
  const [reason, setReason] = useState("");
  const answer = useAnswer<Detail>(asked ? { path: `/api/v1/events/${encodeURIComponent(asked)}` } : null);
  const { text } = useApp();
  const words = text.t(end.decision === "withdraw" ? "pro_a_withdraw" : "pro_a_close");
  const ready = asked === null || answer.value !== undefined || answer.failure !== undefined;
  // The event can stand in more than one calendar. The two values are those of the one that this proposal writes.
  const target = data.change?.target?.source;
  const differs = answer.value?.data.difference?.find(({ source }) => source === target);
  if (!ready)
    return (
      <Sheet title={words} onSubmit={() => {}} onClose={rest.close}>
        <Waiting failure={undefined} retry={answer.again} />
      </Sheet>
    );
  return <EndForm {...{ data, end, words, reason, setReason, ...rest }} differs={differs ?? null} />;
}
type EndFormProps = Props & {
  end: End;
  words: string;
  differs: Difference | null;
  reason: string;
  setReason: (reason: string) => void;
};
function EndForm({ end, words, differs, act, close, busy, refusal, reason, setReason }: EndFormProps) {
  const { state, text } = useApp();
  const { t } = text;
  const { value } = useValues();
  const said = reason.trim();
  const send = (keep?: Keep) => void act({ ...end, ...(keep && { keep }), ...(said && { reason: said }) } as Step);
  const named = (side: "aidar" | "other") =>
    differs?.fields.map((one) => (one[side].value ? value(one.field, one[side].value) : t("pro_no_entry"))).join(", ");
  const choices: { words: string; keep: Keep }[] = [];
  const basis = differs && (differs.basis === "read" ? { read_at: differs.read_at } : { base_at: differs.base_at });
  const [shown] = Object.values(basis ?? {});
  if (differs && basis && shown) {
    const keep = (side: Keep["side"]) => ({ side, event_version: differs.version, ...basis }) as Keep;
    const key = differs.basis === "read" ? "pro_end_keep" : "pro_end_base";
    if (differs.answers.includes("provider"))
      choices.push({ words: t(key, { end: words, value: named("other") ?? "" }), keep: keep("provider") });
    if (differs.answers.includes("aidar"))
      choices.push({ words: t("pro_end_keep", { end: words, value: named("aidar") ?? "" }), keep: keep("aidar") });
  }
  const off = busy || !state.online || undefined;
  return (
    <Sheet title={words} onSubmit={() => choices.length === 0 && send()} onClose={close}>
      <p>{t("pro_nothing_back")}</p>
      {differs && choices.length > 0 && <p>{t("pro_two_hold", { name: differs.source_alias })}</p>}
      <Field label={t("pro_reason")} value={reason} onChange={setReason} />
      {refusal}
      <div className="actions stacked">
        {choices.map((one) => (
          <button
            key={one.keep.side}
            type="button"
            className="button"
            aria-disabled={off}
            onClick={() => send(one.keep)}
          >
            {one.words}
          </button>
        ))}
        <button
          type="button"
          className={choices.length === 0 ? "button primary" : "button"}
          aria-disabled={off}
          onClick={() => send()}
        >
          {choices.length === 0 ? words : t("pro_end_only", { end: words })}
        </button>
      </div>
    </Sheet>
  );
}
