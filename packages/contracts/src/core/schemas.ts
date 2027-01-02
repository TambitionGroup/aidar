// Session, clients, home, events and the run protocol of an operator. Owned by the core thread.
import * as z from "zod";
import {
  Attempt,
  contract,
  Decimal,
  EventState,
  FolderClass,
  Id,
  Instant,
  Label,
  LocalDate,
  Locale,
  LocalTime,
  Money,
  OpenMessages,
  object,
  PAGE_SIZE,
  Phrase,
  Provider,
  Readback,
  ReadRequestId,
  Reference,
  RequestKey,
  Text,
  Total,
  typedText,
  Version,
  written,
  Zone,
} from "../base.ts";
import { BriefWork, HomeBrief, HomeMonitors, MonitorStates } from "../knowledge/brief.ts";
import { CalendarLists, CalendarWindow } from "../knowledge/calendar.ts";
import { MailButtons } from "../knowledge/mail.ts";
import { GivenRules } from "../knowledge/rules.ts";
import { SCOPES } from "../tools.ts";
import {
  Agenda,
  AnswerDifferenceInput,
  CalendarEmptied,
  CloseNoticeInput,
  Difference,
  DifferenceReceipt,
  NoticeDetail,
  NoticeReceipt,
  ProposeEntryInput,
  ProposeEntryReceipt,
  SaidWaiting,
  SameAppointmentInput,
  SameReceipt,
  UrgentNotices,
} from "./agenda.ts";
import { CaseDetail, CaseReceipt, ChangeCaseInput, ChangeExperienceInput, ExperienceReceipt } from "./cases.ts";
import { Activity, Changes, DailyLog, LogSummary, PatchSettingsInput, SettingsReceipt } from "./log.ts";
import { Action, BUCKETS, counts, Opens, SaidThrough, Service, Title } from "./parts.ts";
import { DecideProposalInput, DecisionReceipt, Proposal, Proposals } from "./proposals.ts";
import {
  ChangeRecordInput,
  CorrectionReceipt,
  CreateRecordInput,
  FindRecordChoicesInput,
  FindSimilarInput,
  HealthMarkerReceipt,
  PatchEventInput,
  RecordChoices,
  RecordDetail,
  RecordReceipt,
  SetHealthMarkerInput,
  SimilarRecords,
} from "./records.ts";
import { ChangeItemInput, ItemReceipt, Task, Tasks } from "./work.ts";

export {
  Agenda,
  AnswerDifferenceInput,
  CalendarKind,
  CloseNoticeInput,
  Difference,
  DifferenceReceipt,
  NoticeDetail,
  NoticeReceipt,
  ProposeEntryInput,
  ProposeEntryReceipt,
  SaidWaiting,
  SameAppointmentInput,
  SameReceipt,
  UrgentNotices,
} from "./agenda.ts";
export { CaseDetail, CaseReceipt, ChangeCaseInput, ChangeExperienceInput, ExperienceReceipt } from "./cases.ts";
export { Activity, ActivityGroup, DailyLog, DeviceClass, LogKind } from "./log.ts";
export { BUCKETS } from "./parts.ts";
export { DecideProposalInput, DecisionReceipt, Proposal, ProposalGroup, Proposals } from "./proposals.ts";
export {
  ChangeRecordInput,
  CorrectionReceipt,
  CreateRecordInput,
  FindRecordChoicesInput,
  FindSimilarInput,
  HealthMarkerReceipt,
  MarkedKind,
  PatchEventInput,
  RecordChoices,
  RecordDetail,
  RecordKindName,
  RecordReceipt,
  SetHealthMarkerInput,
  SimilarRecords,
} from "./records.ts";
export { ChangeItemInput, ItemReceipt, Task, TaskGroup, Tasks } from "./work.ts";

// Session and identity
const Person = object({
  id: Id,
  kind: z.enum(["self", "dependent", "relative"]),
  name: Label,
  health: object({ read: z.boolean(), write: z.boolean() }).describe(
    "Two separate rights. Neither includes the other.",
  ),
});
/** A requested closure of the workspace, as its owner sees it (section 05D) */
const Closure = object({
  state: z.enum(["requested", "running"]),
  requested_at: Instant,
  cancel_until: Instant,
  last_day: LocalDate.describe("In the zone of the account"),
  may_cancel: z.boolean(),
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
  sign_in_with: z
    .array(Provider)
    .max(2)
    .optional()
    .describe("The providers with which this account signs in. No identifier"),
  closure: Closure.nullable()
    .optional()
    .describe(
      "Only for the owner of the workspace. Null when no closure is open. An answer that is missing is not null",
    ),
}).describe("Carries no mail address");
export const CloseAccountInput = object({
  word: z.enum(["CLOSE", "关闭"]).describe("The word that the page shows, typed by the person"),
});
export const ClosureReceipt = object({
  receipt_id: Id,
  closure: Closure.nullable().describe("Null after a cancellation"),
  committed_at: Instant,
});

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
const EntrySwitch = object({
  on: z.boolean(),
  version: z.int().min(0).describe("0 while the switch was never set"),
  since: Instant.nullable(),
});
export const SWITCH_KINDS = ["fact", "date", "open_item"] as const;
const EntrySwitches = object({
  available: z.boolean().describe("False when the client may not search. Aidar could not say whether an entry is new"),
  fact: EntrySwitch,
  date: EntrySwitch,
  open_item: EntrySwitch,
}).describe("Which kinds of a new entry of this client count without a confirmation. Off at the start");
export const SetEntrySwitchInput = object({
  kind: z.enum(SWITCH_KINDS),
  on: z.boolean(),
  expected_version: z.int().min(0),
});
export const EntrySwitchReceipt = object({
  receipt_id: Id,
  client: Id,
  kind: z.enum(SWITCH_KINDS),
  ...{ on: z.boolean(), version: Version, committed_at: Instant },
});
export const WriterFunction = z
  .enum(["mail_event", "mail_slot", "mail_request", "morning_brief", "effects"])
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
      entry_switches: EntrySwitches.optional(),
      counted: Total.optional().describe("How many entries of this client counted at once. Listed by GET /activity"),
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
    .length(5),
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
const SignedRequest = typedText(4000).describe("The signed request that /oauth/authorize handed over");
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
const Bucket = z.enum(BUCKETS);
export const ListBucket = z.enum([...BUCKETS, "open_undated"]);
const HomeCountsShape = {
  counts,
  attention_rule: z.literal("distinct_union"),
};
export const HomeCounts = object(HomeCountsShape);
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
  opens: Opens.optional(),
  secondary_action: Action.nullable(),
  evidence_count: Total,
  waiting_party: Label.nullable(),
  said_through: SaidThrough,
}).describe("In the order the service computed. The screen sorts nothing.");
const Appointment = object({
  record_id: Id,
  starts_at: Instant,
  ends_at: Instant.nullable(),
  title: Title,
  source_alias: Label.nullable(),
  conflict: object({
    record_id: Id,
    title: Title,
    starts_at: Instant.describe("Start of the overlap"),
    ends_at: Instant.describe("End of the overlap"),
    overlap_minutes: z.int().min(1),
  })
    .nullable()
    .describe(
      "The first other appointment of today that overlaps. An appointment that the caller may not see is not said",
    ),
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
/** Everybody can send a mail that calls itself urgent, so Home shows three lines of a mailbox and a number. */
const UnfiledUrgentMore = z
  .array(object({ source_id: Id, source_alias: Label, count: z.int().min(1) }))
  .min(1)
  .optional()
  .describe("Lines of mails beyond the three oldest of each connection. GET /attention lists all of them");
export const SignInNotice = object({
  provider: z.literal("microsoft"),
  days_left: z.int().nullable().describe("0 on the last day. Null when the date is not known"),
  level: z.enum(["note", "attention", "ended"]),
}).describe("The end of the client secret. For the first account of the access list only. No item and in no count");
export const Home = object({
  header: object({ scope_key: z.string().regex(/^[a-z_.]{1,100}$/), local_date: LocalDate, zone: Zone }),
  ...HomeCountsShape,
  urgent_notices: UrgentNotices,
  said_waiting: SaidWaiting,
  unfiled_urgent: UnfiledUrgent,
  unfiled_urgent_more: UnfiledUrgentMore,
  next_items: z.array(Item).max(PAGE_SIZE),
  next_appointment: Appointment.nullable().describe("Null without a later confirmed appointment today"),
  changes: Changes.optional(),
  log_summary: LogSummary.optional(),
  brief: HomeBrief.optional(),
  monitors: HomeMonitors.optional().describe("Left out while no edition has a monitor"),
  sign_in_notice: SignInNotice.optional(),
  mail_buttons: MailButtons.optional(),
});
export const Attention = object({
  bucket: ListBucket,
  counted_in_attention: z.boolean(),
  total: Total.describe("Records behind the count, with the lines of unfiled_urgent"),
  urgent_notices: UrgentNotices,
  unfiled_urgent: UnfiledUrgent,
  rows: z.array(Item).max(PAGE_SIZE),
  sign_in_notice: SignInNotice.optional().describe("Never at level note"),
  calendar_emptied: CalendarEmptied,
});
export const CloseExceptionInput = object({
  expected_version: Version,
  reason: z
    .enum([
      ...([
        "handled_elsewhere",
        "not_urgent",
        "filed_by_hand",
        "not_needed",
        "no_mark_in_source",
        "not_health",
      ] as const),
      ...(["removed_there", "reading_wrong"] as const),
    ])
    .describe("removed_there and reading_wrong answer an emptied calendar, and only that"),
  note: Text.optional(),
  sender_counts: z
    .boolean()
    .optional()
    .describe(
      "false: later urgent marks of this sender do not count. Only with not_urgent or no_mark_in_source, for the line of a mail",
    ),
});
export const ExceptionReceipt = object({
  receipt_id: Id,
  exception_id: Id,
  row_version: Version,
  disposition: z.literal("closed"),
  committed_at: Instant,
});

// Events
export const PolicyRenewal = object({
  kind: z.literal("policy_renewal"),
  instance_ref: Id.describe("The policy instance. Issuer, instance and term identify the event."),
  term_end: LocalDate,
  state: EventState,
  quote: Money.optional().describe("A quote is not a payment"),
});
export const Locator = object({
  page: z.int().min(1).optional(),
  position: Label.optional(),
  label: Label.optional(),
}).describe("Where it stands in the source. At least one of the three");
/** A mark that the source itself carries. It is copied and never derived. */
export const UrgentMark = object({
  kind: z.enum(["critical_result", "urgent_instruction", "vehicle_safety"]),
  source_words: Text.describe("The marked words only. Addresses in them are taken out"),
  marked_by: typedText(320)
    .optional()
    .describe("For a mail the address of the sender, its domain in letters, digits, dots and hyphens. Needed there"),
  issued_at: Instant.optional().describe("When the source gives one"),
  locator: Locator,
});
export const SubmitEventInput = object({
  schema: z.literal("aidar.event.v1"),
  request_key: RequestKey,
  source: object({
    binding: Id,
    message_ref: Reference,
    revision: Id,
    received_at: Instant.optional().describe(
      "When the provider received this message, as the provider states it. For mail only: Aidar knows the time of a file. " +
        "Without it another amount is held, because the later one is not known.",
    ),
    attachment_ref: Reference.optional().describe(
      "For mail only: the reference of the attachment in which the fact or the mark stands",
    ),
  }),
  event: z.discriminatedUnion("kind", [PolicyRenewal]).nullable().optional(),
  urgent_mark: UrgentMark.nullable()
    .optional()
    .describe("A submission carries either event or urgent_mark. Both of one message are sent apart, the mark first"),
  read_request_id: ReadRequestId,
}).describe("Typed fields only. Mail text, document text and the content of attachments are refused.");
export const HELD_REASONS = [
  "several_matches",
  "decided",
  "corrected_by_person",
  "other_amount_in_message",
  "order_unknown",
  "source_unavailable",
  "owner_needed",
  "no_health_right",
] as const;
export const EventReceipt = object({
  receipt_id: Id,
  event_id: Id.nullable(),
  row_version: Version.nullable(),
  disposition: z
    .enum(["created", "revised", "unchanged", "noted", "held"])
    .describe("noted: an urgent mark was taken. It makes no event"),
  notice_id: Id.optional().describe("The urgent notice that stands for this mark. Left out when none was raised"),
  reason: z.enum(HELD_REASONS).optional().describe("Why the submission is held. Only with the disposition held"),
  resend: z
    .literal("with_received_at")
    .nullable()
    .optional()
    .describe(
      "with_received_at: send this one message again with source.received_at, under a new request key and the next revision. " +
        "Null: never send it again. Only with the disposition held",
    ),
  committed_at: Instant,
});
const AmountSource = {
  evidence: Id.describe("Opens the original"),
  source_alias: Label.nullable(),
  name: Label.nullable().describe("The name of a file. Null for a message"),
  received_at: Instant.nullable().describe("Null: not known. A file has none"),
  first_seen: Instant.describe("When Aidar first stored the message or the file"),
};
const WaitingAmount = object({
  ...AmountSource,
  amount: Decimal,
  reason: z.enum(["decided", "corrected_by_person", "other_amount_in_message", "order_unknown"]),
  choices: z
    .array(z.enum(["use", "keep"]))
    .min(1)
    .describe("What a person can answer now"),
  others: z
    .array(object({ ...AmountSource, amount: Decimal, current: z.boolean() }))
    .max(50)
    .describe("The other messages and files that name an amount in this currency"),
}).describe("Takes no part in the difference, a total, a reminder or a text");
export const ChooseAmountInput = object({
  evidence: Id.describe("The evidence of the amount that waits"),
  answer: z.enum(["use", "keep"]),
  expected_version: Version.describe("The version of the event that the page showed"),
});
export const AmountReceipt = object({
  receipt_id: Id,
  event_id: Id,
  row_version: Version,
  disposition: z.enum(["used", "kept"]),
  current: Money.nullable().describe("The amount that stands now"),
  committed_at: Instant,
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
        waiting: z.array(WaitingAmount).max(50).describe("Amounts that wait for a person, the oldest first"),
        withheld: z
          .literal("source_unavailable")
          .optional()
          .describe(
            "The current amount keeps its place and is not shown, because its sources are out of scope now. No other amount is the current one",
          ),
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
      document_date: LocalDate.nullable()
        .optional()
        .describe("For everything but a mail. Null: the document names none"),
      received_at: Instant.nullable()
        .optional()
        .describe("For a mail only: when the provider received it. Null: not known"),
      sender_calls_urgent: z
        .literal(true)
        .optional()
        .describe("The sender of this mail calls it urgent, and the marks of this sender do not count"),
      available: z.boolean(),
    }),
  ),
  history: z.array(
    object({ row_version: Version, recorded_at: Instant, actor: z.enum(["user", "client", "job"]), change: Phrase }),
  ),
  receipt_id: Id.nullable(),
  case: CaseDetail.optional().describe("Only for a case"),
  difference: z.array(Difference).max(10).optional().describe("Left out when Aidar and every provider agree"),
  notice: NoticeDetail.optional().describe("Only when an urgent notice stands on this record"),
});
/** What an AI client reads: without the parts that only a person answers */
export const EventForClient = EventDetail.omit({ case: true, difference: true, notice: true });
const Missing = object({
  binding: Id,
  source_alias: Label,
  folder_class: FolderClass,
  message_ref: Reference.nullable().describe("A message of an event source that was not read. Null for a whole folder"),
});
export const Receipt = object({
  receipt_id: Id,
  request_key: RequestKey,
  operation: z.string().regex(/^[a-z_.]{1,64}$/),
  code: z.enum(["COMMITTED", "HELD"]),
  committed_at: Instant,
  result: z
    .record(
      z.string(),
      z.union([
        z.string(),
        z.number(),
        z.boolean(),
        z.null(),
        z.array(Missing).max(50),
        MonitorStates,
        ...CalendarLists,
      ]),
    )
    .describe(
      "Identifiers, version and disposition, what a run has not read, the monitor states of a brief, and what a part of a calendar or a task list left out",
    ),
});

// MCP inputs and results
export const NoInput = object({});
export const ReceiptQuery = z.union([object({ request_key: RequestKey }), object({ receipt_id: Id })]);
export const GetReceiptInput = object({ lookup: ReceiptQuery });
export const GetEventInput = object({ event_id: Id });
const Outcome = z.enum(["completed", "partial", "held", "failed"]);
export const Context = object({
  contract,
  actor_role: z.enum(["owner", "member"]),
  pack_version: z.string().max(20).describe("The operator pack that this contract expects. Stop when yours differs"),
  scopes: z.array(z.string()),
  zone: Zone.describe("Local dates and times are in this zone"),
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
        position: Reference.nullable(),
        start_from: Instant.nullable().describe("Where the first range starts, while nothing was verified"),
        last_outcome: Outcome.nullable(),
        open_messages: OpenMessages,
        open_triggers: Total.nullable().describe(
          "Notifications whose message is not known. While it is above 0, read the range from position on. Null as above",
        ),
        calendar_window: CalendarWindow.nullable().describe(
          "The days to list with report_calendar. Null for no calendar",
        ),
        list_ref: Reference.nullable().describe(
          "The calendar or the task list that this source reads, once it was read",
        ),
      }),
    )
    .describe("Last verified boundary per source and folder class"),
  destinations: z
    .array(
      object({
        id: Id,
        kind: z.enum(["personal", "vehicle", "health", "exchange_b"]),
        person: Id.nullable().describe("Whose health the folder holds"),
      }),
    )
    .describe("Inbox folders that this client may claim a file from"),
  brief: BriefWork.optional(),
  ...GivenRules,
});
export const ReportCoverageInput = object({
  request_key: RequestKey,
  source_alias: typedText(200),
  folder_class: FolderClass,
  trigger: z.union([
    object({ slot: object({ local_date: LocalDate, local_time: LocalTime }) }),
    object({ event_ref: Reference }),
  ]),
  read_at: Instant,
  interval: object({ start: Instant, end: Instant }).nullable(),
  report: z.union([
    object({
      mode: z.literal("range"),
      read_started_at: Instant.describe(
        "When the reading began. Take the end of the range before that. What comes in later belongs to the next range",
      ),
      start_position: Reference.nullable().describe(
        "The stored position, when the read started there. Null for a read by time",
      ),
      end_position: Reference.nullable().describe(
        "Null when the provider gave none. The next range is then read by time",
      ),
    }),
    object({
      mode: z.literal("message"),
      message_ref: Reference,
      attempt: Attempt.describe("1, or next_attempt of get_context for a message that was not read before"),
    }),
    object({
      mode: z.literal("message"),
      trigger_ref: Reference.describe(
        "The notification, when its message cannot be found out. Only with the outcome held",
      ),
    }),
  ]),
  counts: object({ filed_record: Total, open_item: Total, event_entry: Total, no_action: Total }),
  outcome: Outcome,
  read_request_id: ReadRequestId,
  more_left: z
    .boolean()
    .optional()
    .describe(
      "Of a reading on request only: newer mail is left. The range then ends at the last message that was read",
    ),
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
    kind: z.enum(["mail_slot", "mail_event", "mail_request", "morning_brief"]),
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
  read_request_id: ReadRequestId,
});
export const RunReceipt = object({
  receipt_id: Id,
  run_id: Id,
  state: z.enum(["closed", "closed_with_gaps"]),
  missing: z
    .array(Missing)
    .max(50)
    .describe("What was not read. It can be empty beside closed_with_gaps, when a source may not be named here"),
  committed_at: Instant,
});
export const ToolResult = object({
  structuredContent: written(object({ receipt_id: Id, event_id: Id, row_version: Version }), Readback),
  isError: z.literal(false),
}).describe("The published shape of a tool result");

/** The shapes of this folder that have a name in the contract. */
export const coreSchemas = {
  Activity,
  AmountReceipt,
  Attention,
  ChangeItemInput,
  ChooseAmountInput,
  Clients,
  CloseExceptionInput,
  CloseRunInput,
  ConnectionAnswer,
  ConnectionDecision,
  ConnectionOffer,
  ConnectionRequest,
  Context,
  CoverageReceipt,
  DailyLog,
  EventDetail,
  EventForClient,
  EventReceipt,
  ExceptionReceipt,
  GetEventInput,
  GetReceiptInput,
  Home,
  HomeCounts,
  Agenda,
  AnswerDifferenceInput,
  CaseReceipt,
  ChangeCaseInput,
  ChangeExperienceInput,
  ChangeRecordInput,
  CloseNoticeInput,
  CorrectionReceipt,
  CreateRecordInput,
  DecideProposalInput,
  DecisionReceipt,
  DifferenceReceipt,
  EntrySwitchReceipt,
  ExperienceReceipt,
  FindRecordChoicesInput,
  FindSimilarInput,
  HealthMarkerReceipt,
  NoticeReceipt,
  RecordChoices,
  RecordDetail,
  RecordReceipt,
  ProposeEntryInput,
  ProposeEntryReceipt,
  SameAppointmentInput,
  SameReceipt,
  SetEntrySwitchInput,
  SetHealthMarkerInput,
  SimilarRecords,
  ItemReceipt,
  Proposal,
  Proposals,
  NoInput,
  PatchEventInput,
  PatchSettingsInput,
  Receipt,
  ReportCoverageInput,
  Revoked,
  RunReceipt,
  Session,
  SetWriterInput,
  SettingsReceipt,
  SubmitEventInput,
  Task,
  Tasks,
  ToolResult,
  WriterReceipt,
  CloseAccountInput,
  ClosureReceipt,
};
