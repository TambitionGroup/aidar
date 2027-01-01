// W-05: the rules of the interface that need no browser. Synthetic values only.
import { describe, expect, it } from "vitest";
import { countView, firstUse, lateness, memberships, sameContent, throughVisit } from "../src/counts.ts";
import { formatDate, formatDay, formatMoney, formatPercent, formatTime, zoneName } from "../src/format.ts";
import { bestLocale } from "../src/locale.ts";
import { nextCheck } from "../src/refresh.ts";
import { attentionPath, parseRoute } from "../src/route.ts";
import { answerFrom, SHELL } from "../src/static-files.ts";
import { createText, UI } from "../src/text.ts";

const TORONTO = "America/Toronto";

describe("a count", () => {
  it("shows a dash for an unknown number and never a zero", () => {
    expect(countView({ value: null, verified: false, gap_refs: ["g"] })).toEqual({ figure: "–", state: "unknown" });
    expect(countView({ value: 0, verified: true, gap_refs: [] })).toEqual({ figure: "0", state: "verified" });
    expect(countView({ value: 3, verified: true, gap_refs: [] })).toEqual({ figure: "3", state: "verified" });
  });
  it("marks a lower bound as partial", () => {
    expect(countView({ value: 2, verified: false, at_least: true, gap_refs: ["g"] })).toEqual({
      figure: "2",
      state: "partial",
    });
  });
  it("shows no zero at all before a source is connected", () => {
    const gaps = [
      { ref: "none.mail", source_alias: "-", state: "never_checked", unverified_since: null, affects: ["mail"] },
    ];
    const zero = { value: 0, verified: true, gap_refs: [] };
    const counts = { needs_attention: { value: null, verified: false, gap_refs: ["none.mail"] }, overdue: zero };
    expect(firstUse({ complete: false, gaps, sources_total: 0 }, counts)).toBe(true);
    // A record entered by hand has a meaning without any source.
    const one = { ...counts, overdue: { value: 1, verified: true, gap_refs: [] } };
    expect(firstUse({ complete: false, gaps, sources_total: 0 }, one)).toBe(false);
    expect(firstUse({ complete: true, gaps: [], sources_total: 2 }, counts)).toBe(false);
  });
  it("explains why the union is smaller than the sum of its buckets", () => {
    const rows = [
      { rank: 1, buckets: ["overdue", "waiting_on_others", "active_reminders"] },
      { rank: 2, buckets: ["due_today", "approval_needed", "active_reminders"] },
      { rank: 3, buckets: ["due_today", "active_reminders"] },
      { rank: 4, buckets: ["approval_needed", "pending_writeback"] },
      { rank: 5, buckets: ["waiting_on_others"] },
    ];
    expect(memberships(rows)).toEqual({ distinct: 5, total: 7, repeated: [1, 2] });
  });
  it("tells a new reading of the clock from new content", () => {
    const home = { snapshot: "a", as_of: "2027-04-12T12:35:00Z", data: { counts: { overdue: 1 }, next_items: [] } };
    expect(sameContent(home, { ...home, snapshot: "b", as_of: "2027-04-12T12:36:00Z" })).toBe(true);
    expect(sameContent(home, { ...home, data: { ...home.data, counts: { overdue: 2 } } })).toBe(false);
  });
});

describe("the lateness of a record", () => {
  const today = "2027-04-12";
  const now = "2027-04-12T12:35:00+00:00";
  const at = (value: string, state = "current") => ({ label_key: "fact.due", unit: "instant", value, state });
  const of = (due: string | null, facts: ReturnType<typeof at>[] = [], state = "open") =>
    lateness({ due, state, facts }, today, now);
  it("follows the day when no time is recorded", () => {
    expect([of("2027-04-11"), of(today), of("2027-04-13"), of(null)]).toEqual(["overdue", "due", null, null]);
  });
  it("follows the time of today when one is recorded, as the list does", () => {
    expect(of(today, [at("2027-04-12T12:00:00+00:00")])).toBe("overdue");
    expect(of(today, [at("2027-04-12T12:36:00+00:00")])).toBe("due");
    expect(of(today, [at("2027-04-12T12:00:00+00:00", "replaced")])).toBe("due");
  });
  it("is nothing for a record that is closed", () => {
    for (const state of ["done", "cancelled"]) expect(of("2027-04-11", [], state)).toBeNull();
  });
});

describe("dates and amounts", () => {
  it("follow the interface language, with 24 hours and a named zone", () => {
    expect(formatTime("2027-04-12T12:35:00+00:00", TORONTO, "en")).toBe("08:35");
    expect(formatTime("2027-04-12T04:05:00+00:00", TORONTO, "zh-CN")).toBe("00:05");
    expect(zoneName("2027-04-12T12:35:00+00:00", TORONTO)).toBe("EDT");
    expect(formatDate("2027-02-12", TORONTO, "en")).toBe("Fri 12 Feb 2027");
    expect(formatDate("2027-02-12", TORONTO, "zh-CN")).toBe("2027年2月12日 周五");
  });
  it("keep a date without a time on its day, and put an instant on the day of the zone", () => {
    expect(formatDate("2027-04-12", "Pacific/Kiritimati", "en")).toBe("Mon 12 Apr 2027");
    expect(formatDate("2027-04-12T02:00:00Z", TORONTO, "en")).toBe("Sun 11 Apr 2027");
  });
  it("are short when the day is today", () => {
    const today = { today: "2027-04-12", zone: TORONTO, locale: "en" as const };
    expect(formatDay("2027-04-12T12:00:00Z", today)).toBe("today 08:00");
    expect(formatDay("2027-04-12", today)).toBe("today");
    expect(formatDay("2027-04-05T13:00:00Z", today)).toBe("Mon 5 Apr 09:00");
    expect(formatDay("2026-12-31", today)).toBe("Thu 31 Dec 2026");
  });
  it("keep every digit of an amount", () => {
    expect(formatMoney("1460.00")).toBe("1,460.00");
    expect(formatMoney("123456789012345678.10")).toBe("123,456,789,012,345,678.10");
    expect(formatMoney("80.00", true)).toBe("+80.00");
    expect(formatMoney("-1035.5", true)).toBe("−1,035.5");
    expect(formatMoney("0.00", true)).toBe("0.00");
    expect(formatPercent("5.8")).toBe("+5.8%");
  });
});

describe("an address", () => {
  it.each([
    ["/", { screen: "today" }],
    ["/home", { screen: "today" }],
    ["/attention", { screen: "attention", bucket: "needs_attention" }],
    ["/attention?bucket=waiting_on_others", { screen: "attention", bucket: "waiting_on_others" }],
    ["/attention?bucket=nonsense", { screen: "notFound" }],
    ["/agenda", { screen: "agenda", days: 1 }],
    ["/agenda?days=30", { screen: "agenda", days: 30 }],
    ["/agenda?days=400", { screen: "agenda", days: 1 }],
    ["/item/abc-1", { screen: "item", id: "abc-1", evidence: false }],
    ["/item/abc-1/evidence", { screen: "item", id: "abc-1", evidence: true }],
    ["/item/%2e%2e%2fsession", { screen: "notFound" }],
    ["/item/a%zz", { screen: "notFound" }],
    ["/original?reason=moved", { screen: "original", reason: "moved" }],
    ["/original?reason=%3Cb%3E", { screen: "original", reason: "unavailable" }],
    ["/sources", { screen: "sources" }],
    ["/menu", { screen: "menu" }],
    ["/settings", { screen: "settings" }],
    ["/health", { screen: "hub", hub: "health" }],
    ["/knowledge", { screen: "hub", hub: "knowledge" }],
    ["/health/timeline", { screen: "later", surface: "timeline" }],
    ["/service/4", { screen: "service", number: 4 }],
    ["/service/13", { screen: "service", number: 13 }],
    ["/service/0", { screen: "notFound" }],
    ["/service/14", { screen: "notFound" }],
    ["/service/04", { screen: "notFound" }],
    ["/inbox", { screen: "inbox", group: "open" }],
    ["/inbox?group=recent", { screen: "inbox", group: "recent" }],
    ["/inbox/i-1", { screen: "file", id: "i-1" }],
    ["/connect?request=abc", { screen: "connect", request: "abc" }],
    ["/connect?problem=request_not_trusted", { screen: "connect", request: null }],
    ["/connect", { screen: "connect", request: null }],
    ["/anything/else", { screen: "notFound" }],
  ])("%s opens its screen", (path, route) => {
    expect(parseRoute(new URL(path, "https://aidar.test"))).toEqual(route);
  });
  it("of a list names the bucket, except for the one with an address of its own", () => {
    expect(attentionPath("needs_attention")).toBe("/attention");
    expect(attentionPath("agenda_today")).toBe("/attention?bucket=agenda_today");
    expect(attentionPath("overdue")).toBe("/attention?bucket=overdue");
  });
});

describe("the next check of Today", () => {
  const at = { visible: true, checkedAt: 0, interactedAt: 0, validUntil: null };
  it("comes a minute after the last one, and only while the page is visible", () => {
    expect(nextCheck(at, 1000)).toBe(60_000);
    expect(nextCheck({ ...at, visible: false }, 1000)).toBeNull();
  });
  it("comes every five minutes after ten minutes without a touch", () => {
    expect(nextCheck({ ...at, checkedAt: 600_000 }, 600_001)).toBe(900_000);
  });
  it("comes when the counts lose their validity, and not again and again after that", () => {
    expect(nextCheck({ ...at, validUntil: 20_000 }, 1000)).toBe(20_000);
    expect(nextCheck({ ...at, checkedAt: 21_000, validUntil: 20_000 }, 22_000)).toBe(81_000);
  });
});

describe("the service worker", () => {
  const files = [SHELL, "/assets/app-1.js", "/icon-192.png"];
  const ask = (path: string, change: Partial<Parameters<typeof answerFrom>[0]> = {}) =>
    answerFrom(
      { method: "GET", mode: "no-cors", url: `https://aidar.test${path}`, ...change },
      "https://aidar.test",
      files,
    );
  it("answers a listed file from its store and a screen from the network first", () => {
    expect(ask("/assets/app-1.js")).toBe("store");
    expect(ask("/item/abc", { mode: "navigate" })).toBe("network, then shell");
  });
  it.each([
    "/api/v1/home",
    "/api/v1/evidence/x/open",
    "/auth/google/callback?code=x",
    "/oauth/authorize",
    "/mcp",
    "/.well-known/oauth-authorization-server",
  ])("never touches %s", (path) => {
    expect(ask(path)).toBe("leave");
    expect(ask(path, { mode: "navigate" })).toBe("leave");
  });
  it("leaves other hosts, other methods, an unlisted file and a listed name with a query alone", () => {
    expect(ask("/assets/app-1.js", { url: "https://elsewhere.test/assets/app-1.js" })).toBe("leave");
    expect(ask("/assets/app-1.js", { method: "POST" })).toBe("leave");
    expect(ask("/assets/app-0.js")).toBe("leave");
    expect(ask("/assets/app-1.js?x=1")).toBe("leave");
  });
});

describe("the language", () => {
  it("is the choice on this device, then the one of the account, then the one of the browser", () => {
    expect(bestLocale("zh-CN", "en", ["en-CA"])).toBe("zh-CN");
    expect(bestLocale(null, "zh-CN", ["en-CA"])).toBe("zh-CN");
    expect(bestLocale("xx", null, ["fr-CA", "zh-Hans-CN"])).toBe("zh-CN");
    expect(bestLocale(null, null, ["fr-CA"])).toBe("en");
  });
  it("has every text in both languages with the same placeholders", () => {
    const names = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
    for (const [key, text] of Object.entries(UI.en)) {
      const other = UI["zh-CN"][key as keyof typeof UI.en];
      expect([key, other.length > 0, names(other)]).toEqual([key, true, names(text)]);
    }
  });
  it("words a phrase of the service, with its dates in the form of the language", () => {
    const text = createText("en", TORONTO);
    const phrase = { key: "why.waiting_on_review", params: { party: "Body shop", review_on: "2027-04-15" } };
    expect(text.phrase(phrase)).toBe("Waiting for Body shop. Look again on Thu 15 Apr 2027.");
    expect(text.phrase({ key: "why.of_a_later_release" })).toBe("");
  });
});

describe("the list of what changed, during one visit", () => {
  const home = (last_visit_at: string | null, rows: string[], total = rows.length) => ({
    data: { changes: { last_visit_at, since_last_visit: { total, rows } } },
  });
  const [before, now, later] = ["2027-02-11T23:20:00Z", "2027-02-12T12:00:00Z", "2027-02-12T13:00:00Z"];
  const visit = (at: string | null) => ({ at, changes: home(before, ["old"], 9).data.changes });
  it("keeps what was there when the visit was told, below what came since", () => {
    const both = home(before, ["new", "old"], 10);
    expect(throughVisit(home(now, ["new"]), visit(now))).toEqual(both);
    // The same moment in another offset, and a visit whose answer is still on its way.
    expect(throughVisit(home("2027-02-12T07:00:00-05:00", ["new"]), visit(now))).toEqual(both);
    expect(throughVisit(home(now, ["new"]), visit(null))).toEqual(both);
  });
  it("leaves the answer alone when the service did not move the visit, or another page moved it", () => {
    for (const [answer, held] of [
      [home(before, ["new", "old"]), visit(null)],
      [home(later, ["new"]), visit(now)],
      [home(now, ["new"]), null],
      [{ data: {} }, visit(now)],
    ] as const)
      expect(throughVisit(answer, held)).toBe(answer);
  });
});
