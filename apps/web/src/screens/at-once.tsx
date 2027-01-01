// SCR-SOURCES/at-once (UX 21.11; KNOW-08, CON-009): which new entries of an AI client count without a confirmation, what
// waits whatever the switches say, and the entries that counted. Only the person changes a switch.
import { type ReactNode, useState } from "react";
import { formatDate, formatDay } from "../format.ts";
import { Icon } from "../icons.tsx";
import { BeganAgain, MoreButton, useMore } from "../more.tsx";
import { Chip, Link, Note, Panel, Switch, Table, useAnswer, useApp, useKept, Waiting } from "../parts.tsx";
import { taskPath } from "../route.ts";
import { Said } from "../sheet.tsx";
import { isUnsure } from "../store.ts";
import type { Activity, ChangeItemInput, Client, Clients, ItemReceipt } from "../types.ts";
import { useValues } from "../values.ts";
import { Answered } from "./answered.tsx";
import { CLIENTS, Outcome, type Told, useLabels } from "./clients.tsx";

type Switches = NonNullable<Client["entry_switches"]>;
const KINDS = ["fact", "date", "open_item"] as const;
type Kind = (typeof KINDS)[number];
type Entry = Extract<Activity["data"], { group: "counted_at_once" }>["rows"][number];

export function AtOnce() {
  const { t } = useApp().text;
  const asked = useAnswer<Clients>(CLIENTS);
  // After a step on an entry the clients are asked again. The page stays, with what the step came to.
  const answer = { ...asked, value: useKept(asked) };
  const clients = answer.value?.data.clients ?? [];
  const labels = useLabels(clients);
  const nameOf = (one: Client) => labels.get(one.id) ?? one.name;
  const counted = clients.filter((one) => one.counted);
  return (
    <Answered
      answer={answer}
      tab="/"
      title={t("once_title")}
      back="/sources"
      head={() => ({ sub: <span>{t("once_sub")}</span> })}
    >
      {() => (
        <>
          <p className="line tone-unknown">
            <Icon name="unknown" size={16} />
            <span>
              <b>{t("once_first")}</b> {t("once_first_then")}
            </span>
          </p>
          {clients.length === 0 && <p>{t("once_none")}</p>}
          {clients.map(
            (one) =>
              one.entry_switches && (
                <SwitchPanel key={one.id} id={one.id} name={nameOf(one)} switches={one.entry_switches} />
              ),
          )}
          <AlwaysWaits />
          {counted.map((one) => (
            <Counted
              key={one.id}
              client={one}
              title={counted.length === 1 ? t("once_list") : t("once_list_of", { name: nameOf(one) })}
            />
          ))}
          <Note>{t("once_only_you")}</Note>
        </>
      )}
    </Answered>
  );
}

function SwitchPanel({ id, name, switches }: { id: string; name: string; switches: Switches }) {
  const { store, state, text, place } = useApp();
  const { t } = text;
  const [told, setTold] = useState<Told>(null);
  const [sending, setSending] = useState(false);
  const { available } = switches;
  const turn = async (kind: Kind) => {
    if (sending) return;
    setSending(true);
    setTold(null);
    const body = { kind, on: !switches[kind].on, expected_version: switches[kind].version };
    const sent = await store.send(`${CLIENTS.path}/${id}/entry-switches`, body, CLIENTS, "PUT");
    setSending(false);
    if (!sent) return;
    if ("value" in sent)
      return setTold({
        tone: "ok",
        words: t(body.on ? "once_turned_on" : "once_turned_off", { kind: t(`once_in_${kind}`) }),
      });
    const moved = sent.failure === "STALE_VERSION";
    setTold({
      tone: "failed",
      words: t(moved ? "once_moved" : isUnsure(sent.failure) ? "outcome_unknown" : "not_saved"),
    });
  };
  const on = KINDS.filter((kind) => switches[kind].on).length;
  return (
    <Panel title={name} aside={available ? t("once_count", { on }) : t("once_not_available")}>
      <Table
        label={name}
        columns={[
          { head: t("once_kind"), width: 27 },
          { head: t(available ? "once_covers" : "once_state"), width: 47 },
          { head: t("once_at_once"), width: 26 },
        ]}
        rows={KINDS.map((kind) => {
          const { on, since } = switches[kind];
          return {
            id: kind,
            cells: [
              <>
                {t(`once_${kind}`)}
                {on && since && (
                  <>
                    {" "}
                    <small className="block">{t("once_since", { day: formatDay(since, place) })}</small>
                  </>
                )}
              </>,
              available ? (
                t(`once_${kind}_what`)
              ) : (
                <Chip key="state" tone="unavailable" bare>
                  {t("once_not_available")}
                </Chip>
              ),
              <Switch
                key="switch"
                label={t("once_switch", { name, kind: t(`once_in_${kind}`) })}
                on={available && on}
                disabled={!available || !state.online || sending}
                toggle={() => turn(kind)}
              />,
            ],
          };
        })}
      />
      <Outcome told={told} />
      {available ? (
        <p>
          <b>{t("once_on")}</b> {t("once_on_means")}
        </p>
      ) : (
        <p>{t("once_no_search")}</p>
      )}
      {!state.online && <Note icon="stale">{t("needs_connection")}</Note>}
    </Panel>
  );
}

const WAITS = ["health", "money", "done", "rules", "calendar", "change", "similar", "repeats", "rest"] as const;
function AlwaysWaits() {
  const { t } = useApp().text;
  return (
    <Panel title={t("once_waits")} aside={t("once_waits_aside")}>
      <Table
        label={t("once_waits")}
        columns={[
          { head: t("once_what"), width: 42 },
          { head: t("once_why"), width: 58 },
        ]}
        rows={WAITS.map((one) => ({
          id: one,
          cells: [
            one === "change" ? <b key="what">{t("once_w_change")}</b> : t(`once_w_${one}`),
            t(`once_w_${one}_why`),
          ],
        }))}
      />
      <p className="muted">{t("once_words")}</p>
    </Panel>
  );
}

/** The entries of one client that counted. They stay here when the switch is off again. */
function Counted({ client, title }: { client: Client; title: string }) {
  const { store, state, text } = useApp();
  const { t } = text;
  const path = `/api/v1/activity?group=counted_at_once&client=${encodeURIComponent(client.id)}`;
  const { value, failure, again } = useAnswer<Activity>({ path });
  const more = useMore<Activity>(path);
  const [told, setTold] = useState<Told>(null);
  const [sending, setSending] = useState(false);
  const pages = value ? [value, ...more.pages] : [];
  const rows = pages.flatMap(({ data }) => (data.group === "counted_at_once" ? data.rows : []));
  const count = client.counted ?? 0;
  const confirm = async ({ record }: Entry) => {
    if (sending || !state.online) return;
    setSending(true);
    setTold(null);
    const body: ChangeItemInput = { action: "confirm", expected_version: record.row_version };
    const way = `/api/v1/records/deadline/${encodeURIComponent(record.id)}/versions`;
    const sent = await store.send<ItemReceipt>(way, body, { path });
    setSending(false);
    if (!sent) return;
    if ("value" in sent) return setTold({ tone: "ok", words: t("task_said_confirmed") });
    const moved = sent.failure === "STALE_VERSION" || sent.failure === "NOT_FOUND";
    const why = `${t("once_not_confirmed")} ${t("amount_moved")}`;
    setTold({ tone: "failed", words: moved ? why : t(isUnsure(sent.failure) ? "outcome_unknown" : "not_saved") });
  };
  return (
    <Panel title={title} aside={t(count === 1 ? "once_entries_one" : "once_entries", { count })}>
      {value === undefined ? <Waiting failure={failure} retry={again} /> : <BeganAgain more={more} />}
      {rows.map((row) => (
        <EntryCard key={row.id} row={row}>
          <button
            type="button"
            className="button small"
            aria-label={`${t("pro_a_confirm")}: ${text.title(row.title)}`}
            aria-disabled={sending || !state.online || undefined}
            onClick={() => confirm(row)}
          >
            {t("pro_a_confirm")}
          </button>
        </EntryCard>
      ))}
      {told?.tone === "ok" ? <Said>{told.words}</Said> : <Outcome told={told} />}
      {value && <MoreButton more={more} next={(more.pages.at(-1) ?? value).next_cursor} />}
      <Note>{t("once_list_note")}</Note>
    </Panel>
  );
}

const DAY = /^\d{4}-\d\d-\d\d$/;
function EntryCard({ row, children }: { row: Entry; children: ReactNode }) {
  const { text, place } = useApp();
  const { t } = text;
  const { day } = useValues();
  const { title, value, said, state, similar, record } = row;
  // A fact or a note is an edge. Its page and its steps come with stage 5 (POST /edges/{id}/decisions).
  const item = record.kind === "deadline" && state !== "withdrawn" ? taskPath(record.id) : null;
  return (
    <section className="entry">
      <h3>
        {item ? (
          <Link className="cell-link" to={item}>
            {text.title(title)}
          </Link>
        ) : (
          text.title(title)
        )}
      </h3>
      {value && <p>{DAY.test(value) ? day(value) : value}</p>}
      <p className="muted">
        {t("once_said", { name: said.through, when: formatDay(said.at, place) })}{" "}
        {state === "not_verified" ? t("once_unverified") : <b>{t(`once_s_${state}`)}</b>}
      </p>
      {similar && (
        <p>
          <Chip tone="approval" bare>
            {t("once_similar")}
          </Chip>{" "}
          {[text.title(similar.title), similar.date && formatDate(similar.date, place.zone, place.locale, false)]
            .filter(Boolean)
            .join(", ")}
        </p>
      )}
      {item && state === "not_verified" && (
        <div className="actions">
          {children}
          <Link className="button small" to={item}>
            {t("once_change")}
          </Link>
        </div>
      )}
    </section>
  );
}
