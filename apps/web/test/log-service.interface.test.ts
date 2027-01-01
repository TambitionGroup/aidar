// The Daily Log, the log on Today and what changed since the last visit against the service itself (LOG-01, HOME-06),
// with the evening of FX-DAY-0212 (synthetic; evidence class simulation).
import { idOf, seedAfternoon, seedMorning } from "@aidar/db/testing";
import type { Page } from "playwright-core";
import { beforeAll, describe, expect, it } from "vitest";
import { type Browser, pinClock, useStack } from "../../api/test/stack.ts";
import type { DailyLog, Home } from "../src/types.ts";
import { newPerson, overflow, pathOf, settled, smallTargets, textOf, usePhone } from "./phone.ts";

const stack = useStack("web_log_service");
const phone = usePhone(stack);
let a: Browser;
let tenant: string;
beforeAll(async () => {
  await pinClock(stack, "2027-02-12T21:00:00-05:00");
  const [first, second] = [await newPerson(stack), await newPerson(stack)];
  [a, tenant] = [first.browser, first.place.tenant];
  await seedMorning(stack.admin, { "WS-A": first.place, "WS-B": second.place }, 2);
  await seedAfternoon(stack.admin, first.place);
});
const body = async <Value>(path: string) => (await (await a.fetch(path)).json()) as Value;
const rows = (page: Page, table: string) => page.getByRole("table", { name: table, exact: true }).locator("tbody tr");

describe("the log and the service", () => {
  it("shows every entry and every item of the day, in words", async () => {
    const { data } = await body<DailyLog>("/api/v1/daily-log");
    expect(data.entries.length).toBeGreaterThan(0);
    const { page, open } = await phone(a);
    await open("/log");
    expect(await rows(page, "Entries").count()).toBe(data.entries.length);
    const items = (data.outcomes ?? []).flatMap((group) => group.items);
    expect(await rows(page, "What remains unfinished").count()).toBe(items.length);
    const text = await textOf(page);
    expect(text).not.toMatch(/\b(event|item|claim|knowledge|proposal|next|outcome)\.[a-z_]+/); // no key in place of a word
    expect(await overflow(page)).toEqual([]);
    expect(await smallTargets(page)).toEqual([]);
  });
  it("opens the record of an entry, and the day before", async () => {
    const { page, open } = await phone(a);
    await open("/log");
    await page
      .locator(`a[href="/item/${idOf(tenant, "EVT-RENEWAL-2027")}"]`)
      .first()
      .tap();
    await settled(page);
    expect(pathOf(page)).toBe(`/item/${idOf(tenant, "EVT-RENEWAL-2027")}`);
    await open("/log?date=2027-02-11");
    expect(await page.locator("header").innerText()).toContain("Thu 11 Feb 2027");
  });
  it("leads from every unfinished item to a page that is there", async () => {
    const { data } = await body<DailyLog>("/api/v1/daily-log");
    const items = (data.outcomes ?? []).flatMap((group) => group.items);
    expect(new Set(items.map((item) => item.next_action?.kind))).toEqual(
      new Set(["open", "check_response", "open_failure", "review_claim"]),
    );
    const { page, open } = await phone(a);
    await open("/log");
    const ways = await rows(page, "What remains unfinished")
      .locator("a")
      .evaluateAll((all) => all.map((way) => way.getAttribute("href") as string));
    expect(ways).toHaveLength(items.length);
    const claims = items.filter((item) => item.next_action?.kind === "review_claim");
    for (const { record_id } of claims) expect(ways).toContain(`/claim/${record_id}`);
    for (const way of ways) {
      const answers: number[] = [];
      const heard = (response: { url(): string; status(): number }) =>
        response.url().includes("/api/v1/") && answers.push(response.status());
      page.on("response", heard);
      await open(way);
      page.off("response", heard);
      expect([way, answers.filter((status) => status >= 400)]).toEqual([way, []]);
    }
  });
  it("counts on Today what the log holds, and tells the visit once", async () => {
    const { page, context, open } = await phone(a);
    const told: string[] = [];
    context.on("request", (request) => request.method() === "PATCH" && told.push(request.postData() ?? ""));
    await open("/");
    const { data } = await body<Home>("/api/v1/home?device_class=phone");
    await expect.poll(() => told.length).toBe(1);
    expect(JSON.parse(told[0] as string)).toMatchObject({ device_class: "phone" });
    expect(data.log_summary).toBeTruthy();
    expect(await textOf(page)).toMatch(new RegExp(`\\b${data.log_summary?.entries} entr(y|ies)`));
    await expect
      .poll(async () => (await body<Home>("/api/v1/home?device_class=phone")).data.changes?.last_visit_at)
      .toBeTruthy();
  });
});
