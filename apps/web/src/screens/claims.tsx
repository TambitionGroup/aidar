// SCR-CLAIMS: each statement that was found in a meeting note gets one answer of the person (UX 17.2). Nothing becomes
// knowledge, a record or a proposal before that answer.
import { type FormEvent, type ReactNode, useId, useState } from "react";
import type { FailureCode } from "../api.ts";
import { addDays } from "../format.ts";
import { Icon } from "../icons.tsx";
import { useSay } from "../lines.tsx";
import { Chip, Link, Note, Panel, Table, type Tone, useAnswer, useApp } from "../parts.tsx";
import { briefPath, historyPath } from "../route.ts";
import type { Question } from "../store.ts";
import type { Claim, ClaimReceipt, Claims, ReviewClaimInput } from "../types.ts";
import { Answered } from "./answered.tsx";
import { NotFound } from "./plain.tsx";

const REVIEW = "/api/v1/meetings/claims/review";
type Part = "accepted" | "rejected" | "pending";
const partOf = ({ state }: Claim): Part =>
  state === "confirmed" ? "accepted" : state === "declined" ? "rejected" : "pending";
const PART_TONE: Record<Part, Tone> = { accepted: "ok", rejected: "unknown", pending: "pending" };
const PARTS = Object.keys(PART_TONE) as Part[];
const EFFECTS = [
  ...(["decisions_recorded", "knowledge_versions", "proposals_created", "tasks_created"] as const),
  ...(["calendar_occurrences_moved", "earlier_briefs_changed"] as const),
];

function Overview({ claims }: { claims: Claim[] }) {
  const { t } = useApp().text;
  const count = (part: Part) => claims.filter((claim) => partOf(claim) === part).length;
  const parts = PARTS.map((part) => ({ part, number: count(part) })).filter(({ number }) => number > 0);
  const words = parts.map(({ part, number }) => `${t(part)} ${number}`);
  return (
    <Panel title={t(claims.length === 1 ? "claims_found_one" : "claims_found_many", { count: claims.length })}>
      <div className="stack" role="img" aria-label={words.join(", ")}>
        {parts.map(({ part, number }) => (
          <span
            key={part}
            data-part={`${part} ${number}`}
            className={`tone-${PART_TONE[part]}`}
            style={{ flexGrow: number }}
          />
        ))}
      </div>
      <ul className="legend">
        {parts.map(({ part }, at) => (
          <li key={part}>
            <Chip tone={PART_TONE[part]} bare>
              {words[at]}
            </Chip>
          </li>
        ))}
      </ul>
      <Note>{t("claims_rule")}</Note>
    </Panel>
  );
}

function StateChip({ claim }: { claim: Claim }) {
  const { text, place } = useApp();
  const { t } = text;
  const say = useSay();
  const part = partOf(claim);
  const when = claim.latest ? say.day(claim.latest.decided_at) : "";
  if (part !== "pending") return <Chip tone={PART_TONE[part]}>{t(`${part}_at`, { when })}</Chip>;
  if (claim.review_on && claim.review_on > place.today)
    return <Chip tone="waiting">{t("deferred_to", { day: say.day(claim.review_on) })}</Chip>;
  return <Chip tone="pending">{t("pending")}</Chip>;
}

type FieldProps = {
  label: string;
  type?: "text" | "date";
  value: string;
  onChange: (value: string) => void;
  min?: string;
};
function Field({ label, type = "text", value, onChange, min }: FieldProps) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} type={type} value={value} min={min} onChange={({ target }) => onChange(target.value)} />
    </div>
  );
}

type Change = NonNullable<ReviewClaimInput["change_kind"]>;
type Problem = { failure: FailureCode | "choose" | "empty"; now?: unknown; version: number };
type CardProps = { claim: Claim; shown: Question; onDone: (receipt: ClaimReceipt) => void };
function Card({ claim, shown, onDone }: CardProps) {
  const { store, state, text, place } = useApp();
  const { t } = text;
  const say = useSay();
  const { kind, latest, confirmed, value, note, row_version } = claim;
  const corrected = latest?.corrected ?? {};
  const known = kind === "decision" ? (value ?? "") : claim.text;
  const [open, setOpen] = useState<"correct" | "defer" | null>(null);
  const [change, setChange] = useState<Change | null>(null);
  const [from, setFrom] = useState<string | null>(null);
  const [words, setWords] = useState(known);
  const [owner, setOwner] = useState(claim.owner ?? "");
  const [due, setDue] = useState(claim.due_on ?? "");
  const [review, setReview] = useState(addDays(place.today, 7));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const blocked = !state.online || busy;
  const pending = claim.state === "proposed";
  // A correction goes back to the day that the note names. A later change begins on the day it was learned.
  const start = from ?? (change === "later_change" ? place.today : (claim.effective_on ?? place.today));
  const asks = kind === "decision" && pending && confirmed !== null;

  async function answer(given: Partial<ReviewClaimInput> & Pick<ReviewClaimInput, "disposition">) {
    if (blocked) return;
    const confirms = kind === "decision" && ["accept", "correct"].includes(given.disposition);
    if (confirms && asks && !change) return setProblem({ failure: "choose", version: row_version });
    setBusy(true);
    setProblem(null);
    const input: ReviewClaimInput = {
      ...{ claim_id: claim.claim_id, expected_version: row_version, ...given },
      ...(confirms && {
        ...{ change_kind: change ?? "correction", effective_on: start },
        expected_fact_version: confirmed?.version_id ?? null,
      }),
    };
    const sent = await store.send<ClaimReceipt>(REVIEW, input, shown);
    setBusy(false);
    if (!sent) return;
    if ("failure" in sent)
      return setProblem({ failure: sent.failure, now: sent.current.fact_value, version: row_version });
    setOpen(null);
    onDone(sent.value);
  }
  function save(event: FormEvent) {
    event.preventDefault();
    const said = words.trim();
    if (!said) return setProblem({ failure: "empty", version: row_version });
    const fixed: NonNullable<ReviewClaimInput["corrected"]> = {
      ...(said !== known && (kind === "decision" ? { value: said } : { statement: said })),
      ...(kind === "action" && owner.trim() !== (claim.owner ?? "") && { owner: owner.trim() || null }),
      ...(kind === "action" && due !== (claim.due_on ?? "") && { due_on: due || null }),
    };
    const changed = Object.keys(fixed).length > 0;
    return answer(changed ? { disposition: "correct", corrected: fixed } : { disposition: "accept" });
  }

  const button = (words: string, act: () => void, primary = false): ReactNode => (
    <button
      type="button"
      className={primary ? "button small primary" : "button small"}
      aria-disabled={blocked || undefined}
      onClick={() => !blocked && act()}
    >
      {words}
    </button>
  );
  const shownOwner = "owner" in corrected ? corrected.owner : claim.owner;
  const shownDue = "due_on" in corrected ? corrected.due_on : claim.due_on;
  const about = [
    t("note_revision", { revision: note.revision_no }),
    claim.locator?.position,
    kind === "action" && (shownOwner ? t("owner_is", { owner: shownOwner }) : t("no_owner")),
    kind === "action" && (shownDue ? t("due_day", { day: say.day(shownDue) }) : t("without_due")),
  ].filter(Boolean);
  const title = corrected.statement ?? (corrected.value ? t("decided_value", { value: corrected.value }) : claim.text);
  // The outcome of a lost answer is known as soon as the claim itself has moved on.
  const uncertain = problem && ["OFFLINE", "UNAVAILABLE"].includes(problem.failure);
  const alert = problem && !(uncertain && problem.version !== row_version) ? problem : null;
  return (
    <section className="panel" data-claim={claim.claim_id}>
      <div className="lead-top">
        <span className="tag">{t(`kind_${kind}`)}</span>
        <StateChip claim={claim} />
      </div>
      <h2>{title}</h2>
      {title !== claim.text && <p>{t("in_the_note", { text: claim.text })}</p>}
      <p className="muted">{about.join(" · ")}</p>
      {asks && confirmed && (
        <>
          <dl className="pairs">
            <dt>{t("recorded_now")}</dt>
            <dd>
              {confirmed.value.text}, {say.period(confirmed.effective)}
            </dd>
            <dt>{t("this_claim")}</dt>
            <dd>{value ?? claim.text}</dd>
          </dl>
          <p>
            <b>{t("how_related")}</b>
          </p>
          <fieldset className="choice" aria-label={t("how_related")}>
            {(["correction", "later_change"] as const).map((one) => (
              <button
                key={one}
                type="button"
                aria-pressed={change === one}
                onClick={() => {
                  setChange(one);
                  setFrom(null);
                  setProblem(null);
                }}
              >
                {t(`is_${one}`)}
              </button>
            ))}
          </fieldset>
          {change && (
            <>
              <Field label={t("holds_from")} type="date" value={start} onChange={setFrom} />
              <p className="muted">
                {t(`means_${change}`, {
                  ...{ value: words.trim() || (value ?? ""), day: say.day(start) },
                  before: confirmed.value.text,
                })}
              </p>
            </>
          )}
        </>
      )}
      {pending && open === "correct" && (
        <form className="fields" onSubmit={save}>
          <p className="muted">{t("in_the_note", { text: claim.text })}</p>
          <Field label={t(kind === "decision" ? "value_field" : "text_field")} value={words} onChange={setWords} />
          {kind === "action" && (
            <>
              <Field label={t("owner_field")} value={owner} onChange={setOwner} />
              <Field label={t("due_field")} type="date" value={due} onChange={setDue} />
            </>
          )}
          <div className="actions">
            <button type="submit" className="button small primary" aria-disabled={blocked || undefined}>
              {t("save_accept")}
            </button>
            {button(t("cancel"), () => setOpen(null))}
          </div>
        </form>
      )}
      {pending && open === "defer" && (
        <div className="fields">
          <Field label={t("ask_again")} type="date" min={addDays(place.today, 1)} value={review} onChange={setReview} />
          <div className="actions">
            {button(t("defer_until"), () => answer({ disposition: "defer", review_on: review }), true)}
            {button(t("cancel"), () => setOpen(null))}
          </div>
        </div>
      )}
      {alert && (
        <div className="line tone-failed" role="alert">
          <Icon name="failed" size={16} />
          <span>
            {alert.failure === "choose" || alert.failure === "empty"
              ? t(alert.failure === "choose" ? "choose_first" : "empty_text")
              : uncertain
                ? t("outcome_unknown")
                : t("not_recorded_answer")}
            {alert.failure === "STALE_VERSION" &&
              ` ${typeof alert.now === "string" ? t("changed_to", { value: alert.now }) : t("answered_elsewhere")}`}
            {alert.failure === "INVALID" && ` ${t("changed_since")}`}
          </span>
          {uncertain && (
            <button type="button" className="button small" onClick={() => store.open(shown)}>
              {t("check_now")}
            </button>
          )}
        </div>
      )}
      <div className="actions">
        {pending && open === null && (
          <>
            {button(t(kind === "action" ? "accept_mine" : "accept"), () => answer({ disposition: "accept" }), true)}
            {button(t("correct"), () => setOpen("correct"))}
            {button(t("defer"), () => setOpen("defer"))}
            {button(t("reject"), () => answer({ disposition: "reject" }))}
          </>
        )}
        {claim.undo_available && button(t("undo"), () => answer({ disposition: "undo" }))}
        {claim.state === "confirmed" && claim.fact && (
          <Link className="button small" to={historyPath(claim.fact)}>
            {t("open_history")}
          </Link>
        )}
      </div>
      {!state.online && (pending || claim.undo_available) && <Note icon="stale">{t("needs_connection")}</Note>}
    </section>
  );
}

function Done({ receipts }: { receipts: ClaimReceipt[] }) {
  const { t } = useApp().text;
  return (
    <Panel title={t("review_did")}>
      <Table
        label={t("review_did")}
        columns={[
          { head: t("effect"), width: 70 },
          { head: t("value"), width: 30, right: true },
        ]}
        rows={EFFECTS.map((name) => ({
          id: name,
          cells: [t(name), receipts.reduce((sum, { effects }) => sum + effects[name], 0)],
        }))}
      />
    </Panel>
  );
}

export function ClaimsScreen({ by, id }: { by: "event" | "claim"; id: string }) {
  const { t } = useApp().text;
  const say = useSay();
  const [receipts, setReceipts] = useState<ClaimReceipt[]>([]);
  const shown = { path: `/api/v1/meetings/claims?${new URLSearchParams({ [`${by}_id`]: id })}` };
  const answer = useAnswer<Claims>(shown);
  // The claims of an earlier revision that the newest one repeats are answered there.
  const present = (value: Claims) => value.data.claims.filter(({ state }) => state !== "superseded");
  if (by === "claim" && answer.value && answer.value.data.claims.length === 0) return <NotFound />;
  return (
    <Answered
      answer={answer}
      tab="/agenda"
      title={t("review_title")}
      back={by === "event" ? briefPath(id) : "/"}
      head={(value) => {
        const [first] = present(value);
        const read =
          first && t("note_read", { revision: first.note.revision_no, when: say.day(first.note.observed_at) });
        return { sub: [first?.meeting?.title, read].filter(Boolean).join(" · ") };
      }}
    >
      {(value) => {
        const claims = present(value);
        const other = claims.find(({ meeting }) => meeting)?.meeting;
        return claims.length === 0 ? (
          <Panel title={t("no_claims")}>
            <p>{t("no_claims_body")}</p>
          </Panel>
        ) : (
          <>
            <Overview claims={claims} />
            {claims.map((claim) => (
              <Card
                key={claim.claim_id}
                claim={claim}
                shown={shown}
                onDone={(receipt) => setReceipts((before) => [...before, receipt])}
              />
            ))}
            {receipts.length > 0 && <Done receipts={receipts} />}
            <Note icon="document">{t("what_stored")}</Note>
            {by === "claim" && other && (
              <div className="actions">
                <Link className="button small" to={briefPath(other.event_id)}>
                  {t("brief_title")}
                </Link>
              </div>
            )}
          </>
        );
      }}
    </Answered>
  );
}
