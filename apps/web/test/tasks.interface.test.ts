// Tasks and dates, and one open item (UX 16.3; ACT-02, ACT-05, DATE-01). The answers are laid over the service, and the
// steps are sent as the contract says (synthetic; evidence class simulation).
import { randomUUID } from "node:crypto";
import { ChangeItemInput, Task as TaskShape, Tasks as TasksShape } from "@aidar/contracts";
import type { Page } from "playwright-core";
import { beforeAll, describe, expect, it } from "vitest";
import { type Browser, pinClock, useStack } from "../../api/test/stack.ts";
import type { Home, ItemReceipt, Task, Tasks } from "../src/types.ts";
import { accessibility, newPerson, overflow, pathOf, settled, smallTargets, textOf, usePhone } from "./phone.ts";

const stack = useStack("web_tasks");
const phone = usePhone(stack);
let a: Browser;
beforeAll(async () => {
  await pinClock(stack, "2027-03-15T08:00:00-04:00"); // a Monday
  a = (await newPerson(stack)).browser;
});

type Row = Tasks["data"]["rows"][number];
type Steps = Task["data"]["steps"];
const row = (title: string, more: Partial<Row> = {}): Row => ({
  ...{ id: randomUUID(), kind: "item", record_id: null, row_version: 3, title: { text: title }, type: null },
  ...{ service: null, person: null, store: "open_item", state: "open", date_state: null, priority: null },
  ...{ due: null, days_left: null, overdue: false, due_within_30_days: false, in_lead_window: false },
  ...{ remind_on: null, amount: null, amount_waits: false, waiting: null, repeats: null, case: null },
  ...{ provider: null, difference_open: false, possibly_same: null, closed: null, next_action: null },
  ...{ said_through: null, ...more },
});
const DAY = 86_400_000;
const dated = (title: string, type: Row["type"], due: string, more: Partial<Row> = {}): Row => {
  const days_left = (Date.parse(due) - Date.parse("2027-03-15")) / DAY;
  const near = days_left >= 0 && days_left <= 30;
  return row(title, {
    ...{ type, due, days_left, overdue: days_left < 0, due_within_30_days: near, date_state: "watching" },
    ...more,
  });
};
const waiting = { on: "Jordan Patel", since: "2027-03-13", next_review_on: "2027-03-20", last_check_at: null };
const tasks = (rows: Row[], more: Partial<Tasks["data"]> = {}): Tasks["data"] =>
  TasksShape.parse({
    ...{ group: "all", numbers: { all: 14, due_30: 1, overdue: 0, waiting: 1, closed: 4 }, writeback: null },
    ...{ rows, ...more },
  }) as Tasks["data"];
const steps = (more: Partial<Steps> = {}): Steps => ({
  ...{ correct: { allowed: true }, repeat: { allowed: true }, priority: { allowed: true }, waiting: { allowed: true } },
  ...{ done: { allowed: true, needs: null }, cancel: { allowed: true, scope_needed: false } },
  ...{ reopen: { allowed: false }, withdraw: { allowed: true }, confirm: { allowed: false }, ...more },
});
const task = (one: Row, more: Partial<Task["data"]> = {}): Task["data"] =>
  TaskShape.parse({
    ...{ row: one, steps: steps(), versions: [], earlier: null, next: null, made_from: null, ...more },
  }) as Task["data"];
const receipt = (more: Partial<ItemReceipt> = {}): ItemReceipt => ({
  ...{ receipt_id: randomUUID(), id: randomUUID(), row_version: 4, disposition: "corrected", next_item: null },
  ...{ no_next_item: null, next_item_kept: null, ended_changes: [], provider_task: null },
  ...{ committed_at: "2027-03-15T12:00:00Z", ...more },
});

type Given = {
  list?: (asked: URLSearchParams) => { data: Tasks["data"]; next?: string };
  one?: () => Task["data"] | null;
  sent?: (body: Body) => { status?: number; json: object };
};
// biome-ignore lint/suspicious/noExplicitAny: the body of a change, read by its field.
type Body = any;
async function opened({ list, one, sent }: Given, options: Parameters<typeof phone>[1] = {}) {
  const made = await phone(a, options);
  const asked: string[] = [];
  const changes: { path: string; body: Body }[] = [];
  const envelope = async (data: object, next: string | null = null) => {
    const home = (await (await a.fetch("/api/v1/home")).json()) as object;
    return { ...home, data, next_cursor: next };
  };
  await made.context.route(/\/api\/v1\/tasks(\?|$)/, async (route) => {
    const { search, searchParams } = new URL(route.request().url());
    asked.push(search);
    const given = list?.(searchParams);
    await route.fulfill({ json: await envelope(given?.data ?? tasks([]), given?.next ?? null) });
  });
  await made.context.route("**/api/v1/tasks/*", async (route) => {
    const data = one?.();
    if (data) await route.fulfill({ json: await envelope(data) });
    else
      await route.fulfill({
        status: 404,
        json: { contract: "aidar.v1", code: "NOT_FOUND", message_key: "code.NOT_FOUND" },
      });
  });
  await made.context.route("**/api/v1/records/deadline/*/versions", async (route) => {
    const body = route.request().postDataJSON();
    ChangeItemInput.parse(body);
    changes.push({ path: new URL(route.request().url()).pathname, body });
    const answer = sent?.(body) ?? { json: { contract: "aidar.v1", code: "COMMITTED", data: receipt() } };
    await route.fulfill({ status: answer.status ?? 200, json: answer.json });
  });
  return { ...made, asked, changes };
}
const committed = (more: Partial<ItemReceipt>) => ({
  json: { contract: "aidar.v1", code: "COMMITTED", data: receipt(more) },
});
const invalid = (reason: string, path: string[] = []) => ({
  status: 422,
  json: { contract: "aidar.v1", code: "INVALID", message_key: "code.INVALID", issues: [{ path, reason }] },
});
const stale = (fields: object, row_version = 4) => ({
  status: 409,
  json: {
    ...{ contract: "aidar.v1", code: "STALE_VERSION", message_key: "code.STALE_VERSION" },
    current: { row_version, fields },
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
const pairs = async (page: Page): Promise<Record<string, string>> =>
  Object.fromEntries(
    await page
      .locator("dl.pairs")
      .first()
      .locator(".pair")
      .evaluateAll((all) =>
        all.map((pair) =>
          // biome-ignore lint/performance/useDomNodeTextContent: the breaks between the lines count.
          [...pair.children].map((part) => (part as HTMLElement).innerText.replace(/\s+/g, " ").trim()),
        ),
      ),
  );
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const sheet = (page: Page) => page.locator("dialog[open]");

describe("tasks and dates", () => {
  it("lists the items without a date with their state and next step, the write-backs as one row", async () => {
    const asks = row("Request to an outside party", { state: "waiting", waiting });
    const rows = [
      row("Invoice check", {
        ...{ priority: "high", remind_on: "2027-03-17", amount: { amount: "3650.00", currency: "CAD" } },
      }),
      asks,
      row("Scope summary"),
    ];
    const writeback = { count: 2, oldest_on: "2027-03-12", priority: null };
    const { page, open } = await opened({ list: () => ({ data: tasks(rows, { writeback }) }) });
    await open("/tasks");
    expect(await lines(page, "Open items")).toEqual([
      ["Pending write-backs 2 items, oldest Fri 12 Mar", "Open", "Approve the list"],
      ["Invoice check 3,650.00 CAD", "Open high priority", "Reminder Wed 17 Mar"],
      ["Request to an outside party since Sat 13 Mar", "Waiting Jordan Patel", "Next look Sat 20 Mar"],
      ["Scope summary", "No date cannot be overdue", "Set a date"],
    ]);
    await page.getByRole("link", { name: "Request to an outside party" }).tap();
    expect(pathOf(page)).toBe(`/tasks/${asks.id}`);
  });

  it("draws the days that are left, and the table carries the same", async () => {
    const rows = [
      dated("Late filing", "compliance", "2027-03-12"),
      dated("Utility bill", "bill", "2027-03-25", {
        ...{ remind_on: "2027-03-18", amount: { amount: "118.40", currency: "CAD" } },
      }),
      dated("Return window", "return", "2027-04-19", { remind_on: "2027-04-12" }),
      dated("Travel document", "identity_document", "2028-01-20", { remind_on: "2027-07-24" }),
    ];
    const { page, open } = await opened({ list: () => ({ data: tasks(rows) }) });
    await open("/tasks");
    expect(await page.getByRole("img", { name: /^Days left/ }).getAttribute("aria-label")).toBe(
      "Days left: Late filing 3 late, Utility bill 10, Return window 35, Travel document 311",
    );
    expect(await textOf(page)).toContain("Due within 30 days");
    expect(await lines(page, "Dated items")).toEqual([
      ["Late filing Compliance", "12 Mar", "3 late", "–"],
      ["Utility bill Bill 118.40 CAD", "25 Mar", "10", "18 Mar"],
      ["Return window Return", "19 Apr", "35", "12 Apr"],
      ["Travel document Identity document", "20 Jan 2028", "311", "24 Jul"],
    ]);
  });

  it("says in a dated row what stands beside its date", async () => {
    const rows = [
      dated("Warranty", "warranty", "2027-04-20", { state: "waiting", waiting, priority: "high" }),
      dated("Card fee", "bill", "2027-05-20", { amount_waits: true, opens: { kind: "amount", id: "EVT-1" } }),
      dated("Old offer", "contract", "2027-03-01", { kind: "date", state: null, date_state: "lapsed", overdue: false }),
      dated("Renewal", "contract", "2027-06-01", { possibly_same: { id: "IT-9", title: { text: "Insurance" } } }),
      dated("Two days", "appointment", "2027-06-02", { difference_open: true }),
    ];
    const { page, open } = await opened({ list: () => ({ data: tasks(rows) }) });
    await open("/tasks");
    const [warranty, fee, offer, renewal, two] = (await lines(page, "Dated items")).map(([item]) => item);
    expect(warranty).toBe("Warranty Warranty high priority Waiting Jordan Patel");
    expect(fee).toBe("Card fee Bill Another amount waits Choose the amount");
    expect(offer).toBe("Old offer Contract Lapsed");
    expect(renewal).toBe("Renewal Contract This may be the same as Insurance");
    expect(two).toBe("Two days Appointment Two values");
    expect(await page.getByRole("link", { name: "Choose the amount" }).getAttribute("href")).toBe("/item/EVT-1");
    expect(await page.getByRole("link", { name: "Old offer" }).count()).toBe(0);
  });

  it("asks for one group at a time and keeps the address", async () => {
    const list = (asked: URLSearchParams) => ({
      data: tasks([], { group: (asked.get("group") ?? "all") as Tasks["data"]["group"] }),
    });
    const { page, open, asked } = await opened({ list });
    await open("/tasks");
    expect(asked.at(-1)).toBe("?group=all");
    const names = await page.locator("fieldset.choice button").allInnerTexts();
    expect(names).toEqual(["All dates 14", "Due in 30 days 1", "Overdue 0", "Waiting 1", "Closed 4"]);
    await button(page, "Overdue 0").tap();
    await settled(page);
    expect(asked.at(-1)).toBe("?group=overdue");
    expect(page.url()).toMatch(/\/tasks\?group=overdue$/);
    expect(await textOf(page)).toContain("Nothing in this list.");
  });

  it("lists what is closed with its day, by whom, and with what evidence or reason", async () => {
    const closed = { on: "2027-03-12", by: "user" as const, self: true, reason: null, evidence: null };
    const rows = [
      row("Library books back", { state: "done", closed }),
      row("Hydro bill", { type: "bill", state: "done", closed: { ...closed, reason: "Paid at the bank" } }),
      row("Internet bill", { state: "done", closed: { ...closed, by: "job", self: false, evidence: "EV-7" } }),
      row("Compare phone plans", { state: "cancelled", closed: { ...closed, reason: "Plan stays as it is" } }),
    ];
    const { page, open } = await opened({ list: () => ({ data: tasks(rows, { group: "closed" }) }) });
    await open("/tasks?group=closed");
    expect(await lines(page, "Closed items")).toEqual([
      ["Library books back", "Done Fri 12 Mar", "You By your word"],
      ["Hydro bill", "Done Fri 12 Mar", "You By your word “Paid at the bank”"],
      ["Internet bill", "Done Fri 12 Mar", "Aidar Open what shows it , opens the page of the provider in a new tab"],
      ["Compare phone plans", "Cancelled Fri 12 Mar", "You “Plan stays as it is”"],
    ]);
    expect(await page.getByRole("link", { name: /^Open what shows it/ }).getAttribute("href")).toBe(
      "/api/v1/evidence/EV-7/open",
    );
  });

  it("fits the phone with the largest text and passes the check for access", async () => {
    const rows = [
      row("Request to an outside party with a long name", { state: "waiting", waiting }),
      dated("Identity document for the long trip", "identity_document", "2028-01-20", { remind_on: "2027-07-24" }),
      dated("Utility bill", "bill", "2027-03-25", { amount: { amount: "1234118.40", currency: "CAD" } }),
    ];
    for (const options of [{}, { type: 1.35, face: "DejaVu Sans" }, { chosen: "zh-CN" }]) {
      const { page, open } = await opened({ list: () => ({ data: tasks(rows) }) }, options);
      await open("/tasks");
      expect(await overflow(page)).toEqual([]);
      expect(await smallTargets(page)).toEqual([]);
      expect(await accessibility(page)).toEqual([]);
    }
  });
});

describe("one open item", () => {
  const request = () =>
    row("Request to an outside party", { state: "waiting", waiting, priority: "medium", store: "open_item" });

  it("says for whom it waits, and that without a date it cannot be overdue", async () => {
    const one = request();
    const { page, open } = await opened({ one: () => task(one) });
    await open(`/tasks/${one.id}`);
    expect(await page.locator("h1").innerText()).toBe("Request to an outside party");
    expect(await pairs(page)).toMatchObject({
      "Waiting for": "Jordan Patel",
      Since: "Sat 13 Mar",
      "Next look": "Sat 20 Mar",
      Due: "No date. It cannot be overdue.",
      Priority: "Medium",
    });
  });

  it("changes the priority with one tap, against the version on the screen", async () => {
    const one = request();
    const { page, open, changes } = await opened({ one: () => task(one) });
    await open(`/tasks/${one.id}`);
    await button(page, "High").tap();
    await page.getByText("Saved.").waitFor();
    await button(page, "None").tap();
    await expect.poll(() => changes.length).toBe(2);
    expect(changes).toEqual([
      {
        path: `/api/v1/records/deadline/${one.id}/versions`,
        body: { action: "correct", expected_version: 3, changes: { priority: "high" } },
      },
      expect.objectContaining({ body: { action: "correct", expected_version: 3, changes: { priority: null } } }),
    ]);
  });

  it("is done on a day, and tells the next date and the task that stays open at its provider", async () => {
    const one = dated("Annual filing", "compliance", "2027-03-20");
    const sent = () =>
      committed({
        ...{ disposition: "done", next_item: { id: "IT-NEXT", due: "2028-03-20" } },
        provider_task: { source_alias: "Todoist • Personal", title: { text: "File it" } },
      });
    const { page, open, changes } = await opened({ one: () => task(one), sent });
    await open(`/tasks/${one.id}`);
    await button(page, "Done").tap();
    const day = sheet(page).getByLabel("Day");
    expect(await day.inputValue()).toBe("2027-03-15");
    expect(await day.getAttribute("max")).toBe("2027-03-15");
    await day.fill("2027-03-14");
    await sheet(page).getByLabel("Note").fill("Sent by mail");
    await sheet(page).getByRole("button", { name: "I confirm that it is done" }).tap();
    await sheet(page).waitFor({ state: "detached" });
    expect(changes[0]?.body).toEqual({
      ...{ action: "done", expected_version: 3, done_on: "2027-03-14", note: "Sent by mail" },
    });
    const text = await textOf(page);
    expect(text).toContain("The task “File it” stays open in Todoist • Personal.");
    expect(await page.getByRole("link", { name: "Next: Mon 20 Mar 2028" }).getAttribute("href")).toBe("/tasks/IT-NEXT");
  });

  it("names what is missing when the word of the person is not enough, and offers no Done", async () => {
    const one = row("Invoice check", { priority: "high" });
    const given = task(one, { steps: steps({ done: { allowed: false, needs: "settlement" } }) });
    const { page, open } = await opened({ one: () => given });
    await open(`/tasks/${one.id}`);
    expect(await textOf(page)).toContain("A payment has to show that it is settled.");
    expect(await button(page, "Done").count()).toBe(0);
    expect(await button(page, "Cancel the item").count()).toBe(1);
  });

  it("is cancelled with a reason, and a repeating one says whether all dates end", async () => {
    const repeats = { every: 12, unit: "month" as const, from: "due" as const, stated: null };
    const one = dated("Membership", "contract", "2027-06-01", { repeats });
    const given = task(one, { steps: steps({ cancel: { allowed: true, scope_needed: true } }) });
    const { page, open, changes } = await opened({
      one: () => given,
      sent: () => committed({ disposition: "cancelled" }),
    });
    await open(`/tasks/${one.id}`);
    await button(page, "Cancel the item").tap();
    const end = sheet(page).getByRole("button", { name: "Cancel the item" });
    await end.tap();
    await sheet(page).getByText("Give a reason.").waitFor();
    await sheet(page).getByLabel("Reason").fill("Not needed");
    await end.tap();
    await sheet(page).getByText("Say whether only this date ends or all of them.").waitFor();
    expect(changes).toEqual([]);
    await sheet(page).getByRole("button", { name: "All dates" }).tap();
    await end.tap();
    await sheet(page).waitFor({ state: "detached" });
    expect(changes[0]?.body).toEqual({ action: "cancel", expected_version: 3, reason: "Not needed", scope: "all" });
  });

  it("waits for somebody from today and looks again after seven days, unless the person says otherwise", async () => {
    const one = row("Call the garage");
    const { page, open, changes } = await opened({ one: () => task(one) });
    await open(`/tasks/${one.id}`);
    await button(page, "Waiting").tap();
    expect(await sheet(page).getByLabel("Since").inputValue()).toBe("2027-03-15");
    expect(await sheet(page).getByLabel("Next look").inputValue()).toBe("2027-03-22");
    await sheet(page).getByLabel("For whom or what").fill("The garage");
    await sheet(page).getByLabel("Next look").fill("2027-03-18");
    await sheet(page).getByRole("button", { name: "Save" }).tap();
    await sheet(page).waitFor({ state: "detached" });
    const on = { on: "The garage", since: "2027-03-15", next_review_on: "2027-03-18" };
    expect(changes[0]?.body).toEqual({ action: "correct", expected_version: 3, changes: { waiting: on } });
  });
  it("waits no longer after one tap", async () => {
    const one = request();
    const { page, open, changes } = await opened({ one: () => task(one) });
    await open(`/tasks/${one.id}`);
    await button(page, "No longer waiting").tap();
    await expect.poll(() => changes[0]?.body.changes).toEqual({ waiting: null });
  });

  it("sends only the fields that were corrected, and moves a reminder without the due date", async () => {
    const one = dated("Utility bill", "bill", "2027-03-25", {
      ...{ remind_on: "2027-03-18", amount: { amount: "118.40", currency: "CAD" } },
    });
    const { page, open, changes } = await opened({ one: () => task(one) });
    await open(`/tasks/${one.id}`);
    await button(page, "Correct").tap();
    await sheet(page).getByRole("button", { name: "Save" }).tap();
    await sheet(page).getByText("Nothing was changed yet.").waitFor();
    await sheet(page).getByLabel("Amount").fill("112,90");
    await sheet(page).getByRole("button", { name: "Save" }).tap();
    await sheet(page).getByText("Write the amount like 1234.50, with its currency like CAD.").waitFor();
    expect(changes).toEqual([]);
    await sheet(page).getByLabel("Amount").fill("112.90");
    await sheet(page).getByLabel("Reminder").fill("2027-03-20");
    await sheet(page).getByRole("button", { name: "Save" }).tap();
    await sheet(page).waitFor({ state: "detached" });
    expect(changes[0]?.body).toEqual({
      ...{ action: "correct", expected_version: 3 },
      changes: { remind_on: "2027-03-20", amount: { amount: "112.90", currency: "CAD" } },
    });
  });

  it("shows what may be the same before it saves beside it", async () => {
    const one = row("Call the garage");
    const similar = {
      ...{ kind: "deadline", id: "IT-5", title: { text: "Garage call" }, date: "2027-03-20" },
      ...{ amount: null, evidence: "statement" },
    };
    const sent = (body: Body) => (body.similar_seen ? committed({}) : stale({ similar: [similar] }, 3));
    const { page, open, changes } = await opened({ one: () => task(one), sent });
    await open(`/tasks/${one.id}`);
    await button(page, "Set a date or correct").tap();
    await sheet(page).getByLabel("Due").fill("2027-03-20");
    await sheet(page).getByRole("button", { name: "Save" }).tap();
    await sheet(page).getByText("This may be the same as").waitFor();
    expect(await sheet(page).getByRole("link", { name: "Garage call" }).getAttribute("href")).toBe("/tasks/IT-5");
    await sheet(page).getByRole("button", { name: "Save it beside them" }).tap();
    await sheet(page).waitFor({ state: "detached" });
    expect(changes[1]?.body).toEqual({
      ...{ action: "correct", expected_version: 3, changes: { due: "2027-03-20" }, similar_seen: ["IT-5"] },
    });
  });

  it("goes with the present version after another change, and keeps what was typed", async () => {
    let version = 3;
    const one = () => task(row("Call the garage", { id: "IT-1", row_version: version }));
    const sent = (body: Body) => {
      if (body.expected_version === 4) return committed({});
      version = 4;
      return stale({ state: "open" });
    };
    const { page, open, changes } = await opened({ one, sent });
    await open("/tasks/IT-1");
    await button(page, "Done").tap();
    await sheet(page).getByLabel("Note").fill("By phone");
    const confirm = sheet(page).getByRole("button", { name: "I confirm that it is done" });
    await confirm.tap();
    await sheet(page)
      .getByText(/The record changed in the meantime/)
      .waitFor();
    await confirm.tap();
    await sheet(page).waitFor({ state: "detached" });
    expect(changes.map(({ body }) => [body.expected_version, body.note])).toEqual([
      [3, "By phone"],
      [4, "By phone"],
    ]);
  });

  it("sends only what was typed after another change, and shows the new values elsewhere", async () => {
    let now = dated("Utility bill", "bill", "2027-03-20", {
      ...{ id: "IT-1", remind_on: "2027-03-18", amount: { amount: "118.40", currency: "CAD" } },
    });
    const sent = (body: Body) => {
      if (body.expected_version === 4) return committed({});
      now = dated("Utility bill", "bill", "2027-04-02", {
        ...{ id: "IT-1", row_version: 4, remind_on: null, amount: { amount: "131.00", currency: "USD" } },
        repeats: { every: 2, unit: "week", from: "done", stated: null },
      });
      return stale({ due: "2027-04-02" });
    };
    const { page, open, changes } = await opened({ one: () => task(now), sent });
    await open("/tasks/IT-1");
    await button(page, "Correct").tap();
    const field = (name: string) => sheet(page).getByLabel(name, { exact: true });
    await field("What").fill("Water bill");
    await field("Unit").selectOption("year"); // without a number it says nothing about a repetition
    const save = sheet(page).getByRole("button", { name: "Save" });
    await save.tap();
    await sheet(page)
      .getByText(/The record changed in the meantime/)
      .waitFor();
    const shown = ["What", "Due", "Reminder", "Amount", "Currency", "Repeats every", "Unit", "Counted from"];
    const values = () => Promise.all(shown.map((name) => field(name).inputValue()));
    await expect.poll(values).toEqual(["Water bill", "2027-04-02", "", "131.00", "USD", "2", "week", "done"]);
    await save.tap();
    await sheet(page).waitFor({ state: "detached" });
    expect(changes.map(({ body }) => [body.expected_version, body.changes])).toEqual([
      [3, { what: "Water bill" }],
      [4, { what: "Water bill" }],
    ]);
  });

  it.each([
    {
      name: "the amount and the unit",
      typed: { amount: "120.00", unit: "year" },
      sends: { amount: { amount: "120.00", currency: "USD" }, repeats: { every: 2, unit: "year", from: "done" } },
    },
    {
      name: "the currency and the number of units",
      typed: { currency: "EUR", every: "3" },
      sends: { amount: { amount: "131.00", currency: "EUR" }, repeats: { every: 3, unit: "week", from: "done" } },
    },
  ])("never writes an old value that the person did not type over a newer one: $name", async ({ typed, sends }) => {
    let now = dated("Utility bill", "bill", "2027-03-20", {
      ...{ id: "IT-1", amount: { amount: "118.40", currency: "CAD" } },
      repeats: { every: 1, unit: "month", from: "due", stated: null },
    });
    const sent = (body: Body) => {
      if (body.expected_version === 4) return committed({});
      now = dated("Utility bill", "bill", "2027-03-20", {
        ...{ id: "IT-1", row_version: 4, amount: { amount: "131.00", currency: "USD" } },
        repeats: { every: 2, unit: "week", from: "done", stated: null },
      });
      return stale({ state: "open" });
    };
    const { page, open, changes } = await opened({ one: () => task(now), sent });
    await open("/tasks/IT-1");
    await button(page, "Correct").tap();
    const field = (name: string) => sheet(page).getByLabel(name, { exact: true });
    if (typed.amount) await field("Amount").fill(typed.amount);
    if (typed.currency) await field("Currency").fill(typed.currency);
    if (typed.every) await field("Repeats every").fill(typed.every);
    if (typed.unit) await field("Unit").selectOption(typed.unit);
    const save = sheet(page).getByRole("button", { name: "Save" });
    await save.tap();
    await sheet(page)
      .getByText(/The record changed in the meantime/)
      .waitFor();
    await sheet(page)
      .getByText("Look again at what you typed here: amount, repeats every.", { exact: false })
      .waitFor();
    const shown = { amount: await field("Amount").inputValue(), currency: await field("Currency").inputValue() };
    expect(shown).toEqual(sends.amount);
    await save.tap();
    await sheet(page).waitFor({ state: "detached" });
    expect(changes.at(-1)?.body).toMatchObject({ expected_version: 4, changes: sends });
  });

  it("says for whom it waits already when another device said so meanwhile", async () => {
    let now = row("Call the garage", { id: "IT-1" });
    const sent = (body: Body) => {
      if (body.expected_version === 4) return committed({});
      now = row("Call the garage", { id: "IT-1", row_version: 4, state: "waiting", waiting });
      return stale({ state: "waiting" });
    };
    const { page, open } = await opened({ one: () => task(now), sent });
    await open("/tasks/IT-1");
    await button(page, "Waiting").tap();
    await sheet(page).getByLabel("For whom or what").fill("The garage");
    await sheet(page).getByRole("button", { name: "Save" }).tap();
    await sheet(page).getByText("It waits already: Jordan Patel.", { exact: false }).waitFor();
  });

  it("says the reason of a refusal in words", async () => {
    const one = row("Call the garage");
    const { page, open } = await opened({
      one: () => task(one),
      sent: () => invalid("issue.date_in_future", ["done_on"]),
    });
    await open(`/tasks/${one.id}`);
    await button(page, "Done").tap();
    await sheet(page).getByRole("button", { name: "I confirm that it is done" }).tap();
    await sheet(page).getByText("This day is still ahead.").waitFor();
  });

  it("says who says that it repeats, and confirms it with one tap", async () => {
    const repeats = { every: 12, unit: "month" as const, from: "due" as const };
    const due = dated("Insurance", "contract", "2027-06-01", { repeats: { ...repeats, stated: null } });
    let now = due;
    const sent = () => {
      now = { ...due, repeats: { ...repeats, stated: { by: "person", on: "2027-03-15" } } };
      return committed({});
    };
    const { page, open, changes } = await opened({ one: () => task(now), sent });
    await open(`/tasks/${due.id}`);
    expect((await pairs(page)).Repeats).toMatch(/^Says it repeats every 12 months/);
    await button(page, "Confirm the repetition").tap();
    await expect.poll(async () => (await pairs(page)).Repeats).toBe("Every 12 months, by you, today");
    expect(changes[0]?.body.changes).toEqual({ repeats });
    expect(await button(page, "Confirm the repetition").count()).toBe(0);
  });

  it("of a document can be given another repetition, and nothing else of it", async () => {
    const due = dated("Water bill", "bill", "2027-04-10", { record_id: "EV-9" });
    const given = () => task(due, { steps: steps({ correct: { allowed: false } }) });
    const { page, open, changes } = await opened({ one: given });
    await open(`/tasks/${due.id}`);
    expect(await button(page, "Correct").count()).toBe(0);
    await button(page, "Change the repetition").tap();
    expect(await sheet(page).locator("label").allInnerTexts()).toEqual(["Repeats every", "Unit", "Counted from"]);
    await sheet(page).getByLabel("Repeats every").fill("3");
    await sheet(page).getByRole("button", { name: "Save" }).tap();
    await expect.poll(() => changes[0]?.body.changes).toEqual({ repeats: { every: 3, unit: "month", from: "due" } });
  });

  it("of a record that was entered leads to that record, which alone corrects the words, the date and the amount", async () => {
    const due = dated("Ada Page", "contact", "2027-04-10");
    let made = task(due, { made_from: { kind: "contact", id: "CO-1" } });
    const { page, open } = await opened({ one: () => made });
    await open(`/tasks/${due.id}`);
    expect(await textOf(page)).toContain("This date comes from something you recorded. Correct it there.");
    expect(await page.getByRole("link", { name: "Open the record" }).getAttribute("href")).toBe("/record/contact/CO-1");
    await button(page, "Correct").tap();
    const labels = () => sheet(page).locator("label").allInnerTexts();
    expect(await labels()).toEqual(["Reminder", "Repeats every", "Unit", "Counted from"]);
    // A birthday comes every year, whatever somebody says.
    made = task(due, { made_from: { kind: "contact", id: "CO-1" }, steps: steps({ repeat: { allowed: false } }) });
    await open(`/tasks/${due.id}`);
    await button(page, "Correct").tap();
    expect(await labels()).toEqual(["Reminder"]);
  });

  it("opens again when it is closed, and says why it cannot", async () => {
    const closed = { on: "2027-03-12", by: "user" as const, self: true, reason: "Plan stays as it is", evidence: null };
    const one = row("Compare phone plans", { state: "cancelled", closed });
    const none = { allowed: false };
    const given = task(one, {
      steps: steps({
        ...{ correct: none, repeat: none, priority: none, waiting: none, done: { allowed: false, needs: null } },
        ...{ cancel: { allowed: false, scope_needed: false }, reopen: { allowed: true }, withdraw: none },
      }),
    });
    const sent = () => stale({ state: "cancelled", open_item: { id: "IT-8", title: { text: "Phone plans" } } });
    const { page, open } = await opened({ one: () => given, sent });
    await open(`/tasks/${one.id}`);
    expect(await pairs(page)).toMatchObject({ Cancelled: "Fri 12 Mar, You “Plan stays as it is”" });
    expect(await page.locator("main button").allInnerTexts()).toEqual(["Open again"]);
    await button(page, "Open again").tap();
    await page.getByText("Another item of the same record is open:").waitFor();
    expect(await page.getByRole("link", { name: "Phone plans" }).getAttribute("href")).toBe("/tasks/IT-8");
  });

  it("says that an assistant reported it and nobody verified it, until the person makes it their own", async () => {
    let said_through: string | null = "Assistant A";
    const one = () => row("Buy a shelf", { said_through });
    const { page, open, changes } = await opened({
      list: () => ({ data: tasks([one()]) }),
      one: () => task(one(), { steps: steps({ confirm: { allowed: said_through !== null } }) }),
      sent: () => {
        said_through = null;
        return committed({ disposition: "confirmed" });
      },
    });
    await open("/tasks");
    expect(await textOf(page)).toContain("Said through Assistant A. Not verified.");
    await open("/tasks/IT-1");
    expect(await pairs(page)).toMatchObject({ Origin: "Said through Assistant A. Not verified." });
    await button(page, "Confirm").tap();
    await page.getByText("It is your own entry now. No value changed.").waitFor();
    expect(changes[0]?.body).toEqual({ action: "confirm", expected_version: 3 });
    expect(await button(page, "Confirm").count()).toBe(0);
    expect(await textOf(page)).not.toContain("Said through");
  });

  it("is taken out of its case", async () => {
    const one = row("Call the garage", { case: { id: "CASE-1", title: { text: "Dishwasher repair" } } });
    const { page, open, changes } = await opened({ one: () => task(one) });
    await open(`/tasks/${one.id}`);
    expect(await textOf(page)).toMatch(/In a case\s+Dishwasher repair/);
    await button(page, "Take it out of the case").tap();
    await expect.poll(() => changes[0]?.body.changes).toEqual({ case: null });
  });

  it("is withdrawn with a reason, and its page stays readable without a button", async () => {
    let now = task(row("Entered twice"));
    const closed = { on: "2027-03-15", by: "user" as const, self: true, reason: "Entered twice", evidence: null };
    const none = { allowed: false };
    const sent = () => {
      now = task(row("Entered twice", { state: "withdrawn", closed }), {
        steps: {
          ...{ correct: none, repeat: none, priority: none, waiting: none, done: { allowed: false, needs: null } },
          ...{ cancel: { allowed: false, scope_needed: false }, reopen: none, withdraw: none, confirm: none },
        },
      });
      return committed({ disposition: "withdrawn" });
    };
    const { page, open, changes } = await opened({ one: () => now, sent });
    await open("/tasks/IT-1");
    await button(page, "Withdraw").tap();
    await sheet(page).getByLabel("Reason").fill("Entered twice");
    await sheet(page).getByRole("button", { name: "Withdraw" }).tap();
    await expect.poll(async () => (await pairs(page)).Withdrawn).toBe("Mon 15 Mar, You “Entered twice”");
    expect(changes[0]?.body).toEqual({ action: "withdraw", expected_version: 3, reason: "Entered twice" });
    expect(await page.getByRole("main").getByRole("button").count()).toBe(0);
    // An older line of the Daily Log leads to it.
    await open("/tasks/IT-1");
    expect(await pairs(page)).toMatchObject({ Withdrawn: "Mon 15 Mar, You “Entered twice”" });
  });

  it("keeps its type and its date when its source is out of reach, and every step", async () => {
    const withheld = dated("", "bill", "2027-03-20", { title: { neutral_key: "title.source_unavailable" } });
    const { page, open } = await opened({ list: () => ({ data: tasks([withheld]) }), one: () => task(withheld) });
    await open("/tasks");
    expect((await lines(page, "Dated items"))[0]?.[0]).toBe("The source is not available Bill");
    await open(`/tasks/${withheld.id}`);
    expect(await page.locator("h1").innerText()).toBe("The source is not available");
    expect(await pairs(page)).toMatchObject({ Type: "Bill" });
    for (const name of ["Done", "Cancel the item", "Correct"]) expect(await button(page, name).count(), name).toBe(1);
  });

  it("keeps one row for each version, with the value before and after", async () => {
    const version = {
      ...{ recorded_at: "2027-03-10T14:00:00Z", actor: "user" as const, self: true, reason: null },
    };
    const versions: Task["data"]["versions"] = [
      {
        ...version,
        ...{ row_version: 2, change: { key: "item.priority_changed" } },
        fields: [{ label_key: "fact.priority", before: null, after: "medium" }],
      },
      { ...version, row_version: 1, actor: "client", self: false, change: { key: "item.entered" }, fields: [] },
    ];
    const one = row("Call the garage");
    const given = task(one, { versions, earlier: { id: "IT-0", due: "2026-03-20" } });
    const { page, open } = await opened({ one: () => given });
    await open(`/tasks/${one.id}`);
    expect(await lines(page, "History of this item")).toEqual([
      ["2", "Priority changed Priority: none to medium", "Wed 09:00 You"],
      ["1", "Entered", "Wed 09:00 An AI client"],
    ]);
    expect(await page.getByRole("link", { name: "The one before: Fri 20 Mar 2026" }).getAttribute("href")).toBe(
      "/tasks/IT-0",
    );
  });

  it("fits the phone with the largest text and passes the check for access, also with each sheet open", async () => {
    const one = dated("Utility bill of the long winter", "bill", "2027-03-25", {
      ...{ remind_on: "2027-03-18", amount: { amount: "118.40", currency: "CAD" }, difference_open: true },
      ...{ provider: { source_alias: "Todoist • Personal", task_open: true, last_read_at: "2027-03-15T12:00:00Z" } },
      ...{ repeats: { every: 1, unit: "month", from: "due", stated: { by: "document", on: "2027-01-05" } } },
    });
    const given = task(one, { steps: steps({ cancel: { allowed: true, scope_needed: true } }) });
    for (const options of [{}, { type: 1.35, face: "DejaVu Sans" }, { chosen: "zh-CN" }]) {
      const { page, open } = await opened({ one: () => given }, options);
      await open(`/tasks/${one.id}`);
      const check = async () => {
        expect(await overflow(page)).toEqual([]);
        expect(await smallTargets(page)).toEqual([]);
        expect(await accessibility(page)).toEqual([]);
      };
      await check();
      const ways = page.locator("main .panel .actions button[data-step]");
      const count = await ways.count();
      expect(count).toBe(5);
      for (let at = 0; at < count; at += 1) {
        await ways.nth(at).tap();
        await sheet(page).waitFor();
        await check();
        await page.keyboard.press("Escape");
        await sheet(page).waitFor({ state: "detached" });
      }
    }
  });
});

describe("the way to a task", () => {
  it("is named on Today by what it opens", async () => {
    const { page, context, open } = await phone(a);
    const base = (await (await a.fetch("/api/v1/home")).json()) as Home;
    const item = (title: string, rank: number, opens: object): object => ({
      ...{ record_id: "EVT-1", rank, title: { text: title }, service: null, buckets: ["needs_attention"] },
      ...{ status: "approval_needed", deadline: null, starts_at: null, ends_at: null, evidence_count: 0 },
      ...{ reason: { key: "reason.due_in_days", params: { days: "3" } } },
      ...{ next_action: { label_key: "action.decide", kind: "decide" }, opens },
    });
    const next_items = [
      item("Insurance", 1, { kind: "renewal", id: "EVT-7" }),
      item("Call back", 2, { kind: "item", id: "IT-7" }),
      item("Who said it", 3, { kind: "claim", id: "CL-7" }),
      item("Move the visit", 4, { kind: "proposal", id: "p-7" }),
    ];
    await context.route("**/api/v1/home*", (route) =>
      route.fulfill({
        json: { ...base, coverage: { ...base.coverage, sources_total: 1 }, data: { ...base.data, next_items } },
      }),
    );
    await open("/");
    const first = page.getByRole("link", { name: "Compare the offers" });
    expect(await first.getAttribute("href")).toBe("/item/EVT-7");
    expect(await page.getByRole("link", { name: /Call back/ }).getAttribute("href")).toBe("/tasks/IT-7");
    expect(await page.getByRole("link", { name: /Who said it/ }).getAttribute("href")).toBe("/claim/CL-7");
    expect(await page.getByRole("link", { name: /Move the visit/ }).getAttribute("href")).toBe("/proposals/p-7");
  });
});
