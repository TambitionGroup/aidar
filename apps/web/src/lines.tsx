// What the brief, the claims, the page and the history say in the same way: periods, sources, people and open lines.
import type { ReactNode } from "react";
import { addDays, dayOf, formatDay } from "./format.ts";
import { Icon } from "./icons.tsx";
import { Chip, Link, Outside, Panel, Table, type Tone, useApp } from "./parts.tsx";
import { historyPath, itemPath, originalAddress, reviewPath, wikiPath } from "./route.ts";
import type { TextKey } from "./text.ts";
import type { Brief, BriefLine, WikiPage } from "./types.ts";

export type Reference = BriefLine["sources"][number];
type Effective = WikiPage["data"]["statements"][number]["effective"];

const LINE_TONE: Record<BriefLine["state"], Tone> = {
  ...{ confirmed: "ok", disputed: "partial", open: "plain", waiting: "waiting", pending_approval: "approval" },
  ...{ pending_review: "pending", unresolved: "unknown", changed: "partial", new: "suggestion" },
};
export const LineState = ({ state }: { state: BriefLine["state"] }) => (
  <Chip tone={LINE_TONE[state]} bare>
    {useApp().text.t(`line_${state}`)}
  </Chip>
);

export function useSay() {
  const { text, place } = useApp();
  const { t } = text;
  const day = (value: string) => formatDay(value, place);
  /** A day at the start of a line or of a cell. */
  const head = (value: string) =>
    dayOf(value, place.zone) === place.today && value.length === 10 ? t("today") : day(value);
  return {
    ...{ day, head },
    /** The days on which a value applies. The stored end is the first day after it. */
    period({ from, to }: Effective): string {
      const last = to && (to.length === 10 ? day(addDays(to, -1)) : day(to));
      if (from && last) return t("period_both", { from: day(from), to: last });
      if (from) return t("period_from", { from: day(from) });
      return last ? t("period_to", { to: last }) : t("period_open");
    },
    source({ kind, revision, source_alias }: Reference): string {
      const name = t(`source_${kind}`);
      const shown = kind === "item_revision" || kind === "mail_reference" ? (source_alias ?? name) : name;
      return revision === null ? shown : `${shown}, ${t("revision", { revision })}`;
    },
  };
}

/** A source in a cell of a table. Only what a provider holds has an original to open. */
export function Origin({ source }: { source: Reference }) {
  const { t } = useApp().text;
  const say = useSay();
  const words = `${say.source(source)}, ${say.day(source.at)}`;
  if (source.kind === "user_statement" || source.kind === "operator_readback") return <small>{words}</small>;
  return (
    <Outside className="origin" href={originalAddress(source.evidence)}>
      {words}
      <span className="visually-hidden">, {t("opens_new")}</span>
      <Icon name="external" size={12} />
    </Outside>
  );
}

/** Where a line leads: a fact to its history, a claim or a question to its review, a record to itself. */
function targetOfLine({ kind, fact, record_id }: BriefLine): string | null {
  if (fact) return historyPath(fact);
  if (!record_id) return null;
  return kind === "claim" || kind === "question" ? reviewPath("claim", record_id) : itemPath(record_id);
}
export function LineText({ line }: { line: BriefLine }) {
  const { text } = useApp();
  const { t } = text;
  const say = useSay();
  const target = targetOfLine(line);
  const name = line.fact ? t("named", { name: text.word(line.fact.label_key), value: line.text }) : line.text;
  const about = [
    line.since && t("since_day", { day: say.day(line.since) }),
    line.due ? t("due_day", { day: say.day(line.due) }) : line.kind === "obligation" && t("without_due"),
    line.review_on && t("look_again", { day: say.day(line.review_on) }),
  ].filter(Boolean);
  return (
    <>
      {target ? (
        <Link className="cell-link" to={target}>
          {name}
        </Link>
      ) : (
        name
      )}
      {about.length > 0 && <small>{about.join(" · ")}</small>}
    </>
  );
}

export function People({ title, people }: { title: string; people: Brief["data"]["people"] }) {
  const { t } = useApp().text;
  if (people.length === 0) return null;
  const role = (name: string | null) =>
    name === "organizer" || name === "attendee" ? t(`role_${name}` as TextKey) : (name ?? t("not_recorded"));
  return (
    <Panel title={title}>
      <Table
        label={title}
        columns={[
          { head: t("person"), width: 32 },
          { head: t("role_here"), width: 28 },
          { head: t("told_apart"), width: 40 },
        ]}
        rows={people.map((person) => ({
          id: person.entity_id,
          cells: [
            <Link key="name" className="cell-link" to={wikiPath(person.entity_id)}>
              {person.name}
            </Link>,
            role(person.role),
            person.distinguishing_fact ?? t("not_recorded"),
          ],
        }))}
      />
    </Panel>
  );
}

export const LinkRow = ({ to, title, children }: { to: string; title: string; children: ReactNode }) => (
  <li>
    <Link className="row" to={to}>
      <span className="row-body">
        <strong>{title}</strong>
        <span>{children}</span>
      </span>
      <Icon name="chevron" />
    </Link>
  </li>
);
