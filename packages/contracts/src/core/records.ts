// The records that a person enters or states (section 05C, Data Design 09, Records that a person enters). One shape for
// each kind serves the sheet, the proposal of an AI client and its correction. Owned by the core thread.
import * as z from "zod";
import { Decimal, Id, Instant, Label, LocalDate, Money, object, Text, Title } from "../base.ts";
import { Service, Word } from "./parts.ts";
import { DateType, Repeat } from "./work.ts";

export const CASE_PARTS = ["timeline", "decision", "obstacle", "fix", "open_question"] as const;
const Long = z.string().min(1).max(2000);
const Reference = z
  .string()
  .min(1)
  .max(3)
  .describe("At most the last three characters of a number. A longer one is refused and never stored");
const when = z.union([LocalDate, Instant]).describe("A day, or an instant when the person said the time");
const logEntry = {
  what: Text,
  when: when.optional(),
  person: Id.optional().describe("One of the persons of the session"),
  service: Service.optional(),
  note: Text.optional(),
};
const inCase = { case: Id.optional(), case_part: z.enum(CASE_PARTS).optional().describe("Only with a case") };

/** The fields of each kind. What is not given is stored as not recorded. */
export const recordFields = {
  event: object({ ...logEntry, ...inCase }),
  decision: object({ ...logEntry, ...inCase }),
  review: object({ ...logEntry, ...inCase }),
  experience: object({ ...logEntry, ...inCase }),
  case: object(logEntry),
  case_experience: object({
    case: Id.describe("A closed case with an outcome"),
    procedure: Long.optional(),
    lead_times: Long.optional(),
    lessons: Long.optional(),
    warnings: Long.optional(),
    triggers: z
      .array(object({ words: Text, on: LocalDate.optional() }))
      .max(10)
      .optional(),
    re_verify_on: LocalDate.optional(),
  }),
  deadline: object({
    what: Text,
    type: DateType.optional(),
    due: LocalDate.optional().describe("Without it the record is an open item"),
    person: Id.optional(),
    remind_on: LocalDate.optional(),
    amount: Money.optional(),
    case: Id.optional(),
    repeats: Repeat.optional().describe("Needs a due date"),
  }),
  expense: object({
    what: Text,
    on: LocalDate,
    amount: Money.describe("What was paid"),
    tax: Decimal.optional().describe("In the currency of the amount"),
    paid_by: Label.optional(),
    service: Service.optional(),
    case: Id.optional(),
  }),
  odometer: object({ vehicle: Id, km: Decimal, on: LocalDate.describe("Not in the future") }),
  points_balance: object({
    program: Label,
    holder: Label.optional(),
    balance: Decimal,
    unit: Label,
    as_of: LocalDate,
    tier: Label.optional(),
    reference: Reference.optional(),
    expiries: z
      .array(object({ amount: Decimal, on: LocalDate }))
      .max(20)
      .optional(),
  }),
  membership: object({
    issuer: Label,
    program: Label,
    holder: Label.optional(),
    category: Label.optional().describe(
      "The eight values of VOC-21 come with the transfer of the register, so no list stands here",
    ),
    tier: Label.optional(),
    fee: Money.optional(),
    renews_on: LocalDate.optional(),
    expires_on: LocalDate.optional(),
    how_to_cancel: Text.optional(),
    reference: Reference.optional(),
  }),
  contact: object({
    name: Label,
    relation: Label.optional(),
    birthday: object({
      month: z.int().min(1).max(12),
      day: z.int().min(1).max(31),
      year: z.int().min(1900).max(2200).optional(),
    }).optional(),
    keep_in_touch: z.boolean().optional(),
    telephone: Label.optional(),
    mail: Label.optional(),
  }),
  contract: object({
    counterparty: Label,
    what: Text.optional(),
    starts_on: LocalDate.optional(),
    ends_on: LocalDate.optional(),
    rate: Money.optional(),
    notice_period: Label.optional(),
    signed: z.enum(["yes", "no", "not_said"]).optional(),
  }),
  invoice: object({
    counterparty: Label,
    number: Label.optional(),
    issued_on: LocalDate,
    due_on: LocalDate.optional(),
    amount: Money,
    tax: Decimal.optional().describe("The tax that was charged, in the currency of the amount"),
    contract: Id.optional(),
  }),
  vehicle: object({
    make: Label,
    model: Label,
    year: z.int().min(1900).max(2200).optional(),
    tag: Label.optional().describe("A name of the household for it. Never a plate or an identification number"),
  }),
  trip_purpose: object({
    trip: Id.describe("A trip that Aidar holds"),
    purpose: Text,
    class: z.enum(["business_candidate", "commuting", "business_documented"]),
  }),
} as const;
export type RecordKind = keyof typeof recordFields;
export const RECORD_KINDS = Object.keys(recordFields) as [RecordKind, ...RecordKind[]];

const free = (field: z.ZodType) =>
  field instanceof z.ZodOptional ? (field.unwrap() as z.ZodType).nullable().optional() : field.optional();
/** The same fields, each of them free to be left out, and null where a field can be emptied */
export const changedFields = (kind: RecordKind): z.ZodType => {
  const shape = Object.entries(recordFields[kind].shape as Record<string, z.ZodType>);
  return object(Object.fromEntries(shape.map(([name, field]) => [name, free(field)])))
    .refine((c) => Object.keys(c).length > 0, "at least one field")
    .meta({ minProperties: 1 });
};

/** The value of one field as a page shows it, whatever the kind of the record */
export const FieldValue = z.union([
  object({ text: Long }),
  object({ word: Word.describe("A fixed word, such as a type, a category or a state") }),
  object({ on: LocalDate }),
  object({ at: Instant }),
  object({ birthday: object({ month: z.int(), day: z.int(), year: z.int().nullable() }) }),
  object({
    amount: Decimal,
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .nullable()
      .describe("Null: the currency was not said"),
  }),
  object({ number: Decimal, unit: Label.nullable() }),
  object({ yes: z.boolean() }),
  object({ repeats: Repeat }),
  object({ record: object({ kind: Word, id: Id, title: Title }) }),
  object({ rows: z.array(object({ text: Text.nullable(), amount: Decimal.nullable(), on: LocalDate.nullable() })) }),
]);
