// "Propose to my calendar" on an event and on an open deadline (UX 21.1, 16.2; ACT-11). Nothing is sent by it: it makes a
// proposal that waits for the approval. Simulation: the answers are laid over the service, and what is sent is read as
// the contract says.
import { randomUUID } from "node:crypto";
import { EventDetail, ProposeEntryInput, ProposeEntryReceipt, Sources, Task as TaskShape } from "@aidar/contracts";
import { seedSources } from "@aidar/db/testing";
import { beforeAll, describe, expect, it } from "vitest";
import { type Browser, pinClock, useStack } from "../../api/test/stack.ts";
import type { Detail, Home, Task } from "../src/types.ts";
import { accessibility, newPerson, overflow, smallTargets, textOf, usePhone } from "./phone.ts";

const stack = useStack("web_propose");
const phone = usePhone(stack);
let a: Browser;
beforeAll(async () => {
  await pinClock(stack, "2027-03-13T10:00:00-05:00");
  const [first, second] = [await newPerson(stack), await newPerson(stack)];
  a = first.browser;
  await seedSources(stack.admin, { "WS-A": first.place, "WS-B": second.place }, "2027-03-13T08:00:00-05:00");
});

const [FAMILY, WORK, TASKS] = [randomUUID(), randomUUID(), randomUUID()];
const ID = "one";
type Receipt = { missing?: string[]; operator_available?: boolean; operator_reason?: string | null };
type Given = {
  event?: Partial<Detail["data"]>;
  row?: Partial<Task["data"]["row"]>;
  allowed?: string[];
  sent?: () => { status: number; json: object };
  receipt?: Receipt;
};
async function opened(path: string, given: Given = {}, options: Parameters<typeof phone>[1] = {}) {
  const made = await phone(a, options);
  const { allowed = [FAMILY, TASKS] } = given;
  const sent: unknown[] = [];
  const envelope = async (data: object) => {
    const home = (await (await a.fetch("/api/v1/home")).json()) as Home;
    return { json: { ...home, data, next_cursor: null } };
  };
  await made.context.route(`**/api/v1/events/${ID}`, async (route) => {
    const data = EventDetail.parse({
      ...{ event_id: randomUUID(), row_version: 4, kind: "event", service: null, state: "confirmed" },
      ...{ title: { text: "Parents' evening" }, due: "2027-03-20", next_reminder: null, facts: [], comparison: [] },
      ...{ evidence: [], history: [], receipt_id: null, ...given.event },
    });
    await route.fulfill(await envelope(data));
  });
  await made.context.route(`**/api/v1/tasks/${ID}`, async (route) => {
    const no = { allowed: false };
    const row = {
      ...{ id: randomUUID(), kind: "item", record_id: null, row_version: 6, title: { text: "Renew the passport" } },
      ...{ type: null, service: null, person: null, store: "open_item", state: "open", date_state: null },
      ...{ priority: null, due: "2027-03-20", days_left: 7, overdue: false, due_within_30_days: true },
      ...{ in_lead_window: false, remind_on: null, amount: null, amount_waits: false, waiting: null, repeats: null },
      ...{ case: null, provider: null, difference_open: false, possibly_same: null, closed: null, next_action: null },
      ...{ said_through: null, ...given.row },
    };
    const steps = {
      ...{ correct: no, repeat: no, priority: no, waiting: no, done: { ...no, needs: null } },
      ...{ cancel: { ...no, scope_needed: false }, reopen: no, withdraw: no, confirm: no },
    };
    const data = TaskShape.parse({ row, steps, versions: [], earlier: null, next: null, made_from: null });
    await route.fulfill(await envelope(data));
  });
  await made.context.route("**/api/v1/sources", async (route) => {
    // biome-ignore lint/suspicious/noExplicitAny: some fields of the real answer are changed.
    const real = (await (await a.fetch("/api/v1/sources")).json()) as any;
    const calendar = real.data.sources.find(({ kind }: { kind: string }) => kind === "calendar");
    const source = (source_id: string, kind: string, list_name: string) => ({
      ...calendar,
      ...{ source_id, kind, write_target: { list_name, write_allowed: allowed.includes(source_id) } },
    });
    real.data.sources = [
      source(FAMILY, "calendar", "Family plans"),
      source(WORK, "calendar", "Work"),
      source(TASKS, "tasks", "Errands"),
    ];
    real.data = Sources.parse(real.data);
    await route.fulfill({ json: real });
  });
  await made.context.route("**/api/v1/records/*/*/calendar-proposals", async (route) => {
    const [kind, id] = new URL(route.request().url()).pathname.split("/").slice(-3);
    sent.push({ kind, id, ...ProposeEntryInput.parse(route.request().postDataJSON()) });
    const data = {
      ...{ receipt_id: randomUUID(), proposal: PROPOSAL, row_version: 4, missing: [], operator_available: true },
      ...{ operator_reason: null, committed_at: "2027-03-13T15:00:00Z", ...given.receipt },
    };
    const json = { contract: "aidar.v1", code: "COMMITTED", data: ProposeEntryReceipt.parse(data) };
    await route.fulfill(given.sent?.() ?? { status: 200, json });
  });
  await made.open(path);
  const { page } = made;
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const said = async (role: "status" | "alert") =>
    (await page.getByRole(role).last().innerText()).replace(/\s+/g, " ").trim();
  return { ...made, sent, button, said };
}
const PROPOSAL = randomUUID();
const PROPOSE = "Propose to my calendar";

describe("an event", () => {
  it("goes as a proposal to the calendar that the person chose, and says that nothing was written", async () => {
    const { page, button, sent, said } = await opened(`/item/${ID}`, { allowed: [FAMILY, WORK, TASKS] });
    await button(PROPOSE).tap();
    const where = page.getByLabel("Calendar or list");
    // A task list takes no event.
    await expect.poll(() => where.locator("option").allInnerTexts()).toEqual(["Choose", "Family plans", "Work"]);
    await button("Propose").tap();
    expect(await said("alert")).toBe("Choose where it should go.");
    expect(sent).toEqual([]);
    await where.selectOption({ label: "Work" });
    await page.getByLabel("Text there, if it should be another one").fill("  School  ");
    await button("Propose").tap();
    await expect
      .poll(() => said("status"))
      .toContain("A new proposal waits for your approval. Nothing was written yet.");
    expect(sent).toEqual([{ kind: "event", id: ID, expected_version: 4, target: WORK, text: "School" }]);
    expect(await page.getByRole("dialog").count()).toBe(0);
    const way = page.getByRole("link", { name: "Open the proposal" });
    expect(await way.getAttribute("href")).toBe(`/proposals/${PROPOSAL}`);
  });
  it("names what is missing and why nobody can write it now", async () => {
    const receipt = { missing: ["end"], operator_available: false, operator_reason: "no_writer" };
    const { button, sent, said } = await opened(`/item/${ID}`, { allowed: [FAMILY], receipt });
    await button(PROPOSE).tap();
    // The only calendar is chosen already.
    await button("Propose").tap();
    await expect.poll(() => said("status")).toContain("Needs: end. Aidar never fills it in.");
    expect(await said("status")).toContain("No client writes changes.");
    expect(sent).toEqual([{ kind: "event", id: ID, expected_version: 4, target: FAMILY }]);
  });
  it("leads to Sources when no calendar takes changes", async () => {
    const { page, button } = await opened(`/item/${ID}`, { allowed: [TASKS] });
    await button(PROPOSE).tap();
    const sheet = page.getByRole("dialog");
    await expect.poll(() => sheet.innerText()).toContain("Aidar may not write to any calendar yet.");
    expect(await sheet.getByRole("link", { name: "Open Sources" }).getAttribute("href")).toBe("/sources");
    expect(await button("Propose").count()).toBe(0);
  });
  it("says why it was refused, and keeps the sheet", async () => {
    const issues = [{ path: ["id"], reason: "issue.date_passed" }];
    const json = { contract: "aidar.v1", code: "INVALID", message_key: "code.INVALID", issues };
    const { page, button, said } = await opened(`/item/${ID}`, {
      allowed: [FAMILY],
      sent: () => ({ status: 422, json }),
    });
    await button(PROPOSE).tap();
    await button("Propose").tap();
    await expect.poll(() => said("alert")).toContain("This day has passed.");
    expect(await page.getByRole("dialog").count()).toBe(1);
  });
  it.each([
    ["whose day has passed", { due: "2027-03-12" }],
    ["that is over", { state: "cancelled" }],
    ["that is a decision of the log", { kind: "decision" }],
    ["that is a renewal, whose deadline is an open item", { kind: "policy_renewal" }],
  ])("is not offered for one %s", async (_, event) => {
    const { page, button } = await opened(`/item/${ID}`, { event });
    await page.getByRole("heading", { name: "Parents' evening" }).first().waitFor();
    expect(await button(PROPOSE).count()).toBe(0);
  });
});

describe("an open deadline", () => {
  it("goes to a calendar or to a task list", async () => {
    const { page, button, sent, said } = await opened(`/tasks/${ID}`);
    await button("Propose to my calendar or task list").tap();
    const where = page.getByLabel("Calendar or list");
    await expect.poll(() => where.locator("option").allInnerTexts()).toEqual(["Choose", "Family plans", "Errands"]);
    await where.selectOption({ label: "Errands" });
    await button("Propose").tap();
    await expect.poll(() => said("status")).toContain("Nothing was written yet.");
    expect(sent).toEqual([{ kind: "deadline", id: ID, expected_version: 6, target: TASKS }]);
  });
  const provider = { source_alias: "Errands", task_open: true, last_read_at: null };
  const closed = { on: "2027-03-12", by: "user", self: true, reason: null, evidence: null };
  it.each<[string, object]>([
    ["without a day", { due: null, days_left: null }],
    ["that is overdue", { due: "2027-03-12", days_left: -1, overdue: true }],
    ["that stands at a provider", { provider }],
    ["that is done", { state: "done", closed }],
  ])("is not offered for one %s", async (_, row) => {
    const { page } = await opened(`/tasks/${ID}`, { row });
    await page.getByRole("heading", { name: "Renew the passport" }).first().waitFor();
    expect(await textOf(page)).not.toContain("Propose to my calendar");
  });
});

it.each([
  { name: "English", options: {} },
  { name: "Chinese", options: { chosen: "zh-CN" } },
  { name: "the largest text", options: { type: 3.1 } },
])("has no overflow, no small target and no fault of access: $name", async ({ options }) => {
  const { page } = await opened(`/item/${ID}`, {}, options);
  await page.locator("[data-propose] button").tap();
  await page.getByRole("dialog").locator("select").waitFor();
  expect(await overflow(page)).toEqual([]);
  expect(await smallTargets(page)).toEqual([]);
  expect(await accessibility(page)).toEqual([]);
});
