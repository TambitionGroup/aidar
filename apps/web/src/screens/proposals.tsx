// SCR-PROPOSALS: what waits for a decision, what failed and what is closed, and what was said in an AI client
// (UX 16.2, 16.4; ACT-10, ACT-11, LOG-02).
import type { ReactNode } from "react";
import { formatDate, formatDay, formatNear } from "../format.ts";
import { Icon } from "../icons.tsx";
import { BeganAgain, MoreButton, useMore } from "../more.tsx";
import { Chip, Choice, Link, Note, Outside, Panel, Table, useAnswer, useApp } from "../parts.tsx";
import { STAGE_TONE, useProposalWords } from "../proposal-words.ts";
import { AT_ONCE, originalAddress, type ProposalGroup, proposalPath, proposalsPath } from "../route.ts";
import { navigate } from "../router.ts";
import type { ProposalRow, Proposals } from "../types.ts";
import { Answered } from "./answered.tsx";

const FILTERS = ["waiting", "failed", "closed"] as const;

export function ProposalsScreen({ group }: { group: ProposalGroup }) {
  const { text, place } = useApp();
  const { t } = text;
  const path = `/api/v1/proposals?group=${group}`;
  const answer = useAnswer<Proposals>({ path });
  const more = useMore<Proposals>(path);
  const said = group === "said";
  return (
    <Answered
      answer={answer}
      tab="/agenda"
      title={t(said ? "pro_said_title" : "s_proposals")}
      back={said ? proposalsPath() : "/menu"}
      head={({ as_of }) => ({ sub: t("task_as_of", { when: formatDay(as_of, place) }) })}
    >
      {(value) => {
        const { data } = value;
        const rows = [...data.rows, ...more.pages.flatMap((page) => page.data.rows)];
        const next = (more.pages.at(-1) ?? value).next_cursor;
        return (
          <>
            {data.urgent_line && <Urgent />}
            {said ? (
              <Said rows={rows} privateItems={data.private_items} />
            ) : (
              <>
                <Filter group={group} numbers={data.numbers} />
                {group === "waiting" && <SaidLine count={data.numbers.said + data.private_items} />}
                <Cards group={group} rows={rows} />
              </>
            )}
            <BeganAgain more={more} />
            <MoreButton more={more} next={next} />
            {group === "waiting" && <Note>{t("pro_chat_note")}</Note>}
          </>
        );
      }}
    </Answered>
  );
}

/** Stands before everything else, and says no word of what it is about. */
function Urgent() {
  const { t } = useApp().text;
  return (
    <>
      <p className="line tone-failed" role="alert">
        <Icon name="failed" size={16} />
        <span>{t("pro_safety")}</span>
      </p>
      <Link className="line tone-approval" to="/health">
        <Icon name="approval" size={16} />
        <span>{t("pro_open_now")}</span>
        <Icon name="chevron" size={16} />
      </Link>
    </>
  );
}

type FilterProps = { group: ProposalGroup; numbers: Proposals["data"]["numbers"] };
function Filter({ group, numbers }: FilterProps) {
  const { t } = useApp().text;
  return (
    <Choice
      label={t("pro_filter")}
      options={FILTERS.map((one) => ({
        value: one,
        name: one === "closed" ? t("pro_g_closed") : `${t(`pro_g_${one}`)} ${numbers[one]}`,
      }))}
      value={group as (typeof FILTERS)[number]}
      choose={(chosen) => navigate(proposalsPath(chosen), { replace: true })}
    />
  );
}
function SaidLine({ count }: { count: number }) {
  const { t } = useApp().text;
  if (count === 0) return null;
  return (
    <Link className="line tone-approval" to={proposalsPath("said")}>
      <Icon name="approval" size={16} />
      <span>
        {t("pro_said_line")} <b>{count}</b>
      </span>
      <Icon name="chevron" size={16} />
    </Link>
  );
}

function Cards({ group, rows }: { group: Exclude<ProposalGroup, "said">; rows: ProposalRow[] }) {
  const { t } = useApp().text;
  if (rows.length === 0)
    return (
      <Panel title={t(`pro_g_${group}`)}>
        <p>{t(`pro_none_${group}`)}</p>
      </Panel>
    );
  return rows.map((row) => <Card key={row.id} row={row} />);
}
/** One proposal: what it is, where it stands and what led to it. Its values and the decision stand on its own page. */
function Card({ row }: { row: ProposalRow }) {
  const { text, place } = useApp();
  const { t } = text;
  const words = useProposalWords();
  return (
    <section className="panel proposal">
      <Marks row={row} />
      <h2>
        <Link className="cell-link" to={proposalPath(row.id)}>
          {text.title(row.title)}
        </Link>
      </h2>
      <Origin row={row} />
      {row.similar > 0 && <p>{t("pro_similar")}</p>}
      {row.missing.length > 0 && <p>{t("pro_needs", { fields: row.missing.map(words.field).join(", ") })}</p>}
      {row.not_written_because && <p>{t(`pro_not_${row.not_written_because}`)}</p>}
      {row.drops_at && <p>{t("pro_drops", { day: formatDate(row.drops_at, place.zone, place.locale, false) })}</p>}
    </section>
  );
}
/** The kind, the stage and the revision, in one line. */
export function Marks({ row, named = true }: { row: ProposalRow; named?: boolean }) {
  const { t } = useApp().text;
  const words = useProposalWords();
  return (
    <div className="marks">
      {named && <span className="tag">{words.kind(row)}</span>}
      <Chip tone={STAGE_TONE[row.stage]}>{t(`pro_s_${row.stage}`)}</Chip>
      <span className="marks-end">
        {words.revision(row.revision)}
        {row.items !== null && `, ${words.items(row.items)}`}
      </span>
    </div>
  );
}
/** Where it comes from. What a client reported is never shown as checked. */
export function Origin({ row: { source, found_again, said, first_proposed_at } }: { row: ProposalRow }) {
  const { text, place } = useApp();
  const { t } = text;
  const parts: ReactNode[] = [
    said
      ? t("pro_reported", { name: said.through, when: formatDay(said.at, place) })
      : t("pro_seen", { when: formatDay(first_proposed_at, place) }),
    source?.alias && t("pro_from", { name: source.alias }),
    found_again > 0 && (found_again === 1 ? t("pro_found_one") : t("pro_found_more", { count: found_again })),
  ].filter(Boolean);
  return (
    <p className="muted">
      {parts.map((part, at) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one line keep their order.
        <span key={at} className="block">
          {part}
        </span>
      ))}
      {source && (
        <Outside className="more" href={originalAddress(source.evidence)}>
          {t("open_original")}
          <span className="visually-hidden">, {t("opens_new")}</span>
          <Icon name="external" size={14} />
        </Outside>
      )}
    </p>
  );
}

function Said({ rows, privateItems }: { rows: ProposalRow[]; privateItems: number }) {
  const { text, place } = useApp();
  const { t } = text;
  const words = useProposalWords();
  const before = ({ missing, similar }: ProposalRow): ReactNode => {
    if (missing.length > 0) {
      const needs = t("pro_needs", { fields: missing.map(words.field).join(", ") });
      return (
        <Chip tone="approval" bare>
          {needs}
        </Chip>
      );
    }
    return t(similar > 0 ? "pro_similar" : "pro_nothing_missing");
  };
  return (
    <Panel title={t("pro_waiting")}>
      {rows.length === 0 && privateItems === 0 ? (
        <p>{t("pro_none_said")}</p>
      ) : (
        <Table
          label={t("pro_waiting")}
          columns={[
            { head: t("pro_you_said"), width: 58 },
            { head: t("pro_before"), width: 42 },
          ]}
          rows={[
            ...rows.map((row) => ({
              id: row.id,
              cells: [
                <>
                  <Link className="cell-link" to={proposalPath(row.id)}>
                    {text.title(row.title)}
                  </Link>{" "}
                  <small className="block">
                    {t("pro_kind_time", {
                      kind: words.kind(row),
                      when: formatNear(row.said?.at ?? row.first_proposed_at, place),
                    })}
                  </small>
                </>,
                <div key="before">{before(row)}</div>,
              ],
            })),
            ...(privateItems > 0
              ? [
                  {
                    id: "private",
                    cells: [
                      <>
                        <Link className="cell-link" to="/health">
                          {t("pro_private")}
                        </Link>{" "}
                        <small className="block">{t("pro_private_where")}</small>
                      </>,
                      <b key="count">{privateItems}</b>,
                    ],
                  },
                ]
              : []),
          ]}
        />
      )}
      <Note>{t("pro_said_note")}</Note>
      <Link className="more" to={AT_ONCE}>
        {t("once_title")}
      </Link>
    </Panel>
  );
}
