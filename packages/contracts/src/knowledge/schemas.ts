// Originals, the two clocks, the brief before a meeting, pages and claims. Owned by the thread for sources and knowledge.
import * as z from "zod";
import {
  ClaimState,
  Cursor,
  contract,
  Disposition,
  FolderClass,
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
import { briefSchemas } from "./brief.ts";
import { calendarSchemas } from "./calendar.ts";
import { effectSchemas } from "./effects.ts";
import { MailReader, mailSchemas } from "./mail.ts";
import { ruleSchemas } from "./rules.ts";
import { taskSchemas } from "./tasks.ts";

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
// Sources and folders (section 05C). The references are the IDs of the provider. They stand in these answers only, so that
// the owner of the source can send the complete choice again, and no name of the provider goes with them.
const ProviderRef = z
  .string()
  .regex(/^[\x21-\x7e]{1,200}$/)
  .describe("ID of the provider");
const Destination = z.enum(["personal", "vehicle", "health", "exchange_b"]);
const ExclusionReason = z.enum([
  "personal_vault",
  "private",
  "photo_collection",
  "mobile_sync",
  "former_folder",
  "other",
]);
const Outcome = z.enum(["completed", "partial", "held", "failed"]).nullable();
const Place = { drive_ref: ProviderRef };
const Folder = {
  root_ref: ProviderRef,
  ...Place,
  label: Label.describe("Typed by the person"),
  knowledge: z.boolean(),
  destination: Destination.nullable().describe("Null: the folder is no Inbox"),
  subject_id: Id.nullable().describe("The person of a health folder, otherwise null"),
};
const Exclusion = { target_ref: ProviderRef, ...Place, reason: ExclusionReason, note: Label.nullable() };
const Location = { target_ref: ProviderRef, ...Place };
export const Sources = object({
  sources: z.array(
    object({
      source_id: Id,
      row_version: Version,
      alias: Label,
      kind: z.enum(["mail", "calendar", "drive", "tasks", "meeting_notes", "wellness"]),
      provider: z.string().regex(/^[a-z_]{1,64}$/),
      state: z.enum(["active", "disconnected", "expired", "paused", "suspended", "unverified"]),
      state_since: Instant,
      concerns: Id.nullable().describe("The person whose health this source is about"),
      uses: z.array(z.enum(["knowledge", "inbox", "mail", "calendar", "health"])),
      folders: z.array(
        object({
          folder_id: Id,
          ...Folder,
          state: z.enum(["active", "paused", "suspended", "unverified"]),
          stopped_by: z
            .enum(["root_gone", "excluded", "incomplete_ancestry", "unknown_location"])
            .nullable()
            .describe("Why Aidar stopped reading it. All but unknown_location are tested again once a day"),
          not_listed: Total.nullable().describe(
            "Folders below it that could not be listed in the latest sweep that ended. Null before the first one",
          ),
          last_outcome: Outcome,
          last_outcome_at: Instant.nullable(),
          verified_at: Instant.nullable(),
        }),
      ),
      exclusions: z.array(
        z.union([
          object({ exclusion_id: Id, ...Exclusion, mandatory: z.boolean(), since: Instant }),
          object({
            ...{ exclusion_id: z.null(), target_ref: z.null(), drive_ref: z.null(), note: z.null(), since: z.null() },
            ...{ reason: z.literal("personal_vault"), mandatory: z.literal(true) },
          }).describe(
            "Every OneDrive account: only chosen folders are read, and the Personal Vault is not to be chosen",
          ),
        ]),
      ),
      allowed_locations: z.array(object({ ...Location, since: Instant })),
      write_target: object({
        list_name: Label.nullable().describe("Its name at the provider. Null while nothing was listed"),
        write_allowed: z.boolean().describe("Approved changes may be written there"),
      })
        .nullable()
        .optional()
        .describe("Of a calendar or a task list"),
      folder_classes: z.array(
        object({
          folder_class: FolderClass,
          mode: z.enum(["slot", "event", "on_request", "not_connected"]),
          verified_through: Instant.nullable(),
          last_outcome: Outcome,
          last_outcome_at: Instant.nullable(),
          open_failures: Total,
          moved_mail_unknown: z
            .boolean()
            .describe("Older mail that was moved into the folder may be missing, since a position was lost"),
          next_slot: Instant.nullable(),
          near_until: LocalDate.nullable().optional().describe("Of a calendar: the last day that the last list held"),
          full_until: LocalDate.nullable().optional().describe("Of a calendar: the last day of the last full list"),
          full_verified_through: Instant.nullable().optional().describe("When that full list was read"),
        }),
      ),
      limited: z.boolean().describe("An Inbox works and knowledge is off"),
      backlog: Total.nullable().describe("Folders that wait in the running sweep. Null when none runs"),
      errors: z.array(z.string().regex(/^[A-Za-z_:]{1,64}$/)),
      question: Id.nullable().describe("The exception of an unknown location"),
      muted_senders: z
        .array(object({ key: z.string().regex(/^[0-9a-f]{64}$/), domain: Label, since: Instant }))
        .max(200)
        .optional()
        .describe("For a mail connection: the senders whose urgent marks do not count"),
      cleanup: object({ evidence_withdrawn: Total, derived_to_remove: Total }).nullable(),
    }),
  ),
  mail_reader: MailReader.nullable().describe("The task that a mail button starts. Null while none is entered"),
});
const choice = {
  alias: Label.optional(),
  state: z.enum(["active", "paused", "disconnected"]),
  folders: z.array(object(Folder)).max(20).optional(),
  exclusions: z.array(object(Exclusion)).max(100).optional(),
  allowed_locations: z.array(object(Location)).max(100).optional(),
};
export const SourceChoice = object(choice).describe(
  "The complete choice, never a difference. A drive needs the three lists, and no other source has them",
);
const FolderPlace = { root_ref: ProviderRef, ...Place };
const Confirmation = z.enum(["removed", "photo_collections", "mobile_sync", "private_folders"]);
export const SourcePreview = object({
  row_version: Version,
  folders: z.array(
    object({
      ...FolderPlace,
      result: z.enum(["accepted", "refused"]),
      reason: z
        .enum([
          ...(["inside_exclusion", "protected", "unknown_location", "incomplete_ancestry", "whole_drive"] as const),
          ...(["shortcut", "shared_drive", "not_found", "health_not_allowed", "not_checked"] as const),
        ])
        .nullable(),
    }),
  ),
  overlaps: z
    .array(object({ ...Place, outer: ProviderRef, inner: ProviderRef }))
    .describe("The inner folder holds its files alone"),
  removed: object({
    folders: z.array(object({ ...FolderPlace, label: Label })),
    exclusions: z.array(object(Exclusion)),
    allowed_locations: z.array(object(Location)),
    former_folders: z.array(object(Location)).describe("Exclusions that are added for folders that end"),
  }),
  withdraws: Total.describe("Evidence that would no longer be available"),
  to_confirm: z.array(object({ code: Confirmation, folder: object(FolderPlace).nullable() })),
  mandatory: z.array(object(Exclusion)),
  digest: z.string().regex(/^[0-9a-f]{64}$/),
});
export const ChangeSourceInput = object({
  ...choice,
  confirmed: z.array(Confirmation).max(4),
  digest: z.string().regex(/^[0-9a-f]{64}$/),
});
export const SourceReceipt = object({
  receipt_id: Id,
  committed_at: Instant,
  source_id: Id,
  row_version: Version,
  evidence_withdrawn: Total,
});
export const WriteTargetInput = object({ on: z.boolean(), expected_version: Version });
export const WriteTargetReceipt = object({
  receipt_id: Id,
  committed_at: Instant,
  source_id: Id,
  write_allowed: z.boolean(),
  row_version: Version,
});
/** Another version, or another result than the person saw. The answer has what would happen now. */
export const StaleSource = object({
  contract,
  code: z.literal("STALE_VERSION"),
  message_key: z.literal("code.STALE_VERSION"),
  current: object({ row_version: Version, fields: object({}) }),
  preview: SourcePreview,
});

// A file from the browser (section 05C). It goes straight to the drive of the person, and Aidar gets no byte of it.
export const UploadInput = object({
  folder_binding_id: Id,
  name: z
    .string()
    .regex(/^[^\p{Cc}/\\]{1,200}$/u)
    .describe("With the ending of its type. No control characters and no slashes"),
  mime_type: z.string().regex(/^[a-z]{1,20}\/[a-z0-9.+-]{1,100}$/),
  size: z.int().min(1).describe("In bytes"),
});
export const UploadReceipt = object({
  receipt_id: Id,
  committed_at: Instant,
  upload_id: Id,
  upload_url: z
    .url()
    .max(2000)
    .nullable()
    .describe(
      "A secret: whoever holds it can write the file. Keep it in memory only. Null when this upload has ended, and another one needs a new key",
    ),
  expires_at: Instant,
  chunk_bytes: z.int().min(1).describe("Every piece but the last has this size"),
});
export const CompleteUploadInput = object({
  provider_ref: ProviderRef.describe("The ID that the provider gave to the browser after the last byte"),
});
export const UploadedItem = object({
  receipt_id: Id.describe("Of the revision. A sweep that found the file first has made the same one"),
  committed_at: Instant,
  item_id: Id,
  item_revision_id: Id,
  revision_no: Version,
  intake_id: Id.nullable().describe("Null until the Inbox has items of its own"),
});

export const knowledgeSchemas = {
  ...briefSchemas,
  ...calendarSchemas,
  ...taskSchemas,
  ...effectSchemas,
  ...mailSchemas,
  ...ruleSchemas,
  BriefRequest,
  ChangeSourceInput,
  ClaimReceipt,
  Claims,
  CompleteUploadInput,
  HistoryAnswer,
  HistoryRequest,
  MeetingBrief,
  OpenOriginalFailure,
  PageRequest,
  ReviewClaimInput,
  SourceChoice,
  SourcePreview,
  SourceReceipt,
  WriteTargetInput,
  WriteTargetReceipt,
  Sources,
  StaleSource,
  UploadedItem,
  UploadInput,
  UploadReceipt,
  WikiPage,
};

export type SourceChoiceData = z.infer<typeof SourceChoice>;
export type SourcePreviewData = z.infer<typeof SourcePreview>;
