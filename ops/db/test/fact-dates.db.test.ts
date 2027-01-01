// PA-02, Data Design 09, "Facts that a person states", rule 6: the dates of a fact are items that nobody owes, apart from a
// renewal. What the lists, the counts of Home and the reminders say about them.
import { beforeAll, describe, expect, it } from "vitest";
import { itemCalls } from "./item-calls.ts";
import { type Row, Rows } from "./rows.ts";
import type { Actor } from "./seed.ts";
import { keepSessions, useDatabase } from "./suite.ts";

const db = useDatabase("fact_dates");
const who = (id: string) => db.seed.actors[id] as Actor;
const { run, said, make, change, send, itemOf, reminders } = itemCalls(db);
let contact: string;
beforeAll(async () => {
  await keepSessions(db.admin);
  const rows = new Rows(db.admin, { tenant_id: who("U-A1").tenant, actor: who("U-A1").account });
  contact = (await rows.make("life.contact", { name: "Sample Friend" })).contact_id as string;
});

const ofFact = (kind: string, due_on: string, more: Row = {}) =>
  make({ title: "Sample date", kind, due_on, made_from_id: contact, made_from_kind: "contact", ...more });
const yearly = async () => ({
  ...{ repeat_every: 1, repeat_unit: "year", repeat_from: "due" },
  repeat_evidence_id: await said(),
});
/** What the lists say on a day: the row of the list, the buckets of Home, and whether the end of the day names it. */
async function on(day: string, id: string) {
  const at = `${day}T12:00:00-05:00`;
  const ask = (text: string, values: unknown[]) => run<Row | null>(text, values, { on: day, receipt: false });
  const row = await ask("life.item_row($1, $2)", [id, at]);
  return {
    due: row?.due,
    days_left: row?.days_left,
    date_state: row?.date_state,
    overdue: row?.overdue,
    remind_on: row?.remind_on,
    listed: await ask("(select to_jsonb(t.overdue) from life.task_set($2) t where t.id = $1)", [id, at]),
    buckets: await ask(
      "(select jsonb_agg(b.bucket order by b.bucket) from life.record_buckets($2, 'America/Toronto') b where b.object_id = $1)",
      [id, at],
    ),
    left: await ask(
      "(select to_jsonb(u.outcome) from life.unfinished($2, 'America/Toronto') u where u.object_id = $1)",
      [id, at],
    ),
  };
}

describe("a date that nobody owes", () => {
  it("is due on its day, lapses without being overdue, and leaves the list after 30 days", async () => {
    const id = await ofFact("points", "2027-03-20", { remind_on: "2027-03-12" });
    expect(await on("2027-03-11", id)).toMatchObject({
      date_state: "watching",
      listed: false,
      buckets: null,
      left: null,
    });
    expect(await on("2027-03-12", id)).toMatchObject({ date_state: "reminder", buckets: ["active_reminders"] });
    expect(await on("2027-03-20", id)).toMatchObject({ overdue: false, buckets: ["active_reminders", "due_today"] });
    expect(await on("2027-03-21", id)).toMatchObject({
      date_state: "lapsed",
      overdue: false,
      listed: false,
      buckets: null,
      left: null,
    });
    expect(await on("2027-04-19", id)).toMatchObject({ date_state: "lapsed", listed: false });
    expect(await on("2027-04-20", id)).toMatchObject({ listed: null });
  });

  it("a renewal is owed, so it is overdue like a bill of any other kind", async () => {
    const id = await ofFact("bill", "2027-03-20");
    expect(await on("2027-03-21", id)).toMatchObject({
      date_state: "lapsed",
      overdue: true,
      listed: true,
      buckets: ["overdue"],
      left: "pending",
    });
  });

  it("keeping in touch is in its list and in no count of Home", async () => {
    const id = await ofFact("contact", "2027-03-20", { remind_on: "2027-03-20" });
    expect(await on("2027-03-20", id)).toMatchObject({
      date_state: "reminder",
      listed: false,
      buckets: null,
      left: null,
    });
    expect(await on("2027-08-01", id)).toMatchObject({
      date_state: "reminder",
      overdue: false,
      listed: false,
      buckets: null,
    });
  });
});

describe("a birthday", () => {
  it("comes again each year although nobody closed it, and its reminder with it", async () => {
    const id = await ofFact("birthday", "2027-04-02", { remind_on: "2027-03-26", ...(await yearly()) });
    expect(await on("2027-03-25", id)).toMatchObject({
      due: "2027-04-02",
      remind_on: "2027-03-26",
      date_state: "watching",
      buckets: null,
    });
    expect(await on("2027-03-26", id)).toMatchObject({ date_state: "reminder", buckets: ["active_reminders"] });
    expect(await on("2027-04-02", id)).toMatchObject({ days_left: 0, buckets: ["active_reminders", "due_today"] });
    expect(await on("2027-04-03", id)).toMatchObject({
      due: "2028-04-02",
      remind_on: "2028-03-26",
      date_state: "watching",
      overdue: false,
      buckets: null,
    });
    expect(await on("2029-03-30", id)).toMatchObject({
      due: "2029-04-02",
      date_state: "reminder",
      buckets: ["active_reminders"],
    });
  });

  it("of the 29th of February is on the last day of that month", async () => {
    const id = await ofFact("birthday", "2028-02-29", {
      repeat_anchor: "2000-02-29",
      remind_on: "2028-02-22",
      ...(await yearly()),
    });
    expect(await on("2027-03-10", id)).toMatchObject({ due: "2028-02-29" });
    expect(await on("2028-03-01", id)).toMatchObject({ due: "2029-02-28", remind_on: "2029-02-21" });
  });

  it("keeps its day when something else of it changes", async () => {
    const id = await ofFact("birthday", "2027-04-02", { remind_on: "2027-03-26", ...(await yearly()) });
    await change(id, { priority: "low" }, { on: "2028-01-05" });
    expect(await on("2028-04-03", id)).toMatchObject({ due: "2029-04-02" });
    expect((await itemOf(id)).repeat_anchor).toBe("2027-04-02");
    expect(await reminders(id)).toEqual(["2027-04-02: 2027-03-26 active"]);
  });
});

describe("what the record decides", () => {
  const refused = (path: string[], reason: string) => ({
    outcome: "invalid",
    issues: [{ path, reason: `issue.${reason}` }],
  });
  it("words, type, date and amount are corrected there, and the rest here", async () => {
    const id = await ofFact("points", "2027-04-20");
    for (const changes of [
      { what: "Other words" },
      { type: "bill" },
      { due: "2027-05-01" },
      { amount: { amount: "5", currency: "CAD" } },
    ])
      expect(await send(id, { action: "correct", changes })).toMatchObject(
        refused(["changes", Object.keys(changes)[0] as string], "belongs_to_record"),
      );
    expect(await send(id, { action: "withdraw", reason: "Not wanted" })).toMatchObject(
      refused(["action"], "belongs_to_record"),
    );
    expect(await send(id, { action: "correct", changes: { priority: "high", remind_on: "2027-04-01" } })).toMatchObject(
      { outcome: "committed" },
    );
    expect(await send(id, { action: "done" })).toMatchObject({
      outcome: "committed",
      data: { disposition: "done", next_item: null },
    });
  });

  it("a birthday has no done, no waiting and no end of its own", async () => {
    const id = await ofFact("birthday", "2027-04-02", await yearly());
    expect(await send(id, { action: "done" })).toMatchObject(refused(["action"], "not_allowed"));
    expect(await send(id, { action: "cancel", reason: "No", scope: "all" })).toMatchObject(
      refused(["action"], "not_allowed"),
    );
    expect(await send(id, { action: "correct", changes: { waiting: { on: "Sam" } } })).toMatchObject(
      refused(["changes", "waiting"], "belongs_to_record"),
    );
    expect(await send(id, { action: "correct", changes: { repeats: null } })).toMatchObject(
      refused(["changes", "repeats"], "belongs_to_record"),
    );
    const steps = await run<Row>("life.item_steps($1)", [id], { receipt: false });
    const allowed = Object.entries(steps)
      .filter(([, s]) => (s as Row).allowed)
      .map(([name]) => name);
    expect(allowed).toEqual(["correct", "priority"]);
  });

  it("the next date names the same record, and nobody changes which one it is", async () => {
    const id = await ofFact("contact", "2027-03-10", {
      repeat_every: 90,
      repeat_unit: "day",
      repeat_from: "done",
      repeat_evidence_id: await said(),
    });
    const answer = await send(id, { action: "done" });
    const next = answer.data.next_item as { id: string; due: string };
    expect(next.due).toBe("2027-06-08");
    expect(await itemOf(next.id)).toMatchObject({ made_from_id: contact, made_from_kind: "contact" });
    await expect(change(id, { made_from_id: null })).rejects.toThrow(/made_from_id cannot be given/);
    await expect(make({ made_from_id: contact })).rejects.toThrow(/made_from/);
  });
});
