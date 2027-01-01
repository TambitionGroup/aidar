// A case on its page: its entries with their part, closing it with its open items, the closing corrected and the case
// opened again (UX 16.7; LOG-02, ACT-05, DETAIL-05). The answers are laid over the service, and each change is read as
// the contract says (synthetic; evidence class simulation).
import { randomUUID } from "node:crypto";
import { ChangeCaseInput, EventDetail } from "@aidar/contracts";
import type { Page } from "playwright-core";
import { beforeAll, describe, expect, it } from "vitest";
import { type Browser, pinClock, useStack } from "../../api/test/stack.ts";
import { recordPath } from "../src/opens.ts";
import type { CaseDetail, Detail, Home } from "../src/types.ts";
import { accessibility, newPerson, overflow, smallTargets, textOf, usePhone } from "./phone.ts";

const stack = useStack("web_case");
const phone = usePhone(stack);
let a: Browser;
beforeAll(async () => {
  await pinClock(stack, "2027-03-13T09:00:00-05:00");
  a = (await newPerson(stack)).browser;
});

const entry = (title: string, part: string, on: string | null, more: object = {}) =>
  ({ id: randomUUID(), kind: "event", part, title: { text: title }, on, late: false, ...more }) as never;
const item = (title: string, due: string | null = null, state: "open" | "waiting" = "open") => ({
  ...{ id: randomUUID(), title: { text: title }, state, due },
});
const BILL = item("Send the bill to the insurer", "2027-03-20");
const TEST = item("Test the pump after two weeks");
const open_case = (more: Partial<CaseDetail> = {}): CaseDetail => ({
  ...{ state: "open", opened_on: "2027-02-02", closed: null, open_items: [BILL, TEST], experience: null },
  entries: [
    entry("Pump makes a noise", "timeline", "2027-02-02"),
    entry("Spare part not in stock", "obstacle", "2027-02-09"),
    entry("Does the warranty cover the pump?", "open_question", null),
  ],
  steps: { close: true, correct: false, reopen: false, add_experience: false },
  ...more,
});
const CLOSED = { on: "2027-03-12", result: "reached", outcome: "The pump was replaced." } as const;
const closed_case = (more: Partial<CaseDetail> = {}) =>
  open_case({
    ...{ state: "closed", closed: CLOSED, open_items: [BILL] },
    steps: { close: false, correct: true, reopen: true, add_experience: true },
    ...more,
  });

// biome-ignore lint/suspicious/noExplicitAny: the body of a change, read by its field.
type Body = any;
type Answer = { status?: number; json: object };
const ID = "case-1";
type Given = { one: () => { version: number; case: CaseDetail }; sent?: (body: Body) => Answer };
async function opened({ one, sent }: Given, options: Parameters<typeof phone>[1] = {}) {
  const made = await phone(a, options);
  const changes: Body[] = [];
  await made.context.route(`**/api/v1/events/${ID}`, async (route) => {
    const home = (await (await a.fetch("/api/v1/home")).json()) as Home;
    const now = one();
    const data = EventDetail.parse({
      ...{ event_id: ID, row_version: now.version, kind: "case", service: null, title: { text: "Dishwasher repair" } },
      ...{ state: now.case.state, due: null, next_reminder: null, facts: [], comparison: [], evidence: [] },
      ...{ history: [], receipt_id: null, case: now.case },
    });
    await route.fulfill({ json: { ...home, data, next_cursor: null } as Detail });
  });
  await made.context.route(`**/api/v1/records/case/${ID}/versions`, async (route) => {
    const body = ChangeCaseInput.parse(route.request().postDataJSON());
    changes.push(body);
    const disposition = { close: "closed", correct: "corrected", reopen: "reopened" }[body.action];
    const data = { receipt_id: randomUUID(), id: ID, row_version: 5, disposition, experience: null };
    const done = {
      ...{ contract: "aidar.v1", code: "COMMITTED" },
      data: { ...data, committed_at: "2027-03-13T14:00:00Z" },
    };
    const answer = sent?.(body) ?? { json: done };
    await route.fulfill({ status: answer.status ?? 200, json: answer.json });
  });
  await made.open(`/item/${ID}`);
  return { ...made, changes };
}
const stale = (fields: object) => ({
  status: 409,
  json: {
    ...{ contract: "aidar.v1", code: "STALE_VERSION", message_key: "code.STALE_VERSION" },
    current: { row_version: 5, fields },
  },
});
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
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const field = (page: Page, name: string) => page.getByLabel(name, { exact: true });
const alert = async (page: Page) => (await page.getByRole("alert").innerText()).replace(/\s+/g, " ").trim();

describe("an open case", () => {
  it("lists its entries with their part and their day, and leads to each", async () => {
    const { page } = await opened({ one: () => ({ version: 4, case: open_case() }) });
    expect(await lines(page, "The case")).toEqual([
      ["Pump makes a noise", "Timeline", "2 Feb"],
      ["Spare part not in stock", "Obstacle", "9 Feb"],
      ["Does the warranty cover the pump?", "Open question", "–"],
    ]);
    expect(await page.locator("header").innerText()).toContain("Case · open since Tue 2 Feb 2027 · version 4");
    const way = page.getByRole("link", { name: "Spare part not in stock" });
    expect(await way.getAttribute("href")).toMatch(/^\/item\//);
    // Nothing of the page of a decision stands on the page of a case.
    expect(await textOf(page)).not.toContain("Present term and quotes compared");
  });

  it("is closed with its day, its result and the words of the person, and names the open items that were seen", async () => {
    let done = false;
    const { page, changes } = await opened({
      one: () => (done ? { version: 5, case: closed_case() } : { version: 4, case: open_case() }),
      sent: () => {
        done = true;
        const data = { receipt_id: randomUUID(), id: ID, row_version: 5, disposition: "closed", experience: null };
        return {
          json: { contract: "aidar.v1", code: "COMMITTED", data: { ...data, committed_at: "2027-03-13T14:00:00Z" } },
        };
      },
    });
    await button(page, "Close the case").tap();
    expect(await lines(page, "Still open in this case")).toEqual([
      ["Send the bill to the insurer", "Open due Sat 20 Mar"],
      ["Test the pump after two weeks", "Open No date"],
    ]);
    expect(await textOf(page)).toContain("Closing ends none of them.");
    expect(await field(page, "Closed on").inputValue()).toBe("2027-03-13");
    for (const name of ["Reached", "Partly", "Not reached", "Given up"])
      expect(await button(page, name).getAttribute("aria-pressed")).toBe("false");
    await button(page, "Close the case").tap();
    expect(await alert(page)).toBe("Choose a result.");
    await button(page, "Reached").tap();
    await button(page, "Close the case").tap();
    expect(await alert(page)).toBe("Write this first: outcome");
    expect(changes).toEqual([]);
    await field(page, "Outcome, in your words").fill(" The pump was replaced. ");
    await button(page, "Close the case").tap();
    await page.getByRole("status").filter({ hasText: "The case is closed." }).waitFor();
    expect(changes).toEqual([
      {
        ...{ action: "close", expected_version: 4, closed_on: "2027-03-13", result: "reached" },
        ...{ outcome: "The pump was replaced.", open_items_seen: [BILL.id, TEST.id] },
      },
    ]);
    expect(await button(page, "Close the case").count()).toBe(0);
  });

  it("is not closed on a day before its start or in the future, and the start is named", async () => {
    const { page, changes } = await opened({ one: () => ({ version: 4, case: open_case() }) });
    await button(page, "Close the case").tap();
    await button(page, "Partly").tap();
    await field(page, "Outcome, in your words").fill("Half of it");
    await field(page, "Closed on").fill("2027-02-01");
    await button(page, "Close the case").tap();
    expect(await alert(page)).toBe("This day is before the start of the case, Tue 2 Feb 2027.");
    await field(page, "Closed on").fill("2027-03-14");
    await button(page, "Close the case").tap();
    expect(await alert(page)).toBe("This day is still ahead.");
    expect(changes).toEqual([]);
    await button(page, "Keep it open").tap();
    expect(await field(page, "Closed on").count()).toBe(0);
  });

  it("shows an item that appeared meanwhile, saves nothing and keeps what was typed", async () => {
    const late = item("Order a second seal");
    let open_items = [BILL];
    const { page, changes } = await opened({
      one: () => ({ version: 4, case: open_case({ open_items }) }),
      sent: () => {
        open_items = [BILL, late];
        return stale({ because: "open_items", open_items });
      },
    });
    await button(page, "Close the case").tap();
    await button(page, "Given up").tap();
    await field(page, "Outcome, in your words").fill("Too old");
    await button(page, "Close the case").tap();
    await page.getByRole("link", { name: "Order a second seal" }).waitFor();
    expect(await alert(page)).toBe(
      "Not saved. Another item is open in this case by now. Look at the list and decide again.",
    );
    expect(await field(page, "Outcome, in your words").inputValue()).toBe("Too old");
    await button(page, "Close the case").tap();
    await expect.poll(() => changes[1]?.open_items_seen).toEqual([BILL.id, late.id]);
  });
});

describe("a closed case", () => {
  it("shows its day, its result and its outcome as the words of the person, and what is still open", async () => {
    const entries = [entry("Letter of the maker", "timeline", "2027-03-13", { late: true })];
    const { page } = await opened({ one: () => ({ version: 5, case: closed_case({ entries }) }) });
    const text = await textOf(page);
    expect(await page.locator("header").innerText()).toContain("Case · closed on Fri 12 Mar 2027 · version 5");
    expect(text).toContain("The pump was replaced.");
    expect(text).toContain("The outcome is what you say. It is no verified fact and no evidence.");
    expect(await lines(page, "The case")).toEqual([
      ["Letter of the maker came after the closing", "Timeline", "13 Mar"],
    ]);
    expect(await lines(page, "Still open in this case")).toHaveLength(1);
  });

  it("is corrected with only what was typed, over a version that came meanwhile", async () => {
    let now: Parameters<typeof closed_case>[0] = {};
    let version = 5;
    const { page, changes } = await opened({
      one: () => ({ version, case: closed_case(now) }),
      sent: () => {
        now = { closed: { ...CLOSED, result: "partly" } };
        version = 6;
        return stale({ because: "version" });
      },
    });
    await button(page, "Correct").tap();
    await field(page, "Outcome, in your words").fill("Replaced and tested.");
    await button(page, "Save").tap();
    await page.getByRole("alert").waitFor();
    expect(await button(page, "Partly").getAttribute("aria-pressed")).toBe("true");
    await button(page, "Save").tap();
    await expect.poll(() => changes.length).toBe(2);
    expect(changes).toEqual([
      { action: "correct", expected_version: 5, changes: { outcome: "Replaced and tested." } },
      { action: "correct", expected_version: 6, changes: { outcome: "Replaced and tested." } },
    ]);
  });

  it("is opened again with one tap", async () => {
    let again = false;
    const { page, changes } = await opened({
      one: () => (again ? { version: 6, case: open_case() } : { version: 5, case: closed_case() }),
      sent: () => {
        again = true;
        const data = { receipt_id: randomUUID(), id: ID, row_version: 6, disposition: "reopened", experience: null };
        return {
          json: { contract: "aidar.v1", code: "COMMITTED", data: { ...data, committed_at: "2027-03-13T14:00:00Z" } },
        };
      },
    });
    await button(page, "Reopen").tap();
    await page.getByRole("status").filter({ hasText: "The case is open again." }).waitFor();
    expect(changes).toEqual([{ action: "reopen", expected_version: 5 }]);
    expect(await textOf(page)).not.toContain("The pump was replaced.");
  });
});

describe("the ways to a case", () => {
  it("names the page of each record that has one", () => {
    expect(recordPath({ kind: "case", id: "c" })).toBe("/item/c");
    expect(recordPath({ kind: "deadline", id: "d" })).toBe("/tasks/d");
    expect(recordPath({ kind: "meeting", id: "m" })).toBeNull();
  });
});

describe("the page of a case on the phone", () => {
  it.each([
    { name: "English", options: {} },
    { name: "Chinese", options: { chosen: "zh-CN" } },
    { name: "the largest text", options: { type: 3.1 } },
    { name: "a wide face", options: { type: 1.35, face: "DejaVu Sans" } },
  ])("has no overflow, no small target and no fault of access: $name", async ({ name, options }) => {
    const { page } = await opened({ one: () => ({ version: 4, case: open_case() }) }, options);
    await button(page, name === "Chinese" ? "结束案例" : "Close the case").tap();
    expect(await overflow(page)).toEqual([]);
    expect(await smallTargets(page)).toEqual([]);
    expect(await accessibility(page)).toEqual([]);
  });
});
