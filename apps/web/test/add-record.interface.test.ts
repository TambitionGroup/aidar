// "Add a record" (UX 21.1): one sheet, the kind first, what is similar before anything is saved, and who can see it
// (LOG-02, DATE-01, DOM-03, BOX-04, NUM-02, PUB-03, PUB-04, DETAIL-02). Simulation: the answers are laid over the service
// and every request is read as the contract says.
import { randomUUID } from "node:crypto";
import {
  CreateRecordInput,
  FindRecordChoicesInput,
  FindSimilarInput,
  RecordChoices,
  SimilarRecords,
} from "@aidar/contracts";
import type { Page } from "playwright-core";
import { beforeAll, describe, expect, it } from "vitest";
import { type Browser, pinClock, useStack } from "../../api/test/stack.ts";
import type { Home } from "../src/types.ts";
import { alert, button, field, lines } from "./case-page.ts";
import { accessibility, newPerson, overflow, smallTargets, usePhone } from "./phone.ts";

const stack = useStack("web_add_record");
const phone = usePhone(stack);
let a: Browser;
beforeAll(async () => {
  await pinClock(stack, "2027-03-13T09:00:00-05:00");
  a = (await newPerson(stack)).browser;
});

type Answer = { status?: number; json: object };
const receipt = (more: object = {}): Answer => ({
  json: {
    ...{ contract: "aidar.v1", code: "COMMITTED" },
    data: {
      ...{ receipt_id: randomUUID(), kind: "expense", id: "new-1", row_version: 1, disposition: "created" },
      ...{ differs: [], conflict: false, ended_changes: [], committed_at: "2027-03-13T14:00:00Z", ...more },
    },
  },
});
const alike = (id: string, title: string) => ({
  ...{ kind: "expense", id, title: { text: title }, date: "2027-03-11", evidence: "document" },
  amount: { amount: "84.10", currency: "CAD" },
});
const stale = (similar: object[]): Answer => ({
  status: 409,
  json: {
    ...{ contract: "aidar.v1", code: "STALE_VERSION", message_key: "code.STALE_VERSION" },
    current: { row_version: 1, fields: { because: "similar_exists", similar } },
  },
});
/** An answer that arrives only when the test lets it go. */
function held() {
  let go = () => {};
  const until = new Promise<void>((done) => {
    go = done;
  });
  return { until, go };
}
type Waits = { look?: Promise<void>; save?: Promise<void> };
type Given = {
  similar?: () => object[];
  sent?: () => Answer;
  health?: boolean;
  waits?: Waits;
  /** What can be chosen for a field that names a record. Null: the service does not answer. */
  choices?: (asked: { kind: string; search?: string }) => { choices: object[]; more?: boolean } | null;
};
const choice = (kind: string, id: string, title: string, more: object = {}) => ({
  ...{ kind, id, title: { text: title }, state: "open", date: null, about_health: false, ...more },
});
async function opened(
  { similar = () => [], sent = receipt, health = false, waits = {}, choices = () => ({ choices: [] }) }: Given = {},
  options: Parameters<typeof phone>[1] = {},
  add = "Add a record",
) {
  const made = await phone(a, options);
  const asked: unknown[] = [];
  const saved: unknown[] = [];
  const sought: unknown[] = [];
  if (health)
    await made.context.route("**/api/v1/session", async (route) => {
      const real = (await (await a.fetch("/api/v1/session")).json()) as { data: object };
      const person = (id: string, name: string, write: boolean) => ({
        ...{ id, name, kind: id === "p-1" ? "self" : "dependent", health: { read: true, write } },
      });
      const subjects = [person("p-1", "Ada", true), person("p-2", "Ben", true), person("p-3", "Cleo", false)];
      await route.fulfill({ json: { ...real, data: { ...real.data, subjects } } });
    });
  await made.context.route("**/api/v1/records/similar", async (route) => {
    asked.push(FindSimilarInput.parse(route.request().postDataJSON()));
    await waits.look;
    const home = (await (await a.fetch("/api/v1/home")).json()) as Home;
    await route.fulfill({ json: { ...home, data: SimilarRecords.parse({ similar: similar() }), next_cursor: null } });
  });
  await made.context.route("**/api/v1/records/choices", async (route) => {
    const body = FindRecordChoicesInput.parse(route.request().postDataJSON());
    sought.push(body);
    const found = choices(body as { kind: string; search?: string });
    if (!found) return route.fulfill({ status: 503, json: { contract: "aidar.v1", code: "UNAVAILABLE" } });
    const home = (await (await a.fetch("/api/v1/home")).json()) as Home;
    const data = RecordChoices.parse({ more: false, ...found });
    await route.fulfill({ json: { ...home, data, next_cursor: null } });
  });
  await made.context.route("**/api/v1/records", async (route) => {
    saved.push(CreateRecordInput.parse(route.request().postDataJSON()));
    await waits.save;
    const { status = 200, json } = sent();
    await route.fulfill({ status, json });
  });
  await made.open("/inbox");
  await button(made.page, add).tap();
  return { ...made, asked, saved, sought };
}
const kind = (page: Page, label: string) => field(page, "What is it?").selectOption({ label });
const sheet = async (page: Page) => (await page.getByRole("dialog").innerText()).replace(/\s+/g, " ");
const status = async (page: Page) => (await page.getByRole("status").last().innerText()).replace(/\s+/g, " ").trim();
async function expense(page: Page) {
  await kind(page, "Expense");
  await field(page, "What").fill("Winter tyres");
  await field(page, "Date").fill("2027-03-12");
  await field(page, "Amount").fill("84.10");
  await field(page, "Currency").fill("cad");
}
const ABOUT = "This is about someone’s health";
const EXPENSE = {
  kind: "expense",
  fields: { what: "Winter tyres", on: "2027-03-12", amount: { amount: "84.10", currency: "CAD" } },
};

describe("the kind comes first", () => {
  it("shows no other field before it, and then only the fields of that kind", async () => {
    const { page } = await opened();
    expect(await page.getByRole("dialog").locator("input, select, textarea").count()).toBe(1);
    await button(page, "Save").tap();
    expect(await alert(page)).toBe("Choose first what it is.");
    await kind(page, "Event");
    const labels = () => page.getByRole("dialog").locator("label").allInnerTexts();
    expect(await labels()).toEqual(["What is it?", "What", "When", "Time", "Person", "Service", "Note", "Case", ABOUT]);
    await kind(page, "Vehicle");
    expect(await labels()).toEqual(["What is it?", "Make", "Model", "Year", "Short name", ABOUT]);
  });
  it("offers what a person can enter here, and nothing that starts on a record or belongs to Health", async () => {
    const { page } = await opened();
    const names = await field(page, "What is it?").locator("option").allInnerTexts();
    expect(names).toEqual([
      ...["Choose one", "Event", "Decision", "Review", "Case", "Experience", "Deadline or open item", "Expense"],
      ...["Odometer reading", "Points balance", "Membership", "Contact", "Contract", "Invoice that you issued"],
      ...["Vehicle", "Purpose of a trip"],
    ]);
  });
  it("keeps what was typed when another kind is chosen and back", async () => {
    const { page } = await opened();
    await expense(page);
    await kind(page, "Event");
    expect(await field(page, "What").inputValue()).toBe("Winter tyres");
    await kind(page, "Expense");
    expect(await field(page, "Amount").inputValue()).toBe("84.10");
  });
});

describe("a field that names a record", () => {
  const options = (page: Page, label: string) => field(page, label).locator("option").allInnerTexts();
  it("offers the records that Aidar holds, and sends the one that was chosen", async () => {
    const ended = { state: "closed", date: "2025-05-01" };
    const { page, saved, sought } = await opened({
      choices: ({ kind: of }) => ({
        choices:
          of === "vehicle"
            ? [choice("vehicle", "car-1", "Family car"), choice("vehicle", "car-2", "Old van")]
            : [choice("contract", "con-1", "Northwind"), choice("contract", "con-2", "Southwind", ended)],
      }),
    });
    await kind(page, "Invoice that you issued");
    await expect
      .poll(() => options(page, "Contract"))
      .toEqual(["Not recorded", "Northwind", "Southwind, Thu 1 May 2025, ended"]);
    await kind(page, "Odometer reading");
    await expect.poll(() => options(page, "Vehicle")).toEqual(["Not recorded", "Family car", "Old van"]);
    await button(page, "Save").tap();
    expect(await alert(page)).toBe("Write this first: vehicle");
    await field(page, "Vehicle").selectOption({ label: "Old van" });
    await field(page, "Kilometres").fill("84210");
    await field(page, "Date").fill("2027-03-12");
    await button(page, "Save").tap();
    await expect
      .poll(() => saved)
      .toEqual([{ kind: "odometer", fields: { vehicle: "car-2", km: "84210", on: "2027-03-12" } }]);
    expect(sought).toEqual([{ kind: "contract" }, { kind: "vehicle" }]);
  });
  it("is searched when there are more, and keeps what was chosen", async () => {
    const { page, sought } = await opened({
      choices: ({ search }) =>
        search
          ? { choices: [choice("case", "case-9", "Roof leak")] }
          : { choices: [choice("case", "case-1", "Dishwasher")], more: true },
    });
    await kind(page, "Event");
    await field(page, "Case").selectOption({ label: "Dishwasher" });
    await field(page, "Search the list: case").fill("roof");
    await expect.poll(() => options(page, "Case")).toEqual(["Not recorded", "Dishwasher", "Roof leak"]);
    expect(await field(page, "Case").inputValue()).toBe("case-1");
    expect(sought).toEqual([{ kind: "case" }, { kind: "case", search: "roof" }]);
  });
  it("asks for the part of a case only with a case", async () => {
    const { page } = await opened({ choices: () => ({ choices: [choice("case", "case-1", "Dishwasher")] }) });
    await kind(page, "Event");
    expect(await field(page, "Part of the case").count()).toBe(0);
    await field(page, "Case").selectOption({ label: "Dishwasher" });
    expect(await field(page, "Part of the case").count()).toBe(1);
  });
  it("says that the entry gets the health mark of the record", async () => {
    const about = { about_health: true };
    const { page } = await opened({ choices: () => ({ choices: [choice("case", "case-1", "Knee", about)] }) });
    await kind(page, "Expense");
    await field(page, "Case").selectOption({ label: "Knee" });
    const said =
      "“Knee” is about health, so this entry gets the same mark. Only people who may read it can see the entry.";
    expect(await sheet(page)).toContain(said);
    expect(await sheet(page)).not.toContain("Every member of your Aidar can see this entry.");
    await field(page, "Case").selectOption({ label: "Not recorded" });
    expect(await sheet(page)).toContain("Every member of your Aidar can see this entry.");
  });
  it("says that there is nothing to choose, and that the list could not be read", async () => {
    let there = false;
    const { page } = await opened({ choices: () => (there ? { choices: [] } : null) });
    await kind(page, "Odometer reading");
    await expect.poll(() => sheet(page)).toContain("The list could not be read.");
    there = true;
    await button(page, "Try again").tap();
    await expect.poll(() => sheet(page)).toContain("There is nothing to choose yet.");
  });
});

describe("saving", () => {
  it("looks for what is similar first, sends only what was given, and opens the way to the record", async () => {
    const { page, asked, saved } = await opened();
    await expense(page);
    expect(await sheet(page)).toContain("Until a receipt is linked, this expense is in no total.");
    expect(await sheet(page)).toContain("An empty field is saved as “Not recorded”.");
    await button(page, "Save").tap();
    await page.getByRole("status").filter({ hasText: "Saved, as you said it." }).waitFor();
    expect(asked).toEqual([EXPENSE]);
    expect(saved).toEqual([EXPENSE]);
    expect(await page.getByRole("dialog").count()).toBe(0);
    const link = page.getByRole("link", { name: "Open the record" });
    expect(await link.getAttribute("href")).toBe("/record/expense/new-1");
  });
  it("names a field that is needed and what stands alone, and asks the service nothing", async () => {
    const { page, asked } = await opened();
    await kind(page, "Expense");
    await button(page, "Save").tap();
    expect(await alert(page)).toBe("Write this first: what");
    await kind(page, "Event");
    await field(page, "What").fill("The boiler stopped");
    await field(page, "Time").fill("08:30");
    await button(page, "Save").tap();
    expect(await alert(page)).toBe("Something stands beside an empty field: when. Fill that field, or empty both.");
    expect(asked).toEqual([]);
  });
  it("sends no more than three characters of a number", async () => {
    const { page, asked } = await opened();
    await kind(page, "Membership");
    await field(page, "Issuer").fill("City Library");
    await field(page, "Program").fill("Readers");
    await field(page, "Last characters of the number").fill("1234567");
    await button(page, "Save").tap();
    expect(await alert(page)).toBe("Aidar keeps at most the last three characters of a number. Shorten it first.");
    expect(asked).toEqual([]);
  });
  it("sends a date with its repetition", async () => {
    const { page, saved } = await opened({ sent: () => receipt({ kind: "deadline", id: "item-1" }) });
    await kind(page, "Deadline or open item");
    await field(page, "What").fill("Renew the passport");
    await field(page, "Due date").fill("2027-06-01");
    await field(page, "Repeats every").fill("10");
    await button(page, "Save").tap();
    await page.getByRole("status").filter({ hasText: "Saved, as you said it." }).waitFor();
    const repeats = { every: 10, unit: "month", from: "due" };
    expect(saved).toEqual([{ kind: "deadline", fields: { what: "Renew the passport", due: "2027-06-01", repeats } }]);
    expect(await page.getByRole("link", { name: "Open the record" }).getAttribute("href")).toBe("/tasks/item-1");
  });
  it("says why the service refused, and keeps the sheet and its text", async () => {
    const { page } = await opened({
      sent: () => ({
        status: 422,
        json: {
          ...{ contract: "aidar.v1", code: "INVALID", message_key: "code.INVALID" },
          issues: [{ path: ["fields", "on"], reason: "issue.date_in_future" }],
        },
      }),
    });
    await expense(page);
    await button(page, "Save").tap();
    await expect.poll(() => alert(page)).toContain("This day is still ahead.");
    expect(await field(page, "What").inputValue()).toBe("Winter tyres");
  });
});

describe("something similar", () => {
  it("stands on the sheet before anything is saved, and saving as new names what was seen", async () => {
    const { page, saved } = await opened({ similar: () => [alike("old-1", "Tyres")] });
    await expense(page);
    await button(page, "Save").tap();
    await page.getByText("Looks like the same item. Link to it, or save as new.").waitFor();
    expect(saved).toEqual([]);
    expect((await lines(page, "There is a similar record"))[0]?.slice(0, 2)).toEqual([
      "Tyres Expense",
      "Thu 11 Mar 84.10 CAD",
    ]);
    await button(page, "Save as new").tap();
    await expect.poll(() => saved).toEqual([{ ...EXPENSE, similar_seen: ["old-1"] }]);
  });
  it("is linked without a second record, and the fields that differ are named", async () => {
    const { page, saved } = await opened({
      similar: () => [alike("old-1", "Tyres")],
      sent: () => receipt({ id: "old-1", disposition: "linked", differs: ["amount", "on"] }),
    });
    await expense(page);
    await button(page, "Save").tap();
    await button(page, "Link to this record: Tyres").tap();
    await expect.poll(() => saved).toEqual([{ ...EXPENSE, similar_seen: ["old-1"], link_to: "old-1" }]);
    await expect.poll(() => status(page)).toContain("Added to the record that was there. No second one was made.");
    expect(await status(page)).toContain("What you said differs in: amount, date. Both values stand on its page.");
  });
  it("is looked for again when a field changed after it was shown", async () => {
    const { page, asked, saved } = await opened({ similar: () => [alike("old-1", "Tyres")] });
    await expense(page);
    await button(page, "Save").tap();
    await button(page, "Save as new").waitFor();
    await field(page, "Amount").fill("90");
    expect(await button(page, "Save as new").count()).toBe(0);
    await button(page, "Save").tap();
    await button(page, "Save as new").waitFor();
    expect(asked).toHaveLength(2);
    expect(saved).toEqual([]);
  });
  it("that appeared in the meantime is shown, and nothing was saved", async () => {
    let first = true;
    const { page, saved } = await opened({
      sent: () => {
        const answer = first ? stale([alike("old-2", "New tyres")]) : receipt();
        first = false;
        return answer;
      },
    });
    await expense(page);
    await button(page, "Save").tap();
    await page.getByText("A similar record appeared meanwhile. Look at it and decide again.").waitFor();
    await button(page, "Save as new").tap();
    await expect.poll(() => saved).toEqual([EXPENSE, { ...EXPENSE, similar_seen: ["old-2"] }]);
  });
});

describe("while Aidar looks and saves", () => {
  const isOff = (page: Page, label: string) => field(page, label).isDisabled();
  it("nothing is saved when the person closes before the answer about similar records", async () => {
    const wait = held();
    const { page, asked, saved } = await opened({ waits: { look: wait.until } });
    await expense(page);
    await button(page, "Save").tap();
    await expect.poll(() => asked).toHaveLength(1);
    await button(page, "Close").tap();
    const answer = page.waitForResponse("**/api/v1/records/similar");
    wait.go();
    await (await answer).finished();
    await page.waitForTimeout(300);
    expect(saved).toEqual([]);
    await button(page, "Close without saving").tap();
    await page.waitForTimeout(300);
    expect(saved).toEqual([]);
    expect(await page.getByRole("status").filter({ hasText: "Saved" }).count()).toBe(0);
  });
  it("the person who stays finds the text, and saves with a press of their own", async () => {
    const wait = held();
    const { page, asked, saved } = await opened({ waits: { look: wait.until } });
    await expense(page);
    await button(page, "Save").tap();
    await expect.poll(() => asked).toHaveLength(1);
    await button(page, "Close").tap();
    await button(page, "Stay").tap();
    await field(page, "Amount").fill("90");
    const answer = page.waitForResponse("**/api/v1/records/similar");
    wait.go();
    await (await answer).finished();
    await page.waitForTimeout(300);
    expect(saved).toEqual([]);
    await button(page, "Save").tap();
    await expect
      .poll(() => saved)
      .toEqual([{ ...EXPENSE, fields: { ...EXPENSE.fields, amount: { amount: "90", currency: "CAD" } } }]);
  });
  it("no field can be changed, the health mark among them, and the sheet cannot close on a save under way", async () => {
    const [look, save] = [held(), held()];
    const { page, asked, saved } = await opened({ health: true, waits: { look: look.until, save: save.until } });
    await expense(page);
    await button(page, "Save").tap();
    await expect.poll(() => asked).toHaveLength(1);
    for (const label of ["What is it?", "Amount", ABOUT]) expect(await isOff(page, label)).toBe(true);
    expect(await sheet(page)).toContain("Looking for similar records. Nothing is saved yet.");
    look.go();
    await expect.poll(() => saved).toEqual([EXPENSE]);
    for (const label of ["What is it?", "Amount", ABOUT]) expect(await isOff(page, label)).toBe(true);
    expect(await sheet(page)).toContain("Saving. This sheet closes when it is done.");
    await button(page, "Close").tap();
    expect(await page.getByText("Close and lose it?").count()).toBe(0);
    save.go();
    await page.getByRole("status").filter({ hasText: "Saved, as you said it." }).waitFor();
  });
  it("the fields can be used again after a refusal", async () => {
    const { page } = await opened({ sent: () => ({ status: 422, json: { code: "INVALID", issues: [] } }) });
    await expense(page);
    await button(page, "Save").tap();
    await page.getByRole("alert").waitFor();
    expect(await isOff(page, "Amount")).toBe(false);
  });
});

describe("who can see it", () => {
  it("is said above Save, and a mark for health asks for the person and needs both rights", async () => {
    const { page, asked, saved } = await opened({ health: true });
    await kind(page, "Event");
    await field(page, "What").fill("Felt dizzy on the stairs");
    expect(await sheet(page)).toContain("Every member of your Aidar can see this entry.");
    const about = field(page, "This is about someone’s health");
    expect(await about.locator("option").allInnerTexts()).toEqual(["No", "Ada", "Ben"]);
    await about.selectOption({ label: "Ben" });
    expect(await sheet(page)).toContain("Only people who may read the health records of Ben can see this entry.");
    await button(page, "Save").tap();
    const sent = { kind: "event", fields: { what: "Felt dizzy on the stairs" }, concerns_health_of: "p-2" };
    await expect.poll(() => saved).toEqual([sent]);
    expect(asked).toEqual([sent]);
  });
});

describe("leaving", () => {
  it("with text asks once, and closes at once without text", async () => {
    const { page, saved } = await opened();
    await button(page, "Close").tap();
    expect(await page.getByRole("dialog").count()).toBe(0);
    await button(page, "Add a record").tap();
    await expense(page);
    await button(page, "Close").tap();
    expect(await alert(page)).toBe("What you typed here was not saved. Close and lose it?");
    await button(page, "Stay").tap();
    expect(await field(page, "What").inputValue()).toBe("Winter tyres");
    await button(page, "Close").tap();
    await button(page, "Close without saving").tap();
    expect(await page.getByRole("dialog").count()).toBe(0);
    await button(page, "Add a record").tap();
    expect(await field(page, "What is it?").inputValue()).toBe("");
    expect(saved).toEqual([]);
  });
});

describe("on every phone", () => {
  it.each([
    { name: "English", options: {}, save: "Save", add: "Add a record" },
    { name: "Chinese", options: { chosen: "zh-CN" }, save: "保存", add: "录入一条记录" },
    { name: "the largest text", options: { type: 3.1 }, save: "Save", add: "Add a record" },
    { name: "a wide face", options: { type: 1.35, face: "DejaVu Sans" }, save: "Save", add: "Add a record" },
  ])("has no overflow, no small target and no fault of access: $name", async ({ options, save, add }) => {
    const { page } = await opened({ similar: () => [alike("old-1", "Tyres")], health: true }, options, add);
    await page.getByRole("dialog").locator("select").first().selectOption("expense");
    const inputs = page.getByRole("dialog").locator("input");
    for (const [at, value] of ["Winter tyres", "2027-03-12", "84.10", "CAD"].entries())
      await inputs.nth(at).fill(value);
    await button(page, save).tap();
    await page.getByRole("dialog").locator("table").waitFor();
    expect(await overflow(page)).toEqual([]);
    expect(await smallTargets(page)).toEqual([]);
    expect(await accessibility(page)).toEqual([]);
  });
});
