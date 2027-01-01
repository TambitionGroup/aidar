// SCR-INBOX (UX 21.1): where a file goes, what came in this week, what waits and for whom. An original goes to the drive
// of the person and never into the store of Aidar (BOX-01 to BOX-05).
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { PartsBar } from "../changes.tsx";
import { formatDay } from "../format.ts";
import { Icon } from "../icons.tsx";
import { BeganAgain, MoreButton, useMore } from "../more.tsx";
import { Chip, Choice, Link, Note, Outside, Panel, Table, useAnswer, useApp } from "../parts.tsx";
import { filePath, INBOX_GROUPS, type InboxGroup, inboxPath } from "../route.ts";
import { navigate } from "../router.ts";
import { Refusal, Said } from "../sheet.tsx";
import { useStep } from "../step.ts";
import type { Question } from "../store.ts";
import type { Inbox, InboxCheck, InboxFolder, InboxItem } from "../types.ts";
import { AddRecord } from "./add-record.tsx";
import { Answered } from "./answered.tsx";
import { INBOX_STATES, INBOX_TONE, NextStep, reasonOf, useInboxWords } from "./inbox-words.tsx";
import { Sending } from "./upload.tsx";

const checkPath = ({ folder_binding_id }: InboxFolder) =>
  `/api/v1/inbox/${encodeURIComponent(folder_binding_id)}/check`;
/** The owner of the source sees its name. Nobody else can have its folder read or open it. */
const isOwn = ({ source_alias }: InboxFolder) => source_alias !== null;
const canCheck = (folder: InboxFolder) =>
  isOwn(folder) && folder.state === "active" && !["not_proven", "stopped", "no_health_right"].includes(folder.upload);

/** So long after the last look a folder is read again when the Inbox opens (JOB-06). */
const LOOK_AGAIN = 15 * 60_000;
/** Reads the own folders once when the page opens. The list is asked again only when that brought something. */
function useLookOnce({ value, loading }: { value?: Inbox | undefined; loading?: boolean }, question: Question) {
  const { store } = useApp();
  const [looking, setLooking] = useState(false);
  const done = useRef(false);
  useEffect(() => {
    if (done.current || loading || !value) return;
    done.current = true;
    const old = ({ last_check }: InboxFolder) =>
      !last_check || Date.parse(value.as_of) - Date.parse(last_check.at) >= LOOK_AGAIN;
    const due = value.data.bindings.filter((folder) => canCheck(folder) && old(folder));
    if (due.length === 0) return;
    setLooking(true);
    (async () => {
      for (const folder of due) await store.change(checkPath(folder), undefined, "POST", true);
      await store.open(question);
      setLooking(false);
    })();
  }, [store, value, loading, question]);
  return looking;
}

/** Asks the list again when an upload arrived while it was on the screen. */
function useArrivals(path: string) {
  const { store, uploads } = useApp();
  const receipt = useSyncExternalStore(uploads.subscribe, () => uploads.get()?.receipt ?? null);
  const known = useRef(receipt);
  useEffect(() => {
    if (receipt && receipt !== known.current) void store.open({ path });
    known.current = receipt;
  }, [store, receipt, path]);
}

export function InboxScreen({ group }: { group: InboxGroup }) {
  const { text, place } = useApp();
  const { t } = text;
  const path = `/api/v1/inbox?group=${group}`;
  const answer = useAnswer<Inbox>({ path });
  const more = useMore<Inbox>(path);
  const looking = useLookOnce(answer, { path });
  useArrivals(path);
  return (
    <Answered
      answer={answer}
      tab="/inbox"
      title={t("s_inbox")}
      back="/"
      head={({ as_of }) => ({ sub: t("task_as_of", { when: formatDay(as_of, place) }) })}
    >
      {(value) => {
        const { data } = value;
        const items = [...data.items, ...more.pages.flatMap((page) => page.data.items)];
        const next = (more.pages.at(-1) ?? value).next_cursor;
        return (
          <>
            <Unverified folders={data.bindings} />
            <WhereItGoes folders={data.bindings} shown={{ path }} />
            <Week counts={data.period_counts.counts} />
            <Panel title={t("box_files")} aside={looking && <span role="status">{t("box_looking")}</span>}>
              <Choice
                label={t("box_filter")}
                options={INBOX_GROUPS.map((one) => ({ value: one, name: t(`box_g_${one}`) }))}
                value={group}
                choose={(chosen) => navigate(inboxPath(chosen), { replace: true })}
              />
              <BeganAgain more={more} />
              <Files group={group} items={items} />
              <MoreButton more={more} next={next} />
            </Panel>
            <Panel title={t("box_states")}>
              <Table
                label={t("box_states")}
                columns={[
                  { head: t("box_state"), width: 38 },
                  { head: t("box_means"), width: 62 },
                ]}
                rows={INBOX_STATES.map((state) => ({
                  id: state,
                  cells: [
                    <Chip key={state} tone={INBOX_TONE[state]} bare>
                      {t(`box_${state}`)}
                    </Chip>,
                    t(`box_is_${state}`),
                  ],
                }))}
              />
            </Panel>
            <Panel title={t("add_title")}>
              <p>{t("add_about")}</p>
              <AddRecord shown={{ path }} />
            </Panel>
          </>
        );
      }}
    </Answered>
  );
}

/** A drive that was not read as planned, and since when. Uploads from here still work where the folder takes them. */
function Unverified({ folders }: { folders: InboxFolder[] }) {
  const { text, place } = useApp();
  const { t } = text;
  const words = useInboxWords();
  return folders.map((folder) => {
    const { folder_binding_id, source_alias, unverified_since, state, upload } = folder;
    if (!unverified_since) return null;
    const drive = source_alias ?? words.place(folder);
    return (
      <p key={folder_binding_id} className="line tone-stale">
        <Icon name="stale" size={16} />
        <span>
          {t("box_unverified", { drive, when: formatDay(unverified_since, place) })}{" "}
          {t(state === "active" ? "box_may_miss" : "box_unseen")} {upload === "available" && t("box_still_arrives")}
        </span>
      </p>
    );
  });
}

/** The name of a folder on its button. Two for the same records add their drive, or the folder within one drive. */
function useFolderNames(folders: InboxFolder[]) {
  const words = useInboxWords();
  const plain = folders.map(words.place);
  return folders.map((folder, at) => {
    const name = plain[at] ?? "";
    const alike = folders.filter((_, other) => plain[other] === name);
    if (alike.length < 2) return name;
    const sameDrive = alike.filter(({ source_alias }) => source_alias === folder.source_alias).length > 1;
    return `${name}, ${(sameDrive ? folder.label : folder.source_alias) ?? at + 1}`;
  });
}

function WhereItGoes({ folders, shown }: { folders: InboxFolder[]; shown: Question }) {
  const { state, text, place } = useApp();
  const { t } = text;
  const words = useInboxWords();
  const names = useFolderNames(folders);
  const [chosen, choose] = useState("");
  const { off, receipt, refused, clear, act } = useStep<InboxCheck>(shown);
  const folder = folders.find((one) => one.folder_binding_id === chosen) ?? folders[0];
  if (!folder)
    return (
      <Panel title={t("box_where")}>
        <p>{t("box_no_folder")}</p>
        <div className="actions">
          <Link className="button" to="/sources">
            {t("box_to_sources")}
          </Link>
        </div>
      </Panel>
    );
  const { folder_binding_id: id, source_alias, label, person, last_check, open_uploads } = folder;
  const row = (key: "box_account" | "box_folder" | "box_about" | "box_last", value: string) => ({
    ...{ id: key, cells: [t(key), value] },
  });
  return (
    <Panel title={t("box_where")}>
      <Choice
        label={t("box_where")}
        options={folders.map(({ folder_binding_id: value }, at) => ({ value, name: names[at] ?? "" }))}
        value={id}
        choose={(next) => {
          clear();
          choose(next);
        }}
      />
      <Table
        label={t("box_where")}
        columns={[
          { head: t("urg_fact"), width: 38 },
          { head: t("urg_recorded_as"), width: 62 },
        ]}
        rows={[
          row("box_account", source_alias ?? t("box_other_account")),
          row("box_folder", label ?? t("box_other_folder")),
          row("box_about", person ? t("box_health_of", { name: words.nameOf(person) }) : t("box_no_health")),
          row("box_last", last_check ? formatDay(last_check.at, place) : t("box_never")),
        ]}
      />
      {open_uploads > 0 && <Note>{t(open_uploads === 1 ? "box_open_one" : "box_open", { count: open_uploads })}</Note>}
      <Sending folder={folder} name={names[folders.indexOf(folder)] ?? ""} />
      {isOwn(folder) && (
        <div className="actions">
          <Outside className="button" href={`/api/v1/inbox/${encodeURIComponent(id)}/open`}>
            {t("box_open_drive")} <Icon name="external" size={14} />
          </Outside>
          {canCheck(folder) && (
            <button
              type="button"
              className="button"
              aria-disabled={off || undefined}
              onClick={() => act(checkPath(folder), undefined, "POST")}
            >
              {t(off && state.online ? "box_looking" : "box_check")}
            </button>
          )}
        </div>
      )}
      {receipt && <CheckDone receipt={receipt} />}
      {refused && <Refusal refused={refused} />}
    </Panel>
  );
}
function CheckDone({ receipt: { outcome, new_files } }: { receipt: InboxCheck }) {
  const { t } = useApp().text;
  const found =
    new_files === 0 ? t("box_none_new") : t(new_files === 1 ? "box_one_new" : "box_new", { count: new_files });
  if (outcome === "completed") return <Said>{found}</Said>;
  return (
    <p className="line tone-partial" role="status">
      <Icon name="partial" size={16} />
      <span>
        {t(`box_check_${outcome}`)} {new_files > 0 && found}
      </span>
    </p>
  );
}

function Week({ counts }: { counts: Inbox["data"]["period_counts"]["counts"] }) {
  const { t } = useApp().text;
  const parts = INBOX_STATES.map((id) => ({ id, name: t(`box_${id}`), tone: INBOX_TONE[id], total: counts[id] }));
  return (
    <Panel title={t("box_week")}>
      {parts.every(({ total }) => total === 0) ? (
        <p className="muted">{t("box_week_none")}</p>
      ) : (
        <PartsBar parts={parts} label={(said) => t("box_bar", { said })} />
      )}
    </Panel>
  );
}

function Files({ group, items }: { group: InboxGroup; items: InboxItem[] }) {
  const { t } = useApp().text;
  const words = useInboxWords();
  if (items.length === 0) return <p>{t(group === "open" ? "box_none_open" : "box_none_recent")}</p>;
  return (
    <Table
      label={t(group === "open" ? "box_waiting" : "box_g_recent")}
      columns={[
        { head: t("box_file"), width: 48 },
        { head: t("box_state"), width: 52 },
      ]}
      rows={items.map((item) => {
        const why = reasonOf(item);
        return {
          id: item.intake_id,
          cells: [
            <>
              <Link className="cell-link" to={filePath(item.intake_id)}>
                {item.name}
              </Link>{" "}
              <small>{words.place(item)}</small> {item.private && <small>{t("box_private")}</small>}
            </>,
            <>
              <Chip tone={INBOX_TONE[item.state]} bare>
                {t(`box_${item.state}`)}
              </Chip>
              {why && <small>{t(why)}</small>}{" "}
              <small>
                <NextStep item={item} />
              </small>
            </>,
          ],
        };
      })}
    />
  );
}
