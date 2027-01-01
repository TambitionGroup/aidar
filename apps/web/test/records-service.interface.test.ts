// What a person enters, with the service itself (UX 05.2, 14.1, 16.7, 21.1; LOG-02, LOG-03, DATE-01, DOM-03, DETAIL-02):
// the phone shows what the service keeps, and every step is taken by it (synthetic; evidence class simulation).
import type { Page } from "playwright-core";
import { beforeAll, describe, expect, it } from "vitest";
import { type Browser, pinClock, useStack } from "../../api/test/stack.ts";
import type { Tasks } from "../src/types.ts";
import { button, field, lines } from "./case-page.ts";
import { accessibility, newPerson, overflow, settled, textOf, usePhone } from "./phone.ts";

const stack = useStack("web_records_service");
const phone = usePhone(stack);
let a: Browser;
beforeAll(async () => {
  await pinClock(stack, "2027-03-13T09:00:00-05:00");
  a = (await newPerson(stack)).browser;
});

const KEY = /\b(event|item|next|title|issue|fact|outcome|case|record)\.[a-z_]+/;
const open_record = (page: Page) => page.getByRole("link", { name: "Open the record" });
const sheet_gone = (page: Page) => page.getByRole("dialog").waitFor({ state: "detached" });
/** Enters one record from the Inbox and opens its page. */
async function enter(page: Page, open: (path: string) => Promise<unknown>, kind: string, typed: [string, string][]) {
  await open("/inbox");
  await button(page, "Add a record").tap();
  await field(page, "What is it?").selectOption({ label: kind });
  for (const [label, value] of typed) await field(page, label).fill(value);
  await button(page, "Save").tap();
  await sheet_gone(page);
  await open_record(page).tap();
  await settled(page);
}
const clean = async (page: Page) => {
  expect(await textOf(page)).not.toMatch(KEY);
  expect(await overflow(page)).toEqual([]);
  expect(await accessibility(page)).toEqual([]);
};

describe("a record and the service", () => {
  it("is entered once, corrected and withdrawn, and keeps its versions", async () => {
    const { page, open } = await phone(a);
    const tyres: [string, string][] = [
      ...(
        [
          ["What", "Winter tyres"],
          ["Date", "2027-03-12"],
          ["Amount", "84.10"],
          ["Currency", "cad"],
        ] as const
      ).map(([label, value]): [string, string] => [label, value]),
    ];
    await enter(page, open, "Expense", tyres);
    const first = page.url();
    expect(await lines(page, "What it says")).toContainEqual(["Amount", "84.10 CAD", "A person"]);
    await clean(page);

    // The same again stands on the sheet before anything is saved, and linking makes no second record.
    await open("/inbox");
    await button(page, "Add a record").tap();
    await field(page, "What is it?").selectOption({ label: "Expense" });
    for (const [label, value] of tyres) await field(page, label).fill(value);
    await button(page, "Save").tap();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /Winter tyres/ })
      .tap();
    await sheet_gone(page);
    await open_record(page).tap();
    await settled(page);
    expect(page.url()).toBe(first);

    await button(page, "Correct").tap();
    await field(page, "Amount").fill("94.10");
    await field(page, "Reason").fill("Wrong number");
    await button(page, "Save").tap();
    await sheet_gone(page);
    await settled(page);
    expect(await lines(page, "What it says")).toContainEqual(["Amount", "94.10 CAD Also said: 84.10 CAD", "A person"]);
    await button(page, "Withdraw").tap();
    await field(page, "Reason").fill("Entered twice");
    await page.getByRole("dialog").getByRole("button", { name: "Withdraw" }).tap();
    await sheet_gone(page);
    await settled(page);
    expect((await lines(page, "History")).length).toBe(4);
    expect(await button(page, "Correct").count()).toBe(0);
    await clean(page);
  });

  it("is chosen for another one: the reading of a vehicle", async () => {
    const { page, open } = await phone(a);
    await enter(page, open, "Vehicle", [
      ["Make", "Maker"],
      ["Model", "Model S2"],
      ["Short name", "Blue"],
    ]);
    await open("/inbox");
    await button(page, "Add a record").tap();
    await field(page, "What is it?").selectOption({ label: "Odometer reading" });
    const offered = field(page, "Vehicle").locator("option");
    await expect.poll(() => offered.count()).toBe(2);
    await field(page, "Vehicle").selectOption({ index: 1 });
    await field(page, "Kilometres").fill("84210");
    await field(page, "Date").fill("2027-03-12");
    await button(page, "Save").tap();
    await sheet_gone(page);
    await open_record(page).tap();
    await settled(page);
    expect(await lines(page, "What it says")).toContainEqual(["Kilometres", "84,210 km", "A person"]);
    await clean(page);
  });

  it("gives its dates to the list, and each of them leads back to it", async () => {
    const { page, open } = await phone(a);
    await open("/inbox");
    await button(page, "Add a record").tap();
    await field(page, "What is it?").selectOption({ label: "Contact" });
    await field(page, "Name").fill("Ada Page");
    await field(page, "Month").fill("4");
    await field(page, "Day of the month").fill("2");
    await button(page, "Save").tap();
    await sheet_gone(page);
    const { data } = (await (await a.fetch("/api/v1/tasks")).json()) as Tasks;
    const birthday = data.rows.find(({ type }) => type === "birthday");
    await open(`/tasks/${birthday?.id}`);
    expect(await textOf(page)).toContain("This date comes from something you recorded. Correct it there.");
    expect(await button(page, "Done").count()).toBe(0);
    await clean(page);
    await open_record(page).tap();
    await settled(page);
    expect(new URL(page.url()).pathname).toMatch(/^\/record\/contact\//);
    expect(await textOf(page)).toContain("Ada Page");
  });
});

describe("an entry of the log and the service", () => {
  it("is corrected and withdrawn from its page, and stays readable in the log", async () => {
    const { page, open } = await phone(a);
    await enter(page, open, "Decision", [["What", "Keep the old lamp"]]);
    expect(new URL(page.url()).pathname).toMatch(/^\/item\//);
    await page.getByRole("link", { name: "Correct or withdraw" }).tap();
    await settled(page);
    expect(await lines(page, "What it says")).toContainEqual(["What", "Keep the old lamp", "A person"]);
    await clean(page);

    await button(page, "Correct").tap();
    await field(page, "What").fill("Sell the old lamp");
    await field(page, "Reason").fill("Decided again");
    await button(page, "Save").tap();
    await sheet_gone(page);
    await settled(page);
    expect(await textOf(page)).toContain("Corrected. The earlier value stays in the history.");
    expect(await lines(page, "What it says")).toContainEqual(["What", "Sell the old lamp", "A person"]);

    await button(page, "Withdraw").tap();
    expect(await textOf(page)).toContain("Whoever may see the Daily Log can still read it there.");
    await field(page, "Reason").fill("Not decided yet");
    await page.getByRole("dialog").getByRole("button", { name: "Withdraw" }).tap();
    await sheet_gone(page);
    await settled(page);
    expect(await textOf(page)).toContain("Withdrawn. It stays in the Daily Log and counts nowhere else.");
    expect(await button(page, "Correct").count()).toBe(0);
    expect((await lines(page, "History")).length).toBe(3);
    await clean(page);
    await open("/log");
    expect(await textOf(page)).toContain("Sell the old lamp");
  });
});

describe("a case and the service", () => {
  it("takes entries, is closed with its outcome, teaches something and is opened again", async () => {
    const { page, open } = await phone(a);
    await enter(page, open, "Case", [["What", "Dishwasher repair"]]);
    await button(page, "Add to this case").tap();
    await field(page, "What is it?").selectOption({ label: "Event" });
    await field(page, "What").fill("The part arrived");
    await field(page, "Part of the case").selectOption("timeline");
    await button(page, "Save").tap();
    await sheet_gone(page);
    await expect
      .poll(async () => (await lines(page, "The case")).map(([title]) => title))
      .toEqual(["The part arrived"]);
    await button(page, "Close the case").tap();
    await button(page, "Reached").tap();
    await field(page, "Outcome, in your words").fill("The pump was replaced.");
    await button(page, "Close the case").tap();
    await button(page, "Add").tap();
    await field(page, "How it was done").fill("Order the part first.");
    await field(page, "Check it again on").fill("2028-03-01");
    await button(page, "Save").tap();
    await sheet_gone(page);
    await settled(page);
    expect(await textOf(page)).toContain("Order the part first.");
    await clean(page);
    await button(page, "Reopen").tap();
    await expect.poll(() => button(page, "Close the case").count()).toBe(1);
    await clean(page);
  });
});
