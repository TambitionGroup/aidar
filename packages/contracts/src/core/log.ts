// The Daily Log, what changed since the last visit, and Activity (sections 05A and 05B). Owned by the core thread.
import * as z from "zod";
import {
  FolderClass,
  Id,
  Instant,
  Label,
  LocalDate,
  LocalTime,
  object,
  PAGE_SIZE,
  Phrase,
  Similar,
  Text,
  Total,
  Version,
  Zone,
} from "../base.ts";
import { Watch } from "../knowledge/brief.ts";
import { Action, counts, SaidThrough, Title, Word } from "./parts.ts";

// Daily Log
export const LOG_KINDS = ["event", "decision", "review", "case", "experience"] as const;
export const LogKind = z.enum(LOG_KINDS);
export const LOG_OUTCOMES = ["completed", "waiting", "failed", "deferred", "pending", "approval"] as const;
const Outcome = z.enum(LOG_OUTCOMES);
const LogEntry = object({
  id: Id,
  kind: LogKind,
  occurred_at: Instant.nullable().describe(
    "When it happened. Null when nobody said it. recorded_at never takes its place",
  ),
  recorded_at: Instant,
  record_id: Id.nullable().describe("What GET /events/{id} opens. Null when there is nothing to open"),
  title: Title,
  change: Phrase,
  actor: z.enum(["user", "client", "job"]),
  self: z.boolean().describe("The signed-in person, or a client of theirs"),
  origin: object({
    kind: z.enum(["entered", "through_client", "source"]),
    name: Label.nullable().describe("The client, or the source"),
  }),
  certainty: z.enum(["reported", "stated", "evidenced"]),
  withdrawn: object({ at: Instant, reason: Text.nullable() }).nullable(),
  evidence: z.array(Id).max(20),
  outcome: Outcome.nullable().describe("What became of the record, as it is now"),
  next_action: Action.nullable(),
  corrects: Id.nullable().describe("The entry that this one corrects. It stays in the log of its own day"),
});
const OutcomeGroup = object({
  outcome: Outcome,
  total: Total,
  items: z
    .array(
      object({
        record_id: Id,
        title: Title,
        next: Phrase.describe("What happens next"),
        next_action: Action.nullable().describe("As for an item of Home, where its kind says what record_id names"),
        said_through: SaidThrough,
      }),
    )
    .max(20)
    .describe("The first ones in the order of the service"),
});
export const DailyLog = object({
  date: LocalDate,
  zone: Zone,
  earlier: LocalDate.nullable().describe("The nearest day before with an entry"),
  later: LocalDate.nullable().describe("The nearest day after with an entry"),
  total: Total.describe(
    "Entries of the whole day that count, whatever kind was asked for. A withdrawn one is listed and not counted",
  ),
  entries: z.array(LogEntry).max(PAGE_SIZE).describe("The newest first, of the kind that was asked for"),
  outcomes: z
    .array(OutcomeGroup)
    .length(LOG_OUTCOMES.length)
    .nullable()
    .describe(
      "What is unfinished now and what was finished today, whatever kind was asked for. Null for another day: it is not known what was open then",
    ),
  counts: z
    .array(object({ at: Instant, counts, coverage_complete: z.boolean() }))
    .max(PAGE_SIZE)
    .describe("The counts of Home that were kept on this day, the oldest first"),
});
/** What Home says about the log of today */
export const LogSummary = object({
  date: LocalDate,
  entries: Total,
  outcomes: object(
    Object.fromEntries(LOG_OUTCOMES.map((o) => [o, Total])) as Record<(typeof LOG_OUTCOMES)[number], typeof Total>,
  ),
  watch: Watch.optional(),
});

// What changed, on Home
const Change = object({
  id: Id,
  observed_at: Instant.describe("When Aidar recorded it"),
  change: Phrase,
  title: Title,
  record_id: Id.nullable().describe("What GET /events/{id} opens. Null when there is nothing to open"),
  source_alias: Label.nullable(),
  next_action: Action.nullable(),
  said_through: SaidThrough,
  in_brief: z
    .boolean()
    .optional()
    .describe("Whether the Morning Brief of today names this record and was written after the change"),
});
export const Changes = object({
  since_brief: object({
    total: Total,
    rows: z.array(Change).min(1).max(5).describe("The newest first. The Daily Log has all of them"),
  })
    .optional()
    .describe("What was recorded after the cutoff of the brief of today. Left out when there is none"),
  last_visit_at: Instant.nullable().describe("Null before the first visit that was recorded. Then nothing is listed"),
  since_last_visit: object({
    total: Total,
    rows: z.array(Change).max(20).describe("The newest first. What this person changed in Aidar is left out"),
  }),
});
export const DeviceClass = z.enum(["phone", "tablet", "desktop"]);
export const PatchSettingsInput = object({
  device_class: DeviceClass,
  last_seen: Id.describe("The snapshot of GET /home that the screen showed. Send it once for each visit"),
});
export const SettingsReceipt = object({
  receipt_id: Id,
  device_class: DeviceClass,
  last_visit_at: Instant,
  committed_at: Instant,
});

// Activity
const RunState = z.enum(["running", "complete", "partial", "blocked", "failed"]);
const Run = object({
  id: Id,
  label: Label.nullable().describe("The ID that an inherited run had"),
  domain: Word,
  kind: Word,
  origin: z.enum(["scheduled", "event", "manual", "synthetic"]),
  slot: object({ date: LocalDate, time: LocalTime.nullable(), zone: Zone }).nullable(),
  started_at: Instant,
  ended_at: Instant.nullable().describe("Null when nobody closed the run. After its day such a run is partial"),
  state: RunState,
  scope: z.string().min(1).max(1000).nullable(),
  coverage: z
    .array(
      object({
        source_alias: Label,
        folder_class: FolderClass,
        outcome: z.enum(["completed", "partial", "held", "failed"]),
      }),
    )
    .max(50),
  counts: z.record(Word, Total).describe("Items by stage. A stage without a number is absent, never zero"),
  rule_version: z.string().min(1).max(200).nullable(),
  summary: z.string().min(1).max(2000).nullable(),
  next_step: z.string().min(1).max(2000).nullable(),
  next_review_on: LocalDate.nullable(),
});
const Who = object({
  kind: z.enum(["user", "client", "device", "job", "migration"]),
  name: Label.nullable().describe("The name of the client. Null for every other kind"),
  self: z.boolean().describe("The signed-in person, or a client of theirs"),
});
const exceptionLine = object({
  id: Id,
  row_version: Version,
  kind: Word,
  object_kind: Word,
  record_id: Id.nullable().describe("The event that the line concerns"),
  source_alias: Label.nullable(),
  evidence: Id.nullable().describe("Opens the original"),
  reason: Word.nullable(),
  first_seen: Instant,
  last_seen: Instant,
  state: z.enum(["open", "resolved"]),
  next_action: z
    .string()
    .regex(/^[a-z_.]{1,100}$/)
    .nullable(),
  answer: z
    .enum(["close", "waiting_amount", "location", "emptied_calendar"])
    .nullable()
    .describe(
      "close: POST /exceptions/{id}/closure. waiting_amount: on the event. location: on the source. emptied_calendar: the closure with removed_there or reading_wrong. Null: none is asked",
    ),
  entries: Total.nullable().optional().describe("Of an emptied calendar: how many entries would end"),
  closed: object({ at: Instant, reason: Word, by_person: z.boolean(), note: Text.nullable() }).nullable(),
});
export const ACTIVITY_GROUPS = ["runs", "exceptions", "receipts", "audit", "counted_at_once"] as const;
export const ActivityGroup = z.enum(ACTIVITY_GROUPS);
export const Activity = z.discriminatedUnion("group", [
  object({
    group: z.literal("runs"),
    days: z
      .array(
        object({
          date: LocalDate,
          ...(Object.fromEntries(RunState.options.map((s) => [s, Total])) as Record<
            z.infer<typeof RunState>,
            typeof Total
          >),
        }),
      )
      .max(7)
      .describe("The seven days up to the last one asked for, with their runs by end state"),
    unattended: z
      .array(object({ kind: Word, passes: Total, required: z.literal(3), last_pass_at: Instant.nullable() }))
      .describe(
        "Complete scheduled runs in a row, for each kind of the last five weeks. Manual and synthetic ones are listed and never count",
      ),
    rows: z.array(Run).max(PAGE_SIZE),
  }),
  object({
    group: z.literal("exceptions"),
    open: Total,
    rows: z.array(exceptionLine).max(PAGE_SIZE).describe("The open ones first, then the newest first"),
  }),
  object({
    group: z.literal("receipts"),
    rows: z
      .array(
        object({
          id: Id,
          who: Who,
          operation: z.string().regex(/^[a-z_.]{1,64}$/),
          code: z.enum(["COMMITTED", "HELD"]),
          committed_at: Instant,
        }),
      )
      .max(PAGE_SIZE),
  }),
  object({
    group: z.literal("audit"),
    rows: z
      .array(
        object({
          id: Id,
          who: Who,
          action: z.string().regex(/^[a-z_.]{1,100}$/),
          object_kind: Word,
          outcome: Word,
          reason: z
            .string()
            .regex(/^[a-z_.]{1,100}$/)
            .nullable(),
          occurred_at: Instant,
        }),
      )
      .max(PAGE_SIZE)
      .describe(
        "No content, no value and no identifier of a record. What concerns the access of one person is shown to this person alone",
      ),
  }),
  object({
    group: z.literal("counted_at_once"),
    rows: z
      .array(
        object({
          id: Id.describe("The proposal behind it"),
          kind: Word.describe("fact, note, date or open_item"),
          record: object({ kind: Word, id: Id, row_version: Version }).describe(
            "What is confirmed, corrected or withdrawn. edge for a fact and a note, by POST /edges/{id}/decisions",
          ),
          title: Title,
          value: Text.nullable(),
          said: object({ at: Instant, through: Label }),
          state: z.enum(["not_verified", "confirmed", "corrected", "withdrawn"]),
          similar: Similar.nullable().describe("Another record that may be the same, by the rights of the person"),
        }),
      )
      .max(PAGE_SIZE)
      .describe("What own clients said and what counted without a confirmation, the newest first"),
  }),
]);
