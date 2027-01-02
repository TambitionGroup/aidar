// The part of SCR-SOURCES about AI clients (UX 21.2): who has access and to what, and the one client that does each kind
// of daily work. Only the person changes either.
import { type FormEvent, type ReactNode, useId, useState } from "react";
import { AREAS, addressOf } from "../access.ts";
import { formatDay } from "../format.ts";
import { Icon } from "../icons.tsx";
import { Chip, Choice, Domain, Link, Note, Panel, Table, useAnswer, useApp, Waiting } from "../parts.tsx";
import { AT_ONCE } from "../route.ts";
import { isUnsure, keyOf } from "../store.ts";
import type { Client, Clients, Writer } from "../types.ts";
import { OlderCopy } from "./answered.tsx";

export const CLIENTS = { path: "/api/v1/clients" };
type Work = Writer["function"];
const NOBODY = "";

/** What the last change came to. Never "saved" without the word of the service. */
export type Told = { tone: "ok" | "failed"; words: string } | null;
export function Outcome({ told }: { told: Told }) {
  return told ? (
    <p className={`line tone-${told.tone}`} role={told.tone === "ok" ? "status" : "alert"}>
      <Icon name={told.tone === "ok" ? "check" : "failed"} size={16} />
      <span>{told.words}</span>
    </p>
  ) : null;
}

/** The names of the clients. Two of one name are told apart by their address, or by the day when they have none. */
export function useLabels(clients: Client[]) {
  const { place } = useApp();
  return new Map(
    clients.map((one) => {
      const same = clients.filter(({ name }) => name === one.name);
      const domain = addressOf(one.address)?.domain;
      const alone = same.length === 1;
      const byAddress = domain && same.every((other) => other === one || addressOf(other.address)?.domain !== domain);
      return [one.id, alone ? one.name : `${one.name} (${byAddress ? domain : formatDay(one.connected_at, place)})`];
    }),
  );
}
type Labels = ReturnType<typeof useLabels>;

/** What the service holds now, after a change whose answer did not arrive. Null when that is not known either. */
function useHeld() {
  const { store } = useApp();
  return (): Clients["data"] | null => {
    const slot = store.get().answers[keyOf(CLIENTS)];
    return slot?.value && !slot.failure ? (slot.value as Clients).data : null;
  };
}

function useHealth() {
  const { state, text } = useApp();
  const { t } = text;
  const names = new Map(state.session?.subjects.map(({ id, name }) => [id, name]));
  return ({ health, scopes }: Client) => {
    const people = health.map(({ person, ...rights }) => ({ ...rights, id: person, name: names.get(person) ?? "–" }));
    const review = scopes.includes("aidar.review");
    return {
      /** Short, for the table: which rights, and whose health. */
      short: people.map(({ id, name, read, add }) => (
        <span key={id} className="block">
          {[read && t("reads"), add && t("client_adds")].filter(Boolean).join(", ")}
          <small>{read ? name : t("client_no_reading", { name })}</small>
        </span>
      )),
      /** The sentences of the page that allowed it. */
      full: [
        ...people.flatMap(({ name, read, add }) => [
          ...(read ? [t("answer_reads_of", { name })] : []),
          ...(add ? [t("answer_adds_for", { name })] : []),
        ]),
        ...(review ? [t("health_review")] : []),
      ],
    };
  };
}

const areasOf = ({ scopes }: Client) => AREAS.filter(({ scope }) => scopes.includes(scope));

function ClientTable({ clients }: { clients: Client[] }) {
  const { text, place } = useApp();
  const { t } = text;
  const healthOf = useHealth();
  const cells = (one: Client): ReactNode[] => {
    const areas = areasOf(one);
    const address = addressOf(one.address);
    const count = (what: "reads" | "writes") => areas.filter((area) => area[what]).length;
    const health = healthOf(one);
    return [
      <>
        {one.name}
        <small>{address ? <Domain>{address.domain}</Domain> : t("allow_no_address")}</small>
        {one.mark !== "verified" && (
          <Chip tone="partial" bare>
            {t(one.mark === "device_only" ? "allow_device" : "allow_unchecked")}
          </Chip>
        )}
      </>,
      <>
        <span className="block">{t("access_reads", { count: count("reads") })}</span>
        <span className="block">{t("access_writes", { count: count("writes") })}</span>
        <small>{t("allow_since", { day: formatDay(one.connected_at, place) })}</small>
        <small>
          {one.last_used_at ? t("client_used", { when: formatDay(one.last_used_at, place) }) : t("client_unused")}
        </small>
      </>,
      health.full.length === 0 ? t("health_none") : health.short,
    ];
  };
  return (
    <Table
      label={t("clients_title")}
      columns={[
        { head: t("client"), width: 40 },
        { head: t("access"), width: 32 },
        { head: t("health"), width: 28 },
      ]}
      rows={clients.map((one) => ({ id: one.id, cells: cells(one) }))}
    />
  );
}

type OneProps = { client: Client; label: string; work: Work[]; tell: (told: Told) => void; close: () => void };
/** What one client may do, and the button that ends it. */
function OneClient({ client, label, work, tell, close }: OneProps) {
  const { store, state, text } = useApp();
  const { t } = text;
  const held = useHeld();
  const [asked, setAsked] = useState(false);
  const [sending, setSending] = useState(false);
  const health = useHealth()(client);
  const idle = state.online && !sending;
  const take = async () => {
    if (!idle) return;
    setSending(true);
    tell(null);
    const sent = await store.send(`${CLIENTS.path}/${client.id}`, undefined, CLIENTS, "DELETE");
    setSending(false);
    if (!sent) return;
    // Gone is gone, whoever ended it. After a lost answer the list itself says whether the access still stands.
    const now = held();
    const gone = "value" in sent || (now !== null && !now.clients.some(({ id }) => id === client.id));
    if (gone) {
      tell({ tone: "ok", words: t("taken_away", { name: label }) });
      close();
    } else tell({ tone: "failed", words: t(isUnsure(sent.failure) ? "outcome_unknown" : "not_saved") });
  };
  return (
    <Panel title={t("client_areas", { name: label })}>
      <Table
        label={t("client_areas", { name: label })}
        columns={[
          { head: t("area"), width: 56 },
          { head: t("reads"), width: 22 },
          { head: t("writes"), width: 22 },
        ]}
        rows={areasOf(client).map(({ key, reads, writes }) => ({
          id: key,
          cells: [
            <>
              {t(`area_${key}`)}
              <small>{t(`area_${key}_what`)}</small>
            </>,
            reads ? t("yes") : "–",
            writes ? t("yes") : "–",
          ],
        }))}
      />
      <h3>{t("health")}</h3>
      {health.full.length === 0 ? <p>{t("health_none")}</p> : health.full.map((line) => <p key={line}>{line}</p>)}
      {asked ? (
        <div className="fields">
          <p>
            <b>{t("take_away_from", { name: label })}</b>
          </p>
          {work.length > 0 && (
            <p>
              {t("take_away_work")} {work.map((one) => t(`work_${one}`)).join(text.locale === "en" ? ", " : "、")}
            </p>
          )}
          <div className="actions">
            <button type="button" className="button small" aria-disabled={!idle || undefined} onClick={take}>
              {t("take_away_now")}
            </button>
            <button type="button" className="button small" onClick={() => setAsked(false)}>
              {t("keep_access")}
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="button small" onClick={() => setAsked(true)}>
          {t("take_away")}
        </button>
      )}
      {!state.online && <Note icon="stale">{t("needs_connection")}</Note>}
    </Panel>
  );
}

function WorkTable({ writers, labels }: { writers: Writer[]; labels: Labels }) {
  const { text, place } = useApp();
  const { t } = text;
  return (
    <Table
      label={t("work_title")}
      columns={[
        { head: t("work"), width: 34 },
        { head: t("done_by"), width: 38 },
        { head: t("could_do"), width: 28 },
      ]}
      rows={writers.map(({ function: work, client, since, left_open, can_write }) => {
        const others = can_write.filter((id) => id !== client);
        return {
          id: work,
          cells: [
            <>
              {t(`work_${work}`)}
              <small>{t(`work_${work}_what`)}</small>
            </>,
            client ? (
              <>
                {labels.get(client)}
                {since && <small>{t("allow_since", { day: formatDay(since, place) })}</small>}
              </>
            ) : (
              <>
                <Chip tone="unknown" bare>
                  {t("nobody")}
                </Chip>
                <small>{t(`work_${work}_none`)}</small>
                {left_open && <small>{t("left_open")}</small>}
              </>
            ),
            others.length > 0
              ? others.map((id) => (
                  <span key={id} className="block">
                    {labels.get(id)}
                  </span>
                ))
              : t("no_other"),
          ],
        };
      })}
    />
  );
}

type ChangeProps = { writers: Writer[]; labels: Labels; tell: (told: Told) => void; close: () => void };
function ChangeWork({ writers, labels, tell, close }: ChangeProps) {
  const { store, state, text } = useApp();
  const { t } = text;
  const held = useHeld();
  const [work, setWork] = useState<Work>(writers[0]?.function as Work);
  const [chosen, setChosen] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const heading = useId();
  const writer = writers.find((one) => one.function === work) as Writer;
  const nameOf = (id: string | null) => (id ? (labels.get(id) ?? "–") : t("nobody"));
  // A client whose access ended in the meantime is no longer a choice.
  const present = writer.client ?? NOBODY;
  const value = chosen !== null && (chosen === NOBODY || writer.can_write.includes(chosen)) ? chosen : present;
  const idle = state.online && !sending;
  // To leave open what nobody does is a choice of its own: a new client then does not take it.
  const same = value === present && (value !== NOBODY || writer.left_open);
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!idle || same) return;
    setSending(true);
    tell(null);
    const client = value || null;
    const body = { client, expected_version: writer.version };
    const sent = await store.send(`${CLIENTS.path}/writers/${work}`, body, CLIENTS, "PUT");
    setSending(false);
    if (!sent) return;
    const now = held()?.writers.find((one) => one.function === work);
    const arrived = "failure" in sent && isUnsure(sent.failure) && now && now.version > writer.version;
    if ("value" in sent || (arrived && now.client === client)) {
      tell({ tone: "ok", words: t("work_saved", { work: t(`work_${work}`), name: nameOf(client) }) });
      return close();
    }
    if (sent.failure === "STALE_VERSION" && now)
      return tell({
        tone: "failed",
        words: t("work_moved", { now: nameOf(now.client), chosen: nameOf(client) }),
      });
    tell({ tone: "failed", words: t(isUnsure(sent.failure) ? "outcome_unknown" : "not_saved") });
  };
  return (
    <form className="fields" aria-labelledby={heading} onSubmit={save}>
      <h3 id={heading}>{t("work_change")}</h3>
      <Choice
        label={t("work_choose")}
        options={writers.map((one) => ({ value: one.function, name: t(`work_${one.function}`) }))}
        value={work}
        choose={(next) => {
          setWork(next);
          setChosen(null);
          tell(null);
        }}
      />
      <p>{t("work_who")}</p>
      <Choice
        label={t("work_who")}
        options={[
          ...writer.can_write.map((id) => ({ value: id, name: nameOf(id) })),
          { value: NOBODY, name: t("nobody") },
        ]}
        value={value}
        choose={setChosen}
      />
      {writer.can_write.length === 0 && <p className="muted">{t("work_no_client")}</p>}
      {value === NOBODY && (
        <p className="muted">
          {t(`work_${work}_none`)} {t("left_open_then")}
        </p>
      )}
      <div className="actions">
        <button type="submit" className="button small primary" aria-disabled={!idle || same || undefined}>
          {t("save")}
        </button>
        <button type="button" className="button small" onClick={close}>
          {t("cancel")}
        </button>
      </div>
      {!state.online && <Note icon="stale">{t("needs_connection")}</Note>}
    </form>
  );
}

export function AccessLists() {
  const { t } = useApp().text;
  const { value, failure, again } = useAnswer<Clients>(CLIENTS);
  const { clients, writers } = value?.data ?? { clients: [], writers: [] };
  const labels = useLabels(clients);
  const [open, setOpen] = useState<string | null>(null);
  const [ended, setEnded] = useState<Told>(null);
  const [changing, setChanging] = useState(false);
  const [changed, setChanged] = useState<Told>(null);
  if (!value) return <Waiting failure={failure} retry={again} />;
  const own = clients.find(({ id }) => id === open);
  // Before the first client there is no work that somebody did or left.
  const known = clients.length > 0 || writers.some(({ version }) => version > 0);
  const count = clients.length;
  return (
    <>
      <OlderCopy failure={failure} />
      <Panel
        title={t("clients_title")}
        aside={count > 0 && t(count === 1 ? "clients_count_one" : "clients_count", { count })}
      >
        {count === 0 ? (
          <p>
            {t("clients_none")} {t("clients_none_work")}
          </p>
        ) : (
          <>
            <ClientTable clients={clients} />
            <div className="actions">
              {clients.map(({ id }) => (
                <button
                  key={id}
                  type="button"
                  className="button small"
                  aria-expanded={id === open}
                  onClick={() => {
                    setOpen(id === open ? null : id);
                    setEnded(null);
                  }}
                >
                  {t("client_areas", { name: labels.get(id) ?? "" })}
                </button>
              ))}
            </div>
            <Note>{t("access_note")}</Note>
            {clients.some(({ entry_switches }) => entry_switches) && (
              <Link className="more" to={AT_ONCE}>
                {t("once_title")}
              </Link>
            )}
          </>
        )}
        <Outcome told={ended} />
      </Panel>
      {own && (
        <OneClient
          key={own.id}
          client={own}
          label={labels.get(own.id) ?? own.name}
          work={writers.filter(({ client }) => client === own.id).map((one) => one.function)}
          tell={setEnded}
          close={() => setOpen(null)}
        />
      )}
      {known && (
        <Panel title={t("work_title")}>
          <WorkTable writers={writers} labels={labels} />
          {changing ? (
            <ChangeWork writers={writers} labels={labels} tell={setChanged} close={() => setChanging(false)} />
          ) : (
            <button
              type="button"
              className="button small"
              onClick={() => {
                setChanging(true);
                setChanged(null);
              }}
            >
              {t("work_change")}
            </button>
          )}
          <Outcome told={changed} />
          <Note>{t("work_note")}</Note>
        </Panel>
      )}
    </>
  );
}
