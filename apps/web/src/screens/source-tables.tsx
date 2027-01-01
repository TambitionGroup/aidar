// What Aidar reads (UX 21.2): each source, each class of its folders, the chosen folders, and what is never read.
// "Verified" stands only where the service says until when. Everything else has a word of its own.
import { type ReactNode, useState } from "react";
import { formatDate, formatDay } from "../format.ts";
import { Chip, Panel, Table, type Tone, useAnswer, useApp, Waiting } from "../parts.tsx";
import { Refusal, Said } from "../sheet.tsx";
import { useStep } from "../step.ts";
import type { Copy } from "../store.ts";
import type { TextKey } from "../text.ts";
import type { Source, Sources, UnmuteReceipt } from "../types.ts";
import { OlderCopy } from "./answered.tsx";
import { MailBlock } from "./mail.tsx";

const QUESTION = { path: "/api/v1/sources" };
type FolderClass = Source["folder_classes"][number];
type Folder = Source["folders"][number];

const isRead = ({ mode }: FolderClass) => mode === "slot" || mode === "event";
const BROKEN: Record<string, [Tone, TextKey]> = {
  partial: ["partial", "src_partial"],
  held: ["partial", "src_held"],
  failed: ["failed", "src_failed"],
};
/** What the last reading of one class left open. Null when nothing is open. */
const troubleOf = ({ last_outcome }: FolderClass): [Tone, TextKey] | null =>
  last_outcome === null ? ["unknown", "src_never"] : (BROKEN[last_outcome] ?? null);

const Cell = ({ tone, word, children }: { tone: Tone; word: string; children?: ReactNode }) => (
  <>
    <Chip tone={tone} bare>
      {word}
    </Chip>
    {children && <small>{children}</small>}
  </>
);

/** A reading by notification is never called verified: a notification that did not arrive leaves no trace. */
type Reach = { tone: Tone; word: string; when: string };
const inWords = (until: Reach | null) => until && `${until.word} ${until.when}`;
/** How far the classes together are verified: as far as the one that is furthest behind. */
function useReach() {
  const { text, place } = useApp();
  const { t } = text;
  return (classes: FolderClass[]): Reach | null => {
    const slots = classes.filter(({ mode }) => mode === "slot").map((one) => one.verified_through);
    if (slots.length > 0) {
      const known = slots.filter((one) => one !== null);
      const [first] = known.sort((x, y) => Date.parse(x) - Date.parse(y));
      return first && known.length === slots.length
        ? { tone: "ok", word: t("src_verified"), when: formatDay(first, place) }
        : null;
    }
    const last = classes.find(({ mode }) => mode === "event")?.last_outcome_at;
    return last ? { tone: "plain", word: t("src_last_event"), when: formatDay(last, place) } : null;
  };
}

function Until({ until }: { until: Reach | null }) {
  const { t } = useApp().text;
  if (!until) return <Cell tone="unknown" word={t("src_never")} />;
  return (
    <Cell tone={until.tone} word={until.word}>
      {until.when}
    </Cell>
  );
}

/** One line for the state of a whole source. A source that is not connected is never verified. */
function SourceState({ source, late }: { source: Source; late: boolean }) {
  const { text, place } = useApp();
  const { t } = text;
  const reach = useReach();
  if (source.state !== "active")
    return (
      <Cell tone="unavailable" word={t(`src_state_${source.state}`)}>
        {t("since_day", { day: formatDay(source.state_since, place) })}
      </Cell>
    );
  const read = source.folder_classes.filter(isRead);
  if (read.length === 0) return <span className="muted">{t("src_no_count")}</span>;
  const until = reach(read);
  const open = late || read.some((one) => troubleOf(one) !== null || one.open_failures > 0);
  if (open)
    return (
      <Cell tone="partial" word={t("src_open")}>
        {inWords(until)}
      </Cell>
    );
  return <Until until={until} />;
}

function ClassState({ source, one }: { source: Source; one: FolderClass }) {
  const { t } = useApp().text;
  const reach = useReach();
  if (source.state !== "active") return <Cell tone="unavailable" word={t(`src_state_${source.state}`)} />;
  if (!isRead(one)) return <span className="muted">{t("src_no_count")}</span>;
  const until = reach([one]);
  const [tone, word] = troubleOf(one) ?? [];
  if (one.open_failures > 0) {
    const key = one.open_failures === 1 ? "src_failures_one" : "src_failures";
    return (
      <Cell tone="failed" word={t(key, { count: one.open_failures })}>
        {inWords(until)}
      </Cell>
    );
  }
  if (tone && word)
    return (
      <Cell tone={tone} word={t(word)}>
        {inWords(until)}
      </Cell>
    );
  return <Until until={until} />;
}

/** Which days of a calendar the last lists held. An entry after them is not known to be missing. */
function CalendarDays({ one: { near_until, full_until, full_verified_through } }: { one: FolderClass }) {
  const { text, place } = useApp();
  const { t } = text;
  const day = (value: string) => formatDate(value, place.zone, place.locale, false);
  return (
    <>
      {near_until && <small>{t("src_near_until", { day: day(near_until) })}</small>}{" "}
      {full_until && full_verified_through && (
        <small>{t("src_full_until", { day: day(full_until), when: formatDay(full_verified_through, place) })}</small>
      )}
    </>
  );
}

function FolderState({ source, folder }: { source: Source; folder: Folder }) {
  const { t } = useApp().text;
  if (source.state !== "active") return <Cell tone="unavailable" word={t(`src_state_${source.state}`)} />;
  if (folder.state !== "active")
    return (
      <Cell tone="partial" word={t(folder.stopped_by ? "src_stopped" : `src_state_${folder.state}`)}>
        {folder.stopped_by && t(`src_by_${folder.stopped_by}`)}
      </Cell>
    );
  const missing = folder.not_listed ?? 0;
  const read = BROKEN[folder.last_outcome ?? ""];
  if (missing > 0 || read)
    return (
      <Cell tone={read?.[0] ?? "partial"} word={t(read?.[1] ?? "src_partial")}>
        {missing > 0 && t(missing === 1 ? "src_not_listed_one" : "src_not_listed", { count: missing })}
      </Cell>
    );
  return <span className="muted">{t("src_read")}</span>;
}

/** How often a class is read. The times of the slots are the ones of the operators (Operator Contracts R1, R2). */
const often = (one: FolderClass, kind: Source["kind"]): TextKey => {
  if (one.mode === "event") return "src_each_mail";
  if (one.mode === "not_connected") return "src_not_now";
  if (one.mode === "on_request") return "src_on_request";
  if (one.folder_class === "drive_inbox") return "src_each_hour";
  if (one.folder_class === "drive_knowledge") return "src_each_day";
  return kind === "mail" ? "src_hourly" : "src_planned";
};

export function SourceTables({ copy: { home } }: { copy: Copy }) {
  const { t } = useApp().text;
  const { value, failure, again } = useAnswer<Sources>(QUESTION);
  if (!value) return <Waiting failure={failure} retry={again} />;
  const { sources, mail_reader: reader } = value.data;
  const mail = <MailBlock buttons={home.data.mail_buttons} reader={reader} />;
  if (sources.length === 0)
    return (
      <>
        <OlderCopy failure={failure} />
        {mail}
      </>
    );
  // A reading that is overdue is known to the coverage of Today only.
  const late = new Set(home.coverage.gaps.map(({ ref }) => ref));
  const classes = sources.flatMap((source) =>
    source.folder_classes
      // The folders of a source that lost its connection stay in the table, so that the gap is seen where it is.
      .filter(({ mode }) => mode !== "not_connected" || source.state !== "active")
      .map((one) => ({ source, one })),
  );
  const folders = sources.flatMap((source) => source.folders.map((folder) => ({ source, folder })));
  const never = sources.flatMap((source) => [
    ...(source.kind === "drive" && source.uses.length === 0
      ? [{ id: source.source_id, what: t("src_whole"), note: null, alias: source.alias }]
      : []),
    ...source.exclusions.map(({ exclusion_id, reason, note }) => ({
      id: exclusion_id ?? `${source.source_id} ${reason}`,
      ...{ what: t(`src_not_${reason}`), note, alias: source.alias },
    })),
  ]);
  const uses = ({ uses, kind }: Source) =>
    uses.length > 0
      ? uses.map((use) => t(`src_use_${use}`)).join(", ")
      : t(kind === "drive" ? "src_use_nothing" : `src_kind_${kind}`);
  return (
    <>
      <OlderCopy failure={failure} />
      <Panel title={t("src_title")}>
        <Table
          label={t("src_title")}
          columns={[
            { head: t("source"), width: 40 },
            { head: t("src_used"), width: 28 },
            { head: t("src_state"), width: 32 },
          ]}
          rows={sources.map((source) => ({
            id: source.source_id,
            cells: [
              <>
                {source.alias}{" "}
                <small>
                  {[t(`src_kind_${source.kind}`), source.write_target?.list_name].filter(Boolean).join(", ")}
                </small>
              </>,
              uses(source),
              <SourceState key="state" source={source} late={late.has(source.source_id)} />,
            ],
          }))}
        />
      </Panel>
      {classes.length > 0 && (
        <Panel title={t("src_classes")}>
          <Table
            label={t("src_classes")}
            columns={[
              { head: t("src_folder"), width: 36 },
              { head: t("src_often"), width: 30 },
              { head: t("src_state"), width: 34 },
            ]}
            rows={classes.map(({ source, one }) => ({
              id: `${source.source_id} ${one.folder_class}`,
              cells: [
                <>
                  {t(`src_class_${one.folder_class}`)} <small>{source.alias}</small>
                </>,
                t(often(one, source.kind)),
                <>
                  <ClassState {...{ source, one }} /> <CalendarDays one={one} />
                  {one.moved_mail_unknown && <small>{t("src_moved_mail")}</small>}
                </>,
              ],
            }))}
          />
          <p className="muted">{t("src_classes_note")}</p>
        </Panel>
      )}
      {folders.length > 0 && (
        <Panel title={t("src_folders")}>
          <Table
            label={t("src_folders")}
            columns={[
              { head: t("src_folder"), width: 38 },
              { head: t("src_used"), width: 28 },
              { head: t("src_state"), width: 34 },
            ]}
            rows={folders.map(({ source, folder }) => ({
              id: folder.folder_id,
              cells: [
                <>
                  {folder.label} <small>{source.alias}</small>
                </>,
                [folder.knowledge && t("src_use_knowledge"), folder.destination && t(`src_to_${folder.destination}`)]
                  .filter(Boolean)
                  .join(", ") || t("src_use_nothing"),
                <FolderState key="state" {...{ source, folder }} />,
              ],
            }))}
          />
        </Panel>
      )}
      {never.length > 0 && (
        <Panel title={t("src_never_read")}>
          <Table
            label={t("src_never_read")}
            columns={[
              { head: t("src_what"), width: 50 },
              { head: t("source"), width: 50 },
            ]}
            rows={never.map(({ id, what, note, alias }) => ({
              id,
              cells: [
                <>
                  {what} {note && <small>{note}</small>}
                </>,
                alias,
              ],
            }))}
          />
        </Panel>
      )}
      <MutedSenders sources={sources} />
      {mail}
    </>
  );
}

/** The senders whose urgent marks raise nothing, because the person said so when a line was closed (UX 03.7). */
function MutedSenders({ sources }: { sources: Source[] }) {
  const { text, place } = useApp();
  const { t } = text;
  const { off, refused, act } = useStep<UnmuteReceipt>(QUESTION);
  const [again, setAgain] = useState<string | null>(null);
  const senders = sources.flatMap(({ source_id, alias, muted_senders = [] }) =>
    muted_senders.map((sender) => ({ ...sender, source_id, alias })),
  );
  async function count(id: string, key: string, domain: string): Promise<void> {
    setAgain(null);
    const path = `/api/v1/sources/${encodeURIComponent(id)}/muted-senders/${encodeURIComponent(key)}`;
    if (await act(path, undefined, "DELETE")) setAgain(domain);
  }
  return (
    <>
      {again && <Said>{t("src_counts_again", { domain: again })}</Said>}
      {refused && <Refusal refused={refused} />}
      {senders.length > 0 && (
        <Panel title={t("src_muted")}>
          <Table
            label={t("src_muted")}
            columns={[
              { head: t("src_sender"), width: 40 },
              { head: t("since"), width: 24 },
              { head: t("act_step"), width: 36 },
            ]}
            rows={senders.map(({ source_id, alias, key, domain, since }) => ({
              id: `${source_id} ${key}`,
              cells: [
                <>
                  {domain} <small>{alias}</small>
                </>,
                formatDay(since, place),
                <button
                  key="again"
                  type="button"
                  className="more"
                  aria-disabled={off || undefined}
                  aria-label={`${t("src_count_again")}: ${domain}`}
                  onClick={() => !off && count(source_id, key, domain)}
                >
                  {t("src_count_again")}
                </button>,
              ],
            }))}
          />
          <p className="muted">{t("src_muted_note")}</p>
        </Panel>
      )}
    </>
  );
}
