// An amount that Aidar could not put in order waits here for the person (Data Design 09 rule 6, API 05C; row A-75).
import { useState } from "react";
import type { FailureCode } from "../api.ts";
import { formatDay, formatMoney } from "../format.ts";
import { Icon } from "../icons.tsx";
import { Chip, Note, Outside, Panel, Table, useApp } from "../parts.tsx";
import { originalAddress } from "../route.ts";
import type { Question } from "../store.ts";
import type { AmountReceipt, ChooseAmountInput, Detail } from "../types.ts";

type Event = Detail["data"];
type Waiting = Event["comparison"][number]["waiting"][number];
type Named = Pick<Waiting, "evidence" | "source_alias" | "name" | "received_at" | "first_seen" | "amount">;
type Result = { failure: FailureCode; version: number } | { current: AmountReceipt["current"] };
type Props = { id: string; event: Event; shown: Question };

/** The answer is said here, above all that waits: what was answered is not in the list any more. */
export function WaitingAmounts({ id, event, shown }: Props) {
  const { store, state, text } = useApp();
  const { t } = text;
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const blocked = busy || !state.online;
  async function choose(evidence: string, answer: ChooseAmountInput["answer"]) {
    if (blocked) return;
    setBusy(true);
    setResult(null);
    const input: ChooseAmountInput = { evidence, answer, expected_version: event.row_version };
    const path = `/api/v1/events/${encodeURIComponent(id)}/waiting-amounts`;
    const sent = await store.send<AmountReceipt>(path, input, shown);
    setBusy(false);
    if (!sent) return;
    setResult("failure" in sent ? { failure: sent.failure, version: event.row_version } : sent.value);
  }
  const uncertain = result && "failure" in result && ["OFFLINE", "UNAVAILABLE"].includes(result.failure);
  // The outcome of a lost answer is known as soon as the record itself has moved on.
  const settled = uncertain && result.version !== event.row_version;
  return (
    <>
      {result && "current" in result && (
        <p className="line tone-ok" role="status">
          <Icon name="check" size={16} />
          <span>{result.current ? t("amount_stands", { amount: say(result.current) }) : t("amount_aside")}</span>
        </p>
      )}
      {result && "failure" in result && !settled && (
        <p className="line tone-failed" role="alert">
          <Icon name="failed" size={16} />
          <span>
            {t(uncertain ? "outcome_unknown" : "not_recorded_answer")}
            {["STALE_VERSION", "INVALID"].includes(result.failure) && ` ${t("amount_moved")}`}
          </span>
        </p>
      )}
      {event.comparison.flatMap(({ currency, waiting }) =>
        waiting.map((one) => <OneAmount key={one.evidence} {...{ one, currency, blocked, choose }} />),
      )}
    </>
  );
}
const say = ({ amount, currency }: { amount: string; currency: string }) => `${formatMoney(amount)} ${currency}`;

type OneProps = {
  one: Waiting;
  currency: string;
  blocked: boolean;
  choose: (evidence: string, answer: ChooseAmountInput["answer"]) => void;
};
function OneAmount({ one, currency, blocked, choose }: OneProps) {
  const { text, place } = useApp();
  const { t } = text;
  const standing = one.others.find(({ current }) => current);
  const row = (named: Named, state: "waits" | "current" | null) => ({
    id: `${named.evidence} ${named.amount}`,
    cells: [
      <>
        {formatMoney(named.amount)}{" "}
        {state && (
          <Chip tone={state === "waits" ? "approval" : "ok"} bare>
            {t(state === "waits" ? "amount_waits" : "current")}
          </Chip>
        )}
      </>,
      <>
        {/* A message has a name of its own only where the source gives one. */}
        {named.name ?? t("mail_message")} <small>{named.source_alias}</small>{" "}
        <Outside
          className="more"
          href={originalAddress(named.evidence)}
          aria-label={`${t("open_original")}: ${formatMoney(named.amount)}, ${t("opens_new")}`}
        >
          {t("open")}
          <Icon name="external" size={16} />
        </Outside>
      </>,
      named.received_at ? (
        formatDay(named.received_at, place)
      ) : (
        <>
          {named.name === null && t("amount_no_time")}{" "}
          <small>{t("amount_first_seen", { when: formatDay(named.first_seen, place) })}</small>
        </>
      ),
    ],
  });
  const button = (answer: ChooseAmountInput["answer"], words: string) => (
    <button
      type="button"
      className="button"
      aria-disabled={blocked || undefined}
      onClick={() => choose(one.evidence, answer)}
    >
      {words}
    </button>
  );
  return (
    <Panel title={t("amount_title")}>
      <p>{text.word(`held.${one.reason}`)}</p>
      <Table
        label={t("amount_title")}
        columns={[
          { head: t("amount_head", { currency }), width: 32 },
          { head: t("source"), width: 36 },
          { head: t("amount_received"), width: 32 },
        ]}
        rows={[row(one, "waits"), ...one.others.map((other) => row(other, other.current ? "current" : null))]}
      />
      {!one.choices.includes("use") && <p>{text.word("issue.keep_only")}</p>}
      <div className="actions">
        {one.choices.includes("use") && button("use", t("amount_use", { amount: say({ ...one, currency }) }))}
        {one.choices.includes("keep") &&
          button(
            "keep",
            standing
              ? t("amount_keep", { amount: say({ ...standing, currency }) })
              : t("amount_put_aside", { amount: say({ ...one, currency }) }),
          )}
      </div>
      <Note>{t("amount_note")}</Note>
    </Panel>
  );
}
