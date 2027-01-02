// The reading of a calendar (section 07, report_calendar; Data Design 08, Reading a calendar; step XO-03). An operator
// lists the whole window that get_context names, and Aidar compares the list with what it holds. Owned by the thread for
// sources and knowledge.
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
  Total,
  typedText,
  Zone,
} from "../base.ts";

export const CALENDAR_PART = 100;
export const CALENDAR_CHECK = 50;

export const CalendarWindow = object({
  kind: z.enum(["near", "full"]),
  first_day: LocalDate,
  last_day: LocalDate.describe("Read from the first minute of the first day to the last minute of this one"),
});

/** Which entry it is. The series and the date say which occurrence, entry_ref is the way to find it at the provider. */
const CalendarPlace = {
  entry_ref: Reference.describe("The reference that the provider gives this entry or this occurrence itself"),
  series_ref: Reference.nullable().describe("The reference of the series. Null for an entry that does not repeat"),
};
export const CalendarEntry = object({
  ...CalendarPlace,
  original_start: z
    .union([object({ at: Instant, zone: Zone }), object({ day: LocalDate })])
    .nullable()
    .describe(
      "Where this occurrence stood in the pattern of its series, also after it was moved. Null without a series",
    ),
  time: z.union([
    object({ start: Instant, end: Instant, zone: Zone }),
    object({
      first_day: LocalDate,
      last_day: LocalDate.describe("The last day itself. Some providers give the day after it"),
    }).describe("An entry of whole days"),
  ]),
  title: freeText(300).nullable().describe("As it stands. Null when the entry has none"),
  place: freeText(200).nullable(),
  status: z.enum(["confirmed", "tentative", "cancelled"]),
  availability: z.enum(["busy", "free"]),
  response: z.enum(["accepted", "declined", "tentative", "not_answered", "own"]),
  organized_by_other: z.boolean(),
  other_people: z.boolean().describe("Whether anybody else is in it. No name and no address"),
  about_health: z.enum(["yes", "no", "not_said"]).describe("By the title and the place alone"),
  link: typedText(2000).nullable().describe("The address of the entry at the provider, when the provider gives one"),
}).describe("No description, no guests and no dial-in data");

export const ReportCalendarInput = object({
  request_key: RequestKey,
  binding: Id.describe("The calendar in get_context"),
  list_ref: Reference.describe("The reference of this calendar at the provider"),
  list_name: Label.describe("Its name at the provider"),
  slot: object({ local_date: LocalDate, local_time: LocalTime }),
  report: z.union([
    object({
      mode: z.literal("list"),
      window: CalendarWindow.describe("calendar_window of get_context, as it is"),
      read_started_at: Instant.describe("When the reading of this list began. The same in every part"),
      part: z.int().min(1).max(100).describe("The number of this part, from 1"),
      entries: z.array(CalendarEntry).max(CALENDAR_PART),
      last: object({
        total: Total.describe("How many entries all parts hold"),
        outcome: z.enum(["completed", "partial", "failed"]),
        until_day: LocalDate.nullable().describe(
          "Only when the list ends earlier than the window: the last day that was read completely",
        ),
      })
        .nullable()
        .describe("Null in every part but the last one"),
    }),
    object({
      mode: z.literal("check"),
      read_started_at: Instant.describe("read_started_at of the list whose answer named the missing entries"),
      answers: z
        .array(
          object({
            ...CalendarPlace,
            occurrence_on: LocalDate.nullable(),
            found: z
              .union([z.literal("gone"), z.literal("cannot_read"), CalendarEntry])
              .describe(
                "gone only when the provider says that this entry does not exist or is cancelled. cannot_read after an error, and when the provider shows another entry than the asked one",
              ),
          }),
        )
        .min(1)
        .max(CALENDAR_CHECK),
    }),
  ]),
});

export const MissingEntries = object({
  total: Total,
  entries: z
    .array(
      object({
        ...CalendarPlace,
        occurrence_on: LocalDate.nullable(),
        start: z.union([Instant, LocalDate]).describe("As last read"),
      }),
    )
    .max(CALENDAR_CHECK),
});
const Position = z.int().min(1).max(CALENDAR_PART);
const Held = z.array(object({ entry: Position, reason: z.literal("no_health_right") })).max(CALENDAR_PART);
const LinksLeftOut = z.array(Position).max(CALENDAR_PART);
/** What the stored receipt of a part holds beside plain values. */
export const CalendarLists = [Held, LinksLeftOut] as const;
export const CalendarReceipt = object({
  receipt_id: Id,
  committed_at: Instant,
  new: Total,
  changed: Total,
  same: Total,
  held: Held.describe("The numbers of the entries of this part that were not stored"),
  links_left_out: LinksLeftOut.describe("Entries whose link is no address of this provider"),
  verified_through: Instant.nullable(),
  near_until: LocalDate.nullable(),
  full_until: LocalDate.nullable(),
  missing: MissingEntries.optional().describe(
    "With the last part of a complete list: entries that Aidar holds and the list does not. Look up each one by its entry_ref",
  ),
  question: z
    .literal(true)
    .optional()
    .describe("Too much would end at once. A person is asked first, and nothing was ended"),
});

export const calendarSchemas = { CalendarReceipt, ReportCalendarInput };
