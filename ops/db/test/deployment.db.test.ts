// Data Design 04, 14 and 17: the deployment check finds each defect, and the migration runner keeps its ledger.
// Each case makes one defect as the container superuser and expects the check with that name to report it.
import type pg from "pg";
import { describe, expect, it } from "vitest";
import { connection, withClient } from "../src/connect.ts";
import { findViolations } from "../src/deployment-check.ts";
import { type Migration, migrate, readMigrations } from "../src/migrate.ts";
import { useDatabase } from "./suite.ts";

const db = useDatabase("deploy");

const defect = async (statements: string) => {
  await db.admin.query("begin");
  try {
    await db.admin.query(statements);
    return (await findViolations(db.admin, "migration")).map((violation) => violation.check);
  } finally {
    await db.admin.query("rollback");
  }
};
const PATH = "set search_path = pg_catalog, ops, pg_temp";

describe("the deployment check", () => {
  it("passes for the migrated database, as the migrator sees it", async () => {
    const migrator = await db.connect("aidar_migrator");
    expect(await findViolations(migrator, "migration")).toEqual([]);
  });

  it("refuses a release while the test clock is installed", async () => {
    expect((await findViolations(db.admin, "release")).map((violation) => violation.check)).toEqual([
      "production-clock",
    ]);
  });

  it("passes a release with the production clock", async () => {
    await db.admin.query("begin");
    const clock = readMigrations()[0]?.sql.match(/create function ops\.clock_now\(\)[\s\S]*?\$\$;/)?.[0] as string;
    await db.admin.query(clock.replace("create function", "create or replace function"));
    expect(await findViolations(db.admin, "release")).toEqual([]);
    await db.admin.query("rollback");
  });

  it.each([
    ["schema-owner", "alter schema life owner to aidar_owner"],
    ["object-owner", "create table ops.t (a int); alter table ops.t owner to aidar_owner"],
    [
      "object-owner",
      `create function ops.f() returns int language sql ${PATH} as 'select 1'; alter function ops.f() owner to aidar_census`,
    ],
    ["role-attributes", "alter role aidar_app bypassrls"],
    ["role-attributes", "alter role aidar_ddl createrole"],
    ["role-membership", "grant neon_superuser to aidar_app"],
    ["role-membership", "grant aidar_ddl to aidar_app"],
    ["role-membership", "grant aidar_ctx to aidar_owner with set true"],
    ["role-membership", "grant aidar_census to aidar_export"],
    ["loader-and-restore-closed", "create role aidar_loader login"],
    ["loader-and-restore-closed", "create schema mig authorization aidar_ddl"],
    ["login-roles-own-nothing", "create table public.t (a int); alter table public.t owner to aidar_app"],
    ["no-create", "grant temporary on database %DB% to public"],
    ["no-create", "grant create on schema public to aidar_export"],
    ["no-create", "grant create on schema ops to aidar_ctx"],
    ["function-search-path", "alter function ops.stamp_row() set search_path = pg_catalog, ops"],
    ["function-search-path", "alter function access.ctx() set search_path = pg_temp, pg_catalog, access"],
    ["function-search-path", "alter function access.ctx() reset search_path"],
    ["definer-functions", "alter function ops.stamp_row() security definer"],
    ["public-execute", "grant execute on function ops.stamp_row() to public"],
    [
      "api-route",
      "create function api.f(p jsonb) returns jsonb language plpgsql set search_path = pg_catalog, api, pg_temp as 'begin return p; end'",
    ],
    [
      "api-route",
      "create function api.f(p jsonb) returns jsonb language sql set search_path = pg_catalog, api, pg_temp as 'select p'",
    ],
    ["extension-schema", "create table ext.t (a int)"],
    ["forced-row-security", "alter table ops.receipt no force row level security"],
    ["forced-row-security", "alter table access.subject disable row level security"],
    ["views-check-the-caller", "create view ops.v as select 1 as a; alter view ops.v owner to aidar_ddl"],
    ["health-marker", "create policy p on ops.run for select to aidar_app using (tenant_id = access.ctx_tenant())"],
    ["app-policy-tenant", "create policy p on ops.run for select to aidar_app using (health_subject_id is null)"],
    ["app-policy-tenant", "create policy p on ops.run for select to public using (health_subject_id is null)"],
    ["control-policies", "create policy p on ops.run for select to aidar_ctx using (true)"],
    ["control-policies", "create policy p on ops.run for select to public using (tenant_id = access.ctx_tenant())"],
    [
      "control-policies",
      "drop policy census_read on ops.run; create policy census_read on ops.run for select to aidar_census using (true)",
    ],
    [
      "control-policies",
      "drop policy export_read on ops.run; create policy export_read on ops.run for select to aidar_export using (true)",
    ],
    ["credential-columns", "grant select on access.connector to aidar_app"],
    ["register", "create table life.t (a int primary key); alter table life.t owner to aidar_ddl"],
    ["exported-tables", "alter table ops.run disable trigger stamp"],
    ["exported-tables", "drop trigger bury on ops.run"],
    ["exported-tables", "alter table ops.run add column note text"],
    ["exported-tables", "grant select on access.connector to aidar_export"],
    ["restricting-state", "drop trigger journal on access.membership; drop trigger journal_role on access.membership"],
    [
      "restricting-state",
      "update ops.export_object set restricting_columns = '{state}' where table_name = 'access.grant'::regclass",
    ],
    ["append-only", "grant update (outcome) on ops.receipt to aidar_app"],
    ["append-only", "grant delete on ops.audit_event to aidar_app"],
    ["append-only", "grant update (body) on report.brief_section to aidar_app"],
    ["append-only", "grant update (verification_status) on health.allergies_intolerances to aidar_app"],
    ["append-only", "grant update (state) on family.family_members to aidar_app"],
    [
      "restricting-state",
      "update ops.export_object set restricting_columns = '{health_subject_id}', reason = 'any' where table_name = 'life.vehicle'::regclass",
    ],
  ])("%s: %s", async (check, statements) => {
    expect(await defect(statements.replace("%DB%", db.database))).toContain(check);
  });
});

describe("the migration runner", () => {
  const asMigrator = <T>(work: (client: pg.Client) => Promise<T>) =>
    withClient(connection("aidar_migrator", db.database), work);
  const next = (sql: string, name = "0099_F-03_probe.sql"): Migration[] => [
    ...readMigrations(),
    { name, sql, checksum: "0".repeat(64) },
  ];

  it("applies nothing twice", async () => {
    expect(await asMigrator((client) => migrate(client))).toEqual([]);
  });

  it("stops when an applied file was changed or removed, or when a new file sorts before an applied one", async () => {
    const files = readMigrations();
    const changed = files.map((file, i) => (i === 1 ? { ...file, checksum: "1".repeat(64) } : file));
    await expect(asMigrator((client) => migrate(client, changed))).rejects.toThrow(/changed after it was applied/);
    await expect(asMigrator((client) => migrate(client, files.slice(1)))).rejects.toThrow(/its file is missing/);
    const early = [{ name: "0001_F-03_early.sql", sql: "select 1", checksum: "2".repeat(64) }, ...files];
    await expect(asMigrator((client) => migrate(client, early))).rejects.toThrow(/sorts before an applied migration/);
  });

  it("leaves nothing of a file that fails, or that breaks a rule of the deployment check", async () => {
    await expect(
      asMigrator((client) => migrate(client, next("create table life.t (a int); select 1/0"))),
    ).rejects.toThrow(/division by zero/);
    await expect(asMigrator((client) => migrate(client, next("create table life.t (a int)")))).rejects.toThrow(
      /forced-row-security: life\.t/,
    );
    const { rows } = await db.admin.query(
      "select to_regclass('life.t') as t, count(*)::int as n from ops.schema_migration",
    );
    expect(rows[0]).toEqual({ t: null, n: readMigrations().length });
  });
});
