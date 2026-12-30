import type { Operation, Param } from "../rest.ts";

const id: Param = { name: "id", in: "path", required: true, schema: "Id" };
const subject: Param = { name: "subject", in: "path", required: true, schema: "Id" };
const cursor: Param = { name: "cursor", in: "query", schema: "Cursor" };

export const phoneRoutes: readonly Operation[] = [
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
