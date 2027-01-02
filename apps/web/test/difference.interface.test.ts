// Aidar and a calendar hold two values: both stand side by side, and only the person says which one holds
// (UX 16.6; ACT-06, DETAIL-02). The answers are laid over the service and read as the contract says (synthetic;
// evidence class simulation).
import { randomUUID } from "node:crypto";
import { AnswerDifferenceInput, DifferenceReceipt, EventDetail } from "@aidar/contracts";
import { beforeAll, describe, expect, it } from "vitest";
import { type Browser, pinClock, useStack } from "../../api/test/stack.ts";
import type { Detail, Difference, Home } from "../src/types.ts";
import { accessibility, newPerson, overflow, smallTargets, textOf, usePhone } from "./phone.ts";

const stack = useStack("web_difference");
const phone = usePhone(stack);
let a: Browser;
beforeAll(async () => {
  await pinClock(stack, "2027-03-13T10:10:00-05:00");
  a = (await newPerson(stack)).browser;
});

const ID = "event-1";
const READ = "2027-03-13T15:05:00Z";
const BASE = "2027-03-10T15:00:00Z";
const TARGET = randomUUID();
const SOURCE = randomUUID();
const day = (on: string) => ({ on });
const differs = (more: Partial<Difference> = {}): Difference => ({
  ...{ target: TARGET, source_alias: "Calendar • Personal", provider: "google", basis: "read" },
  ...{ read_at: READ, base_at: null, no_entry: false, state: "open", answered_on: null },
  ...{ version: 8, source: SOURCE, provider_does: "takes" },
  fields: [
    {
      ...{ field: "on", reminder_uses: "other" },
      aidar: { value: day("2027-03-19"), by: "user", at: "2027-03-13T14:05:00Z" },
      other: { value: day("2027-03-18"), by: "provider", at: READ },
    },
  ],
  answers: ["provider", "aidar", "send"],
  ...more,
});
type Given = {
  one: () => { version: number; difference: Difference[] };
  sent?: () => { status?: number; json: object };
};
const done = (disposition: string, more: object = {}): { status?: number; json: object } => ({
  json: {
    ...{ contract: "aidar.v1", code: "COMMITTED" },
    data: DifferenceReceipt.parse({
      ...{ receipt_id: randomUUID(), event_id: randomUUID(), row_version: 4, disposition, reminder_on: null },
      ...{ item: null, kept_next: null, ended_changes: [], proposal: null, committed_at: "2027-03-13T15:10:00Z" },
      ...more,
    }),
  },
});
async function opened({ one, sent }: Given, options: Parameters<typeof phone>[1] = {}) {
  const made = await phone(a, options);
  const answers: unknown[] = [];
  await made.context.route(`**/api/v1/events/${ID}`, async (route) => {
    const home = (await (await a.fetch("/api/v1/home")).json()) as Home;
    const now = one();
    const data = EventDetail.parse({
      ...{ event_id: randomUUID(), row_version: now.version, kind: "appointment", service: null, state: "scheduled" },
      ...{ title: { text: "Tire change" }, due: null, next_reminder: null, facts: [], comparison: [], evidence: [] },
      ...{ history: [], receipt_id: null, ...(now.difference.length > 0 && { difference: now.difference }) },
    });
    await route.fulfill({ json: { ...home, data, next_cursor: null } as Detail });
  });
  await made.context.route(`**/api/v1/events/${ID}/difference`, async (route) => {
    answers.push(AnswerDifferenceInput.parse(route.request().postDataJSON()));
    const { status = 200, json } = sent?.() ?? done("aidar");
    await route.fulfill({ status, json });
  });
  await made.open(`/item/${ID}`);
  return { ...made, answers, button: (name: string) => made.page.getByRole("button", { name, exact: true }) };
}
const open = (more?: Partial<Difference>) => ({ one: () => ({ version: 3, difference: [differs(more)] }) });

describe("two values", () => {
  it("shows both with who wrote them and when, and three answers that name their value, the calendar first", async () => {
    const { page } = await opened(open());
    const table = page.getByRole("table", { name: "Which one holds?" });
    const text = (await table.innerText()).replace(/\s+/g, " ");
    expect(text).toContain("In Calendar • Personal In Aidar");
    expect(text).toContain("Thu 18 Mar read 10:05 The reminder goes by this value. Fri 19 Mar you, 09:05");
    const names = await page
      .locator(".difference .actions button")
      .evaluateAll((all) => all.map((one) => one.textContent?.trim()));
    expect(names).toEqual([
      "Keep Thu 18 Mar, Calendar • Personal",
      "Keep Fri 19 Mar, Aidar",
      "Send Fri 19 Mar to Calendar • Personal",
    ]);
    expect(await textOf(page)).toContain("The earlier value holds for Today, the agenda and the lists");
  });

  it.each([
    ["Keep Thu 18 Mar, Calendar • Personal", "provider", "Aidar now has the value of Calendar • Personal."],
    ["Keep Fri 19 Mar, Aidar", "aidar", "The value of Aidar stays."],
    ["Send Fri 19 Mar to Calendar • Personal", "send", "A new proposal waits for your approval."],
  ])("sends the answer %s with the version and the reading that the page showed", async (name, answer, said) => {
    const proposal = answer === "send" ? randomUUID() : null;
    let answered = false;
    const { page, answers, button } = await opened({
      one: () => (answered ? { version: 4, difference: [] } : { version: 3, difference: [differs()] }),
      sent: () => {
        answered = true;
        return done(answer, { proposal });
      },
    });
    await button(name).tap();
    await page.getByRole("status").filter({ hasText: said }).waitFor();
    expect(answers).toEqual([{ target: TARGET, answer, event_version: 8, read_at: READ }]);
    if (proposal)
      expect(await page.getByRole("link", { name: "Open the proposal" }).getAttribute("href")).toBe(
        `/proposals/${proposal}`,
      );
  });

  it("saves nothing when a value changed meanwhile, and asks with the present ones", async () => {
    let on = "2027-03-18";
    const { page, answers, button } = await opened({
      one: () => {
        const [field] = differs().fields;
        if (!field) throw new Error("no field");
        return {
          version: 3,
          difference: [differs({ fields: [{ ...field, other: { ...field.other, value: day(on) } }] })],
        };
      },
      sent: () => {
        on = "2027-03-17";
        const json = { contract: "aidar.v1", code: "STALE_VERSION", message_key: "code.STALE_VERSION", current: {} };
        return { status: 409, json };
      },
    });
    await button("Keep Thu 18 Mar, Calendar • Personal").tap();
    await button("Keep Wed 17 Mar, Calendar • Personal").waitFor();
    expect(await page.getByRole("alert").innerText()).toContain("Not saved.");
    expect(answers).toHaveLength(1);
  });
});

describe("what the answer of the calendar does", () => {
  const states = { cancels: "cancelled", completes: "done", reopens: "open" } as const;
  it.each([
    ["cancels", "Keep Cancelled, Calendar • Personal", "Aidar cancels it too, with its reminder."],
    ["completes", "Keep Done, Calendar • Personal", "Aidar calls it done too."],
    ["reopens", "Keep Open, Calendar • Personal", "Aidar lets it stand again."],
  ] as const)("is said before and after the answer: %s", async (does, name, before) => {
    const said = { cancels: "It is cancelled", completes: "It is done", reopens: "It stands again" }[does];
    const fields = [
      {
        ...{ field: "state", reminder_uses: null },
        aidar: { value: { word: does === "reopens" ? "done" : "stands" }, by: "user" as const, at: BASE },
        other: { value: { word: states[does] }, by: "provider" as const, at: READ },
      },
    ];
    let answered = false;
    const { page, button } = await opened({
      one: () => ({ version: 3, difference: answered ? [] : [differs({ provider_does: does, fields })] }),
      sent: () => {
        answered = true;
        return done("provider");
      },
    });
    expect(await page.getByRole("table", { name: "What each answer does" }).innerText()).toContain(before);
    await button(name).tap();
    await page
      .getByRole("status")
      .filter({ hasText: `${said} in Aidar now, as in Calendar • Personal.` })
      .waitFor();
  });
  it("names every field, and a title that stays hidden", async () => {
    const side = (value: Difference["fields"][number]["aidar"]["value"], by: "user" | "provider") => ({
      ...{ value, by, at: READ },
    });
    const field = (name: string, aidar: object, other: object) => ({
      ...{ field: name, reminder_uses: null },
      ...{ aidar: side(aidar as never, "user"), other: side(other as never, "provider") },
    });
    const fields = [
      field("what", { text: "Tire change" }, { word: "withheld" }),
      field("ends", { at: "2027-03-19T14:00:00Z" }, { at: "2027-03-19T15:00:00Z" }),
      field("zone", { text: "America/Toronto" }, { text: "Europe/London" }),
      field("state", { word: "stands" }, { word: "unknown" }),
    ];
    const { page } = await opened(open({ fields }));
    const text = (await page.getByRole("table", { name: "Which one holds?" }).innerText()).replace(/\s+/g, " ");
    expect(text).toContain("What A title that is not shown");
    expect(text).toMatch(/End Fri 19 Mar 11:00 .* Fri 19 Mar 10:00/);
    expect(text).toMatch(/Time zone London time .* Toronto time/);
    expect(text).toMatch(/State Not known .* Stands/);
  });
});

describe("a value that was never read, or is gone", () => {
  const before = { basis: "before_change" as const, base_at: BASE, no_entry: true };
  it("is called the value before the change, and is never called read", async () => {
    const { page, answers, button } = await opened(open(before));
    const text = await textOf(page);
    expect(text).toContain("No longer in Calendar • Personal, read 10:05.");
    expect((await page.getByRole("table", { name: "Which one holds?" }).innerText()).replace(/\s+/g, " ")).toContain(
      "Before the change In Aidar",
    );
    await button("Use the value before the change, Thu 18 Mar").tap();
    await expect.poll(() => answers).toEqual([{ target: TARGET, answer: "provider", event_version: 8, base_at: BASE }]);
  });

  it("says that keeping the calendar withdraws an appointment that was to be made there", async () => {
    const [field] = differs().fields;
    if (!field) throw new Error("no field");
    const none = { ...field, other: { value: null, by: null, at: null } };
    const { page, button } = await opened(
      open({ ...before, read_at: null, provider_does: "withdraws", fields: [none] }),
    );
    expect(await textOf(page)).toContain("Nothing was read in Calendar • Personal yet.");
    expect(await button("There is no entry: withdraw this in Aidar").count()).toBe(1);
    expect(await textOf(page)).toContain("The appointment ends with its reminder and its open item.");
  });

  it("offers only the value of Aidar when it is not known what became of an occurrence", async () => {
    const { page } = await opened(open({ answers: ["aidar"] }));
    expect(await page.locator(".difference .actions button").count()).toBe(1);
    expect(await textOf(page)).toContain("It is not known what became of this entry");
  });
});

describe("no question", () => {
  it("is asked while an approved change is on its way", async () => {
    const { page } = await opened(open({ state: "on_the_way", answers: [] }));
    expect(await textOf(page)).toContain("Not yet at the provider");
    expect(await page.locator(".difference .actions button").count()).toBe(0);
    expect(await textOf(page)).not.toContain("Which one holds?");
  });
  it("is asked again after the person kept the value of Aidar", async () => {
    const { page } = await opened(
      open({ state: "answered", answered_on: "2027-03-13", answers: ["provider", "send"] }),
    );
    expect(await textOf(page)).toContain("You kept the value of Aidar on Sat 13 Mar.");
    expect(await textOf(page)).not.toContain("Until you answer");
  });
});

describe("the page on the phone", () => {
  it.each([
    { name: "English", options: {} },
    { name: "Chinese", options: { chosen: "zh-CN" } },
    { name: "the largest text", options: { type: 3.1 } },
    { name: "a wide face", options: { type: 1.35, face: "DejaVu Sans" } },
  ])("has no overflow, no small target and no fault of access: $name", async ({ options }) => {
    const { page } = await opened(open(), options);
    expect(await overflow(page)).toEqual([]);
    expect(await smallTargets(page)).toEqual([]);
    expect(await accessibility(page)).toEqual([]);
  });
});
