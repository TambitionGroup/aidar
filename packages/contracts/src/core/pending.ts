export const corePending = {
  tools: ["claim_intake", "submit_findings", "list_pending_actions", "report_effect"],
  routes: [
    "get /api/v1/tasks",
    "get /api/v1/agenda",
    "get /api/v1/services",
    "get /api/v1/inbox",
    "get /api/v1/series",
    "post /api/v1/records/similar",
    "post /api/v1/records",
    "post /api/v1/records/{kind}/{id}/versions",
    "get /api/v1/proposals",
    "post /api/v1/proposals/{id}/decisions",
  ],
};
