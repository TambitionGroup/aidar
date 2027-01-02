// Published in the API contract, not in contract v0. Nothing here has a schema yet, so nobody can build on it by mistake.
// A step takes its name out of the list in the folder of its thread when it builds the tool or the route.
import { corePending } from "./core/pending.ts";
import { knowledgePending } from "./knowledge/pending.ts";
import { phonePending } from "./phone/pending.ts";

const all = [corePending, knowledgePending, phonePending];
export const PENDING = {
  tools: all.flatMap(({ tools }) => tools).map((name) => ({ name, reason: "Added by the step that builds it" })),
  routes: all
    .flatMap(({ routes }) => routes)
    .map((name) => ({ name, reason: "Added by the step that builds it, with the other routes of its section" })),
  fields: [
    {
      name: "GET /home: work, health_counts, inbox_counts, knowledge_counts, services",
      reason: "Added by the step that builds the group",
    },
    {
      name: "GET /rules: rule_versions, paused_functions, open_owner_decisions, unattended_claims, a successor",
      reason: "Added by the step that builds the group. The unattended passes are in GET /activity",
    },
    {
      name: "search_records: query, and the filters health, kept_report and family",
      reason: "Answered with CAPABILITY_BLOCKED until their steps (KD-07, KD-09) build them",
    },
    {
      name: "urgent_mark outside submit_event, urgent_mark_absent, urgent_notices, the two urgent notice routes and leave_out",
      reason: "Design passed its review on 30 December 2026. Added by the step that builds urgent notices",
    },
  ],
};
