// Urgent notices: first on Today and in every list, without a word about health, and closed only by a person on the page
// of the record (UX 03.7; MED-07, DOM-09, HOME-05, DETAIL-02). The answers are laid over the service and read as the
// contract says (synthetic; evidence class simulation).
import { randomUUID } from "node:crypto";
import { Attention, CloseNoticeInput, EventDetail, Home as HomeData } from "@aidar/contracts";
import type { Page } from "playwright-core";
import { beforeAll, describe, expect, it } from "vitest";
import { type Browser, pinClock, useStack } from "../../api/test/stack.ts";
import type { Detail, Home } from "../src/types.ts";
import { lines } from "./case-page.ts";
import { accessibility, newPerson, overflow, smallTargets, textOf, usePhone } from "./phone.ts";

const stack = useStack("web_notice");
const phone = usePhone(stack);
let a: Browser;
beforeAll(async () => {
  await pinClock(stack, "2027-02-12T09:20:00-05:00");
  a = (await newPerson(stack)).browser;
});

type Notice = NonNullable<Detail["data"]["notice"]>;
const at = (time: string, day = "2027-02-12") => `${day}T${time}:00-05:00`;
const ID = "record-1";
const notice = (more: Partial<Notice> = {}): Notice => ({
  ...{ id: "notice-1", row_version: 3, kind: "critical_result", state: "open", region: "Canada" },
  ...{ words: "Urgent. Contact the ordering clinician today.", marked_by: "Lakeside Clinic Laboratory" },
  ...{ issued_at: at("09:12"), recorded_at: at("09:14"), evidence: randomUUID(), repair_missing: false, history: [] },
  ...{ sender: null, mark_absent: null, source_missing: null, can_close: [] },
  closes_with: ["contact_recorded", "corrected", "withdrawn"],
  ...more,
});
const vehicle = (more: Partial<Notice> = {}) =>
  notice({
    ...{ kind: "vehicle_safety", words: "Brake hose may leak.", marked_by: "Maker of the car", region: null },
    ...{ closes_with: ["confirmed", "corrected", "withdrawn"], ...more },
  });
const ON_TODAY = [
  ...[{ id: "n-2", area: "vehicle", text_key: "urgent.vehicle", record_id: "car-1", issued_at: null }],
  ...[{ id: "n-1", area: "health", text_key: "urgent.health", record_id: ID, issued_at: at("09:12") }],
].map((one, n) => ({ ...one, recorded_at: at(n === 0 ? "09:18" : "09:14") }));

type Answer = { status?: number; json: object };
const receipt = (state: string, vehicle_status: string | null = null): Answer => ({
  json: {
    ...{ contract: "aidar.v1", code: "COMMITTED" },
    data: {
      ...{ receipt_id: randomUUID(), notice_id: "notice-1", row_version: 4, state, vehicle_status },
      committed_at: at("09:21"),
    },
  },
});
type Given = { one?: () => Notice; today?: object; sent?: () => Answer };
async function opened({ one, today, sent }: Given, options: Parameters<typeof phone>[1] = {}) {
  const made = await phone(a, options);
  const closed: unknown[] = [];
  const home = async () => (await (await a.fetch("/api/v1/home")).json()) as Home;
  if (today) {
    await made.context.route(/\/api\/v1\/home(\?|$)/, async (route) => {
      const real = await home();
      await route.fulfill({ json: { ...real, data: HomeData.parse({ ...real.data, ...today }) } });
    });
    await made.context.route(/\/api\/v1\/attention\?/, async (route) => {
      const bucket = new URL(route.request().url()).searchParams.get("bucket") ?? "needs_attention";
      const data = { bucket, counted_in_attention: true, total: 2, rows: [], urgent_notices: ON_TODAY };
      await route.fulfill({ json: { ...(await home()), data: Attention.parse(data), next_cursor: null } });
    });
  }
  await made.context.route(`**/api/v1/events/${ID}`, async (route) => {
    const data = EventDetail.parse({
      ...{ event_id: ID, row_version: 9, kind: "report", service: null, title: { text: "Report of 12 February" } },
      ...{ state: "current", due: null, next_reminder: null, facts: [], comparison: [], evidence: [], history: [] },
      ...{ receipt_id: null, notice: (one ?? notice)() },
    });
    await route.fulfill({ json: { ...(await home()), data, next_cursor: null } });
  });
  await made.context.route("**/api/v1/urgent-notices/*/resolution", async (route) => {
    const id = new URL(route.request().url()).pathname.split("/").at(-2);
    closed.push({ id, ...CloseNoticeInput.parse(route.request().postDataJSON()) });
    const { status = 200, json } = sent?.() ?? receipt("contact_recorded");
    await route.fulfill({ status, json });
  });
  return { ...made, closed };
}
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const said = async (page: Page, role: "alert" | "status") =>
  (await page.getByRole(role).last().innerText()).replace(/\s+/g, " ").trim();

describe("on Today", () => {
  const today = { urgent_notices: ON_TODAY, said_waiting: { present: true, address: "/proposals" } };
  it("stands before every other line, the last recorded first, and says nothing about health", async () => {
    const { page, context, open } = await opened({ today });
    await open("/");
    const all = page.locator("main > .line, main > a.line");
    const text = (await all.allInnerTexts()).map((one) => one.replace(/\s+/g, " ").trim());
    expect(text.slice(0, 3)).toEqual([
      "A safety concern is listed for your vehicle. Stop driving when it is safe, and get qualified help.",
      "Urgent notice in Health. Open it now.",
      "Something you said waits for you. Open it now.",
    ]);
    const links = await all.evaluateAll((every) => every.slice(0, 3).map((one) => one.getAttribute("href")));
    expect(links).toEqual(["/item/car-1", `/item/${ID}`, "/proposals"]);
    await context.setOffline(true);
    await page.getByText("You are offline.").first().waitFor();
    expect(await all.first().innerText()).toContain("A safety concern is listed for your vehicle.");
    expect(await smallTargets(page)).toEqual([]);
  });
  it("stands first in every list and is counted in what is shown", async () => {
    const { page, open } = await opened({ today });
    for (const path of ["/attention", "/attention?bucket=overdue"]) {
      await open(path);
      expect(await page.locator("main [data-urgent]").count()).toBe(2);
      expect(await page.locator(".shown").getAttribute("data-shown")).toBe("2");
    }
  });
});

describe("the notice on its record", () => {
  it("begins with what to do, and then quotes the source", async () => {
    const { page, open } = await opened({});
    await open(`/item/${ID}`);
    expect(await page.locator("h1").innerText()).toBe("Urgent notice");
    const text = (await textOf(page)).replace(/\s+/g, " ");
    expect(text.indexOf("Contact the clinic or your doctor now.")).toBeLessThan(text.indexOf("What the source says"));
    expect(text).toContain("call 911 or go to the nearest emergency department");
    expect(text).toContain("“Urgent. Contact the ordering clinician today.”");
    expect(await lines(page, "What the source says")).toEqual([
      ["Marked urgent by", "Lakeside Clinic Laboratory"],
      ["On", "Report of 12 February"],
      ["Issued", "today 09:12"],
      ["Recorded in Aidar", "today 09:14"],
      ["Assessment by Aidar", "None. The mark and the words are the source’s."],
    ]);
  });
  it("names no number when the place is not known, and no words when the source is gone", async () => {
    const one = () => notice({ region: null, words: null, evidence: null, issued_at: null });
    const { page, open } = await opened({ one });
    await open(`/item/${ID}`);
    const text = await textOf(page);
    expect(text).not.toContain("911");
    expect(text).toContain("call the emergency number of the place where you are");
    expect(text).toContain("The source is not available, so its words are not shown.");
    expect((await lines(page, "What the source says"))[2]).toEqual(["Issued", "Not recorded"]);
    expect(await page.getByRole("link", { name: "Open original" }).count()).toBe(0);
  });
  it("records a contact with a note, for the version that was read", async () => {
    let one = notice();
    const { page, open, closed } = await opened({
      one: () => one,
      sent: () => {
        one = notice({ state: "contact_recorded", row_version: 4, closes_with: [] });
        return receipt("contact_recorded");
      },
    });
    await open(`/item/${ID}`);
    await button(page, "I have contacted them").tap();
    await page.getByLabel("Note, if you want one").fill("By phone at 09:20");
    await button(page, "Save").tap();
    expect(await said(page, "status")).toBe("Saved. The notice has left Today.");
    expect(closed).toEqual([
      { id: "notice-1", state: "contact_recorded", expected_version: 3, note: "By phone at 09:20" },
    ]);
    expect(await page.locator("h1").innerText()).toBe("Report of 12 February");
    expect(await textOf(page)).toContain("Contact recorded");
    expect(await textOf(page)).not.toContain("Contact the clinic or your doctor now.");
  });
  it("asks for the reason when the mark was corrected or withdrawn", async () => {
    const { page, open, closed } = await opened({ sent: () => receipt("withdrawn") });
    await open(`/item/${ID}`);
    await button(page, "Corrected or withdrawn").tap();
    await button(page, "Save").tap();
    expect(await said(page, "alert")).toBe("Choose what happened to the mark.");
    await button(page, "The source withdrew it").tap();
    await button(page, "Save").tap();
    expect(await said(page, "alert")).toBe("Give the reason.");
    await page.getByLabel("Reason").fill("The laboratory sent a second report");
    await button(page, "Save").tap();
    await expect.poll(() => closed.length).toBe(1);
    expect(closed[0]).toEqual({
      ...{ id: "notice-1", state: "withdrawn", expected_version: 3, note: "The laboratory sent a second report" },
    });
  });
  it("does not close a notice that changed under the sheet", async () => {
    let one = notice();
    const json = { contract: "aidar.v1", code: "STALE_VERSION", message_key: "code.STALE_VERSION" };
    const { page, open, closed } = await opened({
      one: () => one,
      sent: () => {
        one = notice({ id: "notice-2", row_version: 1, words: "Urgent. Go to the hospital now." });
        return { status: 409, json: { ...json, current: { row_version: 4, fields: {} } } };
      },
    });
    await open(`/item/${ID}`);
    await button(page, "I have contacted them").tap();
    await button(page, "Save").tap();
    await expect.poll(() => said(page, "alert")).toContain("This notice changed while the sheet was open.");
    await button(page, "Save").tap({ force: true });
    expect(closed).toHaveLength(1);
  });
  it("offers nothing to a person who may only read", async () => {
    const { page, open } = await opened({ one: () => notice({ closes_with: [] }) });
    await open(`/item/${ID}`);
    expect(await textOf(page)).toContain("You can read this notice.");
    for (const name of ["I have contacted them", "Corrected or withdrawn"])
      expect(await button(page, name).count()).toBe(0);
  });
});

describe("a vehicle", () => {
  it("takes only a dated confirmation, and stays first while the repair is missing", async () => {
    const { page, open, closed } = await opened({
      one: () => vehicle(),
      sent: () => receipt("open", "affected_not_repaired"),
    });
    await open(`/item/${ID}`);
    const text = await textOf(page);
    expect(text).toContain("Stop driving when it is safe, and get qualified help.");
    expect(text).not.toContain("doctor");
    expect(await button(page, "I have contacted them").count()).toBe(0);
    await button(page, "Record a confirmation").tap();
    const save = button(page, "Save");
    const problem = async (words: string) => {
      await save.tap();
      expect(await said(page, "alert")).toBe(words);
    };
    await problem("Say whether the vehicle is affected.");
    const group = (name: string) => page.getByRole("group", { name });
    await group("Is the vehicle affected?").getByRole("button", { name: "Yes" }).tap();
    await problem("Say whether it is repaired.");
    await group("Is it repaired?").getByRole("button", { name: "Yes" }).tap();
    await problem("Give the day.");
    await page.getByLabel("Repaired on").fill("2027-02-11");
    await page.getByLabel("Confirmed on").fill("2027-02-20");
    await problem("The day is in the future.");
    await page.getByLabel("Confirmed on").fill("2027-02-12");
    await problem("Say who confirmed it.");
    await group("Confirmed by").getByRole("button", { name: "Retailer" }).tap();
    await group("Is it repaired?").getByRole("button", { name: "No", exact: true }).tap();
    await save.tap();
    expect(await said(page, "status")).toBe("Saved. The notice stays first until the repair is confirmed.");
    expect(closed).toEqual([
      {
        ...{ id: "notice-1", state: "confirmed", expected_version: 3, affected: true, repaired: false },
        ...{ confirmed_on: "2027-02-12", confirmed_by: "retailer" },
      },
    ]);
  });
  it("keeps every confirmation in the history", async () => {
    const confirmation = { affected: true, repaired: false, repaired_on: null, confirmed_on: "2027-02-10" };
    const history = [
      {
        ...{
          kind: "confirmed",
          at: at("08:00", "2027-02-10"),
          actor: "user" as const,
          self: true,
          note: "Call",
        },
        vehicle: { ...confirmation, confirmed_by: "manufacturer" as const },
      },
    ];
    const { page, open } = await opened({ one: () => vehicle({ history, repair_missing: true }) });
    await open(`/item/${ID}`);
    expect(await textOf(page)).toContain("The repair is still missing.");
    expect(await lines(page, "What was done about it")).toEqual([
      ["Wed 10 Feb 08:00 You", "Affected and not repaired, confirmed by Manufacturer on Wed 10 Feb Call"],
    ]);
  });
});

describe("how it looks", () => {
  it.each([
    { name: "English", options: {} },
    { name: "Chinese", options: { chosen: "zh-CN" } },
    { name: "the largest text", options: { type: 3.1 } },
    { name: "a wide face", options: { type: 1.35, face: "DejaVu Sans" } },
  ])("has no overflow, no small target and no fault of access: $name", async ({ options }) => {
    const { page, open } = await opened({ one: () => vehicle() }, options);
    await open(`/item/${ID}`);
    const check = async () => {
      expect(await overflow(page)).toEqual([]);
      expect(await smallTargets(page)).toEqual([]);
      expect(await accessibility(page)).toEqual([]);
    };
    await check();
    await page.locator("[data-step=confirmed]").tap();
    await page.locator("dialog fieldset").first().locator("button").first().tap();
    await check();
  });
});
