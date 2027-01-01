// XO-04 with PA-03: the shapes of the Morning Brief, its monitors, the rules, and the reading that the brief author needs.
import { describe, expect, it } from "vitest";
import { MESSAGES, PENDING, REST, ROLES, schemas, TOOLS, toolOutput } from "../src/index.ts";

const ID = "7b0d1a52-3c55-4f0e-9a53-2f4f5f7c1e11";
const AT = "2027-02-12T06:04:00-05:00";
const ok = (name: keyof typeof schemas, value: unknown) => schemas[name].safeParse(value).success;
const issues = (name: keyof typeof schemas, value: unknown) =>
  (schemas[name].safeParse(value).error?.issues ?? []).map((i) => i.path.join("."));

const CODES = Array.from({ length: 12 }, (_, i) => `MB-${String(i + 1).padStart(2, "0")}`);
const record = { kind: "event", id: ID, version: 2 };
const nothing = { state: "nothing" };
const written = {
  state: "written",
  text: "Two meetings overlap.",
  records: [record],
  items: [{ text: "Overlap 10:30", mark: "observed", records: [record] }],
};
const section = (code: string, general: object = nothing, health: object[] = []) => ({ code, general, health });
const brief = {
  ...{ request_key: "R3/brief/personal/2027-02-12/original", local_date: "2027-02-12", scope: "personal" },
  ...{ edition: "original", cutoff: "k1.synthetic", lead: { text: "A busy morning.", records: [record] } },
  coverage: [{ name: "Exchange rates", outcome: "completed", read_through: AT }],
  sections: CODES.map((code) => section(code, code === "MB-02" ? written : nothing)),
};
const withSection = (at: number, value: object) => ({ ...brief, sections: brief.sections.with(at, value as never) });

describe("what the author sends", () => {
  it("is one edition with the twelve sections in their order", () => {
    expect(ok("PublishBriefInput", brief)).toBe(true);
    expect(ok("PublishBriefInput", { ...brief, lead: null })).toBe(true);
    expect(ok("PublishBriefInput", { ...brief, sections: brief.sections.slice(1) })).toBe(false);
    expect(issues("PublishBriefInput", withSection(3, section("MB-05")))).toEqual(["sections.3.code"]);
    for (const wrong of [
      { scope: "family" },
      { edition: "second" },
      { cutoff: "" },
      { author: "x" },
      { complete: true },
    ])
      expect([wrong, ok("PublishBriefInput", { ...brief, ...wrong })]).toEqual([wrong, false]);
  });
  it("says of each part that it is written, empty, or a gap with its reason", () => {
    const general = (part: object) => ok("PublishBriefInput", withSection(1, section("MB-02", part)));
    expect(general({ state: "gap", reason: "The page did not answer." })).toBe(true);
    expect(general({ state: "gap" })).toBe(false);
    expect(general({ state: "nothing", text: "x" })).toBe(false);
    expect(general({ ...written, text: null })).toBe(true);
    expect(general({ ...written, text: null, items: [] })).toBe(false);
    expect(general({ ...written, reason: "x" })).toBe(false);
  });
  it("gives the health of a person a part of its own, one for each person", () => {
    const health = { person: ID, part: written };
    expect(ok("PublishBriefInput", withSection(1, section("MB-02", nothing, [health])))).toBe(true);
    expect(issues("PublishBriefInput", withSection(1, section("MB-02", nothing, [health, health])))).toEqual([
      "sections.1.health.1.person",
    ]);
  });
  it("marks an item that names no record as not verified, and nothing else", () => {
    const item = (mark: string, records: object[]) =>
      issues(
        "PublishBriefInput",
        withSection(1, section("MB-02", { ...written, items: [{ text: "x", mark, records }] })),
      );
    for (const mark of ["observed", "carried_forward", "prior_edition", "not_verified"])
      expect(item(mark, [record])).toEqual([]);
    expect(item("not_verified", [])).toEqual([]);
    for (const mark of ["observed", "carried_forward", "prior_edition"])
      expect([mark, item(mark, [])]).toEqual([mark, ["sections.1.general.items.0.mark"]]);
    expect(item("certain", [record])).toHaveLength(1);
  });
  it("reports of a monitor what its source published and never a state", () => {
    const reading = {
      ...{ item: "price", observed_at: AT, published_at: "2027-02-11", value: "75.00", unit: "points" },
      ...{ source_address: "https://example.org/product", verified: true },
    };
    const missing = { item: "price", observed_at: AT, value: null, missing_reason: "nothing_published" };
    const monitor = (...readings: object[]) => ({ ...brief, monitors: [{ monitor_id: ID, readings }] });
    expect(ok("PublishBriefInput", monitor(reading))).toBe(true);
    expect(ok("PublishBriefInput", monitor({ ...reading, market_closed: true }, { ...missing, item: "x2" }))).toBe(
      true,
    );
    for (const wrong of [
      { ...reading, change: "1.00" },
      { ...reading, state: "close" },
      { ...reading, flag: "close" },
      { ...reading, distance: "5.00" },
      { ...reading, value: null },
      { ...reading, source_address: "http://example.org/product" },
      { ...reading, source_address: "https://name:word@example.org/product" },
      { ...missing, missing_reason: "not_checked" },
      { item: "price", observed_at: AT, value: null },
    ])
      expect([wrong, ok("PublishBriefInput", monitor(wrong))]).toEqual([wrong, false]);
    expect(issues("PublishBriefInput", monitor(reading, reading))).toEqual(["monitors.0.readings.1.item"]);
    const one = { monitor_id: ID, readings: [reading] };
    expect(issues("PublishBriefInput", { ...brief, monitors: [one, one] })).toEqual(["monitors.1.monitor_id"]);
    const figure = {
      value: "100.00",
      unit: "points",
      on: "2027-02-01",
      source_address: "https://example.org/terms",
      verified: true,
    };
    expect(
      ok("PublishBriefInput", { ...brief, monitors: [{ ...one, reference_figure: figure, valuation: figure }] }),
    ).toBe(true);
  });
});

describe("the edition as it is read", () => {
  const part = { ...written, state: "written", reason: null, unverified: [], people: [] };
  const edition = {
    ...{ brief_id: ID, edition: "original", canonical: true, author: "Assistant", cutoff: AT, published_at: AT },
    ...{ complete: true, shown_in_part: false, lead: { text: "A busy morning.", records: [] } },
    coverage: { complete: true, gaps: [] },
    author_coverage: brief.coverage,
    sections: CODES.map((code) => ({ code, parts: [part] })),
    delivery: [{ stage: "generated", at: AT }],
    monitors: [],
  };
  const day = {
    date: "2027-02-12",
    zone: "America/Toronto",
    earlier: null,
    later: null,
    state: "published",
    brief: edition,
  };
  it("is there, missing or not due, and only a published one has content", () => {
    expect(schemas.BriefDay.safeParse(day).error).toBeUndefined();
    for (const state of ["missing", "not_due"]) {
      expect(ok("BriefDay", { ...day, state, brief: null })).toBe(true);
      expect(ok("BriefDay", { ...day, state })).toBe(false);
    }
    expect(ok("BriefDay", { ...day, brief: null })).toBe(false);
  });
  it("has one place for the notice that something is withheld, and none for what or why", () => {
    for (const name of ["withheld", "withheld_total", "withheld_reason"])
      expect([name, ok("BriefDay", { ...day, brief: { ...edition, [name]: 1 } })]).toEqual([name, false]);
  });
  it("is what search_records gives back for a date", () => {
    const { earlier: _e, later: _l, ...found } = day;
    expect(schemas.SearchResult.safeParse({ kind: "brief", ...found }).error).toBeUndefined();
    const readback = { tool: "search_records", arguments: { filter: { kind: "brief", date: "2027-02-12" } } };
    const receipt = { receipt_id: ID, committed_at: AT, brief_id: ID, local_date: "2027-02-12", complete: true };
    const monitors = [{ monitor_id: ID, limits: [{ limit: "L1", state: "close" }] }];
    const result = { contract: "aidar.v1", code: "COMMITTED", data: { ...receipt, monitors }, readback };
    expect(toolOutput("BriefReceipt", true).safeParse(result).error).toBeUndefined();
  });
});

describe("search_records", () => {
  it("lists kinds of records in a window without words, or one brief", () => {
    for (const filter of [
      { kind: "records" },
      { kind: "records", kinds: ["event", "obligation"], from: "2027-02-12", to: "2027-02-19", changed_since: AT },
      { kind: "brief", date: "2027-02-12" },
      { kind: "health" },
      { kind: "kept_report" },
      { kind: "family" },
    ])
      expect([filter, ok("SearchRecordsInput", { filter })]).toEqual([filter, true]);
    expect(ok("SearchRecordsInput", { filter: { kind: "records" }, query: "insurance" })).toBe(true);
    for (const filter of [
      { kind: "records", kinds: [] },
      { kind: "records", kinds: ["mail"] },
      { kind: "brief" },
      { kind: "all" },
    ])
      expect([filter, ok("SearchRecordsInput", { filter })]).toEqual([filter, false]);
  });
});

describe("rules", () => {
  it("a new one has its words and its scope, and is activated only on request", () => {
    const rule = { what: "Write amounts with their currency.", scope: { kind: "everything" } };
    expect(ok("NewRuleInput", rule)).toBe(true);
    expect(ok("NewRuleInput", { ...rule, scope: { kind: "service", service: "SVC-02" }, activate: true })).toBe(true);
    expect(ok("NewRuleInput", { ...rule, scope: { kind: "source", source: ID }, concerns_health_of: ID })).toBe(true);
    for (const wrong of [{ what: "" }, { what: "x".repeat(501) }, { scope: { kind: "service" } }, { status: "active" }])
      expect([wrong, ok("NewRuleInput", { ...rule, ...wrong })]).toEqual([wrong, false]);
  });
  it("a version changes words, scope or limits against the version that was seen", () => {
    const limit = {
      key: "L1",
      limit: { value: "70.00", unit: "points", source: "Term sheet", checked_on: "2027-02-01" },
    };
    for (const change of [
      { what: "New words" },
      { limits: [limit] },
      { limits: [{ item: "price", side: "lower", limit: null, close_band: null }] },
      { limits: [{ key: "L1", removed: true }] },
    ])
      expect([change, ok("RuleVersionInput", { expected_version: 1, ...change })]).toEqual([change, true]);
    expect(ok("RuleVersionInput", { expected_version: 1 })).toBe(false);
    expect(ok("RuleVersionInput", { what: "New words" })).toBe(false);
    for (const wrong of [{ key: "L1", removed: false }, { side: "lower" }, { key: "L1", state: "clear" }])
      expect([wrong, ok("RuleVersionInput", { expected_version: 1, limits: [wrong] })]).toEqual([wrong, false]);
  });
  it("a decision is one of four, against the version that was seen", () => {
    for (const decision of ["activate", "reject", "pause", "retire"])
      expect(ok("RuleDecisionInput", { expected_version: 1, decision, reason: "As agreed" })).toBe(true);
    expect(ok("RuleDecisionInput", { expected_version: 1, decision: "resume" })).toBe(false);
    expect(ok("RuleDecisionInput", { decision: "activate" })).toBe(false);
  });
});

describe("what is built", () => {
  it("has a schema and is pending no longer", () => {
    const pending = new Set([...PENDING.tools, ...PENDING.routes].map(({ name }) => name));
    for (const name of ["publish_brief", "search_records"]) {
      expect([name, pending.has(name), TOOLS.some((t) => t.name === name)]).toEqual([name, false, true]);
    }
    const routes = [
      "get /api/v1/briefs/{date}",
      "get /api/v1/monitors/{id}",
      "get /api/v1/rules",
      "post /api/v1/rules",
    ];
    for (const route of [...routes, "post /api/v1/rules/{id}/versions", "post /api/v1/rules/{id}/decisions"])
      expect([route, pending.has(route), REST.some((o) => `${o.method} ${o.path}` === route)]).toEqual([
        route,
        false,
        true,
      ]);
  });
  it("has a text for each reason that the new functions give", () => {
    for (const reason of [
      "record_gone",
      "health_part",
      "brief_time",
      "too_many_rules",
      "unit_differs",
      "zero_band",
      "day_ahead",
    ])
      for (const texts of Object.values(MESSAGES))
        expect(texts).toHaveProperty([`issue.${reason}`], expect.any(String));
  });
  it("lets the brief author work, with the cutoff, the twelve sections and the reading back", () => {
    const pack = ROLES.find((p) => p.id === "R3");
    expect(pack?.waits_for).toBeNull();
    const text = JSON.stringify(pack);
    for (const word of ["cutoff", "gap", "same request_key", "filter brief"]) expect(text).toContain(word);
  });
});
