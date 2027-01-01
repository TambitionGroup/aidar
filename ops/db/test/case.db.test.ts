// PA-02, closing a case and what it taught: POST /records/case/{id}/versions, kind case_experience and its versions, and the
// part of GET /events/{id} for a case. Synthetic values only.
import { beforeAll, describe, expect, it } from "vitest";
import { itemCalls } from "./item-calls.ts";
import { type Answer, invalid, recordCalls } from "./record-calls.ts";
import type { Row } from "./rows.ts";
import { type Actor, seedMember } from "./seed.ts";
import { keepSessions, useDatabase } from "./suite.ts";

const db = useDatabase("case_steps");
const who = (id: string) => db.seed.actors[id] as Actor;
const person = (id: string) => db.seed.subjects[id] as string;
const { ask, enter, entered, near, withdraw, change: changeRecord, row, versions, count } = recordCalls(db);
const { itemOf, reminders, logged, send, actions } = itemCalls(db);
beforeAll(async () => {
  await keepSessions(db.admin);
  db.seed.actors.other = (await seedMember(db.admin, who("U-A1"), {})) as Actor;
  db.seed.actors.reader = (await seedMember(db.admin, who("U-A1"), { "health.read": [person("S-A3")] })) as Actor;
});

type Stepped = Omit<Answer, "data" | "current"> & { data: Row; current: { row_version: number; fields: Row } };
type Asked = { as?: string; on?: string; key?: string };
type Case = {
  state: string;
  opened_on: string | null;
  closed: Row | null;
  entries: Row[];
  open_items: Row[];
  experience: (Row & { id: string; row_version: number }) | null;
  steps: Row;
};
const detail = async (id: string, asked: Asked = {}) =>
  (
    await ask<{ outcome?: string; data: Row & { row_version: number; case: Case } }>(
      ...(["getEvent", "get_event", { id }, asked, "read"] as const),
    )
  ).data;
const page = async (id: string, asked: Asked = {}): Promise<Case> => (await detail(id, asked)).case;
const step = async (id: string, body: Row, asked: Asked = {}) =>
  ask<Stepped>(
    ...(["changeCase", "change_case"] as const),
    { id, expected_version: (await detail(id))?.row_version ?? 1, ...body },
    ...[asked, "write" as const],
  );
const ENDING = { closed_on: "2027-03-09", result: "reached", outcome: "The pump was replaced." };
/** Closes a case with what its page shows. */
const close = async (id: string, more: Row = {}, asked: Asked = {}) => {
  const open_items_seen = (await page(id)).open_items.map((item) => item.id);
  return step(id, { action: "close", ...ENDING, open_items_seen, ...more }, asked);
};
const opened = (what: string, more: Row = {}, extra: Row = {}) =>
  entered("case", { what, when: "2027-02-02", ...more }, extra);
const closed = async (what: string, more: Row = {}) => {
  const id = await opened(what);
  expect((await close(id, more)).outcome).toBe("committed");
  return id;
};
const taught = (id: string, fields: Row, more: Row = {}, asked: Asked = {}) =>
  enter("case_experience", { case: id, ...fields }, more, asked);
/** Corrects or withdraws an experience, with the present version unless the body names another. */
const again = async (id: string, body: Row, asked: Asked = {}) => {
  const now = await db.admin.query("select row_version as no from knowledge.experience where experience_id = $1", [id]);
  return ask<Stepped>(
    ...(["changeExperience", "change_experience"] as const),
    { id, expected_version: now.rows[0]?.no ?? 1, ...body },
    ...[asked, "write" as const],
  );
};
const correct = (id: string, changes: Row, more: Row = {}) => again(id, { action: "correct", changes, ...more });
type Trigger = { words: string; on?: string; made: { kind: string; id: string } };
const triggers = async (id: string): Promise<Trigger[]> =>
  (await row("knowledge.experience", "experience_id", id)).triggers as Trigger[];
const made = async (id: string, words: string) =>
  (await triggers(id)).find((one) => one.words === words)?.made.id as string;

describe("closing a case", () => {
  it("writes the day, the result and the outcome as the next version, with one line of the log", async () => {
    const id = await opened("Dishwasher repair");
    const answer = await close(id);
    expect(answer).toMatchObject({
      outcome: "committed",
      data: { id, row_version: 2, disposition: "closed", experience: null },
    });
    expect(await detail(id)).toMatchObject({
      ...{ kind: "case", row_version: 2, history: [{ change: { key: "event.closed" } }, {}] },
      case: {
        ...{ state: "closed", opened_on: "2027-02-02" },
        closed: { on: "2027-03-09", result: "reached", outcome: "The pump was replaced." },
        steps: { close: false, correct: true, reopen: true, add_experience: true },
      },
    });
    expect((await versions(id)).map((v) => [v.no, v.action])).toEqual([
      [1, "entered"],
      [2, "closed"],
    ]);
    expect((await versions(id))[1]).toMatchObject({ evidence_id: expect.any(String), fields: { result: "reached" } });
    expect(await logged(id)).toEqual(["event.created", "event.closed"]);
  });

  it("ends nothing else, and shows what is still open before", async () => {
    const id = await opened("Roof repair");
    const item = await entered("deadline", {
      ...{ what: "Send the roof bill", due: "2027-03-20", remind_on: "2027-03-15", case: id },
    });
    await entered("deadline", { what: "Test the gutter", case: id });
    expect((await page(id)).open_items).toEqual([
      { id: item, title: { text: "Send the roof bill" }, state: "open", due: "2027-03-20" },
      { id: expect.any(String), title: { text: "Test the gutter" }, state: "open", due: null },
    ]);
    const unseen = await step(id, { action: "close", ...ENDING, open_items_seen: [item] });
    expect(unseen).toMatchObject({
      outcome: "stale_version",
      current: {
        row_version: 1,
        fields: { because: "open_items", open_items: [{ id: item }, { title: { text: "Test the gutter" } }] },
      },
    });
    expect((await page(id)).state).toBe("open");
    expect((await close(id)).outcome).toBe("committed");
    expect(await itemOf(item)).toMatchObject({ state: "open", row_version: 1 });
    expect(await reminders(item)).toEqual(["2027-03-20: 2027-03-15 active"]);
    expect((await page(id)).open_items).toHaveLength(2);
  });

  it("needs a day between the opening and today, an open case, and the version that was shown", async () => {
    const id = await opened("Fence repair");
    expect(await close(id, { closed_on: "2027-03-11" })).toMatchObject(invalid(["closed_on"], "date_in_future"));
    expect(await close(id, { closed_on: "2027-02-01" })).toMatchObject(invalid(["closed_on"], "out_of_range"));
    expect(await close(id, { outcome: "  " })).toMatchObject(invalid(["outcome"], "missing"));
    expect(await step(id, { action: "correct", changes: { result: "partly" } })).toMatchObject(
      invalid(["action"], "case_open"),
    );
    expect(await step(id, { action: "reopen" })).toMatchObject(invalid(["action"], "case_open"));
    expect(await close(id, { expected_version: 7 })).toMatchObject({
      outcome: "stale_version",
      current: { row_version: 1 },
    });
    expect((await close(id)).outcome).toBe("committed");
    expect(await close(id)).toMatchObject(invalid(["action"], "case_closed"));
  });

  it("is answered once for one key", async () => {
    const id = await opened("Window repair");
    const body = { action: "close", ...ENDING, open_items_seen: [], expected_version: 1 };
    const key = "11111111-1111-4111-8111-111111111111";
    const first = await step(id, body, { key });
    expect(await step(id, body, { key })).toMatchObject({ outcome: "replay", data: first.data });
    expect(await step(id, { ...body, result: "partly" }, { key })).toEqual({ outcome: "conflict_key" });
    expect((await detail(id)).row_version).toBe(2);
  });

  it("asks for both rights of everybody whom the case concerns", async () => {
    const id = await opened("Knee pain", {}, { concerns_health_of: person("S-A3") });
    const body = { action: "close", ...ENDING, open_items_seen: [], expected_version: 1 };
    expect(await step(id, body, { as: "other" })).toEqual({ outcome: "not_found" });
    expect((await step(id, body, { as: "reader" })).outcome).toBe("denied");
    expect((await page(id, { as: "reader" })).steps).toEqual({
      ...{ close: false, correct: false, reopen: false, add_experience: false },
    });
    expect((await close(id)).outcome).toBe("committed");
    const mark = await db.admin.query(
      "select count(*)::int as n from life.record_version where record_id = $1 and health_subject_id = $2",
      [id, person("S-A3")],
    );
    expect(mark.rows[0].n).toBe(2);
  });

  it("does not take the ID of another record", async () => {
    const id = await entered("event", { what: "Call the plumber", when: "2027-03-01" });
    expect(await step(id, { action: "reopen", expected_version: 1 })).toEqual({ outcome: "not_found" });
  });
});

describe("the closing of a case later", () => {
  it("is corrected in the values that change, and reopened with the earlier ones in the versions", async () => {
    const id = await closed("Garden wall");
    expect(await step(id, { action: "correct", changes: { closed_on: "2027-02-01" } })).toMatchObject(
      invalid(["changes", "closed_on"], "out_of_range"),
    );
    const answer = await step(id, { action: "correct", changes: { result: "partly" }, reason: "One side is left" });
    expect(answer.data).toMatchObject({ row_version: 3, disposition: "corrected" });
    expect((await page(id)).closed).toEqual({ on: "2027-03-09", result: "partly", outcome: ENDING.outcome });
    const same = await step(id, { action: "correct", changes: { result: "partly" } });
    expect(same.data).toMatchObject({ row_version: 3, disposition: "corrected" });

    expect((await step(id, { action: "reopen", reason: "It fell down" })).data).toMatchObject({
      ...{ row_version: 4, disposition: "reopened", experience: null },
    });
    expect(await page(id)).toMatchObject({ state: "open", closed: null, steps: { close: true, correct: false } });
    expect((await versions(id)).map((v) => [v.action, v.reason, (v.fields as Row).result])).toEqual([
      ["entered", null, null],
      ["closed", null, "reached"],
      ["corrected", "One side is left", "partly"],
      ["reopened", "It fell down", null],
    ]);
    expect(await logged(id)).toEqual(["event.created", "event.closed", "event.closing_corrected", "event.reopened"]);
  });

  it("stays as it is when a late entry joins the case", async () => {
    const id = await opened("Bathroom tiles");
    const early = await entered("decision", { what: "Take the white tiles", when: "2027-02-10", case: id });
    await close(id);
    await entered(
      "event",
      { what: "A late tile letter", when: "2027-02-20", case: id, case_part: "open_question" },
      {},
      { on: "2027-03-12" },
    );
    const spent = { what: "Tile glue", on: "2027-02-15", amount: { amount: "30.00", currency: "CAD" }, case: id };
    await entered("expense", spent, {}, { on: "2027-03-12" });
    expect(await page(id)).toMatchObject({ state: "closed" });
    expect((await page(id)).entries).toEqual([
      {
        id: early,
        kind: "decision",
        part: "decision",
        title: { text: "Take the white tiles" },
        on: "2027-02-10",
        late: false,
      },
      {
        id: expect.any(String),
        kind: "expense",
        part: "timeline",
        title: { text: "Tile glue" },
        on: "2027-02-15",
        late: true,
      },
      {
        id: expect.any(String),
        kind: "event",
        part: "open_question",
        title: { text: "A late tile letter" },
        on: "2027-02-20",
        late: true,
      },
    ]);
    await withdraw("event", early);
    expect((await page(id)).entries).toHaveLength(2);
  });
});

describe("a case that is withdrawn", () => {
  it("is withdrawn by the route of a log entry, takes no step any more, and its items stay", async () => {
    const id = await opened("Cellar damp");
    const item = await entered("deadline", { what: "Measure the cellar again", case: id });
    const answer = await changeRecord("event", id, {
      action: "withdraw",
      reason: "Entered twice",
      expected_version: 1,
    });
    expect(answer).toMatchObject({ outcome: "committed", data: { kind: "case", id, disposition: "withdrawn" } });
    expect(await page(id)).toMatchObject({
      ...{ state: "withdrawn", steps: { close: false, correct: false, reopen: false, add_experience: false } },
    });
    expect(await close(id)).toMatchObject(invalid(["id"], "withdrawn"));
    expect((await itemOf(item)).state).toBe("open");
  });
});

describe("what a closed case taught", () => {
  const TRIGGERS = [
    { words: "Ask for the yearly boiler check", on: "2027-10-01" },
    { words: "Order a boiler filter", on: "2027-03-25" },
    { words: "Look for a second boiler firm" },
  ];

  it("makes a reminder of a far date and an open item of every other trigger, with one line of the log", async () => {
    const id = await closed("Boiler repair");
    const before = await count("report.daily_log");
    const answer = await taught(id, { lessons: "Ask two firms.", triggers: TRIGGERS, re_verify_on: "2028-03-01" });
    expect(answer).toMatchObject({
      outcome: "committed",
      data: { kind: "case_experience", row_version: 1, disposition: "created" },
    });
    expect((await count("report.daily_log")) - before).toBe(1);
    const kept = await triggers(answer.data.id);
    expect(kept.map((one) => [one.words, one.on, one.made.kind])).toEqual([
      ["Ask for the yearly boiler check", "2027-10-01", "reminder"],
      ["Order a boiler filter", "2027-03-25", "item"],
      ["Look for a second boiler firm", undefined, "item"],
    ]);
    expect(await reminders(id)).toEqual(["no date: 2027-10-01 active"]);
    expect(await itemOf(kept[1]?.made.id as string)).toMatchObject({
      ...{ title: "Order a boiler filter", due_on: "2027-03-25", case_id: id, event_id: null, state: "open" },
    });
    expect(await itemOf(kept[2]?.made.id as string)).toMatchObject({ due_on: null, case_id: id, event_id: null });
    expect((await page(id)).experience).toEqual({
      ...{ id: answer.data.id, row_version: 1, lessons: "Ask two firms.", triggers: TRIGGERS },
      ...{ re_verify_on: "2028-03-01", mark: null },
    });
    expect((await page(id)).steps).toMatchObject({ add_experience: false });
    expect((await versions(answer.data.id)).map((v) => v.action)).toEqual(["entered"]);
  });

  it("needs a closed case with an outcome, one of its four texts, and days that lie ahead", async () => {
    const open = await opened("Garage door");
    expect(await taught(open, { lessons: "Oil it." })).toMatchObject(invalid(["fields", "case"], "case_open"));
    const given = await closed("Pond pump", { result: "given_up" });
    expect((await page(given)).steps).toMatchObject({ add_experience: false });
    expect(await taught(given, { lessons: "Oil it." })).toMatchObject(invalid(["fields", "case"], "no_outcome"));
    const id = await closed("Stair light");
    expect(await taught(id, { re_verify_on: "2028-01-01" })).toMatchObject(invalid(["fields", "procedure"], "missing"));
    const passed = [{ words: "One" }, { words: "Two", on: "2027-03-09" }];
    expect(await taught(id, { lessons: "Oil it.", triggers: passed })).toMatchObject(
      invalid(["fields", "triggers", 1, "on"], "date_passed"),
    );
    expect(await taught(id, { lessons: "Oil it.", re_verify_on: "2027-03-09" })).toMatchObject(
      invalid(["fields", "re_verify_on"], "out_of_range"),
    );
    expect(await taught(id, { lessons: "Oil it." }, { concerns_health_of: person("S-A3") })).toMatchObject(
      invalid(["fields", "case"], "not_allowed"),
    );
    expect((await page(id)).experience).toBeNull();
  });

  it("stands once for a case, whatever the page had seen", async () => {
    const id = await closed("Kitchen tap");
    const first = (await taught(id, { lessons: "Turn the water off." })).data.id;
    const second = await taught(id, { lessons: "Another one." }, { similar_seen: [first] });
    expect(second).toMatchObject({
      outcome: "stale_version",
      current: { fields: { similar: [{ kind: "case_experience", id: first, title: { text: "Kitchen tap" } }] } },
    });
    expect(await near("case_experience", { case: id, lessons: "Another one." })).toHaveLength(1);
    expect(await taught(id, { lessons: "x" }, { similar_seen: [first], link_to: first })).toMatchObject(
      invalid(["link_to"], "not_allowed"),
    );
    expect(await count(`knowledge.experience where case_id = '${id}'`)).toBe(1);
  });

  it("moves or ends with its correction only what it made and what is still open", async () => {
    const id = await closed("Heat pump");
    const fields = {
      lessons: "Book early.",
      triggers: [
        { words: "Check the pump", on: "2027-10-01" },
        { words: "Pay the pump firm", on: "2027-03-25" },
        { words: "Clean the pump", on: "2027-03-28" },
        { words: "Thank the neighbour" },
        { words: "Read the pump manual" },
      ],
    };
    const experience = (await taught(id, fields)).data.id;
    const [pay, clean, thank, read] = [
      await made(experience, "Pay the pump firm"),
      await made(experience, "Clean the pump"),
      await made(experience, "Thank the neighbour"),
      await made(experience, "Read the pump manual"),
    ];
    await send(read as string, { action: "done", done_on: "2027-03-10" });
    const answer = await correct(experience, {
      triggers: [
        { words: "Check the pump", on: "2027-11-01" },
        { words: "Pay the pump firm", on: "2027-03-30" },
        { words: "Clean the whole pump", on: "2027-03-28" },
        { words: "Read the pump manual" },
        { words: "Ask for a discount" },
      ],
    });
    expect(answer.data).toMatchObject({ id: experience, row_version: 2, disposition: "corrected" });
    expect(await reminders(id)).toEqual(["no date: 2027-11-01 active"]);
    expect(await itemOf(pay as string)).toMatchObject({ due_on: "2027-03-30", state: "open" });
    expect(await itemOf(clean as string)).toMatchObject({ title: "Clean the whole pump", state: "open" });
    expect(await itemOf(thank as string)).toMatchObject({ state: "cancelled" });
    expect(await itemOf(read as string)).toMatchObject({ state: "done", row_version: 2 });
    expect(await made(experience, "Pay the pump firm")).toBe(pay);
    expect(await made(experience, "Read the pump manual")).toBe(read);
    expect(await itemOf(await made(experience, "Ask for a discount"))).toMatchObject({ state: "open", case_id: id });

    // Nearer than 30 days a reminder becomes an open item, and the other way round.
    await correct(experience, {
      triggers: [
        { words: "Check the pump", on: "2027-03-20" },
        { words: "Pay the pump firm", on: "2027-09-01" },
      ],
    });
    expect(await reminders(id)).toEqual(["no date: 2027-09-01 active", "no date: 2027-11-01 cancelled"]);
    expect(await itemOf(pay as string)).toMatchObject({ state: "cancelled" });
    expect(await itemOf(await made(experience, "Check the pump"))).toMatchObject({ due_on: "2027-03-20" });
  });

  it("leaves the triggers alone when a text changes, also one whose day went by", async () => {
    const id = await closed("Chimney");
    const fields = {
      lessons: "Sweep it.",
      triggers: [{ words: "Call the sweep", on: "2027-03-12" }],
      re_verify_on: "2027-03-13",
    };
    const experience = (await taught(id, fields)).data.id;
    const item = await made(experience, "Call the sweep");
    const later = { on: "2027-04-20" };
    const changes = {
      lessons: "Sweep it each year.",
      warnings: "Soot.",
      triggers: fields.triggers,
      re_verify_on: fields.re_verify_on,
    };
    expect((await again(experience, { action: "correct", changes }, later)).data).toMatchObject({ row_version: 2 });
    expect(await actions(item)).toEqual(["1 entered"]);
    const passed = { triggers: [{ words: "Call the sweep", on: "2027-03-14" }] };
    expect(await again(experience, { action: "correct", changes: passed }, later)).toMatchObject(
      invalid(["changes", "triggers", 0, "on"], "date_passed"),
    );
    expect(await correct(experience, { lessons: null, warnings: null })).toMatchObject(
      invalid(["changes", "procedure"], "missing"),
    );
    expect(await correct(experience, { case: await closed("Chimney pot") })).toMatchObject(
      invalid(["changes", "case"], "not_allowed"),
    );
    expect((await correct(experience, { lessons: "Sweep it each year." })).data).toMatchObject({ row_version: 2 });
    expect(await correct(experience, { lessons: "No." }, { expected_version: 1 })).toMatchObject({
      outcome: "stale_version",
      current: { row_version: 2 },
    });
  });

  it("ends with its withdrawal what is still open, and makes room for another one", async () => {
    const id = await closed("Shed");
    const list = [
      { words: "Paint the shed", on: "2027-08-01" },
      { words: "Buy shed paint" },
      { words: "Empty the shed" },
    ];
    const experience = (await taught(id, { lessons: "Use oak.", triggers: list })).data.id;
    const [buy, empty] = [await made(experience, "Buy shed paint"), await made(experience, "Empty the shed")];
    await send(empty, { action: "done", done_on: "2027-03-10" });
    const answer = await again(experience, { action: "withdraw", reason: "Not true" });
    expect(answer.data).toMatchObject({ row_version: 2, disposition: "withdrawn" });
    expect(await reminders(id)).toEqual(["no date: 2027-08-01 cancelled"]);
    expect([(await itemOf(buy)).state, (await itemOf(empty)).state]).toEqual(["cancelled", "done"]);
    expect(await again(experience, { action: "withdraw", reason: "Not true" })).toMatchObject(
      invalid(["id"], "withdrawn"),
    );
    expect(await page(id)).toMatchObject({ experience: null, steps: { add_experience: true } });
    expect((await taught(id, { lessons: "Use steel." })).outcome).toBe("committed");
  });

  it("carries a mark while the case is open again, and is named when the case is closed or corrected", async () => {
    const id = await closed("Attic");
    const experience = (await taught(id, { lessons: "Insulate." })).data.id;
    await step(id, { action: "reopen" });
    expect((await page(id)).experience).toMatchObject({ id: experience, mark: "case_reopened" });
    expect((await correct(experience, { lessons: "Insulate well." })).outcome).toBe("committed");
    expect((await close(id)).data).toMatchObject({ disposition: "closed", experience });
    expect((await page(id)).experience).toMatchObject({ lessons: "Insulate well.", mark: null });
    const given = await step(id, { action: "correct", changes: { result: "given_up" } });
    expect(given.data).toMatchObject({ disposition: "corrected", experience });
    expect((await page(id)).experience).toMatchObject({ lessons: "Insulate well.", mark: null });
  });

  it("stays with a withdrawn case, its reminder too, and can then only be withdrawn", async () => {
    const id = await closed("Barn");
    const list = [{ words: "Look at the barn roof", on: "2027-08-01" }];
    const experience = (await taught(id, { lessons: "Use tar.", triggers: list })).data.id;
    await changeRecord("event", id, {
      action: "withdraw",
      reason: "Wrong",
      expected_version: (await detail(id)).row_version,
    });
    expect((await page(id)).experience).toMatchObject({ id: experience, mark: "case_withdrawn" });
    expect(await reminders(id)).toEqual(["no date: 2027-08-01 active"]);
    expect(await correct(experience, { lessons: "No." })).toMatchObject(invalid(["id"], "withdrawn"));
    expect((await again(experience, { action: "withdraw", reason: "Wrong" })).outcome).toBe("committed");
    expect(await reminders(id)).toEqual(["no date: 2027-08-01 cancelled"]);
  });

  it("has the marker and the rights of its case, and so has what it made", async () => {
    const id = await opened("Back pain", {}, { concerns_health_of: person("S-A3") });
    await close(id);
    const list = [{ words: "Ask about the back", on: "2027-08-01" }, { words: "Buy a back cushion" }];
    expect((await taught(id, { lessons: "Walk." }, {}, { as: "reader" })).outcome).toBe("denied");
    expect(await taught(id, { lessons: "Walk." }, {}, { as: "other" })).toEqual({ outcome: "not_found" });
    const experience = (await taught(id, { lessons: "Walk.", triggers: list })).data.id;
    const persons = [person("S-A3")];
    expect(await row("knowledge.experience", "experience_id", experience)).toMatchObject({ persons });
    expect(await itemOf(await made(experience, "Buy a back cushion"))).toMatchObject({ persons, domain: "health" });
    expect(await again(experience, { action: "withdraw", reason: "x" }, { as: "other" })).toEqual({
      outcome: "not_found",
    });
    expect((await again(experience, { action: "withdraw", reason: "x" }, { as: "reader" })).outcome).toBe("denied");
    expect((await page(id, { as: "reader" })).experience).toMatchObject({ lessons: "Walk." });
  });
});

describe("the reminder of a trigger", () => {
  type Tasks = { data: { numbers: { all: number }; rows: (Row & { id: string; record_id: string | null })[] } };
  const tasks = async (asked: Asked = {}) => (await ask<Tasks>("listTasks", "list_tasks", {}, asked, "read")).data;

  it("stands in the list of dates with its own words, and leads to its case", async () => {
    const id = await closed("Well pump");
    const list = [{ words: "Test the well water", on: "2027-08-01" }];
    const experience = (await taught(id, { lessons: "Test it.", triggers: list })).data.id;
    const mine = async (asked: Asked = {}) => (await tasks(asked)).rows.filter((one) => one.record_id === id);
    expect(await mine()).toEqual([
      expect.objectContaining({
        ...{ id: await made(experience, "Test the well water"), kind: "date", store: "experience", state: null },
        ...{ title: { text: "Test the well water" }, due: "2027-08-01", date_state: "watching", days_left: 144 },
        case: { id, title: { text: "Well pump" } },
      }),
    ]);
    expect((await detail(id)).next_reminder).toBe("2027-08-01");
    expect(await mine({ on: "2027-08-01" })).toEqual([expect.objectContaining({ date_state: "reminder" })]);
    expect(await mine({ on: "2027-08-15" })).toEqual([expect.objectContaining({ date_state: "lapsed" })]);
    expect(await mine({ on: "2027-09-15" })).toEqual([]);
    await again(experience, { action: "withdraw", reason: "Wrong" });
    expect(await mine()).toEqual([]);
  });

  it("is hidden from who may not read its case, and has neutral words for who may", async () => {
    const id = await opened("Eye trouble", {}, { concerns_health_of: person("S-A3") });
    await close(id);
    await taught(id, { lessons: "Rest.", triggers: [{ words: "Ask the eye doctor", on: "2027-08-02" }] });
    const mine = async (as: string) => (await tasks({ as })).rows.filter((one) => one.record_id === id);
    expect(await mine("other")).toEqual([]);
    expect(await mine("U-A1")).toEqual([
      expect.objectContaining({ title: { neutral_key: "title.health_follow_up" }, type: "health", due: "2027-08-02" }),
    ]);
  });
});
