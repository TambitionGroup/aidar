// SCR-MEETING: what stands, what is open and what Aidar could not read, before a meeting (UX 17.1).
import { formatDate, formatTime } from "../format.ts";
import { Icon } from "../icons.tsx";
import { LineState, LineText, Origin, People, useSay } from "../lines.tsx";
import { Chip, Link, Note, Panel, Table, type Tone, useAnswer, useApp } from "../parts.tsx";
import { itemPath, reviewPath, wikiPath } from "../route.ts";
import type { TextKey } from "../text.ts";
import type { Brief } from "../types.ts";
import { Answered } from "./answered.tsx";

type Data = Brief["data"];
type Source = Data["coverage"][number];
const FIGURES = ["decision", "obligation", "waiting", "question", "document", "people"] as const;
const amount = (count: number) => (count === 0 ? "none" : count === 1 ? "one" : "many");

function Lead({ data, loading, again }: { data: Data; loading: boolean; again: () => void }) {
  const { text, place, state } = useApp();
  const { t } = text;
  const { counts, coverage, last_meeting, occurrence } = data;
  const notes = coverage.filter(({ kind }) => kind === "notes");
  const verified = notes.length > 0 && notes.every(({ state }) => state === "verified");
  const open = counts.obligation;
  const head = [
    t(`stands_${amount(counts.decision)}`, { count: counts.decision }),
    t(`open_${amount(open)}`, { count: open }),
  ];
  return (
    <section className="panel lead">
      <div className="lead-top">
        <Chip tone={verified ? "ok" : "partial"}>{t(verified ? "notes_full" : "notes_partial")}</Chip>
        <span className="muted">{t("prepared", { time: formatTime(data.prepared_at, place.zone, place.locale) })}</span>
      </div>
      <h2>{t("brief_head", { stands: head[0] ?? "", open: head[1] ?? "" })}</h2>
      <p>
        {last_meeting
          ? t("last_meeting", { day: formatDate(last_meeting.starts_at, place.zone, place.locale) })
          : t("last_meeting_none")}
      </p>
      <div className="actions">
        <button
          type="button"
          className="button primary"
          aria-disabled={!state.online || loading || undefined}
          onClick={() => state.online && !loading && again()}
        >
          <Icon name="refresh" />
          {t("refresh_brief")}
        </button>
        <Link className="button" to={itemPath(occurrence.event_id)}>
          {t("open_appointment")}
        </Link>
      </div>
    </section>
  );
}

const COVERAGE_TONE: Record<Source["state"], Tone> = { verified: "ok", partial: "partial", unverified: "unknown" };
function Coverage({ data }: { data: Data }) {
  const { text, place } = useApp();
  const { t } = text;
  const say = useSay();
  const read = ({ kind, folder, first_readable_on, read_through, failure }: Source) => {
    const through = read_through ? t("read_through", { when: say.day(read_through) }) : t("read_by_event");
    if (failure) return t(`failure_${failure}`);
    if (kind !== "notes" || !folder) return through;
    const from = first_readable_on && t("notes_from", { folder, day: say.day(first_readable_on) });
    return (
      <>
        {from ?? t("notes_folder", { folder })}
        <small>{through}</small>
      </>
    );
  };
  const window = data.coverage.find(({ first_readable_on }) => first_readable_on)?.first_readable_on;
  return (
    <Panel title={t("brief_coverage")}>
      {data.coverage.length > 0 && (
        <Table
          label={t("brief_coverage")}
          columns={[
            { head: t("source"), width: 36 },
            { head: t("what_read"), width: 38 },
            { head: t("state"), width: 26 },
          ]}
          rows={data.coverage.map((source) => ({
            id: `${source.kind} ${source.source_alias}`,
            cells: [
              source.source_alias,
              read(source),
              <Chip key="state" tone={COVERAGE_TONE[source.state]} bare>
                {t(`cov_${source.state}`)}
              </Chip>,
            ],
          }))}
        />
      )}
      <Note>
        {window && `${t("notes_window", { day: formatDate(window, place.zone, place.locale) })} `}
        {t("unknown_not_none")}
      </Note>
    </Panel>
  );
}

function Content({ data, loading, again }: { data: Data; loading: boolean; again: () => void }) {
  const { text } = useApp();
  const { t } = text;
  const { occurrence, items, suggestions, last_meeting } = data;
  const since = t(last_meeting ? "since_last" : "recorded_so_far");
  return (
    <>
      <Lead data={data} loading={loading} again={again} />
      <dl className="panel figures" aria-label={t("brief_counts")}>
        {FIGURES.map((name) => (
          <div key={name} data-count={name}>
            <dt>{t(`f_${name}_${data.counts[name] === 1 ? "one" : "many"}` as TextKey)}</dt>
            <dd className={data.counts[name] === 0 ? "quiet" : undefined}>{data.counts[name]}</dd>
          </div>
        ))}
      </dl>
      <Panel title={since}>
        {items.length === 0 ? (
          <p>{t("nothing_recorded")}</p>
        ) : (
          <Table
            label={since}
            columns={[
              { head: t("kind"), width: 24 },
              { head: t("recorded_fact"), width: 42 },
              { head: t("state_source"), width: 34 },
            ]}
            rows={items.map((line, at) => ({
              id: `${at}`,
              cells: [
                t(`kind_${line.kind}`),
                <LineText key="text" line={line} />,
                <>
                  <LineState state={line.state} />
                  {line.party && <small>{line.party}</small>}
                  {line.sources.map((source) => (
                    <Origin key={source.evidence} source={source} />
                  ))}
                </>,
              ],
            }))}
          />
        )}
      </Panel>
      <People title={t("people_meeting")} people={data.people} />
      <Coverage data={data} />
      {suggestions.length > 0 && (
        <Panel title={t("suggestions")}>
          <ul>
            {suggestions.map((one) => (
              <li key={`${one.record_id} ${one.text.key}`} className="row">
                <span className="tone-suggestion">
                  <Icon name="suggestion" />
                </span>
                <span className="row-body">
                  <strong>{text.phrase(one.text)}</strong>
                  <span>{text.phrase(one.reason)}</span>
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <p className="muted small">{t("brief_snapshot")}</p>
      <div className="actions">
        <Link className="button small" to={reviewPath("event", occurrence.event_id)}>
          {t("review_after")}
        </Link>
        {occurrence.project && (
          <Link className="button small" to={wikiPath(occurrence.project.entity_id)}>
            {t("open_page", { name: occurrence.project.name })}
          </Link>
        )}
      </div>
    </>
  );
}

export function BriefScreen({ id }: { id: string }) {
  const { text, place } = useApp();
  const say = useSay();
  const answer = useAnswer<Brief>({ path: "/api/v1/meetings/brief", body: { event_id: id } });
  return (
    <Answered
      answer={answer}
      tab="/agenda"
      title={text.t("brief_title")}
      back="/agenda"
      head={({ data: { occurrence } }) => {
        const end = occurrence.ends_at && `–${formatTime(occurrence.ends_at, place.zone, place.locale)}`;
        return { sub: `${occurrence.title} · ${say.day(occurrence.starts_at)}${end ?? ""}` };
      }}
    >
      {({ data }) => <Content data={data} loading={answer.loading === true} again={answer.again} />}
    </Answered>
  );
}
