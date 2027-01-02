// The operator of a task list as the tests of XO-05 need it: what it lists, in which slot, and what Aidar holds then.
import { createHash, randomUUID } from "node:crypto";
import type pg from "pg";
import type { Any } from "./calendar-run.ts";
import { type Actor, idOf } from "./seed.ts";
import { callApi, type Suite } from "./suite.ts";

export type Task = Record<string, unknown>;
export const TASKS = "SRC-A-TASKS";
const LIST = { list_ref: "220474322", list_name: "Errands" };

/** A task for a day, or for a time of a day, or without a date. */
export const task = (ref: string, day: string | null = null, time: string | null = null, change: Task = {}): Task => ({
  ...{ task_ref: ref, title: `Task ${ref}`, repeats: null, about_health: "no", link: null },
  due: day === null ? null : { day, time, zone: time === null ? null : "America/Toronto" },
  ...change,
});
export const weekly = (ref: string, day: string, time: string | null = null, change: Task = {}) =>
  task(ref, day, time, { repeats: { words: "every week" }, ...change });

type ListChange = { hour?: string; parts?: Task[][]; total?: number; outcome?: string; read?: string; change?: object };

export function taskRun(db: Suite, person: () => Actor, verifier: () => Buffer) {
  const write = (input: { request_key: string }, now: string, by = verifier()) => {
    const fingerprint = createHash("sha256").update(JSON.stringify(input)).digest("hex");
    const args = { request_key: input.request_key, fingerprint, input };
    return callApi<Any>(db.app, ["client", by, "mcp:report_tasks"], "api.report_tasks", args, { now, mode: "write" });
  };
  const binding = () => idOf(person().tenant, TASKS);
  const at = (day: string, hour: string, minute = "05") => `${day}T${hour}:${minute}:00-04:00`;
  const part = (day: string, hour: string, report: object, change: object = {}, by = verifier()) =>
    write(
      {
        ...{ request_key: randomUUID(), binding: binding(), ...LIST },
        ...{ slot: { local_date: day, local_time: `${hour}:00` }, report, ...change },
      },
      at(day, hour, "20"),
      by,
    );
  /** A whole list, and the answer to its last part. */
  async function list(day: string, tasks: Task[], options: ListChange = {}, by = verifier()): Promise<Any> {
    const { hour = "08", parts = [tasks], outcome = "completed" } = options;
    const read_started_at = options.read ?? at(day, hour);
    const total = options.total ?? parts.flat().length;
    let answer: Any;
    for (const [n, some] of parts.entries()) {
      const last = n === parts.length - 1 ? { total, outcome } : null;
      answer = await part(
        day,
        hour,
        { mode: "list", read_started_at, part: n + 1, tasks: some, last },
        options.change,
        by,
      );
    }
    return answer;
  }
  /** What the look-up of the missing tasks found: [the line of the answer, what was found]. */
  const check = (day: string, hour: string, found: [missing: Any, found: unknown][], by = verifier()) =>
    part(
      day,
      hour,
      {
        mode: "check",
        read_started_at: at(day, hour),
        answers: found.map(([missing, x]) => ({ ...missing, found: x })),
      },
      {},
      by,
    );
  return { write, part, list, check, binding, at };
}

/** The items that Aidar holds from the list: each task with its item, its reminders and the newest version of its event. */
export const heldTasks = async (admin: pg.Client): Promise<Any[]> =>
  (
    await admin.query(
      `select t.provider_object_ref as ref, t.occurrence_on::text as on, to_char(t.occurrence_time, 'HH24:MI') as at, t.state as target, t.last_reading, t.last_read_at,
         t.event_id, t.external_target_id, t.gone_at, o.obligation_id, o.title, o.state, o.due_on::text, o.due_at, o.done_on::text, o.priority, o.closure_evidence_id, o.health_subject_id, o.row_version
       from life.external_target t join life.obligation o using (tenant_id, event_id) where t.purpose = 'task' order by o.created_at, o.title`,
    )
  ).rows;

/** A task list that was never read, and no item, event or task of it. */
export async function emptyTasks(admin: pg.Client, person: Actor) {
  for (const table of [
    "ops.exception",
    "life.external_target",
    "life.reminder",
    "life.record_version",
    "life.obligation",
    "report.daily_log",
  ])
    await admin.query(`delete from ${table}`);
  await admin.query("delete from ops.run where origin = 'operator'");
  await admin.query("delete from life.event_evidence");
  await admin.query("delete from life.event_version");
  await admin.query("delete from life.event");
  await admin.query("delete from source.evidence where kind = 'operator_readback'");
  await admin.query("update source.connection set list_ref = null, list_name = null where kind = 'tasks'");
  await admin.query("delete from source.coverage where folder_class = 'tasks'");
  await admin.query(
    `insert into source.coverage (tenant_id, connection_id, folder_class, mode, slot_times, slots_from)
     values ($1, $2, 'tasks', 'slot', '{08:00,22:00}', '2027-04-01T00:00:00-04:00')`,
    [person.tenant, idOf(person.tenant, TASKS)],
  );
}
