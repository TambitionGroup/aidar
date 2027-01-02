// An amount that waits for a person, on the page of its event (Data Design 09 rule 6, API 05C; row A-75). The service
// holds the submissions itself. Evidence class simulation: the messages are synthetic.
import { randomUUID } from "node:crypto";
import { idOf, seedHome0412 } from "@aidar/db/testing";
import type { Page } from "playwright-core";
import { beforeAll, describe, expect, it } from "vitest";
import { type Browser, pinClock, useStack } from "../../api/test/stack.ts";
import type { Detail } from "../src/types.ts";
import { accessibility, newPerson, overflow, settled, smallTargets, textOf, usePhone } from "./phone.ts";

const stack = useStack("web_amounts");
const phone = usePhone(stack);
let a: Browser;
let tenant: string;
beforeAll(async () => {
  await pinClock(stack, "2027-04-12T09:00:00-04:00");
  const [one, two] = [await newPerson(stack), await newPerson(stack)];
  [a, tenant] = [one.browser, one.place.tenant];
  await seedHome0412(stack.admin, { "WS-A": one.place, "WS-B": two.place });
});

const PANEL = "Another amount waits for you";
type Sent = { amount: string; received_at?: string };
/** One renewal with its messages in this order. The last one has no time, so that Aidar cannot know which is later. */
async function renewal(...messages: Sent[]): Promise<string> {
  const instance_ref = `policy-${randomUUID()}`;
  let path = "";
  for (const { amount, received_at } of messages) {
    const request_key = randomUUID();
    const body = {
      ...{ schema: "aidar.event.v1", request_key },
      source: {
        ...{ binding: idOf(tenant, "SRC-A-GMAIL"), message_ref: randomUUID(), revision: "1" },
        ...(received_at && { received_at }),
      },
      event: {
        ...{ kind: "policy_renewal", instance_ref, term_end: "2027-09-01", state: "proposed" },
        quote: { amount, currency: "CAD" },
      },
    };
    const response = await a.post("/api/v1/events", body, { "idempotency-key": request_key });
    const answer = (await response.json()) as { data: { event_id: string } };
    expect(response.status).toBeLessThan(300);
    path = `/item/${answer.data.event_id}`;
  }
  return path;
}
const two = () => renewal({ amount: "1000.00", received_at: "2027-04-10T08:00:00-04:00" }, { amount: "1180.00" });
const detail = async (path: string) =>
  ((await (await a.fetch(path.replace("/item/", "/api/v1/events/"))).json()) as Detail).data;
const panel = (page: Page) =>
  page.locator("section.panel").filter({ has: page.getByRole("heading", { name: PANEL, exact: true }) });
const rows = (page: Page) =>
  page
    .getByRole("table", { name: PANEL })
    .locator("tbody tr")
    .evaluateAll((all) =>
      all.map((line) =>
        // biome-ignore lint/performance/useDomNodeTextContent: the breaks between the lines of a cell count.
        [...(line as HTMLTableRowElement).cells].map((cell) => cell.innerText.replace(/\s+/g, " ").trim()),
      ),
    );

describe("an amount whose source is not available", () => {
  const revoke = (path: string, amount: string) =>
    stack.admin.query(
      `update source.evidence s set availability = 'revoked' from life.event_evidence x
       where x.evidence_id = s.evidence_id and x.event_id = $1 and x.amount = $2`,
      [path.slice(6), amount],
    );
  it("is said to stand without being shown, beside the earlier amounts and also alone", async () => {
    const earlier = { amount: "900.00", received_at: "2027-04-09T08:00:00-04:00" };
    const path = await renewal(earlier, { amount: "950.00", received_at: "2027-04-10T08:00:00-04:00" });
    const { page, open } = await phone(a);
    await revoke(path, "950.00");
    await open(path);
    const said = "The amount that stands in CAD cannot be shown, because its source is not available.";
    const comparison = page
      .locator("section.panel")
      .filter({ has: page.getByRole("heading", { name: "Present term and quotes compared", exact: true }) });
    expect(await comparison.innerText()).toContain(said);
    expect(await comparison.innerText()).toContain("900.00");
    expect(await textOf(page)).not.toContain("950.00");
    await revoke(path, "900.00");
    await open(path);
    expect(await comparison.innerText()).toContain(said);
    expect(await comparison.getByRole("table").count()).toBe(0);
  });
});

describe("an amount that waits", () => {
  it("stands beside the current one with its source and time, and in no comparison", async () => {
    const path = await two();
    const { page, open } = await phone(a);
    await open(path);
    expect(await rows(page)).toEqual([
      ["1,180.00 Waits", expect.stringContaining("Mail message"), expect.stringMatching(/^Time not known First seen /)],
      ["1,000.00 Current", expect.stringContaining("Mail message"), expect.stringMatching(/08:00$/)],
    ]);
    const text = await panel(page).innerText();
    expect(text).toContain("It is not known which amount is the later one.");
    expect(await page.getByRole("table", { name: "Present term and quotes compared" }).innerText()).not.toContain(
      "1,180.00",
    );
  });

  it("stands when the person uses it, and the page says so", async () => {
    const path = await two();
    const { page, open } = await phone(a);
    await open(path);
    await page.getByRole("button", { name: "Use 1,180.00 CAD" }).tap();
    await page.getByText("1,180.00 CAD stands now.").waitFor();
    await settled(page);
    expect(await panel(page).count()).toBe(0);
    expect((await detail(path)).comparison[0]?.waiting).toEqual([]);
    expect((await detail(path)).comparison[0]?.lines).toContainEqual(
      expect.objectContaining({ amount: "1180.00", current: true }),
    );
  });
  it("is put aside when the person keeps the current one", async () => {
    const path = await two();
    const { page, open } = await phone(a);
    await open(path);
    await page.getByRole("button", { name: "Keep 1,000.00 CAD" }).tap();
    await page.getByText("1,000.00 CAD stands now.").waitFor();
    expect((await detail(path)).comparison[0]).toMatchObject({ waiting: [] });
  });
  it("can only be put aside once the renewal is decided", async () => {
    const path = await two();
    await stack.admin.query("update life.event set state = 'confirmed' where event_id = $1", [path.slice(6)]);
    const { page, open } = await phone(a);
    await open(path);
    expect(await panel(page).getByRole("button").allInnerTexts()).toEqual(["Keep 1,000.00 CAD"]);
    expect(await panel(page).innerText()).toContain("This renewal is decided.");
  });

  it("is not chosen from an old page: the present amounts are shown, and the person chooses again", async () => {
    const path = await two();
    const { page, open } = await phone(a);
    await open(path);
    const { row_version, comparison } = await detail(path);
    const evidence = comparison[0]?.waiting[0]?.evidence;
    const body = { evidence, answer: "keep", expected_version: row_version };
    const url = `${path.replace("/item/", "/api/v1/events/")}/waiting-amounts`;
    expect((await a.post(url, body, { "idempotency-key": randomUUID() })).status).toBe(201);
    await page.getByRole("button", { name: "Use 1,180.00 CAD" }).tap();
    await page.getByRole("alert").waitFor();
    await settled(page);
    expect(await page.getByRole("alert").innerText()).toContain("Your answer was not recorded. The record changed");
    expect(await panel(page).count()).toBe(0);
    expect((await detail(path)).comparison[0]?.lines).toContainEqual(
      expect.objectContaining({ amount: "1000.00", current: true }),
    );
  });
  it("counts once when the answer of the service is lost", async () => {
    const path = await two();
    const { page, context, open } = await phone(a);
    await open(path);
    const keys: string[] = [];
    await context.route("**/waiting-amounts", async (route) => {
      keys.push(route.request().headers()["idempotency-key"] as string);
      if (keys.length === 1) return route.fulfill({ status: 503, json: { contract: "aidar.v1", code: "UNAVAILABLE" } });
      await route.fallback();
    });
    await page.getByRole("button", { name: "Use 1,180.00 CAD" }).tap();
    expect(await page.getByRole("alert").innerText()).toContain("Outcome unknown.");
    await settled(page);
    await page.getByRole("button", { name: "Use 1,180.00 CAD" }).tap();
    await page.getByText("1,180.00 CAD stands now.").waitFor();
    expect(keys[1]).toBe(keys[0]);
    expect(await page.getByRole("alert").count()).toBe(0);
  });

  it.each([
    ["en", 1, 390],
    ["zh-CN", 1, 390],
    ["en", 1, 320],
    ["zh-CN", 3.1, 390],
  ])("fits in %s at type size %d and %d points", async (chosen, type, width) => {
    const path = await two();
    const wide = type > 1 || width === 320;
    const { page, open } = await phone(a, { chosen, type, ...(wide && { face: "DejaVu Sans" }) });
    if (width !== 390) await page.setViewportSize({ width, height: 844 });
    await open(path);
    expect(await overflow(page)).toEqual([]);
    expect(await smallTargets(page)).toEqual([]);
    if (type === 1 && width === 390) expect(await accessibility(page)).toEqual([]);
    expect(await textOf(page)).toContain(chosen === "en" ? "No AI client can choose" : "AI 助手无法代您选择");
  });
});
