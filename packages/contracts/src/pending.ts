// Published in the API contract, not in contract v0. Nothing here has a schema yet, so nobody can build on it by mistake.
export const PENDING = {
  tools: [
    "search_records",
    "knowledge_search",
    "knowledge_expand",
    "get_evidence_bundle",
    "memory_recall",
    "memory_propose",
    "claim_intake",
    "submit_findings",
    "submit_health_revision",
    "list_pending_actions",
    "report_effect",
    "publish_brief",
    "submit_meeting_claims",
    "claim_review",
    "get_review_evidence",
    "submit_review_sections",
  ].map((name) => ({ name, reason: "Added by the step that builds it" })),
  routes: [
    ...[
      "get /api/v1/settings",
      "get /api/v1/tasks",
      "get /api/v1/agenda",
      "get /api/v1/services",
      "post /api/v1/search",
    ],
    ...["post /api/v1/wiki/resolve", "post /api/v1/meetings/brief", "get /api/v1/meetings/claims"],
    ...["get /api/v1/health/sync-status", "get /api/v1/inbox", "get /api/v1/sources", "get /api/v1/series"],
    ...["get /api/v1/briefs/{date}", "get /api/v1/daily-log", "post /api/v1/widget/requests"],
  ].map((name) => ({ name, reason: "Added by the step that builds it, with the other routes of its section" })),
  fields: [
    {
      name: "GET /home: next_appointment, changes, brief, work, health_counts, inbox_counts, knowledge_counts, log_summary, monitors, services",
      reason: "Added by the step that builds the group",
    },
    {
      name: "urgent_mark, urgent_mark_absent, urgent_notices, the two urgent notice routes and leave_out",
      reason: "Design passed its review on 30 December 2026. Added by the step that builds urgent notices",
    },
  ],
};
