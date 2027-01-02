// The page for an account that is not on the access list, and the choice of another account (UX 21.3, ACS 02, N216).
// The service answers the callback of a simulated provider with /?sign_in=not_listed&provider=P#ENTRY.TEXT, and a cookie
// that holds the same TEXT. Evidence class simulation.
import type { BrowserContext } from "playwright-core";
import { beforeAll, describe, expect, it } from "vitest";
import { Browser, listedPerson, useStack } from "../../api/test/stack.ts";
import { ORIGIN } from "../../api/test/worker.ts";
import { accessibility, newPerson, overflow, pathOf, settled, smallTargets, tap, textOf, usePhone } from "./phone.ts";

const stack = useStack("web_refused");
const phone = usePhone(stack);
const COOKIE = "__Host-aidar_refused";
const TENANT = "00000000-0000-4000-8000-000000000000";
const MICROSOFT = `microsoft:${TENANT}:EXAMPLE-NUMBER_of-one-account`;
const GOOGLE = "google:000000000000000000000";
const SIGN_IN = "Sign in to see your number";
const address = (provider: string, fragment?: string) =>
  `/?sign_in=not_listed&provider=${provider}${fragment === undefined ? "" : `#${fragment}`}`;
const mark = (context: BrowserContext, value: string) =>
  context.addCookies([{ name: COOKIE, value, url: ORIGIN, secure: true, httpOnly: false, sameSite: "Lax" }]);
const marks = async (context: BrowserContext) => (await context.cookies(ORIGIN)).filter(({ name }) => name === COOKIE);

let a: Browser;
beforeAll(async () => {
  a = (await newPerson(stack)).browser;
});
/** A phone that the service has just sent back from a sign-in with an account that is not on the list. */
async function refused(
  provider: "google" | "microsoft",
  entry: string,
  options: Parameters<typeof phone>[1] = {},
  who: Browser | null = null,
) {
  const made = await phone(who, options);
  const stranger = new Browser(stack.worker);
  const subject = entry.split(":").at(-1) as string;
  const answer = await stranger.signIn(stack, provider, {
    subject,
    ...(provider === "microsoft" && { tenant: TENANT }),
  });
  const text = stranger.cookies.get(COOKIE) ?? "";
  const location = (answer.headers.get("location") ?? "").replace(ORIGIN, "");
  expect(location).toBe(address(provider, `${entry}.${text}`));
  await mark(made.context, text);
  await made.open(location);
  return { ...made, text };
}

describe("an account that is not on the list", () => {
  it.each([
    ["microsoft", "Microsoft", MICROSOFT],
    ["google", "Google", GOOGLE],
  ] as const)("reads its own number once after a sign-in with %s", async (provider, name, entry) => {
    const { page, context, text } = await refused(provider, entry);
    expect(await page.locator("h2").first().innerText()).toBe(`This ${name} account may not use this Aidar`);
    expect(await page.locator(".account").innerText()).toBe(entry);
    const shown = await textOf(page);
    expect(shown).toContain(`${name} confirmed that it is you.`);
    expect(shown).toContain("Nothing was saved about this try.");
    expect(shown).not.toContain(SIGN_IN);
    expect(shown).not.toContain(text);
    // The number leaves the address and the history at once, and the mark of the service is used up.
    expect(page.url()).toBe(ORIGIN + address(provider));
    expect(await marks(context)).toEqual([]);
    const kept = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, history.state]));
    expect(kept).not.toContain(entry);
    await page.reload();
    await settled(page);
    expect(await textOf(page)).toContain(SIGN_IN);
    expect(await page.locator(".account").count()).toBe(0);
  });
  it("comes back from the provider to this page, and with another account into Aidar", async () => {
    const { page, context, open, signInWithGoogle } = await phone(null);
    await open("/agenda");
    const first = new URL(await signInWithGoogle("somebody-else"));
    expect(await page.locator(".account").innerText()).toBe("google:somebody-else");
    expect(page.url()).toBe(ORIGIN + address("google"));
    expect(await marks(context)).toEqual([]);
    await page.getByRole("button", { name: "Use another account" }).tap();
    await context.unroute("https://accounts.google.com/**");
    const second = new URL(await signInWithGoogle(listedPerson().subject));
    await page.locator("nav.tabs").waitFor();
    expect([first, second].map(({ searchParams }) => searchParams.get("prompt"))).toEqual([null, "select_account"]);
  });
  it("leaves nothing of a person who was taken off the list", async () => {
    const worker = await stack.another({ ALLOWED_USERS: GOOGLE });
    const { page, open } = await phone(a, { worker });
    await open("/");
    await page.getByRole("link", { name: "Continue with Google" }).waitFor();
    expect(await page.locator("nav.tabs").count()).toBe(0);
    expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
  });
  it("links to nothing inside Aidar and asks for no mail address", async () => {
    const { page } = await refused("microsoft", MICROSOFT);
    expect(await page.locator("nav, input, textarea, main a").count()).toBe(0);
  });
  it("copies the number, and says so only when the device took it", async () => {
    const { page, context } = await refused("microsoft", MICROSOFT);
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: ORIGIN });
    await page.getByRole("button", { name: "Copy the number" }).tap();
    await page.getByText("Copied. Give it to the owner of this Aidar.").waitFor();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(MICROSOFT);
    await page.evaluate(() => {
      navigator.clipboard.writeText = () => Promise.reject(new Error("refused"));
    });
    await page.getByRole("button", { name: "Copy the number" }).tap();
    await page.getByText("Not copied. Select the number and copy it by hand.").waitFor();
    expect(await textOf(page)).not.toContain("Copied. Give it");
  });
});

describe("a number that Aidar did not just send", () => {
  const STRANGER = "google:111111111111111111111";
  it.each<[string, string | null, string | undefined]>([
    ["a link without the mark", null, `${STRANGER}.${"x".repeat(43)}`],
    ["a link that guesses another mark", "y".repeat(43), `${STRANGER}.${"x".repeat(43)}`],
    ["a link without any mark in it", "y".repeat(43), STRANGER],
    ["an empty mark on both sides", "", `${STRANGER}.`],
    ["a number of the other provider", "x".repeat(43), `${MICROSOFT}.${"x".repeat(43)}`],
    ["words in place of a number", "x".repeat(43), `google:give%20this%20to%20me.${"x".repeat(43)}`],
    ["no number at all", null, undefined],
  ])("is not shown: %s", async (_, cookie, fragment) => {
    const { page, context, open } = await phone(null);
    if (cookie !== null) await mark(context, cookie);
    await open(address("google", fragment));
    const shown = await textOf(page);
    expect(shown).toContain(SIGN_IN);
    for (const part of ["1111", "0000", "give%20", "give this to me"]) expect(shown).not.toContain(part);
    // Without a number Aidar knows neither the provider nor the account, nor a try (UX thread, 2027-01-01).
    for (const part of ["Google", "confirmed", "Not on the list", "may not use", "Copy the number\n", "this try"])
      expect(shown.split("How to get in")[0]).not.toContain(part);
    expect(shown).not.toContain("Nothing was saved");
    expect(await page.getByRole("button", { name: "Copy the number" }).count()).toBe(0);
    expect(page.url()).toBe(ORIGIN + address("google"));
    expect(await marks(context)).toEqual([]);
  });
  it("leads to the sign-in page, without a question for another account", async () => {
    const { page, open } = await phone(null);
    await open(address("microsoft"));
    await page.getByRole("button", { name: "Sign in", exact: true }).tap();
    const start = await page.getByRole("link", { name: "Continue with Google" }).getAttribute("href");
    expect(start).not.toContain("choose");
    expect(pathOf(page)).toBe("/");
  });
  it("does not take the screen from a person who is signed in", async () => {
    const { page, open } = await phone(a);
    await open(address("google", `${STRANGER}.${"x".repeat(43)}`));
    expect(await textOf(page)).not.toContain("may not use this Aidar");
    await page.locator("nav.tabs").waitFor();
  });
  it("stands above the day of an earlier person when the sign-in itself was refused", async () => {
    const { page } = await refused("google", GOOGLE, {}, a);
    expect(await page.locator(".account").innerText()).toBe(GOOGLE);
    expect(await page.locator("nav.tabs").count()).toBe(0);
  });
});

describe("another account", () => {
  const starts = (page: Awaited<ReturnType<typeof phone>>["page"]) =>
    page
      .locator("main a.button")
      .evaluateAll((all) => all.map((one) => new URL((one as HTMLAnchorElement).href).searchParams.get("choose")));
  it("is asked for at the provider after a refusal, also after a reload", async () => {
    const { page } = await refused("microsoft", MICROSOFT);
    await page.getByRole("button", { name: "Use another account" }).tap();
    await page.getByRole("link", { name: "Continue with Google" }).waitFor();
    expect(pathOf(page)).toBe("/");
    expect(await starts(page)).toEqual(["account", "account"]);
    await page.reload();
    await settled(page);
    expect(await starts(page)).toEqual(["account", "account"]);
    // Back shows the page again, and the number no more.
    await page.goBack();
    await page.getByText(SIGN_IN).waitFor();
  });
  it("ends the session of a person who is still signed in on this phone", async () => {
    const other = (await newPerson(stack)).browser;
    const { page } = await refused("google", GOOGLE, {}, other);
    await page.getByRole("button", { name: "Use another account" }).tap();
    await page.getByRole("link", { name: "Continue with Google" }).waitFor();
    expect(await page.locator("nav.tabs").count()).toBe(0);
    expect(await starts(page)).toEqual(["account", "account"]);
    await page.reload();
    await page.getByRole("link", { name: "Continue with Google" }).waitFor();
  });
  it("stays on the page and says so when that session could not be ended", async () => {
    const other = (await newPerson(stack)).browser;
    const { page, context } = await refused("google", GOOGLE, {}, other);
    await context.route("**/api/v1/session/logout", (route) => route.abort());
    await page.getByRole("button", { name: "Use another account" }).tap();
    await page.getByRole("alert").waitFor();
    expect(await page.locator(".account").innerText()).toBe(GOOGLE);
    expect(await page.locator("nav.tabs").count()).toBe(0);
  });
  it("is no longer asked for after the next sign-in", async () => {
    const { page, signInWithGoogle } = await refused("google", GOOGLE);
    await page.getByRole("button", { name: "Use another account" }).tap();
    await signInWithGoogle(listedPerson().subject);
    await tap(page, "a[href='/menu']");
    await page.getByRole("button", { name: "Sign out" }).tap();
    await page.getByRole("link", { name: "Continue with Google" }).waitFor();
    expect(await starts(page)).toEqual([null, null]);
  });
  it("is not asked for at an ordinary sign-in", async () => {
    const { page, open } = await phone(null);
    await open("/");
    expect(await starts(page)).toEqual([null, null]);
    expect(await textOf(page)).toContain("Only accounts that the owner of this Aidar has listed get in.");
  });
});

describe("the layout", () => {
  it.each(["en", "zh-CN"])("fits in %s without a number", async (chosen) => {
    const { page, open } = await phone(null, { chosen, type: 3.1, face: "DejaVu Sans" });
    await open(address("google"));
    expect(await textOf(page)).toContain(chosen === "en" ? SIGN_IN : "请登录以查看您的编号");
    expect(await overflow(page)).toEqual([]);
    expect(await smallTargets(page)).toEqual([]);
    expect(await accessibility(page)).toEqual([]);
  });
  it.each([
    ["en", 1, 390],
    ["en", 1, 320],
    ["en", 3.1, 390],
    ["zh-CN", 1, 390],
    ["zh-CN", 3.1, 390],
  ])("fits in %s at type size %d and %d points, and passes the accessibility check", async (chosen, type, width) => {
    const short = type > 1 || width === 320;
    const { page } = await refused("microsoft", MICROSOFT, { chosen, type, ...(short && { face: "DejaVu Sans" }) });
    await page.setViewportSize({ width, height: 844 });
    await settled(page);
    expect(await textOf(page)).toContain(chosen === "en" ? "How to get in" : "如何获得访问权");
    expect(await overflow(page)).toEqual([]);
    expect(await smallTargets(page)).toEqual([]);
    expect(await accessibility(page)).toEqual([]);
  });
});
