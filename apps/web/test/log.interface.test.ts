// What changed since the last visit, the Daily Log on Today and its own page (UX 03.4, 15.2; HOME-03, LOG-01). The
// answers are laid into the ones of the service (synthetic; evidence class simulation).
import { randomUUID } from "node:crypto";
import type { Page } from "playwright-core";
import { beforeAll, describe, expect, it } from "vitest";
import { type Browser, pinClock, useStack } from "../../api/test/stack.ts";
import type { DailyLog, Home } from "../src/types.ts";
import { accessibility, newPerson, overflow, pathOf, settled, smallTargets, textOf, usePhone } from "./phone.ts";

const stack = useStack("web_log");
const phone = usePhone(stack);
let a: Browser;
beforeAll(async () => {
  await pinClock(stack, "2027-02-12T21:00:00-05:00"); // a Friday
  a = (await newPerson(stack)).browser;
});

type Changes = NonNullable<Home["data"]["changes"]>;
type Change = Changes["since_last_visit"]["rows"][number];
type Log = DailyLog["data"];
type Entry = Log["entries"][number];
const at = (time: string, day = "2027-02-12") => `${day}T${time}:00-05:00`;
const LAST_VISIT = at("18:20", "2027-02-11");
const RECORD = randomUUID();
const change = (title: string, more: Partial<Change> = {}): Change => ({
  ...{ id: randomUUID(), observed_at: at("06:40"), change: { key: "event.quote_revised" }, title: { text: title } },
  ...{ record_id: RECORD, source_alias: "Gmail • Personal", next_action: null, ...more },
});
const since = (rows: Change[], total = rows.length, last: string | null = LAST_VISIT): Changes => ({
  last_visit_at: last,
  since_last_visit: { total, rows },
});
const totals = (more: Partial<Record<string, number>> = {}) => ({
  ...{ completed: 0, waiting: 0, failed: 0, deferred: 0, pending: 0, approval: 0, ...more },
});
const entry = (title: string, more: Partial<Entry> = {}): Entry => ({
  ...{ id: randomUUID(), kind: "event", occurred_at: at("06:40"), recorded_at: at("06:41"), record_id: RECORD },
  ...{ title: { text: title }, change: { key: "event.quote_revised" }, actor: "job", withdrawn: null, corrects: null },
  ...{ origin: { kind: "source", name: "Gmail • Personal" }, certainty: "evidenced", evidence: [randomUUID()] },
  ...{ self: false },
  ...{ outcome: null, next_action: null, ...more },
});
const OUTCOMES = ["completed", "waiting", "failed", "deferred", "pending", "approval"] as const;
type Group = NonNullable<Log["outcomes"]>[number];
type Act = Group["items"][number]["next_action"];
const outcomes = (more: Partial<Record<(typeof OUTCOMES)[number], [number, string, Group["items"][number]["next"]]>>) =>
  OUTCOMES.map((outcome) => {
    const [total = 0, title = "", next = { key: "next.nothing" }] = more[outcome] ?? [];
    return {
      outcome,
      total,
      items: total ? [{ record_id: RECORD, title: { text: title }, next, next_action: null as Act }] : [],
    };
  });
const BUCKETS = [
  ...["needs_attention", "overdue", "due_today", "waiting_on_others", "approval_needed", "active_reminders"],
  ...["agenda_today", "pending_writeback", "processing_failures"],
];
const counted = (time: string, union: number | null, complete: boolean) => ({
  ...{ at: at(time), coverage_complete: complete },
  counts: Object.fromEntries(
    BUCKETS.map((name, place) => [
      name,
      { value: place === 0 ? union : 0, verified: complete, ...(complete ? {} : { at_least: true }), gap_refs: [] },
    ]),
  ) as unknown as Log["counts"][number]["counts"],
});
const log = (more: Partial<Log> = {}): Log => ({
  ...{ date: "2027-02-12", zone: "America/Toronto", earlier: "2027-02-11", later: null, total: 1 },
  ...{ entries: [entry("Insurance quote")], outcomes: outcomes({}), counts: [], ...more },
});

type World = {
  home?: Partial<Home["data"]>;
  /** What the log answers to these words of the address. */
  log?: (asked: URLSearchParams) => { data: Log; next?: string } | { status: number; code: string };
  /** Runs when the last visit is moved. Nothing means that the service cannot do it. */
  seen?: (world: World) => string;
};
type Body = Record<string, unknown>;
async function opened(world: World, options: Parameters<typeof phone>[1] = {}) {
  const made = await phone(a, options);
  const seen: Body[] = [];
  const asked: string[] = [];
  await made.context.route("**/api/v1/home*", async (route) => {
    const body = (await (await a.fetch("/api/v1/home")).json()) as { coverage: object; data: object };
    Object.assign(body.coverage, { sources_total: 1 }); // not the first use
    Object.assign(body.data, world.home);
    await route.fulfill({ json: body });
  });
  await made.context.route("**/api/v1/settings", async (route) => {
    const request = route.request();
    seen.push({ method: request.method(), ...(request.postDataJSON() as Body) });
    if (!world.seen) return route.fulfill({ status: 503, json: { contract: "aidar.v1", code: "UNAVAILABLE" } });
    const last_visit_at = world.seen(world);
    const data = { receipt_id: randomUUID(), device_class: "phone", last_visit_at, committed_at: last_visit_at };
    await route.fulfill({ json: { contract: "aidar.v1", code: "COMMITTED", data } });
  });
  await made.context.route("**/api/v1/daily-log*", async (route) => {
    const { search, searchParams } = new URL(route.request().url());
    asked.push(search);
    const answer = world.log?.(searchParams) ?? { data: log() };
    if ("code" in answer)
      return route.fulfill({ status: answer.status, json: { contract: "aidar.v1", code: answer.code } });
    const body = (await (await a.fetch("/api/v1/home")).json()) as object;
    await route.fulfill({ json: { ...body, data: answer.data, next_cursor: answer.next ?? null } });
  });
  return { ...made, seen, asked };
}
const lines = (page: Page, table: string): Promise<string[][]> =>
  page
    .getByRole("table", { name: table, exact: true })
    .locator("tbody tr")
    .evaluateAll((all) => {
      // biome-ignore lint/performance/useDomNodeTextContent: the breaks between the lines of a cell count.
      const text = (cell: HTMLElement) => cell.innerText.replace(/\s+/g, " ").trim();
      return all.map((line) => [...(line as HTMLTableRowElement).cells].map(text));
    });
const panel = (page: Page, title: string) =>
  page.locator("section.panel").filter({ has: page.getByRole("heading", { name: title, exact: true }) });
const CHANGED = "What changed since your last visit";

describe("what changed since the last visit", () => {
  const open_action = { label_key: "action.compare_and_decide", kind: "open" };
  it("stands in a table with its time, its source and the next action, five at most", async () => {
    const rows = [
      change("Insurance quote", { next_action: open_action }),
      change("Client call", { observed_at: at("19:05", "2027-02-11"), source_alias: null }),
      ...["Three", "Four", "Five", "Six"].map((title) => change(title)),
    ];
    const { page, open } = await opened({ home: { changes: since(rows, 23) } });
    await open("/");
    const shown = await lines(page, CHANGED);
    expect(shown).toHaveLength(5);
    expect(shown[0]).toEqual(["06:40", "Insurance quote Quote revised Gmail • Personal", "Compare and decide"]);
    expect(shown[1]).toEqual(["Thu 19:05", "Client call Quote revised", "None"]);
    expect(await panel(page, CHANGED).innerText()).toContain("Since Thu 18:20");
    await panel(page, CHANGED).getByRole("link", { name: "5 of 23. Open the Daily Log" }).tap();
    await settled(page);
    expect(pathOf(page)).toBe("/log");
  });
  it("names a change that no record holds without a way to one, and asks for this kind of device", async () => {
    const world: World = { home: { changes: since([change("Battery note", { record_id: null })]) } };
    const { page, open } = await opened(world);
    const asked: string[] = [];
    page.on("request", (request) => request.url().includes("/api/v1/home") && asked.push(request.url()));
    await open("/");
    const table = page.getByRole("table", { name: "What changed since your last visit" });
    expect(await table.innerText()).toContain("Battery note");
    expect(await table.getByRole("link").count()).toBe(0);
    expect(asked.map((url) => new URL(url).search)).toEqual(asked.map(() => "?device_class=phone"));
    expect(asked.length).toBeGreaterThan(0);
  });
  it("says when nothing changed, and says nothing before the first visit or without the answer", async () => {
    const world: World = { home: { changes: since([]) } };
    const { page, open } = await opened(world);
    await open("/");
    expect(await panel(page, CHANGED).innerText()).toContain("No change was recorded since Thu 18:20.");
    world.home = { changes: since([], 0, null) };
    await open("/");
    expect(await panel(page, CHANGED).count()).toBe(0);
    world.home = {};
    await open("/");
    expect(await panel(page, CHANGED).count()).toBe(0);
  });

  /** The service as it moves the visit: what was there before is not new any more. */
  const moving = (): World => ({
    home: { changes: since([change("Insurance quote")]) },
    seen: (world) => {
      world.home = { changes: since([], 0, at("21:00")) };
      return at("21:00");
    },
  });
  it("tells the service once for each visit, and keeps the list until the visit ends", async () => {
    const world = moving();
    const { page, open, seen } = await opened(world);
    await page.clock.install();
    await open("/");
    expect(seen).toEqual([{ method: "PATCH", device_class: "phone", last_seen: expect.any(String) }]);
    // The next count answers from the new visit on. Nobody has read the list yet, so it stays.
    world.home = { changes: since([change("Client call")], 1, at("21:00")) };
    await page.clock.fastForward(61_000);
    await page.getByText("A newer count of").waitFor();
    await page.locator("button.line").tap();
    await settled(page);
    expect((await lines(page, CHANGED)).map(([, what]) => what?.slice(0, 11))).toEqual(["Client call", "Insurance q"]);
    expect(await panel(page, CHANGED).innerText()).toContain("Since Thu 18:20");
    expect(seen).toHaveLength(1);
  });
  it("counts as a new visit after half an hour away, and not after a minute", async () => {
    const world = moving();
    const { page, open, seen } = await opened(world);
    await page.clock.install();
    await open("/");
    const away = async (ms: number) => {
      const look = (state: string) =>
        page.evaluate((now) => {
          Object.defineProperty(document, "visibilityState", { configurable: true, get: () => now });
          document.dispatchEvent(new Event("visibilitychange"));
        }, state);
      await look("hidden");
      await page.clock.fastForward(ms);
      await look("visible");
      await settled(page);
    };
    await away(60_000);
    expect(await lines(page, CHANGED)).toHaveLength(1);
    expect(seen).toHaveLength(1);
    await away(31 * 60_000);
    await expect.poll(() => seen.length).toBe(2);
    expect(await panel(page, CHANGED).innerText()).toContain("No change was recorded since 21:00.");
  });
  it("tells it again with the next copy when no answer came, and loses nothing of the list", async () => {
    const world: World = { home: { changes: since([change("Insurance quote")]) } };
    const { page, open, seen } = await opened(world);
    await page.clock.install();
    await open("/");
    await expect.poll(() => seen.length).toBe(1);
    // It had arrived after all.
    world.home = { changes: since([change("Client call")], 1, at("21:00")) };
    world.seen = () => at("21:01");
    await page.clock.fastForward(61_000);
    await page.locator("button.line").tap();
    await settled(page);
    expect((await lines(page, CHANGED)).map(([, what]) => what?.slice(0, 11))).toEqual(["Client call", "Insurance q"]);
    await expect.poll(() => seen.length).toBe(2);
  });
  it("does not count a page other than Today as a visit, and stays quiet when the service cannot keep it", async () => {
    const { page, open, seen } = await opened({ home: { changes: since([change("Insurance quote")]) } });
    await open("/log");
    expect(seen).toEqual([]);
    await page.locator("nav.tabs a[href='/']").tap();
    await settled(page);
    await expect.poll(() => seen.length).toBe(1);
    expect(await lines(page, CHANGED)).toHaveLength(1);
    expect(await page.getByRole("alert").count()).toBe(0);
  });
});

describe("the log on Today", () => {
  it("says how many entries and what became of the items, and leads to the log", async () => {
    const summary = { date: "2027-02-12", entries: 12, outcomes: totals({ completed: 1, pending: 2 }) };
    const { page, open } = await opened({ home: { log_summary: summary } });
    await open("/");
    const text = await panel(page, "Daily Log").innerText();
    expect(text).toContain("12 entries today");
    expect(text.replace(/\s+/g, " ")).toContain("Completed 1 Pending 2");
    expect(text).not.toContain("Failed");
    await panel(page, "Daily Log").getByRole("link", { name: "Open the Daily Log" }).tap();
    await settled(page);
    expect(pathOf(page)).toBe("/log");
  });
});

describe("the next appointment", () => {
  it("names the other event of an overlap and when it is", async () => {
    const next = {
      ...{ record_id: RECORD, starts_at: at("21:30"), ends_at: at("22:30"), title: { text: "Design review" } },
      ...{ source_alias: null, meeting_brief_available: false, verified_at: null },
      conflict: {
        ...{ record_id: randomUUID(), title: { text: "Call" }, overlap_minutes: 15 },
        ...{ starts_at: at("22:15"), ends_at: at("22:30") },
      },
    };
    const { page, open } = await opened({ home: { next_appointment: next } });
    await open("/");
    expect(await page.locator("section.appointment .with-icon").innerText()).toBe(
      "Overlap from 22:15 to 22:30 with Call",
    );
  });
});

describe("the Daily Log", () => {
  it("begins with what is unfinished, each item with what happens next", async () => {
    const world: World = {
      log: () => ({
        data: log({
          outcomes: outcomes({
            completed: [1, "Client call", { key: "next.nothing" }],
            deferred: [1, "Renewal reminder", { key: "next.remind", params: { date: "2027-03-13" } }],
            pending: [3, "Scope summary", { key: "next.stays_open" }],
          }),
        }),
      }),
    };
    const { page, open } = await opened(world);
    await open("/log");
    expect(await page.locator("header").innerText()).toMatch(/Daily Log\s+Fri 12 Feb 2027 · 1 entry/);
    expect(await lines(page, "What remains unfinished")).toEqual([
      ["Completed", "Client call", "Nothing more to do."],
      ["Deferred", "Renewal reminder", expect.stringMatching(/^You are reminded on .*13 Mar.*\.$/)],
      ["Pending", "Scope summary and 2 more", "Stays open."],
    ]);
    const bar = await panel(page, "What remains unfinished").getByRole("img").getAttribute("aria-label");
    expect(bar).toBe("Items by outcome: Completed 1, Deferred 1, Pending 3");
  });

  it("leads from an item to what its next action names, and from a proposal to the place of the proposals", async () => {
    const given = outcomes({
      failed: [1, "Task", { key: "next.stays_open" }],
      pending: [1, "Statement", { key: "next.your_answer" }],
      approval: [1, "Move the appointment", { key: "next.your_decision" }],
      waiting: [1, "Garage", { key: "next.look_again" }],
    });
    const kinds = { failed: "open_failure", pending: "review_claim", approval: "review_change", waiting: "open" };
    for (const { outcome, items } of given)
      for (const item of items) {
        const kind = kinds[outcome as keyof typeof kinds];
        item.next_action = { kind, label_key: `action.${kind}` };
      }
    const { page, open } = await opened({ log: () => ({ data: log({ outcomes: given }) }) });
    await open("/log");
    const way = (name: string) => page.getByRole("link", { name, exact: true }).getAttribute("href");
    expect(await way("Task")).toBe("/sources");
    expect(await way("Statement")).toBe(`/claim/${RECORD}`);
    expect(await way("Move the appointment")).toBe("/proposals");
    expect(await way("Garage")).toBe(`/item/${RECORD}`);
  });
  it("keeps the time of the event apart from the recording, and says where each entry comes from", async () => {
    const entries = [
      entry("Insurance quote", { recorded_at: at("06:41"), evidence: [randomUUID(), randomUUID()] }),
      entry("Garage called", {
        ...{ certainty: "reported", actor: "client", origin: { kind: "through_client", name: "Assistant A" } },
        ...{ occurred_at: null, recorded_at: at("08:35"), evidence: [], change: { key: "event.created" } },
      }),
      entry("Library card", {
        ...{ certainty: "stated", actor: "user", origin: { kind: "entered", name: null }, evidence: [] },
        ...{ corrects: randomUUID(), occurred_at: at("18:00", "2027-02-10"), record_id: null, self: true },
      }),
      entry("Old plan", { withdrawn: { at: at("20:00"), reason: "It was another day" } }),
    ];
    const { page, open } = await opened({ log: () => ({ data: log({ entries, total: 3 }) }) });
    await open("/log");
    const rows = await lines(page, "Entries");
    expect(rows[0]).toEqual([
      "06:40 recorded 06:41",
      "Insurance quote Quote revised",
      "Aidar from Gmail • Personal Evidence 2",
    ]);
    expect(rows[1]).toEqual([
      "time not said recorded 08:35",
      "Garage called Recorded As reported Not confirmed by you.",
      "Assistant A",
    ]);
    expect(rows[2]?.[0]).toBe("Wed 18:00 recorded 06:41");
    expect(rows[2]?.[1]).toBe("Library card Quote revised Stated by you Corrects an earlier entry, which stays.");
    expect(rows[2]?.[2]).toBe("You");
    expect(rows[3]?.[1]).toContain("Withdrawn It was another day In no count.");
    await page.getByRole("link", { name: "Insurance quote" }).tap();
    await settled(page);
    expect(pathOf(page)).toBe(`/item/${RECORD}`);
  });

  it("names the client and not the source as the one who acted, and another person as such", async () => {
    const entries = [
      entry("Renewal quote", { actor: "client", self: true }),
      entry("Shared date", { actor: "user", origin: { kind: "entered", name: null }, evidence: [] }),
    ];
    const { page, open } = await opened({ log: () => ({ data: log({ entries }) }) });
    await open("/log");
    const rows = await lines(page, "Entries");
    expect(rows.map(([, , who]) => who)).toEqual(["An AI client from Gmail • Personal Evidence 1", "Another person"]);
  });

  it("compares the counts through the day and never draws an unknown one as zero", async () => {
    const counts = [
      counted("07:10", 2, false),
      counted("08:00", 2, false),
      counted("09:20", null, false),
      counted("21:00", 3, true),
    ];
    const { page, open } = await opened({ log: () => ({ data: log({ counts }) }) });
    await open("/log");
    const table = "Counts through the day";
    const heads = await page.getByRole("table", { name: table }).locator("thead th").allInnerTexts();
    expect(heads).toEqual(["Count", "07:10", "09:20", "21:00"]);
    const rows = await lines(page, table);
    expect(rows[0]).toEqual(["Needs attention", "2", "–", "3"]);
    expect(rows).toHaveLength(10);
    expect(rows[9]).toEqual(["Coverage", "Partial", "Partial", "Complete"]);
    expect(await panel(page, table).innerText()).toContain("3 of 4 counts");
  });

  it("leads to the day before and after, and says for another day that what was open is not known", async () => {
    const { page, open, asked } = await opened({
      log: (words) =>
        words.get("date") === "2027-02-11"
          ? { data: log({ date: "2027-02-11", earlier: null, later: "2027-02-12", outcomes: null }) }
          : { data: log() },
    });
    await open("/log");
    await page.getByRole("link", { name: "Thu 11 Feb" }).tap();
    await settled(page);
    expect(asked.at(-1)).toBe("?date=2027-02-11");
    const text = await textOf(page);
    expect(text).toContain("Aidar does not know any more what was open on this day.");
    expect(await page.getByRole("table", { name: "What remains unfinished" }).count()).toBe(0);
    await page.getByRole("link", { name: "Fri 12 Feb" }).tap();
    await settled(page);
    expect(page.url()).toMatch(/\/log\?date=2027-02-12$/);
  });

  it("shows one kind, and the next page at the end of the list", async () => {
    const { page, open, asked } = await opened({
      log: (words) => {
        if (words.get("kind") === "decision") return { data: log({ entries: [] }) };
        if (words.get("cursor")) return { data: log({ entries: [entry("The last one")] }) };
        return { data: log({ total: 2 }), next: "next-page" };
      },
    });
    await open("/log");
    await page.getByRole("button", { name: "Show more" }).tap();
    await settled(page);
    expect((await lines(page, "Entries")).map(([, what]) => what)).toEqual([
      "Insurance quote Quote revised",
      "The last one Quote revised",
    ]);
    expect(await page.getByRole("button", { name: "Show more" }).count()).toBe(0);
    await page.getByRole("button", { name: "Decision", exact: true }).tap();
    await settled(page);
    expect(page.url()).toMatch(/\/log\?kind=decision$/);
    expect(asked.at(-1)).toBe("?kind=decision");
    expect(await textOf(page)).toContain("No entry of this kind on this day.");
  });

  it("begins again when the log changed between two pages", async () => {
    let changed = false;
    const { page, open } = await opened({
      log: (words) => {
        if (words.get("cursor") === "old") {
          changed = true;
          return { status: 409, code: "STALE_CURSOR" };
        }
        if (words.get("cursor")) return { data: log({ entries: [entry("The last one")] }) };
        return {
          data: log({ entries: [entry(changed ? "A new one" : "The first one")] }),
          next: changed ? "new" : "old",
        };
      },
    });
    await open("/log");
    await page.getByRole("button", { name: "Show more" }).tap();
    await settled(page);
    await expect.poll(async () => (await lines(page, "Entries"))[0]?.[1]).toBe("A new one Quote revised");
    expect(await textOf(page)).toContain("The list changed. It begins again.");
  });
});

describe("the layout", () => {
  it.each([
    ["en", 1, 390],
    ["zh-CN", 1, 390],
    ["en", 1, 320],
    ["en", 3.1, 390],
    ["zh-CN", 3.1, 390],
  ])("fits in %s at type size %d and %d points", async (chosen, type, width) => {
    const wide = type > 1 || width === 320;
    const action = { label_key: "action.compare_and_decide", kind: "open" };
    const data = log({
      outcomes: outcomes({
        completed: [1, "Client call", { key: "next.nothing" }],
        failed: [2, "Task", { key: "next.stays_open" }],
      }),
      counts: [counted("07:10", 2, false), counted("09:20", null, false), counted("21:00", 13, true)],
      entries: [entry("Insurance quote"), entry("Garage called", { certainty: "reported", occurred_at: null })],
    });
    const { page, open } = await opened(
      {
        home: {
          changes: since([change("Insurance quote", { next_action: action })], 9),
          log_summary: { date: "2027-02-12", entries: 12, outcomes: totals({ completed: 1, failed: 2, pending: 2 }) },
        },
        log: () => ({ data, next: "more" }),
      },
      { chosen, type, ...(wide && { face: "DejaVu Sans" }) },
    );
    if (width !== 390) await page.setViewportSize({ width, height: 844 });
    for (const path of ["/", "/log"]) {
      await open(path);
      expect([path, await overflow(page), await smallTargets(page)]).toEqual([path, [], []]);
      if (type === 1 && width === 390) expect([path, await accessibility(page)]).toEqual([path, []]);
    }
  });
});
