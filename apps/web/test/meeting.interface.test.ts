// W-07 on the screen of the phone: the brief before a meeting, the answers to the claims of its note, the page of the
// project and the two clocks of one fact (FX-MEETING, FX-NORTHWIND, FX-WIKI; evidence class simulation). Every figure
// and every value is compared with the answer of the service or with the fixture.
import { randomUUID } from "node:crypto";
import { claimId, idOf, northwind, type Place, seedMorning } from "@aidar/db/testing";
import type { Page } from "playwright-core";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Browser, useStack } from "../../api/test/stack.ts";
import { accessibility, newPerson, overflow, pathOf, settled, smallTargets, tap, textOf, usePhone } from "./phone.ts";

const BEFORE = "2027-02-12T09:50:00-05:00";
const REVIEW = northwind().decisions[0]?.at as string; // 16:20
const DAY = "weekly_review_day";
const stack = useStack("web_meeting");
const phone = usePhone(stack);

// biome-ignore lint/suspicious/noExplicitAny: a body is read freely. The suites of the service check its contract.
type Body = any;
type Owner = {
  browser: Browser;
  place: Place;
  id(name: string): string;
  claim(name: string, revision?: number): string;
};
async function owner(notes: number): Promise<Owner> {
  const { browser, place } = await newPerson(stack);
  await seedMorning(stack.admin, { "WS-A": place, "WS-B": (await newPerson(stack)).place }, notes);
  return {
    ...{ browser, place, id: (name) => idOf(place.tenant, name) },
    claim: (name, revision = 2) => claimId(place, name, revision),
  };
}
const ask = async (browser: Browser, path: string, body?: object): Promise<Body> =>
  (await (body ? browser.post(path, body) : browser.fetch(path))).json();
const historyOf = (one: Owner, clocks: object = {}) =>
  ask(one.browser, "/api/v1/knowledge/history", { entity_id: one.id("ENT-NORTHWIND"), predicate: DAY, ...clocks });
const claimsOf = async (one: Owner): Promise<Body[]> =>
  (await ask(one.browser, `/api/v1/meetings/claims?event_id=${one.id("EV-NW-0212")}`)).data.claims;

const rows = (page: Page, name: string): Promise<string[][]> =>
  page
    .getByRole("table", { name, exact: true })
    .locator("tbody tr")
    .evaluateAll((all) => {
      // biome-ignore lint/performance/useDomNodeTextContent: the breaks between the lines of a cell count.
      const text = (cell: HTMLElement) => cell.innerText.replace(/, opens the page of .*? tab/g, "");
      const cells = (row: Element) => [...(row as HTMLTableRowElement).cells];
      return all.map((row) => cells(row).map((cell) => text(cell).replace(/\s+/g, " ").trim()));
    });
const card = (page: Page, claim: string) => page.locator(`section[data-claim='${claim}']`);
const press = async (page: Page, claim: string, name: string) => {
  await card(page, claim).getByRole("button", { name, exact: true }).tap();
  await settled(page);
};
const REVIEWED = "/api/v1/meetings/claims/review";

describe("the brief before the meeting", () => {
  let a: Owner;
  beforeAll(async () => {
    stack.neon.setClock(BEFORE);
    a = await owner(0);
  });
  beforeEach(() => stack.neon.setClock(BEFORE));

  it("opens from the next appointment on Today", async () => {
    const { page, open } = await phone(a.browser);
    await open("/");
    await tap(page, ".appointment a.row");
    expect(pathOf(page)).toBe(`/meeting/${a.id("EV-NW-0212")}`);
    expect(await page.locator("h1").innerText()).toBe("Meeting Brief");
    expect(await page.locator("header p").innerText()).toBe("Northwind weekly review · today 10:00–10:45");
  });
  it("shows the six counts of the service, and one line for each recorded thing", async () => {
    const { page, open } = await phone(a.browser);
    const { data } = await ask(a.browser, "/api/v1/meetings/brief", { event_id: a.id("EV-NW-0212") });
    await open(`/meeting/${a.id("EV-NW-0212")}`);
    const shown = await page
      .locator("main [data-count]")
      .evaluateAll((all) =>
        Object.fromEntries(
          all.map((one) => [one.getAttribute("data-count"), Number(one.querySelector("dd")?.textContent)]),
        ),
      );
    expect(shown).toEqual(data.counts);
    expect(await rows(page, "Since the last meeting")).toEqual([
      ["Decision", "Weekly review day: Friday Since Mon 1 Feb", "Confirmed Your statement, Mon 1 Feb 09:00"],
      ["Obligation", "Send the revised scope summary Since Fri 5 Feb · no due date", "Open"],
      ["Waiting", "Waiting for the organizer's agenda Since Wed 10 Feb · look again Wed 17 Feb", "Waiting Dana Lopez"],
      [
        "Question",
        "Who sends the vendor summary? Since Fri 5 Feb",
        expect.stringMatching(/^Unresolved Meeting note, revision 1/),
      ],
      ["Document", "Scope summary draft", "Changed OneDrive • Personal, revision 2, Wed 10 Feb 11:00"],
    ]);
    expect(await rows(page, "People in this meeting")).toEqual([
      ["Dana Lopez", "Organizer", "Northwind meeting organizer"],
      ["Jordan Patel", "Attendee", "Colleague on the Northwind project"],
    ]);
  });
  it("says how far each source was read, and that what is missing is unknown", async () => {
    const { page, open } = await phone(a.browser);
    await open(`/meeting/${a.id("EV-NW-0212")}`);
    const read = await rows(page, "Coverage of this brief");
    expect(read[0]).toEqual([
      ...[
        "Granola • Personal workspace",
        expect.stringMatching(/^Folder Northwind, notes from Wed 13 Jan /),
        "Partial",
      ],
    ]);
    const text = await textOf(page);
    expect(text).toContain("Notes from Wed 13 Jan 2027. Earlier notes cannot be read.");
    expect(text).toContain("unknown, not none");
    expect(text).toContain("Ask Dana Lopez before the meeting.");
    expect(text).not.toMatch(/another folder|Vendor call/i); // the notes that Aidar may not read (FX-MEETING)
  });
  it("leads to the history of a decision, to the claims and to the page of the project", async () => {
    const { page, open } = await phone(a.browser);
    const brief = `/meeting/${a.id("EV-NW-0212")}`;
    const project = `/wiki/${a.id("ENT-NORTHWIND")}`;
    await open(brief);
    await tap(page, `a[href='${project}/history/${DAY}']`);
    expect(await page.locator("h1").innerText()).toBe("History: Weekly review day");
    await tap(page, "header button");
    await tap(page, `a[href='${brief}/claims']`);
    expect(await textOf(page)).toContain("No note of this meeting has been read yet.");
    await tap(page, "header button");
    await tap(page, `a[href='${project}']`);
    expect(await page.locator("h1").innerText()).toBe("Northwind");
  });
  it("is prepared again on request", async () => {
    const { page, open } = await phone(a.browser);
    await open(`/meeting/${a.id("EV-NW-0212")}`);
    expect(await textOf(page)).toContain("Prepared 09:50");
    stack.neon.setClock("2027-02-12T09:55:00-05:00");
    await page.getByRole("button", { name: "Refresh brief" }).tap();
    await page.getByText("Prepared 09:55").waitFor();
  });
});

describe("the claims after the meeting", () => {
  let a: Owner;
  beforeAll(() => stack.neon.setClock(REVIEW));
  beforeEach(async () => {
    stack.neon.setClock(REVIEW);
    a = await owner(2);
  });
  const screen = async (one = a) => {
    const device = await phone(one.browser);
    await device.open(`/meeting/${one.id("EV-NW-0212")}/claims`);
    return device;
  };
  const bar = (page: Page) =>
    page.locator("[data-part]").evaluateAll((all) => all.map((one) => one.getAttribute("data-part")));

  it("open from their line on Today", async () => {
    const { page, open } = await phone(a.browser);
    await open("/attention?bucket=open_undated");
    await tap(page, `main .list a.row[href='/claim/${a.claim("CLAIM-ACT-1")}']`);
    expect(await page.locator("h1").innerText()).toBe("Review meeting claims");
    expect(await page.locator("section[data-claim]").count()).toBe(3);
    expect(await page.locator("header p").innerText()).toBe(
      "Northwind weekly review · note revision 2, read today 14:10",
    );
  });
  it("take one answer to the question of a decision, and change nothing before it", async () => {
    const { page } = await screen();
    expect(await bar(page)).toEqual(["pending 3"]);
    const decision = a.claim("CLAIM-DAY");
    await press(page, decision, "Accept");
    expect(await card(page, decision).getByRole("alert").innerText()).toContain("Choose one of the two first.");
    expect((await historyOf(a)).data.value.text).toBe("Friday");

    await card(page, decision).getByRole("button", { name: "Corrects earlier knowledge" }).tap();
    expect(await card(page, decision).innerText()).toContain(
      "Monday holds from Mon 8 Feb. Aidar records that it learned this today.",
    );
    await press(page, decision, "Accept");
    expect(await card(page, decision).locator(".chip").innerText()).toBe("Accepted today 16:20");
    expect(await bar(page)).toEqual(["accepted 1", "pending 2"]);
    const { data } = await historyOf(a);
    expect([data.value.text, data.known.superseded_at]).toEqual(["Monday", null]);
    const expected = northwind().side_effects_expected;
    expect(data.effects[0].counts).toMatchObject({
      ...{ decisions_recorded: expected.decisions_recorded, proposals_created: expected.calendar_proposals_created },
      ...{ calendar_occurrences_moved: expected.calendar_occurrences_moved, earlier_briefs_changed: 0 },
    });
    expect((await rows(page, "What this review did")).map(([name, count]) => [name, Number(count)])).toEqual([
      ["Decisions recorded", 1],
      ["Knowledge versions", data.effects[0].counts.knowledge_versions],
      ["Proposals created", 1],
      ["Tasks created", 0],
      ["Calendar occurrences moved", 0],
      ["Earlier briefs changed", 0],
    ]);
    await card(page, decision).getByRole("link", { name: "Open history" }).tap();
    await settled(page);
    expect(pathOf(page)).toBe(`/wiki/${a.id("ENT-NORTHWIND")}/history/${DAY}`);
  });
  it("reject with a way back", async () => {
    const { page } = await screen();
    const room = a.claim("CLAIM-ACT-2");
    await press(page, room, "Reject");
    expect(await card(page, room).locator(".chip").innerText()).toBe("Rejected today 16:20");
    await press(page, room, "Undo");
    expect(await card(page, room).locator(".chip").innerText()).toBe("Pending");
    expect((await claimsOf(a)).find((c) => c.claim_id === room)).toMatchObject({ state: "proposed", became: null });
  });
  it("defer to a day of the person, seven days later unless changed", async () => {
    const { page } = await screen();
    const act = a.claim("CLAIM-ACT-1");
    await press(page, act, "Defer");
    const day = card(page, act).getByLabel("Ask me again on");
    expect(await day.inputValue()).toBe("2027-02-19");
    await day.fill("2027-02-22");
    await press(page, act, "Defer until this day");
    expect(await card(page, act).locator(".chip").innerText()).toBe("Deferred to Mon 22 Feb");
    await tap(page, "nav.tabs a[href='/']");
    const { page: list, open } = await phone(a.browser);
    await open("/attention?bucket=open_undated");
    expect(await list.locator(`a.row[href='/claim/${act}']`).count()).toBe(0);
  });
  it("correct a claim beside the words of the note, and invent no owner and no date", async () => {
    const { page } = await screen();
    const act = a.claim("CLAIM-ACT-1");
    await press(page, act, "Correct");
    const form = card(page, act).locator("form");
    expect(await form.locator("input").evaluateAll((all) => all.map((one) => (one as HTMLInputElement).value))).toEqual(
      [...["Send the revised schedule", "", ""]],
    );
    await form.getByLabel("Text").fill("Send the revised schedule to the vendor");
    await form.getByLabel("Due").fill("2027-02-16");
    await press(page, act, "Save and accept");
    const text = await card(page, act).innerText();
    expect(text).toContain("Send the revised schedule to the vendor");
    expect(text).toContain("In the note: Send the revised schedule");
    const claim = (await claimsOf(a)).find((c) => c.claim_id === act);
    expect(claim.latest).toMatchObject({
      disposition: "correct",
      corrected: { statement: "Send the revised schedule to the vendor", due_on: "2027-02-16" },
    });
    expect(claim.latest.corrected).not.toHaveProperty("owner"); // it was not touched
  });
  /** Sends the correction while the network fails as told, and returns the keys of the requests. */
  async function corrected(fail: { arrives: boolean; reads: boolean }) {
    const { page, context } = await screen();
    const decision = a.claim("CLAIM-DAY");
    const keys: string[] = [];
    await context.route(`**${REVIEWED}`, async (route) => {
      const key = route.request().headers()["idempotency-key"] ?? "";
      keys.push(key);
      if (keys.length > 1) return route.continue();
      if (fail.arrives) await a.browser.post(REVIEWED, route.request().postDataJSON(), { "idempotency-key": key });
      return route.abort("connectionreset");
    });
    const reads = "**/api/v1/meetings/claims?*";
    if (!fail.reads) await context.route(reads, (route) => route.abort("connectionreset"));
    await card(page, decision).getByRole("button", { name: "Corrects earlier knowledge" }).tap();
    await press(page, decision, "Accept");
    return { page, decision, keys, back: () => context.unroute(reads) };
  }
  const chip = (page: Page, claim: string) => card(page, claim).locator(".chip").innerText();
  it("find out alone that an answer arrived although its receipt was lost", async () => {
    const { page, decision, keys } = await corrected({ arrives: true, reads: true });
    expect(await chip(page, decision)).toBe("Accepted today 16:20");
    expect(await card(page, decision).getByRole("alert").count()).toBe(0);
    expect(keys).toHaveLength(1);
  });
  it("say that the outcome is unknown, and look it up on request", async () => {
    const { page, decision, back } = await corrected({ arrives: true, reads: false });
    expect(await card(page, decision).getByRole("alert").innerText()).toContain("Outcome unknown.");
    await back();
    await press(page, decision, "Check");
    expect(await chip(page, decision)).toBe("Accepted today 16:20");
  });
  it("send the same answer with the same key, so that it counts once", async () => {
    const { page, decision, keys } = await corrected({ arrives: false, reads: true });
    expect(await card(page, decision).getByRole("alert").innerText()).toContain("Outcome unknown.");
    await press(page, decision, "Accept");
    expect(await chip(page, decision)).toBe("Accepted today 16:20");
    expect([keys.length, new Set(keys).size]).toEqual([2, 1]);
    expect((await historyOf(a)).data.versions).toHaveLength(3);
  });
  it("record nothing over a fact that changed in the meantime, and show it", async () => {
    const { page } = await screen();
    const decision = (await claimsOf(a)).find((c) => c.claim_id === a.claim("CLAIM-DAY"));
    const answer = await a.browser.post("/api/v1/meetings/claims/review", {
      ...{ claim_id: decision.claim_id, expected_version: 1, disposition: "correct", corrected: { value: "Tuesday" } },
      ...{ change_kind: "correction", expected_fact_version: decision.confirmed.version_id },
    });
    expect(answer.status).toBe(201);
    await card(page, decision.claim_id).getByRole("button", { name: "Corrects earlier knowledge" }).tap();
    await press(page, decision.claim_id, "Accept");
    const text = await card(page, decision.claim_id).innerText();
    expect(text).toContain("Your answer was not recorded.");
    expect(text).toContain("Tuesday");
    expect((await historyOf(a)).data.value.text).toBe("Tuesday");
  });
  it("show how the claim stands when the service no longer takes the answer", async () => {
    const act = a.claim("CLAIM-ACT-2");
    const { page, context } = await screen();
    await press(page, act, "Accept as mine");
    // A copy from before the way back ended: the version is right and the answer is no longer allowed.
    const reads = "**/api/v1/meetings/claims?*";
    await context.route(reads, async (route) => {
      const { pathname, search } = new URL(route.request().url());
      const json = await ask(a.browser, pathname + search);
      for (const claim of json.data.claims) if (claim.claim_id === act) claim.undo_available = true;
      await route.fulfill({ json });
    });
    await page.reload();
    await card(page, act).getByRole("button", { name: "Undo" }).waitFor();
    await context.unroute(reads);
    await press(page, act, "Undo");
    const text = await card(page, act).innerText();
    expect(text).toContain(
      "Your answer was not recorded. This claim changed in the meantime and is shown as it stands.",
    );
    expect(await card(page, act).getByRole("button", { name: "Undo" }).count()).toBe(0);
  });
  it("offer no answer without a connection", async () => {
    const { page, context } = await screen();
    await context.setOffline(true);
    const act = card(page, a.claim("CLAIM-ACT-1"));
    await act.getByText("Needs a connection").waitFor();
    for (const button of await act.getByRole("button").all())
      expect(await button.getAttribute("aria-disabled")).toBe("true");
  });
});

describe("the page and the history after the correction", () => {
  let a: Owner;
  beforeAll(async () => {
    stack.neon.setClock(REVIEW);
    a = await owner(2);
    const decision = (await claimsOf(a)).find((c) => c.claim_id === a.claim("CLAIM-DAY"));
    const answer = await a.browser.post("/api/v1/meetings/claims/review", {
      ...{ claim_id: decision.claim_id, expected_version: 1, disposition: "accept" },
      ...{ change_kind: "correction", expected_fact_version: decision.confirmed.version_id },
    });
    expect(answer.status).toBe(201);
  });
  beforeEach(() => stack.neon.setClock("2027-02-13T12:00:00-05:00"));
  const wiki = () => `/wiki/${a.id("ENT-NORTHWIND")}`;

  it("show the present state, what changed, what is open and who is awaited", async () => {
    const { page, open } = await phone(a.browser);
    await open(wiki());
    const lead = page.locator(".lead");
    expect(await lead.locator("h2").innerText()).toBe("Weekly review day: Monday");
    expect((await lead.locator("dl").innerText()).split("\n").map((line) => line.trim())).toEqual([
      ...["Current status", "Monday, from Mon 8 Feb"],
      ...["What changed", "Corrected from Friday on Fri 12 Feb 16:20"],
      ...["Next obligation", "Send the revised scope summary, no due date"],
      ...["Waiting on", "Dana Lopez: Waiting for the organizer's agenda, since Wed 10 Feb"],
    ]);
    expect(await rows(page, "Then and now")).toEqual([
      ["Before Fri 12 Feb 16:20", "Friday"],
      ["Current", "Monday"],
    ]);
    const facts = await rows(page, "Facts on this page");
    expect(facts[0]).toEqual([
      "Weekly review day",
      expect.stringMatching(/^Monday In effect from Mon 8 Feb · learned Fri 12 Feb 16:20 · Meeting note, revision 2/),
      "Source confirmed",
    ]);
    expect(await textOf(page)).toContain("Move the weekly review series to Mondays from 2027-02-15");
    const proposed = page.getByRole("link", { name: /^Move the weekly review series/ });
    expect(await proposed.getAttribute("href")).toMatch(/^\/item\//);
    await proposed.tap();
    await settled(page);
    expect(await page.locator("h1").innerText()).not.toContain("Not found");
    expect(await textOf(page)).toContain("Move the weekly review series");
  });
  it.each(northwind().queries_brd)("answer $effective_at as known at $known_at: $expected_answer", async (query) => {
    const { page, open } = await phone(a.browser);
    await open(`${wiki()}/history/${DAY}`);
    await page.getByRole("button", { name: "As known then" }).tap();
    await settled(page);
    await page.getByLabel("Effective on").fill(query.effective_at.slice(0, 10));
    await settled(page);
    await page.getByLabel("As known on").fill(query.known_at.slice(0, 10));
    await settled(page);
    expect(await page.locator(".lead h2").innerText()).toBe(query.expected_answer);
    const service = await historyOf(a, { effective_at: query.effective_at, known_at: query.known_at });
    expect(service.data.value.text).toBe(query.expected_answer);
    expect(new URL(page.url()).search).toBe(
      `?on=${query.effective_at.slice(0, 10)}&known=${query.known_at.slice(0, 10)}`,
    );
  });
  it("name both answers when they differ, and tell a missing record from an answer", async () => {
    const { page, open } = await phone(a.browser);
    await open(`${wiki()}/history/${DAY}?on=2027-02-09&known=2027-02-11`);
    const lead = page.locator(".lead");
    expect(await lead.locator(".chip").innerText()).toBe("Earlier knowledge");
    expect(await lead.innerText()).toContain(
      "This is what Aidar knew on Thu 11 Feb about Tue 9 Feb. Asked today, the answer is Monday.",
    );
    expect(await rows(page, "Questions")).toEqual([
      ["1", "Tue 9 Feb", "Thu 11 Feb", "Friday"],
      ["2", "Tue 9 Feb", "Today", "Monday"],
    ]);
    await open(`${wiki()}/history/${DAY}?on=2027-01-31`);
    expect(await lead.locator("h2").innerText()).toBe("Not recorded");
    expect(await lead.innerText()).not.toContain("Friday");
  });
  it("keep every version, and count what the correction touched", async () => {
    const { page, open } = await phone(a.browser);
    await open(`${wiki()}/history/${DAY}`);
    const heads = page.getByRole("table", { name: "Versions kept" }).locator("thead th");
    expect(await heads.allInnerTexts()).toEqual(["Value", "In effect", "Known by Aidar"]);
    expect(await rows(page, "Versions kept")).toEqual([
      ["Monday", "From Mon 8 Feb", "From Fri 12 Feb 16:20 Current"],
      ["Friday", "Mon 1 Feb to Sun 7 Feb", "From Fri 12 Feb 16:20 Current"],
      ["Friday", "From Mon 1 Feb", "Mon 1 Feb 09:00 to Fri 12 Feb 16:20 Superseded, kept"],
    ]);
    const { data } = await historyOf(a);
    const touched = (await rows(page, "What the decision touched")).map(([, count]) => Number(count));
    const { counts } = data.effects[0];
    expect(touched).toEqual([
      ...[counts.earlier_briefs_changed, counts.calendar_occurrences_moved, counts.tasks_created],
      counts.proposals_created,
    ]);
    const chart = await page.getByRole("img", { name: /^Two clocks/ }).getAttribute("aria-label");
    expect(chart).toContain("Known from Mon 1 Feb 09:00 to Fri 12 Feb 16:20: Friday, from Mon 1 Feb.");
    expect(chart).toContain("Known from Fri 12 Feb 16:20: Friday, Mon 1 Feb to Sun 7 Feb, Monday, from Mon 8 Feb.");
  });

  const screens = () => [
    ...[`/meeting/${a.id("EV-NW-0212")}`, `/meeting/${a.id("EV-NW-0212")}/claims`, `/claim/${a.claim("CLAIM-ACT-1")}`],
    ...[wiki(), `${wiki()}/history/${DAY}`, `${wiki()}/history/${DAY}?on=2027-02-09&known=2027-02-11`],
  ];
  it("say to another person what an unknown address says", async () => {
    const other = await phone((await newPerson(stack)).browser);
    const said = async (path: string) => {
      await other.open(path);
      return textOf(other.page);
    };
    for (const path of screens()) {
      const unknown = await said(path.replace(/[0-9a-f-]{36}/, randomUUID()));
      expect(unknown).toMatch(
        /This link does not open anything in your account|No note of this meeting has been read|Not recorded/,
      );
      expect([path, await said(path)]).toEqual([path, unknown]);
    }
  });
  it.each([
    ["default", 1, "en-CA"],
    ["default", 1, "zh-CN"],
    ["larger", 1.5, "en-CA"],
    ["double", 2, "en-CA"],
    ["double", 2, "zh-CN"],
    ["largest", 3.1, "en-CA"],
    ["largest", 3.1, "zh-CN"],
  ])("are accessible at the %s type size (%f, %s)", async (_name, type, locale) => {
    const look = { type, locale, ...(type > 1 && { face: "DejaVu Sans" }) };
    const { page, open } = await phone(a.browser, { ...look, chosen: locale === "zh-CN" ? locale : "en" });
    for (const path of screens()) {
      await open(path);
      for (const name of [/^(Defer|推迟)$/, /^(Correct|更正)$/]) {
        const button = page.getByRole("button", { name }).last();
        if ((await button.count()) > 0) await button.tap();
      }
      expect([path, await accessibility(page), await overflow(page)]).toEqual([path, [], []]);
      if (locale === "zh-CN")
        expect([path, await textOf(page)]).not.toEqual([path, expect.stringMatching(/undefined|\{\w+\}/)]);
      if (type === 1) expect([path, await smallTargets(page)]).toEqual([path, []]);
    }
  });
});
