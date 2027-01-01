// The routes of the records that a person enters, as the service calls them, and what the tables say afterwards. Test support only.
import { createHash, randomUUID } from "node:crypto";
import { type By, DAY } from "./item-calls.ts";
import { type Row, Rows } from "./rows.ts";
import type { Actor } from "./seed.ts";
import { callApi, keepSessions, type useDatabase } from "./suite.ts";

export type Answer = {
  outcome: string;
  data: {
    receipt_id: string;
    kind: string;
    id: string;
    row_version: number;
    disposition: string;
    differs: string[];
    conflict: boolean;
    dates: { id: string; type: string; due: string; made: boolean }[];
  } & Row;
  issues: { path: (string | number)[]; reason: string }[];
  current: { row_version: number; fields: { similar?: Near[] } & Row };
};
export type Near = { kind: string; id: string; title: Row; date: string | null; amount: Row | null; evidence: string };
export type Page = {
  outcome?: string;
  data: {
    title: Row;
    row_version: number;
    state: string;
    fact_state: string;
    conflict: boolean;
    fields: { field: string; value: Row | null; by: string | null; other: Row | null }[];
    similar: Near[];
    steps: Row;
    versions: Row[];
  };
};
type Asked = { as?: string; on?: string; key?: string };

export function recordCalls(db: ReturnType<typeof useDatabase>) {
  const actor = (id: string) => db.seed.actors[id] as Actor;
  const ask = async <T>(route: string, name: string, body: Row, asked: Asked, mode: "read" | "write") => {
    const { as = "U-A1", on = DAY, key = randomUUID() as string } = asked;
    const by: By = ["user", actor(as).session, `rest:${route}`];
    await keepSessions(db.admin); // the day may be far from the one of the call before
    const fingerprint = createHash("sha256").update(JSON.stringify(body)).digest("hex");
    const now = on.includes("T") ? on : `${on}T12:00:00-05:00`;
    return callApi<T>(db.app, by, `api.${name}`, { request_key: key, fingerprint, ...body }, { now, mode });
  };
  const enter = (kind: string, fields: Row, more: Row = {}, asked: Asked = {}) =>
    ask<Answer>("createRecord", "create_record", { kind, fields, ...more }, asked, "write");
  /** Enters a record that must be taken, and gives its ID. What is similar was seen. */
  const entered = async (kind: string, fields: Row, more: Row = {}, asked: Asked = {}): Promise<string> => {
    let answer = await enter(kind, fields, more, asked);
    const similar = answer.current?.fields.similar;
    if (similar) answer = await enter(kind, fields, { ...more, similar_seen: similar.map(({ id }) => id) }, asked);
    if (answer.outcome !== "committed") throw new Error(`${kind}: ${JSON.stringify(answer)}`);
    return answer.data.id;
  };
  const near = async (kind: string, fields: Row, more: Row = {}, asked: Asked = {}) =>
    (
      await ask<{ data: { similar: Near[] } }>(
        "findSimilarRecords",
        "similar_records",
        { kind, fields, ...more },
        asked,
        "read",
      )
    ).data.similar;
  const choices = async (kind: string, search?: string, asked: Asked = {}) =>
    (
      await ask<{ data: { choices: Row[]; more: boolean } }>(
        "findRecordChoices",
        "record_choices",
        { kind, ...(search !== undefined && { search }) },
        asked,
        "read",
      )
    ).data;

  const page = async (kind: string, id: string, asked: Asked = {}) =>
    ask<Page>("getRecord", "get_record", { kind, id }, asked, "read");
  /** What the page shows of each field that is recorded. */
  const shown = async (kind: string, id: string): Promise<Row> =>
    Object.fromEntries((await page(kind, id)).data.fields.flatMap((f) => (f.value ? [[f.field, f.value]] : [])));
  /** POST /records/{kind}/{id}/versions, with the present version unless the body names another. */
  const change = async (kind: string, id: string, body: Row, asked: Asked = {}) => {
    const expected_version = (await page(kind, id)).data?.row_version ?? 1;
    return ask<Answer>("changeRecord", "change_record", { kind, id, expected_version, ...body }, asked, "write");
  };
  const correct = (kind: string, id: string, fields: Row, more: Row = {}, asked: Asked = {}) =>
    change(kind, id, { action: "correct", changes: { kind, fields }, ...more }, asked);
  const withdraw = (kind: string, id: string, asked: Asked = {}) =>
    change(kind, id, { action: "withdraw", reason: "Entered twice" }, asked);

  const rows = (id = "U-A1") => new Rows(db.admin, { tenant_id: actor(id).tenant, actor: actor(id).account });
  const row = async (table: string, key: string, id: string): Promise<Row> =>
    (
      await db.admin.query(
        `select to_jsonb(t) || jsonb_build_object('persons', ops.marker_key(t.health_subject_id, t.health_also)) as row from ${table} t where t.${key} = $1`,
        [id],
      )
    ).rows[0]?.row;
  const versions = async (id: string): Promise<Row[]> =>
    (
      await db.admin.query(
        `select version_no as no, action, fields, reason, evidence_id, ops.marker_key(health_subject_id, health_also) as persons
         from life.record_version where record_id = $1 order by version_no`,
        [id],
      )
    ).rows;
  /** The open items that a record made. */
  const dates = async (id: string): Promise<Row[]> =>
    (
      await db.admin.query(
        `select o.obligation_id as id, o.title, o.kind, o.due_on::text as due, o.state, o.amount::float as amount, o.currency,
           (select coalesce(array_agg(r.remind_on::text order by r.remind_on), '{}') from life.reminder r where r.obligation_id = o.obligation_id and r.state = 'active') as reminds
         from life.obligation o where o.made_from_id = $1 order by o.due_on, o.kind, o.title`,
        [id],
      )
    ).rows;
  /** What the receipt of an answer keeps, as text. */
  const receipt = async (id: unknown): Promise<string> =>
    (await db.admin.query("select result::text as kept from ops.receipt where receipt_id = $1", [id])).rows[0]?.kept;
  const count = async (table: string): Promise<number> =>
    Number((await db.admin.query(`select count(*) from ${table}`)).rows[0].count);
  return {
    ask,
    enter,
    entered,
    near,
    choices,
    page,
    shown,
    change,
    correct,
    withdraw,
    rows,
    row,
    versions,
    dates,
    receipt,
    count,
  };
}

export const invalid = (path: (string | number)[], reason: string) => ({
  outcome: "invalid",
  issues: [{ path, reason: `issue.${reason}` }],
});
export const cad = (amount: string) => ({ amount, currency: "CAD" });
