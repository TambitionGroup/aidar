// The agenda, and what to do when Aidar and a provider hold two values (sections 05B and 05C, Data Design 09, A calendar
// or task change, rule 6). Owned by the core thread. The readings of a calendar come from the source thread.
import * as z from "zod";
import {
  Id,
  Instant,
  Label,
  LocalDate,
  object,
  PAGE_SIZE,
  Provider,
  Text,
  Title,
  Total,
  Version,
  Zone,
} from "../base.ts";
import { Word } from "./parts.ts";
import { FieldValue } from "./records.ts";
import { DateType, EndedChange } from "./work.ts";

const Calendar = object({ source: Id, alias: Label });
const Entry = object({
  occurrence_id: Id,
  row_version: Version,
  kind: Word,
  title: Title,
  start: Instant.nullable().describe("Null for a whole day"),
  end: Instant.nullable(),
  zone: Zone.nullable().describe("The zone that the source names, when it is another one"),
  all_day: object({ first: LocalDate, last: LocalDate }).nullable(),
  place: Label.nullable(),
  calendar: Calendar.nullable().describe("Null: only Aidar holds it"),
  response: z.enum(["accepted", "not_answered"]).nullable().describe("A declined entry is in no agenda"),
  tentative: z.boolean(),
  last_read_at: Instant.nullable(),
  not_seen: z
    .boolean()
    .describe("The last complete reading did not hold it. It stands until the calendar says it is gone"),
  not_at_provider: z.boolean().describe("An approved change has not been read back yet"),
  earlier: object({ start: Instant.nullable(), on: LocalDate.nullable() })
    .nullable()
    .describe("The value that was last read there, while an approved change is on the way"),
  difference_open: z.boolean().describe("Two values, and nobody has said which one stands. The earlier one holds here"),
  same_as: object({ id: Id, row_version: Version, title: Title })
    .nullable()
    .describe("Another event with the same title and times. Nothing is joined by itself"),
  conflicts: z
    .array(
      object({
        occurrence_id: Id,
        title: Title,
        from: Instant,
        to: Instant,
        minutes: z.int().min(1),
        calendar: Calendar.nullable(),
        last_read_at: Instant.nullable(),
        evidence: Id.nullable().describe("Opens the original"),
      }),
    )
    .max(20)
    .describe("Only entries that the caller may see"),
  evidence: Id.nullable(),
  meeting_brief: z.boolean(),
});
export const Agenda = object({
  from: LocalDate,
  to: LocalDate,
  zone: Zone,
  days: z
    .array(
      object({
        date: LocalDate,
        verified: z.boolean().describe("False: the readings do not cover the whole day, so it is not called free"),
        verified_at: Instant.nullable(),
        entries: Total.describe("Confirmed entries. A proposed one is in no number"),
      }),
    )
    .max(31),
  calendars: z
    .array(object({ ...Calendar.shape, last_read_at: Instant.nullable(), through: LocalDate.nullable() }))
    .max(50),
  entries: z.array(Entry).max(200),
  more: z.boolean().describe("There are more entries than these. Ask for a shorter range"),
  proposed: z
    .array(
      object({
        proposal: Id,
        title: Title,
        start: Instant.nullable(),
        on: LocalDate.nullable(),
        end: Instant.nullable(),
        source_alias: Label.nullable(),
        drops_at: Instant.nullable(),
      }),
    )
    .max(PAGE_SIZE),
  dated: z
    .array(object({ id: Id, title: Title, type: DateType.nullable(), due_on: LocalDate }))
    .max(200)
    .describe("Open items that fall due on one of the days"),
  open_items: Total,
  due_30: Total,
});

const Side = object({
  value: FieldValue.nullable(),
  by: z.enum(["user", "client", "job", "provider"]).nullable(),
  at: Instant.nullable(),
});
/** One target of GET /events/{id} at which Aidar and the provider hold two values */
export const Difference = object({
  target: Id,
  source_alias: Label,
  provider: Provider,
  basis: z.enum(["read", "before_change"]).describe("before_change: nothing was read there, or there is no entry"),
  read_at: Instant.nullable(),
  base_at: Instant.nullable(),
  no_entry: z.boolean(),
  state: z.enum(["on_the_way", "open", "answered"]),
  answered_on: LocalDate.nullable(),
  fields: z
    .array(object({ field: Word, aidar: Side, other: Side, reminder_uses: z.enum(["aidar", "other"]).nullable() }))
    .min(1)
    .max(10),
  answers: z
    .array(z.enum(["provider", "aidar", "send"]))
    .describe("Only aidar when it is not known what became of an occurrence"),
});
export const AnswerDifferenceInput = object({
  target: Id,
  answer: z.enum(["provider", "aidar", "send"]),
  event_version: Version,
  read_at: Instant.optional().describe("The time of the reading that the page showed"),
  base_at: Instant.optional().describe("The time of the value before the change, when the basis was before_change"),
}).refine((a) => (a.read_at === undefined) !== (a.base_at === undefined), "either read_at or base_at");
export const DifferenceReceipt = object({
  receipt_id: Id,
  event_id: Id,
  row_version: Version,
  disposition: z.enum(["provider", "aidar", "send"]),
  reminder_on: LocalDate.nullable(),
  item: object({
    id: Id,
    state: z.enum(["open", "waiting", "done", "cancelled", "withdrawn"]),
    due: LocalDate.nullable(),
  }).nullable(),
  kept_next: object({ id: Id, title: Title })
    .nullable()
    .describe("A next item that stays, because somebody changed it"),
  ended_changes: z.array(EndedChange).max(50),
  proposal: Id.nullable().describe("For send: the proposal that waits for an approval"),
  committed_at: Instant,
});
export const SameAppointmentInput = object({
  other: Id,
  event_version: Version,
  other_version: Version,
});
export const SameReceipt = object({
  receipt_id: Id,
  event_id: Id.describe("The event that stays"),
  row_version: Version,
  withdrawn: Id.describe("The event that only the calendar had made"),
  committed_at: Instant,
});
/** A notice that stands first until a person closes it */
export const CloseNoticeInput = z.discriminatedUnion("state", [
  object({
    state: z.literal("contact_recorded"),
    expected_version: Version,
    note: Text.optional(),
    evidence: Id.optional(),
  }),
  object({
    state: z.literal("confirmed"),
    expected_version: Version,
    affected: z.boolean(),
    repaired: z.boolean().optional().describe("Needed when it is affected"),
    repaired_on: LocalDate.optional().describe("Needed when it was repaired"),
    confirmed_on: LocalDate,
    confirmed_by: z.enum(["retailer", "manufacturer"]),
    note: Text.optional(),
    evidence: Id.optional(),
  }).describe("Only for a vehicle"),
  object({ state: z.literal("corrected"), expected_version: Version, note: Text, evidence: Id.optional() }),
  object({ state: z.literal("withdrawn"), expected_version: Version, note: Text }),
]);
export const NoticeReceipt = object({
  receipt_id: Id,
  notice_id: Id,
  row_version: Version,
  state: z.enum(["open", "contact_recorded", "confirmed", "corrected", "withdrawn"]),
  vehicle_status: z.enum(["unverified", "not_affected", "affected_not_repaired", "affected_repaired"]).nullable(),
  committed_at: Instant,
});
/** The part of GET /events/{id} for the record of an urgent notice */
export const NoticeDetail = object({
  id: Id,
  row_version: Version,
  kind: z.enum(["critical_result", "urgent_instruction", "reported_symptom", "vehicle_safety"]),
  state: z.enum(["open", "contact_recorded", "confirmed", "corrected", "withdrawn", "replaced"]),
  words: Text.nullable().describe("The marked words of the source only. Null when the source is not available"),
  marked_by: Label.nullable(),
  region: Label.nullable().describe("Where the guidance holds"),
  issued_at: Instant.nullable(),
  recorded_at: Instant,
  evidence: Id.nullable(),
  repair_missing: z.boolean(),
  history: z
    .array(
      object({
        kind: Word,
        at: Instant,
        actor: z.enum(["user", "client", "job"]),
        self: z.boolean(),
        note: Text.nullable(),
        vehicle: object({
          affected: z.boolean(),
          repaired: z.boolean().nullable(),
          repaired_on: LocalDate.nullable(),
          confirmed_on: LocalDate,
          confirmed_by: z.enum(["retailer", "manufacturer"]),
        }).nullable(),
      }),
    )
    .max(50),
  closes_with: z.array(z.enum(["contact_recorded", "confirmed", "corrected", "withdrawn"])),
});
/** The open notices of Home, before every other item */
export const UrgentNotices = z
  .array(
    object({
      id: Id,
      area: z.enum(["health", "vehicle"]),
      text_key: z.string().regex(/^[a-z_.]{1,100}$/),
      record_id: Id.describe("What GET /events/{id} opens"),
      issued_at: Instant.nullable(),
      recorded_at: Instant,
    }),
  )
  .min(1)
  .optional()
  .describe("The newest first. Left out when there is none that the caller may see");
export const SaidWaiting = object({
  present: z.boolean(),
  address: z
    .string()
    .regex(/^\/[A-Za-z0-9/_-]{1,200}$/)
    .nullable()
    .describe("The page of Aidar on which it waits"),
})
  .optional()
  .describe("Something said about how a person feels waits for this account. Stands directly after the urgent notices");
