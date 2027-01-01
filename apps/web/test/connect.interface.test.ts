// SCR-ALLOW (UX 21.8): a person allows or refuses an AI client. Fixture FX-CLIENT-ALLOW covers the rules of the service in
// client-allow.handler.test.ts. Here stands what the person sees and what the page sends.
import { randomUUID } from "node:crypto";
import type { ClientsData } from "@aidar/contracts";
import { grantHealth, put } from "@aidar/db/testing";
import type { Page } from "playwright-core";
import { beforeAll, describe, expect, it } from "vitest";
import {
  AiClient,
  type Browser,
  type ClientData,
  listedPerson,
  placeOf,
  type Tokens,
  useStack,
} from "../../api/test/stack.ts";
import { assistant, backAt, deliver, documents, requestOf } from "./assistant.ts";
import { accessibility, newPerson, overflow, pathOf, settled, smallTargets, textOf, usePhone } from "./phone.ts";

const stack = useStack("web_connect", { simulators: [documents] });
const phone = usePhone(stack);
let a: Browser;
let place: Awaited<ReturnType<typeof placeOf>>;
let managed: string;
beforeAll(async () => {
  ({ browser: a } = await newPerson(stack));
  place = await placeOf(a);
  managed = randomUUID();
  await put(stack.admin, "access.subject", {
    ...{ tenant_id: place.tenant, subject_id: managed, kind: "dependent", display_alias: "Riley" },
    managed_by_account_id: place.account,
  });
  await grantHealth(stack.admin, place, place, managed, "health.read");
});

const ASKED = ["aidar.search", "aidar.events.write", "aidar.meetings.write", "aidar.health.read", "aidar.health.write"];
const ask = (client: ClientData, scopes = ASKED) => requestOf(stack.worker, client, scopes);
const panel = (page: Page, title: string) =>
  page.locator(".panel").filter({ has: page.getByRole("heading", { name: title }) });
/** The row whose header starts with this name. A person has a second line there. */
const row = (page: Page, name: string) =>
  page.getByRole("row").filter({ has: page.getByRole("rowheader", { name: new RegExp(`^${name}`) }) });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const connected = async (person = a) =>
  ((await (await person.fetch("/api/v1/clients")).json()) as { data: ClientsData }).data.clients;
/** The account was opened in English, so the person has to choose Chinese on the phone. */
const spoken = (locale: string) => ({ locale, chosen: locale === "zh-CN" ? locale : "en" });
const SOMEBODY = /health records/;

describe("the page", () => {
  it("names who asks, starts with the areas on and with all health off, and leads nowhere into Aidar", async () => {
    const { page, open } = await phone(a);
    await open((await ask(assistant())).path);
    const text = await textOf(page);
    expect(text).toContain("Assistant C asks for access to your Aidar");
    expect(await row(page, "Name").innerText()).toContain("Its own word");
    expect(await row(page, "Address").innerText()).toMatch(/assistant-c\.example\.com[\s\S]*Verified/);
    expect(await row(page, "Your answer goes to").innerText()).toMatch(/assistant-c\.example\.com[\s\S]*Same address/);
    const switches = await page
      .getByRole("switch")
      .evaluateAll((all) => all.map((one) => [one.firstChild?.textContent, one.getAttribute("aria-checked")]));
    const health = switches.filter(([name]) => SOMEBODY.test(name as string));
    expect(switches.filter(([name]) => !SOMEBODY.test(name as string))).toEqual([
      ["Allow: Search and history", "true"],
      ["Allow: Mail and source events", "true"],
      ["Allow: Meeting notes", "true"],
    ]);
    expect(health.map(([, on]) => on)).toEqual(health.map(() => "false"));
    expect(health.map(([name]) => name)).toContain("Read the health records of Riley");
    expect(health.map(([name]) => name)).not.toContain("Add health records for Riley");
    expect(await panel(page, "Your answer").innerText()).toMatch(/Health\s+Not included/);
    expect(await page.locator("a:not(.skip), nav, img, input").count()).toBe(0);
  });

  it("sends what the switches say, and the client gets that and no more", async () => {
    const client = assistant();
    const { ai, path } = await ask(client);
    const { page, open } = await phone(a);
    await open(path);
    await page.getByRole("switch", { name: "Allow: Meeting notes" }).tap();
    await page.getByRole("switch", { name: "Read the health records of Riley" }).tap();
    const said = await panel(page, "Your answer").innerText();
    expect(said).toMatch(
      /Reads\s+Basics, Search and history\s+Writes\s+Mail and source events\s+Health\s+Reads the health records of Riley/,
    );
    const told = await backAt(page, client, () => button(page, "Allow this, with health").tap());
    const tokens = (await (await ai.exchange(told.get("code") ?? "")).json()) as Tokens;
    expect(tokens.scope.split(" ").sort()).toEqual([
      ...["aidar.context", "aidar.events.write", "aidar.health.read", "aidar.search"],
    ]);
    const [entry] = await connected();
    expect(entry?.health).toEqual([{ person: managed, read: true, add: false }]);
  });

  it("sends a refusal back, and the client learns nothing else", async () => {
    const client = assistant();
    const { path } = await ask(client);
    const { page, open } = await phone(a);
    await open(path);
    const before = await connected();
    const told = await backAt(page, client, () => button(page, "Refuse").tap());
    expect([told.get("error"), told.get("code")]).toEqual(["access_denied", null]);
    expect(await connected()).toEqual(before);
    // The page of the answer is not in the history of the browser.
    await open(path);
    expect(await textOf(page)).toMatch(/You answered this request at \d\d:\d\d\. Nothing changes now\./);
    expect(await page.getByRole("button").count()).toBe(0);
  });

  it("gives both answers the same size and weight", async () => {
    const { page, open } = await phone(a);
    await open((await ask(assistant())).path);
    const looks = await page.locator(".answers button").evaluateAll((all) =>
      all.map((one) => {
        const { fontWeight, backgroundColor, color, borderColor } = getComputedStyle(one);
        const { width, height } = one.getBoundingClientRect();
        return {
          fontWeight,
          backgroundColor,
          color,
          borderColor,
          width: Math.round(width),
          height: Math.round(height),
        };
      }),
    );
    expect(looks).toHaveLength(2);
    expect(looks[0]).toEqual(looks[1]);
  });
});

describe("a very long address", () => {
  const LONG = "assistant.example.com.sign-in.oauth.verification.other-owner.test";
  const client = () => assistant({ host: LONG, path: `client/${"x".repeat(300)}.json` });
  it.each([
    ["en-CA", 1],
    ["zh-CN", 1],
    ["en-CA", 3.1],
  ])("still shows the whole domain of the client and of its return address, in %s at %d", async (locale, type) => {
    const { page, open } = await phone(a, { ...spoken(locale), type });
    await open((await ask(client())).path);
    const domains = page.locator(".domain");
    // The address, the place that receives the answer, and the line at the buttons.
    expect(await domains.allTextContents()).toEqual([LONG, LONG, LONG]);
    for (const domain of await domains.all()) {
      await domain.scrollIntoViewIfNeeded();
      const hidden = await domain.evaluate((element) => {
        const texts = [...element.childNodes].filter((node) => node.nodeType === 3) as Text[];
        const bad: string[] = [];
        for (const node of texts)
          for (let at = 0; at < node.length; at += 1) {
            const range = document.createRange();
            range.setStart(node, at);
            range.setEnd(node, at + 1);
            const { left, right, top, bottom } = range.getBoundingClientRect();
            element.scrollIntoView({ block: "center" });
            const inside = left >= 0 && right <= document.documentElement.clientWidth && bottom > top;
            const cut = element.closest("td, p") as HTMLElement;
            if (!inside || cut.scrollWidth > cut.clientWidth + 1) bad.push(node.data[at] as string);
          }
        return bad;
      });
      expect(hidden).toEqual([]);
    }
  });
});

describe("a client that Aidar cannot check", () => {
  it("on this device gets the warning, no check mark, and keeps nothing of an earlier access", async () => {
    const client = assistant({ redirect: "http://127.0.0.1:8123/callback" });
    await new AiClient(stack.worker, client).connect(a, ["aidar.context", "aidar.search"]);
    const { page, open } = await phone(a);
    await open((await ask(client, ["aidar.search"])).path);
    const text = await textOf(page);
    expect(text).toContain("A program on this device gets the answer. Any program here could use this name.");
    expect(text).toContain("For information only.");
    expect(text).not.toContain("Verified");
    expect(text).not.toContain("Kept");
    expect(await row(page, "Your answer goes to").innerText()).toContain("127.0.0.1:8123");
    await button(page, "Allow this").waitFor();
  });
});

describe("a client that asks for more", () => {
  it("shows now beside asked for, keeps what it has, and adds only what is allowed", async () => {
    const client = assistant({ name: "Assistant B" });
    await new AiClient(stack.worker, client).connect(
      a,
      ["aidar.context", "aidar.search"],
      [{ person: managed, read: true, add: false }],
    );
    const { ai, path } = await ask(client, ["aidar.search", "aidar.meetings.write"]);
    const { page, open } = await phone(a);
    await open(path);
    expect(await textOf(page)).toContain("Assistant B asks for more");
    expect(await row(page, "Riley").innerText()).toContain("Kept");
    expect(await panel(page, "Your answer").innerText()).toMatch(
      /Writes\s+Meeting notes \(new\)\s+Health\s+Reads the health records of Riley/,
    );
    await button(page, "Keep as it is").waitFor();
    const told = await backAt(page, client, () => button(page, "Allow the change").tap());
    const tokens = (await (await ai.exchange(told.get("code") ?? "")).json()) as Tokens;
    expect(tokens.scope).toContain("aidar.meetings.write");
    const own = (await connected()).filter((one) => one.name === "Assistant B");
    expect(own.map((one) => [one.scopes.length, one.health])).toEqual([
      [4, [{ person: managed, read: true, add: false }]],
    ]);
  });
});

describe("a request that is no longer open", () => {
  it.each(["/connect?problem=request_not_trusted", "/connect?request=forged", "/connect"])(
    "%s allows nothing and leads to nobody",
    async (path) => {
      const { page, open } = await phone(a);
      await open(path);
      expect(await textOf(page)).toContain("This request cannot be trusted. Nothing was allowed");
      expect(await page.locator("a:not(.skip), button").count()).toBe(0);
    },
  );
  it("says so when its time is over while the page is open, and forgets who asked", async () => {
    const { page, open } = await phone(a);
    await page.clock.install();
    const { path } = await ask(assistant());
    await open(path);
    expect(await textOf(page)).toContain("Assistant C");
    await page.route("**/api/v1/connections/describe", async (route) => {
      const told = (await (await deliver(route, a)).json()) as object;
      await route.fulfill({ json: { ...told, data: { state: "ended" } } });
    });
    await page.clock.fastForward("10:02");
    await page.getByText("This request has ended. Nothing was allowed. Start again in the assistant.").waitFor();
    expect(await textOf(page)).not.toContain("Assistant C");
  });
  it("belongs to the account that answered it", async () => {
    const client = assistant();
    const { path } = await ask(client);
    const { page, open } = await phone(a);
    await open(path);
    await backAt(page, client, () => button(page, "Refuse").tap());
    const { browser: b } = await newPerson(stack);
    const other = await phone(b);
    await other.open(path);
    expect(await textOf(other.page)).toContain("This request has ended.");
  });
});

describe("an answer that did not arrive", () => {
  it("is not called refused or allowed, and the same answer again counts once", async () => {
    const client = assistant();
    const { ai, path } = await ask(client, ["aidar.search"]);
    const { page, open } = await phone(a);
    await open(path);
    const before = (await connected()).length;
    // The service gets the answer, and its reply is lost on the way.
    const statuses: number[] = [];
    await page.route("**/api/v1/connections", async (route) => {
      statuses.push((await deliver(route, a)).status);
      await route.abort();
    });
    await button(page, "Allow this").tap();
    await page.getByText("it is not known whether your answer arrived").waitFor();
    expect(statuses).toEqual([200]);
    await page.unroute("**/api/v1/connections");
    const told = await backAt(page, client, () => button(page, "Allow this").tap());
    expect((await ai.exchange(told.get("code") ?? "")).status).toBe(200);
    expect((await connected()).length).toBe(before + 1);
  });
  it("says that nothing was allowed when the service refuses it", async () => {
    const { page, open } = await phone(a);
    await open((await ask(assistant())).path);
    await page.route("**/api/v1/connections", (route) =>
      route.fulfill({ status: 403, json: { contract: "1.0", code: "DENIED", request_id: randomUUID() } }),
    );
    await button(page, "Allow this").tap();
    await page.getByText("Your answer was not saved. Nothing was allowed. Try again.").waitFor();
    expect(pathOf(page)).toBe("/connect");
  });
});

describe("a person who is not signed in", () => {
  it("reads nothing of the request, signs in, and comes back to it", async () => {
    const { page, open, signInWithGoogle } = await phone(null);
    // A state as long as real assistants send it.
    const ai = new AiClient(stack.worker, assistant());
    await open(`/connect?request=${await ai.request({ state: "s".repeat(500), scope: ASKED.join(" ") })}`);
    const text = await textOf(page);
    expect(text).toContain("An AI client asks for access to your Aidar. Sign in first.");
    expect(text).not.toContain("Assistant C");
    await signInWithGoogle(listedPerson().subject);
    await page.getByRole("heading", { name: "Assistant C asks for access to your Aidar" }).waitFor();
  });
  it("can change the account and keeps the request", async () => {
    const { browser } = await newPerson(stack);
    const { page, open } = await phone(browser);
    const { path } = await ask(assistant());
    await open(path);
    await page.getByRole("button", { name: /Change account$/ }).tap();
    await page.getByText("An AI client asks for access to your Aidar.").waitFor();
    expect(page.url().endsWith(path)).toBe(true);
    // Otherwise the provider may send the same account back without a question (R6).
    for (const provider of ["Google", "Microsoft"]) {
      const start = await page.getByRole("link", { name: `Continue with ${provider}` }).getAttribute("href");
      expect(new URL(start ?? "", page.url()).searchParams.get("choose")).toBe("account");
    }
  });
});

describe("the layout", () => {
  it.each([
    ["en-CA", 1, 390],
    ["en-CA", 1, 320],
    ["en-CA", 1.35, 390],
    ["en-CA", 3.1, 390],
    ["zh-CN", 1, 390],
    ["zh-CN", 1, 320],
    ["zh-CN", 3.1, 390],
  ])("fits in %s at type size %d and %d points, and passes the accessibility check", async (locale, type, width) => {
    const short = type > 1 || width === 320;
    const { page, open } = await phone(a, { ...spoken(locale), type, ...(short && { face: "DejaVu Sans" }) });
    await page.setViewportSize({ width, height: 844 });
    await open((await ask(assistant(), [...ASKED, "aidar.review", "aidar.intake", "aidar.effects"])).path);
    await settled(page);
    expect(await textOf(page)).toContain(locale === "zh-CN" ? "您的答复" : "Your answer");
    expect(await overflow(page)).toEqual([]);
    expect(await smallTargets(page)).toEqual([]);
    expect(await accessibility(page)).toEqual([]);
  });
});
