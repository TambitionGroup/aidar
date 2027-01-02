// Proposals, their revisions and the decisions on them (sections 05A and 05C, Data Design 09, Proposals, revisions and
// lists, and An entry that starts in an AI client). Owned by the core thread.
import * as z from "zod";
import {
  Id,
  Instant,
  Label,
  LocalDate,
  LocalTime,
  object,
  PAGE_SIZE,
  Similar,
  Text,
  Title,
  Total,
  Version,
  Zone,
} from "../base.ts";
import { Word } from "./parts.ts";
import { changedFields, FieldValue, RECORD_KINDS, type RecordKind } from "./records.ts";
import { EndedChange } from "./work.ts";

export const PROPOSAL_GROUPS = ["waiting", "said", "failed", "closed"] as const;
export const ProposalGroup = z.enum(PROPOSAL_GROUPS);
export const PROPOSAL_KINDS = [
  "appointment",
  "calendar_change",
  "task_change",
  "writeback_list",
  "task",
  "entry",
  "rule",
] as const;
/** Kinds of an entry that are no record of the sheet */
const OTHER_ENTRIES = [
  "change",
  "kept_report",
  "health_statement",
  "health_request",
  "family_history",
  "family_change",
] as const;
export const DECISIONS = ["approve", "correct", "reject", "decline", "check", "retry", "withdraw", "close"] as const;
const Decisions = z.array(z.enum(DECISIONS)).describe("What the signed-in person can decide now");
/** Why an entry waits although the switch of its kind is on. The first one that holds */
export const WAITS_BECAUSE = [
  "changes_record",
  "similar",
  "differs",
  "health",
  "amount",
  "completion_rule_or_calendar",
  "repeats",
  "missing_field",
  "not_covered",
] as const;
/** Why an approved change would not be written now */
export const NOT_WRITTEN = [
  "no_writer",
  "client_paused",
  "no_health_right",
  "target_not_allowed",
  "text_needed",
] as const;
export const ITEM_RESULTS = [
  "waiting",
  "written",
  "already_done",
  "needs_approval",
  "blocked",
  "outcome_unknown",
  "withdrawn",
  "closed",
  "written_late",
] as const;
/** The stage in which a proposal stands, tested from the top */
export const PROPOSAL_STAGES = [
  "written_late",
  "failed",
  "outcome_unknown",
  "correction_waits",
  "awaits_you",
  "cannot_be_written",
  "approved",
  "confirmed",
  "counted_at_once",
  "recorded",
  "rejected",
  "declined",
  "dropped",
  "withdrawn",
  "closed",
] as const;
const Stage = z.enum(PROPOSAL_STAGES);
const Said = object({
  at: Instant.describe("When the client sent it"),
  through: Label.describe("The name of the client at that time. The client reported it, nobody checked it"),
});
const Row = object({
  id: Id,
  row_version: Version,
  kind: z.enum(PROPOSAL_KINDS),
  type: z
    .enum([...RECORD_KINDS, ...OTHER_ENTRIES])
    .nullable()
    .describe("What an entry is. Null for the other kinds, and for a private one"),
  title: Title,
  stage: Stage,
  revision: Version,
  items: z.int().min(1).nullable().describe("The number of items of a list"),
  found_again: Total.describe("How many more sources named the same"),
  source: object({ alias: Label.nullable(), evidence: Id })
    .nullable()
    .describe("The source that led to it. Evidence opens the original. Null when the caller may not open it"),
  first_proposed_at: Instant,
  drops_at: Instant.nullable().describe("Only for an appointment that was never approved"),
  said: Said.nullable(),
  missing: z
    .array(Word)
    .max(20)
    .describe(
      "The fields that an approval still needs, by their names in the decision correct. For a change target is the calendar or the list, and record is the entry or open item that the person picks at the approval",
    ),
  similar: Total.describe("Records that may be the same"),
  waits_because: z.enum(WAITS_BECAUSE).nullable().describe("Only while a switch of its kind is on"),
  not_written_because: z
    .enum(NOT_WRITTEN)
    .nullable()
    .describe("Only for a change at a provider that was not written yet"),
  private: z
    .boolean()
    .describe("It concerns someone's health: a neutral title and no content here. Opens on the Health pages"),
});
export const Proposals = object({
  group: ProposalGroup,
  numbers: object({ waiting: Total, said: Total, failed: Total }).describe(
    "said: what waits after it was said in an AI client, a part of waiting. Only for the account that said it",
  ),
  private_items: Total.describe("Waiting entries about someone's health. They stand on the Health pages"),
  urgent_line: z
    .boolean()
    .describe("Something said about how a person feels waits. Shown with the safety text above the list"),
  rows: z
    .array(Row)
    .max(PAGE_SIZE)
    .describe("The one that needs a decision first, for failed and closed the newest first"),
});

const Times = object({
  start: z.union([LocalDate, Instant]).nullable().describe("A day for a whole day or a task without a time"),
  end: z.union([LocalDate, Instant]).nullable(),
  zone: Zone.nullable(),
  zone_assumed: z.boolean().describe("The zone was not said. It is the one of the workspace"),
});
const Field = object({
  field: Word.describe("The name in the decision correct, and the key of its label"),
  value: FieldValue.nullable().describe("What the revision carries. Null: not recorded"),
  now: FieldValue.nullable().optional().describe("The present value. Only for a change of something that Aidar holds"),
  when_said: FieldValue.nullable()
    .optional()
    .describe("The value when it was said. Only when the record has changed since then"),
});
/** A record that the person can pick, or that stands at the same time */
const Near = object({
  kind: z.enum(["event", "deadline", "proposal", "approved_change"]),
  id: Id,
  row_version: Version,
  title: Title,
  times: Times,
  state: Word,
});
const Change = object({
  action: z.enum(["create", "change", "complete", "cancel"]),
  scope: z.enum(["one", "series"]).nullable().describe("Null: nobody said it, and an approval needs it"),
  target: object({
    source: Id,
    alias: Label,
    provider: z.enum(["google", "microsoft", "todoist"]),
    list: Label.nullable(),
  })
    .nullable()
    .describe("The calendar or the task list. Null: to be chosen with correct"),
  choices: z
    .array(object({ source: Id, alias: Label, list: Label.nullable() }))
    .max(50)
    .describe("The calendars or lists to which Aidar may write"),
  notice_to_others: z.boolean().nullable().describe("Whether the provider tells other people. Null: not said"),
  before: Times.nullable(),
  after: Times.nullable(),
  event: object({ id: Id, row_version: Version, title: Title })
    .nullable()
    .describe("The event of Aidar to which the change belongs. Its version goes into the approval"),
  pick_from: z.array(Near).max(20).describe("Entries and open items to pick from while the proposal names none"),
  occurrence: object({
    on: LocalDate,
    time: LocalTime.nullable(),
    repeats: z.boolean(),
    closes: object({ id: Id, title: Title }).nullable().describe("The open item that becomes done with it"),
  }).nullable(),
  sends: object({ text: Text, times: Times })
    .nullable()
    .describe("Exactly what the provider would get. Null while a field is missing"),
  same_time: z.array(Near).max(50).describe("What else stands at the old or the new time. It decides nothing"),
  private_text: z.boolean().describe("The neutral word stands in the place of the text"),
});
const Stages = object({
  proposed: object({ at: Instant }),
  approved: object({ at: Instant, self: z.boolean() }).nullable(),
  sent: object({
    at: Instant,
    attempt: z.int().min(1),
    state: z.enum(["prepared", "verified", "uncertain", "hold", "failed"]),
  })
    .nullable()
    .describe("The latest attempt. prepared: no client has reported it yet"),
  read_back: object({ at: Instant }).nullable(),
  error: Word.nullable().describe("The class of the failure"),
  check: object({
    asked_at: Instant,
    checked_at: Instant.nullable(),
    outcome: z
      .enum(["absent", "present", "different", "unavailable"])
      .nullable()
      .describe("Null: it waits for a client"),
    found: object({ text: Text.nullable(), times: Times.nullable() })
      .nullable()
      .describe("What the provider has, when it differs"),
  }).nullable(),
  ended: object({ at: Instant, as: z.enum(["withdrawn", "closed", "moved"]), self: z.boolean() }).nullable(),
  written_late: z.boolean().describe("It was ended, and a later report says that the provider holds it or may hold it"),
});
const ListItem = object({
  no: z.int().min(1),
  writeback_kind: z.enum([
    "original_copy",
    "case_addition",
    "living_file_update",
    "refused_update",
    "junk_restoration",
  ]),
  title: Title,
  waiting_since: LocalDate,
  result: z.enum(ITEM_RESULTS).nullable().describe("Null before the approval"),
  reason: Word.nullable(),
  out_of_date: z.boolean().describe("Its record has changed. Leave it out, or close the one that failed"),
  ended: object({ at: Instant, self: z.boolean() }).nullable(),
  decisions: Decisions,
});
export const Proposal = object({
  row: Row,
  fields: z.array(Field).max(40),
  record: object({ kind: Word, id: Id, row_version: Version, title: Title, newer: z.boolean() })
    .nullable()
    .describe("The record that an approval changes, and whether it has a newer version than the one that was named"),
  choose_from: z
    .array(
      object({
        field: Word.describe("The field of the decision correct that takes the choice"),
        id: Id,
        title: Title,
      }),
    )
    .max(20)
    .describe("Records to choose from when only a name was given"),
  similar: z.array(Similar).max(5),
  change: Change.nullable().describe("Only for a change of a calendar or a task list, and for an appointment"),
  list: z.array(ListItem).max(200).nullable().describe("Only for a write-back list"),
  approved: object({ revision: Version, fields: z.array(Field).max(40), times: Times.nullable() })
    .nullable()
    .describe("The revision that holds while a correction of it waits"),
  stages: Stages,
  waits_for_health_client: z.boolean().describe("Only a client with both rights for this person can write it"),
  scope_needed: z.boolean().describe("Approve needs scope: this date or the whole series"),
  may_activate: z.boolean().nullable().describe("Only for a rule: whether the approval may also switch it on"),
  decisions: Decisions,
  blocked_by: z
    .enum([...NOT_WRITTEN, "out_of_date"])
    .nullable()
    .describe("Why approve is not among the decisions of a proposal that waits"),
  became: object({ kind: Word, id: Id, row_version: Version })
    .nullable()
    .describe("The record that the approval wrote"),
  closed: object({ at: Instant, self: z.boolean(), reason: Text.nullable() }).nullable(),
  revisions: z
    .array(object({ revision: Version, made_at: Instant, by: z.enum(["user", "client", "job"]), self: z.boolean() }))
    .max(PAGE_SIZE),
});

const revision = Version.describe("The revision that the page showed. Another one is STALE_VERSION");
const reason = Text.optional();
const items = z
  .array(z.int().min(1))
  .min(1)
  .max(200)
  .optional()
  .describe("The numbers of a list. Needed there, refused elsewhere");
const concerns_health_of = Id.optional().describe(
  "Marks an unmarked proposal with all its revisions. Never takes a marker away",
);
const keep = object({
  side: z.enum(["provider", "aidar"]),
  event_version: Version.describe("The version of the difference that the page showed"),
  read_at: Instant.optional().describe("The time of the reading that the page showed"),
  base_at: Instant.optional().describe("The time of the value before the change, when nothing was read"),
})
  .refine((k) => (k.read_at === undefined) !== (k.base_at === undefined), "either read_at or base_at")
  .optional()
  .describe("Which value holds when the two differ. Without it the difference stays open");
const ofKind = (type: RecordKind) => object({ type: z.literal(type), fields: changedFields(type) });
const entryChanges = RECORD_KINDS.map(ofKind) as [ReturnType<typeof ofKind>, ...ReturnType<typeof ofKind>[]];
const changeFields = object({
  text: Text.optional(),
  start: z.union([LocalDate, Instant]).optional(),
  end: z.union([LocalDate, Instant]).nullable().optional(),
  zone: Zone.optional(),
  scope: z.enum(["one", "series"]).optional(),
  target: Id.nullable()
    .optional()
    .describe("The source that is a calendar or a task list. Null: no entry at a provider"),
  notice_to_others: z.boolean().optional(),
  occurrence: object({ on: LocalDate, time: LocalTime.nullable(), repeats: z.boolean() }).optional(),
})
  .refine((c) => Object.keys(c).length > 0, "at least one field")
  .meta({ minProperties: 1 });
export const DecideProposalInput = z.discriminatedUnion("decision", [
  object({
    decision: z.literal("approve"),
    revision,
    similar_seen: z.array(Id).max(5).optional().describe("The similar records that the page showed"),
    link_to: Id.optional().describe("One of them: the statement is added there and no second record is made"),
    target: object({ kind: z.enum(["event", "deadline"]), id: Id, version: Version })
      .optional()
      .describe("The entry or open item that the person picked, when the proposal names none"),
    event_version: Version.optional().describe("Needed when the page showed an event"),
    open_items_seen: z.array(Id).max(200).optional().describe("Needed for the closing of a case"),
    scope: z.enum(["this", "all"]).optional().describe("Needed to cancel an item that repeats"),
    activate: z.boolean().optional().describe("Only for a rule"),
    checked_on: LocalDate.optional().describe(
      "Only for a limit or a band: when the person looked at its source. Without it the limit is saved as not checked",
    ),
    concerns_health_of,
  }),
  object({
    decision: z.literal("correct"),
    revision,
    changes: z
      .union([
        object({ entry: z.discriminatedUnion("type", entryChanges) }),
        object({ change: changeFields }),
        object({ left_out: z.array(z.int().min(1)).min(1).max(200).describe("The numbers of a list to leave out") }),
      ])
      .optional()
      .describe("Without it only the marker is set"),
    concerns_health_of,
    reason,
  }),
  object({ decision: z.literal("reject"), revision, reason }),
  object({ decision: z.literal("decline"), revision, reason }),
  object({ decision: z.literal("check"), revision, items }),
  object({ decision: z.literal("retry"), revision, items }),
  object({
    decision: z.literal("withdraw"),
    revision,
    items: items.describe("Without it every item of a list that was not written"),
    keep,
    reason,
  }),
  object({ decision: z.literal("close"), revision, items, keep, reason }),
]);
export const DecisionReceipt = object({
  receipt_id: Id,
  proposal_id: Id,
  row_version: Version,
  revision: Version,
  decision: z.enum(DECISIONS),
  stage: Stage,
  became: object({ kind: Word, id: Id, row_version: Version }).nullable(),
  event: object({ id: Id, row_version: Version })
    .nullable()
    .describe("The event that an approval of a change made or changed"),
  only_task_changes: z
    .boolean()
    .describe("A completion that closes no open item here, because none of that date is open"),
  ended_changes: z.array(EndedChange).max(50),
  difference_open: z.boolean().describe("Aidar and the provider hold two values, and nobody has said which one stands"),
  committed_at: Instant,
});
