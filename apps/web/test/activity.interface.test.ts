// Activity and Run Log (UX 21.4; REL-03, REL-05, FAM-04). The answers are laid over the service, apart from the closing
// of a line, which is sent as the contract says (synthetic; evidence class simulation).
import { randomUUID } from "node:crypto";
import type { Page } from "playwright-core";
import { beforeAll, describe, expect, it } from "vitest";
import { type Browser, pinClock, useStack } from "../../api/test/stack.ts";
import type { Activity, Home } from "../src/types.ts";
import { accessibility, newPerson, overflow, pathOf, settled, smallTargets, textOf, usePhone } from "./phone.ts";

const stack = useStack("web_activity");
const phone = usePhone(stack);
let a: Browser;
beforeAll(async () => {
  await pinClock(stack, "2027-02-12T21:00:00-05:00"); // a Friday
  a = (await newPerson(stack)).browser;
});

type Group<Name> = Extract<Activity["data"], { group: Name }>;
type Run = Group<"runs">["rows"][number];
type Exception = Group<"exceptions">["rows"][number];
const at = (time: string, day = "2027-02-12") => `${day}T${time}:00-05:00`;
const RECORD = randomUUID();
const run = (more: Partial<Run> = {}): Run => ({
  ...{ id: randomUUID(), label: null, domain: "daily", kind: "mail_slot", origin: "scheduled" },
  ...{ slot: { date: "2027-02-12", time: "08:00", zone: "America/Toronto" }, started_at: at("08:00") },
  ...{ ended_at: at("08:03"), state: "complete", scope: null, coverage: [], counts: {}, rule_version: null },
  ...{ summary: null, next_step: null, next_review_on: null, ...more },
});
const days = (more: Record<string, Partial<Record<string, number>>> = {}) =>
  ["06", "07", "08", "09", "10", "11", "12"].map((day) => ({
    ...{ date: `2027-02-${day}`, running: 0, complete: 0, partial: 0, blocked: 0, failed: 0, ...more[day] },
  }));
const runs = (more: Partial<Group<"runs">> = {}): Group<"runs"> => ({
  ...{ group: "runs", days: days({ "11": { complete: 3, failed: 1 }, "12": { complete: 2 } }), unattended: [] },
  ...{ rows: [run()], ...more },
});
const line = (more: Partial<Exception> = {}): Exception => ({
  ...{ id: randomUUID(), row_version: 1, kind: "held_message", object_kind: "item", record_id: null },
  ...{ source_alias: "Gmail • Personal", evidence: randomUUID(), reason: "several_matches" },
  ...{ first_seen: at("06:10", "2027-02-11"), last_seen: at("07:10"), state: "open" },
  ...{ next_action: "action.close_line", answer: "close", closed: null, ...more },
});
const exceptions = (rows: Exception[], open = rows.length): Group<"exceptions"> => ({
  ...{ group: "exceptions", open, rows },
});
type Answer = { data: Activity["data"]; next?: string } | undefined;
async function opened(answer: (asked: URLSearchParams) => Answer, options: Parameters<typeof phone>[1] = {}) {
  const made = await phone(a, options);
  const asked: string[] = [];
  const closings: { path: string; body: unknown }[] = [];
  await made.context.route("**/api/v1/activity*", async (route) => {
    const { search, searchParams } = new URL(route.request().url());
    asked.push(search);
    const given = answer(searchParams);
    const body = (await (await a.fetch("/api/v1/home")).json()) as object;
    await route.fulfill({ json: { ...body, data: given?.data, next_cursor: given?.next ?? null } });
  });
  await made.context.route("**/api/v1/exceptions/*/closure", async (route) => {
    closings.push({ path: new URL(route.request().url()).pathname, body: route.request().postDataJSON() });
    const data = { receipt_id: randomUUID(), exception_id: randomUUID(), row_version: 2, disposition: "closed" };
    await route.fulfill({
      json: { contract: "aidar.v1", code: "COMMITTED", data: { ...data, committed_at: at("21:00") } },
    });
  });
  return { ...made, asked, closings };
}
const lines = (page: Page, table: string): Promise<string[][]> =>
  page
    .getByRole("table", { name: table, exact: true })
    .locator("tbody tr")
    .evaluateAll((all) =>
      all.map((row) =>
        // biome-ignore lint/performance/useDomNodeTextContent: the breaks between the lines of a cell count.
        [...(row as HTMLTableRowElement).cells].map((cell) => cell.innerText.replace(/\s+/g, " ").trim()),
      ),
    );
const panel = (page: Page, title: string) =>
  page.locator("section.panel").filter({ has: page.getByRole("heading", { name: title, exact: true }) });

describe("the runs", () => {
  it("begin with seven days by end state, and lead to the week before", async () => {
    const { page, open, asked } = await opened(() => ({ data: runs() }));
    await open("/activity");
    const week = await lines(page, "Runs of the week");
    expect(week).toHaveLength(7);
    expect(week[0]).toEqual(["Fri 12 Feb", "2 Complete"]);
    expect(week[1]).toEqual(["Thu 11 Feb", "3 Complete 1 Failed"]);
    expect(week[2]).toEqual(["Wed 10 Feb", "No run"]);
    const bar = await panel(page, "Runs of the week").getByRole("img").getAttribute("aria-label");
    expect(bar).toBe("Runs by end state: Complete 5, Failed 1");
    await page.getByRole("link", { name: "Earlier" }).tap();
    await settled(page);
    expect(asked.at(-1)).toBe("?group=runs&until=2027-02-05");
    expect(page.url()).toMatch(/\/activity\?until=2027-02-05$/);
  });

  it("say what each run did, and never a stage without a number", async () => {
    const counts = { discovered: 12, read: 10 };
    const one = run({
      ...{ state: "partial", counts, summary: "Two messages were not read", next_step: "Read them again" },
      ...{
        rule_version: "R-7",
        coverage: [{ source_alias: "Gmail • Personal", folder_class: "inbox", outcome: "partial" }],
      },
    });
    const { page, open } = await opened(() => ({ data: runs({ rows: [one, run({ origin: "manual" })] }) }));
    await open("/activity");
    const first = panel(page, "Runs").locator("details").first();
    expect(await first.locator("summary").innerText()).toMatch(/08:00\s*–\s*08:03[\s\S]*Partial/);
    await first.locator("summary").tap();
    const text = (await first.innerText()).replace(/\s+/g, " ");
    for (const part of ["12", "10", "Two messages were not read", "Read them again", "R-7", "Gmail • Personal"])
      expect(text).toContain(part);
    expect(await panel(page, "Runs").locator("details").nth(1).innerText()).toContain("Manual, does not count");
  });

  it("are called unattended only after three in a row", async () => {
    const unattended = [
      { kind: "mail_slot", passes: 2, required: 3 as const, last_pass_at: at("08:03") },
      { kind: "morning_brief", passes: 3, required: 3 as const, last_pass_at: null },
    ];
    const { page, open } = await opened(() => ({ data: runs({ unattended }) }));
    await open("/activity");
    const rows = await lines(page, "Scheduled runs in a row");
    expect(rows.map(([, passes]) => passes)).toEqual(["2 of 3", "3 of 3 Unattended"]);
  });
});

describe("the exceptions", () => {
  it("say what is open, since when, and what to do, each with its own way", async () => {
    const rows = [
      line(),
      line({ object_kind: "event", record_id: RECORD, answer: "waiting_amount", next_action: "action.choose_amount" }),
      line({
        ...{ state: "resolved", answer: null, next_action: null },
        closed: { at: at("20:00"), reason: "not_needed", by_person: true, note: "An old one" },
      }),
    ];
    const { page, open } = await opened(() => ({ data: exceptions(rows, 2) }));
    await open("/activity?group=exceptions");
    expect(await panel(page, "Exceptions").innerText()).toContain("2 open");
    const shown = await lines(page, "Exceptions");
    expect(shown[0]?.[1]).toBe("First Thu 06:10 Last 07:10");
    expect(shown[2]?.[2]).toBe("Closed 20:00 Not needed An old one");
    await page.getByRole("link", { name: "Choose the amount" }).tap();
    await settled(page);
    expect(pathOf(page)).toBe(`/item/${RECORD}`);
  });
  it("are reached from a message on Today that no record holds", async () => {
    const { context, page, open } = await opened(() => ({ data: exceptions([line()]) }));
    await context.route("**/api/v1/home*", async (route) => {
      const home = (await (await a.fetch("/api/v1/home")).json()) as Home;
      const item = {
        ...{ record_id: RECORD, rank: 1, title: { neutral_key: "title.message_waits" }, service: null },
        ...{ buckets: ["processing_failures"], status: "failed", deadline: null, starts_at: null, ends_at: null },
        ...{ remind_on: null, reason: { key: "why.message_waits" }, secondary_action: null, evidence_count: 1 },
        ...{ next_action: { label_key: "action.close_line", kind: "close_line" }, waiting_party: null },
      };
      const coverage = { ...home.coverage, sources_total: 1 };
      await route.fulfill({ json: { ...home, coverage, data: { ...home.data, next_items: [item] } } });
    });
    await open("/");
    await page.getByRole("heading", { name: "A message waits for your answer" }).waitFor();
    expect(await page.locator(`a[href*="${RECORD}"]`).count()).toBe(0);
    await page.getByRole("link", { name: "File it by hand and close this line" }).tap();
    await settled(page);
    expect(new URL(page.url()).search).toBe("?group=exceptions");
    expect(await lines(page, "Exceptions")).toHaveLength(1);
  });
  it("say that an empty list proves nothing", async () => {
    const { page, open } = await opened(() => ({ data: exceptions([]) }));
    await open("/activity?group=exceptions");
    expect(await textOf(page)).toContain("No open exception. An empty list is no proof that nothing was missed.");
  });
  it("are closed with a reason of the person, against the version that the page showed", async () => {
    const one = line();
    let closed = false;
    const { page, open, closings } = await opened(() => ({ data: exceptions(closed ? [] : [one]) }));
    await open("/activity?group=exceptions");
    await page.getByRole("button", { name: "Close this line" }).tap();
    const save = page.getByRole("button", { name: "Close it" });
    await save.tap();
    expect(await page.getByRole("alert").innerText()).toContain("Choose a reason first.");
    expect(closings).toEqual([]);
    await page.getByRole("button", { name: "Handled elsewhere" }).tap();
    await page.getByLabel("Note, if you like").fill("By phone");
    closed = true;
    await save.tap();
    await page.getByText("The line is closed.").waitFor();
    expect(closings).toEqual([
      {
        path: `/api/v1/exceptions/${one.id}/closure`,
        body: { expected_version: 1, reason: "handled_elsewhere", note: "By phone" },
      },
    ]);
    expect(await textOf(page)).toContain("No open exception.");
  });
});

describe("receipts and audit", () => {
  const who = (kind: "user" | "client" | "job", name: string | null = null, self = true) => ({ kind, name, self });
  it("say when, who, what and the result, and name no content", async () => {
    const receipt = { id: randomUUID(), operation: "submit_event", code: "HELD" as const, committed_at: at("07:05") };
    const audit = { id: randomUUID(), action: "close_exception", object_kind: "exception", outcome: "committed" };
    const { page, open } = await opened((asked) => ({
      data:
        asked.get("group") === "receipts"
          ? { group: "receipts", rows: [{ ...receipt, who: who("client", "Assistant A") }] }
          : {
              group: "audit",
              rows: [
                { ...audit, who: who("user"), reason: null, occurred_at: at("20:00", "2027-02-11") },
                { ...audit, id: randomUUID(), who: who("user", null, false), reason: null, occurred_at: at("19:00") },
                { ...audit, id: randomUUID(), who: who("job", null, false), reason: null, occurred_at: at("18:00") },
              ],
            },
    }));
    await open("/activity?group=receipts");
    const [first] = await lines(page, "Receipts");
    expect([first?.[0], first?.[2]]).toEqual(["07:05 Assistant A", "Held"]);
    await page.getByRole("button", { name: "Audit", exact: true }).tap();
    await settled(page);
    expect((await lines(page, "Audit")).map(([when]) => when)).toEqual([
      "Thu 20:00 You",
      "19:00 Another person",
      "18:00 Aidar",
    ]);
  });
  it("say when there is nothing, and show the next page", async () => {
    const receipt = () => ({ id: randomUUID(), operation: "submit_event", code: "COMMITTED" as const });
    const rows = () => [{ ...receipt(), committed_at: at("07:05"), who: who("user") }];
    const { page, open } = await opened((asked) =>
      asked.get("group") === "audit"
        ? { data: { group: "audit", rows: [] } }
        : { data: { group: "receipts", rows: rows() }, ...(!asked.get("cursor") && { next: "more" }) },
    );
    await open("/activity?group=receipts");
    await page.getByRole("button", { name: "Show more" }).tap();
    await settled(page);
    expect(await lines(page, "Receipts")).toHaveLength(2);
    await open("/activity?group=audit");
    expect(await textOf(page)).toContain("Nothing is recorded yet.");
  });
});

describe("the layout", () => {
  it.each([
    ["en", 1, 390],
    ["zh-CN", 1, 390],
    ["en", 1, 320],
    ["en", 3.1, 390],
  ])("fits in %s at type size %d and %d points", async (chosen, type, width) => {
    const wide = type > 1 || width === 320;
    const { page, open } = await opened(
      (asked) => ({
        data:
          asked.get("group") === "runs"
            ? runs({
                rows: [run({ counts: { discovered: 1200, read: 10, eligible: 3 }, summary: "All was read" }), run()],
                unattended: [{ kind: "mail_slot", passes: 2, required: 3, last_pass_at: at("08:03") }],
              })
            : exceptions([line(), line({ answer: "location" })]),
      }),
      { chosen, type, ...(wide && { face: "DejaVu Sans" }) },
    );
    if (width !== 390) await page.setViewportSize({ width, height: 844 });
    for (const path of ["/activity", "/activity?group=exceptions"]) {
      await open(path);
      await page.locator("details, td button").first().tap();
      expect([path, await overflow(page), await smallTargets(page)]).toEqual([path, [], []]);
      if (type === 1 && width === 390) expect([path, await accessibility(page)]).toEqual([path, []]);
    }
  });
});
