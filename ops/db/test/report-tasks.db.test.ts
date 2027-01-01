// XO-05: a task list is read as a state, and what its readings do to the items that Aidar holds (Data Design 08, Reading a
// task list; AT-014, AT-127).
import { randomUUID } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Any, together } from "./calendar-run.ts";
import type { Actor } from "./seed.ts";
import { seedSources } from "./slice-seed.ts";
import { callApi, connectClient, keepSessions, useDatabase } from "./suite.ts";
import { emptyTasks, heldTasks, type Task, task, taskRun, weekly } from "./tasks-run.ts";

const db = useDatabase("tasks");
let a: Actor;
let operator: Buffer;
let blind: Buffer;
const run = taskRun(
  db,
  () => a,
  () => operator,
);
const { list, check, part, at } = run;
const MON = "2027-04-12";
const TUE = "2027-04-13";
const WED = "2027-04-14";
const NEXT = "2027-04-19";
const SCOPES = ["aidar.context", "aidar.events.write"];
const evening = { hour: "22" };
const sql = async (text: string, values: unknown[] = []): Promise<Any[]> => (await db.admin.query(text, values)).rows;
const held = () => heldTasks(db.admin);
const open = async () => (await held()).filter((x) => x.state === "open");
const useClient = (client: Buffer) =>
  sql(
    `update access.writer_role w set client_grant_id = g.client_grant_id from access.client_grant g join access.client_token t using (client_grant_id)
     where t.verifier = $1 and w.account_id = g.account_id and w.function = 'mail_slot'`,
    [client],
  );
const remind = (item: string, on: string, lead = 1) =>
  sql(
    "insert into life.reminder (tenant_id, obligation_id, remind_on, lead_days, for_date) values ($1, $2, $3::date, $4, $3::date + $4::integer)",
    [...[a.tenant, item, on, lead]],
  );
/** The reminders that stand. One of an earlier date, or of an item that ended, stays as history. */
const reminders = () =>
  sql("select obligation_id, remind_on::text, state from life.reminder where state = 'active' order by remind_on");
const item = async (title: string, due_on: string | null, due_at: string | null = null, state = "open") =>
  (
    await sql(
      `insert into life.obligation (tenant_id, domain, kind, title, state, due_on, due_at) values ($1, 'personal', 'task', $2, $3, $4, $5) returning obligation_id`,
      [a.tenant, title, state, due_on, due_at],
    )
  )[0].obligation_id as string;
/** A person corrects an item on its page. */
const correct = async (id: string, changes: object) => {
  const [o] = await sql("select row_version from life.obligation where obligation_id = $1", [id]);
  const answer = await callApi<Any>(
    db.app,
    ["user", a.session, "rest:changeItem"],
    "api.change_item",
    {
      ...{ id, expected_version: o.row_version, action: "correct", changes },
      ...{ request_key: randomUUID(), fingerprint: "0".repeat(64) },
    },
    { now: at(MON, "12"), mode: "write" },
  );
  expect(answer.outcome).toBe("committed");
};
const lines = () => sql("select * from ops.exception where state = 'open' and object_kind = 'tasks'");
const missing = (answer: Any): Any[] => answer.data.missing.tasks;
const done = (day: string, hour: string, now: Task | null = null) => ({ completed_at: at(day, hour, "00"), now });

beforeAll(async () => {
  a = db.seed.actors["U-A1"] as Actor;
  await seedSources(db.admin, { "WS-A": a, "WS-B": db.seed.actors["U-B1"] as Actor }, "2027-04-12T07:30:00-04:00");
  await keepSessions(db.admin);
  blind = await connectClient(db.admin, a, SCOPES);
  operator = await connectClient(db.admin, a, [...SCOPES, "aidar.health.read", "aidar.health.write"], {
    read: [a.self],
    add: [a.self],
  });
});
beforeEach(async () => {
  await emptyTasks(db.admin, a);
  await useClient(operator);
});

describe("a task list", () => {
  it("makes one open item for each task, with its date and without a reminder", async () => {
    const answer = await list(MON, [
      task("a", WED),
      task("b", TUE, "09:30"),
      task("c"),
      task("d", WED, null, { title: null }),
    ]);
    expect(answer).toMatchObject({
      outcome: "committed",
      data: { new: 4, changed: 0, same: 0, held: [], links_left_out: [], missing: { total: 0, tasks: [] } },
    });
    expect(Date.parse(answer.data.verified_through)).toBe(Date.parse(at(MON, "08")));
    const rows = Object.fromEntries((await held()).map((x) => [x.ref, x]));
    expect(rows.a).toMatchObject({ title: "Task a", state: "open", due_on: WED, due_at: null, on: null, at: null });
    expect(rows.b).toMatchObject({ due_on: null, due_at: new Date(at(TUE, "09", "30")) });
    expect(rows.c).toMatchObject({ due_on: null, due_at: null });
    expect(rows.d.title).toBe("(No title)");
    expect(await reminders()).toEqual([]);
  });
  it("is the same list again, and nothing is doubled or written", async () => {
    const tasks = [task("a", WED), weekly("b", TUE, "09:30"), weekly("c", TUE)];
    await list(MON, tasks);
    const before = await held();
    expect((await list(MON, tasks, evening)).data).toMatchObject({
      new: 0,
      changed: 0,
      same: 3,
      missing: { total: 0 },
    });
    const after = await held();
    expect(after.map((x) => [x.obligation_id, x.row_version])).toEqual(
      before.map((x) => [x.obligation_id, x.row_version]),
    );
  });
  it("comes in parts, and only the last part of a list with every task verifies it", async () => {
    const first = { mode: "list", read_started_at: at(MON, "08"), part: 1, tasks: [task("a")], last: null };
    expect((await part(MON, "08", first)).data).toMatchObject({ new: 1, verified_through: null });
    const last = { ...first, part: 2, tasks: [task("b")], last: { total: 2, outcome: "completed" } };
    expect((await part(MON, "08", last)).data.verified_through).not.toBeNull();
    expect(
      await sql(
        "select verified_through, last_outcome, slot_outcome, slot_outcome_at, listing -> 'complete' as complete from source.coverage where folder_class = 'tasks'",
      ),
    ).toEqual([
      {
        ...{ verified_through: new Date(at(MON, "08")), last_outcome: "completed", complete: true },
        ...{ slot_outcome: "completed", slot_outcome_at: new Date(at(MON, "08")) },
      },
    ]);
  });
  it.each([
    ["a part is not there", { total: 3 }],
    ["it says so", { outcome: "partial" }],
    ["it holds more than 500 tasks", { total: 501 }],
  ])("is partial and names nothing as missing when %s", async (_, change) => {
    await list(MON, [task("a"), task("b"), task("c")]);
    const answer = await list(MON, [task("a"), task("b")], { ...evening, ...change });
    expect(answer.data.missing).toBeUndefined();
    expect(answer.data.verified_through).toEqual(expect.any(String));
    expect(Date.parse(answer.data.verified_through)).toBe(Date.parse(at(MON, "08")));
    expect(await sql("select slot_outcome from source.coverage where folder_class = 'tasks'")).toEqual([
      { slot_outcome: "partial" },
    ]);
    expect(await open()).toHaveLength(3);
  });
  it("is refused for another list, another slot, a wrong zone, and from a client that is not the writer", async () => {
    await list(MON, []);
    const report = { mode: "list", read_started_at: at(MON, "22"), part: 1, tasks: [], last: null };
    const refused = async (change: object, path: (string | number)[], reason: string, change_report = {}) =>
      expect(await part(MON, "22", { ...report, ...change_report }, change)).toMatchObject({
        outcome: "invalid",
        issues: [{ path, reason }],
      });
    await refused({ list_ref: "other" }, ["list_ref"], "issue.other_list");
    await refused({ slot: { local_date: MON, local_time: "09:00" } }, ["slot"], "issue.not_allowed");
    const wrong = task("z", WED, "10:00", { due: { day: WED, time: "10:00", zone: "Mars/Base" } });
    await refused({}, ["report", "tasks", 0, "due", "zone"], "issue.bad_format", { tasks: [wrong] });
    expect(await part(MON, "22", report, {}, blind)).toMatchObject({ outcome: "denied" });
  });
  it("keeps the link of the provider and leaves another one out", async () => {
    const link = "https://app.todoist.com/app/task/a-1";
    const answer = await list(MON, [
      task("a", null, null, { link }),
      task("b", null, null, { link: "https://example.com/x" }),
    ]);
    expect(answer.data.links_left_out).toEqual([2]);
    expect((await held()).map((x) => x.last_reading.link)).toEqual([link, null]);
  });
  it("is news in the log of the day only after the first list", async () => {
    await list(MON, [task("a", WED)]);
    expect(await sql("select * from report.daily_log")).toEqual([]);
    await list(MON, [task("a", WED), task("b", WED)], evening);
    expect(await sql("select change_type from report.daily_log")).toEqual([{ change_type: "item.recorded" }]);
  });
  it("is one list also when the first lists of two task lists arrive together", async () => {
    const first = (list_ref: string, hour: string) => (suite: typeof db) =>
      taskRun(
        suite,
        () => a,
        () => operator,
      ).list(MON, [task(list_ref, WED)], { hour, change: { list_ref } });
    const answers = await together(db, run.binding(), [first("one", "08"), first("two", "22")]);
    expect(answers.map((x) => x.outcome).sort()).toEqual(["committed", "invalid"]);
    const kept = answers[0].outcome === "committed" ? "one" : "two";
    expect((await held()).map((x) => x.ref)).toEqual([kept]);
  });
});

describe("a task and an item that Aidar has already", () => {
  it("are one when title and date are the same and only one item fits", async () => {
    const mine = await item("Task a", WED);
    await remind(mine, TUE);
    expect((await list(MON, [task("a", WED)])).data).toMatchObject({ new: 0, missing: { total: 0 } });
    expect(await held()).toMatchObject([{ obligation_id: mine, ref: "a", state: "open", due_on: WED }]);
    expect(await sql("select count(*)::integer as n from life.obligation")).toEqual([{ n: 1 }]);
    expect(await reminders()).toEqual([{ obligation_id: mine, remind_on: TUE, state: "active" }]);
  });
  it("take nothing from each other: a time that only the task has stays a difference", async () => {
    const mine = await item("Task a", WED);
    await list(MON, [task("a", WED, "10:00")]);
    await list(MON, [task("a", WED, "10:00")], evening);
    expect(await held()).toMatchObject([
      { obligation_id: mine, due_on: WED, due_at: null, last_reading: { time: "10:00" } },
    ]);
  });
  it.each([
    ["two items fit", async () => void (await Promise.all([item("Task a", WED), item("Task a", WED)])), 3],
    ["the date is another one", async () => void (await item("Task a", TUE)), 2],
    ["the time is another one", async () => void (await item("Task a", null, at(WED, "09"))), 2],
    ["the item is done", async () => void (await item("Task a", WED, null, "done")), 2],
  ])("stay two when %s", async (_, prepare, count) => {
    await prepare();
    await list(MON, [task("a", WED, "10:00")]);
    expect(await sql("select count(*)::integer as n from life.obligation")).toEqual([{ n: count }]);
  });
  it("stay two without a date, because only the title would speak for it", async () => {
    await item("Task a", null);
    await list(MON, [task("a")]);
    expect(await sql("select count(*)::integer as n from life.obligation")).toEqual([{ n: 2 }]);
  });
  it("gives two equal tasks to one item and a new one", async () => {
    const mine = await item("Call", WED);
    await list(MON, [task("a", WED, null, { title: "Call" }), task("b", WED, null, { title: "Call" })]);
    const rows = await held();
    expect(rows).toHaveLength(2);
    expect(rows.filter((x) => x.obligation_id === mine)).toHaveLength(1);
  });
  it("takes the task that an approved change has made and that nobody has reported yet", async () => {
    const mine = await item("Task a", WED);
    const [event] = await sql(
      "insert into life.event (tenant_id, domain, kind, state, for_item_id) values ($1, 'personal', 'open_item', 'confirmed', $2) returning event_id",
      [a.tenant, mine],
    );
    await sql(
      `insert into life.event_version (tenant_id, event_id, version_no, title, state, due_on, change_key, actor, actor_kind) values ($1, $2, 1, 'Task a', 'confirmed', $3, 'event.created', $4, 'user')`,
      [a.tenant, event.event_id, WED, a.account],
    );
    await sql("update life.obligation set event_id = $1 where obligation_id = $2", [event.event_id, mine]);
    await sql(
      "insert into life.external_target (tenant_id, event_id, purpose, provider, target_ref) values ($1, $2, 'task', 'todoist', $3)",
      [a.tenant, event.event_id, run.binding()],
    );
    await list(MON, [task("a", WED)]);
    expect(await held()).toMatchObject([{ obligation_id: mine, ref: "a" }]);
  });
});

describe("a change in the list", () => {
  it("moves the item and its reminder, and a new title follows", async () => {
    await list(MON, [task("a", WED)]);
    const [{ obligation_id }] = await held();
    await remind(obligation_id, TUE);
    const answer = await list(MON, [task("a", NEXT, null, { title: "Renamed" })], evening);
    expect(answer.data).toMatchObject({ new: 0, changed: 1, missing: { total: 0 } });
    expect(await held()).toMatchObject([{ obligation_id, title: "Renamed", due_on: NEXT }]);
    expect(await reminders()).toEqual([{ obligation_id, remind_on: "2027-04-18", state: "active" }]);
  });
  it("gives an item a time and takes it away", async () => {
    await list(MON, [task("a", WED)]);
    await list(MON, [task("a", WED, "15:00")], evening);
    expect(await held()).toMatchObject([{ due_on: null, due_at: new Date(at(WED, "15", "00")) }]);
    await list(TUE, [task("a", WED)]);
    expect(await held()).toMatchObject([{ due_on: WED, due_at: null }]);
  });
  it("leaves what a person wrote", async () => {
    await list(MON, [task("a", WED)]);
    await sql("update life.obligation set title = 'Mine', due_on = $1, row_version = row_version + 1", [TUE]);
    expect((await list(MON, [task("a", NEXT, null, { title: "Theirs" })], evening)).data).toMatchObject({
      changed: 0,
      same: 1,
    });
    expect(await held()).toMatchObject([{ title: "Mine", due_on: TUE, last_reading: { title: "Theirs", day: NEXT } }]);
  });
  it("is an older list that arrives late and changes nothing", async () => {
    await list(MON, [task("a", WED)], evening);
    const answer = await list(MON, [task("a", TUE), task("b", TUE)]);
    expect(answer).toMatchObject({ outcome: "committed", data: { new: 0, changed: 0 } });
    expect(await held()).toMatchObject([{ ref: "a", due_on: WED }]);
  });
  it("does not open an item that a person finished", async () => {
    await list(MON, [task("a", WED)]);
    await sql("update life.obligation set state = 'done', done_on = $1", [MON]);
    await list(MON, [task("a", WED)], evening);
    expect(await held()).toMatchObject([{ state: "done", last_reading: { present: true } }]);
  });
});

describe("a task that is missing", () => {
  const gone = async (answer: Any, hour: string, day = MON) =>
    check(
      day,
      hour,
      missing(answer).map((m) => [m, "gone"]),
    );
  it("is named with its reference and date, and a completed one is done on the day of the provider", async () => {
    await list(MON, [task("a", WED), task("b", TUE, "09:30"), task("c")]);
    await remind((await held()).find((x) => x.ref === "a").obligation_id, TUE);
    const answer = await list(WED, [task("c")]);
    expect(answer.data.missing).toEqual({
      total: 2,
      tasks: [
        { task_ref: "b", occurrence_on: TUE, occurrence_time: "09:30" },
        { task_ref: "a", occurrence_on: WED, occurrence_time: null },
      ],
    });
    expect(await open()).toHaveLength(3);
    const a_line = missing(answer)[1];
    expect((await check(WED, "08", [[a_line, done(TUE, "23")]])).data).toMatchObject({ changed: 1 });
    const row = (await held()).find((x) => x.ref === "a");
    expect(row).toMatchObject({ state: "done", done_on: TUE });
    expect(
      await sql("select kind, source_at from source.evidence where evidence_id = $1", [row.closure_evidence_id]),
    ).toEqual([{ kind: "operator_readback", source_at: new Date(at(TUE, "23", "00")) }]);
    expect(await reminders()).toEqual([]);
    await list(WED, [task("a", NEXT), task("c")], evening);
    expect((await held()).find((x) => x.ref === "a")).toMatchObject({ state: "done" });
  });
  it("is cancelled when it is gone and only the list had it, and comes back when it is listed again", async () => {
    await list(MON, [task("a", WED), task("b")]);
    await remind((await held()).find((x) => x.ref === "a").obligation_id, TUE);
    await gone(await list(MON, [task("b")], evening), "22");
    expect((await held()).find((x) => x.ref === "a")).toMatchObject({
      state: "cancelled",
      last_reading: { present: false, ended: true },
    });
    expect(await reminders()).toEqual([]);
    await list(TUE, [task("a", WED), task("b")]);
    expect((await held()).find((x) => x.ref === "a")).toMatchObject({ state: "open", due_on: WED });
    expect((await reminders()).map((x) => x.state)).toEqual(["active"]);
  });
  it.each([
    ["it was there before the list", async (): Promise<void> => void (await item("Task a", WED))],
    ["a person wrote its event", async () => {}, "update life.event set person_wrote = true"],
  ])("stays when it is gone and %s", async (_, prepare, after?: string) => {
    await prepare();
    await list(MON, [task("a", WED)]);
    if (after) await sql(after);
    await gone(await list(MON, [], evening), "22");
    expect(await held()).toMatchObject([{ state: "open", last_reading: { present: false } }]);
    expect((await list(TUE, [])).data.missing.total).toBe(0);
  });
  it.each([
    ["its type", { type: "return" }],
    ["its priority", { priority: "high" }],
    ["its reminder", { remind_on: TUE }],
  ])("stays when it is gone and a person corrected only %s", async (_, changes) => {
    await list(MON, [task("a", WED), task("b", WED)]);
    const [one] = await held();
    await correct(one.obligation_id, changes);
    await gone(await list(MON, [], evening), "22");
    expect((await held()).map((x) => [x.ref, x.state])).toEqual([
      ["a", "open"],
      ["b", "cancelled"],
    ]);
  });
  it("stays when nobody could read it, and the next complete list names it again", async () => {
    await list(MON, [task("a", WED)]);
    const answer = await list(MON, [], evening);
    await check(MON, "22", [[missing(answer)[0], "cannot_read"]]);
    expect(await open()).toHaveLength(1);
    expect(missing(await list(TUE, []))).toEqual(missing(answer));
  });
  it("is read like any other when the look-up finds it open", async () => {
    await list(MON, [task("a", WED)]);
    const answer = await list(MON, [], evening);
    expect((await check(MON, "22", [[missing(answer)[0], task("a", NEXT)]])).data).toMatchObject({ changed: 1 });
    expect(await held()).toMatchObject([{ state: "open", due_on: NEXT }]);
  });
  it("asks a person before many end, whose two answers count", async () => {
    const many = Array.from({ length: 6 }, (_, k) => task(`m-${k}`, WED));
    await list(MON, many);
    expect((await gone(await list(MON, [], evening), "22")).data.question).toBe(true);
    expect(await open()).toHaveLength(6);
    const [line] = await lines();
    expect(line).toMatchObject({ kind: "calendar_emptied", detail: { held: 6, listed: 0, would_end: 6 } });
    const answer = (reason: string) =>
      callApi<Any>(
        db.app,
        ["user", a.session, "rest:closeException"],
        "api.close_exception",
        {
          ...{ id: line.exception_id, expected_version: line.row_version, reason },
          request_key: randomUUID(),
          fingerprint: "0".repeat(64),
        },
        { now: at(MON, "23"), mode: "write" },
      );
    expect((await answer("removed_there")).outcome).toBe("committed");
    expect((await held()).map((x) => x.state)).toEqual(Array(6).fill("cancelled"));
    // The answer is no correction of the items, so they go on following the list.
    await list(TUE, many);
    expect(await open()).toHaveLength(6);
    await check(TUE, "22", [[missing(await list(TUE, many.slice(1), evening))[0], "gone"]]);
    expect((await held()).find((x) => x.ref === "m-0")).toMatchObject({ state: "cancelled" });
  });
  it("is another question when other tasks would end, and an answer to the earlier one ends nothing", async () => {
    const many = Array.from({ length: 24 }, (_, k) => task(`m-${k}`, WED));
    const answer = (line: Any) =>
      callApi<Any>(
        db.app,
        ["user", a.session, "rest:closeException"],
        "api.close_exception",
        {
          ...{ id: line.exception_id, expected_version: line.row_version, reason: "removed_there" },
          request_key: randomUUID(),
          fingerprint: "0".repeat(64),
        },
        { now: at(WED, "12"), mode: "write" },
      );
    await list(MON, many);
    await gone(await list(MON, many.slice(12), evening), "22");
    const [first] = await lines();
    expect(first.detail.would_end).toBe(12);
    // The same twelve once more: the same question.
    await list(TUE, many.slice(12));
    expect(await lines()).toMatchObject([{ exception_id: first.exception_id, row_version: first.row_version }]);
    // As many as before: one came back, and another one is gone.
    await gone(await list(TUE, [many[0] as Task, ...many.slice(13)], evening), "22", TUE);
    const [second] = await lines();
    expect(second).toMatchObject({ exception_id: first.exception_id, detail: { would_end: 12 } });
    expect((await answer(first)).outcome).toBe("stale_version");
    expect(await open()).toHaveLength(24);
    // More than before.
    await gone(await list(WED, []), "08", WED);
    const [third] = await lines();
    expect(third.detail.would_end).toBe(24);
    expect((await answer(second)).outcome).toBe("stale_version");
    expect(await open()).toHaveLength(24);
    expect((await answer(third)).outcome).toBe("committed");
    expect(await open()).toEqual([]);
  });
  it("is answered by the next complete list within the limits", async () => {
    const many = Array.from({ length: 6 }, (_, k) => task(`m-${k}`, WED));
    await list(MON, many);
    await gone(await list(MON, [], evening), "22");
    await list(TUE, many.slice(1));
    expect(await lines()).toEqual([]);
    expect((await held()).map((x) => x.state)).toEqual(["cancelled", ...Array(5).fill("open")]);
  });
  it("asks at once when more than 50 tasks are gone", async () => {
    const many = Array.from({ length: 60 }, (_, k) => task(`m-${k}`, WED));
    await list(MON, many);
    const answer = await list(MON, [], evening);
    expect(answer.data).toMatchObject({ question: true, missing: { total: 60, tasks: [] } });
    expect(await open()).toHaveLength(60);
  });
});

describe("a task that repeats", () => {
  const MOVED = weekly("a", WED);
  const open_ones = async () => (await open()).map((x) => [x.on, x.at, x.due_on]);
  it("has one item for each occurrence: completed, and the next one gets its own", async () => {
    await list(MON, [weekly("a", MON)]);
    const answer = await list(TUE, [weekly("a", NEXT)]);
    expect(missing(answer)).toEqual([{ task_ref: "a", occurrence_on: MON, occurrence_time: null }]);
    expect(answer.data).toMatchObject({ new: 0 });
    // Nothing of the new date is written before the look-up, and the page can show it.
    expect(await held()).toMatchObject([
      { due_on: MON, state: "open", last_reading: { day: MON, now: { day: NEXT } } },
    ]);
    await check(TUE, "08", [[missing(answer)[0], done(MON, "20", weekly("a", NEXT))]]);
    expect((await held()).map((x) => [x.on, x.state, x.done_on])).toEqual([
      [MON, "done", MON],
      [NEXT, "open", null],
    ]);
    expect((await list(TUE, [weekly("a", NEXT)], evening)).data).toMatchObject({ same: 1, missing: { total: 0 } });
  });
  it("keeps its item, reminder and priority when it was moved to another day", async () => {
    await list(MON, [weekly("a", MON)]);
    const [{ obligation_id }] = await held();
    await remind(obligation_id, "2027-04-11");
    await sql("update life.obligation set priority = 'high'");
    const answer = await list(MON, [MOVED], evening);
    await check(MON, "22", [[missing(answer)[0], { not_completed: true, now: MOVED }]]);
    expect(await held()).toMatchObject([{ obligation_id, on: WED, due_on: WED, state: "open", priority: "high" }]);
    expect(await reminders()).toMatchObject([{ obligation_id, remind_on: TUE, state: "active" }]);
    expect((await list(TUE, [MOVED])).data).toMatchObject({ new: 0, missing: { total: 0 } });
  });
  it("keeps its item when it was moved to another time of the same day", async () => {
    await list(MON, [weekly("a", TUE, "09:00")]);
    const later = weekly("a", TUE, "15:00");
    const answer = await list(MON, [later], evening);
    expect(missing(answer)).toEqual([{ task_ref: "a", occurrence_on: TUE, occurrence_time: "09:00" }]);
    await check(MON, "22", [[missing(answer)[0], { not_completed: true, now: later }]]);
    expect(await held()).toMatchObject([
      { on: TUE, at: "15:00", due_at: new Date(at(TUE, "15", "00")), state: "open" },
    ]);
  });
  it.each([
    ["gets a time", null, "15:00"],
    ["loses its time", "15:00", null],
  ])("keeps its item when it %s", async (_, was, now) => {
    await list(MON, [weekly("a", TUE, was)]);
    const answer = await list(MON, [weekly("a", TUE, now)], evening);
    expect(missing(answer)).toHaveLength(1);
    await check(MON, "22", [[missing(answer)[0], { not_completed: true, now: weekly("a", TUE, now) }]]);
    expect(await open_ones()).toEqual([[TUE, now, now === null ? TUE : null]]);
  });
  it("is the same item when it begins or stops to repeat at the same date", async () => {
    await list(MON, [task("a", WED)]);
    expect((await list(MON, [weekly("a", WED)], evening)).data).toMatchObject({ new: 0, missing: { total: 0 } });
    expect(await held()).toMatchObject([{ on: WED, due_on: WED, state: "open" }]);
    expect((await list(TUE, [task("a", WED)])).data).toMatchObject({ new: 0, missing: { total: 0 } });
    expect(await held()).toMatchObject([{ on: null, due_on: WED, state: "open" }]);
  });
  it("gives the present date an item of its own when nobody can say what became of the earlier one", async () => {
    await list(MON, [weekly("a", MON)]);
    const answer = await list(TUE, [weekly("a", NEXT)]);
    await check(TUE, "08", [[missing(answer)[0], "cannot_read"]]);
    expect(await open_ones()).toEqual([
      [MON, null, MON],
      [NEXT, null, NEXT],
    ]);
    expect((await held())[0].last_reading).toMatchObject({ unknown: true });
    // The next list names it again, and the provider shows now that it was moved there.
    const next = await list(TUE, [weekly("a", NEXT)], evening);
    expect(missing(next)).toEqual(missing(answer));
    const [first] = await held();
    await remind(first.obligation_id, "2027-04-11");
    await check(TUE, "22", [[missing(next)[0], { not_completed: true, now: weekly("a", NEXT) }]]);
    expect(await open_ones()).toEqual([[NEXT, null, NEXT]]);
    expect((await held()).map((x) => [x.target, x.state])).toEqual([
      ["ended", "cancelled"],
      ["active", "open"],
    ]);
    expect((await reminders()).map((x) => x.obligation_id)).toEqual([(await open())[0].obligation_id]);
  });
  it("counts gone as not to be found out while the list holds the reference", async () => {
    await list(MON, [weekly("a", MON)]);
    await gone_now(await list(TUE, [weekly("a", NEXT)]));
    expect(await open_ones()).toEqual([
      [MON, null, MON],
      [NEXT, null, NEXT],
    ]);
  });
  const gone_now = (answer: Any) => check(TUE, "08", [[missing(answer)[0], "gone"]]);
  it("has one item of each occurrence after every order of lists and answers", async () => {
    await list(MON, [weekly("a", MON)]);
    await check(TUE, "08", [[missing(await list(TUE, [weekly("a", TUE)]))[0], "cannot_read"]]);
    const both = await list(TUE, [weekly("a", WED)], evening);
    expect(missing(both).map((x) => x.occurrence_on)).toEqual([MON, TUE]);
    const [monday, tuesday] = missing(both);
    await check(TUE, "22", [
      [monday, done(MON, "20", weekly("a", WED))],
      [tuesday, { not_completed: true, now: weekly("a", WED) }],
    ]);
    expect(await open_ones()).toEqual([[WED, null, WED]]);
    expect((await held()).map((x) => x.state).sort()).toEqual(["done", "open"]);
  });
  it("takes an answer about another task or another date as not to be found out", async () => {
    await list(MON, [weekly("a", MON)]);
    const answer = await list(MON, [MOVED], evening);
    await check(MON, "22", [[missing(answer)[0], { not_completed: true, now: weekly("b", WED) }]]);
    expect(await open_ones()).toEqual([
      [MON, null, MON],
      [WED, null, WED],
    ]);
  });
  it("gets the next date at once when a person finished the earlier one in Aidar", async () => {
    await list(MON, [weekly("a", MON)]);
    await sql("update life.obligation set state = 'done', done_on = $1", [MON]);
    expect((await list(TUE, [weekly("a", NEXT)])).data).toMatchObject({ new: 1 });
    expect(await open_ones()).toEqual([[NEXT, null, NEXT]]);
  });
});

describe("what else can happen to a list", () => {
  const wrong = (reason: string, line: Any) =>
    callApi<Any>(
      db.app,
      ["user", a.session, "rest:closeException"],
      "api.close_exception",
      {
        ...{ id: line.exception_id, expected_version: line.row_version, reason },
        ...{ request_key: randomUUID(), fingerprint: "0".repeat(64) },
      },
      { now: at(MON, "23"), mode: "write" },
    );
  const source = async (now: string) => {
    return (
      await sql(
        "select x.* from source.expected_sources($1, 'America/Toronto') x where kind = 'tasks' and connection_id = $2",
        [...[now, run.binding()]],
      )
    )[0];
  };
  it("answers the last part again with what is still missing", async () => {
    await list(MON, [task("a", WED), task("b", WED)]);
    const input = {
      ...{ request_key: randomUUID(), binding: run.binding(), list_ref: "220474322", list_name: "Errands" },
      slot: { local_date: MON, local_time: "22:00" },
      report: {
        ...{ mode: "list", read_started_at: at(MON, "22"), part: 1, tasks: [] },
        last: { total: 0, outcome: "completed" },
      },
    };
    const first = await run.write(input, at(MON, "22", "10"));
    expect(missing(first)).toHaveLength(2);
    await check(MON, "22", [[missing(first)[0], "gone"]]);
    const again = await run.write(input, at(MON, "22", "30"));
    expect(again.data.receipt_id).toBe(first.data.receipt_id);
    expect(missing(again)).toEqual([missing(first)[1]]);
  });
  it("looks up a task that a person finished here, so that the two no longer differ", async () => {
    await list(MON, [task("a", WED)]);
    await sql("update life.obligation set state = 'done', done_on = $1", [MON]);
    const answer = await list(MON, [], evening);
    await check(MON, "22", [[missing(answer)[0], done(MON, "21")]]);
    expect(await held()).toMatchObject([{ state: "done", done_on: MON, last_reading: { present: false } }]);
    expect((await list(TUE, [])).data.missing.total).toBe(0);
  });
  it("leaves an item open that needs other evidence, and says that the provider has it as done", async () => {
    await item("Pay", WED);
    await sql("update life.obligation set kind = 'invoice'");
    await list(MON, [task("a", WED, null, { title: "Pay" })]);
    const answer = await list(MON, [], evening);
    await check(MON, "22", [[missing(answer)[0], done(MON, "21")]]);
    expect(await held()).toMatchObject([
      { state: "open", last_reading: { present: false, completed_at: at(MON, "21", "00") } },
    ]);
  });
  it("goes by the occurrence of the list, not by the date that a person gave the item", async () => {
    await list(MON, [weekly("a", MON)]);
    await sql("update life.obligation set due_on = $1, row_version = row_version + 1", [NEXT]);
    const answer = await list(TUE, [weekly("a", NEXT)]);
    expect(missing(answer)).toEqual([{ task_ref: "a", occurrence_on: MON, occurrence_time: null }]);
    await check(TUE, "08", [[missing(answer)[0], { not_completed: true, now: weekly("a", NEXT) }]]);
    expect(await held()).toMatchObject([{ on: NEXT, due_on: NEXT, state: "open" }]);
  });
  it("is not verified after a wrong reading until the next complete list", async () => {
    const many = Array.from({ length: 6 }, (_, k) => task(`m-${k}`, WED));
    await list(MON, many);
    const answer = await list(MON, [], evening);
    await check(
      MON,
      "22",
      missing(answer).map((m) => [m, "gone"]),
    );
    await wrong("reading_wrong", (await lines())[0]);
    expect((await held()).map((x) => [x.state, x.gone_at])).toEqual(Array(6).fill(["open", null]));
    expect(await source(at(MON, "23", "30"))).toMatchObject({ gap: "delayed", gap_affects: ["needs_attention"] });
    await list(TUE, many);
    expect(await source(at(TUE, "09"))).toMatchObject({ gap: null });
  });
  it("is never ended twice: a repeating task that comes back while another date of it is open stays as it was", async () => {
    await list(MON, [weekly("a", MON), task("x"), task("y")]);
    await check(MON, "22", [[missing(await list(MON, [task("x"), task("y")], evening))[0], "gone"]]);
    await list(TUE, [weekly("a", NEXT), task("x"), task("y")]);
    await list(TUE, [weekly("a", MON), task("x"), task("y")], evening);
    const rows = (await held()).filter((x) => x.ref === "a");
    expect(rows.map((x) => [x.on, x.state])).toEqual([
      [MON, "cancelled"],
      [NEXT, "open"],
    ]);
  });
  it("leaves the run of its slot open until the list was read", async () => {
    const gaps = async () =>
      (await sql("select coverage from ops.run where origin = 'operator'")).map(
        (x) => x.coverage[`${run.binding()}/tasks`]?.outcome,
      );
    await list(MON, [task("a")], { outcome: "failed" });
    expect(await gaps()).toEqual(["failed"]);
  });
  it("takes report_coverage only when nothing could be listed", async () => {
    const report = (outcome: string) =>
      callApi<Any>(
        db.app,
        ["client", operator, "mcp:report_coverage"],
        "api.report_coverage",
        (() => {
          const input = {
            ...{
              request_key: randomUUID(),
              source_alias: alias,
              folder_class: "tasks",
              outcome,
              read_at: at(MON, "08"),
            },
            ...{ trigger: { slot: { local_date: MON, local_time: "08:00" } }, interval: null },
            report: { mode: "range", start_position: null, end_position: null },
            counts: { filed_record: 0, open_item: 0, event_entry: 0, no_action: 0 },
          };
          return { request_key: input.request_key, fingerprint: "0".repeat(64), input };
        })(),
        { now: at(MON, "08", "09"), mode: "write" },
      );
    const [{ account_alias: alias }] = await sql("select account_alias from source.connection where kind = 'tasks'");
    expect(await report("completed")).toEqual({
      outcome: "invalid",
      issues: [{ path: ["outcome"], reason: "issue.not_allowed" }],
    });
    expect((await report("failed")).data).toMatchObject({ last_outcome: "failed", verified_through: null });
  });
  it("is named by get_context with its slot and without a position", async () => {
    const context = async (day: string) =>
      (
        await callApi<Any>(
          db.app,
          ["client", operator, "mcp:get_context"],
          "api.get_context",
          {},
          { now: at(day, "08") },
        )
      ).data;
    const sources = async (day: string) =>
      (await context(day)).boundaries.filter((x: Any) => x.folder_class === "tasks");
    const before = await sources(MON);
    await list(MON, [task("a", MON)]);
    const after = await sources(TUE);
    expect(before).toMatchObject([{ binding: run.binding(), position: null, last_outcome: null, list_ref: null }]);
    expect(after).toMatchObject([{ position: null, last_outcome: "completed", list_ref: "220474322" }]);
  });
});

/** A provider with tasks that repeat. It knows what became of every occurrence. */
describe("after any order of lists and answers", () => {
  const random = (seed: number) => () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  const place = (x: { on: string; at: string | null }) => `${x.on} ${x.at ?? ""}`.trim();
  it.each([1, 2, 3, 4, 5, 6, 7, 8])(
    "each occurrence has one item, and in the end Aidar holds what the provider holds (%i)",
    async (seed) => {
      const next = random(seed * 7919);
      const pick = (n: number) => Math.floor(next() * n);
      const day = (n: number) => new Date(Date.parse(MON) + n * 86_400_000).toISOString().slice(0, 10);
      type Occurrence = { on: string; at: string | null; places: string[]; done: string | null };
      const chains = ["a", "b"].map((ref, k) => {
        const first = { on: day(k), at: k ? "09:00" : null, places: [] as string[], done: null };
        return { ref, last: k, all: [first] as Occurrence[] };
      });
      const current = (c: (typeof chains)[0]) => c.all.at(-1) as Occurrence;
      const shown = (c: (typeof chains)[0]) => weekly(c.ref, current(c).on, current(c).at);
      for (let turn = 0; turn < 12; turn++) {
        const today = day(Math.floor(turn / 2));
        const hour = turn % 2 ? "22" : "08";
        const calm = turn >= 9;
        for (const c of chains) {
          for (let k = calm ? 0 : pick(3); k > 0; k--) {
            const x = current(c);
            const step = pick(4);
            if (step < 2) {
              x.done = `${today}T0${pick(6)}:30:00-04:00`;
              c.last += 1 + pick(3);
              c.all.push({ on: day(c.last), at: pick(2) ? "09:00" : null, places: [], done: null });
            } else if (step === 2) {
              c.last += 1;
              x.on = day(c.last);
            } else x.at = ["09:00", "15:00", "18:30", null][pick(4)] as string | null;
          }
          const x = current(c);
          // Two occurrences never stand at one place, so the record of the provider is clear.
          while (c.all.some((o) => o !== x && o.places.includes(place(x)))) x.on = day(++c.last);
          if (!x.places.includes(place(x))) x.places.push(place(x));
        }
        const answer = await list(today, chains.map(shown), { hour });
        const found = missing(answer)
          .filter(() => calm || pick(4) > 0)
          .map((m): [Any, unknown] => {
            const c = chains.find((o) => o.ref === m.task_ref) as (typeof chains)[0];
            const was = c.all.find((o) =>
              o.places.includes(place({ on: m.occurrence_on, at: m.occurrence_time })),
            ) as Occurrence;
            if (!calm && pick(3) === 0) return [m, pick(2) ? "cannot_read" : "gone"];
            return [m, was.done ? { completed_at: was.done, now: shown(c) } : { not_completed: true, now: shown(c) }];
          })
          .sort(() => pick(3) - 1);
        if (found.length > 0) expect((await check(today, hour, found)).outcome).toBe("committed");
        const rows = (await held()).filter((x) => x.target === "active");
        expect(new Set(rows.map((x) => `${x.ref} ${x.on} ${x.at}`)).size).toBe(rows.length);
        // An item is done only when the provider says so, and then it is the right one.
        for (const x of rows.filter((o) => o.state === "done")) {
          const c = chains.find((o) => o.ref === x.ref) as (typeof chains)[0];
          expect(c.all.find((o) => o.places.includes(place(x)))?.done).toEqual(expect.any(String));
        }
      }
      const now = (await open()).map((x) => [x.ref, x.on, x.at]).sort();
      expect(now).toEqual(chains.map((c) => [c.ref, current(c).on, current(c).at]).sort());
    },
  );
});

describe("a task about health", () => {
  it("is marked with the person of the source", async () => {
    await list(MON, [
      task("a", WED, null, { title: "Dentist", about_health: "yes" }),
      task("b", WED, null, { about_health: "yes" }),
      task("c", WED),
    ]);
    expect((await held()).map((x) => x.health_subject_id)).toEqual(expect.arrayContaining([a.self, a.self, null]));
    expect(
      await sql("select count(*)::integer as n from life.external_target where health_subject_id = $1", [a.self]),
    ).toEqual([{ n: 2 }]);
  });
  it("is stored nowhere from a client without the health rights, and the list is held", async () => {
    await useClient(blind);
    const answer = await list(
      MON,
      [task("a", WED, null, { title: "Dentist", about_health: "yes" }), task("c", WED)],
      {},
      blind,
    );
    expect(answer.data).toMatchObject({
      new: 1,
      held: [{ entry: 1, reason: "no_health_right" }],
      verified_through: null,
    });
    expect((await held()).map((x) => x.ref)).toEqual(["c"]);
    expect(await lines()).toMatchObject([{ kind: "calendar_held", reason: "no_health_right" }]);
    for (const table of ["ops.receipt", "ops.audit_event", "source.coverage", "ops.exception"])
      expect(JSON.stringify(await sql(`select * from ${table}`))).not.toContain("Dentist");
  });
  it("is held in the same way when Aidar holds it for somebody whom the client may not read", async () => {
    await list(MON, [task("a", WED, null, { title: "Dentist", about_health: "yes" })]);
    await useClient(blind);
    const answer = await list(MON, [task("a", WED, null, { title: "Dr", about_health: "yes" })], evening, blind);
    expect(answer.data.held).toHaveLength(1);
    expect(await sql("select count(*)::integer as n from life.obligation")).toEqual([{ n: 1 }]);
  });
  it("that had nothing to do with health before is marked with its item before its new words are written", async () => {
    await list(MON, [task("a", WED, null, { title: "Call" }), weekly("w", TUE, null, { title: "Walk" })]);
    const changed = task("a", WED, null, { title: "Call the clinic", about_health: "yes" });
    const answer = await list(MON, [changed, weekly("w", TUE, null, { title: "Walk" })], evening);
    expect(answer.data).toMatchObject({ changed: 1, held: [] });
    const [call] = (await held()).filter((x) => x.ref === "a");
    expect(call).toMatchObject({ health_subject_id: a.self, title: "Call the clinic" });
    expect(
      await sql(
        "select fields ->> 'title' as title, action, health_subject_id from life.record_version where record_id = $1 order by version_no",
        [call.obligation_id],
      ),
    ).toEqual([
      { title: "Call", action: "recorded", health_subject_id: a.self },
      { title: "Call", action: "classified", health_subject_id: a.self },
      { title: "Call the clinic", action: "list_changed", health_subject_id: a.self },
    ]);
    expect(
      await sql("select last_reading ->> 'title' as title from life.external_target where health_subject_id is null"),
    ).toEqual([{ title: "Walk" }]);
  });
  it("waits for the next list when too many others were marked in the same call", async () => {
    const tasks = (title: string, about_health = "no") =>
      Array.from({ length: 26 }, (_, k) => task(`t-${k}`, WED, null, { title: `${title} ${k}`, about_health }));
    await list(MON, tasks("Call"));
    const first = await list(MON, tasks("Clinic", "yes"), evening);
    expect(first.data).toMatchObject({ changed: 25, held: [], verified_through: "2027-04-12T12:05:00+00:00" });
    const second = await list(TUE, tasks("Clinic", "yes"));
    expect(second.data).toMatchObject({ changed: 1, held: [], verified_through: "2027-04-13T12:05:00+00:00" });
  });
  it("is marked also when the look-up of a missing occurrence brings the new words", async () => {
    await list(MON, [weekly("w", TUE, null, { title: "Walk" })]);
    const answer = await list(MON, [], evening);
    const now = weekly("w", TUE, null, { title: "Physio", about_health: "yes" });
    await check(MON, "22", [[missing(answer)[0], now]]);
    expect((await held())[0]).toMatchObject({ health_subject_id: a.self, title: "Physio" });
    expect(await sql("select title from life.obligation where health_subject_id is null")).toEqual([]);
  });
});
