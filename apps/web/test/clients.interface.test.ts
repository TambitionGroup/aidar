// SCR-SOURCES (UX 21.2): the AI clients that have access, and the one client that does each kind of daily work. The rules
// of the service are in client-allow and writer tests. Here stands what the person sees and what the page sends.
import { randomUUID } from "node:crypto";
import type { ClientsData } from "@aidar/contracts";
import { grantHealth, put } from "@aidar/db/testing";
import type { Page } from "playwright-core";
import { beforeEach, describe, expect, it } from "vitest";
import { AiClient, type Browser, type HealthAnswer, placeOf, useStack } from "../../api/test/stack.ts";
import { assistant, deliver, documents } from "./assistant.ts";
import { accessibility, newPerson, overflow, settled, smallTargets, textOf, usePhone } from "./phone.ts";

const stack = useStack("web_clients", { simulators: [documents] });
const phone = usePhone(stack);
let a: Browser;
let place: Awaited<ReturnType<typeof placeOf>>;
let managed: string;
beforeEach(async () => {
  a = (await newPerson(stack)).browser;
  place = await placeOf(a);
  managed = randomUUID();
  await put(stack.admin, "access.subject", {
    ...{ tenant_id: place.tenant, subject_id: managed, kind: "dependent", display_alias: "Riley" },
    managed_by_account_id: place.account,
  });
  for (const right of ["health.read", "health.write"])
    await grantHealth(stack.admin, place, place, managed, right as "health.read");
});

const WORKER = ["aidar.context", "aidar.events.write", "aidar.brief.write", "aidar.effects"];
const connect = (client: ReturnType<typeof assistant>, scopes = WORKER, health: HealthAnswer[] = []) =>
  new AiClient(stack.worker, client).connect(a, scopes, health);
const held = async () => ((await (await a.fetch("/api/v1/clients")).json()) as { data: ClientsData }).data;
const writerOf = async (name: string) => (await held()).writers.find((one) => one.function === name);
const B = { name: "Assistant B", host: "assistant-b.example.com" };
const two = async () => {
  await connect(assistant());
  await connect(
    assistant(B),
    ["aidar.context", "aidar.search", "aidar.brief.write"],
    [{ person: managed, read: false, add: true }],
  );
};
const panel = (page: Page, title: string | RegExp) =>
  page.locator(".panel").filter({ has: page.getByRole("heading", { name: title }) });
const row = (page: Page, table: string, name: string) =>
  page
    .getByRole("table", { name: table, exact: true })
    .getByRole("row")
    .filter({ has: page.getByRole("rowheader", { name: new RegExp(`^${name}`) }) });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const press = async (page: Page, name: string) => {
  await button(page, name).tap();
  await settled(page);
};
const LIST = "External AI clients";
const WORK = "Who does the daily work";

describe("the list of the clients", () => {
  it("says what is missing before the first one, and shows no table", async () => {
    const { page, open } = await phone(a);
    await open("/sources");
    expect(await panel(page, LIST).innerText()).toMatch(/None\. A client appears here[\s\S]*no brief is written\./);
    expect(await page.getByRole("heading", { name: WORK }).count()).toBe(0);
  });

  it("shows who each one is, what it reads and writes, and whether health is included", async () => {
    await two();
    await connect(assistant({ name: "Tool D", redirect: "http://127.0.0.1:8123/callback" }), ["aidar.context"]);
    const { page, open } = await phone(a);
    await open("/sources");
    expect(await panel(page, LIST).innerText()).toContain("3 have access");
    const first = await row(page, LIST, "Assistant C").innerText();
    expect(first).toMatch(/assistant-c\.example\.com[\s\S]*Reads 2[\s\S]*Writes 3[\s\S]*Not included/);
    expect(first).not.toMatch(/Not checked|on this device/);
    expect(await row(page, LIST, "Assistant B").innerText()).toMatch(/Adds[\s\S]*Riley\. No reading\./);
    expect(await row(page, LIST, "Tool D").innerText()).toContain("A program on this device");
  });

  it("opens the areas of one client in the words of the page that allowed it", async () => {
    await two();
    const { page, open } = await phone(a);
    await open("/sources");
    await press(page, "Areas of Assistant B");
    const text = await panel(page, "Areas of Assistant B").innerText();
    expect(text).toMatch(/Search and history[\s\S]*Records, knowledge/);
    expect(text).toContain("Adds health records for Riley");
    expect(text).not.toMatch(/Mail and source events|Reads the health records/);
  });

  it("shows two clients of one name apart, everywhere that one is chosen", async () => {
    await connect(assistant());
    await connect(assistant({ host: "other.example.net" }));
    const { page, open } = await phone(a);
    await open("/sources");
    await button(page, "Areas of Assistant C (assistant-c.example.com)").waitFor();
    await button(page, "Areas of Assistant C (other.example.net)").waitFor();
    await press(page, "Change who does it");
    await button(page, "Assistant C (other.example.net)").waitFor();
  });
});

describe("taking the access away", () => {
  it("asks once and names the work that stops, and nothing ends before the answer", async () => {
    await two();
    const { page, open } = await phone(a);
    await open("/sources");
    await press(page, "Areas of Assistant C");
    await press(page, "Take the access away");
    const asked = await panel(page, "Areas of Assistant C").innerText();
    expect(asked).toMatch(/Take the access of Assistant C away\?[\s\S]*Nobody then does this work/);
    for (const work of ["Each new mail", "Hourly mail", "Morning Brief", "Approved changes"])
      expect(asked).toContain(work);
    expect((await held()).clients).toHaveLength(2);
    await press(page, "Keep the access");
    expect(await textOf(page)).not.toContain("Take the access of Assistant C away?");
    await press(page, "Take the access away");
    await press(page, "Take it away");
    expect((await held()).clients.map(({ name }) => name)).toEqual(["Assistant B"]);
    const text = await textOf(page);
    expect(text).toContain("The access of Assistant C was taken away.");
    expect(await panel(page, LIST).innerText()).toContain("1 has access");
    expect(await row(page, WORK, "Each new mail").innerText()).toMatch(/Nobody[\s\S]*New Gmail does not arrive/);
  });

  it("names no work for a client that does none", async () => {
    await two();
    const { page, open } = await phone(a);
    await open("/sources");
    await press(page, "Areas of Assistant B");
    await press(page, "Take the access away");
    expect(await panel(page, "Areas of Assistant B").innerText()).not.toContain("Nobody then does this work");
  });

  it.each([
    ["the answer was lost on the way back", true],
    ["the request never arrived", false],
  ])("says what is true when %s", async (_name, arrives) => {
    await two();
    const { page, open } = await phone(a);
    await open("/sources");
    await press(page, "Areas of Assistant C");
    await press(page, "Take the access away");
    await page.route("**/api/v1/clients/*", async (route) => {
      if (arrives) await deliver(route, a);
      await route.abort();
    });
    await press(page, "Take it away");
    const text = await textOf(page);
    if (arrives) expect(text).toContain("The access of Assistant C was taken away.");
    else {
      expect(text).toContain("Outcome unknown. Check before you try again.");
      expect(text).not.toContain("was taken away");
      expect(await panel(page, LIST).innerText()).toContain("2 have access");
    }
  });

  it("still shows the daily work that nobody does after the last client is gone", async () => {
    await connect(assistant());
    const { page, open } = await phone(a);
    await open("/sources");
    await press(page, "Areas of Assistant C");
    await press(page, "Take the access away");
    await press(page, "Take it away");
    expect(await panel(page, LIST).innerText()).toContain("None. A client appears here");
    expect(await row(page, WORK, "Morning Brief").innerText()).toMatch(/Nobody[\s\S]*No brief is written\./);
  });
});

describe("who does the daily work", () => {
  it("shows the client of each kind of work and who else could do it", async () => {
    await two();
    const { page, open } = await phone(a);
    await open("/sources");
    expect(await row(page, WORK, "Morning Brief").innerText()).toMatch(/Assistant C[\s\S]*Since[\s\S]*Assistant B/);
    expect(await row(page, WORK, "Each new mail").innerText()).toMatch(/Assistant C[\s\S]*No other/);
  });

  it("moves one kind of work to another client, or leaves it open", async () => {
    await two();
    const { page, open } = await phone(a);
    await open("/sources");
    await press(page, "Change who does it");
    const form = page.locator("form");
    // Only a client that may do the chosen work is offered.
    expect(await form.getByRole("button", { name: "Assistant B" }).count()).toBe(0);
    await form.getByRole("button", { name: "Morning Brief" }).tap();
    expect(await form.getByRole("button", { name: "Assistant C" }).getAttribute("aria-pressed")).toBe("true");
    await form.getByRole("button", { name: "Assistant B" }).tap();
    await press(page, "Save");
    expect(await textOf(page)).toContain("Saved. Morning Brief: Assistant B.");
    const { clients } = await held();
    expect((await writerOf("morning_brief"))?.client).toBe(clients.find(({ name }) => name === "Assistant B")?.id);
    expect(await row(page, WORK, "Morning Brief").innerText()).toMatch(/Assistant B[\s\S]*Assistant C/);

    await press(page, "Change who does it");
    await form.getByRole("button", { name: "Approved changes" }).tap();
    await form.getByRole("button", { name: "Nobody" }).tap();
    expect(await form.innerText()).toContain("What you approve is not carried out. It waits.");
    await press(page, "Save");
    expect(await writerOf("effects")).toMatchObject({ client: null, left_open: true });
    expect(await row(page, WORK, "Approved changes").innerText()).toContain("Left open by you");
  });

  it("saves nothing when another device changed it meanwhile, and shows both", async () => {
    await two();
    const { page, open } = await phone(a);
    await open("/sources");
    await press(page, "Change who does it");
    const form = page.locator("form");
    await form.getByRole("button", { name: "Morning Brief" }).tap();
    await form.getByRole("button", { name: "Assistant B" }).tap();
    const before = await writerOf("morning_brief");
    await a.fetch("/api/v1/clients/writers/morning_brief", {
      method: "PUT",
      body: { client: null, expected_version: before?.version },
    });
    await press(page, "Save");
    expect(await textOf(page)).toContain(
      "Another device changed this meanwhile. Now: Nobody. You chose: Assistant B. Nothing was saved.",
    );
    expect((await writerOf("morning_brief"))?.client).toBeNull();
    // The person has seen both. The same choice again is an answer to what stands there now.
    await press(page, "Save");
    expect(await textOf(page)).toContain("Saved. Morning Brief: Assistant B.");
  });

  it.each([
    ["the answer was lost on the way back", true],
    ["the request never arrived", false],
  ])("says what is true when %s", async (_name, arrives) => {
    await two();
    const { page, open } = await phone(a);
    await open("/sources");
    await press(page, "Change who does it");
    const form = page.locator("form");
    await form.getByRole("button", { name: "Morning Brief" }).tap();
    await form.getByRole("button", { name: "Assistant B" }).tap();
    await page.route("**/api/v1/clients/writers/*", async (route) => {
      if (arrives) await deliver(route, a);
      await route.abort();
    });
    await press(page, "Save");
    const text = await textOf(page);
    expect(text.includes("Saved. Morning Brief: Assistant B.")).toBe(arrives);
    expect(text.includes("Outcome unknown. Check before you try again.")).toBe(!arrives);
  });
});

describe("the layout", () => {
  it.each([
    ["en-CA", 1, 390],
    ["zh-CN", 1, 390],
    ["en-CA", 1, 320],
    ["en-CA", 3.1, 390],
    ["zh-CN", 3.1, 390],
  ])("fits in %s at type size %d and %d points, with everything open", async (locale, type, width) => {
    await two();
    const wide = type > 1 || width === 320;
    const { page, open } = await phone(a, {
      locale,
      chosen: locale.slice(0, 2) === "zh" ? locale : "en",
      type,
      ...(wide && { face: "DejaVu Sans" }),
    });
    await page.setViewportSize({ width, height: 844 });
    await open("/sources");
    const [areas, take, change] =
      locale === "en-CA"
        ? ["Areas of Assistant C", "Take the access away", "Change who does it"]
        : ["Assistant C 的范围", "终止访问", "更改负责者"];
    for (const name of [areas, take, change]) await press(page, name as string);
    expect(await overflow(page)).toEqual([]);
    expect(await smallTargets(page)).toEqual([]);
    expect(await accessibility(page)).toEqual([]);
  });
});
