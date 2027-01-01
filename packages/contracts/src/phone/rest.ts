import type { Operation, Param } from "../rest.ts";

const id: Param = { name: "id", in: "path", required: true, schema: "Id" };
const subject: Param = { name: "subject", in: "path", required: true, schema: "Id" };
const cursor: Param = { name: "cursor", in: "query", schema: "Cursor" };

export const phoneRoutes: readonly Operation[] = [
  {
    id: "getInbox",
    method: "get",
    path: "/api/v1/inbox",
    principal: "user",
    summary:
      "The files that wait, the counts of the last seven days and the folders that take a file. A file that nobody has sorted is here for the owner of its source alone.",
    params: [
      { name: "group", in: "query", schema: "InboxGroup" },
      // One file by its entry, in every state and without a cursor. The list is empty when the caller may not see it.
      { name: "intake_id", in: "query", schema: "Id" },
      cursor,
    ],
    answer: { kind: "read", schema: "Inbox" },
    errors: ["STALE_CURSOR"],
  },
  {
    id: "openInbox",
    method: "get",
    path: "/api/v1/inbox/{id}/open",
    principal: "user",
    summary: "Redirect to one Inbox folder on the page of its provider, for the owner of its source.",
    params: [id],
    answer: { kind: "redirect" },
    errors: ["NOT_FOUND", "UNAVAILABLE"],
    refusal: { status: [503], schema: "OpenOriginalFailure" },
  },
  {
    id: "checkInbox",
    method: "post",
    path: "/api/v1/inbox/{id}/check",
    principal: "user",
    summary: "Check now: read one Inbox folder of the caller at the provider inside this request.",
    write: true,
    params: [id],
    answer: { kind: "write", schema: "InboxCheck" },
    errors: ["DENIED", "CAPABILITY_BLOCKED", "NOT_FOUND", "CONFLICT_KEY", "INVALID"],
  },
  {
    id: "decideIntake",
    method: "post",
    path: "/api/v1/intake/{id}/decisions",
    principal: "user",
    summary:
      "Whose a file is and whether it concerns health, that it is not to be read, or that it is an original. Only a person answers.",
    write: true,
    params: [id],
    body: "IntakeDecisionInput",
    answer: { kind: "write", schema: "IntakeReceipt" },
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
