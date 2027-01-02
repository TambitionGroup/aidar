// XO-05: a simulated operator carries out approved changes of a simulated calendar and a simulated task list against the
// Worker, and it is broken where a real one can break (Data Design 09, Carrying out an approved change; External Operator
// Contracts 04, R4). The approvals are written as the decision routes write them. Nothing here is evidence about a real
// calendar, task list, AI client or unattended run.
import { effectRun, idOf, seedSources } from "@aidar/db/testing";
import type { SimulatedEntry } from "@aidar/simulators/calendar";
import { runEffects } from "@aidar/simulators/effects";
import { createMailbox, runSlot, type Tools } from "@aidar/simulators/operator";
import type { SimulatedTask } from "@aidar/simulators/tasks";
import { beforeEach, describe, expect, it } from "vitest";
import { connect } from "./mcp-client.ts";
import { AiClient, Browser, placeOf, useStack } from "./stack.ts";

const stack = useStack("api_effects_run");
const ZONE = "America/Toronto";
const at = (time: string, day = "2027-02-12") => `${day}T${time}:00-05:00`;
const MON = "2027-02-15";
// biome-ignore lint/suspicious/noExplicitAny: an answer is read freely after the client has validated it.
type Any = any;
type Call = { name: string; args: Any; answer: Any };

const hour = (time: string, day = MON) => ({
  ...{ start: at(time, day), end: new Date(Date.parse(at(time, day)) + 3_600_000).toISOString(), zone: ZONE },
});
const entry = (ref: string, time = "10:00", change: object = {}): SimulatedEntry => ({
  ...{ entry_ref: ref, series_ref: null, original_start: null, title: `Entry ${ref}`, place: null },
  ...{ time: hour(time), status: "confirmed", availability: "busy", response: "own" },
  ...{ organized_by_other: false, other_people: false, about_health: "no", link: null, ...change },
});
const task = (ref: string, day = MON, change: object = {}): SimulatedTask => ({
  ...{ task_ref: ref, title: `Task ${ref}`, due: { day, time: null, zone: null }, repeats: null },
  ...{ about_health: "no", link: null, ...change },
});

async function household(scopes = ["aidar.context", "aidar.events.write", "aidar.effects"]) {
  stack.neon.setClock(at("08:10"));
  const browser = new Browser(stack.worker);
  await browser.signIn(stack);
  const place = await placeOf(browser);
  await stack.admin.query("update access.tenant set zone = $2 where tenant_id = $1", [place.tenant, ZONE]);
  await seedSources(stack.admin, { "WS-A": place, "WS-B": place }, at("07:00"));
  const source = { calendar: "SRC-A-CAL", tasks: "SRC-A-TASKS" };
  await stack.admin.query(
    `insert into source.coverage (tenant_id, connection_id, folder_class, mode, slot_times, slots_from)
     values ($1, $2, 'tasks', 'slot', '{08:00,22:00}', $3)`,
    [place.tenant, idOf(place.tenant, source.tasks), at("07:00", "2027-02-11")],
  );
  const client = await connect(stack, (await new AiClient(stack.worker).connect(browser, scopes)).access_token);
  const mailbox = createMailbox();
  const calls: Call[] = [];
  const tools: Tools = async (name, args) => {
    const answer = await client.tool(name, args);
    calls.push({ name, args, answer });
    return answer;
  };
  const calendar = mailbox.calendar(idOf(place.tenant, source.calendar));
  const tasks = mailbox.tasks(idOf(place.tenant, source.tasks));
  const sql = effectRun(
    { admin: stack.admin } as Any,
    () => place as Any,
    () => Buffer.alloc(0),
  );
  /** Both sources read once, and both open for approved changes. */
  const read = async (time = "08:10") => {
    stack.neon.setClock(at(time));
    return runSlot({ tools, mailbox, zone: ZONE, now: () => at(time) });
  };
  const open = async (entries: SimulatedEntry[], open_tasks: SimulatedTask[] = []) => {
    calendar.put(...entries);
    tasks.put(...open_tasks);
    expect(await read()).toMatchObject({ state: "closed", problems: [] });
    await sql.allow(source.calendar);
    await sql.allow(source.tasks);
  };
  const run = async (time: string, with_tools = tools) => {
    stack.neon.setClock(at(time));
    return runEffects({ tools: with_tools, mailbox, zone: ZONE, now: () => at(time) });
  };
  const move = (change: object = {}) =>
    sql.approve({
      ...{ source: source.calendar, ref: "e-1", action: "change", at: at("08:20"), set: hour("11:00") },
      ...{ expect: { title: "Entry e-1", place: null, ...hour("10:00") }, ...change },
    });
  return { browser, place, client, calendar, tasks, tools, calls, source, sql, read, open, run, move };
}
type Household = Awaited<ReturnType<typeof household>>;
const starts = (home: Household) => {
  const found = home.calendar.list({ first_day: MON, last_day: MON }, ZONE);
  return "items" in found ? found.items.map((one) => new Date(one.time.start).toISOString().slice(11, 16)) : [];
};
const events = async (home: Household) =>
  (
    await stack.admin.query(
      `select v.title, to_char(v.starts_at at time zone $2, 'HH24:MI') as start, e.state from life.event e
       join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version where e.tenant_id = $1 and e.kind in ('calendar_entry', 'appointment') order by 1`,
      [home.place.tenant, ZONE],
    )
  ).rows.map(({ title, start, state }) => `${title}: ${state} ${start}`);

let home: Household;
beforeEach(async () => {
  home = await household();
});

describe("a run of the operator of approved changes", () => {
  it("writes a change once, reads it back, and the next list changes nothing more", async () => {
    await home.open([entry("e-1")]);
    const { effect } = await home.move();
    expect(await home.run("08:25")).toMatchObject({
      stopped: null,
      problems: [],
      done: [[effect, "written", "verified"]],
    });
    expect([home.calendar.writes, starts(home)]).toEqual([1, ["16:00"]]);
    expect((await home.run("08:30")).done).toEqual([]);
    expect(home.calendar.writes).toBe(1);
    expect(await home.read("09:05")).toMatchObject({ state: "closed", problems: [], missing: [] });
    expect(await events(home)).toEqual(["Entry e-1: confirmed 11:00"]);
  });

  it("makes a new entry once, also when the run breaks before its report", async () => {
    await home.open([entry("e-1")]);
    const { effect } = await home.move({
      action: "create",
      ref: undefined,
      set: { title: "Plumber", ...hour("15:00") },
      expect: {},
    });
    const broken: Tools = async (name, args) => {
      if (name === "report_effect") throw new Error("the run broke");
      return home.tools(name, args);
    };
    await expect(home.run("08:25", broken)).rejects.toThrow("the run broke");
    expect(home.calendar.writes).toBe(1);
    expect((await home.run("08:26")).done).toEqual([]); // the same question within two minutes
    expect((await home.run("08:28")).done).toEqual([[effect, "already_there", "verified"]]);
    expect(home.calendar.writes).toBe(1);
    expect(await home.read("09:05")).toMatchObject({ state: "closed", problems: [], missing: [] });
    expect(await events(home)).toEqual(["Entry e-1: confirmed 10:00", "Plumber: confirmed 15:00"]);
  });

  it("writes a change once when the AI client waited for an approval of its own and the run ended there", async () => {
    await home.open([entry("e-1")]);
    const { effect } = await home.move();
    const waits: Tools = async (name, args) => {
      const answer = await home.tools(name, args);
      if (name === "list_pending_actions" && (args as Any).effect_id) throw new Error("waits for an approval");
      return answer;
    };
    await expect(home.run("08:25", waits)).rejects.toThrow("waits for an approval");
    expect(home.calendar.writes).toBe(0);
    expect(await home.sql.row(effect)).toMatchObject({ state: "prepared", wrote: null });
    expect((await home.run("08:26")).done).toEqual([]);
    expect((await home.run("08:28")).done).toEqual([[effect, "written", "verified"]]);
    expect([home.calendar.writes, starts(home)]).toEqual([1, ["16:00"]]);
  });

  it("makes one event of a new entry that a list finds before the report", async () => {
    await home.open([entry("e-1")]);
    const { effect } = await home.move({
      action: "create",
      ref: undefined,
      set: { title: "Haircut", ...hour("15:00") },
      expect: {},
    });
    const broken: Tools = async (name, args) => {
      if (name === "report_effect") throw new Error("the run broke");
      return home.tools(name, args);
    };
    await expect(home.run("08:25", broken)).rejects.toThrow("the run broke");
    expect(await home.read("09:05")).toMatchObject({ state: "closed", problems: [], missing: [] });
    expect(await events(home)).toHaveLength(2);
    expect((await home.run("09:08")).done).toEqual([[effect, "already_there", "verified"]]);
    expect([home.calendar.writes, await events(home)]).toEqual([
      1,
      ["Entry e-1: confirmed 10:00", "Haircut: confirmed 15:00"],
    ]);
  });

  it("never writes again when the provider gave no answer", async () => {
    await home.open([entry("e-1"), entry("e-2", "13:00")]);
    const first = await home.move();
    home.calendar.failWrite("silent");
    expect((await home.run("08:25")).done).toEqual([[first.effect, "no_answer", "verified"]]);
    const second = await home.move({
      ref: "e-2",
      set: hour("14:00"),
      expect: { title: "Entry e-2", ...hour("13:00") },
    });
    home.calendar.failWrite("lost");
    expect((await home.run("08:30")).done).toEqual([[second.effect, "no_answer", "uncertain"]]);
    expect((await home.run("08:35")).done).toEqual([]);
    expect([home.calendar.writes, starts(home)]).toEqual([1, ["16:00", "18:00"]]);
  });

  it("writes nothing over what somebody else changed, and says what the provider refused", async () => {
    await home.open([entry("e-1"), entry("e-2", "13:00")]);
    const changed = await home.move();
    home.calendar.put(entry("e-1", "12:00"));
    const second = await home.move({
      ref: "e-2",
      at: at("08:21"),
      set: hour("14:00"),
      expect: { title: "Entry e-2", ...hour("13:00") },
    });
    home.calendar.failWrite("refused");
    expect((await home.run("08:25")).done).toEqual([
      [changed.effect, "different", "failed"],
      [second.effect, "refused", "failed"],
    ]);
    expect([home.calendar.writes, starts(home)]).toEqual([0, ["17:00", "18:00"]]);
    expect((await home.sql.row(changed.effect)).error_class).toBe("target_changed");
  });

  it("completes one occurrence of a task, and never the next one", async () => {
    await home.open([], [task("t-1", MON, { repeats: { words: "every week" } }), task("t-2")]);
    const complete = (ref: string, repeats: boolean, time: string) =>
      home.sql.approve({
        ...{ source: home.source.tasks, ref, action: "complete", at: at(time) },
        ...{ expect: { title: `Task ${ref}`, day: MON, time: null }, occurrence: { on: MON, time: null, repeats } },
      });
    const [weekly, once] = [await complete("t-1", true, "08:20"), await complete("t-2", false, "08:21")];
    expect((await home.run("08:25")).done).toEqual([
      [weekly.effect, "written", "verified"],
      [once.effect, "written", "verified"],
    ]);
    const again = await complete("t-1", true, "08:27");
    expect((await home.run("08:30")).done).toEqual([[again.effect, "already_there", "verified"]]);
    expect(home.tasks.writes).toBe(2);
    const open = home.tasks.list();
    expect("items" in open && open.items.map((one) => one.due?.day)).toEqual(["2027-02-22"]);
  });

  it("writes nothing for a change that was withdrawn after it was listed, and answers the check of it", async () => {
    await home.open([entry("e-1")]);
    const { effect, proposal } = await home.move();
    const withdrawn: Tools = async (name, args: Any) => {
      const answer = await home.tools(name, args);
      if (name === "list_pending_actions" && !args.effect_id) {
        await stack.admin.query("update life.proposal set state = 'withdrawn' where proposal_id = $1", [proposal]);
        await home.sql.end(effect, "withdrawn", at("08:24"));
        await home.sql.ask(effect, at("08:24"));
      }
      return answer;
    };
    expect((await home.run("08:25", withdrawn)).done).toEqual([]);
    expect(home.calendar.writes).toBe(0);
    expect((await home.run("08:30")).done).toEqual([[effect, "absent", "prepared"]]);
    expect((await home.run("08:35")).done).toEqual([]);
    expect([home.calendar.writes, (await home.sql.check(effect)).outcome]).toEqual([0, "absent"]);
  });
});

describe("list_pending_actions and report_effect", () => {
  it("give work only to the client that carries changes out, and take a report from every client", async () => {
    await home.open([entry("e-1")]);
    const { effect } = await home.move();
    const second = await connect(
      stack,
      (await new AiClient(stack.worker).connect(home.browser, ["aidar.context", "aidar.effects"])).access_token,
    );
    expect(await second.tool("list_pending_actions")).toMatchObject({ code: "DENIED" });
    const report = {
      ...{ mode: "attempt", did: "written", why: null, before: null },
      readback: { read_at: at("08:22"), found: entry("e-1", "11:00") },
    };
    stack.neon.setClock(at("08:25"));
    const body = { request_key: "R4/effect/x/1/-/1", effect_id: effect, list_ref: home.calendar.list_ref, report };
    const answer = await second.tool("report_effect", body);
    expect(answer).toMatchObject({ code: "COMMITTED", data: { effect_id: effect, state: "verified", ended: false } });
    expect(answer.readback).toMatchObject({ tool: "get_receipt" });
    expect(await second.tool("report_effect", body)).toMatchObject({ code: "REPLAY", data: answer.data });
    expect((await second.tool(answer.readback.tool, answer.readback.arguments)).data.result).toMatchObject({
      state: "verified",
    });
  });

  it("ask the health vocabulary about what was read back, and keep no long number", async () => {
    await home.open([entry("e-1")]);
    const { effect, target } = await home.move();
    stack.neon.setClock(at("08:25"));
    const found = entry("e-1", "11:00", {
      title: "Heart clinic 4111 1111 1111 1234",
      place: "Room 4111-1111-1111-1234",
    });
    const report = {
      mode: "attempt",
      did: "written",
      why: null,
      before: null,
      readback: { read_at: at("08:22"), found },
    };
    const answer = await home.tools("report_effect", {
      ...{ request_key: "R4/effect/y/1/-/1", effect_id: effect, list_ref: home.calendar.list_ref, report },
    });
    expect(answer).toMatchObject({ code: "COMMITTED", data: { state: "verified" } });
    expect(answer.masked.length).toBeGreaterThan(0);
    const stored = JSON.stringify([await home.sql.row(effect), await home.sql.target(target)]);
    expect(stored).not.toMatch(/Heart|4111/);
  });
});
