// Where approved changes go (UX 21.2, "Calendars and task lists"; ACT-03, ACT-04): the switch of each calendar and task list,
// with the service itself, and the question when many tasks are gone at once. Synthetic; evidence class simulation.
import { randomUUID } from "node:crypto";
import { idOf, type Place, seedSources } from "@aidar/db/testing";
import type { Page } from "playwright-core";
import { beforeEach, describe, expect, it } from "vitest";
import { type Browser, pinClock, useStack } from "../../api/test/stack.ts";
import { alert, button, lines } from "./case-page.ts";
import { accessibility, newPerson, overflow, settled, smallTargets, textOf, usePhone } from "./phone.ts";

const stack = useStack("web_write_target");
const phone = usePhone(stack);
let a: Browser;
let place: Place;
const at = (time: string) => `2027-02-12T${time}:00-05:00`;
beforeEach(async () => {
  await pinClock(stack, at("09:20"));
  const [first, second] = [await newPerson(stack), await newPerson(stack)];
  [a, place] = [first.browser, first.place];
  await seedSources(stack.admin, { "WS-A": place, "WS-B": second.place }, at("08:00"));
});
type Listed = { name: string | null; complete?: boolean };
/** Another source of this person, as its first list left it. */
async function source(kind: "calendar" | "tasks", alias: string, { name, complete = name !== null }: Listed) {
  const id = randomUUID();
  const { rows } = await stack.admin.query(
    `insert into source.connection select (jsonb_populate_record(c, $2)).* from source.connection c where c.connection_id = $1 returning tenant_id, connection_id`,
    [
      idOf(place.tenant, "SRC-A-CAL"),
      {
        connection_id: id,
        kind,
        account_alias: alias,
        list_name: name,
        list_ref: name && randomUUID(),
        write_allowed: false,
      },
    ],
  );
  await stack.admin.query(
    `insert into source.coverage select (jsonb_populate_record(k, $2)).* from source.coverage k where k.connection_id = $1 and k.folder_class = 'calendar'`,
    [
      idOf(place.tenant, "SRC-A-CAL"),
      {
        ...{
          coverage_id: randomUUID(),
          connection_id: id,
          folder_class: kind,
          listing: null,
          verified_through: complete ? at("08:00") : null,
        },
        ...{
          near_until: complete && kind === "calendar" ? "2027-03-14" : null,
          full_until: null,
          full_verified_through: null,
        },
      },
    ],
  );
  return rows[0]?.connection_id as string;
}
const allowed = async (id: string) =>
  (await stack.admin.query("select write_allowed from source.connection where connection_id = $1", [id])).rows[0]
    ?.write_allowed;
const TITLE = "Calendars and task lists";
const toggle = (page: Page, alias: string) =>
  page.getByRole("switch", { name: `Changes go here: ${alias}`, exact: true });
const press = async (page: Page, alias: string) => {
  await toggle(page, alias).tap();
  await settled(page);
};
const row = async (page: Page, alias: string) => (await lines(page, TITLE)).find(([name]) => name?.includes(alias));

describe("where approved changes go", () => {
  it("names each list as it was read, is off at the start, and is switched on and off by the person", async () => {
    const id = await source("calendar", "Calendar • Plans", { name: "Family plans" });
    const { page, open } = await phone(a);
    await open("/sources");
    expect(await row(page, "Calendar • Plans")).toEqual([
      "Family plans Calendar • Plans",
      "At fixed times",
      expect.stringMatching(/Off$/),
    ]);
    expect(await toggle(page, "Calendar • Plans").getAttribute("aria-checked")).toBe("false");
    await press(page, "Calendar • Plans");
    expect(await allowed(id)).toBe(true);
    expect(await textOf(page)).toContain("Changes that you approve go to “Family plans” from now on.");
    expect(await toggle(page, "Calendar • Plans").getAttribute("aria-checked")).toBe("true");
    await press(page, "Calendar • Plans");
    expect(await allowed(id)).toBe(false);
    expect(await textOf(page)).toContain("No new change goes to “Family plans”.");
  });

  it("lets one calendar have it, and any number of task lists", async () => {
    await source("calendar", "Calendar • One", { name: "One" });
    const two = await source("calendar", "Calendar • Two", { name: "Two" });
    const lists = [
      await source("tasks", "Tasks • Home", { name: "Home" }),
      await source("tasks", "Tasks • Work", { name: "Work" }),
    ];
    const { page, open } = await phone(a);
    await open("/sources");
    for (const alias of ["Calendar • One", "Tasks • Home", "Tasks • Work"]) await press(page, alias);
    for (const id of lists) expect(await allowed(id)).toBe(true);
    expect(await row(page, "Calendar • Two")).toEqual([
      expect.anything(),
      expect.anything(),
      expect.stringContaining("One calendar only"),
    ]);
    expect(await toggle(page, "Calendar • Two").isDisabled()).toBe(true);
    await press(page, "Calendar • One");
    await press(page, "Calendar • Two");
    expect(await allowed(two)).toBe(true);
  });

  it("has no switch before the first complete reading, because the name is not known", async () => {
    await source("tasks", "Tasks • New", { name: null });
    const { page, open } = await phone(a);
    await open("/sources");
    expect(await row(page, "Tasks • New")).toEqual([
      "Tasks • New",
      "At fixed times",
      "After the first complete reading",
    ]);
    expect(await toggle(page, "Tasks • New").count()).toBe(0);
    // A source of which no list is read at all yet.
    expect(await row(page, "Todoist • Personal")).toEqual([
      "Todoist • Personal",
      "Not read now",
      "After the first complete reading",
    ]);
  });

  it("waits for a complete list also when the name is known already", async () => {
    await source("tasks", "Tasks • Half", { name: "Half", complete: false });
    const { page, open } = await phone(a);
    await open("/sources");
    expect((await row(page, "Tasks • Half"))?.[2]).toBe("After the first complete reading");
  });

  it("says the reason of the service and shows what stands now", async () => {
    const one = await source("calendar", "Calendar • One", { name: "One" });
    const two = await source("calendar", "Calendar • Two", { name: "Two" });
    const { page, open } = await phone(a);
    await open("/sources");
    await stack.admin.query("update source.connection set write_allowed = true where connection_id = $1", [one]);
    await press(page, "Calendar • Two");
    expect(await alert(page)).toBe(
      "Not saved. Another calendar already takes your changes. Switch that one off first.",
    );
    expect(await allowed(two)).toBe(false);
  });

  it("does not turn a switch that was changed elsewhere meanwhile", async () => {
    const id = await source("tasks", "Tasks • Home", { name: "Home" });
    const { page, open } = await phone(a);
    await open("/sources");
    await stack.admin.query(
      "update source.connection set write_allowed = true, row_version = row_version + 1 where connection_id = $1",
      [id],
    );
    await press(page, "Tasks • Home");
    expect(await allowed(id)).toBe(true);
    expect(await alert(page)).toContain("Not saved.");
    await expect.poll(() => toggle(page, "Tasks • Home").getAttribute("aria-checked")).toBe("true");
  });

  it.each([{ face: "DejaVu Sans", type: 1.35 }, { type: 3.1 }, { chosen: "zh-CN" as const }])(
    "fits on every phone: %o",
    async (options) => {
      await source("calendar", "Calendar • Plans", { name: "Family plans" });
      await source("tasks", "Tasks • New", { name: null });
      const { page, open } = await phone(a, options);
      await open("/sources");
      expect(await overflow(page)).toEqual([]);
      expect(await smallTargets(page)).toEqual([]);
      expect(await accessibility(page)).toEqual([]);
    },
  );
});

describe("a task list that is suddenly empty", () => {
  it("is asked about in the words of tasks, and answered with the service", async () => {
    const id = await source("tasks", "Tasks • Home", { name: "Home" });
    await stack.admin.query(
      `insert into ops.exception (tenant_id, kind, object_kind, object_id, connection_id, owner_account_id, next_action, detail)
       select tenant_id, 'calendar_emptied', 'tasks', connection_id, connection_id, owner_account_id, 'say_if_removed', '{"would_end": 12}'
       from source.connection where connection_id = $1`,
      [id],
    );
    const { page, open } = await phone(a);
    await open("/activity?group=exceptions");
    await button(page, "Say whether you removed them").tap();
    const said = () => page.getByRole("dialog").innerText();
    expect(await said()).toContain("Did you remove these tasks?");
    expect(await said()).toContain("12 tasks are gone from this task list. Aidar has cancelled nothing.");
    await button(page, "They were removed there").tap();
    expect(await said()).toContain("What only the task list knew is cancelled.");
    await button(page, "The reading is wrong").tap();
    expect(await said()).toContain("The task list is not verified until the next complete reading.");
    expect(await said()).not.toContain("calendar");
    await button(page, "Save").tap();
    await page.getByText("Your answer is recorded.").waitFor();
  });
});
