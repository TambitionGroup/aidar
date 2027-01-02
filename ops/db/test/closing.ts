// The job of a requested closure, written directly by the container superuser. Test support only.
import { randomBytes, randomUUID } from "node:crypto";
import type pg from "pg";
import { type Row, Rows } from "./rows.ts";
import { type Actor, ISSUER, put, verifierOf } from "./seed.ts";

export type Closing = { request: string; job: string; lease: Buffer };

/** A closure of the workspace that has begun, with its job in a lease that the caller holds. */
export async function beginClosing(
  admin: pg.Client,
  actor: Actor,
  { state = "running", begun = "1 hour", kind = "closure" } = {},
): Promise<Closing> {
  const [request, job, lease] = [randomUUID(), randomUUID(), randomBytes(32)];
  await admin.query(
    `insert into access.closure_request (tenant_id, request_id, requested_by, requested_at, cancel_until, state, closed_at)
     values ($1, $2, $3, now() - interval '15 days', now() - interval '1 day', $4,
       case when $4 in ('running', 'done') then now() - $5::interval end)`,
    [actor.tenant, request, actor.account, state, begun],
  );
  await admin.query(
    `insert into ops.job (tenant_id, job_id, account_id, kind, object_id, scope, due_at, state, attempt, grant_epoch,
       lease_verifier, lease_generation, lease_expires_at)
     select $1, $2, $3, $4, $5, '{}', now() - interval '1 day', 'leased', 1, t.grant_epoch, $6, 1, now() + interval '5 minutes'
     from access.tenant t where t.tenant_id = $1`,
    [actor.tenant, job, actor.account, kind, request, lease],
  );
  return { request, job, lease };
}

/** A workspace of its own for one test, with its owner signed in, and without the job that came with it unless it is asked for. */
export async function newWorkspace(admin: pg.Client, { job = false } = {}): Promise<Actor> {
  const actor: Actor = {
    account: randomUUID(),
    tenant: randomUUID(),
    self: randomUUID(),
    session: verifierOf(randomBytes(32)),
    sessionId: randomUUID(),
  };
  const { account: account_id, tenant: tenant_id } = actor;
  await put(admin, "access.account", { account_id });
  await put(admin, "access.identity", { issuer: ISSUER, subject: account_id, account_id });
  await put(admin, "access.tenant", {
    ...{ tenant_id, owner_account_id: account_id },
    ...{ zone: "America/Toronto", locale: "en-CA", currency: "CAD" },
  });
  await put(admin, "access.membership", { tenant_id, account_id, role: "owner" });
  await put(admin, "ops.tenant_clock", { tenant_id });
  await put(admin, "access.subject", {
    ...{ tenant_id, subject_id: actor.self, kind: "self", display_alias: "Sample" },
    managed_by_account_id: account_id,
  });
  await admin.query(
    `insert into access.session (tenant_id, session_id, account_id, verifier, idle_expires_at, absolute_expires_at)
     values ($1, $2, $3, $4, now() + interval '7 days', now() + interval '30 days')`,
    [tenant_id, actor.sessionId, account_id, actor.session],
  );
  if (!job) await admin.query("delete from ops.job where tenant_id = $1", [tenant_id]);
  return actor;
}

const VERSION = { value_text: "Sample", valid_from: "2027-01-04T05:00:00Z" };
/** What a row of these tables needs beside its required columns, because a rule joins several of them. */
export const given = async (rows: Rows, actor: Actor, table: string): Promise<Row> => {
  const id = async (from: string, column: string) => (await rows.make(from, await given(rows, actor, from)))[column];
  switch (table) {
    case "access.client_request":
      return { client_grant_id: await id("access.client_grant", "client_grant_id") };
    case "access.client_token":
      return { kind: "access" };
    case "access.consent_event":
      return { client_grant_id: await id("access.client_grant", "client_grant_id") };
    case "access.export_request":
      return { areas: ["life"] };
    case "access.grant":
      return { grantor_account_id: actor.account, grantee_account_id: actor.account };
    case "access.operator_task":
      return { task_ref: "trig_SampleTask0001" };
    case "access.subject":
      return { kind: "dependent" };
    case "family.join_link":
      return { made_by_account_id: actor.account };
    case "knowledge.edge_basis": {
      const version = await rows.make("knowledge.edge_version", VERSION);
      return { edge_id: version.edge_id, edge_version_id: version.edge_version_id };
    }
    case "knowledge.edge_version":
      return VERSION;
    case "life.effect":
      return { external_target_id: await id("life.external_target", "external_target_id") };
    case "life.effect_check": {
      const effect = await rows.make("life.effect", await given(rows, actor, "life.effect"));
      return { effect_id: effect.effect_id };
    }
    case "life.reminder":
      return { event_id: await id("life.event", "event_id"), remind_on: "2027-01-04" };
    case "life.urgent_notice":
      return { kind: "vehicle_safety" };
    case "life.urgent_notice_event": {
      const notice = await rows.make("life.urgent_notice", { kind: "vehicle_safety" });
      return { notice_id: notice.notice_id };
    }
    case "ops.job":
      return { account_id: actor.account };
    case "source.coverage":
      return { mode: "event" };
    case "source.read_request":
      return { provider: "google", connection_ids: [await id("source.connection", "connection_id")] };
    case "source.upload":
      return { started_at: new Date(Date.now() - 3_600_000), expires_at: new Date(Date.now() + 3_600_000) };
    default:
      return {};
  }
};

/** One row, with the rows that it needs, in every table whose rows go with a closure. */
export async function fillWorkspace(admin: pg.Client, actor: Actor, endedWith: string | null = null): Promise<string> {
  const rows = new Rows(admin, { tenant_id: actor.tenant, actor: actor.account });
  const space = (await rows.make("family.shared_space", { owner_tenant_id: actor.tenant, ended_with: endedWith }))
    .space_id as string;
  const { rows: tables } = await admin.query(
    `select n.nspname || '.' || c.relname as name from ops.export_object o join pg_class c on c.oid = o.table_name
     join pg_namespace n on n.oid = c.relnamespace where o.erase = 'closure' order by 1`,
  );
  for (const { name } of tables) {
    if (name === "family.shared_space") continue;
    const family = name.startsWith("family.");
    const where = family ? "space_id = $1" : "tenant_id = $1";
    const has = await admin.query(`select 1 from ${name} where ${where} limit 1`, [family ? space : actor.tenant]);
    if (has.rowCount !== 0) continue;
    const person = !family && (await hasColumn(admin, name, "subject_id")) && name !== "access.subject";
    await rows.make(name, {
      ...(await given(rows, actor, name)),
      ...(family ? { space_id: space } : {}),
      ...(person ? { subject_id: actor.self } : {}),
    });
  }
  return space;
}

/** How many rows each table holds for one workspace, by name. */
export async function countRows(admin: pg.Client, tenant: string): Promise<Record<string, number>> {
  const { rows } = await admin.query(
    `select n.nspname || '.' || c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where c.relkind = 'r' and exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'tenant_id')
       and n.nspname in (select split_part(table_name::text, '.', 1) from ops.export_object) order by 1`,
  );
  const counts: Record<string, number> = {};
  for (const { name } of rows) {
    const one = await admin.query(`select count(*)::int as n from ${name} where tenant_id = $1`, [tenant]);
    counts[name] = one.rows[0].n;
  }
  return counts;
}

async function hasColumn(admin: pg.Client, table: string, column: string): Promise<boolean> {
  const { rowCount } = await admin.query(
    "select 1 from pg_attribute where attrelid = $1::regclass and attname = $2 and not attisdropped",
    [table, column],
  );
  return rowCount === 1;
}
