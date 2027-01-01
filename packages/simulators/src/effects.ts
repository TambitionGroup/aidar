// The part of a simulated operator that carries out approved changes at a simulated calendar or task list (pack R4; Data
// Design 09, Carrying out an approved change). It judges by its own reading, as a real client has to, and shares no code with
// the database. Nothing here is evidence about a real provider or a real AI client.
import { guarded, type Report, Run, type Setting, Stop } from "./operator.ts";

// biome-ignore lint/suspicious/noExplicitAny: the answers are checked by the client of the protocol, not here.
type Any = any;
/** refused: nothing is written. lost: nothing is written, and no answer comes. silent: it is written, and no answer comes. */
export type WriteFault = "refused" | "lost" | "silent" | null;
export type WriteResult = "written" | "refused" | "no_answer";
/** One operation as list_pending_actions returns it. */
export type Operation = {
  effect_id: string;
  action: "create" | "change" | "complete" | "cancel";
  entry: { object_ref: string; series_ref: string | null; entry_ref: string } | null;
  set: Any;
  [field: string]: Any;
};
/** What the operator did with each change: what it reported, and the state that Aidar answered. */
export type EffectReport = Report & { done: [effect: string, did: string, state: string][] };
type Judged = { seen: "present" | "absent" | "different"; reading: Any } | null;

const instant = (value: Any) => (value === null || value === undefined ? null : Date.parse(value));
/** The values of an object at the provider under the names of an operation. */
const valuesOf = (found: Any): Any => {
  const { time = {}, due } = found;
  const { title = null, place = null } = found;
  const whole = { first: time.first_day ?? null, last: time.last_day ?? null };
  const timed = { start: time.start ?? null, end: time.end ?? null, zone: time.zone ?? due?.zone ?? null };
  return { title, place, ...whole, ...timed, day: due?.day ?? null, time: due?.time ?? null };
};
/** Whether each wanted value stands there. A zone alone never makes a difference of a time that is the same instant. */
const stands = (wanted: Any, found: Any): boolean => {
  const values = valuesOf(found);
  return Object.entries(wanted).every(([key, value]) => {
    if (key === "zone") return Object.keys(wanted).length > 1 || value === values.zone;
    return key === "start" || key === "end" ? instant(value) === instant(values[key]) : value === values[key];
  });
};

function look(run: Run, op: Operation): Judged {
  const { mailbox, now } = run.setting;
  const { binding, kind } = op.target;
  const on = op.occurrence;
  const reading = (found: Any) => ({ read_at: now(), found });
  const judged = (seen: "present" | "absent" | "different", found: Any) => ({ seen, reading: reading(found) });
  let found: Any;
  if (kind === "calendar") {
    const calendar = mailbox.calendar(binding);
    found = op.entry ? calendar.find(op.entry.entry_ref) : calendar.search((entry) => stands(op.set, entry));
  } else {
    const list = mailbox.tasks(binding);
    const day = on ? on.on : (op.expect.day ?? null);
    const time = on ? on.time : (op.expect.time ?? null);
    if (op.action !== "complete" && op.entry) found = list.search((task) => task.task_ref === op.entry?.entry_ref);
    else if (op.entry) found = list.state(op.entry.entry_ref, day, time);
    else found = list.search((task) => stands(op.set, task));
  }
  if (found === "cannot_read" || found === "signed_out") return null;
  const gone = found === "gone" || found.status === "cancelled";
  if (op.action === "create") return judged(gone ? "absent" : "present", found);
  if (op.action === "cancel")
    return judged(gone ? "present" : stands(op.expect, found) ? "absent" : "different", found);
  if (gone) return judged("different", found);
  if (op.action === "complete") {
    if (found.completed_at) return judged("present", found);
    const same = !on || (found.due?.day ?? null) === on.on;
    return judged(same && stands(op.expect, found) ? "absent" : "different", found);
  }
  return judged(stands(op.set, found) ? "present" : stands(op.expect, found) ? "absent" : "different", found);
}

const stamp = (read_at: string | undefined) =>
  read_at ? `${new Date(read_at).toISOString().slice(0, 19).replace(/[-:]/g, "")}Z` : "-";

async function report(run: Run, op: Operation, done: EffectReport["done"], body: Any, check: number | null) {
  const read = stamp((body.readback ?? body.before)?.read_at);
  const key = run.key("effect", { effect: op.effect_id, attempt: op.attempt, check: check ?? "-", read });
  const answer = await run.repeat("report_effect", {
    ...{ request_key: key, effect_id: op.effect_id, list_ref: op.target.list_ref, report: body },
  });
  if (answer.data) done.push([op.effect_id, body.did ?? body.outcome, answer.data.state]);
  else run.problem(answer.code);
}

/** One approved change: asked for again, looked at, written at most once, read back and reported. */
async function carryOut(run: Run, effect_id: string, done: EffectReport["done"]) {
  const asked = await run.ask("list_pending_actions", { effect_id });
  const op: Operation | undefined = asked.data?.actions[0];
  if (!op) return;
  const attempt = (did: string, parts: object = {}) =>
    report(run, op, done, { ...{ mode: "attempt", did, why: null, before: null, readback: null }, ...parts }, null);
  const { mailbox, now } = run.setting;
  const provider =
    op.target.kind === "calendar" ? mailbox.calendar(op.target.binding) : mailbox.tasks(op.target.binding);
  if (provider.list_ref !== op.target.list_ref) return attempt("not_possible", { why: "not_connected" });
  const first = look(run, op);
  if (!first) return attempt("not_possible", { why: "no_permission" });
  const before = first.reading;
  if (first.seen === "present") return attempt("already_there", { before });
  if (first.seen === "different") return attempt("different", { before });
  if (op.notice_to_others === null && before.found.other_people)
    return attempt("not_possible", { why: "not_supported", before });
  const result = provider.write(op, now());
  if (result === "refused") return attempt("refused", { why: "provider_refused", before });
  await attempt(result, { before, readback: look(run, op)?.reading ?? null });
}

/** Operator R4: what a person asked to check, and then each approved change. */
export async function runEffects(setting: Setting): Promise<EffectReport> {
  const run = new Run("R4", setting);
  const done: EffectReport["done"] = [];
  const result = await guarded(run, async () => {
    const { code, data } = await run.ask("list_pending_actions", {});
    if (code !== "OK") throw new Stop(code);
    for (const op of data.checks) {
      const judged = look(run, op);
      const outcome = judged?.seen ?? "unavailable";
      await report(
        run,
        op,
        done,
        { mode: "check", check: op.check, outcome, readback: judged?.reading ?? null },
        op.check,
      );
    }
    for (const { effect_id } of data.actions) await carryOut(run, effect_id, done);
  });
  return { ...result, done };
}
