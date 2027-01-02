// The tables of one proposal (UX 16.2, 16.4, 16.5): what it says beside what stands now, and what became of it.
import type { ReactNode } from "react";
import { formatNear, formatShort } from "../format.ts";
import { Chip, Link, Note, Panel, Table, type Tone, useApp } from "../parts.tsx";
import { useProposalWords } from "../proposal-words.ts";
import { itemPath } from "../route.ts";
import type { Proposal, ProposedChange, ProposedField, Times } from "../types.ts";
import { useValues } from "../values.ts";

type Data = Proposal["data"];
type Line = { id: string; cells: ReactNode[] };
const THREE = [26, 32, 42] as const;

const Needed = () => {
  const { t } = useApp().text;
  return (
    <Chip tone="approval" bare>
      {t("needed")}
    </Chip>
  );
};

/** The values of an entry or a rule. What Aidar holds already stands beside them. */
export function Fields({ data }: { data: Data }) {
  const { t } = useApp().text;
  const words = useProposalWords();
  const { value } = useValues();
  const { fields, row, approved } = data;
  const source = t(row.said ? "pro_you_said" : "pro_found");
  const say = ({ field, value: given }: ProposedField): ReactNode => {
    if (given === null) return row.missing.includes(field) ? <Needed key="needed" /> : t("not_recorded");
    const bare = "amount" in given && given.currency === null;
    return bare ? (
      <>
        {value(field, given)}{" "}
        <Chip tone="approval" bare>
          {t("pro_needs", { fields: t("f_currency") })}
        </Chip>
      </>
    ) : (
      value(field, given)
    );
  };
  const held = (field: string, given: ProposedField["now"]) => (given ? value(field, given) : t("not_recorded"));
  const beside = (one: ProposedField, before: string): ReactNode => {
    const after = say(one);
    return after === before ? <span className="muted">{t("no_change")}</span> : <b>{after}</b>;
  };
  if (approved) {
    const before = new Map(approved.fields.map((one) => [one.field, one.value]));
    return (
      <Panel title={t("pro_approved_corrected")}>
        <Table
          label={t("pro_approved_corrected")}
          columns={heads(THREE, [t("pro_field"), t("pro_approved"), t("pro_corrected")])}
          rows={fields.map((one) => {
            const was = held(one.field, before.get(one.field));
            return { id: one.field, cells: [words.label(one.field), was, beside(one, was)] };
          })}
        />
      </Panel>
    );
  }
  const moved = fields.some(({ when_said }) => when_said !== undefined);
  if (moved)
    return (
      <Panel title={t("pro_changed_since")}>
        <Table
          label={t("pro_changed_since")}
          columns={heads([22, 26, 26, 26], [t("pro_field"), t("pro_when_said"), t("pro_now"), source])}
          rows={fields.map((one) => ({
            id: one.field,
            cells: [
              words.label(one.field),
              held(one.field, one.when_said === undefined ? one.now : one.when_said),
              held(one.field, one.now),
              <b key="said">{say(one)}</b>,
            ],
          }))}
        />
        <Note>{t("pro_changed_note")}</Note>
      </Panel>
    );
  if (fields.some(({ now }) => now !== undefined))
    return (
      <Panel title={t("pro_now_said")}>
        <Table
          label={t("pro_now_said")}
          columns={heads(THREE, [t("pro_field"), t("pro_in_aidar"), source])}
          rows={fields.map((one) => {
            const now = held(one.field, one.now);
            return { id: one.field, cells: [words.label(one.field), now, beside(one, now)] };
          })}
        />
      </Panel>
    );
  const title = t(row.said ? "pro_said_what" : "pro_was_found");
  return (
    <Panel title={title}>
      <Table
        label={title}
        columns={heads([36, 64], [t("pro_field"), source])}
        rows={fields.map((one) => ({ id: one.field, cells: [words.label(one.field), say(one)] }))}
      />
    </Panel>
  );
}
const heads = (widths: readonly number[], names: string[]) =>
  names.map((head, at) => ({ head, width: widths[at] ?? 20 }));

/** A change of a calendar or a task list, or a new appointment. */
export function Change({ data, change }: { data: Data; change: ProposedChange }) {
  const { text } = useApp();
  const { t } = text;
  const words = useProposalWords();
  const { value, dayOfTimes, timeOfTimes, zone, zoneOf } = useValues();
  const { row, approved, fields } = data;
  const { action, scope, target, notice_to_others, after, event, occurrence } = change;
  const before = approved ? approved.times : change.before;
  const needed = (field: string) => row.missing.includes(field);

  const at = target && [target.alias, target.list].filter(Boolean).join(", ");
  const place = at || (needed("target") || action !== "create" ? <Needed key="target" /> : t("pro_stays_here"));
  const proposed = (say: (times: Times) => string): ReactNode => {
    if (!after) return action === "cancel" ? null : <Needed key="times" />;
    const said = say(after);
    if (!before) return said;
    return say(before) === said ? <span className="muted">{t("no_change")}</span> : <b>{said}</b>;
  };
  const shared: [string, ReactNode][] = [
    [
      t("pro_applies"),
      action !== "create" || scope === "series"
        ? scope === null
          ? row.kind === "calendar_change" && <Needed key="scope" />
          : t(scope === "one" ? "pro_only_one" : "pro_series")
        : null,
    ],
    [t("pro_written_to"), place],
    [
      t("pro_notice"),
      notice_to_others === null
        ? target && row.kind !== "task_change" && t("pro_notice_unsaid")
        : t(notice_to_others ? "pro_notice_sent" : "pro_notice_none"),
    ],
  ];
  const held = shared.filter(([, cell]) => cell);
  const rest: Line[] = fields.map(({ field, value: given }) => ({
    id: field,
    cells: [words.label(field), given ? value(field, given) : t("not_recorded")],
  }));
  const assumed = after?.zone_assumed && t("pro_zone_assumed", { zone: zone(zoneOf(after)) });
  const belongs = event && (
    <p>
      {t("pro_belongs")}{" "}
      <Link className="more" to={itemPath(event.id)}>
        {text.title(event.title)}
      </Link>
    </p>
  );

  if (action === "complete") {
    const rows: [string, ReactNode][] = [
      [
        t("pro_occurrence"),
        occurrence ? (
          t("pro_the_one_of", { day: dayAndTime(occurrence, dayOfTimes) })
        ) : needed("occurrence") ? (
          <Needed key="on" />
        ) : (
          t("task_no_date")
        ),
      ],
      [t("pro_repeats"), occurrence && t(occurrence.repeats ? "pro_next_stays" : "pro_no_repeat")],
      [t("pro_task_list"), place],
      [
        t("pro_item_here"),
        occurrence &&
          (occurrence.closes ? (
            <>
              {text.title(occurrence.closes.title)} <small className="block">{t("pro_becomes_done")}</small>
            </>
          ) : (
            t("pro_no_item_here")
          )),
      ],
    ];
    return (
      <Panel title={t("pro_will_be_done")}>
        {belongs}
        <Table
          label={t("pro_will_be_done")}
          columns={heads([40, 60], [t("pro_field"), t("pro_proposed")])}
          rows={rows.flatMap(([name, cell]) => (cell ? [{ id: name, cells: [name, cell] }] : []))}
        />
      </Panel>
    );
  }
  const two = approved || action !== "create";
  const title = approved
    ? t("pro_approved_corrected")
    : two
      ? t("pro_now_proposed")
      : t(row.said ? "pro_said_what" : row.kind === "appointment" ? "pro_was_found" : "pro_is_proposed");
  const names = approved
    ? [t("pro_field"), t("pro_approved"), t("pro_corrected")]
    : two
      ? [t("pro_field"), t("pro_now"), t("pro_proposed")]
      : [t("pro_field"), title];
  const times: [string, string | null, ReactNode][] = [
    [
      t("pro_day"),
      before && dayOfTimes(before),
      action === "cancel" ? <b key="cancelled">{t("pro_is_cancelled")}</b> : proposed(dayOfTimes),
    ],
    [t("pro_time"), before && timeOfTimes(before), proposed((given) => timeOfTimes(given))],
  ];
  return (
    <Panel title={title}>
      {belongs}
      <Table
        label={title}
        columns={heads(two ? THREE : [36, 64], names)}
        rows={[
          ...times.map(([name, was, next]) => ({
            id: name,
            cells: two ? [name, was ?? "–", next ?? "–"] : [name, next],
          })),
          ...held.map(([name, cell]) => ({ id: name, cells: two ? [name, "–", cell] : [name, cell] })),
          ...rest.map(({ id, cells }) => ({ id, cells: two ? [cells[0], "–", cells[1]] : cells })),
        ]}
      />
      {assumed && <p>{assumed}</p>}
    </Panel>
  );
}
type Occurrence = NonNullable<ProposedChange["occurrence"]>;
const dayAndTime = ({ on, time }: Occurrence, day: (times: Times) => string): string => {
  const said = day({ start: on, end: null, zone: null, zone_assumed: false });
  return time ? `${said}, ${time}` : said;
};

/** Exactly what the provider would get, and what else stands at that time. */
export function Sends({ change: { sends, private_text, same_time } }: { change: ProposedChange }) {
  const { text } = useApp();
  const { t } = text;
  const { times } = useValues();
  return (
    <>
      {sends && (
        <Panel title={t("pro_sends")}>
          <Table
            label={t("pro_sends")}
            columns={heads([30, 70], [t("pro_field"), t("pro_sends")])}
            rows={[
              { id: "text", cells: [t("pro_text"), t("quoted", { words: sends.text })] },
              ...(sends.times.start ? [{ id: "times", cells: [t("pro_time"), times(sends.times, true)] }] : []),
            ]}
          />
          {private_text && <p>{t("pro_neutral")}</p>}
        </Panel>
      )}
      {same_time.length > 0 && (
        <Panel title={t("pro_same_time")}>
          <Table
            label={t("pro_same_time")}
            columns={heads([55, 45], [t("pro_what"), t("pro_when")])}
            rows={same_time.map((one) => ({ id: one.id, cells: [<Near key="what" near={one} />, times(one.times)] }))}
          />
        </Panel>
      )}
    </>
  );
}
export type NearRow = ProposedChange["same_time"][number];
export function Near({ near: { kind, title } }: { near: NearRow }) {
  const { text } = useApp();
  return (
    <>
      {text.title(title)} {kind !== "event" && <span className="tag">{text.t(`pro_near_${kind}`)}</span>}
    </>
  );
}

const SENT_TONE = {
  ...{ prepared: "pending", verified: "ok", uncertain: "unknown", hold: "failed", failed: "failed" },
} as const satisfies Record<NonNullable<Data["stages"]["sent"]>["state"], Tone>;
export function Stages({ data: { stages, row, approved } }: { data: Data }) {
  const { text, place } = useApp();
  const { t } = text;
  const words = useProposalWords();
  const { times } = useValues();
  const { sent, read_back, check, ended, error } = stages;
  if (!stages.approved) return null;
  const near = (at: string | undefined | null) => (at ? formatNear(at, place) : "–");
  const revision = words.revision(approved?.revision ?? row.revision);
  const found =
    check?.found && [check.found.text, check.found.times && times(check.found.times)].filter(Boolean).join(", ");
  const reason = error && text.word(`reason.${error}`);
  const rows: Line[] = [
    { id: "proposed", cells: [t("pro_st_proposed"), near(stages.proposed.at), words.revision(1)] },
    {
      id: "approved",
      cells: [t(stages.approved.self ? "pro_st_approved_you" : "pro_st_approved"), near(stages.approved.at), revision],
    },
    {
      id: "sent",
      cells: [
        t("pro_st_sent"),
        near(sent?.at),
        sent ? (
          <>
            <Chip tone={SENT_TONE[sent.state]} bare>
              {t(`pro_st_${sent.state}`)}
            </Chip>{" "}
            {sent.attempt > 1 && <small>{t("pro_st_attempt", { attempt: sent.attempt })}</small>}{" "}
            {reason && <small className="block">{reason}</small>}
          </>
        ) : (
          t("pro_st_not_sent")
        ),
      ],
    },
    {
      id: "read",
      cells: [t("pro_st_read_back"), near(read_back?.at), t(read_back ? "pro_st_read" : "pro_st_not_read")],
    },
    ...(check
      ? [
          {
            id: "check",
            cells: [
              t("pro_st_check"),
              near(check.checked_at ?? check.asked_at),
              <>
                {t(`pro_c_${check.outcome ?? "waits"}`)}
                {found && <b className="block">{found}</b>}
              </>,
            ],
          },
        ]
      : []),
    ...(ended
      ? [{ id: "ended", cells: [t(`pro_e_${ended.as}`), near(ended.at), ended.self ? t("log_you") : "–"] }]
      : []),
  ];
  return (
    <Panel title={t("pro_happened")}>
      <Table
        label={t("pro_happened")}
        columns={heads([32, 24, 44], [t("pro_step"), t("pro_when"), t("pro_state")])}
        rows={rows}
      />
      {stages.written_late && <p>{t("pro_late")}</p>}
    </Panel>
  );
}

export type ListItem = NonNullable<Data["list"]>[number];
const RESULT_TONE = {
  ...{ waiting: "pending", written: "ok", already_done: "ok", needs_approval: "approval", blocked: "failed" },
  ...{ outcome_unknown: "unknown", withdrawn: "unavailable", closed: "unavailable", written_late: "failed" },
} as const satisfies Record<NonNullable<ListItem["result"]>, Tone>;
/** The items of a list. Once the list is approved, each has its own result and its own steps. */
export function Items({ list, steps }: { list: ListItem[]; steps: (item: ListItem) => ReactNode }) {
  const { text, place } = useApp();
  const { t } = text;
  const approved = list.some(({ result }) => result !== null);
  const what = ({ title, out_of_date, writeback_kind }: ListItem) => (
    <>
      {text.title(title)} {approved && <small className="block">{t(`pro_wk_${writeback_kind}`)}</small>}{" "}
      {out_of_date && <small className="block tone-failed">{t("pro_not_out_of_date")}</small>}
    </>
  );
  const result = ({ result: own, ended, reason }: ListItem): ReactNode => {
    if (own === null) return "–";
    const why = reason && text.word(`reason.${reason}`);
    const words = { what: t(`pro_r_${own}`), when: ended ? formatNear(ended.at, place) : "" };
    return (
      <>
        <Chip tone={RESULT_TONE[own]} bare>
          {ended ? t(ended.self ? "pro_by_you" : "pro_by_other", words) : words.what}
        </Chip>{" "}
        {why && <small className="block">{why}</small>}
      </>
    );
  };
  return (
    <Panel title={t("pro_list")}>
      <Table
        label={t("pro_list")}
        columns={
          approved
            ? heads([42, 30, 28], [t("pro_li_item"), t("pro_li_result"), t("pro_li_can")])
            : heads([44, 32, 24], [t("pro_li_item"), t("pro_li_kind"), t("pro_li_since")])
        }
        rows={list.map((item) => ({
          id: `${item.no}`,
          cells: approved
            ? [what(item), result(item), steps(item)]
            : [what(item), t(`pro_wk_${item.writeback_kind}`), formatShort(item.waiting_since, place.locale)],
        }))}
      />
    </Panel>
  );
}

export function Revisions({ data: { revisions } }: { data: Data }) {
  const { text, place } = useApp();
  const { t } = text;
  if (revisions.length < 2) return null;
  const who = { user: "act_other_person", client: "log_a_client" } as const;
  return (
    <Panel title={t("pro_revisions")}>
      <Table
        label={t("pro_revisions")}
        columns={heads([30, 35, 35], [t("pro_revision_head"), t("pro_when"), t("pro_who")])}
        rows={revisions.map(({ revision, made_at, by, self }) => ({
          id: `${revision}`,
          cells: [
            revision,
            formatNear(made_at, place),
            by === "job" ? "Aidar" : self && by === "user" ? t("log_you") : t(who[by]),
          ],
        }))}
      />
    </Panel>
  );
}
