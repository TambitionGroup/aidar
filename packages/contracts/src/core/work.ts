// Open items and dated rows (sections 05A and 05C, Data Design 09, State of an open item). Owned by the core thread.
import * as z from "zod";
import {
  Id,
  Instant,
  Label,
  LocalDate,
  Money,
  object,
  PAGE_SIZE,
  Phrase,
  Text,
  Title,
  Total,
  Version,
} from "../base.ts";
import { Action, Opens, Service, Word } from "./parts.ts";

export const TASK_GROUPS = ["all", "due_30", "overdue", "waiting", "closed"] as const;
export const TaskGroup = z.enum(TASK_GROUPS);
/** What a dated row is about */
export const DATE_TYPES = [
  "compliance",
  "identity_document",
  "warranty",
  "return",
  "bill",
  "contract",
  "health",
  "appointment",
  "birthday",
  "contact",
  "points",
] as const;
export const DateType = z.enum(DATE_TYPES);
export const Priority = z.enum(["high", "medium", "low"]);
const repeat = {
  every: z.int().min(1).max(99),
  unit: z.enum(["day", "week", "month", "year"]),
  from: z.enum(["due", "done"]).describe("The next date is one step after the due date, or after the day it was done"),
};
export const Repeat = object(repeat);
const Row = object({
  id: Id.describe("The open item, or the dated row itself when it has no open item"),
  kind: z.enum(["item", "date"]).describe("date: a dated row without an open item. It takes none of the steps"),
  record_id: Id.nullable().describe("What GET /events/{id} opens. Null when there is nothing to open"),
  row_version: Version,
  title: Title,
  type: DateType.nullable(),
  service: Service.nullable(),
  person: Label.nullable(),
  store: z
    .enum(["log_entry", "record", "open_item", "date", "points", "case", "experience"])
    .describe("Where the item belongs"),
  state: z
    .enum(["open", "waiting", "done", "cancelled", "withdrawn"])
    .nullable()
    .describe("Null for a dated row without an open item. A withdrawn item is in no list, and its page stays readable"),
  date_state: z
    .enum(["watching", "reminder", "done", "lapsed", "retired"])
    .nullable()
    .describe("Null without a date. A date that passed is never done by itself"),
  priority: Priority.nullable(),
  due: z.union([LocalDate, Instant]).nullable().describe("Null: no date, so it cannot be overdue"),
  days_left: z.int().nullable().describe("Below zero once the day has passed"),
  overdue: z.boolean(),
  due_within_30_days: z.boolean(),
  in_lead_window: z.boolean(),
  remind_on: LocalDate.nullable().describe("The next active reminder"),
  amount: Money.nullable(),
  amount_waits: z.boolean().describe("Another amount was named and waits for the person. It is not amount"),
  waiting: object({
    on: Label.nullable().describe("Null when it may not be said here"),
    since: LocalDate.nullable(),
    next_review_on: LocalDate.nullable(),
    last_check_at: Instant.nullable(),
  }).nullable(),
  repeats: object({
    ...repeat,
    stated: object({ by: z.enum(["document", "person"]), on: LocalDate })
      .nullable()
      .describe("Null: nobody confirmed it, and no next item is made"),
  }).nullable(),
  case: object({ id: Id, title: Title }).nullable(),
  provider: object({
    source_alias: Label,
    task_open: z.boolean().describe("The task stays open there until a change of it is approved and written"),
    last_read_at: Instant.nullable(),
  })
    .nullable()
    .describe("The task that a provider holds for the item"),
  difference_open: z.boolean().describe("Aidar and the provider hold two values. The earlier date holds until then"),
  possibly_same: object({ id: Id, title: Title })
    .nullable()
    .describe("Another open item for the same period. Nothing proves that the two are one, so both stay"),
  closed: object({
    on: LocalDate,
    by: z.enum(["user", "client", "job"]),
    self: z.boolean().describe("The signed-in person, or a client of theirs"),
    reason: Text.nullable().describe("Why it was cancelled or withdrawn, or the note of who did it"),
    evidence: Id.nullable().describe("Opens what shows that it is done. Null for a statement of the person"),
  })
    .nullable()
    .describe("Only for an item that is done, cancelled or withdrawn, as state says"),
  said_through: Label.nullable().describe("The client through which it was said, until the person confirms it"),
  next_action: Action.nullable(),
  opens: Opens.optional(),
});
/** Why the word of a person is not enough to call an item done */
const NEEDS = ["vehicle_care", "settlement", "pending_writeback", "decision"] as const;
const step = object({ allowed: z.boolean() });
const Steps = object({
  correct: step.describe(
    "The text, the type, the date, the amount, the repetition and the case. Without it the record corrects them",
  ),
  repeat: step.describe("How the item repeats, also when a record corrects everything else"),
  priority: step,
  waiting: step,
  done: object({
    allowed: z.boolean(),
    needs: z.enum(NEEDS).nullable().describe("What is missing when the word of the person is not enough"),
  }),
  cancel: object({ allowed: z.boolean(), scope_needed: z.boolean().describe("Ask for this date or the whole series") }),
  reopen: step,
  withdraw: step,
  confirm: step.describe("Only for an item that was said in an AI client and counted at once"),
});
const ItemVersion = object({
  row_version: Version,
  recorded_at: Instant,
  actor: z.enum(["user", "client", "job"]),
  self: z.boolean(),
  change: Phrase,
  fields: z
    .array(
      object({
        label_key: z.string().regex(/^[a-z_.]{1,100}$/),
        before: Text.nullable(),
        after: Text.nullable(),
      }),
    )
    .max(20),
  reason: Text.nullable(),
});
export const Tasks = object({
  group: TaskGroup,
  numbers: object(
    Object.fromEntries(TASK_GROUPS.map((g) => [g, Total])) as Record<(typeof TASK_GROUPS)[number], typeof Total>,
  ).describe("The rows of every group"),
  writeback: object({ count: z.int().min(1), oldest_on: LocalDate, priority: Priority.nullable() })
    .nullable()
    .describe("All changes that wait to be written at a provider, as one row. Null when there is none"),
  rows: z
    .array(Row)
    .max(PAGE_SIZE)
    .describe("The nearest date first and those without one last. For closed the newest first"),
});
export const Task = object({
  row: Row,
  steps: Steps,
  versions: z.array(ItemVersion).max(PAGE_SIZE).describe("The newest first"),
  earlier: object({ id: Id, due: z.union([LocalDate, Instant]).nullable() })
    .nullable()
    .describe("The item before it, for one that repeats"),
  next: object({ id: Id, due: z.union([LocalDate, Instant]).nullable() }).nullable(),
  made_from: object({ kind: Word, id: Id })
    .nullable()
    .describe("The record that a person entered and that this date belongs to. Its page corrects the date"),
});

const expected_version = Version.describe("The version that the screen showed");
const changes = object({
  what: Text.optional(),
  type: DateType.nullable().optional(),
  due: LocalDate.nullable().optional(),
  remind_on: LocalDate.nullable()
    .optional()
    .describe(
      "Moving it never moves the due date. A new due date gets a reminder of its own, as many days before as the old one",
    ),
  amount: Money.nullable().optional(),
  priority: Priority.nullable().optional(),
  waiting: object({
    on: Label,
    since: LocalDate.optional().describe("Without it today, or the day that stands when it waits for the same one"),
    next_review_on: LocalDate.optional().describe("Without it seven days ahead"),
  })
    .nullable()
    .optional()
    .describe("Null: it waits for nobody any more and is open"),
  repeats: Repeat.nullable().optional().describe("The word of the person confirms it. Needs a due date"),
  case: Id.nullable().optional().describe("Null takes it out of its case"),
});
export const ChangeItemInput = z.discriminatedUnion("action", [
  object({
    action: z.literal("correct"),
    expected_version,
    changes: changes.refine((c) => Object.keys(c).length > 0, "at least one field").meta({ minProperties: 1 }),
    similar_seen: z
      .array(Id)
      .max(5)
      .optional()
      .describe("The similar items that the screen showed after STALE_VERSION. It saves beside them"),
    reason: Text.optional(),
  }),
  object({
    action: z.literal("done"),
    expected_version,
    done_on: LocalDate.describe("Not in the future"),
    note: Text.optional(),
  }),
  object({
    action: z.literal("cancel"),
    expected_version,
    reason: Text,
    scope: z.enum(["this", "all"]).optional().describe("Needed for an item that repeats, and only there"),
  }),
  object({ action: z.literal("reopen"), expected_version }),
  object({ action: z.literal("withdraw"), expected_version, reason: Text }),
  object({ action: z.literal("confirm"), expected_version }).describe(
    "Makes an item that was said in an AI client the own one of the person. It changes no value",
  ),
]);
/** An approved change at a provider that was not written yet and ended with a version of its record */
export const EndedChange = object({
  proposal: Id,
  item: z.int().min(1).nullable().describe("The number of the item when the change is part of a list"),
  title: Title,
});
const NextItem = object({ id: Id, due: LocalDate });
export const ItemReceipt = object({
  receipt_id: Id,
  id: Id,
  row_version: Version,
  disposition: z.enum(["corrected", "done", "cancelled", "reopened", "withdrawn", "confirmed"]),
  next_item: NextItem.nullable().describe("The next date of an item that repeats, made by this step"),
  no_next_item: z
    .enum(["does_not_repeat", "already_there", "at_provider"])
    .nullable()
    .describe(
      "Why done or cancel made none. at_provider: the task repeats there, and its next date comes with the next reading. Null when one was made, and for the other steps",
    ),
  next_item_kept: NextItem.nullable().describe("For reopen: the next item stays, because somebody changed it"),
  ended_changes: z.array(EndedChange).max(50),
  provider_task: object({ source_alias: Label, title: Title })
    .nullable()
    .describe("The task that stays open at its provider. Aidar changed nothing there"),
  committed_at: Instant,
});
