// The REST operations of contract v0: what the foundation and the first working slice need. The rest is in pending.ts.
import type { Code } from "./outcomes.ts";
import type { SchemaName } from "./schemas.ts";

export type Principal = "public" | "user" | "client" | "widget" | "device";
export type Param = {
  name: string;
  in: "path" | "query";
  required?: boolean;
  schema: "Id" | "Cursor" | "Bucket" | "Provider" | "WriterFunction";
};
export type Operation = {
  id: string;
  method: "get" | "post" | "put" | "patch" | "delete";
  path: string;
  principal: Principal;
  summary: string;
  write?: true;
  /** The write names an expected version in If-Match. */
  versioned?: true;
  params?: Param[];
  body?: SchemaName;
  /** redirect: a 302. read: the envelope around the shape. write: a receipt. bare: exactly the shape. */
  answer: { kind: "redirect" } | { kind: "read" | "write" | "bare"; schema: SchemaName };
  errors: Exclude<Code, "OK" | "COMMITTED" | "REPLAY" | "HELD" | "ACCEPTED">[];
};

const id: Param = { name: "id", in: "path", required: true, schema: "Id" };
const subject: Param = { name: "subject", in: "path", required: true, schema: "Id" };
const provider: Param = { name: "provider", in: "path", required: true, schema: "Provider" };
const cursor: Param = { name: "cursor", in: "query", schema: "Cursor" };

export const REST: readonly Operation[] = [
  {
    id: "startSignIn",
    method: "get",
    path: "/api/v1/auth/{provider}/start",
    principal: "public",
    summary: "Start sign-in with PKCE, state and nonce in a signed short-lived cookie. No database call.",
    params: [provider],
    answer: { kind: "redirect" },
    errors: ["NOT_FOUND", "RATE_LIMITED"],
  },
  {
    id: "completeSignIn",
    method: "get",
    path: "/api/v1/auth/{provider}/callback",
    principal: "public",
    summary: "Validate the provider answer, find or create the account by issuer and subject, and issue the session.",
    params: [provider],
    answer: { kind: "redirect" },
    errors: ["UNAUTHENTICATED", "DENIED", "NOT_FOUND", "UNAVAILABLE"],
  },
  {
    id: "getSession",
    method: "get",
    path: "/api/v1/session",
    principal: "user",
    summary: "The signed-in person, the workspace and what may be used. No mail address.",
    answer: { kind: "read", schema: "Session" },
    errors: [],
  },
  {
    id: "logout",
    method: "post",
    path: "/api/v1/session/logout",
    principal: "user",
    summary: "Revoke this session.",
    write: true,
    answer: { kind: "bare", schema: "Revoked" },
    errors: ["INVALID"],
  },
  {
    id: "listClients",
    method: "get",
    path: "/api/v1/clients",
    principal: "user",
    summary: "External AI clients with their scopes and last use, and the writer of each function.",
    answer: { kind: "read", schema: "Clients" },
    errors: [],
  },
  {
    id: "revokeClient",
    method: "delete",
    path: "/api/v1/clients/{id}",
    principal: "user",
    summary: "Revoke one external AI client with all its tokens.",
    write: true,
    params: [id],
    answer: { kind: "bare", schema: "Revoked" },
    errors: ["NOT_FOUND", "CONFLICT_KEY", "INVALID"],
  },
  {
    id: "setWriter",
    method: "put",
    path: "/api/v1/clients/writers/{function}",
    principal: "user",
    summary: "Name the client that writes for one function of the own account, move it or leave it open.",
    write: true,
    params: [{ name: "function", in: "path", required: true, schema: "WriterFunction" }],
    body: "SetWriterInput",
    answer: { kind: "write", schema: "WriterReceipt" },
    errors: ["NOT_FOUND", "CONFLICT_KEY", "STALE_VERSION", "INVALID"],
  },
  {
    id: "describeConnection",
    method: "post",
    path: "/api/v1/connections/describe",
    principal: "user",
    summary: "What an external AI client asks for. A read with the signed request in the body.",
    body: "ConnectionRequest",
    answer: { kind: "read", schema: "ConnectionOffer" },
    errors: ["INVALID"],
  },
  {
    id: "decideConnection",
    method: "post",
    path: "/api/v1/connections",
    principal: "user",
    summary: "Approve or refuse the client. Only a person who holds a health right can hand it on.",
    write: true,
    body: "ConnectionDecision",
    answer: { kind: "bare", schema: "ConnectionAnswer" },
    errors: ["DENIED", "CONFLICT_KEY", "INVALID"],
  },
  {
    id: "getHome",
    method: "get",
    path: "/api/v1/home",
    principal: "user",
    summary: "Counts, coverage and the ordered next items of one snapshot.",
    answer: { kind: "read", schema: "Home" },
    errors: [],
  },
  {
    id: "listAttention",
    method: "get",
    path: "/api/v1/attention",
    principal: "user",
    summary: "Exactly the records that one count of the snapshot counted.",
    params: [
      { name: "snapshot", in: "query", required: true, schema: "Id" },
      { name: "bucket", in: "query", required: true, schema: "Bucket" },
      cursor,
    ],
    answer: { kind: "read", schema: "Attention" },
    errors: ["STALE_CURSOR", "INVALID"],
  },
  {
    id: "closeException",
    method: "post",
    path: "/api/v1/exceptions/{id}/closure",
    principal: "user",
    summary: "A person closes an item that could not be filed or read, with a reason. Never open to a client.",
    write: true,
    params: [id],
    body: "CloseExceptionInput",
    answer: { kind: "write", schema: "ExceptionReceipt" },
    errors: ["DENIED", "NOT_FOUND", "CONFLICT_KEY", "STALE_VERSION", "INVALID"],
  },
  {
    id: "submitEvent",
    method: "post",
    path: "/api/v1/events",
    principal: "user",
    summary: "Submit one typed business event. The REST form of the submit_event tool.",
    write: true,
    body: "SubmitEventInput",
    answer: { kind: "write", schema: "EventReceipt" },
    errors: ["DENIED", "NOT_FOUND", "CONFLICT_KEY", "INVALID"],
  },
  {
    id: "getEvent",
    method: "get",
    path: "/api/v1/events/{id}",
    principal: "user",
    summary: "Facts by origin, comparison, evidence and version history of one record.",
    params: [id],
    answer: { kind: "read", schema: "EventDetail" },
    errors: ["NOT_FOUND"],
  },
  {
    id: "correctEvent",
    method: "patch",
    path: "/api/v1/events/{id}",
    principal: "user",
    summary: "Correct fields against the expected version, with a reason.",
    write: true,
    versioned: true,
    params: [id],
    body: "PatchEventInput",
    answer: { kind: "write", schema: "EventReceipt" },
    errors: ["DENIED", "NOT_FOUND", "CONFLICT_KEY", "STALE_VERSION", "INVALID"],
  },
  {
    id: "openOriginal",
    method: "get",
    path: "/api/v1/evidence/{id}/open",
    principal: "user",
    summary: "Check access again, then redirect to the provider's own page. Never the bytes, never a bearer link.",
    params: [id],
    answer: { kind: "redirect" },
    errors: ["DENIED", "NOT_FOUND", "UNAVAILABLE"],
  },
  {
    id: "getHistory",
    method: "post",
    path: "/api/v1/knowledge/history",
    principal: "user",
    summary: "One fact at two clocks. A read with its question in the body.",
    body: "HistoryRequest",
    answer: { kind: "read", schema: "HistoryAnswer" },
    errors: ["STALE_CURSOR", "INVALID"],
  },
  {
    id: "resolvePage",
    method: "post",
    path: "/api/v1/wiki/resolve",
    principal: "user",
    summary: "The page of one subject at two clocks, computed from what the caller may see now.",
    body: "PageRequest",
    answer: { kind: "read", schema: "WikiPage" },
    errors: ["NOT_FOUND", "INVALID"],
  },
  {
    id: "prepareBrief",
    method: "post",
    path: "/api/v1/meetings/brief",
    principal: "user",
    summary: "What to know before one meeting, computed from recorded facts without a model call.",
    body: "BriefRequest",
    answer: { kind: "read", schema: "MeetingBrief" },
    errors: ["NOT_FOUND", "INVALID"],
  },
  {
    id: "listClaims",
    method: "get",
    path: "/api/v1/meetings/claims",
    principal: "user",
    summary:
      "Claims that wait for review. For one occurrence, one note revision or the note of one claim, all its claims with their answers.",
    params: [
      { name: "event_id", in: "query", schema: "Id" },
      { name: "note_revision_id", in: "query", schema: "Id" },
      { name: "claim_id", in: "query", schema: "Id" },
      cursor,
    ],
    answer: { kind: "read", schema: "Claims" },
    errors: ["STALE_CURSOR", "INVALID"],
  },
  {
    id: "reviewClaim",
    method: "post",
    path: "/api/v1/meetings/claims/review",
    principal: "user",
    summary:
      "One answer of a person to one claim. A confirmed decision corrects the fact it names and moves no calendar.",
    write: true,
    body: "ReviewClaimInput",
    answer: { kind: "write", schema: "ClaimReceipt" },
    errors: ["DENIED", "NOT_FOUND", "CONFLICT_KEY", "STALE_VERSION", "INVALID"],
  },
  {
    id: "getExamination",
    method: "get",
    path: "/api/v1/health/{subject}/examinations/{id}",
    principal: "user",
    summary: "Every row of the current report revision, paged, with the complete count.",
    params: [subject, id, cursor],
    answer: { kind: "read", schema: "Examination" },
    errors: ["NOT_FOUND", "STALE_CURSOR"],
  },
  {
    id: "submitHealthBatch",
    method: "post",
    path: "/api/v1/health/batches",
    principal: "device",
    summary: "One bounded batch from the paired iPhone Shortcut.",
    write: true,
    body: "HealthBatch",
    answer: { kind: "bare", schema: "HealthBatchReceipt" },
    errors: ["CONFLICT_KEY", "INVALID"],
  },
  {
    id: "getWidgetSummary",
    method: "get",
    path: "/api/v1/widget/summary",
    principal: "widget",
    summary: "Exactly the published counters. No name, title or identifier.",
    answer: { kind: "bare", schema: "WidgetSummary" },
    errors: [],
  },
];
