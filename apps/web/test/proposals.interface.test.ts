// Proposals, what was said in an AI client, and the decisions on them (UX 16.2, 16.4, 16.5; ACT-04, ACT-06, ACT-09 to
// ACT-11, LOG-02). The answers are laid over the service, and each decision is read as the contract says (synthetic;
// evidence class simulation).
import { randomUUID } from "node:crypto";
import {
  DecideProposalInput,
  Difference as DifferenceShape,
  Proposals as ListShape,
  Proposal as ProposalShape,
} from "@aidar/contracts";
import type { Locator, Page } from "playwright-core";
import { beforeAll, describe, expect, it } from "vitest";
import { type Browser, pinClock, useStack } from "../../api/test/stack.ts";
import type { DecisionReceipt, Home, Proposal, ProposalRow, Proposals } from "../src/types.ts";
import { accessibility, newPerson, overflow, pathOf, settled, smallTargets, textOf, usePhone } from "./phone.ts";

const stack = useStack("web_proposals");
const phone = usePhone(stack);
let a: Browser;
beforeAll(async () => {
  await pinClock(stack, "2027-03-13T09:00:00-05:00"); // a Saturday, the day before the clocks change
  a = (await newPerson(stack)).browser;
});

const ZONE = "America/Toronto";
const said = { at: "2027-03-13T08:12:00-05:00", through: "Assistant A" };
const row = (title: string, more: Partial<ProposalRow> = {}): ProposalRow => ({
  ...{ id: randomUUID(), row_version: 2, kind: "calendar_change", type: null, title: { text: title } },
  ...{ stage: "awaits_you", revision: 1, items: null, found_again: 0, source: null, drops_at: null, said: null },
  ...{ first_proposed_at: "2027-03-12T16:20:00-05:00", missing: [], similar: 0, waits_because: null },
  ...{ not_written_because: null, private: false, ...more },
});
const entry = (title: string, type: ProposalRow["type"], more: Partial<ProposalRow> = {}): ProposalRow =>
  row(title, { kind: "entry", type, said, ...more });
const list = (group: Proposals["data"]["group"], rows: ProposalRow[], more: Partial<Proposals["data"]> = {}) =>
  ListShape.parse({
    ...{ group, numbers: { waiting: 4, said: 2, failed: 1 }, private_items: 0, urgent_line: false, rows, ...more },
  }) as Proposals["data"];

// biome-ignore lint/suspicious/noExplicitAny: the body of a change, read by its field.
type Body = any;
type Given = {
  listed?: (asked: URLSearchParams) => { data: Proposals["data"]; next?: string };
  one?: () => Proposal["data"] | null;
  event?: () => object;
  sent?: (body: Body) => Answer | Promise<Answer>;
};
type Answer = { status?: number; json: object };
const receipt = (more: Partial<DecisionReceipt> = {}): DecisionReceipt => ({
  ...{ receipt_id: randomUUID(), proposal_id: randomUUID(), row_version: 3, revision: 1, decision: "approve" },
  ...{ stage: "approved", became: null, event: null, only_task_changes: false, ended_changes: [] },
  ...{ difference_open: false, committed_at: "2027-03-13T14:00:00Z", ...more },
});
const committed = (more: Partial<DecisionReceipt> = {}): Answer => ({
  json: { contract: "aidar.v1", code: "COMMITTED", data: receipt(more) },
});
async function opened({ listed, one, event, sent }: Given, options: Parameters<typeof phone>[1] = {}) {
  const made = await phone(a, options);
  const asked: string[] = [];
  const decisions: Body[] = [];
  const envelope = async (data: object, next: string | null = null) => {
    const home = (await (await a.fetch("/api/v1/home")).json()) as Home;
    return { ...home, data, next_cursor: next };
  };
  const gone = { contract: "aidar.v1", code: "NOT_FOUND", message_key: "code.NOT_FOUND" };
  await made.context.route(/\/api\/v1\/proposals(\?|$)/, async (route) => {
    const { search, searchParams } = new URL(route.request().url());
    asked.push(search);
    const given = listed?.(searchParams);
    await route.fulfill({ json: await envelope(given?.data ?? list("waiting", []), given?.next ?? null) });
  });
  await made.context.route(/\/api\/v1\/proposals\/[^/]+$/, async (route) => {
    const data = one?.();
    await route.fulfill(data ? { json: await envelope(data) } : { status: 404, json: gone });
  });
  await made.context.route("**/api/v1/events/*", async (route) => {
    const data = event?.();
    await route.fulfill(data ? { json: await envelope(data) } : { status: 404, json: gone });
  });
  await made.context.route("**/api/v1/proposals/*/decisions", async (route) => {
    const body = route.request().postDataJSON();
    DecideProposalInput.parse(body);
    decisions.push(body);
    const answer = (await sent?.(body)) ?? committed();
    await route.fulfill({ status: answer.status ?? 200, json: answer.json });
  });
  return { ...made, asked, decisions };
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
const wordsOf = async (part: Locator) => (await part.innerText()).replace(/\s+/g, " ").trim();
const addressOf = (page: Page) => page.url().slice(new URL(page.url()).origin.length);
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const buttons = (page: Page) => page.locator("main .actions button").allInnerTexts();
const sheet = (page: Page) => page.locator("dialog[open]");
const isOff = async (page: Page, name: string) => (await button(page, name).getAttribute("aria-disabled")) === "true";

describe("the list of proposals", () => {
  it("gives each one a card with its kind, its stage, its revision and what led to it", async () => {
    const evidence = randomUUID();
    const moved = row("Move the Northwind weekly review to Mondays", {
      source: { alias: "Notes A", evidence },
    });
    const found = row("Appliance service visit", {
      ...{ kind: "appointment", found_again: 1, drops_at: "2027-03-17T12:00:00-04:00" },
      source: { alias: "Mail A", evidence: randomUUID() },
    });
    const copies = row("Copies of two originals", { kind: "writeback_list", revision: 3, items: 2 });
    const { page, open } = await opened({ listed: () => ({ data: list("waiting", [moved, found, copies]) }) });
    await open("/proposals");
    const cards = page.locator(".proposal");
    expect(await cards.count()).toBe(3);
    expect(await wordsOf(cards.nth(0))).toContain("Calendar change Awaits you Revision 1");
    expect(await wordsOf(cards.nth(0))).toContain("From Notes A");
    expect(
      await cards
        .nth(0)
        .getByRole("link", { name: /^Open original/ })
        .getAttribute("href"),
    ).toBe(`/api/v1/evidence/${evidence}/open`);
    expect(await wordsOf(cards.nth(1))).toContain("Drops Wed 17 Mar");
    expect(await wordsOf(cards.nth(1))).toContain("1 more source names it");
    expect(await wordsOf(cards.nth(2))).toContain("2 items");
    await page.getByRole("link", { name: "Move the Northwind weekly review to Mondays" }).tap();
    expect(pathOf(page)).toBe(`/proposals/${moved.id}`);
  });

  it("has a filter with its numbers and one line for what was said in an AI client", async () => {
    const { page, open, asked } = await opened({
      listed: (given) => ({ data: list((given.get("group") ?? "waiting") as "waiting", []) }),
    });
    await open("/proposals");
    expect(await page.locator("fieldset.choice button").allInnerTexts()).toEqual(["Waiting 4", "Failed 1", "Closed"]);
    await page.getByRole("link", { name: "What you said and have not confirmed 2" }).tap();
    await settled(page);
    expect(addressOf(page)).toBe("/proposals?group=said");
    expect(await wordsOf(page.locator("h1"))).toBe("Said in an AI client");
    await page.goBack();
    await button(page, "Failed 1").tap();
    await settled(page);
    expect(addressOf(page)).toBe("/proposals?group=failed");
    expect(asked).toContain("?group=failed");
    expect(await wordsOf(page.locator("main"))).toContain("No change has failed.");
  });

  it("says why an approved change would not be written now", async () => {
    const stuck = row("Move the tire change", { stage: "cannot_be_written", not_written_because: "no_writer" });
    const { page, open } = await opened({ listed: () => ({ data: list("waiting", [stuck]) }) });
    await open("/proposals");
    expect(await wordsOf(page.locator(".proposal"))).toContain("No client writes changes.");
  });

  it("lists what was said with what is missing before it can be confirmed", async () => {
    const wipers = entry("Wiper blades, 38.50", "expense", { missing: ["currency"] });
    const rows = [
      entry("Renew the parking permit", "deadline", { similar: 1 }),
      wipers,
      entry("48,210 km", "odometer", { missing: ["vehicle", "something_new"] }),
      entry("The scope summary is done", "change"),
      row("Leave out bills that are paid", { kind: "rule", said }),
    ];
    const { page, open } = await opened({ listed: () => ({ data: list("said", rows, { private_items: 7 }) }) });
    await open("/proposals?group=said");
    expect(await lines(page, "Waiting for you")).toEqual([
      ["Renew the parking permit Deadline or open item · 08:12", "There is a similar record"],
      ["Wiper blades, 38.50 Expense · 08:12", "Needs: currency"],
      ["48,210 km Odometer reading · 08:12", "Needs: vehicle, another field"],
      ["The scope summary is done Change of a record · 08:12", "Nothing missing"],
      ["Leave out bills that are paid Rule · 08:12", "Nothing missing"],
      ["Private items on the Health pages", "7"],
    ]);
    expect(await page.getByRole("link", { name: "What counts at once" }).getAttribute("href")).toBe("/sources/at-once");
    await page.getByRole("link", { name: "Wiper blades, 38.50" }).tap();
    expect(pathOf(page)).toBe(`/proposals/${wipers.id}`);
  });

  it("puts the safety text first while something about how a person feels waits, and says no word of it", async () => {
    const { page, open } = await opened({
      listed: () => ({ data: list("said", [], { urgent_line: true, private_items: 1 }) }),
    });
    await open("/proposals?group=said");
    const first = page.locator("main .line").first();
    expect(await wordsOf(first)).toBe(
      "If this is severe, sudden or getting worse, get medical help now or call your local emergency number. Aidar alerts nobody.",
    );
    expect(await page.getByRole("link", { name: /^Something you said waits for you/ }).getAttribute("href")).toBe(
      "/health",
    );
  });

  it("reads on behind the first page and begins again when the list has changed", async () => {
    const pages = [[row("First")], [row("Second", { stage: "rejected" })]];
    const { page, open } = await opened({
      listed: (given) =>
        given.has("cursor")
          ? { data: list("closed", pages[1] ?? []) }
          : { data: list("closed", pages[0] ?? []), next: "more-1" },
    });
    await open("/proposals?group=closed");
    await button(page, "Show more").tap();
    await page.getByRole("link", { name: "Second" }).waitFor();
    expect(await page.locator(".proposal").count()).toBe(2);
    expect(await wordsOf(page.locator(".proposal").nth(1))).toContain("Rejected");
  });
});

type Data = Proposal["data"];
type Change = NonNullable<Data["change"]>;
type Times = NonNullable<Change["after"]>;
const at = (start: string, end: string | null = null, more: Partial<Times> = {}): Times => ({
  ...{ start, end, zone: ZONE, zone_assumed: false, ...more },
});
const THURSDAY = at("2027-03-18T09:00:00-04:00", "2027-03-18T10:00:00-04:00");
const FRIDAY = at("2027-03-19T09:00:00-04:00", "2027-03-19T10:00:00-04:00");
const calendar = { source: "source-a", alias: "Calendar A", provider: "google", list: null } as const;
const garage = { id: "event-1", row_version: 5, title: { text: "Tire change at the garage" } };
const change = (more: Partial<Change> = {}): Change => ({
  ...{ action: "change", scope: "one", target: calendar, choices: [], notice_to_others: false },
  ...{ before: THURSDAY, after: FRIDAY, event: garage, pick_from: [], occurrence: null },
  ...{ sends: { text: "Tire change at the garage", times: FRIDAY }, same_time: [], private_text: false, ...more },
});
const stages = (more: Partial<Data["stages"]> = {}): Data["stages"] => ({
  ...{ proposed: { at: "2027-03-13T08:30:00-05:00" }, approved: null, sent: null, read_back: null, error: null },
  ...{ check: null, ended: null, written_late: false, ...more },
});
const approvedAt = { at: "2027-03-13T08:45:00-05:00", self: true };
const proposal = (one: ProposalRow, more: Partial<Data> = {}): Data =>
  ProposalShape.parse({
    ...{ row: one, fields: [], record: null, choose_from: [], similar: [], change: null, list: null, approved: null },
    ...{ stages: stages(), waits_for_health_client: false, scope_needed: false, may_activate: null },
    ...{ decisions: ["approve", "correct", "reject"], blocked_by: null, became: null, closed: null, revisions: [] },
    ...more,
  }) as Data;
const moved = (more: Partial<ProposalRow> = {}) => row("Move the tire change to Friday", { said, ...more });
const field = (name: string, value: object | null, more: object = {}) =>
  ({ field: name, value, ...more }) as Data["fields"][number];
const stale = (fields: object) => ({
  status: 409,
  json: {
    ...{ contract: "aidar.v1", code: "STALE_VERSION", message_key: "code.STALE_VERSION" },
    current: { row_version: 4, fields },
  },
});
const invalid = (reason: string, path: string[] = []) => ({
  status: 422,
  json: { contract: "aidar.v1", code: "INVALID", message_key: "code.INVALID", issues: [{ path, reason }] },
});

describe("a change of a calendar or a task list", () => {
  it("shows what is there now beside what is proposed, and approves exactly this revision", async () => {
    const plumber = { kind: "proposal", id: "p-9", row_version: 1, title: { text: "Call the plumber" } } as const;
    const same_time = [{ ...plumber, times: at("2027-03-19T09:30:00-04:00"), state: "proposed" }];
    let stage: ProposalRow["stage"] = "awaits_you";
    const { page, open, decisions } = await opened({
      one: () =>
        proposal(moved({ stage }), {
          change: change({ same_time }),
          decisions: stage === "approved" ? ["withdraw"] : ["approve", "correct", "reject"],
        }),
      sent: () => {
        stage = "approved";
        return committed({ stage, event: { id: "event-1", row_version: 6 } });
      },
    });
    await open("/proposals/p-1");
    expect(await wordsOf(page.locator("h1"))).toBe("Move the tire change to Friday");
    expect(await textOf(page)).toMatch(/Reported through Assistant A, today 08:12\. Not confirmed by you\./);
    expect(await lines(page, "Now and proposed")).toEqual([
      ["Day", "Thu 18 Mar", "Fri 19 Mar"],
      ["Time", "09:00 to 10:00", "No change"],
      ["Applies to", "–", "Only this one"],
      ["Written to", "–", "Calendar A"],
      ["Notice to others", "–", "None from Aidar"],
    ]);
    expect(await page.getByRole("link", { name: "Tire change at the garage" }).getAttribute("href")).toBe(
      "/item/event-1",
    );
    expect(await lines(page, "What the provider would get")).toEqual([
      ["Text", "“Tire change at the garage”"],
      ["Time", "Fri 19 Mar, 09:00 to 10:00 Toronto time"],
    ]);
    expect(await lines(page, "At the same time")).toEqual([["Call the plumber Proposal", "Fri 19 Mar, 09:30"]]);
    expect(await buttons(page)).toEqual(["Approve revision 1", "Correct", "Reject"]);
    await button(page, "Approve revision 1").tap();
    await page.getByRole("status").filter({ hasText: "Approved." }).waitFor();
    expect(decisions).toEqual([{ decision: "approve", revision: 1, event_version: 5 }]);
    expect(await buttons(page)).toEqual(["Withdraw"]);
  });

  it("says that the change waits when nobody writes it, and can be approved all the same", async () => {
    const { page, open, decisions } = await opened({
      one: () => proposal(moved({ not_written_because: "client_paused" }), { change: change() }),
    });
    await open("/proposals/p-1");
    expect(await textOf(page)).toContain(
      "The client that writes is paused. You can approve it. The change then waits.",
    );
    expect(await isOff(page, "Approve revision 1")).toBe(false);
    await button(page, "Approve revision 1").tap();
    await expect.poll(() => decisions.length).toBe(1);
  });

  it("keeps Approve off where Aidar may not write, and says what to do first", async () => {
    const { page, open, decisions } = await opened({
      one: () =>
        proposal(moved({ not_written_because: "target_not_allowed" }), {
          ...{ change: change(), blocked_by: "target_not_allowed", decisions: ["correct", "reject"] },
        }),
    });
    await open("/proposals/p-1");
    expect(await textOf(page)).toContain("Aidar may not write to this calendar or list. Allow it in Sources first.");
    expect(await isOff(page, "Approve revision 1")).toBe(true);
    await button(page, "Approve revision 1").tap({ force: true });
    expect(decisions).toEqual([]);
    await page.getByRole("link", { name: "Open Sources" }).tap();
    expect(pathOf(page)).toBe("/sources");
  });

  it("chooses nothing when the request names no record, and sends the one that the person picks", async () => {
    const near = (id: string, title: string, times: Times, kind: "event" | "deadline" = "event") => ({
      ...{ kind, id, row_version: 7, title: { text: title }, times, state: "confirmed" },
    });
    const pick_from = [
      near("event-7", "Garage visit", at("2027-03-19")),
      near("item-8", "Tire storage", at("2027-03-26"), "deadline"),
    ];
    const { page, open, decisions } = await opened({
      one: () => proposal(moved({ missing: ["record"] }), { change: change({ event: null, sends: null, pick_from }) }),
    });
    await open("/proposals/p-1");
    expect((await lines(page, "Which one is it?")).map(([name, when]) => [name, when])).toEqual([
      ["Garage visit", "Fri 19 Mar"],
      ["Tire storage Open item", "Fri 26 Mar"],
    ]);
    expect(await isOff(page, "Approve revision 1")).toBe(true);
    await button(page, "This one: Tire storage").tap();
    expect(await isOff(page, "Approve revision 1")).toBe(false);
    await button(page, "Approve revision 1").tap();
    await expect
      .poll(() => decisions)
      .toEqual([{ decision: "approve", revision: 1, target: { kind: "deadline", id: "item-8", version: 7 } }]);
  });

  it("asks for the calendar too when both are missing, and the record alone does not open the approval", async () => {
    const near = { kind: "event" as const, id: "event-7", row_version: 7, title: { text: "Garage visit" } };
    const pick_from = [{ ...near, times: at("2027-03-19"), state: "confirmed" }];
    const { page, open } = await opened({
      one: () =>
        proposal(moved({ missing: ["record", "target"] }), {
          change: change({ event: null, sends: null, target: null, pick_from }),
        }),
    });
    await open("/proposals/p-1");
    await button(page, "This one: Garage visit").tap();
    expect(await isOff(page, "Approve revision 1")).toBe(true);
    expect(await textOf(page)).toContain("Needs: calendar or list. Aidar never fills it in.");
  });

  it("corrects the day, the time and the calendar in the zone of the change", async () => {
    const choices = [
      { source: "source-a", alias: "Calendar A", list: null },
      { source: "source-b", alias: "Calendar B", list: null },
    ];
    const vancouver = at("2027-03-19T12:00:00-04:00", "2027-03-19T13:00:00-04:00", { zone: "America/Vancouver" });
    const { page, open, decisions } = await opened({
      one: () =>
        proposal(moved({ missing: ["target"] }), {
          change: change({ target: null, choices, after: vancouver, sends: null }),
        }),
      sent: () => committed({ decision: "correct", stage: "awaits_you", revision: 2 }),
    });
    await open("/proposals/p-1");
    expect((await lines(page, "Now and proposed"))[1]).toEqual([
      "Time",
      "09:00 to 10:00",
      "09:00 to 10:00 Vancouver time",
    ]);
    expect((await lines(page, "Now and proposed"))[3]).toEqual(["Written to", "–", "Needed"]);
    expect(await isOff(page, "Approve revision 1")).toBe(true);
    await button(page, "Correct").tap();
    expect(await sheet(page).getByLabel("From", { exact: true }).inputValue()).toBe("09:00");
    await sheet(page).getByLabel("Until", { exact: true }).fill("08:00");
    await sheet(page).getByLabel("Calendar or list").selectOption("source-b");
    await button(page, "Make revision 2").tap();
    expect(await sheet(page).getByRole("alert").innerText()).toContain("The end comes before the start.");
    await sheet(page).getByLabel("Until", { exact: true }).fill("11:30");
    await button(page, "Make revision 2").tap();
    await page.getByRole("status").filter({ hasText: "Revision 2 is made. It needs your decision." }).waitFor();
    expect(decisions).toEqual([
      {
        ...{ decision: "correct", revision: 1 },
        changes: {
          change: {
            ...{ start: "2027-03-19T16:00:00.000Z", end: "2027-03-19T18:30:00.000Z", zone: "America/Vancouver" },
            target: "source-b",
          },
        },
      },
    ]);
  });

  /** A change that gets another revision when the first correction is sent. */
  const overtaken = (first: Partial<Change>, newer: Partial<Change>) => {
    let revision = 1;
    return opened({
      one: () =>
        proposal(moved({ revision }), { change: change({ sends: null, ...(revision === 1 ? first : newer) }) }),
      sent: (body) => {
        if (body.revision === 2) return committed({ decision: "correct", stage: "awaits_you", revision: 3 });
        revision = 2;
        return stale({ because: "newer_revision", revision: 2, items: [], similar: [] });
      },
    });
  };
  const SATURDAY = at("2027-03-20T09:00:00-04:00", "2027-03-20T10:00:00-04:00");
  it.each([
    {
      ...{ name: "a new time, and the day that came meanwhile", label: "From", typed: "09:30", newer: SATURDAY },
      sends: { start: "2027-03-20T13:30:00.000Z", end: "2027-03-20T14:00:00.000Z" },
    },
    {
      ...{ name: "a new day, and the time that came meanwhile", label: "Day", typed: "2027-03-22" },
      newer: at("2027-03-19T14:00:00-04:00", "2027-03-19T15:00:00-04:00"),
      sends: { start: "2027-03-22T18:00:00.000Z", end: "2027-03-22T19:00:00.000Z" },
    },
  ])("sends $name", async ({ label, typed, newer, sends }) => {
    const { page, open, decisions } = await overtaken({}, { after: newer });
    await open("/proposals/p-1");
    await button(page, "Correct").tap();
    await sheet(page).getByLabel(label, { exact: true }).fill(typed);
    await button(page, "Make revision 2").tap();
    await sheet(page).getByText("Look again at what you typed here: when.", { exact: false }).waitFor();
    await button(page, "Make revision 3").tap();
    await expect.poll(() => decisions[1]).toMatchObject({ revision: 2, changes: { change: sends } });
  });

  it("moves the last day with the first one on the sheet, and sends the day that stands there", async () => {
    const days = (start: string, end: string) => ({ after: at(start, end, { zone: null }) });
    const { page, open, decisions } = await overtaken(
      days("2027-03-18", "2027-03-20"),
      days("2027-03-18", "2027-03-23"),
    );
    await open("/proposals/p-1");
    await button(page, "Correct").tap();
    const [first, last] = ["Day", "Last day"].map((label) => sheet(page).getByLabel(label, { exact: true }));
    if (!first || !last) throw new Error("no fields");
    await first.fill("2027-03-19");
    expect(await last.inputValue()).toBe("2027-03-21");
    await first.fill("");
    await first.fill("2027-03-25");
    expect(await last.inputValue()).toBe("2027-03-27");
    await button(page, "Make revision 2").tap();
    await expect.poll(() => decisions.length).toBe(1);
    expect(decisions[0].changes.change).toMatchObject({ start: "2027-03-25", end: "2027-03-27" });
    // The newer revision lasts five days longer, and the day that was typed is still the first one.
    await button(page, "Make revision 3").waitFor();
    expect([await first.inputValue(), await last.inputValue()]).toEqual(["2027-03-25", "2027-03-30"]);
    // A last day that the person chose stays where it is.
    await last.fill("2027-03-28");
    await first.fill("2027-03-26");
    expect(await last.inputValue()).toBe("2027-03-28");
    await button(page, "Make revision 3").tap();
    await expect.poll(() => decisions.length).toBe(2);
    expect(decisions[1].changes.change).toMatchObject({ start: "2027-03-26", end: "2027-03-28" });
  });

  it("closes the sheet of a rejection when another revision came, and says so on the page", async () => {
    const { page, open, decisions } = await overtaken({}, { after: SATURDAY });
    await open("/proposals/p-1");
    await button(page, "Reject").tap();
    await sheet(page).getByRole("button", { name: "Reject", exact: true }).tap();
    const alert = page.getByRole("alert");
    await alert.waitFor();
    expect(await wordsOf(alert)).toContain("Revision 2 is the newest one. Look at it and decide again.");
    expect(await sheet(page).count()).toBe(0);
    expect(decisions).toHaveLength(1);
  });

  it("completes one occurrence of a task and says what stays open", async () => {
    const occurrence = {
      ...{ on: "2027-03-12", time: null, repeats: true },
      closes: { id: "item-3", title: { text: "Water filter" } },
    };
    const todo = { source: "s-t", alias: "Tasks A", provider: "todoist", list: "Home" } as const;
    const { page, open } = await opened({
      one: () =>
        proposal(row("Change the cartridge", { kind: "task_change" }), {
          change: change({
            ...{ action: "complete", scope: null, target: todo, before: null, after: null, event: null },
            ...{ occurrence, sends: null, notice_to_others: null },
          }),
        }),
    });
    await open("/proposals/p-1");
    expect(await lines(page, "What will be done")).toEqual([
      ["Occurrence", "The one of Fri 12 Mar"],
      ["Repeats", "The next one stays open."],
      ["Task list", "Tasks A, Home"],
      ["Open item in Aidar", "Water filter Becomes done as well"],
    ]);
  });

  it("completes a task without a date and asks for none, unless the service needs it", async () => {
    const todo = { source: "s-t", alias: "Tasks A", provider: "todoist", list: "Home" } as const;
    for (const [missing, said] of [
      [[], "No date"],
      [["occurrence"], "Needed"],
    ] as const) {
      const { page, open } = await opened({
        one: () =>
          proposal(row("Sort the photos", { kind: "task_change", missing: [...missing] }), {
            change: change({
              ...{ action: "complete", scope: null, target: todo, before: null, after: null, event: null },
              ...{ occurrence: null, sends: null, notice_to_others: null },
            }),
          }),
      });
      await open("/proposals/p-1");
      expect(await lines(page, "What will be done")).toEqual([
        ["Occurrence", said],
        ["Task list", "Tasks A, Home"],
      ]);
    }
  });

  it("compares a correction with the approved revision, and can keep that one", async () => {
    const { page, open, decisions } = await opened({
      one: () =>
        proposal(row("Appliance service visit", { kind: "appointment", stage: "correction_waits", revision: 2 }), {
          ...{
            change: change({ action: "create", before: null, event: null }),
            decisions: ["approve", "correct", "reject"],
          },
          approved: { revision: 1, fields: [], times: THURSDAY },
        }),
      sent: () => committed({ decision: "reject", stage: "approved", revision: 2 }),
    });
    await open("/proposals/p-1");
    expect(await textOf(page)).toContain("Revision 1 stays in force until you decide.");
    expect((await lines(page, "Approved and corrected")).slice(0, 2)).toEqual([
      ["Day", "Thu 18 Mar", "Fri 19 Mar"],
      ["Time", "09:00 to 10:00", "No change"],
    ]);
    expect(await buttons(page)).toEqual(["Approve revision 2", "Correct", "Keep revision 1"]);
    await button(page, "Keep revision 1").tap();
    await page.getByRole("status").filter({ hasText: "Revision 1 stays in force." }).waitFor();
    expect(decisions).toEqual([{ decision: "reject", revision: 2 }]);
  });
});

describe("an appointment that was found", () => {
  it("is confirmed or declined, and says what Confirm makes", async () => {
    const found = row("Appliance service visit", {
      ...{ kind: "appointment", found_again: 1, drops_at: "2027-03-17T12:00:00-04:00" },
      source: { alias: "Mail A", evidence: randomUUID() },
    });
    const { page, open, decisions } = await opened({
      one: () =>
        proposal(found, {
          change: change({ action: "create", before: null, event: null, target: null, notice_to_others: null }),
          fields: [field("place", { text: "At home" })],
          decisions: ["approve", "correct", "decline"],
        }),
      sent: () => committed({ decision: "decline", stage: "declined" }),
    });
    await open("/proposals/p-1");
    expect(await lines(page, "What was found")).toEqual([
      ["Day", "Fri 19 Mar"],
      ["Time", "09:00 to 10:00"],
      ["Written to", "Stays in Aidar"],
      ["Place", "At home"],
    ]);
    expect(await textOf(page)).toContain("Confirm makes one record, one dated reminder and one open item.");
    expect(await buttons(page)).toEqual(["Confirm", "Correct", "Decline"]);
    await button(page, "Decline").tap();
    await sheet(page).getByLabel("Reason, if you like").fill("Already done");
    await sheet(page).getByRole("button", { name: "Decline", exact: true }).tap();
    await page.getByRole("status").filter({ hasText: "Declined." }).waitFor();
    expect(decisions).toEqual([{ decision: "decline", revision: 1, reason: "Already done" }]);
  });
});

describe("what was said in an AI client", () => {
  it("names a field that is missing, keeps Confirm off and takes the field in Correct", async () => {
    let missing = ["currency"];
    const wipers = () =>
      proposal(entry("Wiper blades, 38.50", "expense", { missing, revision: 2 }), {
        fields: [
          field("what", { text: "Wiper blades" }),
          field("on", { on: "2027-03-12" }),
          field("amount", { amount: "38.50", currency: missing.length > 0 ? null : "CAD" }),
          field("tax", null),
          field("something_new", { text: "New" }),
        ],
      });
    const { page, open, decisions } = await opened({
      one: wipers,
      sent: () => {
        missing = [];
        return committed({ decision: "correct", stage: "awaits_you", revision: 3 });
      },
    });
    await open("/proposals/p-1");
    expect(await lines(page, "What you said")).toEqual([
      ["What", "Wiper blades"],
      ["Date", "Fri 12 Mar"],
      ["Amount", "38.50 Needs: currency"],
      ["Tax", "Not recorded"],
      ["Another field", "New"],
    ]);
    expect(await isOff(page, "Confirm")).toBe(true);
    expect(await textOf(page)).toContain("Needs: currency. Aidar never fills it in.");
    await button(page, "Correct").tap();
    await sheet(page).getByLabel("Currency").fill("cad");
    await button(page, "Make revision 3").tap();
    await expect
      .poll(() => decisions)
      .toEqual([
        {
          ...{ decision: "correct", revision: 2 },
          changes: { entry: { type: "expense", fields: { amount: { amount: "38.50", currency: "CAD" } } } },
        },
      ]);
    await expect.poll(() => isOff(page, "Confirm")).toBe(false);
  });

  it("names a service, and offers each record for the field that it belongs to", async () => {
    const choose_from = [
      { field: "vehicle", id: "vehicle-1", title: { text: "Family car" } },
      { field: "case", id: "case-1", title: { text: "Winter tires" } },
      { field: "case", id: "case-2", title: { text: "Garage dispute" } },
    ];
    const { page, open, decisions } = await opened({
      one: () =>
        proposal(entry("Wiper blades", "expense"), {
          fields: [
            field("service", { service: "SVC-06" }),
            field("case", { record: { kind: "case", id: "case-1", title: { text: "Winter tires" } } }),
          ],
          choose_from,
        }),
      sent: () => committed({ decision: "correct", stage: "awaits_you", revision: 2 }),
    });
    await open("/proposals/p-1");
    expect((await lines(page, "What you said"))[0]).toEqual(["Service", "Vehicle"]);
    await button(page, "Correct").tap();
    expect(await sheet(page).getByLabel("Service", { exact: true }).inputValue()).toBe("SVC-06");
    const cases = sheet(page).getByLabel("Case", { exact: true });
    const offered = await cases.locator("option").allInnerTexts();
    expect(offered.filter((name) => name === "Winter tires")).toHaveLength(1);
    expect(offered).toContain("Garage dispute");
    expect(offered).not.toContain("Family car");
    await cases.selectOption("case-2");
    await button(page, "Make revision 2").tap();
    await expect.poll(() => decisions[0]?.changes).toEqual({ entry: { type: "expense", fields: { case: "case-2" } } });
  });

  it("shows a similar record beside it, and links to it or saves a second one", async () => {
    const similar = [
      {
        ...{ kind: "deadline", id: "item-5", title: { text: "Parking permit renewal" }, date: "2027-03-31" },
        ...{ amount: null, evidence: "statement" as const },
      },
    ];
    let stage: ProposalRow["stage"] = "awaits_you";
    const { page, open, decisions } = await opened({
      one: () =>
        proposal(entry("Renew the parking permit", "deadline", { similar: 1, stage }), {
          fields: [field("what", { text: "Parking permit" }), field("due", { on: "2027-03-31" })],
          ...(stage === "recorded"
            ? { decisions: [], became: { kind: "deadline", id: "item-5", row_version: 3 } }
            : { similar }),
        }),
      sent: () => {
        stage = "recorded";
        return committed({ stage, became: { kind: "deadline", id: "item-5", row_version: 3 } });
      },
    });
    await open("/proposals/p-1");
    expect((await lines(page, "There is a similar record"))[0]?.slice(0, 2)).toEqual([
      "Parking permit renewal Deadline or open item",
      "Wed 31 Mar",
    ]);
    expect(await buttons(page)).toEqual(["Save as new", "Correct", "Reject"]);
    await button(page, "Link to this record: Parking permit renewal").tap();
    await page.getByRole("status").filter({ hasText: "Recorded." }).waitFor();
    expect(decisions).toEqual([{ decision: "approve", revision: 1, similar_seen: ["item-5"], link_to: "item-5" }]);
    expect(await page.getByRole("link", { name: "Open the record" }).first().getAttribute("href")).toBe(
      "/tasks/item-5",
    );
  });

  it("shows three values when the record has changed since it was said", async () => {
    const { page, open } = await opened({
      one: () =>
        proposal(entry("Another due date", "change"), {
          record: { kind: "deadline", id: "item-5", row_version: 4, title: { text: "Permit" }, newer: true },
          fields: [field("due", { on: "2027-04-05" }, { now: { on: "2027-04-02" }, when_said: { on: "2027-03-31" } })],
        }),
    });
    await open("/proposals/p-1");
    expect(await lines(page, "Changed since you said it")).toEqual([
      ["Due date", "Wed 31 Mar", "Fri 2 Apr", "Mon 5 Apr"],
    ]);
    expect(await textOf(page)).toContain("The record changed after you said it. Look at the present value and decide.");
    expect(await page.getByRole("link", { name: "Permit" }).getAttribute("href")).toBe("/tasks/item-5");
  });

  it("makes a rule active only when the person switches that on", async () => {
    const { page, open, decisions } = await opened({
      one: () =>
        proposal(row("Put the amount first", { kind: "rule", said }), {
          fields: [field("what", { text: "Put the amount first" }), field("scope", { word: "everything" })],
          ...{ may_activate: true, decisions: ["approve", "reject"] },
        }),
    });
    await open("/proposals/p-1");
    expect(await textOf(page)).toContain("After you confirm, the rule is proposed and has no effect yet.");
    expect(await buttons(page)).toEqual(["Confirm", "Reject"]);
    await page.getByRole("switch", { name: /^Make this rule active as well/ }).tap();
    await button(page, "Confirm").tap();
    await expect.poll(() => decisions).toEqual([{ decision: "approve", revision: 1, activate: true }]);
  });

  it("asks whether one date or all of them end, before an item that repeats is cancelled", async () => {
    const { page, open, decisions } = await opened({
      one: () => proposal(entry("Cancel the payment", "change"), { scope_needed: true }),
    });
    await open("/proposals/p-1");
    expect(await isOff(page, "Confirm")).toBe(true);
    await button(page, "All dates").tap();
    await button(page, "Confirm").tap();
    await expect.poll(() => decisions).toEqual([{ decision: "approve", revision: 1, scope: "all" }]);
  });

  it("shows what is still open in a case before it is closed, and sends exactly those items", async () => {
    const items = [
      { id: "item-1", title: { text: "Send the bill" }, state: "open", due: "2027-03-20" },
      { id: "item-2", title: { text: "Test the pump" }, state: "waiting", due: null },
    ];
    let shown = items.slice(0, 1);
    const { page, open, decisions } = await opened({
      one: () =>
        proposal(entry("Close the case", "change"), {
          record: { kind: "case", id: "case-1", row_version: 4, title: { text: "Dishwasher repair" }, newer: false },
          fields: [field("closed_on", { on: "2027-03-13" }), field("result", { word: "partly" })],
        }),
      event: () => ({
        case: {
          ...{ state: "open", opened_on: "2027-02-02", closed: null, entries: [], open_items: shown, experience: null },
          steps: { close: true, correct: false, reopen: false, add_experience: false },
        },
      }),
      sent: () => {
        if (shown.length === 2) return committed({ decision: "approve", stage: "recorded" });
        shown = items;
        return stale({ because: "open_items" });
      },
    });
    await open("/proposals/p-1");
    expect(await lines(page, "What you said")).toContainEqual(["Result", "Partly"]);
    expect(await lines(page, "Still open in this case")).toEqual([["Send the bill", "Open due Sat 20 Mar"]]);
    expect(await textOf(page)).toContain("Closing ends none of them.");
    await button(page, "Confirm").tap();
    await page.getByRole("alert").waitFor();
    await expect
      .poll(() => lines(page, "Still open in this case"))
      .toEqual([
        ["Send the bill", "Open due Sat 20 Mar"],
        ["Test the pump", "Waiting No date"],
      ]);
    await button(page, "Confirm").tap();
    await expect
      .poll(() => decisions)
      .toEqual([
        { decision: "approve", revision: 1, open_items_seen: ["item-1"] },
        { decision: "approve", revision: 1, open_items_seen: ["item-1", "item-2"] },
      ]);
  });

  it("saves a limit with the day on which the person looked at its source, or as not checked", async () => {
    const { page, open, decisions } = await opened({
      one: () =>
        proposal(row("Limit of the running costs", { kind: "rule", said }), {
          fields: [
            ...[field("measured", { text: "Running costs" }), field("value", { number: "2.5", unit: "%" })],
            field("checked_on", null),
          ],
          decisions: ["approve", "reject"],
        }),
    });
    await open("/proposals/p-1");
    expect(await textOf(page)).toContain("the limit is saved as not checked");
    await page.getByLabel("You checked the source on").fill("2027-03-10");
    await button(page, "Confirm").tap();
    await expect.poll(() => decisions).toEqual([{ decision: "approve", revision: 1, checked_on: "2027-03-10" }]);
  });

  it("says why it waits although the switch of its kind is on", async () => {
    const { page, open } = await opened({
      one: () => proposal(entry("Permit, 60.00 CAD", "deadline", { waits_because: "amount" })),
    });
    await open("/proposals/p-1");
    expect(await textOf(page)).toContain("It waits although the switch is on: it has an amount. Money always waits.");
  });

  it("keeps what was typed when another revision came meanwhile, and shows the newest one", async () => {
    let revision = 1;
    const { page, open } = await opened({
      one: () => proposal(entry("Permit", "deadline", { revision }), { fields: [field("what", { text: "Permit" })] }),
      sent: () => {
        revision = 2;
        return stale({ because: "newer_revision", revision: 2, items: [], similar: [] });
      },
    });
    await open("/proposals/p-1");
    await button(page, "Confirm").tap();
    const alert = page.getByRole("alert");
    await alert.waitFor();
    expect(await wordsOf(alert)).toBe("Not saved. Revision 2 is the newest one. Look at it and decide again.");
    expect(await textOf(page)).toContain("Revision 2");
  });

  it("sends the typed currency with the amount that came meanwhile, and asks to look at it again", async () => {
    let revision = 1;
    const amount = () => ({ amount: revision === 1 ? "38.50" : "83.50", currency: "CAD" });
    const { page, open, decisions } = await opened({
      one: () => proposal(entry("Wiper blades", "expense", { revision }), { fields: [field("amount", amount())] }),
      sent: (body) => {
        if (body.revision === 2) return committed({ decision: "correct", stage: "awaits_you", revision: 3 });
        revision = 2;
        return stale({ because: "newer_revision", revision: 2, items: [], similar: [] });
      },
    });
    await open("/proposals/p-1");
    await button(page, "Correct").tap();
    await sheet(page).getByLabel("Currency").fill("USD");
    await button(page, "Make revision 2").tap();
    await sheet(page).getByText("Look again at what you typed here: amount.", { exact: false }).waitFor();
    expect(await sheet(page).getByLabel("Amount", { exact: true }).inputValue()).toBe("83.50");
    await button(page, "Make revision 3").tap();
    await expect
      .poll(() => decisions[1]?.changes)
      .toEqual({ entry: { type: "expense", fields: { amount: { amount: "83.50", currency: "USD" } } } });
  });

  it("gives the reason of a refusal in words, with the field", async () => {
    const { page, open } = await opened({
      one: () => proposal(entry("Permit", "deadline")),
      sent: () => invalid("issue.missing", ["amount"]),
    });
    await open("/proposals/p-1");
    await button(page, "Confirm").tap();
    await page.getByRole("alert").waitFor();
    expect(await wordsOf(page.getByRole("alert"))).toBe("Not saved. This field is required. Needs: amount");
  });
});

describe("a write-back list", () => {
  const item = (no: number, title: string, more: object = {}) => ({
    ...{ no, writeback_kind: "original_copy", title: { text: title }, waiting_since: "2027-03-12", result: null },
    ...{ reason: null, out_of_date: false, ended: null, decisions: [], ...more },
  });
  it("is approved as one revision with its number of items, or without some of them", async () => {
    const items = [item(1, "Utility bill for March"), item(2, "Receipt attachment", { out_of_date: true })];
    const { page, open, decisions } = await opened({
      one: () =>
        proposal(row("Copies of originals", { kind: "writeback_list", revision: 3, items: 2 }), {
          list: items as unknown as Data["list"],
        }),
      sent: () => committed({ decision: "correct", stage: "awaits_you", revision: 4 }),
    });
    await open("/proposals/p-1");
    expect(await lines(page, "Items of the list")).toEqual([
      ["Utility bill for March", "Copy of an original", "12 Mar"],
      ["Receipt attachment The record has changed. This carries the old value.", "Copy of an original", "12 Mar"],
    ]);
    expect(await buttons(page)).toEqual(["Approve revision 3, 2 items", "Leave one out", "Reject all"]);
    await button(page, "Leave one out").tap();
    await button(page, "Make revision 4").tap();
    expect(await sheet(page).getByRole("alert").innerText()).toContain("Choose what to leave out.");
    await sheet(page).getByLabel("Receipt attachment").check();
    await button(page, "Make revision 4").tap();
    await expect.poll(() => decisions).toEqual([{ decision: "correct", revision: 3, changes: { left_out: [2] } }]);
  });

  it("keeps a sheet that was opened while the answer to another decision was on its way", async () => {
    const items = [item(3, "Letter", { result: "blocked", decisions: ["retry"] })];
    const late: { answer?: () => void } = {};
    const { page, open, decisions } = await opened({
      one: () =>
        proposal(row("Copies of originals", { kind: "writeback_list", revision: 3, items: 1, stage: "failed" }), {
          ...{ list: items as unknown as Data["list"], decisions: ["retry", "withdraw"] },
          stages: stages({ approved: approvedAt }),
        }),
      sent: async (body) => {
        await new Promise<void>((resolve) => {
          late.answer = resolve;
        });
        return committed({ decision: body.decision, stage: "failed", revision: 3 });
      },
    });
    await open("/proposals/p-1");
    await button(page, "Try again: Letter").tap();
    await expect.poll(() => decisions.length).toBe(1);
    await button(page, "Withdraw what is not written").tap();
    late.answer?.();
    await page.getByRole("status").waitFor({ state: "attached" });
    expect(await sheet(page).count()).toBe(1);
  });

  it("has a result for each item after the approval, and each button names its item", async () => {
    const items = [
      item(1, "Utility bill", { result: "written" }),
      item(2, "Receipt", { result: "outcome_unknown", decisions: ["check"] }),
      item(3, "Letter", { result: "blocked", decisions: ["check", "retry", "close"] }),
      item(4, "Old note", {
        ...{ result: "withdrawn", ended: { at: "2027-03-13T08:50:00-05:00", self: true } },
      }),
    ];
    const { page, open, decisions } = await opened({
      one: () =>
        proposal(row("Copies of originals", { kind: "writeback_list", revision: 3, items: 4, stage: "failed" }), {
          ...{
            list: items as unknown as Data["list"],
            decisions: ["check", "retry", "withdraw", "close"],
            stages: stages({ approved: approvedAt }),
          },
        }),
      sent: (body) => committed({ decision: body.decision, stage: "failed", revision: 3 }),
    });
    await open("/proposals/p-1");
    const shown = await lines(page, "Items of the list");
    expect(shown.map(([title, result]) => [title, result])).toEqual([
      ["Utility bill Copy of an original", "Written"],
      ["Receipt Copy of an original", "Outcome unknown"],
      ["Letter Copy of an original", "Blocked"],
      ["Old note Copy of an original", "Withdrawn by you, 08:50"],
    ]);
    // A check, another attempt and a closing are for one item. Only the withdrawal may be for all of them.
    expect(await page.locator(".actions .button").allInnerTexts()).toEqual(["Withdraw what is not written"]);
    await button(page, "Check: Receipt").tap();
    await expect.poll(() => decisions).toEqual([{ decision: "check", revision: 3, items: [2] }]);
    await button(page, "Try again: Letter").tap();
    await expect.poll(() => decisions.at(-1)).toEqual({ decision: "retry", revision: 3, items: [3] });
    await settled(page); // the reading after an answer closes what was open before it
    await button(page, "Withdraw what is not written").tap();
    await sheet(page).getByRole("button", { name: "Withdraw", exact: true }).tap();
    await expect.poll(() => decisions.at(-1)).toEqual({ decision: "withdraw", revision: 3 });
  });
});

describe("an approved change", () => {
  const failed = (more: Partial<Data["stages"]>, decisions: Data["decisions"]) =>
    proposal(moved({ stage: "failed" }), {
      ...{ change: change(), decisions },
      stages: stages({
        approved: approvedAt,
        sent: { at: "2027-03-13T08:50:00-05:00", attempt: 1, state: "failed" },
        ...more,
      }),
    });
  it("that failed shows its stages, and is tried again only after a check that found nothing", async () => {
    let checked = false;
    const { page, open, decisions } = await opened({
      one: () =>
        checked
          ? failed(
              {
                check: {
                  ...{ asked_at: "2027-03-13T08:55:00-05:00", checked_at: "2027-03-13T08:58:00-05:00" },
                  ...{ outcome: "absent", found: null },
                },
              },
              ["check", "retry", "close"],
            )
          : failed({}, ["check", "close"]),
      sent: (body) => {
        checked = true;
        return committed({ decision: body.decision, stage: "failed" });
      },
    });
    await open("/proposals/p-1");
    expect(await lines(page, "What happened to it")).toEqual([
      ["Proposed", "08:30", "Revision 1"],
      ["Approved by you", "08:45", "Revision 1"],
      ["Sent", "08:50", "Failed"],
      ["Read back", "–", "Nothing was read back"],
    ]);
    expect(await buttons(page)).toEqual(["Check the calendar", "Try again", "Close"]);
    expect(await isOff(page, "Try again")).toBe(true);
    expect(await textOf(page)).toContain("“Try again” becomes available when a check shows that nothing was written.");
    await button(page, "Check the calendar").tap();
    await expect.poll(() => isOff(page, "Try again")).toBe(false);
    expect((await lines(page, "What happened to it"))[4]).toEqual(["Check", "08:58", "Nothing was written there"]);
    await button(page, "Try again").tap();
    await expect
      .poll(() => decisions)
      .toEqual([
        { decision: "check", revision: 1 },
        { decision: "retry", revision: 1 },
      ]);
  });

  const difference = (more: object = {}) => ({
    ...{ target: "t-1", source_alias: "Calendar A", provider: "google", basis: "read", base_at: null, no_entry: false },
    ...{ read_at: "2027-03-13T08:29:00-05:00", state: "on_the_way", answered_on: null },
    ...{ version: 11, source: calendar.source, provider_does: "takes" },
    fields: [
      {
        ...{ field: "start", reminder_uses: "aidar" },
        aidar: { value: { at: FRIDAY.start }, by: "user", at: approvedAt.at },
        other: { value: { at: THURSDAY.start }, by: "provider", at: null },
      },
    ],
    ...{ answers: ["provider", "aidar"], ...more },
  });
  const withdrawing = (one: object | null): Given => ({
    one: () =>
      proposal(moved({ stage: "approved" }), {
        ...{ change: change(), decisions: ["withdraw"], stages: stages({ approved: approvedAt }) },
      }),
    // The event stands in another calendar too, and that one is not what this proposal writes.
    event: () => ({
      difference: one
        ? [{ source: randomUUID(), source_alias: "Calendar B", version: 12 }, {}].map((more) =>
            DifferenceShape.parse({ ...one, ...more }),
          )
        : undefined,
      row_version: 6,
    }),
    sent: () => committed({ decision: "withdraw", stage: "withdrawn", difference_open: true }),
  });
  it("is withdrawn with the value that holds, and every button names its value", async () => {
    const { page, open, decisions } = await opened(withdrawing(difference()));
    await open("/proposals/p-1");
    await button(page, "Withdraw").tap();
    await sheet(page).getByRole("button", { name: "Withdraw, and keep Thu 18 Mar 09:00" }).waitFor();
    expect(await sheet(page).innerText()).toContain("Aidar puts nothing back.");
    expect(await sheet(page).locator(".actions button").allInnerTexts()).toEqual([
      "Withdraw, and keep Thu 18 Mar 09:00",
      "Withdraw, and keep Fri 19 Mar 09:00",
      "Withdraw only",
    ]);
    await button(page, "Withdraw, and keep Thu 18 Mar 09:00").tap();
    await expect
      .poll(() => decisions)
      .toEqual([
        {
          ...{ decision: "withdraw", revision: 1 },
          keep: { side: "provider", event_version: 11, read_at: "2027-03-13T08:29:00-05:00" },
        },
      ]);
  });

  it("names the value before the change when nothing was read at the provider", async () => {
    const unread = difference({ basis: "before_change", read_at: null, base_at: "2027-03-13T08:45:00-05:00" });
    const { page, open, decisions } = await opened(withdrawing(unread));
    await open("/proposals/p-1");
    await button(page, "Withdraw").tap();
    await button(page, "Withdraw, and use the value before the change, Thu 18 Mar 09:00").tap();
    await expect
      .poll(() => decisions[0]?.keep)
      .toEqual({
        ...{ side: "provider", event_version: 11, base_at: "2027-03-13T08:45:00-05:00" },
      });
  });

  it("is only withdrawn when both sides hold the same value", async () => {
    const { page, open, decisions } = await opened(withdrawing(null));
    await open("/proposals/p-1");
    await button(page, "Withdraw").tap();
    await sheet(page).getByRole("button", { name: "Withdraw", exact: true }).tap();
    await expect.poll(() => decisions).toEqual([{ decision: "withdraw", revision: 1 }]);
    const status = page.getByRole("status").filter({ hasText: "Withdrawn." });
    await status.waitFor();
    expect(await status.getByRole("link", { name: "Choose the day" }).getAttribute("href")).toBe("/item/event-1");
  });
});

describe("the pages of proposals on the phone", () => {
  const rich = () =>
    proposal(moved({ missing: ["target"], source: { alias: "Mail A", evidence: "ev-1" } }), {
      change: change({ same_time: [{ kind: "event", ...garage, times: FRIDAY, state: "confirmed" }] }),
      stages: stages({ approved: approvedAt, sent: { at: approvedAt.at, attempt: 1, state: "uncertain" } }),
      decisions: ["approve", "correct", "reject", "check", "retry", "withdraw"],
    });
  it.each([
    { name: "English", options: {} },
    { name: "Chinese", options: { chosen: "zh-CN" } },
    { name: "the largest text", options: { type: 3.1 } },
    { name: "a wide face", options: { type: 1.35, face: "DejaVu Sans" } },
  ])("have no overflow, no small target and no fault of access: $name", async ({ options }) => {
    const rows = [entry("Wiper blades, 38.50", "expense", { missing: ["currency"] }), moved()];
    const { page, open } = await opened(
      { listed: (given) => ({ data: list(given.get("group") as "said", rows, { private_items: 2 }) }), one: rich },
      options,
    );
    for (const path of ["/proposals", "/proposals?group=said", "/proposals/p-1"]) {
      await open(path);
      expect([path, await overflow(page)]).toEqual([path, []]);
      expect([path, await smallTargets(page)]).toEqual([path, []]);
      expect([path, await accessibility(page)]).toEqual([path, []]);
    }
    await page.locator("main .actions button").nth(1).tap();
    await sheet(page).waitFor();
    expect(await overflow(page)).toEqual([]);
    expect(await accessibility(page)).toEqual([]);
  });

  it("show a closed proposal with its reason, and nothing to press", async () => {
    const { page, open } = await opened({
      one: () =>
        proposal(moved({ stage: "rejected" }), {
          ...{ change: change(), decisions: [] },
          closed: { at: "2027-03-13T08:50:00-05:00", self: true, reason: "Wrong week" },
        }),
    });
    await open("/proposals/p-1");
    expect(await textOf(page)).toContain("Closed by you, 08:50");
    expect(await textOf(page)).toContain("“Wrong week”");
    expect(await buttons(page)).toEqual([]);
  });
});
