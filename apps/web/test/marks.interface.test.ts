// The urgent marks of mails (UX 03.7 and 21.2; MED-07, HOME-05, ACT-06, DETAIL-02): more than three lines of a mailbox,
// the question about the sender when a line is closed, the senders who do not count, and what the evidence of a mail says.
// Sources stand on the service. The other answers are laid over it and read as the contract says (simulation).
import { randomUUID } from "node:crypto";
import { Activity, Attention, CloseExceptionInput, EventDetail, Home as HomeData } from "@aidar/contracts";
import { idOf, type Place, seedSources } from "@aidar/db/testing";
import type { Page } from "playwright-core";
import { beforeAll, describe, expect, it } from "vitest";
import { type Browser, pinClock, useStack } from "../../api/test/stack.ts";
import type { Home } from "../src/types.ts";
import { alert, button, lines } from "./case-page.ts";
import { accessibility, newPerson, overflow, smallTargets, textOf, usePhone } from "./phone.ts";

const stack = useStack("web_marks");
const phone = usePhone(stack);
let a: Browser;
let place: Place;
const at = (time: string, day = "2027-02-12") => `${day}T${time}:00-05:00`;
beforeAll(async () => {
  await pinClock(stack, at("09:20"));
  const [first, second] = [await newPerson(stack), await newPerson(stack)];
  [a, place] = [first.browser, first.place];
  await seedSources(stack.admin, { "WS-A": place, "WS-B": second.place }, at("08:00"));
});
type Options = NonNullable<Parameters<typeof phone>[1]>;
const home = async () => (await (await a.fetch("/api/v1/home")).json()) as Home;
const LAYOUTS: Options[] = [{ face: "DejaVu Sans", type: 1.35 }, { type: 3.1 }, { chosen: "zh-CN" }];
async function fits(page: Page) {
  expect(await overflow(page)).toEqual([]);
  expect(await smallTargets(page)).toEqual([]);
  expect(await accessibility(page)).toEqual([]);
}

describe("more than three marked mails of one mailbox", () => {
  const unfiled = (n: number) => ({
    ...{ exception_id: `x-${n}`, row_version: 1, text_key: "unfiled.marked_urgent", source_alias: "Gmail • Personal" },
    ...{ evidence: `e-${n}`, recorded_at: at("07:10"), counted_as: "processing_failure" },
  });
  const more = (source_alias: string, count: number) => ({ source_id: `s-${count}`, source_alias, count });
  async function opened(options: Options = {}) {
    const made = await phone(a, options);
    await made.context.route(/\/api\/v1\/home(\?|$)/, async (route) => {
      const real = await home();
      const today = {
        unfiled_urgent: [1, 2, 3].map(unfiled),
        unfiled_urgent_more: [more("Gmail • Personal", 3), more("Outlook • Personal", 1)],
      };
      await route.fulfill({ json: { ...real, data: HomeData.parse({ ...real.data, ...today }) } });
    });
    await made.context.route(/\/api\/v1\/attention\?/, async (route) => {
      const bucket = new URL(route.request().url()).searchParams.get("bucket") ?? "needs_attention";
      const own = { rows: [], unfiled_urgent: [1, 2, 3, 4, 5, 6].map(unfiled) };
      const data = Attention.parse({ bucket, counted_in_attention: true, total: 6, ...own });
      await route.fulfill({ json: { ...(await home()), data, next_cursor: null } });
    });
    await made.open("/");
    return made;
  }
  it("are three lines and a number on Today, and each of them in the list", async () => {
    const { page } = await opened();
    const line = page.getByRole("link", { name: /more items? marked urgent/ });
    expect(await line.allInnerTexts()).toEqual([
      "3 more items marked urgent in Gmail • Personal could not be filed.",
      "1 more item marked urgent in Outlook • Personal could not be filed.",
    ]);
    const one = /An item marked urgent could not be filed/;
    expect(await page.getByRole("link", { name: one }).count()).toBe(3);
    await line.first().tap();
    await expect.poll(() => page.getByRole("link", { name: one }).count()).toBe(6);
    expect(new URL(page.url()).pathname).toBe("/attention");
    expect(await line.count()).toBe(0);
  });
  it.each(LAYOUTS)("fit on every phone: %o", async (options) => {
    await fits((await opened(options)).page);
  });
});

describe("closing the line of a marked mail", () => {
  const QUESTION = "Should urgent marks of this sender still count?";
  const ASKED = { name: QUESTION };
  const marked = (more: object = {}) => ({
    ...{ id: randomUUID(), row_version: 1, kind: "marked_urgent_unplaced", object_kind: "message", record_id: null },
    ...{ source_alias: "Gmail • Personal", evidence: randomUUID(), reason: "owner_needed", first_seen: at("07:10") },
    ...{ last_seen: at("07:10"), state: "open", next_action: "action.close_line", answer: "close", closed: null },
    ...more,
  });
  type Answer = { status?: number; json: object };
  const closed = (): Answer => ({
    json: {
      ...{ contract: "aidar.v1", code: "COMMITTED" },
      data: {
        ...{ receipt_id: randomUUID(), exception_id: randomUUID(), row_version: 2, disposition: "closed" },
        committed_at: at("09:20"),
      },
    },
  });
  const refused = (reason: string): Answer => ({
    status: 422,
    json: {
      ...{ contract: "aidar.v1", code: "INVALID", message_key: "code.INVALID" },
      issues: [{ path: ["sender_counts"], reason }],
    },
  });
  async function opened(more: object = {}, answer: (body: CloseInput) => Answer = closed, options: Options = {}) {
    const made = await phone(a, options);
    const sent: CloseInput[] = [];
    const one = marked(more);
    await made.context.route("**/api/v1/activity*", async (route) => {
      const data = Activity.parse({ group: "exceptions", open: 1, rows: [one] });
      await route.fulfill({ json: { ...(await home()), data, next_cursor: null } });
    });
    await made.context.route("**/api/v1/exceptions/*/closure", async (route) => {
      const body = CloseExceptionInput.parse(route.request().postDataJSON());
      sent.push(body);
      const { status = 200, json } = answer(body);
      await route.fulfill({ status, json });
    });
    await made.open("/activity?group=exceptions");
    await made.page.locator("table button").first().tap();
    return { ...made, sent };
  }
  type CloseInput = ReturnType<typeof CloseExceptionInput.parse>;
  it("asks about the sender with the two reasons that say so, and Yes is chosen at first", async () => {
    const { page, sent } = await opened();
    const question = page.getByRole("group", ASKED);
    expect(await question.count()).toBe(0);
    await button(page, "Handled elsewhere").tap();
    expect(await question.count()).toBe(0);
    await button(page, "Not urgent").tap();
    expect(await question.getByRole("button", { name: "Yes" }).getAttribute("aria-pressed")).toBe("true");
    await button(page, "Close it").tap();
    await page.getByText("The line is closed.").waitFor();
    expect(sent).toEqual([{ expected_version: 1, reason: "not_urgent" }]);
  });
  it("stops the marks of the sender on No, and says what that means", async () => {
    const { page, sent } = await opened();
    await button(page, "The original is not marked urgent").tap();
    await page.getByRole("group", ASKED).getByRole("button", { name: "No" }).tap();
    expect(await textOf(page)).toContain("Later marks of this sender raise nothing. You can undo this in Sources.");
    await button(page, "Close it").tap();
    await page.getByText("The line is closed.").waitFor();
    expect(sent).toEqual([{ expected_version: 1, reason: "no_mark_in_source", sender_counts: false }]);
  });
  it("sends no answer about the sender with a reason that has no such question", async () => {
    const { page, sent } = await opened();
    await button(page, "Not urgent").tap();
    await page.getByRole("group", ASKED).getByRole("button", { name: "No" }).tap();
    await button(page, "Filed by hand").tap();
    await button(page, "Close it").tap();
    await page.getByText("The line is closed.").waitFor();
    expect(sent).toEqual([{ expected_version: 1, reason: "filed_by_hand" }]);
  });
  it.each([{ object_kind: "file" }, { kind: "held_message" }])(
    "asks nothing for a line without a sender: %o",
    async (more) => {
      const { page } = await opened(more);
      await button(page, "Not urgent").tap();
      expect(await page.getByRole("group", ASKED).count()).toBe(0);
    },
  );
  it.each([
    ["issue.out_of_range", "200 senders of this mailbox do not count already, and there is no room for more."],
    ["issue.not_allowed", "The marks of this sender cannot be stopped here."],
  ])("says that nothing was closed, and closes without it: %s", async (reason, words) => {
    const { page, sent } = await opened({}, (body) => (body.sender_counts === false ? refused(reason) : closed()));
    await button(page, "Not urgent").tap();
    await page.getByRole("group", ASKED).getByRole("button", { name: "No" }).tap();
    await button(page, "Close it").tap();
    await page.getByRole("alert").waitFor();
    expect(await alert(page)).toBe(`${words} Nothing was closed. Choose Yes to close the line without it.`);
    await page.getByRole("group", ASKED).getByRole("button", { name: "Yes" }).tap();
    expect(await page.getByRole("alert").count()).toBe(0);
    await button(page, "Close it").tap();
    await page.getByText("The line is closed.").waitFor();
    expect(sent.at(-1)).toEqual({ expected_version: 1, reason: "not_urgent" });
  });
  it.each(LAYOUTS)("fits on every phone: %o", async (options) => {
    const { page } = await opened({}, closed, options);
    await page.getByRole("dialog").getByRole("group").first().getByRole("button").nth(3).tap();
    await page.getByRole("dialog").getByRole("group").nth(1).getByRole("button").nth(1).tap();
    await fits(page);
  });
});

describe("the senders whose marks do not count", () => {
  const TABLE = "Urgent marks that do not count";
  const gmail = () => idOf(place.tenant, "SRC-A-GMAIL");
  const mute = (key: string, domain: string) =>
    stack.admin.query(
      `insert into ops.config (tenant_id, account_id, key, scope_ref, value)
       select tenant_id, owner_account_id, 'urgent.muted_sender', $2, $3 from source.connection where connection_id = $1`,
      [gmail(), `${gmail()}/${key.repeat(64)}`, { domain, muted: true }],
    );
  it("stand in no table while there are none", async () => {
    const { page, open } = await phone(a);
    await open("/sources");
    await page.getByRole("table").first().waitFor();
    expect(await page.getByRole("table", { name: TABLE }).count()).toBe(0);
  });
  it("are listed by domain and day, and count again with one press", async () => {
    await mute("a", "news.example");
    await mute("b", "shop.example");
    const { page, open } = await phone(a);
    await open("/sources");
    await page.getByRole("table", { name: TABLE }).waitFor();
    const rows = (await lines(page, TABLE)).map((cells) => cells.slice(0, 2)).sort();
    expect(rows).toEqual([
      ["news.example Gmail • Personal", expect.stringMatching(/\d/)],
      ["shop.example Gmail • Personal", expect.stringMatching(/\d/)],
    ]);
    await button(page, "Let count again: news.example").tap();
    await page.getByText("Urgent marks of news.example count again, for mails that come from now on.").waitFor();
    await expect.poll(async () => (await lines(page, TABLE)).length).toBe(1);
    const stored = await stack.admin.query(
      "select value ->> 'domain' as domain, value ->> 'muted' as muted from ops.config where key = 'urgent.muted_sender' order by 1",
    );
    expect(stored.rows).toEqual([
      { domain: "news.example", muted: "false" },
      { domain: "shop.example", muted: "true" },
    ]);
  });
  it("a folder that lost its position says that moved mail may be missing, and stays verified", async () => {
    const { page, open, context } = await phone(a);
    await context.route("**/api/v1/sources", async (route) => {
      // biome-ignore lint/suspicious/noExplicitAny: one field of the real answer is changed.
      const real = (await (await a.fetch("/api/v1/sources")).json()) as any;
      for (const source of real.data.sources)
        if (source.alias.startsWith("Outlook"))
          for (const one of source.folder_classes) one.moved_mail_unknown = one.folder_class === "inbox";
      await route.fulfill({ json: real });
    });
    await open("/sources");
    await page.getByRole("table", { name: "State per folder" }).waitFor();
    const rows = (await lines(page, "State per folder")).filter(([, , state]) => state?.includes("Moved"));
    expect(rows).toEqual([
      ["Inbox Outlook • Personal", "Hourly, 08:00 to 22:00", "Verified to today 08:00 Moved older mail may be missing"],
    ]);
  });
  it.each(LAYOUTS)("fit on every phone: %o", async (options) => {
    const { page, open } = await phone(a, options);
    await open("/sources");
    await page.getByRole("table").first().waitFor();
    await fits(page);
  });
});

describe("the evidence of a record", () => {
  const source = (id: string, more: object) => ({
    ...{
      id: id.replace(" ", "-"),
      kind: "mail_reference",
      name: id,
      source_alias: "Gmail • Personal",
      revision: null,
      available: true,
    },
    ...more,
  });
  it("says when a mail came, which day a document names, and that a sender calls it urgent", async () => {
    const { page, open, context } = await phone(a);
    await context.route("**/api/v1/events/record-1", async (route) => {
      const data = EventDetail.parse({
        ...{ event_id: "record-1", row_version: 9, kind: "report", service: null, title: { text: "A report" } },
        ...{
          state: "current",
          due: null,
          next_reminder: null,
          facts: [],
          comparison: [],
          history: [],
          receipt_id: null,
        },
        evidence: [
          source("Mail 1", { received_at: at("07:10"), sender_calls_urgent: true }),
          source("Mail 2", { received_at: null }),
          source("File 1", { kind: "file", document_date: "2027-02-01" }),
          source("File 2", { kind: "file", document_date: null }),
          source("File 3", { kind: "file" }),
        ],
      });
      await route.fulfill({ json: { ...(await home()), data, next_cursor: null } });
    });
    await open("/item/record-1");
    const list = page.locator("section.panel li.row");
    await list.first().waitFor();
    const said = (await list.allInnerTexts()).map((one) => one.replace(/\s+/g, " ").trim());
    expect(said).toEqual([
      "Mail 1 Gmail • Personal · Received today 07:10 The sender calls it urgent. Marks of this sender do not count.",
      "Mail 2 Gmail • Personal · Time of receipt not known",
      "File 1 Gmail • Personal · Dated Mon 1 Feb 2027",
      "File 2 Gmail • Personal · No date in the document",
      "File 3 Gmail • Personal",
    ]);
    await open("/item/record-1/evidence");
    await page.getByRole("dialog").locator("table").waitFor();
    expect((await lines(page, "Evidence")).map(([first]) => first)).toEqual([
      expect.stringContaining("Received today 07:10"),
      expect.stringContaining("Time of receipt not known"),
      expect.stringContaining("Dated Mon 1 Feb 2027"),
      expect.stringContaining("No date in the document"),
      "File 3 Gmail • Personal",
    ]);
    await fits(page);
  });
});
