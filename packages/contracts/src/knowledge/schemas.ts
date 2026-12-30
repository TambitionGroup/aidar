// Originals, the two clocks, the brief before a meeting, pages and claims. Owned by the thread for sources and knowledge.
import * as z from "zod";
import {
  ClaimState,
  Cursor,
  contract,
  Id,
  Instant,
  Label,
  LocalDate,
  Locale,
  object,
  PAGE_SIZE,
  Phrase,
  Support,
  Text,
  Total,
  Version,
} from "../base.ts";

// Originals
export const OpenOriginalFailure = object({
  contract,
  code: z.enum(["DENIED", "UNAVAILABLE"]),
  message_key: z.enum(["original.disconnected", "original.moved", "original.no_permission"]),
  reason: z.enum(["disconnected", "moved", "no_permission"]),
});

// Two clocks (sections 05 and Data Design 10)
export const HistoryRequest = object({
  entity_id: Id,
  predicate: z.string().regex(/^[a-z_]{1,64}$/),
  effective_at: Instant.optional(),
  known_at: Instant.optional(),
  locale: Locale.optional(),
  cursor: Cursor.optional(),
});
const FactValue = object({ text: Text, normalized: object({ weekday: z.int().min(1).max(7) }).nullable() });
const Effective = object({
  from: z.union([LocalDate, Instant]).nullable().describe("Null when the start is not limited"),
  to: z.union([LocalDate, Instant]).nullable(),
  precision: z.enum(["instant", "day", "month", "year"]),
});
const Known = object({ recorded_at: Instant, superseded_at: Instant.nullable() });
/** What one decision did, counted from the rows that carry its receipt. A zero is a counted zero. */
const Effects = object({
  decisions_recorded: Total,
  knowledge_versions: Total,
  proposals_created: Total,
  tasks_created: Total,
  calendar_occurrences_moved: Total,
  earlier_briefs_changed: Total,
});
export const HistoryAnswer = object({
  answer_state: z.enum(["resolved", "not_recorded", "indeterminate", "conflicting"]),
  value: FactValue.nullable().describe("Null for a fact with several values, which are in values"),
  version_id: Id.nullable(),
  effective: Effective.nullable(),
  known: Known.nullable(),
  support: z.array(Support),
  contrary: z.array(Support),
  clocks_used: object({ effective_at: Instant, known_at: Instant }),
  values: z
    .array(FactValue.extend({ version_id: Id, effective: Effective, known: Known, support: z.array(Support) }).strict())
    .optional()
    .describe("Only for a fact that can have several values at one time"),
  versions: z
    .array(
      object({
        version_id: Id,
        value: FactValue,
        holds: z.boolean().describe("False when the version says that the value no longer holds"),
        effective: Effective,
        known: Known,
        change: z.enum(["recorded", "retained", "correction", "later_change"]),
        actor: Id.nullable(),
      }),
    )
    .max(PAGE_SIZE)
    .optional()
    .describe("Every version the caller may see, newest first. A withdrawn source leaves no trace."),
  effects: z
    .array(object({ decision: Id, decided_at: Instant, counts: Effects }))
    .optional()
    .describe("For each decision among the versions of this page"),
});

// The brief before a meeting and the page of a subject (sections 05A, 05C and 05D). Computed for each request.
const Clocks = object({ effective_at: Instant, known_at: Instant });
const askedClocks = { effective_at: Instant.optional(), known_at: Instant.optional(), locale: Locale.optional() };
const Reference = object({
  kind: z.enum(["item_revision", "mail_reference", "meeting_note_revision", "user_statement", "operator_readback"]),
  evidence: Id,
  source_alias: Label.nullable(),
  revision: Version.nullable(),
  at: Instant,
}).describe("Where a statement comes from. The evidence opens the original.");
const factKey = { predicate: z.string().regex(/^[a-z_]{1,64}$/), label_key: z.string().regex(/^fact\.[a-z_]{1,64}$/) };
const Line = object({
  kind: z.enum(["decision", "obligation", "waiting", "question", "document", "claim"]),
  record_id: Id.nullable().describe("Null for a fact, which has a history, and for a document, which has an original"),
  fact: object({ entity_id: Id, ...factKey }).nullable(),
  text: Text,
  state: z.enum([
    ...(["confirmed", "disputed", "open", "waiting", "pending_approval"] as const),
    ...(["pending_review", "unresolved", "changed", "new"] as const),
  ]),
  since: LocalDate.nullable(),
  party: Label.nullable(),
  due: z.union([LocalDate, Instant]).nullable(),
  review_on: LocalDate.nullable(),
  sources: z.array(Reference),
});
const NamedPerson = object({
  entity_id: Id,
  name: Label,
  role: Label.nullable(),
  distinguishing_fact: Text.nullable().describe("What tells two people of one name apart"),
});
export const BriefRequest = object({ event_id: Id, project_id: Id.optional(), ...askedClocks });
export const MeetingBrief = object({
  occurrence: object({
    event_id: Id,
    title: Text,
    state: z.string().regex(/^[a-z_]{1,64}$/),
    starts_at: Instant,
    ends_at: Instant.nullable(),
    project: object({ entity_id: Id, name: Label }).nullable(),
  }),
  prepared_at: Instant,
  clocks_used: Clocks,
  last_meeting: object({ event_id: Id, starts_at: Instant }).nullable().describe("The occurrence before this one"),
  counts: object({
    ...{ decision: Total, obligation: Total, waiting: Total, question: Total, document: Total, people: Total },
  }).describe("Exact, also when fewer lines are listed"),
  items: z.array(Line).max(100),
  people: z.array(NamedPerson),
  coverage: z
    .array(
      object({
        kind: z.enum(["notes", "mail", "calendar", "drive"]),
        source_alias: Label,
        folder: Label.nullable(),
        state: z.enum(["verified", "partial", "unverified"]),
        first_readable_on: LocalDate.nullable().describe("Notes before this day cannot be read"),
        read_through: Instant.nullable(),
        failure: z
          .enum(["restricted_folder", "binding_changed", "outside_window", "rate_limited", "folder_filter_unavailable"])
          .nullable()
          .describe("Never with a title or a count of what was not read"),
      }),
    )
    .describe("What was read. What is missing here is unknown, not none."),
  suggestions: z
    .array(object({ record_id: Id, text: Phrase, reason: Phrase }))
    .max(5)
    .describe("Made by a rule, never a fact"),
});
export const PageRequest = object({ entity_id: Id, ...askedClocks });
export const WikiPage = object({
  subject: object({ entity_id: Id, kind: z.string().regex(/^[a-z_]{1,64}$/), name: Label, aliases: z.array(Label) }),
  clocks_used: Clocks,
  evidence_through: Instant.nullable().describe("The latest source of anything on the page"),
  statements: z.array(
    object({
      ...factKey,
      value: FactValue,
      effective: Effective,
      known: Known,
      version_id: Id,
      label: z.enum(["source_confirmed", "disputed"]),
      current: FactValue.nullable().describe("The value today, beside the one at the chosen clocks"),
      decided_at: Instant.nullable(),
      sources: z.array(Reference),
    }),
  ),
  what_changed: object({
    ...factKey,
    before: FactValue.nullable(),
    after: FactValue,
    change: z.enum(["correction", "later_change"]),
    decided_at: Instant,
    effective_from: LocalDate.nullable(),
  })
    .nullable()
    .describe("The latest decision that still has its source"),
  items: z.array(Line).max(200),
  proposals: z.array(object({ proposal_id: Id, title: Text, state: z.literal("proposed"), proposed_at: Instant })),
  upcoming: object({ event_id: Id, title: Text, starts_at: Instant }).nullable(),
  people: z.array(NamedPerson),
});

// Claims of a meeting note (sections 05B and 05C, Data Design 09)
const Disposition = z.enum(["accept", "correct", "defer", "reject", "undo"]);
const CorrectedClaim = object({
  value: Text.optional().describe("The value of a decision"),
  statement: Text.optional(),
  owner: Label.nullable().optional(),
  due_on: LocalDate.nullable().optional(),
});
const Became = object({
  kind: z.enum(["edge", "event", "deadline", "proposal"]),
  id: Id,
  version: z.union([Version, Id]),
});
export const Claims = object({
  claims: z
    .array(
      object({
        claim_id: Id,
        kind: z.enum(["decision", "action", "question"]),
        text: Text,
        owner: Label.nullable(),
        due_on: LocalDate.nullable(),
        value: Text.nullable().describe("The value that a decision names"),
        effective_on: LocalDate.nullable(),
        state: ClaimState,
        row_version: Version,
        review_on: LocalDate.nullable(),
        undo_available: z.boolean(),
        latest: object({
          disposition: Disposition,
          decided_at: Instant,
          corrected: CorrectedClaim.nullable(),
        }).nullable(),
        became: Became.nullable(),
        confirmed: object({ version_id: Id, value: FactValue, effective: Effective })
          .nullable()
          .describe("The confirmed state beside a changed claim. Its version is the expected_fact_version."),
        fact: object({ entity_id: Id, ...factKey })
          .nullable()
          .describe("The fact that a decision is about. It leads to the history."),
        note: object({ revision_id: Id, revision_no: Version, observed_at: Instant, evidence: Id }),
        locator: object({ id: Id, position: Label.nullable() }).nullable(),
        meeting: object({ event_id: Id, title: Text, starts_at: Instant.nullable() }).nullable(),
      }),
    )
    .max(PAGE_SIZE),
});
export const ReviewClaimInput = object({
  claim_id: Id,
  expected_version: Version,
  disposition: Disposition,
  corrected: CorrectedClaim.optional(),
  change_kind: z
    .enum(["correction", "later_change"])
    .optional()
    .describe("Required to confirm a decision: it was so before, or it changes from then on"),
  effective_on: LocalDate.optional(),
  expected_fact_version: Id.nullable().optional().describe("The confirmed version that the person saw, or null"),
  review_on: LocalDate.optional(),
  reason: Text.optional(),
});
export const ClaimReceipt = object({
  receipt_id: Id,
  committed_at: Instant,
  claim_id: Id,
  note_revision_id: Id,
  state: ClaimState,
  row_version: Version,
  review_on: LocalDate.nullable(),
  undo_available: z.boolean(),
  became: Became.nullable(),
  effects: Effects,
});

/** The shapes of this folder that have a name in the contract. */
export const knowledgeSchemas = {
  BriefRequest,
  ClaimReceipt,
  Claims,
  HistoryAnswer,
  HistoryRequest,
  MeetingBrief,
  OpenOriginalFailure,
  PageRequest,
  ReviewClaimInput,
  WikiPage,
};
