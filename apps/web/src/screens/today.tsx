// SCR-HOME: what matters now. Every number is the number of the service, and every number opens its list.
import { useEffect } from "react";
import { AccountButton } from "../account.tsx";
import { LogToday, WhatChanged } from "../changes.tsx";
import { type Count, countView, firstUse } from "../counts.ts";
import { dayOf, formatDate, formatDay, formatTime, zoneName } from "../format.ts";
import { Icon, type IconName, Mark } from "../icons.tsx";
import { MailRow } from "../mail.tsx";
import { Notices } from "../notices.tsx";
import { Chip, Header, Link, Outside, Screen, type Tone, toneOf, useApp, useWide } from "../parts.tsx";
import { agendaPath, attentionPath, type Bucket, briefPath, itemPath } from "../route.ts";
import { hasPage, SaidThrough, ShortRow, targetOf, useButton } from "../row.tsx";
import { SignInLine, signInNotice } from "../sign-in-notice.tsx";
import type { Copy } from "../store.ts";
import type { TextKey } from "../text.ts";
import type { Home, Item } from "../types.ts";

const COUNTERS: { bucket: Bucket & keyof Home["data"]["counts"]; icon: IconName; tone: Tone }[] = [
  { bucket: "overdue", icon: "overdue", tone: "overdue" },
  { bucket: "due_today", icon: "clock", tone: "due" },
  { bucket: "waiting_on_others", icon: "waiting", tone: "waiting" },
  { bucket: "approval_needed", icon: "approval", tone: "approval" },
  { bucket: "active_reminders", icon: "bell", tone: "plain" },
  { bucket: "agenda_today", icon: "calendar", tone: "plain" },
  { bucket: "pending_writeback", icon: "pending", tone: "pending" },
  { bucket: "processing_failures", icon: "failed", tone: "failed" },
];

function Top({ copy: { home } }: { copy: Copy }) {
  const { text, state, place } = useApp();
  const { t } = text;
  const rail = useWide();
  const { coverage } = home;
  const when = { time: formatTime(home.as_of, place.zone, place.locale), zone: zoneName(home.as_of, place.zone) };
  const { sources_total: total = 0, sources_verified: verified = 0 } = coverage;
  const state_of_all = coverage.complete ? t("coverage_full") : t("coverage_gaps", { count: total - verified });
  return (
    <Header>
      <div className="header-row">
        {!rail && (
          <Link to="/menu" className="round" aria-label={t("menu_open")}>
            <Mark />
          </Link>
        )}
        <div className="header-title">
          <h1 tabIndex={-1}>
            <span className="visually-hidden">{t("today")}, </span>
            {formatDate(home.data.header.local_date, place.zone, place.locale)}
          </h1>
          <p>{t(state.online ? "counted" : "offline_copy", when)}</p>
          <p>{total === 0 ? t("coverage_none") : `${t("sources_of", { verified, total })} · ${state_of_all}`}</p>
        </div>
        <AccountButton />
      </div>
      <div className="header-row">
        <Link to="/search" className="search">
          <Icon name="search" />
          <span>{t("search_all")}</span>
        </Link>
        <Outside className="assistant" href="https://chatgpt.com/">
          Dot
          <span className="visually-hidden">. {t("dot")}</span>
        </Outside>
        <Outside className="assistant" href="https://claude.ai/">
          Duet
          <span className="visually-hidden">. {t("duet")}</span>
        </Outside>
      </div>
    </Header>
  );
}

function Counter({ bucket, icon, tone, first }: (typeof COUNTERS)[number] & { first: boolean }) {
  const { store, state, text } = useApp();
  const { t } = text;
  const count = state.copy?.home.data.counts[bucket] as Count;
  const { figure, state: known } = first ? { figure: "–", state: "unknown" as const } : countView(count);
  const stale = store.isStale();
  const mark = known === "unknown" ? "unknown" : known === "partial" ? "partial" : stale ? "stale" : icon;
  const quiet = stale || known === "unknown" || count.value === 0;
  // Said after the figure and the label, so that the spoken name holds the words on the screen.
  const said = [known !== "verified" && t(known), stale && t("stale"), t("opens_list")].filter(Boolean);
  return (
    <Link
      to={bucket === "agenda_today" ? agendaPath() : attentionPath(bucket)}
      className="counter"
      data-bucket={bucket}
    >
      <span className={`figure ${quiet ? "quiet" : `tone-${tone}`}`}>
        {(count.value !== 0 || known !== "verified" || stale) && <Icon name={mark} size={14} />}
        <span data-figure>{figure}</span>
      </span>{" "}
      <span className="counter-label">{t(`c_${bucket}` as TextKey)}</span>
      <span className="visually-hidden">, {said.join(", ")}</span>
    </Link>
  );
}

function AttentionBlock({ copy: { home }, first }: { copy: Copy; first: boolean }) {
  const { store, text } = useApp();
  const { t } = text;
  const count = home.data.counts.needs_attention as Count;
  const { figure, state } = first ? { figure: "–", state: "unknown" as const } : countView(count);
  const sub = first
    ? "attention_sub_first"
    : state === "unknown"
      ? "attention_sub_unknown"
      : state === "partial"
        ? "attention_sub_partial"
        : "attention_sub";
  const nothing = state === "verified" && count.value === 0;
  return (
    <section className="panel attention" aria-label={t("attention_counts")}>
      <Link to={attentionPath("needs_attention")} className="union" data-bucket="needs_attention">
        <span data-figure className={`union-figure ${store.isStale() || state === "unknown" ? "quiet" : ""}`}>
          {figure}
        </span>
        <span className="row-body">
          <strong>{t(nothing ? "attention_none" : "attention")}</strong>
          <span>{t(sub)}</span>
        </span>
        <Icon name="chevron" />
      </Link>
      <div className="counters">
        {COUNTERS.map((counter) => (
          <Counter key={counter.bucket} {...counter} first={first} />
        ))}
      </div>
    </section>
  );
}

function Lead({ item }: { item: Item }) {
  const { text } = useApp();
  const { t } = text;
  const target = targetOf(item);
  const button = useButton();
  return (
    <section className="panel lead" aria-label={t("first_decision")}>
      <div className="lead-top">
        <span className="rank">{item.rank}</span>
        <Chip tone={toneOf(item.status)}>{text.word(`status.${item.status}`)}</Chip>
        {item.evidence_count > 0 && hasPage(item) && (
          <Link
            className="more"
            to={itemPath(item.record_id, true)}
            from="needs_attention"
            aria-label={t("evidence_of", { count: item.evidence_count })}
          >
            {t("evidence")} {item.evidence_count}
            <Icon name="chevron" size={14} />
          </Link>
        )}
      </div>
      <h2>
        {text.title(item.title)} {item.service && <span className="tag">{text.service(item.service)}</span>}
      </h2>
      <SaidThrough client={item.said_through} />
      <p>
        <b>{t("why_now")}</b> {text.phrase(item.reason)}
      </p>
      <div className="actions">
        <Link className="button primary" to={target} from="needs_attention">
          {button(item)}
        </Link>
      </div>
    </section>
  );
}

/** What stands in the place of the first decision when there is none. */
function NoLead({ kind }: { kind: "first" | "quiet" | "known_none" }) {
  const { t } = useApp().text;
  return (
    <section className="panel lead" aria-label={t("first_decision")}>
      <h2>{t(`${kind}_title`)}</h2>
      <p>{t(`${kind}_body`)}</p>
      {kind === "first" && <p className="muted">{t("first_later")}</p>}
    </section>
  );
}

function Appointment({ copy: { home } }: { copy: Copy }) {
  const { text, place } = useApp();
  const { t } = text;
  const next = home.data.next_appointment;
  if (!next) return null;
  const { conflict, verified_at } = next;
  const sameDay = verified_at !== null && dayOf(verified_at, place.zone) === place.today;
  const [icon, tone, line]: [IconName, Tone, string] = conflict
    ? [
        "overdue",
        "due",
        t("overlap", {
          from: formatTime(conflict.starts_at, place.zone, place.locale),
          to: formatTime(conflict.ends_at, place.zone, place.locale),
          other: text.title(conflict.title),
        }),
      ]
    : verified_at
      ? [
          "check",
          "ok",
          t("no_overlap", {
            time: sameDay ? formatTime(verified_at, place.zone, place.locale) : formatDay(verified_at, place),
          }),
        ]
      : ["unknown", "unknown", t("calendar_unverified")];
  return (
    <section className="panel appointment" aria-label={t("next_appointment")}>
      <Link
        className="row"
        to={next.meeting_brief_available ? briefPath(next.record_id) : itemPath(next.record_id)}
        from="agenda_today"
      >
        <span className="appointment-time">{formatTime(next.starts_at, place.zone, place.locale)}</span>
        <span className="row-body">
          <strong>{text.title(next.title)}</strong>
          <span className={`with-icon tone-${tone}`}>
            <Icon name={icon} size={13} />
            {line}
          </span>
        </span>
        <Icon name="chevron" />
      </Link>
    </section>
  );
}

export function Today({ copy }: { copy: Copy }) {
  const { store, text } = useApp();
  const { t } = text;
  const { coverage, data } = copy.home;
  // biome-ignore lint/correctness/useExhaustiveDependencies: each copy that is shown counts as seen.
  useEffect(() => {
    store.see();
  }, [store, copy]);
  const first = firstUse(coverage, data.counts) && data.next_items.length === 0;
  const [lead, ...following] = data.next_items;
  const all = data.counts.needs_attention;
  // The union and the decision come first, also where the rest stands beside them.
  const early = signInNotice(copy)?.level === "note";
  const below = !first && (data.changes?.last_visit_at || data.log_summary);
  const rest = (data.next_appointment || data.mail_buttons || following.length > 0 || early || below) && (
    <>
      <Appointment copy={copy} />
      <MailRow buttons={data.mail_buttons} />
      <SignInLine copy={copy} early />
      {following.length > 0 && (
        <section className="panel list" aria-label={t("next_actions")}>
          <ul>
            {following.map((item) => (
              <ShortRow key={item.record_id} item={item} />
            ))}
          </ul>
        </section>
      )}
      {below && (
        <>
          <WhatChanged changes={data.changes} />
          <LogToday summary={data.log_summary} />
        </>
      )}
    </>
  );
  return (
    <Screen header={<Top copy={copy} />} aside={rest}>
      <Notices copy={copy} />
      <div className="column">
        <AttentionBlock copy={copy} first={first} />
        {lead ? (
          <Lead item={lead} />
        ) : (
          <NoLead
            kind={first ? "first" : coverage.complete && all.verified && all.value === 0 ? "quiet" : "known_none"}
          />
        )}
      </div>
    </Screen>
  );
}
