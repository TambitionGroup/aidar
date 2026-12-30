import { seedHome0412 } from "@aidar/db/testing";
import { loadFixtures } from "@aidar/fixtures";
import type { Page } from "playwright-core";
import { beforeAll, describe, expect, it } from "vitest";
import { type Browser, pinClock, useStack } from "../../api/test/stack.ts";
import { ORIGIN } from "../../api/test/worker.ts";
import { SURFACES } from "../src/surfaces.ts";
import { newPerson, pathOf, settled, tap, textOf, usePhone } from "./phone.ts";

const stack = useStack("web_shell");
const phone = usePhone(stack);
const { clock } = loadFixtures().get("FX-HOME-0412") as unknown as { clock: { as_of: string } };

let a: Browser;
let _tenant: string;
beforeAll(async () => {
  await pinClock(stack, clock.as_of);
  const [first, second] = [await newPerson(stack), await newPerson(stack)];
  [a, _tenant] = [first.browser, first.place.tenant];
  await seedHome0412(stack.admin, { "WS-A": first.place, "WS-B": second.place });
});

const SERVICES = Array.from({ length: 13 }, (_none, at) => `/service/${at + 1}`);
const addresses = (page: Page, selector: string): Promise<string[]> =>
  page.locator(selector).evaluateAll((links) => links.map((link) => link.getAttribute("href") as string));
const styleOf = (page: Page, selector: string, name: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((element, name) => getComputedStyle(element).getPropertyValue(name), name);
const look = (page: Page) =>
  page.evaluate(() => {
    const { theme = "classical", density = "standard" } = document.documentElement.dataset;
    const band = document.querySelector("meta[name=theme-color]")?.getAttribute("content");
    return { theme, density, band, kept: { ...localStorage } };
  });
const choose = async (page: Page, name: string) => {
  await page.getByRole("button", { name, exact: true }).tap();
};
const chosen = (page: Page) => page.locator(".choice [aria-pressed=true]").allInnerTexts();

describe("every surface", () => {
  it("is at most two taps away from Today, and says what it is", async () => {
    const { page, open } = await phone(a);
    await open("/");
    const first = await addresses(page, "nav.tabs a, header a[href^='/']");
    const found = new Set(first);
    for (const path of first) {
      await tap(page, `nav.tabs a[href='${path}'], header a[href='${path}']`);
      expect(pathOf(page)).toBe(path);
      for (const next of await addresses(page, "main a[href^='/']")) found.add(next);
      await open("/");
    }
    const all = [...Object.values(SURFACES).map(({ path }) => path), ...SERVICES];
    expect(all.filter((path) => !found.has(path))).toEqual([]);
    for (const path of all) {
      await open(path);
      expect([path, (await page.locator("h1").innerText()).length > 0]).toEqual([path, true]);
      expect([path, await textOf(page)]).not.toEqual([path, expect.stringContaining("does not open anything")]);
    }
  });
  it("that is not built says so, says what it will show, and leads to what there is now", async () => {
    const { page, open } = await phone(a);
    await open("/menu");
    await tap(page, "main a[href='/proposals']");
    expect(await page.locator("h1").innerText()).toBe("Proposals");
    expect(await textOf(page)).toContain("Not built yet");
    await tap(page, "main a.button[href='/attention?bucket=approval_needed']");
    expect(await page.locator("h1").innerText()).toBe("Approval needed");
    await open("/service/2");
    expect(await textOf(page)).toMatch(/Travel[\s\S]*Not built yet/);
  });
  it("keeps the count of what needs attention on the tab of Today, and on no other tab", async () => {
    const { page, open } = await phone(a);
    await open("/settings");
    expect(await page.locator("nav.tabs a[href='/']").innerText()).toMatch(/^Today\s+5\s*, Needs attention/);
    expect(await page.locator("nav.tabs .badge").count()).toBe(1);
    const nobody = await phone((await newPerson(stack)).browser);
    await nobody.open("/settings");
    expect(await nobody.page.locator("nav.tabs .badge").count()).toBe(0);
  });
});

describe("the look", () => {
  it("is chosen in Settings, holds at once and after the next start, and Reset takes it back", async () => {
    const { page, open } = await phone(a);
    await open("/menu");
    await tap(page, "main a[href='/settings']");
    expect(await look(page)).toEqual({ theme: "classical", density: "standard", band: "#163C34", kept: {} });
    expect(await chosen(page)).toEqual(["English", "Classical Heritage", "Standard"]);
    await choose(page, "Toronto Winter");
    await choose(page, "Compact");
    const winter = { theme: "winter", density: "compact", band: "#244963" };
    const kept = { "aidar.theme": "winter", "aidar.density": "compact" };
    expect(await look(page)).toEqual({ ...winter, kept });
    expect(await styleOf(page, "body", "background-color")).toBe("rgb(242, 248, 253)");
    await open("/");
    expect(await look(page)).toEqual({ ...winter, kept });
    expect(await styleOf(page, ".header", "background-color")).toBe("rgb(36, 73, 99)");
    await open("/settings");
    expect(await chosen(page)).toEqual(["English", "Toronto Winter", "Compact"]);
    await choose(page, "Reset the appearance");
    expect(await look(page)).toEqual({ theme: "classical", density: "standard", band: "#163C34", kept: {} });
  });
  it("draws art of its own in each theme", async () => {
    const { page, open } = await phone(a);
    await open("/settings");
    const drawn = new Set<string>();
    for (const name of ["Classical Heritage", "Grace & Light", "Toronto Winter"]) {
      await choose(page, name);
      drawn.add(await page.locator("svg.art").innerHTML());
    }
    expect(drawn.size).toBe(3);
  });
  it("moves spacing with the density, and neither a size of type nor a number", async () => {
    const { page, open } = await phone(a);
    const measures: { row: number; type: string[]; text: string }[] = [];
    for (const name of ["Compact", "Standard", "Comfortable"]) {
      await open("/settings");
      await choose(page, name);
      await open("/");
      const row = (await page.locator(".counter").first().boundingBox())?.height ?? 0;
      const type = await page
        .locator("main *, nav.tabs *")
        .evaluateAll((all) => all.map((element) => getComputedStyle(element).fontSize));
      measures.push({ row: Math.round(row), type, text: await page.locator("main").innerText() });
    }
    const [compact, standard, comfortable] = measures;
    expect(measures.map(({ row }) => row)).toEqual([50, 54, 58]);
    expect([compact?.type, comfortable?.type]).toEqual([standard?.type, standard?.type]);
    expect([compact?.text, comfortable?.text]).toEqual([standard?.text, standard?.text]);
  });
  it("goes back to its former value when the device keeps nothing, and says so", async () => {
    const { context, page, open } = await phone(a);
    await context.addInitScript(() => {
      const keep = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (this === localStorage) throw new DOMException("full", "QuotaExceededError");
        keep.call(this, key, value);
      };
    });
    await open("/settings");
    for (const name of ["Grace & Light", "Comfortable", "简体中文"]) {
      await choose(page, name);
      expect(await page.getByRole("alert").innerText()).toContain("Not saved. Try again.");
    }
    expect(await look(page)).toMatchObject({ theme: "classical", density: "standard" });
    expect(await chosen(page)).toEqual(["English", "Classical Heritage", "Standard"]);
  });
  it("follows a choice that was made in another tab of the same device", async () => {
    const { context, page, open } = await phone(a);
    await open("/");
    const tab = await context.newPage();
    await tab.goto(`${ORIGIN}/settings`);
    await settled(tab);
    await choose(tab, "Grace & Light");
    await page.locator(":root[data-theme=grace]").waitFor({ state: "attached" });
  });
});
