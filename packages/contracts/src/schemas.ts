// The one source of every wire shape (Development Plan F-02). OpenAPI, JSON Schema and MCP tool schemas are generated
// from it. Every object is closed: an unknown property is refused.
import * as z from "zod";
import { type MessageKey, messageKeys } from "./messages.ts";
import { errorCodes } from "./outcomes.ts";
import { SCOPES } from "./tools.ts";

export const CONTRACT = "aidar.v1";
export const PAGE_SIZE = 50;
export const BODY_LIMIT_BYTES = 64 * 1024;
export const BATCH_ITEMS = 200;

// The Workers runtime forbids code generation, so zod must not try it.
z.config({ jitless: true });
const object = z.strictObject;
const contract = z.literal(CONTRACT);

// Common values
export const Id = z
  .string()
  .regex(/^[A-Za-z0-9_.:~-]{1,200}$/)
  .describe("Opaque reference");
export const RequestKey = z
  .string()
  .regex(/^[\x21-\x7e]{1,200}$/)
  .describe("Idempotency key chosen by the caller");
const Instant = z.iso.datetime({ offset: true });
const LocalDate = z.iso.date();
const LocalTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const Decimal = z
  .string()
  .regex(/^-?\d{1,18}(\.\d{1,9})?$/)
  .describe("Decimal number as text");
const Text = z.string().min(1).max(500);
const Label = z.string().min(1).max(200);
export const Zone = z
  .string()
  .regex(/^[A-Za-z0-9_+/-]{1,64}$/)
  .describe("IANA time zone");
export const Locale = z.string().regex(/^[a-z]{2,3}(-[A-Z][a-z]{3})?(-[A-Z]{2})?$/);
const Version = z.int().min(1);
const Total = z.int().min(0);
const Money = object({ amount: Decimal, currency: z.string().regex(/^[A-Z]{3}$/) });
export const Cursor = z.string().min(1).max(2000);
export const Provider = z.enum(["google", "microsoft"]);

// Counts and coverage (section 05B, A2)
const gapRefs = z.array(Id);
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
const sourceNumbers = {
  sources_verified: Total.optional(),
  sources_total: Total.optional().describe("Sources the caller may know of"),
  event_only: z.array(object({ source_alias: Label, last_event_at: Instant.nullable() })).optional(),
};
export const Coverage = z.union([
  object({ complete: z.literal(true), gaps: z.array(CoverageGap).max(0), ...sourceNumbers }),
  object({ complete: z.literal(false), gaps: z.array(CoverageGap).min(1), ...sourceNumbers }),
]);

const FolderClass = z.enum([
  "inbox",
  "sent",
  "junk",
  "drafts",
  "archive",
  "other",
  "calendar",
  "drive_inbox",
  "drive_knowledge",
]);

// Envelopes
const envelope = <Data extends z.ZodType>(data: Data) =>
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

const Issue = object({
  path: z.array(z.union([z.string().max(100), z.int().min(0)])).max(20),
  reason: z.enum(messageKeys.filter((k) => k.startsWith("issue.")) as [MessageKey, ...MessageKey[]]),
});
const ClaimState = z.enum(["proposed", "confirmed", "disputed", "declined", "superseded"]);
const EventState = z.enum(["proposed", "awaiting_decision"]);
const editable = {
  due: LocalDate.nullable().optional(),
  next_reminder: LocalDate.nullable().optional(),
  state: EventState.optional(),
};
export const ErrorResult = z.union([
  object({
    contract,
    code: z.enum(errorCodes.filter((c) => c !== "STALE_VERSION") as [string, ...string[]]),
    message_key: z.enum(messageKeys as [MessageKey, ...MessageKey[]]),
    issues: z.array(Issue).max(20).optional(),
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
        state: z.union([EventState, ClaimState]).optional(),
        fact_version: Id.nullable().optional(),
        fact_value: Text.nullable().optional(),
        client: Id.nullable().optional(),
      }),
    }).describe("Present values of the refused fields, read under the caller's own rights"),
  }),
]);

const Readback = z.union([
  object({ tool: z.literal("get_event"), arguments: object({ event_id: Id }) }),
  object({ tool: z.literal("get_receipt"), arguments: object({ lookup: object({ receipt_id: Id }) }) }),
]);
const written = <Data extends z.ZodType, R extends z.ZodType>(data: Data, readback: R) =>
  object({ contract, code: z.enum(["COMMITTED", "REPLAY", "HELD"]), data, readback });

// Session and identity
const Person = object({
  id: Id,
  kind: z.enum(["self", "dependent", "relative"]),
  name: Label,
  health: object({ read: z.boolean(), write: z.boolean() }).describe(
    "Two separate rights. Neither includes the other.",
  ),
});
export const Session = object({
  account_id: Id,
  display_name: Label.nullable(),
  workspace: object({ id: Id, role: z.enum(["owner", "editor", "viewer"]) }),
  subjects: z.array(Person),
  spaces: z.array(object({ id: Id, role: z.enum(["viewer", "editor"]) })),
  locale: Locale,
  zone: Zone,
  capabilities: z.record(z.string().regex(/^[a-z_.]{1,64}$/), z.enum(["available", "paused", "blocked"])),
}).describe("Carries no mail address");
// External AI clients: who asks, how that was checked, and what a person has allowed (section 06)
export const IDENTIFIED_BY = ["registered", "metadata_document", "self_registered"] as const;
const ClientIdentity = {
  name: Label,
  name_checked: z.boolean().describe("False when the name is the client's own word"),
  address: Label.nullable(),
  identified_by: z.enum(IDENTIFIED_BY),
  mark: z
    .enum(["verified", "device_only", "not_checked"])
    .describe("Speaks of the address only, never of the name or of good faith"),
};
const HealthAccess = object({ person: Id, read: z.boolean(), add: z.boolean() }).describe(
  "Reading and adding are two rights. Neither includes the other.",
);
export const WriterFunction = z
  .enum(["mail_event", "mail_slot", "morning_brief", "effects"])
  .describe("What one client at a time does for an account");
export const Clients = object({
  clients: z.array(
    object({
      id: Id,
      ...ClientIdentity,
      only_this_device: z.boolean(),
      scopes: z.array(z.string()),
      health: z.array(HealthAccess),
      connected_at: Instant,
      last_used_at: Instant.nullable(),
    }),
  ),
  writers: z
    .array(
      object({
        function: WriterFunction,
        client: Id.nullable().describe("The one client that writes. Null: nothing arrives or is carried out"),
        left_open: z.boolean().describe("The person emptied it, so no client that connects later takes it"),
        since: Instant.nullable(),
        version: z.int().min(0).describe("0 until the function had its first writer"),
        can_write: z.array(Id).describe("The connected clients whose scopes cover the function"),
      }),
    )
    .length(4),
});
export const SetWriterInput = object({
  client: Id.nullable().describe("Null leaves the function open"),
  expected_version: z.int().min(0),
});
export const WriterReceipt = object({
  receipt_id: Id,
  function: WriterFunction,
  client: Id.nullable(),
  version: Version,
  committed_at: Instant,
});
// Connecting an external AI client: the user step of the authorization profile (section 06)
const ScopeName = z.enum(SCOPES);
const SignedRequest = z.string().min(1).max(4000).describe("The signed request that /oauth/authorize handed over");
export const ConnectionRequest = object({ request: SignedRequest });
export const ConnectionOffer = z.discriminatedUnion("state", [
  object({
    state: z.literal("open"),
    client: object({ ...ClientIdentity, address_checked: z.boolean() }),
    receives_answer: object({ host: z.string().min(1).max(500), only_this_device: z.boolean() }),
    account: object({ id: Id, name: Label.nullable() }),
    scopes: z.array(
      object({
        key: ScopeName,
        health: z.boolean().describe("Off until the person switches it on"),
        always_on: z.boolean(),
      }),
    ),
    people: z.array(
      object({
        person: object({ id: Id, kind: Person.shape.kind, name: Label }),
        may_give_read: z.boolean(),
        may_give_add: z.boolean(),
      }),
    ),
    present: z.array(
      object({
        id: Id,
        connected_at: Instant,
        last_used_at: Instant.nullable(),
        scopes: z.array(z.string()),
        health: z.array(HealthAccess),
        may_carry_over: z.boolean().describe("Only then may the answer name this access as the one it replaces"),
      }),
    ),
    ends_at: Instant,
  }),
  object({ state: z.literal("answered"), answered_at: Instant, answer: z.enum(["approved", "refused"]) }),
  object({ state: z.literal("ended") }),
]);
export const ConnectionDecision = z.discriminatedUnion("decision", [
  object({
    request: SignedRequest,
    decision: z.literal("approve"),
    scopes: z
      .array(ScopeName.exclude(["aidar.health.read", "aidar.health.write"]))
      .min(1)
      .max(SCOPES.length)
      .describe("The whole access afterwards. The two health scopes follow from health."),
    health: z.array(object({ person: z.uuid(), read: z.boolean(), add: z.boolean() })).max(50),
    replaces: z.uuid().optional().describe("The present access that ends when the client connects"),
  }),
  object({ request: SignedRequest, decision: z.literal("refuse") }),
]);
export const ConnectionAnswer = object({ redirect_to: z.string().min(1).max(6000) });
export const Revoked = object({ receipt_id: Id, revoked_at: Instant });

// Home and work
export const BUCKETS = [
  "needs_attention",
  "overdue",
  "due_today",
  "waiting_on_others",
  "approval_needed",
  "active_reminders",
  "agenda_today",
  "pending_writeback",
  "processing_failures",
] as const;
const Bucket = z.enum(BUCKETS);
export const ListBucket = z.enum([...BUCKETS, "open_undated"]);
const HomeCountsShape = {
  counts: object(Object.fromEntries(BUCKETS.map((b) => [b, Count])) as Record<(typeof BUCKETS)[number], typeof Count>),
  attention_rule: z.literal("distinct_union"),
};
export const HomeCounts = object(HomeCountsShape);
const Phrase = object({
  key: z.string().regex(/^[a-z_.]{1,100}$/),
  params: z.record(z.string(), z.string()).optional(),
});
const Title = z.union([object({ text: Text }), object({ neutral_key: z.string().regex(/^[a-z_.]{1,100}$/) })]);
const Service = z.string().regex(/^SVC-(0[1-9]|1[0-3])$/);
const Action = object({ label_key: z.string().regex(/^[a-z_.]{1,100}$/), kind: z.string().regex(/^[a-z_]{1,64}$/) });
const Item = object({
  record_id: Id,
  rank: z.int().min(1),
  title: Title,
  service: Service.nullable(),
  buckets: z.array(Bucket),
  status: z.string().regex(/^[a-z_]{1,64}$/),
  deadline: z.union([LocalDate, Instant]).nullable(),
  starts_at: Instant.nullable().describe("Set on an appointment"),
  ends_at: Instant.nullable(),
  remind_on: LocalDate.nullable().describe("Day of the next active reminder"),
  reason: Phrase,
  next_action: Action.nullable(),
  secondary_action: Action.nullable(),
  evidence_count: Total,
  waiting_party: Label.nullable(),
}).describe("In the order the service computed. The screen sorts nothing.");
const Appointment = object({
  record_id: Id,
  starts_at: Instant,
  ends_at: Instant.nullable(),
  title: Title,
  source_alias: Label.nullable(),
  conflict: object({ record_id: Id, overlap_minutes: z.int().min(1) }).nullable(),
  meeting_brief_available: z.boolean(),
  verified_at: Instant.nullable().describe("How far every calendar source is verified. Null while one of them is not"),
});
/** An item that a source marked urgent and that could not be filed. It says that it exists, never what it is about. */
const UnfiledUrgent = z
  .array(
    object({
      exception_id: Id,
      row_version: Version,
      text_key: z.literal("unfiled.marked_urgent"),
      source_alias: Label,
      evidence: Id.describe("Opens the original"),
      recorded_at: Instant,
      counted_as: z.literal("processing_failure"),
    }),
  )
  .min(1)
  .optional()
  .describe("Shown before every other row, for the owner of the source only. Left out when there is none.");
export const Home = object({
  header: object({ scope_key: z.string().regex(/^[a-z_.]{1,100}$/), local_date: LocalDate, zone: Zone }),
  ...HomeCountsShape,
  unfiled_urgent: UnfiledUrgent,
  next_items: z.array(Item).max(PAGE_SIZE),
  next_appointment: Appointment.nullable().describe("Null without a later confirmed appointment today"),
});
export const Attention = object({
  bucket: ListBucket,
  counted_in_attention: z.boolean(),
  total: Total.describe("Records behind the count, with the lines of unfiled_urgent"),
  unfiled_urgent: UnfiledUrgent,
  rows: z.array(Item).max(PAGE_SIZE),
});
export const CloseExceptionInput = object({
  expected_version: Version,
  reason: z.enum(["handled_elsewhere", "not_urgent", "filed_by_hand", "not_needed"]),
  note: Text.optional(),
});
export const ExceptionReceipt = object({
  receipt_id: Id,
  exception_id: Id,
  row_version: Version,
  disposition: z.literal("closed"),
  committed_at: Instant,
});

// Evidence
const Support = z.union([
  object({
    evidence: Id,
    kind: z.enum(["item_revision", "mail_reference", "meeting_note_revision", "user_statement", "operator_readback"]),
    locator: Id.nullable(),
  }),
  object({ decision: Id }),
]);
export const OpenOriginalFailure = object({
  contract,
  code: z.enum(["DENIED", "UNAVAILABLE"]),
  message_key: z.enum(["original.disconnected", "original.moved", "original.no_permission"]),
  reason: z.enum(["disconnected", "moved", "no_permission"]),
});

// Events
const PolicyRenewal = object({
  kind: z.literal("policy_renewal"),
  instance_ref: Id.describe("The policy instance. Issuer, instance and term identify the event."),
  term_end: LocalDate,
  state: EventState,
  quote: Money.optional().describe("A quote is not a payment"),
});
export const SubmitEventInput = object({
  schema: z.literal("aidar.event.v1"),
  request_key: RequestKey,
  source: object({
    binding: Id,
    message_ref: Id,
    revision: Id,
    received_at: Instant.optional().describe(
      "When the provider received this message, as the provider states it. For mail only: Aidar knows the time of a file. " +
        "Without it another amount is held, because the later one is not known.",
    ),
  }),
  event: z.discriminatedUnion("kind", [PolicyRenewal]),
}).describe("Typed fields only. Mail text, document text and attachments are refused.");
export const EventReceipt = object({
  receipt_id: Id,
  event_id: Id.nullable(),
  row_version: Version.nullable(),
  disposition: z.enum(["created", "revised", "unchanged", "held"]),
  committed_at: Instant,
});
export const PatchEventInput = object({
  reason: Text,
  changes: object(editable)
    .refine((c) => Object.keys(c).length > 0, "at least one field")
    .meta({ minProperties: 1 }),
});
const Origin = z.enum(["original", "computed", "ai_inference", "user_correction", "decision", "verified_outcome"]);
export const EventDetail = object({
  event_id: Id,
  row_version: Version,
  kind: z.string().regex(/^[a-z_]{1,64}$/),
  service: Service.nullable(),
  title: Title,
  state: z.string().regex(/^[a-z_]{1,64}$/),
  due: LocalDate.nullable(),
  next_reminder: LocalDate.nullable(),
  facts: z.array(
    object({
      label_key: z.string().regex(/^[a-z_.]{1,100}$/),
      value: Text.nullable(),
      unit: Label.nullable(),
      origin: Origin,
      state: z.enum(["current", "replaced", "disputed", "missing"]),
      evidence: z.array(Id),
    }),
  ),
  comparison: z
    .array(
      object({
        currency: z.string().regex(/^[A-Z]{3}$/),
        lines: z.array(
          object({
            kind: z.enum(["term", "quote", "payment"]),
            amount: Decimal,
            document_date: LocalDate.nullable(),
            revision: Version.nullable(),
            evidence: Id.nullable(),
            current: z.boolean(),
          }),
        ),
        difference: object({ amount: Decimal, percent: Decimal }).nullable(),
        payment_evidence: z.enum(["present", "missing"]),
      }),
    )
    .describe("One set per currency. No difference across currencies."),
  evidence: z.array(
    object({
      id: Id,
      kind: z.string().regex(/^[a-z_]{1,64}$/),
      name: Label.nullable(),
      source_alias: Label,
      revision: Version.nullable(),
      available: z.boolean(),
    }),
  ),
  history: z.array(
    object({ row_version: Version, recorded_at: Instant, actor: z.enum(["user", "client", "job"]), change: Phrase }),
  ),
  receipt_id: Id.nullable(),
});
export const Receipt = object({
  receipt_id: Id,
  request_key: RequestKey,
  operation: z.string().regex(/^[a-z_.]{1,64}$/),
  code: z.enum(["COMMITTED", "HELD"]),
  committed_at: Instant,
  result: z
    .record(z.string(), z.union([z.string(), z.number(), z.null()]))
    .describe("Identifiers, version and disposition"),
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

// Health
export const Examination = object({
  examination_id: Id,
  facility: Label.nullable(),
  collected_at: Instant.nullable(),
  performed_on: LocalDate.nullable(),
  visit_id: Id.nullable(),
  report: object({
    report_id: Id,
    revision: Version,
    status: z.enum(["preliminary", "final", "corrected", "amended", "cancelled", "entered_in_error"]),
    revisions: z.array(
      object({ revision: Version, status: z.string().regex(/^[a-z_]{1,64}$/), issued_on: LocalDate.nullable() }),
    ),
  }),
  declared_row_count: Total.nullable(),
  total_rows: Total,
  rows: z
    .array(
      object({
        row_id: Id,
        order: z.int().min(1),
        panel: Label.nullable(),
        test: Label,
        kind: z.enum(["numeric", "limit", "qualitative", "text", "missing"]),
        value: z.string().max(4000).nullable().describe("As the laboratory printed it"),
        comparator: z.enum(["<", "<=", ">", ">="]).nullable(),
        unit: Label.nullable(),
        reference: Label.nullable(),
        source_flag: Label.nullable().describe("The flag of the laboratory. Aidar computes none."),
        missing_reason: Text.nullable(),
        corrected: z.boolean(),
        locator: Id.nullable(),
        previous: object({
          value: z.string(),
          comparator: z.string().nullable(),
          source_flag: Label.nullable(),
          collected_at: Instant,
        }).nullable(),
      }),
    )
    .max(PAGE_SIZE),
});
const Metric = z.string().regex(/^[a-z_]{1,64}$/);
export const HealthBatch = object({
  schema: z.literal("aidar.health_batch.v1"),
  request_key: RequestKey,
  window: object({ start: Instant, end: Instant, zone: Zone }),
  slot: object({ local_date: LocalDate, local_time: LocalTime }).nullable(),
  device: object({ time: Instant, lock_state: z.enum(["locked", "unlocked", "unknown"]) }),
  periods: z
    .array(
      object({
        metric: Metric,
        grain: z.enum(["hour", "day"]),
        start: z.union([LocalDate, Instant]),
        value: Decimal,
        unit: Label,
        origin: Metric,
      }),
    )
    .max(BATCH_ITEMS),
  samples: z
    .array(
      object({
        metric: Metric,
        start: Instant,
        end: Instant,
        value: Decimal,
        unit: Label,
        origin: Metric,
        sample_id: Id.nullable(),
      }),
    )
    .max(BATCH_ITEMS),
})
  .refine((b) => b.periods.length + b.samples.length <= BATCH_ITEMS, "too many items")
  .describe(
    `At most ${BATCH_ITEMS} periods and samples together. Subject and grant come from the device, never from the body.`,
  );
export const HealthBatchReceipt = object({
  receipt_id: Id,
  batch_id: Id,
  state: z.enum(["accepted", "duplicate", "held"]),
  item_count: Total,
  committed_at: Instant,
});

// Widget (section 05). Exactly these fields, without an envelope.
export const WidgetSummary = object({
  schema: z.literal(1),
  as_of: Instant,
  coverage: z.enum(["complete", "partial"]),
  brief: z.enum(["available", "pending", "missing"]),
  counts: object({
    attention: Total,
    waiting: Total,
    agenda: Total.nullable(),
    mail: Total.nullable().describe("Mail items that Aidar processed"),
    inbox: Total.nullable(),
    health_due: Total.optional().describe("Present only with the Health option on"),
  }),
  next_local_time: LocalTime.nullable(),
  theme: z.enum(["classical", "grace", "winter"]),
});

// MCP inputs and results
export const NoInput = object({});
export const ReceiptQuery = z.union([object({ request_key: RequestKey }), object({ receipt_id: Id })]);
export const GetReceiptInput = object({ lookup: ReceiptQuery });
export const GetEventInput = object({ event_id: Id });
export const Context = object({
  contract,
  actor_role: z.enum(["owner", "member"]),
  scopes: z.array(z.string()),
  subjects: z.array(Id),
  policy_digest: z.string().max(200),
  capabilities: Session.shape.capabilities,
  writer_roles: z
    .array(z.string().regex(/^[a-z_]{1,64}$/))
    .describe("Functions this client is the designated writer for"),
  expected_slots: z.array(object({ slot: Id, local_time: LocalTime, zone: Zone })),
  boundaries: z
    .array(
      object({
        binding: Id.describe("The source in submit_event"),
        source_alias: Label,
        folder_class: FolderClass,
        verified_through: Instant.nullable(),
        position: Id.nullable(),
      }),
    )
    .describe("Last verified boundary per source and folder class"),
});
const Outcome = z.enum(["completed", "partial", "held", "failed"]);
export const ReportCoverageInput = object({
  request_key: RequestKey,
  source_alias: Label,
  folder_class: FolderClass,
  trigger: z.union([
    object({ slot: object({ local_date: LocalDate, local_time: LocalTime }) }),
    object({ event_ref: Id }),
  ]),
  read_at: Instant,
  interval: object({ start: Instant, end: Instant }).nullable(),
  report: z.discriminatedUnion("mode", [
    object({ mode: z.literal("range"), start_position: Id.nullable(), end_position: Id }),
    object({
      mode: z.literal("message"),
      message_ref: Id.nullable().describe("Null only when the notification could not be identified"),
    }),
  ]),
  counts: object({ filed_record: Total, open_item: Total, event_entry: Total, no_action: Total }),
  outcome: Outcome,
}).describe("Mode message never advances the verified range");
export const CoverageReceipt = object({
  receipt_id: Id,
  source_alias: Label,
  folder_class: FolderClass,
  verified_through: Instant.nullable(),
  last_outcome: Outcome,
  open_failures: Total,
  committed_at: Instant,
});
export const CloseRunInput = object({
  request_key: RequestKey,
  run: object({
    kind: z.enum(["mail_slot", "mail_event", "morning_brief"]),
    local_date: LocalDate,
    local_time: LocalTime.nullable(),
  }),
  evidence: object({
    requested_at: Instant.nullable(),
    accepted_at: Instant.nullable(),
    delivered_at: Instant.nullable(),
    archived_at: Instant.nullable(),
    verified_at: Instant.nullable(),
  }).describe("Each delivery state is separate evidence. A state without evidence is null."),
});
export const RunReceipt = object({
  receipt_id: Id,
  run_id: Id,
  state: z.enum(["closed", "closed_with_gaps"]),
  committed_at: Instant,
});
export const ToolResult = object({
  structuredContent: written(object({ receipt_id: Id, event_id: Id, row_version: Version }), Readback),
  isError: z.literal(false),
}).describe("The published shape of a tool result");

const schemaMap = {
  Attention,
  BriefRequest,
  ClaimReceipt,
  Claims,
  Clients,
  SetWriterInput,
  WriterReceipt,
  CloseExceptionInput,
  CloseRunInput,
  ConnectionAnswer,
  ConnectionDecision,
  ConnectionOffer,
  ConnectionRequest,
  Context,
  Count,
  Coverage,
  CoverageGap,
  CoverageReceipt,
  Envelope,
  ErrorResult,
  EventDetail,
  EventReceipt,
  Examination,
  ExceptionReceipt,
  GetEventInput,
  GetReceiptInput,
  HealthBatch,
  HealthBatchReceipt,
  HistoryAnswer,
  HistoryRequest,
  Home,
  HomeCounts,
  MeetingBrief,
  NoInput,
  OpenOriginalFailure,
  PageRequest,
  PatchEventInput,
  Receipt,
  ReportCoverageInput,
  ReviewClaimInput,
  Revoked,
  RunReceipt,
  Session,
  SubmitEventInput,
  ToolResult,
  WidgetSummary,
  WikiPage,
};
export type SchemaName = keyof typeof schemaMap;
export const schemas: Record<SchemaName, z.ZodType> = schemaMap;

/** The full body of a read: the envelope around one named shape. */
export const readBody = (name: SchemaName) => envelope(schemas[name]);
/** The full body of a write over REST: the receipt and where to read it back. */
export const writeBody = (name: SchemaName) =>
  written(schemas[name], object({ href: z.string().startsWith("/api/v1/") }));
/** What a tool returns in structuredContent: the outcome, or an error with the same code as REST. */
export const toolOutput = (name: SchemaName, write: boolean) =>
  z.union([
    write
      ? written(schemas[name], Readback)
      : object({
          ...{ contract, code: z.literal("OK"), as_of: Instant, coverage: Coverage, data: schemas[name] },
          next_cursor: Cursor.optional().describe("Left out when there is no further page"),
        }),
    ErrorResult,
  ]);

export type SessionData = z.infer<typeof Session>;
export type ClientsData = z.infer<typeof Clients>;
export type IdentifiedBy = (typeof IDENTIFIED_BY)[number];
export type ConnectionOfferData = z.infer<typeof ConnectionOffer>;
export type ConnectionDecisionData = z.infer<typeof ConnectionDecision>;
export type ErrorBody = z.infer<typeof ErrorResult>;
export type Schema<Out = unknown> = z.ZodType<Out>;
export type SchemaIssue = z.core.$ZodIssue;
