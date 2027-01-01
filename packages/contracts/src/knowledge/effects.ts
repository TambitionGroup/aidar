// The approved changes that an operator carries out (section 07, list_pending_actions and report_effect; Data Design 09,
// Carrying out an approved change; step XO-05). Owned by the thread for sources and knowledge.
import * as z from "zod";
import {
  freeText,
  Id,
  Instant,
  Label,
  LocalDate,
  LocalTime,
  object,
  Reference,
  RequestKey,
  Version,
  Zone,
} from "../base.ts";
import { CalendarEntry } from "./calendar.ts";
import { Task } from "./tasks.ts";

export const CHANGE_PAGE = 50;
/** Why a provider has nothing new, in the words of the client. Aidar adds target_changed, no_answer and not_confirmed. */
export const REFUSALS = ["provider_refused", "no_permission", "not_connected", "not_supported"] as const;
export const ERROR_CLASSES = [...REFUSALS, "target_changed", "no_answer", "not_confirmed"] as const;
export const ATTEMPT_STATES = ["prepared", "verified", "uncertain", "hold", "failed"] as const;
export const ATTEMPT_RESULTS = [
  "written",
  "already_there",
  "different",
  "refused",
  "no_answer",
  "not_possible",
] as const;
export const CHECK_OUTCOMES = ["absent", "present", "different", "unavailable"] as const;

export const ListPendingActionsInput = object({
  effect_id: Id.optional().describe(
    "Directly before a write: the change that you are about to write. It comes back only when it may be written now",
  ),
});

const Values = object({
  title: freeText(300).nullable(),
  place: freeText(200).nullable(),
  start: Instant.nullable(),
  end: Instant.nullable(),
  zone: Zone.nullable(),
  first: LocalDate.nullable().describe("The first of whole days"),
  last: LocalDate.nullable().describe("The last day itself. Some providers want the day after it"),
  day: LocalDate.nullable().describe("The due date of a task"),
  time: LocalTime.nullable().describe("The time of day of a task"),
}).partial();
const Operation = {
  effect_id: Id,
  attempt: z.int().min(1),
  revision: Version,
  intended_version: Version.nullable().describe("The version of the record in Aidar that the provider shall show"),
  target: object({
    binding: Id.describe("The source in get_context"),
    provider: z.string().regex(/^[a-z_]{1,64}$/),
    kind: z.enum(["calendar", "tasks"]),
    list_ref: Reference.describe("Write only in this calendar or list. The report names it again"),
    list_name: Label,
  }),
  entry: object({
    object_ref: Reference,
    series_ref: Reference.nullable(),
    entry_ref: Reference.describe("The reference of the entry or the occurrence itself"),
  })
    .nullable()
    .describe("The entry or the task. Null for create. A create that has one exists already: read it and report it"),
  action: z.enum(["create", "change", "complete", "cancel"]),
  scope: z.enum(["one", "series"]).nullable().describe("one: this occurrence only. Null without a series"),
  occurrence: object({
    on: LocalDate.nullable().describe("Null for a task without a date"),
    time: LocalTime.nullable(),
    repeats: z.boolean(),
  })
    .nullable()
    .describe("complete writes only while the open occurrence has this date and this time"),
  set: Values.describe("What to write, and nothing else. Empty for complete and cancel"),
  expect: Values.describe(
    "What the provider had before the approval. When one of these differs now, write nothing. In a text [removed], or three dots before three characters, stands for a number that Aidar does not keep",
  ),
  notice_to_others: z
    .boolean()
    .nullable()
    .describe("Whether the provider tells other people. Null: nobody else is in it"),
};
export const PendingActions = object({
  changes_from: Instant.nullable().describe(
    "Another client carried out the changes until now. Until this time there are checks only. Ask again after it",
  ),
  actions: z
    .array(object({ ...Operation, approved_at: Instant }))
    .max(CHANGE_PAGE)
    .describe("Approved changes, the earliest approval first"),
  checks: z
    .array(object({ ...Operation, check: z.int().min(1), asked_at: Instant }))
    .max(CHANGE_PAGE)
    .describe(
      "Read only. A person asked whether this change is there, or a change was withdrawn before its report. Write nothing",
    ),
  more: z.boolean().describe("More is waiting than stands here. Ask again after the reports"),
});

const Reading = object({
  read_at: Instant.nullable().describe("When you read it, by your clock. Null when you do not know it"),
  found: z.union([
    z
      .literal("gone")
      .describe(
        "Only when the provider says that it does not exist or is cancelled. For create: a complete search found none",
      ),
    CalendarEntry,
    Task,
    object({
      completed_at: Instant.describe("The time that the provider gives for the completion of this one"),
      now: Task.nullable().describe("A task that repeats, as it stands now. Null when nothing is left of it"),
    }),
  ]),
});
export const ReportEffectInput = object({
  request_key: RequestKey,
  effect_id: Id,
  list_ref: Reference.describe("The reference of the calendar or the list in which the object lies"),
  report: z.union([
    object({
      mode: z.literal("attempt"),
      did: z
        .enum(ATTEMPT_RESULTS)
        .describe(
          "written: one write. already_there: the intended state stood there, and nothing was written. different: a value of expect differs, or another occurrence is open, and nothing was written. refused: the provider said no. no_answer: a write went out and its result is not known. not_possible: nothing was tried",
        ),
      why: z.enum(REFUSALS).nullable().describe("For refused and not_possible, otherwise null"),
      before: Reading.nullable().describe("What stood there before the write. Null when nothing was read"),
      readback: Reading.nullable().describe("What stands there now. Null when it was not read after the write"),
    }),
    object({
      mode: z.literal("check"),
      check: z.int().min(1),
      outcome: z
        .enum(CHECK_OUTCOMES)
        .describe(
          "absent: what was there before still stands, and for complete this occurrence is open. unavailable: not to be found out now",
        ),
      readback: Reading.nullable().describe("Null only for unavailable"),
    }),
  ]),
});
export const EffectReceipt = object({
  receipt_id: Id,
  committed_at: Instant,
  effect_id: Id,
  state: z
    .enum(ATTEMPT_STATES)
    .describe("Where the attempt stands now. It is verified only by a reading that shows the intended state"),
  error_class: z.enum(ERROR_CLASSES).nullable(),
  ended: z.boolean().describe("A person ended this change meanwhile. Write nothing more for it and undo nothing"),
});

export const effectSchemas = { EffectReceipt, ListPendingActionsInput, PendingActions, ReportEffectInput };
