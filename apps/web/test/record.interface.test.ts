// The page of a record that a person entered or stated (UX 05.2, 14.1): what it says and who said each part, corrected
// and withdrawn with a reason, confirmed, and the entries that start on it (DETAIL-02, DETAIL-05, DOM-03, DOM-08).
// Simulation: the answers are laid over the service and every request is read as the contract says.
import { randomUUID } from "node:crypto";
import { ChangeRecordInput, CreateRecordInput, RecordChoices, RecordDetail, SimilarRecords } from "@aidar/contracts";
import type { Page } from "playwright-core";
import { beforeAll, describe, expect, it } from "vitest";
import { type Browser, pinClock, useStack } from "../../api/test/stack.ts";
import type { RecordDetail as Detail, Home } from "../src/types.ts";
import * as casePage from "./case-page.ts";
import { accessibility, newPerson, overflow, smallTargets, textOf, usePhone } from "./phone.ts";

const { alert, button, field, lines } = casePage;
const stack = useStack("web_record");
const phone = usePhone(stack);
let a: Browser;
beforeAll(async () => {
  await pinClock(stack, "2027-03-13T09:00:00-05:00");
  a = (await newPerson(stack)).browser;
});

type One = Detail["data"];
type By = One["fields"][number]["by"];
const said = (name: string, value: object | null, by: By = "person", other?: object) =>
  ({ field: name, value, by: value ? by : null, ...(other && { other }) }) as One["fields"][number];
const version = (row_version: number, action: string, more: object = {}) =>
  ({
    ...{ row_version, action, recorded_at: "2027-03-12T15:20:00-05:00", actor: "user", self: true, reason: null },
    ...more,
  }) as One["versions"][number];
const expense = (more: Partial<One> = {}): One => ({
  ...{ kind: "expense", id: "rec-1", row_version: 2, title: { text: "Winter tyres" }, state: "entered" },
  ...{ fact_state: "stated", said_through: null, similar: [], conflict: false },
  fields: [
    said("what", { text: "Winter tyres" }),
    said("on", { on: "2027-03-12" }),
    said("amount", { amount: "84.10", currency: "CAD" }),
    said("tax", null),
    said("paid_by", { text: "Ada" }),
  ],
  steps: { correct: true, withdraw: true, confirm: false },
  versions: [version(2, "corrected", { reason: "Wrong shop" }), version(1, "entered")],
  ...more,
});
const vehicle = (): One =>
  expense({
    ...{ kind: "vehicle", id: "car-1", title: { text: "Family car" } },
    fields: [said("make", { text: "Maker" }), said("model", { text: "Model S2" })],
  });

type Answer = { status?: number; json: object };
const receipt = (disposition: string, more: object = {}): Answer => ({
  json: {
    ...{ contract: "aidar.v1", code: "COMMITTED" },
    data: {
      ...{ receipt_id: randomUUID(), kind: "expense", id: "rec-1", row_version: 3, disposition, differs: [] },
      ...{ conflict: false, ended_changes: [], committed_at: "2027-03-13T14:00:00Z", ...more },
    },
  },
});
const stale = (fields: object): Answer => ({
  status: 409,
  json: {
    ...{ contract: "aidar.v1", code: "STALE_VERSION", message_key: "code.STALE_VERSION" },
    current: { row_version: 3, fields },
  },
});
type Given = { one?: () => One; sent?: () => Answer };
async function opened({ one = expense, sent }: Given = {}, options: Parameters<typeof phone>[1] = {}) {
  const made = await phone(a, options);
  const changed: unknown[] = [];
  const saved: unknown[] = [];
  const envelope = async (data: object) => {
    const home = (await (await a.fetch("/api/v1/home")).json()) as Home;
    return { json: { ...home, data, next_cursor: null } };
  };
  await made.context.route("**/api/v1/records/*/*", async (route) => {
    await route.fulfill(await envelope(RecordDetail.parse(one())));
  });
  await made.context.route("**/api/v1/records/*/*/versions", async (route) => {
    changed.push(ChangeRecordInput.parse(route.request().postDataJSON()));
    const { status = 200, json } = sent?.() ?? receipt("corrected");
    await route.fulfill({ status, json });
  });
  await made.context.route("**/api/v1/records/similar", async (route) =>
    route.fulfill(await envelope(SimilarRecords.parse({ similar: [] }))),
  );
  await made.context.route("**/api/v1/records/choices", async (route) => {
    const case_ = { kind: "case", id: "case-1", title: { text: "Dishwasher" }, state: "open", date: null };
    await route.fulfill(
      await envelope(RecordChoices.parse({ choices: [{ ...case_, about_health: false }], more: false })),
    );
  });
  await made.context.route("**/api/v1/records", async (route) => {
    saved.push(CreateRecordInput.parse(route.request().postDataJSON()));
    await route.fulfill(receipt("created", { kind: "odometer", id: "km-1", conflict: true }));
  });
  const { kind, id } = one();
  await made.open(`/record/${kind}/${id}`);
  return { ...made, changed, saved };
}
const status = async (page: Page) => (await page.getByRole("status").last().innerText()).replace(/\s+/g, " ").trim();

describe("what it says", () => {
  it("shows every field with who said it, what is not recorded, and the other value beside it", async () => {
    const { page } = await opened({
      one: () =>
        expense({
          fact_state: "supported",
          fields: [
            said("what", { text: "Winter tyres" }),
            said("amount", { amount: "84.10", currency: "CAD" }, "document", { amount: "80.00", currency: "CAD" }),
            said("tax", null),
          ],
        }),
    });
    expect(await page.locator("h1").innerText()).toBe("Winter tyres");
    expect(await textOf(page)).toContain("Expense");
    expect(await textOf(page)).toContain("version 2");
    expect(await lines(page, "What it says")).toEqual([
      ["What", "Winter tyres", "A person"],
      ["Amount", "84.10 CAD Also said: 80.00 CAD", "A document"],
      ["Tax", "Not recorded", "–"],
    ]);
  });
  it("says that an expense without a receipt is in no total", async () => {
    const { page } = await opened();
    expect(await textOf(page)).toContain("No document supports this record.");
    expect(await textOf(page)).toContain("Until a receipt is linked, this expense is in no total.");
  });
  it("says as long as it stands that a reading does not fit with another one", async () => {
    const reading = { kind: "odometer", id: "km-1", title: { text: "Family car" }, conflict: true };
    const { page } = await opened({
      one: () => expense({ ...reading, fields: [said("km", { number: "900", unit: "km" })] }),
    });
    expect(await textOf(page)).toContain("Neither counts until one of them is corrected.");
  });
  it("shows its versions, newest first, with the reason", async () => {
    const { page } = await opened();
    const rows = await lines(page, "History");
    expect(rows.map(([no]) => no)).toEqual(["2", "1"]);
    expect(rows[0]?.[1]).toBe("Corrected “Wrong shop”");
    expect(rows[1]?.[1]).toBe("Entered");
  });
  it("leads to what may be the same", async () => {
    const similar = [{ kind: "expense", id: "rec-9", title: { text: "Tyres" }, date: "2027-03-11", amount: null }];
    const { page } = await opened({
      one: () => expense({ similar: similar.map((one) => ({ ...one, evidence: "none" as const })) }),
    });
    const link = page.getByRole("link", { name: "Tyres" });
    expect(await link.getAttribute("href")).toBe("/record/expense/rec-9");
  });
  it("is not found for a kind that has no such page", async () => {
    const { page, open } = await opened();
    await open("/record/event/rec-1");
    expect(await page.locator("h1").innerText()).toBe("Not found");
  });
});

describe("a correction", () => {
  it("shows the earlier value beside the new one, needs a reason, and sends only what was typed", async () => {
    const { page, changed } = await opened();
    await button(page, "Correct").tap();
    await button(page, "Save").tap();
    expect(await alert(page)).toBe("Nothing was changed yet.");
    await field(page, "Amount").fill("94.10");
    expect(await lines(page, "What changes")).toEqual([["Amount", "84.10 CAD", "94.10 CAD"]]);
    await button(page, "Save").tap();
    expect(await alert(page)).toBe("Give a reason.");
    await field(page, "Reason").fill("Read wrongly");
    await button(page, "Save").tap();
    await expect.poll(() => status(page)).toContain("Corrected. The earlier value stays in the history.");
    expect(changed).toEqual([
      {
        ...{ action: "correct", expected_version: 2, reason: "Read wrongly" },
        changes: { kind: "expense", fields: { amount: { amount: "94.10", currency: "CAD" } } },
      },
    ]);
  });
  it("can be put into a case, which the changes name", async () => {
    const fields = [said("what", { text: "Winter tyres" }), said("case", null)];
    const { page, changed } = await opened({ one: () => expense({ fields }) });
    await button(page, "Correct").tap();
    await field(page, "Case").selectOption({ label: "Dishwasher" });
    expect(await lines(page, "What changes")).toEqual([["Case", "Not recorded", "Dishwasher"]]);
    await field(page, "Reason").fill("Belongs there");
    await button(page, "Save").tap();
    await expect
      .poll(() => changed)
      .toMatchObject([{ action: "correct", changes: { kind: "expense", fields: { case: "case-1" } } }]);
  });
  it("leaves to the document what the document decides", async () => {
    const { page } = await opened({
      one: () =>
        expense({
          fact_state: "supported",
          steps: { correct: true, withdraw: false, confirm: false },
          fields: [
            said("on", { on: "2027-03-12" }, "document"),
            said("amount", { amount: "84.10", currency: "CAD" }, "document"),
            said("paid_by", { text: "Ada" }),
          ],
        }),
    });
    expect(await button(page, "Withdraw").count()).toBe(0);
    expect(await textOf(page)).toContain("A document supports this record, so it cannot be withdrawn here.");
    await button(page, "Correct").tap();
    const sheet = page.getByRole("dialog");
    expect(await sheet.locator("label").allInnerTexts()).toEqual(["Paid by", "Reason"]);
    expect(await sheet.innerText()).toContain("A document decides these: date, amount.");
  });
  it("keeps what was typed when the record moved, names the clash, and answers the new version", async () => {
    let one = expense();
    const { page, changed } = await opened({
      one: () => one,
      sent: () => {
        if (one.row_version > 2) return receipt("corrected");
        const fields = [
          said("what", { text: "Winter tyres" }),
          said("amount", { amount: "90.00", currency: "CAD" }),
          said("paid_by", { text: "Ben" }),
        ];
        one = expense({ row_version: 3, fields });
        return stale({});
      },
    });
    await button(page, "Correct").tap();
    await field(page, "Amount").fill("94.10");
    await field(page, "Reason").fill("Read wrongly");
    await button(page, "Save").tap();
    await page.getByText("Look again at what you typed here: amount.").waitFor();
    expect(await field(page, "Amount").inputValue()).toBe("94.10");
    expect(await field(page, "Paid by").inputValue()).toBe("Ben");
    await button(page, "Save").tap();
    await expect.poll(() => changed.length).toBe(2);
    expect(changed[1]).toMatchObject({ expected_version: 3, changes: { fields: { amount: { amount: "94.10" } } } });
  });
  it("shows a similar record that the correction would meet, and saves beside it only after that", async () => {
    let first = true;
    const similar = [
      { kind: "expense", id: "rec-9", title: { text: "Tyres" }, date: "2027-03-11", amount: null, evidence: "none" },
    ];
    const { page, changed } = await opened({
      sent: () => {
        const answer = first ? stale({ because: "similar_exists", similar }) : receipt("corrected");
        first = false;
        return answer;
      },
    });
    await button(page, "Correct").tap();
    await field(page, "What").fill("Tyres");
    await field(page, "Reason").fill("Shorter");
    await button(page, "Save").tap();
    await page.getByText("A similar record appeared meanwhile. Look at it and decide again.").waitFor();
    await button(page, "Save it beside them").tap();
    await expect.poll(() => changed.length).toBe(2);
    expect(changed[1]).toMatchObject({ similar_seen: ["rec-9"] });
  });
});

describe("withdrawing and confirming", () => {
  it("is withdrawn with a reason, and the page stays readable", async () => {
    let one = expense();
    const { page, changed } = await opened({
      one: () => one,
      sent: () => {
        const steps = { correct: false, withdraw: false, confirm: false };
        const versions = [version(3, "withdrawn", { reason: "Entered twice" }), version(1, "entered")];
        one = expense({ state: "withdrawn", row_version: 3, steps, versions });
        return receipt("withdrawn");
      },
    });
    await button(page, "Withdraw").tap();
    const sheet = page.getByRole("dialog");
    expect(await sheet.innerText()).toContain("This cannot be undone. You can enter it again.");
    await sheet.getByRole("button", { name: "Withdraw", exact: true }).tap();
    expect(await alert(page)).toBe("Give a reason.");
    await field(page, "Reason").fill("Entered twice");
    await sheet.getByRole("button", { name: "Withdraw", exact: true }).tap();
    await expect.poll(() => changed).toEqual([{ action: "withdraw", expected_version: 2, reason: "Entered twice" }]);
    await page.getByText("Withdrawn. It is in no list, count or total any more.").waitFor();
    expect(await page.locator("h1").innerText()).toBe("Winter tyres");
    expect(await textOf(page)).toContain("“Entered twice”");
    for (const name of ["Correct", "Withdraw"]) expect(await button(page, name).count()).toBe(0);
  });
  it("names the client that said it, and is confirmed as the own word without another value", async () => {
    const { page, changed } = await opened({
      one: () =>
        expense({
          ...{ said_through: "ChatGPT", steps: { correct: true, withdraw: true, confirm: true } },
          fields: [said("what", { text: "Winter tyres" }, "client")],
        }),
      sent: () => receipt("confirmed"),
    });
    expect(await textOf(page)).toContain("Said through ChatGPT, and not confirmed by a person yet.");
    expect((await lines(page, "What it says"))[0]?.[2]).toBe("ChatGPT");
    await button(page, "Confirm").tap();
    await expect.poll(() => changed).toEqual([{ action: "confirm", expected_version: 2 }]);
    await expect.poll(() => status(page)).toContain("Confirmed as your own word.");
  });
});

describe("an entry that starts on its record", () => {
  it("takes the vehicle of the page for an odometer reading, and says when the reading fits with none", async () => {
    const { page, saved } = await opened({ one: vehicle });
    await button(page, "Add an odometer reading").tap();
    expect(await page.getByRole("dialog").innerText()).toContain("Family car");
    await field(page, "Kilometres").fill("84120");
    await field(page, "Date").fill("2027-03-12");
    await button(page, "Save").tap();
    await expect
      .poll(() => saved)
      .toEqual([{ kind: "odometer", fields: { vehicle: "car-1", km: "84120", on: "2027-03-12" } }]);
    await expect.poll(() => status(page)).toContain("This reading does not fit with another one.");
  });
});

describe("on every phone", () => {
  it.each([
    { name: "Chinese", options: { chosen: "zh-CN" } },
    { name: "the largest text", options: { type: 3.1 } },
    { name: "a wide face", options: { type: 1.35, face: "DejaVu Sans" } },
  ])("has no overflow, no small target and no fault of access: $name", async ({ options }) => {
    const similar = [
      { kind: "expense", id: "rec-9", title: { text: "Tyres" }, date: null, amount: null, evidence: "none" as const },
    ];
    const { page } = await opened({ one: () => expense({ similar, said_through: "ChatGPT" }) }, options);
    await page.locator("main table").first().waitFor();
    expect(await overflow(page)).toEqual([]);
    expect(await smallTargets(page)).toEqual([]);
    expect(await accessibility(page)).toEqual([]);
  });
});
