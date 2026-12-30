import type { Operation, Param } from "../rest.ts";

const id: Param = { name: "id", in: "path", required: true, schema: "Id" };
const cursor: Param = { name: "cursor", in: "query", schema: "Cursor" };

export const knowledgeRoutes: readonly Operation[] = [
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
];
