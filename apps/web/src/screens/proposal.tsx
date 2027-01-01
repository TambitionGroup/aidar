// SCR-PROPOSALS, one proposal: what it says beside what stands now, what stands in its way, and the decision on exactly
// this revision (UX 16.2, 16.4, 16.5; ACT-04, ACT-06, ACT-09 to ACT-11).
import { type ReactNode, useState } from "react";
import { formatDate, formatNear } from "../format.ts";
import { Choice, Link, Note, Panel, Switch, Table, useAnswer, useApp, Waiting } from "../parts.tsx";
import { useProposalWords } from "../proposal-words.ts";
import { itemPath, proposalsPath, taskPath } from "../route.ts";
import { Field, Problem, Refusal, type Refused, Said } from "../sheet.tsx";
import type { DecideProposalInput, DecisionReceipt, Detail, Proposal } from "../types.ts";
import { useValues } from "../values.ts";
import { Answered } from "./answered.tsx";
import { CaseItems } from "./case-items.tsx";
import { CorrectSheet, EndSheet, formOf, ReasonSheet, type Step } from "./proposal-sheets.tsx";
import {
  Change,
  Fields,
  Items,
  type ListItem,
  Near,
  type NearRow,
  Revisions,
  Sends,
  Stages,
} from "./proposal-tables.tsx";
import { Marks, Origin } from "./proposals.tsx";

type Data = Proposal["data"];
type Open =
  | { sheet: "correct" | "reject" | "decline" }
  | { sheet: "end"; end: { decision: "withdraw" | "close"; items?: number[] } };
type Result = { receipt: DecisionReceipt; before: Data } | { refused: Refused } | { newest: number };

export function ProposalScreen({ id }: { id: string }) {
  const { store, text } = useApp();
  const { t } = text;
  const words = useProposalWords();
  const answer = useAnswer<Proposal>({ path: `/api/v1/proposals/${encodeURIComponent(id)}` });
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<(Open & { revision: number }) | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const before = answer.value?.data;
  // Only a correction goes on with a newer revision, because its form takes the newer values. Any other sheet answers
  // what the person saw when it was opened, and the numbers of the items belong to that revision.
  const goes_on = open?.sheet === "correct" && !before?.list;
  if (open && before && open.revision !== before.row.revision && !goes_on) {
    setOpen(null);
    if (!result) setResult({ newest: before.row.revision });
  }
  async function act(step: Step): Promise<void> {
    if (busy || !store.get().online || !before) return;
    setBusy(true);
    setResult(null);
    const input = { ...step, revision: before.row.revision } as DecideProposalInput;
    const path = `/api/v1/proposals/${encodeURIComponent(id)}/decisions`;
    const sent = await store.send<DecisionReceipt>(path, input, answer.question);
    setBusy(false);
    if (!sent) return;
    if ("failure" in sent) return setResult({ refused: sent });
    setOpen(null);
    setResult({ receipt: sent.value, before });
  }
  return (
    <Answered
      answer={answer}
      tab="/agenda"
      title={t("s_proposals")}
      back={before?.row.said ? proposalsPath("said") : proposalsPath()}
      head={({ data: { row } }) => ({ title: text.title(row.title), sub: words.revision(row.revision) })}
    >
      {({ data }) => {
        const refusal = result && "refused" in result ? <Refusing refused={result.refused} data={data} /> : null;
        const close = () => {
          setOpen(null);
          setResult(null);
        };
        const form = { data, act, busy, refusal, close };
        const show = (one: Open) => {
          setOpen({ ...one, revision: data.row.revision });
          setResult(null);
        };
        return (
          <>
            {result && "receipt" in result && <Done {...result} />}
            {!open && refusal}
            {result && "newest" in result && <Problem>{t("pro_no_revision", { revision: result.newest })}</Problem>}
            <Head data={data} />
            {/* What was picked or switched on belongs to the revision that showed it. */}
            <Body key={data.row.revision} {...{ data, act, busy, show }} />
            <Revisions data={data} />
            {open?.sheet === "correct" && <CorrectSheet {...form} />}
            {(open?.sheet === "reject" || open?.sheet === "decline") && <ReasonSheet {...form} decision={open.sheet} />}
            {open?.sheet === "end" && <EndSheet {...form} end={open.end} />}
          </>
        );
      }}
    </Answered>
  );
}

/** The page of the record that an approval wrote or changes. Null for a kind whose page is not built yet. */
function recordPath({ kind, id }: { kind: string; id: string }): string | null {
  if (kind === "deadline") return taskPath(id);
  return ["event", "decision", "review", "experience"].includes(kind) ? itemPath(id) : null;
}

function Done({ receipt, before }: { receipt: DecisionReceipt; before: Data }) {
  const { text } = useApp();
  const { t } = text;
  const { decision, stage, revision, became, ended_changes, difference_open, only_task_changes } = receipt;
  const event = receipt.event ?? before.change?.event;
  const wrote = became && recordPath(became);
  const said =
    decision === "approve"
      ? t(stage === "recorded" ? "pro_done_record" : "pro_done_approve")
      : decision === "reject" && before.approved
        ? t("pro_done_keep", { revision: before.approved.revision })
        : t(`pro_done_${decision}`, { revision });
  return (
    <Said>
      {said}{" "}
      {wrote && (
        <Link className="more" to={wrote}>
          {t("pro_open_record")}
        </Link>
      )}
      {only_task_changes && <span className="block">{t("pro_done_no_item")}</span>}
      {ended_changes.length > 0 && (
        <span className="block">
          {t("task_ended_changes", { titles: ended_changes.map(({ title }) => text.title(title)).join(", ") })}
        </span>
      )}
      {difference_open && (
        <span className="block">
          {t("pro_done_differs")}{" "}
          {event && (
            <Link className="more" to={itemPath(event.id)}>
              {t("pro_choose_day")}
            </Link>
          )}
        </span>
      )}
    </Said>
  );
}

type Moved = { because?: string; revision?: number; items?: number[]; similar?: unknown[] };
function Refusing({ refused, data }: { refused: Refused; data: Data }) {
  const { text } = useApp();
  const { t } = text;
  const words = useProposalWords();
  const { because, revision, items = [] } = refused.current as Moved;
  const old = (data.list ?? []).filter(({ no }) => items.includes(no)).map(({ title }) => text.title(title));
  const moved =
    refused.failure !== "STALE_VERSION"
      ? null
      : because === "revision" && revision
        ? t("pro_no_revision", { revision })
        : because === "items" && old.length > 0
          ? t("pro_no_items", { titles: old.join(", ") })
          : because === "similar"
            ? t("pro_no_similar")
            : because === "open_items"
              ? t("case_no_new")
              : null;
  const named = refused.issues.flatMap(({ path }) => path.filter((part) => typeof part === "string").slice(-1));
  const fields = [...new Set(named)].map(words.field).join(", ");
  return <Refusal refused={refused}>{moved ?? (fields && t("pro_needs", { fields }))}</Refusal>;
}

function Head({ data: { row, closed, became, record, stages } }: { data: Data }) {
  const { text, place } = useApp();
  const { t } = text;
  const words = useProposalWords();
  const wrote = became && recordPath(became);
  const changes = record && recordPath(record);
  return (
    <Panel title={words.kind(row)}>
      <Marks row={row} named={false} />
      <Origin row={row} />
      {record && (
        <p>
          {t("pro_changes_record")}{" "}
          {changes ? (
            <Link className="more" to={changes}>
              {text.title(record.title)}
            </Link>
          ) : (
            <b>{text.title(record.title)}</b>
          )}
        </p>
      )}
      {row.waits_because && <p>{t("pro_why_it_waits", { why: t(`pro_w_${row.waits_because}`) })}</p>}
      {row.drops_at && <p>{t("pro_drops", { day: formatDate(row.drops_at, place.zone, place.locale, false) })}</p>}
      {wrote && (
        <Link className="more" to={wrote}>
          {t("pro_open_record")}
        </Link>
      )}
      {closed && !stages.ended && (
        <p>
          {t(closed.self ? "pro_by_you" : "pro_by_other", {
            ...{ what: t("pro_e_closed"), when: formatNear(closed.at, place) },
          })}
        </p>
      )}
      {closed?.reason && <p>{t("quoted", { words: closed.reason })}</p>}
    </Panel>
  );
}

type BodyProps = { data: Data; act: (step: Step) => Promise<void>; busy: boolean; show: (open: Open) => void };
function Body({ data, act, busy, show }: BodyProps) {
  const { state, text } = useApp();
  const { t } = text;
  const { row, change, fields, list, decisions, similar, approved } = data;
  const [picked, setPicked] = useState<string | null>(null);
  const off = busy || !state.online;
  const waits = decisions.includes("approve") || data.blocked_by !== null;
  const near = waits && change && !change.event ? change.pick_from : [];
  const pick = near.find(({ id }) => id === picked);
  const similar_seen = similar.map(({ id }) => id);
  const approve = (more: Partial<Extract<Step, { decision: "approve" }>> = {}) =>
    act({
      decision: "approve",
      ...(similar_seen.length > 0 && { similar_seen }),
      ...(pick && { target: { kind: pick.kind as "event" | "deadline", id: pick.id, version: pick.row_version } }),
      ...(change?.event && { event_version: change.event.row_version }),
      ...(items && { open_items_seen: items.map(({ id }) => id) }),
      ...more,
    });
  // What an approval still needs. The record that was picked here fills the gap of a request that named none.
  const missing = row.missing.filter((field) => !(field === "record" && near.length > 0));
  // The closing of a case. What is open in it stands on the page, and the approval names exactly these items.
  const closes = waits && data.record?.kind === "case" && fields.some(({ field }) => field === "closed_on");
  const held = useAnswer<Detail>(
    closes && data.record ? { path: `/api/v1/events/${encodeURIComponent(data.record.id)}` } : null,
  );
  const items = closes ? held.value?.data.case?.open_items : undefined;
  const unpicked = near.length > 0 && row.missing.includes("record") && !pick;
  const ask = (item: ListItem) => <ItemSteps {...{ item, off, act, show }} />;
  return (
    <>
      {approved && <p className="line tone-approval">{t("pro_stays_in_force", { revision: approved.revision })}</p>}
      {change ? <Change data={data} change={change} /> : fields.length > 0 && <Fields data={data} />}
      {near.length > 0 && <PickFrom near={near} needed={row.missing.includes("record")} {...{ picked, setPicked }} />}
      {waits && change && <Sends change={change} />}
      {waits && similar.length > 0 && (
        <SimilarRecords similar={similar} off={off || missing.length > 0} link={(link_to) => approve({ link_to })} />
      )}
      {list && <Items list={list} steps={ask} />}
      {closes && (
        <Panel title={t("case_still_open")}>
          {items ? <CaseItems items={items} /> : <Waiting failure={held.failure} retry={held.again} />}
        </Panel>
      )}
      <Stages data={data} />
      <Decide {...{ data, act, busy, show, approve, missing, unpicked, waits }} unread={closes && !items} />
    </>
  );
}

type PickProps = {
  near: NearRow[];
  needed: boolean;
  picked: string | null;
  setPicked: (id: string | null) => void;
};
/** Nothing is chosen for the person (ACT-04). */
function PickFrom({ near, needed, picked, setPicked }: PickProps) {
  const { text } = useApp();
  const { t } = text;
  const { times } = useValues();
  const title = t(needed ? "pro_which" : "pro_which_else");
  return (
    <Panel title={title}>
      <Table
        label={title}
        columns={[
          { head: t("pro_record"), width: 42 },
          { head: t("pro_when"), width: 30 },
          { head: t("pro_choose"), width: 28 },
        ]}
        rows={near.map((one) => ({
          id: one.id,
          cells: [
            <Near key="what" near={one} />,
            times(one.times),
            <button
              key="pick"
              type="button"
              className="button small"
              aria-label={`${t("pro_this_one")}: ${text.title(one.title)}`}
              aria-pressed={picked === one.id}
              onClick={() => setPicked(picked === one.id ? null : one.id)}
            >
              {t("pro_this_one")}
            </button>,
          ],
        }))}
      />
      <Note>{t(needed ? "pro_which_note" : "pro_which_else_note")}</Note>
    </Panel>
  );
}

type SimilarProps = { similar: Data["similar"]; off: boolean; link: (id: string) => Promise<void> };
function SimilarRecords({ similar, off, link }: SimilarProps) {
  const { text } = useApp();
  const { t } = text;
  const words = useProposalWords();
  const { day, value } = useValues();
  return (
    <Panel title={t("pro_similar")}>
      <Table
        label={t("pro_similar")}
        columns={[
          { head: t("pro_record"), width: 42 },
          { head: t("pro_date_amount"), width: 28 },
          { head: t("pro_choose"), width: 30 },
        ]}
        rows={similar.map(({ id, kind, title, date, amount }) => ({
          id,
          cells: [
            <>
              {text.title(title)} <small className="block">{words.record(kind)}</small>
            </>,
            <>
              {date ? day(date) : t("task_no_date")}{" "}
              {amount && <small className="block">{value("amount", amount)}</small>}
            </>,
            <button
              key="link"
              type="button"
              className="button small"
              aria-label={`${t("pro_link")}: ${text.title(title)}`}
              aria-disabled={off || undefined}
              onClick={() => !off && link(id)}
            >
              {t("pro_link")}
            </button>,
          ],
        }))}
      />
      <Note>{t("pro_link_note")}</Note>
    </Panel>
  );
}

type Acting = Omit<BodyProps, "data" | "busy">;
/** The steps of one item of an approved list. Each button names its item. */
function ItemSteps({ item, off, act, show }: { item: ListItem; off: boolean } & Acting): ReactNode {
  const { text } = useApp();
  const { t } = text;
  const items = [item.no];
  const steps = item.decisions.filter((one) => ["check", "retry", "withdraw", "close"].includes(one));
  if (steps.length === 0) return "–";
  return steps.map((one) => (
    <button
      key={one}
      type="button"
      className="button small"
      aria-label={`${t(`pro_a_${one as "check"}`)}: ${text.title(item.title)}`}
      aria-disabled={off || undefined}
      onClick={() => {
        if (one === "withdraw" || one === "close") show({ sheet: "end", end: { decision: one, items } });
        else if (!off) void act({ decision: one as "check", items });
      }}
    >
      {t(`pro_a_${one as "check"}`)}
    </button>
  ));
}

type DecideProps = BodyProps & {
  approve: (more?: Partial<Extract<Step, { decision: "approve" }>>) => Promise<void>;
  missing: string[];
  unpicked: boolean;
  unread: boolean;
  waits: boolean;
};
/** What stands in the way of the approval, and what the person can decide. */
function Decide({ data, act, busy, show, approve, missing, unpicked, unread, waits }: DecideProps) {
  const { state, text, place } = useApp();
  const { t } = text;
  const words = useProposalWords();
  const { row, list, change, decisions, blocked_by, approved, similar, scope_needed, may_activate } = data;
  const [scope, setScope] = useState<"this" | "all" | "">("");
  const [activate, setActivate] = useState(false);
  const [checked, setChecked] = useState("");
  const off = busy || !state.online;
  // A check, another attempt and a closing name an item of a list. They stand beside that item.
  const perItem = ["check", "retry", "close"];
  const can = (decision: Data["decisions"][number]) =>
    decisions.includes(decision) && !(list && perItem.includes(decision));
  const limit = data.fields.some(({ field }) => field === "checked_on");
  const own = (row.kind === "entry" || row.kind === "rule" || row.kind === "appointment") && !approved;
  const revision = row.revision;
  const names = {
    approve: list
      ? t("pro_a_approve_list", { revision, items: words.items(list.length) })
      : own
        ? t(similar.length > 0 ? "pro_a_save_new" : "pro_a_confirm")
        : t("pro_a_approve", { revision }),
    check: t(row.kind === "task_change" ? "pro_a_check_list" : "pro_a_check_calendar"),
  };
  const why = blocked_by ?? (waits ? row.not_written_because : null);
  const then = {
    no_writer: "pro_still_possible",
    client_paused: "pro_still_possible",
    no_health_right: "pro_still_possible",
    target_not_allowed: "pro_allow_first",
    text_needed: "pro_look_at_text",
    out_of_date: list ? "pro_leave_out_first" : "pro_old_value",
  } as const;
  const stands: ReactNode[] = [
    why && `${t(`pro_not_${why}`)} ${t(then[why])}`,
    waits && data.waits_for_health_client && t("pro_health_client"),
    waits && missing.length > 0 && t("pro_never_fills", { fields: missing.map(words.field).join(", ") }),
    unpicked && t("pro_not_picked"),
    waits && scope_needed && !scope && t("pro_ends_first"),
  ].filter(Boolean);
  const blocked =
    !can("approve") ||
    blocked_by !== null ||
    missing.length > 0 ||
    unpicked ||
    unread ||
    (scope_needed && !scope) ||
    off;
  const later = can("check") && !can("retry") && !list && !data.stages.ended;
  const ends = (["withdraw", "close"] as const).filter(can);
  const correct = can("correct") && (list !== null || change !== null || formOf(data) !== null);
  const button = (name: string, press: () => void, how: { primary?: boolean; off?: boolean } = {}) => (
    <button
      key={name}
      type="button"
      className={how.primary ? "button primary" : "button"}
      aria-disabled={how.off || undefined}
      onClick={() => !how.off && press()}
    >
      {name}
    </button>
  );
  if (!waits && decisions.length === 0) return null;
  return (
    <Panel title={t("pro_your_decision")}>
      {waits && row.kind === "appointment" && !approved && <p>{t("pro_a_confirm_makes")}</p>}
      {waits && row.kind === "rule" && (
        <>
          <p>{t("pro_rule_note")}</p>
          {may_activate ? (
            <div className="switch-row">
              <span aria-hidden="true">{t("pro_rule_active")}</span>
              <Switch label={t("pro_rule_active")} on={activate} toggle={() => setActivate(!activate)} />
            </div>
          ) : (
            <p>{t("pro_rule_owner")}</p>
          )}
          <Note>{t("pro_rule_words")}</Note>
        </>
      )}
      {waits && limit && (
        <>
          <Field label={t("pro_checked")} type="date" max={place.today} value={checked} onChange={setChecked} />
          <Note>{t("pro_checked_note")}</Note>
        </>
      )}
      {waits && scope_needed && (
        <Choice<"this" | "all" | "">
          label={t("pro_ends")}
          options={[
            { value: "this", name: t("task_scope_this") },
            { value: "all", name: t("task_scope_all") },
          ]}
          value={scope}
          choose={setScope}
        />
      )}
      {stands.map((one, at) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the sentences keep their order.
        <p key={at} className="line tone-approval">
          {one}
        </p>
      ))}
      {later && <p>{t("pro_retry_later")}</p>}
      <div className="actions">
        {waits &&
          button(
            names.approve,
            () =>
              void approve({
                ...(scope_needed && scope && { scope }),
                ...(activate && { activate }),
                ...(checked && { checked_on: checked }),
              }),
            { primary: true, off: blocked },
          )}
        {correct && button(t(list ? "pro_a_leave_out" : "pro_a_correct"), () => show({ sheet: "correct" }))}
        {can("reject") &&
          (approved
            ? button(t("pro_a_keep", { revision: approved.revision }), () => void act({ decision: "reject" }), { off })
            : button(t(list ? "pro_a_reject_all" : "pro_a_reject"), () => show({ sheet: "reject" })))}
        {can("decline") && button(t("pro_a_decline"), () => show({ sheet: "decline" }))}
        {can("check") && button(names.check, () => void act({ decision: "check" }), { primary: !waits, off })}
        {(can("retry") || later) &&
          button(t("pro_a_retry"), () => void act({ decision: "retry" }), { off: off || later })}
        {ends.map((decision) =>
          button(t(list && decision === "withdraw" ? "pro_a_withdraw_rest" : `pro_a_${decision}`), () =>
            show({ sheet: "end", end: { decision } }),
          ),
        )}
        {why === "target_not_allowed" && (
          <Link className="button" to="/sources">
            {t("pro_open_sources")}
          </Link>
        )}
      </div>
    </Panel>
  );
}
