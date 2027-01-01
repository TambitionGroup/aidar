// Activity against the service itself (REL-03, REL-05, FAM-04), with the day of FX-DAY-0212 and the closing of a line
// (synthetic; evidence class simulation).
import { randomUUID } from "node:crypto";
import { idOf, put, seedAfternoon, seedMorning } from "@aidar/db/testing";
import type { Page } from "playwright-core";
import { beforeAll, describe, expect, it } from "vitest";
import { type Browser, pinClock, useStack } from "../../api/test/stack.ts";
import type { Activity } from "../src/types.ts";
import { newPerson, overflow, settled, smallTargets, textOf, usePhone } from "./phone.ts";

const stack = useStack("web_activity_service");
const phone = usePhone(stack);
let a: Browser;
let tenant: string;
const LINE = randomUUID();
const at = (time: string, day = "2027-02-12") => `${day}T${time}:00-05:00`;
beforeAll(async () => {
  await pinClock(stack, at("21:00"));
  const [first, second] = [await newPerson(stack), await newPerson(stack)];
  [a, tenant] = [first.browser, first.place.tenant];
  await seedMorning(stack.admin, { "WS-A": first.place, "WS-B": second.place }, 2);
  await seedAfternoon(stack.admin, first.place);
  for (const [started, status, kind] of [
    ["08:00", "complete", "mail_slot"],
    ["12:00", "partial", "mail_slot"],
    ["07:00", "complete", "drive_sweep"],
  ] as const)
    await put(stack.admin, "ops.run", {
      ...{ tenant_id: tenant, run_id: randomUUID(), domain: "personal", kind, trigger: "schedule", origin: "operator" },
      ...{ zone: "America/Toronto", started_at: at(started), ended_at: at(started.replace(":00", ":03")), status },
      ...{ counts: kind === "mail_slot" ? { filed_record: 3, no_action: 9 } : { seen: 40, registered: 2 } },
    });
  await put(stack.admin, "ops.exception", {
    ...{ tenant_id: tenant, exception_id: LINE, kind: "failed_read", object_kind: "inbox", next_action: "read_again" },
    ...{
      connection_id: idOf(tenant, "SRC-A-GMAIL"),
      source_ref: "m-1",
      first_seen: at("06:10"),
      last_seen: at("07:10"),
    },
  });
});
type Group = Activity["data"]["group"];
const given = async <Name extends Group>(group: Name) =>
  ((await (await a.fetch(`/api/v1/activity?group=${group}`)).json()) as Activity).data as Extract<
    Activity["data"],
    { group: Name }
  >;
const rows = (page: Page, table: string) => page.getByRole("table", { name: table, exact: true }).locator("tbody tr");
async function sound(page: Page) {
  const text = await textOf(page);
  expect(text).not.toContain("No word for this yet");
  expect(text).not.toMatch(
    /\b(run_kind|stage|domain|exception|object|reason|operation|audit|outcome_of|next|review)\.[a-z_]+/,
  );
  expect(await overflow(page)).toEqual([]);
  expect(await smallTargets(page)).toEqual([]);
}

describe("Activity and the service", () => {
  it("shows the week and every run with its figures, in words", async () => {
    const data = await given("runs");
    expect(data.rows.length).toBeGreaterThanOrEqual(3);
    const { page, open } = await phone(a);
    await open("/activity");
    expect(await rows(page, "Runs of the week").count()).toBe(data.days.length);
    const runs = page.locator("details.run");
    expect(await runs.count()).toBe(data.rows.length);
    for (const run of await runs.all()) await run.locator("summary").tap();
    expect(await textOf(page)).toMatch(/Filed as a record\s+3/);
    await sound(page);
  });
  it("closes a line with the reason of the person, and keeps it as closed", async () => {
    const before = await given("exceptions");
    const { page, open } = await phone(a);
    await open("/activity?group=exceptions");
    expect(await rows(page, "Exceptions").count()).toBe(before.rows.length);
    await sound(page);
    const line = rows(page, "Exceptions").filter({ hasText: "First 06:10" });
    await line.getByRole("button", { name: "Close", exact: false }).tap();
    await page.getByRole("dialog").getByRole("button", { name: "Not needed" }).tap();
    await page.getByRole("dialog").locator("button[type=submit]").tap();
    await page.getByRole("dialog").waitFor({ state: "detached" });
    await settled(page);
    const after = await given("exceptions");
    expect(after.open).toBe(before.open - 1);
    expect(after.rows.find(({ id }) => id === LINE)).toMatchObject({
      state: "resolved",
      closed: { reason: "not_needed" },
    });
    await sound(page);
  });
  it("shows the receipt and the audit line of that answer", async () => {
    const { page, open } = await phone(a);
    for (const [group, table, words] of [
      ["receipts", "Receipts", "Closed an exception"],
      ["audit", "Audit", "Closing of an exception"],
    ] as const) {
      await open(`/activity?group=${group}`);
      expect(await rows(page, table).count()).toBe((await given(group)).rows.length);
      // With the pinned clock the sign-in has the same time as the closing, so their order is open.
      const said = (await rows(page, table).allInnerTexts()).map((line) => line.replace(/\s+/g, " "));
      expect(said.find((line) => line.includes(words))).toContain("You");
      await sound(page);
    }
  });
});
