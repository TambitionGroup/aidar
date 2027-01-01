// SCR-SOURCES (UX 21.2): what Aidar reads, until when each folder is verified, and what it never reads. Every line is
// compared with the answer of the service (synthetic sources; evidence class simulation).
import { idOf, type Place, seedSources } from "@aidar/db/testing";
import type { Page } from "playwright-core";
import { beforeAll, describe, expect, it } from "vitest";
import { type Browser, pinClock, useStack } from "../../api/test/stack.ts";
import type { Sources } from "../src/types.ts";
import { accessibility, newPerson, overflow, smallTargets, textOf, usePhone } from "./phone.ts";

const stack = useStack("web_sources");
const phone = usePhone(stack);
let a: Browser;
let b: Browser;
let none: Browser;
let place: Place;
beforeAll(async () => {
  await pinClock(stack, "2027-03-01T09:30:00-05:00");
  const [first, second] = [await newPerson(stack), await newPerson(stack)];
  [a, b, none, place] = [first.browser, second.browser, (await newPerson(stack)).browser, first.place];
  await seedSources(stack.admin, { "WS-A": place, "WS-B": second.place }, "2027-03-01T08:00:00-05:00");
});
const held = async (person: Browser) =>
  ((await (await person.fetch("/api/v1/sources")).json()) as Sources).data.sources;
const change = (table: string, name: string, values: string) =>
  stack.admin.query(`update source.${table} set ${values} where connection_id = $1`, [idOf(place.tenant, name)]);

const lines = (page: Page, table: string): Promise<string[][]> =>
  page
    .getByRole("table", { name: table, exact: true })
    .locator("tbody tr")
    .evaluateAll((all) => {
      // biome-ignore lint/performance/useDomNodeTextContent: the breaks between the lines of a cell count.
      const text = (cell: HTMLElement) => cell.innerText.replace(/\s+/g, " ").trim();
      return all.map((row) => [...(row as HTMLTableRowElement).cells].map(text));
    });
const lineOf = async (page: Page, table: string, start: string) =>
  (await lines(page, table)).find(([head]) => head?.startsWith(start));
const SOURCES = "Connected sources";
const FOLDERS = "State per folder";
const CHOSEN = "Folders that you chose";

describe("the sources of a person", () => {
  it("has one line for each source of the service, with what it is used for and how far it is verified", async () => {
    const { page, open } = await phone(a);
    await open("/sources");
    expect((await lines(page, SOURCES)).map(([head]) => head)).toEqual(
      (await held(a)).map(({ alias }) => expect.stringContaining(alias)),
    );
    expect(await lineOf(page, SOURCES, "Google Drive • Household")).toEqual([
      ...["Google Drive • Household Drive", "Knowledge, Inbox", "Verified to today 08:00"],
    ]);
    // Each new mail is announced, and nobody can say that every announcement arrived.
    expect((await lineOf(page, SOURCES, "Gmail"))?.[2]).toBe("Last event today 08:00");
    // Aidar counts nothing of these, so a state of the reading would be invented.
    expect((await lineOf(page, SOURCES, "Todoist"))?.slice(1)).toEqual(["Tasks", "In no count"]);
  });
  it("has one line for each folder class that is read, and says how often", async () => {
    const { page, open } = await phone(a);
    await open("/sources");
    const classes = (await held(a)).flatMap(({ folder_classes }) => folder_classes);
    expect(await lines(page, FOLDERS)).toHaveLength(classes.filter(({ mode }) => mode !== "not_connected").length);
    const rows = await lines(page, FOLDERS);
    expect(rows).toContainEqual(["Inbox Outlook • Personal", "Hourly, 08:00 to 22:00", "Verified to today 08:00"]);
    expect(rows).toContainEqual(["Inbox Gmail • Personal", "Each new mail", "Last event today 08:00"]);
    expect(rows).toContainEqual(["Sent Gmail • Personal", "On request", "In no count"]);
    expect(rows).toContainEqual(["Inbox folders Google Drive • Intake", "Every hour", "Verified to today 08:00"]);
    expect(rows).toContainEqual([
      ...["Knowledge folders OneDrive • Personal", "Once a day", "Verified to today 08:00"],
    ]);
  });
  it("names the chosen folders, and what is never read", async () => {
    const { page, open } = await phone(a);
    await open("/sources");
    const rows = await lines(page, CHOSEN);
    expect(rows).toHaveLength((await held(a)).flatMap(({ folders }) => folders).length);
    expect(rows).toContainEqual(["Insurance Google Drive • Household", "Knowledge", "Read"]);
    expect(rows).toContainEqual(["Inbox Google Drive • Intake", "Inbox for personal records", "Read"]);
    expect(await lines(page, "Never read")).toContainEqual(["Personal Vault", "OneDrive • Personal"]);
  });
  it("shows nothing of another person, and no empty table without a source", async () => {
    const own = await phone(b);
    await own.open("/sources");
    expect((await lines(own.page, SOURCES)).map(([head]) => head)).toEqual(
      (await held(b)).map(({ alias }) => expect.stringContaining(alias)),
    );
    expect(await textOf(own.page)).not.toContain("Household");
    const { page, open } = await phone(none);
    await open("/sources");
    for (const name of [SOURCES, FOLDERS, CHOSEN, "Never read"])
      expect(await page.getByRole("table", { name, exact: true }).count()).toBe(0);
    expect(await textOf(page)).toContain("No source is connected.");
  });
  it("reads well, in both languages and with large type", async () => {
    for (const options of [{ face: "DejaVu Sans" }, { type: 2, face: "DejaVu Sans" }, { chosen: "zh-CN" }]) {
      const { page, open } = await phone(a, options);
      await open("/sources");
      await page.getByRole("table").first().waitFor();
      expect(await overflow(page)).toEqual([]);
      expect(await smallTargets(page)).toEqual([]);
      expect(await accessibility(page)).toEqual([]);
    }
  });
});

describe("a gap", () => {
  it("is never shown as verified: a lost connection, a failed message, a late folder, a stopped folder", async () => {
    await change("connection", "SRC-A-GD1", "state = 'disconnected', state_since = '2027-02-28T21:00:00-05:00'");
    // Its folders end with it when the person disconnects it. A change by nobody ends nothing (PA-02, source.check_end).
    await change("drive_binding", "SRC-A-GD1", "state = 'removed', knowledge_enabled = false");
    await change("folder_binding", "SRC-A-GD1", "state = 'removed'");
    await change("coverage", "SRC-A-GMAIL", "open_failures = case folder_class when 'inbox' then 2 else 0 end");
    await change(
      "coverage",
      "SRC-A-OUTLOOK",
      "last_outcome = case folder_class when 'junk' then 'failed' else 'completed' end",
    );
    await change("drive_binding", "SRC-A-OD1", "state = 'unverified', stopped_by = 'root_gone'");
    const { page, open } = await phone(a);
    await open("/sources");
    expect((await lineOf(page, SOURCES, "Google Drive • Household"))?.[2]).toBe("Disconnected Since Sun 28 Feb 21:00");
    expect((await lineOf(page, SOURCES, "Gmail"))?.[2]).toBe("Not complete Last event today 08:00");
    expect((await lineOf(page, SOURCES, "Outlook • Personal"))?.[2]).toBe("Not complete Verified to today 08:00");
    const rows = await lines(page, FOLDERS);
    // What belongs to a source that is not connected is not verified either, whatever its last reading said.
    expect(rows).toContainEqual(["Inbox folders Google Drive • Household", "Not read now", "Disconnected"]);
    expect(rows).toContainEqual(["Inbox Gmail • Personal", "Each new mail", "2 open failures Last event today 08:00"]);
    expect(rows).toContainEqual([
      "Junk Outlook • Personal",
      "Hourly, 08:00 to 22:00",
      "Failed Verified to today 08:00",
    ]);
    expect(rows).toContainEqual(["Sent Outlook • Personal", "Hourly, 08:00 to 22:00", "Verified to today 08:00"]);
    expect(await lineOf(page, CHOSEN, "Policies")).toEqual([
      ...["Policies OneDrive • Personal", "Knowledge", "Stopped The folder is no longer at the provider."],
    ]);
  });
});
