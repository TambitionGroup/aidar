// The part of recovery drill D1 that the first slice needs (Migration, Recovery and Test Approach 06): a full copy read
// with the export credential, its restore into a database that holds no more than the migrations, and the restrictions
// that were made after the copy. Test support only. Step DD-05 builds the export and step DD-06 the restore kit with its
// role, the incremental sets, the cross-check with the journal and the case without a capture.
import { createHash } from "node:crypto";
import pg from "pg";
import { connection, withClient } from "../src/connect.ts";
import { cloneDatabase } from "../src/test-stack.ts";
import { asPrincipal } from "./suite.ts";

// biome-ignore lint/suspicious/noExplicitAny: a row of any table.
type Row = Record<string, any>;
type Table = { name: string; key: string[]; columns: string[]; excluded: string[]; restricting: string[] };
export type Copy = Map<string, Row[]>;

/** The register of the database says what an export holds, what identifies a row and which columns restrict. */
async function register(client: pg.ClientBase): Promise<Table[]> {
  const { rows } = await client.query(
    `select n.nspname || '.' || quote_ident(c.relname) as name, o.key_columns as key, o.restricting_columns as restricting,
       o.excluded_columns as excluded,
       array(select a.attname::text from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
         and a.attgenerated = '' and a.attname <> 'row_xid' and a.attname <> all (o.excluded_columns) order by a.attnum) as columns
     from ops.export_object o join pg_class c on c.oid = o.table_name join pg_namespace n on n.oid = c.relnamespace
     where o.treatment = 'exported' order by n.nspname, c.relname`,
  );
  return rows;
}
const list = (columns: string[]) => columns.map((one) => pg.escapeIdentifier(one)).join(", ");

/** Every exported row of every workspace, in one snapshot, compared with the census of the same snapshot. */
export async function readCopy(database: string, verifier: Buffer, now: string): Promise<Copy> {
  return withClient(connection("aidar_export", database), async (client) => {
    await client.query("set default_transaction_isolation = 'repeatable read'");
    await client.query("select set_config('aidar_test.now', $1, false)", [now]);
    const read = async (context: unknown) => {
      if (!context) throw new Error("the export credential was refused");
      const copy: Copy = new Map();
      const tables = await withClient(connection("postgres", database), register);
      for (const { name, columns } of tables) {
        const { rows } = await client.query(`select to_jsonb(x) as row from (select ${list(columns)} from ${name}) x`);
        copy.set(
          name,
          rows.map(({ row }) => row),
        );
      }
      const { rows: census } = await client.query("select * from ops.export_census('0')");
      const counted = Object.fromEntries(census.map((one) => [one.table_name, Number(one.row_count)]));
      const rowsOf = Object.fromEntries([...copy].map(([name, rows]) => [name.replaceAll('"', ""), rows.length]));
      if (JSON.stringify(counted) !== JSON.stringify(rowsOf))
        throw new Error(`the copy differs from the census: ${JSON.stringify({ counted, read: rowsOf })}`);
      return copy;
    };
    // The export is no person and needs no access list.
    return asPrincipal(client, ["export", verifier, "service:export"], read, "rollback", null);
  });
}

/** One digest for each table, over its rows in the order of their text. */
export const digests = (copy: Copy): Record<string, string> =>
  Object.fromEntries(
    [...copy].map(([name, rows]) => {
      const lines = rows.map((row) => JSON.stringify(row)).sort();
      return [name, `${rows.length} ${createHash("sha256").update(lines.join("\n")).digest("hex")}`];
    }),
  );

/** A lease is in no copy, so a job that had one when the copy was taken waits for its next run. */
const unleased = (row: Row): Row => (row.state === "leased" ? { ...row, state: "queued" } : row);

/** A database as the migrations leave it, with the rows of the copy. No trigger runs, so no row changes on its way. */
export async function restore(copy: Copy, label: string): Promise<string> {
  const database = await cloneDatabase(label);
  await withClient(connection("postgres", database), async (client) => {
    await client.query("begin");
    await client.query("set local session_replication_role = replica");
    for (const { name, columns, excluded } of await register(client)) {
      if ((await client.query(`select 1 from ${name} limit 1`)).rowCount) throw new Error(`${name} is not empty`);
      // A verifier is never exported. Its place takes a random value that no credential has.
      const { rows: needed } = await client.query(
        "select attname from pg_attribute where attrelid = $1::regclass and attname = any ($2) and attnotnull and not atthasdef",
        [name, excluded],
      );
      const filled = needed.map(({ attname }) => attname as string);
      await client.query(
        `insert into ${name} (${list([...columns, ...filled, "row_xid"])}) overriding system value
         select ${[list(columns), ...filled.map(() => "ext.gen_random_bytes(32)"), "pg_current_xact_id()"].join(", ")}
         from jsonb_populate_recordset(null::${name}, $1::jsonb)`,
        [JSON.stringify((copy.get(name) ?? []).map(name === "ops.job" ? unleased : (row) => row))],
      );
    }
    // Because no trigger ran, no reference was checked either.
    const { rows: references } = await client.query(
      `select f.conname, f.conrelid::regclass::text as child, f.confrelid::regclass::text as parent,
         array(select a.attname::text from unnest(f.conkey) with ordinality k(no, i) join pg_attribute a on a.attrelid = f.conrelid and a.attnum = k.no order by i) as own,
         array(select a.attname::text from unnest(f.confkey) with ordinality k(no, i) join pg_attribute a on a.attrelid = f.confrelid and a.attnum = k.no order by i) as far
       from pg_constraint f where f.contype = 'f'`,
    );
    type Reference = { conname: string; child: string; parent: string; own: string[]; far: string[] };
    for (const { conname, child, parent, own, far } of references as Reference[]) {
      const column = (table: string, name: string | undefined) => `${table}.${pg.escapeIdentifier(name ?? "")}`;
      const pairs = own.map((name, i) => `${column("c", name)} = ${column("p", far[i])}`).join(" and ");
      const present = own.map((name) => `${column("c", name)} is not null`).join(" and ");
      const { rowCount } = await client.query(
        `select 1 from ${child} c where ${present} and not exists (select 1 from ${parent} p where ${pairs}) limit 1`,
      );
      if (rowCount) throw new Error(`a row of ${child} lost its reference ${conname}`);
    }
    await client.query("commit");
  });
  return database;
}

const ROLES = ["viewer", "editor", "owner"];
const first = (a: string | null, b: string | null) =>
  a === null || b === null ? (a ?? b) : Date.parse(a) <= Date.parse(b) ? a : b;
const both = (a: string[] | null, b: string[] | null) =>
  a === null || b === null ? (a ?? b) : a.filter((one) => b.includes(one));
/** The narrower of two values of one restricting column (Data Design 14, restriction capture, rule 1). */
export const NARROWER: Record<string, (restored: never, captured: never, row: Row, now: Row) => unknown> = {
  state: (restored: string, captured: string) => (captured === "active" ? restored : captured),
  availability: (restored: string, captured: string) => (captured === "available" ? restored : captured),
  role: (restored: string, captured: string) =>
    ROLES.indexOf(captured) < ROLES.indexOf(restored) ? captured : restored,
  revoked_at: first,
  valid_to: first,
  expires_at: (restored: string | null) => restored, // a restriction that the copy still holds stays until a person lifts it
  lifted_at: (restored: string | null) => restored,
  valid_from: (a: string, b: string) => (Date.parse(a) >= Date.parse(b) ? a : b),
  scopes: both,
  record_types: both,
  health_subject_ids: both,
  enabled_types: both,
  fields: both,
  knowledge_enabled: (restored: boolean, captured: boolean) => restored && captured,
  write_allowed: (restored: boolean, captured: boolean) => restored && captured,
  epoch: (restored: number, captured: number) => Math.max(restored, captured),
  health_subject_id: (restored: string | null, captured: string | null) => captured ?? restored,
  health_also: (_: null, __: null, row: Row, now: Row) => {
    const first = now.health_subject_id ?? row.health_subject_id;
    const all = [row, now].flatMap((x) => [x.health_subject_id, ...((x.health_also as string[] | null) ?? [])]);
    const others = [...new Set(all)].filter((one) => one !== null && one !== first).sort();
    return others.length > 0 ? others : null;
  },
  suspended: (restored: boolean, captured: boolean) => restored || captured,
  // An exclusion that the copy still holds stays, and a boundary ends with its folder. Anything else ends at the earlier end.
  ended_at: (a: string | null, b: string | null, row: Row) =>
    ["exclude", "selected"].includes(row.kind) ? a : first(a, b),
  ended_as: (restored: string | null, captured: string | null) => restored ?? captured,
  dropped_at: first,
  role_limit: (restored: string | null, captured: string | null) =>
    [restored, captured].includes("viewer") ? "viewer" : (captured ?? restored),
  owner_tenant_id: (_: string | null, captured: string | null) => captured, // the holder is who holds it now
  value: (restored: unknown, captured: unknown) => (captured === false ? false : restored), // a switch. Any other setting stays
  scope: (restored: unknown) => restored, // identity of a suppression, never changed
  key: (restored: unknown) => restored,
};

/** Applies the state of the broken database, read after its last write, to the restored one. Triggers run as always. */
export async function restrict(database: string, capture: Copy): Promise<string[]> {
  const changed: string[] = [];
  await withClient(connection("postgres", database), async (client) => {
    await client.query("begin");
    for (const { name, key, columns, restricting } of await register(client)) {
      if (restricting.length === 0) continue;
      const captured = new Map((capture.get(name) ?? []).map((row) => [JSON.stringify(key.map((k) => row[k])), row]));
      const { rows } = await client.query(`select to_jsonb(x) as row from ${name} x`);
      for (const { row } of rows as { row: Row }[]) {
        const id = JSON.stringify(key.map((k) => row[k]));
        const now = captured.get(id);
        captured.delete(id);
        if (!now) continue;
        const narrower: Row = {};
        for (const column of restricting) {
          if (JSON.stringify(row[column]) === JSON.stringify(now[column])) continue;
          const rule = NARROWER[column];
          if (!rule) throw new Error(`no rule for ${name}.${column}`);
          const value = rule(row[column] as never, now[column] as never, row, now);
          if (JSON.stringify(value) === JSON.stringify(row[column])) continue;
          narrower[column] = value;
          changed.push(`${name}.${column}`);
        }
        const names = Object.keys(narrower);
        if (names.length === 0) continue;
        await client.query(
          `update ${name} set (${list(names)}) = (select ${list(names)} from jsonb_populate_record(null::${name}, $1::jsonb))
           where (${list(key)}) = (select ${list(key)} from jsonb_populate_record(null::${name}, $2::jsonb))`,
          [JSON.stringify(narrower), JSON.stringify(row)],
        );
      }
      // What was forbidden after the copy is added whole. What was allowed after it stays away.
      if (name !== "knowledge.suppression" && name !== "source.scope_rule") continue;
      for (const row of captured.values()) {
        if (row.kind === "include" || row.kind === "selected" || row.ended_at) continue;
        await client.query(
          `insert into ${name} (${list(columns)}) select ${list(columns)} from jsonb_populate_record(null::${name}, $1::jsonb)`,
          [JSON.stringify(row)],
        );
        changed.push(name);
      }
    }
    await client.query("commit");
  });
  return changed.sort();
}

/** No authority from before the restore survives it: sessions and tokens are in no copy, and every connection ends. */
export async function revokeCredentials(database: string, now: string): Promise<void> {
  await withClient(connection("postgres", database), async (client) => {
    await client.query("begin");
    for (const table of ["access.client_grant", "access.widget_grant", "access.device_binding"])
      await client.query(`update ${table} set revoked_at = coalesce(revoked_at, $1)`, [now]);
    await client.query("update access.tenant set grant_epoch = grant_epoch + 1");
    await client.query("commit");
  });
}

/**
 * The closures, before anything opens (Data Design 06, What a closure does, points 2 and 7). A workspace whose closure had
 * begun in the capture gets that request again. It is due at once, so its job erases the workspace by the same order. Any
 * other open request waits its whole time again, because a cancellation after the copy is not known in every case.
 */
export async function resumeClosures(database: string, capture: Copy, now: string): Promise<void> {
  const requests = capture.get("access.closure_request") ?? [];
  const begun = requests.filter((row) => row.state === "running" || row.state === "done");
  const ids = begun.map((row) => row.request_id);
  await withClient(connection("postgres", database), async (client) => {
    await client.query("begin");
    for (const { tenant_id, request_id } of begun) {
      const other = "tenant_id = $1 and state in ('requested', 'queued')";
      await client.query(`update ops.job set state = 'done' where ${other} and kind = 'closure' and object_id <> $2`, [
        ...[tenant_id, request_id],
      ]);
      await client.query(`update access.closure_request set state = 'cancelled' where ${other} and request_id <> $2`, [
        ...[tenant_id, request_id],
      ]);
    }
    await client.query(
      `insert into access.closure_request (tenant_id, request_id, requested_by, requested_at, cancel_until)
       select r.tenant_id, r.request_id, r.requested_by, r.requested_at, r.cancel_until
       from jsonb_populate_recordset(null::access.closure_request, $1::jsonb) r join access.tenant t using (tenant_id)
       on conflict do nothing`,
      [JSON.stringify(begun)],
    );
    await client.query(
      `update access.closure_request set cancel_until = $1::timestamptz + access.closure_wait()
       where state = 'requested' and request_id <> all ($2)`,
      [now, ids],
    );
    await client.query(
      `insert into ops.job (tenant_id, kind, object_id, account_id, scope, due_at, grant_epoch)
       select r.tenant_id, 'closure', r.request_id, r.requested_by, '{}', r.cancel_until, t.grant_epoch
       from access.closure_request r join access.tenant t using (tenant_id)
       where r.state in ('requested', 'running') and not exists (select 1 from ops.job j
         where j.tenant_id = r.tenant_id and j.kind = 'closure' and j.object_id = r.request_id and j.state = 'queued')`,
    );
    await client.query("commit");
  });
}
