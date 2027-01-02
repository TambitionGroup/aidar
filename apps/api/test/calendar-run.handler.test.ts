// XO-03: the simulated operator lists a calendar whole against the Worker, looks up what is missing, and its runs are
// broken where a real one can break (Data Design 08, Reading a calendar; External Operator Contracts 04, R2). The calendar
// and the operator are simulated. Nothing here is evidence about a real calendar, AI client or unattended run.
import { randomUUID } from "node:crypto";
import { writeBody } from "@aidar/contracts";
import { idOf, seedSources } from "@aidar/db/testing";
import type { SimulatedCalendar, SimulatedEntry } from "@aidar/simulators/calendar";
import { createMailbox, runSlot, type Tools } from "@aidar/simulators/operator";
import { beforeAll, describe, expect, it } from "vitest";
import { connect } from "./mcp-client.ts";
import { AiClient, Browser, pinClock, placeOf, useStack } from "./stack.ts";

const stack = useStack("api_calendar_run");
const NOW = "2027-02-12T12:10:00-05:00";
const ZONE = "America/Toronto";
const at = (time: string, day = "2027-02-12") => `${day}T${time}:00-05:00`;
// biome-ignore lint/suspicious/noExplicitAny: an answer is read freely after the client has validated it.
type Any = any;
type Call = { name: string; args: Any; answer: Any };

const entry = (ref: string, hour: string, change: object = {}): SimulatedEntry => ({
  ...{ entry_ref: ref, series_ref: null, original_start: null, title: `Entry ${ref}`, place: null },
  time: { start: at(`${hour}:00`), end: at(`${hour}:30`), zone: ZONE },
  ...{ status: "confirmed", availability: "busy", response: "own", organized_by_other: false, other_people: false },
  ...{ about_health: "no", link: null, ...change },
});

async function household() {
  const browser = new Browser(stack.worker);
  await browser.signIn(stack);
  const place = await placeOf(browser);
  await stack.admin.query("update access.tenant set zone = $2 where tenant_id = $1", [place.tenant, ZONE]);
  await seedSources(stack.admin, { "WS-A": place, "WS-B": place }, at("08:00"));
  const scopes = ["aidar.context", "aidar.events.write"];
  const client = await connect(stack, (await new AiClient(stack.worker).connect(browser, scopes)).access_token);
  const binding = idOf(place.tenant, "SRC-A-CAL");
  const mailbox = createMailbox();
  const calls: Call[] = [];
  const tools: Tools = async (name, args) => {
    const answer = await client.tool(name, args);
    calls.push({ name, args, answer });
    return answer;
  };
  return { browser, tenant: place.tenant, tools, calls, mailbox, binding, calendar: mailbox.calendar(binding) };
}
type Household = Awaited<ReturnType<typeof household>>;
const slot = (home: Household, hour = "09", tools = home.tools) =>
  runSlot({ tools, mailbox: home.mailbox, zone: ZONE, now: () => at(`${hour}:05`) });
const reports = (home: Household) =>
  home.calls
    .filter((call) => call.name === "report_calendar")
    .map(({ args, answer }) => [args.report.mode, answer.code]);
const events = async (home: Household) =>
  (
    await stack.admin.query(
      `select v.title, e.state from life.event e join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version
       where e.tenant_id = $1 order by 1, 2`,
      [home.tenant],
    )
  ).rows.map(({ title, state }: Any) => `${title}: ${state}`);
const boundary = async (home: Household) =>
  (await home.tools("get_context", {})).data.boundaries.find((x: Any) => x.binding === home.binding);
const get = async (home: Household, path: string) => (await home.browser.fetch(path)).json() as Promise<Any>;
const some = (calendar: SimulatedCalendar) => calendar.put(entry("e-1", "10"), entry("e-2", "14"));

beforeAll(() => pinClock(stack, NOW));

describe("a slot run with a calendar", () => {
  it("lists it whole, closes, and shows the appointments on Home", async () => {
    const home = await household();
    some(home.calendar);
    const report = await slot(home);
    expect(report).toMatchObject({ state: "closed", problems: [], missing: [] });
    expect(report.folders.find((one) => one.folder_class === "calendar")).toMatchObject({
      ...{ outcome: "completed", counts: { event_entry: 2 } },
    });
    expect(await events(home)).toEqual(["Entry e-1: confirmed", "Entry e-2: confirmed"]);
    expect(await boundary(home)).toMatchObject({ list_ref: home.calendar.list_ref, position: null });
    expect(home.calls.some((call) => call.name === "report_coverage" && call.args.folder_class === "calendar")).toBe(
      false,
    );
    const { data } = await get(home, "/api/v1/home");
    expect(data.next_appointment).toMatchObject({ title: { text: "Entry e-2" } });
    const sources = (await get(home, "/api/v1/sources")).data.sources;
    const calendar = sources.find((one: Any) => one.source_id === home.binding);
    expect(calendar.write_target).toEqual({ list_name: "Calendar", write_allowed: false });
    // The person lets Aidar have changes written there, and sees why another source cannot have it.
    const put = async (source: Any, on: boolean) => {
      const headers = { "idempotency-key": randomUUID() };
      const response = await home.browser.fetch(`/api/v1/sources/${source.source_id}/write-target`, {
        ...{ method: "PUT", headers, body: { on, expected_version: source.row_version } },
      });
      return [response.status, await response.json()] as [number, Any];
    };
    const [status, answer] = await put(calendar, true);
    expect([status, answer.data]).toMatchObject([201, { source_id: home.binding, write_allowed: true }]);
    expect(writeBody("WriteTargetReceipt").safeParse(answer).error).toBeUndefined();
    expect((await put(calendar, false))[1].code).toBe("STALE_VERSION");
    const mail = sources.find((one: Any) => one.kind === "mail");
    expect(mail.write_target).toBeNull();
    expect(await put(mail, true)).toMatchObject([422, { issues: [{ path: ["on"], reason: "issue.not_allowed" }] }]);
  });
  it("sends more than 100 entries in parts, and an event is one in all of them", async () => {
    const home = await household();
    home.calendar.put(...Array.from({ length: 230 }, (_, n) => entry(`n-${n}`, String(10 + (n % 8)))));
    expect(await slot(home)).toMatchObject({ state: "closed", problems: [] });
    const sent = home.calls.filter((call) => call.name === "report_calendar");
    expect(sent.map(({ args }) => [args.report.part, args.report.entries.length, args.report.last?.total])).toEqual([
      [1, 100, undefined],
      [2, 100, undefined],
      [3, 30, 230],
    ]);
    expect(await events(home)).toHaveLength(230);
  });
  it("ends what the provider says is gone, and keeps what it cannot read or only overlooked", async () => {
    const home = await household();
    some(home.calendar);
    home.calendar.put(entry("e-3", "15"), entry("e-4", "16"));
    await slot(home);
    home.calendar.remove("e-1");
    home.calendar.overlook("e-2", true);
    home.calendar.overlook("e-3", true);
    home.calendar.unreadable("e-3", true);
    expect(await slot(home, "10")).toMatchObject({ state: "closed", problems: [] });
    expect(reports(home).slice(1)).toEqual([
      ["list", "COMMITTED"],
      ["check", "COMMITTED"],
    ]);
    const found = home.calls.at(-2)?.args.report.answers ?? [];
    expect(found.map((one: Any) => one.found.entry_ref ?? one.found)).toEqual(["gone", "e-2", "cannot_read"]);
    expect(await events(home)).toEqual(
      ["cancelled", "confirmed", "confirmed", "confirmed"].map((state, n) => `Entry e-${n + 1}: ${state}`),
    );
  });
  it("reads the mail also when the calendar cannot be read, and the next slot fills the gap", async () => {
    const home = await household();
    some(home.calendar);
    home.calendar.fail("down");
    const report = await slot(home);
    expect(report).toMatchObject({ state: "closed_with_gaps", problems: [], missing: [{ folder_class: "calendar" }] });
    expect(report.folders.map((one) => one.outcome)).toEqual(["completed", "completed", "completed", "failed"]);
    home.calendar.fail("slow", 1);
    expect(await slot(home, "10")).toMatchObject({ state: "closed_with_gaps" });
    expect(await events(home)).toEqual(["Entry e-1: confirmed"]);
    home.calendar.fail(null);
    expect(await slot(home, "11")).toMatchObject({ state: "closed", missing: [] });
    expect(await events(home)).toHaveLength(2);
  });
  it("gets the missing entries also when the answer to the last part was lost", async () => {
    const home = await household();
    some(home.calendar);
    await slot(home);
    home.calendar.remove("e-1");
    let lost = false;
    const report = await slot(home, "10", async (name, args) => {
      const answer = await home.tools(name, args);
      if (name === "report_calendar" && !lost) {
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
    expect(await events(home)).toEqual(["Entry e-1: cancelled", "Entry e-2: confirmed"]);
  });
  it("that was killed after any of its calls leaves nothing wrong for the next slot", async () => {
    const prepare = async () => {
      const home = await household();
      home.calendar.put(...Array.from({ length: 101 }, (_, n) => entry(`n-${String(n).padStart(3, "0")}`, "13")));
      await slot(home, "08");
      home.calendar.remove("n-000");
      home.calendar.put(entry("n-001", "17"), entry("n-200", "18"));
      return home;
    };
    const whole = await prepare();
    const before = whole.calls.length;
    await slot(whole);
    await slot(whole, "10");
    const expected = await events(whole);
    const names = whole.calls.slice(before).map((call) => call.name);
    const first = names.indexOf("report_calendar");
    // From the call before the first part to the one after the answers about the missing entry.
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
      await expect(slot(home, "09", killed)).rejects.toThrow("killed");
      expect([last, (await slot(home)).problems]).toEqual([last, []]);
      expect([last, (await slot(home, "10")).state]).toEqual([last, "closed"]);
      expect([last, await events(home)]).toEqual([last, expected]);
    }
  }, 120_000);
  it("is asked about by a person when it was emptied, and a wrong answer of a reading ends nothing", async () => {
    const home = await household();
    const refs = ["10", "11", "13", "14", "15", "16"].map((hour) => `e-${hour}`);
    home.calendar.put(...refs.map((ref) => entry(ref, ref.slice(2))));
    await slot(home);
    home.calendar.remove(...refs);
    expect(await slot(home, "10")).toMatchObject({ state: "closed", problems: [] });
    expect((await events(home)).every((one) => one.endsWith("confirmed"))).toBe(true);
    const { data } = await get(home, "/api/v1/activity?group=exceptions");
    const line = data.rows.find((one: Any) => one.kind === "calendar_emptied");
    expect(line).toMatchObject({
      state: "open",
      entries: 6,
      answer: "emptied_calendar",
      next_action: "next.say_if_removed",
    });
    const answered = await home.browser.post(`/api/v1/exceptions/${line.id}/closure`, {
      ...{ expected_version: line.row_version, reason: "removed_there" },
    });
    expect(answered.status).toBe(201);
    expect((await events(home)).every((one) => one.endsWith("cancelled"))).toBe(true);
  });
});

describe("report_calendar", () => {
  it("answers as its contract says, also a receipt that is asked for later", async () => {
    const home = await household();
    home.calendar.put(
      entry("e-1", "10", { about_health: "yes" }),
      entry("e-2", "11", { link: "https://elsewhere.example/x" }),
    );
    await slot(home);
    const call = home.calls.find((one) => one.name === "report_calendar");
    expect(call?.answer).toMatchObject({
      code: "COMMITTED",
      data: { new: 1, held: [{ entry: 1, reason: "no_health_right" }], links_left_out: [2] },
      readback: { tool: "get_receipt" },
    });
    const receipt = await home.tools("get_receipt", { lookup: { request_key: call?.args.request_key } });
    expect(receipt.data.result).toMatchObject({ held: [{ entry: 1 }], links_left_out: [2] });
  });
  it("counts a word about health in a title or a place, also when the client says no", async () => {
    const home = await household();
    home.calendar.put(
      entry("e-1", "10", { title: "Dentist" }),
      entry("e-2", "11", { place: "看牙医" }),
      entry("e-3", "12", { title: "Doctorate party" }),
    );
    await slot(home);
    const call = home.calls.find((one) => one.name === "report_calendar");
    expect(call?.answer.data).toMatchObject({ new: 1, held: [{ entry: 1 }, { entry: 2 }] });
  });
  it("refuses a list for another calendar and a field that no entry has", async () => {
    const home = await household();
    some(home.calendar);
    await slot(home);
    const [sent] = home.calls.filter((one) => one.name === "report_calendar");
    const again = (change: object) =>
      home.tools("report_calendar", { ...sent?.args, request_key: randomUUID(), ...change });
    expect(await again({ list_ref: "another" })).toMatchObject({
      code: "INVALID",
      issues: [{ reason: "issue.other_list" }],
    });
    const report = { ...sent?.args.report, entries: [{ ...entry("e-9", "12"), guests: ["a@b.example"] }] };
    expect((await again({ report })).code).toBe("INVALID");
  });
});
