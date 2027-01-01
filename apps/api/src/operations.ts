// Every database function that this Worker calls. A test compares the list with the migrated database.
import type {
  ClientsData,
  ConnectionOfferData,
  IdentifiedBy,
  SessionData,
  SourceChoiceData,
  SourcePreviewData,
} from "@aidar/contracts";
import { anonymousOperation, principalOperation } from "@aidar/data-access";
import type { Current, Issues } from "./http.ts";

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
export type StaleCursor = { outcome: "stale_cursor" };
/** A stored result, new or repeated. The data are the receipt of the contract. */
export type Stored<Data> = { outcome: "committed" | "replay" | "held"; data: Data };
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
  getSession: principalOperation<object, Read<SessionData>>("api.get_session", "read"),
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
  getHome: principalOperation<object, Frame<object>>("api.home", "read"),
  listAttention: principalOperation<
    { snapshot: string; bucket: string; cursor: string | null },
    Frame<object> | StaleCursor
  >("api.list_attention", "read"),
  getEvent: principalOperation<{ id: string }, Frame<{ row_version: number }> | NotFound>("api.get_event", "read"),
  openOriginal: principalOperation<
    { id: string },
    | { outcome: "open"; provider: string; ref: string }
    | NotFound
    | { outcome: "disconnected" | "moved" | "no_permission" }
  >("api.open_original", "read"),
  getExamination: principalOperation<
    { subject: string; id: string; cursor: string | null },
    Frame<object> | NotFound | StaleCursor
  >("api.get_examination", "read"),
  submitEvent: principalOperation<Repeatable & { input: object }, Stored<{ event_id: string | null }> | Refused>(
    "api.submit_event",
    "write",
  ),
  getHistory: principalOperation<Record<string, unknown>, Frame<object> | StaleCursor>("api.get_history", "read"),
  prepareBrief: principalOperation<Record<string, unknown>, Frame<object> | NotFound>("api.meeting_brief", "read"),
  resolvePage: principalOperation<Record<string, unknown>, Frame<object> | NotFound>("api.resolve_page", "read"),
  listClaims: principalOperation<Record<string, string>, Frame<object> | StaleCursor>("api.list_claims", "read"),
  reviewClaim: principalOperation<
    Repeatable & Record<string, unknown>,
    Stored<{ note_revision_id: string }> | Refused | { outcome: "stale_version"; current: Current }
  >("api.review_claim", "write"),
  closeException: principalOperation<
    Repeatable & { id: string; expected_version: number; reason: string; note?: string },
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
  setWriter: principalOperation<
    Repeatable & { function: string; client: string | null; expected_version: number },
    Stored<object> | Refused | { outcome: "stale_version"; current: Current }
  >("api.set_writer", "write"),
  getContext: principalOperation<object, Frame<object>>("api.get_context", "read"),
  getReceipt: principalOperation<{ lookup: object }, Frame<object> | NotFound>("api.get_receipt", "read"),
  reportCoverage: principalOperation<Repeatable & { input: object }, Stored<object> | Refused>(
    "api.report_coverage",
    "write",
  ),
  closeRun: principalOperation<Repeatable & { input: object }, Stored<object> | Refused>("api.close_run", "write"),
  recordDenial: principalOperation<{ action: string }, unknown>("api.record_denial", "write"),
  checkCredential: principalOperation<object, unknown>("api.check_credential", "read"),
};
