// XO-04 and PA-03 over HTTP and MCP: the simulated author of pack R3 makes the Morning Brief, the person reads it and sets
// rules and limits. Every body is compared with the published contract. Nothing here is evidence about a real AI client, a
// real source or an unattended run.
import { randomUUID } from "node:crypto";
import { MESSAGES, readBody, type SchemaName, schemas, writeBody } from "@aidar/contracts";
import { idOf, put, seedMorning } from "@aidar/db/testing";
import { runBrief } from "@aidar/simulators/brief-author";
import { beforeAll, describe, expect, it } from "vitest";
import { connect, type Operator } from "./mcp-client.ts";
import { AiClient, Browser, listedPerson, pinClock, placeOf, useStack } from "./stack.ts";

const stack = useStack("api_morning_brief");
const DAY = "2027-02-12";
const NOW = `${DAY}T06:10:00-05:00`;
const ZONE = "America/Toronto";
const SCOPES = ["aidar.context", "aidar.search", "aidar.brief.write"];
const RATE = "https://example.org/rates/sample";
const INDEX = "https://example.org/index/sample";

// biome-ignore lint/suspicious/noExplicitAny: a body is read freely after the contract has accepted it.
type Any = any;
type Home = { browser: Browser; tenant: string; account: string; self: string; author: Operator };
let places: { "WS-A": Any; "WS-B": Any };
let a: Home;

async function household(seeded: boolean, health = true): Promise<Home> {
  const browser = new Browser(stack.worker);
  await browser.fetch(await browser.leaveFor(stack, "google", listedPerson(), {}, `?zone=${ZONE}`));
  const place = await placeOf(browser);
  if (seeded) await seedMorning(stack.admin, { "WS-A": place, "WS-B": places["WS-B"] }, 2);
  const people = health ? [{ person: place.self, read: true, add: true }] : [];
  const author = await connect(stack, (await new AiClient(stack.worker).connect(browser, SCOPES, people)).access_token);
  return { browser, ...place, author };
}
async function read(name: SchemaName, path: string, home = a): Promise<Any> {
  const response = await home.browser.fetch(path);
  const answer: Any = await response.json();
  expect([path, response.status, readBody(name).safeParse(answer).error]).toEqual([path, 200, undefined]);
  return answer.data;
}
async function write(name: SchemaName, path: string, body: object, home = a): Promise<Any> {
  const response = await home.browser.post(path, body);
  const answer: Any = await response.json();
  expect([path, response.status, writeBody(name).safeParse(answer).error]).toEqual([path, 201, undefined]);
  expect((await home.browser.fetch(answer.readback.href)).status).toBe(200);
  return answer.data;
}
async function refusal(path: string, body?: object, home = a): Promise<[number, string, string[]]> {
  const response = await (body ? home.browser.post(path, body) : home.browser.fetch(path));
  const answer: Any = await response.json();
  expect(schemas.ErrorResult.safeParse(answer).error).toBeUndefined();
  const reasons = (answer.issues ?? []).map((one: Any) => `${one.path.join(".")} ${one.reason}`);
  return [response.status, answer.code, reasons];
}
const term = (value: string, unit: string) => ({ value, unit, source: "Sample term sheet", checked_on: "2027-01-15" });
async function monitor(home: Home, name: string, unit: string, source_address: string): Promise<string> {
  const rule_id = randomUUID();
  await put(stack.admin, "ops.rules", {
    ...{ tenant_id: home.tenant, rule_id, kind: "monitor", rule_text: `Watch ${name}`, status: "active" },
    ...{ activated_by: home.account, activated_at: "2027-01-15T09:00:00-05:00" },
    monitor: {
      ...{ type: "exchange_rate", name, items: [{ key: "value", name, unit, source_address }] },
      limits: [{ key: "L1", item: "value", side: "upper", limit: term("1.40", unit), close_band: term("0.02", unit) }],
    },
  });
  return rule_id;
}
const desk = ({ author }: Home, pages = {}) => ({
  ...{ tools: author.tool, zone: ZONE, now: () => NOW },
  pages: { [RATE]: { value: "1.3900", unit: "CAD", published_at: "2027-02-11" }, ...pages },
});

beforeAll(async () => {
  await pinClock(stack, NOW);
  const other = new Browser(stack.worker);
  await other.signIn(stack);
  places = { "WS-A": null, "WS-B": await placeOf(other) };
  a = await household(true);
});

describe("the simulated author of pack R3", () => {
  let report: Awaited<ReturnType<typeof runBrief>>;
  let rate: string;
  let index: string;
  beforeAll(async () => {
    rate = await monitor(a, "Sample rate", "CAD", RATE);
    index = await monitor(a, "Sample index", "points", INDEX);
    report = await runBrief(desk(a));
  });
  it("gathers, publishes once, reads the edition back and closes the run with the gap that it named", async () => {
    expect(report).toMatchObject({ stopped: null, problems: [], state: "closed_with_gaps" });
    expect(report.receipt).toMatchObject({ local_date: DAY, complete: false });
    expect(report.receipt.monitors).toEqual(
      expect.arrayContaining([
        { monitor_id: rate, limits: [{ limit: "L1", state: "close" }] },
        { monitor_id: index, limits: [{ limit: "L1", state: "unknown" }] },
      ]),
    );
  });
  it("shows the person the same edition, with what Aidar computed", async () => {
    const day = await read("BriefDay", `/api/v1/briefs/${DAY}`);
    expect(day).toMatchObject({ state: "published", date: DAY, earlier: null, later: null });
    // The author read it back before the run was closed, so only the stages moved on since then.
    expect({ ...day.brief, delivery: report.edition.delivery }).toEqual(report.edition);
    expect(day.brief.delivery.find((one: Any) => one.stage === "closing_watch").at).not.toBeNull();
    expect(day.brief.sections.flatMap((s: Any) => s.parts[0].items).length).toBeGreaterThan(5);
    const line = day.brief.monitors.find((one: Any) => one.monitor_id === rate);
    expect(line.limits).toMatchObject([{ key: "L1", distance: "0.0100", state: "close", flag: "close" }]);
    expect(await read("BriefDay", "/api/v1/briefs/2027-02-11")).toMatchObject({ state: "missing", brief: null });
    expect(await refusal("/api/v1/briefs/yesterday")).toEqual([422, "INVALID", expect.anything()]);
  });
  it("puts the lead, the monitors and the closing Watch on Home", async () => {
    const home = await read("Home", "/api/v1/home");
    expect(home.brief).toMatchObject({ state: "published", complete: false, lead: report.edition.lead?.text ?? null });
    expect(home.monitors.rows).toHaveLength(2);
    expect(home.log_summary.watch).toMatchObject({ state: "closed_with_gaps" });
  });
  it("gives the terms and the values of one monitor", async () => {
    const shown = await read("Monitor", `/api/v1/monitors/${rate}`);
    expect(shown.series).toMatchObject([{ date: DAY, item: "value", value: "1.3900", limits: [{ state: "close" }] }]);
    expect(await refusal(`/api/v1/monitors/${randomUUID()}`)).toEqual([404, "NOT_FOUND", []]);
  });
  it("does not begin again when the edition exists", async () => {
    expect(await runBrief(desk(a))).toMatchObject({ stopped: "published", receipt: null });
  });
});

describe("the cutoff", () => {
  it("is a sealed value that no client can read, build or hand to another one", async () => {
    const [one, other] = [await household(false, false), await household(false, false)];
    const { brief } = (await one.author.tool("get_context")).data;
    expect(brief).toMatchObject({ local_date: DAY, state: "open", locale: expect.any(String) });
    for (const part of ["2027", String(Date.parse(NOW))]) {
      expect(brief.cutoff).not.toContain(part);
      expect(Buffer.from(brief.cutoff, "base64url").toString("latin1")).not.toContain(part);
    }
    const sections = Array.from({ length: 12 }, (_, i) => ({
      ...{ code: `MB-${String(i + 1).padStart(2, "0")}`, general: { state: "nothing" }, health: [] },
    }));
    const edition = (cutoff: string) => ({
      ...{ request_key: `R3/brief/personal/${DAY}/original`, local_date: DAY, scope: "personal", edition: "original" },
      ...{ cutoff, lead: null, coverage: [], sections },
    });
    const changed = `${brief.cutoff.slice(0, -2)}${brief.cutoff.endsWith("AA") ? "BB" : "AA"}`;
    for (const cutoff of [changed, "x", "%%%", "0123456789abcdef.1802430600000000.900"])
      expect(await one.author.tool("publish_brief", edition(cutoff))).toMatchObject({
        ...{ code: "INVALID", issues: [{ path: ["cutoff"], reason: "issue.brief_time" }] },
      });
    expect((await other.author.tool("publish_brief", edition(brief.cutoff))).code).toBe("INVALID");

    const sent = await one.author.tool("publish_brief", edition(brief.cutoff));
    expect(sent).toMatchObject({
      ...{ code: "COMMITTED", data: { complete: true, monitors: [] } },
      readback: { tool: "search_records", arguments: { filter: { kind: "brief", date: DAY } } },
    });
    expect(await one.author.tool("publish_brief", edition(brief.cutoff))).toEqual({ ...sent, code: "REPLAY" });
    const late = { ...edition(brief.cutoff), lead: { text: "Later", records: [] } };
    expect((await one.author.tool("publish_brief", late)).code).toBe("CONFLICT_KEY");
  });
});

describe("search_records", () => {
  it("gives pages of records that belong to one filter", async () => {
    const filter = { kind: "records" };
    for (let n = 0; n < 55; n++)
      await put(stack.admin, "life.obligation", {
        ...{ tenant_id: a.tenant, obligation_id: randomUUID(), domain: "personal", kind: "follow_up", state: "open" },
        ...{ title: `Sample item ${n}`, created_at: "2027-01-10T09:00:00-05:00" },
      });
    const first = await a.author.tool("search_records", { filter });
    expect(first.data.rows).toHaveLength(50);
    const second = await a.author.tool("search_records", { filter, cursor: first.next_cursor });
    const ids = [...first.data.rows, ...second.data.rows].map((row: Any) => row.record.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain(idOf(a.tenant, "EV-NW-0212"));
    const narrower = { ...filter, kinds: ["event"] };
    const stale = await a.author.tool("search_records", { filter: narrower, cursor: first.next_cursor });
    expect(stale.code).toBe("STALE_CURSOR");
  });
  it("says that words and the other filters are not built", async () => {
    const asked = [{ query: "invoice", filter: { kind: "records" } }, { filter: { kind: "health" } }];
    for (const args of asked) expect((await a.author.tool("search_records", args)).code).toBe("CAPABILITY_BLOCKED");
  });
});

describe("the rules of a person", () => {
  const RULES = "/api/v1/rules";
  const given = async () => (await a.author.tool("get_context")).data.rules;
  it("are written, activated, changed and ended by the person, and the assistants get the active ones", async () => {
    const body = { what: "Short sentences.", scope: { kind: "service", service: "SVC-01" } };
    const made = await write("RuleReceipt", RULES, body);
    expect(made).toMatchObject({ row_version: 1, status: "proposed" });
    expect(await given()).toEqual([]);
    const one = `${RULES}/${made.rule_id}`;
    await write("RuleReceipt", `${one}/decisions`, { expected_version: 1, decision: "activate" });
    await write("RuleReceipt", `${one}/versions`, {
      expected_version: 2,
      what: "Very short sentences.",
      reason: "Clearer",
    });
    expect(await given()).toMatchObject([
      { rule_id: made.rule_id, row_version: 3, words: "Very short sentences.", scope: body.scope },
    ]);
    const { rules, left_out } = await read("Rules", RULES);
    expect(left_out).toBe(0);
    expect(rules.find((rule: Any) => rule.rule_id === made.rule_id)).toMatchObject({
      ...{ status: "active", given_to_assistants: true, revisions: [{ row_version: 2 }, { row_version: 1 }] },
    });
    const late = await refusal(`${one}/decisions`, { expected_version: 1, decision: "pause" });
    expect(late).toEqual([412, "STALE_VERSION", []]);
    await write("RuleReceipt", `${one}/decisions`, { expected_version: 3, decision: "retire" });
    expect(await refusal(`${one}/decisions`, { expected_version: 4, decision: "activate" })).toEqual([
      ...[422, "INVALID", ["decision issue.rule_ended"]],
    ]);
    expect(await given()).toEqual([]);
  });
  it("name a rule that Aidar cannot carry out yet, and one that is not there", async () => {
    const rule_id = randomUUID();
    await put(stack.admin, "ops.rules", {
      ...{ tenant_id: a.tenant, rule_id, kind: "live_requirement", rule_text: "Call me", implemented: false },
    });
    const decision = { expected_version: 1, decision: "activate" };
    expect(await refusal(`${RULES}/${rule_id}/decisions`, decision)).toEqual([403, "CAPABILITY_BLOCKED", []]);
    expect(await refusal(`${RULES}/${randomUUID()}/decisions`, decision)).toEqual([404, "NOT_FOUND", []]);
  });
  it("change a limit for the next edition and leave the one of today as it is", async () => {
    const id = (await read("Rules", RULES)).rules.find((rule: Any) => rule.words === "Watch Sample rate").rule_id;
    const change = { key: "L1", limit: term("1.50", "CAD") };
    const wrong = { expected_version: 1, limits: [{ ...change, limit: term("1.50", "USD") }] };
    expect(await refusal(`${RULES}/${id}/versions`, wrong)).toEqual([
      ...[422, "INVALID", ["limits.0.limit.unit issue.unit_differs"]],
    ]);
    await write("RuleReceipt", `${RULES}/${id}/versions`, { expected_version: 1, limits: [change] });
    const shown = await read("Monitor", `/api/v1/monitors/${id}`);
    expect(shown.terms).toMatchObject([{ term: "limit", value: "1.50" }, { term: "close_band" }]);
    expect(shown.series[0].limits).toMatchObject([{ limit: "1.40", state: "close" }]);
  });
  it("have words for every refusal", () => {
    for (const reason of ["rule_ended", "unit_differs", "brief_time"])
      for (const texts of Object.values(MESSAGES)) expect(texts).toHaveProperty([`issue.${reason}`]);
  });
});
