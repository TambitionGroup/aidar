// The deployment check of Data Design section 04, rules 5 to 8, and the release check of section 14.
// It runs at the end of the bootstrap, inside the transaction of every migration, and at every release.
// Every query returns the violations it finds as (object, detail). An empty result is a pass.
import type { ClientBase } from "pg";
import { EXPIRY_POLICIES, EXPIRY_READS } from "./expiry.ts";

/** The two functions that only count. aidar_census owns nothing else (Data Design 04 and 05). UX-05 creates the second. */
export const CENSUS_FUNCTIONS = ["ops.export_census", "api.widget_counts"];

/** The two functions of aidar_eraser, which owns nothing else (Data Design 04). */
export const ERASER_FUNCTIONS = ["access.erase_workspace", "ops.expire_rows"];

/** The four functions of aidar_marker, which owns nothing else (Data Design 04 and 05, When a marker is set later). */
export const MARKER_FUNCTIONS = [
  "ops.mark_health",
  "ops.clear_health",
  "ops.spread_marker",
  "ops.level_parts",
  "ops.hold_for_person",
];

/** What aidar_marker reads and writes beside the columns that the register of markers names: table and column. */
const MARKER_READS = [
  ...["table_name", "key_columns", "marker_path"].map((column) => `ops.export_object ${column}`),
  ...["tenant_id", "change_seq", "marked_seq"].map((column) => `ops.tenant_clock ${column}`),
];
const MARKER_WRITES = ["ops.tenant_clock marked_seq"];

/** The three functions of aidar_closer, which owns nothing else. They end what rests on a source (Data Design 04). */
export const CLOSER_FUNCTIONS = ["source.withdraw", "source.end_folders", "source.count_evidence"];

/**
 * What aidar_closer may do, and it has one workspace, that of the signed context: table, right and columns. Each table has
 * a policy to read, and one to change whose new row is an end.
 */
const CLOSER_RIGHTS = [
  "source.connection SELECT tenant_id connection_id owner_account_id state row_version row_xid",
  "source.connection UPDATE row_version",
  "source.scope_rule SELECT tenant_id connection_id drive_binding_id kind drive_ref target_ref ended_at",
  "source.scope_rule UPDATE ended_at",
  "source.drive_binding SELECT tenant_id connection_id drive_binding_id drive_ref root_item_ref root_chain root_gone_at stopped_by state knowledge_enabled",
  "source.drive_binding UPDATE state knowledge_enabled",
  "source.folder_binding SELECT tenant_id connection_id drive_binding_id state",
  "source.folder_binding UPDATE state state_since",
  "source.drive_item SELECT tenant_id connection_id drive_item_id drive_binding_id drive_ref native_item_ref kind parent_ref removed_at last_seen_at",
  "source.drive_item UPDATE last_seen_at",
  "source.item_revision SELECT tenant_id item_revision_id drive_item_id",
  "source.evidence SELECT tenant_id connection_id item_revision_id availability",
  "source.evidence UPDATE availability",
  "source.scan_checkpoint SELECT tenant_id drive_binding_id run_id",
  "source.scan_checkpoint UPDATE cursor folder_ref waiting run_id started_at last_outcome last_outcome_at verified_at",
  "source.coverage SELECT tenant_id connection_id folder_class mode",
  "source.coverage UPDATE mode slot_times slots_from verified_through last_outcome last_outcome_at",
  "ops.run SELECT tenant_id run_id",
  "ops.run UPDATE ended_at status",
  "ops.exception SELECT tenant_id kind object_id state",
  "ops.exception UPDATE state closed_at closed_reason",
];
const CLOSER_ENDS: Record<string, string> = {
  "source.connection": "(state = ANY (ARRAY['disconnected'::text, 'removed'::text]))",
  "source.scope_rule": "(ended_at IS NOT NULL)",
  "source.drive_binding": "(state = 'removed'::text) AND (NOT knowledge_enabled)",
  "source.folder_binding": "(state = 'removed'::text)",
  "source.drive_item": "(last_seen_at IS NULL)",
  "source.evidence": "(availability = ANY (ARRAY['revoked'::text, 'suppressed'::text]))",
  "source.scan_checkpoint": "(run_id IS NULL)",
  "source.coverage": "(mode = 'not_connected'::text)",
  "ops.run": "(ended_at IS NOT NULL)",
  "ops.exception": "(state = 'resolved'::text)",
};

const IN_THIS_WORKSPACE = "(tenant_id = ( SELECT access.ctx_tenant() AS ctx_tenant))";

/**
 * PA-01: the entry of a file in an Inbox. A sweep holds the right for the person of its folder only, and a client may write
 * about a person whom it may not read, so these steps take the marker of the file itself.
 */
const INBOX_RIGHTS = [
  "source.drive_item SELECT tenant_id drive_item_id connection_id drive_binding_id drive_ref native_item_ref kind parent_ref current_revision_id removed_at last_seen_at health_subject_id health_also owner_account_id",
  "source.drive_item INSERT tenant_id drive_item_id connection_id drive_binding_id drive_ref native_item_ref kind parent_ref health_subject_id owner_account_id last_seen_at row_xid",
  "source.drive_item UPDATE current_revision_id removed_at drive_binding_id parent_ref last_seen_at owner_account_id",
  "source.item_revision SELECT tenant_id item_revision_id drive_item_id revision_no revision_ref size_bytes digest name_label",
  "source.item_revision INSERT tenant_id item_revision_id drive_item_id revision_no revision_ref size_bytes digest modified_at name_label row_xid",
  "source.evidence SELECT tenant_id evidence_id item_revision_id availability owner_account_id",
  "source.evidence INSERT tenant_id evidence_id kind connection_id item_revision_id source_at health_subject_id health_also owner_account_id row_xid",
  "source.evidence UPDATE availability owner_account_id",
  "source.intake SELECT *",
  "source.intake INSERT *",
  "source.intake UPDATE *",
  "source.filing SELECT tenant_id item_revision_id filing_id",
  "life.event_evidence SELECT tenant_id evidence_id event_id",
  "life.event SELECT tenant_id event_id health_subject_id",
];
/** Table and commands. Each rule is the workspace and nothing else: the functions name the account of the source. */
const INBOX_POLICIES: [string, string[]][] = [
  ["source.drive_item", ["r", "a", "w"]],
  ["source.item_revision", ["r", "a"]],
  ["source.evidence", ["r", "a", "w"]],
  ["source.intake", ["r", "a", "w"]],
  ...["source.folder_binding", "source.filing", "life.event_evidence", "life.event"].map((t): [string, string[]] => [
    t,
    ["r"],
  ]),
];

/**
 * What aidar_ctx may do outside the schemas access and family, which are its own work: for the access list of a job, the
 * gaps of a run, the order of the sweeps, the uploads, the jobs and their lines, receipts, audit rows and the clock. A star is every column.
 */
const CONTEXT_RIGHTS = [
  "source.connection SELECT tenant_id connection_id owner_account_id kind provider state list_ref list_name write_allowed health_subject_id health_also",
  "source.coverage SELECT tenant_id connection_id folder_class mode slot_times slots_from verified_through slot_outcome slot_outcome_at open_failures",
  "source.drive_binding SELECT tenant_id drive_binding_id connection_id state knowledge_enabled",
  "source.folder_binding SELECT tenant_id drive_binding_id state folder_binding_id connection_id logical_destination health_subject_id",
  "source.scan_checkpoint SELECT tenant_id drive_binding_id turn_at",
  "source.upload SELECT tenant_id upload_id account_id folder_binding_id state encrypted_address key_no expires_at",
  "source.upload UPDATE state encrypted_address key_no ended_at",
  ...INBOX_RIGHTS,
  "ops.exception INSERT tenant_id kind object_kind object_id reason next_action owner_account_id health_subject_id",
  "ops.exception SELECT tenant_id kind object_kind object_id state",
  "ops.exception UPDATE state closed_at closed_reason",
  "ops.job SELECT *",
  "ops.job INSERT tenant_id kind object_id account_id scope due_at grant_epoch recurring",
  "ops.job UPDATE due_at state attempt lease_verifier lease_generation lease_expires_at grant_epoch error_class",
  "ops.receipt SELECT *",
  "ops.receipt INSERT *",
  "ops.audit_event INSERT *",
  "ops.revocation_journal INSERT *",
  "ops.tombstone INSERT *",
  "ops.tenant_clock SELECT *",
  "ops.tenant_clock INSERT *",
  "ops.tenant_clock UPDATE change_seq changed_at",
  // XO-03: whether anything else names an event, and whether an entry is hidden.
  "life.obligation SELECT tenant_id obligation_id event_id state",
  "life.proposal SELECT tenant_id proposal_id event_id state health_subject_id health_also current_revision_no",
  "knowledge.case_link SELECT tenant_id event_id decision",
  "source.meeting_revision SELECT tenant_id occurrence_event_id",
  "source.source_event SELECT tenant_id event_id",
  // XO-05: the changes that the operator carries out, and what it reports about them.
  "life.external_target SELECT *",
  "life.external_target UPDATE provider_object_ref entry_ref series_ref occurrence_on occurrence_time first_read_at last_reading last_read_at row_version",
  "life.effect SELECT tenant_id effect_id external_target_id proposal_id revision_no item_no attempt_no writeback_kind before_state attempted_action provider_readback state error_class ended_at ended_as ended_decision_no late_open receipt_id recorded_at asked_at read_at wrote",
  "life.effect UPDATE before_state provider_readback state error_class receipt_id late_open asked_at read_at wrote",
  "life.effect_check SELECT tenant_id effect_id check_no asked_at checked_at outcome readback",
  "life.effect_check UPDATE checked_at outcome readback receipt_id",
  // PA-02: the same changes are those of the last approval (life.approved_change).
  "life.proposal_decision SELECT tenant_id proposal_id revision_no decision decision_no",
  // PA-02: the operator gets a text only under the marker that it was approved with.
  "life.proposal_revision SELECT tenant_id proposal_id revision_no made_under",
];
const OF_A_FAILED_JOB = "((kind = 'job_failed'::text) AND (object_kind = 'job'::text))";

/** The policies of the two on these tables: table, name, command, and the rule for the old and for the new row. */
const SOURCE_POLICIES: string[][] = [
  ...[...new Set(CLOSER_RIGHTS.map((right) => right.split(" ")[0] as string))].map((table) => [
    ...["aidar_closer", table, "closer_read", "r"],
    ...[IN_THIS_WORKSPACE, "-"],
  ]),
  ...Object.entries(CLOSER_ENDS).map(([table, end]) => [
    ...["aidar_closer", table, "closer_end", "w"],
    ...[IN_THIS_WORKSPACE, `(${IN_THIS_WORKSPACE} AND ${end})`],
  ]),
  ...["connection", "drive_binding"].map((t) => ["aidar_ctx", `source.${t}`, "ctx_read", "r", "true", "-"]),
  ...["folder_binding", "scan_checkpoint"].map((t) => [
    ...["aidar_ctx", `source.${t}`, "ctx_read", "r"],
    ...["(( SELECT access.ctx_kind() AS ctx_kind) = 'job_service'::text)", "-"],
  ]),
  ["aidar_ctx", "source.coverage", "ctx_read", "r", IN_THIS_WORKSPACE, "-"],
  ...INBOX_POLICIES.flatMap(([table, commands]) =>
    commands.map((command) => [
      ...["aidar_ctx", table, { r: "inbox_read", a: "inbox_insert", w: "inbox_write" }[command] as string, command],
      ...[command === "a" ? "-" : IN_THIS_WORKSPACE, command === "r" ? "-" : IN_THIS_WORKSPACE],
    ]),
  ),
  ["aidar_ctx", "source.upload", "ctx_read", "r", "true", "-"],
  ...["source.meeting_revision", "source.source_event"].map((t) => [
    "aidar_ctx",
    t,
    "ctx_named",
    "r",
    IN_THIS_WORKSPACE,
    "-",
  ]),
  ["aidar_ctx", "source.upload", "ctx_end", "w", "true", "(state = 'expired'::text)"],
  ["aidar_ctx", "ops.exception", "ctx_read", "r", OF_A_FAILED_JOB, "-"],
  [
    ...["aidar_ctx", "ops.exception", "ctx_end", "w"],
    ...[OF_A_FAILED_JOB, OF_A_FAILED_JOB.replace(/\)$/, " AND (state = 'resolved'::text))")],
  ],
  [
    ...["aidar_ctx", "ops.exception", "ctx_failed", "a"],
    ...["-", OF_A_FAILED_JOB.replace(/\)$/, " AND (state = 'open'::text))")],
  ],
];

/** The only tables with a workspace whose rows a closure leaves: states and times, and no content. */
export const KEPT_BY_A_CLOSURE = ["access.tenant", "access.closure_request", "ops.revocation_journal"];

/** What the eraser may do beside deleting: a closure is done. */
const ERASER_UPDATES = ["access.closure_request state"];

/** What it reads beside the keys and the columns that name another row: table and column. */
const ERASER_READS = [
  ...["table_name", "key_columns", "erase"].map((column) => `ops.export_object ${column}`),
  ...["tenant_id", "request_id", "state", "closed_at"].map((column) => `access.closure_request ${column}`),
];

/** Its policies beside the two that every table of the register has: table, name, command and rule. */
const ERASER_POLICIES = [
  [
    ...["access.closure_request", "erase_read", "r"],
    "(tenant_id = ( SELECT access.erasing_tenant() AS erasing_tenant))",
  ],
  [
    ...["access.closure_request", "erase_end", "w"],
    "((tenant_id = ( SELECT access.erasing_tenant() AS erasing_tenant)) AND (state = 'running'::text)) check " +
      "((tenant_id = ( SELECT access.erasing_tenant() AS erasing_tenant)) AND (state = 'done'::text))",
  ],
];

/** Registries of the schema itself. They hold no tenant data, so they carry no row security. */
export const REGISTRIES = ["ops.export_object", "ops.schema_migration"];

/** Class T tables with neither a health marker nor a parent row, each with its reason. */
export const UNMARKED = ["ops.tenant_clock"]; // one integer per tenant, no content

/** Version, evidence, receipt, audit and log tables: the runtime role inserts and reads, and changes nothing. */
export const APPEND_ONLY = [
  "ops.receipt",
  "ops.audit_event",
  "access.consent_event",
  "source.item_revision",
  "source.locator",
  "source.source_event",
  "life.event_version",
  "life.event_evidence",
  "life.proposal_revision",
  "report.daily_log",
  "life.claim_decision",
  "knowledge.node_version",
  "knowledge.decision",
  "knowledge.edge_basis",
  "health.examination",
  "health.report_revision",
  "health.panel",
  "health.lab_results",
  ...["life.proposal_item", "life.proposal_decision", "life.record_version", "life.urgent_notice_event"],
  ...["knowledge.wiki_authored_section", "health.report_edition", "health.health_sample", "health.health_period"],
  ...["health.historical_evidence", "report.brief_section", "report.delivery", "report.monitor_result"],
  ...["report.projection_history", "report.period_summary", "report.kept_edition"],
  ...["ops.version_history", "ops.permission_history", "family.family_change_log"],
];

/** Policies for roles other than aidar_app: section 04, "Cross-tenant reach" and "Other roles". */
export const CONTROL_POLICIES = new Set([
  "access.signing_key ddl_all aidar_ddl *",
  "access.signing_key ctx_read aidar_ctx r",
  "access.write_route ctx_read aidar_ctx r",
  ...["account", "identity", "tenant", "membership", "subject", "session", "client_grant", "client_token"].flatMap(
    (t) => [`access.${t} ctx_read aidar_ctx r`, `access.${t} ctx_insert aidar_ctx a`],
  ),
  ...['"grant"', "widget_grant", "device_binding", "service_credential"].map((t) => `access.${t} ctx_read aidar_ctx r`),
  ...["tenant", "session", "client_grant", "client_token", "widget_grant", "device_binding"].map(
    (t) => `access.${t} ctx_update aidar_ctx w`,
  ),
  "access.consent_event ctx_insert aidar_ctx a",
  "access.client_request ctx_read aidar_ctx r",
  "access.client_request ctx_insert aidar_ctx a",
  "access.client_request ctx_expire aidar_ctx d",
  "access.writer_role ctx_read aidar_ctx r",
  "access.writer_role ctx_insert aidar_ctx a",
  "access.writer_role ctx_update aidar_ctx w",
  ...["ctx_read aidar_ctx r", "ctx_insert aidar_ctx a", "ctx_update aidar_ctx w", "ctx_end aidar_ctx d"].map(
    (policy) => `access.operator_task ${policy}`,
  ),
  "ops.job ctx_read aidar_ctx r",
  "ops.job ctx_update aidar_ctx w",
  // Until 0059 aidar_ctx ended what rests on a source. From there on aidar_closer does, and aidar_ctx keeps five of these.
  ...[
    "connection",
    "scope_rule",
    "drive_binding",
    "folder_binding",
    "evidence",
    "scan_checkpoint",
    "coverage",
    "upload",
  ].flatMap((t) => [`source.${t} ctx_read aidar_ctx r`, `source.${t} ctx_end aidar_ctx w`]),
  ...["ops.run", "ops.exception", "source.drive_item"].flatMap((t) => [
    `${t} ctx_read aidar_ctx r`,
    `${t} ctx_end aidar_ctx w`,
  ]),
  "source.item_revision ctx_read aidar_ctx r",
  // Only between two migrations of an upgrade: 0031 makes these five, and KD-03 removes them again.
  ...["life.proposal", "life.proposal_revision", "knowledge.decision", "knowledge.edge_basis"].map(
    (t) => `${t} ctx_read aidar_ctx r`,
  ),
  "life.proposal ctx_end aidar_ctx w",
  "ops.audit_event ctx_insert aidar_ctx a",
  "ops.tenant_clock ctx_read aidar_ctx r",
  "ops.tenant_clock ctx_insert aidar_ctx a",
  "ops.tenant_clock ctx_update aidar_ctx w",
  "ops.receipt ctx_read aidar_ctx r",
  "ops.receipt ctx_insert aidar_ctx a",
  ...["shared_space", "visibility", "join_link"].flatMap((t) => [
    `family.${t} ctx_read aidar_ctx r`,
    `family.${t} ctx_insert aidar_ctx a`,
    `family.${t} ctx_update aidar_ctx w`,
  ]),
  // XO-03: one word about an event of this workspace: whether anything else names it, and whether an entry is hidden.
  ...["life.obligation", "life.proposal", "knowledge.case_link", "life.external_target"].map(
    (table) => `${table} ctx_named aidar_ctx r`,
  ),
  // XO-05: the changes that the operator carries out, and what it reports about them.
  ...["life.effect", "life.effect_check", "life.proposal_decision", "life.proposal_revision"].map(
    (table) => `${table} ctx_named aidar_ctx r`,
  ),
  ...["life.external_target", "life.effect", "life.effect_check"].map((table) => `${table} ctx_report aidar_ctx w`),
  ...SOURCE_POLICIES.map(([role, table, name, command]) => `${table} ${name} ${role} ${command}`),
  // The closure of a workspace: its request, and what ends with it. Each is bound to the job of this closure.
  ...["ctx_read aidar_ctx r", "ctx_request aidar_ctx a", "ctx_cancel aidar_ctx w", "ctx_begin aidar_ctx w"].map(
    (policy) => `access.closure_request ${policy}`,
  ),
  "ops.job ctx_closure aidar_ctx a",
  "ops.job ctx_rebuild aidar_ctx a",
  "ops.exception ctx_failed aidar_ctx a",
  "access.account ctx_close aidar_ctx w",
  "access.connector ctx_closing aidar_ctx r",
  "access.connector ctx_close aidar_ctx w",
  ...["identity", "session", "widget_grant", "client_token"].map((t) => `access.${t} ctx_close aidar_ctx d`),
  "ops.tombstone ctx_insert aidar_ctx a",
  "ops.revocation_journal ctx_insert aidar_ctx a",
]);

/** The roles without login that own what the migrations make. aidar_migrator may act as each of them, and nobody else. */
const DEFINER_ROLES = ["aidar_ctx", "aidar_census", "aidar_eraser", "aidar_marker", "aidar_closer"];
const OWNER_ROLES = ["aidar_ddl", ...DEFINER_ROLES];
const LOGIN_ROLES = ["aidar_migrator", "aidar_app", "aidar_export"];
const DESIGN_ROLES = [...OWNER_ROLES, ...LOGIN_ROLES, "aidar_loader", "aidar_restore"];
const NAMESPACES = `select oid, nspname from pg_namespace
  where nspname in ('access','source','life','health','family','knowledge','report','ops','api','mig','rst')`;

export type Stage = "bootstrap" | "migration" | "release";
export type Violation = { check: string; object: string; detail: string };
/** Which parts of the schema are there: the migrations before them run without. A release has all of them, or fails. */
type Parts = { erase: boolean; daily: boolean; marker: boolean; closer: boolean };
type Check = { id: string; stages: Stage[]; sql: string; values?: (parts: Parts) => unknown[]; needs?: keyof Parts };

const EVERY: Stage[] = ["bootstrap", "migration", "release"];
const AFTER_BOOTSTRAP: Stage[] = ["migration", "release"];

const CHECKS: Check[] = [
  {
    id: "schema-owner",
    stages: EVERY,
    sql: `select n.nspname as object, 'schema owned by ' || pg_get_userbyid(s.nspowner) as detail
      from (${NAMESPACES}) n join pg_namespace s on s.oid = n.oid
      where pg_get_userbyid(s.nspowner) <> 'aidar_ddl'`,
  },
  {
    id: "object-owner",
    stages: EVERY,
    sql: `with ns as (${NAMESPACES}), objects as (
        select n.nspname || '.' || c.relname as object, c.relkind::text as kind, c.relowner as owner
          from pg_class c join ns n on n.oid = c.relnamespace
        union all
        select n.nspname || '.' || p.proname, 'function', p.proowner from pg_proc p join ns n on n.oid = p.pronamespace
        union all
        select n.nspname || '.' || t.typname, 'type', t.typowner from pg_type t join ns n on n.oid = t.typnamespace)
      select object, kind || ' owned by ' || pg_get_userbyid(owner) as detail from objects
      where case when kind = 'function' and object = any ($1) then pg_get_userbyid(owner) <> 'aidar_census'
                 when kind = 'function' and object = any ($2) then pg_get_userbyid(owner) <> 'aidar_eraser'
                 when kind = 'function' and object = any ($3) then pg_get_userbyid(owner) <> 'aidar_marker'
                 when kind = 'function' and object = any ($4) then pg_get_userbyid(owner) <> 'aidar_closer'
                 when kind = 'function' then pg_get_userbyid(owner) not in ('aidar_ddl', 'aidar_ctx')
                 else pg_get_userbyid(owner) <> 'aidar_ddl' end`,
    // Until their migration the functions of aidar_closer belong to aidar_ctx.
    values: ({ closer }) => [CENSUS_FUNCTIONS, ERASER_FUNCTIONS, MARKER_FUNCTIONS, closer ? CLOSER_FUNCTIONS : []],
  },
  {
    id: "role-attributes",
    stages: EVERY,
    sql: `select rolname as object, 'can bypass row security or administer the server' as detail from pg_roles
      where rolname = any ($1) and (rolsuper or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication)
      union all
      select required, 'does not exist' from unnest($2::text[]) required
      where not exists (select 1 from pg_roles where rolname = required)`,
    values: () => [DESIGN_ROLES, [...OWNER_ROLES, ...LOGIN_ROLES]],
  },
  {
    id: "role-membership",
    stages: EVERY,
    sql: `with recursive up(member, roleid) as (
        select m.member, m.roleid from pg_auth_members m where m.member in (select oid from pg_roles where rolname = any ($1))
        union
        select up.member, m.roleid from pg_auth_members m join up on m.member = up.roleid)
      select pg_get_userbyid(member) as object, 'member of ' || pg_get_userbyid(roleid) as detail from up
      where not (pg_get_userbyid(member) = 'aidar_migrator' and pg_get_userbyid(roleid) = any ($2))
      union all
      select pg_get_userbyid(m.member), 'may act as ' || pg_get_userbyid(m.roleid) from pg_auth_members m
      where pg_get_userbyid(m.roleid) = any ($1) and (m.set_option or m.inherit_option)
        and not (pg_get_userbyid(m.member) = 'aidar_migrator' and not m.inherit_option
                 and pg_get_userbyid(m.roleid) = any ($2))`,
    values: () => [DESIGN_ROLES, OWNER_ROLES],
  },
  {
    id: "loader-and-restore-closed",
    stages: EVERY,
    sql: `select rolname as object, 'can log in outside an authorized migration or restore' as detail
        from pg_roles where rolname in ('aidar_loader', 'aidar_restore') and rolcanlogin
      union all
      select nspname, 'schema exists outside an authorized migration or restore'
        from pg_namespace where nspname in ('mig', 'rst')
      union all
      select polrelid::regclass::text, 'policy ' || polname || ' names a closed role' from pg_policy
      where exists (select 1 from unnest(polroles) r where pg_get_userbyid(r) in ('aidar_loader', 'aidar_restore'))`,
  },
  {
    id: "login-roles-own-nothing",
    stages: EVERY,
    sql: `select pg_get_userbyid(d.refobjid) as object, 'owns ' || pg_describe_object(d.classid, d.objid, d.objsubid) as detail
      from pg_shdepend d where d.deptype = 'o' and d.refclassid = 'pg_authid'::regclass
        and pg_get_userbyid(d.refobjid) = any ($1)
        and d.dbid in (0, (select oid from pg_database where datname = current_database()))`,
    values: () => [[...LOGIN_ROLES, "aidar_loader", "aidar_restore"]],
  },
  {
    id: "no-create",
    stages: EVERY,
    sql: `select r as object, 'may create temporary objects' as detail from unnest($1::text[]) r
        where has_database_privilege(r, current_database(), 'TEMPORARY')
      union all
      select r, 'may create schemas' from unnest($1::text[]) r where has_database_privilege(r, current_database(), 'CREATE')
      union all
      select r, 'may create objects in schema ' || n.nspname from unnest($1::text[] || $2::text[]) r,
        pg_namespace n where n.nspname !~ '^pg_(temp|toast)' and has_schema_privilege(r, n.oid, 'CREATE')
      union all
      select 'PUBLIC', 'may create objects in schema ' || n.nspname from pg_namespace n, aclexplode(n.nspacl) a
        where a.grantee = 0 and a.privilege_type = 'CREATE'
      union all
      select 'PUBLIC', 'may create temporary objects' from pg_database d,
        aclexplode(coalesce(d.datacl, acldefault('d', d.datdba))) a
        where d.datname = current_database() and a.grantee = 0 and a.privilege_type = 'TEMPORARY'`,
    values: () => [LOGIN_ROLES, DEFINER_ROLES],
  },
  {
    id: "function-search-path",
    stages: EVERY,
    sql: `select p.oid::regprocedure::text as object,
        'search path: ' || coalesce((select c from unnest(p.proconfig) c where c like 'search_path=%'), 'none') as detail
      from pg_proc p join (${NAMESPACES}) n on n.oid = p.pronamespace
      where not exists (select 1 from unnest(p.proconfig) c
        where c = 'search_path=pg_catalog, ' || n.nspname || ', pg_temp')`,
  },
  {
    id: "definer-functions",
    stages: EVERY,
    sql: `select p.oid::regprocedure::text as object, 'definer function owned by ' || pg_get_userbyid(p.proowner) as detail
      from pg_proc p join (${NAMESPACES}) n on n.oid = p.pronamespace
      where p.prosecdef and pg_get_userbyid(p.proowner) <> all ($1)`,
    values: () => [DEFINER_ROLES],
  },
  {
    id: "public-execute",
    stages: EVERY,
    sql: `select p.oid::regprocedure::text as object, 'PUBLIC may execute it' as detail
      from pg_proc p join (${NAMESPACES}) n on n.oid = p.pronamespace,
        aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
      where a.grantee = 0`,
  },
  {
    id: "api-route",
    stages: AFTER_BOOTSTRAP,
    sql: `select p.oid::regprocedure::text as object, 'does not start with access.require_route' as detail
      from pg_proc p join pg_language l on l.oid = p.prolang
      where p.pronamespace = 'api'::regnamespace and 'api.' || p.proname <> all ($1)
        and not (l.lanname = 'plpgsql'
          and p.prosrc ~* '^\\s*(declare\\y((?!\\ybegin\\y).)*)?begin\\s+perform\\s+access\\.require_route\\(')`,
    values: () => [CENSUS_FUNCTIONS],
  },
  {
    id: "extension-schema",
    stages: EVERY,
    sql: `select pg_describe_object(d.classid, d.objid, 0) as object, 'not an extension member' as detail
      from (select 'pg_class'::regclass as classid, oid as objid, relnamespace as ns from pg_class
            union all select 'pg_proc'::regclass, oid, pronamespace from pg_proc) d
      where d.ns = 'ext'::regnamespace and not exists (select 1 from pg_depend x
        where x.classid = d.classid and x.objid = d.objid and x.deptype = 'e')
      union all
      select oid::regprocedure::text, 'definer function' from pg_proc where pronamespace = 'ext'::regnamespace and prosecdef
      union all
      select oid::regclass::text, 'table' from pg_class where relnamespace = 'ext'::regnamespace and relkind in ('r','p')
      union all
      select e, 'extension missing or in another schema' from unnest(array['pgcrypto','btree_gist','pg_trgm','vector']) e
      where not exists (select 1 from pg_extension x where x.extname = e and x.extnamespace = 'ext'::regnamespace)`,
  },
  {
    id: "forced-row-security",
    stages: AFTER_BOOTSTRAP,
    sql: `select c.oid::regclass::text as object, 'row security is not enabled and forced' as detail
      from pg_class c join (${NAMESPACES}) n on n.oid = c.relnamespace
      where c.relkind in ('r', 'p') and not (c.relrowsecurity and c.relforcerowsecurity)
        and n.nspname || '.' || c.relname <> all ($1)`,
    values: () => [REGISTRIES],
  },
  {
    id: "views-check-the-caller",
    stages: AFTER_BOOTSTRAP,
    sql: `select c.oid::regclass::text as object, 'a view must be security_invoker, a materialized view is not allowed' as detail
      from pg_class c join (${NAMESPACES}) n on n.oid = c.relnamespace
      where (c.relkind = 'v' and not coalesce(c.reloptions, '{}') && array['security_invoker=true', 'security_invoker=on'])
         or c.relkind = 'm'`,
  },
  {
    id: "health-marker",
    stages: AFTER_BOOTSTRAP,
    sql: `select p.polrelid::regclass::text as object,
        'policy ' || p.polname || ' tests neither the health marker, the permitted subjects nor a parent row' as detail
      from pg_policy p join pg_class c on c.oid = p.polrelid join (${NAMESPACES}) n on n.oid = c.relnamespace
      where n.nspname || '.' || c.relname <> all ($1)
        and p.polpermissive
        and exists (select 1 from unnest(p.polroles) r where pg_get_userbyid(r) = 'aidar_app')
        and coalesce(pg_get_expr(p.polqual, p.polrelid), pg_get_expr(p.polwithcheck, p.polrelid)) !~
            '(health_subject_id|subject_id = ANY|ctx_spaces|EXISTS)'`,
    values: () => [UNMARKED],
  },
  {
    id: "app-policy-tenant",
    stages: AFTER_BOOTSTRAP,
    sql: `select p.polrelid::regclass::text as object, 'policy ' || p.polname || ' does not match the tenant' as detail
      from pg_policy p
      where p.polpermissive
        and exists (select 1 from unnest(p.polroles) r where r = 0 or pg_get_userbyid(r) = 'aidar_app')
        and (coalesce(pg_get_expr(p.polqual, p.polrelid), pg_get_expr(p.polwithcheck, p.polrelid)) !~ 'ctx_tenant|ctx_spaces'
          or coalesce(pg_get_expr(p.polwithcheck, p.polrelid), 'ctx_tenant') !~ 'ctx_tenant|ctx_spaces')`,
  },
  {
    id: "control-policies",
    stages: AFTER_BOOTSTRAP,
    sql: `select p.polrelid::regclass::text as object, p.polname || ' ' || coalesce(nullif(pg_get_userbyid(r), 'unknown (OID=0)'), 'PUBLIC')
          || ' ' || p.polcmd::text as detail
      from pg_policy p, unnest(p.polroles) r
      where pg_get_userbyid(r) not in ('aidar_app', 'aidar_eraser', 'aidar_marker')
        and not (p.polname = 'export_read' and p.polcmd = 'r' and pg_get_userbyid(r) = 'aidar_export'
                 and pg_get_expr(p.polqual, p.polrelid) = $1)
        and not (p.polname = 'census_read' and p.polcmd = 'r' and pg_get_userbyid(r) = 'aidar_census'
                 and pg_get_expr(p.polqual, p.polrelid) = $2)`,
    values: () => [
      "(( SELECT access.ctx_kind() AS ctx_kind) = 'export'::text)",
      "((( SELECT access.ctx_kind() AS ctx_kind) = 'export'::text) OR (SESSION_USER = 'aidar_migrator'::name))",
    ],
  },
  {
    id: "erase-register",
    stages: AFTER_BOOTSTRAP,
    needs: "erase",
    sql: `with o as (select table_name, erase = 'closure' as goes, exists (select 1 from pg_attribute a where a.attrelid = table_name
          and a.attname in ('tenant_id', 'space_id') and not a.attisdropped) as owned from ops.export_object)
      select table_name::text as object, 'its rows would stay after a closure' as detail from o
        where owned and not goes and table_name::text <> all ($1)
      union all
      select c.conrelid::regclass::text, 'a row that stays refers to ' || c.confrelid::regclass || ', whose rows go' from pg_constraint c
        join o a on a.table_name = c.conrelid and not a.goes join o b on b.table_name = c.confrelid and b.goes where c.contype = 'f'
      union all
      select table_name::text, 'the foreign keys give it no place in the order of deletion' from ops.erase_order() where place is null`,
    values: () => [KEPT_BY_A_CLOSURE],
  },
  {
    id: "eraser-policies",
    stages: AFTER_BOOTSTRAP,
    needs: "erase",
    // Names are compared as text, because aidar_migrator holds no USAGE on the data schemas.
    sql: `with expected as (
        select o.table_name::text as table_name, n.name, n.cmd, case
            when o.table_name::text = 'family.shared_space' then '(ended_with = ( SELECT access.erasing_request() AS erasing_request))'
            when exists (select 1 from pg_attribute a where a.attrelid = o.table_name and a.attname = 'tenant_id')
              then '(tenant_id = ( SELECT access.erasing_tenant() AS erasing_tenant))'
            else '(space_id IN ( SELECT access.erasing_spaces() AS erasing_spaces))' end as rule
          from ops.export_object o, (values ('erase_read', 'r'), ('erase_delete', 'd')) n (name, cmd) where o.erase = 'closure'
        union all
        select x.t, x.name, x.cmd, x.rule from unnest($1::text[], $2::text[], $3::text[], $4::text[]) x (t, name, cmd, rule)),
      present as (select p.polrelid::regclass::text as table_name, p.polname::text as name, p.polcmd::text as cmd,
          regexp_replace(pg_get_expr(p.polqual, p.polrelid), '\\s+', ' ', 'g') || coalesce(' check ' || pg_get_expr(p.polwithcheck, p.polrelid), '') as rule
        from pg_policy p where exists (select 1 from unnest(p.polroles) r where pg_get_userbyid(r) = 'aidar_eraser'))
      select table_name as object, 'a policy of aidar_eraser that no rule names: ' || name || ' ' || cmd || ' ' || rule as detail
        from (table present except table expected) x
      union all
      select table_name, 'aidar_eraser has no policy ' || name || ' ' || cmd || ' ' || rule from (table expected except table present) x`,
    values: ({ daily }) => {
      const policies = [...ERASER_POLICIES, ...(daily ? EXPIRY_POLICIES : [])];
      return [0, 1, 2, 3].map((i) => policies.map((policy) => policy[i]));
    },
  },
  {
    id: "eraser-rights",
    stages: AFTER_BOOTSTRAP,
    needs: "erase",
    sql: `with t as materialized (select c.oid::regclass as name, coalesce(o.erase = 'closure', false) as goes
          from pg_class c join (${NAMESPACES}) n on n.oid = c.relnamespace left join ops.export_object o on o.table_name = c.oid
          where c.relkind in ('r', 'p')),
      w as materialized (select t.name, case when t.goes then ops.erase_columns(t.name) else '{}' end
          || array(select split_part(x, ' ', 2) from unnest($1::text[]) x where split_part(x, ' ', 1) = t.name::text) as columns from t)
      select w.name::text as object, 'aidar_eraser ' || case when a.attname = any (w.columns) then 'cannot' else 'may' end || ' read ' || a.attname as detail
        from w join pg_attribute a on a.attrelid = w.name and a.attnum > 0 and not a.attisdropped
        where has_column_privilege('aidar_eraser', w.name, a.attnum, 'SELECT') <> (a.attname = any (w.columns))
      union all
      select t.name::text, 'aidar_eraser ' || case when t.goes then 'cannot' else 'may' end || ' delete' from t
        where has_table_privilege('aidar_eraser', t.name, 'DELETE') <> t.goes
      union all
      select t.name::text, 'aidar_eraser may ' || p from t, unnest(array['INSERT', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) p
        where has_table_privilege('aidar_eraser', t.name, p)
      union all
      select t.name::text, 'aidar_eraser may change ' || a.attname from t join pg_attribute a on a.attrelid = t.name and a.attnum > 0 and not a.attisdropped
        where has_column_privilege('aidar_eraser', t.name, a.attnum, 'UPDATE') and t.name || ' ' || a.attname <> all ($2)`,
    values: ({ daily }) => [[...ERASER_READS, ...(daily ? EXPIRY_READS : [])], ERASER_UPDATES],
  },
  {
    // Every table of class T and P says which of its columns name a record, so no kind of record is forgotten.
    id: "marker-path",
    stages: AFTER_BOOTSTRAP,
    needs: "marker",
    sql: "select table_name as object, detail from ops.marker_gaps()",
  },
  {
    id: "marker-policies",
    stages: AFTER_BOOTSTRAP,
    needs: "marker",
    sql: `with tables as (select table_name::text as name, marker_path ->> 'form' as form from ops.export_object),
      expected as (select name, 'marker_read r ' || $1 as policy from tables where form <> 'none' or name = 'ops.tenant_clock'
        union all select name, 'marker_write w ' || $1 || ' check ' || $1 from tables where form not in ('none', 'child') or name = 'ops.tenant_clock'),
      present as (select p.polrelid::regclass::text as name, p.polname || ' ' || p.polcmd::text || ' ' || coalesce(pg_get_expr(p.polqual, p.polrelid), 'none')
          || coalesce(' check ' || pg_get_expr(p.polwithcheck, p.polrelid), '') as policy
        from pg_policy p where exists (select 1 from unnest(p.polroles) r where pg_get_userbyid(r) = 'aidar_marker'))
      select name as object, 'a policy of aidar_marker that no rule names: ' || policy as detail from (table present except table expected) x
      union all
      select name, 'aidar_marker has no policy ' || policy from (table expected except table present) x`,
    values: () => ["(tenant_id = ( SELECT access.ctx_tenant() AS ctx_tenant))"],
  },
  {
    id: "marker-rights",
    stages: AFTER_BOOTSTRAP,
    needs: "marker",
    sql: `with t as materialized (select c.oid::regclass as name,
          ops.marker_reads(c.oid) || array(select split_part(x, ' ', 2) from unnest($1::text[]) x where split_part(x, ' ', 1) = c.oid::regclass::text) as reads,
          ops.marker_writes(c.oid) || array(select split_part(x, ' ', 2) from unnest($2::text[]) x where split_part(x, ' ', 1) = c.oid::regclass::text) as writes
        from pg_class c join (${NAMESPACES}) n on n.oid = c.relnamespace where c.relkind in ('r', 'p'))
      select t.name::text as object, 'aidar_marker ' || case when a.attname = any (w.columns) then 'cannot ' else 'may ' end || w.verb || ' ' || a.attname as detail
        from t cross join lateral (values ('SELECT', 'read', t.reads), ('UPDATE', 'change', t.writes)) w (privilege, verb, columns)
          join pg_attribute a on a.attrelid = t.name and a.attnum > 0 and not a.attisdropped
        where has_column_privilege('aidar_marker', t.name, a.attnum, w.privilege) <> (a.attname = any (w.columns))
      union all
      select t.name::text, 'aidar_marker may ' || p from t, unnest(array['INSERT', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) p
        where has_table_privilege('aidar_marker', t.name, p)
      union all
      select t.name::text, 'aidar_marker cannot run ' || f from t, ops.row_functions(t.name) f
        where t.writes <> '{}' and not has_function_privilege('aidar_marker', f, 'EXECUTE')
      union all
      select t.name::text, 'aidar_app may change the marker of a row: ' || a.attname from t join pg_attribute a on a.attrelid = t.name and not a.attisdropped
        where a.attname in ('health_subject_id', 'health_also', 'health_taken', 'key_row') and has_column_privilege('aidar_app', t.name, a.attnum, 'UPDATE')`,
    values: () => [MARKER_READS, MARKER_WRITES],
  },
  {
    id: "source-rights",
    stages: ["release"],
    needs: "closer",
    sql: `with c as materialized (select c.oid, c.oid::regclass::text as name, n.nspname from pg_class c join (${NAMESPACES}) n on n.oid = c.relnamespace
          where c.relkind in ('r', 'p')),
        told as materialized (select x[1] as role, x[2] as name, x[3] as verb, x[4:] as columns from (select string_to_array(t, ' ') as x from unnest($1::text[]) t) s)
      select c.name as object, r.role || case when has_column_privilege(r.role, c.oid, a.attnum, v.verb) then ' may ' else ' cannot ' end || v.verb || ' ' || a.attname as detail
        from c cross join (values ('aidar_closer'), ('aidar_ctx')) r (role) cross join (values ('SELECT'), ('INSERT'), ('UPDATE')) v (verb)
          join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
        where (r.role = 'aidar_closer' or c.nspname not in ('access', 'family'))
          and has_column_privilege(r.role, c.oid, a.attnum, v.verb) <> exists (select 1 from told t where t.role = r.role and t.name = c.name and t.verb = v.verb
            and (a.attname = any (t.columns) or '*' = any (t.columns)))
      union all
      select c.name, r.role || ' may ' || p from c cross join (values ('aidar_closer'), ('aidar_ctx')) r (role), unnest(array['DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) p
        where (r.role = 'aidar_closer' or c.nspname not in ('access', 'family')) and has_table_privilege(r.role, c.oid, p)
      union all
      select t.name, t.role || ' has a right on a table that is not there' from told t where not exists (select 1 from c where c.name = t.name)
      union all
      select distinct c.name, 'aidar_closer cannot run ' || f from c, ops.row_functions(c.oid) f
        where exists (select 1 from told t where t.role = 'aidar_closer' and t.name = c.name and t.verb = 'UPDATE') and not has_function_privilege('aidar_closer', f, 'EXECUTE')
      union all
      select c.name, 'the policy ' || p.polname || ' is not the one of the design' from pg_policy p join c on c.oid = p.polrelid
        where (p.polroles = array['aidar_closer'::regrole::oid] or p.polroles = array['aidar_ctx'::regrole::oid] and (c.nspname = 'source' or c.name = 'ops.exception'))
          and not exists (select 1 from jsonb_array_elements($2::jsonb) w where w = jsonb_build_array(pg_get_userbyid(p.polroles[1]), c.name, p.polname, p.polcmd,
            coalesce(pg_get_expr(p.polqual, p.polrelid), '-'), coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '-')))`,
    values: () => [
      [
        ...CLOSER_RIGHTS.map((right) => `aidar_closer ${right}`),
        ...CONTEXT_RIGHTS.map((right) => `aidar_ctx ${right}`),
      ],
      JSON.stringify(SOURCE_POLICIES),
    ],
  },
  {
    id: "credential-columns",
    stages: AFTER_BOOTSTRAP,
    sql: `select a.attrelid::regclass::text as object, r || ' may read ' || a.attname as detail
      from pg_attribute a join pg_class c on c.oid = a.attrelid join (${NAMESPACES}) n on n.oid = c.relnamespace,
        unnest(array['aidar_app', 'aidar_export', 'aidar_census']) r
      where a.attnum > 0 and not a.attisdropped and a.attname in ('verifier', 'secret', 'lease_verifier', 'encrypted_token_ref', 'encrypted_address', 'code_challenge')
        and has_column_privilege(r, a.attrelid, a.attnum, 'SELECT')`,
  },
  {
    id: "register",
    stages: AFTER_BOOTSTRAP,
    sql: `select c.oid::regclass::text as object, 'no row in ops.export_object' as detail
      from pg_class c join (${NAMESPACES}) n on n.oid = c.relnamespace
      where c.relkind in ('r', 'p') and not exists (select 1 from ops.export_object o where o.table_name = c.oid)`,
  },
  {
    id: "exported-tables",
    stages: AFTER_BOOTSTRAP,
    sql: `with o as (select * from ops.export_object where treatment = 'exported')
      select table_name::text as object, 'no row_xid column of type xid8' as detail from o
        where not exists (select 1 from pg_attribute where attrelid = table_name and attname = 'row_xid'
                          and atttypid = 'xid8'::regtype and attnotnull)
      union all
      select table_name::text, 'no change stamp trigger' from o where not exists (
        select 1 from pg_trigger where tgrelid = table_name and tgfoid = 'ops.stamp_row'::regproc and tgenabled = 'O' and tgtype = 23)
      union all
      select table_name::text, 'the delete trigger does not match the key columns' from o where not exists (
        select 1 from pg_trigger where tgrelid = table_name and tgfoid = 'ops.bury_row'::regproc and tgenabled = 'O' and tgtype = 9
          and tgargs = (select string_agg(convert_to(k, 'utf8') || '\\x00'::bytea, ''::bytea order by i) from unnest(key_columns) with ordinality u(k, i)))
      union all
      select table_name::text, 'key columns are not the primary key' from o where key_columns is distinct from (
        select array_agg(a.attname::text order by k.i) from pg_index i, unnest(i.indkey) with ordinality k(attnum, i), pg_attribute a
        where i.indrelid = table_name and i.indisprimary and a.attrelid = i.indrelid and a.attnum = k.attnum)
      union all
      select table_name::text, 'no policy ' || p from o, unnest(array['export_read', 'census_read']) p
        where not exists (select 1 from pg_policy where polrelid = table_name and polname = p)
      union all
      select table_name::text, 'aidar_export cannot read ' || a.attname from o, pg_attribute a
        where a.attrelid = table_name and a.attnum > 0 and not a.attisdropped
          and has_column_privilege('aidar_export', table_name, a.attnum, 'SELECT') = (a.attname = any (excluded_columns))
      union all
      select table_name::text, 'an excluded column does not exist: ' || x from o, unnest(excluded_columns) x
        where not exists (select 1 from pg_attribute where attrelid = table_name and attname = x)`,
  },
  {
    id: "restricting-state",
    stages: AFTER_BOOTSTRAP,
    sql: `select table_name::text as object, 'journaled, but has no journal trigger or no restricting columns' as detail
        from ops.export_object where journaled and (
          not exists (select 1 from pg_trigger where tgrelid = table_name and tgfoid = 'ops.journal_revocation'::regproc and tgenabled = 'O')
          or (treatment = 'exported' and cardinality(restricting_columns) = 0))
      union all
      select o.table_name::text, 'column ' || a.attname || ' can restrict, but there are neither restricting columns nor a reason'
        from ops.export_object o join pg_attribute a on a.attrelid = o.table_name and a.attnum > 0 and not a.attisdropped
        where a.attname in ('state','status','availability','role','scopes','record_types','valid_from','valid_to','revoked_at','health_subject_id','health_also')
          and a.attname <> all (o.restricting_columns) and o.reason is null
      union all
      select o.table_name::text, 'the health marker ' || a.attname || ' is no restricting column, and no reason can excuse that'
        from ops.export_object o join pg_attribute a on a.attrelid = o.table_name and a.attnum > 0 and not a.attisdropped
        where o.treatment = 'exported' and a.attname in ('health_subject_id', 'health_also') and a.attname <> all (o.restricting_columns)
          and o.reason is not null`,
  },
  {
    id: "append-only",
    stages: AFTER_BOOTSTRAP,
    // Compared by name, not by regclass: aidar_migrator holds no USAGE on the data schemas. A health or family table with
    // superseded_by keeps every version of a record as a row, so it only grows, whether the list names it or not.
    sql: `select n.nspname || '.' || c.relname as object, 'aidar_app holds ' || p as detail
      from pg_class c join (${NAMESPACES}) n on n.oid = c.relnamespace, unnest(array['UPDATE','DELETE','TRUNCATE']) p
      where c.relkind = 'r' and (n.nspname || '.' || c.relname = any ($1)
          or 2 = (select count(*) from pg_attribute where attrelid = c.oid and attname in ('superseded_by', 'row_version')
                  and not attisdropped and n.nspname in ('health', 'family')))
        and (has_table_privilege('aidar_app', c.oid, p) or (p = 'UPDATE' and has_any_column_privilege('aidar_app', c.oid, p)))`,
    values: () => [APPEND_ONLY],
  },
  {
    id: "production-clock",
    stages: ["release"],
    sql: `select 'ops.clock_now()' as object, 'the body is not the production body' as detail
      where (select encode(sha256(convert_to(prosrc, 'utf8')), 'hex') from pg_proc where oid = 'ops.clock_now()'::regprocedure)
        is distinct from encode(sha256(convert_to(' select clock_timestamp() ', 'utf8')), 'hex')`,
  },
  {
    id: "test-objects",
    stages: ["release"],
    sql: `select nspname as object, 'test schema in a release' as detail from pg_namespace where nspname = 'conformance'`,
  },
];

export async function findViolations(client: ClientBase, stage: Stage): Promise<Violation[]> {
  const violations: Violation[] = [];
  const { rows: found } = await client.query(
    `select exists (select 1 from pg_attribute where attrelid = to_regclass('ops.export_object') and attname = 'erase') as erase,
       to_regprocedure('ops.expiry_rules()') is not null as daily,
       to_regprocedure('ops.marker_gaps()') is not null as marker,
       exists (select 1 from pg_policy where pg_get_userbyid(polroles[1]) = 'aidar_closer') as closer`,
  );
  // A bootstrap runs before the first migration, and again in an upgrade, when the functions of aidar_closer have moved.
  const parts: Parts =
    stage === "migration"
      ? found[0]
      : { erase: true, daily: true, marker: true, closer: stage === "release" || found[0].closer };
  for (const check of CHECKS) {
    if (!check.stages.includes(stage) || (check.needs && !parts[check.needs])) continue;
    const { rows } = await client.query(check.sql, check.values?.(parts) ?? []);
    for (const row of rows) violations.push({ check: check.id, object: row.object, detail: row.detail });
  }
  return violations.filter((v) => !(v.check === "control-policies" && CONTROL_POLICIES.has(`${v.object} ${v.detail}`)));
}

export async function assertDeployment(client: ClientBase, stage: Stage): Promise<void> {
  const violations = await findViolations(client, stage);
  if (violations.length > 0) {
    throw new Error(
      `deployment check failed:\n${violations.map((v) => `  ${v.check}: ${v.object}: ${v.detail}`).join("\n")}`,
    );
  }
}

/**
 * Each closure that has been due or running for more than two days, for the operator of the deployment (Data Design 06).
 * It is a notice and no violation, because the release can be what lets the closure go on. It names no workspace.
 */
export async function waitingClosures(client: ClientBase): Promise<string[]> {
  await client.query("begin read only");
  try {
    await client.query("set local role aidar_census");
    const { rows } = await client.query(
      "select request_id, state, days from ops.waiting_closures() order by days desc, request_id",
    );
    return rows.map((row) => `the closure ${row.request_id} is ${row.state} since ${row.days} days`);
  } finally {
    await client.query("rollback");
  }
}
