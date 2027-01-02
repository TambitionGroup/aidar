// The lines above the counts, in their fixed order: urgent notices, what the person said and has to settle, unfiled urgent items, offline, age, a newer count, coverage gaps.
import { formatDay, formatTime } from "./format.ts";
import { Icon } from "./icons.tsx";
import { Link, useApp } from "./parts.tsx";
import { proposalsPath } from "./route.ts";
import { UnfiledLines, UnfiledMoreLines, UrgentLines } from "./row.tsx";
import { SignInLine } from "./sign-in-notice.tsx";
import type { Copy } from "./store.ts";

export const NO_SOURCE = "-"; // the alias of a kind of source of which none is connected

/** The attention list draws the notices and the unfiled items inside of its own set. */
export function Notices({ copy, unfiled = true }: { copy: Copy; unfiled?: boolean }) {
  const { store, state, text, place } = useApp();
  const { t } = text;
  const { home } = copy;
  const time = formatTime(home.as_of, place.zone, place.locale);
  const gaps = home.coverage.gaps.filter((gap) => gap.source_alias !== NO_SOURCE);
  const [gap] = gaps;
  return (
    <>
      {unfiled && <UrgentLines lines={home.data.urgent_notices} />}
      {unfiled && home.data.said_waiting?.present && (
        <Link className="line tone-overdue" to={home.data.said_waiting.address ?? proposalsPath("said")}>
          <Icon name="overdue" size={16} />
          <span>
            <b>{t("urg_said")}</b>
          </span>
          <Icon name="chevron" size={14} />
        </Link>
      )}
      {unfiled && <UnfiledLines lines={home.data.unfiled_urgent} />}
      {unfiled && <UnfiledMoreLines lines={home.data.unfiled_urgent_more} />}
      {!state.online ? (
        <p className="line tone-stale" role="status">
          <Icon name="stale" size={16} />
          <span>{t("offline_line", { time })}</span>
        </p>
      ) : (
        store.isStale() && (
          <p className="line tone-stale" role="status">
            <Icon name="stale" size={16} />
            <span>{t("stale_line", { time })}</span>
          </p>
        )
      )}
      {state.newer && (
        <button type="button" className="line tone-waiting" onClick={store.showNewer}>
          <Icon name="refresh" size={16} />
          <span>{t("newer", { time: formatTime(state.newer.home.as_of, place.zone, place.locale) })}</span>
          <b>{t("newer_show")}</b>
        </button>
      )}
      {gap && (
        <Link className="line tone-unknown" to="/sources">
          <Icon name="unknown" size={16} />
          <span>
            {gap.unverified_since
              ? t("gap_line", { source: gap.source_alias, since: formatDay(gap.unverified_since, place) })
              : t("gap_line_never", { source: gap.source_alias })}
            {gaps.length > 1 && ` ${t("gap_more", { count: gaps.length - 1 })}`}
          </span>
          <Icon name="chevron" size={14} />
        </Link>
      )}
      <SignInLine copy={copy} />
    </>
  );
}
