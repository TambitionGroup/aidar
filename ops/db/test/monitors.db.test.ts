// PA-03: the monitors of the Morning Brief (Data Design 14, Product monitors and the limit check). The author sends what
// each source published. Aidar computes the change, the distance, the state and the flag when it stores the brief.
import { randomUUID } from "node:crypto";
import { loadFixtures } from "@aidar/fixtures";
import { beforeAll, describe, expect, it } from "vitest";
import { editionOf, framed } from "./brief-input.ts";
import { seedMorning } from "./day-seed.ts";
import { type Actor, put } from "./seed.ts";
import { callApi, connectClient, keepSessions, useDatabase } from "./suite.ts";

const db = useDatabase("monitors");
let a: Actor;
let author: Buffer;

// biome-ignore lint/suspicious/noExplicitAny: the shape of an answer is compared with the contract in the L3 suite.
type Any = any;
type Term = { value: string | null; unit: string; source: string | null; checked_on: string | null } | null;
const ADDRESS = "https://example.org/values/sample";
const term = (value: string | null, unit = "points"): Term =>
  value === null ? null : { value, unit, source: "Sample term sheet", checked_on: "2027-01-15" };
const limit = (key: string, item: string, side: string, at: Term, band: Term) => ({
  ...{ key, item, side, limit: at, close_band: band },
});
const measured = (key: string, unit = "points") => ({ key, name: `Sample ${key}`, unit, source_address: ADDRESS });
const reading = (item: string, value: string | null, date: string, more: object = {}) =>
  value === null
    ? { item, observed_at: `${date}T06:02:00-05:00`, value, missing_reason: "nothing_published" }
    : {
        ...{ item, observed_at: `${date}T06:02:00-05:00`, published_at: date, value, unit: "points" },
        ...{ source_address: ADDRESS, verified: true, ...more },
      };

async function monitor(name: string, items: object[], limits: object[], more: object = {}, rule: object = {}) {
  const rule_id = randomUUID();
  const made = { type: "financial_product", name, items, limits, ...rule };
  await put(db.admin, "ops.rules", {
    ...{ tenant_id: a.tenant, rule_id, kind: "monitor", rule_text: `Watch ${name}`, monitor: made, status: "active" },
    ...{ activated_by: a.account, activated_at: "2027-01-15T09:00:00-05:00", ...more },
  });
  return rule_id;
}
const change = (id: string, set: string, ...values: unknown[]) =>
  db.admin.query(`update ops.rules set row_version = row_version + 1, ${set} where rule_id = $1`, [id, ...values]);
const work = async (date: string): Promise<Any> =>
  (
    await callApi<Any>(
      db.app,
      ["client", author, "mcp:get_context"],
      "api.get_context",
      {},
      { now: `${date}T06:10:00-05:00` },
    )
  ).data.brief;
const publish = async (date: string, monitors?: object[]): Promise<Any> => {
  const { cutoff } = await work(date);
  const input = editionOf(cutoff, {}, { local_date: date, ...(monitors && { monitors }) });
  return callApi<Any>(db.app, ["client", author, "mcp:publish_brief"], "api.publish_brief", framed(input), {
    ...{ now: `${date}T06:20:00-05:00`, mode: "write" },
  });
};
const edition = async (date: string): Promise<Any> =>
  (
    await callApi<Any>(
      db.app,
      ["user", a.session, "rest:getBrief"],
      "api.get_brief",
      { date },
      { now: `${date}T07:00:00-05:00` },
    )
  ).data.brief;
const line = async (date: string, id: string) => (await edition(date)).monitors.find((m: Any) => m.monitor_id === id);

beforeAll(async () => {
  a = db.seed.actors["U-A1"] as Actor;
  await seedMorning(db.admin, { "WS-A": a, "WS-B": db.seed.actors["U-B1"] as Actor }, 2);
  await keepSessions(db.admin);
  author = await connectClient(db.admin, a, ["aidar.context", "aidar.search", "aidar.brief.write"]);
});

type Case = { id: string; date: string; value: string | null; value_verified: boolean; previous: string } & Any;
const { product_monitor_cases: cases, linked_product_cases: linked } = loadFixtures().get("FX-PAA-PARITY") as Any;
const WORDS: Record<string, string> = { "close to the limit": "close", "limit reached": "reached" };
const stateOf = (text: string) => text.replaceAll(" ", "_");

describe("a product with one lower limit", () => {
  it.each(cases.rows as Case[])("$id", async (row) => {
    // Each case has a product of its own, with an edition of the day before.
    const at = "limit" in row ? row.limit : cases.limit;
    const band = "close_band" in row ? row.close_band : cases.close_band;
    const id = await monitor(row.id, [measured("value")], [limit("L1", "value", "lower", term(at), term(band))]);
    const year = (date: string, n: number) => `2026-${n === 0 ? "04" : "05"}-${date.slice(-2)}`;
    const [before, date] = [year(row.date, 0), year(row.date, 1)];
    const values = (on: string, value: string | null, verified = true) => [
      { monitor_id: id, readings: [reading("value", value, on, { verified })] },
    ];
    expect(await publish(before, values(before, row.previous))).toMatchObject({ outcome: "committed" });
    const receipt = await publish(date, values(date, row.value, row.value_verified));
    const { change: moved, distance, state, flag } = row.expected;
    expect(receipt.data.monitors).toContainEqual({ monitor_id: id, limits: [{ limit: "L1", state: stateOf(state) }] });
    const shown = await line(date, id);
    expect(shown.items[0]).toMatchObject({
      ...{ item: "value", value: row.value, value_verified: row.value_verified, change: moved },
      ...{ missing_reason: row.value === null ? "nothing_published" : null },
      previous: { value: row.previous, date: before },
    });
    expect(shown.limits).toEqual([
      {
        ...{ key: "L1", item: "value", side: "lower", limit: at, close_band: band },
        ...{ unit: at === null ? null : "points", distance, state: stateOf(state), flag: flag && WORDS[flag] },
      },
    ]);
  });
  it("counts the change from the last verified value, over a morning without one", async () => {
    const id = await monitor(
      "Row of days",
      [measured("value")],
      [limit("L1", "value", "lower", term("70.00"), term("5.00"))],
    );
    const rows = (cases.rows as Case[]).filter((r) => cases.rows_that_follow_each_other.includes(r.id));
    expect(rows).toHaveLength(7);
    const first = "2027-03-08";
    await publish(first, [{ monitor_id: id, readings: [reading("value", rows[0]?.previous as string, first)] }]);
    for (const row of rows) {
      const readings = [reading("value", row.value, row.date, { verified: row.value_verified })];
      await publish(row.date, [{ monitor_id: id, readings }]);
      const shown = await line(row.date, id);
      expect([row.id, shown.items[0].previous.value, shown.items[0].change, shown.limits[0].distance]).toEqual([
        ...[row.id, row.previous, row.expected.change, row.expected.distance],
      ]);
    }
  });
});

describe("a product that is linked to two instruments", () => {
  it("judges every limit on its own instrument and side", async () => {
    const limits = linked.limits.map((l: Any) =>
      limit(l.key, l.measured_on, l.side, term(l.limit, linked.unit), term(l.close_band, linked.unit)),
    );
    const id = await monitor("PN-6", [measured("X1", linked.unit), measured("X2", linked.unit)], limits);
    for (const [n, row] of (linked.rows as Any[]).entries()) {
      const date = `2026-06-0${n + 1}`;
      const readings = ["X1", "X2"].map((item) => reading(item, row.values[item], date, { unit: linked.unit }));
      await publish(date, [{ monitor_id: id, readings }]);
      const shown = (await line(date, id)).limits.map((l: Any) => [l.key, l.distance, l.state, l.flag]);
      const wanted = Object.entries(row.expected as Record<string, Any>).map(([key, e]) => [
        ...[key, e.distance, stateOf(e.state), e.flag && WORDS[e.flag]],
      ]);
      expect([row.id, shown]).toEqual([row.id, wanted]);
    }
  });
});

describe("what makes a value or a term uncertain", () => {
  const NONE = { distance: null, state: "unknown", flag: null };
  it("compares nothing in another unit or from another address", async () => {
    const one = [limit("L1", "value", "lower", term("70.00"), term("5.00"))];
    const unit = await monitor("Other unit", [measured("value")], one);
    const address = await monitor("Other address", [measured("value")], one);
    const limited = await monitor(
      "Limit in another unit",
      [measured("value")],
      [
        limit("L1", "value", "lower", term("70.00", "dollars"), term("5.00")),
        limit("L2", "value", "lower", term("70.00"), term("5.00", "dollars")),
      ],
    );
    const date = "2026-07-01";
    await publish(date, [
      { monitor_id: unit, readings: [reading("value", "60.00", date, { unit: "dollars" })] },
      { monitor_id: address, readings: [reading("value", "60.00", date, { source_address: "https://example.org/x" })] },
      { monitor_id: limited, readings: [reading("value", "72.00", date)] },
    ]);
    for (const [id, shownUnit] of [
      [unit, "dollars"],
      [address, "points"],
    ] as const) {
      const shown = await line(date, id);
      expect(shown.items[0]).toMatchObject({ value: "60.00", unit: shownUnit, value_verified: false, change: null });
      expect(shown.limits[0]).toMatchObject(NONE);
    }
    expect((await line(date, limited)).limits).toEqual([
      expect.objectContaining({ key: "L1", limit: "70.00", unit: "dollars", ...NONE }),
      expect.objectContaining({
        key: "L2",
        close_band: null,
        distance: "2.00",
        state: "close_check_not_set",
        flag: null,
      }),
    ]);
  });
  it("does not use a limit that nobody checked", async () => {
    const unchecked = { value: "70.00", unit: "points", source: "Hearsay", checked_on: null };
    const id = await monitor(
      "Unchecked",
      [measured("value")],
      [limit("L1", "value", "lower", unchecked, term("5.00"))],
    );
    await publish("2026-07-02", [{ monitor_id: id, readings: [reading("value", "60.00", "2026-07-02")] }]);
    expect((await line("2026-07-02", id)).limits[0]).toMatchObject({ limit: null, ...NONE });
  });
});

describe("every active monitor has a line", () => {
  it("says that nobody looked when the author sends nothing for one, or not for every item", async () => {
    const left = await monitor("Left out", [measured("value")], [limit("L1", "value", "lower", term("70.00"), null)]);
    const half = await monitor("Half", [measured("one"), measured("two")], []);
    const date = "2026-07-03";
    const receipt = await publish(date, [{ monitor_id: half, readings: [reading("one", "1.00", date)] }]);
    expect(receipt.data.monitors).toContainEqual({ monitor_id: left, limits: [{ limit: "L1", state: "unknown" }] });
    // Without a limit there is a line, and no state.
    expect(receipt.data.monitors).toContainEqual({ monitor_id: half, limits: [] });
    expect((await line(date, left)).items).toEqual([
      expect.objectContaining({
        value: null,
        missing_reason: "not_checked",
        value_verified: false,
        source_address: null,
      }),
    ]);
    expect((await line(date, half)).items.map((i: Any) => [i.item, i.missing_reason])).toEqual([
      ["one", null],
      ["two", "not_checked"],
    ]);
  });
  it("has none for one that is paused or not due on this day, and the author is not asked for it", async () => {
    const weekly = await monitor("Mondays", [measured("value")], [], {}, { type: "other", days: [1] });
    const paused = await monitor("Paused", [measured("value")], [], { status: "paused" });
    const asked = async (date: string) => (await work(date)).monitors.map((m: Any) => m.monitor_id);
    // 6 July 2026 is a Monday.
    expect(await asked("2026-07-06")).toContain(weekly);
    expect(await asked("2026-07-07")).not.toContain(weekly);
    await publish("2026-07-07");
    expect(await line("2026-07-07", weekly)).toBeUndefined();
    expect(await line("2026-07-07", paused)).toBeUndefined();
    expect((await work("2026-07-06")).monitors.find((m: Any) => m.monitor_id === weekly)).toEqual({
      ...{ monitor_id: weekly, name: "Mondays", type: "other" },
      items: [{ item: "value", name: "Sample value", unit: "points", source_address: ADDRESS }],
    });
  });
  it("refuses an unknown monitor or item with its place, and stores nothing", async () => {
    const id = await monitor("Known", [measured("value")], []);
    const date = "2026-07-08";
    const answer = await publish(date, [
      { monitor_id: randomUUID(), readings: [reading("value", "1", date)] },
      { monitor_id: id, readings: [reading("value", "1", date), reading("other", "1", date)] },
    ]);
    expect(answer).toEqual({
      outcome: "invalid",
      issues: [
        { path: ["monitors", 0, "monitor_id"], reason: "issue.not_a_monitor" },
        { path: ["monitors", 1, "readings", 1, "item"], reason: "issue.not_a_monitor" },
      ],
    });
    expect(await edition(date)).toBeNull();
  });
});

describe("the stored result", () => {
  it("stays when the rule changes, and the next edition uses the new version", async () => {
    const at = (value: string) => [limit("L1", "value", "lower", term(value), term("5.00"))];
    const id = await monitor("Changing", [measured("value")], at("70.00"));
    const readings = (date: string) => [{ monitor_id: id, readings: [reading("value", "72.00", date)] }];
    await publish("2026-07-09", readings("2026-07-09"));
    const before = await line("2026-07-09", id);
    await change(id, "monitor = $2", JSON.stringify({ ...rule("Renamed"), limits: at("60.00") }));
    expect(await line("2026-07-09", id)).toEqual(before);
    expect(before).toMatchObject({ name: "Changing", rule_version: 1, limits: [{ limit: "70.00", state: "close" }] });
    await publish("2026-07-10", readings("2026-07-10"));
    expect(await line("2026-07-10", id)).toMatchObject({
      ...{ name: "Renamed", rule_version: 2, limits: [{ limit: "60.00", distance: "12.00", state: "clear" }] },
    });
  });
  const rule = (name: string) => ({ type: "financial_product", name, items: [measured("value")], limits: [] });
  it("keeps the published figures with their own dates, and stands on Home", async () => {
    const id = await monitor("With figures", [measured("value")], []);
    const date = "2026-07-13";
    const figure = { value: "101.25", unit: "points", on: "2026-07-10", source_address: ADDRESS, verified: true };
    await publish(date, [
      { monitor_id: id, readings: [reading("value", "99.5", date, { market_closed: true })], valuation: figure },
    ]);
    const shown = await line(date, id);
    expect(shown).toMatchObject({ reference_figure: null, valuation: figure, items: [{ market_closed: true }] });
    const home = async (now: string) =>
      (await callApi<Any>(db.app, ["user", a.session, "rest:getHome"], "api.home", { device_class: "phone" }, { now }))
        .data.monitors;
    const now = await home(`${date}T08:00:00-05:00`);
    expect(now.date).toBe(date);
    expect(now.rows.find((m: Any) => m.monitor_id === id)).toEqual(shown);
    // The next day shows the lines of the last edition with its date.
    expect((await home("2026-07-14T05:00:00-05:00")).date).toBe(date);
  });
});
describe("a rule of a monitor", () => {
  it("has the shape that the check needs", async () => {
    const good = [limit("L1", "value", "lower", term("70.00"), null)];
    const refused: [string, object[], object[], object?][] = [
      ["no item", [], []],
      ["two items with one key", [measured("value"), measured("value")], []],
      ["a limit on no item", [measured("value")], [limit("L1", "other", "lower", term("70.00"), null)]],
      ["two limits with one key", [measured("value")], [...good, ...good]],
      ["no side", [measured("value")], [limit("L1", "value", "left", term("70.00"), null)]],
      ["a limit that is no number", [measured("value")], [limit("L1", "value", "lower", term("seventy"), null)]],
      ["a band of zero", [measured("value")], [limit("L1", "value", "lower", term("70.00"), term("0.00"))]],
      ["a day that does not exist", [measured("value")], [], { days: [8] }],
      ["an unknown type", [measured("value")], [], { type: "horoscope" }],
    ];
    for (const [name, items, limits, more] of refused)
      await expect(monitor(name, items, limits, {}, more), name).rejects.toThrow(/rules_monitor_shape/);
  });
});
