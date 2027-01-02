// SCR-ALLOW (UX 21.8): who asks, what it may read and write, and whether health is included. It stands outside of the
// shell: no tab bar, no search, no link into Aidar. Nothing is allowed by leaving it.
import { type ReactNode, useEffect, useState } from "react";
import {
  type Access,
  type Area,
  accessOf,
  addressOf,
  type Chosen,
  NOTHING_CHOSEN,
  type OpenOffer,
  type Right,
} from "../access.ts";
import { formatDay, formatTime } from "../format.ts";
import { Icon, Mark } from "../icons.tsx";
import { Chip, Domain, Header, Note, Panel, Switch, Table, useAnswer, useApp, Waiting } from "../parts.tsx";
import { isUnsure } from "../store.ts";
import type { TextKey } from "../text.ts";
import type { ConnectionAnswer, ConnectionOffer, Envelope } from "../types.ts";

const DESCRIBE = "/api/v1/connections/describe";
const DECIDE = "/api/v1/connections";

function Frame({ sub, children }: { sub?: string; children: ReactNode }) {
  const { t } = useApp().text;
  return (
    <>
      <Header>
        <div className="header-row">
          <Mark />
          <div className="header-title">
            <h1 tabIndex={-1}>{t("allow_title")}</h1>
            {sub && <p>{sub}</p>}
          </div>
        </div>
      </Header>
      <main id="content" className="bare">
        {children}
      </main>
    </>
  );
}

/** The end of a request, in one sentence. No button to allow, no link, and nothing about who asked. */
function Over({ children }: { children: string }) {
  const { t } = useApp().text;
  return (
    <Frame>
      <section className="panel" role="alert">
        <p>{children}</p>
        <p className="muted">{t("allow_close")}</p>
      </section>
    </Frame>
  );
}
export const NotTrusted = () => <Over>{useApp().text.t("allow_not_trusted")}</Over>;

const Yes = ({ when }: { when: boolean }) => {
  const { t } = useApp().text;
  return when ? (
    <Chip tone="ok" bare>
      {t("yes")}
    </Chip>
  ) : (
    "–"
  );
};

function Who({ offer, kept }: { offer: OpenOffer; kept: Access["kept"] }) {
  const { store, text, place } = useApp();
  const { t } = text;
  const [failed, setFailed] = useState(false);
  const { client, receives_answer: receiver, present, account } = offer;
  const { mark } = client;
  const own = addressOf(client.address);
  // The mark speaks of the domain. Without a whole domain on the page there is nothing that it could speak of.
  const verified = mark === "verified" && own !== null;
  const unknown = mark !== "device_only" && !verified;
  const shown = kept ?? present[0];
  const name = {
    id: "name",
    cells: [
      t("allow_name"),
      client.name,
      client.name_checked ? (
        ""
      ) : (
        <span key="own" className="muted">
          {t("allow_own_word")}
        </span>
      ),
    ],
  };
  const address = {
    id: "address",
    cells: [
      t("allow_address"),
      own ? (
        <>
          <Domain>{own.domain}</Domain>
          {own.rest && <small>{own.rest}</small>}
        </>
      ) : (
        (client.address ?? t("allow_no_address"))
      ),
      <Chip key="mark" tone={verified ? "ok" : "partial"} bare>
        {t(verified ? "allow_verified" : unknown ? "allow_unchecked" : "allow_device")}
      </Chip>,
    ],
  };
  const goesTo = {
    id: "goes_to",
    cells: [
      t("allow_goes_to"),
      <Domain key="host">{receiver.host}</Domain>,
      receiver.only_this_device ? (
        t("allow_device")
      ) : (
        <span key="same" className="muted">
          {verified && t(own.domain === receiver.host ? "allow_same" : "allow_named")}
        </span>
      ),
    ],
  };
  const before = {
    id: "until_now",
    cells: [
      t("allow_until_now"),
      shown ? t("allow_since", { day: formatDay(shown.connected_at, place) }) : t("none"),
      <span key="used" className="muted">
        {!shown
          ? t("allow_first")
          : shown.last_used_at
            ? t("allow_used", { day: formatDay(shown.last_used_at, place) })
            : t("allow_never_used")}
      </span>,
    ],
  };
  return (
    <>
      {unknown && <p className="line tone-partial">{t("allow_unchecked_warning")}</p>}
      {mark === "device_only" && (
        <p className="line tone-partial">
          <Icon name="partial" size={16} />
          <span>{t("allow_device_warning")}</span>
        </p>
      )}
      <Table
        label={t("allow_who")}
        columns={[
          { head: t("allow_who"), width: 27 },
          { head: t("allow_says"), width: 45 },
          { head: t("allow_checked"), width: 28 },
        ]}
        rows={unknown ? [goesTo, address, name, before] : [name, address, goesTo, before]}
      />
      {verified && <Note icon="check">{t("allow_verified_means")}</Note>}
      {shown && !kept && <Note>{t("allow_information")}</Note>}
      <button
        type="button"
        className="button"
        onClick={async () => setFailed(!(await store.signOut({ another: true })))}
      >
        {account.name ? t("allow_not_you", { name: account.name }) : t("allow_change_account")}
      </button>
      {failed && (
        <p className="line tone-failed" role="alert">
          {t("sign_out_failed")}
        </p>
      )}
    </>
  );
}

type Part = { access: Access; chosen: Chosen; choose: (change: Partial<Chosen>) => void };
const flip = (list: readonly string[], one: string) =>
  list.includes(one) ? list.filter((other) => other !== one) : [...list, one];

function Areas({ access, chosen, choose }: Part) {
  const { t } = useApp().text;
  const { areas, kept } = access;
  const both = ({ reads, writes }: Area) => [reads && t("reads"), writes && t("writes")].filter(Boolean).join(", ");
  const open = areas.filter(({ state }) => state === "on" || state === "off");
  const aside = kept
    ? t("allow_areas_new", { count: open.length })
    : t("allow_areas_on", { on: areas.filter(({ state }) => state !== "off").length, total: areas.length });
  return (
    <Panel title={t("allow_areas")} aside={aside}>
      <Table
        label={t("allow_areas")}
        columns={
          kept
            ? [
                { head: t("area"), width: 38 },
                { head: t("now_has"), width: 20 },
                { head: t("asked_for"), width: 20 },
                { head: t("allow"), width: 22 },
              ]
            : [
                { head: t("area"), width: 42 },
                { head: t("reads"), width: 18 },
                { head: t("writes"), width: 18 },
                { head: t("allow"), width: 22 },
              ]
        }
        rows={areas.map((area) => {
          const { key, scope, state } = area;
          const name = t(`area_${key}`);
          return {
            id: key,
            cells: [
              <>
                {name}
                <small>{t(`area_${key}_what`)}</small>
              </>,
              ...(kept
                ? [
                    state === "kept" ? both(area) : t("off"),
                    state === "kept" ? both(area) : <b key="asked">{both(area)}</b>,
                  ]
                : [<Yes key="reads" when={area.reads} />, <Yes key="writes" when={area.writes} />]),
              state === "kept" || state === "always" ? (
                <span key="state" className="muted">
                  {t(state)}
                </span>
              ) : (
                <Switch
                  key="state"
                  label={`${t("allow")}: ${name}`}
                  on={state === "on"}
                  toggle={() => choose({ off: flip(chosen.off, scope) })}
                />
              ),
            ],
          };
        })}
      />
      <Note>{t(kept ? "allow_no_less" : "allow_only_asked")}</Note>
      {open.some(({ key }) => key === "events" || key === "brief" || key === "effects") && (
        <Note>{t("allow_work_note")}</Note>
      )}
    </Panel>
  );
}

function Health({ access, chosen, choose }: Part) {
  const { t } = useApp().text;
  const { people, review, asks } = access;
  const lines = healthLines(access, t);
  const mark =
    lines.length > 0 ? (
      <Chip tone="partial" bare>
        {t("health_included")}
      </Chip>
    ) : (
      t("health_none")
    );
  if (!asks.read && !asks.add && review === "none" && people.length === 0)
    return (
      <Panel title={t("health")}>
        <p>{t("health_not_asked")}</p>
      </Panel>
    );
  if (people.length === 0)
    return (
      <Panel title={t("health")} aside={mark}>
        <p>{t("health_nobody")}</p>
      </Panel>
    );
  const columns = (["read", "add"] as const).filter((what) => asks[what] || people.some((one) => one[what] === "kept"));
  const cell = (id: string, name: string, what: "read" | "add", right: Right) =>
    right === "none" ? (
      "–"
    ) : right === "kept" ? (
      <span className="muted">{t("kept")}</span>
    ) : (
      <Switch
        label={t(what === "read" ? "allow_read_of" : "allow_add_for", { name })}
        on={right === "on"}
        toggle={() => choose({ health: flip(chosen.health, `${what} ${id}`) })}
      />
    );
  const rows = people.map(({ id, name, kind, ...rights }) => ({
    id,
    cells: [
      <>
        {name}
        <small>{t(`kind_${kind}`)}</small>
      </>,
      ...columns.map((what) => cell(id, name, what, rights[what])),
    ],
  }));
  if (review !== "none" && columns.includes("read"))
    rows.push({
      id: "review",
      cells: [
        <>
          {t("health_review")}
          <small>{t("health_review_what")}</small>
        </>,
        ...columns.map((what) =>
          what === "add" ? (
            "–"
          ) : review === "kept" ? (
            <span key={what} className="muted">
              {t("kept")}
            </span>
          ) : (
            <Switch
              key={what}
              label={`${t("allow")}: ${t("health_review")}`}
              on={review === "on"}
              disabled={review === "blocked"}
              toggle={() => choose({ review: !chosen.review })}
            />
          ),
        ),
      ],
    });
  const width = (100 - 44) / columns.length;
  return (
    <Panel title={t("health")} aside={mark}>
      {(asks.read || asks.add) && <p>{t("health_asked")}</p>}
      <Table
        label={t("health")}
        columns={[
          { head: t("whose"), width: 44 },
          ...columns.map((what) => ({ head: t(what === "read" ? "read_right" : "add_right"), width })),
        ]}
        rows={rows}
      />
      <dl className="pairs spaced">
        {columns.map((what) => (
          <div key={what}>
            <dt>{t(what === "read" ? "read_right" : "add_right")}</dt>
            <dd>{t(what === "read" ? "health_read_what" : "health_add_what")}</dd>
          </div>
        ))}
        {columns.length === 2 && (
          <div>
            <dt>{t("health_both")}</dt>
            <dd>{t("health_both_what")}</dd>
          </div>
        )}
        <div>
          <dt>{t("off")}</dt>
          <dd>{t("health_off_what")}</dd>
        </div>
      </dl>
    </Panel>
  );
}

type T = ReturnType<typeof useApp>["text"]["t"];
/** What the answer gives about health, each line with whether it is new. */
function healthLines({ people, review }: Access, t: T): { text: string; fresh: boolean }[] {
  const lines = people.flatMap(({ name, read, add }) => [
    ...(read === "on" || read === "kept" ? [{ text: t("answer_reads_of", { name }), fresh: read === "on" }] : []),
    ...(add === "on" || add === "kept" ? [{ text: t("answer_adds_for", { name }), fresh: add === "on" }] : []),
  ]);
  if (review === "on" || review === "kept") lines.push({ text: t("health_review"), fresh: review === "on" });
  return lines;
}

const NEVER: [TextKey, TextKey][] = [
  ["never_approve", "never_approve_who"],
  ["never_share", "never_share_who"],
  ["never_delete", "never_delete_who"],
  ["never_others", "never_others_who"],
];

type AnswerProps = { offer: OpenOffer; access: Access; request: string; again: () => void };
function YourAnswer({ offer, access, request, again }: AnswerProps) {
  const { store, text, place } = useApp();
  const { t } = text;
  const [state, setState] = useState<"open" | "sending" | "not_saved" | "unsure">("open");
  const { areas, kept, added, health, decision } = access;
  const fresh = (is: boolean) => (kept && is ? ` ${t("is_new")}` : "");
  const list = (what: "reads" | "writes") =>
    areas
      .filter((area) => area[what] && area.state !== "off")
      .map(({ key, state }) => t(`area_${key}`) + fresh(state === "on"))
      .join(text.locale === "en" ? ", " : "、") || t("nothing");
  const lines = healthLines(access, t);
  const answer = async (chosen: typeof decision | { decision: "refuse" }) => {
    setState("sending");
    const sent = await store.change<ConnectionAnswer>(DECIDE, { request, ...chosen });
    if (!sent) return;
    if ("value" in sent) return location.replace(sent.value.redirect_to);
    setState(isUnsure(sent.failure) ? "unsure" : "not_saved");
    // The service says why: answered elsewhere, over, or a right that this account no longer holds.
    if (!isUnsure(sent.failure)) again();
  };
  const [refuse, allow]: [TextKey, TextKey] =
    kept && added
      ? ["keep_as_is", health ? "allow_change_health" : "allow_change"]
      : ["refuse", health ? "allow_this_health" : "allow_this"];
  const sending = state === "sending";
  return (
    <Panel title={t("your_answer")} aside={t("ends_at", { time: formatTime(offer.ends_at, place.zone, place.locale) })}>
      {kept && <p>{t("allow_whole")}</p>}
      <dl className="pairs">
        <dt>{t("reads")}</dt>
        <dd>{list("reads")}</dd>
        <dt>{t("writes")}</dt>
        <dd>{list("writes")}</dd>
        <dt>{t("health")}</dt>
        <dd>
          {lines.length === 0 ? (
            <b>{t("health_none")}</b>
          ) : (
            lines.map((line) => (
              <b key={line.text} className="block">
                {line.text + fresh(line.fresh)}
              </b>
            ))
          )}
        </dd>
        <dt>{t("lasts")}</dt>
        <dd>{t("lasts_until")}</dd>
      </dl>
      {(state === "unsure" || state === "not_saved") && (
        <p className="line tone-failed" role="alert">
          <Icon name="failed" size={16} />
          <span>{t(state === "unsure" ? "allow_unsure" : "allow_not_saved")}</span>
        </p>
      )}
      <div className="answers" aria-busy={sending}>
        <button type="button" className="button" disabled={sending} onClick={() => answer({ decision: "refuse" })}>
          {t(refuse)}
        </button>
        <button type="button" className="button" disabled={sending} onClick={() => answer(decision)}>
          {t(allow)}
        </button>
      </div>
      <p className="muted">
        {t("allow_back_to")} <Domain>{offer.receives_answer.host}</Domain>
      </p>
    </Panel>
  );
}

function Open({ offer, request, again }: { offer: OpenOffer; request: string; again: () => void }) {
  const { state, text } = useApp();
  const { t } = text;
  const [chosen, setChosen] = useState(NOTHING_CHOSEN);
  const names = new Map(state.session?.subjects.map((one) => [one.id, one]));
  const access = accessOf(offer, chosen, names);
  const choose = (change: Partial<Chosen>) => setChosen({ ...chosen, ...change });
  const { kept, added } = access;
  const { name, mark } = offer.client;
  const title: TextKey =
    mark === "not_checked"
      ? "allow_asks_unknown"
      : !kept
        ? "allow_asks"
        : added
          ? "allow_asks_more"
          : "allow_asks_again";
  const { name: person } = offer.account;
  return (
    <Frame sub={person ? t("allow_signed_as", { name: person }) : t("allow_signed")}>
      <Panel title={t(title, { name })}>
        <p>
          {t(kept ? "allow_has_access" : "allow_nothing_yet")} {t("allow_you_started")}
        </p>
        <Who offer={offer} kept={kept} />
      </Panel>
      <Areas {...{ access, chosen, choose }} />
      <Health {...{ access, chosen, choose }} />
      <Panel title={t("never_title")}>
        <Table
          label={t("never_title")}
          columns={[
            { head: t("never_what"), width: 44 },
            { head: t("never_who"), width: 56 },
          ]}
          rows={NEVER.map(([what, who]) => ({ id: what, cells: [t(what), t(who)] }))}
        />
      </Panel>
      <p className="line tone-plain">
        <span>
          <b>{t("allow_leaves")}</b> {t("allow_leaves_more")}
        </span>
      </p>
      <YourAnswer {...{ offer, access, request, again }} />
    </Frame>
  );
}

export function Connect({ request }: { request: string }) {
  const { store, text, place } = useApp();
  const { t } = text;
  const answer = useAnswer<Envelope<ConnectionOffer>>({ path: DESCRIBE, body: { request } });
  const { value, failure, again } = answer;
  const left = value?.data.state === "open" ? Date.parse(value.data.ends_at) - Date.parse(value.as_of) : null;
  useEffect(() => {
    if (left === null) return;
    // Then the service says that it is over, and the name and the areas leave the page.
    const timer = setTimeout(() => store.open({ path: DESCRIBE, body: { request } }), Math.max(0, left) + 1000);
    return () => clearTimeout(timer);
  }, [store, request, left]);
  if (failure === "INVALID") return <NotTrusted />;
  if (!value)
    return (
      <Frame>
        <Waiting failure={failure} retry={again} />
      </Frame>
    );
  const { data } = value;
  if (data.state === "ended") return <Over>{t("allow_ended")}</Over>;
  if (data.state === "answered")
    return <Over>{t("allow_answered", { time: formatTime(data.answered_at, place.zone, place.locale) })}</Over>;
  return <Open {...{ offer: data, request, again }} />;
}
