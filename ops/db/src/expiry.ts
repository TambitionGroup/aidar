// What the daily run may read and delete (Data Design 04 and 07). The release check compares it with the rights and the
// policies of aidar_eraser as PostgreSQL prints them. It changes only together with ops.expiry_rules.

/** The columns that it reads beside the keys. */
const READS: Record<string, string> = {
  "access.widget_grant": "session_id expires_at revoked_at",
  "access.session": "idle_expires_at absolute_expires_at revoked_at",
  "access.client_token": "expires_at used_at revoked_at",
  "access.export_request": "ready_until",
  "family.join_link": "expires_at used_at ended_at",
  "source.upload": "ended_at",
  "ops.outbox": "ended_at",
  "ops.job": "kind object_id ended_at",
  "report.event_index": "generation health_subject_id health_also",
  "report.generation": "kind generation state started_at health_subject_id health_also",
  "access.device_binding": "paired_session_id",
  "access.closure_request": "cancel_until",
  "ops.exception": "object_kind object_id state",
};

/** When a row leaves. A table of READS without a line here is only read. */
const LEAVES: Record<string, string> = {
  "access.widget_grant":
    "(LEAST(expires_at, revoked_at) < (( SELECT ops.clock_now() AS clock_now) - '30 days'::interval))",
  "access.session":
    "((LEAST(idle_expires_at, absolute_expires_at, revoked_at) < (( SELECT ops.clock_now() AS clock_now) - '30 " +
    "days'::interval)) AND (NOT (EXISTS ( SELECT 1 FROM access.widget_grant w WHERE (w.session_id = " +
    "session.session_id)))) AND (NOT (EXISTS ( SELECT 1 FROM access.device_binding d WHERE (d.paired_session_id " +
    "= session.session_id)))))",
  "access.client_token":
    "(LEAST(expires_at, used_at, revoked_at) < (( SELECT ops.clock_now() AS clock_now) - '90 days'::interval))",
  "access.export_request": "(ready_until < (( SELECT ops.clock_now() AS clock_now) - '30 days'::interval))",
  "family.join_link":
    "(LEAST(expires_at, used_at, ended_at) < (( SELECT ops.clock_now() AS clock_now) - '30 days'::interval))",
  "source.upload": "(ended_at < (( SELECT ops.clock_now() AS clock_now) - '30 days'::interval))",
  "ops.outbox": "(ended_at < (( SELECT ops.clock_now() AS clock_now) - '30 days'::interval))",
  "ops.job":
    "((ended_at < (( SELECT ops.clock_now() AS clock_now) - '30 days'::interval)) AND ((kind <> 'closure'::text) " +
    "OR (EXISTS ( SELECT 1 FROM access.closure_request r WHERE ((r.tenant_id = job.tenant_id) AND (r.request_id " +
    "= job.object_id) AND (r.state = 'cancelled'::text))))) AND (NOT (EXISTS ( SELECT 1 FROM ops.exception e " +
    "WHERE ((e.tenant_id = job.tenant_id) AND (e.object_kind = 'job'::text) AND (e.object_id = job.job_id) AND " +
    "(e.state = 'open'::text))))))",
  "report.event_index":
    "(NOT (EXISTS ( SELECT 1 FROM report.generation g WHERE ((g.tenant_id = event_index.tenant_id) AND (g.kind = " +
    "'event_index'::text) AND (g.generation = event_index.generation) AND (((NOT (g.health_subject_id IS " +
    "DISTINCT FROM event_index.health_subject_id)) AND (NOT (g.health_also IS DISTINCT FROM " +
    "event_index.health_also))) OR (ops.marker_key(g.health_subject_id, g.health_also) = " +
    "ops.marker_key(event_index.health_subject_id, event_index.health_also))) AND ((g.state = 'live'::text) OR " +
    "((g.state = 'building'::text) AND (g.started_at > (( SELECT ops.clock_now() AS clock_now) - " +
    "'06:00:00'::interval))))))))",
  "report.generation":
    "((state = ANY (ARRAY['retired'::text, 'refused'::text])) OR ((state = 'building'::text) AND (started_at <= " +
    "(( SELECT ops.clock_now() AS clock_now) - '06:00:00'::interval))))",
};

const RUNS = "( SELECT ops.expiring() AS expiring)";
export const EXPIRY_READS = Object.entries(READS).flatMap(([table, columns]) =>
  columns.split(" ").map((column) => `${table} ${column}`),
);
/** Table, name, command and rule. */
export const EXPIRY_POLICIES = [
  ...Object.keys(READS).map((table) => [table, "expire_read", "r", RUNS]),
  ...Object.entries(LEAVES).map(([table, rule]) => [table, "expire_delete", "d", `(${RUNS} AND ${rule})`]),
];
