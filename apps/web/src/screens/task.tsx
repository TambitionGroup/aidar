// SCR-TASKS/item: one open item, what it waits for, the steps that a person can take and its versions (UX 16.3).
import { type ReactNode, useState } from "react";
import { type Part, useDraft } from "../draft.ts";
import { addDays, dayOf, formatDay, formatNear } from "../format.ts";
import { Icon } from "../icons.tsx";
import { recordPath, wayTo } from "../opens.ts";
import { Chip, Choice, Link, Note, Panel, Table, useAnswer, useApp } from "../parts.tsx";
import { itemPath, taskPath, tasksPath } from "../route.ts";
import { Field, Pick as PickOne, Problem, Refusal, type Refused, Said, Sheet } from "../sheet.tsx";
import type { ChangeItemInput, ItemReceipt, Task, TaskRow } from "../types.ts";
import { Answered } from "./answered.tsx";
import { Propose } from "./propose.tsx";
import { ClosedBy, STATE_TONE, useTaskWords } from "./tasks.tsx";

type Correct = Extract<ChangeItemInput, { action: "correct" }>;
type Changes = Correct["changes"];
/** A step without its version: that is the one of the page at the time it is sent. */
type Step = ChangeItemInput extends infer One ? (One extends unknown ? Omit<One, "expected_version"> : never) : never;
type Title = TaskRow["title"];
type Similar = { id: string; title: Title; date: string | null };
type Open = "done" | "waiting" | "correct" | "cancel" | "withdraw";
type Result = { receipt: ItemReceipt } | { refused: Refused };

export function TaskScreen({ id }: { id: string }) {
  const { store, text, place } = useApp();
  const { t } = text;
  const answer = useAnswer<Task>({ path: `/api/v1/tasks/${encodeURIComponent(id)}` });
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<Open | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const version = answer.value?.data.row.row_version;
  async function act(step: Step): Promise<void> {
    if (busy || !store.get().online || version === undefined) return;
    setBusy(true);
    setResult(null);
    const input = { ...step, expected_version: version } as ChangeItemInput;
    const path = `/api/v1/records/deadline/${encodeURIComponent(id)}/versions`;
    const sent = await store.send<ItemReceipt>(path, input, answer.question);
    setBusy(false);
    if (!sent) return;
    if ("failure" in sent) return setResult({ refused: sent });
    // Only the form that was sent is done. One that was opened meanwhile stays.
    setOpen((now) => (now === open ? null : now));
    setResult({ receipt: sent.value });
  }
  return (
    <Answered
      answer={answer}
      tab="/agenda"
      title={t("task_one")}
      back={tasksPath()}
      head={({ data: { row } }) => ({
        title: text.title(row.title),
        sub: t("task_version", { version: row.row_version }),
      })}
    >
      {({ data }) => {
        const close = () => {
          setOpen(null);
          setResult(null);
        };
        const refused = result && "refused" in result ? result.refused : null;
        const form = { data, row: data.row, steps: data.steps, act, busy, refused, close };
        return (
          <>
            {result && "receipt" in result && <Saved receipt={result.receipt} />}
            {refused && !open && <Refusing refused={refused} />}
            <Now data={data} act={act} busy={busy} show={setOpen} />
            <Provider row={data.row} />
            {!data.row.closed &&
              !data.row.provider &&
              data.row.due &&
              dayOf(data.row.due, place.zone) >= place.today && (
                <Propose kind="deadline" id={id} version={data.row.row_version} shown={answer.question} />
              )}
            <InCase row={data.row} allowed={data.steps.correct.allowed} act={act} busy={busy} />
            {!data.row.closed && <WhatSteps />}
            <History data={data} />
            {open === "done" && <DoneSheet {...form} />}
            {open === "waiting" && <WaitingSheet {...form} />}
            {open === "correct" && <CorrectSheet {...form} />}
            {open === "cancel" && <ReasonSheet {...form} action="cancel" />}
            {open === "withdraw" && <ReasonSheet {...form} action="withdraw" />}
          </>
        );
      }}
    </Answered>
  );
}

/** What the step did, and what it did not do. */
function Saved({ receipt }: { receipt: ItemReceipt }) {
  const { text } = useApp();
  const { t } = text;
  const { full } = useTaskWords();
  const { disposition, next_item, no_next_item, next_item_kept, ended_changes, provider_task } = receipt;
  return (
    <Said>
      {t(`task_said_${disposition}`)}{" "}
      {next_item && (
        <Link className="more" to={taskPath(next_item.id)}>
          {t("task_next_one", { day: full(next_item.due) })}
        </Link>
      )}
      {no_next_item === "already_there" && t("task_next_there")}
      {next_item_kept && (
        <Link className="more" to={taskPath(next_item_kept.id)}>
          {t("task_next_kept", { day: full(next_item_kept.due) })}
        </Link>
      )}
      {provider_task && (
        <span className="block">
          {t("task_stays_there", { title: text.title(provider_task.title), name: provider_task.source_alias })}
        </span>
      )}
      {ended_changes.length > 0 && (
        <span className="block">
          {t("task_ended_changes", { titles: ended_changes.map(({ title }) => text.title(title)).join(", ") })}
        </span>
      )}
    </Said>
  );
}
function Refusing({ refused }: { refused: Refused }) {
  const { text } = useApp();
  const other = refused.current.open_item as { id: string; title: Title } | undefined;
  return (
    <Refusal refused={refused}>
      {other && (
        <span className="block">
          {text.t("task_other_open")}{" "}
          <Link className="more" to={taskPath(other.id)}>
            {text.title(other.title)}
          </Link>
        </span>
      )}
    </Refusal>
  );
}

const PRIORITIES = ["high", "medium", "low", "none"] as const;
type Act = { act: (step: Step) => Promise<void>; busy: boolean };
function Now({
  data: { row, steps, made_from },
  act,
  busy,
  show,
}: { data: Task["data"]; show: (open: Open) => void } & Act) {
  const { state, text, place } = useApp();
  const { t } = text;
  const { full, say, left } = useTaskWords();
  const { waiting, due, closed, repeats, priority, possibly_same, opens } = row;
  const blocked = busy || !state.online || undefined;
  const origin = made_from && recordPath(made_from);
  const elsewhere = opens && opens.kind !== "item" ? wayTo(opens) : null;
  const step = (open: Open, words: string, primary = false) => (
    <button type="button" data-step={open} className={primary ? "button primary" : "button"} onClick={() => show(open)}>
      {words}
    </button>
  );
  const at_once = (words: string, made: Step) => (
    <button type="button" className="button" aria-disabled={blocked} onClick={() => act(made)}>
      {words}
    </button>
  );
  const correct = (changes: Changes): Step => ({ action: "correct", changes });
  const facts: [string, ReactNode][] = [
    [
      closed && row.state ? t(`task_${row.state}`) : "",
      closed && (
        <>
          {full(closed.on)}, <ClosedBy closed={closed} state={row.state} />
        </>
      ),
    ],
    [t("task_waiting_for"), waiting && <b>{waiting.on ?? t("task_unnamed")}</b>],
    [t("task_since_when"), waiting?.since && full(waiting.since)],
    [t("task_next_look"), waiting?.next_review_on && full(waiting.next_review_on)],
    [t("task_last_check"), waiting?.last_check_at && formatDay(waiting.last_check_at, place)],
    [
      t("task_due"),
      due ? (
        <>
          {due.length === 10 ? full(due) : formatDay(due, place)}{" "}
          {!closed && row.days_left !== null && (
            <small className={row.overdue ? "tone-overdue" : undefined}>
              {row.days_left < 0 ? left(row.days_left) : t("task_in_days", { days: row.days_left })}
            </small>
          )}
        </>
      ) : (
        t("task_no_due")
      ),
    ],
    [t("task_reminder"), row.remind_on && full(row.remind_on)],
    [t("task_date_state"), row.date_state && t(`date_${row.date_state}`)],
    [t("task_type"), row.type && t(`date_type_${row.type}`)],
    [
      t("task_amount"),
      (row.amount || row.amount_waits) && (
        <>
          {row.amount && say(row.amount)} {row.amount_waits && <small>{t("task_amount_waits")}</small>}
        </>
      ),
    ],
    [t("task_priority"), t(`priority_${priority ?? "none"}`)],
    [t("task_repeats"), repeats && <Repeats repeats={repeats} />],
    [t("task_service"), text.service(row.service)],
    [t("task_person"), row.person],
    [t("origin"), row.said_through && t("task_said_through", { name: row.said_through })],
  ];
  return (
    <Panel
      title={t("task_now")}
      aside={
        row.state && (
          <Chip tone={STATE_TONE[row.state]} bare>
            {t(`task_${row.state}`)}
          </Chip>
        )
      }
    >
      {possibly_same && (
        <p>
          {t("task_maybe_same")}{" "}
          <Link className="more" to={taskPath(possibly_same.id)}>
            {text.title(possibly_same.title)}
          </Link>{" "}
          <small className="block">{t("task_maybe_which")}</small>
        </p>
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
      {steps.priority.allowed && (
        <>
          <h3>{t("task_priority")}</h3>
          <Choice
            label={t("task_priority")}
            options={PRIORITIES.map((value) => ({ value, name: t(`priority_${value}`) }))}
            value={priority ?? "none"}
            choose={(chosen) => {
              const value = chosen === "none" ? null : chosen;
              if (value !== priority) void act(correct({ priority: value }));
            }}
          />
        </>
      )}
      {!closed && steps.done.needs && (
        <p className="line tone-waiting">
          <Icon name="waiting" size={16} />
          <span>{text.word(`why.needs_${steps.done.needs}`)}</span>
        </p>
      )}
      {!closed && origin && (
        <p>
          {text.word("issue.belongs_to_record")}{" "}
          <Link className="more" to={origin}>
            {t("task_open_record")}
          </Link>
        </p>
      )}
      {!closed && !origin && !steps.correct.allowed && row.record_id && (
        <p>
          {text.word("issue.belongs_to_event")}{" "}
          <Link className="more" to={itemPath(row.record_id)}>
            {t("task_open_record")}
          </Link>
        </p>
      )}
      <div className="actions">
        {elsewhere && opens && (
          <Link className="button primary" to={elsewhere}>
            {t(`opens_${opens.kind}`)}
          </Link>
        )}
        {steps.confirm.allowed && at_once(t("task_confirm_own"), { action: "confirm" })}
        {steps.done.allowed && step("done", t("task_done"), !elsewhere)}
        {steps.waiting.allowed &&
          (waiting ? at_once(t("task_not_waiting"), correct({ waiting: null })) : step("waiting", t("task_waiting")))}
        {steps.correct.allowed && step("correct", t(due ? "task_correct" : "task_correct_or_date"))}
        {!steps.correct.allowed && steps.repeat.allowed && step("correct", t("task_change_repeat"))}
        {steps.repeat.allowed &&
          repeats &&
          !repeats.stated &&
          due &&
          at_once(
            t("task_confirm_repeat"),
            correct({ repeats: { every: repeats.every, unit: repeats.unit, from: repeats.from } }),
          )}
        {steps.cancel.allowed && step("cancel", t("task_cancel"))}
        {steps.reopen.allowed && at_once(t("task_reopen"), { action: "reopen" })}
        {steps.withdraw.allowed && step("withdraw", t("task_withdraw"))}
      </div>
      {!closed && <Note>{t("task_now_note")}</Note>}
    </Panel>
  );
}

function Repeats({ repeats: { every, unit, stated } }: { repeats: NonNullable<TaskRow["repeats"]> }) {
  const { text, place } = useApp();
  const { t } = text;
  const often = every === 1 ? t(`every_one_${unit}`) : t(`every_${unit}`, { every });
  if (stated) {
    const by =
      stated.by === "document" ? t("task_by_document") : t("task_by_you", { day: formatDay(stated.on, place) });
    return t("task_repeats_by", { often, by });
  }
  return (
    <>
      <Chip tone="approval" bare>
        {t("task_says_repeats")}
      </Chip>{" "}
      {often.toLocaleLowerCase()} <small className="block">{t("task_until_confirmed")}</small>
    </>
  );
}

/** The task of a provider belongs to the provider. A step here changes nothing there. */
function Provider({ row: { provider, difference_open } }: { row: TaskRow }) {
  const { text, place } = useApp();
  const { t } = text;
  if (!provider && !difference_open) return null;
  return (
    <Panel title={t("task_at_provider")} aside={provider?.source_alias}>
      {difference_open && (
        <p>
          <Chip tone="partial" bare>
            {t("task_two_values")}
          </Chip>{" "}
          {t("task_two_values_mean")}
        </p>
      )}
      {provider?.task_open && <p>{t("task_provider_keeps")}</p>}
      {provider?.last_read_at && (
        <Note>
          {t("task_list_read", { name: provider.source_alias, when: formatNear(provider.last_read_at, place) })}
        </Note>
      )}
    </Panel>
  );
}

function InCase({ row, allowed, act, busy }: { row: TaskRow; allowed: boolean } & Act) {
  const { state, text } = useApp();
  const { t } = text;
  if (!row.case) return null;
  return (
    <Panel title={t("task_in_case")}>
      <p>
        <Link className="more" to={itemPath(row.case.id)}>
          {text.title(row.case.title)}
        </Link>
      </p>
      {allowed && (
        <div className="actions">
          <button
            type="button"
            className="button"
            aria-disabled={busy || !state.online || undefined}
            onClick={() => act({ action: "correct", changes: { case: null } })}
          >
            {t("task_out_of_case")}
          </button>
        </div>
      )}
      <Note>{t("task_case_note")}</Note>
    </Panel>
  );
}

const STEPS = ["waiting", "done", "cancelled", "reopen"] as const;
function WhatSteps() {
  const { t } = useApp().text;
  return (
    <Panel title={t("task_steps")}>
      <Table
        label={t("task_steps")}
        columns={[
          { head: t("task_step"), width: 26 },
          { head: t("task_you_give"), width: 34 },
          { head: t("task_then"), width: 40 },
        ]}
        rows={STEPS.map((one) => ({
          id: one,
          cells: [t(`task_${one}`), t(`task_give_${one}`), t(`task_then_${one}`)],
        }))}
      />
    </Panel>
  );
}

function History({ data: { versions, earlier, next } }: { data: Task["data"] }) {
  const { text, place } = useApp();
  const { t } = text;
  const { full, who } = useTaskWords();
  const day = (due: string | null) => (due ? full(dayOf(due, place.zone)) : t("task_no_date"));
  const value = (key: string, of: string | null) => {
    if (of === null) return t("task_nothing");
    if (key === "fact.priority") return text.t(`priority_${of}` as "priority_high").toLocaleLowerCase() || of;
    return /^\d{4}-\d\d-\d\d$/.test(of) ? full(of) : of;
  };
  return (
    <Panel title={t("task_history")}>
      {versions.length > 0 && (
        <Table
          label={t("task_history")}
          columns={[
            { head: t("task_version_head"), width: 18 },
            { head: t("task_change"), width: 50 },
            { head: t("task_when_who"), width: 32 },
          ]}
          rows={versions.map(({ row_version, recorded_at, actor, self, change, fields, reason }) => ({
            id: `${row_version}`,
            cells: [
              row_version,
              <>
                {text.phrase(change)}{" "}
                <small>
                  {fields.map(({ label_key, before, after }) => (
                    <span key={label_key} className="block">
                      {text.word(label_key)}:{" "}
                      {t("task_from_to", { before: value(label_key, before), after: value(label_key, after) })}
                    </span>
                  ))}
                  {reason && <span className="block">{t("quoted", { words: reason })}</span>}
                </small>
              </>,
              <>
                {formatNear(recorded_at, place)} <small>{who({ by: actor, self })}</small>
              </>,
            ],
          }))}
        />
      )}
      {(earlier || next) && (
        <div className="actions">
          {earlier && (
            <Link className="button small" to={taskPath(earlier.id)}>
              {t("task_earlier", { day: day(earlier.due) })}
            </Link>
          )}
          {next && (
            <Link className="button small" to={taskPath(next.id)}>
              {t("task_next_one", { day: day(next.due) })}
            </Link>
          )}
        </div>
      )}
    </Panel>
  );
}

type FormProps = {
  data: Task["data"];
  row: TaskRow;
  steps: Task["data"]["steps"];
  refused: Refused | null;
  close: () => void;
} & Act;
/** The button that sends the form, with what stands in its way above it. */
function Send({ words, problem, refused, busy, clash = [] }: SendProps & Sending) {
  const { state, text } = useApp();
  return (
    <>
      {problem && <Problem>{problem}</Problem>}
      {!problem && refused && <Refusing refused={refused} />}
      {clash.length > 0 && <Problem>{text.t("draft_clash", { fields: clash.join(", ").toLocaleLowerCase() })}</Problem>}
      <div className="actions">
        <button type="submit" className="button primary" aria-disabled={busy || !state.online || undefined}>
          {words}
        </button>
      </div>
    </>
  );
}
type SendProps = { words: string; problem: string | null; clash?: readonly string[] };
type Sending = { refused: Refused | null; busy: boolean };

function DoneSheet({ act, close, refused, busy }: FormProps) {
  const { text, place } = useApp();
  const { t } = text;
  const [day, setDay] = useState(place.today);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const save = () => {
    if (!day) return setProblem(t("task_give_day"));
    setProblem(null);
    const said = note.trim();
    void act({ action: "done", done_on: day, ...(said && { note: said }) });
  };
  return (
    <Sheet title={t("task_done")} onSubmit={save} onClose={close}>
      <Field label={t("task_day")} type="date" max={place.today} value={day} onChange={setDay} />
      <Field label={t("task_note")} value={note} onChange={setNote} />
      <Send words={t("task_confirm_done")} {...{ problem, refused, busy }} />
      <Note>{t("task_then_done")}</Note>
    </Sheet>
  );
}

const LOOK_AGAIN = 7; // days, unless the person says otherwise (ACT-02)
function WaitingSheet({ row, act, close, refused, busy }: FormProps) {
  const { text, place } = useApp();
  const { t } = text;
  const [on, setOn] = useState("");
  const [since, setSince] = useState(place.today);
  const [look, setLook] = useState(addDays(place.today, LOOK_AGAIN));
  const [problem, setProblem] = useState<string | null>(null);
  const save = () => {
    if (!on.trim()) return setProblem(t("task_give_whom"));
    setProblem(null);
    const waiting = { on: on.trim(), ...(since && { since }), ...(look && { next_review_on: look }) };
    void act({ action: "correct", changes: { waiting } });
  };
  return (
    <Sheet title={t("task_waiting")} onSubmit={save} onClose={close}>
      <Field label={t("task_whom")} value={on} onChange={setOn} />
      <div className="field-pair">
        <Field label={t("task_since_when")} type="date" max={place.today} value={since} onChange={setSince} />
        <Field label={t("task_next_look")} type="date" value={look} onChange={setLook} />
      </div>
      {row.waiting && <p>{t("task_waits_already", { on: row.waiting.on ?? t("task_unnamed") })}</p>}
      <Send words={t("save")} {...{ problem, refused, busy }} />
      <Note>{t("task_then_waiting")}</Note>
    </Sheet>
  );
}

function ReasonSheet({ action, steps, act, close, refused, busy }: FormProps & { action: "cancel" | "withdraw" }) {
  const { t } = useApp().text;
  const [reason, setReason] = useState("");
  const [scope, setScope] = useState<"this" | "all" | "">("");
  const [problem, setProblem] = useState<string | null>(null);
  const asks = action === "cancel" && steps.cancel.scope_needed;
  const save = () => {
    const said = reason.trim();
    if (!said) return setProblem(t("task_give_reason"));
    if (asks && !scope) return setProblem(t("task_give_scope"));
    setProblem(null);
    void act(action === "withdraw" ? { action, reason: said } : { action, reason: said, ...(scope && { scope }) });
  };
  const words = t(action === "cancel" ? "task_cancel" : "task_withdraw");
  return (
    <Sheet title={words} onSubmit={save} onClose={close}>
      {asks && (
        <Choice<"this" | "all" | "">
          label={t("task_scope")}
          options={[
            { value: "this", name: t("task_scope_this") },
            { value: "all", name: t("task_scope_all") },
          ]}
          value={scope}
          choose={setScope}
        />
      )}
      <Field label={t("task_reason")} value={reason} onChange={setReason} />
      <Send {...{ words, problem, refused, busy }} />
      <Note>{t(action === "cancel" ? "task_then_cancelled" : "task_then_withdrawn")}</Note>
    </Sheet>
  );
}

const TYPES = [
  ...(["compliance", "identity_document", "warranty", "return", "bill", "contract"] as const),
  ...(["health", "appointment", "birthday", "contact", "points"] as const),
] satisfies NonNullable<TaskRow["type"]>[];
const UNITS = ["day", "week", "month", "year"] as const;
const PARTS: readonly Part[] = [
  ...([["what"], ["type"], ["due"], ["remind_on"]] as const),
  ...([
    ["amount", "currency"],
    ["every", "unit", "from"],
  ] as const),
];
const LABELS = {
  what: "task_what",
  type: "task_type",
  due: "task_due",
  remind_on: "task_reminder",
  amount: "task_amount",
  every: "task_every",
} as const;
/** Only what was typed is sent, so that nothing else is taken for the word of the person. */
function CorrectSheet({ data: { made_from }, row, steps, act, close, refused, busy }: FormProps) {
  const { text, place } = useApp();
  const { t } = text;
  const { short } = useTaskWords();
  const now = {
    ...{ what: "text" in row.title ? row.title.text : "", type: row.type ?? "" },
    ...{ due: row.due ? dayOf(row.due, place.zone) : "", remind_on: row.remind_on ?? "" },
    ...{ amount: row.amount?.amount ?? "", currency: row.amount?.currency ?? "" },
    ...{ every: row.repeats ? `${row.repeats.every}` : "", unit: row.repeats?.unit ?? "month" },
    from: row.repeats?.from ?? "due",
  };
  const { form: filled, put, typed, clash } = useDraft(row.row_version, now, PARTS);
  const clashing = clash.map((first) => t(LABELS[first as keyof typeof LABELS]));
  const form = filled as typeof now;
  const [problem, setProblem] = useState<string | null>(null);
  const similar = (refused?.current.similar ?? []) as Similar[];
  // A document or the record behind the date corrects the rest, so that has no field here.
  const own = steps.correct.allowed && !made_from;

  function changesOf(): Changes | string {
    const changes: Changes = {};
    if (typed("what")) {
      if (!form.what.trim()) return t("task_give_what");
      changes.what = form.what.trim();
    }
    if (typed("type")) changes.type = (form.type || null) as TaskRow["type"];
    if (typed("due")) changes.due = form.due || null;
    if (typed("remind_on")) changes.remind_on = form.remind_on || null;
    if (typed("amount")) {
      const [amount, currency] = [form.amount.trim(), form.currency.trim().toUpperCase()];
      if (!amount) changes.amount = null;
      // A comma is a decimal sign for one person and groups thousands for another, so that nothing is guessed.
      else if (!/^-?\d{1,18}(\.\d{1,9})?$/.test(amount) || !/^[A-Z]{3}$/.test(currency)) return t("task_give_amount");
      else changes.amount = { amount, currency };
    }
    if (typed("every")) {
      const every = form.every.trim();
      if (every && !/^[1-9]\d?$/.test(every)) return t("task_give_every");
      changes.repeats = every ? { every: Number(every), unit: form.unit as "month", from: form.from as "due" } : null;
    }
    return Object.keys(changes).length > 0 ? changes : t("task_unchanged");
  }
  const save = () => {
    const changes = changesOf();
    if (typeof changes === "string") return setProblem(changes);
    setProblem(null);
    void act({
      ...{ action: "correct", changes },
      ...(similar.length > 0 && { similar_seen: similar.map(({ id }) => id) }),
    });
  };
  const choose = (names: readonly string[], name: (one: string) => string) =>
    names.map((value) => ({ value, name: name(value) }));
  return (
    <Sheet title={t(steps.correct.allowed ? "task_correct" : "task_change_repeat")} onSubmit={save} onClose={close}>
      {own && (
        <>
          <Field label={t("task_what")} value={form.what} onChange={put("what")} />
          <PickOne
            label={t("task_type")}
            value={form.type}
            options={[{ value: "", name: t("none") }, ...choose(TYPES, (one) => t(`date_type_${one as "bill"}`))]}
            onChange={put("type")}
          />
        </>
      )}
      {steps.correct.allowed && (
        <div className="field-pair">
          {own && <Field label={t("task_due")} type="date" value={form.due} onChange={put("due")} />}
          <Field label={t("task_reminder")} type="date" value={form.remind_on} onChange={put("remind_on")} />
        </div>
      )}
      {own && (
        <div className="field-pair">
          <Field label={t("task_amount")} inputMode="decimal" value={form.amount} onChange={put("amount")} />
          <Field label={t("task_currency")} value={form.currency} onChange={put("currency")} />
        </div>
      )}
      {(own || steps.repeat.allowed) && (
        <div className="field-pair">
          <Field label={t("task_every")} inputMode="numeric" value={form.every} onChange={put("every")} />
          <PickOne
            label={t("task_unit")}
            value={form.unit}
            options={choose(UNITS, (one) => t(`unit_${one as "day"}`))}
            onChange={put("unit")}
          />
          <PickOne
            label={t("task_from")}
            value={form.from}
            options={choose(["due", "done"], (one) => t(`from_${one as "due"}`))}
            onChange={put("from")}
          />
        </div>
      )}
      {similar.length > 0 ? (
        <>
          <div className="line tone-approval" role="alert">
            <Icon name="approval" size={16} />
            <div>
              <p>{t("task_maybe_same")}</p>
              <ul>
                {similar.map(({ id, title, date }) => (
                  <li key={id}>
                    <Link className="more" to={taskPath(id)}>
                      {text.title(title)}
                    </Link>
                    {date && ` ${short(date)}`}
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <Send words={t("task_save_beside")} refused={null} clash={clashing} {...{ problem, busy }} />
        </>
      ) : (
        <Send words={t("save")} clash={clashing} {...{ problem, refused, busy }} />
      )}
      <Note>{t("task_correct_note")}</Note>
    </Sheet>
  );
}
