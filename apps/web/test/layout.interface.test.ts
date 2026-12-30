// UX-01: the shell in each theme and density, with large type, and in narrow and wide windows, in two languages (evidence class simulation; a physical iPhone is a separate class).
import { randomUUID } from "node:crypto";
import { idOf, seedHome0412 } from "@aidar/db/testing";
import { loadFixtures } from "@aidar/fixtures";
import type { Page } from "playwright-core";
import { beforeAll, describe, expect, it } from "vitest";
import { type Browser, pinClock, useStack } from "../../api/test/stack.ts";
import { accessibility, newPerson, type Options, overflow, SCREEN, smallTargets, tap, usePhone } from "./phone.ts";

const stack = useStack("web_layout");
const phone = usePhone(stack);
const { clock } = loadFixtures().get("FX-HOME-0412") as unknown as { clock: { as_of: string } };

let a: Browser;
let tenant: string;
beforeAll(async () => {
  await pinClock(stack, clock.as_of);
  const [first, second] = [await newPerson(stack), await newPerson(stack)];
  [a, tenant] = [first.browser, first.place.tenant];
  await seedHome0412(stack.admin, { "WS-A": first.place, "WS-B": second.place });
});

/** One screen of each kind that the shell draws. */
const screens = () => [
  ...["/", "/attention", "/agenda", `/item/${idOf(tenant, "EVT-RENEWAL-2027")}`, "/menu", "/settings", "/sources"],
  ...["/health", "/knowledge", "/health/timeline", "/service/4", "/search", `/item/${randomUUID()}`],
];
const addresses = (page: Page, selector: string): Promise<string[]> =>
  page.locator(selector).evaluateAll((links) => links.map((link) => link.getAttribute("href") as string));
describe("the look on every screen", () => {
  it.each([
    ["grace", "compact", "en"],
    ["winter", "comfortable", "zh-CN"],
    ["winter", "compact", "en"],
  ])("%s, %s, %s passes the accessibility rules", async (theme, density, locale) => {
    const { context, page, open } = await phone(a, { chosen: locale });
    await context.addInitScript(
      ([theme, density]) => {
        localStorage.setItem("aidar.theme", theme as string);
        localStorage.setItem("aidar.density", density as string);
      },
      [theme, density],
    );
    for (const path of screens()) {
      await open(path);
      expect([path, await accessibility(page), await overflow(page), await smallTargets(page)]).toEqual([
        ...[path, [], [], []],
      ]);
    }
  });
});

describe("room for the words", () => {
  // The largest accessibility size of iOS is 53 points against 17, about 310 percent.
  it.each<[string, Options & { size?: { width: number; height: number } }]>([
    ["320 points wide", { size: { width: 320, height: 568 } }],
    ["320 points wide in Chinese", { size: { width: 320, height: 568 }, chosen: "zh-CN" }],
    ["the largest type of the phone", { type: 3.1 }],
    ["the largest type of the phone in Chinese", { type: 3.1, chosen: "zh-CN" }],
    ["the phone on its side", { size: { width: 844, height: 390 } }],
    ["the phone on its side with double type", { size: { width: 844, height: 390 }, type: 2 }],
    ["a tablet", { size: { width: 820, height: 1180 } }],
    ["a desktop", { size: { width: 1440, height: 900 } }],
    ["a small desktop with double type", { size: { width: 1024, height: 768 }, type: 2 }],
  ])("%s: nothing is cut and nothing leaves the page", async (_name, { size, ...options }) => {
    // Double type is also drawn with a face that is about a tenth wider than that of the phone. The largest type is not:
    // there a long name fills the line, and the wide face would measure itself.
    const { page, open } = await phone(a, { ...options, ...(options.type === 2 && { face: "DejaVu Sans" }) });
    if (size) await page.setViewportSize(size);
    for (const path of screens()) {
      await open(path);
      expect([path, await overflow(page)]).toEqual([path, []]);
    }
    expect(await accessibility(page)).toEqual([]);
  });
  it("never hides the focus behind the tab bar or the band of the clock", async () => {
    const { page, open } = await phone(a);
    for (const path of ["/", "/menu", "/settings"]) {
      await open(path);
      const hidden = await page.evaluate(() => {
        const band = document.querySelector(".status-band")?.getBoundingClientRect().bottom ?? 0;
        const bar = document.querySelector("nav.tabs")?.getBoundingClientRect().top ?? 0;
        const found: string[] = [];
        for (const element of document.querySelectorAll<HTMLElement>("main a, main button")) {
          element.focus();
          const { top, bottom } = element.getBoundingClientRect();
          if (top < band || bottom > bar) found.push(`${element.textContent?.slice(0, 30)} ${top} ${bottom}`);
        }
        return found;
      });
      expect([path, hidden]).toEqual([path, []]);
    }
  });
});

describe("a wider window", () => {
  const box = async (page: Page, selector: string) => {
    const found = await page.locator(selector).first().boundingBox();
    if (!found) throw new Error(`${selector} is not drawn`);
    return found;
  };
  it("sets the parts of Today side by side, and one below the other when the type needs the room", async () => {
    const aside = async (options: Options) => {
      const { page, open } = await phone(a, options);
      await page.setViewportSize({ width: 844, height: 390 });
      await open("/");
      const [lead, next] = [await box(page, ".lead"), await box(page, ".appointment")];
      return next.x > lead.x + lead.width;
    };
    expect([await aside({}), await aside({ type: 2 })]).toEqual([true, false]);
  });
  it("keeps clear of the notch when the phone lies on its side", async () => {
    const { page, open } = await phone(a);
    await page.setViewportSize({ width: 844, height: 390 });
    await open("/settings");
    await page.evaluate(() => {
      document.documentElement.style.setProperty("--safe-left", "47px");
      document.documentElement.style.setProperty("--safe-right", "47px");
    });
    const [back, panel] = [await box(page, "header .round"), await box(page, "main .panel")];
    const tab = await box(page, "nav.tabs a");
    expect(Math.min(back.x, panel.x, tab.x)).toBeGreaterThanOrEqual(47);
  });
  it("has the areas on the left on a desktop, before the content also for the keyboard", async () => {
    const { page, open } = await phone(a);
    await page.setViewportSize({ width: 1440, height: 900 });
    await open("/");
    const [rail, header, lead] = [await box(page, "nav.tabs"), await box(page, ".header"), await box(page, ".lead")];
    expect([rail.x, rail.height]).toEqual([0, 900]);
    expect(Math.min(header.x, lead.x)).toBeGreaterThanOrEqual(rail.width);
    expect(await addresses(page, "nav.tabs a")).toEqual([
      ...["/", "/agenda", "/knowledge", "/health", "/inbox", "/menu"],
    ]);
    const order = await page.evaluate(() => {
      const [nav, main] = [document.querySelector("nav.tabs"), document.querySelector("main")];
      return nav && main ? nav.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING : 0;
    });
    expect(order).toBeTruthy();
    await tap(page, "nav.tabs a[href='/menu']");
    expect(await page.locator("nav.tabs a[aria-current=page]").innerText()).toBe("All of Aidar");
    // The same window made narrow is the phone again.
    await page.setViewportSize(SCREEN);
    const bar = await box(page, "nav.tabs:not(.rail)");
    expect(bar.y + bar.height).toBe(SCREEN.height);
    expect(await addresses(page, "nav.tabs a")).toHaveLength(5);
  });
});
