// The one Inbox (API contract 05B and 07, Data Design 08, A file that waits in a general Inbox). A file comes from the
// browser or lies in the drive, an AI client reads it with its own connector, and a person answers what nobody else can.
// Owned by the thread for phone, recovery and health.
import * as z from "zod";
import {
  freeText,
  Id,
  Instant,
  Label,
  LocalDate,
  object,
  PAGE_SIZE,
  Reference,
  RequestKey,
  Total,
  Version,
} from "../base.ts";
import { Locator, PolicyRenewal, UrgentMark } from "../core/schemas.ts";

export const INBOX_STATES = ["received", "processing", "needs_answer", "partly_read", "failed", "complete"] as const;
export const InboxGroup = z.enum(["open", "recent"]).describe("recent: what ended in the period of period_counts");
const Destination = z.enum(["personal", "vehicle", "health"]);

// What a file ended as. The record opens with GET /events/{id} when it is an event.
const FiledAs = object({
  kind: z.enum(["document", "event"]),
  id: Id,
});
const Question = z.discriminatedUnion("kind", [
  object({
    kind: z.literal("whose"),
    named_by: Label.nullable().describe("The AI client that named the file. Null when a reading found it about health"),
    named_at: Instant.nullable(),
  }),
  object({
    kind: z.literal("moved"),
    to_folder: Label,
    to_person: Id.describe("The person of the health folder in which the file lies now"),
  }),
  object({ kind: z.literal("original") }).describe("A file that Aidar or an assistant made. Is it an original?"),
]);
const InboxItem = object({
  intake_id: Id,
  row_version: Version,
  name: Label,
  folder_binding_id: Id.nullable().describe("Null for a named file that lies in no destination"),
  destination: Destination.nullable(),
  person: Id.nullable().describe("The person whose health it concerns"),
  unsorted: z.boolean().describe("Nobody has said yet whose it is"),
  private: z.boolean().describe("Only the caller sees it, because it lies in a source of the caller and is unsorted"),
  state: z.enum(INBOX_STATES),
  held_reason: z
    .string()
    .regex(/^[a-z_]{1,64}$/)
    .nullable(),
  next_step: z
    .enum(["ask_assistant", "wait", "answer", "read_rest", "open_file", "source", "none"])
    .describe("source: the source has to be connected or allowed again first"),
  question: Question.nullable(),
  evidence: Id.nullable().describe("Opens the file at the provider. Null while it cannot be opened"),
  revision: Version,
  duplicate_of: object({ intake_id: Id, name: Label })
    .nullable()
    .describe("The same content came before. Null also when the caller may not see the other file"),
  filed_as: FiledAs.nullable(),
  received_at: Instant,
});
const Check = object({
  at: Instant,
  outcome: z.enum(["completed", "partial", "failed"]),
  new_files: Total,
});
export const InboxFolder = object({
  folder_binding_id: Id.describe("POST /uploads and the check take it"),
  row_version: Version,
  label: Label.nullable().describe("Only for the owner of the source, as is the next field"),
  source_alias: Label.nullable(),
  provider: z.string().regex(/^[a-z_]{1,64}$/),
  destination: Destination,
  person: Id.nullable(),
  state: z.enum(["active", "paused", "suspended", "unverified"]),
  stopped_by: z.enum(["root_gone", "excluded", "incomplete_ancestry", "unknown_location"]).nullable(),
  unverified_since: Instant.nullable().describe("Null while the folder was read as planned"),
  last_check: Check.nullable(),
  upload: z
    .enum(["available", "provider", "not_proven", "stopped", "paused", "no_health_right"])
    .describe(
      "Whether a file can be sent there now, or why not. provider: not a Google Drive, or another person's source. not_proven: this way is not proven at the real provider yet",
    ),
  open_uploads: Total.describe("Own uploads that are still open"),
});
export const Inbox = object({
  group: InboxGroup,
  items: z.array(InboxItem).max(PAGE_SIZE).describe("The one that waits longest first. In recent the newest first"),
  period_counts: object({
    from: LocalDate,
    to: LocalDate,
    counts: object(
      Object.fromEntries(INBOX_STATES.map((state) => [state, Total])) as Record<
        (typeof INBOX_STATES)[number],
        typeof Total
      >,
    ),
  }).describe("Files that came in these days, by their state now. Files that the caller may not see are in no number"),
  bindings: z.array(InboxFolder),
});

const expected_version = Version.describe("The version that the page showed");
export const IntakeDecisionInput = z
  .discriminatedUnion("answer", [
    object({
      answer: z.literal("sort"),
      expected_version,
      subject: Id.optional().describe("Whose it is"),
      health: z.boolean().optional().describe("Whether it concerns the health of that person"),
    }).describe("Both parts are needed. INVALID with owner_needed while one is missing"),
    object({ answer: z.literal("not_to_read"), expected_version }),
    object({ answer: z.literal("original"), expected_version }),
  ])
  .describe(
    "health true needs both health rights for that person, and every answer for the person whom the file concerns now",
  );
export const IntakeReceipt = object({
  receipt_id: Id,
  committed_at: Instant,
  intake_id: Id,
  row_version: Version,
  disposition: z.enum(["sorted", "not_to_read", "original"]),
  state: z.enum(INBOX_STATES),
  concerns_health_of: Id.nullable(),
});
export const InboxCheck = object({
  receipt_id: Id,
  committed_at: Instant,
  folder_binding_id: Id,
  outcome: z
    .enum(["completed", "partial", "failed", "running"])
    .describe("running: another reading of this folder is at work, so nothing was started"),
  new_files: Total,
});

// The AI client (API contract 07, One named original)
const Lease = z
  .string()
  .regex(/^[0-9a-f]{64}$/)
  .describe("Shown once. submit_findings needs it");
const which = {
  destination: Id.describe("A destination of get_context: the file that waits longest there").optional(),
  intake_id: Id.optional(),
  provider_ref: Reference.optional(),
  name: freeText(200).describe("The name of one file that Aidar knows already").optional(),
};
export const ClaimIntakeInput = object({ request_key: RequestKey, ...which })
  .refine((input) => Object.keys(which).filter((key) => key in input).length === 1, "exactly one way to name the file")
  .meta({
    minProperties: 2,
    maxProperties: 2,
    description: "Exactly one of destination, intake_id, provider_ref and name",
  });
const claimed = { receipt_id: Id, committed_at: Instant, intake_id: Id };
export const IntakeClaim = z.discriminatedUnion("disposition", [
  object({
    ...claimed,
    disposition: z.literal("leased"),
    lease: Lease,
    lease_generation: z.int().min(1).describe("Part of the request key of submit_findings"),
    lease_until: Instant,
    expected_revision: Id.describe("The revision to read. The findings name it again"),
    source_id: Id.describe("The account that holds the file"),
    provider_ref: Reference.describe("Open the file with it in your own connector"),
    name: Label.optional().describe("Only for a client that may read the health of the person, as is folder"),
    folder: Label.nullable().optional(),
    filed_as: Id.nullable().describe("The record of an earlier revision, when this client may read it"),
  }),
  object({
    ...claimed,
    disposition: z.literal("held"),
    reason: z.enum([
      "owner_needed",
      "archive",
      "generated_file",
      "source_unavailable",
      "cannot_read",
      "no_health_right",
    ]),
    address: z
      .string()
      .regex(/^\/[a-z]/)
      .max(300)
      .describe("Where the person answers in Aidar"),
  }),
]);
export const NoIntake = object({
  intake_id: Id.nullable(),
  because: z
    .enum(["nothing_waits", "already_filed", "being_read", "closed"])
    .describe(
      "being_read: another reading has it now. closed: there is nothing to record from it, or a person said not to read it",
    ),
  filed_as: Id.nullable().describe("The record, when this client may read it"),
}).describe("There is nothing to read. No lease was given");

const Document = object({
  title: freeText(200).describe("What the document is, in a few words. No text of it"),
  domain: z.enum([
    ...(["banking_tax", "vehicle", "shopping", "housing_utility", "child_education", "health", "family"] as const),
    ...(["personal", "travel", "work", "company", "legal_immigration"] as const),
  ]),
  on: LocalDate.nullable().describe("The date that the document itself carries"),
  precision: z.enum(["year", "month", "day"]).nullable(),
}).refine((document) => (document.on === null) === (document.precision === null), "a date has a precision");
const urgent_mark = UrgentMark.optional();
const Finding = z.discriminatedUnion("kind", [
  object({ kind: z.literal("document"), locator: Locator, document: Document, urgent_mark }),
  object({ kind: z.literal("event"), locator: Locator, event: PolicyRenewal, urgent_mark }),
  object({ kind: z.literal("urgent_mark"), urgent_mark: UrgentMark }).describe(
    "A mark of the source itself, also when nothing else of the page can be read",
  ),
]);
const Pages = object({
  total: z
    .int()
    .min(1)
    .nullable()
    .describe("A file without pages has one. Null when it is not known, and then the file waits"),
  read: Total,
}).refine(({ total, read }) => total === null || read <= total, "more pages read than there are");
export const SubmitFindingsInput = object({
  request_key: RequestKey,
  intake_id: Id,
  lease: Lease,
  expected_revision: Id,
  pages: Pages,
  findings: z
    .array(Finding)
    .max(20)
    .refine((all) => all.filter(({ kind }) => kind === "document").length <= 1, "one document at most")
    .describe("Empty when the file says nothing to record. One document at most"),
  health_found: z
    .boolean()
    .optional()
    .describe(
      "The file is about the health of a person. Send it also when you have no access to health. Facts about health go through submit_health_revision only",
    ),
  cannot_read: z
    .enum(["protected", "damaged", "unsupported", "no_access"])
    .optional()
    .describe("Nothing could be read, and why. Then pages.read is 0 and findings is empty"),
})
  .refine(
    ({ cannot_read, findings, pages }) => cannot_read === undefined || (findings.length === 0 && pages.read === 0),
    { path: ["cannot_read"], error: "something was read" },
  )
  .describe("Typed fields only. Never the text of the file");
export const FindingsReceipt = object({
  receipt_id: Id,
  committed_at: Instant,
  intake_id: Id,
  row_version: Version,
  disposition: z
    .enum(["filed", "nothing_to_record", "held"])
    .describe("held: the file waits. A finding can wait by itself while the file is filed"),
  reason: z
    .enum(["pages_missing", "cannot_read", "no_health_right", "owner_needed", "source_unavailable"])
    .optional()
    .describe("Only with held"),
  results: z
    .array(
      object({
        kind: z.enum(["document", "event", "urgent_mark"]),
        disposition: z.enum(["filed", "created", "revised", "unchanged", "noted", "held"]),
        id: Id.nullable(),
        reason: z
          .string()
          .regex(/^[a-z_]{1,64}$/)
          .optional(),
        notice_id: Id.optional(),
      }),
    )
    .max(40)
    .describe("In the order of the findings. A mark has a line of its own before its finding"),
});

export const inboxSchemas = {
  ClaimIntakeInput,
  FindingsReceipt,
  Inbox,
  InboxCheck,
  InboxGroup,
  IntakeClaim,
  IntakeDecisionInput,
  IntakeReceipt,
  NoIntake,
  SubmitFindingsInput,
};
