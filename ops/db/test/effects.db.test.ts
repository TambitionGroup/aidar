// XO-05: approved changes of a calendar or a task list reach the operator, and its reports decide what is written (Data Design 09,
// Carrying out an approved change, rules 4, 6, 7 and 8; Operator Contracts R4).
import { randomUUID } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Any, CALENDAR, calendarRun, type Entry, emptyCalendar, entry, held, occurrence } from "./calendar-run.ts";
import { type Change, effectRun } from "./effects-run.ts";
import { type Actor, idOf } from "./seed.ts";
import { seedSources } from "./slice-seed.ts";
import { asPrincipal, connectClient, grantClient, keepSessions, useDatabase } from "./suite.ts";
import { emptyTasks, heldTasks, TASKS, task, taskRun, weekly } from "./tasks-run.ts";

const db = useDatabase("effects");
let a: Actor;
let b: Actor;
let operator: Buffer;
let second: { id: string; verifier: Buffer };
let blind: Buffer;
const person = () => a;
const by = () => operator;
const calendar = calendarRun(db, person, by);
const tasks = taskRun(db, person, by);
const run = effectRun(db, person, by);
const { approve, waiting, attempt, checked, ask, end, row, check, target, sql, refs } = run;
const MON = "2027-04-12";
const WED = "2027-04-14";
const THU = "2027-04-15";
const WRITES = ["aidar.context", "aidar.events.write", "aidar.effects"];
const at = (time: string, day = MON) => `${day}T${time}:00-04:00`;
const utc = (time: string) => new Date(Date.parse(time)).toISOString().replace(".000", "");
const same = (one: unknown, other: string) => expect(Date.parse(String(one))).toBe(Date.parse(other));
const hour = (day: string, time: string) => ({
  ...{
    start: utc(`${day}T${time}:00-04:00`),
    end: utc(new Date(Date.parse(`${day}T${time}:00-04:00`) + 3_600_000).toISOString()),
  },
  zone: "America/Toronto",
});
const read = (time: string, found: unknown) => ({ read_at: at(time), found });
/** The entry "a" of Wednesday at ten, approved to begin at eleven. */
const moveIt = (change: Partial<Change> = {}) =>
  approve({
    ...{ source: CALENDAR, ref: "a", action: "change", at: at("10:00") },
    ...{ set: hour(WED, "11:00"), expect: { title: "Entry a", place: null, ...hour(WED, "10:00") } },
    ...change,
  });
const before = (change: Entry = {}) => entry("a", WED, "10:00", change);
const after = (change: Entry = {}) => entry("a", WED, "11:00", change);
const history = (effect: string) =>
  sql("select action, outcome, reason_code from ops.audit_event where object_id = $1 order by occurred_at, row_xid", [
    effect,
  ]);
const useWriter = (verifier: Buffer, now: string) =>
  sql(
    `update access.writer_role w set client_grant_id = t.client_grant_id from access.client_token t
     where t.verifier = $1 and w.account_id = $2 and w.function = 'effects'`,
    [verifier, a.account],
  ).then(() =>
    sql(
      "update access.writer_role set held_until = $2 where account_id = $1 and function = 'effects' and held_by is not null",
      [a.account, now],
    ),
  );

beforeAll(async () => {
  a = db.seed.actors["U-A1"] as Actor;
  b = db.seed.actors["U-B1"] as Actor;
  await seedSources(db.admin, { "WS-A": a, "WS-B": b }, "2027-04-12T07:30:00-04:00");
  await keepSessions(db.admin);
  const health = { read: [a.self], add: [a.self] };
  operator = await connectClient(db.admin, a, [...WRITES, "aidar.health.read", "aidar.health.write"], health);
  second = await grantClient(db.admin, a, [...WRITES, "aidar.health.read", "aidar.health.write"], health);
  blind = (await grantClient(db.admin, a, WRITES)).verifier;
});
beforeEach(async () => {
  await run.empty();
  await emptyCalendar(db.admin);
  await emptyTasks(db.admin, a);
  await sql("update access.writer_role set held_by = null, held_until = null");
  await sql(
    "update access.writer_role w set client_grant_id = t.client_grant_id from access.client_token t where t.verifier = $1 and w.account_id = $2",
    [operator, a.account],
  );
  await sql("update access.writer_role set held_by = null, held_until = null");
  await calendar.list(MON, [entry("a", WED)]);
  await tasks.list(MON, [task("t", WED), weekly("w", WED, "09:30")]);
  await run.allow(CALENDAR);
  await run.allow(TASKS);
});

describe("the approved changes", () => {
  it("come with everything that the operator needs to write one of them", async () => {
    const { effect } = await moveIt({ notice: false });
    const { data } = await waiting(at("10:05"));
    expect(data).toMatchObject({ changes_from: null, checks: [], more: false });
    expect(data.actions).toHaveLength(1);
    const { approved_at, ...operation } = data.actions[0];
    same(approved_at, at("10:00"));
    expect(operation).toEqual({
      ...{ effect_id: effect, attempt: 1, revision: 1, intended_version: null },
      target: {
        ...{ binding: idOf(a.tenant, CALENDAR), provider: "outlook", kind: "calendar" },
        ...{ list_ref: refs.calendar, list_name: "Calendar" },
      },
      entry: { object_ref: "a", series_ref: null, entry_ref: "a" },
      ...{ action: "change", scope: null, occurrence: null, notice_to_others: false },
      set: hour(WED, "11:00"),
      expect: { title: "Entry a", place: null, ...hour(WED, "10:00") },
    });
  });

  it("come without an entry when the change makes a new one", async () => {
    await approve({
      source: CALENDAR,
      action: "create",
      set: { title: "Dentist", ...hour(THU, "09:00") },
      at: at("10:00"),
    });
    const [action] = (await waiting(at("10:05"))).data.actions;
    expect(action).toMatchObject({ entry: null, action: "create", intended_version: 1, expect: {} });
  });

  it("name the occurrence of a series and of a task that repeats", async () => {
    await calendar.list(MON, [entry("a", WED), occurrence("s", THU)], { hour: "21", kind: "near" });
    await approve({
      ...{ source: CALENDAR, ref: `s.${THU}`, action: "cancel", scope: "one", at: at("10:00") },
      ...{ expect: { title: "Series s" }, occurrence: { on: THU, time: null, repeats: true } },
    });
    const on = { on: WED, time: "09:30", repeats: true };
    await approve({ source: TASKS, ref: "w", action: "complete", at: at("10:01"), occurrence: on });
    const [one, two] = (await waiting(at("10:05"))).data.actions;
    expect(one).toMatchObject({ entry: { object_ref: "s", series_ref: "s", entry_ref: `s.${THU}` }, scope: "one" });
    expect(two).toMatchObject({
      ...{ entry: { object_ref: "w", series_ref: null, entry_ref: "w" }, occurrence: on, set: {} },
      target: { kind: "tasks", provider: "todoist", list_ref: refs.tasks },
    });
  });

  it("come in the order of their approval, each item of a list alone, and no more than fifty", async () => {
    const late = await moveIt({ at: at("10:04") });
    const first = await moveIt({ at: at("10:01") });
    const item = await moveIt({ at: at("10:02"), proposal: first.proposal, item: 1 });
    const answer = await waiting(at("10:05"));
    expect(answer.data.actions.map((x: Any) => x.effect_id)).toEqual([first.effect, item.effect, late.effect]);
    for (let n = 2; n < 50; n++) await moveIt({ at: at("10:03"), proposal: first.proposal, item: n });
    const many = (await waiting(at("10:06"))).data;
    expect([many.actions.length, many.more]).toEqual([50, true]);
  });

  it.each([
    ["is not approved", async () => moveIt({ state: "proposed" })],
    [
      "was ended",
      async () => {
        const { effect } = await moveIt();
        await end(effect, "withdrawn", at("10:01"));
      },
    ],
    [
      "was reported",
      async () => {
        const { effect } = await moveIt();
        await sql("update life.effect set state = 'uncertain', error_class = 'no_answer' where effect_id = $1", [
          effect,
        ]);
      },
    ],
    [
      "is for a calendar that may not be written any more",
      async () => {
        await moveIt();
        await run.allow(CALENDAR, false);
      },
    ],
  ])("leave out one that %s", async (_, given) => {
    await given();
    expect((await waiting(at("10:05"))).data).toEqual({ changes_from: null, actions: [], checks: [], more: false });
  });

  it("are for the writer of this function alone", async () => {
    await moveIt();
    expect(await waiting(at("10:05"), undefined, second.verifier)).toEqual({ outcome: "denied" });
    const other = await connectClient(db.admin, b, WRITES);
    expect((await waiting(at("10:05"), undefined, other)).data.actions).toEqual([]);
  });

  it("are asked for again directly before the write, and then only once in two minutes", async () => {
    const { effect } = await moveIt();
    await moveIt({ at: at("10:01") });
    await waiting(at("10:05"));
    const ids = async (time: string) => (await waiting(at(time), effect)).data.actions.map((x: Any) => x.effect_id);
    expect(await ids("10:06")).toEqual([effect]);
    expect(await ids("10:07")).toEqual([]);
    expect((await waiting(at("10:07"))).data.actions).toHaveLength(2);
    expect(await ids("10:08")).toEqual([effect]);
    expect((await waiting(at("10:08"), "effect-of-nobody")).data.actions).toEqual([]);
    await end(effect, "withdrawn", at("10:10"));
    expect(await ids("10:11")).toEqual([]);
  });

  it("say nothing about a change that concerns the health of somebody whom the client may not read", async () => {
    await approve({
      ...{ source: CALENDAR, action: "create", set: { title: "Appointment", ...hour(THU, "09:00") }, at: at("10:00") },
      marker: a.self,
    });
    expect((await waiting(at("10:05"))).data.actions).toHaveLength(1);
    await useWriter(blind, at("09:00"));
    expect((await waiting(at("10:05"), undefined, blind)).data).toEqual({
      ...{ changes_from: null, actions: [], checks: [], more: false },
    });
  });

  it("wait ten minutes after another client carried them out, and the checks do not", async () => {
    const { effect } = await moveIt();
    const asked = await moveIt();
    await sql("update life.effect set state = 'uncertain', error_class = 'no_answer' where effect_id = $1", [
      asked.effect,
    ]);
    await ask(asked.effect, at("10:02"));
    await useWriter(second.verifier, at("10:04"));
    const soon = (await waiting(at("10:13"), undefined, second.verifier)).data;
    expect(soon.actions).toEqual([]);
    same(soon.changes_from, at("10:14"));
    expect(soon.checks).toHaveLength(1);
    expect((await waiting(at("10:13"), effect, second.verifier)).data.actions).toEqual([]);
    const then = (await waiting(at("10:14"), effect, second.verifier)).data;
    expect([then.changes_from, then.actions.length]).toEqual([null, 1]);
  });

  it("keep who carried them out before, until when", async () => {
    const roles = () =>
      sql("select held_by, held_until from access.writer_role where account_id = $1 and function = 'effects'", [
        a.account,
      ]);
    expect((await roles())[0]).toEqual({ held_by: null, held_until: null });
    await sql("update access.writer_role set client_grant_id = $2 where account_id = $1 and function = 'effects'", [
      a.account,
      second.id,
    ]);
    const [moved] = await roles();
    expect(moved.held_by).not.toBeNull();
    expect(moved.held_until).not.toBeNull();
    await sql("update access.writer_role set row_version = row_version + 1 where account_id = $1", [a.account]);
    expect((await roles())[0]).toEqual(moved);
  });

  it("bring a check that a person asked for, also when nothing may be written any more", async () => {
    const { effect } = await moveIt();
    await sql("update life.effect set state = 'uncertain', error_class = 'no_answer' where effect_id = $1", [effect]);
    await ask(effect, at("10:30"));
    await run.allow(CALENDAR, false);
    const { data } = await waiting(at("10:35"));
    expect(data.actions).toEqual([]);
    expect(data.checks).toHaveLength(1);
    expect(data.checks[0]).toMatchObject({ effect_id: effect, check: 1, action: "change", entry: { entry_ref: "a" } });
    same(data.checks[0].asked_at, at("10:30"));
    expect((await waiting(at("10:35"), effect)).data.checks).toEqual([]);
    expect((await waiting("2027-05-12T10:31:00-04:00")).data.checks).toEqual([]);
  });
});

describe("the report of an attempt", () => {
  it("is verified when the readback shows what was approved", async () => {
    const { effect, target: id } = await moveIt();
    const answer = await attempt(effect, "written", at("10:07"), {
      ...{ before: read("10:05", before()), readback: read("10:06", after()) },
    });
    expect(answer).toMatchObject({
      outcome: "committed",
      data: { effect_id: effect, state: "verified", error_class: null, ended: false },
    });
    const stored = await row(effect);
    expect(stored).toMatchObject({ state: "verified", wrote: true, error_class: null, late_open: false });
    expect(stored.receipt_id).toBe(answer.data.receipt_id);
    expect(stored.before_state).toMatchObject({ present: true, start: hour(WED, "10:00").start });
    expect(stored.provider_readback).toMatchObject({ present: true, start: hour(WED, "11:00").start });
    same(stored.read_at.toISOString(), at("10:06"));
    const t = await target(id);
    expect(t.last_reading).toMatchObject({ present: true, title: "Entry a", start: hour(WED, "11:00").start });
    same(t.last_read_at.toISOString(), at("10:06"));
    expect(await history(effect)).toEqual([{ action: "report_effect", outcome: "committed", reason_code: "written" }]);
    expect((await waiting(at("10:20"))).data.actions).toEqual([]);
  });

  it("decides by the reading and not by the word of the operator", async () => {
    const one = await moveIt();
    await attempt(one.effect, "refused", at("10:07"), { why: "provider_refused", readback: read("10:06", after()) });
    expect((await row(one.effect)).state).toBe("verified");
    const two = await moveIt();
    await attempt(two.effect, "written", at("10:07"), { readback: read("10:06", before()) });
    expect(await row(two.effect)).toMatchObject({ state: "uncertain", error_class: "not_confirmed" });
    const three = await moveIt();
    await attempt(three.effect, "written", at("10:07"), { readback: read("10:06", entry("a", WED, "15:00")) });
    expect(await row(three.effect)).toMatchObject({ state: "failed", error_class: "target_changed" });
    const four = await moveIt();
    await attempt(four.effect, "written", at("10:07"), { readback: read("10:06", "gone") });
    expect(await row(four.effect)).toMatchObject({ state: "failed", error_class: "target_changed" });
  });

  it.each([
    ["no readback", null, "not_confirmed"],
    ["a readback without its time", { read_at: null, found: entry("a", WED, "11:00") }, "not_confirmed"],
    ["a readback from before the approval", { read_at: at("09:57"), found: entry("a", WED, "11:00") }, "not_confirmed"],
  ])("with %s is not verified", async (_, readback, error) => {
    const { effect, target: id } = await moveIt();
    const was = await target(id);
    const { data } = await attempt(effect, "written", at("10:07"), { readback });
    expect(data).toMatchObject({ state: "uncertain", error_class: error });
    expect((await target(id)).last_reading).toEqual(was.last_reading);
  });

  it("takes a reading of up to two minutes before the approval as one of that moment, and none of the future", async () => {
    const { effect } = await moveIt();
    await attempt(effect, "already_there", at("10:07"), { before: read("09:58", after()) });
    const stored = await row(effect);
    expect(stored).toMatchObject({ state: "verified", wrote: false });
    same(stored.read_at.toISOString(), at("10:00"));
    const two = await moveIt();
    expect(await attempt(two.effect, "written", at("10:07"), { readback: read("10:20", after()) })).toEqual({
      outcome: "invalid",
      issues: [{ path: ["report", "readback", "read_at"], reason: "issue.out_of_range" }],
    });
  });

  it.each([
    ["refused", "no_permission", "failed", "no_permission"],
    ["not_possible", "not_supported", "hold", "not_supported"],
    ["no_answer", null, "uncertain", "no_answer"],
    ["different", null, "failed", "target_changed"],
  ])("that says %s ends as it says", async (did, why, state, error) => {
    const { effect } = await moveIt();
    const { data } = await attempt(effect, did, at("10:07"), { why });
    expect(data).toMatchObject({ state, error_class: error });
    expect((await row(effect)).wrote).toBeNull();
  });

  it("needs the reason of a provider that refused", async () => {
    const { effect } = await moveIt();
    for (const did of ["refused", "not_possible"])
      expect(await attempt(effect, did, at("10:07"))).toEqual({
        outcome: "invalid",
        issues: [{ path: ["report", "why"], reason: "issue.missing" }],
      });
    expect((await row(effect)).state).toBe("prepared");
  });

  it("is final once it is verified, and a later failure stands only in the history", async () => {
    const { effect } = await moveIt();
    await attempt(effect, "written", at("10:07"), { readback: read("10:06", after()) });
    const was = await row(effect);
    const { data } = await attempt(effect, "different", at("10:30"), { before: read("10:29", before()) });
    expect(data).toMatchObject({ state: "verified", error_class: null });
    expect(await row(effect)).toEqual(was);
    expect((await history(effect)).map((x) => x.reason_code)).toEqual(["written", "different"]);
  });

  it("gives way to one with a later reading, and always to one that shows the change", async () => {
    const { effect } = await moveIt();
    await attempt(effect, "different", at("10:10"), { before: read("10:09", entry("a", WED, "15:00")) });
    await attempt(effect, "written", at("10:11"), { readback: read("10:05", before()) }, second.verifier);
    expect(await row(effect)).toMatchObject({ state: "failed", error_class: "target_changed", wrote: true });
    await attempt(effect, "no_answer", at("10:12"));
    expect((await row(effect)).state).toBe("failed");
    await attempt(effect, "written", at("10:13"), { readback: read("10:12", before()) });
    expect(await row(effect)).toMatchObject({ state: "uncertain", error_class: "not_confirmed" });
    await attempt(effect, "written", at("10:14"), { readback: read("10:08", after()) }, second.verifier);
    expect((await row(effect)).state).toBe("verified");
  });

  it("comes from every client of the account, and from no other account", async () => {
    const { effect } = await moveIt({ marker: null });
    const other = await connectClient(db.admin, b, WRITES);
    const readback = read("10:06", after());
    expect(await attempt(effect, "written", at("10:07"), { readback }, other)).toEqual({ outcome: "not_found" });
    for (const unknown of [randomUUID(), "effect-of-nobody"])
      expect(await attempt(unknown, "written", at("10:07"), { readback })).toEqual({ outcome: "not_found" });
    expect((await attempt(effect, "written", at("10:07"), { readback }, blind)).data.state).toBe("verified");
  });

  it("belongs to the account of the source, and no other member gets or reports it", async () => {
    const { effect } = await moveIt();
    const member = db.seed.actors["U-A2"] as Actor;
    const owner = (id: string) =>
      sql("update source.connection set owner_account_id = $2 where connection_id = $1", [
        idOf(a.tenant, CALENDAR),
        id,
      ]);
    await owner(member.account);
    try {
      expect((await waiting(at("10:05"))).data.actions).toEqual([]);
      const readback = read("10:06", after());
      expect(await attempt(effect, "written", at("10:07"), { readback })).toEqual({ outcome: "not_found" });
    } finally {
      await owner(a.account);
    }
    expect(await row(effect)).toMatchObject({ state: "prepared", provider_readback: null });
  });

  it.each(["written", "no_answer"])("is not judged by what stood there before a write: %s", async (did) => {
    const { effect, target: id } = await moveIt();
    await attempt(effect, did, at("10:07"), { before: read("10:06", entry("a", WED, "15:00")) });
    expect(await row(effect)).toMatchObject({
      ...{ state: "uncertain", error_class: did === "written" ? "not_confirmed" : "no_answer" },
      ...{ provider_readback: null, read_at: null, before_state: { start: hour(WED, "15:00").start } },
    });
    expect((await target(id)).last_reading.start).toBe(hour(WED, "10:00").start);
  });

  it("stores nothing that lies in another calendar, or that is about another entry", async () => {
    const { effect } = await moveIt();
    const readback = read("10:06", after());
    const issue = (path: string[], reason: string) => ({ outcome: "invalid", issues: [{ path, reason }] });
    expect(await attempt(effect, "written", at("10:07"), { readback, list: "other" })).toEqual(
      issue(["list_ref"], "issue.other_list"),
    );
    expect(
      await attempt(effect, "written", at("10:07"), { readback: read("10:06", entry("z", WED, "11:00")) }),
    ).toEqual(issue(["report", "readback", "found"], "issue.not_allowed"));
    expect(await attempt(effect, "written", at("10:07"), { before: read("10:06", task("a", WED)) })).toEqual(
      issue(["report", "before", "found"], "issue.not_allowed"),
    );
    const zone = after({ time: { start: at("11:00", WED), end: at("12:00", WED), zone: "Mars/Base" } });
    expect(await attempt(effect, "written", at("10:07"), { readback: read("10:06", zone) })).toEqual(
      issue(["report", "readback", "found", "time", "zone"], "issue.bad_format"),
    );
    expect(await row(effect)).toMatchObject({ state: "prepared", provider_readback: null });
  });

  it("is answered again for the same key, and refused for another content", async () => {
    const { effect } = await moveIt();
    const key = randomUUID();
    const first = await attempt(effect, "no_answer", at("10:07"), {}, by(), key);
    expect(await attempt(effect, "no_answer", at("10:08"), {}, by(), key)).toEqual({ ...first, outcome: "replay" });
    expect(await attempt(effect, "written", at("10:08"), {}, by(), key)).toEqual({ outcome: "conflict_key" });
  });

  it("leaves a receipt with every person of the record, also for a client that may not read it", async () => {
    const both = [a.self, db.seed.subjects["U-A2"] as string].sort();
    for (const client of [by(), blind]) {
      const { effect, target: id } = await moveIt({ marker: a.self });
      await sql(
        "update life.external_target set health_subject_id = $2, health_also = $3 where external_target_id = $1",
        [...[id, both[0], [both[1]]]],
      );
      const key = randomUUID();
      const first = await attempt(effect, "no_answer", at("10:07"), {}, client, key);
      expect(first).toMatchObject({ outcome: "committed", data: { state: "uncertain" } });
      expect(
        await sql("select health_subject_id, health_also from ops.receipt where receipt_id = $1", [
          first.data.receipt_id,
        ]),
      ).toEqual([{ health_subject_id: both[0], health_also: [both[1]] }]);
      expect(await attempt(effect, "no_answer", at("10:08"), {}, client, key)).toEqual({ ...first, outcome: "replay" });
      expect(await attempt(effect, "written", at("10:08"), {}, client, key)).toEqual({ outcome: "conflict_key" });
    }
  });
});

describe("what a report changes at the entry", () => {
  const list = (entries: Entry[], hour: string, day = MON) => calendar.list(day, entries, { hour });
  const event = async (ref: string) => (await held(db.admin)).find((x) => x.entry_ref === ref);

  it("leaves a field that somebody else changed to the next list, which the event then follows", async () => {
    const { effect } = await moveIt();
    await attempt(effect, "written", at("10:07"), { readback: read("10:06", after({ place: "Room 4" })) });
    await list([after({ place: "Room 4" })], "21");
    expect((await event("a")).fields.place).toBe("Room 4");
  });

  it("shows at once what the provider has instead of the value of the change, for an attempt and for a check", async () => {
    const other = entry("a", WED, "15:00", { place: "Room 4" });
    const shown = { start: hour(WED, "15:00").start, end: hour(WED, "15:00").end, place: null };
    const one = await moveIt();
    await attempt(one.effect, "different", at("10:07"), { before: read("10:06", other) });
    expect((await row(one.effect)).provider_readback).toMatchObject({ place: "Room 4" });
    expect((await target(one.target)).last_reading).toMatchObject(shown);
    await run.empty();
    await list([before()], "11");
    const two = await moveIt({ at: at("12:00") });
    await attempt(two.effect, "no_answer", at("12:07"));
    await ask(two.effect, at("13:00"));
    await checked(two.effect, 1, "different", at("13:05"), read("13:04", other));
    expect(await row(two.effect)).toMatchObject({ state: "failed", error_class: "target_changed" });
    expect((await target(two.target)).last_reading).toMatchObject(shown);
  });

  it("does not put an older reading over that of a later list", async () => {
    const { effect, target: id } = await moveIt();
    await list([entry("a", WED, "16:00")], "21");
    await attempt(effect, "written", at("21:30"), { readback: read("10:06", after()) });
    expect((await row(effect)).state).toBe("verified");
    const t = await target(id);
    expect(t.last_reading.start).toBe(hour(WED, "16:00").start);
    same(t.last_read_at.toISOString(), at("21:05"));
  });

  it("binds no entry that differs from the new one, and no entry to a change that was ended", async () => {
    const set = { title: "Dentist", ...hour(THU, "09:00") };
    const one = await approve({ source: CALENDAR, action: "create", set, at: at("10:00") });
    const similar = entry("n", THU, "15:00", { title: "Dentist" });
    await attempt(one.effect, "different", at("10:07"), { before: read("10:06", similar) });
    expect((await row(one.effect)).state).toBe("failed");
    expect(await target(one.target)).toMatchObject({ provider_object_ref: null, entry_ref: null });
    const two = await approve({ source: CALENDAR, action: "create", set, at: at("10:10") });
    await end(two.effect, "withdrawn", at("10:20"));
    await list([before(), entry("m", THU, "09:00", { title: "Dentist" })], "21");
    expect(await target(two.target)).toMatchObject({ provider_object_ref: null, entry_ref: null });
    expect((await event("m")).title).toBe("Dentist");
    // A late report says that the change was written. The entry stays with the event that the list gave it to.
    const made = entry("m", THU, "09:00", { title: "Dentist" });
    const late = await attempt(two.effect, "written", at("21:30"), { readback: read("21:20", made) });
    expect(late).toMatchObject({ outcome: "committed", data: { state: "verified", ended: true } });
    expect(await row(two.effect)).toMatchObject({ late_open: true });
    expect(await target(two.target)).toMatchObject({ provider_object_ref: null, entry_ref: null });
    expect((await held(db.admin)).filter((x) => x.entry_ref === "m")).toHaveLength(1);
  });

  it("binds a new entry to its event, so that the next list finds it there and does not double it", async () => {
    const set = { title: "Dentist", ...hour(THU, "09:00") };
    const { effect, target: id } = await approve({ source: CALENDAR, action: "create", set, at: at("10:00") });
    const made = entry("n", THU, "09:00", { title: "Dentist" });
    expect((await attempt(effect, "written", at("10:07"), { readback: read("10:06", made) })).data.state).toBe(
      "verified",
    );
    expect(await target(id)).toMatchObject({ provider_object_ref: "n", entry_ref: "n", series_ref: null });
    await list([before(), made], "21");
    expect(await held(db.admin)).toHaveLength(2);
    expect((await event("n")).fields.availability).toBe("busy");
    await list([before()], "09", "2027-04-13");
    const { data } = await calendar.list("2027-04-13", [before()], { hour: "21", kind: "near" });
    expect(data.missing.entries.map((x: Any) => x.entry_ref)).toEqual(["n"]);
  });

  it("finds the entry of a create whose report was lost, and binds it then", async () => {
    const set = { title: "Dentist", ...hour(THU, "09:00") };
    const { effect, target: id } = await approve({ source: CALENDAR, action: "create", set, at: at("10:00") });
    const made = entry("n", THU, "09:00", { title: "Dentist" });
    await attempt(effect, "no_answer", at("10:07"));
    await ask(effect, at("11:00"));
    await checked(effect, 1, "present", at("11:05"), read("11:04", made));
    expect((await row(effect)).state).toBe("verified");
    expect((await target(id)).entry_ref).toBe("n");
  });

  it("keeps a new entry that the list read first in one event", async () => {
    const set = { title: "Dentist", ...hour(THU, "09:00") };
    const { effect, target: id } = await approve({ source: CALENDAR, action: "create", set, at: at("10:00") });
    const made = entry("n", THU, "09:00", { title: "Dentist" });
    await list([before(), made], "21");
    expect(await target(id)).toMatchObject({ entry_ref: "n" });
    await attempt(effect, "already_there", "2027-04-12T21:30:00-04:00", {
      before: { read_at: at("21:20"), found: made },
    });
    expect(await row(effect)).toMatchObject({ state: "verified", wrote: false });
    expect(await held(db.admin)).toHaveLength(2);
  });

  it("takes an entry under another word into the event of the approved change", async () => {
    // The event has the words of the person, and the calendar gets the neutral word.
    const set = { title: "Appointment", ...hour(THU, "09:00") };
    const { effect } = await approve({ source: CALENDAR, action: "create", set, at: at("10:00"), marker: a.self });
    await sql("update life.event_version set title = 'Heart clinic' where title = 'Appointment'");
    const made = entry("n", THU, "09:00", { title: "Appointment" });
    expect((await list([before(), made], "21")).data).toMatchObject({ new: 0, held: [] });
    await attempt(effect, "already_there", at("21:30"), { before: read("21:20", made) });
    expect((await row(effect)).state).toBe("verified");
    expect((await held(db.admin)).map((x) => x.title)).toEqual(["Entry a", "Heart clinic"]);
  });

  it("leaves an entry to the report when the reader of the calendar may not see the event", async () => {
    const set = { title: "Appointment", ...hour(THU, "09:00") };
    const { effect, target: id } = await approve({
      ...{ source: CALENDAR, action: "create", set, at: at("10:00"), marker: a.self },
    });
    const made = entry("n", THU, "09:00", { title: "Appointment" });
    await sql(
      `update access.writer_role w set client_grant_id = t.client_grant_id from access.client_token t
       where t.verifier = $1 and w.account_id = $2 and w.function = 'mail_slot'`,
      [blind, a.account],
    );
    const { data } = await calendar.list(MON, [before(), made], { hour: "21" }, blind);
    expect(data).toMatchObject({ new: 0, same: 2, held: [] });
    same(data.verified_through, at("21:05"));
    expect(await target(id)).toMatchObject({ entry_ref: null, provider_object_ref: null });
    await attempt(effect, "already_there", at("21:30"), { before: read("21:20", made) });
    expect((await row(effect)).state).toBe("verified");
    expect(await target(id)).toMatchObject({ entry_ref: "n" });
    expect(await held(db.admin)).toHaveLength(2);
  });

  it("lets the next list decide about an entry that was gone when a change was tried", async () => {
    const { effect } = await moveIt();
    await attempt(effect, "different", at("10:07"), { before: read("10:06", "gone") });
    expect(await row(effect)).toMatchObject({
      state: "failed",
      error_class: "target_changed",
      provider_readback: { present: false },
    });
    expect((await event("a")).state).toBe("confirmed");
    const { missing } = (await list([entry("b", THU)], "21")).data;
    expect(missing.entries.map((x: Any) => x.entry_ref)).toEqual(["a"]);
    await calendar.check(MON, "21", [calendar.ask(missing.entries[0], "gone")]);
    // The change itself still names the event, so the event stays and the difference is shown.
    expect((await event("a")).last_reading.present).toBe(false);
  });

  it("notes a cancellation", async () => {
    const one = await moveIt({ action: "cancel", set: {} });
    await attempt(one.effect, "written", at("10:07"), { readback: read("10:06", "gone") });
    expect((await row(one.effect)).state).toBe("verified");
    expect((await target(one.target)).last_reading).toMatchObject({ present: false, title: "Entry a" });
    const two = await moveIt({ action: "cancel", set: {} });
    await attempt(two.effect, "written", at("10:09"), { readback: read("10:08", before({ status: "cancelled" })) });
    expect((await row(two.effect)).state).toBe("verified");
    const three = await moveIt({ action: "cancel", set: {} });
    await attempt(three.effect, "written", at("10:11"), { readback: read("10:10", before()) });
    expect(await row(three.effect)).toMatchObject({ state: "uncertain", error_class: "not_confirmed" });
  });

  it("knows an occurrence by its series and its date, and no other one", async () => {
    await calendar.list(MON, [entry("a", WED), occurrence("s", THU)], { hour: "21" });
    const moved = (pattern: string) => occurrence("s", pattern, THU, "11:00", { entry_ref: "renamed" });
    const { effect, target: id } = await approve({
      ...{ source: CALENDAR, ref: `s.${THU}`, action: "change", scope: "one", at: at("21:30") },
      ...{ set: hour(THU, "11:00"), expect: { title: "Series s", ...hour(THU, "10:00") } },
      occurrence: { on: THU, time: null, repeats: true },
    });
    expect(
      await attempt(effect, "written", at("21:40"), { readback: read("21:35", moved("2027-04-22")) }),
    ).toMatchObject({
      outcome: "invalid",
    });
    await attempt(effect, "written", at("21:40"), { readback: read("21:35", moved(THU)) });
    expect((await row(effect)).state).toBe("verified");
    expect(await target(id)).toMatchObject({ series_ref: "s", on: THU, entry_ref: "renamed" });
  });

  it("moves the occurrence with a whole series, and takes the times of no other occurrence", async () => {
    const FRI = "2027-04-16";
    await calendar.list(MON, [entry("a", WED), occurrence("s", THU)], { hour: "21" });
    const { effect, target: id } = await approve({
      ...{ source: CALENDAR, ref: `s.${THU}`, action: "change", scope: "series", at: at("21:30") },
      ...{ set: hour(FRI, "11:00"), expect: { title: "Series s", ...hour(THU, "10:00") } },
      occurrence: { on: THU, time: null, repeats: true },
    });
    const late = occurrence("s", "2027-04-23", "2027-04-23", "11:00");
    await attempt(effect, "written", at("21:40"), { readback: read("21:35", late) });
    expect(await row(effect)).toMatchObject({ state: "failed", error_class: "target_changed" });
    expect(await target(id)).toMatchObject({ on: THU, entry_ref: `s.${THU}` });
    same((await target(id)).last_reading.start, at("10:00", THU));
    const main = entry("s", FRI, "11:00", { title: "Series s" });
    await attempt(effect, "written", at("21:42"), { readback: read("21:41", main) });
    expect((await row(effect)).state).toBe("verified");
    expect(await target(id)).toMatchObject({ on: THU, entry_ref: `s.${THU}`, provider_object_ref: "s" });
    const two = await approve({
      ...{ source: CALENDAR, ref: `s.${THU}`, action: "change", scope: "series", at: at("21:50") },
      ...{ set: hour(FRI, "12:00"), expect: {}, occurrence: { on: THU, time: null, repeats: true } },
    });
    await attempt(two.effect, "written", at("21:55"), {
      readback: read("21:54", occurrence("s", FRI, FRI, "12:00")),
    });
    expect((await row(two.effect)).state).toBe("verified");
    expect(await target(id)).toMatchObject({ on: FRI, entry_ref: `s.${FRI}`, series_ref: "s" });
  });

  it("does not store new words about health at an entry without a marker", async () => {
    const { effect, target: id } = await moveIt();
    const found = after({ title: "Heart clinic", place: "Hospital", about_health: "yes" });
    await attempt(effect, "written", at("10:07"), { readback: read("10:06", found) });
    const stored = JSON.stringify([await row(effect), await target(id)]);
    expect(stored).not.toMatch(/Heart|Hospital/);
    expect((await row(effect)).state).toBe("verified");
  });

  it("does not store them from the present date of a completed task either", async () => {
    const on = { on: WED, time: "09:30", repeats: true };
    const one = await approve({ source: TASKS, ref: "w", action: "complete", at: at("10:00"), occurrence: on });
    const now = weekly("w", "2027-04-21", "09:30", { title: "Heart clinic", about_health: "yes" });
    const found = read("10:06", { completed_at: at("10:05"), now });
    await attempt(one.effect, "no_answer", at("10:07"), { list: refs.tasks, before: found });
    await ask(one.effect, at("10:08"));
    await checked(one.effect, 1, "present", at("10:10"), { ...found, read_at: at("10:09") }, refs.tasks);
    const stored = JSON.stringify([await row(one.effect), await target(one.target), await check(one.effect)]);
    expect(stored).not.toMatch(/Heart/);
    expect((await row(one.effect)).state).toBe("verified");
  });
});

describe("the report about a task", () => {
  const report = (effect: string, did: string, time: string, more: object) =>
    attempt(effect, did, at(time), { list: refs.tasks, ...more });
  const on = { on: WED, time: "09:30", repeats: true };
  const item = async (ref: string) => (await heldTasks(db.admin)).filter((x) => x.ref === ref);

  it("is verified for a completed one by the record of the provider about this occurrence", async () => {
    const one = await approve({ source: TASKS, ref: "w", action: "complete", at: at("10:00"), occurrence: on });
    const open = { completed_at: at("10:05"), now: weekly("w", WED, "09:30") };
    await report(one.effect, "written", "10:07", { readback: read("10:06", open) });
    expect(await row(one.effect)).toMatchObject({ state: "uncertain", error_class: "not_confirmed" });
    await report(one.effect, "written", "10:09", {
      readback: read("10:08", { completed_at: at("10:05"), now: weekly("w", "2027-04-21", "09:30") }),
    });
    expect((await row(one.effect)).state).toBe("verified");
    expect((await target(one.target)).last_reading).toMatchObject({ present: false });
  });

  it("tells a completed task without a repetition from one that is still open or was changed", async () => {
    const expected = { title: "Task t", day: WED, time: null };
    const open = (change: Record<string, unknown> = {}) => task("t", WED, null, change);
    const states: Any[] = [];
    for (const found of [
      open(),
      open({ title: "Another" }),
      task("t", THU),
      { completed_at: at("10:05"), now: null },
    ]) {
      const { effect } = await approve({
        ...{ source: TASKS, ref: "t", action: "complete", expect: expected, at: at("10:00") },
      });
      await report(effect, "written", "10:07", { readback: read("10:06", found) });
      const { state, error_class } = await row(effect);
      states.push([state, error_class]);
    }
    expect(states).toEqual([
      ["uncertain", "not_confirmed"],
      ["failed", "target_changed"],
      ["failed", "target_changed"],
      ["verified", null],
    ]);
  });

  it("is not verified for a completed one that is only gone, still open, or at a later date", async () => {
    const complete = () => approve({ source: TASKS, ref: "w", action: "complete", at: at("10:00"), occurrence: on });
    const states: Any[] = [];
    for (const found of ["gone", weekly("w", WED, "09:30"), weekly("w", "2027-04-21", "09:30")]) {
      const { effect } = await complete();
      await report(effect, "written", "10:07", { readback: read("10:06", found) });
      const { state, error_class } = await row(effect);
      states.push([state, error_class]);
    }
    expect(states).toEqual([
      ["failed", "target_changed"],
      ["uncertain", "not_confirmed"],
      ["failed", "target_changed"],
    ]);
  });

  it("gives the occurrence of a task that repeats its new date and time", async () => {
    const { effect, target: id } = await approve({
      ...{ source: TASKS, ref: "w", action: "change", at: at("10:00"), occurrence: on },
      ...{ set: { day: THU, time: null }, expect: { title: "Task w", day: WED, time: "09:30" } },
    });
    await report(effect, "written", "10:07", { readback: read("10:06", weekly("w", THU)) });
    expect((await row(effect)).state).toBe("verified");
    expect(await target(id)).toMatchObject({ on: THU, time: null });
    await tasks.list(MON, [task("t", WED), weekly("w", THU)], { hour: "22" });
    expect(await item("w")).toHaveLength(1);
  });

  it("compares two times as instants, and a day alone as a day", async () => {
    const at0930 = { day: WED, time: "09:30", zone: "America/Toronto" };
    const one = await approve({
      source: TASKS,
      ref: "t",
      action: "change",
      at: at("10:00"),
      set: at0930,
      expect: { day: WED },
    });
    const other = task("t", WED, "06:30", { due: { day: WED, time: "06:30", zone: "America/Vancouver" } });
    await report(one.effect, "written", "10:07", { readback: read("10:06", other) });
    expect((await row(one.effect)).state).toBe("verified");
    const two = await approve({
      source: TASKS,
      ref: "t",
      action: "change",
      at: at("10:00"),
      set: { day: THU },
      expect: { day: WED },
    });
    await report(two.effect, "written", "10:07", { readback: read("10:06", task("t", THU, "08:00")) });
    expect((await row(two.effect)).state).toBe("verified");
  });

  it("binds a new one, and the next list finds it there", async () => {
    const event = (
      await sql(
        "insert into life.event (tenant_id, domain, kind, state) values ($1, 'personal', 'item', 'confirmed') returning event_id",
        [a.tenant],
      )
    )[0].event_id;
    await sql(
      "insert into life.event_version (tenant_id, event_id, version_no, title, state, change_key, actor, actor_kind) values ($1, $2, 1, 'Buy milk', 'confirmed', 'event.created', $3, 'user')",
      [a.tenant, event, a.account],
    );
    await sql(
      "insert into life.obligation (tenant_id, domain, kind, title, state, due_on, event_id) values ($1, 'personal', 'task', 'Buy milk', 'open', $2, $3)",
      [a.tenant, THU, event],
    );
    const { effect, target: id } = await approve({
      source: TASKS,
      action: "create",
      event,
      at: at("10:00"),
      set: { title: "Milk", day: THU, time: null },
    });
    const made = task("m", THU, null, { title: "Milk" });
    const both = [task("t", WED), weekly("w", WED, "09:30"), made];
    expect((await tasks.list(MON, both, { hour: "22" })).data).toMatchObject({ new: 0 });
    await report(effect, "already_there", "22:30", { before: read("22:29", made) });
    expect((await row(effect)).state).toBe("verified");
    expect(await target(id)).toMatchObject({ provider_object_ref: "m", entry_ref: "m" });
    await tasks.list("2027-04-13", both);
    expect(await item("m")).toHaveLength(1);
  });
});

describe("the answer to a check", () => {
  const uncertain = async () => {
    const made = await moveIt();
    await attempt(made.effect, "no_answer", at("10:07"));
    await ask(made.effect, at("10:30"));
    return made;
  };
  it("verifies, fails or leaves the attempt as it is", async () => {
    const one = await uncertain();
    await checked(one.effect, 1, "present", at("10:35"), read("10:34", after()));
    expect((await row(one.effect)).state).toBe("verified");
    expect(await check(one.effect)).toMatchObject({ outcome: "present", readback: { present: true } });
    const two = await uncertain();
    await checked(two.effect, 1, "different", at("10:35"), read("10:34", entry("a", WED, "15:00")));
    expect(await row(two.effect)).toMatchObject({ state: "failed", error_class: "target_changed" });
    const three = await uncertain();
    await checked(three.effect, 1, "absent", at("10:35"), read("10:34", before()));
    expect(await row(three.effect)).toMatchObject({ state: "uncertain", error_class: "no_answer" });
    expect(await check(three.effect)).toMatchObject({ outcome: "absent" });
    expect((await waiting(at("10:40"))).data.checks).toEqual([]);
  });

  it("counts as not available without a reading that was made after the question", async () => {
    for (const readback of [null, { read_at: null, found: before() }, read("10:20", before())]) {
      const { effect } = await uncertain();
      await checked(effect, 1, "absent", at("10:35"), readback);
      expect((await check(effect)).outcome).toBe("unavailable");
    }
  });

  it("is refused for a question that nobody asked, and changes nothing the second time", async () => {
    const { effect } = await uncertain();
    expect(await checked(effect, 2, "absent", at("10:35"), read("10:34", before()))).toEqual({
      outcome: "invalid",
      issues: [{ path: ["report", "check"], reason: "issue.not_allowed" }],
    });
    await checked(effect, 1, "absent", at("10:35"), read("10:34", before()));
    await checked(effect, 1, "different", at("10:37"), read("10:36", entry("a", WED, "15:00")));
    expect((await check(effect)).outcome).toBe("absent");
  });

  it("finds a withdrawn change that was written all the same", async () => {
    const { effect } = await moveIt();
    await end(effect, "withdrawn", at("10:05"));
    await ask(effect, at("10:05"));
    expect((await waiting(at("10:06"))).data.checks).toHaveLength(1);
    await checked(effect, 1, "unavailable", at("10:07"));
    expect((await waiting(at("10:08"))).data.checks).toHaveLength(1);
    const { data } = await checked(effect, 1, "present", at("10:12"), read("10:11", after()));
    expect(data).toMatchObject({ state: "verified", ended: true });
    expect(await row(effect)).toMatchObject({ state: "verified", late_open: true });
  });

  it("leaves a withdrawn change that was not written as it is", async () => {
    const { effect } = await moveIt();
    await end(effect, "withdrawn", at("10:05"));
    await ask(effect, at("10:05"));
    await checked(effect, 1, "absent", at("10:12"), read("10:11", before()));
    expect(await row(effect)).toMatchObject({ state: "prepared", late_open: false });
    expect((await waiting(at("10:13"))).data.checks).toEqual([]);
  });
});

describe("a report after the change was ended", () => {
  it.each([
    ["written", read("10:06", after()), "verified", true],
    ["no_answer", null, "uncertain", true],
    ["different", read("10:06", entry("a", WED, "15:00")), "failed", false],
  ])("that says %s is stored, and the receipt says ended", async (did, readback, state, open) => {
    const { effect } = await moveIt();
    await end(effect, "withdrawn", at("10:04"));
    const { data } = await attempt(effect, did, at("10:07"), { readback });
    expect(data).toMatchObject({ state, ended: true });
    expect(await row(effect)).toMatchObject({ state, late_open: open });
  });

  it("closes the question when the provider does not hold it after all", async () => {
    const { effect } = await moveIt();
    await end(effect, "withdrawn", at("10:04"));
    await attempt(effect, "no_answer", at("10:07"));
    await ask(effect, at("10:30"));
    await checked(effect, 1, "absent", at("10:35"), read("10:34", before()));
    expect(await row(effect)).toMatchObject({ state: "uncertain", late_open: false });
  });
});

describe("whether an operator would carry it out", () => {
  const available = (persons: string[] = [], source = CALENDAR): Promise<Any> =>
    asPrincipal(db.app, ["user", a.session, "rest:listSources"], async () => {
      const values = [idOf(a.tenant, source), persons];
      return (await db.app.query("select life.operator_available($1, $2) as answer", values)).rows[0].answer;
    });

  it("says yes, or the first reason why not", async () => {
    expect(await available()).toEqual({ available: true, reason: null });
    expect(await available([a.self])).toEqual({ available: true, reason: null });
    await run.allow(CALENDAR, false);
    expect(await available()).toEqual({ available: false, reason: "target_not_allowed" });
    await useWriter(blind, at("09:00"));
    expect(await available([a.self])).toEqual({ available: false, reason: "no_health_right" });
    await sql("update access.client_token set revoked_at = now() where verifier = $1", [blind]);
    expect(await available([a.self])).toEqual({ available: false, reason: "client_paused" });
    await sql("update access.client_token set revoked_at = null where verifier = $1", [blind]);
    await sql("update access.writer_role set client_grant_id = null where account_id = $1 and function = 'effects'", [
      a.account,
    ]);
    expect(await available([a.self])).toEqual({ available: false, reason: "no_writer" });
  });
});
