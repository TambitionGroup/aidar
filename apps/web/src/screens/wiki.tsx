// SCR-WIKI: the page of one project or person, built from the records without a language model (UX 18.2).
import { addDays, dayOf } from "../format.ts";
import { Icon } from "../icons.tsx";
import { LineState, LineText, LinkRow, People, type Reference, useSay } from "../lines.tsx";
import { Chip, Link, Note, Outside, Panel, Table, useAnswer, useApp } from "../parts.tsx";
import { briefPath, historyPath, originalAddress } from "../route.ts";
import { SURFACES } from "../surfaces.ts";
import type { WikiPage } from "../types.ts";
import { Answered } from "./answered.tsx";

type Page = WikiPage["data"];

function Status({ page }: { page: Page }) {
  const { text } = useApp();
  const { t } = text;
  const say = useSay();
  const { statements, what_changed, items, evidence_through } = page;
  const main = statements.find(({ predicate }) => predicate === what_changed?.predicate) ?? statements[0];
  const obligation = items.find(({ kind }) => kind === "obligation");
  const waiting = items.find(({ kind }) => kind === "waiting");
  const lines: [string, string][] = [];
  if (main)
    lines.push([
      t("current_status"),
      t("value_period", { value: main.value.text, period: say.period(main.effective) }),
    ]);
  if (what_changed) {
    const before = what_changed.before?.text ?? t("not_recorded");
    const when = say.day(what_changed.decided_at);
    lines.push([t("what_changed"), t(`did_${what_changed.change}`, { before, when })]);
  }
  if (obligation) {
    const due = obligation.due ? t("due_day", { day: say.day(obligation.due) }) : t("without_due");
    lines.push([t("next_obligation"), `${obligation.text}, ${due}`]);
  }
  if (waiting) {
    const words = waiting.party ? t("named", { name: waiting.party, value: waiting.text }) : waiting.text;
    lines.push([
      t("waiting_on"),
      waiting.since ? t("since_when", { text: words, day: say.day(waiting.since) }) : words,
    ]);
  }
  return (
    <section className="panel lead">
      <div className="lead-top">
        {main && <Chip tone={main.label === "disputed" ? "partial" : "ok"}>{t(`label_${main.label}`)}</Chip>}
        {evidence_through && <span className="muted">{t("evidence_to", { when: say.day(evidence_through) })}</span>}
      </div>
      <h2>{main ? t("named", { name: text.word(main.label_key), value: main.value.text }) : t("page_without_fact")}</h2>
      {lines.length > 0 && (
        <dl className="pairs">
          {lines.map(([name, words]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{words}</dd>
            </div>
          ))}
        </dl>
      )}
      {main && (
        <div className="actions">
          <Link className="button primary" to={historyPath({ ...main, entity_id: page.subject.entity_id })}>
            {t("open_history")}
          </Link>
        </div>
      )}
    </section>
  );
}

function ThenAndNow({ page }: { page: Page }) {
  const { text, place } = useApp();
  const { t } = text;
  const say = useSay();
  const { what_changed: change, subject } = page;
  if (!change) return null;
  const known = addDays(dayOf(change.decided_at, place.zone), -1);
  const fact = { entity_id: subject.entity_id, predicate: change.predicate };
  return (
    <Panel
      title={t("then_now")}
      aside={
        <Link className="more" to={historyPath(fact, change.effective_from ?? known, known)}>
          {t("two_clocks")}
          <Icon name="chevron" size={14} />
        </Link>
      }
    >
      <Table
        label={t("then_now")}
        columns={[
          { head: t("view"), width: 60 },
          { head: text.word(change.label_key), width: 40 },
        ]}
        rows={[
          {
            id: "then",
            cells: [t("before_when", { when: say.day(change.decided_at) }), change.before?.text ?? t("not_recorded")],
          },
          { id: "now", cells: [t("current"), <b key="now">{change.after.text}</b>] },
        ]}
      />
      <Note>{t("both_true")}</Note>
    </Panel>
  );
}

function Facts({ page }: { page: Page }) {
  const { text } = useApp();
  const { t } = text;
  const say = useSay();
  const { statements, items, subject } = page;
  const rows = [
    ...statements.map((one) => ({
      id: one.version_id,
      cells: [
        <Link key="name" className="cell-link" to={historyPath({ ...one, entity_id: subject.entity_id })}>
          {text.word(one.label_key)}
        </Link>,
        <>
          {one.value.text}
          <small>
            {[
              t("in_effect", { period: say.period(one.effective) }),
              t("learned", { when: say.day(one.known.recorded_at) }),
              ...one.sources.map(say.source),
            ].join(" · ")}
          </small>
        </>,
        <Chip key="label" tone={one.label === "disputed" ? "partial" : "ok"} bare>
          {t(`label_${one.label}`)}
        </Chip>,
      ],
    })),
    ...items.map((line, at) => ({
      id: `item ${at}`,
      cells: [
        t(`kind_${line.kind}`),
        <LineText key="text" line={line} />,
        <>
          <LineState state={line.state} />
          {line.party && <small>{line.party}</small>}
        </>,
      ],
    })),
  ];
  if (rows.length === 0) return null;
  return (
    <Panel title={t("facts_page")}>
      <Table
        label={t("facts_page")}
        columns={[
          { head: t("fact"), width: 27 },
          { head: t("value_dates_source"), width: 45 },
          { head: t("label"), width: 28 },
        ]}
        rows={rows}
      />
    </Panel>
  );
}

function Sources({ page }: { page: Page }) {
  const { t } = useApp().text;
  const say = useSay();
  const all = [...page.statements, ...page.items].flatMap(({ sources }) => sources);
  const sources = [...new Map(all.map((source) => [source.evidence, source])).values()];
  const own = ({ kind }: Reference) => kind === "user_statement" || kind === "operator_readback";
  return (
    <Panel title={t("evidence_count", { count: sources.length })}>
      {sources.length === 0 && <p>{t("evidence_none")}</p>}
      <ul>
        {sources.map((source) => (
          <li key={source.evidence} className="row">
            <span className="row-body">
              <strong>{say.source(source)}</strong>
              <span>{[!own(source) && source.source_alias, say.day(source.at)].filter(Boolean).join(" · ")}</span>
            </span>
            {!own(source) && (
              <Outside
                className="more"
                href={originalAddress(source.evidence)}
                aria-label={`${t("open_original")}: ${say.source(source)}, ${t("opens_new")}`}
              >
                <Icon name="external" size={16} />
              </Outside>
            )}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function Content({ page }: { page: Page }) {
  const { t } = useApp().text;
  const say = useSay();
  const { upcoming, proposals } = page;
  return (
    <>
      <Status page={page} />
      <ThenAndNow page={page} />
      <Facts page={page} />
      <Panel title={t("my_notes")}>
        <p className="muted">{t("my_notes_later")}</p>
      </Panel>
      <Sources page={page} />
      {(upcoming || proposals.length > 0) && (
        <Panel title={t("related")}>
          <ul>
            {upcoming && (
              <LinkRow to={briefPath(upcoming.event_id)} title={t("brief_title")}>
                {upcoming.title} · {say.day(upcoming.starts_at)}
              </LinkRow>
            )}
            {proposals.map(({ proposal_id, title, proposed_at }) => (
              <LinkRow key={proposal_id} to={SURFACES.proposals.path} title={title}>
                {t("proposed_at", { when: say.day(proposed_at) })}
              </LinkRow>
            ))}
          </ul>
        </Panel>
      )}
      <People title={t("people_page")} people={page.people} />
      <p className="muted small">{t("page_rebuilt")}</p>
    </>
  );
}

export function WikiScreen({ id }: { id: string }) {
  const { t } = useApp().text;
  const answer = useAnswer<WikiPage>({ path: "/api/v1/wiki/resolve", body: { entity_id: id } });
  return (
    <Answered
      answer={answer}
      tab="/knowledge"
      title={t("wiki_title")}
      back="/knowledge"
      head={({ data: { subject } }) => {
        const others = subject.aliases.filter((alias) => alias !== subject.name);
        return {
          title: subject.name,
          sub: others.length > 0 ? t("wiki_also", { names: others.join(", ") }) : t("wiki_title"),
        };
      }}
    >
      {({ data }) => <Content page={data} />}
    </Answered>
  );
}
