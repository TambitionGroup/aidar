// The small pages: sources and coverage, menu, not found, an original that did not open, and parts of a later step.
import { useState } from "react";
import { formatDay, formatTime } from "../format.ts";
import { LOCALES } from "../locale.ts";
import { NO_SOURCE } from "../notices.tsx";
import { Link, Panel, Screen, SubHeader, Table, useApp } from "../parts.tsx";
import type { Later } from "../route.ts";
import { navigate } from "../router.ts";
import type { Copy } from "../store.ts";
import type { TextKey } from "../text.ts";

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

export function LaterPage({ area }: { area: Later }) {
  const { t } = useApp().text;
  const connect = area === "connect";
  return (
    <Screen
      tab={["knowledge", "health", "inbox"].includes(area) ? `/${area}` : "/"}
      header={<SubHeader title={t(connect ? "later_title" : area)} />}
    >
      <section className="panel">
        <h2>{t("later_title")}</h2>
        <p>{t(connect ? "later_connect" : "later_body")}</p>
        <Link className="button" to="/">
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
export function Sources({ copy: { home } }: { copy: Copy }) {
  const { text, place } = useApp();
  const { t, word } = text;
  const { coverage } = home;
  const { sources_total: total = 0, sources_verified: verified = 0, event_only: events = [] } = coverage;
  const gaps = coverage.gaps.filter((gap) => gap.source_alias !== NO_SOURCE);
  const affected = (names: string[]) => [
    ...new Set(names.map((name) => (AFFECTS[name] ? t(AFFECTS[name]) : word(`bucket.${name}`) || t("affects_other")))),
  ];
  return (
    <Screen header={<SubHeader title={t("sources_title")} sub={t("sources_sub")} />}>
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
    </Screen>
  );
}

export function LanguageChoice() {
  const { text, chooseLocale } = useApp();
  return (
    <fieldset className="choice">
      <legend className="visually-hidden">{text.t("language")}</legend>
      {LOCALES.map((locale) => (
        <button
          key={locale}
          type="button"
          lang={locale}
          aria-pressed={locale === text.locale}
          onClick={() => chooseLocale(locale)}
        >
          {locale === "en" ? "English" : "简体中文"}
        </button>
      ))}
    </fieldset>
  );
}

export function Menu() {
  const { store, state, text, place } = useApp();
  const { t } = text;
  const [failed, setFailed] = useState(false);
  const leave = async () => {
    setFailed(false);
    if (await store.signOut()) navigate("/", { replace: true });
    else setFailed(true);
  };
  const role = state.session?.workspace.role ?? "viewer";
  return (
    <Screen header={<SubHeader title={t("menu")} />}>
      <Panel title={t("account")}>
        <dl className="pairs">
          <dt>{t("account")}</dt>
          <dd>{state.session?.display_name ?? "–"}</dd>
          <dt>{t("workspace")}</dt>
          <dd>{t(`role_${role}`)}</dd>
          <dt>{t("zone")}</dt>
          <dd>{place.zone.replaceAll("/", "/\u200b").replaceAll("_", " ")}</dd>
        </dl>
      </Panel>
      <section className="panel list">
        <ul>
          <li>
            <Link className="row" to="/sources">
              <span className="row-body">
                <strong>{t("sources_title")}</strong>
                <span>{t("sources_sub")}</span>
              </span>
            </Link>
          </li>
        </ul>
      </section>
      <Panel title={t("language")}>
        <LanguageChoice />
      </Panel>
      <div className="actions">
        <button type="button" className="button" onClick={store.refresh} disabled={state.checking}>
          {t("refresh")}
        </button>
        <button type="button" className="button" onClick={leave}>
          {t("sign_out")}
        </button>
      </div>
      {failed && (
        <p className="line tone-failed" role="alert">
          {t("sign_out_failed")}
        </p>
      )}
    </Screen>
  );
}
