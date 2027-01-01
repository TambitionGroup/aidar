// The notice on the end of Microsoft sign-in (UX 21.10, rows A-80 and A-84 of the contracts): its place, its words and
// its page. Most cases lay the notice into the answer of the service, and one group takes it from there. Evidence class simulation.
import type { Page } from "playwright-core";
import { beforeAll, describe, expect, it } from "vitest";
import { Browser, listedPerson, pinClock, useStack } from "../../api/test/stack.ts";
import { accessibility, newPerson, overflow, pathOf, settled, smallTargets, tap, textOf, usePhone } from "./phone.ts";

const stack = useStack("web_ends");
const phone = usePhone(stack);
const PAGE = "/sign-in-ends";
const LINE = `a.line[href='${PAGE}']`;
type Level = "note" | "attention" | "ended";

let a: Browser;
beforeAll(async () => {
  await pinClock(stack, "2027-02-13T12:00:00Z");
  a = (await newPerson(stack)).browser;
});
async function noticed(days_left: number | null, level: Level, options: Parameters<typeof phone>[1] = {}) {
  const made = await phone(a, options);
  await made.context.route("**/api/v1/home*", async (route) => {
    const { pathname, search } = new URL(route.request().url());
    const body = (await (await a.fetch(pathname + search)).json()) as { data: Record<string, unknown> };
    body.data.sign_in_notice = { provider: "microsoft", days_left, level };
    await route.fulfill({ json: body });
  });
  return made;
}
/** Whether the line stands above the counts. */
const above = (page: Page) =>
  page.evaluate((selector) => {
    const [line, counts] = [selector, "main section.attention"].map((one) => document.querySelector(one));
    return Boolean(line && counts && line.compareDocumentPosition(counts as Node) & Node.DOCUMENT_POSITION_FOLLOWING);
  }, LINE);

describe("the line on the end of Microsoft sign-in", () => {
  it.each<[number | null, Level, string, boolean]>([
    [60, "note", "Microsoft sign-in ends in 60 days. Renew it in time.", false],
    [31, "note", "Microsoft sign-in ends in 31 days. Renew it in time.", false],
    [30, "attention", "Microsoft sign-in ends in 30 days. Renew it.", true],
    [1, "attention", "Microsoft sign-in ends in 1 day. Renew it.", true],
    [0, "attention", "Microsoft sign-in ends today. Renew it now.", true],
    [-1, "ended", "Microsoft sign-in has ended. Renew it now.", true],
    [null, "attention", "Aidar does not know when Microsoft sign-in ends. Enter the date.", true],
  ])("at %s days stands at its place and moves no count", async (days, level, words, first) => {
    const plain = await phone(a);
    await plain.open("/");
    const figures = (page: Page) => page.locator("main [data-figure]").allInnerTexts();
    const before = await figures(plain.page);
    expect(await plain.page.locator(LINE).count()).toBe(0);
    const { page, open } = await noticed(days, level);
    await open("/");
    expect((await page.locator(LINE).innerText()).trim()).toBe(words);
    expect(await above(page)).toBe(first);
    expect(await figures(page)).toEqual(before);
    for (const list of ["/attention", "/attention?bucket=overdue"]) {
      await open(list);
      expect(await page.locator(LINE).count()).toBe(first ? 1 : 0);
    }
  });
});

describe("the notice of the service", () => {
  const [owner, guest] = [listedPerson(), listedPerson()];
  const list = [owner, guest].map(({ subject }) => `google:${subject}`).join(",");
  it.each([
    ["2027-03-16", "Microsoft sign-in ends in 31 days. Renew it in time.", 0],
    ["2027-03-15", "Microsoft sign-in ends in 30 days. Renew it.", 1],
    ["2027-02-13", "Microsoft sign-in ends today. Renew it now.", 1],
    ["2027-02-12", "Microsoft sign-in has ended. Renew it now.", 1],
    ["soon", "Aidar does not know when Microsoft sign-in ends. Enter the date.", 1],
  ])("with the date %s reaches the first account of the list only", async (expires, words, listed) => {
    const worker = await stack.another({ ALLOWED_USERS: list, MICROSOFT_SECRET_EXPIRES: expires });
    const lines: string[][] = [];
    for (const person of [owner, guest]) {
      const browser = new Browser(worker);
      await browser.signIn(stack, "google", person);
      const { page, open } = await phone(browser, { worker });
      await open("/");
      lines.push((await page.locator(LINE).allInnerTexts()).map((line) => line.trim()));
      await open("/attention");
      expect(await page.locator(LINE).count()).toBe(person === owner ? listed : 0);
    }
    expect(lines).toEqual([[words], []]);
  });
});

describe("the page on the end of Microsoft sign-in", () => {
  it("names the day, what stops, and the renewal in its order", async () => {
    const { page, open } = await noticed(24, "attention");
    await open("/");
    await tap(page, LINE);
    expect(pathOf(page)).toBe(PAGE);
    const shown = await textOf(page);
    expect(shown).toContain("24 days left");
    expect(shown).toContain("After Tue 9 Mar 2027 nobody can sign in with Microsoft");
    expect(shown).toContain("Never type the secret into Aidar, a chat or a mail.");
    expect(shown).toContain("Put a reminder into your own calendar");
    const steps = await page
      .getByRole("table", { name: "Renew it, in this order" })
      .getByRole("rowheader")
      .allInnerTexts();
    expect(steps.map((step) => step.slice(0, 2))).toEqual(["1.", "2.", "3.", "4.", "5."]);
    expect(steps.at(-1)).toBe("5. Delete the old secret, last");
    expect(await page.locator("main input, main textarea").count()).toBe(0);
  });
  it.each<[number | null, Level, string, string]>([
    [0, "attention", "Ends today", "After Sat 13 Feb 2027 nobody can sign in with Microsoft"],
    [-3, "ended", "Ended", "By the date entered in Aidar, the secret ended on Wed 10 Feb 2027"],
    [null, "attention", "Date not known", "Aidar does not know when Microsoft sign-in ends"],
  ])("says at %s days what is known", async (days, level, mark, title) => {
    const { page, open } = await noticed(days, level);
    await open(PAGE);
    expect(await page.locator("main .chip").first().innerText()).toBe(mark);
    expect(await page.locator("main h2").first().innerText()).toBe(title);
  });
  it("does not exist for somebody who gets no notice", async () => {
    const { page, open } = await phone(a);
    await open(PAGE);
    expect(await textOf(page)).not.toContain("Microsoft");
  });
  it.each([
    ["en", 1, 24],
    ["en", 3.1, 24],
    ["zh-CN", 1, 24],
    ["zh-CN", 3.1, null],
  ])("fits in %s at type size %d, and passes the accessibility check", async (chosen, type, days) => {
    const wide = type > 1 ? { face: "DejaVu Sans" } : {};
    const { page, open } = await noticed(days, "attention", { chosen, type, ...wide });
    for (const path of ["/", PAGE]) {
      await open(path);
      await settled(page);
      expect(await textOf(page)).toContain(chosen === "en" ? "Microsoft sign-in ends" : "Microsoft 登录");
      expect(await overflow(page)).toEqual([]);
      expect(await smallTargets(page)).toEqual([]);
      expect(await accessibility(page)).toEqual([]);
    }
  });
});
