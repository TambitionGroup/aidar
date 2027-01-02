// The small pages: sources and coverage, not found, and an original that did not open.
import { formatDay, formatTime } from "../format.ts";
import { NO_SOURCE } from "../notices.tsx";
import { Link, Panel, Screen, SubHeader, Table, useApp } from "../parts.tsx";
import type { Copy } from "../store.ts";
import type { TextKey } from "../text.ts";
import { AccessLists } from "./clients.tsx";
import { SourceTables } from "./source-tables.tsx";

/** Nothing here says whether the address ever led to something (PUB-03). */
export function NotFound() {
  const { t } = useApp().text;
  return (
    <Screen header={<SubHeader title={t("not_found_title")} />}>
      <section className="panel">
        <p>{t("not_found_body")}</p>
        <Link className="button primary" to="/" replace>
          {t("to_today")}
        </Link>
      </section>
    </Screen>
  );
}

const REASON: Record<string, TextKey> = {
  unauthenticated: "original_unauthenticated",
  not_found: "not_found_body",
  unavailable: "original_unavailable",
};
export function Original({ reason }: { reason: string }) {
  const { t, word } = useApp().text;
  const own = REASON[reason];
  return (
    <Screen header={<SubHeader title={t("original_title")} />}>
      <section className="panel" role="alert">
        <p>{own ? t(own) : word(`original.${reason}`)}</p>
        {reason !== "not_found" && <p className="muted">{t("original_stays")}</p>}
        <Link className="button primary" to="/" replace>
          {t("to_today")}
        </Link>
      </section>
    </Screen>
  );
}

const AFFECTS: Record<string, TextKey> = {
  ...{ drive: "affects_drive", mail: "affects_mail", evidence: "affects_evidence" },
  next_appointment: "affects_next_appointment",
};
export function Sources({ copy }: { copy: Copy }) {
  const { home } = copy;
  const { text, place } = useApp();
  const { t, word } = text;
  const { coverage } = home;
  const { sources_total: total = 0, sources_verified: verified = 0, event_only: events = [] } = coverage;
  const gaps = coverage.gaps.filter((gap) => gap.source_alias !== NO_SOURCE);
  const affected = (names: string[]) => [
    ...new Set(names.map((name) => (AFFECTS[name] ? t(AFFECTS[name]) : word(`bucket.${name}`) || t("affects_other")))),
  ];
  return (
    <Screen tab="/menu" header={<SubHeader title={t("s_sources")} sub={t("sources_sub")} />}>
      <Panel title={total === 0 ? t("coverage_none") : t("sources_of", { verified, total })}>
        {total === 0 ? (
          <p>{t("sources_none")}</p>
        ) : gaps.length === 0 ? (
          <p>{t("sources_ok", { time: formatTime(home.as_of, place.zone, place.locale) })}</p>
        ) : (
          <Table
            label={t("sources_table")}
            columns={[
              { head: t("source"), width: 36 },
              { head: t("since"), width: 28 },
              { head: t("affects"), width: 36 },
            ]}
            rows={gaps.map((gap) => ({
              id: gap.ref,
              cells: [
                <>
                  {gap.source_alias}
                  <small>{word(`gap.${gap.state}`)}</small>
                </>,
                gap.unverified_since ? formatDay(gap.unverified_since, place) : t("unknown"),
                affected(gap.affects).join(", "),
              ],
            }))}
          />
        )}
      </Panel>
      {events.length > 0 && (
        <Panel title={t("event_only")}>
          <Table
            label={t("event_only")}
            columns={[
              { head: t("source"), width: 60 },
              { head: t("last_event"), width: 40 },
            ]}
            rows={events.map(({ source_alias, last_event_at }) => ({
              id: source_alias,
              cells: [source_alias, last_event_at ? formatDay(last_event_at, place) : t("unknown")],
            }))}
          />
          <p className="muted">{word("coverage.event_only")}</p>
        </Panel>
      )}
      <SourceTables copy={copy} />
      <AccessLists />
    </Screen>
  );
}
