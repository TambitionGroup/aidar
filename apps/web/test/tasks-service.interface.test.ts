// Tasks and dates with the service itself (UX 16.3; ACT-02, ACT-05, DATE-01): what the phone shows is what the service
// keeps, and every step on the page of an item is taken by the service (synthetic; evidence class simulation).
import { idOf, seedHome0412, seedObligation } from "@aidar/db/testing";
import type { Page } from "playwright-core";
import { beforeAll, describe, expect, it } from "vitest";
import { type Browser, pinClock, useStack } from "../../api/test/stack.ts";
import type { Task, Tasks } from "../src/types.ts";
import { button } from "./case-page.ts";
import { accessibility, newPerson, overflow, settled, textOf, usePhone } from "./phone.ts";

const stack = useStack("web_tasks_service");
const phone = usePhone(stack);
let a: Browser;
let tenant: string;
const item = (place: Parameters<typeof seedObligation>[1], name: string, title: string, more: object = {}) =>
  seedObligation(
    ...([stack.admin, place, { id: name, title, state: "open", ...more }, "personal"] as const),
    "2027-04-01T09:00:00-04:00",
  );
beforeAll(async () => {
  await pinClock(stack, "2027-04-12T09:00:00-04:00"); // a Monday
  const [first, second] = [await newPerson(stack), await newPerson(stack)];
  [a, tenant] = [first.browser, first.place.tenant];
  await seedHome0412(stack.admin, { "WS-A": first.place, "WS-B": second.place });
  await item(first.place, "ROUTER", "Return the router", { due_date: "2027-04-20" });
  await item(first.place, "DESK", "Sell the desk");
  await item(first.place, "GARAGE", "Call the garage");
});

const data = async <Value extends { data: unknown }>(path: string) =>
  ((await (await a.fetch(path)).json()) as Value).data as Value["data"];
const kept = async (name: string) => (await data<Task>(`/api/v1/tasks/${idOf(tenant, name)}`)).row;
const sheet = (page: Page) => page.getByRole("dialog");
const gone = (page: Page) => sheet(page).waitFor({ state: "detached" });
const KEY = /\b(event|item|next|title|issue|fact|outcome)\.[a-z_]+/;

describe("the lists and the service", () => {
  it("show every row of each group, in words, with a page behind each item", async () => {
    const { page, open } = await phone(a);
    for (const group of ["all", "due_30", "overdue", "waiting", "closed"]) {
      const { rows } = await data<Tasks>(`/api/v1/tasks?group=${group}`);
      await open(`/tasks?group=${group}`);
      const text = await textOf(page);
      for (const { title } of rows) if ("text" in title && title.text) expect(text).toContain(title.text);
      expect(text).not.toMatch(KEY);
      expect(await overflow(page)).toEqual([]);
    }
    for (const { id, kind } of (await data<Tasks>("/api/v1/tasks")).rows) {
      if (kind !== "item") continue;
      await open(`/tasks/${id}`);
      expect(await page.getByRole("alert").count()).toBe(0);
      expect(await textOf(page)).not.toMatch(KEY);
    }
    expect(await accessibility(page)).toEqual([]);
  });
});

describe("the steps of an item and the service", () => {
  it("are corrected, ranked and waited for, and each is a line of its history", async () => {
    const { page, open } = await phone(a);
    await open(`/tasks/${idOf(tenant, "ROUTER")}`);
    await button(page, "High").tap();
    await page.getByText("Saved.").waitFor();
    await button(page, "Correct").tap();
    await sheet(page).getByLabel("Due").fill("2027-04-22");
    await sheet(page).getByLabel("Reminder").fill("2027-04-19");
    await sheet(page).getByRole("button", { name: "Save" }).tap();
    await gone(page);
    await button(page, "Waiting").tap();
    await sheet(page).getByLabel("For whom or what").fill("The shop");
    await sheet(page).getByRole("button", { name: "Save" }).tap();
    await gone(page);
    expect(await kept("ROUTER")).toMatchObject({
      ...{ priority: "high", due: "2027-04-22", remind_on: "2027-04-19", state: "waiting" },
      waiting: { on: "The shop", since: "2027-04-12", next_review_on: "2027-04-19" },
    });
    await open(`/tasks/${idOf(tenant, "ROUTER")}`);
    const text = await textOf(page);
    expect(text).toContain("The shop");
    expect(text).not.toMatch(KEY);
  });

  it("go through done, the closed list, open again and cancelled", async () => {
    const { page, open } = await phone(a);
    const path = `/tasks/${idOf(tenant, "DESK")}`;
    await open(path);
    await button(page, "Done").tap();
    await sheet(page).getByLabel("Note").fill("Sold to a neighbour");
    await sheet(page).getByRole("button", { name: "I confirm that it is done" }).tap();
    await gone(page);
    expect(await kept("DESK")).toMatchObject({ state: "done", closed: { on: "2027-04-12", self: true } });
    await open("/tasks?group=closed");
    expect(await textOf(page)).toContain("Sell the desk");
    await open(path);
    await button(page, "Open again").tap();
    await expect.poll(async () => (await kept("DESK")).state).toBe("open");
    await open(path);
    await button(page, "Cancel the item").tap();
    await sheet(page).getByLabel("Reason").fill("It stays");
    await sheet(page).getByRole("button", { name: "Cancel the item" }).tap();
    await gone(page);
    expect(await kept("DESK")).toMatchObject({ state: "cancelled", closed: { reason: "It stays" } });
  });

  it("go on with the present version after another device, and end with a withdrawn item", async () => {
    const { page, open } = await phone(a);
    const id = idOf(tenant, "GARAGE");
    await open(`/tasks/${id}`);
    await button(page, "Withdraw").tap();
    await sheet(page).getByLabel("Reason").fill("Entered twice");
    const { row_version } = await kept("GARAGE");
    const meanwhile = { action: "correct", expected_version: row_version, changes: { priority: "low" } };
    const other = await a.post(`/api/v1/records/deadline/${id}/versions`, meanwhile, {
      "idempotency-key": "11111111-1111-4111-8111-111111111112",
    });
    expect(other.status).toBe(201);
    await sheet(page).getByRole("button", { name: "Withdraw" }).tap();
    await sheet(page)
      .getByText(/The record changed in the meantime/)
      .waitFor();
    await sheet(page).getByRole("button", { name: "Withdraw" }).tap();
    await expect.poll(() => textOf(page)).toMatch(/Withdrawn\s+Mon 12 Apr, You\s+“Entered twice”/);
    await settled(page);
    expect(await page.getByRole("main").getByRole("button").count()).toBe(0);
    expect((await data<Tasks>("/api/v1/tasks")).rows.map((row) => row.id)).not.toContain(id);
  });
});
