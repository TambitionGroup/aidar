// The agenda: the confirmed entries of a range of days, what overlaps, which day is verified, and what is only proposed
// (UX 16.1; ACT-02, ACT-03, ACT-10, BOX-04, NUM-02). The answers are laid over the service and read as the contract
// says (synthetic; evidence class simulation).
import { randomUUID } from "node:crypto";
import { Agenda as AgendaData, SameAppointmentInput, Tasks as TasksData } from "@aidar/contracts";
import type { Page } from "playwright-core";
import { beforeAll, describe, expect, it } from "vitest";
import { type Browser, pinClock, useStack } from "../../api/test/stack.ts";
import type { Agenda, Home } from "../src/types.ts";
import { accessibility, newPerson, overflow, smallTargets, textOf, usePhone } from "./phone.ts";

const stack = useStack("web_agenda");
const phone = usePhone(stack);
let a: Browser;
beforeAll(async () => {
  await pinClock(stack, "2027-02-12T07:10:00-05:00");
  a = (await newPerson(stack)).browser;
});

type Data = Agenda["data"];
type Entry = Data["entries"][number];
const at = (time: string, day = "2027-02-12") => `${day}T${time}:00-05:00`;
const WORK = { source: randomUUID(), alias: "Work" };
const READ = at("07:05");
const entry = (title: string, start: string | null, end: string | null, more: Partial<Entry> = {}): Entry => ({
  ...{ occurrence_id: randomUUID(), row_version: 1, kind: "meeting", title: { text: title }, start, end, zone: null },
  ...{ all_day: null, place: null, calendar: WORK, response: "accepted", tentative: false, last_read_at: READ },
  ...{ not_seen: false, not_at_provider: false, earlier: null, difference_open: false, same_as: null, conflicts: [] },
  ...{ evidence: null, meeting_brief: false, ...more },
});
const overlapping = (other: Entry, from: string, to: string, minutes: number) => [
  {
    ...{ occurrence_id: other.occurrence_id, title: other.title, from, to, minutes, calendar: WORK },
    ...{ last_read_at: READ, evidence: null },
  },
];
const day = (date: string, entries: number, verified = true) => ({
  ...{ date, verified, verified_at: verified ? READ : at("22:00", "2027-02-11"), entries },
});
const REVIEW = entry("Northwind weekly review", at("10:00"), at("10:45"), { meeting_brief: true });
const CALL = entry("Client call", at("10:30"), at("11:00"));
REVIEW.conflicts = overlapping(CALL, at("10:30"), at("10:45"), 15);
CALL.conflicts = overlapping(REVIEW, at("10:30"), at("10:45"), 15);
const agenda = (more: Partial<Data> = {}): Data => ({
  ...{ from: "2027-02-12", to: "2027-02-12", zone: "America/Toronto", days: [day("2027-02-12", 2)] },
  calendars: [{ ...WORK, last_read_at: READ, through: "2027-03-14" }],
  ...{ entries: [REVIEW, CALL], more: false, proposed: [], dated: [], open_items: 5, due_30: 2 },
  ...more,
});
type Answer = { status?: number; json: object };
async function opened(one: () => Data, options: Parameters<typeof phone>[1] = {}, sent?: () => Answer) {
  const made = await phone(a, options);
  const asked: string[] = [];
  const joined: unknown[] = [];
  const lay = async (data: object) => {
    const home = (await (await a.fetch("/api/v1/home")).json()) as Home;
    return { json: { ...home, data, next_cursor: null } };
  };
  await made.context.route(/\/api\/v1\/agenda\?/, async (route) => {
    asked.push(new URL(route.request().url()).search);
    await route.fulfill(await lay(AgendaData.parse(one())));
  });
  await made.context.route(/\/api\/v1\/tasks\?/, async (route) => {
    const numbers = { all: 5, due_30: 2, overdue: 0, waiting: 0, closed: 0 };
    await route.fulfill(await lay(TasksData.parse({ group: "waiting", numbers, writeback: null, rows: [] })));
  });
  await made.context.route("**/api/v1/events/*/same", async (route) => {
    const id = new URL(route.request().url()).pathname.split("/").at(-2);
    joined.push({ id, ...SameAppointmentInput.parse(route.request().postDataJSON()) });
    const { status = 200, json } = sent?.() ?? { json: {} };
    await route.fulfill({ status, json });
  });
  return { ...made, asked, joined };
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

describe("today", () => {
  it("asks for one day and lists its entries with the overlap on both rows", async () => {
    const { page, open, asked } = await opened(() => agenda());
    await open("/agenda");
    expect(asked[0]).toBe("?from=2027-02-12&to=2027-02-12");
    expect(await lines(page, "Fri 12 Feb")).toEqual([
      [
        "10:00 to 10:45",
        "Northwind weekly review Overlaps Client call by 15 minutes, 10:30 to 10:45 Prepare meeting",
        "Work",
      ],
      ["10:30 to 11:00", "Client call Overlaps Northwind weekly review by 15 minutes, 10:30 to 10:45", "Work"],
    ]);
    const brief = page.getByRole("link", { name: "Prepare meeting" });
    expect(await brief.getAttribute("href")).toBe(`/meeting/${REVIEW.occurrence_id}`);
    const text = await textOf(page);
    expect(text).toContain("2 confirmed events");
    expect(text).toContain("Aidar changes nothing in the calendar.");
    expect(text).toContain("5 open items, 2 due within 30 days");
    expect(text).toContain("Nothing waits on others.");
  });

  it("says what is not certain about an entry", async () => {
    const entries = [
      entry("Trade fair", null, null, { all_day: { first: "2027-02-12", last: "2027-02-13" } }),
      entry("Dentist", at("09:00"), at("09:30"), { not_seen: true }),
      entry("Team lunch", at("12:00"), at("13:00"), { response: "not_answered" }),
      entry("Maybe", at("14:00"), null, { tentative: true, said_through: "Assistant A" }),
      entry("Tire change", at("15:00"), null, {
        ...{ not_at_provider: true, earlier: { start: at("16:00"), on: null } },
      }),
      entry("School visit", at("17:00"), null, { difference_open: true, calendar: null }),
    ];
    const { page, open } = await opened(() => agenda({ entries, days: [day("2027-02-12", 6)] }));
    await open("/agenda");
    const rows = await lines(page, "Fri 12 Feb");
    expect(rows[0]).toEqual(["All day, Fri 12 Feb to Sat 13 Feb", "Trade fair", "Work"]);
    expect(rows[1]?.[1]).toBe("Dentist Not seen 07:05");
    expect(rows[2]?.[1]).toBe("Team lunch Not answered");
    expect(rows[3]?.[1]).toBe("Maybe Said through Assistant A. Not verified. Tentative");
    expect(rows[4]?.[1]).toBe("Tire change Not yet at the provider The calendar still has Fri 12 Feb 16:00.");
    expect(rows[5]).toEqual([
      "17:00",
      "School visit Aidar and the calendar differ. The earlier one holds. Both values",
      "Aidar only",
    ]);
  });

  it("calls a day free only when it is verified", async () => {
    const { page, open } = await opened(() => agenda({ entries: [], days: [day("2027-02-12", 0)] }));
    await open("/agenda");
    expect((await textOf(page)).replace(/\s+/g, " ")).toContain("No events Calendar read 07:05.");
    const second = await opened(() => agenda({ entries: [], days: [day("2027-02-12", 0, false)] }));
    await second.open("/agenda");
    const text = await textOf(second.page);
    expect(text).toContain("Day not verified");
    expect(text).toMatch(/Read until .*22:00\./);
    expect(text).not.toContain("No events");
  });

  it("keeps a proposed appointment apart and out of the number", async () => {
    const proposal = randomUUID();
    const proposed = [
      {
        ...{ proposal, title: { text: "Parent evening" }, start: at("18:00"), on: null, end: null },
        ...{ source_alias: "Mail • Family", drops_at: at("09:00", "2027-02-18") },
      },
    ];
    const { page, open } = await opened(() => agenda({ proposed }));
    await open("/agenda");
    const box = page.locator(".proposed");
    expect((await box.innerText()).replace(/\s+/g, " ")).toContain("Parent evening Fri 12 Feb 18:00 · Mail • Family");
    expect(await box.innerText()).toContain("Drops Thu 18 Feb");
    expect(await box.getByRole("link").getAttribute("href")).toBe(`/proposals/${proposal}`);
    expect(await textOf(page)).toContain("2 confirmed events");
  });
});

describe("one appointment twice", () => {
  const from_mail = entry("Dentist", at("09:00"), null, { calendar: null, row_version: 4 });
  const in_calendar = entry("Dentist", at("09:00"), null, { row_version: 7 });
  const both = [
    { ...from_mail, same_as: { id: in_calendar.occurrence_id, row_version: 7, title: in_calendar.title } },
    { ...in_calendar, same_as: { id: from_mail.occurrence_id, row_version: 4, title: from_mail.title } },
  ];
  it("asks once, and joins the two on Yes with both versions", async () => {
    let entries = both;
    const { page, open, joined } = await opened(
      () => agenda({ entries }),
      {},
      () => {
        entries = [from_mail as never];
        const data = { receipt_id: randomUUID(), answer: "same", event_id: from_mail.occurrence_id, row_version: 5 };
        const rest = { withdrawn: in_calendar.occurrence_id, committed_at: at("07:10") };
        return { json: { contract: "aidar.v1", code: "COMMITTED", data: { ...data, ...rest } } };
      },
    );
    await open("/agenda");
    const yes = page.getByRole("button", { name: "Yes, join the two" });
    expect(await yes.count()).toBe(1);
    await yes.tap();
    await page.getByRole("status").filter({ hasText: "The two are one appointment now." }).waitFor();
    expect(joined).toEqual([
      {
        ...{ id: in_calendar.occurrence_id, other: from_mail.occurrence_id, answer: "same" },
        ...{ event_version: 7, other_version: 4 },
      },
    ]);
  });
  it("keeps both on No, and says when it asks again", async () => {
    let entries = both;
    const { page, open, joined } = await opened(
      () => agenda({ entries }),
      {},
      () => {
        entries = [from_mail as never, in_calendar as never];
        const data = { receipt_id: randomUUID(), answer: "different", event_id: in_calendar.occurrence_id };
        const rest = { row_version: 7, withdrawn: null, committed_at: at("07:10") };
        return { json: { contract: "aidar.v1", code: "COMMITTED", data: { ...data, ...rest } } };
      },
    );
    await open("/agenda");
    await page.getByRole("button", { name: "No, keep both" }).tap();
    await page
      .getByRole("status")
      .filter({ hasText: "Both stay. Aidar asks again only when a title or a time changes." })
      .waitFor();
    expect(joined).toEqual([
      {
        ...{ id: in_calendar.occurrence_id, other: from_mail.occurrence_id, answer: "different" },
        ...{ event_version: 7, other_version: 4 },
      },
    ]);
    expect(await page.getByRole("button", { name: "Yes, join the two" }).count()).toBe(0);
    expect((await lines(page, "Fri 12 Feb")).map(([, what]) => what)).toEqual(["Dentist", "Dentist"]);
  });
  it("says why two cannot be joined", async () => {
    const issues = [{ path: "other", reason: "issue.has_own_records" }];
    const json = { contract: "aidar.v1", code: "INVALID", message_key: "code.INVALID", issues };
    const { page, open } = await opened(
      () => agenda({ entries: both }),
      {},
      () => ({ status: 422, json }),
    );
    await open("/agenda");
    await page.getByRole("button", { name: "Yes, join the two" }).tap();
    expect(await page.getByRole("alert").innerText()).toContain("These two cannot be joined.");
  });
});

describe("a calendar that is suddenly empty", () => {
  const emptied = (more: object = {}) => ({
    ...{ exception: randomUUID(), row_version: 2, source: WORK.source, alias: "Calendar • Personal", kind: "calendar" },
    ...{ from: "2027-02-12", until: "2027-03-14", held: 12, listed: 0, would_end: 11, read_at: READ },
    ...{ counted_as: "processing_failure", ...more },
  });
  type Emptied = NonNullable<Data["calendar_emptied"]>;
  it("asks above the days with the number before and now, and takes the answer there", async () => {
    let rows = [emptied()] as Emptied | undefined;
    const exception = rows?.[0]?.exception;
    const { page, open, context } = await opened(() => agenda(rows && { calendar_emptied: rows }));
    const sent: unknown[] = [];
    await context.route("**/api/v1/exceptions/*/closure", async (route) => {
      sent.push([new URL(route.request().url()).pathname.split("/").at(-2), route.request().postDataJSON()]);
      rows = undefined;
      const data = { receipt_id: randomUUID(), exception_id: exception, row_version: 3, state: "resolved" };
      const json = { contract: "aidar.v1", code: "COMMITTED", data: { ...data, committed_at: at("07:10") } };
      await route.fulfill({ json });
    });
    await open("/agenda");
    const text = (await textOf(page)).replace(/\s+/g, " ");
    expect(text).toContain(
      "Calendar • Personal had 12 entries from Fri 12 Feb to Sun 14 Mar. The reading of today 07:05 had none.",
    );
    await page.getByRole("button", { name: "Say whether you removed them" }).tap();
    const sheet = page.getByRole("dialog");
    expect(await sheet.innerText()).toContain("11 entries are gone from this calendar. Aidar has cancelled nothing.");
    await sheet.getByRole("button", { name: "They were removed there" }).tap();
    await sheet.getByRole("button", { name: "Save" }).tap();
    await page.getByRole("status").filter({ hasText: "Your answer is recorded." }).waitFor();
    expect(sent).toEqual([[exception, { expected_version: 2, reason: "removed_there" }]]);
    expect(await page.getByRole("button", { name: "Say whether you removed them" }).count()).toBe(0);
  });
  it("speaks of tasks for a task list, which has no days", async () => {
    const list = { alias: "Tasks • Home", kind: "tasks", from: null, until: null, held: 6, listed: 2, would_end: 4 };
    const { page, open } = await opened(() => agenda({ calendar_emptied: [emptied(list)] as Emptied }));
    await open("/agenda");
    const text = (await textOf(page)).replace(/\s+/g, " ");
    expect(text).toContain("Did you remove these tasks?");
    expect(text).toContain("Tasks • Home had 6 tasks. The reading of today 07:05 had 2.");
  });
});

describe("more days", () => {
  const days = ["12", "13", "14", "15", "16", "17", "18"].map((d, n) =>
    day(`2027-02-${d}`, n === 0 ? 2 : n === 3 ? 1 : 0, n < 6),
  );
  const later = entry("Dentist", at("09:00", "2027-02-15"), null);
  const week = (more: Partial<Data> = {}) =>
    agenda({ to: "2027-02-18", days, entries: [REVIEW, CALL, later], ...more });
  it("shows the events of each day as bars with their table, and each day that has some", async () => {
    const dated = [
      {
        id: "item-1",
        title: { text: "Utility bill" },
        type: "bill" as const,
        due_on: "2027-02-16",
        said_through: "Assistant A",
      },
    ];
    const { page, open, asked } = await opened(() => week({ dated, more: true }));
    await open("/agenda");
    await page.getByRole("button", { name: "7 days" }).tap();
    await expect.poll(() => asked.at(-1)).toBe("?from=2027-02-12&to=2027-02-18");
    expect(page.url()).toMatch(/\/agenda\?days=7$/);
    await page.getByRole("table", { name: "Events per day" }).waitFor();
    const table = await lines(page, "Events per day");
    expect(table).toHaveLength(7);
    expect(table[0]).toEqual(["Fri 12 Feb", "2", "Calendar read 07:05."]);
    expect(table[1]?.[1]).toBe("No events");
    expect(table[6]?.[1]).toBe("–");
    expect(table[6]?.[2]).toContain("Day not verified");
    expect(await lines(page, "Mon 15 Feb")).toEqual([["09:00", "Dentist", "Work"]]);
    expect(await lines(page, "Due on these days")).toEqual([
      ["Utility bill Bill Said through Assistant A. Not verified.", "Tue 16 Feb"],
    ]);
    expect(await textOf(page)).toContain("There are more events than these. Choose fewer days.");
  });
  it.each([
    { name: "English", options: {} },
    { name: "Chinese", options: { chosen: "zh-CN" } },
    { name: "the largest text", options: { type: 3.1 } },
    { name: "a wide face", options: { type: 1.35, face: "DejaVu Sans" } },
  ])("has no overflow, no small target and no fault of access: $name", async ({ options }) => {
    const all = entry("Visit of the school with everybody", at("09:00"), at("10:15"), {
      ...{ not_seen: true, response: "not_answered", tentative: true, not_at_provider: true, place: "Main street 12" },
      ...{ earlier: { start: at("08:00"), on: null }, difference_open: true, meeting_brief: true },
      ...{ same_as: { id: CALL.occurrence_id, row_version: 1, title: CALL.title }, zone: "Europe/London" },
      conflicts: CALL.conflicts,
    });
    const proposed = [
      {
        ...{ proposal: randomUUID(), title: { text: "Parent evening" }, start: at("18:00"), on: null, end: null },
        ...{ source_alias: "Mail • Family", drops_at: null },
      },
    ];
    const dated = [
      {
        id: "item-1",
        title: { text: "Utility bill" },
        type: "bill" as const,
        due_on: "2027-02-16",
        said_through: "Assistant A",
      },
    ];
    const calendar_emptied: Data["calendar_emptied"] = [
      {
        ...{ exception: randomUUID(), row_version: 1, source: WORK.source, alias: "Calendar • Personal" },
        ...{ kind: "calendar", from: "2027-02-12", until: "2027-03-14", held: 12, listed: 1, would_end: 11 },
        ...{ read_at: READ, counted_as: "processing_failure" },
      },
    ];
    const { page, open } = await opened(
      () => week({ entries: [all, REVIEW, CALL, later], proposed, dated, calendar_emptied }),
      options,
    );
    for (const path of ["/agenda", "/agenda?days=7"]) {
      await open(path);
      expect(await overflow(page)).toEqual([]);
      expect(await smallTargets(page)).toEqual([]);
      expect(await accessibility(page)).toEqual([]);
    }
  });
});
