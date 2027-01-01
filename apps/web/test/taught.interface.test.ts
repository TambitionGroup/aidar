// What a closed case taught: offered after the closing, added later, changed and withdrawn, and asked about again when
// the closing changed (UX 16.7; KNOW-07). Simulation: the answers are laid over the service.
import { describe, expect, it } from "vitest";
import type { CaseDetail } from "../src/types.ts";
import * as on from "./case-page.ts";
import { accessibility, overflow, smallTargets, textOf } from "./phone.ts";

const { alert, button, closed_case, done, field, ID, lines, open_case, TAUGHT } = on;
const opened = on.useCasePage("web_taught");

const taught = (more: Partial<NonNullable<CaseDetail["experience"]>> = {}): CaseDetail["experience"] => ({
  ...{ id: TAUGHT, row_version: 2, procedure: "Order the part first.", lessons: "Ask for a written quote." },
  ...{ triggers: [{ words: "Clean the filter", on: "2027-06-01" }, { words: "Keep the old pump" }], mark: null },
  ...more,
});
const without = { close: false, correct: true, reopen: true, add_experience: false };
const holds = (more: Partial<CaseDetail> = {}) => closed_case({ experience: taught(), steps: without, ...more });
const block = (page: Parameters<typeof textOf>[0]) => page.locator(".panel", { hasText: "What it taught" }).first();

describe("a case that was just closed", () => {
  it("asks what it taught, and Not now saves nothing and asks no more", async () => {
    let closed = false;
    const { page, changes } = await opened({
      one: () => (closed ? { version: 5, case: closed_case() } : { version: 4, case: open_case() }),
      sent: () => {
        closed = true;
        return done("closed");
      },
    });
    expect(await textOf(page)).not.toContain("What it taught");
    await button(page, "Close the case").tap();
    await button(page, "Reached").tap();
    await field(page, "Outcome, in your words").fill("The pump was replaced.");
    await button(page, "Close the case").tap();
    await page.getByText("What did this case teach?").waitFor();
    await button(page, "Not now").tap();
    expect(await page.getByText("What did this case teach?").count()).toBe(0);
    expect(await button(page, "Add what it taught").count()).toBe(1);
    expect(changes).toHaveLength(1);
  });
});

describe("adding it", () => {
  it("takes at least one of four parts, and sends only what was given", async () => {
    const { page, changes } = await opened({
      one: () => ({ version: 5, case: closed_case() }),
      sent: () => done("created", { id: TAUGHT, row_version: 1 }),
    });
    await button(page, "Add what it taught").tap();
    const sheet = page.getByRole("dialog");
    expect(await sheet.innerText()).toContain("More than 30 days ahead: a reminder. Otherwise: an open item.");
    expect(await sheet.innerText()).toContain("9 Feb Spare part not in stock");
    await field(page, "Check it again on").fill("2028-03-01");
    await button(page, "Save").tap();
    expect(await alert(page)).toBe(
      "Write at least one of these: how it was done, how long things took, what to do again or not, what to watch for.",
    );
    await field(page, "How it was done").fill("Order the part first.");
    await field(page, "Words 1").fill("Clean the filter");
    await field(page, "Date 1").fill("2027-03-01");
    await button(page, "Save").tap();
    expect(await alert(page)).toBe("The day of a reminder is in the past: Clean the filter");
    await field(page, "Date 1").fill("2027-06-01");
    await field(page, "Check it again on").fill("2027-03-12");
    await button(page, "Save").tap();
    expect(await alert(page)).toBe("The day to check it again is in the past.");
    await field(page, "Check it again on").fill("2028-03-01");
    await button(page, "Save").tap();
    await page.getByRole("status").filter({ hasText: "What it taught is saved." }).waitFor();
    expect(changes).toEqual([
      {
        kind: "case_experience",
        fields: {
          ...{ case: ID, procedure: "Order the part first.", re_verify_on: "2028-03-01" },
          triggers: [{ words: "Clean the filter", on: "2027-06-01" }],
        },
      },
    ]);
  });
});

describe("what stands there", () => {
  it("shows the given parts only, the reminders with their dates, and that the person said it, above the entries", async () => {
    const { page } = await opened({ one: () => ({ version: 5, case: holds() }) });
    const text = await block(page).innerText();
    expect(text).toContain("Order the part first.");
    expect(text).not.toContain("How long things took");
    expect(text).toContain("As you said it");
    expect(text).toContain("No day to check it again. The monthly review lists it.");
    expect(await lines(page, "Reminders for the next time")).toEqual([
      ["Clean the filter", "Tue 1 Jun"],
      ["Keep the old pump", "No date"],
    ]);
    const heads = await page.getByRole("heading", { level: 2 }).allInnerTexts();
    expect(heads.slice(0, 3)).toEqual(["How it ended", "What it taught", "The case"]);
    expect(await button(page, "Add what it taught").count()).toBe(0);
  });

  it("is changed with only what was typed, and a past reminder that was not touched is no fault", async () => {
    const triggers = [{ words: "Clean the filter", on: "2027-03-01" }];
    const { page, changes } = await opened({
      one: () => ({ version: 5, case: holds({ experience: taught({ triggers }) }) }),
    });
    await button(page, "Change").tap();
    expect(await page.getByRole("dialog").innerText()).toContain(
      "A changed reminder moves or ends only what is still open.",
    );
    await field(page, "What to do again or not").fill("Ask for two quotes.");
    await field(page, "Words 2").fill("Call early");
    await button(page, "Save").tap();
    await expect
      .poll(() => changes)
      .toEqual([
        {
          ...{ action: "correct", expected_version: 2 },
          changes: { lessons: "Ask for two quotes.", triggers: [...triggers, { words: "Call early" }] },
        },
      ]);
  });

  it("is withdrawn with a reason", async () => {
    const { page, changes } = await opened({ one: () => ({ version: 5, case: holds() }) });
    await button(page, "Withdraw").tap();
    const sheet = page.getByRole("dialog");
    expect(await sheet.innerText()).toContain(
      "Its open reminders end and its open items are cancelled. What was done stays done.",
    );
    await sheet.getByRole("button", { name: "Withdraw", exact: true }).tap();
    expect(await alert(page)).toBe("Give a reason.");
    await field(page, "Reason").fill("It was wrong");
    await sheet.getByRole("button", { name: "Withdraw", exact: true }).tap();
    await expect.poll(() => changes).toEqual([{ action: "withdraw", expected_version: 2, reason: "It was wrong" }]);
  });
});

describe("a closing that changed", () => {
  it("asks whether it is still right, and Keep writes nothing", async () => {
    const { page, changes } = await opened({
      one: () => ({ version: 5, case: holds() }),
      sent: () => done("corrected", { experience: TAUGHT }),
    });
    await button(page, "Correct").tap();
    await button(page, "Partly").tap();
    await button(page, "Save").tap();
    await page.getByText("You changed how this case ended. Is what it taught still right?").waitFor();
    await button(page, "Keep it as it is").tap();
    expect(await page.getByText("Is what it taught still right?").count()).toBe(0);
    expect(changes).toHaveLength(1);
  });

  it("says so while the case is open again, and a withdrawn case offers only Withdraw", async () => {
    const again = open_case({ experience: taught({ mark: "case_reopened" }) });
    const first = await opened({ one: () => ({ version: 6, case: again }) });
    expect(await block(first.page).innerText()).toContain(
      "The case was opened again. This comes from the earlier closing.",
    );
    expect(await button(first.page, "Change").count()).toBe(1);
    const gone = open_case({
      ...{ state: "withdrawn", experience: taught({ mark: "case_withdrawn" }) },
      steps: { close: false, correct: false, reopen: false, add_experience: false },
    });
    const second = await opened({ one: () => ({ version: 7, case: gone }) });
    expect(await block(second.page).innerText()).toContain("The case was withdrawn.");
    expect(await button(second.page, "Change").count()).toBe(0);
    expect(await button(second.page, "Withdraw").count()).toBe(1);
  });
});

describe("the form on the phone", () => {
  it.each([
    { name: "English", options: {}, add: "Add what it taught" },
    { name: "Chinese", options: { chosen: "zh-CN" }, add: "添加经验" },
    { name: "the largest text", options: { type: 3.1 }, add: "Add what it taught" },
  ])("has no overflow, no small target and no fault of access: $name", async ({ options, add }) => {
    const { page } = await opened({ one: () => ({ version: 5, case: closed_case() }) }, options);
    await button(page, add).tap();
    expect(await overflow(page)).toEqual([]);
    expect(await smallTargets(page)).toEqual([]);
    expect(await accessibility(page)).toEqual([]);
  });
});
