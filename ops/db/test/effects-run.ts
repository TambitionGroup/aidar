// An approved change as the decision routes of the proposals write it (Data Design 09, Carrying out an approved change), and
// the operator that carries it out, as the tests of XO-05 need them.
import { createHash, randomUUID } from "node:crypto";
import type { Any } from "./calendar-run.ts";
import { Rows } from "./rows.ts";
import { type Actor, idOf } from "./seed.ts";
import { callApi, type Suite } from "./suite.ts";

export type Change = {
  source: string;
  /** The reference of the entry or the task that the change is about. None for a new one. */
  ref?: string;
  /** The event of a new one. It is made when it is left out. */
  event?: string;
  action: "create" | "change" | "complete" | "cancel";
  set?: Any;
  expect?: Any;
  scope?: "one" | "series" | null;
  occurrence?: Any;
  notice?: boolean | null;
  at: string;
  state?: string;
  proposal?: string;
  item?: number;
  marker?: string | null;
};

export function effectRun(db: Suite, person: () => Actor, verifier: () => Buffer) {
  const sql = async (text: string, values: unknown[] = []): Promise<Any[]> => (await db.admin.query(text, values)).rows;
  const call = (tool: string, input: object, now: string, by = verifier(), key = randomUUID()) => {
    const body = tool === "report_effect" ? { request_key: key, ...input } : input;
    const fingerprint = createHash("sha256").update(JSON.stringify(body)).digest("hex");
    const args = tool === "report_effect" ? { request_key: key, fingerprint, input: body } : body;
    return callApi<Any>(db.app, ["client", by, `mcp:${tool}`], `api.${tool}`, args, { now, mode: "write" });
  };

  /** The next version of the event, with the values of a change or as cancelled. */
  async function follow(event: string, { action, set = {} }: Change) {
    if (action !== "change" && action !== "cancel") return;
    const state = action === "cancel" ? "cancelled" : "confirmed";
    await sql(
      `insert into life.event_version (tenant_id, event_id, version_no, title, state, starts_at, ends_at, source_zone, fields, change_key, actor, actor_kind)
       select v.tenant_id, v.event_id, v.version_no + 1, coalesce($2, v.title), $3, coalesce($4, v.starts_at), coalesce($5, v.ends_at), coalesce($6, v.source_zone),
         v.fields, 'event.changed', $7, 'user' from life.event_version v where v.event_id = $1 order by v.version_no desc limit 1`,
      [event, set.title, state, set.start, set.end, set.zone, person().account],
    );
    await sql("update life.event set state = $2, row_version = row_version + 1 where event_id = $1", [event, state]);
  }
  /** Writes what the approval of a change writes: the proposal, its revision, the target and the first attempt. */
  async function approve(change: Change): Promise<{ effect: string; proposal: string; target: string }> {
    const { tenant } = person();
    const connection = idOf(tenant, change.source);
    const [c] = await sql("select kind, provider from source.connection where connection_id = $1", [connection]);
    const purpose = c.kind === "tasks" ? "task" : "calendar";
    const marker = change.marker ?? null;
    let target: Any;
    if (change.ref) {
      [target] = await sql(
        `select external_target_id, event_id from life.external_target where target_ref = $1 and coalesce(entry_ref, provider_object_ref) = $2 and state = 'active'
         order by occurrence_on desc nulls last limit 1`,
        [connection, change.ref],
      );
    } else {
      const event =
        change.event ??
        (
          await sql(
            `insert into life.event (tenant_id, domain, kind, state, health_subject_id) values ($1, $2, 'appointment', 'confirmed', $3) returning event_id`,
            [tenant, marker ? "health" : "personal", marker],
          )
        )[0].event_id;
      if (!change.event)
        await sql(
          `insert into life.event_version (tenant_id, event_id, version_no, title, state, starts_at, ends_at, source_zone, change_key, actor, actor_kind)
           values ($1, $2, 1, $3, 'confirmed', $4, $5, $6, 'event.created', $7, 'user')`,
          [
            tenant,
            event,
            change.set.title,
            change.set.start ?? null,
            change.set.end ?? null,
            change.set.zone ?? null,
            person().account,
          ],
        );
      [target] = await sql(
        `insert into life.external_target (tenant_id, event_id, purpose, provider, target_ref, intended_version, health_subject_id)
         values ($1, $2, $3, $4, $5, 1, $6) returning external_target_id, event_id`,
        [tenant, event, purpose, c.provider, connection, marker],
      );
    }
    const proposal = change.proposal ?? randomUUID();
    if (!change.proposal) {
      await sql(
        `insert into life.proposal (tenant_id, proposal_id, kind, state, changes_provider, event_id, health_subject_id)
         values ($1, $2, $3, $4, true, $5, $6)`,
        [tenant, proposal, `${purpose}_change`, change.state ?? "approved", target.event_id, marker],
      );
      await sql(
        `insert into life.proposal_revision (tenant_id, proposal_id, revision_no, title, content, digest, made_by)
         values ($1, $2, 1, 'A change', '{}', sha256('x'), $3)`,
        [tenant, proposal, person().account],
      );
      await new Rows(db.admin, { tenant_id: tenant, actor: person().account }).make("life.proposal_decision", {
        ...{ proposal_id: proposal, decision_no: 1, revision_no: 1, decision: "approve", actor_kind: "user" },
        decided_at: change.at,
      });
    }
    const action = {
      ...{ action: change.action, scope: change.scope ?? null, set: change.set ?? {}, expect: change.expect ?? {} },
      ...{ notice_to_others: change.notice ?? null, occurrence: change.occurrence ?? null },
    };
    const [effect] = await sql(
      `insert into life.effect (tenant_id, external_target_id, proposal_id, revision_no, item_no, attempted_action, recorded_at)
       values ($1, $2, $3, 1, $4, $5, $6) returning effect_id`,
      [tenant, target.external_target_id, proposal, change.item ?? 0, action, change.at],
    );
    if (change.ref && change.scope !== "series") await follow(target.event_id, change);
    return { effect: effect.effect_id, proposal, target: target.external_target_id };
  }

  const waiting = (now: string, effect?: string, by = verifier()) =>
    call("list_pending_actions", effect ? { effect_id: effect } : {}, now, by);
  const refs = { calendar: "AQMkADAwCal==", tasks: "220474322" };
  const attempt = (
    effect: string,
    did: string,
    now: string,
    report: { why?: string | null; before?: Any; readback?: Any; list?: string } = {},
    by = verifier(),
    key = randomUUID(),
  ) => {
    const { why = null, before = null, readback = null, list = refs.calendar } = report;
    return call(
      "report_effect",
      { effect_id: effect, list_ref: list, report: { mode: "attempt", did, why, before, readback } },
      now,
      by,
      key,
    );
  };
  const checked = (
    effect: string,
    check: number,
    outcome: string,
    now: string,
    readback: Any = null,
    list = refs.calendar,
    by = verifier(),
  ) =>
    call(
      "report_effect",
      { effect_id: effect, list_ref: list, report: { mode: "check", check, outcome, readback } },
      now,
      by,
    );
  /** What a person asks for after an attempt, and what ends a change. */
  const ask = (effect: string, now: string, check = 1) =>
    sql("insert into life.effect_check (tenant_id, effect_id, check_no, asked_at) values ($1, $2, $3, $4)", [
      ...[person().tenant, effect, check, now],
    ]);
  const end = (effect: string, as: string, now: string) =>
    sql("update life.effect set ended_at = $2, ended_as = $3 where effect_id = $1", [effect, now, as]);
  const row = async (effect: string) => (await sql("select * from life.effect where effect_id = $1", [effect]))[0];
  const check = async (effect: string, no = 1) =>
    (await sql("select * from life.effect_check where effect_id = $1 and check_no = $2", [effect, no]))[0];
  const target = async (id: string) =>
    (
      await sql(
        "select *, occurrence_on::text as on, to_char(occurrence_time, 'HH24:MI') as time from life.external_target where external_target_id = $1",
        [id],
      )
    )[0];
  const allow = (source: string, allowed = true) =>
    sql("update source.connection set write_allowed = $2 where connection_id = $1", [
      ...[idOf(person().tenant, source), allowed],
    ]);
  const empty = async () => {
    for (const table of [
      "life.effect_check",
      "life.effect",
      "life.proposal_decision",
      "life.proposal_revision",
      "life.proposal",
    ])
      await db.admin.query(`delete from ${table}`);
    await sql("update source.connection set write_allowed = false where write_allowed");
  };
  return { sql, call, approve, waiting, attempt, checked, ask, end, row, check, target, allow, empty, refs };
}
