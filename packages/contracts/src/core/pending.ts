export const corePending = {
  tools: ["claim_intake", "submit_findings", "list_pending_actions", "report_effect", "publish_brief"],
  routes: [
    "get /api/v1/agenda",
    "get /api/v1/services",
    "get /api/v1/inbox",
    "get /api/v1/series",
    "get /api/v1/briefs/{date}",
    "post /api/v1/records/similar",
    "post /api/v1/records",
    "post /api/v1/records/{kind}/{id}/versions",
    "get /api/v1/proposals",
    "post /api/v1/proposals/{id}/decisions",
    "get /api/v1/monitors/{id}",
    "get /api/v1/rules",
    "post /api/v1/rules/{id}/versions",
    "post /api/v1/rules/{id}/decisions",
  ],
};
