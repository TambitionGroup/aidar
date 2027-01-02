// Every database function that this Worker calls. A test compares the list with the migrated database.
import type {
  ClientsData,
  ClosureReceiptData,
  ConnectionOfferData,
  IdentifiedBy,
  SessionData,
  SourceChoiceData,
  SourcePreviewData,
} from "@aidar/contracts";
import { anonymousOperation, principalOperation } from "@aidar/data-access";
import type { DriveItem, Lease, PlacedFile } from "@aidar/worker";
import type { AboutFile, Current, Issues } from "./http.ts";
import type { KeptTask, StartResult } from "./task-start.ts";

/** A read answers with its data and the clock values that belong to them. */
export type Read<Data> = { as_of: string; change_seq: number; data: Data };
/** The whole frame of a read, as the database computed it at one instant. */
export type Frame<Data> = Read<Data> & {
  outcome?: undefined;
  snapshot: string | null;
  valid_until: string | null;
  coverage: unknown;
  next_cursor: string | null;
};
export type NotFound = { outcome: "not_found" };
/** What opens at its provider, or why it does not. */
export type AtProvider =
  | { outcome: "open"; provider: string; ref: string }
  | NotFound
  | { outcome: "disconnected" | "moved" | "no_permission" };
export type StaleCursor = { outcome: "stale_cursor" };
/** A stored result, new or repeated. The data are the receipt of the contract. */
export type Stored<Data> = { outcome: "committed" | "replay" | "held"; data: Data };
/** A receipt of work that goes on later. */
export type Accepted = { outcome: "accepted" | "replay"; data: ClosureReceiptData };
/** A function of the contract that is not built yet, or not for what was asked. */
export type Blocked = { outcome: "capability_blocked" };
export type Stale = { outcome: "stale_version"; current: Current };
export type Refused = { outcome: "not_found" | "conflict_key" | "denied" } | { outcome: "invalid"; issues: Issues };
/** The repetition key of a write, and the SHA-256 of what was asked, in hexadecimal. */
export type Repeatable = { request_key: string; fingerprint: string };

/** Folders whose place the provider has to be asked for before a choice can be weighed. */
export type Look = {
  outcome: "look";
  provider: string;
  connection_id: string;
  /** new: not selected yet. known: the root of its drive was reached before. */
  folders: { root_ref: string; drive_ref: string; new: boolean; known: boolean }[];
  denied: { target_ref: string; drive_ref: string }[];
};
/** chain: the folders above, the nearest first. It ends before the root of the drive, or at a folder that is excluded. */
export type Found = { root_ref: string; drive_ref: string; chain: string[]; failure: string | null };
export type WeighedSource = { id: string; choice: SourceChoiceData; found?: Found[] | undefined };

/** What has to be read at the provider for an upload: the Inbox folder itself and the folders above it. */
export type LookAtInbox = Omit<Look, "folders"> & { root_ref: string; drive_ref: string };
export type KeptAddress = { address: string; key_no: number; expires_at: string };
export type UploadData = { upload_id: string; receipt_id: string; committed_at: string };
/** What the provider says about the file of an upload, or null when there is none that may be read. */
export type FoundUpload = { file: PlacedFile | null; chain: string[]; failure: string | null };

/** A file that Aidar does not know yet, as the provider shows it, with the folders above it up to the root of its drive. */
export type FoundFile = { connection_id: string; drive_ref: string; chain: string[]; file: DriveItem };
type Claimed = { receipt_id: string };
/** Accounts in which the Worker looks for a file that a client named. */
export type LookForFile = { outcome: "look"; connections: { connection_id: string; provider: string }[] };
export type ClaimAnswer =
  | Stored<Claimed>
  | Frame<object>
  | LookForFile
  | { outcome: "not_found"; incomplete: boolean }
  | { outcome: "denied" | "conflict_key" }
  | ({ outcome: "invalid"; issues: Issues } & Pick<AboutFile, "candidates">);
export type InboxFrame = Frame<{ bindings: { upload: string }[] }>;

/** What the database knew when the reading of a folder began. It wants that back at the end. */
type CheckBegun = { since: string; known: number };

/** One reading of mail on request, as the person sees it. */
export type MailRead = { request_id: string; state: string };
type MailPress = MailRead & { already_open: boolean; receipt_id: string; committed_at: string };

export type SignIn = {
  issuer: string;
  subject: string;
  session: string;
  previous: string | null;
  zone: string;
  locale: string;
  currency: string;
};
/** What the person answered, what the client asked for, and who it is. The request is named by its digest. */
export type Decision = Repeatable & {
  request: string;
  decision: "approve" | "refuse";
  client: {
    ref: string;
    name: string;
    address: string | null;
    identified_by: IdentifiedBy;
    redirect_host: string;
    only_this_device: boolean;
  };
  asked: string[];
  scopes: string[];
  health: { person: string; read: boolean; add: boolean }[];
  replaces: string | null;
  redirect_uri: string;
  code_challenge: string;
  resource: string;
  code: string;
};
export type NotDecided = { outcome: "denied" | "conflict_key" } | { outcome: "invalid"; issues: Issues };
export type Decided = { outcome: "approved" } | { outcome: "refused" } | NotDecided;
type Described =
  | Pick<Extract<ConnectionOfferData, { state: "open" }>, "state" | "account" | "people" | "present">
  | Exclude<ConnectionOfferData, { state: "open" }>;
/** The Worker adds what follows from how the client was identified. */
type StoredClient = Omit<ClientsData["clients"][number], "name_checked" | "mark">;
export type Issue = { outcome: "issued"; scopes: string[] } | { outcome: "invalid_grant" };

export const OPERATIONS = {
  completeSignIn: anonymousOperation<SignIn, { outcome: "signed_in" | "not_listed" | "not_active" }>(
    "access.complete_sign_in",
    "write",
    { takesList: true },
  ),
  exchangeCode: anonymousOperation<
    Record<"code" | "client_ref" | "redirect_uri" | "code_challenge" | "resource" | "access" | "refresh", string>,
    Issue
  >("access.exchange_code", "write", { takesList: true }),
  rotateRefresh: anonymousOperation<Record<"refresh" | "client_ref" | "resource" | "access" | "next", string>, Issue>(
    "access.rotate_refresh",
    "write",
    { takesList: true },
  ),
  revokeToken: anonymousOperation<Record<"token" | "client_ref", string>, unknown>("access.revoke_token", "write"),
  getSession: principalOperation<object, Read<SessionData> & { valid_until: string | null }>("api.get_session", "read"),
  signOut: principalOperation<Repeatable, { receipt_id: string; revoked_at: string }>("api.sign_out", "write"),
  listClients: principalOperation<object, Read<{ clients: StoredClient[]; writers: ClientsData["writers"] }>>(
    "api.list_clients",
    "read",
  ),
  revokeClient: principalOperation<
    Repeatable & { id: string },
    { outcome: "revoked"; receipt_id: string; revoked_at: string } | { outcome: "not_found" | "conflict_key" }
  >("api.revoke_client", "write"),
  describeConnection: principalOperation<
    {
      request: string;
      ended: boolean;
      asked: string[];
      client: { ref: string; identified_by: IdentifiedBy; only_this_device: boolean };
    },
    Read<Described>
  >("api.describe_connection", "read"),
  approveConnection: principalOperation<Decision, Decided>("api.approve_connection", "write"),
  getHome: principalOperation<{ device_class: string | null }, Frame<object>>("api.home", "read"),
  changeSettings: principalOperation<
    Repeatable & { device_class: string; last_seen: string },
    Stored<{ last_visit_at: string }> | Refused
  >("api.change_settings", "write"),
  getDailyLog: principalOperation<Record<"date" | "kind" | "cursor", string | null>, Frame<object> | StaleCursor>(
    "api.daily_log",
    "read",
  ),
  getActivity: principalOperation<
    { group: string; until: string | null; cursor: string | null; client: string | null },
    Frame<object> | StaleCursor
  >("api.activity", "read"),
  setEntrySwitch: principalOperation<
    Repeatable & { client: string },
    Stored<{ client: string }> | Refused | { outcome: "stale_version"; current: Current }
  >("api.set_entry_switch", "write"),
  listAttention: principalOperation<
    { snapshot: string; bucket: string; cursor: string | null },
    Frame<object> | StaleCursor
  >("api.list_attention", "read"),
  getEvent: principalOperation<{ id: string }, Frame<{ row_version: number }> | NotFound>("api.get_event", "read"),
  openOriginal: principalOperation<{ id: string }, AtProvider>("api.open_original", "write"),
  getExamination: principalOperation<
    { subject: string; id: string; cursor: string | null },
    Frame<object> | NotFound | StaleCursor
  >("api.get_examination", "read"),
  submitEvent: principalOperation<Repeatable & { input: object }, Stored<{ event_id: string | null }> | Refused>(
    "api.submit_event",
    "write",
  ),
  chooseAmount: principalOperation<
    Repeatable & { id: string; input: object },
    Stored<{ event_id: string }> | Refused | { outcome: "stale_version"; current: Current }
  >("api.choose_amount", "write"),
  getHistory: principalOperation<Record<string, unknown>, Frame<object> | StaleCursor>("api.get_history", "read"),
  prepareBrief: principalOperation<Record<string, unknown>, Frame<object> | NotFound>("api.meeting_brief", "read"),
  resolvePage: principalOperation<Record<string, unknown>, Frame<object> | NotFound>("api.resolve_page", "read"),
  listTasks: principalOperation<Record<string, string>, Frame<object> | StaleCursor>("api.list_tasks", "read"),
  getTask: principalOperation<{ id: string }, Frame<object> | NotFound>("api.get_task", "read"),
  changeItem: principalOperation<
    Repeatable & { id: string },
    Stored<{ id: string }> | Refused | { outcome: "stale_version"; current: Current }
  >("api.change_item", "write"),
  findRecordChoices: principalOperation<Record<string, unknown>, Frame<object>>("api.record_choices", "read"),
  findSimilarRecords: principalOperation<Record<string, unknown>, Frame<object> | Refused>(
    "api.similar_records",
    "read",
  ),
  createRecord: principalOperation<
    Repeatable & Record<string, unknown>,
    Stored<{ kind: string; id: string }> | Refused | { outcome: "stale_version"; current: Current }
  >("api.create_record", "write"),
  getRecord: principalOperation<{ kind: string; id: string }, Frame<object> | NotFound>("api.get_record", "read"),
  changeRecord: principalOperation<
    Repeatable & { kind: string; id: string },
    Stored<{ kind: string; id: string }> | Refused | { outcome: "stale_version"; current: Current }
  >("api.change_record", "write"),
  correctEvent: principalOperation<
    Repeatable & { id: string; expected_version: number },
    Stored<{ event_id: string }> | Refused | { outcome: "stale_version"; current: Current }
  >("api.correct_event", "write"),
  answerDifference: principalOperation<
    Repeatable & { id: string },
    Stored<{ event_id: string }> | Refused | { outcome: "stale_version"; current: Current }
  >("api.answer_difference", "write"),
  changeCase: principalOperation<
    Repeatable & { id: string },
    Stored<{ id: string }> | Refused | { outcome: "stale_version"; current: Current }
  >("api.change_case", "write"),
  changeExperience: principalOperation<
    Repeatable & { id: string },
    (Stored<{ id: string }> & { case: string }) | Refused | { outcome: "stale_version"; current: Current }
  >("api.change_experience", "write"),
  listProposals: principalOperation<Record<string, string>, Frame<object> | StaleCursor>("api.list_proposals", "read"),
  getProposal: principalOperation<{ id: string }, Frame<object> | NotFound>("api.get_proposal", "read"),
  decideProposal: principalOperation<
    Repeatable & { id: string },
    Stored<{ proposal_id: string }> | Refused | { outcome: "stale_version"; current: Current }
  >("api.decide_proposal", "write"),
  setHealthMarker: principalOperation<
    Repeatable & { kind: string; id: string },
    | (Stored<{ kind: string; id: string }> & { case: string | null })
    | Refused
    | { outcome: "stale_version"; current: Current }
  >("api.set_health_marker", "write"),
  listClaims: principalOperation<Record<string, string>, Frame<object> | StaleCursor>("api.list_claims", "read"),
  reviewClaim: principalOperation<
    Repeatable & Record<string, unknown>,
    Stored<{ note_revision_id: string }> | Refused | { outcome: "stale_version"; current: Current }
  >("api.review_claim", "write"),
  closeException: principalOperation<
    Repeatable & { id: string; expected_version: number; reason: string; note?: string; sender_counts?: boolean },
    Stored<object> | Refused | { outcome: "stale_version"; current: Current }
  >("api.close_exception", "write"),
  listSources: principalOperation<object, Frame<object>>("api.list_sources", "read"),
  // It does the change and takes it back, so it is no read for the database.
  previewSource: principalOperation<WeighedSource, Frame<SourcePreviewData> | Look | Refused>(
    "api.preview_source",
    "write",
  ),
  changeSource: principalOperation<
    Repeatable & WeighedSource & { expected_version: number; digest: string; confirmed: string[] },
    Stored<object> | Look | Refused | { outcome: "stale_version"; current: Current; preview: SourcePreviewData }
  >("api.change_source", "write"),
  requestClosure: principalOperation<Repeatable, Accepted | Refused>("api.request_closure", "write"),
  cancelClosure: principalOperation<Repeatable, Accepted | Refused>("api.cancel_closure", "write"),
  openUpload: principalOperation<
    Repeatable & { input: object },
    | (LookAtInbox & { receipt: "committed" | "replay"; data: UploadData })
    | { outcome: "replay"; data: UploadData; address: string | null; key_no: number | null; expires_at: string }
    | Refused
    | { outcome: "blocked" }
  >("api.open_upload", "write"),
  keepUpload: principalOperation<
    { upload_id: string; chain: string[]; address: string; key_no: number },
    ({ outcome: "kept" } & KeptAddress) | { outcome: "invalid"; issues: Issues }
  >("api.keep_upload", "write"),
  completeUpload: principalOperation<
    { id: string; provider_ref: string; found?: FoundUpload },
    Stored<{ item_id: string }> | LookAtInbox | Refused
  >("api.complete_upload", "write"),
  // Only the first answer to a press holds the task, and it goes no further than the Worker.
  requestMailRead: principalOperation<
    Repeatable & { input: { provider: string } },
    (Stored<MailPress> & { start?: KeptTask }) | Refused | { outcome: "rate_limited" }
  >("api.request_mail_read", "write"),
  recordMailStart: principalOperation<{ id: string } & StartResult, Stored<MailRead> | NotFound>(
    "api.record_mail_start",
    "write",
  ),
  getMailRead: principalOperation<{ id: string }, Frame<MailRead> | NotFound>("api.get_mail_read", "read"),
  setMailReader: principalOperation<
    Repeatable & { client: string } & { [Part in keyof KeptTask]: KeptTask[Part] | null },
    Stored<object> | Refused
  >("api.set_mail_reader", "write"),
  setWriteTarget: principalOperation<
    Repeatable & { id: string; on: boolean; expected_version: number },
    Stored<object> | Refused | Stale
  >("api.set_write_target", "write"),
  unmuteSender: principalOperation<Repeatable & { id: string; key: string }, Stored<object> | Refused>(
    "api.unmute_sender",
    "write",
  ),
  removeMailReader: principalOperation<Repeatable, Stored<object> | Refused>("api.remove_mail_reader", "write"),
  setWriter: principalOperation<
    Repeatable & { function: string; client: string | null; expected_version: number },
    Stored<object> | Refused | Stale
  >("api.set_writer", "write"),
  getBrief: principalOperation<{ date: string }, Frame<object>>("api.get_brief", "read"),
  getMonitor: principalOperation<{ id: string }, Frame<object> | NotFound>("api.get_monitor", "read"),
  listRules: principalOperation<object, Frame<object>>("api.list_rules", "read"),
  createRule: principalOperation<Repeatable, Stored<object> | Refused>("api.create_rule", "write"),
  changeRule: principalOperation<Repeatable & { id: string }, Stored<object> | Refused | Stale>(
    "api.change_rule",
    "write",
  ),
  decideRule: principalOperation<Repeatable & { id: string }, Stored<object> | Refused | Stale | Blocked>(
    "api.decide_rule",
    "write",
  ),
  searchRecords: principalOperation<Record<string, unknown>, Frame<object> | StaleCursor | Blocked>(
    "api.search_records",
    "read",
  ),
  publishBrief: principalOperation<
    Repeatable & { input: object },
    Stored<{ receipt_id?: string; local_date: string }> | Refused
  >("api.publish_brief", "write"),
  getContext: principalOperation<object, Frame<{ brief?: { cutoff: string | null } }>>("api.get_context", "read"),
  getReceipt: principalOperation<{ lookup: object }, Frame<object> | NotFound>("api.get_receipt", "read"),
  reportCoverage: principalOperation<Repeatable & { input: object }, Stored<object> | Refused>(
    "api.report_coverage",
    "write",
  ),
  reportCalendar: principalOperation<Repeatable & { input: object }, Stored<object> | Refused>(
    "api.report_calendar",
    "write",
  ),
  reportTasks: principalOperation<Repeatable & { input: object }, Stored<object> | Refused>(
    "api.report_tasks",
    "write",
  ),
  // A read for the client. It notes when a change was asked for, so that two runs do not write the same one.
  listPendingActions: principalOperation<{ effect_id?: string }, Frame<object> | Refused>(
    "api.list_pending_actions",
    "write",
  ),
  reportEffect: principalOperation<Repeatable & { input: object }, Stored<object> | Refused>(
    "api.report_effect",
    "write",
  ),
  claimMailRead: principalOperation<
    Repeatable & { input: object },
    Stored<{ receipt_id: string }> | Frame<object> | Refused
  >("api.claim_mail_read", "write"),
  getInbox: principalOperation<
    { group: string; cursor: string | null; intake_id: string | null },
    InboxFrame | StaleCursor
  >("api.get_inbox", "read"),
  openInbox: principalOperation<{ id: string }, AtProvider>("api.open_inbox", "write"),
  decideIntake: principalOperation<Repeatable & { id: string; input: object }, Stored<object> | Refused | Stale>(
    "api.decide_intake",
    "write",
  ),
  startCheck: principalOperation<
    Repeatable & { id: string },
    ({ outcome: "lease"; job: Lease } & CheckBegun) | Stored<object> | Refused
  >("api.start_check", "write"),
  finishCheck: principalOperation<Repeatable & { id: string; ended: string } & CheckBegun, Stored<object> | Refused>(
    "api.finish_check",
    "write",
  ),
  claimIntake: principalOperation<Repeatable & { input: object; found?: FoundFile | null }, ClaimAnswer>(
    "api.claim_intake",
    "write",
  ),
  submitFindings: principalOperation<Repeatable & { input: object; health_words: number[] }, Stored<Claimed> | Refused>(
    "api.submit_findings",
    "write",
  ),
  closeRun: principalOperation<Repeatable & { input: object }, Stored<object> | Refused>("api.close_run", "write"),
  recordDenial: principalOperation<{ action: string }, unknown>("api.record_denial", "write"),
  checkCredential: principalOperation<object, unknown>("api.check_credential", "read"),
};
