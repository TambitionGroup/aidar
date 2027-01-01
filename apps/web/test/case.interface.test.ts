// A case on its page: its entries with their part, closing it with its open items, the closing corrected and the case
// opened again (UX 16.7; LOG-02, ACT-05, DETAIL-05). The answers are laid over the service, and each change is read as
// the contract says (synthetic; evidence class simulation).
import { describe, expect, it } from "vitest";
import { recordPath } from "../src/opens.ts";
import {
  alert,
  BILL,
  button,
  CLOSED,
  closed_case,
  done,
  entry,
  field,
  ID,
  item,
  lines,
  open_case,
  stale,
  TEST,
  useCasePage,
} from "./case-page.ts";
import { accessibility, overflow, smallTargets, textOf } from "./phone.ts";

const opened = useCasePage("web_case");

describe("an open case", () => {
  it("lists its entries with their part and their day, and leads to each", async () => {
    const { page } = await opened({ one: () => ({ version: 4, case: open_case() }) });
    expect(await lines(page, "The case")).toEqual([
      ["Pump makes a noise", "Timeline", "2 Feb"],
      ["Spare part not in stock", "Obstacle", "9 Feb"],
      ["Does the warranty cover the pump?", "Open question", "–"],
    ]);
    expect(await page.locator("header").innerText()).toContain("Case · open since Tue 2 Feb 2027 · version 4");
    const way = page.getByRole("link", { name: "Spare part not in stock" });
    expect(await way.getAttribute("href")).toMatch(/^\/item\//);
    // Nothing of the page of a decision stands on the page of a case.
    expect(await textOf(page)).not.toContain("Present term and quotes compared");
  });

  it("is closed with its day, its result and the words of the person, and names the open items that were seen", async () => {
    let closed = false;
    const { page, changes } = await opened({
      one: () => (closed ? { version: 5, case: closed_case() } : { version: 4, case: open_case() }),
      sent: () => {
        closed = true;
        return done("closed");
      },
    });
    await button(page, "Close the case").tap();
    expect(await lines(page, "Still open in this case")).toEqual([
      ["Send the bill to the insurer", "Open due Sat 20 Mar"],
      ["Test the pump after two weeks", "Open No date"],
    ]);
    expect(await textOf(page)).toContain("Closing ends none of them.");
    expect(await field(page, "Closed on").inputValue()).toBe("2027-03-13");
    for (const name of ["Reached", "Partly", "Not reached", "Given up"])
      expect(await button(page, name).getAttribute("aria-pressed")).toBe("false");
    await button(page, "Close the case").tap();
    expect(await alert(page)).toBe("Choose a result.");
    await button(page, "Reached").tap();
    await button(page, "Close the case").tap();
    expect(await alert(page)).toBe("Write this first: outcome");
    expect(changes).toEqual([]);
    await field(page, "Outcome, in your words").fill(" The pump was replaced. ");
    await button(page, "Close the case").tap();
    await page.getByRole("status").filter({ hasText: "The case is closed." }).waitFor();
    expect(changes).toEqual([
      {
        ...{ action: "close", expected_version: 4, closed_on: "2027-03-13", result: "reached" },
        ...{ outcome: "The pump was replaced.", open_items_seen: [BILL.id, TEST.id] },
      },
    ]);
    expect(await button(page, "Close the case").count()).toBe(0);
  });

  it("is not closed on a day before its start or in the future, and the start is named", async () => {
    const { page, changes } = await opened({ one: () => ({ version: 4, case: open_case() }) });
    await button(page, "Close the case").tap();
    await button(page, "Partly").tap();
    await field(page, "Outcome, in your words").fill("Half of it");
    await field(page, "Closed on").fill("2027-02-01");
    await button(page, "Close the case").tap();
    expect(await alert(page)).toBe("This day is before the start of the case, Tue 2 Feb 2027.");
    await field(page, "Closed on").fill("2027-03-14");
    await button(page, "Close the case").tap();
    expect(await alert(page)).toBe("This day is still ahead.");
    expect(changes).toEqual([]);
    await button(page, "Keep it open").tap();
    expect(await field(page, "Closed on").count()).toBe(0);
  });

  it("shows an item that appeared meanwhile, saves nothing and keeps what was typed", async () => {
    const late = item("Order a second seal");
    let open_items = [BILL];
    const { page, changes } = await opened({
      one: () => ({ version: 4, case: open_case({ open_items }) }),
      sent: () => {
        open_items = [BILL, late];
        return stale({ because: "open_items", open_items });
      },
    });
    await button(page, "Close the case").tap();
    await button(page, "Given up").tap();
    await field(page, "Outcome, in your words").fill("Too old");
    await button(page, "Close the case").tap();
    await page.getByRole("link", { name: "Order a second seal" }).waitFor();
    expect(await alert(page)).toBe(
      "Not saved. Another item is open in this case by now. Look at the list and decide again.",
    );
    expect(await field(page, "Outcome, in your words").inputValue()).toBe("Too old");
    await button(page, "Close the case").tap();
    await expect.poll(() => changes[1]?.open_items_seen).toEqual([BILL.id, late.id]);
  });
});

describe("a closed case", () => {
  it("shows its day, its result and its outcome as the words of the person, and what is still open", async () => {
    const entries = [entry("Letter of the maker", "timeline", "2027-03-13", { late: true })];
    const { page } = await opened({ one: () => ({ version: 5, case: closed_case({ entries }) }) });
    const text = await textOf(page);
    expect(await page.locator("header").innerText()).toContain("Case · closed on Fri 12 Mar 2027 · version 5");
    expect(text).toContain("The pump was replaced.");
    expect(text).toContain("The outcome is what you say. It is no verified fact and no evidence.");
    expect(await lines(page, "The case")).toEqual([
      ["Letter of the maker came after the closing", "Timeline", "13 Mar"],
    ]);
    expect(await lines(page, "Still open in this case")).toHaveLength(1);
  });

  it("is corrected with only what was typed, over a version that came meanwhile", async () => {
    let now: Parameters<typeof closed_case>[0] = {};
    let version = 5;
    const { page, changes } = await opened({
      one: () => ({ version, case: closed_case(now) }),
      sent: () => {
        now = { closed: { ...CLOSED, result: "partly" } };
        version = 6;
        return stale({ because: "version" });
      },
    });
    await button(page, "Correct").tap();
    await field(page, "Outcome, in your words").fill("Replaced and tested.");
    await button(page, "Save").tap();
    await page.getByRole("alert").waitFor();
    expect(await button(page, "Partly").getAttribute("aria-pressed")).toBe("true");
    await button(page, "Save").tap();
    await expect.poll(() => changes.length).toBe(2);
    expect(changes).toEqual([
      { action: "correct", expected_version: 5, changes: { outcome: "Replaced and tested." } },
      { action: "correct", expected_version: 6, changes: { outcome: "Replaced and tested." } },
    ]);
  });

  it("is opened again with one tap", async () => {
    let again = false;
    const { page, changes } = await opened({
      one: () => (again ? { version: 6, case: open_case() } : { version: 5, case: closed_case() }),
      sent: () => {
        again = true;
        return done("reopened");
      },
    });
    await button(page, "Reopen").tap();
    await page.getByRole("status").filter({ hasText: "The case is open again." }).waitFor();
    expect(changes).toEqual([{ action: "reopen", expected_version: 5 }]);
    expect(await textOf(page)).not.toContain("The pump was replaced.");
  });
});

describe("the ways to a case", () => {
  it("names the page of each record that has one", () => {
    expect(recordPath({ kind: "case", id: "c" })).toBe("/item/c");
    expect(recordPath({ kind: "deadline", id: "d" })).toBe("/tasks/d");
    expect(recordPath({ kind: "meeting", id: "m" })).toBeNull();
  });
});

describe("the page of a case on the phone", () => {
  it.each([
    { name: "English", options: {} },
    { name: "Chinese", options: { chosen: "zh-CN" } },
    { name: "the largest text", options: { type: 3.1 } },
    { name: "a wide face", options: { type: 1.35, face: "DejaVu Sans" } },
  ])("has no overflow, no small target and no fault of access: $name", async ({ name, options }) => {
    const { page } = await opened({ one: () => ({ version: 4, case: open_case() }) }, options);
    await button(page, name === "Chinese" ? "结束案例" : "Close the case").tap();
    expect(await overflow(page)).toEqual([]);
    expect(await smallTargets(page)).toEqual([]);
    expect(await accessibility(page)).toEqual([]);
  });
});

describe("an entry of the case", () => {
  it("starts on its page, takes its case, and says which part it is", async () => {
    const { page, context, changes } = await opened({ one: () => ({ version: 4, case: open_case() }) });
    await context.route("**/api/v1/records/similar", async (route) => {
      const body = { as_of: "2027-03-13T14:00:00Z", snapshot: null, valid_until: null, next_cursor: null };
      await route.fulfill({ json: { ...body, data: { similar: [] } } });
    });
    await button(page, "Add to this case").tap();
    const names = await field(page, "What is it?").locator("option").allInnerTexts();
    expect(names).toEqual([
      "Choose one",
      "Event",
      "Decision",
      "Review",
      "Experience",
      "Deadline or open item",
      "Expense",
    ]);
    await field(page, "What is it?").selectOption({ label: "Event" });
    await field(page, "What").fill("The part arrived");
    await field(page, "Part of the case").selectOption("timeline");
    await button(page, "Save").tap();
    const fields = { what: "The part arrived", case_part: "timeline", case: ID };
    await expect.poll(() => changes).toEqual([{ kind: "event", fields }]);
    await page.getByRole("status").filter({ hasText: "Saved, as you said it." }).waitFor();
  });
});
