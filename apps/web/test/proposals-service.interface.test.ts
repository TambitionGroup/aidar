// What was said in an AI client and what waits for a decision, with the service itself (UX 16.2, 16.4, 16.5; ACT-04, LOG-02):
// the phone shows what the service keeps, and every decision is taken by it (synthetic; evidence class simulation).
import { proposalRows } from "@aidar/db/testing";
import type { Page } from "playwright-core";
import { beforeAll, describe, expect, it } from "vitest";
import { AiClient, type Browser, pinClock, placeOf, useStack } from "../../api/test/stack.ts";
import { button, lines } from "./case-page.ts";
import { accessibility, newPerson, overflow, pathOf, settled, textOf, usePhone } from "./phone.ts";

const stack = useStack("web_proposals_service");
const phone = usePhone(stack);
let a: Browser;
let made: ReturnType<typeof proposalRows>;
let assistant: string;
beforeAll(async () => {
  await pinClock(stack, "2027-03-13T09:00:00-05:00");
  a = (await newPerson(stack)).browser;
  made = proposalRows(stack.admin, await placeOf(a));
  await new AiClient(stack.worker).connect(a, ["aidar.context", "aidar.search", "aidar.events.write"]);
  assistant = (await stack.admin.query("select client_grant_id as id from access.client_grant")).rows[0].id;
});

const KEY = /\b(event|item|next|title|issue|fact|outcome|case|record|proposal|stage|because)\.[a-z_]+/;
const sheet_gone = (page: Page) => page.getByRole("dialog").waitFor({ state: "detached" });
const clean = async (page: Page) => {
  expect(await textOf(page)).not.toMatch(KEY);
  expect(await overflow(page)).toEqual([]);
  expect(await accessibility(page)).toEqual([]);
};
/** What a person said in an AI client. The tool that says it comes with KD-09. */
const entry = async (type: string, fields: object, title: string) =>
  made.proposal({
    ...{ kind: "entry", entry_type: type, title, content: { fields } },
    evidence: await made.told(assistant, "2027-03-13T08:12:00-05:00"),
  });
type Api = { status: number; body: { data: { id: string; row_version: number } } };
/** Enters a record as the page does, and gives its ID. */
async function enter(kind: string, fields: object): Promise<string> {
  const response = await a.fetch("/api/v1/records", {
    ...{ method: "POST", body: { kind, fields }, headers: { "idempotency-key": crypto.randomUUID() } },
  });
  const body = (await response.json()) as Api["body"];
  expect([response.status, body]).toEqual([201, expect.anything()]);
  return body.data.id;
}
const change = (kind: string, id: string, version: number, action: string, fields: object, before: object = {}) =>
  made.proposal({
    ...{ kind: "entry", entry_type: "change", title: "Sample change" },
    content: { record: { kind, id, version }, action, fields, before },
  });

describe("a proposal and the service", () => {
  it("is found in the list, corrected into the next revision, and confirmed into one open item", async () => {
    await entry("deadline", { what: "Renew the parking permit", due: "2027-04-20" }, "Renew the parking permit");
    const { page, open } = await phone(a);
    await open("/proposals?group=said");
    await clean(page);
    await page.getByRole("link", { name: "Renew the parking permit" }).tap();
    await settled(page);
    await clean(page);
    await button(page, "Correct").tap();
    await page.getByRole("dialog").getByLabel("Due date").fill("2027-04-22");
    await button(page, "Make revision 2").tap();
    await sheet_gone(page);
    await settled(page);
    expect(await textOf(page)).toMatch(/Revision 2/);
    await button(page, "Confirm").tap();
    await settled(page);
    expect(await button(page, "Confirm").count()).toBe(0);
    await clean(page);
    await open("/tasks");
    expect(await textOf(page)).toMatch(/Renew the parking permit/);
  });

  it("shows a similar expense beside what was said, and links to it", async () => {
    const fields = { what: "Winter tyres", on: "2027-03-12", amount: { amount: "84.10", currency: "CAD" } };
    const first = await enter("expense", fields);
    const id = await entry("expense", { ...fields, what: "Tyres for the winter" }, "Tyres for the winter");
    const { page, open } = await phone(a);
    await open(`/proposals/${id}`);
    await clean(page);
    await button(page, "Link to this record: Winter tyres").tap();
    await settled(page);
    await clean(page);
    const { rows } = await stack.admin.query("select record_id from life.proposal where proposal_id = $1", [id]);
    expect(rows).toEqual([{ record_id: first }]);
  });

  it("shows the present value beside a correction, and writes it into the record", async () => {
    const record = await enter("contact", { name: "Sample Neighbour", telephone: "555-0100" });
    const id = await change("contact", record, 1, "correct", { telephone: "555-0101" }, { telephone: "555-0100" });
    const { page, open } = await phone(a);
    await open(`/proposals/${id}`);
    expect(await textOf(page)).toMatch(/555-0100[\s\S]*555-0101|555-0101[\s\S]*555-0100/);
    await clean(page);
    await button(page, "Confirm").tap();
    await settled(page);
    await open(`/record/contact/${record}`);
    expect(await lines(page, "What it says")).toContainEqual(["Telephone", "555-0101", "A person"]);
  });

  it("closes a case only after the page showed what stays open in it", async () => {
    const id = await enter("case", { what: "Sample claim for the bicycle", when: "2027-03-01" });
    await enter("deadline", { what: "Send the sample photos", due: "2027-04-20", case: id });
    const closing = { closed_on: "2027-03-12", result: "reached", outcome: "The sample claim was paid" };
    const proposal = await change("case", id, 1, "close", closing);
    const { page, open } = await phone(a);
    await open(`/proposals/${proposal}`);
    expect(await textOf(page)).toContain("Send the sample photos");
    await clean(page);
    await button(page, "Confirm").tap();
    await settled(page);
    expect(await textOf(page)).not.toContain("cannot name");
    await clean(page);
    const { rows } = await stack.admin.query('select state from knowledge."case" where case_id = $1', [id]);
    expect(rows).toEqual([{ state: "closed" }]);
  });

  it("is rejected with a reason, and a list is approved without one item", async () => {
    const rejected = await entry("deadline", { what: "Sample mistake" }, "Sample mistake");
    const { page, open } = await phone(a);
    await open(`/proposals/${rejected}`);
    await button(page, "Reject").tap();
    await page.getByRole("dialog").getByRole("button", { name: "Reject", exact: true }).tap();
    await sheet_gone(page);
    await settled(page);
    await clean(page);
    const list = await made.proposal({ items: [{}, {}] });
    await open(`/proposals/${list}`);
    await clean(page);
    await button(page, "Approve revision 1, 2 items").tap();
    await settled(page);
    await clean(page);
    const { rows } = await stack.admin.query(
      "select state from life.proposal where proposal_id = any ($1) order by state",
      [[rejected, list]],
    );
    expect(rows).toEqual([{ state: "approved" }, { state: "rejected" }]);
  });
});

describe("the switches and the service", () => {
  it("turn on for one client, and say so after the page was read again", async () => {
    const { page, open } = await phone(a);
    await open("/sources/at-once");
    expect(pathOf(page)).toBe("/sources/at-once");
    const first = page.getByRole("switch").first();
    expect(await first.getAttribute("aria-checked")).toBe("false");
    await first.tap();
    await expect.poll(() => first.getAttribute("aria-checked")).toBe("true");
    await settled(page);
    await clean(page);
    await open("/sources/at-once");
    expect(await page.getByRole("switch").first().getAttribute("aria-checked")).toBe("true");
  });
});
