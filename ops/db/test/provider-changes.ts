// Proposals of a change of a calendar or a task list, decided by a person through the route, beside the operator that carries
// them out (Data Design 09, A calendar or task change). Test support only.
import { createHash, randomUUID } from "node:crypto";
import { type Any, CALENDAR, calendarRun, emptyCalendar } from "./calendar-run.ts";
import { effectRun } from "./effects-run.ts";
import { proposalRows } from "./proposal-calls.ts";
import type { Row } from "./rows.ts";
import type { Actor } from "./seed.ts";
import { idOf } from "./seed.ts";
import { callApi, keepSessions, type Suite } from "./suite.ts";
import { emptyTasks, TASKS, taskRun } from "./tasks-run.ts";

export const MON = "2027-04-12";
export const WED = "2027-04-14";
export const THU = "2027-04-15";
export const at = (time: string, day = MON) => `${day}T${time}:00-04:00`;
export const utc = (time: string) => new Date(Date.parse(time)).toISOString().replace(".000", "");
export const hour = (day: string, time: string) => ({
  start: utc(at(time, day)),
  end: utc(new Date(Date.parse(at(time, day)) + 3_600_000).toISOString()),
  zone: "America/Toronto",
});
export const WRITES = ["aidar.context", "aidar.events.write", "aidar.effects"];

export function providerChanges(db: Suite, person: () => Actor, operator: () => Buffer) {
  const sql = async (text: string, ...values: unknown[]): Promise<Any[]> => (await db.admin.query(text, values)).rows;
  const calendar = calendarRun(db, person, operator);
  const tasks = taskRun(db, person, operator);
  const run = effectRun(db, person, operator);

  /** What Aidar holds of an entry or a task: its target with its event. */
  const entryOf = async (ref: string): Promise<Any> =>
    (
      await sql(
        `select t.*, t.occurrence_on::text as on, e.row_version, e.state as event_state from life.external_target t join life.event e using (tenant_id, event_id)
         where coalesce(t.entry_ref, t.provider_object_ref) = $1 order by t.state, t.recorded_at desc limit 1`,
        ref,
      )
    )[0];
  const eventOf = async (id: string): Promise<Any> =>
    (
      await sql(
        `select e.row_version, e.state, e.for_item_id, v.title, v.starts_at, v.ends_at, v.source_zone, v.fields, v.change_key, v.receipt_id, v.actor_kind from life.event e
         join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version where e.event_id = $1`,
        id,
      )
    )[0];
  const itemsOf = (event: string) =>
    sql(
      `select o.*, o.due_on::text as day from life.obligation o where o.event_id = $1 or o.obligation_id = (select for_item_id from life.event where event_id = $1) order by o.created_at`,
      event,
    );
  const remindersOf = async (id: string): Promise<string[]> =>
    (
      await sql(
        `select coalesce(remind_on::text, to_char(remind_at at time zone 'America/Toronto', 'YYYY-MM-DD')) as on, for_date::text as for, state from life.reminder
         where event_id = $1 or obligation_id = $1 order by for_date, 1, state`,
        id,
      )
    ).map((r) => `${r.on} for ${r.for} ${r.state}`);
  const attempts = (proposal: string) =>
    sql("select * from life.effect where proposal_id = $1 order by revision_no, attempt_no", proposal);
  const proposalOf = async (id: string) => (await sql("select * from life.proposal where proposal_id = $1", id))[0];

  /** A proposal about an event or an open item, as a page of Aidar makes it. */
  async function propose(
    content: Row,
    {
      kind = "calendar_change",
      title = "A change",
      marker = null as string | null,
      ...columns
    }: Row & { kind?: string; title?: string; marker?: string | null } = {},
  ): Promise<string> {
    return proposalRows(db.admin, person()).proposal({
      ...{ kind, title, content, changes_provider: true, health_subject_id: marker, ...columns },
    });
  }
  /** About an entry or a task that Aidar has read. */
  async function about(ref: string, content: Row, more: Parameters<typeof propose>[1] = {}) {
    const { event_id, row_version } = await entryOf(ref);
    return propose({ record: { kind: "event", id: event_id, version: row_version }, ...content }, more);
  }
  async function write(route: string, name: string, body: Row, now: string, as = person(), key = randomUUID()) {
    await keepSessions(db.admin);
    const fingerprint = createHash("sha256").update(JSON.stringify(body)).digest("hex");
    return callApi<Any>(
      db.app,
      ["user", as.session, route],
      name,
      { request_key: key, fingerprint, ...body },
      { now, mode: "write" },
    );
  }
  async function decide(
    id: string,
    decision: string,
    more: Row = {},
    now = at("10:00"),
    as = person(),
    key = randomUUID(),
  ) {
    const { current_revision_no: revision } = await proposalOf(id);
    return write("rest:decideProposal", "api.decide_proposal", { id, decision, revision, ...more }, now, as, key);
  }
  /** The approval names the version of the event that the page shows. */
  async function approve(id: string, more: Row = {}, now?: string) {
    const change = (await detail(id, now)).data.change;
    return decide(id, "approve", { ...(change.event && { event_version: change.event.row_version }), ...more }, now);
  }
  const detail = async (id: string, now = at("10:00"), as = person()): Promise<Any> => {
    await keepSessions(db.admin);
    return callApi<Any>(db.app, ["user", as.session, "rest:getProposal"], "api.get_proposal", { id }, { now });
  };
  /** The differences that the page of an event shows. */
  const differences = async (event: string, now = at("10:25"), as = person()): Promise<Any[]> => {
    await keepSessions(db.admin);
    const answer = await callApi<Any>(
      db.app,
      ["user", as.session, "rest:getEvent"],
      "api.get_event",
      { id: event },
      { now },
    );
    return answer.data.difference ?? [];
  };
  /** What an answer names of the difference that the page showed. */
  const token = async (event: string, now?: string): Promise<Any> => {
    const [one] = await differences(event, now);
    return {
      event_version: one.version,
      ...(one.basis === "read" ? { read_at: one.read_at } : { base_at: one.base_at }),
    };
  };
  const answer = async (event: string, side: string, token: Row, now = at("10:30"), target?: string) =>
    write(
      "rest:answerDifference",
      "api.answer_difference",
      { id: event, target: target ?? (await differences(event, now))[0].target, answer: side, ...token },
      now,
    );
  const settle = async (event: string, side: string, now = at("10:30")) =>
    answer(event, side, await token(event, now), now);
  const allow = (source: string, allowed = true) => run.allow(source, allowed);
  async function reset() {
    await run.empty();
    await emptyCalendar(db.admin);
    await emptyTasks(db.admin, person());
    await db.admin.query("update access.writer_role set held_by = null, held_until = null");
    await sql(
      "update access.writer_role w set client_grant_id = t.client_grant_id from access.client_token t where t.verifier = $1 and w.account_id = $2",
      operator(),
      person().account,
    );
    await db.admin.query("update access.writer_role set held_by = null, held_until = null");
  }
  const source = (name: string) => idOf(person().tenant, name);
  return {
    ...{ sql, calendar, tasks, run, entryOf, eventOf, itemsOf, remindersOf, attempts, proposalOf },
    ...{ propose, about, write, decide, approve, detail, allow, reset, source, CALENDAR, TASKS },
    ...{ differences, token, answer, settle },
  };
}
