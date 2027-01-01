// The two mail buttons (UX 21.9, MAIL-07): their words on Today, the page of the results and the setup of the one task
// behind them. The answers are laid into the ones of the service (synthetic; evidence class simulation).
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Page, Route } from "playwright-core";
import { beforeAll, describe, expect, it } from "vitest";
import { type Browser, pinClock, useStack } from "../../api/test/stack.ts";
import type { Clients, Home } from "../src/types.ts";
import { accessibility, newPerson, overflow, pathOf, settled, smallTargets, textOf, usePhone } from "./phone.ts";

const stack = useStack("web_mail");
const phone = usePhone(stack);
let a: Browser;
beforeAll(async () => {
  await pinClock(stack, "2027-02-12T09:20:00-05:00"); // a Friday
  a = (await newPerson(stack)).browser;
});

type Buttons = NonNullable<Home["data"]["mail_buttons"]>;
type Button = NonNullable<Buttons["google"]>;
type Last = NonNullable<Button["last"]>;
const AT = "2027-02-12T09:12:00-05:00";
const RUN = "https://claude.ai/code/session_synthetic";
const covered = (...through: (string | null)[]) =>
  through.map((one, at) => ({ connection_id: randomUUID(), alias: `Account ${at + 1}`, through: one }));
const result = (more: object = {}) => ({ read: 2, entries: 1, held: 0, more: false, covered: covered(AT), ...more });
const last = (state: string, more: object = {}) =>
  ({
    ...{ request_id: randomUUID(), provider: "microsoft", asked_at: AT, state, reason: null, run_url: RUN },
    ...{ result: null, ...more },
  }) as Last;
const NOT_SET_UP: Button = { state: "set_up_needed", last: null };
const DONE: Button = { state: "ready", last: last("done", { result: result() }) };
const NEVER: Button = { state: "ready", last: null };
const LIMITED: Button = { state: "ready", last: last("not_started", { reason: "limited", run_url: null }) };

type World = {
  buttons?: Buttons;
  reader?: object | null;
  /** The answer to a press or to a change, and what the service holds after it. */
  press?: (route: Route, world: World) => Promise<void>;
  clients?: Partial<Clients["data"]>;
};
const stored = (data: object) => ({
  ...{ contract: "aidar.v1", code: "COMMITTED", readback: { path: "/api/v1/home" } },
  data: { receipt_id: randomUUID(), committed_at: AT, ...data },
});
const invalid = (field: string, reason: string) => ({
  ...{ contract: "aidar.v1", code: "INVALID", message_key: "code.INVALID" },
  issues: [{ path: [field], reason }],
});
type Sent = { method: string; path: string; body: Record<string, unknown>; key: string | undefined };

async function opened(world: World, options: Parameters<typeof phone>[1] = {}) {
  const made = await phone(a, options);
  const sent: Sent[] = [];
  const patched = (path: string, change: (data: Record<string, unknown>) => void) =>
    made.context.route(`**${path}*`, async (route) => {
      const body = (await (await a.fetch(path)).json()) as { data: Record<string, unknown> };
      change(body.data);
      await route.fulfill({ json: body });
    });
  await patched("/api/v1/home", (data) => world.buttons && Object.assign(data, { mail_buttons: world.buttons }));
  await patched("/api/v1/sources", (data) => Object.assign(data, { mail_reader: world.reader ?? null }));
  await patched("/api/v1/clients", (data) => Object.assign(data, world.clients));
  for (const path of ["/api/v1/mail-reads", "/api/v1/mail-reader", "/api/v1/clients/writers/mail_request"])
    await made.context.route(`**${path}`, async (route) => {
      const request = route.request();
      const body = (request.postDataJSON() ?? {}) as Record<string, unknown>;
      sent.push({ method: request.method(), path, body, key: request.headers()["idempotency-key"] });
      await world.press?.(route, world);
    });
  return { ...made, sent };
}
const row = (page: Page) => page.locator(".mail-row");
const wordOf = (page: Page, name: string) => row(page).locator(".mail").filter({ hasText: name }).locator("small");
const button = (page: Page, name: string) => page.getByRole("button", { name: new RegExp(`^${name}`) });
const press = async (page: Page, name: string) => {
  await button(page, name).first().tap();
  await settled(page);
};
const lines = (page: Page, table: string): Promise<string[][]> =>
  page
    .getByRole("table", { name: table, exact: true })
    .locator("tbody tr")
    .evaluateAll((all) => {
      // biome-ignore lint/performance/useDomNodeTextContent: the breaks between the lines of a cell count.
      const text = (cell: HTMLElement) => cell.innerText.replace(/\s+/g, " ").trim();
      return all.map((line) => [...(line as HTMLTableRowElement).cells].map(text));
    });
const LAST = "Last reading, side by side";
const READ = "/sources/mail-read";
const SETUP = "/sources/mail-setup";

describe("the buttons on Today", () => {
  it("are absent without a mail connection, and only the one that is connected is there", async () => {
    const world: World = {};
    const { page, open } = await opened(world);
    await open("/");
    expect(await row(page).count()).toBe(0);
    world.buttons = { google: NEVER };
    await open("/");
    expect(await row(page).locator(".mail").allInnerTexts()).toEqual([expect.stringContaining("Read Gmail")]);
  });

  const thursday = "2027-02-11T18:20:00-05:00";
  const january = "2027-01-28T18:20:00-05:00";
  it.each<[string, Button, string, "press" | "results" | "setup"]>([
    ["not set up", NOT_SET_UP, "Set up first", "setup"],
    ["never read", NEVER, "Not read yet", "press"],
    ["asked", { state: "busy", last: last("asked") }, "Asked 09:12", "results"],
    ["reading", { state: "busy", last: last("reading") }, "Reading now", "results"],
    ["done", DONE, "09:12 · 2 mails", "press"],
    ["one mail", { state: "ready", last: last("done", { result: result({ read: 1 }) }) }, "09:12 · 1 mail", "press"],
    ["no mail", { state: "ready", last: last("done", { result: result({ read: 0 }) }) }, "09:12 · no mail", "press"],
    [
      "more is left",
      { state: "ready", last: last("done_with_gaps", { result: result({ more: true, covered: covered(thursday) }) }) },
      "Only to Thu 18:20",
      "press",
    ],
    [
      "a part was left out, and two accounts of which one is further behind",
      {
        state: "ready",
        last: last("done_with_gaps", { result: result({ covered: covered(AT, january) }) }),
      },
      "Gaps, 28 Jan 18:20",
      "press",
    ],
    [
      "an account of which nothing is covered",
      { state: "ready", last: last("done_with_gaps", { result: result({ covered: covered(AT, null) }) }) },
      "Gaps, –",
      "press",
    ],
    ["not begun", { state: "ready", last: last("not_begun") }, "Not begun, 09:12", "press"],
    ["not finished", { state: "ready", last: last("not_finished") }, "Stopped, 09:12", "press"],
    ["not started", LIMITED, "Not started, 09:12", "press"],
    ["uncertain", { state: "busy", last: last("uncertain", { run_url: null }) }, "Not certain, 09:12", "results"],
  ])("say how the last reading stands: %s", async (_name, microsoft, words, leads) => {
    const { page, open, sent } = await opened({ buttons: { microsoft }, press: (route) => route.abort() });
    await open("/");
    expect(await wordOf(page, "Read Outlook").innerText()).toBe(words);
    const own = row(page).locator(".mail").first();
    if (leads === "press") expect(await own.evaluate(({ tagName }) => tagName)).toBe("BUTTON");
    else {
      await own.tap();
      await settled(page);
      expect(pathOf(page)).toBe(leads === "results" ? READ : SETUP);
    }
    expect(sent).toEqual([]);
  });

  it("ask once, and then show the open request in place of a second start", async () => {
    const buttons: Buttons = { microsoft: NEVER, google: DONE };
    const { page, open, sent } = await opened({
      buttons,
      press: async (route, world) => {
        const asked = last("asked");
        world.buttons = { ...buttons, microsoft: { state: "busy", last: asked } };
        await route.fulfill({ status: 201, json: stored({ ...asked, already_open: false }) });
      },
    });
    await open("/");
    await press(page, "Read Outlook");
    expect(pathOf(page)).toBe("/");
    expect(await wordOf(page, "Read Outlook").innerText()).toBe("Asked 09:12");
    expect(sent).toMatchObject([{ method: "POST", body: { provider: "microsoft" }, key: expect.any(String) }]);
    await row(page).locator(".mail").first().tap();
    await settled(page);
    expect(pathOf(page)).toBe(READ);
    expect(sent).toHaveLength(1);
  });

  it("lead to the reason when a press started nothing and the service kept it", async () => {
    const { page, open } = await opened({
      buttons: { microsoft: NEVER },
      press: async (route, world) => {
        world.buttons = { microsoft: LIMITED };
        await route.fulfill({ status: 201, json: stored({ ...LIMITED.last, already_open: false }) });
      },
    });
    await open("/");
    await press(page, "Read Outlook");
    expect(pathOf(page)).toBe(READ);
    const notice = await page.getByRole("alert").innerText();
    expect(notice).toContain("Outlook was not read. You pressed at today 09:12.");
    expect(notice).toContain("The limit of your AI plan is reached. Aidar buys nothing and does not try again.");
    expect(notice).toContain("The regular readings go on.");
  });

  it.each([
    ["INVALID", "issue.no_mail_connection", "You have no connected account at this provider."],
    ["INVALID", "issue.no_reader", "The AI client of the setup has no access any more. Choose one in the setup."],
    ["RATE_LIMITED", "", "You have pressed 20 times today. Tomorrow you can press again."],
  ])("show a refusal %s %s until the page is left, and keep the last line", async (code, reason, sentence) => {
    const { page, open } = await opened({
      buttons: { microsoft: DONE },
      press: (route) =>
        route.fulfill({
          status: code === "INVALID" ? 422 : 429,
          json: reason
            ? invalid("provider", reason)
            : { contract: "aidar.v1", code, message_key: `code.${code}`, retry_after_seconds: 60 },
        }),
    });
    await open("/");
    await press(page, "Read Outlook");
    expect(pathOf(page)).toBe(READ);
    expect(await page.getByRole("alert").innerText()).toContain(sentence);
    expect(await wordOf(page, "Read Outlook").innerText()).toBe("09:12 · 2 mails");
    await page.getByRole("button", { name: "Back" }).tap();
    await settled(page);
    expect(await wordOf(page, "Read Outlook").innerText()).toBe("09:12 · 2 mails");
    await page.getByRole("link", { name: "Results of the last mail readings" }).tap();
    await settled(page);
    expect(await page.getByRole("alert").count()).toBe(0);
  });

  it("say that the outcome is not known after a lost answer, and never use its key again", async () => {
    const { page, open, sent } = await opened({
      buttons: { microsoft: NEVER },
      press: (route) => route.abort("connectionreset"),
    });
    await open("/");
    await press(page, "Read Outlook");
    expect(pathOf(page)).toBe(READ);
    expect(await page.getByRole("alert").innerText()).toContain("Aidar did not hear whether the press arrived.");
    await press(page, "Read Outlook");
    // An open request is found by the service itself. The old key would answer with a reading that ended long ago.
    expect(new Set(sent.map(({ key }) => key)).size).toBe(2);
  });

  it("are off without a connection and keep their last line", async () => {
    const { page, open, context } = await opened({
      buttons: { microsoft: DONE, google: { state: "busy", last: last("asked") } },
    });
    await open("/");
    await context.setOffline(true);
    await expect.poll(() => row(page).locator("button:disabled").count()).toBe(2);
    expect(await wordOf(page, "Read Outlook").innerText()).toBe("09:12 · 2 mails");
  });
});

describe("the results", () => {
  it("stand side by side, each account with how far it is covered", async () => {
    const google = last("done_with_gaps", {
      result: result({ read: 50, entries: 3, held: 1, more: true, covered: covered(AT, null) }),
    });
    const { page, open } = await opened({ buttons: { microsoft: DONE, google: { state: "ready", last: google } } });
    await open(READ);
    expect(await lines(page, LAST)).toEqual([
      ["You pressed", "today 09:12", "today 09:12"],
      ["State", "Done", "More is left"],
      ["Mails read", "2", "50"],
      ["New or changed entries", "1", "3"],
      ["Held for you", "0", "1"],
      ["Mail covered to", "today 09:12 Account 1", "today 09:12 Account 1 – Account 2"],
      ["The run", expect.stringContaining("Open"), expect.stringContaining("Open")],
    ]);
    const run = page.getByRole("link", { name: /^Open/ }).first();
    expect([await run.getAttribute("href"), await run.getAttribute("rel")]).toEqual([RUN, "noopener noreferrer"]);
  });
  it("never show a zero for what no run has reported", async () => {
    const { page, open } = await opened({
      buttons: { microsoft: LIMITED, google: { state: "busy", last: last("reading") } },
    });
    await open(READ);
    const rows = await lines(page, LAST);
    for (const name of ["Mails read", "New or changed entries", "Held for you"])
      expect(rows.find(([head]) => head === name)?.slice(1)).toEqual(["–", "Not yet"]);
    expect(rows.find(([head]) => head === "Mail covered to")?.slice(1)).toEqual(["Unchanged", "Not yet"]);
    expect(rows.find(([head]) => head === "The run")?.[1]).toBe("No run");
    expect(rows.find(([head]) => head === "State")?.[1]).toBe("Not started Limit reached");
  });
  it("show a provider that was never read as never", async () => {
    const { page, open } = await opened({ buttons: { google: NEVER } });
    await open(READ);
    expect(await lines(page, LAST)).toContainEqual(["State", "Never"]);
    expect(await lines(page, LAST)).toContainEqual(["Mails read", "–"]);
  });
  it("say what is missing when no mail account is connected", async () => {
    const { page, open } = await opened({});
    await open(READ);
    expect(await textOf(page)).toContain("Connect Outlook or Gmail first. The buttons appear after that.");
    expect(await page.getByRole("table", { name: LAST }).count()).toBe(0);
  });
});

const ADDRESS = "https://api.anthropic.com/v1/claude_code/routines/trig_01SyntheticTask/fire";
const TOKEN = `synthetic-${"x".repeat(50)}`;
const client = (id: string, name: string) => ({
  ...{ id, name, address: null, mark: "verified", connected_at: AT, last_used_at: null },
  ...{ scopes: ["aidar.context", "aidar.events.write"], health: [] },
});
const [ONE, TWO] = [randomUUID(), randomUUID()];
const writer = (own: string | null, can_write: string[]) => ({
  ...{ function: "mail_request", client: own, since: own && AT, left_open: false, can_write, version: 4 },
});
const world = (own: string | null, can_write: string[], more: World = {}): World => ({
  ...{ buttons: { microsoft: NOT_SET_UP }, reader: null },
  clients: {
    clients: [client(ONE, "Assistant A"), client(TWO, "Assistant B")],
    writers: [writer(own, can_write)],
  } as unknown as Partial<Clients["data"]>,
  ...more,
});
const reader = (more: object = {}) => ({
  ...{ set_up_at: "2027-02-09T21:05:00-05:00", client_id: ONE, last_start: { state: "sent", at: AT } },
  ...more,
});
const address = (page: Page) => page.getByLabel("Address of the task");
const token = (page: Page) => page.getByLabel("Token", { exact: true });

describe("the setup", () => {
  it("gives the steps first, and the text for the task as the repository holds it", async () => {
    const { page, open, context } = await opened(world(null, [ONE]));
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await open(SETUP);
    expect(await lines(page, "Steps in Claude, in this order")).toHaveLength(5);
    expect(await textOf(page)).toContain("The task can do more than read.");
    expect(await page.getByRole("heading", { name: "Now" }).count()).toBe(0);
    await press(page, "Copy the text");
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    const pack = readFileSync("integrations/operators/R10-mail-reading-on-request.md", "utf8");
    expect(copied.length).toBeGreaterThan(1000);
    expect(pack).toContain(copied.slice(copied.indexOf("## Task")).trim());
    expect(copied).toContain("claim_mail_read");
    expect(copied).not.toMatch(/Do not install|Do not edit/);
  });

  it("sends the three values once, trimmed, and forgets the token", async () => {
    const { page, open, sent } = await opened(
      world(null, [ONE, TWO], {
        press: async (route, held) => {
          held.reader = reader({ client_id: TWO, last_start: null });
          held.buttons = { microsoft: NEVER };
          await route.fulfill({ json: stored({ mail_reader: held.reader }) });
        },
      }),
    );
    await open(SETUP);
    await address(page).fill(`  ${ADDRESS}\n`);
    await token(page).fill(` ${TOKEN} `);
    expect(await token(page).evaluate((field: HTMLInputElement) => field.type)).toBe("password");
    for (const [name, value] of [
      ["autocapitalize", "none"],
      ["autocorrect", "off"],
      ["spellcheck", "false"],
      ["autocomplete", "off"],
    ])
      expect([name, await token(page).getAttribute(name as string)]).toEqual([name, value]);
    await page.getByRole("button", { name: "Assistant B" }).tap();
    await press(page, "Save");
    expect(sent).toMatchObject([
      { method: "PUT", path: "/api/v1/mail-reader", body: { address: ADDRESS, token: TOKEN, client: TWO } },
    ]);
    const text = await textOf(page);
    expect(text).toContain("Saved. Your first press shows whether it works.");
    expect(text).toContain("Kept encrypted. Aidar never shows it again.");
    expect(text).toMatch(/Reads and reports as\s+Assistant B/);
    expect(await page.content()).not.toContain(TOKEN);
    await press(page, "Replace");
    expect([await address(page).inputValue(), await token(page).inputValue()]).toEqual(["", ""]);
  });

  it.each([
    ["address", "issue.bad_format", "This is not the address of a Claude task. Copy it again from the API trigger."],
    ["token", "issue.bad_format", "This is not a token of a Claude task. Copy it again, without a space."],
    ["client", "issue.scope_missing", "Assistant A may not add mail to Aidar. Choose another one, or allow it first."],
  ])("says at once what is wrong with the %s and keeps what was typed", async (field, reason, words) => {
    const { page, open } = await opened(
      world(null, [ONE], { press: (route) => route.fulfill({ status: 422, json: invalid(field, reason) }) }),
    );
    await open(SETUP);
    await address(page).fill("https://example.org/fire");
    await token(page).fill(TOKEN);
    await page.getByRole("button", { name: "Assistant A" }).tap();
    await press(page, "Save");
    expect(await page.getByRole("alert").innerText()).toContain(words);
    expect(await address(page).inputValue()).toBe("https://example.org/fire");
    expect(await token(page).inputValue()).toBe(TOKEN);
  });

  it("sends nothing before all three values are there, and names a missing client", async () => {
    const { page, open, sent } = await opened(world(null, []));
    await open(SETUP);
    await address(page).fill(ADDRESS);
    await token(page).fill(TOKEN);
    await button(page, "Save").tap({ force: true });
    await settled(page);
    expect(sent).toEqual([]);
    expect(await textOf(page)).toContain("No AI client with access may add mail to Aidar. Allow one, then come back.");
  });

  it("shows how it stands and removes it after a question", async () => {
    const { page, open, sent } = await opened(
      world(ONE, [ONE], {
        buttons: { microsoft: DONE },
        reader: reader(),
        press: async (route, held) => {
          held.reader = null;
          held.buttons = { microsoft: { ...DONE, state: "set_up_needed" } };
          await route.fulfill({ json: stored({ mail_reader: null }) });
        },
      }),
    );
    await open(SETUP);
    const now = await page.locator("section.panel", { hasText: "Kept encrypted" }).innerText();
    expect(now).toMatch(/Set up\s+Tue 9 Feb 21:05/);
    expect(now).toMatch(/Last start\s+Started, today 09:12/);
    await press(page, "Remove");
    expect(sent).toEqual([]);
    expect(await textOf(page)).toContain("The token itself ends only when you delete it in Claude.");
    await press(page, "Remove now");
    expect(sent).toMatchObject([{ method: "DELETE", path: "/api/v1/mail-reader" }]);
    expect(await textOf(page)).toContain("Removed. Address and token are deleted in Aidar.");
    expect(await address(page).count()).toBe(1);
  });

  it("changes only the client when its access has ended, without address and token", async () => {
    const { page, open, sent } = await opened(
      world(null, [TWO], {
        reader: reader({ client_id: null, last_start: { state: "refused", at: AT } }),
        press: async (route, held) => {
          Object.assign(held, world(TWO, [TWO]), { reader: reader({ client_id: TWO }) });
          await route.fulfill({
            json: stored({ function: "mail_request", client: TWO, version: 5 }),
          });
        },
      }),
    );
    await open(SETUP);
    expect(await textOf(page)).toContain("Nobody reads");
    expect(await textOf(page)).toContain("Make a new token in Claude and replace it here.");
    await press(page, "Choose another client");
    await page.getByRole("button", { name: "Assistant B" }).tap();
    await press(page, "Save");
    expect(sent).toMatchObject([
      {
        ...{ method: "PUT", path: "/api/v1/clients/writers/mail_request" },
        body: { client: TWO, expected_version: 4 },
      },
    ]);
    expect(await textOf(page)).toMatch(/Reads and reports as\s+Assistant B/);
  });

  it("does not claim that a lost answer was saved", async () => {
    const { page, open } = await opened(world(null, [ONE], { press: (route) => route.abort("connectionreset") }));
    await open(SETUP);
    await address(page).fill(ADDRESS);
    await token(page).fill(TOKEN);
    await page.getByRole("button", { name: "Assistant A" }).tap();
    await press(page, "Save");
    expect(await page.getByRole("alert").innerText()).toContain("Outcome unknown.");
  });
});

describe("the block in Sources", () => {
  it("names the task behind each button and leads to the setup", async () => {
    const { page, open } = await opened(
      world(ONE, [ONE], { buttons: { microsoft: DONE, google: NEVER }, reader: reader() }),
    );
    await open("/sources");
    expect(await lines(page, "Mail buttons on Today")).toEqual([
      ["Outlook", "Your task in Claude reports as Assistant A", "Set up"],
      ["Gmail", "The same task", "Set up"],
    ]);
    await page.getByRole("link", { name: "Setup" }).tap();
    await settled(page);
    expect(pathOf(page)).toBe(SETUP);
  });
  it("says that nobody reads, and is absent without a mail account", async () => {
    const held = world(null, [ONE], { buttons: { microsoft: NOT_SET_UP }, reader: reader({ client_id: null }) });
    const { page, open } = await opened(held);
    await open("/sources");
    expect((await lines(page, "Mail buttons on Today"))[0]?.[2]).toBe("Nobody reads");
    held.reader = null;
    await open("/sources");
    expect((await lines(page, "Mail buttons on Today"))[0]?.[2]).toBe("Not set up");
    delete held.buttons;
    await open("/sources");
    expect(await page.getByRole("table", { name: "Mail buttons on Today" }).count()).toBe(0);
  });
});

describe("the layout", () => {
  it.each([
    ["en", 1, 390],
    ["zh-CN", 1, 390],
    ["en", 1, 320],
    ["en", 3.1, 390],
    ["zh-CN", 3.1, 390],
  ])("fits in %s at type size %d and %d points", async (chosen, type, width) => {
    const wide = type > 1 || width === 320;
    const held = world(ONE, [ONE, TWO], {
      buttons: {
        microsoft: LIMITED,
        google: {
          state: "ready",
          last: last("done_with_gaps", { result: result({ covered: covered("2027-01-28T18:20:00-05:00") }) }),
        },
      },
      reader: reader(),
    });
    const { page, open } = await opened(held, { chosen, type, ...(wide && { face: "DejaVu Sans" }) });
    await page.setViewportSize({ width, height: 844 });
    for (const path of ["/", READ, SETUP]) {
      await open(path);
      if (path === SETUP) await press(page, chosen === "en" ? "Replace" : "更换");
      expect([path, await overflow(page)]).toEqual([path, []]);
      expect([path, await smallTargets(page)]).toEqual([path, []]);
      expect([path, await accessibility(page)]).toEqual([path, []]);
    }
  });
});
