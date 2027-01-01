// The account of the person and the end of a sign-in (UX 21.12; PUB-03, ID-01). Evidence class simulation.
import type { BrowserContext, Page } from "playwright-core";
import { beforeEach, describe, expect, it } from "vitest";
import { type Browser, useStack } from "../../api/test/stack.ts";
import { ORIGIN } from "../../api/test/worker.ts";
import type { Session } from "../src/types.ts";
import { accessibility, newPerson, overflow, pathOf, settled, smallTargets, textOf, usePhone } from "./phone.ts";

const stack = useStack("web_account");
const phone = usePhone(stack);
let a: Browser;
beforeEach(async () => {
  a = (await newPerson(stack)).browser;
});

const CLEARS =
  "Signing out clears every private view on this device and ends a Home Screen widget that was connected from here. " +
  "Your records stay. Other devices and AI clients keep their access.";
const LEFT = (name: string) =>
  `You are signed out of Aidar. Your ${name} account may still be signed in in this browser. ` +
  "On a shared device, sign out there too.";

const opener = (page: Page) => page.locator("header button.scope");
const sheet = (page: Page) => page.locator("dialog[open]");
const press = (within: Page | ReturnType<typeof sheet>, name: string) =>
  within.getByRole("button", { name, exact: true });
/** The service names the providers of the account, or does not name them yet. */
async function signsInWith(context: BrowserContext, providers: string[] | undefined) {
  const answer = (await (await a.fetch("/api/v1/session")).json()) as { data: Session };
  const { sign_in_with: _, ...data } = answer.data;
  await context.route("**/api/v1/session", (route) =>
    route.fulfill({ json: { ...answer, data: { ...data, ...(providers && { sign_in_with: providers }) } } }),
  );
  return data.display_name;
}
const signInLine = async (page: Page) => {
  await page.getByRole("link", { name: "Continue with Google" }).waitFor();
  return page.locator("main .line").innerText();
};

describe("the account", () => {
  it("opens from the name on Today, and says who is signed in and with what", async () => {
    const { page, open, context } = await phone(a);
    const name = await signsInWith(context, ["google"]);
    await open("/");
    await opener(page).tap();
    await sheet(page).waitFor();
    expect(await sheet(page).getByRole("heading").innerText()).toBe("Your account");
    expect(await sheet(page).locator("dl").innerText()).toMatch(
      new RegExp(`Name\\s+${name}\\s+You sign in with\\s+Google`),
    );
    expect(await textOf(page)).toContain(CLEARS);
    expect([await overflow(page), await smallTargets(page), await accessibility(page)]).toEqual([[], [], []]);
    await sheet(page).getByRole("link", { name: "Settings, appearance and privacy" }).tap();
    await settled(page);
    expect([pathOf(page), await sheet(page).count()]).toEqual(["/settings", 0]);
  });

  it("names no provider that the service has not named", async () => {
    const { page, open, context } = await phone(a);
    await signsInWith(context, undefined);
    await open("/");
    await opener(page).tap();
    expect(await sheet(page).innerText()).not.toContain("You sign in with");
    await press(sheet(page), "Sign out").tap();
    expect(await signInLine(page)).toBe(LEFT("Google or Microsoft"));
  });

  it("stands first on All of Aidar and in Settings, from the first use on", async () => {
    const { page, open } = await phone(a);
    for (const path of ["/menu", "/settings"]) {
      await open(path);
      const first = page.locator("main > *").first();
      expect(await first.getByRole("heading").first().innerText()).toBe("Your account");
      expect(await first.getByRole("button").allInnerTexts()).toEqual(["Sign out", "Use another account"]);
      expect(await page.getByRole("button", { name: "Sign out" }).count()).toBe(1);
    }
  });
});

describe("signing out", () => {
  it("takes two taps from Today, and says what stays signed in, also in the other tab", async () => {
    const { page, open, context } = await phone(a);
    await signsInWith(context, ["microsoft"]);
    await open("/");
    const other = await context.newPage();
    await other.goto(`${ORIGIN}/sources`);
    await settled(other);
    await opener(page).tap();
    await press(sheet(page), "Sign out").tap();
    expect(await signInLine(page)).toBe(LEFT("Microsoft"));
    expect(pathOf(page)).toBe("/");
    expect(await signInLine(other)).toBe(LEFT("Microsoft"));
    expect((await a.fetch("/api/v1/session")).status).toBe(401);
  });

  it("lets the provider offer the choice after Use another account", async () => {
    const { page, open } = await phone(a);
    await open("/menu");
    await press(page, "Use another account").tap();
    const link = page.getByRole("link", { name: "Continue with Google" });
    await link.waitFor();
    expect(await link.getAttribute("href")).toContain("choose=account");
    expect((await a.fetch("/api/v1/session")).status).toBe(401);
  });

  it("is off without a connection and says why", async () => {
    const { page, open, context } = await phone(a);
    await open("/");
    const sent: string[] = [];
    page.on("request", (request) => sent.push(new URL(request.url()).pathname));
    await context.setOffline(true);
    await opener(page).tap();
    await sheet(page)
      .getByText("Signing out needs a connection. You stay signed in on this device until then.")
      .waitFor();
    for (const name of ["Sign out", "Use another account"]) {
      expect(await press(sheet(page), name).getAttribute("aria-disabled")).toBe("true");
      await press(sheet(page), name).tap({ force: true });
    }
    expect(sent).not.toContain("/api/v1/session/logout");
    await context.setOffline(false);
  });

  it("keeps everything and says so when the answer does not arrive", async () => {
    const { page, open, context } = await phone(a);
    await open("/");
    await context.route("**/api/v1/session/logout", (route) => route.abort());
    await opener(page).tap();
    await press(sheet(page), "Sign out").tap();
    expect(await sheet(page).getByRole("alert").innerText()).toBe(
      "Sign-out did not arrive. You are still signed in. Try again.",
    );
    await context.unroute("**/api/v1/session/logout");
    await press(sheet(page), "Sign out").tap();
    await signInLine(page);
  });

  it("asks once when something typed on the page was not sent", async () => {
    const { page, open } = await phone(a);
    await page.setViewportSize({ width: 1280, height: 844 });
    await open("/sources/mail-setup");
    await page.getByLabel("Address of the task").fill("https://example.test/fire");
    await opener(page).tap();
    await press(sheet(page), "Sign out").tap();
    await sheet(page).getByText("What you typed here was not sent. Sign out and lose it?").waitFor();
    await press(sheet(page), "Stay").tap();
    expect((await a.fetch("/api/v1/session")).status).toBe(200);
    await press(sheet(page), "Use another account").tap();
    await press(sheet(page), "Sign out").tap();
    await signInLine(page);
    expect(await page.getByRole("link", { name: "Continue with Google" }).getAttribute("href")).toContain(
      "choose=account",
    );
  });
});

describe("the layout", () => {
  it("stands on every page of a wide screen and opens a panel below the button", async () => {
    const { page, open } = await phone(a);
    await page.setViewportSize({ width: 1280, height: 844 });
    for (const path of ["/", "/sources", "/settings"]) {
      await open(path);
      await opener(page).tap();
      const [button, panel] = [await opener(page).boundingBox(), await sheet(page).boundingBox()];
      if (!button || !panel) throw new Error("one of the two is not there");
      expect(panel.y).toBeGreaterThanOrEqual(button.y + button.height);
      expect(Math.abs(panel.x + panel.width - (button.x + button.width))).toBeLessThan(80);
      expect(panel.width).toBeLessThan(500);
    }
  });

  it.each([
    ["en", 1.35, 390],
    ["zh-CN", 1.35, 390],
    ["en", 3.1, 390],
    ["en", 1, 320],
  ])("fits in %s at the text size %d on %d points", async (chosen, type, width) => {
    const { page, open } = await phone(a, { chosen, type, face: "DejaVu Sans" });
    if (width !== 390) await page.setViewportSize({ width, height: 844 });
    await open("/");
    expect([await overflow(page), await smallTargets(page)]).toEqual([[], []]);
    await opener(page).tap();
    await sheet(page).waitFor();
    expect([await overflow(page), await smallTargets(page)]).toEqual([[], []]);
    await open("/menu");
    expect([await overflow(page), await smallTargets(page)]).toEqual([[], []]);
  });
});
