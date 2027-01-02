// SCR-DETAIL and SCR-EVIDENCE: one record with its comparison, its sources, its history and the origin of each fact.
import { Fragment, type ReactNode, useEffect, useRef } from "react";
import { lateness } from "../counts.ts";
import { formatDate, formatDay, formatMoney, formatPercent } from "../format.ts";
import { Icon } from "../icons.tsx";
import {
  Chip,
  Link,
  Note,
  Outside,
  Panel,
  Screen,
  SubHeader,
  Table,
  type Tone,
  useAnswer,
  useApp,
  Waiting,
} from "../parts.tsx";
import { type Bucket, enteredPath, itemPath, originalAddress } from "../route.ts";
import { goBack } from "../router.ts";
import { targetOf } from "../row.tsx";
import type { Copy } from "../store.ts";
import type { TextKey } from "../text.ts";
import type { Detail, RecordDetail } from "../types.ts";
import { WaitingAmounts } from "./amounts.tsx";
import { isClosed, OlderCopy } from "./answered.tsx";
import { CaseLine, CaseParts } from "./case.tsx";
import { Differences } from "./difference.tsx";
import { UrgentNotice } from "./notice.tsx";
import { NotFound } from "./plain.tsx";
import { Propose } from "./propose.tsx";

type Event = Detail["data"];
type Source = Event["evidence"][number];
type Fact = Event["facts"][number];
const MAP_LIMIT = 4;

function useNames() {
  const { text, place } = useApp();
  const { t } = text;
  const kind = (source: Source): TextKey =>
    source.kind === "mail_reference" ? "mail_message" : source.kind === "meeting_note" ? "meeting_note" : "document";
  return {
    name: (source: Source) => source.name ?? t(kind(source)),
    revision: ({ revision }: Source) => (revision === null ? "" : t("revision", { revision })),
    /** The day that puts a source in its order. It stands only where the service says something about it. */
    day: ({ received_at: came, document_date: dated }: Source): string => {
      if (came !== undefined) return came ? t("ev_received", { when: formatDay(came, place) }) : t("ev_not_received");
      if (dated === undefined) return "";
      return dated ? t("ev_dated", { day: formatDate(dated, place.zone, place.locale) }) : t("ev_not_dated");
    },
    icon: ({ kind }: Source) => (kind === "mail_reference" ? "mail" : "document") as "mail" | "document",
  };
}

/** "2 of 5" in the list that the record was opened from. */
function Position({ id, from }: { id: string; from: Bucket | null }) {
  const { store, state, text } = useApp();
  const { t, word } = text;
  const list = from ? state.lists[from]?.value : undefined;
  useEffect(() => {
    if (from) store.openList(from);
  }, [store, from]);
  if (!from || !list) return null;
  const at = list.rows.findIndex(({ record_id }) => record_id === id);
  const row = list.rows[at];
  if (!row) return null;
  const step = (key: "previous" | "following", other: (typeof list.rows)[number] | undefined) =>
    other ? (
      <Link className="button small" to={targetOf(other)} from={from} replace>
        {t(key)}
      </Link>
    ) : (
      <span className="button small" aria-disabled="true">
        {t(key)}
      </span>
    );
  return (
    <nav className="position" aria-label={t("position_nav")}>
      <p>{t("position", { rank: row.rank, total: list.last.data.total, list: word(`bucket.${from}`) })}</p>
      {step("previous", list.rows[at - 1])}
      {step("following", list.rows[at + 1])}
    </nav>
  );
}

const STATE_TONE: Record<string, Tone> = {
  ...{ awaiting_decision: "approval", pending_approval: "approval", waiting: "waiting", proposed: "suggestion" },
};
function Summary({ detail: { data: event, as_of } }: { detail: Detail }) {
  const { text, place } = useApp();
  const { t } = text;
  const tone = STATE_TONE[event.state];
  const due = lateness(event, place.today, as_of);
  return (
    <section className="panel lead">
      <div className="lead-top">
        {event.due && <Chip tone={due ?? "plain"}>{t("due_on", { when: formatDay(event.due, place) })}</Chip>}
        {tone && (
          <Chip tone={tone}>
            {tone === "approval"
              ? t("decision_open")
              : tone === "waiting"
                ? text.word("status.waiting")
                : text.word("proposal.proposed")}
          </Chip>
        )}
      </div>
      <h2>{text.title(event.title)}</h2>
      {!event.due && <p>{t("no_due")}</p>}
      {event.next_reminder && <p>{t("reminder_on", { when: formatDay(event.next_reminder, place) })}</p>}
      <p className="muted">{t("decision_later")}</p>
    </section>
  );
}

function Comparison({ set }: { set: Event["comparison"][number] }) {
  const { text } = useApp();
  const { t } = text;
  const { currency, lines, difference, payment_evidence, withheld } = set;
  const name = ({ kind, revision }: (typeof lines)[number]) =>
    kind === "quote"
      ? revision === null
        ? t("line_quote_plain")
        : t("line_quote", { revision })
      : t(kind === "term" ? "line_term" : "line_payment");
  const gone = withheld && <p>{t("amount_withheld", { currency })}</p>;
  if (lines.length === 0) return <Panel title={t("comparison")}>{gone}</Panel>;
  const largest = Math.max(...lines.map(({ amount }) => Number(amount)), 1);
  const against = (line: (typeof lines)[number]): ReactNode => {
    if (line.kind === "term") return t("baseline");
    if (!line.current) return t("replaced");
    if (line.kind !== "quote" || !difference) return "–";
    return (
      <b>
        {formatMoney(difference.amount, true)} ({formatPercent(difference.percent)})
      </b>
    );
  };
  const rows: { id: string; cells: ReactNode[] }[] = lines.map((line, at) => ({
    id: `${at}`,
    cells: [
      <>
        {name(line)}
        <small>{line.document_date ?? t(line.current ? "current" : "replaced")}</small>
      </>,
      <Fragment key="amount">
        {line.current ? <b>{formatMoney(line.amount)}</b> : <s>{formatMoney(line.amount)}</s>}
      </Fragment>,
      <Fragment key="difference">{against(line)}</Fragment>,
    ],
  }));
  if (!lines.some(({ kind }) => kind === "payment"))
    rows.push({
      id: "payment",
      cells: [
        t("payment_evidence"),
        "–",
        payment_evidence === "missing" ? (
          <Chip key="payment" tone="unknown" bare>
            {t("missing")}
          </Chip>
        ) : (
          t("present")
        ),
      ],
    });
  return (
    <Panel title={t("comparison")}>
      {gone}
      <div
        className="bars"
        role="img"
        aria-label={t("bars_label", {
          currency,
          lines: lines
            .map((line) => `${name(line)} ${formatMoney(line.amount)}${line.current ? "" : `, ${t("replaced")}`}`)
            .join("; "),
        })}
      >
        {lines.map((line, at) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the lines of one answer keep their order.
          <div key={at} className="bar">
            <span>{name(line)}</span>
            <span className="bar-track">
              <i
                className={line.current ? "bar-fill" : "bar-fill hatched"}
                style={{ width: `${(Number(line.amount) / largest) * 100}%` }}
              />
            </span>
            <span className="bar-value">{formatMoney(line.amount)}</span>
          </div>
        ))}
      </div>
      <ul className="legend">
        <li>
          <i className="swatch series" /> {t("current")}
        </li>
        {lines.some(({ current }) => !current) && (
          <li>
            <i className="swatch hatched" /> {t("replaced")}
          </li>
        )}
      </ul>
      <Table
        label={t("comparison")}
        columns={[
          { head: t("col_document"), width: 38 },
          { head: t("col_premium", { currency }), width: 27, right: true },
          { head: t("col_difference"), width: 35, right: true },
        ]}
        rows={rows}
      />
      <Note>{t("quote_note")}</Note>
    </Panel>
  );
}

function Original({ source, children }: { source: Source; children: ReactNode }) {
  const { t } = useApp().text;
  const { name } = useNames();
  if (!source.available)
    return (
      <Chip tone="unknown" bare>
        {t("not_openable")}
      </Chip>
    );
  return (
    <Outside
      className="more"
      href={originalAddress(source.id)}
      aria-label={`${t("open_original")}: ${name(source)}, ${t("opens_new")}`}
    >
      {children}
      <Icon name="external" size={16} />
    </Outside>
  );
}

function Evidence({ id, event, from }: { id: string; event: Event; from: Bucket | null }) {
  const { t } = useApp().text;
  const { name, revision, day, icon } = useNames();
  const { evidence } = event;
  return (
    <Panel
      title={t("evidence_count", { count: evidence.length })}
      aside={
        evidence.length > 0 && (
          <Link className="more" to={itemPath(id, true)} from={from}>
            {t("evidence_map")}
            <Icon name="chevron" size={14} />
          </Link>
        )
      }
    >
      {evidence.length === 0 && <p>{t("evidence_none")}</p>}
      <ul>
        {evidence.map((source) => (
          <li key={source.id} className="row">
            <span className="row-icon">
              <Icon name={icon(source)} />
            </span>
            <span className="row-body">
              <strong>{name(source)}</strong>
              <span>{[source.source_alias, revision(source), day(source)].filter(Boolean).join(" · ")}</span>
              {source.sender_calls_urgent && <span>{t("ev_calls_urgent")}</span>}
            </span>
            <Original source={source}>{null}</Original>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function useFactValue() {
  const { place } = useApp();
  return ({ value, unit }: Fact): string => {
    if (value === null) return "";
    if (unit === "date") return formatDate(value, place.zone, place.locale);
    if (unit === "instant") return formatDay(value, place);
    if (unit && /^[A-Z]{3}$/.test(unit)) return `${formatMoney(value)} ${unit}`;
    return unit ? `${value} ${unit}` : value;
  };
}

const FACT_TONE: Record<Fact["state"], Tone> = {
  ...{ current: "ok", replaced: "stale", disputed: "partial", missing: "unknown" },
};
function Facts({ facts }: { facts: Fact[] }) {
  const { text } = useApp();
  const { t } = text;
  const shownValue = useFactValue();
  return (
    <Panel title={t("facts")}>
      <Table
        label={t("facts")}
        columns={[
          { head: t("fact"), width: 46 },
          { head: t("origin"), width: 27 },
          { head: t("state"), width: 27 },
        ]}
        rows={facts.map((fact, at) => ({
          id: `${at}`,
          cells: [
            <>
              {text.word(fact.label_key)}
              {fact.value !== null && <small>{shownValue(fact)}</small>}
            </>,
            t(`o_${fact.origin}`),
            <Chip key="state" tone={FACT_TONE[fact.state]} bare>
              {t(`s_${fact.state}`)}
            </Chip>,
          ],
        }))}
      />
    </Panel>
  );
}

function History({ history }: { history: Event["history"] }) {
  const { text, place } = useApp();
  return (
    <Panel title={text.t("history")}>
      <ol className="timeline">
        {history.map(({ row_version, recorded_at, actor, change }) => (
          <li key={`${row_version} ${recorded_at}`}>
            <time dateTime={recorded_at}>{formatDay(recorded_at, place)}</time>
            <span>
              <strong>{text.phrase(change)}</strong> {text.t(`by_${actor}`)}
            </span>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

/** What each source is good for, read from the facts that name it. */
function supportOf(source: Source, facts: Fact[]) {
  const own = facts.filter(({ evidence }) => evidence.includes(source.id));
  const relation: TextKey =
    own.length === 0 ? "linked_only" : own.every(({ state }) => state === "replaced") ? "replaced_support" : "supports";
  return { own, relation };
}

function EvidenceMap({ event }: { event: Event }) {
  const { text } = useApp();
  const { t } = text;
  const { name, revision } = useNames();
  const { evidence, facts } = event;
  const half = Math.ceil(evidence.length / 2);
  const line = (sources: Source[], below: boolean) => {
    if (sources.length === 0) return null;
    const x = (at: number) => ((at + 0.5) / sources.length) * 100;
    const nodes = (
      <div className="map-nodes" key="nodes">
        {sources.map((source) => (
          <span key={source.id} className="map-node">
            <b>{name(source)}</b>
            <span>{[source.source_alias, revision(source)].filter(Boolean).join(" · ")}</span>
          </span>
        ))}
      </div>
    );
    const edges = (
      <div className="map-edges" key="edges">
        <svg viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true">
          {sources.map((source, at) => (
            <line
              key={source.id}
              x1={x(at)}
              x2={50}
              y1={below ? 10 : 0}
              y2={below ? 0 : 10}
              className={supportOf(source, facts).relation}
            />
          ))}
        </svg>
        {sources.map((source, at) => (
          <span key={source.id} style={{ left: `${x(at)}%` }}>
            {t(supportOf(source, facts).relation)}
          </span>
        ))}
      </div>
    );
    return below ? [edges, nodes] : [nodes, edges];
  };
  return (
    <div
      className="map"
      role="img"
      aria-label={t("map_label", { count: evidence.length, sources: evidence.map(name).join(", ") })}
    >
      {line(evidence.slice(0, half), false)}
      <span className="map-node hub">
        <b>{text.title(event.title)}</b>
        <span>{t("this_record")}</span>
      </span>
      {line(evidence.slice(half), true)}
    </div>
  );
}

function EvidenceSheet({ id, event, from }: { id: string; event: Event; from: Bucket | null }) {
  const { text } = useApp();
  const { t } = text;
  const { name, revision, day } = useNames();
  const sheet = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = sheet.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  const close = () => goBack(itemPath(id), from);
  const { evidence, facts } = event;
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: the Escape key arrives as the cancel event.
    <dialog
      ref={sheet}
      className="sheet"
      aria-labelledby="sheet-title"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => event.target === sheet.current && close()}
    >
      <div className="sheet-body">
        <div className="panel-head">
          <h2 id="sheet-title">{t("evidence_count", { count: evidence.length })}</h2>
          <button type="button" className="round" aria-label={t("close")} onClick={close}>
            <Icon name="close" size={20} />
          </button>
        </div>
        {evidence.length === 0 ? (
          <p>{t("evidence_none")}</p>
        ) : (
          <>
            {evidence.length <= MAP_LIMIT ? <EvidenceMap event={event} /> : <p>{t("map_many")}</p>}
            <Table
              label={t("evidence")}
              columns={[
                { head: t("source"), width: 34 },
                { head: t("why_linked"), width: 34 },
                { head: t("open_original"), width: 32 },
              ]}
              rows={evidence.map((source) => ({
                id: source.id,
                cells: [
                  <>
                    {name(source)}
                    <small>{source.source_alias}</small>
                    {source.revision !== null && <small>{revision(source)}</small>}
                    {day(source) && <small>{day(source)}</small>}
                    {source.sender_calls_urgent && <small>{t("ev_calls_urgent")}</small>}
                  </>,
                  supportOf(source, facts).own.length === 0 ? (
                    t("linked_only")
                  ) : (
                    <ul key="own" className="plain">
                      {supportOf(source, facts).own.map(({ label_key, state }) => (
                        <li key={label_key}>
                          {text.word(label_key)}
                          {state === "replaced" && <small>{t("s_replaced")}</small>}
                        </li>
                      ))}
                    </ul>
                  ),
                  <Original key="open" source={source}>
                    {t("open")}
                  </Original>,
                ],
              }))}
            />
            <Note>{t("original_note")}</Note>
          </>
        )}
      </div>
    </dialog>
  );
}

/** The way to correct or withdraw an entry of the log. The service says which one a person entered and may still change. */
function ChangeEntry({ id }: { id: string }) {
  const { t } = useApp().text;
  const { value } = useAnswer<RecordDetail>({ path: `/api/v1/records/event/${encodeURIComponent(id)}` });
  const steps = value?.data.steps;
  if (!steps?.correct && !steps?.withdraw) return null;
  return (
    <p>
      <Link className="more" to={enteredPath("event", id)}>
        {t("rec_change")}
      </Link>
    </p>
  );
}

const LOGGED = ["event", "decision", "review"];
/** What has a time of its own. The deadline of another record is an open item, and is proposed on its page. */
const IN_CALENDAR = ["event", "appointment"];
const OVER = ["cancelled", "withdrawn", "done", "closed"];
type Props = { copy: Copy; id: string; evidence: boolean; from: Bucket | null };
export function ItemScreen({ id, evidence, from }: Props) {
  const { text, place } = useApp();
  const { value, failure, question, again } = useAnswer<Detail>({ path: `/api/v1/events/${encodeURIComponent(id)}` });
  if (isClosed(failure)) return <NotFound />;
  const event = value?.data;
  const service = event?.service ? text.service(event.service) : null;
  const urgent = event?.notice?.state === "open";
  const tab = from === "agenda_today" ? "/agenda" : "/";
  return (
    <Screen
      tab={tab}
      header={
        <SubHeader
          title={urgent ? text.t("urg_title") : event ? text.title(event.title) : text.t("this_record")}
          sub={event?.case ? <CaseLine one={event.case} version={event.row_version} /> : service}
        />
      }
    >
      <Position id={id} from={from} />
      {!event ? (
        <Waiting failure={failure} retry={again} />
      ) : (
        <>
          <OlderCopy failure={failure} />
          {event.notice && <UrgentNotice notice={event.notice} title={text.title(event.title)} shown={question} />}
          <Differences id={id} all={event.difference ?? []} shown={question} />
          {event.case ? (
            <CaseParts
              title={text.title(event.title)}
              id={id}
              version={event.row_version}
              one={event.case}
              shown={question}
            />
          ) : (
            <>
              <Summary detail={value} />
              {LOGGED.includes(event.kind) && <ChangeEntry id={id} />}
              {IN_CALENDAR.includes(event.kind) &&
                !event.notice &&
                !OVER.includes(event.state) &&
                (event.due === null || event.due >= place.today) && (
                  <Propose kind="event" id={id} version={event.row_version} shown={question} />
                )}
              <WaitingAmounts id={id} event={event} shown={question} />
              {event.comparison.map(
                (set) => (set.withheld || set.lines.length > 0) && <Comparison key={set.currency} set={set} />,
              )}
            </>
          )}
          <Evidence id={id} event={event} from={from} />
          <History history={event.history} />
          {event.facts.length > 0 && <Facts facts={event.facts} />}
          {evidence && <EvidenceSheet id={id} event={event} from={from} />}
        </>
      )}
    </Screen>
  );
}
