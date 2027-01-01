// W-05 on the screen of the phone: every number is the number of the service, a second person sees nothing of the first,
// and only static files stay on the device (FX-HOME-0412, AT-31; evidence class simulation).
import { randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { idOf, type Place, seedHome0412 } from "@aidar/db/testing";
import { loadFixtures } from "@aidar/fixtures";
import type { Page } from "playwright-core";
import { beforeAll, describe, expect, it } from "vitest";
import { type Browser, listedPerson, pinClock, useStack } from "../../api/test/stack.ts";
import { ORIGIN } from "../../api/test/worker.ts";
import {
  accessibility,
  become,
  newPerson,
  overflow,
  type Phone,
  pathOf,
  SAFE,
  SCREEN,
  settled,
  smallTargets,
  tap,
  textOf,
  usePhone,
} from "./phone.ts";

const stack = useStack("web_home");
const phone = usePhone(stack);
const fixture = loadFixtures().get("FX-HOME-0412") as unknown as {
  clock: { as_of: string };
  items: { id: string; title: string; service: string }[];
  expected: { counts: Record<string, number> };
};
const COUNTS = Object.keys(fixture.expected.counts);
// Words of the first person that no screen of another person, and no copy on the device, may hold.
const PRIVATE = ["bank statement", "renewal decision", "body shop", "Harbourline", "Renewal quote", "Issuing bank"];

let a: Browser;
let b: Browser;
let tenant: string;
const id = (name: string) => idOf(tenant, name);

const person = () => newPerson(stack);
beforeAll(async () => {
  await pinClock(stack, fixture.clock.as_of);
  const [first, second] = [await person(), await person()];
  [a, b, tenant] = [first.browser, second.browser, first.place.tenant];
  await seedHome0412(stack.admin, { "WS-A": first.place, "WS-B": second.place });
});

// biome-ignore lint/suspicious/noExplicitAny: a body is read freely. The suites of the service check its contract.
type Body = any;
const json = async (browser: Browser, path: string): Promise<Body> => (await browser.fetch(path)).json();

/** The figures on Today by their bucket, as a person reads them. */
const figures = (page: Page): Promise<Record<string, string>> =>
  page
    .locator("main [data-bucket]")
    .evaluateAll((links) =>
      Object.fromEntries(
        links.map((link) => [link.getAttribute("data-bucket"), link.querySelector("[data-figure]")?.textContent]),
      ),
    );
async function figuresOfService(browser: Browser): Promise<Record<string, string>> {
  const { data } = await json(browser, "/api/v1/home");
  return Object.fromEntries(
    Object.entries<Body>(data.counts).map(([name, { value }]) => [name, value === null ? "–" : `${value}`]),
  );
}
const rowsOf = (page: Page): Promise<string[]> =>
  page.locator("main .list a.row").evaluateAll((links) => links.map((link) => link.getAttribute("href") as string));

describe("the counts on the screen", () => {
  it("equal the counts of the service and of the fixture", async () => {
    const { page, open } = await phone(a);
    await open("/");
    const shown = await figures(page);
    expect(shown).toEqual(await figuresOfService(a));
    expect(shown).toEqual(Object.fromEntries(COUNTS.map((name) => [name, `${fixture.expected.counts[name]}`])));
  });
  it.each(COUNTS)("open the counted set: %s", async (bucket) => {
    const { page, open } = await phone(a);
    await open("/");
    const figure = (await figures(page))[bucket];
    // The agenda has a page of its own. Its set for this snapshot stands behind the filter of the lists.
    if (bucket === "agenda_today") {
      expect(await page.locator("main [data-bucket=agenda_today]").getAttribute("href")).toBe("/agenda");
      await open("/attention?bucket=agenda_today");
    } else await tap(page, `main [data-bucket=${bucket}]`);
    const { snapshot } = await json(a, "/api/v1/home");
    const list = await json(a, `/api/v1/attention?snapshot=${snapshot}&bucket=${bucket}`);
    expect(await page.locator(".shown").getAttribute("data-shown")).toBe(figure);
    expect(await rowsOf(page)).toEqual(list.data.rows.map((row: Body) => `/item/${row.record_id}`));
    expect(await page.locator(".filters a[aria-current=page] b").innerText()).toBe(figure);
  });
  it("open a proposed change with the value before and the value after", async () => {
    const { page, open } = await phone(a);
    await open("/attention?bucket=approval_needed");
    const { snapshot } = await json(a, "/api/v1/home");
    const { data } = await json(a, `/api/v1/attention?snapshot=${snapshot}&bucket=approval_needed`);
    const proposed = data.rows.find((row: Body) => row.next_action?.kind === "review_change");
    await tap(page, `main a[href='/item/${proposed.record_id}']`);
    await settled(page);
    const words = await textOf(page);
    expect(words).toContain("14:00");
    expect(words).toContain("15:00");
  });
  it("show a dash and never a zero for what no source has verified", async () => {
    const { browser, place } = await person();
    await seedHome0412(stack.admin, { "WS-A": place, "WS-B": (await person()).place });
    await stack.admin.query(
      "update source.connection set state = 'disconnected' where tenant_id = $1 and connection_id = $2",
      [place.tenant, idOf(place.tenant, "SRC-A-OUTLOOK")],
    );
    const { page, open } = await phone(browser);
    await open("/");
    const shown = await figures(page);
    expect(shown).toEqual(await figuresOfService(browser));
    expect(shown.processing_failures).toBe("–");
    expect(await textOf(page)).toMatch(/unknown since .*, not zero\./);
    await tap(page, "a.line[href='/sources']");
    const { coverage } = await json(browser, "/api/v1/home");
    const lines = (name: string) => page.getByRole("table", { name }).locator("tbody tr").count();
    expect(await lines("Sources that are not verified")).toBe(coverage.gaps.length);
    expect(await lines("Sources read by notification only")).toBe(coverage.event_only.length);
  });
  it("say that sources were verified only when every source was", async () => {
    const { browser, place } = await person();
    await seedHome0412(stack.admin, { "WS-A": place, "WS-B": (await person()).place });
    // Nothing is overdue in Aidar's own records, so the count itself needs no source.
    await stack.admin.query("update life.obligation set state = 'done' where tenant_id = $1", [place.tenant]);
    await stack.admin.query("update life.proposal set state = 'rejected' where tenant_id = $1", [place.tenant]);
    const { page, open } = await phone(browser);
    const line = () => page.locator("section.appointment .with-icon").innerText();
    await open("/");
    expect(await line()).toMatch(/^No overlap\. Calendar verified 08:30\.$/);
    expect(await textOf(page)).toContain("Every source was verified");
    await open("/attention?bucket=overdue");
    expect(await textOf(page)).toMatch(/Nothing here\. Verified at 08:35 across 6 sources\./);

    const change = "update source.connection set state = $2 where tenant_id = $1 and connection_id = $3";
    const calendar = idOf(place.tenant, "SRC-A-CAL");
    await stack.admin.query(change, [place.tenant, "disconnected", calendar]);
    await open("/attention?bucket=overdue");
    expect(await textOf(page)).toContain("Nothing in Aidar's records. Not verified: 1 of 6 sources.");
    expect(await textOf(page)).not.toContain("Verified at");
    await open("/");
    expect(await line()).toBe("The calendar is not verified.");
    expect(await textOf(page)).not.toContain("Every source was verified");
    await stack.admin.query(change, [place.tenant, "active", calendar]);
  });
  it("name the day of a calendar that was verified on another one", async () => {
    const { browser, place } = await person();
    await seedHome0412(stack.admin, { "WS-A": place, "WS-B": (await person()).place });
    // Aidar expects no check of the calendar between this evening and the next morning.
    const night =
      "update source.coverage set slot_times = '{22:00}', verified_through = '2027-04-11T22:05-04' where tenant_id = $1 and connection_id = $2";
    await stack.admin.query(night, [place.tenant, idOf(place.tenant, "SRC-A-CAL")]);
    const { page, open } = await phone(browser);
    await open("/");
    expect(await page.locator("section.appointment .with-icon").innerText()).toBe(
      "No overlap. Calendar verified Sun 11 Apr 22:05.",
    );
  });
  it("start with an empty workspace that shows no zero", async () => {
    const { browser } = await person();
    const { page, open } = await phone(browser);
    await open("/");
    expect(new Set(Object.values(await figures(page)))).toEqual(new Set(["–"]));
    expect(await textOf(page)).toContain("Your workspace is empty");
  });
});

describe("a change while the page is open", () => {
  const finish = async ({ tenant: own }: Place, name: string) => {
    const values = [own, idOf(own, name)];
    await stack.admin.query(
      "update life.obligation set state = 'done' where tenant_id = $1 and obligation_id = $2",
      values,
    );
    // Every write of the service moves this number in its own transaction.
    await stack.admin.query("update ops.tenant_clock set change_seq = change_seq + 1 where tenant_id = $1", [own]);
  };
  it("waits for the person on Today, and counts a list again with its total", async () => {
    const { browser, place } = await person();
    await seedHome0412(stack.admin, { "WS-A": place, "WS-B": (await person()).place });
    const { page, open } = await phone(browser);
    await page.clock.install();
    await open("/");
    const before = await figures(page);
    await finish(place, "A");
    await page.clock.fastForward(61_000);
    await page.getByText("A newer count of").waitFor();
    expect(await figures(page)).toEqual(before); // nothing moves under the finger
    await tap(page, "button.line");
    const after = await figures(page);
    expect(after).toEqual(await figuresOfService(browser));
    expect([before.needs_attention, after.needs_attention]).toEqual(["5", "4"]);

    await finish(place, "D");
    await tap(page, "main [data-bucket=needs_attention]");
    await page.getByText("The list changed.").waitFor();
    expect(await page.locator(".shown").getAttribute("data-shown")).toBe("3");
    await tap(page, "nav.tabs a[href='/']");
    expect((await figures(page)).needs_attention).toBe("3");
  });
});

describe("the first view of the phone", () => {
  it("holds the counts, the first decision and the next appointment above the tab bar", async () => {
    const { page, open } = await phone(a);
    await open("/");
    const box = async (selector: string) =>
      (await page.locator(selector).boundingBox()) as { y: number; height: number };
    const tabs = await box("nav.tabs");
    expect(tabs.y + tabs.height).toBe(SCREEN.height);
    for (const selector of [".attention", ".lead", ".appointment"]) {
      const { y, height } = await box(selector);
      expect(y).toBeGreaterThanOrEqual(SAFE.top);
      expect([selector, y + height <= tabs.y]).toEqual([selector, true]);
    }
    expect(await page.locator(".appointment-time").innerText()).toBe("11:30");
  });
  it("comes back to the same place after a record", async () => {
    const { page, open } = await phone(a);
    await open("/attention");
    await page.evaluate(() => scrollTo(0, 420));
    const before = await page.evaluate(() => scrollY);
    await page.locator(`main .list a.row[href='/item/${id("D")}']`).click();
    await settled(page);
    expect([pathOf(page), await page.evaluate(() => scrollY)]).toEqual([`/item/${id("D")}`, 0]);
    expect(await page.locator("nav.position p").innerText()).toBe("5 of 5 in Needs attention");
    await tap(page, "header a, header button");
    expect([pathOf(page), await page.evaluate(() => scrollY)]).toEqual(["/attention", before]);
    expect(before).toBeGreaterThan(300);
  });
});

describe("one record", () => {
  it("compares the term with the quotes, and calls no figure a payment", async () => {
    const { page, open } = await phone(a);
    const { record_id } = (await json(a, "/api/v1/home")).data.next_items[1];
    await open(`/item/${record_id}`);
    const table = page.getByRole("table", { name: "Present term and quotes compared" });
    expect(await table.locator("tbody tr").allInnerTexts()).toEqual([
      expect.stringMatching(/^Present term\s+Current\s+1,380\.00\s+Baseline$/),
      expect.stringMatching(/^Quote, revision 1\s+Replaced\s+1,495\.00\s+Replaced$/),
      expect.stringMatching(/^Quote, revision 2\s+Current\s+1,460\.00\s+\+80\.00 \(\+5\.8%\)$/),
      expect.stringMatching(/^Payment evidence\s+–\s+Missing$/),
    ]);
  });
  it("is overdue on its own page as in the list, when its time has passed today", async () => {
    const { page, open } = await phone(a);
    await open(`/item/${id("A")}`);
    expect(await page.locator(".lead .chip.tone-overdue").innerText()).toContain("Due today");
  });
  it("shows its evidence in a sheet that closes back onto the record", async () => {
    const { page, open } = await phone(a);
    const { record_id } = (await json(a, "/api/v1/home")).data.next_items[1];
    const { data } = await json(a, `/api/v1/events/${record_id}`);
    await open(`/item/${record_id}`);
    await page.getByRole("link", { name: "Evidence map" }).tap();
    const sheet = page.getByRole("dialog");
    expect(await sheet.locator("tbody tr").count()).toBe(data.evidence.length);
    expect(await sheet.locator(".map-node").count()).toBe(data.evidence.length + 1);
    await page.keyboard.press("Escape");
    await sheet.waitFor({ state: "detached" });
    expect(pathOf(page)).toBe(`/item/${record_id}`);
    // Opened by its own address, there is no page of Aidar to go back to.
    await open(`/item/${record_id}/evidence`);
    await sheet.getByRole("button", { name: "Close" }).tap();
    await sheet.waitFor({ state: "detached" });
    expect(pathOf(page)).toBe(`/item/${record_id}`);
  });
  it("opens an original at its provider, and tells the provider nothing about the page", async () => {
    const { context, page, open } = await phone(a);
    const { record_id } = (await json(a, "/api/v1/home")).data.next_items[1];
    const { data } = await json(a, `/api/v1/events/${record_id}`);
    const source = data.evidence.find((one: Body) => one.available);
    const answer = await a.fetch(`/api/v1/evidence/${source.id}/open`);
    const target = answer.headers.get("location") as string;
    expect([answer.status, new URL(target).protocol]).toEqual([302, "https:"]);
    await open(`/item/${record_id}`);
    const left = context.waitForEvent("request", (request) => !request.url().startsWith(ORIGIN));
    await page.locator(`main a[href='/api/v1/evidence/${source.id}/open']`).tap();
    const request = await left;
    expect(request.url()).toBe(target);
    expect(request.headers()).not.toHaveProperty("referer");
    expect(pathOf(page)).toBe(`/item/${record_id}`);
  });
});

describe("a second person", () => {
  const refusedPage = async ({ page, open }: Phone, path: string) => {
    await open(path);
    return textOf(page);
  };
  it("sees nothing of the first, and an address of the first says what an unknown one says", async () => {
    const other = await phone(b);
    const { data } = await json(a, `/api/v1/events/${id("EVT-RENEWAL-2027")}`);
    const pages = [await refusedPage(other, "/"), await refusedPage(other, "/attention")];
    expect(await rowsOf(other.page)).toEqual([]);
    pages.push(await refusedPage(other, "/agenda"), await refusedPage(other, "/sources"));
    const unknown = await refusedPage(other, `/item/${randomUUID()}`);
    expect(unknown).toContain("This link does not open anything in your account.");
    for (const name of ["A", "B", "C", "D", "E", "EV-1", "EVT-RENEWAL-2027"])
      expect([name, await refusedPage(other, `/item/${id(name)}`)]).toEqual([name, unknown]);
    expect(await refusedPage(other, `/item/${id("EVT-RENEWAL-2027")}/evidence`)).toBe(unknown);
    const nothing = await refusedPage(other, `/api/v1/evidence/${randomUUID()}/open`);
    expect(nothing).toContain("This link does not open anything in your account.");
    for (const { id: evidence } of data.evidence)
      expect(await refusedPage(other, `/api/v1/evidence/${evidence}/open`)).toBe(nothing);
    for (const text of [...pages, unknown, nothing])
      for (const word of PRIVATE) expect(text.toLowerCase()).not.toContain(word.toLowerCase());
  });
  it("finds nothing of the first on the same phone, also with Back", async () => {
    const { browser, place } = await person();
    await seedHome0412(stack.admin, { "WS-A": place, "WS-B": (await person()).place });
    const { context, page, open } = await phone(browser);
    await open("/");
    await tap(page, "main [data-bucket=needs_attention]");
    await tap(page, "main .list a.row");
    expect(await textOf(page)).toContain("bank statement");
    await tap(page, "nav.tabs a[href='/']");
    await tap(page, "header a[href='/menu']");
    await page.getByRole("button", { name: "Sign out" }).tap();
    await page.getByRole("link", { name: "Continue with Google" }).waitFor();
    const seen = [await textOf(page)];
    expect((await browser.fetch("/api/v1/session")).status).toBe(401);
    await page.goBack();
    await settled(page);
    seen.push(await textOf(page));
    await become(context, b);
    await page.reload();
    await settled(page);
    seen.push(await textOf(page));
    for (;;) {
      await page.goBack();
      if (!page.url().startsWith(ORIGIN)) break; // the empty page before the first one
      await settled(page);
      seen.push(await textOf(page));
    }
    for (const text of seen) for (const word of PRIVATE) expect(text.toLowerCase()).not.toContain(word.toLowerCase());
  });
  it("clears the other open tabs of the first", async () => {
    const { browser, place } = await person();
    await seedHome0412(stack.admin, { "WS-A": place, "WS-B": (await person()).place });
    const { context, page, open } = await phone(browser);
    await open("/attention");
    const tab = await context.newPage();
    await tab.goto(`${ORIGIN}/menu`);
    await settled(tab);
    await tab.getByRole("button", { name: "Sign out" }).tap();
    await page.getByText("Continue with Google").waitFor();
    expect(await textOf(page)).not.toContain("bank statement");
  });
});

describe("signing in", () => {
  it("brings the person to the address that was asked for", async () => {
    const { page, open, signInWithGoogle } = await phone(null);
    await open("/agenda");
    expect(await textOf(page)).toContain("Sign in to open this link.");
    await signInWithGoogle(listedPerson().subject);
    expect(pathOf(page)).toBe("/agenda");
    expect(await page.locator("h1").innerText()).toBe("Agenda");
  });
  it("says that the session ended, and shows nothing of it", async () => {
    const { browser, place } = await person();
    await seedHome0412(stack.admin, { "WS-A": place, "WS-B": (await person()).place });
    const { page, open } = await phone(browser);
    await open("/");
    await browser.post("/api/v1/session/logout");
    await tap(page, "main [data-bucket=needs_attention]");
    await page.getByRole("link", { name: "Continue with Google" }).waitFor();
    const text = await textOf(page);
    for (const word of PRIVATE) expect(text.toLowerCase()).not.toContain(word.toLowerCase());
    expect(await page.locator("main .line").innerText()).toBe("You were signed out. Sign in to go on.");
  });
  it("explains a refused return from the provider", async () => {
    const { page, open } = await phone(null);
    await open("/auth/google/callback?error=access_denied&state=none");
    expect(pathOf(page)).toBe("/");
    expect(await page.locator("main .line").innerText()).toBe("Sign-in was not finished. Nothing was created.");
  });
});

describe("the device", () => {
  it("keeps the static files of the build and nothing of the person", async () => {
    const { page, open } = await phone(a);
    await open("/");
    await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
    const { record_id } = (await json(a, "/api/v1/home")).data.next_items[1];
    for (const path of ["/", "/attention", "/agenda", `/item/${record_id}/evidence`, "/sources", "/menu", "/settings"])
      await open(path);
    expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
    const kept = await page.evaluate(async () => {
      const files: { path: string; body: string }[] = [];
      for (const name of await caches.keys())
        for (const request of await (await caches.open(name)).keys()) {
          const answer = await (await caches.open(name)).match(request);
          files.push({ path: new URL(request.url).pathname, body: (await answer?.text()) ?? "" });
        }
      const databases = await indexedDB.databases();
      return { files, databases, local: Object.keys(localStorage), session: { ...sessionStorage } };
    });
    const root = resolve(import.meta.dirname, "../../../dist/web");
    const built = readdirSync(root, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => `${entry.parentPath.slice(root.length)}/${entry.name}`)
      .filter((path) => !["/_headers", "/sw.js", "/index.html"].includes(path));
    expect(kept.files.map(({ path }) => path).sort()).toEqual([...built, "/"].sort());
    for (const { path, body } of kept.files)
      for (const word of PRIVATE) expect([path, body.includes(word)]).toEqual([path, false]);
    const { data } = await a.session();
    expect([kept.databases, kept.local, kept.session]).toEqual([[], [], { "aidar.account": data.account_id }]);
  });
  it("opens without a connection and shows no number, and in an open page the copy with its age", async () => {
    const { context, page, open } = await phone(a);
    await open("/");
    await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
    await context.setOffline(true);
    await page.getByText("You are offline. Copy of 08:35, not current.").waitFor();
    expect(await figures(page)).toEqual(await figuresOfService(a));
    await page.reload();
    await page.getByText("No connection").waitFor();
    const text = await textOf(page);
    expect(text).toContain("Aidar keeps no private copy on this device.");
    expect(await page.locator("[data-figure]").count()).toBe(0);
    for (const word of PRIVATE) expect(text.toLowerCase()).not.toContain(word.toLowerCase());
    await context.setOffline(false);
    await page.locator("main [data-bucket]").first().waitFor();
    expect(await figures(page)).toEqual(await figuresOfService(a));
  });
});

describe("accessibility", () => {
  const screens = async () => {
    const { record_id } = (await json(a, "/api/v1/home")).data.next_items[1];
    return ["/", "/attention", "/agenda", `/item/${record_id}`, `/item/${record_id}/evidence`].concat([
      `/item/${id("A")}`,
      `/item/${randomUUID()}`,
      "/original?reason=moved",
      "/sources",
      "/menu",
      "/settings",
      "/health",
    ]);
  };
  // The design has no dark theme, so the interface looks the same for both settings of the phone. Both are checked.
  describe.each(["light", "dark"] as const)("with the %s setting", (scheme) => {
    it.each([
      ["default", 1, "en-CA"],
      ["default", 1, "zh-CN"],
      ["larger", 1.5, "en-CA"],
      ["double", 2, "en-CA"],
      ["double", 2, "zh-CN"],
      ["largest", 3.1, "en-CA"],
      ["largest", 3.1, "zh-CN"],
    ])("passes at the %s type size (%f, %s)", async (_name, type, locale) => {
      // The large sizes are drawn in a face that is wider than the one of the phone, so that every device has room.
      const look = { scheme, type, locale, ...(type > 1 && { face: "DejaVu Sans" }) };
      const { page, open } = await phone(a, { ...look, chosen: locale === "zh-CN" ? locale : "en" });
      const signedOut = await phone(null, look);
      for (const path of await screens()) {
        await open(path);
        expect([path, await accessibility(page), await overflow(page)]).toEqual([path, [], []]);
      }
      await signedOut.open("/");
      expect([await accessibility(signedOut.page), await overflow(signedOut.page)]).toEqual([[], []]);
    });
  });
  it("gives every target 44 points", async () => {
    const { page, open } = await phone(a);
    for (const path of await screens()) {
      await open(path);
      expect([path, await smallTargets(page)]).toEqual([path, []]);
    }
  });
  it("speaks both languages: of the phone before sign-in, of the account after it, and always the chosen one", async () => {
    const nobody = await phone(null, { locale: "zh-CN" });
    await nobody.open("/");
    const language = (page: Page) => page.evaluate(() => document.documentElement.lang);
    expect(await language(nobody.page)).toBe("zh-Hans");
    expect(await textOf(nobody.page)).toContain("使用 Google 继续");
    const { page, open } = await phone(a, { locale: "zh-CN" });
    await open("/settings");
    expect(await language(page)).toBe("en"); // the account was opened in English
    await page.getByRole("button", { name: "简体中文" }).tap();
    expect(await language(page)).toBe("zh-Hans");
    await open("/");
    expect(await textOf(page)).toContain("需要关注");
    expect(await figures(page)).toEqual(await figuresOfService(a));
  });
});
