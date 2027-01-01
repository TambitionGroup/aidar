// XO-05: the shapes of a task list, of the approved changes and of the reports about them.
import { describe, expect, it } from "vitest";
import { maskFreeText, schemas, TOOLS } from "../src/index.ts";

const ID = "7b0d1a52-3c55-4f0e-9a53-2f4f5f7c1e11";
const AT = "2027-03-13T09:04:00-05:00";
const ok = (name: keyof typeof schemas, value: unknown) => schemas[name].safeParse(value).success;
const task = {
  ...{ task_ref: "t-1", title: "Return the books", due: { day: "2027-03-15", time: null, zone: null } },
  ...{ repeats: null, about_health: "no", link: null },
};
const entry = {
  ...{ entry_ref: "e-1", series_ref: null, original_start: null, title: "Budget review", place: "Room 2" },
  ...{ time: { first_day: "2027-03-15", last_day: "2027-03-15" }, status: "confirmed", availability: "busy" },
  ...{ response: "own", organized_by_other: false, other_people: false, about_health: "no", link: null },
};

describe("a task list", () => {
  const input = (report: object) => ({
    ...{ request_key: "tasks/1", binding: ID, list_ref: "l-1", list_name: "Errands", report },
    slot: { local_date: "2027-03-13", local_time: "08:00" },
  });
  const list = (change: object = {}) =>
    input({ mode: "list", read_started_at: AT, part: 1, tasks: [task], last: null, ...change });
  const check = (found: unknown) =>
    input({
      ...{ mode: "check", read_started_at: AT },
      answers: [{ task_ref: "t-1", occurrence_on: "2027-03-15", occurrence_time: null, found }],
    });
  it("comes in parts of at most 100 tasks, and only the last one has a total", () => {
    expect(ok("ReportTasksInput", list())).toBe(true);
    expect(ok("ReportTasksInput", list({ last: { total: 1, outcome: "completed" } }))).toBe(true);
    expect(ok("ReportTasksInput", list({ tasks: Array(101).fill(task) }))).toBe(false);
    expect(ok("ReportTasksInput", list({ last: { total: 1, outcome: "done" } }))).toBe(false);
  });
  it("has no description, no comment and no name of anybody in a task", () => {
    for (const more of [{ description: "x" }, { assignee: "x" }, { comments: [] }])
      expect([more, ok("ReportTasksInput", list({ tasks: [{ ...task, ...more }] }))]).toEqual([more, false]);
  });
  it("says what became of a missing task in one of five ways", () => {
    for (const found of [
      ...["gone", "cannot_read", task, { completed_at: AT, now: null }, { completed_at: AT, now: task }],
      { not_completed: true, now: task },
    ])
      expect([found, ok("ReportTasksInput", check(found))]).toEqual([found, true]);
    for (const found of ["completed", null, { completed_at: AT }, { not_completed: false, now: task }])
      expect([found, ok("ReportTasksInput", check(found))]).toEqual([found, false]);
  });
});

describe("the report about an approved change", () => {
  const report = (change: object) => ({ request_key: "effect/1", effect_id: ID, list_ref: "l-1", report: change });
  const attempt = (change: object = {}) =>
    report({ mode: "attempt", did: "written", why: null, before: null, readback: null, ...change });
  const reading = (found: unknown) => ({ read_at: AT, found });
  it("takes an entry, a task, a completed task or gone as what was read", () => {
    for (const found of ["gone", entry, task, { completed_at: AT, now: null }, { completed_at: AT, now: task }])
      expect([found, ok("ReportEffectInput", attempt({ readback: reading(found) }))]).toEqual([found, true]);
    for (const found of ["cannot_read", null, {}, { ...entry, description: "x" }])
      expect([found, ok("ReportEffectInput", attempt({ readback: reading(found) }))]).toEqual([found, false]);
  });
  it("names the reason of a provider only in the words of the contract", () => {
    expect(ok("ReportEffectInput", attempt({ did: "refused", why: "no_permission" }))).toBe(true);
    for (const change of [{ did: "refused", why: "target_changed" }, { did: "verified" }, { why: "busy" }])
      expect([change, ok("ReportEffectInput", attempt(change))]).toEqual([change, false]);
  });
  it("answers a check by its number, without a word about a write", () => {
    const check = { mode: "check", check: 1, outcome: "absent", readback: reading("gone") };
    expect(ok("ReportEffectInput", report(check))).toBe(true);
    for (const change of [{ did: "written" }, { check: 0 }, { outcome: "written" }])
      expect([change, ok("ReportEffectInput", report({ ...check, ...change }))]).toEqual([change, false]);
  });
  it("loses long numbers in every text that was read", () => {
    const found = { ...entry, title: "Card 4111 1111 1111 1234", place: "SIN 123456789" };
    const input = attempt({
      before: reading(found),
      readback: reading({ completed_at: AT, now: { ...task, title: found.title } }),
    });
    const { value, masked } = maskFreeText(schemas.ReportEffectInput, schemas.ReportEffectInput.parse(input));
    expect(JSON.stringify(value)).not.toMatch(/4111|123456789/);
    expect(masked).toHaveLength(3);
  });
});

describe("the approved changes", () => {
  const change = {
    ...{ effect_id: ID, attempt: 1, revision: 1, intended_version: 2 },
    target: { binding: ID, provider: "microsoft", kind: "calendar", list_ref: "l-1", list_name: "Calendar" },
    entry: { object_ref: "e-1", series_ref: null, entry_ref: "e-1" },
    ...{
      action: "change",
      scope: null,
      occurrence: null,
      set: { title: "New" },
      expect: { title: "Old", place: null },
    },
    ...{ notice_to_others: null, approved_at: AT },
  };
  const answer = (actions: object[]) => ({ changes_from: null, actions, checks: [], more: false });
  it("name what to write and what has to stand there, and nothing else", () => {
    expect(ok("PendingActions", answer([change]))).toBe(true);
    for (const more of [{ set: { description: "x" } }, { action: "delete" }, { scope: "following" }, { note: "x" }])
      expect([more, ok("PendingActions", answer([{ ...change, ...more }]))]).toEqual([more, false]);
    expect(ok("PendingActions", answer(Array(51).fill(change)))).toBe(false);
  });
  it("are asked for with at most the ID of one change", () => {
    for (const input of [{}, { effect_id: ID }]) expect(ok("ListPendingActionsInput", input)).toBe(true);
    for (const input of [{ effect_id: "an id" }, { limit: 5 }])
      expect(ok("ListPendingActionsInput", input)).toBe(false);
  });
  it("belong to the scope of the effects, and only the report writes", () => {
    const tools = TOOLS.filter(({ name }) => ["list_pending_actions", "report_effect"].includes(name));
    expect(tools.map(({ name, kind, scopes }) => [name, kind, scopes])).toEqual([
      ["list_pending_actions", "read", ["aidar.effects"]],
      ["report_effect", "write", ["aidar.effects"]],
    ]);
  });
});
