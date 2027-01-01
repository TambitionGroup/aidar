// What counts at once (UX 21.11; KNOW-08, CON-009): the switches of each AI client, what always waits, and the entries
// that counted. The switches are laid over the answer of the service, and each change is read as the contract says
// (synthetic; evidence class simulation).
import { randomUUID } from "node:crypto";
import {
  Activity as ActivityShape,
  ChangeItemInput,
  Clients as ClientsShape,
  SetEntrySwitchInput,
} from "@aidar/contracts";
import type { Page } from "playwright-core";
import { beforeAll, describe, expect, it } from "vitest";
import { type Browser, pinClock, useStack } from "../../api/test/stack.ts";
import type { Activity, Client, Clients, Home } from "../src/types.ts";
import { accessibility, newPerson, overflow, settled, smallTargets, textOf, usePhone } from "./phone.ts";

const stack = useStack("web_at_once");
const phone = usePhone(stack);
let a: Browser;
beforeAll(async () => {
  await pinClock(stack, "2027-03-13T09:00:00-05:00");
  a = (await newPerson(stack)).browser;
});

const OFF = { on: false, version: 0, since: null };
const ON = { on: true, version: 1, since: "2027-03-10T10:00:00-05:00" };
type Switches = NonNullable<Client["entry_switches"]>;
const client = (name: string, switches: Partial<Switches> | null, more: Partial<Client> = {}): Client => ({
  ...{ id: randomUUID(), name, name_checked: false, address: `https://${name.slice(-1).toLowerCase()}.example.com/id` },
  ...{ identified_by: "metadata_document", mark: "verified", only_this_device: false, scopes: ["aidar.context"] },
  ...{ health: [], connected_at: "2027-03-01T10:00:00-05:00", last_used_at: null },
  ...(switches && { entry_switches: { available: true, fact: OFF, date: OFF, open_item: OFF, ...switches } }),
  ...more,
});
type Entry = Extract<Activity["data"], { group: "counted_at_once" }>["rows"][number];
const entry = (title: string, more: Partial<Entry> = {}): Entry => ({
  ...{ id: randomUUID(), kind: "date", record: { kind: "deadline", id: randomUUID(), row_version: 1 } },
  ...{ title: { text: title }, value: "2027-06-30", state: "not_verified", similar: null },
  ...{ said: { at: "2027-03-12T18:30:00-05:00", through: "Assistant A" }, ...more },
});

type Answer = { status?: number; json?: object };
type Given = {
  clients: () => Client[];
  counted?: (asked: URLSearchParams) => { rows: Entry[]; next?: string };
  // biome-ignore lint/suspicious/noExplicitAny: the body of a change, read by its field.
  sent?: (body: any) => Answer | "lost";
  confirm?: () => Answer;
};
async function opened({ clients, counted, sent, confirm }: Given, options: Parameters<typeof phone>[1] = {}) {
  const made = await phone(a, options);
  const asked: string[] = [];
  const changes: { client: string; body: object }[] = [];
  const envelope = async (data: object, next: string | null = null) => {
    const home = (await (await a.fetch("/api/v1/home")).json()) as Home;
    return { ...home, data, next_cursor: next };
  };
  await made.context.route("**/api/v1/clients", async (route) => {
    const real = (await (await a.fetch("/api/v1/clients")).json()) as Clients;
    const data = ClientsShape.parse({ ...real.data, clients: clients() });
    await route.fulfill({ json: { ...real, data } });
  });
  await made.context.route(/\/api\/v1\/activity\?group=counted_at_once/, async (route) => {
    const { search, searchParams } = new URL(route.request().url());
    asked.push(search);
    const { rows, next } = counted?.(searchParams) ?? { rows: [] };
    await route.fulfill({
      json: await envelope(ActivityShape.parse({ group: "counted_at_once", rows }) as object, next ?? null),
    });
  });
  await made.context.route("**/api/v1/clients/*/entry-switches", async (route) => {
    expect(route.request().method()).toBe("PUT");
    const body = SetEntrySwitchInput.parse(route.request().postDataJSON());
    const id = new URL(route.request().url()).pathname.split("/")[4] as string;
    changes.push({ client: id, body });
    const answer = sent?.(body) ?? {};
    if (answer === "lost") return route.abort();
    const data = { receipt_id: randomUUID(), client: id, kind: body.kind, on: body.on, version: 1 };
    await route.fulfill({
      status: answer.status ?? 200,
      json: answer.json ?? {
        ...{ contract: "aidar.v1", code: "COMMITTED" },
        data: { ...data, committed_at: "2027-03-13T14:00:00Z" },
      },
    });
  });
  const confirmed: { id: string; body: object }[] = [];
  await made.context.route("**/api/v1/records/deadline/*/versions", async (route) => {
    const body = ChangeItemInput.parse(route.request().postDataJSON());
    const id = new URL(route.request().url()).pathname.split("/")[5] as string;
    confirmed.push({ id, body });
    const answer = confirm?.() ?? {};
    const nothing = {
      next_item: null,
      no_next_item: null,
      next_item_kept: null,
      ended_changes: [],
      provider_task: null,
    };
    const data = { receipt_id: randomUUID(), id, row_version: 5, disposition: "confirmed", ...nothing };
    await route.fulfill({
      status: answer.status ?? 200,
      json: answer.json ?? {
        ...{ contract: "aidar.v1", code: "COMMITTED" },
        data: { ...data, committed_at: "2027-03-13T14:00:00Z" },
      },
    });
  });
  return { ...made, asked, changes, confirmed };
}
const PAGE = "/sources/at-once";
const panel = (page: Page, title: string) =>
  page.locator(".panel").filter({ has: page.getByRole("heading", { name: title, exact: true }) });
const wordsOf = async (page: Page, title: string) => (await panel(page, title).innerText()).replace(/\s+/g, " ").trim();
const toggle = (page: Page, name: string) => page.getByRole("switch", { name, exact: true });
const press = async (page: Page, name: string) => {
  await toggle(page, name).tap();
  await settled(page);
};
const refused = (code: string, status: number): Answer => ({
  status,
  json: { contract: "aidar.v1", code, message_key: `code.${code}` },
});

describe("the switches of a client", () => {
  it("says what each kind covers, whether it is on and since when", async () => {
    const { page, open } = await opened({ clients: () => [client("Assistant A", { date: ON })] });
    await open(PAGE);
    const words = await wordsOf(page, "Assistant A");
    expect(words).toContain("1 of 3 on");
    expect(words).toContain("Dates since Wed 10 Mar");
    expect(words).toMatch(/Facts A note, or a value of something that has none yet/);
    expect(words).toContain("A new open item without a day");
    expect(words).toContain("every member of the workspace sees them");
    expect(await toggle(page, "Assistant A, dates").getAttribute("aria-checked")).toBe("true");
    expect(await toggle(page, "Assistant A, facts").getAttribute("aria-checked")).toBe("false");
    expect(await textOf(page)).toContain("Off at the start, for every client and every kind.");
    expect(await textOf(page)).toContain("Only you change a switch, signed in to Aidar.");
  });

  it("sends one kind of one client with the version that the page shows, and shows what the service then holds", async () => {
    let switches: Partial<Switches> = { fact: { on: false, version: 4, since: null } };
    const one = client("Assistant A", {});
    const other = client("Assistant B", {});
    const { page, open, changes } = await opened({
      clients: () => [{ ...one, entry_switches: { ...(one.entry_switches as Switches), ...switches } }, other],
      sent: () => {
        switches = { fact: { on: true, version: 5, since: "2027-03-13T09:00:00-05:00" } };
        return {};
      },
    });
    await open(PAGE);
    await press(page, "Assistant A, facts");
    expect(changes).toEqual([{ client: one.id, body: { kind: "fact", on: true, expected_version: 4 } }]);
    expect(await toggle(page, "Assistant A, facts").getAttribute("aria-checked")).toBe("true");
    expect(await toggle(page, "Assistant B, facts").getAttribute("aria-checked")).toBe("false");
    expect(await wordsOf(page, "Assistant A")).toContain(
      "On for facts: it holds for what you say from now on. What waits goes on waiting.",
    );
  });

  it("says after turning one off that what counted stays", async () => {
    let on = true;
    const one = client("Assistant A", {});
    const { page, open, changes } = await opened({
      clients: () => [{ ...one, entry_switches: { ...(one.entry_switches as Switches), date: on ? ON : OFF } }],
      sent: () => {
        on = false;
        return {};
      },
    });
    await open(PAGE);
    await press(page, "Assistant A, dates");
    expect(changes[0]?.body).toEqual({ kind: "date", on: false, expected_version: 1 });
    expect(await wordsOf(page, "Assistant A")).toContain("Off for dates, from the next entry. What has counted stays");
  });

  it("does not move a switch that another device changed, and says so", async () => {
    let version = 1;
    const one = client("Assistant A", {});
    const { page, open } = await opened({
      clients: () => [
        { ...one, entry_switches: { ...(one.entry_switches as Switches), fact: { on: false, version, since: null } } },
      ],
      sent: () => {
        version = 3;
        return refused("STALE_VERSION", 409);
      },
    });
    await open(PAGE);
    await press(page, "Assistant A, facts");
    expect(await toggle(page, "Assistant A, facts").getAttribute("aria-checked")).toBe("false");
    expect(await panel(page, "Assistant A").getByRole("alert").innerText()).toContain(
      "changed on another device meanwhile. Nothing was saved",
    );
  });

  it("claims nothing when the answer is lost, and reads the switch again", async () => {
    const one = client("Assistant A", {});
    const { page, open } = await opened({ clients: () => [one], sent: () => "lost" });
    await open(PAGE);
    await press(page, "Assistant A, facts");
    const words = await panel(page, "Assistant A").getByRole("alert").innerText();
    expect(words).not.toContain("On for facts");
    expect(await toggle(page, "Assistant A, facts").getAttribute("aria-checked")).toBe("false");
  });

  it("is off and not available for a client that may not search, with the reason", async () => {
    const { page, open, changes } = await opened({ clients: () => [client("Assistant B", { available: false })] });
    await open(PAGE);
    const words = await wordsOf(page, "Assistant B");
    expect(words).toContain("not available");
    expect(words).toContain("This client may not search your records.");
    expect(words).not.toContain("When a switch is on");
    for (const kind of ["facts", "dates", "open items"])
      expect(await toggle(page, `Assistant B, ${kind}`).isDisabled()).toBe(true);
    expect(changes).toEqual([]);
  });

  it("cannot be moved without a connection", async () => {
    const { page, open, context } = await opened({ clients: () => [client("Assistant A", {})] });
    await open(PAGE);
    await context.setOffline(true);
    await expect.poll(() => toggle(page, "Assistant A, facts").isDisabled()).toBe(true);
    expect(await textOf(page)).toContain("Needs a connection");
  });

  it("tells two clients of one name apart", async () => {
    const two = [client("Assistant A", {}), client("Assistant A", {}, { address: "https://other.example.net/id" })];
    const { page, open } = await opened({ clients: () => two });
    await open(PAGE);
    expect(await panel(page, "Assistant A (a.example.com)").count()).toBe(1);
    expect(await panel(page, "Assistant A (other.example.net)").count()).toBe(1);
  });
});

describe("what always waits", () => {
  it("is listed with its reason, and with the limit of the word lists", async () => {
    const { page, open } = await opened({ clients: () => [client("Assistant A", {})] });
    await open(PAGE);
    const words = await wordsOf(page, "Always waits for you");
    for (const part of [
      "Health",
      "Money",
      "Something is done",
      "Rules",
      "Calendar and tasks",
      "Something that repeats",
    ])
      expect(words).toContain(part);
    expect(words).toContain("Every change of something that Aidar holds");
    expect(words).toContain("Also of an entry that counted at once.");
    expect(words).toContain("are English and Chinese");
  });

  it("is said before the first client too, and nothing stands there to switch", async () => {
    const { page, open } = await opened({ clients: () => [] });
    await open(PAGE);
    expect(await textOf(page)).toContain("No AI client has access yet");
    expect(await page.getByRole("switch").count()).toBe(0);
    expect(await panel(page, "Always waits for you").count()).toBe(1);
  });
});

describe("what counted at once", () => {
  const lamp = entry("Return the desk lamp", {
    value: "2027-03-22",
    similar: {
      ...{ kind: "deadline", id: randomUUID(), title: { text: "Lamp return" } },
      ...{ date: "2027-03-20", amount: null, evidence: "document" },
    },
  });

  it("is asked for the client that has some, and shows what, value, through whom and that nobody verified it", async () => {
    const own = client("Assistant A", { date: ON }, { counted: 2 });
    const rows = [entry("Library card ends"), lamp];
    const { page, open, asked } = await opened({
      clients: () => [own, client("Assistant B", {}, { counted: 0 })],
      counted: () => ({ rows }),
    });
    await open(PAGE);
    expect(asked).toEqual([`?group=counted_at_once&client=${own.id}`]);
    const words = await wordsOf(page, "Counted at once");
    expect(words).toContain("2 entries");
    expect(words).toContain("Library card ends Wed 30 Jun Said through Assistant A, Fri 12 Mar 18:30. Not verified.");
    expect(words).toMatch(/Similar to Lamp return, Sat 20 Mar/);
  });

  it("stays when the switch is off, and leads to the record", async () => {
    const own = client("Assistant A", {}, { counted: 1 });
    const { page, open } = await opened({ clients: () => [own], counted: () => ({ rows: [lamp] }) });
    await open(PAGE);
    const way = panel(page, "Counted at once").getByRole("link", { name: "Return the desk lamp" });
    expect(await way.getAttribute("href")).toBe(`/tasks/${lamp.record.id}`);
  });

  it("makes an entry the person's own with one tap, by the version that the list shows", async () => {
    const own = client("Assistant A", {}, { counted: 1 });
    let state: Entry["state"] = "not_verified";
    const { page, open, confirmed } = await opened({
      clients: () => [own],
      counted: () => ({ rows: [{ ...lamp, state, record: { ...lamp.record, row_version: 4 } }] }),
      confirm: () => {
        state = "confirmed";
        return {};
      },
    });
    await open(PAGE);
    await page.getByRole("button", { name: "Confirm: Return the desk lamp" }).tap();
    await settled(page);
    expect(confirmed).toEqual([{ id: lamp.record.id, body: { action: "confirm", expected_version: 4 } }]);
    expect(await wordsOf(page, "Counted at once")).toContain("Confirmed by you");
    expect(await page.getByRole("button", { name: /^Confirm/ }).count()).toBe(0);
  });

  it("confirms nothing that changed meanwhile, and says so", async () => {
    const own = client("Assistant A", {}, { counted: 1 });
    const { page, open } = await opened({
      clients: () => [own],
      counted: () => ({ rows: [lamp] }),
      confirm: () => refused("STALE_VERSION", 409),
    });
    await open(PAGE);
    await page.getByRole("button", { name: "Confirm: Return the desk lamp" }).tap();
    expect(await panel(page, "Counted at once").getByRole("alert").innerText()).toContain("Nothing was saved");
    expect(await wordsOf(page, "Counted at once")).toContain("Not verified.");
  });

  it("offers no step for a fact, which this release cannot confirm yet", async () => {
    const own = client("Assistant A", {}, { counted: 1 });
    const fact = entry("The spare key", {
      ...{ kind: "fact", value: "With the neighbour on the left" },
      record: { kind: "edge", id: randomUUID(), row_version: 1 },
    });
    const { page, open } = await opened({ clients: () => [own], counted: () => ({ rows: [fact] }) });
    await open(PAGE);
    expect(await wordsOf(page, "Counted at once")).toContain("With the neighbour on the left");
    expect(await panel(page, "Counted at once").getByRole("button").count()).toBe(0);
    expect(await panel(page, "Counted at once").getByRole("link").count()).toBe(0);
  });

  it("says what became of an entry, and no longer that it is not verified", async () => {
    const own = client("Assistant A", {}, { counted: 3 });
    const rows = [
      entry("One", { state: "confirmed" }),
      entry("Two", { state: "corrected" }),
      entry("Three", { state: "withdrawn" }),
    ];
    const { page, open } = await opened({ clients: () => [own], counted: () => ({ rows }) });
    await open(PAGE);
    const words = await wordsOf(page, "Counted at once");
    expect(words).toContain("Confirmed by you");
    expect(words).toContain("Corrected by you");
    expect(words).toContain("Withdrawn by you");
    expect(words).not.toContain("Not verified.");
  });

  it("shows the further entries when asked", async () => {
    const own = client("Assistant A", {}, { counted: 2 });
    const { page, open } = await opened({
      clients: () => [own],
      counted: (given) => (given.get("cursor") ? { rows: [entry("Second")] } : { rows: [entry("First")], next: "c2" }),
    });
    await open(PAGE);
    expect(await wordsOf(page, "Counted at once")).not.toContain("Second");
    await page.getByRole("button", { name: "More", exact: false }).first().tap();
    await settled(page);
    expect(await wordsOf(page, "Counted at once")).toMatch(/First.*Second/);
  });
});

describe("the way to the page", () => {
  it("stands below the list of the clients", async () => {
    const { page, open } = await opened({ clients: () => [client("Assistant A", {})] });
    await open("/sources");
    await page.getByRole("link", { name: "What counts at once" }).tap();
    await page.getByRole("heading", { name: "What counts at once" }).waitFor();
    expect(new URL(page.url()).pathname).toBe(PAGE);
  });

  it("is not offered by a service that has no switches yet", async () => {
    const { page, open } = await opened({ clients: () => [client("Assistant A", null)] });
    await open("/sources");
    expect(await page.getByRole("link", { name: "What counts at once" }).count()).toBe(0);
    await open(PAGE);
    expect(await page.getByRole("switch").count()).toBe(0);
  });
});

describe("the page on the phone", () => {
  it.each([
    { name: "English", options: {} },
    { name: "Chinese", options: { chosen: "zh-CN" } },
    { name: "the largest text", options: { type: 3.1 } },
    { name: "a wide face", options: { type: 1.35, face: "DejaVu Sans" } },
  ])("has no overflow, no small target and no fault of access: $name", async ({ options }) => {
    const { page, open } = await opened(
      {
        clients: () => [
          client("Assistant A", { date: ON }, { counted: 1 }),
          client("Assistant B", { available: false }),
        ],
        counted: () => ({ rows: [entry("Library card ends")] }),
      },
      options,
    );
    await open(PAGE);
    expect(await overflow(page)).toEqual([]);
    expect(await smallTargets(page)).toEqual([]);
    expect(await accessibility(page)).toEqual([]);
  });
});
