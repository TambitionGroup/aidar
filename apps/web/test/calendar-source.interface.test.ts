// A calendar that Aidar reads (UX 16.1 and 21.2; ACT-03, CAL-01): the question when many entries are gone at once, with its
// two answers, and the days that the last lists held. The list of exceptions is laid over the service; one answer goes to
// the service itself (simulation).
import { randomUUID } from "node:crypto";
import { Activity, CloseExceptionInput } from "@aidar/contracts";
import { idOf, type Place, seedSources } from "@aidar/db/testing";
import { beforeAll, describe, expect, it } from "vitest";
import { type Browser, pinClock, useStack } from "../../api/test/stack.ts";
import type { Home } from "../src/types.ts";
import { alert, button, lines } from "./case-page.ts";
import { accessibility, newPerson, overflow, smallTargets, textOf, usePhone } from "./phone.ts";

const stack = useStack("web_calendar");
const phone = usePhone(stack);
let a: Browser;
let place: Place;
const at = (time: string) => `2027-02-12T${time}:00-05:00`;
beforeAll(async () => {
  await pinClock(stack, at("09:20"));
  const [first, second] = [await newPerson(stack), await newPerson(stack)];
  [a, place] = [first.browser, first.place];
  await seedSources(stack.admin, { "WS-A": place, "WS-B": second.place }, at("08:00"));
});
type Options = NonNullable<Parameters<typeof phone>[1]>;
type CloseInput = ReturnType<typeof CloseExceptionInput.parse>;
type Answer = { status?: number; json: object };
const done = (): Answer => ({
  json: {
    ...{ contract: "aidar.v1", code: "COMMITTED" },
    data: {
      ...{ receipt_id: randomUUID(), exception_id: randomUUID(), row_version: 4, disposition: "closed" },
      committed_at: at("09:20"),
    },
  },
});
const SAY = "Say whether you removed them";
const REMOVED = "They were removed there";
const WRONG = "The reading is wrong";

describe("a calendar that is suddenly empty", () => {
  const gone = (entries: number | null, row_version = 3) => ({
    ...{ id: "line-1", row_version, kind: "calendar_emptied", object_kind: "calendar", record_id: null, entries },
    ...{ source_alias: "Calendar • Personal", evidence: null, reason: null, first_seen: at("08:00") },
    ...{ last_seen: at("08:00"), state: "open", next_action: "next.say_if_removed", answer: "emptied_calendar" },
    closed: null,
  });
  type Given = { one?: () => object; answer?: () => Answer; options?: Options; say?: string };
  async function opened({ one = () => gone(12), answer = done, options = {}, say = SAY }: Given = {}) {
    const made = await phone(a, options);
    const sent: CloseInput[] = [];
    await made.context.route("**/api/v1/activity*", async (route) => {
      const home = (await (await a.fetch("/api/v1/home")).json()) as Home;
      const data = Activity.parse({ group: "exceptions", open: 1, rows: [one()] });
      await route.fulfill({ json: { ...home, data, next_cursor: null } });
    });
    await made.context.route("**/api/v1/exceptions/line-1/closure", async (route) => {
      sent.push(CloseExceptionInput.parse(route.request().postDataJSON()));
      const { status = 200, json } = answer();
      await route.fulfill({ status, json });
    });
    await made.open("/activity?group=exceptions");
    await button(made.page, say).tap();
    return { ...made, sent };
  }
  it("says how many entries are gone, and that nothing was cancelled, and chooses no answer itself", async () => {
    const { page, sent } = await opened();
    const text = await page.getByRole("dialog").innerText();
    expect(text).toContain("Calendar • Personal");
    expect(text).toContain("12 entries are gone from this calendar. Aidar has cancelled nothing.");
    for (const name of [REMOVED, WRONG]) expect(await button(page, name).getAttribute("aria-pressed")).toBe("false");
    await button(page, "Save").tap();
    expect(await alert(page)).toBe("Choose one of the two answers.");
    expect(sent).toEqual([]);
  });
  it.each([
    [1, "1 entry is gone from this calendar."],
    [null, "Many entries are gone from this calendar."],
  ])("with %s entries", async (entries, words) => {
    const { page } = await opened({ one: () => gone(entries) });
    expect(await page.getByRole("dialog").innerText()).toContain(words);
  });
  it.each([
    [REMOVED, "removed_there", "What only the calendar knew is cancelled."],
    [WRONG, "reading_wrong", "Nothing changes."],
  ])("%s: says first what follows, and sends this answer", async (name, reason, effect) => {
    const { page, sent } = await opened();
    await button(page, name).tap();
    expect(await page.getByRole("dialog").innerText()).toContain(effect);
    await button(page, "Save").tap();
    await page.getByText("Your answer is recorded.").waitFor();
    expect(sent).toEqual([{ expected_version: 3, reason }]);
  });
  it("answers the number that the person read, and never a later one", async () => {
    let now = gone(12);
    const { page, sent } = await opened({
      one: () => now,
      answer: () => {
        now = gone(30, 4);
        return {
          status: 409,
          json: {
            ...{ contract: "aidar.v1", code: "STALE_VERSION", message_key: "code.STALE_VERSION" },
            current: { row_version: 4, fields: {} },
          },
        };
      },
    });
    await button(page, REMOVED).tap();
    await button(page, "Save").tap();
    await expect.poll(() => alert(page)).toContain("This line has changed. Close this and look again.");
    expect(await page.getByRole("dialog").innerText()).toContain("12 entries are gone");
    await button(page, "Save").tap({ force: true });
    expect(sent).toHaveLength(1);
    await button(page, "Close").tap();
    await button(page, SAY).tap();
    expect(await page.getByRole("dialog").innerText()).toContain("30 entries are gone");
    expect(await page.getByRole("dialog").getByRole("alert").count()).toBe(0);
  });
  it("does not say that an answer was not recorded when only its reply was lost", async () => {
    let now: object = gone(12);
    const { page, sent } = await opened({
      one: () => now,
      answer: () => {
        now = { ...gone(12, 4), last_seen: at("08:10") };
        return { status: 503, json: {} };
      },
    });
    await button(page, REMOVED).tap();
    await button(page, "Save").tap();
    await expect.poll(() => alert(page)).toContain("This line has changed. Close this and look again.");
    expect(await alert(page)).not.toContain("not recorded");
    expect(sent).toHaveLength(1);
  });
  it.each<[Options, string]>([
    [{ face: "DejaVu Sans", type: 1.35 }, SAY],
    [{ type: 3.1 }, SAY],
    [{ chosen: "zh-CN" }, "请说明是否由您删除"],
  ])("fits on every phone: %o", async (options, say) => {
    const { page } = await opened({ options, say });
    await page.getByRole("dialog").getByRole("group").getByRole("button").first().tap();
    expect(await overflow(page)).toEqual([]);
    expect(await smallTargets(page)).toEqual([]);
    expect(await accessibility(page)).toEqual([]);
  });
  it("is closed by the service itself with the answer of the person", async () => {
    const calendar = idOf(place.tenant, "SRC-A-CAL");
    await stack.admin.query(
      `insert into ops.exception (tenant_id, kind, object_kind, object_id, connection_id, owner_account_id, next_action, detail)
       select tenant_id, 'calendar_emptied', 'calendar', connection_id, connection_id, owner_account_id, 'say_if_removed', '{"would_end": 12}'
       from source.connection where connection_id = $1`,
      [calendar],
    );
    const { page, open } = await phone(a);
    await open("/activity?group=exceptions");
    await button(page, SAY).tap();
    expect(await page.getByRole("dialog").innerText()).toContain("12 entries are gone");
    await button(page, WRONG).tap();
    await button(page, "Save").tap();
    await page.getByText("Your answer is recorded.").waitFor();
    expect(await textOf(page)).toContain("They still stand in the calendar");
    const stored = await stack.admin.query(
      "select state, closed_reason from ops.exception where kind = 'calendar_emptied'",
    );
    expect(stored.rows).toEqual([{ state: "resolved", closed_reason: "reading_wrong" }]);
  });
});

describe("the days of a calendar", () => {
  it("stand with its folder, and the name at the provider with the source", async () => {
    const { page, open, context } = await phone(a);
    await context.route("**/api/v1/sources", async (route) => {
      // biome-ignore lint/suspicious/noExplicitAny: some fields of the real answer are changed.
      const real = (await (await a.fetch("/api/v1/sources")).json()) as any;
      const calendar = real.data.sources.find((one: { kind: string }) => one.kind === "calendar");
      calendar.write_target = { list_name: "Family plans", write_allowed: false };
      const days = { near_until: "2027-03-14", full_until: "2027-05-13", full_verified_through: at("08:00") };
      Object.assign(calendar.folder_classes[0], days);
      await route.fulfill({ json: real });
    });
    await open("/sources");
    await page.getByRole("table", { name: "State per folder" }).waitFor();
    const named = (await lines(page, "Connected sources")).filter(([name]) => name?.includes("Family plans"));
    expect(named).toHaveLength(1);
    const [row] = (await lines(page, "State per folder")).filter(([name]) => name?.startsWith("Calendar"));
    expect(row?.[2]).toBe("Verified to today 08:00 Days read to Sun 14 Mar Full list to Thu 13 May, read today 08:00");
  });
});
