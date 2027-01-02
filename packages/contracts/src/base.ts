// What every shape of the contract is made of: values, counts, coverage and the envelopes. The shapes themselves are in
// one folder for each development thread: core, knowledge and phone. Every object is closed: an unknown property is
// refused.
import * as z from "zod";
import { type MessageKey, messageKeys } from "./messages.ts";
import { errorCodes } from "./outcomes.ts";

export const CONTRACT = "aidar.v1";
export const PAGE_SIZE = 50;
export const BODY_LIMIT_BYTES = 64 * 1024;
export const BATCH_ITEMS = 200;

// The Workers runtime forbids code generation, so zod must not try it.
z.config({ jitless: true });
export const object = z.strictObject;
export const contract = z.literal(CONTRACT);

// Common values
export const Id = z
  .string()
  .regex(/^[A-Za-z0-9_.:~-]{1,200}$/)
  .describe("Opaque reference");
/** A reference in the form in which Aidar stores it: as the provider gives it. None uses a tilde, and the first operator
 * packs wrote one for the equals sign of Outlook. */
export const Reference = z
  .string()
  .regex(/^[A-Za-z0-9._=+/@:~-]{1,200}$/)
  .overwrite((ref) => ref.replaceAll("~", "="))
  .describe("A reference as the provider gives it");
export const RequestKey = z
  .string()
  .regex(/^[\x21-\x7e]{1,200}$/)
  .describe("Idempotency key chosen by the caller");
export const Instant = z.iso.datetime({ offset: true });
export const LocalDate = z.iso.date();
export const LocalTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const Decimal = z
  .string()
  .regex(/^-?\d{1,18}(\.\d{1,9})?$/)
  .describe("Decimal number as text");
/** How a text comes into being: free words, in which a long number is masked before anything is stored (masking.ts), or a
 * typed value, which stays as it is. Each text of an input without a pattern or a format needs one of the two marks. */
export const textKind = z.registry<{ kind: "free" | "typed" }>();
export const freeText = (max: number) => z.string().min(1).max(max).register(textKind, { kind: "free" });
export const typedText = (max: number) => z.string().min(1).max(max).register(textKind, { kind: "typed" });
export const Text = freeText(500);
export const Label = freeText(200);
export const Zone = z
  .string()
  .regex(/^[A-Za-z0-9_+/-]{1,64}$/)
  .describe("IANA time zone");
export const Locale = z.string().regex(/^[a-z]{2,3}(-[A-Z][a-z]{3})?(-[A-Z]{2})?$/);
export const Version = z.int().min(1);
export const Total = z.int().min(0);
export const Money = object({ amount: Decimal, currency: z.string().regex(/^[A-Z]{3}$/) });
export const Cursor = typedText(2000);
export const Provider = z.enum(["google", "microsoft"]);

/** The text of a record, or the neutral words in its place */
export const Title = z.union([object({ text: Text }), object({ neutral_key: z.string().regex(/^[a-z_.]{1,100}$/) })]);
/** A record that may be the same as the one that is entered or changed */
export const Similar = object({
  kind: z.string().regex(/^[a-z_]{1,64}$/),
  id: Id,
  title: Title,
  date: LocalDate.nullable(),
  amount: Money.nullable(),
  evidence: z.enum(["document", "statement", "none"]).describe("What supports it"),
});

// Counts and coverage (section 05B, A2)
export const gapRefs = z.array(Id);
export const Count = z.union([
  object({ value: Total, verified: z.literal(true), gap_refs: gapRefs.max(0) }),
  object({ value: z.null(), verified: z.literal(false), gap_refs: gapRefs.min(1) }),
  object({
    value: z.int().min(1),
    verified: z.literal(false),
    at_least: z.literal(true).describe("The value is a lower bound"),
    gap_refs: gapRefs.min(1),
  }),
]);
export const CoverageGap = object({
  ref: Id,
  source_alias: Label,
  state: z.enum(["disconnected", "expired", "paused", "not_permitted", "delayed", "never_checked"]),
  unverified_since: Instant.nullable(),
  affects: z.array(z.string().regex(/^[a-z_]{1,64}$/)).min(1),
});
export const sourceNumbers = {
  sources_verified: Total.optional(),
  sources_total: Total.optional().describe("Sources the caller may know of"),
  event_only: z.array(object({ source_alias: Label, last_event_at: Instant.nullable() })).optional(),
};
export const Coverage = z.union([
  object({ complete: z.literal(true), gaps: z.array(CoverageGap).max(0), ...sourceNumbers }),
  object({ complete: z.literal(false), gaps: z.array(CoverageGap).min(1), ...sourceNumbers }),
]);

export const FolderClass = z.enum([
  "inbox",
  "sent",
  "junk",
  "drafts",
  "archive",
  "other",
  "calendar",
  "tasks",
  "drive_inbox",
  "drive_knowledge",
]);

// Messages of a source that is read one by one, and the request of a reading on request
export const Attempt = z.int().min(1).max(10_000);
export const OpenMessages = object({
  total: Total,
  messages: z
    .array(object({ message_ref: Reference, first_seen: Instant, last_attempt_at: Instant, next_attempt: Attempt }))
    .max(50)
    .describe("The one that waited longest first"),
})
  .nullable()
  .describe("Messages to read again. Null for a source that is read in ranges");
export const ReadRequestId = Id.optional().describe(
  "In a reading on request: the request that this run has claimed. Left out in every other run",
);

// Envelopes
export const envelope = <Data extends z.ZodType>(data: Data) =>
  object({
    contract,
    code: z.literal("OK"),
    as_of: Instant,
    snapshot: Id.nullable(),
    change_seq: Total,
    valid_until: Instant.nullable(),
    coverage: Coverage,
    data,
    next_cursor: Cursor.nullable(),
  });
export const Envelope = envelope(object({})).describe("The frame of every read, here without data");

const Path = z.array(z.union([z.string().max(100), z.int().min(0)])).max(20);
export const Issue = object({
  path: Path,
  reason: z.enum(messageKeys.filter((k) => k.startsWith("issue.")) as [MessageKey, ...MessageKey[]]),
});
export const ClaimState = z.enum(["proposed", "confirmed", "disputed", "declined", "superseded"]);
export const EventState = z.enum(["proposed", "awaiting_decision"]);
export const ExceptionState = z.enum(["open", "resolved"]);
export const ItemState = z.enum(["open", "waiting", "done", "cancelled", "withdrawn"]);
export const ProposalState = z.enum(["proposed", "approved", "rejected", "declined", "dropped", "withdrawn", "closed"]);
export const RuleStatus = z.enum(["active", "proposed", "paused", "ended"]);
export const Disposition = z.enum(["accept", "correct", "defer", "reject", "undo"]);
export const editable = {
  due: LocalDate.nullable().optional(),
  next_reminder: LocalDate.nullable().optional(),
  state: EventState.optional(),
};
export const ErrorResult = z.union([
  object({
    contract,
    code: z.enum(errorCodes.filter((c) => c !== "STALE_VERSION") as [string, ...string[]]),
    message_key: z.enum(messageKeys.filter((k) => k.startsWith("code.")) as [MessageKey, ...MessageKey[]]),
    issues: z.array(Issue).max(20).optional(),
    candidates: z
      .array(object({ intake_id: Id.nullable(), provider_ref: Reference, name: Label, folder_class: FolderClass }))
      .max(5)
      .optional()
      .describe("The files that carry the name that was given. Ask the person which one"),
    not_every_source_read: z
      .literal(true)
      .optional()
      .describe("A folder of this account cannot be read by Aidar now. It does not say that the file lies there"),
    retry_after_seconds: z.int().min(1).optional(),
  }),
  object({
    contract,
    code: z.literal("STALE_VERSION"),
    message_key: z.literal("code.STALE_VERSION"),
    current: object({
      row_version: Version,
      fields: object({
        ...editable,
        state: z.union([EventState, ClaimState, ExceptionState, RuleStatus, ItemState, ProposalState]).optional(),
        words: Text.optional().describe("The words of a rule"),
        reason: z
          .string()
          .regex(/^[a-z_]{1,64}$/)
          .nullable()
          .optional()
          .describe("Why a line of the exceptions was closed: a reason of closeException, or one of Aidar itself"),
        note: Text.nullable().optional(),
        disposition: Disposition.nullable().optional().describe("The last answer to a claim, and when it was given"),
        decided_at: Instant.nullable().optional(),
        fact_version: Id.nullable().optional(),
        fact_value: Text.nullable().optional(),
        client: Id.nullable().optional(),
        on: z.boolean().optional().describe("How the switch of a client stands"),
        amounts: z
          .array(
            object({
              evidence: Id.nullable(),
              amount: Decimal,
              currency: z.string().regex(/^[A-Z]{3}$/),
              state: z.enum(["current", "waiting"]),
            }),
          )
          .max(50)
          .optional()
          .describe("The amounts of an event as they are now"),
        similar: z
          .array(Similar)
          .max(5)
          .optional()
          .describe("Records that may be the same and that the screen did not name. Nothing was saved"),
        because: z
          .enum([
            "newer_revision",
            "dropped",
            "record_changed",
            "event_changed",
            "similar_exists",
            "text_needed",
            "open_items",
          ])
          .optional()
          .describe("Why a decision on a proposal was refused. text_needed: it became private after the text was made"),
        revision: Version.optional().describe("The present revision of the proposal"),
        items: z.array(Version).max(200).optional().describe("The numbers of the items of a list that are out of date"),
        open_items: z
          .array(object({ id: Id, title: Title, due: LocalDate.nullable() }))
          .max(200)
          .optional()
          .describe("The open items of a case as they are now"),
        open_item: object({ id: Id, title: Title })
          .optional()
          .describe("Another item of this event is open, so the closed one cannot be opened again"),
      }),
    }).describe("Present values of the refused fields, read under the caller's own rights"),
  }),
]);

export const Readback = z.union([
  object({ tool: z.literal("get_event"), arguments: object({ event_id: Id }) }),
  object({ tool: z.literal("get_receipt"), arguments: object({ lookup: object({ receipt_id: Id }) }) }),
  object({
    tool: z.literal("search_records"),
    arguments: object({ filter: object({ kind: z.literal("brief"), date: LocalDate }) }),
  }),
]);
const masked = z
  .array(Path)
  .min(1)
  .max(2000)
  .optional()
  .describe("The free texts of this request in which Aidar masked a long number. That is no failed readback");
export const written = <Data extends z.ZodType, R extends z.ZodType>(data: Data, readback: R) =>
  object({ contract, code: z.enum(["COMMITTED", "REPLAY", "HELD"]), data, readback, masked });
export const accepted = <Data extends z.ZodType, R extends z.ZodType>(data: Data, readback: R) =>
  object({ contract, code: z.enum(["ACCEPTED", "REPLAY"]), data, readback, masked });

// Where a statement comes from
export const Support = z.union([
  object({
    evidence: Id,
    kind: z.enum(["item_revision", "mail_reference", "meeting_note_revision", "user_statement", "operator_readback"]),
    locator: Id.nullable(),
  }),
  object({ decision: Id }),
]);

// A sentence as a key of the dictionary with its values
export const Phrase = object({
  key: z.string().regex(/^[a-z_.]{1,100}$/),
  params: z.record(z.string(), z.string()).optional(),
});
