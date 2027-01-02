// The records that a person enters or states (section 05C, Data Design 09, Records that a person enters). One shape for
// each kind serves the sheet, the proposal of an AI client and its correction. Owned by the core thread.
import * as z from "zod";
import {
  Decimal,
  editable,
  freeText,
  Id,
  Instant,
  Label,
  LocalDate,
  Money,
  object,
  Similar,
  Text,
  Title,
  Total,
  typedText,
  Version,
} from "../base.ts";
import { Service, Word } from "./parts.ts";
import { DateType, EndedChange, Repeat } from "./work.ts";

export const CASE_PARTS = ["timeline", "decision", "obstacle", "fix", "open_question"] as const;
export const Long = freeText(2000);
const Reference = typedText(3).describe(
  "At most the last three characters of a number. A longer one is refused and never stored",
);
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
const freed = (kind: RecordKind) =>
  Object.fromEntries(
    Object.entries(recordFields[kind].shape as Record<string, z.ZodType>).map(([name, field]) => [name, free(field)]),
  );
/** The same fields, each of them free to be left out, and null where a field can be emptied */
export const changedFields = (kind: RecordKind): z.ZodType => {
  return object(freed(kind))
    .refine((c) => Object.keys(c).length > 0, "at least one field")
    .meta({ minProperties: 1 });
};

/** The value of one field as a page shows it, whatever the kind of the record */
export const FieldValue = z.union([
  object({ text: Long }),
  object({ word: Word.describe("A fixed word, such as a type, a category or a state") }),
  object({ service: Service }),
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

/** Kinds whose next version is written by one route. An open item and a case have a route of their own */
export const VERSIONED_KINDS = [
  "event",
  "expense",
  "odometer",
  "points_balance",
  "membership",
  "contact",
  "contract",
  "invoice",
  "vehicle",
  "trip_purpose",
] as const;
export const RecordKindName = z.enum(VERSIONED_KINDS);
export const MARKED_KINDS = [...VERSIONED_KINDS, "deadline", "case", "case_experience"] as const;
export const MarkedKind = z.enum(MARKED_KINDS);

const similar_seen = z.array(Id).max(5).optional().describe("The similar records that the page showed");
const concerns_health_of = Id.optional().describe("The person whose health it concerns. Needs both rights for them");
const typed = <More extends z.ZodRawShape>(more: More) => {
  const ofKind = (kind: RecordKind) =>
    object({ kind: z.literal(kind), fields: recordFields[kind] as z.ZodType, concerns_health_of, ...more });
  type One = ReturnType<typeof ofKind>;
  return RECORD_KINDS.map(ofKind) as [One, ...One[]];
};
export const FindSimilarInput = z.discriminatedUnion("kind", typed({}));
export const SimilarRecords = object({ similar: z.array(Similar).max(5) });
export const CreateRecordInput = z.discriminatedUnion(
  "kind",
  typed({
    similar_seen,
    link_to: Id.optional().describe("One of them: the statement is added there and no second record is made"),
  }),
);
export const CHOICE_KINDS = ["vehicle", "contract", "case", "trip"] as const;
export const FindRecordChoicesInput = object({
  kind: z.enum(CHOICE_KINDS),
  search: typedText(100).optional().describe("Words of the title. Without them the newest ones come"),
});
export const RecordChoices = object({
  choices: z
    .array(
      object({
        kind: z.enum(CHOICE_KINDS),
        id: Id,
        title: Title,
        state: z.enum(["open", "closed"]).describe("closed: a case that is closed, or a contract whose end has passed"),
        date: LocalDate.nullable().describe("The start of a contract or a trip, the opening of a case"),
        about_health: z.boolean(),
      }),
    )
    .max(50)
    .describe("The open ones first, then the newest"),
  more: z.boolean().describe("There are more. A search makes the list shorter"),
});
const expected_version = Version.describe("The version that the page showed");
const ofKind = (kind: RecordKind) => object({ kind: z.literal(kind), fields: changedFields(kind) });
const correctable = VERSIONED_KINDS.filter((kind) => kind !== "event").map(ofKind) as [
  ReturnType<typeof ofKind>,
  ...ReturnType<typeof ofKind>[],
];
export const ChangeRecordInput = z
  .discriminatedUnion("action", [
    object({
      action: z.literal("correct"),
      expected_version,
      changes: z.discriminatedUnion("kind", correctable),
      similar_seen,
      reason: Text.optional(),
    }),
    object({ action: z.literal("withdraw"), expected_version, reason: Text }),
    object({ action: z.literal("confirm"), expected_version }),
  ])
  .describe("confirm makes an entry that was said in an AI client the own one of the person. It changes no value");
export const PatchEventInput = object({
  reason: Text,
  changes: object({ ...editable, ...freed("event") })
    .refine((c) => Object.keys(c).length > 0, "at least one field")
    .meta({ minProperties: 1 })
    .describe(
      "due, next_reminder and state belong to an event that a source made, the other fields to an entry of a person and to a case",
    ),
  similar_seen,
});
export const CorrectionReceipt = object({
  receipt_id: Id,
  event_id: Id,
  row_version: Version,
  disposition: z.enum(["revised", "unchanged"]),
  due: LocalDate.nullable(),
  next_reminder: LocalDate.nullable().describe("Moving the reminder never moves the due date"),
  ended_changes: z.array(EndedChange).max(50),
  committed_at: Instant,
});
const RecordField = object({
  field: Word.describe("The name in a correction, and the key of its label"),
  value: FieldValue.nullable().describe("Null: not recorded"),
  by: z
    .enum(["person", "client", "document"])
    .nullable()
    .describe("Who said it. A document is corrected by a document only"),
  other: FieldValue.nullable().optional().describe("Another value that a statement or a document names beside it"),
});
export const RecordDetail = object({
  kind: Word,
  id: Id,
  row_version: Version,
  title: Title,
  state: z.enum(["entered", "withdrawn"]),
  fact_state: z.enum(["stated", "supported"]),
  said_through: Label.nullable().describe("The client that reported it, until the person confirms it"),
  fields: z.array(RecordField).max(40),
  similar: z.array(Similar).max(5),
  conflict: z.boolean().describe("An odometer reading that does not fit with another one. Neither counts"),
  steps: object({
    correct: z.boolean().describe("An entry of the log is corrected with PATCH /events/{id}, every other record here"),
    ...{ withdraw: z.boolean(), confirm: z.boolean() },
  }),
  versions: z
    .array(
      object({
        row_version: Version,
        action: z.enum(["entered", "linked", "corrected", "withdrawn", "confirmed"]),
        recorded_at: Instant,
        ...{ actor: z.enum(["user", "client", "job"]), self: z.boolean(), reason: Text.nullable() },
      }),
    )
    .max(50),
});
export const RecordReceipt = object({
  receipt_id: Id,
  kind: Word,
  id: Id,
  row_version: Version,
  disposition: z.enum(["created", "linked", "corrected", "withdrawn", "confirmed"]),
  differs: z.array(Word).max(40).describe("For linked: the fields in which the statement differs from the record"),
  conflict: z.boolean().describe("For an odometer reading: it does not fit with another one, and neither counts"),
  dates: z
    .array(
      object({
        ...{ id: Id, type: DateType, due: LocalDate },
        made: z
          .boolean()
          .describe("It belongs to the record. False: an open item for the same thing stood on this day already"),
      }),
    )
    .max(40)
    .describe("The open items of the dates that the record names"),
  ended_changes: z.array(EndedChange).max(50),
  committed_at: Instant,
});

const MarkedRow = object({ kind: Word, id: Id, version: Version });
export const SetHealthMarkerInput = z.discriminatedUnion("action", [
  object({ action: z.literal("set"), expected_version, subject: Id }),
  object({
    action: z.literal("clear"),
    expected_version,
    subject: Id,
    rows: z.array(MarkedRow).max(50).optional().describe("Rows of an earlier answer that are to lose the marker too"),
  }),
]);
export const HealthMarkerReceipt = object({
  receipt_id: Id,
  kind: Word,
  id: Id,
  row_version: Version,
  persons: z.array(Id).describe("Whose health the record concerns now"),
  marked: Total.describe("For set: the rows that the caller may read and that took the marker with it"),
  left: object({ total: Total, rows: z.array(object({ ...MarkedRow.shape, title: Title })).max(50) })
    .nullable()
    .describe("For clear: rows that took this person from the record and still carry them"),
  unwritten: z
    .array(object({ proposal: Id, text: Text }))
    .max(50)
    .describe("Approved changes of this record that no provider has yet, with the text that was made before"),
  committed_at: Instant,
});
