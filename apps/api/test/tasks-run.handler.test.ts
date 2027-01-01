// XO-05: the simulated operator lists a task list whole against the Worker, looks up what is missing with its record of
// completions, and its runs are broken where a real one can break (Data Design 08, Reading a task list; External Operator
// Contracts 04, R2). The list and the operator are simulated. Nothing here is evidence about a real task list, AI client
// or unattended run.
import { randomUUID } from "node:crypto";
import { idOf, seedSources } from "@aidar/db/testing";
import { createMailbox, runSlot, type Tools } from "@aidar/simulators/operator";
import type { SimulatedTask } from "@aidar/simulators/tasks";
import { beforeAll, describe, expect, it } from "vitest";
import { connect } from "./mcp-client.ts";
import { AiClient, Browser, pinClock, placeOf, useStack } from "./stack.ts";

const stack = useStack("api_tasks_run");
const NOW = "2027-02-12T22:10:00-05:00";
const ZONE = "America/Toronto";
const at = (time: string, day = "2027-02-12") => `${day}T${time}:00-05:00`;
// biome-ignore lint/suspicious/noExplicitAny: an answer is read freely after the client has validated it.
type Any = any;
type Call = { name: string; args: Any; answer: Any };

const task = (ref: string, day: string | null, change: object = {}): SimulatedTask => ({
  ...{ task_ref: ref, title: `Task ${ref}`, repeats: null, about_health: "no", link: null },
  due: day === null ? null : { day, time: null, zone: null },
  ...change,
});
const weekly = (ref: string, day: string) => task(ref, day, { repeats: { words: "every week" } });

async function household() {
  const browser = new Browser(stack.worker);
  await browser.signIn(stack);
  const place = await placeOf(browser);
  await stack.admin.query("update access.tenant set zone = $2 where tenant_id = $1", [place.tenant, ZONE]);
  await seedSources(stack.admin, { "WS-A": place, "WS-B": place }, at("07:00"));
  const binding = idOf(place.tenant, "SRC-A-TASKS");
  await stack.admin.query(
    `insert into source.coverage (tenant_id, connection_id, folder_class, mode, slot_times, slots_from)
     values ($1, $2, 'tasks', 'slot', '{08:00,22:00}', $3)`,
    [place.tenant, binding, at("07:00", "2027-02-11")],
  );
  const scopes = ["aidar.context", "aidar.events.write"];
  const client = await connect(stack, (await new AiClient(stack.worker).connect(browser, scopes)).access_token);
  const mailbox = createMailbox();
  const calls: Call[] = [];
  const tools: Tools = async (name, args) => {
    const answer = await client.tool(name, args);
    calls.push({ name, args, answer });
    return answer;
  };
  return { browser, tenant: place.tenant, tools, calls, mailbox, binding, list: mailbox.tasks(binding) };
}
type Household = Awaited<ReturnType<typeof household>>;
const slot = (home: Household, hour = "08", tools = home.tools) =>
  runSlot({ tools, mailbox: home.mailbox, zone: ZONE, now: () => at(`${hour}:05`) });
const reports = (home: Household) =>
  home.calls.filter((call) => call.name === "report_tasks").map(({ args, answer }) => [args.report.mode, answer.code]);
const items = async (home: Household) =>
  (
    await stack.admin.query(
      `select title, state, due_on::text from life.obligation where tenant_id = $1 and title like 'Task %' order by 1, 3`,
      [home.tenant],
    )
  ).rows.map(({ title, state, due_on }: Any) => `${title}: ${state} ${due_on}`);
const get = async (home: Household, path: string) => (await home.browser.fetch(path)).json() as Promise<Any>;

beforeAll(() => pinClock(stack, NOW));

describe("a slot run with a task list", () => {
  it("lists it whole in the slots of 08 and 22 only, after the mail and the calendars", async () => {
    const home = await household();
    home.list.put(task("t-1", "2027-02-15"), task("t-2", null));
    const report = await slot(home);
    expect(report).toMatchObject({ state: "closed", problems: [], missing: [] });
    expect(report.folders.at(-1)).toMatchObject({
      ...{ folder_class: "tasks", outcome: "completed", counts: { open_item: 2, event_entry: 0 } },
    });
    expect(await items(home)).toEqual(["Task t-1: open 2027-02-15", "Task t-2: open null"]);
    const before = home.calls.length;
    expect(await slot(home, "09")).toMatchObject({ state: "closed", problems: [], missing: [] });
    expect(home.calls.slice(before).filter((call) => call.name === "report_tasks")).toEqual([]);
    expect(await slot(home, "22")).toMatchObject({ state: "closed", problems: [], missing: [] });
    expect(reports(home)).toHaveLength(2);
    const names = home.calls.map((call) => call.name);
    expect(names.indexOf("report_tasks")).toBeGreaterThan(names.indexOf("report_calendar"));
  });
  it("sends more than 100 tasks in parts, and a list of more than 500 as a partial one", async () => {
    const home = await household();
    const many = (count: number) => Array.from({ length: count }, (_, n) => task(`n-${n}`, "2027-02-20"));
    home.list.put(...many(130));
    expect(await slot(home)).toMatchObject({ state: "closed", problems: [] });
    const parts = () =>
      home.calls
        .filter((call) => call.name === "report_tasks")
        .map(({ args: { report } }) => [report.part, report.tasks.length, report.last]);
    expect(parts()).toEqual([
      [1, 100, null],
      [2, 30, { total: 130, outcome: "completed" }],
    ]);
    expect(await items(home)).toHaveLength(130);
    home.list.put(...many(501));
    expect(await slot(home, "22")).toMatchObject({ state: "closed_with_gaps", problems: [] });
    expect(parts().at(-1)).toEqual([5, 100, { total: 500, outcome: "partial" }]);
  });
  it("ends what the provider says is done or gone, and keeps what it cannot read or only overlooked", async () => {
    const home = await household();
    home.list.put(...["t-1", "t-2", "t-3", "t-4", "t-5"].map((ref) => task(ref, "2027-02-15")));
    await slot(home);
    home.list.complete("t-1", at("12:00"));
    home.list.remove("t-2");
    home.list.overlook("t-3", true);
    home.list.overlook("t-4", true);
    home.list.unreadable("t-4", true);
    expect(await slot(home, "22")).toMatchObject({ state: "closed", problems: [] });
    expect(reports(home).slice(1)).toEqual([
      ["list", "COMMITTED"],
      ["check", "COMMITTED"],
    ]);
    expect(await items(home)).toEqual(
      ["done", "cancelled", "open", "open", "open"].map((state, n) => `Task t-${n + 1}: ${state} 2027-02-15`),
    );
  });
  it("tells a completed occurrence of a repeating task from one that was moved", async () => {
    const home = await household();
    home.list.put(weekly("w-1", "2027-02-12"), weekly("w-2", "2027-02-12"), weekly("w-3", "2027-02-12"));
    await slot(home);
    const next = (day: string) => ({ day, time: null, zone: null });
    home.list.complete("w-1", at("13:00"), next("2027-02-19"));
    home.list.move("w-2", next("2027-02-14"));
    // The provider keeps no record that says what happened to this one.
    home.list.put(weekly("w-3", "2027-02-19"));
    expect(await slot(home, "22")).toMatchObject({ state: "closed", problems: [] });
    const answers = home.calls.findLast((call) => call.name === "report_tasks")?.args.report.answers;
    const found = answers.map((one: Any) => [one.task_ref, one.found.now ? Object.keys(one.found)[0] : one.found]);
    expect(Object.fromEntries(found)).toEqual({ "w-1": "completed_at", "w-2": "not_completed", "w-3": "cannot_read" });
    expect(await items(home)).toEqual([
      "Task w-1: done 2027-02-12",
      "Task w-1: open 2027-02-19",
      "Task w-2: open 2027-02-14",
      "Task w-3: open 2027-02-12",
      "Task w-3: open 2027-02-19",
    ]);
  });
  it("reads the mail also when the list cannot be read, and the next slot fills the gap", async () => {
    const home = await household();
    home.list.put(task("t-1", "2027-02-15"), task("t-2", "2027-02-16"));
    home.list.fail("down");
    const report = await slot(home);
    expect(report).toMatchObject({ state: "closed_with_gaps", problems: [], missing: [{ folder_class: "tasks" }] });
    expect(report.folders.map((one) => one.outcome)).toEqual([...Array(4).fill("completed"), "failed"]);
    home.list.fail("slow", 1);
    expect(await slot(home, "22")).toMatchObject({ state: "closed_with_gaps", missing: [{ folder_class: "tasks" }] });
    expect(await items(home)).toEqual(["Task t-1: open 2027-02-15"]);
  });
  it("gets the missing tasks also when the answer to the last part was lost", async () => {
    const home = await household();
    home.list.put(task("t-1", "2027-02-15"), task("t-2", "2027-02-16"));
    await slot(home);
    home.list.remove("t-1");
    let lost = false;
    const report = await slot(home, "22", async (name, args) => {
      const answer = await home.tools(name, args);
      if (name === "report_tasks" && !lost) {
        lost = true;
        throw new Error("no answer");
      }
      return answer;
    });
    expect(report).toMatchObject({ state: "closed", problems: [] });
    expect(reports(home).slice(1)).toEqual([
      ["list", "COMMITTED"],
      ["list", "REPLAY"],
      ["check", "COMMITTED"],
    ]);
    expect(await items(home)).toEqual(["Task t-1: cancelled 2027-02-15", "Task t-2: open 2027-02-16"]);
  });
  it("that was killed after any of its calls leaves nothing wrong for the next slot", async () => {
    const prepare = async () => {
      const home = await household();
      const refs = Array.from({ length: 101 }, (_, n) => `n-${String(n).padStart(3, "0")}`);
      const tasks = [...refs.map((ref) => task(ref, "2027-02-15")), weekly("w-1", "2027-02-12")];
      home.list.put(...tasks);
      // The list of the evening before. The clock of the service stands still, so it is sent without the operator.
      const { list_ref, list_name } = home.list;
      const evening = { local_date: "2027-02-11", local_time: "22:00" };
      for (const [part, last] of [null, { total: 102, outcome: "completed" }].entries()) {
        const some = tasks.slice(part * 100, (part + 1) * 100);
        const report = { mode: "list", read_started_at: at("22:05", "2027-02-11"), part: part + 1, tasks: some, last };
        const named = { request_key: randomUUID(), binding: home.binding, list_ref, list_name, slot: evening };
        expect((await home.tools("report_tasks", { ...named, report })).code).toBe("COMMITTED");
      }
      home.list.complete("n-000", at("06:00"));
      home.list.complete("w-1", at("07:00"), { day: "2027-02-19", time: null, zone: null });
      home.list.put(task("n-001", "2027-02-17"), task("n-200", "2027-02-18"));
      return home;
    };
    const whole = await prepare();
    const before = whole.calls.length;
    await slot(whole);
    const expected = await items(whole);
    const first = whole.calls.slice(before).findIndex((call) => call.name === "report_tasks");
    for (let last = first; last <= first + 4; last++) {
      const home = await prepare();
      let calls = 0;
      const killed: Tools = async (name, args) => {
        if (calls === last) throw new Error("killed");
        calls++;
        const answer = await home.tools(name, args);
        if (calls === last) throw new Error("killed");
        return answer;
      };
      await expect(slot(home, "08", killed)).rejects.toThrow("killed");
      // The list that was begun is not continued. The next slot of this list reads it whole.
      expect([last, (await slot(home)).problems]).toEqual([last, []]);
      expect([last, (await slot(home, "22")).state]).toEqual([last, "closed"]);
      expect([last, await items(home)]).toEqual([last, expected]);
    }
  }, 120_000);
  it("is asked about by a person when it was emptied", async () => {
    const home = await household();
    const refs = ["1", "2", "3", "4", "5", "6"].map((n) => `t-${n}`);
    home.list.put(...refs.map((ref) => task(ref, "2027-02-15")));
    await slot(home);
    home.list.remove(...refs);
    expect(await slot(home, "22")).toMatchObject({ state: "closed", problems: [] });
    expect((await items(home)).every((one) => one.includes(": open"))).toBe(true);
    const { data } = await get(home, "/api/v1/activity?group=exceptions");
    const line = data.rows.find((one: Any) => one.kind === "calendar_emptied");
    expect(line).toMatchObject({ state: "open", entries: 6, answer: "emptied_calendar" });
    const answered = await home.browser.post(`/api/v1/exceptions/${line.id}/closure`, {
      ...{ expected_version: line.row_version, reason: "removed_there" },
    });
    expect(answered.status).toBe(201);
    expect((await items(home)).every((one) => one.includes(": cancelled"))).toBe(true);
  });
});

describe("report_tasks", () => {
  it("answers as its contract says, also a receipt that is asked for later", async () => {
    const home = await household();
    home.list.put(
      task("t-1", "2027-02-15", { about_health: "yes" }),
      task("t-2", "2027-02-15", { link: "https://elsewhere.example/x" }),
    );
    await slot(home);
    const call = home.calls.find((one) => one.name === "report_tasks");
    expect(call?.answer).toMatchObject({
      code: "COMMITTED",
      data: { new: 1, held: [{ entry: 1, reason: "no_health_right" }], links_left_out: [2] },
      readback: { tool: "get_receipt" },
    });
    const receipt = await home.tools("get_receipt", { lookup: { request_key: call?.args.request_key } });
    expect(receipt.data.result).toMatchObject({ held: [{ entry: 1 }], links_left_out: [2] });
  });
  it("counts a word about health in a title, also when the client says no", async () => {
    const home = await household();
    home.list.put(task("t-1", "2027-02-15", { title: "Dentist" }), task("t-2", "2027-02-15"));
    await slot(home);
    const call = home.calls.find((one) => one.name === "report_tasks");
    expect(call?.answer.data).toMatchObject({ new: 1, held: [{ entry: 1 }] });
  });
  it("refuses another list and a field that no task has", async () => {
    const home = await household();
    home.list.put(task("t-1", "2027-02-15"));
    await slot(home);
    const sent = home.calls.find((one) => one.name === "report_tasks");
    const again = (change: object) =>
      home.tools("report_tasks", { ...sent?.args, request_key: randomUUID(), ...change });
    expect(await again({ list_ref: "another" })).toMatchObject({
      code: "INVALID",
      issues: [{ reason: "issue.other_list" }],
    });
    const report = { ...sent?.args.report, tasks: [{ ...task("t-9", null), description: "words of the task" }] };
    expect((await again({ report })).code).toBe("INVALID");
  });
});
