// The deployment check of Data Design section 04, rules 5 to 8, and the release check of section 14.
// It runs at the end of the bootstrap, inside the transaction of every migration, and at every release.
// Every query returns the violations it finds as (object, detail). An empty result is a pass.
import type { ClientBase } from "pg";

/** The two functions that only count. aidar_census owns nothing else (Data Design 04 and 05). UX-05 creates the second. */
export const CENSUS_FUNCTIONS = ["ops.export_census", "api.widget_counts"];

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
  "ops.job ctx_read aidar_ctx r",
  "ops.job ctx_update aidar_ctx w",
  // What the owner of a source ends is ended for every row. The policies for a change allow nothing but an end.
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
  "source.connection ctx_read aidar_ctx r",
  "source.coverage ctx_read aidar_ctx r",
  "ops.tombstone ctx_insert aidar_ctx a",
  "ops.revocation_journal ctx_insert aidar_ctx a",
]);

const DESIGN_ROLES = [
  "aidar_ddl",
  "aidar_ctx",
  "aidar_census",
  "aidar_migrator",
  "aidar_app",
  "aidar_export",
  "aidar_loader",
  "aidar_restore",
];
const LOGIN_ROLES = ["aidar_migrator", "aidar_app", "aidar_export"];
const NAMESPACES = `select oid, nspname from pg_namespace
  where nspname in ('access','source','life','health','family','knowledge','report','ops','api','mig','rst')`;

export type Stage = "bootstrap" | "migration" | "release";
export type Violation = { check: string; object: string; detail: string };
type Check = { id: string; stages: Stage[]; sql: string; values?: () => unknown[] };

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
                 when kind = 'function' then pg_get_userbyid(owner) not in ('aidar_ddl', 'aidar_ctx')
                 else pg_get_userbyid(owner) <> 'aidar_ddl' end`,
    values: () => [CENSUS_FUNCTIONS],
  },
  {
    id: "role-attributes",
    stages: EVERY,
    sql: `select rolname as object, 'can bypass row security or administer the server' as detail from pg_roles
      where rolname = any ($1) and (rolsuper or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication)
      union all
      select required, 'does not exist' from unnest($2::text[]) required
      where not exists (select 1 from pg_roles where rolname = required)`,
    values: () => [DESIGN_ROLES, DESIGN_ROLES.slice(0, 6)],
  },
  {
    id: "role-membership",
    stages: EVERY,
    sql: `with recursive up(member, roleid) as (
        select m.member, m.roleid from pg_auth_members m where m.member in (select oid from pg_roles where rolname = any ($1))
        union
        select up.member, m.roleid from pg_auth_members m join up on m.member = up.roleid)
      select pg_get_userbyid(member) as object, 'member of ' || pg_get_userbyid(roleid) as detail from up
      where not (pg_get_userbyid(member) = 'aidar_migrator' and pg_get_userbyid(roleid) in ('aidar_ddl', 'aidar_ctx', 'aidar_census'))
      union all
      select pg_get_userbyid(m.member), 'may act as ' || pg_get_userbyid(m.roleid) from pg_auth_members m
      where pg_get_userbyid(m.roleid) = any ($1) and (m.set_option or m.inherit_option)
        and not (pg_get_userbyid(m.member) = 'aidar_migrator' and not m.inherit_option
                 and pg_get_userbyid(m.roleid) in ('aidar_ddl', 'aidar_ctx', 'aidar_census'))`,
    values: () => [DESIGN_ROLES],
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
      select r, 'may create objects in schema ' || n.nspname from unnest($1::text[] || array['aidar_ctx','aidar_census']) r,
        pg_namespace n where n.nspname !~ '^pg_(temp|toast)' and has_schema_privilege(r, n.oid, 'CREATE')
      union all
      select 'PUBLIC', 'may create objects in schema ' || n.nspname from pg_namespace n, aclexplode(n.nspacl) a
        where a.grantee = 0 and a.privilege_type = 'CREATE'
      union all
      select 'PUBLIC', 'may create temporary objects' from pg_database d,
        aclexplode(coalesce(d.datacl, acldefault('d', d.datdba))) a
        where d.datname = current_database() and a.grantee = 0 and a.privilege_type = 'TEMPORARY'`,
    values: () => [LOGIN_ROLES],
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
      where p.prosecdef and pg_get_userbyid(p.proowner) not in ('aidar_ctx', 'aidar_census')`,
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
      where pg_get_userbyid(r) <> 'aidar_app'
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
  for (const check of CHECKS) {
    if (!check.stages.includes(stage)) continue;
    const { rows } = await client.query(check.sql, check.values?.() ?? []);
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
