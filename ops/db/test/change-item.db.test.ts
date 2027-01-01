// PA-02, API 05C, POST /records/deadline/{id}/versions, with Data Design 09, "Correcting and withdrawing" and "State of an
// open item", and 17: what a person does with an open item, and what every refusal leaves untouched.
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { itemCalls } from "./item-calls.ts";
import { type Row, Rows } from "./rows.ts";
import { type Actor, seedMember } from "./seed.ts";
import { keepSessions, useDatabase } from "./suite.ts";

const db = useDatabase("change_item");
const who = (id: string) => db.seed.actors[id] as Actor;
const person = (id: string) => db.seed.subjects[id] as string;
const { run, said, make, change, end, send, itemOf, reminders, versions, actions, logged } = itemCalls(db);
let rows: Rows;
beforeAll(async () => {
  await keepSessions(db.admin);
  rows = new Rows(db.admin, { tenant_id: who("U-A1").tenant, actor: who("U-A1").account });
  // Somebody of the same workspace who may read the health of S-A3 and not change it, and somebody without any right to it.
  const member = async (rights: Parameters<typeof seedMember>[2]) =>
    (await seedMember(db.admin, who("U-A1"), rights)) as Actor;
  db.seed.actors.reader = await member({ "health.read": [person("S-A3")] });
  db.seed.actors.other = await member({});
});

const correct = (id: string, changes: Row, more: Row = {}, asked?: Parameters<typeof send>[2]) =>
  send(id, { action: "correct", changes, ...more }, asked);
const invalid = (path: (string | number)[], reason: string) => ({
  outcome: "invalid",
  issues: [{ path, reason: `issue.${reason}` }],
});
const yearly = async () => ({
  ...{ repeat_every: 12, repeat_unit: "month", repeat_from: "due", repeat_evidence_id: await said() },
});
/** An entry of a document, a calendar or a person. */
async function entry(values: Row = {}): Promise<string> {
  const { event_id } = await rows.make("life.event", { kind: "invoice", state: "confirmed", ...values });
  const version = { event_id, version_no: 1, title: "Sample entry", state: "confirmed", fields: "{}" };
  await rows.make("life.event_version", version);
  return event_id as string;
}
async function caseOf({ health_subject_id, health_also, ...values }: Row = {}): Promise<string> {
  const case_id = await entry({ kind: "case", state: "active", health_subject_id, health_also, ...values });
  await rows.make("knowledge.case", { case_id, health_subject_id, health_also });
  return case_id;
}
const stepsOf = (id: string) => run<Row>("life.item_steps($1)", [id], { receipt: false });
/** Everything that a change could touch, so that a refusal can be compared. */
const everything = async (id: string) => [
  await itemOf(id),
  await reminders(id),
  await versions(id),
  (await db.admin.query("select count(*) from source.evidence where written_for = $1", [id])).rows[0].count,
  (await db.admin.query("select count(*) from ops.receipt")).rows[0].count,
];
/** Refuses each of these, and leaves the item as it was. */
async function refuses(id: string, cases: [body: Row, answer: Row][], asked?: Parameters<typeof send>[2]) {
  const before = await everything(id);
  for (const [body, answer] of cases)
    expect([body, await send(id, body, asked)]).toEqual([body, expect.objectContaining(answer)]);
  expect(await everything(id)).toEqual(before);
}

describe("a correction", () => {
  it("writes the new values, a version and the word of the person, and the reminder follows the date", async () => {
    const id = await make({ title: "Return the kettle", due_on: "2027-04-12", remind_on: "2027-04-09" });
    const answer = await correct(
      id,
      {
        ...{ what: "Return the red kettle", type: "return", due: "2027-04-20", priority: "high" },
        amount: { amount: "89.9", currency: "CAD" },
      },
      { reason: "The shop named another day" },
    );
    expect(answer).toEqual({
      outcome: "committed",
      data: {
        ...{ receipt_id: expect.any(String), committed_at: expect.any(String), id, row_version: 2 },
        ...{ disposition: "corrected", next_item: null, no_next_item: null, next_item_kept: null },
        ...{ ended_changes: [], provider_task: null },
      },
    });
    expect(await itemOf(id)).toMatchObject({
      ...{ title: "Return the red kettle", kind: "return", due_on: "2027-04-20", priority: "high" },
      ...{ amount: "89.9000", currency: "CAD", row_version: 2, state: "open" },
    });
    expect(await reminders(id)).toEqual(["2027-04-12: 2027-04-09 cancelled", "2027-04-20: 2027-04-17 active"]);
    expect([await actions(id), await logged(id)]).toEqual([
      ["1 entered", "2 corrected"],
      ["item.entered", "item.corrected"],
    ]);
    expect((await versions(id))[1]).toMatchObject({ actor_kind: "user", reason: "The shop named another day" });
    const { rows: evidence } = await db.admin.query(
      `select e.kind, e.stated_by, v.receipt_id from life.record_version v join source.evidence e using (evidence_id)
       where v.record_id = $1 and v.version_no = 2 and e.written_for = $1`,
      [id],
    );
    expect(evidence).toEqual([
      { kind: "user_statement", stated_by: who("U-A1").account, receipt_id: answer.data.receipt_id },
    ]);
  });

  it("with the values that stand already writes nothing but its receipt", async () => {
    const id = await make({
      title: "Clean the filter",
      due_on: "2027-05-02",
      remind_on: "2027-05-01",
      priority: "low",
    });
    await correct(id, { waiting: { on: "The shop" } });
    const before = (await everything(id)).slice(0, 4);
    const { outcome, data } = await correct(id, {
      ...{ what: "Clean the filter", type: null, due: "2027-05-02", remind_on: "2027-05-01", amount: null },
      ...{ priority: "low", waiting: { on: "The shop", next_review_on: "2027-03-17" }, repeats: null, case: null },
    });
    expect([outcome, data.row_version]).toEqual(["committed", 2]);
    expect((await correct(id, { waiting: { on: "The shop" } })).data.row_version).toBe(2);
    expect((await everything(id)).slice(0, 4)).toEqual(before);
  });

  it("moves the reminder alone, and never the due date with it", async () => {
    const id = await make({ title: "Renew the pass", due_on: "2027-04-12", remind_on: "2027-04-09" });
    await refuses(id, [
      [{ action: "correct", changes: { remind_on: "2027-04-13" } }, invalid(["changes", "remind_on"], "out_of_range")],
      [{ action: "correct", changes: { remind_on: "2027-03-09" } }, invalid(["changes", "remind_on"], "out_of_range")],
      [
        { action: "correct", changes: { due: "2027-04-05", remind_on: "2027-04-09" } },
        invalid(["changes", "remind_on"], "out_of_range"),
      ],
    ]);
    await correct(id, { remind_on: "2027-04-01" });
    expect(await itemOf(id)).toMatchObject({ due_on: "2027-04-12", row_version: 2 });
    expect((await reminders(id)).filter((line) => line.endsWith("active"))).toEqual(["2027-04-12: 2027-04-01 active"]);
    await correct(id, { due: "2027-04-30", remind_on: "2027-04-20" });
    expect((await reminders(id)).filter((line) => line.endsWith("active"))).toEqual(["2027-04-30: 2027-04-20 active"]);
    await correct(id, { remind_on: null });
    expect((await reminders(id)).filter((line) => line.endsWith("active"))).toEqual([]);
    expect((await itemOf(id)).due_on).toBe("2027-04-30");
  });

  it("says who is waited for, since when and when to look again, and takes the waiting away", async () => {
    const id = await make({ title: "Get the refund", due_on: "2027-04-12" });
    await correct(id, { waiting: { on: "The shop" } });
    expect(await itemOf(id)).toMatchObject({
      ...{ state: "waiting", waiting_on: "The shop", waiting_since: "2027-03-10", next_review_on: "2027-03-17" },
      due_on: "2027-04-12",
    });
    // The same one since the day that stands, another one since today.
    await correct(id, { waiting: { on: "The shop", next_review_on: "2027-03-30" } }, {}, { on: "2027-03-20" });
    expect(await itemOf(id)).toMatchObject({ waiting_since: "2027-03-10", next_review_on: "2027-03-30" });
    await correct(id, { waiting: { on: "The bank" } }, {}, { on: "2027-03-20" });
    expect(await itemOf(id)).toMatchObject({ waiting_since: "2027-03-20", next_review_on: "2027-03-27" });
    await refuses(
      id,
      [
        [
          { action: "correct", changes: { waiting: { on: "The bank", since: "2027-03-21" } } },
          invalid(["changes", "waiting", "since"], "date_in_future"),
        ],
        [
          { action: "correct", changes: { waiting: { on: "The bank", next_review_on: "2027-03-19" } } },
          invalid(["changes", "waiting", "next_review_on"], "out_of_range"),
        ],
      ],
      { on: "2027-03-20" },
    );
    await correct(id, { waiting: null, priority: "high" }, {}, { on: "2027-03-20" });
    expect(await itemOf(id)).toMatchObject({ state: "open", waiting_on: null, waiting_since: null, priority: "high" });
    await correct(id, { priority: null }, {}, { on: "2027-03-20" });
    expect(await actions(id)).toEqual([
      ...["1 entered", "2 waiting", "3 waiting", "4 waiting", "5 not_waiting", "6 priority_changed"],
    ]);
  });

  it("takes no amount that the column cannot hold as it was said, and no type that says health", async () => {
    const id = await make({ title: "Pay the piano tuner", due_on: "2027-04-12" });
    const care = await make({ title: "Oil change", kind: "vehicle_care" }).catch(() => undefined);
    const amount = (value: string): [Row, Row] => [
      { action: "correct", changes: { amount: { amount: value, currency: "CAD" } } },
      invalid(["changes", "amount", "amount"], "out_of_range"),
    ];
    await refuses(id, [
      ...["-1", "1.00001", "100000000000000"].map(amount),
      [{ action: "correct", changes: { type: "health" } }, invalid(["changes", "type"], "use_health")],
    ]);
    expect(care).toBeDefined();
    const marked = await make({ title: "Take the drops" }, { marker: [person("S-A3")] });
    await refuses(marked, [
      [{ action: "correct", changes: { type: "bill" } }, invalid(["changes", "type"], "use_health")],
    ]);
  });

  it("repeats an item only from a due date, and the word of the person confirms what a document said", async () => {
    const id = await make({ title: "Pay the locker" });
    const repeats = { every: 1, unit: "month", from: "due" };
    await refuses(id, [
      [{ action: "correct", changes: { repeats } }, invalid(["changes", "repeats"], "due_needed")],
      [{ action: "correct", changes: { repeats, due: null } }, invalid(["changes", "repeats"], "due_needed")],
    ]);
    await correct(id, { repeats, due: "2027-03-31" });
    const item = await itemOf(id);
    expect(item).toMatchObject({
      repeat_every: 1,
      repeat_unit: "month",
      repeat_from: "due",
      repeat_anchor: "2027-03-31",
    });
    await refuses(id, [
      [{ action: "correct", changes: { due: null } }, invalid(["changes", "due"], "due_needed")],
      [
        { action: "correct", changes: { due: null, repeats: { ...repeats, every: 2 } } },
        invalid(["changes", "due"], "due_needed"),
      ],
    ]);
    // Said once more it is no news. What a document says becomes the word of the person, with the same dates.
    expect((await correct(id, { repeats })).data.row_version).toBe(2);
    const { evidence_id } = await rows.make("source.evidence", { kind: "operator_readback" });
    await db.admin.query("update life.obligation set repeat_evidence_id = $2 where obligation_id = $1", [
      id,
      evidence_id,
    ]);
    expect((await correct(id, { repeats })).data.row_version).toBe(3);
    expect((await itemOf(id)).repeat_evidence_id).not.toBe(evidence_id);
    await correct(id, { repeats: null, due: null });
    expect(await itemOf(id)).toMatchObject({
      repeat_every: null,
      repeat_anchor: null,
      repeat_evidence_id: null,
      due_on: null,
    });
  });

  it("changes only the priority, the waiting and the repetition of an item that another record gave", async () => {
    const event_id = await entry();
    const id = await make({ event_id, title: "Pay the roofer", due_on: "2027-04-12" });
    const changes = {
      ...{ what: "Other", type: "bill", due: "2027-04-13", remind_on: "2027-04-01", case: await caseOf() },
      amount: { amount: "1", currency: "CAD" },
    };
    await refuses(
      id,
      Object.entries(changes).map(([key, value]) => [
        { action: "correct", changes: { priority: "high", [key]: value } },
        invalid(["changes", key], "belongs_to_event"),
      ]),
    );
    // The values that the screen showed are no change.
    await correct(id, { what: "Pay the roofer", due: "2027-04-12", priority: "high", waiting: { on: "The roofer" } });
    expect(await itemOf(id)).toMatchObject({ priority: "high", waiting_on: "The roofer", state: "waiting" });
  });

  it("takes the repetition from a person also for an item that a document made, and changes nothing in the event", async () => {
    const event_id = await entry();
    const eventVersion = async () =>
      (
        await db.admin.query(
          "select row_version, (select count(*)::int from life.event_version v where v.event_id = e.event_id) as versions from life.event e where event_id = $1",
          [event_id],
        )
      ).rows[0];
    const before = await eventVersion();
    const id = await make({ event_id, title: "Renew the parking permit", due_on: "2027-04-12" });
    expect(await stepsOf(id)).toMatchObject({ correct: { allowed: false }, repeat: { allowed: true } });
    const repeats = { every: 1, unit: "year", from: "due" };
    expect((await correct(id, { repeats })).data.row_version).toBe(2);
    const item = await itemOf(id);
    expect(item).toMatchObject({
      repeat_every: 1,
      repeat_unit: "year",
      repeat_from: "due",
      title: "Renew the parking permit",
    });
    const said = await db.admin.query("select kind from source.evidence where evidence_id = $1", [
      item.repeat_evidence_id,
    ]);
    expect(said.rows).toEqual([{ kind: "user_statement" }]);
    expect((await versions(id)).at(-1)).toMatchObject({ action: "repeats_changed", actor_kind: "user" });
    expect(await eventVersion()).toEqual(before);
    await correct(id, { repeats: null });
    expect(await itemOf(id)).toMatchObject({ repeat_every: null, repeat_evidence_id: null });

    const undated = await make({ event_id: await entry(), title: "Answer the city" });
    expect(await stepsOf(undated)).toMatchObject({ repeat: { allowed: false } });
    await refuses(undated, [
      [{ action: "correct", changes: { repeats } }, invalid(["changes", "repeats"], "due_needed")],
    ]);
  });

  it("changes only the priority of the changes that wait to be written", async () => {
    const id = await make({ title: "Changes at a provider", kind: "writeback" });
    await refuses(id, [
      [{ action: "correct", changes: { what: "Other" } }, invalid(["changes", "what"], "not_allowed")],
      [{ action: "correct", changes: { waiting: { on: "Me" } } }, invalid(["changes", "waiting"], "not_allowed")],
      [{ action: "done", done_on: "2027-03-10" }, invalid(["action"], "other_evidence_needed")],
      [{ action: "cancel", reason: "No" }, invalid(["action"], "other_evidence_needed")],
      [{ action: "withdraw", reason: "No" }, invalid(["action"], "other_evidence_needed")],
      [{ action: "reopen" }, invalid(["action"], "not_allowed")],
      [{ action: "confirm" }, invalid(["action"], "not_allowed")],
    ]);
    expect((await correct(id, { priority: "medium" })).outcome).toBe("committed");
  });

  it("asks again when the new words are like another open item, and saves beside the ones that the person saw", async () => {
    const seen = await make({ title: "Cancel the gym membership", due_on: "2027-06-01" });
    const id = await make({ title: "Call the gym" });
    const changes = { what: "Cancel gym membership" };
    await refuses(id, [
      [
        { action: "correct", changes },
        {
          outcome: "stale_version",
          current: {
            row_version: 1,
            fields: {
              similar: [
                {
                  ...{ kind: "deadline", id: seen, title: { text: "Cancel the gym membership" }, date: "2027-06-01" },
                  ...{ amount: null, evidence: "statement" },
                },
              ],
            },
          },
        },
      ],
    ]);
    expect((await correct(id, changes, { similar_seen: [seen] })).outcome).toBe("committed");
    // Without new words nobody asks again.
    expect((await correct(id, { priority: "low" })).outcome).toBe("committed");

    // One that came after the person looked is asked about, with the one that the person saw.
    const later = await make({ title: "Cancel a gym membership", due_on: "2027-06-02" });
    const again = { what: "Cancel gym membership now" };
    const asked = await correct(id, again, { similar_seen: [seen] });
    expect(asked).toMatchObject({ outcome: "stale_version" });
    const shown = (asked as unknown as { current: { fields: { similar: Row[] } } }).current.fields.similar.map(
      (x) => x.id,
    );
    expect(shown.sort()).toEqual([seen, later].sort());
    expect((await correct(id, again, { similar_seen: [seen, later] })).outcome).toBe("committed");
  });

  it("does not compare the words about one person's health with those about another's", async () => {
    const other = await make({ title: "Ask about the blood test" }, { marker: [who("U-A1").self] });
    const id = await make({ title: "Another thing" }, { marker: [person("S-A3")] });
    expect((await correct(id, { what: "Ask about a blood test" })).outcome).toBe("committed");
    // Words about nobody's health are compared with both, and the answer shows no word of these.
    const plain = await make({ title: "Something else" });
    const asked = await correct(plain, { what: "Ask about the blood tests" });
    const { similar } = (asked as unknown as { current: { fields: { similar: Row[] } } }).current.fields;
    expect(similar.map((x) => x.id).toSorted()).toEqual([other, id].toSorted());
    for (const { title } of similar) expect(title).toEqual({ neutral_key: "title.health_follow_up" });
  });
});

describe("the case of an item", () => {
  it("is chosen and taken away by the person, also a closed one, and never one that was withdrawn", async () => {
    const id = await make({ title: "Order the tiles" });
    const closed = await caseOf({ state: "completed" });
    await correct(id, { case: closed });
    expect(await itemOf(id)).toMatchObject({ case_id: closed, event_id: null });
    await refuses(id, [
      [
        { action: "correct", changes: { case: await caseOf({ state: "withdrawn" }) } },
        invalid(["changes", "case"], "withdrawn"),
      ],
      [{ action: "correct", changes: { case: randomUUID() } }, { outcome: "not_found" }],
      [{ action: "correct", changes: { case: await entry() } }, { outcome: "not_found" }],
      [
        { action: "correct", changes: { case: await caseOf({ health_subject_id: person("S-A4") }) } },
        { outcome: "not_found" },
      ],
    ]);
    await correct(id, { case: null });
    expect((await itemOf(id)).case_id).toBeNull();
  });

  it("gives its persons to the item and to every version of it, and keeps them when the item leaves", async () => {
    const id = await make({ title: "Ask about the knee", due_on: "2027-04-12", remind_on: "2027-04-09" });
    await correct(id, { priority: "high" });
    await correct(id, { case: await caseOf({ health_subject_id: person("S-A3") }) });
    const marked = async (table: string, column = "record_id") =>
      (
        await db.admin.query(`select health_subject_id, health_also from ${table} where ${column} = $1`, [id])
      ).rows.every((row) => row.health_subject_id === person("S-A3") && row.health_also === null);
    expect(await itemOf(id)).toMatchObject({ persons: [person("S-A3")], health_taken: true, row_version: 3 });
    expect(await marked("life.record_version")).toBe(true);
    expect(await marked("source.evidence", "written_for")).toBe(true);
    expect(await marked("report.daily_log", "object_id")).toBe(true);
    expect((await versions(id)).map((v) => v.action)).toEqual(["entered", "priority_changed", "corrected"]);
    const { rows: receipts } = await db.admin.query(
      "select r.health_subject_id from ops.receipt r join life.record_version v using (receipt_id) where v.record_id = $1 and v.version_no = 3",
      [id],
    );
    expect(receipts).toEqual([{ health_subject_id: person("S-A3") }]);
    await correct(id, { case: null });
    expect((await itemOf(id)).persons).toEqual([person("S-A3")]);
  });

  it("is refused for two persons, and for somebody who may not change the health of its person", async () => {
    const theirs = await make({ title: "Book the test" }, { marker: [who("U-A1").self] });
    const sick = await caseOf({ health_subject_id: person("S-A3") });
    await refuses(theirs, [
      [{ action: "correct", changes: { case: sick } }, invalid(["changes", "case"], "two_persons")],
    ]);
    const id = await make({ title: "Buy the plaster" });
    await refuses(id, [[{ action: "correct", changes: { case: sick } }, { outcome: "denied" }]], { as: "reader" });
    await refuses(id, [[{ action: "correct", changes: { case: sick } }, { outcome: "not_found" }]], { as: "other" });
    // A case of two persons takes an item of one of them, and the item is then about both.
    const both = await caseOf({ health_subject_id: person("S-A3"), health_also: `{${who("U-A1").self}}` });
    await correct(theirs, { case: both });
    expect((await itemOf(theirs)).persons).toHaveLength(2);
  });
});

describe("the end of an item", () => {
  it("is done on a day that the person names, and the next date follows", async () => {
    const id = await make({
      title: "Pay the storage",
      due_on: "2027-03-31",
      remind_on: "2027-03-28",
      ...(await yearly()),
    });
    await refuses(id, [
      [{ action: "done", done_on: "2027-03-11" }, invalid(["done_on"], "date_in_future")],
      [{ action: "reopen" }, invalid(["action"], "item_open")],
      [{ action: "cancel", reason: "Gone" }, invalid(["scope"], "scope_needed")],
    ]);
    const { data } = await send(id, { action: "done", done_on: "2027-03-08", note: "Paid at the desk" });
    expect(data).toMatchObject({
      ...{ id, row_version: 2, disposition: "done", no_next_item: null, next_item_kept: null },
      next_item: { id: expect.any(String), due: "2028-03-31" },
    });
    expect(await itemOf(id)).toMatchObject({ state: "done", done_on: "2027-03-08" });
    expect((await versions(id))[1]).toMatchObject({ action: "done", reason: "Paid at the desk" });
    const { rows: closure } = await db.admin.query(
      "select e.kind, e.stated_by from life.obligation o join source.evidence e on e.evidence_id = o.closure_evidence_id where o.obligation_id = $1",
      [id],
    );
    expect(closure).toEqual([{ kind: "user_statement", stated_by: who("U-A1").account }]);
    await refuses(id, [
      [{ action: "done", done_on: "2027-03-08" }, invalid(["action"], "item_closed")],
      [{ action: "cancel", reason: "Gone", scope: "this" }, invalid(["action"], "item_closed")],
      [{ action: "correct", changes: { priority: "low" } }, invalid(["action"], "item_closed")],
    ]);
  });

  it("needs other evidence for an invoice, the care of a vehicle and a decision", async () => {
    const needed = invalid(["action"], "other_evidence_needed");
    const done: [Row, Row] = [{ action: "done", done_on: "2027-03-10" }, needed];
    for (const kind of ["invoice", "vehicle_care"]) {
      const id = await make({ title: `Sample ${kind}`, kind });
      await refuses(id, [
        done,
        [{ action: "correct", changes: { type: "return" } }, invalid(["changes", "type"], "not_allowed")],
      ]);
      expect((await send(id, { action: "cancel", reason: "It was settled otherwise" })).outcome).toBe("committed");
    }
    const id = await make({ title: "Decide about the quote" });
    await db.admin.query("update life.obligation set state = 'pending_approval' where obligation_id = $1", [id]);
    await refuses(id, [
      ...[done, [{ action: "cancel", reason: "No" }, needed] as [Row, Row]],
      [{ action: "withdraw", reason: "No" }, needed],
      [{ action: "correct", changes: { waiting: { on: "Me" } } }, invalid(["changes", "waiting"], "not_allowed")],
    ]);
  });

  it("is cancelled for one date or for the whole series", async () => {
    const one = await make({ title: "Rent the hall", due_on: "2027-03-31", ...(await yearly()) });
    const { data } = await send(one, { action: "cancel", reason: "Closed this year", scope: "this" });
    expect(data).toMatchObject({ disposition: "cancelled", next_item: { due: "2028-03-31" }, no_next_item: null });
    const { data: last } = await send(data.next_item?.id as string, { action: "cancel", reason: "Gone", scope: "all" });
    expect(last).toMatchObject({ disposition: "cancelled", next_item: null, no_next_item: null });
    const single = await make({ title: "Hang the lamp" });
    await refuses(single, [[{ action: "cancel", reason: "No", scope: "this" }, invalid(["scope"], "not_allowed")]]);
    expect((await send(single, { action: "cancel", reason: "No" })).data.no_next_item).toBe("does_not_repeat");
  });

  it("is taken back, and the next item goes with it unless somebody changed it", async () => {
    const id = await make({
      title: "Pay the mooring",
      due_on: "2027-03-31",
      remind_on: "2027-03-28",
      ...(await yearly()),
    });
    const first = (await send(id, { action: "done", done_on: "2027-03-10" })).data.next_item?.id as string;
    expect((await send(id, { action: "reopen" })).data).toMatchObject({
      ...{ disposition: "reopened", row_version: 3, next_item: null, no_next_item: null, next_item_kept: null },
    });
    expect([(await itemOf(id)).state, (await itemOf(first)).state]).toEqual(["open", "withdrawn"]);
    expect(await reminders(id)).toEqual(["2027-03-31: 2027-03-28 active"]);

    const second = (await send(id, { action: "done", done_on: "2027-03-10" })).data.next_item?.id as string;
    await correct(second, { priority: "high" });
    const key = randomUUID();
    const kept = await send(id, { action: "reopen", expected_version: 4 }, { key });
    expect(kept.data.next_item_kept).toEqual({ id: second, due: "2028-03-31" });
    // The same request again gives the same answer and does nothing.
    const again = await send(id, { action: "reopen", expected_version: 4 }, { key });
    expect([again.outcome, again.data]).toEqual(["replay", kept.data]);
    expect((await send(id, { action: "done", done_on: "2027-03-10" })).data).toMatchObject({
      ...{ next_item: null, no_next_item: "already_there" },
    });
  });

  it("is not taken back beside another open item of the same event, which the answer names", async () => {
    const event_id = await entry();
    const id = await make({ event_id, title: "Send the form" });
    await send(id, { action: "cancel", reason: "Not needed" });
    const other = await make({ event_id, title: "Send the new form" });
    await refuses(id, [
      [
        { action: "reopen" },
        {
          outcome: "stale_version",
          current: { row_version: 2, fields: { open_item: { id: other, title: { text: "Send the new form" } } } },
        },
      ],
    ]);
  });

  it("names the task that stays open at its provider, for each step that ends the item", async () => {
    const { connection_id } = await rows.make("source.connection", { account_alias: "Sample list" });
    for (const [title, body] of [
      ["Water the plants", { action: "done", done_on: "2027-03-10" }],
      ["Water the trees", { action: "cancel", reason: "It rained" }],
      ["Water the lawn", { action: "withdraw", reason: "Entered twice" }],
    ] as [string, Row][]) {
      const id = await make({ title, own_event: true }).catch(() => make({ title }));
      const event_id = await entry({ kind: "open_item", for_item_id: id });
      await db.admin.query("update life.obligation set event_id = $2 where obligation_id = $1", [id, event_id]);
      await rows.make("life.external_target", {
        ...{ event_id, purpose: "task", target_ref: connection_id, state: "active" },
      });
      expect([title, (await send(id, body)).data.provider_task]).toEqual([
        title,
        { source_alias: "Sample list", title: { text: title } },
      ]);
    }
  });
});

describe("a withdrawal", () => {
  it("is final, ends the reminder, and keeps the page", async () => {
    const id = await make({ title: "Entered by mistake", due_on: "2027-04-12", remind_on: "2027-04-09" });
    expect((await send(id, { action: "withdraw", reason: "It was another year" })).data.disposition).toBe("withdrawn");
    expect(await reminders(id)).toEqual(["2027-04-12: 2027-04-09 cancelled"]);
    expect((await versions(id))[1]).toMatchObject({ action: "withdrawn", reason: "It was another year" });
    const final = invalid(["id"], "withdrawn");
    await refuses(id, [
      [{ action: "correct", changes: { priority: "low" } }, final],
      [{ action: "done", done_on: "2027-03-10" }, final],
      [{ action: "cancel", reason: "No" }, final],
      [{ action: "reopen" }, final],
      [{ action: "withdraw", reason: "No" }, final],
    ]);
  });

  it("is not for an item that another record gave, and is for one that is done already", async () => {
    const id = await make({ event_id: await entry(), title: "Pay the painter" });
    await refuses(id, [[{ action: "withdraw", reason: "No" }, invalid(["action"], "belongs_to_event")]]);
    const done = await make({ title: "Done twice" });
    await end(done);
    expect((await send(done, { action: "withdraw", reason: "Entered twice" })).outcome).toBe("committed");
  });
});

describe("who changes an item, and which version", () => {
  it("refuses an older version with the present state and date", async () => {
    const id = await make({ title: "Two screens", due_on: "2027-04-12" });
    await change(id, { priority: "high" }, undefined, "priority_changed");
    await refuses(id, [
      [
        { action: "done", done_on: "2027-03-10", expected_version: 1 },
        { outcome: "stale_version", current: { row_version: 2, fields: { state: "open", due: "2027-04-12" } } },
      ],
    ]);
  });

  it("finds no item of another workspace or of a hidden person, and changes none without the right to write", async () => {
    const id = await make({ title: "Ours" });
    const hidden = await make({ title: "Take the test" }, { marker: [person("S-A3")] });
    const body = { action: "done", done_on: "2027-03-10" };
    await refuses(id, [[body, { outcome: "not_found" }]], { as: "U-B1" });
    await refuses(hidden, [[body, { outcome: "not_found" }]], { as: "other" });
    await refuses(hidden, [[body, { outcome: "denied" }]], { as: "reader" });
    expect((await send("deadline-1", body)).outcome).toBe("not_found");
    expect((await send(id, body, { as: "other" })).outcome).toBe("committed");
  });

  it("answers a used key with another body as a conflict, and keeps no words in the receipt", async () => {
    const id = await make({ title: "Secret words of an item", due_on: "2027-03-31", ...(await yearly()) });
    const key = randomUUID();
    await send(id, { action: "done", done_on: "2027-03-10", note: "Secret note" }, { key });
    expect(await send(id, { action: "done", done_on: "2027-03-09" }, { key })).toEqual({ outcome: "conflict_key" });
    const { rows: receipts } = await db.admin.query(
      "select operation, result from ops.receipt where request_key = $1",
      [key],
    );
    expect(receipts).toEqual([
      { operation: "change_item", result: expect.objectContaining({ id, disposition: "done" }) },
    ]);
    expect(JSON.stringify(receipts)).not.toMatch(/Secret|2028/);
  });
});
