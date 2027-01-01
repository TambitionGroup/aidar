// The smallest valid row of any table, read from the catalog. Synthetic values only. Test support only.
import { randomBytes, randomInt, randomUUID } from "node:crypto";
import type pg from "pg";

export type Row = Record<string, unknown>;
type Column = { name: string; type: string; checks: string[] };
type Link = { columns: string[]; table: string; targets: string[] };
type Shape = { required: Column[]; links: Link[] };

/** Rows that need more than their required columns, because a rule joins several of them. */
const MORE: Record<string, () => Row> = {
  "access.client_grant": () => ({
    ...{ identified_by: "self_registered", scopes: ["aidar.brief.write"] },
    ...{ health_read_subject_ids: [], health_write_subject_ids: [] },
  }),
  "source.evidence": () => ({ kind: "operator_readback" }),
  "source.meeting_binding": () => ({ folder_ref: "sample-folder" }),
  "source.coverage": () => ({ mode: "event" }),
  "source.upload": () => ({ started_at: "2027-01-04T05:00:00Z", expires_at: "2027-01-05T05:00:00Z" }),
  "life.proposal": () => ({ kind: "appointment", changes_provider: false }),
  "life.proposal_item": () => ({ object_ref: "sample-1" }),
  "life.trip": () => ({ kind: "journey", booking_ref: randomUUID() }),
  "life.urgent_notice_event": () => ({ kind: "raised", to_state: "open" }),
  "health.lab_results": () => ({ value_kind: "missing" }),
  "health.medication_use": () => ({ medicine: "Sample medicine" }),
  "health.question_sheet": () => ({ topic_ref: "sample/1" }),
  "health.health_period": () => ({ period_start: "2027-01-04T05:00:00Z", period_end: "2027-01-05T05:00:00Z" }),
  "ops.config": () => ({ key: "sample.setting", scope_ref: randomUUID(), value: "1" }),
  "ops.version_history": () => ({ record_kind: "rule", record_id: randomUUID(), version_no: 1 }),
  "report.brief": () => ({ canonical: false, edition: randomInt(2, 1_000_000) }),
  "report.brief_section": () => ({ body: "Sample" }),
  "report.generation": () => ({ kind: "sample", generation: randomInt(2, 1_000_000) }),
  "report.kept_edition": () => ({ kind: "analysis", pieces: JSON.stringify([{ text: "Sample" }]) }),
  "report.period_summary": () => ({ edition: randomInt(2, 1_000_000) }),
  "ops.source_ledger": () => ({ source_number: randomInt(1000, 1_000_000_000) }),
  "knowledge.wiki_evidence": () => ({ fact_kind: "event", fact_id: randomUUID(), fact_revision: 1 }),
};

/** Columns that may be null, and one of several is needed. */
const ALSO: Record<string, string[]> = {
  "knowledge.case_link": ["evidence_id"],
  "knowledge.experience": ["lessons"],
  "ops.job": ["account_id"], // its default asks the context
  "ops.version_history": ["actor", "actor_kind"],
  "ops.permission_history": ["actor", "actor_kind"],
};

export class Rows {
  private shapes = new Map<string, Shape>();
  private client: pg.Client;
  private fixed: Row;
  constructor(client: pg.Client, fixed: { tenant_id: string; actor: string }) {
    this.client = client;
    this.fixed = { ...fixed, actor_kind: "user" };
    for (const name of ["account_id", "author_account_id", "owner_account_id"]) this.fixed[name] = fixed.actor;
  }

  private async shape(table: string): Promise<Shape> {
    const known = this.shapes.get(table);
    if (known) return known;
    const required = await this.client.query(
      `select a.attname as name, format_type(a.atttypid, a.atttypmod) as type, coalesce((select array_agg(pg_get_constraintdef(c.oid))
           from pg_constraint c where c.conrelid = a.attrelid and c.contype = 'c' and c.conkey = array[a.attnum]), '{}') as checks
       from pg_attribute a where a.attrelid = $1::regclass and a.attnum > 0 and not a.attisdropped and a.attname <> 'row_xid'
         and (a.attnotnull and not a.atthasdef or a.attname = any ($2)) order by a.attnum`,
      [table, ALSO[table] ?? []],
    );
    const links = await this.client.query(
      `select (select n.nspname || '.' || r.relname from pg_class r join pg_namespace n on n.oid = r.relnamespace where r.oid = c.confrelid) as table,
         (select array_agg(a.attname::text order by k.i) from unnest(c.conkey) with ordinality k(n, i)
            join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.n) as columns,
         (select array_agg(a.attname::text order by k.i) from unnest(c.confkey) with ordinality k(n, i)
            join pg_attribute a on a.attrelid = c.confrelid and a.attnum = k.n) as targets
       from pg_constraint c where c.conrelid = $1::regclass and c.contype = 'f' order by cardinality(c.conkey) desc`,
      [table],
    );
    const shape = { required: required.rows, links: links.rows } as Shape;
    this.shapes.set(table, shape);
    return shape;
  }

  /** The values of one row. Rows that it must point to are made first. */
  async values(table: string, given: Row = {}): Promise<Row> {
    const { required, links } = await this.shape(table);
    const names = new Set(required.map((column) => column.name));
    const row: Row = { ...MORE[table]?.(), ...given };
    for (const name of names) if (!(name in row) && name in this.fixed) row[name] = this.fixed[name];
    for (const link of links) {
      const open = link.columns.filter((name) => names.has(name) && !(name in row));
      // A key with an empty column is not tested, so it asks for no row.
      if (open.length === 0 || link.columns.some((name) => !names.has(name) && !(name in row))) continue;
      const target: Row = {};
      for (const [i, name] of link.columns.entries()) if (name in row) target[link.targets[i] as string] = row[name];
      const parent = await this.make(link.table, target);
      for (const [i, name] of link.columns.entries()) row[name] ??= parent[link.targets[i] as string];
    }
    for (const column of required) if (!(column.name in row)) row[column.name] = sample(column);
    return row;
  }

  async make(table: string, given: Row = {}): Promise<Row> {
    return insert(this.client, table, await this.values(table, given));
  }
}

export async function insert(client: pg.Client, table: string, row: Row): Promise<Row> {
  const { text, values } = statement(table, row);
  return (await client.query(`${text} returning *`, values)).rows[0];
}

export function statement(table: string, row: Row): { text: string; values: unknown[] } {
  const names = Object.keys(row);
  return {
    text: `insert into ${table} (${names.map((name) => `"${name}"`).join(", ")}) values (${names.map((_, i) => `$${i + 1}`).join(", ")})`,
    values: names.map((name) => {
      const value = row[name];
      // node-postgres writes an array as a PostgreSQL array. A list for a jsonb column is given as text.
      return value !== null && typeof value === "object" && value.constructor === Object
        ? JSON.stringify(value)
        : value;
    }),
  };
}

function sample({ type, checks }: Column): unknown {
  const text = checks.join(" ");
  const first = [/ANY \(ARRAY\['([^']+)'/, /ANY \('\{([^,}]+)/, /= '([^']+)'::text/]
    .map((x) => x.exec(text)?.[1])
    .find(Boolean);
  if (type === "text" && first && !text.includes("jsonb_typeof")) return first;
  if (type === "text" && text.includes("^[A-Z]{3}$")) return "CAD";
  if (type === "text" && text.includes("SVC-")) return "SVC-13";
  if (type === "text" && text.includes("^MR-")) return "MR-01";
  if (type === "text" && text.includes("^MB-")) return "MB-01";
  if (type === "text" && text.includes("[a-z")) return "sample";
  if (type === "text") return `Sample ${randomBytes(4).toString("hex")}`;
  if (type === "jsonb") return text.includes("'array'") ? "[]" : "{}";
  if (type === "uuid") return randomUUID();
  if (type === "date") return "2027-01-04";
  if (type === "timestamp with time zone") return "2027-01-04T12:00:00Z";
  if (type === "time without time zone") return "08:00";
  if (type === "boolean") return false;
  if (type === "bytea") return randomBytes(32);
  if (type.endsWith("[]")) return [];
  if (type.includes("vector(384)")) return `[${Array(384).fill(0.5).join(",")}]`;
  return 1;
}
