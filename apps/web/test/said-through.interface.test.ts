// What was said through an AI client and counts already carries the name of that client in every list (Data Design 09, "An
// entry that starts in an AI client", rule 12; DETAIL-05). The answers are laid into the ones of the service and read as the
// contract says (synthetic; evidence class simulation).
import { Attention, DailyLog, Home } from "@aidar/contracts";
import type { Page } from "playwright-core";
import { beforeAll, describe, expect, it } from "vitest";
import { type Browser, pinClock, useStack } from "../../api/test/stack.ts";
import { accessibility, newPerson, overflow, smallTargets, usePhone } from "./phone.ts";

const stack = useStack("web_said_through");
const phone = usePhone(stack);
let a: Browser;
const NOW = "2027-02-12T09:20:00-05:00";
beforeAll(async () => {
  await pinClock(stack, NOW);
  a = (await newPerson(stack)).browser;
});

/** The name is as long as a client may have it without a place to break. */
const CLIENT = "Assistant A, Household-and-Family-Edition";
const SAID = [`Said through ${CLIENT}. Not verified.`, `由 ${CLIENT} 转述，未核实。`];
const ids = [1, 2, 3, 4].map((n) => `00000000-0000-4000-8000-00000000000${n}`);
/** The first and the third were said through the client, and the others were not. */
const NAMES = ["Return the ladder", "Pay the club fee", "Renew the library card", "Call the school"];
const mark = (n: number) => (n % 2 === 0 ? { said_through: CLIENT } : {});
const action = { label_key: "action.open", kind: "open" };
const items = NAMES.map((text, n) => ({
  ...{ record_id: ids[n], rank: n + 1, title: { text }, service: null, buckets: ["needs_attention", "due_today"] },
  ...{ status: "due_today", deadline: "2027-02-12", starts_at: null, ends_at: null, remind_on: null },
  ...{ reason: { key: "why.due_today" }, next_action: action, secondary_action: null, evidence_count: 0 },
  ...{ waiting_party: null, ...mark(n) },
}));
const changes = {
  last_visit_at: "2027-02-11T18:20:00-05:00",
  since_last_visit: {
    total: NAMES.length,
    rows: NAMES.map((text, n) => ({
      ...{ id: ids[n], observed_at: "2027-02-12T06:40:00-05:00", change: { key: "item.recorded" }, title: { text } },
      ...{ record_id: ids[n], source_alias: null, next_action: null, ...mark(n) },
    })),
  },
};
const outcomes = ["completed", "waiting", "failed", "deferred", "pending", "approval"].map((outcome) => ({
  ...{ outcome, total: outcome === "pending" ? NAMES.length : 0 },
  items:
    outcome === "pending"
      ? NAMES.map((text, n) => ({
          ...{ record_id: ids[n], title: { text }, next: { key: "next.nothing" }, next_action: action, ...mark(n) },
        }))
      : [],
}));

type Options = NonNullable<Parameters<typeof phone>[1]>;
async function opened(path: string, options: Options = {}) {
  const made = await phone(a, options);
  const home = async () => (await (await a.fetch("/api/v1/home")).json()) as { data: object };
  await made.context.route(/\/api\/v1\/home(\?|$)/, async (route) => {
    const real = await home();
    await route.fulfill({ json: { ...real, data: Home.parse({ ...real.data, next_items: items, changes }) } });
  });
  await made.context.route(/\/api\/v1\/attention\?/, async (route) => {
    const bucket = new URL(route.request().url()).searchParams.get("bucket") ?? "needs_attention";
    const data = Attention.parse({ bucket, counted_in_attention: true, total: items.length, rows: items });
    await route.fulfill({ json: { ...(await home()), data, next_cursor: null } });
  });
  await made.context.route(/\/api\/v1\/daily-log(\?|$)/, async (route) => {
    const real = (await (await a.fetch("/api/v1/daily-log?date=2027-02-12")).json()) as { data: object };
    await route.fulfill({ json: { ...real, data: DailyLog.parse({ ...real.data, outcomes }) } });
  });
  await made.open(path);
  return made.page;
}
/** For each part of a page that names an item: whether the words about the client stand in it. */
const marked = async (page: Page, parts: string, first = 0) => {
  await page
    .locator(parts)
    .filter({ hasText: NAMES[first] as string })
    .first()
    .waitFor();
  const found = await page.locator(parts).allInnerTexts();
  return NAMES.flatMap((name) => {
    const own = found.filter((text) => text.includes(name));
    return own.length ? [[name, own.every((text) => SAID.some((said) => text.includes(said)))]] : [];
  });
};
const PLACES = [
  { place: "the first decision of Today", path: "/", parts: "section.lead", shown: [0] },
  { place: "the list of what needs attention", path: "/attention", parts: "li:has(a.row)", shown: [0, 1, 2, 3] },
  { place: "a list of Today", path: "/attention?bucket=due_today", parts: "li:has(a.row)", shown: [0, 1, 2, 3] },
  { place: "what changed", path: "/", parts: "table tr", shown: [0, 1, 2, 3] },
  { place: "the unfinished items of the log", path: "/log", parts: "table tr", shown: [0, 1, 2, 3] },
];
const LAYOUTS: Options[] = [{ face: "DejaVu Sans", type: 1.35 }, { type: 3.1 }, { chosen: "zh-CN" }];

describe("an item that was said through an AI client", () => {
  it.each(PLACES)("names the client in $place, and no other item does", async ({ path, parts, shown }) => {
    const page = await opened(path);
    expect(await marked(page, parts)).toEqual(shown.map((n) => [NAMES[n], n % 2 === 0]));
  });

  it("names the client beside the short rows of Today", async () => {
    const page = await opened("/");
    expect(await marked(page, "li:has(a.row)", 1)).toEqual([1, 2, 3].map((n) => [NAMES[n], n % 2 === 0]));
  });

  it.each(LAYOUTS)("fits beside a long name of the client (%o)", async (options) => {
    for (const path of ["/", "/attention", "/log"]) {
      const page = await opened(path, options);
      await page
        .getByText(NAMES[0] as string)
        .first()
        .waitFor();
      expect(await overflow(page)).toEqual([]);
      expect(await smallTargets(page)).toEqual([]);
      expect(await accessibility(page)).toEqual([]);
    }
  });
});
