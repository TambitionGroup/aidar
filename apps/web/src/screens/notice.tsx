// SCR-DETAIL/urgent: an urgent notice on its record. First what to do, then the words of the source. Only a person closes
// it, with a reason that stays in the history (UX 03.7; MED-07, DOM-09, DETAIL-02).
import { type ReactNode, useState } from "react";
import { formatDate, formatDay } from "../format.ts";
import { Icon } from "../icons.tsx";
import { Choice, Link, Note, Outside, Panel, Table, useApp } from "../parts.tsx";
import { originalAddress } from "../route.ts";
import { Button, Field, Problem, Refusal, type Refused, Said, Sheet } from "../sheet.tsx";
import { useStep } from "../step.ts";
import type { Question } from "../store.ts";
import type { TextKey } from "../text.ts";
import type { CloseNoticeInput, Notice, NoticeReceipt } from "../types.ts";
import { type Counts, SenderQuestion, senderTrouble } from "./sender.tsx";
import { useTaskWords } from "./tasks.tsx";

const SHEETS = ["contact_recorded", "confirmed", "wrong"] as const;
type Way = (typeof SHEETS)[number];
const WAYS = { contact_recorded: "urg_contacted", confirmed: "urg_confirm", wrong: "urg_wrong" } as const;
const ways = ({ closes_with }: Notice): Way[] =>
  SHEETS.filter((way) =>
    way === "wrong"
      ? closes_with.some((state) => state === "corrected" || state === "withdrawn")
      : closes_with.includes(way),
  );
const isOpen = ({ state }: Notice) => state === "open";

type Props = { notice: Notice; title: string; shown: Question };
export function UrgentNotice({ notice, title, shown }: Props) {
  const { text, state } = useApp();
  const { t } = text;
  const { off, receipt, refused, clear, act } = useStep<NoticeReceipt>(shown);
  // The sheet answers the notice that the person read, never one that took its place in the meantime.
  const [open, setOpen] = useState<{ way: Way; read: Notice } | null>(null);
  const offered = isOpen(notice) ? ways(notice) : [];
  const close = () => setOpen(null);
  async function send(input: CloseNoticeInput): Promise<void> {
    if (!open) return;
    const sent = await act(`/api/v1/urgent-notices/${encodeURIComponent(open.read.id)}/resolution`, input);
    if (sent) setOpen((now) => (now === open ? null : now));
  }
  const moved = open !== null && (open.read.id !== notice.id || open.read.row_version !== notice.row_version);
  const sheet = open && { read: open.read, off: off || moved, send, close, refused, moved };
  return (
    <>
      {receipt && <Said>{t(receipt.state === "open" ? "urg_done_open" : "urg_done")}</Said>}
      {isOpen(notice) && <Guidance notice={notice} />}
      <Words notice={notice} title={title} />
      {(notice.evidence || offered.length > 0) && (
        <div className="actions stacked">
          {notice.evidence && (
            <Outside className="button primary" href={originalAddress(notice.evidence)}>
              {t("urg_original")} <Icon name="external" size={14} />
            </Outside>
          )}
          {offered.map((way) => (
            <span key={way} data-step={way}>
              <Button
                words={t(WAYS[way])}
                off={!state.online}
                press={() => {
                  clear();
                  setOpen({ way, read: notice });
                }}
              />
            </span>
          ))}
        </div>
      )}
      {isOpen(notice) && offered.length === 0 && (
        <Note>
          {notice.can_close.length > 0
            ? t("urg_can_close", { names: notice.can_close.join(", ") })
            : t("urg_read_only")}
        </Note>
      )}
      {notice.history.length > 0 && <Done notice={notice} />}
      {offered.length > 0 && <Leaves offered={offered} />}
      {sheet && open?.way === "contact_recorded" && <ContactSheet {...sheet} />}
      {sheet && open?.way === "confirmed" && <ConfirmSheet {...sheet} />}
      {sheet && open?.way === "wrong" && <WrongSheet {...sheet} />}
    </>
  );
}

/** What to do now. It is no diagnosis, and it waits for no model. */
function Guidance({ notice: { kind, region, repair_missing } }: { notice: Notice }) {
  const { t } = useApp().text;
  // The number holds only where the service says so. Everywhere else the person is sent to the number of the place.
  const canada = /^(canada|ca)\b/i.test(region ?? "");
  return (
    <div className="line tone-overdue" data-guidance>
      <Icon name="overdue" size={16} />
      <span>
        {kind === "vehicle_safety" ? (
          <b>{t("urg_stop")}</b>
        ) : (
          <>
            <b>{t("urg_contact")}</b> {t(canada ? "urg_911" : "urg_emergency")}
          </>
        )}
        {repair_missing && <span className="block">{t("urg_repair_missing")}</span>}
      </span>
    </div>
  );
}

function Words({ notice, title }: { notice: Notice; title: string }) {
  const { text, place } = useApp();
  const { t } = text;
  const { words, marked_by, issued_at, recorded_at, state, source_missing, mark_absent } = notice;
  const name = t(notice.kind === "reported_symptom" ? "urg_was_reported" : "urg_source_says");
  const row = (key: TextKey, value: ReactNode) => ({ id: key, cells: [t(key), value] });
  return (
    <Panel title={name} aside={!isOpen(notice) && t(`urg_st_${state}`)}>
      {words ? (
        <p>
          <b>{t("quoted", { words })}</b>
        </p>
      ) : source_missing ? (
        <p>
          {source_missing.since
            ? t("urg_missing_since", { when: formatDay(source_missing.since, place) })
            : t("urg_withheld")}{" "}
          {t("urg_missing_do")}{" "}
          <Link className="more" to="/sources">
            {t("pro_open_sources")}
          </Link>
        </p>
      ) : (
        <p>{t("urg_withheld")}</p>
      )}
      {mark_absent && isOpen(notice) && (
        <p>
          <b>{t("urg_mark_absent", { when: formatDay(mark_absent.at, place) })}</b>{" "}
          {mark_absent.evidence && (
            <Outside className="more block" href={originalAddress(mark_absent.evidence)}>
              {t("urg_newer_report")} <Icon name="external" size={14} />
            </Outside>
          )}
        </p>
      )}
      <Table
        label={name}
        columns={[
          { head: t("urg_fact"), width: 38 },
          { head: t("urg_recorded_as"), width: 62 },
        ]}
        rows={[
          row("urg_marked_by", marked_by ?? t("not_recorded")),
          row("urg_on", title),
          row("urg_issued", issued_at ? formatDay(issued_at, place) : t("not_recorded")),
          row("urg_recorded", formatDay(recorded_at, place)),
          row("urg_assessment", t("urg_none")),
        ]}
      />
    </Panel>
  );
}

function Done({ notice: { history } }: { notice: Notice }) {
  const { text, place } = useApp();
  const { t } = text;
  const { who } = useTaskWords();
  const day = (on: string) => formatDate(on, place.zone, place.locale, on.slice(0, 4) !== place.today.slice(0, 4));
  const what = ({ kind, vehicle }: Notice["history"][number]): string => {
    if (!vehicle) {
      const known = (["contact_recorded", "corrected", "withdrawn", "replaced"] as const).find((one) => one === kind);
      return known ? t(`urg_st_${known}`) : text.word(kind);
    }
    const said = { by: t(`urg_${vehicle.confirmed_by}`), day: day(vehicle.confirmed_on) };
    if (!vehicle.affected) return t("urg_not_affected", said);
    return vehicle.repaired && vehicle.repaired_on
      ? t("urg_is_repaired", { ...said, on: day(vehicle.repaired_on) })
      : t("urg_not_repaired", said);
  };
  return (
    <Panel title={t("urg_history")}>
      <Table
        label={t("urg_history")}
        columns={[
          { head: t("urg_when"), width: 36 },
          { head: t("urg_what"), width: 64 },
        ]}
        rows={history.map((one) => ({
          id: `${one.at} ${one.kind}`,
          cells: [
            <>
              {formatDay(one.at, place)} <small>{who({ by: one.actor, self: one.self })}</small>
            </>,
            <>
              {what(one)} {one.note && <small className="block">{one.note}</small>}
            </>,
          ],
        }))}
      />
    </Panel>
  );
}

function Leaves({ offered }: { offered: Way[] }) {
  const { t } = useApp().text;
  const lines: [TextKey, TextKey][] = [
    ...(offered.includes("contact_recorded") ? [["urg_l_contact", "urg_l_contact_e"] as [TextKey, TextKey]] : []),
    ...(offered.includes("confirmed") ? [["urg_l_confirm", "urg_l_confirm_e"] as [TextKey, TextKey]] : []),
    ["urg_l_wrong", "urg_l_wrong_e"],
    ["urg_l_newer", "urg_l_newer_e"],
    ["urg_l_open", "urg_l_open_e"],
  ];
  return (
    <>
      <Panel title={t("urg_leaves")}>
        <Table
          label={t("urg_leaves")}
          columns={[
            { head: t("urg_event"), width: 50 },
            { head: t("urg_effect"), width: 50 },
          ]}
          rows={lines.map(([event, effect]) => ({ id: event, cells: [t(event), t(effect)] }))}
        />
      </Panel>
      <Note>{t("urg_no_hide")}</Note>
    </>
  );
}

type SheetProps = {
  read: Notice;
  off: boolean;
  moved: boolean;
  refused: Refused | null;
  send: (input: CloseNoticeInput) => Promise<void>;
  close: () => void;
};
/** The end of each sheet: what is missing or was refused, and Save. */
function End({ off, moved, refused, problem }: Pick<SheetProps, "off" | "moved" | "refused"> & { problem?: string }) {
  const { t } = useApp().text;
  return (
    <>
      {moved ? (
        <Problem>{t("urg_replaced")}</Problem>
      ) : problem ? (
        <Problem>{problem}</Problem>
      ) : (
        refused && <Refusal refused={refused} />
      )}
      <div className="actions">
        <button type="submit" className="button primary" aria-disabled={off || undefined}>
          {t("save")}
        </button>
      </div>
    </>
  );
}

function ContactSheet({ read, send, close, ...rest }: SheetProps) {
  const { t } = useApp().text;
  const [note, setNote] = useState("");
  const save = () => {
    if (rest.off) return;
    const said = note.trim();
    void send({ state: "contact_recorded", expected_version: read.row_version, ...(said && { note: said }) });
  };
  return (
    <Sheet title={t("urg_contacted")} onSubmit={save} onClose={close}>
      <p>{t("urg_contacted_mean")}</p>
      <Field long label={t("urg_note")} value={note} onChange={setNote} />
      <End {...rest} />
    </Sheet>
  );
}

function WrongSheet({ read, send, close, ...rest }: SheetProps) {
  const { t } = useApp().text;
  const [which, setWhich] = useState<"corrected" | "withdrawn" | "">("");
  const [note, setNote] = useState("");
  const [counts, setCounts] = useState<Counts>("yes");
  const [problem, setProblem] = useState<string>();
  const asks = which === "corrected" && read.sender !== null;
  const stopped = asks && counts === "no";
  const sender = stopped && rest.refused ? senderTrouble(rest.refused.issues) : null;
  const trouble = problem ?? (sender ? `${t(sender)} ${t("urg_sender_without")}` : undefined);
  const options = (["corrected", "withdrawn"] as const).filter((state) => read.closes_with.includes(state));
  const save = () => {
    if (rest.off) return;
    const said = note.trim();
    if (!which) return setProblem(t("urg_need_which"));
    if (!said) return setProblem(t("urg_need_reason"));
    setProblem(undefined);
    const input = { expected_version: read.row_version, note: said };
    void send(
      which === "corrected"
        ? { state: which, ...input, ...(stopped && { sender_counts: false }) }
        : { state: which, ...input },
    );
  };
  return (
    <Sheet title={t("urg_wrong")} onSubmit={save} onClose={close}>
      <p>{t("urg_wrong_mean")}</p>
      <Asked
        label={t("urg_which")}
        options={options.map((value) => ({ value, name: t(`urg_was_${value}`) }))}
        value={which}
        choose={setWhich}
      />
      {asks && (
        <>
          <p>{t("urg_sender_of", { sender: read.sender ?? "" })}</p>
          <SenderQuestion value={counts} choose={setCounts} />
        </>
      )}
      <Field long label={t("urg_reason")} value={note} onChange={setNote} />
      <End {...rest} {...(trouble && { problem: trouble })} />
    </Sheet>
  );
}

type AskedProps<Value extends string> = {
  label: string;
  options: { value: Value; name: string }[];
  value: Value | "";
  choose: (value: Value) => void;
};
/** A question with its answers as buttons. None is chosen at the start. */
function Asked<Value extends string>({ label, options, value, choose }: AskedProps<Value>) {
  return (
    <div className="field wide">
      <span aria-hidden="true">{label}</span>
      <Choice label={label} options={options} value={value as Value} choose={choose} />
    </div>
  );
}

type By = "retailer" | "manufacturer";
function ConfirmSheet({ read, send, close, ...rest }: SheetProps) {
  const { text, place } = useApp();
  const { t } = text;
  const [affected, setAffected] = useState<"yes" | "no" | "">("");
  const [repaired, setRepaired] = useState<"yes" | "no" | "">("");
  const [repaired_on, setRepairedOn] = useState("");
  const [confirmed_on, setConfirmedOn] = useState("");
  const [by, setBy] = useState<By | "">("");
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string>();
  const yesNo = (["yes", "no"] as const).map((value) => ({ value, name: t(value === "yes" ? "yes" : "urg_no") }));
  const wasRepaired = affected === "yes" && repaired === "yes";
  const save = () => {
    if (rest.off) return;
    const days = [...(wasRepaired ? [repaired_on] : []), confirmed_on];
    const missing = (): string | undefined => {
      if (!affected) return t("urg_need_affected");
      if (affected === "yes" && !repaired) return t("urg_need_repaired");
      if (days.some((day) => !day)) return t("urg_need_day");
      if (days.some((day) => day > place.today)) return t("urg_future");
      if (wasRepaired && repaired_on > confirmed_on) return t("urg_order");
      return by ? undefined : t("urg_need_by");
    };
    const found = missing();
    setProblem(found);
    if (found || !by) return;
    const said = note.trim();
    void send({
      ...{ state: "confirmed", expected_version: read.row_version, affected: affected === "yes" },
      ...(affected === "yes" && { repaired: wasRepaired }),
      ...(wasRepaired && { repaired_on }),
      ...{ confirmed_on, confirmed_by: by },
      ...(said && { note: said }),
    });
  };
  return (
    <Sheet title={t("urg_confirm")} onSubmit={save} onClose={close}>
      <p>{t("urg_confirm_mean")}</p>
      <Asked label={t("urg_affected")} options={yesNo} value={affected} choose={setAffected} />
      {affected === "yes" && <Asked label={t("urg_repaired")} options={yesNo} value={repaired} choose={setRepaired} />}
      {wasRepaired && (
        <Field
          label={t("urg_repaired_on")}
          type="date"
          value={repaired_on}
          max={place.today}
          onChange={setRepairedOn}
        />
      )}
      <Field
        label={t("urg_confirmed_on")}
        type="date"
        value={confirmed_on}
        max={place.today}
        onChange={setConfirmedOn}
      />
      <Asked
        label={t("urg_confirmed_by")}
        options={(["retailer", "manufacturer"] as const).map((value) => ({ value, name: t(`urg_${value}`) }))}
        value={by}
        choose={setBy}
      />
      <Field long label={t("urg_note")} value={note} onChange={setNote} />
      <End {...rest} {...(problem && { problem })} />
    </Sheet>
  );
}
