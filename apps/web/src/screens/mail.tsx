// The results of the mail buttons and the setup of the one task behind them (UX 21.9), and their block in Sources.
import { type FormEvent, type ReactNode, useId, useState } from "react";
import pack from "../../../../integrations/operators/R10-mail-reading-on-request.md?raw";
import type { Issue } from "../api.ts";
import { formatDay, formatTime } from "../format.ts";
import { Icon } from "../icons.tsx";
import { buttonsOf, MAIL_NAMES, MailButtonsOf } from "../mail.tsx";
import {
  Chip,
  Choice,
  Link,
  Note,
  Outside,
  Panel,
  Screen,
  SubHeader,
  Table,
  type Tone,
  useAnswer,
  useApp,
  Waiting,
} from "../parts.tsx";
import { MAIL_SETUP } from "../route.ts";
import { useUnsent } from "../sheet.tsx";
import { type Copy, isUnsure, keyOf } from "../store.ts";
import type { TextKey } from "../text.ts";
import type { Clients, MailButton, MailButtons, MailReader, Sources } from "../types.ts";
import { OlderCopy } from "./answered.tsx";
import { CLIENTS, Outcome, type Told, useLabels } from "./clients.tsx";

type Last = NonNullable<MailButton["last"]>;
const OPEN = ["asked", "reading", "uncertain"];
const isOpen = (last: Last) => OPEN.includes(last.state);

// Results
const STATE: Record<Last["state"], [Tone, TextKey, TextKey?]> = {
  asked: ["waiting", "mail_s_asked"],
  not_begun: ["waiting", "mail_s_not_begun", "mail_s_not_begun_why"],
  reading: ["waiting", "mail_reading", "mail_s_reading_why"],
  done: ["ok", "mail_s_done"],
  done_with_gaps: ["partial", "mail_s_gaps"],
  not_finished: ["failed", "mail_s_stopped", "mail_s_stopped_why"],
  not_started: ["failed", "mail_s_not_started"],
  uncertain: ["unknown", "mail_s_uncertain", "mail_why_uncertain"],
};
const SHORT = { refused: "mail_refused", limited: "mail_limited", unavailable: "mail_unavailable" } as const;

function LastState({ last }: { last: Last | null }) {
  const { t } = useApp().text;
  const [tone, word, why]: [Tone, TextKey, TextKey?] = !last
    ? ["unknown", "mail_s_never"]
    : last.state === "done_with_gaps" && last.result?.more
      ? ["partial", "mail_s_more"]
      : last.reason
        ? ["failed", "mail_s_not_started", SHORT[last.reason]]
        : STATE[last.state];
  return (
    <>
      <Chip tone={tone} bare>
        {t(word)}
      </Chip>
      {why && <small>{t(why)}</small>}
    </>
  );
}

function LastReadings({ buttons }: { buttons: MailButtons | undefined }) {
  const { text, place } = useApp();
  const { t } = text;
  const given = buttonsOf(buttons);
  const muted = (words: string) => <span className="muted">{words}</span>;
  /** What no run has reported is never a zero (NUM-02). */
  const missing = (last: Last | null) => muted(last && isOpen(last) ? t("mail_not_yet") : "–");
  const figure = (name: "read" | "entries" | "held") => (last: Last | null) =>
    last?.result ? <b>{last.result[name]}</b> : missing(last);
  const rows: [TextKey, (last: Last | null) => ReactNode][] = [
    ["mail_pressed", (last) => (last ? formatDay(last.asked_at, place) : "–")],
    ["state", (last) => <LastState last={last} />],
    ["mail_count", figure("read")],
    ["mail_entries", figure("entries")],
    ["mail_held", figure("held")],
    [
      "mail_covered",
      (last) =>
        last?.result
          ? last.result.covered.map(({ connection_id, alias, through }) => (
              <span key={connection_id} className="block">
                {through ? formatDay(through, place) : "–"} <small>{alias}</small>
              </span>
            ))
          : last && !isOpen(last)
            ? muted(t("mail_unchanged"))
            : missing(last),
    ],
    [
      "mail_run",
      (last) =>
        last?.run_url ? (
          <Outside className="origin" href={last.run_url}>
            {t("open")}
            <span className="visually-hidden">, {t("mail_run_opens")}</span>
            <Icon name="external" size={12} />
          </Outside>
        ) : (
          muted(last?.state === "not_started" ? t("mail_no_run") : "–")
        ),
    ],
  ];
  const width = given.length > 1 ? 34 : 60;
  return (
    <Panel title={t("mail_last")}>
      <Table
        label={t("mail_last")}
        columns={[
          { head: t("mail_reading_head"), width: given.length > 1 ? 32 : 40 },
          ...given.map(({ provider }) => ({ head: MAIL_NAMES[provider], width })),
        ]}
        rows={rows.map(([name, cell]) => ({
          id: name,
          cells: [t(name), ...given.map(({ provider, button }) => <div key={provider}>{cell(button.last)}</div>)],
        }))}
      />
      <div className="actions">
        <Link className="button small" to="/log">
          {t("mail_to_log")}
        </Link>
        <Link className="button small" to={MAIL_SETUP}>
          {t("mail_setup")}
        </Link>
      </div>
      <p className="muted">{t("mail_last_note")}</p>
    </Panel>
  );
}

const WHY: Record<string, TextKey> = {
  ...{ refused: "mail_why_refused", limited: "mail_why_limited", unavailable: "mail_why_unavailable" },
  ...{ "issue.no_mail_connection": "mail_why_no_account", "issue.no_reader": "mail_why_no_reader" },
  ...{ "issue.set_up_needed": "mail_why_set_up", RATE_LIMITED: "mail_why_often", unsure: "mail_why_unsure" },
};
/** Only when the last press started nothing. A refusal without a request is known to its own answer alone. */
function NotStarted({ buttons }: { buttons: MailButtons | undefined }) {
  const { state, text, place } = useApp();
  const { t } = text;
  const asked = buttonsOf(buttons).flatMap(({ provider, button: { last } }) => (last ? [{ ...last, provider }] : []));
  const [latest] = asked.sort((x, y) => Date.parse(y.asked_at) - Date.parse(x.asked_at));
  const stored = latest?.reason ? { provider: latest.provider, reason: latest.reason, at: latest.asked_at } : null;
  const shown = state.refusal ?? stored;
  if (!shown) return null;
  const unsure = shown.reason === "unsure";
  const about = { name: MAIL_NAMES[shown.provider], when: formatDay(shown.at, place) };
  return (
    <div className="line tone-failed" role="alert">
      <Icon name="failed" size={16} />
      <span>
        <b>{t(unsure ? "mail_unsure" : "mail_was_not_read", about)}</b> {t(WHY[shown.reason] ?? "failed_body")}{" "}
        {!unsure && t("mail_regular")}
      </span>
    </div>
  );
}

const Comparison = ({ label, head, rows }: { label: TextKey; head: TextKey; rows: [TextKey, TextKey, TextKey][] }) => {
  const { t } = useApp().text;
  return (
    <Table
      label={t(label)}
      columns={[
        { head: t(head), width: 26 },
        { head: MAIL_NAMES.microsoft, width: 37 },
        { head: MAIL_NAMES.google, width: 37 },
      ]}
      rows={rows.map(([name, ...cells]) => ({ id: name, cells: [t(name), ...cells.map((cell) => t(cell))] }))}
    />
  );
};

export function MailRead({ copy }: { copy: Copy }) {
  const { state, text, place } = useApp();
  const { t } = text;
  // A page that waits for a run shows the newest answer at once: no list stands here that could move.
  const { home } = state.newer ?? copy;
  const { mail_buttons: buttons } = home.data;
  const none = buttonsOf(buttons).length === 0;
  const sub = t("mail_page_sub", { time: formatTime(home.as_of, place.zone, place.locale) });
  return (
    <Screen header={<SubHeader title={t("mail_page")} sub={sub} />}>
      {none ? (
        <Panel title={t("mail_now")}>
          <p>{t("mail_no_account")}</p>
        </Panel>
      ) : (
        <>
          <NotStarted buttons={buttons} />
          <Panel title={t("mail_now")}>
            <div className="mail-row">
              <MailButtonsOf buttons={buttons} />
            </div>
            <p className="muted">{t("mail_what")}</p>
          </Panel>
          <LastReadings buttons={buttons} />
        </>
      )}
      <Panel title={t("mail_does")}>
        <Comparison
          label="mail_does"
          head="mail_point"
          rows={[
            ["mail_d_reads", "mail_d_reads_o", "mail_d_reads_g"],
            ["mail_d_from", "mail_d_from_is", "mail_d_same"],
            ["mail_d_most", "mail_d_most_is", "mail_d_same"],
            ["mail_d_uses", "mail_d_uses_is", "mail_d_uses_is"],
            ["mail_d_regular", "mail_d_regular_o", "mail_d_regular_g"],
            ["mail_d_changes", "mail_d_none", "mail_d_none"],
          ]}
        />
        <p className="muted">{t("mail_presses")}</p>
      </Panel>
    </Screen>
  );
}

// Setup
const SOURCES = { path: "/api/v1/sources" };
const READER = "/api/v1/mail-reader";
const CLAUDE_TASKS = "https://claude.ai/code/routines";
/** The pack of the role from its task on. What stands before is about the file in the repository. */
export const TASK_TEXT = `${pack.slice(0, pack.indexOf("\n"))}\n\n${pack.slice(pack.indexOf("## Task"))}`;

type Standing = [Tone, TextKey];
function standing(reader: MailReader | null | undefined): Standing {
  if (!reader) return ["unknown", "mail_not_set_up"];
  if (!reader.client_id) return ["unavailable", "mail_nobody"];
  return reader.last_start?.state === "refused" ? ["failed", "mail_refused"] : ["ok", "mail_set_up"];
}
const START: Record<NonNullable<MailReader["last_start"]>["state"], TextKey> = {
  ...{ sent: "mail_started", refused: "mail_refused", limited: "mail_limited" },
  ...{ unavailable: "mail_unavailable", unknown: "mail_s_uncertain" },
};

/** What was last read stays while the page asks again after a change, so that nothing typed is lost. */
function useKept<Value>({ value, failure }: { value?: Value | undefined; failure?: string | undefined }) {
  const [kept, keep] = useState(value);
  if (value !== undefined && value !== kept) keep(value);
  return value ?? (failure ? undefined : kept);
}

type Doing = "nothing" | "replace" | "client" | "remove";
export function MailSetup({ copy }: { copy: Copy }) {
  const { text, place } = useApp();
  const { t } = text;
  const sources = useAnswer<Sources>(SOURCES);
  const clients = useAnswer<Clients>(CLIENTS);
  const held = { sources: useKept(sources), clients: useKept(clients) };
  const [doing, setDoing] = useState<Doing>("nothing");
  const [told, setTold] = useState<Told>(null);
  const labels = useLabels(held.clients?.data.clients ?? []);
  const header = <SubHeader title={t("mail_setup_title")} sub={t("mail_setup_sub")} back="/sources" />;
  if (!held.sources || !held.clients)
    return (
      <Screen header={header}>
        <Waiting
          failure={sources.failure ?? clients.failure}
          retry={() => {
            sources.again();
            clients.again();
          }}
        />
      </Screen>
    );
  const reader = held.sources.data.mail_reader ?? null;
  const writer = held.clients.data.writers.find((one) => one.function === "mail_request");
  const form = {
    ...{ reader, labels, tell: setTold, close: () => setDoing("nothing") },
    ...{ choices: writer?.can_write ?? [], version: writer?.version ?? 0 },
  };
  const start = (next: Doing) => () => {
    setDoing(next);
    setTold(null);
  };
  const [tone, word] = standing(reader);
  const { last_start: last } = reader ?? {};
  return (
    <Screen header={header}>
      <OlderCopy failure={sources.failure ?? clients.failure} />
      {!copy.home.data.mail_buttons && <p className="line">{t("mail_no_account")}</p>}
      {reader && (
        <Panel
          title={t("mail_n_now")}
          aside={
            <Chip tone={tone} bare>
              {t(word)}
            </Chip>
          }
        >
          <dl className="pairs">
            <div>
              <dt>{t("mail_set_up")}</dt>
              <dd>{formatDay(reader.set_up_at, place)}</dd>
            </div>
            <div>
              <dt>{t("mail_n_as")}</dt>
              <dd>
                {reader.client_id ? (labels.get(reader.client_id) ?? "–") : t("nobody")}
                {!reader.client_id && <small>{t("mail_n_choose")}</small>}
              </dd>
            </div>
            <div>
              <dt>{t("mail_n_last")}</dt>
              <dd>
                {last ? `${t(START[last.state])}, ${formatDay(last.at, place)}` : t("mail_s_never")}
                {last?.state === "refused" && <small>{t("mail_n_renew")}</small>}
              </dd>
            </div>
            <div>
              <dt>{t("mail_token")}</dt>
              <dd>{t("mail_n_kept")}</dd>
            </div>
          </dl>
          {doing === "nothing" && (
            <div className="actions">
              <button type="button" className="button small" onClick={start("replace")}>
                {t("mail_replace")}
              </button>
              <button type="button" className="button small" onClick={start("client")}>
                {t("mail_other_client")}
              </button>
              <button type="button" className="button small" onClick={start("remove")}>
                {t("mail_remove")}
              </button>
            </div>
          )}
          {doing === "client" && <ChooseClient {...form} />}
          {doing === "remove" && <Remove {...form} />}
        </Panel>
      )}
      <Outcome told={told} />
      <div className="line tone-partial">
        <Icon name="partial" size={16} />
        <span>
          <b>{t("mail_more_than_read")}</b> {t("mail_more_than_read_why")}
        </span>
      </div>
      <Steps />
      {(!reader || doing === "replace") && <Enter {...form} />}
      <Panel title={t("mail_cost")}>
        <Table
          label={t("mail_cost")}
          columns={[
            { head: t("mail_item"), width: 46 },
            { head: t("mail_amount"), width: 54 },
          ]}
          rows={COST.map(([item, amount]) => ({ id: item, cells: [t(item), t(amount)] }))}
        />
        <p className="muted">{t("mail_cost_note")}</p>
      </Panel>
      <Panel title={t("mail_when_removed")}>
        <p>{t("mail_removing")}</p>
        <p>
          <b>{t("mail_token_ends")}</b>
        </p>
      </Panel>
    </Screen>
  );
}
const COST: [TextKey, TextKey][] = [
  ["mail_c_press", "mail_c_press_is"],
  ["mail_c_extra", "mail_c_extra_is"],
  ["mail_c_day", "mail_c_day_is"],
  ["mail_c_mails", "mail_c_mails_is"],
  ["mail_c_rights", "mail_d_none"],
];

const STEPS: [TextKey, TextKey][] = [
  ["mail_1", "mail_1_why"],
  ["mail_2", "mail_2_why"],
  ["mail_3", "mail_3_why"],
  ["mail_4", "mail_4_why"],
  ["mail_5", "mail_5_why"],
];
function Steps() {
  const { t } = useApp().text;
  const [told, setTold] = useState<TextKey | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(TASK_TEXT);
      setTold("mail_copied");
    } catch {
      setTold("mail_not_copied");
    }
  };
  return (
    <Panel title={t("mail_make")}>
      <Table
        label={t("mail_steps")}
        columns={[
          { head: t("step"), width: 44 },
          { head: t("mail_why"), width: 56 },
        ]}
        rows={STEPS.map(([step, why]) => ({ id: step, cells: [t(step), t(why)] }))}
      />
      <div className="actions">
        <button type="button" className="button small" onClick={copy}>
          {t("mail_copy")}
        </button>
        <Outside className="button small" href={CLAUDE_TASKS}>
          {t("mail_open_claude")}
          <span className="visually-hidden">, {t("opens_new")}</span>
          <Icon name="external" size={14} />
        </Outside>
      </div>
      <p role="status">{told && t(told)}</p>
      {told === "mail_not_copied" && (
        <textarea className="task-text" readOnly rows={8} aria-label={t("mail_task_text")} value={TASK_TEXT} />
      )}
    </Panel>
  );
}

type FormProps = {
  reader: MailReader | null;
  labels: Map<string, string>;
  choices: string[];
  version: number;
  tell: (told: Told) => void;
  close: () => void;
};
/** Sends one change of the setup. After a lost answer the setup itself says whether the change arrived. */
function useChange({ tell, close }: Pick<FormProps, "tell" | "close">) {
  const { store, state, text } = useApp();
  const { t } = text;
  const [sending, setSending] = useState(false);
  const change = async (
    request: { path: string; body?: object; method: "PUT" | "DELETE" },
    arrived: (reader: MailReader | null) => boolean,
    saved: TextKey,
    wrong: (refused: { issues: Issue[] }) => string | null = () => null,
  ) => {
    setSending(true);
    tell(null);
    const { path, body, method } = request;
    const sent = await store.send(path, body, SOURCES, method, true);
    setSending(false);
    if (!sent) return false;
    const slot = store.get().answers[keyOf(SOURCES)];
    const now = slot?.value && !slot.failure ? (slot.value as Sources).data.mail_reader : undefined;
    if ("value" in sent || (isUnsure(sent.failure) && now !== undefined && arrived(now))) {
      tell({ tone: "ok", words: t(saved) });
      close();
      return true;
    }
    tell({ tone: "failed", words: wrong(sent) ?? t(isUnsure(sent.failure) ? "outcome_unknown" : "not_saved") });
    return false;
  };
  return { change, idle: state.online && !sending, online: state.online };
}

const NoClient = () => <p className="muted">{useApp().text.t("mail_no_client")}</p>;
function useClient({ reader, choices }: Pick<FormProps, "reader" | "choices">) {
  const [chosen, choose] = useState("");
  const [only] = choices;
  const present = reader?.client_id ?? (choices.length === 1 ? only : "") ?? "";
  return { value: choices.includes(chosen) ? chosen : choices.includes(present) ? present : "", choose };
}

function Enter({ reader, labels, choices, tell, close }: FormProps) {
  const { t } = useApp().text;
  const [address, setAddress] = useState("");
  const [token, setToken] = useState("");
  useUnsent(Boolean(address || token));
  const client = useClient({ reader, choices });
  const { change, idle, online } = useChange({ tell, close });
  const [heading, addressId, tokenId] = [useId(), useId(), useId()];
  const body = { address: address.trim(), token: token.trim(), client: client.value };
  const ready = idle && Object.values(body).every(Boolean);
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!ready) return;
    const saved = await change(
      { path: READER, body, method: "PUT" },
      (now) => now !== null && now.set_up_at !== reader?.set_up_at,
      "mail_saved",
      ({ issues }) => {
        const [issue] = issues;
        const field = issue?.path[0];
        if (field === "address") return t("mail_bad_address");
        if (field === "token") return t("mail_bad_token");
        if (issue?.reason !== "issue.scope_missing") return null;
        return t("mail_may_not", { name: labels.get(client.value) ?? "–" });
      },
    );
    if (!saved) return;
    setAddress("");
    setToken("");
  };
  /** Neither field is a word of a language, and the token can start the task: it is never shown or kept. */
  const plain = { autoComplete: "off", autoCapitalize: "none", autoCorrect: "off", spellCheck: false } as const;
  return (
    <Panel title={<span id={heading}>{t("mail_enter")}</span>}>
      <form className="fields" aria-labelledby={heading} onSubmit={save}>
        <div className="field wide">
          <label htmlFor={addressId}>{t("mail_address")}</label>
          <input
            {...plain}
            id={addressId}
            inputMode="url"
            value={address}
            placeholder="https://api.anthropic.com/…/fire"
            onChange={({ target }) => setAddress(target.value)}
          />
        </div>
        <div className="field wide">
          <label htmlFor={tokenId}>{t("mail_token")}</label>
          <input
            {...plain}
            id={tokenId}
            type="password"
            value={token}
            onChange={({ target }) => setToken(target.value)}
          />
        </div>
        <p>{t("mail_client")}</p>
        {choices.length === 0 ? (
          <NoClient />
        ) : (
          <Choice
            label={t("mail_client")}
            options={choices.map((id) => ({ value: id, name: labels.get(id) ?? "–" }))}
            {...client}
          />
        )}
        <div className="actions">
          <button type="submit" className="button primary" aria-disabled={!ready || undefined}>
            {t("save")}
          </button>
          {reader && (
            <button type="button" className="button" onClick={close}>
              {t("cancel")}
            </button>
          )}
        </div>
        {!online && <Note icon="stale">{t("needs_connection")}</Note>}
        <p className="muted">{t("mail_saving")}</p>
      </form>
    </Panel>
  );
}

function ChooseClient({ reader, labels, choices, version, tell, close }: FormProps) {
  const { t } = useApp().text;
  const client = useClient({ reader, choices });
  const { change, idle, online } = useChange({ tell, close });
  const ready = idle && client.value !== "" && client.value !== reader?.client_id;
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!ready) return;
    const body = { client: client.value, expected_version: version };
    const path = `${CLIENTS.path}/writers/mail_request`;
    change({ path, body, method: "PUT" }, (now) => now?.client_id === client.value, "mail_client_saved");
  };
  return (
    <form className="fields" onSubmit={save}>
      {choices.length === 0 ? (
        <NoClient />
      ) : (
        <Choice
          label={t("mail_client")}
          options={choices.map((id) => ({ value: id, name: labels.get(id) ?? "–" }))}
          {...client}
        />
      )}
      <p className="muted">{t("mail_client_only")}</p>
      <div className="actions">
        <button type="submit" className="button small primary" aria-disabled={!ready || undefined}>
          {t("save")}
        </button>
        <button type="button" className="button small" onClick={close}>
          {t("cancel")}
        </button>
      </div>
      {!online && <Note icon="stale">{t("needs_connection")}</Note>}
    </form>
  );
}

function Remove({ tell, close }: FormProps) {
  const { t } = useApp().text;
  const { change, idle, online } = useChange({ tell, close });
  return (
    <div className="fields">
      <p>
        <b>{t("mail_remove_sure")}</b>
      </p>
      <p>{t("mail_removing")}</p>
      <div className="actions">
        <button
          type="button"
          className="button small"
          aria-disabled={!idle || undefined}
          onClick={() => idle && change({ path: READER, method: "DELETE" }, (now) => now === null, "mail_removed")}
        >
          {t("mail_remove_now")}
        </button>
        <button type="button" className="button small" onClick={close}>
          {t("cancel")}
        </button>
      </div>
      {!online && <Note icon="stale">{t("needs_connection")}</Note>}
    </div>
  );
}

/** The line in Sources that leads to the setup. */
type BlockProps = { buttons: MailButtons | undefined; reader: MailReader | null | undefined };
export const MailBlock = (props: BlockProps) => buttonsOf(props.buttons).length > 0 && <MailTable {...props} />;
function MailTable({ buttons, reader }: BlockProps) {
  const { t } = useApp().text;
  const { value } = useAnswer<Clients>(CLIENTS);
  const labels = useLabels(value?.data.clients ?? []);
  const [tone, word] = standing(reader);
  const name = reader?.client_id && labels.get(reader.client_id);
  return (
    <Panel title={t("mail_block")}>
      <Table
        label={t("mail_block")}
        columns={[
          { head: t("mail_button"), width: 28 },
          { head: t("mail_woken"), width: 40 },
          { head: t("state"), width: 32 },
        ]}
        rows={buttonsOf(buttons).map(({ provider }, at) => ({
          id: provider,
          cells: [
            MAIL_NAMES[provider],
            !reader ? (
              t("mail_nothing_yet")
            ) : at > 0 ? (
              t("mail_same_task")
            ) : (
              <>
                {t("mail_your_task")} {name && <small>{t("mail_reports_as", { name })}</small>}
              </>
            ),
            <Chip key="state" tone={tone} bare>
              {t(word)}
            </Chip>,
          ],
        }))}
      />
      <div className="actions">
        <Link className="button small" to={MAIL_SETUP}>
          {t("mail_setup")}
        </Link>
      </div>
      <p className="muted">{t("mail_no_right")}</p>
    </Panel>
  );
}
