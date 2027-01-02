// SCR-DETAIL/differs: Aidar and a calendar or a task list hold two values. Aidar never decides which one holds: the page
// shows both and asks (UX 16.6).
import { useState } from "react";
import { formatDate, formatNear } from "../format.ts";
import { Chip, Link, Note, Panel, Table, useApp } from "../parts.tsx";
import { useProposalWords } from "../proposal-words.ts";
import { proposalPath } from "../route.ts";
import { Refusal, type Refused, Said } from "../sheet.tsx";
import type { Question } from "../store.ts";
import type { AnswerDifferenceInput, Difference, DifferenceReceipt } from "../types.ts";
import { useValues } from "../values.ts";

type Answer = AnswerDifferenceInput["answer"];
/** What the calendar's side of the two values does, when the person takes it */
type Does = Difference["provider_does"];
type Result = { target: string; name: string; does: Does } & ({ receipt: DifferenceReceipt } | { refused: Refused });
type Props = { id: string; all: Difference[]; shown: Question };
export function Differences({ id, all, shown }: Props) {
  const { store, state } = useApp();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const off = busy || !state.online;
  async function give(one: Difference, answer: Answer): Promise<void> {
    if (off) return;
    setBusy(true);
    setResult(null);
    // The value that the page showed is named by its time, so that an answer never takes one that nobody saw.
    const at = one.basis === "read" ? { read_at: one.read_at } : { base_at: one.base_at };
    const input = { target: one.target, answer, event_version: one.version, ...at } as AnswerDifferenceInput;
    const path = `/api/v1/events/${encodeURIComponent(id)}/difference`;
    const sent = await store.send<DifferenceReceipt>(path, input, shown);
    setBusy(false);
    if (!sent) return;
    const about = { target: one.target, name: one.source_alias, does: one.provider_does };
    setResult({ ...about, ...("failure" in sent ? { refused: sent } : { receipt: sent.value }) });
  }
  const refused = result && "refused" in result ? result : null;
  return (
    <>
      {result && "receipt" in result && <Done {...result} />}
      {refused && !all.some(({ target }) => target === refused.target) && <Refusal refused={refused.refused} />}
      {all.map((one) => (
        <One
          key={one.target}
          {...{ one, off }}
          give={(answer) => give(one, answer)}
          refused={refused?.target === one.target ? refused.refused : null}
        />
      ))}
    </>
  );
}

function Done({ receipt, name, does }: { receipt: DifferenceReceipt; name: string; does: Does }) {
  const { text, place } = useApp();
  const { t } = text;
  const { disposition, reminder_on, kept_next, ended_changes, proposal } = receipt;
  const line = (words: string) => <span className="block">{words}</span>;
  return (
    <Said>
      {t(disposition === "provider" && does && does !== "takes" ? `dif_did_${does}` : `dif_done_${disposition}`, {
        name,
      })}{" "}
      {proposal && (
        <Link className="more" to={proposalPath(proposal)}>
          {t("dif_open_proposal")}
        </Link>
      )}
      {reminder_on && line(t("dif_reminder_on", { day: formatDate(reminder_on, place.zone, place.locale, false) }))}
      {kept_next && line(t("dif_kept_next", { title: text.title(kept_next.title) }))}
      {ended_changes.length > 0 &&
        line(t("task_ended_changes", { titles: ended_changes.map(({ title }) => text.title(title)).join(", ") }))}
    </Said>
  );
}

type OneProps = { one: Difference; give: (answer: Answer) => void; off: boolean; refused: Refused | null };
function One({ one, give, off, refused }: OneProps) {
  const { text, place } = useApp();
  const { t } = text;
  const { value } = useValues();
  const { source_alias: name, state, fields, answers, answered_on } = one;
  const day = (on: string) => formatDate(on, place.zone, place.locale, false);
  const when = one.read_at && formatNear(one.read_at, place);
  const none = one.provider_does === "withdraws";
  const named = (side: "aidar" | "other") =>
    fields.map((field) => (field[side].value ? value(field.field, field[side].value) : t("pro_no_entry"))).join(", ");
  const provider = () => {
    if (none) return t("dif_keep_none");
    return one.basis === "read"
      ? t("dif_keep_other", { value: named("other"), name })
      : t("dif_keep_before", { value: named("other") });
  };
  const words: Record<Answer, () => string> = {
    provider,
    aidar: () => t("dif_keep_aidar", { value: named("aidar") }),
    send: () => t("dif_send", { value: named("aidar"), name }),
  };
  const open = state === "open";
  const offered =
    state === "on_the_way" ? [] : (["provider", "aidar", "send"] as const).filter((a) => answers.includes(a));
  const title = t(open ? "dif_which" : state === "answered" ? "dif_differs" : "dif_on_way", { name });
  return (
    <div className="difference">
      <section className={`panel${open ? " lead" : ""}`}>
        {open && <Chip tone="partial">{t("dif_differs", { name })}</Chip>}
        <h2>{title}</h2>
        {open && <p>{t("dif_nothing")}</p>}
        {state === "on_the_way" && <p>{t("dif_on_way_body", { name })}</p>}
        {state === "answered" && (
          <p>
            {answered_on && <b>{t("dif_kept", { day: day(answered_on) })}</b>} {t("dif_kept_body", { name })}
          </p>
        )}
        {one.no_entry && <p>{when ? t("dif_gone", { name, when }) : t("dif_never", { name })}</p>}
        <Values one={one} title={title} />
        {open && offered.length === 1 && offered[0] === "aidar" && <p>{t("dif_not_known", { name })}</p>}
        {refused && <Refusal refused={refused} />}
        {offered.length > 0 && (
          <div className="actions stacked">
            {offered.map((answer, at) => (
              <button
                key={answer}
                type="button"
                className={open && at === 0 ? "button primary" : "button"}
                aria-disabled={off || undefined}
                onClick={() => give(answer)}
              >
                {words[answer]()}
              </button>
            ))}
          </div>
        )}
      </section>
      {offered.length > 0 && <Meaning {...{ one, offered }} />}
      {open && (
        <Panel title={t("dif_until")}>
          <p>{t("dif_until_body")}</p>
        </Panel>
      )}
    </div>
  );
}

function Values({ one: { source_alias: name, basis, fields }, title }: { one: Difference; title: string }) {
  const { text, place } = useApp();
  const { t } = text;
  const { value } = useValues();
  const words = useProposalWords();
  const cell = ({ field, reminder_uses, ...sides }: Difference["fields"][number], side: "aidar" | "other") => {
    const { value: given, by, at } = sides[side];
    const when = at && formatNear(at, place);
    const from = () => {
      if (!when) return null;
      if (side === "other") return t(basis === "read" ? "dif_read" : "dif_since", { when });
      if (by === "user") return t("dif_by_you", { when });
      return t("dif_by_other", { who: by === "provider" ? name : by === "client" ? t("by_client") : "Aidar", when });
    };
    return (
      <>
        <b>{given ? value(field, given) : t(side === "other" ? "pro_no_entry" : "not_recorded")}</b>{" "}
        {when && <small className="block">{from()}</small>}{" "}
        {reminder_uses === side && <small className="block">{t("dif_reminder_by")}</small>}
      </>
    );
  };
  return (
    <Table
      label={title}
      columns={[
        { head: t("pro_field"), width: 24 },
        { head: t(basis === "read" ? "dif_in_other" : "dif_before", { name }), width: 38 },
        { head: t("dif_in_aidar"), width: 38 },
      ]}
      rows={fields.map((field) => ({
        id: field.field,
        cells: [words.label(field.field), cell(field, "other"), cell(field, "aidar")],
      }))}
    />
  );
}

function Meaning({
  one: { source_alias: name, basis, provider_does },
  offered,
}: {
  one: Difference;
  offered: Answer[];
}) {
  const { t } = useApp().text;
  const none = provider_does === "withdraws";
  const does = none
    ? "dif_does_none"
    : provider_does && provider_does !== "takes"
      ? (`dif_does_${provider_does}` as const)
      : "dif_does_provider";
  const first = none ? "none" : basis === "read" ? "provider" : "before";
  const rows = {
    provider: [t(`dif_a_${first}`, { name }), t(does), t("dif_there_nothing")],
    aidar: [t("dif_a_aidar"), t("dif_does_aidar"), t("dif_there_nothing")],
    send: [t("dif_a_send"), t("dif_does_send"), t("dif_there_send")],
  };
  return (
    <Panel title={t("dif_what")}>
      <Table
        label={t("dif_what")}
        columns={[
          { head: t("dif_answer"), width: 28 },
          { head: t("dif_in_aidar"), width: 42 },
          { head: t("dif_in_other", { name }), width: 30 },
        ]}
        rows={offered.map((answer) => ({ id: answer, cells: rows[answer] }))}
      />
      <Note>{t("dif_every_field")}</Note>
    </Panel>
  );
}
