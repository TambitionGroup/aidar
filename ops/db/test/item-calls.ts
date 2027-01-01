// The functions of an open item as a route calls them, and what the tables say afterwards. Test support only.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Row } from "./rows.ts";
import type { Actor } from "./seed.ts";
import { asPrincipal, callApi, keepSessions, type useDatabase } from "./suite.ts";

export const DAY = "2027-03-10";
export type By = [kind: string, verifier: Buffer, route: string];
export type When = { by?: By; on?: string; receipt?: boolean };
type Point = { id: string; due: string } | null;
export type Sent = {
  outcome: string;
  data: {
    receipt_id: string;
    committed_at: string;
    id: string;
    row_version: number;
    disposition: string;
    next_item: Point;
    no_next_item: string | null;
    next_item_kept: Point;
    ended_changes: Row[];
    provider_task: Row | null;
  };
  issues: { path: (string | number)[]; reason: string }[];
  current: { row_version: number; fields: Row };
};
export type End = {
  outcome: string;
  needs?: string;
  row_version?: number;
  next_item?: { id: string; due: string } | null;
  no_next_item?: string | null;
};

export function itemCalls(db: ReturnType<typeof useDatabase>) {
  const session = (id = "U-A1"): By => ["user", (db.seed.actors[id] as Actor).session, "rest:changeItem"];
  /** One function of schema life in a transaction of its own, with a receipt that comes last, as a route writes it. */
  async function run<T = string>(text: string, values: unknown[], when: When = {}): Promise<T> {
    const { by = session(), on = DAY, receipt = true } = when;
    const id = randomUUID();
    await keepSessions(db.admin); // the day may be far from the one of the call before
    await db.app.query("select set_config('aidar_test.now', $1, false)", [
      on.includes("T") ? on : `${on}T12:00:00-05:00`,
    ]);
    return asPrincipal(
      db.app,
      by,
      async () => {
        const { rows } = await db.app.query(`select ${text.replace("$receipt", `'${id}'::uuid`)} as answer`, values);
        if (receipt) {
          await db.app.query(
            `insert into ops.receipt (tenant_id, receipt_id, principal_kind, principal_id, operation, request_key, fingerprint, outcome, result)
             values (access.ctx_tenant(), $1, access.ctx_kind(), access.ctx_principal(), 'changeItem', $2, $3, 'committed', '{}')`,
            [id, randomUUID(), randomBytes(32)],
          );
        }
        return rows[0].answer;
      },
      "commit",
    );
  }
  /** What a person says, so that an item can repeat on their word. */
  const said = async (by = "U-A1", at = `${DAY}T08:00:00-05:00`): Promise<string> =>
    (
      await db.admin.query(
        "insert into source.evidence (tenant_id, kind, stated_by, source_at) values ($1, 'user_statement', $2, $3) returning evidence_id",
        [db.seed.actors[by]?.tenant, db.seed.actors[by]?.account, at],
      )
    ).rows[0].evidence_id;
  const make = (
    values: Row,
    {
      marker = null as string[] | null,
      evidence = null as unknown,
      ...when
    }: When & { marker?: string[] | null; evidence?: unknown } = {},
  ) => run("life.make_item($1, $2, $3, $receipt)", [{ title: "Return the router", ...values }, marker, evidence], when);
  const change = (item: string, changes: Row, when?: When, action = "corrected") =>
    run<number | null>(
      "life.change_item($1, $2, $3, null, null, $receipt, 'changeItem')",
      [item, changes, action],
      when,
    );
  const end = (
    item: string,
    state = "done",
    { day = null as string | null, next = true, ...when }: When & { day?: string | null; next?: boolean } = {},
  ) => run<End>("life.end_item($1, $2, $3, null, null, $receipt, 'changeItem', $4)", [item, state, day, next], when);
  const reopen = (item: string, when?: When) =>
    run<End & { id?: string }>("life.reopen_item($1, null, $receipt, 'changeItem')", [item], when);

  /** POST /records/deadline/{id}/versions, with the present version unless the body names another. */
  const send = async (id: string, body: Row, { as = "U-A1", on = DAY, key = randomUUID() as string } = {}) => {
    const { rows } = await db.admin.query("select row_version from life.obligation where obligation_id::text = $1", [
      id,
    ]);
    await keepSessions(db.admin);
    return callApi<Sent>(
      db.app,
      session(as),
      "api.change_item",
      {
        ...{ request_key: key, fingerprint: createHash("sha256").update(JSON.stringify(body)).digest("hex"), id },
        ...{ expected_version: rows[0]?.row_version ?? 1, ...body },
      },
      { now: on.includes("T") ? on : `${on}T12:00:00-05:00`, mode: "write" },
    );
  };

  const itemOf = async (id: string): Promise<Row> =>
    (
      await db.admin.query(
        `select o.*, o.due_on::text as due_on, o.done_on::text as done_on, o.repeat_anchor::text as repeat_anchor, o.amount::text as amount,
           o.waiting_since::text as waiting_since, o.next_review_on::text as next_review_on, ops.marker_key(o.health_subject_id, o.health_also) as persons from life.obligation o where o.obligation_id = $1`,
        [id],
      )
    ).rows[0];
  /** Every reminder of an item, as "day state", with the date that it is for. */
  const reminders = async (id: string): Promise<string[]> =>
    (
      await db.admin.query(
        `select coalesce(r.for_date::text, 'no date') || ': ' || coalesce(r.remind_on, (r.remind_at at time zone 'America/Toronto')::date)::text || ' ' || r.state as line
         from life.reminder r where r.obligation_id = $1 or r.event_id = $1 order by 1`,
        [id],
      )
    ).rows.map((row) => row.line);
  const versions = async (id: string): Promise<Row[]> =>
    (
      await db.admin.query(
        `select version_no as no, action, actor_kind, fields, reason from life.record_version where record_kind = 'deadline' and record_id = $1 order by version_no`,
        [id],
      )
    ).rows;
  const actions = async (id: string) => (await versions(id)).map((v) => `${v.no} ${v.action}`);
  const logged = async (id: string) =>
    (
      await db.admin.query(
        "select change_type from report.daily_log where object_id = $1 order by material_revision, recorded_at",
        [id],
      )
    ).rows.map((row) => row.change_type);

  return { session, run, said, make, change, end, reopen, send, itemOf, reminders, versions, actions, logged };
}
